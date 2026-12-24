// tests/js/card_frame.check.mjs
// Checks for web/js/card_frame.js, the twin of nodes/card_frame.py. Run: node tests/js/card_frame.check.mjs
// The cases are the ones of tests/test_card_frame.py, and tests/card_cases.json is read by both.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../../web/js/card_core.js";
import * as F from "../../web/js/card_frame.js";
import * as LF from "../../web/js/layout_formats.js";

const file = (rel) => readFileSync(new URL("../../" + rel, import.meta.url), "utf8");
const CASES = JSON.parse(file("tests/card_cases.json"));
const layout = (name) => C.readLayout(file(`web/cards/layouts/${name}.json`)).layout;
const layoutOf = (field, [width_mm, height_mm] = [63.5, 88.9], more = {}) => {
  const read = C.readLayout({ format: "itl-card-layout", size: { width_mm, height_mm }, fields: [field], ...more });
  assert.ok(read.ok, read.error);
  return read.layout;
};
const elementsOf = (cap) => cap.compositional_deconstruction.elements;
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("which fields are panels by default", () => {
  assert.deepEqual(F.framePanels(layout("creature-duel")).map((p) => [p.name, p.kind]), [["art", "window"], ["name", "plate"], ["cost", "badge"],
    ["type", "plate"], ["rules", "plate"], ["[power] · [guard]", "plate"], ["[id] · Latent Realms · art: AI", "plate"]]);
  for (const [field, kind] of [[{ kind: "shape" }, "none"], [{ kind: "picture", fit: "fill" }, "none"], [{ kind: "statbar" }, "plate"], [{ kind: "list" }, "plate"],
    [{ kind: "shape", frame: "plate" }, "plate"], [{ kind: "text", frame: "none" }, "none"], [{ kind: "text", frame: "nonsense" }, "plate"],
    [{ kind: "text", frame: ["none"] }, "plate"], [{ kind: "text", frame: null }, "plate"]]) assert.equal(F.panelKind(field), kind, JSON.stringify(field));
});

t("the defaults are the ones of Python", () => {
  const { words, card_words, ground, colours, line, line_px, long } = CASES.frame_defaults;
  assert.deepEqual([F.PANEL_WORDS, F.CARD_WORDS, F.SKETCH_GROUND, F.SKETCH_COLOURS, F.SKETCH_LINE, F.SKETCH_LINE_PX, F.SKETCH_LONG],
    [words, card_words, ground, colours, line, line_px, long]);
});

t("the name of a panel", () => {
  for (const [field, name] of [[{ name: "n", label: "l", takes: "t" }, "n"], [{ label: "l", takes: "t" }, "l"], [{ label: "l" }, "l"], [{ takes: "t" }, "t"], [{}, "statbar"]]) {
    assert.equal(F.framePanels(layoutOf({ kind: "statbar", box: [0, 0, 1, 1], ...field }))[0].name, name);
  }
});

t("the panels of the other starters", () => {
  const kinds = (name) => F.framePanels(layout(name)).map((p) => p.kind);
  assert.deepEqual(new Set(kinds("oracle-deck")), new Set(["window", "plate"]));
  assert.ok(kinds("stat-battle").filter((kind) => kind === "plate").length >= 5 && !kinds("party-quiz").includes("window"));
  for (const name of ["oracle-deck", "stat-battle", "party-quiz", "monster-battle"]) {
    assert.equal(kinds(name).length, layout(name).fields.filter((f) => f.kind !== "shape").length, name);
  }
});

t("hidden fields and set fields", () => {
  const lay = layout("creature-duel"), words = 'a "parchment" box\n{with} braces';
  lay.fields[2].hide = true;                                          // the name
  lay.fields[6].frame = "none";                                       // the stats
  lay.fields[5].frameWords = words;
  const panels = F.framePanels(lay);
  assert.deepEqual(panels.map((p) => p.name), ["art", "cost", "type", "rules", "[id] · Latent Realms · art: AI"]);
  assert.deepEqual([panels[3].words, panels[0].words], [words, F.PANEL_WORDS.window]);
  assert.deepEqual(elementsOf(JSON.parse(F.frameBoxes(lay))).map((e) => e.desc), panels.map((p) => p.words));
  assert.deepEqual(F.framePanels({ ...lay, fields: lay.fields.filter((f) => f.kind === "shape") }), []);
});

t("a field shown only if is a panel, and overlapping ones stay apart", () => {
  const field = { kind: "text", takes: "a", showIf: "a", box: [0.1, 0.1, 0.5, 0.2] }, lay = layoutOf(field);
  lay.fields.push({ ...field, takes: "b", name: "over it" });
  assert.deepEqual(F.framePanels(lay).map((p) => [p.name, p.box]), [["a", field.box], ["over it", field.box]]);
});

t("boxes are held on the card", () => {
  const lay = layout("creature-duel");
  lay.fields = [{ kind: "text", takes: "a", box: [-0.2, 0.9, 0.5, 0.5] }, { kind: "text", takes: "b", box: [2, 2, 1, 1] }];
  assert.deepEqual(F.framePanels(lay).map((p) => p.box), [[0, 0.9, 0.3, 0.1]]);
});

t("the place of a panel, as in Python", () => {
  for (const { what, size, field, kind, box, bbox } of CASES.frame_boxes) {
    const lay = layoutOf(field, size), panels = F.framePanels(lay), elements = elementsOf(F.frameCaption(lay));
    assert.deepEqual(panels.map((p) => [p.kind, p.box]), kind ? [[kind, box]] : [], what);
    assert.deepEqual(elements.map((e) => [e.bbox, e.desc]), kind ? [[bbox, F.PANEL_WORDS[kind]]] : [], what);
  }
});

t("the words of a panel and of the whole frame, as in Python", () => {
  for (const { words, read } of CASES.frame_words) {
    const cap = JSON.parse(F.frameBoxes(layoutOf({ kind: "text", box: [0, 0, 1, 1], frameWords: words }, undefined, { frameWords: words })));
    assert.deepEqual([elementsOf(cap)[0].desc, cap.high_level_description], [read ?? F.PANEL_WORDS.plate, read ?? F.CARD_WORDS], JSON.stringify(words));
  }
  const long = layoutOf({ kind: "text", box: [0, 0, 1, 1], frameWords: "\u{1F409}".repeat(301) }, undefined, { frameWords: " " + "x".repeat(5000) });
  assert.equal(F.framePanels(long)[0].words, "\u{1F409}".repeat(300));
  assert.equal(F.frameCaption(long).high_level_description, "x".repeat(300));
});

t("the edges of the words", () => {
  // all that strip() in Python or trim() in JavaScript takes off, in both languages
  const edges = new Set([[9, 13], [0x1c, 0x20], [0x85, 0x85], [0xa0, 0xa0], [0x1680, 0x1680], [0x2000, 0x200a], [0x2028, 0x2029], [0x202f, 0x202f],
    [0x205f, 0x205f], [0x3000, 0x3000], [0xfeff, 0xfeff]].flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCharCode(from + i))));
  assert.equal(edges.size, 30);
  const lay = layoutOf({ kind: "text", box: [0, 0, 1, 1] });
  for (let code = 0; code < 0x10000; code++) {
    if (code >= 0xd800 && code < 0xe000) continue;
    const c = String.fromCharCode(code);
    lay.fields[0].frameWords = `${c}a${c}`;
    const [{ words }] = F.framePanels(lay);
    assert.ok((words === "a") === edges.has(c) && words === words.trim(), code.toString(16));
  }
  for (const c of edges) {
    lay.fields[0].frameWords = lay.frameWords = c;
    assert.deepEqual([F.frameCaption(lay).high_level_description, F.framePanels(lay)[0].words], [F.CARD_WORDS, F.PANEL_WORDS.plate], c.codePointAt(0).toString(16));
  }
});

t("the line around a badge", () => {
  assert.deepEqual([[100, 50], [9, 40], [8, 8], [7, 40], [40, 3], [2, 40], [1, 40]].map(([w, h]) => F.badgeLine(w, h)), [4, 4, 4, 3, 1, 1, 0]);
});

t("the size of the sketch", () => {
  assert.deepEqual(["creature-duel", "party-quiz", "oracle-deck"].map((name) => F.sketchSize(layout(name))), [[1120, 1568], [1568, 1120], [928, 1568]]);
  for (const [size, px] of [[[20, 300], [96, 1568]], [[70, 70], [1568, 1568]], [[2000, 0.5], [1568, 64]]]) {
    assert.deepEqual(F.sketchSize(layoutOf({ kind: "shape", box: [0, 0, 1, 1] }, size)), px);
  }
});

t("the boxes of a frame are no layout", () => {
  const lay = layout("creature-duel");
  assert.match(C.readLayout(F.frameBoxes(lay)).error, /^This is not a card layout but the boxes of a frame .*its output "layout"\.$/);
  assert.ok(C.readLayout({ ...lay, compositional_deconstruction: {} }).ok);              // a layout may have any key
});

t("the caption reads back as the same boxes: what the button sends is what frame_boxes holds", () => {
  const lay = layout("creature-duel");
  lay.frameWords = "an ornate fantasy card frame, ember red and gold";
  const cap = F.frameCaption(lay), panels = F.framePanels(lay);
  assert.deepEqual(JSON.parse(F.frameBoxes(lay)), cap);
  assert.equal(LF.detectFormat(cap), "ideogram");
  const { boxes, scene, converted } = LF.importLayout(cap, "ideogram", 1120, 1568);
  assert.deepEqual([scene.high_level_description, converted, boxes.length, panels.length], [lay.frameWords, false, 7, 7]);
  boxes.forEach((box, i) => {
    assert.deepEqual([box.type, box.desc], ["obj", panels[i].words]);
    [box.x, box.y, box.w, box.h].forEach((got, k) => assert.ok(Math.abs(got - panels[i].box[k]) <= 0.001 + 1e-9));
  });
  assert.deepEqual(elementsOf(F.frameCaption({ ...lay, fields: [] })), []);
});

console.log(`\n${n} checks passed`);
