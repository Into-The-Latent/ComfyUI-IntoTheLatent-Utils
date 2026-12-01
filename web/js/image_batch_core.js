/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
 *
 * Pure logic of the ITL Image Batch front-end (web/js/image_batch.js): the rows, the file name without its
 * ending, the three "Read from JSON" cases, the natural name order of Add Folder and the sentences of the
 * status line. Mirror of nodes/image_batch_core.py (parse_rows, stem, row_label, apply_prompts) - keep the two
 * in sync. The prompt list is the one ITL Prompt Batch reads (parsePrompts mirrors parse_prompts of
 * nodes/prompt_batch_core.py and web/js/prompt_batch.js), plus an optional "image" per entry.
 * No ComfyUI imports, so the functions can be checked outside the browser (tests/js/image_batch.check.mjs).
 */

export const PICTURE_EXTS = [".png", ".jpg", ".jpeg", ".webp"];

// Mirror of parse_rows. Empty text or [] is no rows. Returns { ok, rows } or { ok: false, error }.
export function parseRows(raw) {
  const text = (raw || "").trim();
  if (!text) return { ok: true, rows: [] };
  let data;
  try { data = JSON.parse(text); } catch (e) {
    return { ok: false, error: "The rows of ITL Image Batch are not valid JSON: " + e.message };
  }
  if (!Array.isArray(data)) return { ok: false, error: 'The rows of ITL Image Batch must be a JSON list, e.g. [{"name": "01.png"}, ...].' };
  const rows = [];
  for (let i = 0; i < data.length; i++) {
    const e = data[i], where = `Row ${i + 1}`;
    if (!e || typeof e !== "object" || Array.isArray(e)) return { ok: false, error: `${where}: each row must be an object with a 'name' field.` };
    if (typeof e.name !== "string" || !e.name.trim()) return { ok: false, error: `${where}: 'name' must be a non-empty string.` };
    const row = { name: e.name, subfolder: "", type: "input", positive: "", negative: "" };
    for (const key of ["subfolder", "positive", "negative"]) {
      if (e[key] == null) continue;
      if (typeof e[key] !== "string") return { ok: false, error: `${where}: '${key}' must be a string.` };
      row[key] = e[key];
    }
    if (e.source != null) {
      if (typeof e.source !== "string") return { ok: false, error: `${where}: 'source' must be a string.` };
      if (e.source.trim()) row.source = e.source;
    }
    rows.push(row);
  }
  return { ok: true, rows };
}

// The rows as they are saved in rows_json (only the keys Python reads; UI flags stay out).
export function serializeRows(rows) {
  return JSON.stringify(rows.map((r) => {
    const o = { name: r.name, subfolder: r.subfolder || "", type: "input", positive: r.positive || "", negative: r.negative || "" };
    if (r.source) o.source = r.source;
    return o;
  }));
}

// Mirror of stem: "07.png" -> "07", "a.b.png" -> "a.b"; a leading dot is not an ending.
export function stem(name) {
  const base = String(name || "").replace(/\\/g, "/").split("/").pop();
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

// Mirror of row_label: the name the user knows the picture by.
export const rowLabel = (row) => row.source || row.name;

const matchKey = (name) => stem(name).toLowerCase();

// Mirror of parse_prompts (Prompt Batch's list), keeping the optional "image" of each entry.
// Returns { ok, prompts: [{ positive, negative, image }] } or { ok: false, error }.
export function parsePrompts(raw) {
  const text = (raw || "").trim();
  if (!text) return { ok: false, error: "Prompt JSON is empty - paste a JSON array of prompts." };
  let data;
  try { data = JSON.parse(text); } catch (e) { return { ok: false, error: "Malformed JSON: " + e.message }; }
  if (data && typeof data === "object" && !Array.isArray(data) && Array.isArray(data.prompts)) data = data.prompts;
  if (!Array.isArray(data)) return { ok: false, error: 'Expected a JSON array of prompts, e.g. [{"positive": "..."}, ...].' };
  if (data.length === 0) return { ok: false, error: "Prompt list is empty - it needs at least one prompt." };
  const prompts = [];
  for (let i = 0; i < data.length; i++) {
    const entry = data[i], where = `Prompt #${i + 1}`;
    let positive, negative, image = null;
    if (typeof entry === "string") {
      positive = entry; negative = "";
    } else if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      positive = entry.positive ?? entry.prompt ?? "";
      negative = entry.negative ?? "";
      if (typeof positive !== "string") return { ok: false, error: `${where}: 'positive' must be a string.` };
      if (typeof negative !== "string") return { ok: false, error: `${where}: 'negative' must be a string.` };
      if (entry.image != null) {
        if (typeof entry.image !== "string") return { ok: false, error: `${where}: 'image' must be a string (a picture's file name).` };
        if (entry.image.trim()) image = entry.image;
      }
    } else {
      return { ok: false, error: `${where}: each entry must be an object with a 'positive' field (or a plain string).` };
    }
    if (!positive.trim()) return { ok: false, error: `${where}: 'positive' is empty.` };
    prompts.push({ positive, negative, image });
  }
  return { ok: true, prompts };
}

// Mirror of apply_prompts. Fills existing rows, never adds or removes any. Cases in this order: "name" (an entry
// names its picture), "all" (exactly one entry), "order". Returns { ok, rows, report } or { ok: false, error };
// report = { mode, filled, unmatched, extra_prompts, extra_rows }.
export function applyPrompts(rows, raw) {
  if (!rows.length) return { ok: false, error: "There are no rows yet - add pictures first, then read the prompts from JSON." };
  const parsed = parsePrompts(raw);
  if (!parsed.ok) return parsed;
  const prompts = parsed.prompts;
  const out = rows.map((r) => ({ ...r }));
  const report = { mode: "", filled: 0, unmatched: [], extra_prompts: 0, extra_rows: 0 };
  if (prompts.some((p) => p.image)) {
    report.mode = "name";
    const filled = new Set();
    prompts.forEach((p, k) => {
      if (!p.image) { report.unmatched.push(`#${k + 1}`); return; }
      const key = matchKey(p.image);
      let hit = false;
      out.forEach((r, i) => {
        if (matchKey(rowLabel(r)) !== key) return;
        r.positive = p.positive; r.negative = p.negative; filled.add(i); hit = true;
      });
      if (!hit) report.unmatched.push(p.image);
    });
    report.filled = filled.size;
  } else if (prompts.length === 1) {
    report.mode = "all";
    for (const r of out) { r.positive = prompts[0].positive; r.negative = prompts[0].negative; }
    report.filled = out.length;
  } else {
    report.mode = "order";
    const n = Math.min(prompts.length, out.length);
    for (let i = 0; i < n; i++) { out[i].positive = prompts[i].positive; out[i].negative = prompts[i].negative; }
    report.filled = n;
    report.extra_prompts = prompts.length - n;
    report.extra_rows = out.length - n;
  }
  return { ok: true, rows: out, report };
}

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// The status line after "Read from JSON".
export function describeReport(report) {
  const { mode, filled, unmatched, extra_prompts, extra_rows } = report;
  if (mode === "all") return `One prompt for all ${plural(filled, "row")}.`;
  if (mode === "name") {
    let s = `Filled ${plural(filled, "row")} by picture name.`;
    if (unmatched.length) s += ` ${plural(unmatched.length, "entry", "entries")} matched no row: ${unmatched.join(", ")}.`;
    return s;
  }
  let s = `Filled ${plural(filled, "row")} in order.`;
  if (extra_prompts) s += ` ${plural(extra_prompts, "prompt")} left over.`;
  if (extra_rows) s += ` ${plural(extra_rows, "row")} kept ${extra_rows === 1 ? "its" : "their"} text.`;
  return s;
}

// The status line of "Check for images". missingRows: 1-based numbers of rows whose picture is gone.
export function checkSummary(rows, missingRows = []) {
  const n = rows.length;
  if (!n) return { ok: false, text: 'No pictures yet - press "Add Images" or "Add Folder".' };
  const empty = [];
  rows.forEach((r, i) => { if (!String(r.positive || "").trim()) empty.push(i + 1); });
  let text = `${plural(n, "image")}, ${plural(n - empty.length, "prompt")}.`;
  if (empty.length) text += ` ${plural(empty.length, "row")} without a positive prompt (${listRows(empty)}).`;
  if (missingRows.length) text += ` ${plural(missingRows.length, "picture")} missing from the input folder (${listRows(missingRows)}) - add ${missingRows.length === 1 ? "it" : "them"} again.`;
  text += ` Set ComfyUI runs to ${n}.`;
  return { ok: !empty.length && !missingRows.length, text };
}

function listRows(nums) {
  const shown = nums.slice(0, 8).join(", ");
  return (nums.length === 1 ? "row " : "rows ") + shown + (nums.length > 8 ? ", ..." : "");
}

// Natural name order: "2.png" before "10.png", case ignored.
export const naturalCompare = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });

export const isPictureName = (name) => {
  const n = String(name || "").toLowerCase();
  return PICTURE_EXTS.some((ext) => n.endsWith(ext));
};

// Add Folder: the pictures directly in the picked folder (no subfolders), in natural name order. `files` are
// File-like objects with name and webkitRelativePath ("folder/01.png"; "folder/sub/02.png" is in a subfolder).
export function folderPictures(files) {
  return [...files]
    .filter((f) => String(f.webkitRelativePath || f.name).split("/").length <= 2 && isPictureName(f.name))
    .sort((a, b) => naturalCompare(a.name, b.name));
}
