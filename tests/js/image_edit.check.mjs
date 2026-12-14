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

t("thin keeps the ends and the shape of a slowly drawn curve", () => {
  const arc = Array.from({ length: 2001 }, (_, i) => [0.5 + 0.2 * Math.cos(i / 2000 * Math.PI), 0.5 + 0.2 * Math.sin(i / 2000 * Math.PI)]);
  const out = E.thin(arc);
  assert.ok(out.length > 100 && out.length < 400 && out[0] === arc[0] && out.at(-1) === arc.at(-1));
  assert.ok(Math.max(...out.map((p) => p[1])) > 0.69);
});

console.log(`\n${n} checks passed`);
