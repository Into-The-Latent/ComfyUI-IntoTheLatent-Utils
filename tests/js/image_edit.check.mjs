// Checks for web/js/image_edit_core.js (the mirror of nodes/image_edit_core.py). Run: node tests/js/image_edit.check.mjs
// (not wired into pytest on purpose, see moss_style.check.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as E from "../../web/js/image_edit_core.js";

const G = JSON.parse(readFileSync(new URL("../golden_image_edit.json", import.meta.url), "utf8"));
const box = (type, o = {}) => ({ type, x: 0.25, y: 0.25, w: 0.25, h: 0.25, desc: "", text: "", ...o });
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("caption equals the golden file the Python side is checked against, key order included", () => {
  assert.equal(JSON.stringify(E.buildCaption(G.boxes)), JSON.stringify(G.caption));
  assert.equal(JSON.stringify(E.buildCaption(G.boxes.slice(0, 1), G.instruction)), JSON.stringify(G.whole));
});

t("problems name the edit by its number in the editor", () => {
  assert.deepEqual(E.problems([box("add", { desc: "off", disabled: true }), box("add"), box("change", { desc: " " }), box("text"), box("remove")]), [
    "Edit 2 (Add): say what should be there.", "Edit 3 (Change): say how it should look.", "Edit 4 (Text): type the words that should appear there."]);
});

t("a caption read back gives the same caption", () => {
  const back = E.importLayout(G.caption);
  assert.deepEqual(back.boxes.map((b) => b.type), ["add", "text", "change", "remove", "remove", "text"]);
  assert.equal(back.scene.instruction, "");
  assert.equal(JSON.stringify(E.buildCaption(back.boxes).instruction_caption.content_change_instructions),
    JSON.stringify(G.caption.instruction_caption.content_change_instructions));
  assert.equal(E.importLayout(G.whole).scene.instruction, "Make it a snowy night.");
});

t("the sidecar brings strokes and switched-off edits back", () => {
  const back = E.importLayout({ ...G.caption, _itl: { v: 1, boxes: G.boxes } });
  assert.equal(back.boxes.length, G.boxes.length);
  assert.deepEqual(back.boxes[4].strokes, G.boxes[4].strokes);
});

t("only an instruction caption is ours", () => {
  assert.equal(E.detectFormat(G.caption), "edit");
  for (const o of [null, [], {}, { items: [] }, { compositional_deconstruction: {} }, { instruction_caption: [] }]) assert.equal(E.detectFormat(o), null);
  assert.deepEqual(E.toLabels([{ type: "obj" }, { type: "character" }, { type: "text" }, { type: "remove" }]).map((b) => b.type), ["change", "change", "text", "remove"]);
});

t("a caption from elsewhere: line breaks and quotes in the words, broken strokes", () => {
  const b = box("text", { text: "TWO\nLINES", desc: 'gold, like "old" signs' });
  const back = E.importLayout(E.buildCaption([b])).boxes[0];
  assert.equal(back.text, b.text); assert.equal(back.desc, b.desc + ".");
  const ok = [[0, 0], [1, 1]];
  for (const [strokes, want] of [["x", undefined], [[null, 3], undefined], [[[[0, "a"]]], undefined], [[ok, "x", [[0]]], [ok]]])
    assert.deepEqual(E.toLabels([box("remove", { strokes, brush: 0.1 })])[0].strokes, want);
  assert.equal(E.toLabels([box("remove", { strokes: [ok] })])[0].strokes, undefined);      // no pen width
});

t("strokes to a box and back, also after the box was moved", () => {
  const lines = [[[0.2, 0.5], [0.4, 0.6]], [[0.3, 0.3]]];
  const b = E.strokesToBox(lines, 0.1, 2);
  for (const [k, v] of Object.entries({ x: 0.15, y: 0.2, w: 0.3, h: 0.5 })) assert.ok(Math.abs(b[k] - v) < 1e-9, k);
  const near = (p, q) => p.forEach((l, i) => l.forEach((pt, j) => pt.forEach((v, k) => assert.ok(Math.abs(v - q[i][j][k]) < 1e-4))));
  near(E.boxToStrokes(b), lines);
  near(E.boxToStrokes({ ...b, x: b.x + 0.1 }), lines.map((l) => l.map(([x, y]) => [x + 0.1, y])));
  const edge = E.strokesToBox([[[0, 0], [1, 1]]], 0.1, 1);
  assert.deepEqual([edge.x, edge.y, edge.w, edge.h], [0, 0, 1, 1]);
});

t("the soft fill continues a wall with a light fall-off", () => {
  const w = 120, h = 80, px = new Float32Array(w * h * 4), hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, inside = x >= 40 && x < 70 && y >= 25 && y < 55;
    px.set(inside ? [255, 0, 0, 255] : [x * 2, x * 2, x * 2, 255], i * 4); hole[i] = inside ? 1 : 0;
  }
  const out = E.softFill(px, hole, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) assert.ok(Math.abs(out[(y * w + x) * 3 + k] - x * 2) < 3, `${x},${y}`);
  assert.ok(E.softFill(new Uint8ClampedArray(30 * 30 * 4), new Uint8Array(900).fill(1), 30, 30).every(Number.isFinite));
});

t("the soft fill gives the colours of the Python core, at an odd size and at the border", () => {
  const g = JSON.parse(readFileSync(new URL("../golden_soft_fill.json", import.meta.url), "utf8")), { w, h } = g;
  const px = new Float32Array(w * h * 3), hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; hole[i] = (y >= 10 && y < 41 && x >= 33 && x < 70) || (y >= 50 && x < 12) ? 1 : 0;
    px.set(hole[i] ? [1, 1, 1] : [x / w, y / h, (x + y) / (w + h)], i * 3);
  }
  const out = E.softFill(px, hole, w, h);
  for (const [[y, x], want] of g.points) want.forEach((v, k) => assert.ok(Math.abs(out[(y * w + x) * 3 + k] - v) < 0.01, `${y},${x}: ${out[(y * w + x) * 3 + k]} / ${v}`));
});

t("thin keeps the ends and the shape of a slowly drawn curve", () => {
  const arc = Array.from({ length: 2001 }, (_, i) => [0.5 + 0.2 * Math.cos(i / 2000 * Math.PI), 0.5 + 0.2 * Math.sin(i / 2000 * Math.PI)]);
  const out = E.thin(arc);
  assert.ok(out.length > 100 && out.length < 400 && out[0] === arc[0] && out.at(-1) === arc.at(-1));
  assert.ok(Math.max(...out.map((p) => p[1])) > 0.69);
});

console.log(`\n${n} checks passed`);
