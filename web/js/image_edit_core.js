// Ideogram 4.6 image edit, DOM-free core — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
//
// Frontend mirror of nodes/image_edit_core.py: the same edits, the same sentences and the same key order, so "What the
// model gets", the clipboard and the templates match what the node sends. Keep the two in step; both are checked against
// tests/golden_image_edit.json (tests/js/image_edit.check.mjs, tests/test_image_edit_core.py).
import * as LF from "./layout_formats.js";

export const TOOLS = ["add", "change", "text", "remove"];
export const LABELS = { add: "Add", change: "Change", text: "Text", remove: "Remove" };
export const COLORS = { add: "#6cc06c", change: "#e6a23c", text: "#46b4e6", remove: "#ff4fd8" };
const ENTRY_TYPES = { add: "object_add", change: "object_reference:object_modify", text: "text_reference:text_modify", remove: "object_remove" };

export const toolOf = (b) => (TOOLS.includes(b?.type) ? b.type : "change");
const squeeze = (s) => LF.text(s).split(/\s+/).filter(Boolean).join(" ");
const sentence = (s) => { const t = squeeze(s); return !t || /[.!?]$/.test(t) ? t : t + "."; };
const bare = (s) => squeeze(s).replace(/[.!? ]+$/, "");

export function activeEdits(boxes) {
  // [{n, box}]: placed, switched on, no groups; n is the number the editor shows.
  const keep = new Set(LF.exportedBoxes(boxes));
  return boxes.map((box, i) => ({ n: i + 1, box }))
    .filter(({ box }) => keep.has(box) && !box.nobbox && ["x", "y", "w", "h"].every((k) => LF.num(box[k]) !== null) && LF.num(box.w) && LF.num(box.h));
}

export const bboxOf = (box) => LF.normBbox({ x: LF.num(box.x), y: LF.num(box.y), w: LF.num(box.w), h: LF.num(box.h) });

export function problemOf(box) {
  const kind = toolOf(box);
  if (kind === "text") return LF.text(box.text).trim() ? null : "type the words that should appear there.";
  if (kind === "remove" || LF.text(box.desc).trim()) return null;
  return kind === "add" ? "say what should be there." : "say how it should look.";
}

export function problems(boxes) {
  return activeEdits(boxes).map(({ n, box }) => { const p = problemOf(box); return p && `Edit ${n} (${LABELS[toolOf(box)]}): ${p}`; }).filter(Boolean);
}

export function entryDesc(box) {
  const kind = toolOf(box), desc = LF.text(box.desc).trim();
  if (kind === "remove") return `Nothing stands here any more. Clean up any remains of the thing and its shadow: only ${bare(desc) || "the bare background"} continues there, sharp and clean, no new object.`;
  if (kind === "text") return `The text here now reads "${LF.text(box.text).trim()}"` + (desc ? `, ${bare(desc)}.` : ".");
  return sentence(desc);
}

function summary(edits) {
  const part = ({ box }) => {
    const kind = toolOf(box);
    if (kind === "remove") return "one thing taken away, its spot empty";
    if (kind === "text") return `the text "${LF.text(box.text).trim()}"`;
    return (kind === "add" ? "added: " : "changed: ") + bare(box.desc);
  };
  return "The same picture from image 1 with these changes: " + edits.map(part).join("; ") + ".";
}

export function buildCaption(boxes, instruction = "") {
  const edits = activeEdits(boxes), whole = squeeze(instruction);
  const ref = (desc) => [{ type: "background_reference", desc }];
  return { instruction_caption: {
    high_level_instruction: whole ? sentence(whole) : summary(edits),
    content_change_instructions: edits.map(({ box }) => ({ type: ENTRY_TYPES[toolOf(box)], bbox: bboxOf(box), desc: entryDesc(box) })),
    content_that_stay_the_same: whole ? ref("The people, the things and their places from image 1, apart from what is asked for.")
      : ref("Everything else of image 1 stays exactly as it is."),
    style_change_instructions: [],
    style_that_stay_the_same: whole ? [] : [{ type: "style_reference", desc: "The look, the colours and the light of image 1." }] } };
}

// ── reading one back (Paste, templates) ──

export function detectFormat(obj) {
  const c = obj && typeof obj === "object" && obj.instruction_caption;
  return c && typeof c === "object" && !Array.isArray(c) ? "edit" : null;
}

export function toLabels(boxes) {
  // Boxes of the Prompt Builders: their objects become "change" (they outline something), text stays text.
  // Strokes come from a pasted text: anything but lists of points is dropped, the box stays.
  const point = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => LF.num(v) !== null);
  return boxes.map((b) => {
    const out = { ...b, type: toolOf(b) };
    if (b.strokes !== undefined) {
      out.strokes = (Array.isArray(b.strokes) ? b.strokes : []).filter(Array.isArray).map((l) => l.filter(point)).filter((l) => l.length);
      if (!out.strokes.length || !(LF.num(b.brush) > 0)) { delete out.strokes; delete out.brush; }
    }
    return out;
  });
}

export function importLayout(obj) {
  // {boxes, scene}: the editor's own "_itl" boxes when present, else the entries that carry a bbox.
  const cap = obj.instruction_caption, boxes = [];
  for (const e of Array.isArray(cap.content_change_instructions) ? cap.content_change_instructions : []) {
    const nums = Array.isArray(e?.bbox) && e.bbox.length === 4 ? e.bbox.map(LF.num) : [];
    if (!nums.length || nums.some((v) => v === null)) continue;
    const [y1, x1, y2, x2] = nums, type = LF.text(e.type), box = { type: "change", text: "", desc: LF.text(e.desc), palette: [],
      x: x1 / 1000, y: y1 / 1000, w: (x2 - x1) / 1000, h: (y2 - y1) / 1000 };
    if (/_remove$/.test(type)) { box.type = "remove"; const m = box.desc.match(/shadow: only (.*) continues there, sharp and clean, no new object\.$/); box.desc = m && m[1] !== "the bare background" ? m[1] : ""; }
    else if (/text_/.test(type)) { box.type = "text"; const m = box.desc.match(/^The text here now reads "([\s\S]*?)"(?:, ([\s\S]*)|\.)$/); box.text = m ? m[1] : ""; box.desc = m ? (m[2] || "") : box.desc; }
    else if (/_add$/.test(type)) box.type = "add";
    boxes.push(box);
  }
  const side = LF.sidecarBoxes(obj), high = LF.text(cap.high_level_instruction);
  const own = /^The same picture from image 1 with these changes: /.test(high);
  return { boxes: side.length ? toLabels(side) : boxes, scene: { instruction: own ? "" : high, palette: [] } };
}

// ── brush ── strokes live on the box as fractions of the box, so moving and resizing it just works.

export function strokesToBox(lines, pen, aspect) {
  // lines: polylines in picture fractions; pen: width as a fraction of the picture's width; aspect = width / height.
  const all = lines.flat(), rx = pen / 2, ry = (pen / 2) * aspect;
  const x1 = Math.max(0, Math.min(...all.map((p) => p[0])) - rx), x2 = Math.min(1, Math.max(...all.map((p) => p[0])) + rx);
  const y1 = Math.max(0, Math.min(...all.map((p) => p[1])) - ry), y2 = Math.min(1, Math.max(...all.map((p) => p[1])) + ry);
  const w = x2 - x1, h = y2 - y1, r5 = (v) => Math.round(v * 1e5) / 1e5;
  return { x: x1, y: y1, w, h, brush: pen, strokes: lines.map((l) => l.map(([x, y]) => [r5((x - x1) / w), r5((y - y1) / h)])) };
}

export function boxToStrokes(b) {
  return (b.strokes || []).map((l) => l.map(([x, y]) => [b.x + x * b.w, b.y + y * b.h]));
}

export function thin(line, dist = 0.002) {
  // Drop points closer than `dist` to the last kept one (a stroke is saved in the workflow); both ends stay.
  const out = [];
  line.forEach((p, i) => {
    const last = out[out.length - 1];
    if (!last || i === line.length - 1 || Math.hypot(p[0] - last[0], p[1] - last[1]) >= dist) out.push(p);
  });
  return out;
}

// ── the soft fill of a Remove area ── the mirror of _membrane, for the small picture in "What the model gets".

export function softFill(px, hole, w, h) {
  // px: RGBA bytes or floats, hole: 1 where to fill. Returns a Float32Array [r, g, b] * w * h: colours run smoothly from
  // the edge of the hole to its middle, coarse to fine.
  const img = new Float32Array(w * h * 3), n = px.length / (w * h);
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) img[i * 3 + k] = px[i * n + k];
  return membrane(img, hole, w, h);
}

function membrane(img, hole, w, h) {
  let steps = 12;
  if (Math.max(w, h) <= 24) {
    const sum = [0, 0, 0]; let known = 0;
    for (let i = 0; i < w * h; i++) if (!hole[i]) { known++; for (let k = 0; k < 3; k++) sum[k] += img[i * 3 + k]; }
    for (let i = 0; i < w * h; i++) if (hole[i]) for (let k = 0; k < 3; k++) img[i * 3 + k] = known ? sum[k] / known : 128;
    steps = 300;
  } else {
    const W = (w + 1) >> 1, H = (h + 1) >> 1, c = new Float32Array(W * H * 3), m = new Float32Array(W * H), hole2 = new Uint8Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, j = (y >> 1) * W + (x >> 1);
      if (!hole[i]) { m[j]++; for (let k = 0; k < 3; k++) c[j * 3 + k] += img[i * 3 + k]; }
    }
    for (let j = 0; j < W * H; j++) { if (m[j]) for (let k = 0; k < 3; k++) c[j * 3 + k] /= m[j]; else hole2[j] = 1; }
    membrane(c, hole2, W, H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hole[y * w + x]) {
      const fx = Math.max(0, Math.min(W - 1, (x + 0.5) / 2 - 0.5)), fy = Math.max(0, Math.min(H - 1, (y + 0.5) / 2 - 0.5));
      const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), u = fx - x0, v = fy - y0;
      for (let k = 0; k < 3; k++) img[(y * w + x) * 3 + k] = (c[(y0 * W + x0) * 3 + k] * (1 - u) + c[(y0 * W + x1) * 3 + k] * u) * (1 - v) +
        (c[(y1 * W + x0) * 3 + k] * (1 - u) + c[(y1 * W + x1) * 3 + k] * u) * v;
    }
  }
  const at = []; for (let i = 0; i < w * h; i++) if (hole[i]) at.push(i);
  let next = new Float32Array(at.length * 3);
  for (let s = 0; s < steps; s++) {
    at.forEach((i, q) => {
      const x = i % w, y = (i - x) / w, l = x ? i - 1 : i, r = x < w - 1 ? i + 1 : i, t = y ? i - w : i, d = y < h - 1 ? i + w : i;
      for (let k = 0; k < 3; k++) next[q * 3 + k] = (img[l * 3 + k] + img[r * 3 + k] + img[t * 3 + k] + img[d * 3 + k]) / 4;
    });
    at.forEach((i, q) => { for (let k = 0; k < 3; k++) img[i * 3 + k] = next[q * 3 + k]; });
  }
  return img;
}
