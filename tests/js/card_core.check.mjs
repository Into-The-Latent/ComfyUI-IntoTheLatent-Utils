// tests/js/card_core.check.mjs
// Checks for web/js/card_core.js, the twin of nodes/card_core.py. Run: node tests/js/card_core.check.mjs
// The cases are the ones of tests/test_card_core.py, and tests/card_cases.json is read by both.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as C from "../../web/js/card_core.js";

const file = (rel) => readFileSync(new URL("../../" + rel, import.meta.url), "utf8");
const CASES = JSON.parse(file("tests/card_cases.json"));
const layout = (name) => C.readLayout(file(`web/cards/layouts/${name}.json`)).layout;
const halfEm = (kind, text, px) => text.length * px * 0.5;
const stepped = (kind, text, px) => text.length * C.halfUp(px * 0.25);         // letters of whole pixels, as Pillow sets small text
// The same numbers in every run: next(5) is a whole number from 0 to 4.
const randomNumbers = (seed) => (below) => { seed = seed * 16807 % 2147483647; return seed % below; };
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("starter layouts are read, sizes in pixels", () => {
  for (const name of C.STARTERS) {
    const lay = layout(name);
    assert.ok(lay.fields.every((f) => C.KINDS.includes(f.kind) && f.box.length === 4), name);
  }
  assert.deepEqual(C.cardPx(layout("creature-duel")), [750, 1050]);
  assert.deepEqual(C.cardPx(layout("creature-duel"), 600), [1500, 2100]);
  assert.deepEqual(C.cardPx(layout("oracle-deck")), [827, 1417]);
});

t("columns in order of first use", () => {
  assert.deepEqual(C.layoutColumns(layout("creature-duel")), ["frame", "art", "name", "cost", "type", "rules", "power", "guard", "id"]);
  assert.deepEqual(C.layoutColumns(layout("stat-battle")), ["team", "name", "art", "power", "speed", "magic", "defence", "wits", "id"]);
  assert.deepEqual(C.layoutColumns(layout("party-quiz")), ["category", "id", "question", "answer"]);
});

t("field text, shown, pick, colours, fills", () => {
  const f = { kind: "text", takes: "[power] / [guard]", showIf: "power", box: [0, 0, 1, 1] };
  assert.equal(C.fieldText(f, { power: "5", guard: "4" }), "5 / 4");
  assert.equal(C.fieldText({ takes: "[id] · x" }, {}), " · x");
  assert.ok(C.fieldShown(f, { power: "5" }) && !C.fieldShown(f, { power: " " }) && !C.fieldShown({ hide: true }, {}));
  assert.equal(C.pick({ col: "team", map: { Fire: "#9b2c1f" } }, { team: "Ice" }, "#555"), "#555");
  assert.deepEqual(C.parseColour("#e2c17866"), [226, 193, 120, 102]);
  assert.deepEqual(C.parseColour("#0000"), [0, 0, 0, 0]);
  assert.deepEqual(C.parseFill("linear-gradient(#0000, #000000e0 55%)"),
    { kind: "gradient", angle: 180, stops: [[[0, 0, 0, 0], 0], [[0, 0, 0, 224], 0.55]] });
});

t("a broken layout gives a sentence, unknown keys stay", () => {
  const ok = { format: "itl-card-layout", version: 1, name: "x", size: { width_mm: 63.5, height_mm: 88.9 }, fields: [] };
  const lay = C.readLayout(ok).layout;
  assert.deepEqual([lay.size.dpi, lay.size.corner_mm, lay.size.bleed_mm, lay.size.safe_mm, lay.background], [300, 3, 3, 3, "#ffffff"]);
  assert.equal(C.readLayout({ ...ok, extra: 7 }).layout.extra, 7);
  for (const [change, words] of [[{ format: "something" }, /not a card layout/], [{ version: 2 }, /newer/],
    [{ fields: [{ kind: "hologram", box: [0, 0, 1, 1] }] }, /field 1.*hologram/], [{ fields: [{ kind: "text" }] }, /field 1.*box/], [{ size: {} }, /size/]]) {
    assert.match(C.readLayout({ ...ok, ...change }).error, words);
  }
  assert.match(C.readLayout("{nope").error, /not valid JSON/);
});

t("a deck is read in four forms", () => {
  const card = { id: 1, name: "Drake", power: null };
  const deck = { format: "itl-card-deck", version: 1, name: "d", layout: "creature-duel", cards: [card] };
  for (const raw of [card, [card], { cards: [card] }, deck]) {
    assert.deepEqual(C.readDeck(JSON.stringify(raw)).deck.cards, [{ id: "1", name: "Drake", power: "" }]);
  }
  assert.deepEqual(C.readDeck("").deck.cards, []);
  assert.match(C.readDeck(JSON.stringify([3])).error, /card 1/);
});

t("runs and paragraphs", () => {
  assert.deepEqual(C.parseRuns("Deal **2** damage {ember} to *all*"),
    [["text", "Deal "], ["bold", "2"], ["text", " damage "], ["icon", "ember"], ["text", " to "], ["italic", "all"]]);
  assert.deepEqual(C.parseRuns("a { b {} c { } d"), [["text", "a { b {} c { } d"]]);
  assert.deepEqual(C.splitParagraphs("**Swift.** Deals 2.\n\n*The sky is not blue.*\n").map((p) => p.flavour), [false, true]);
});

t("fitting gives what Python gives", () => {
  for (const c of CASES.fit_line) assert.deepEqual(C.fitLine(c.text, c.width, c.start_px, halfEm), [c.px, c.shrunk], JSON.stringify(c));
  for (const c of CASES.fit_line_stepped) assert.deepEqual(C.fitLine(c.text, c.width, c.start_px, stepped), [c.px, c.shrunk], JSON.stringify(c));
  for (const c of CASES.fit_block) {
    const r = C.fitBlock(C.splitParagraphs(c.text), c.width, c.height, c.max_px, c.min_px, c.step, halfEm);
    assert.deepEqual([r.px, r.fits], [c.px, c.fits], JSON.stringify(c));
    assert.deepEqual(r.lines.map((l) => l.units.map((u) => u[1])), c.lines, JSON.stringify(c));
  }
});

t("a layout written and read again is the same, unknown keys kept, number lists on one line", () => {
  for (const name of C.STARTERS) {
    const text = file(`web/cards/layouts/${name}.json`);
    assert.deepEqual(JSON.parse(C.writeLayout(C.readLayout(text).layout)), JSON.parse(text), name);
  }
  const out = C.writeLayout({ ...C.readLayout(file("web/cards/layouts/oracle-deck.json")).layout, mine: { a: 1 } });
  assert.equal(JSON.parse(out).mine.a, 1);
  const framed = layout("creature-duel");                             // what a frame is made of
  Object.assign(framed.fields[2], { frame: "badge", frameWords: "a disc" });
  framed.frameWords = "red and gold";
  const again = C.readLayout(C.writeLayout(framed)).layout;
  assert.deepEqual([again.frameWords, again.fields[2].frame, again.fields[2].frameWords], ["red and gold", "badge", "a disc"]);
  assert.match(out, /"box": \[0, 0, 1, 1\]/);
});

t("marks in a paragraph give what Python gives", () => {
  for (const c of CASES.parse_runs) {
    assert.deepEqual(C.parseRuns(c.text), c.runs, c.text);
    assert.deepEqual(C.splitParagraphs(c.text).map((p) => p.flavour), [c.flavour], c.text);
  }
});

t("made-up lines are read as in Python", () => {
  const { bits, stamps } = CASES.made_up_lines, next = randomNumbers(7);
  assert.deepEqual(stamps.map(() => C.cardStamp({ lines: Array.from({ length: 100 }, () => {
    const line = Array.from({ length: 1 + next(9) }, () => bits[next(bits.length)]).join("");
    return C.splitParagraphs(line).map(({ runs, flavour }) => `${line} -> ${Number(flavour)} ${runs.map(([kind, text]) => `${kind}:${text}`).join("|")}`);
  }).flat().join("\n") })), stamps);
});

const layoutWith = (field) => ({ format: "itl-card-layout", size: { width_mm: 63.5, height_mm: 88.9 },
  fields: [{ kind: "shape", box: [0, 0, 1, 1] }, { kind: "text", takes: "name", box: [0, 0, 1, 0.1], ...field }] });

t("a wrong value in a field names the field and the key", () => {
  for (const c of CASES.layout_errors) {
    const r = C.readLayout(layoutWith(c.field));
    assert.equal(r.ok, false, JSON.stringify(c));
    for (const word of c.words) assert.ok(r.error.includes(word), `${JSON.stringify(c)}: ${r.error}`);
  }
  // whole sentences, as Python gives them
  assert.equal(C.readLayout(layoutWith({ color: "red" })).error,
    'The card layout has a problem in field 2 (name): "color": "red" is not a colour - write it as "#rrggbb" or "#rrggbbaa".');
  assert.equal(C.readLayout(layoutWith({ scale: 62 })).error,
    'The card layout has a problem in field 2 (name): "scale" must be above 0 and at most 2 - it is the text size as a part of the box height.');
  assert.equal(C.readLayout(layoutWith({ cols: [0.5, -0.1] })).error,
    'The card layout has a problem in field 2 (name): every number of "cols" must be 0 or more.');
  assert.match(C.readLayout({ ...layoutWith({}), background: "white" }).error, /"background": "white" is not a colour/);
  assert.ok(C.readLayout({ ...layoutWith({ scale: 2, weight: 1000, max: 0.5, min: 0.5, lineW: 0, borderW: 0, radius: 0, cols: [0, 1],
    fill: "linear-gradient(#fff, #000)", color: "", line: null, border: "", fillBy: { col: "a", map: { x: "linear-gradient(#fff, #000)", y: "" } } }),
    background: "linear-gradient(#fff, #000)" }).ok);
});

t("a wrong value outside the fields is named", () => {
  for (const c of CASES.layout_errors_top) {
    const r = C.readLayout({ ...layoutWith({}), ...c.change });
    assert.equal(r.ok, false, JSON.stringify(c));
    for (const word of c.words) assert.ok(r.error.includes(word), `${JSON.stringify(c)}: ${r.error}`);
  }
});

t("a text that is JSON and no object is no layout", () => {
  for (const text of ["3", "null", "[1]", '"compositional_deconstruction"', "true"]) {
    assert.deepEqual(C.readLayout(text), { ok: false, error: 'This is not a card layout: a layout file says "format": "itl-card-layout".' }, text);
  }
});

t("where a problem is uses texts only", () => {
  for (const [field, words] of [[{ name: { toString: 1 } }, 'field 2 (name): "name" must be a text.'],
    [{ name: 5, takes: null }, 'field 2 (text): "name" must be a text.'], [{ takes: 5 }, 'field 2 (text): "takes" must be a text.'],
    [{ name: "Rules", max: 501 }, 'field 2 (Rules): "max" must be above 0 and at most 500.']]) {
    assert.equal(C.readLayout(layoutWith(field)).error, `The card layout has a problem in ${words}`);
  }
});

t("the largest sizes are read", () => {
  const { size } = C.readLayout({ ...layoutWith({ max: 500, min: 500, lineW: 200, borderW: 200, radius: 100, box: [-4, -4, 4, 4] }),
    size: { width_mm: 2000, height_mm: 2000, dpi: 2400, name: null } }).layout;
  assert.deepEqual([size.width_mm, size.height_mm, size.dpi], [2000, 2000, 2400]);
  assert.match(C.readLayout(layoutWith({ max: 4000 })).error, /"max"/);
});

t("a layout has at most 200 fields", () => {
  const fields = (count) => ({ ...layoutWith({}), fields: Array(count).fill({ kind: "shape", box: [0, 0, 1, 1] }) });
  assert.equal(C.readLayout(fields(200)).layout.fields.length, 200);
  assert.match(C.readLayout(fields(201)).error, /200/);
});

t("the texts of a field have at most 2000 characters", () => {
  for (const key of ["takes", "showIf", "label", "name"]) {
    for (const letter of ["a", "\u{1F409}"]) {                          // an emoji is one character in both languages
      assert.equal(C.readLayout(layoutWith({ [key]: letter.repeat(2000) })).layout.fields[1][key], letter.repeat(2000));
      const { error } = C.readLayout(layoutWith({ [key]: letter.repeat(2001) }));
      assert.match(error, new RegExp(`field 2.*"${key}".*2000`));
      assert.ok([...error].length < 300, error);                        // a sentence, not the whole text
    }
  }
});

t("JSON that Python cannot hold is refused with a sentence too", () => {
  const withWidth = (value) => `{"format": "itl-card-layout", "size": {"width_mm": ${value}, "height_mm": 88.9}, "fields": []}`;
  const lists = "[".repeat(100000) + "]".repeat(100000);
  for (const read of [C.readLayout(withWidth("9".repeat(5000))), C.readLayout(withWidth(lists)), C.readLayout(lists)]) {
    assert.equal(read.ok, false);
    assert.match(read.error, /^The |^This /);
  }
  assert.equal(C.readLayout(`{"name": ${lists}, ${withWidth(63.5).slice(1)}`).error, "The card layout is not valid JSON: it is nested too deeply.");
  assert.equal(C.readDeck(`[{"power": ${lists}}]`).error, "The deck is not valid JSON: it is nested too deeply.");
});

t("a text is cut to a number of characters", () => {
  assert.deepEqual(C.cutText("abcd", 4), ["abcd", false]);
  assert.deepEqual(C.cutText("abcde", 4), ["abcd", true]);
  assert.deepEqual(C.cutText("ab\u{1F409}\u{1F409}", 4), ["ab\u{1F409}\u{1F409}", false]);       // characters, as Python counts them
  assert.deepEqual(C.cutText("ab\u{1F409}\u{1F409}c", 3), ["ab\u{1F409}", true]);
});

t("NaN and Infinity are no JSON", () => {
  for (const word of ["NaN", "Infinity", "-Infinity"]) {
    assert.match(C.readLayout(`{"format": "itl-card-layout", "size": {"width_mm": ${word}, "height_mm": 88.9}, "fields": []}`).error, /The card layout is not valid JSON/);
    assert.match(C.readDeck(`[{"power": ${word}}]`).error, /The deck is not valid JSON/);
  }
});

t("fitting a line does not walk", () => {
  let calls = 0;
  assert.deepEqual(C.fitLine("aaaaaaaaaa", 100, 1000000, (...a) => { calls++; return halfEm(...a); }), [20, true]);
  assert.ok(calls < 100, String(calls));
});

t("stats, labels, rounding, filled fields", () => {
  assert.deepEqual(["88", " 12 ", "7,5", "7.5", "0", "150", "-3"].map(C.statPart), [0.88, 0.12, 0.075, 0.075, 0, 1, 0]);
  assert.deepEqual(["", "strong", "88%", "88/100", "1e3", "nan", "1.2.3"].map(C.statPart), Array(7).fill(null));
  assert.equal(C.cardLabel({ name: "Two\nLines  here" }, 0), "Two Lines here");
  assert.equal(C.cardLabel({ id: "014", question: "?" }, 0), "014");
  assert.equal(C.cardLabel({}, 4), "card 5");
  assert.deepEqual([0.5, 1.5, 2.5, 412.5, 2.4999].map(C.halfUp), [1, 2, 3, 413, 2]);
  assert.equal(C.cardPx({ size: { width_mm: 69.85, height_mm: 95.25, dpi: 300 } }, 150)[0], 413);
  assert.ok(C.fieldFilled({ takes: "[a] / [b]" }, { b: "2" }) && !C.fieldFilled({ takes: "[a] / [b]" }, { a: " " }));
  assert.equal(C.lineWidth(Array(10).fill(["text", "a"]), 1, () => 0.1), 0.9999999999999999);      // a plain loop, as in Python
  const paragraphs = C.splitParagraphs("aaaa bbbb cccc\n*dddd*");
  assert.ok(Math.abs(C.blockHeight(C.fitBlock(paragraphs, 100, 100, 20, 10, 0.25, halfEm).lines, paragraphs, 20) - 97) < 1e-9);
});

t("names of a plain object are no columns and no colours", () => {
  assert.equal(C.fieldText({ takes: "constructor" }, {}), "");
  assert.equal(C.fieldText({ takes: "[toString]!" }, {}), "!");
  assert.equal(C.pick({ col: "a", map: {} }, { a: "constructor" }, "#111"), "#111");
  assert.equal(C.cardLabel(C.readDeck('{"__proto__": "x", "name": "Drake"}').deck.cards[0], 0), "Drake");
  assert.equal(C.fieldText({ takes: "__proto__" }, C.readDeck('{"__proto__": "x"}').deck.cards[0]), "x");
});

t("file names are made safe", () => {
  assert.equal(C.safeName("My duel"), "My duel");
  assert.equal(C.safeName("a/b\\c:d*e?f\"g<h>i|j"), "a_b_c_d_e_f_g_h_i_j");
  assert.equal(C.safeName("../../x"), "x");
  assert.equal(C.safeName("  ..  "), "untitled");
  assert.equal(C.safeName("con"), "con_");
  assert.equal(C.safeName("x".repeat(200)).length, 80);
  assert.equal(C.safeName("layout.json"), "layout");
});

t("the same JSON in another order of spaces is the same", () => {
  assert.ok(C.sameJson('{"a": [1, 2]}', '{\n  "a": [1,2]\n}'));
  assert.ok(!C.sameJson('{"a": 1}', '{"a": 2}') && !C.sameJson("{nope", "{}"));
});

t("sizes: the six, their label, a standard size and turning", () => {
  assert.deepEqual(C.STANDARD_SIZES.map((s) => [s.key, s.width_mm, s.height_mm]),
    [["poker", 63.5, 88.9], ["bridge", 57, 89], ["tarot", 70, 120], ["mini", 44, 63], ["square", 70, 70], ["jumbo", 88.9, 127]]);
  const lay = layout("creature-duel");
  assert.equal(C.sizeLabel(lay), "Poker 63.5 x 88.9 mm");
  const tarot = C.setStandardSize(lay, "tarot");
  assert.deepEqual([tarot.size.name, tarot.size.width_mm, tarot.size.height_mm], ["Tarot", 70, 120]);
  assert.equal(lay.size.width_mm, 63.5);                                        // the given layout is not changed
  const turned = C.turnCard(lay);
  assert.deepEqual([turned.size.width_mm, turned.size.height_mm], [88.9, 63.5]);
  assert.equal(C.sizeLabel(turned), "Poker 88.9 x 63.5 mm");
  assert.equal(C.sizeLabel({ size: { name: "Custom", width_mm: 80, height_mm: 80 } }), "Custom 80 x 80 mm");
});

t("boxes in millimetres, held on the card, snapped", () => {
  const lay = layout("creature-duel");
  assert.deepEqual(C.boxToMm([0.085, 0.568, 0.83, 0.052], lay).map((v) => Math.round(v * 10) / 10), [5.4, 50.5, 52.7, 4.6]);
  const back = C.mmToBox([5.4, 50.5, 52.7, 4.62], lay);
  assert.ok(Math.abs(back[0] - 0.085) < 0.001 && Math.abs(back[3] - 0.052) < 0.001);
  assert.deepEqual(C.holdBox([-0.2, 0.5, 0.5, 0.5]), [0, 0.5, 0.5, 0.5]);
  assert.deepEqual(C.holdBox([0.9, 0.9, 0.5, 0.5]), [0.5, 0.5, 0.5, 0.5]);
  assert.deepEqual(C.holdBox([0.1, 0.1, 0, -1]), [0.1, 0.1, 0.02, 0.015]);
  const snapped = C.boxToMm(C.snapBox([0.0861, 0.5699, 0.8312, 0.0529], lay, 0.5), lay);
  assert.deepEqual(snapped, [5.5, 50.5, 53, 4.5]);
});

t("moving a box keeps its size", () => {
  const near = (box, want) => box.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-9, `${box} is not ${want}`));
  near(C.moveBox([0.1, 0.5, 0.8, 0.004], 0, 0.01), [0.1, 0.51, 0.8, 0.004]);                    // a thin line stays thin
  near(C.moveBox([0.1, 0.5, 0.8, 0.004], 0.5, 0.9), [0.2, 0.996, 0.8, 0.004]);                  // held on the card
  near(C.moveBox([-0.05, -0.04, 1.1, 1.08], 0.3, -0.3), [0, -0.08, 1.1, 1.08]);                  // bigger than the card: it keeps covering it
  near(C.moveBox([0.2, 0.2, 0.3, 0.3], -1, -1), [0, 0, 0.3, 0.3]);
});

t("a new field of each kind takes a new column", () => {
  const lay = layout("creature-duel");
  assert.equal(C.newField("text", lay).takes, "new_text");
  assert.equal(C.newField("picture", lay).takes, "new_picture");
  assert.equal(C.newField("shape", lay).takes, undefined);
  assert.deepEqual(C.newField("textblock", lay).box, [0.25, 0.4, 0.5, 0.2]);
  assert.deepEqual(C.newField("text", lay).box, [0.25, 0.4, 0.5, 0.08]);
  const twice = { ...lay, fields: [...lay.fields, C.newField("text", lay)] };
  assert.equal(C.newField("text", twice).takes, "new_text_2");
});

t("undo and redo", () => {
  const h = C.makeHistory(3);
  for (const s of ["a", "b", "c", "d"]) h.push(s);
  assert.equal(h.undo(), "c"); assert.equal(h.undo(), "b"); assert.equal(h.undo(), null);   // only 3 are kept
  assert.equal(h.redo(), "c"); h.push("x");
  assert.ok(!h.canRedo() && h.canUndo());
  h.push("x"); assert.equal(h.undo(), "c");                                                 // the same state twice counts once
});

t("file names: more that Windows does not take", () => {
  assert.equal(C.safeName("CON"), "CON_");
  assert.equal(C.safeName("com1.old"), "com1_.old");
  assert.equal(C.safeName("a\nb"), "a_b");
  assert.equal(C.safeName(".json"), "untitled");
  assert.equal(C.safeName("x".repeat(79) + "\u{1F409}y"), "x".repeat(79));      // no half of an emoji at the cut
  assert.equal(C.safeName(null), "untitled");
  for (const name of ["My duel", "con", "a/b", "../../x", "com1.old", "x".repeat(200)]) {
    assert.equal(C.safeName(C.safeName(name)), C.safeName(name), name);         // a safe name stays as it is
  }
});

t("a percent sign cannot stay in a file name", () => {
  assert.equal(C.safeName("a%2f..%2f..%2fvictim"), "a_2f.._2f.._2fvictim");
  assert.equal(C.safeName("50% off"), "50_ off");
  assert.equal(C.safeName("%"), "_");
});

t("only a name that is safe as it stands is a file's name", () => {
  for (const name of ["my-duel", "My duel 2", "🐉 drake", "con_"]) assert.equal(C.isSafeName(name), true, name);
  for (const name of ["../../../victim", "a/b", "a%2fb", "con", "x.json", " x", "", 5, null, { a: 1 }, ["x"]]) assert.equal(C.isSafeName(name), false, JSON.stringify(name));
});

t("a safe name stays safe when it is made safe again", () => {
  for (const name of ["x.json.json", "x.json.json.json", "a.JSON. .json", "x".repeat(78) + ".json.json", " lead", "50% off", "../x", "con", "con.txt",
    "x".repeat(75) + ".json-and-more", "con." + "x".repeat(90), "con" + " ".repeat(90) + "x"]) {
    const once = C.safeName(name);
    assert.equal(C.isSafeName(once), true, `${name} -> ${once}`);
    assert.equal(C.safeName(once), once, name);
  }
  assert.equal(C.safeName("x.json.json"), "x");
});

t("a file that is there may be opened and removed unless its name could leave the folder", () => {
  for (const name of ["x.json", " lead", "x".repeat(90), "my-duel", "con"]) assert.equal(C.isListedName(name), true, name);
  for (const name of ["50% off", "a/b", "a\\b", "a:b", "..", ".", "", "a\u0000b", "a\nb", "a\u0085b", 5, null]) assert.equal(C.isListedName(name), false, JSON.stringify(name));
});

t("the same JSON with its keys in another order is the same, a list in another order is not", () => {
  assert.ok(C.sameJson('{"a": 1, "b": {"c": null}}', '{"b": {"c": null}, "a": 1.0}'));
  assert.ok(!C.sameJson("[1, 2]", "[2, 1]") && !C.sameJson('{"a": 1}', '{"a": 1, "b": 2}') && !C.sameJson("[]", "{}"));
  assert.ok(!C.sameJson('{"a": null}', '{"b": null}') && !C.sameJson("{nope", "{nope"));
});

t("a turned card stays turned with another standard size", () => {
  const turned = C.setStandardSize(C.turnCard(layout("creature-duel")), "mini");
  assert.deepEqual([turned.size.width_mm, turned.size.height_mm, turned.size.dpi], [63, 44, 300]);
  assert.equal(C.sizeLabel({ size: { name: "Poker", width_mm: 60, height_mm: 88.9 } }), "Custom 60 x 88.9 mm");
});

t("the pack's fonts and samples that the page names are there", () => {
  const listing = (dir) => readdirSync(new URL("../../web/cards/" + dir, import.meta.url));
  for (const files of Object.values(C.FIRST_FONTS)) for (const f of Object.values(files)) assert.ok(listing("fonts").includes(f), f);
  for (const [dir, ending] of [["art", ".jpg"], ["frames", ".jpg"], ["icons", ".png"]]) {
    assert.deepEqual(C.SAMPLE_NAMES[dir].map((n) => n + ending), listing("samples/" + dir).sort(), dir);
  }
  assert.deepEqual(C.STARTERS.map((n) => n + ".json").sort(), listing("layouts").sort());
  assert.deepEqual(C.STARTER_DECKS.map((n) => n + ".json").sort(), listing("decks").sort());
});

t("units, limits, pixels with bleed", () => {
  const near = (got, want, about) => assert.ok(Math.abs(got - want) < 1e-9, `${about}: ${got} is not ${want}`);
  for (const [text, number] of CASES.numbers) assert.equal(C.parseNumber(text), number, String(text));
  for (const [value, unit, dpi, mm] of CASES.to_mm) near(C.toMm(value, unit, dpi), mm, `${value} ${unit}`);
  for (const [mm, unit, dpi, value] of CASES.from_mm) near(C.fromMm(mm, unit, dpi), value, `${mm} mm in ${unit}`);
  for (const [width, height, good] of CASES.size_ok) assert.equal(C.sizeOk(width, height), good, `${width} x ${height}`);
  assert.deepEqual(C.SIZE_LIMITS_MM, [20, 300]);
  const lay = layout("creature-duel");
  assert.deepEqual([C.cardPx(lay, null, { bleed: true }), C.cardPx(lay, 600, { bleed: true })], [[820, 1120], [1642, 2242]]);
  assert.deepEqual([C.bleedPx(lay), C.bleedPx(lay, 600)], [35, 71]);
  lay.size.bleed_mm = 3.175;
  assert.equal(C.bleedPx(lay, 100), 13);                                           // exactly 12.5 pixels: a half goes up
  lay.size.bleed_mm = 0;
  assert.deepEqual(C.cardPx(lay, null, { bleed: true }), [750, 1050]);
  lay.size.bleed_mm = 1e308;
  assert.deepEqual([C.bleedPx(lay), C.bleedPx(lay, 2400)], [100000, 100000]);
});

t("the file of own sizes", () => {
  for (const c of CASES.sizes) assert.deepEqual(C.readSizes(c.raw), { sizes: c.sizes, problem: c.problem }, c.raw);
  assert.deepEqual(C.readSizes(null), { sizes: [], problem: "" });                 // there is no such file yet
  const many = Array.from({ length: 103 }, (_, i) => ({ name: `size ${i}`, width_mm: 50, height_mm: 50 }));
  const { sizes, problem } = C.readSizes(JSON.stringify({ format: "itl-card-sizes", version: 1, sizes: [...many, many[0]] }));
  assert.deepEqual(sizes, many.slice(0, 100));
  assert.match(problem, /^sizes\.json: 3 entries /);
  assert.equal(C.writeSizes([{ name: "Kachel \u00fc", width_mm: 80, height_mm: 80.5, more: 1 }, { name: "b", width_mm: 20, height_mm: 300 }]),
    `{
  "format": "itl-card-sizes",
  "version": 1,
  "sizes": [
    {
      "name": "Kachel \u00fc",
      "width_mm": 80,
      "height_mm": 80.5
    },
    {
      "name": "b",
      "width_mm": 20,
      "height_mm": 300
    }
  ]
}
`);
});

t("custom size, my sizes, and which entry the dropdown shows", () => {
  const lay = layout("creature-duel");
  const mine = C.addSize([], "Dungeon tile", 80, 80);
  assert.equal(C.sizeChoice(lay, mine), "p:poker");
  const custom = C.setCustomSize(lay, 80, 80);
  assert.deepEqual([custom.size.name, custom.size.width_mm, custom.size.height_mm], ["Custom", 80, 80]);
  assert.equal(C.sizeChoice(custom, []), "custom");
  assert.equal(C.sizeChoice({ ...custom, size: { ...custom.size, name: "Dungeon tile" } }, mine), "m:Dungeon tile");
  assert.equal(C.sizeChoice({ ...custom, size: { ...custom.size, name: "Dungeon tile" } }, []), "custom");   // removed from the list: custom
  assert.deepEqual(C.addSize(mine, "Dungeon tile", 90, 90), [{ name: "Dungeon tile", width_mm: 90, height_mm: 90 }]);
  assert.deepEqual(C.removeSize(mine, "Dungeon tile"), []);
  assert.equal(C.sizeChoice(C.turnCard(lay), mine), "p:poker");                                              // a turned poker card is still Poker
});

t("an own size is told by its name and its sides, turned or not", () => {
  const lay = layout("creature-duel"), wide = C.addSize([], "Banner", 120, 60);
  const banner = C.setOwnSize(lay, wide[0]);
  assert.deepEqual([banner.size.name, banner.size.width_mm, banner.size.height_mm, banner.size.dpi], ["Banner", 120, 60, 300]);     // as saved, not turned upright
  assert.equal(lay.size.name, "Poker");
  assert.equal(C.sizeChoice(banner, wide), "m:Banner");
  assert.equal(C.sizeChoice(C.turnCard(banner), wide), "m:Banner");
  assert.equal(C.sizeChoice(banner, C.addSize(wide, "Banner", 130, 60)), "custom");                           // saved anew with other sides
  assert.equal(C.sizeChoice(C.setCustomSize(lay, 63.5, 88.9), []), "custom");                                 // "Custom..." with the sides of Poker
  assert.equal(C.sizeChoice(C.setCustomSize(lay, 80, 80), C.addSize([], "Custom", 80, 80)), "custom");
  assert.deepEqual(C.addSize(C.addSize(wide, "b", 50, 50), "Banner", 70, 70).map((s) => s.name), ["Banner", "b"]);
  for (const name of ["Poker", "poker", "Custom", "CUSTOM", "Jumbo"]) assert.equal(C.isSizeNameTaken(name), true, name);
  for (const name of ["Dungeon tile", "Poker 2", "constructor"]) assert.equal(C.isSizeNameTaken(name), false, name);
});

t("text over the safe edge", () => {
  for (const { field, size, crosses } of CASES.safe_edge) {
    const lay = layout("creature-duel");
    Object.assign(lay.size, size);
    assert.equal(C.crossesSafeEdge(field, lay), crosses, JSON.stringify(field));
  }
});

// JSON.stringify where a card can have a column "__proto__": a literal with that key would set the prototype instead.
const sameCards = (got, want, about) => assert.equal(JSON.stringify(got), JSON.stringify(want), about);

t("CSV in and out", () => {
  const cards = [{ id: "001", name: 'Drake, the "Red"', rules: "line one\nline two" }, { id: "002", name: "\u00dcmlaut", rules: "" }];
  const text = C.writeCsv(["id", "name", "rules"], cards);
  assert.ok(text.startsWith("\ufeffid,name,rules\r\n") && text.endsWith("\r\n"));
  assert.deepEqual(C.readCsv(text), cards);
  for (const c of CASES.csv) {
    if (c.error) assert.deepEqual(C.readCsv(c.text), { ok: false, error: c.error }, c.text);
    else sameCards(C.readCsv(c.text), c.cards, JSON.stringify(c.text));
  }
  assert.deepEqual(["", " \u00a0", "id", " a"].map(C.isSheetColumn), [false, false, true, true]);
  for (const c of CASES.csv_out) {
    assert.equal(C.writeCsv(c.columns, c.cards, c.separator), c.text);
    sameCards(C.readCsv(c.text).map((card) => Object.fromEntries(Object.entries(card).filter(([, v]) => v))), c.cards);
  }
});

t("a sheet has the limits of a deck", () => {
  assert.equal(C.readCsv("id\n" + "1\n".repeat(5000)).length, 5000);
  assert.equal(C.readCsv("id\n" + "1\n".repeat(5001)).error, "The deck has 5001 cards; it can have at most 5000.");
  assert.equal(C.readCsv(Array(201).fill("a").join(",") + "\n1\n").error, "The sheet has 201 columns; a card can have at most 200.");
  assert.equal(Object.keys(C.readCsv(Array(200).fill("a").join(",") + "\n1\n")[0]).at(-1), "a_200");
  assert.match(C.readCsv("a".repeat(201) + "\n1\n").error, /card 1: the name of a column can have at most 200/);
  assert.match(C.readCsv("id\n1\n" + "1".repeat(100001)).error, /card 2: the text in "id" has more than 100000/);
});

t("columns shown and columns kept", () => {
  assert.deepEqual(C.allColumns(layout("party-quiz"), [{ id: "1", question: "q", rarity: "rare" }, { artist: "me", category: "Nature" }]),
    [["category", "id", "question", "answer"], ["rarity", "artist"]]);
  for (const c of CASES.columns) {
    const lay = c.takes && { fields: c.takes.map((takes) => ({ kind: "text", takes })) };
    assert.deepEqual(C.allColumns(lay, c.cards), [c.shown, c.unused], JSON.stringify(c));
  }
});

t("which cards a run makes", () => {
  for (const c of CASES.select) {
    const cards = Array.from({ length: c.cards }, (_, i) => ({ id: String(i) })), got = C.selectCards(cards, c.make, c.number);
    assert.deepEqual(got, c.error ? { ok: false, error: c.error } : c.picked.map((i) => [i, cards[i]]), JSON.stringify(c));
  }
});

t("a deck written and read again", () => {
  const raw = { format: "itl-card-deck", version: 1, name: "d", layout: "creature-duel", x: 1, cards: [{ id: "1", "<b>": "y" }] };
  assert.deepEqual(JSON.parse(C.writeDeck(C.readDeck(raw).deck)), raw);
  assert.deepEqual(JSON.parse(C.writeDeck(C.readDeck([{ a: 1 }]).deck)).cards, [{ a: "1" }]);
  assert.equal(C.writeDeck(C.readDeck({ x: { y: [] }, cards: [{ id: "\u00fc" }], pictures: { art: { folder: "a", subfolder: "itl_cards/d/a", files: [] } }, name: "d", layout: "l" }).deck),
    `{
  "format": "itl-card-deck",
  "version": 1,
  "name": "d",
  "layout": "l",
  "pictures": {
    "art": {
      "folder": "a",
      "subfolder": "itl_cards/d/a",
      "files": []
    }
  },
  "x": {
    "y": []
  },
  "cards": [
    {
      "id": "\u00fc"
    }
  ]
}
`);
  const odd = '{"__proto__":"deck","cards":[{"__proto__":"card","constructor":"c"}]}';
  const back = JSON.parse(C.writeDeck(C.readDeck(odd).deck));
  assert.ok(Object.hasOwn(back, "__proto__"));
  sameCards(back.cards, JSON.parse(odd).cards);
  for (const name of C.STARTER_DECKS) {
    const text = file(`web/cards/decks/${name}.json`);
    assert.deepEqual(JSON.parse(C.writeDeck(C.readDeck(text).deck)), JSON.parse(text), name);
  }
});

t("a deck that cannot be used says why", () => {
  const made = ({ cards, columns, name, value, letter }) => JSON.stringify(Array(cards).fill(Object.fromEntries(
    [[letter.repeat(name), letter.repeat(value)], ...Array.from({ length: columns - 1 }, (_, i) => [`c${i + 1}`, ""])])));
  for (const c of CASES.deck_errors) {
    const read = C.readDeck(c.make ? made(c.make) : c.raw);
    assert.equal(read.ok ? null : read.error, c.error, JSON.stringify(c));
  }
});

t("how a cell is edited, search, moving, a blank card", () => {
  const duel = layout("creature-duel"), stat = layout("stat-battle");
  assert.deepEqual(["frame", "art", "name", "cost", "rules", "power", "nothing"].map((c) => C.cellKind(duel, c)),
    ["picture", "picture", "line", "icons", "long", "line", "line"]);
  assert.equal(C.cellKind(stat, "team"), "choice");
  assert.deepEqual(C.choices(stat, "team"), ["Fire", "Forest", "Sea"]);
  assert.equal(C.cellKind(layout("monster-battle"), "attacks"), "long");
  const cards = [{ name: "Cinderwing Drake" }, { name: "Tide", rules: "a drake appears" }, { name: "Lantern" }];
  assert.deepEqual(C.filterCards(cards, " DRAKE "), [0, 1]);
  assert.deepEqual(C.filterCards(cards, ""), [0, 1, 2]);
  const placed = [{ id: "010", art_place: "50 45 100" }, { id: "011", art_place: "50 45 100" }, { id: "100" }];
  assert.deepEqual([C.filterCards(placed, "100"), C.filterCards(placed, "100", ["art_place"])], [[0, 1, 2], [2]]);
  assert.deepEqual([C.filterCards(placed, "10", ["art_place"]), C.filterCards(placed, "", ["art_place"])], [[0, 2], [0, 1, 2]]);
  assert.deepEqual(C.moveCard(cards, 2, 0).map((c) => c.name), ["Lantern", "Cinderwing Drake", "Tide"]);
  assert.deepEqual(C.moveCard(cards, 0, 2).map((c) => c.name), ["Tide", "Lantern", "Cinderwing Drake"]);
  assert.equal(cards[0].name, "Cinderwing Drake");                                  // the given list is not changed
  assert.deepEqual(C.blankCard(["id", "name"]), { id: "", name: "" });
  assert.deepEqual(C.MAKE, ["all cards", "only the chosen card"]);
});

t("a column that only decides whether or how a field is shown is no picture and no long text", () => {
  const lay = { fields: [{ kind: "picture", takes: "art", showIf: "power" }, { kind: "picture", takes: "[id]-back" },
    { kind: "textblock", takes: "[rules]\n[flavour]", showIf: "mood", colorBy: { col: "tone", map: { a: "#111", constructor: "#222" } } },
    { kind: "text", takes: "id" }, { kind: "shape", fillBy: { col: "tone", map: { b: "#333", a: "#444" } } }] };
  assert.deepEqual(["art", "power", "id", "rules", "flavour", "mood", "tone", "toString"].map((c) => C.cellKind(lay, c)),
    ["picture", "line", "line", "long", "long", "line", "choice", "line"]);
  assert.deepEqual([C.choices(lay, "tone"), C.choices(lay, "id"), C.choices(null, "tone")], [["a", "constructor", "b"], [], []]);
  assert.equal(C.cellKind(null, "art"), "line");                                    // no layout is wired
});

t("odd column names are plain keys of a card", () => {
  const card = C.blankCard(["__proto__", "constructor"]);
  assert.deepEqual(Object.keys(card), ["__proto__", "constructor"]);
  const other = {};
  C.setCell(other, "__proto__", "x");
  C.setCell(other, "id", "1");
  C.setCell(other, "id", "2");
  assert.deepEqual(Object.entries(other), [["__proto__", "x"], ["id", "2"]]);
  assert.deepEqual([C.cellText(other, "__proto__"), C.cellText(other, "constructor"), C.cellText({ a: "b" }, "a")], ["x", "", "b"]);
  assert.deepEqual(C.filterCards([other, {}], "x"), [0]);
});

// ---------- pictures from folders ----------
const F = (name, size = 10, modified = 1) => ({ name, size, modified });
const namesOf = (files) => files.map((f) => f.name);

t("the pictures of a folder in natural order", () => {
  for (const c of CASES.folder_pictures) assert.deepEqual(C.folderPictures(c.paths), c.names);
  assert.deepEqual(["Cinderwing Drake.final.PNG", "noext", "v1.2", "a.png.jpg"].map(C.stem), ["Cinderwing Drake.final", "noext", "v1.2", "a.png"]);
  for (const names of CASES.natural) {
    for (let i = 0; i < 20; i++) {
      const mixed = names.map((name, k) => [(k * 7 + i * 13) % 31, name]).sort((a, b) => a[0] - b[0]).map(([, name]) => name);
      assert.deepEqual(mixed.sort(C.naturalCompare), names);
    }
    for (const a of names) for (const b of names) assert.equal(Math.sign(C.naturalCompare(a, b)), Math.sign(names.indexOf(a) - names.indexOf(b)));
  }
});

t("slug", () => { for (const [text, wanted] of CASES.slug) assert.equal(C.slug(text), wanted, JSON.stringify(text)); });

t("what a re-read brings", () => {
  for (const c of CASES.reread) {
    const r = C.reread(c.known, c.found);
    for (const part of ["new", "changed", "unchanged", "files"]) assert.deepEqual(namesOf(r[part]), c[part]);
    assert.equal(r.text, c.text);
  }
  const r = C.reread([F("b.png", 10, 1)], [F("b.png", 12, 1)]);
  assert.deepEqual([r.files, r.changed], [[F("b.png", 12, 1)], [F("b.png", 12, 1)]]);          // what is found now counts
});

t("what the list of a folder becomes", () => {
  const known = [F("a.png"), F("b.png"), F("c.png"), F("gone.png")], found = [F("a.png"), F("b.png", 12), F("c.png"), F("d.png"), F("e.png")];
  const before = JSON.stringify([known, found]), plain = C.reread(known, found);
  // A file whose copy is missing counts as changed. Only what counts as unchanged can become that.
  const read = C.withMissing(plain, ["c.png", "b.png", "d.png", "gone.png"]);
  assert.deepEqual(["new", "changed", "unchanged"].map((part) => namesOf(read[part])), [["d.png", "e.png"], ["b.png", "c.png"], ["a.png"]]);
  assert.deepEqual([read.text, read.files], ["2 new, 2 changed, 1 unchanged", plain.files]);
  assert.deepEqual(C.withMissing(plain, []), plain);
  // Everything was copied: the found ones in natural order, then the ones that are gone from the folder.
  const all = C.afterUploads(known, read, [F("d.png"), F("e.png"), F("b.png", 12), F("c.png")], []);
  assert.deepEqual([namesOf(all.files), all.files[1], all.text], [["a.png", "b.png", "c.png", "d.png", "e.png", "gone.png"], F("b.png", 12), read.text]);
  // A changed file that could not be copied keeps the entry it had, in its place; a new one is not listed.
  const some = C.afterUploads(known, read, [F("e.png")], [{ name: "b.png" }, { name: "c.png" }, { name: "d.png" }]);
  assert.deepEqual([some.files, some.text], [[F("a.png"), F("b.png"), F("c.png"), F("e.png"), F("gone.png")], "1 new, 0 changed, 1 unchanged"]);
  assert.deepEqual(C.afterUploads([], C.reread([], [F("a.png")]), [], [{ name: "a.png" }]), { files: [], text: "0 new, 0 changed, 0 unchanged" });
  // What came into the list while the folder was read stays, and so does a file that was replaced meanwhile.
  const meanwhile = C.afterUploads([F("a.png", 99), ...known.slice(1), F("0.png")], plain, [F("b.png", 12), F("d.png"), F("e.png")], []);
  assert.deepEqual([namesOf(meanwhile.files), meanwhile.files[0]], [["a.png", "b.png", "c.png", "d.png", "e.png", "gone.png", "0.png"], F("a.png", 99)]);
  assert.equal(JSON.stringify([known, found]), before);                             // the given lists are not changed
});

t("single pictures that are added to a list", () => {
  // drake.jpg is gone from the folder: it stays behind the one that replaced it, whatever is added.
  const files = [F("drake.png"), F("x.png"), F("drake.jpg")];
  assert.deepEqual(namesOf(C.addSingles(files, [F("zzz.png"), F("a.png")])), ["drake.png", "x.png", "drake.jpg", "zzz.png", "a.png"]);
  assert.deepEqual(C.addSingles(files, [F("b.png"), F("x.png", 77)]), [F("drake.png"), F("x.png", 77), F("drake.jpg"), F("b.png")]);
  assert.deepEqual([C.addSingles([], [F("b.png")]), C.addSingles(files, []), files.length], [[F("b.png")], files, 3]);
  assert.equal(C.findPicture(C.addSingles(files, [F("zzz.png")]), "drake").name, "drake.png");
  // Case does not count: on Windows both names are one file. The entry gets the new name.
  assert.deepEqual(C.addSingles(files, [F("X.PNG", 77)]), [F("drake.png"), F("X.PNG", 77), F("drake.jpg")]);
  assert.deepEqual(namesOf(C.addSingles(files, [F("X.png"), F("x.PNG"), F("x.jpg")])), ["drake.png", "x.PNG", "drake.jpg", "x.jpg"]);
  assert.deepEqual(C.addSingles([F("a.png"), F("A.png")], [F("A.png", 77)]), [F("a.png"), F("A.png", 77)]);       // the same name first
});

t("a list of single pictures has no folder", () => {
  const deck = { cards: [], pictures: { art: { folder: "", subfolder: "itl_cards/d/art-1", files: [F("a.png")] } } };
  assert.deepEqual(C.readDeck(deck).deck.pictures, deck.pictures);
});

t("a card's value finds its file", () => {
  const { files, cases } = CASES.find_picture;
  for (const [value, name] of cases) assert.equal(C.findPicture(files, value)?.name ?? null, name, JSON.stringify(value));
});

t("match by name", () => {
  for (const c of CASES.match_by_name) {
    const before = JSON.stringify(c.cards), [out, report] = C.matchByName(c.cards, c.column, c.files, c.name_column);
    assert.deepEqual(out.map((card) => C.cellText(card, c.column)), c.values);
    assert.deepEqual(report, { matched: c.matched, open: c.open, text: c.text });
    assert.equal(JSON.stringify(c.cards), before);                                  // the given cards are not changed
  }
  for (const c of CASES.match) {
    const [out, report] = C.matchByName(c.cards, "art", c.files.map((name) => F(name)), c.name_column);
    assert.deepEqual(out.map((card) => C.cellText(card, "art")), c.cells, c.what ?? JSON.stringify([c.cards, c.files]));
    assert.deepEqual([report.matched, report.open], [c.matched, c.open], c.what);
  }
  const full = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`c${i}`, "x"]));
  assert.equal(C.matchByName([{ ...full, c0: "ab" }], "art", [F("ab.png")], "c0")[1].matched, 0);
  assert.equal(C.matchByName([{ ...full, c0: "ab", c1: "" }], "c1", [F("ab.png")], "c0")[1].matched, 1);
});

t("which folders a deck needs", () => {
  assert.deepEqual(C.pictureSources(layout("creature-duel"), [{ cost: "{2}{dusk}" }]), ["frame", "art", "icons"]);
  assert.deepEqual(C.pictureSources(layout("oracle-deck"), [{ title: "x" }]), ["art"]);
  assert.deepEqual(C.pictureSources(layout("party-quiz"), [{ question: "a {ember} in a text" }]), ["icons"]);
  assert.deepEqual(C.pictureSources(layout("party-quiz"), [{ question: "{3} and {X} are numbers" }]), []);
  for (const c of CASES.picture_sources) assert.deepEqual(C.pictureSources(c.fields && { fields: c.fields }, c.cards), c.sources);
  assert.deepEqual(C.pictureSources({ fields: [] }, [{ a: "{" + "a".repeat(100000) }]), []);     // and it does not take minutes
});

t("a part lists at most 2000 pictures", () => {
  const deck = (count) => ({ cards: [], pictures: { art: { folder: "a", subfolder: "itl_cards/d/a", files: Array.from({ length: count }, (_, i) => F(`${i}.png`)) } } });
  assert.equal(C.readDeck(deck(2000)).deck.pictures.art.files.length, C.MOST_PICTURES);
  assert.equal(C.readDeck(deck(2001)).error, 'The deck has a problem in the pictures of "art": it lists more than 2000 pictures.');
});

t("the place of a folder in ComfyUI's input folder", () => {
  // The folder's part: the column and the folder's name, cleaned, and always a hash of both, which keeps it apart from every other.
  assert.match(C.pictureSubfolder("latent-realms", "art", "pics"), /^itl_cards\/latent-realms\/art-pics-[0-9a-f]{6}$/);
  assert.match(C.pictureSubfolder("latent-realms", "frame", "pics"), /^itl_cards\/latent-realms\/frame-pics-[0-9a-f]{6}$/);   // each column has a place of its own
  assert.equal(C.pictureSubfolder("d", "art", "pics"), C.pictureSubfolder("d", "art", "pics"));                // the same for the same
  assert.notEqual(C.pictureSubfolder("d", "a-b", "c"), C.pictureSubfolder("d", "a", "b-c"));                  // both read "a-b-c": two places
  assert.notEqual(C.pictureSubfolder("d", "art", "pics"), C.pictureSubfolder("d", "art", "pics", "qwerty"));   // another folder of that name
  assert.equal(C.pictureSubfolder("d", "art", "pics", "qwerty"), C.pictureSubfolder("d", "art", "pics", "qwerty"));
  const places = ["art", "\u00e4rt", "\u00fcrt", "a rt", "a/rt", "a\\rt", "../..", "", "???", "\u{1F409}", "x".repeat(56), "x".repeat(57), "x".repeat(300), "x".repeat(299),
    "<img src=x onerror=alert(1)>", "-art-", "CON", "a\nb", "\ud800"].map((name) => C.pictureSubfolder("d", "art", name));
  for (const place of places) assert.ok(C.isPictureSubfolder(place), place);
  assert.equal(new Set(places).size, places.length);                                // no two of them share a place
  assert.equal(C.pictureSubfolder("a rt", "art", "x").split("/")[1], "a-rt-4a7062");
  assert.match(places[10], /^itl_cards\/d\/art-x{56}-[0-9a-f]{6}$/);
  assert.match(places[7], /^itl_cards\/d\/art-[0-9a-f]{6}$/);
  assert.match(places[12], /^itl_cards\/d\/art-x{56}-[0-9a-f]{6}$/);
  // A name that Windows keeps for a device is no folder there. Two columns whose names become the same have two places too.
  for (const name of ["con", "PRN", "aux", "Nul", "com1", "COM9", "lpt1", "lpt9", " nul "]) {
    assert.match(C.pictureSubfolder(name, "art", "a"), new RegExp(`^itl_cards/${C.strip(name)}-[0-9a-f]{6}/art-a-[0-9a-f]{6}$`), name);
    assert.ok(C.isPictureSubfolder(C.pictureSubfolder(name, name, name)), name);
  }
  assert.deepEqual(["com0", "con2", "null", "nul-"].map((name) => C.pictureSubfolder(name, "art", "a").split("/")[1].length), [4, 4, 4, 10]);
  assert.match(C.pictureSubfolder("d", "", "con"), /^itl_cards\/d\/con-[0-9a-f]{6}$/);
  assert.notEqual(C.pictureSubfolder("d", "a b", "x"), C.pictureSubfolder("d", "a/b", "x"));
});

t("names that occur twice in a folder", () => {
  assert.equal(C.namesTwice(["a.png", "A.jpg", "a.webp", "b.png", "B.PNG", "c.png", "c.png.png"].map((name) => F(name))), 2);
  assert.equal(C.namesTwice([]), 0);
});

t("the columns with art, and the column a card is named by", () => {
  assert.deepEqual(C.artColumns(layout("creature-duel")), ["art"]);                 // not the frame, it is stretched
  assert.deepEqual([C.artColumns(layout("party-quiz")), C.artColumns(null)], [[], []]);
  assert.deepEqual(["creature-duel", "stat-battle", "party-quiz"].map((name) => C.nameColumn(layout(name))), ["name", "name", "category"]);
  assert.equal(C.nameColumn({ fields: [{ kind: "text", takes: "no column" }, { kind: "text", takes: "x" }] }), "no column");
  assert.equal(C.nameColumn({ fields: [{ kind: "text" }] }), null);
});

// ---------- the placing of a picture ----------
const near = (got, want, by = 1e-9) => want.forEach((v, i) => assert.ok(Math.abs(got[i] - v) <= by, `${got} is not ${want}`));

t("a placing is read and written as in Python", () => {
  assert.deepEqual(C.DEFAULT_PLACE, [50, 45, 100]);
  for (const c of CASES.place) assert.deepEqual(C.parsePlace(c.text), c.place, JSON.stringify(c));
  assert.equal(C.parsePlace(undefined), null);
  for (const text of [`5${" ".repeat(100000)}x`, `5 5${" ".repeat(100000)}x`, " ".repeat(100000), "5".repeat(100000), "5,".repeat(50000)]) {
    const started = performance.now();
    assert.equal(C.parsePlace(text), null);
    assert.ok(performance.now() - started < 500);
  }
  assert.deepEqual(C.parsePlace(`${"9".repeat(400)} 5`), [100, 5, 100]);
  assert.deepEqual([[50, 35.4, 115.2], [0.5, 35.5, 100], [-0.2, 0, 100]].map(C.writePlace), ["50 35 115", "1 36 100", "0 0 100"]);
});

t("the part of the picture that is shown", () => {
  for (const c of CASES.cover_box) near(C.coverBox(...c.pic, ...c.box, c.place), c.shown);
  let seed = 11;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;             // the same numbers in every run
  const upTo = (most) => 1 + Math.floor(random() * most), percent = () => [0, 100, random() * 100][upTo(3) - 1];
  for (let i = 0; i < 5000; i++) {                                                  // never outside the picture, and never empty
    const sizes = [upTo(5000), upTo(5000), upTo(2000), upTo(2000)], place = [percent(), percent(), 100 + 2 * percent()];
    const [left, top, right, bottom] = C.coverBox(...sizes, place);
    assert.ok(left >= 0 && left < right && right <= sizes[0] && top >= 0 && top < bottom && bottom <= sizes[1], `${sizes} at ${place}: ${[left, top, right, bottom]}`);
  }
});

t("a card's placing wins over the field's, and one that cannot be read has a sentence", () => {
  const field = { kind: "picture", takes: "art", place: "10 20 150" };
  assert.deepEqual([{ art_place: "50 35 115" }, { art_place: "" }, {}, { art_place: "nonsense" }].map((card) => C.placeOf(field, card)),
    [[50, 35, 115], [10, 20, 150], [10, 20, 150], [10, 20, 150]]);
  assert.deepEqual(C.placeOf({ kind: "picture", takes: "art" }, {}), C.DEFAULT_PLACE);
  assert.deepEqual(C.placeOf({ kind: "picture", takes: "[art]" }, { art_place: "1 2", "[art]_place": "1 2" }), C.DEFAULT_PLACE);
  assert.equal(C.placeProblem(field, { art_place: "left top" }), 'the placing in "art_place" cannot be read; the layout\'s placing is used');
  for (const fine of [{}, { art_place: "" }, { art_place: " \u00a0\r\n" }, { art_place: "50,35" }]) assert.equal(C.placeProblem(field, fine), "");
  assert.equal(C.placeProblem({ kind: "picture", takes: "[art]" }, { "[art]_place": "x" }), "");
  assert.deepEqual([C.placeColumn(field), C.placeColumn({ takes: "[art]" }), C.placeColumn({})], ["art_place", null, null]);
});

t("a column that the layout reads is no place column", () => {
  for (const c of CASES.place_of) {
    const lay = { fields: c.fields };
    assert.deepEqual(C.placeOf(c.fields[0], c.card, lay), c.place, JSON.stringify(c));
    assert.equal(C.placeProblem(c.fields[0], c.card, lay), c.problem, JSON.stringify(c));
  }
  const art = { kind: "picture", takes: "art" };
  assert.deepEqual([C.placeColumn(art), C.placeColumn(art, { fields: [art] })], ["art_place", "art_place"]);
  for (const other of [{ kind: "text", takes: "art_place" }, { kind: "text", takes: "[art_place]/9" }, { kind: "shape", showIf: "art_place" }]) {
    assert.equal(C.placeColumn(art, { fields: [other, art] }), null);
    assert.deepEqual(C.placeFields({ fields: [art, other] }), []);                  // no button and no tab for it
  }
  const both = [art, { kind: "picture", takes: "art_place" }];
  assert.deepEqual(C.placeFields({ fields: both }), [both[1]]);
  assert.deepEqual(both.map(({ takes }) => C.cellKind({ fields: both }, takes)), ["picture", "picture"]);
  assert.deepEqual(C.artColumns({ fields: both }), ["art", "art_place"]);           // both keep their folder, picker and thumbnail
});

t("dragging moves the picture with the mouse", () => {
  near(C.dragPlace([50, 45, 100], -133.33, 40, 1600, 900, 400, 300), [100, 45, 100], 0.1);
  near(C.dragPlace([50, 45, 100], 66.67, 0, 1600, 900, 400, 300), [0, 45, 100], 0.1);
  assert.equal(C.dragPlace([50, 45, 100], 9999, 0, 1600, 900, 400, 300)[0], 0);
  assert.deepEqual(C.dragPlace([50, 50, 100], 10, 10, 800, 600, 400, 300), [50, 50, 100]);
  for (const c of CASES.drag_place) near(C.dragPlace(c.place, ...c.by, ...c.sizes), c.to, 1e-6);
});

t("an arrow key moves the picture by percent, on the sides on which it hangs over", () => {
  assert.deepEqual(C.nudgePlace([50, 45, 100], 1, 1, 1600, 900, 400, 300), [49, 45, 100]);        // to the right: more of its left side
  assert.deepEqual(C.nudgePlace([50, 45, 100], -10, -10, 900, 1600, 400, 300), [50, 55, 100]);
  assert.deepEqual(C.nudgePlace([50, 45, 200], -1, 10, 1600, 900, 400, 300), [51, 35, 200]);
  assert.deepEqual(C.nudgePlace([95, 5, 200], -10, 10, 1600, 900, 400, 300), [100, 0, 200]);
  assert.deepEqual(C.nudgePlace([50, 45, 100], 10, 10, 800, 600, 400, 300), [50, 45, 100]);
});

t("the columns of the placings are not listed and go into the sheet", () => {
  for (const c of CASES.place_columns) {
    const lay = c.fields && { fields: c.fields };
    assert.deepEqual(C.allColumns(lay, c.cards), [c.shown, c.unused], JSON.stringify(c));
    assert.deepEqual(C.placeColumns(lay, c.cards), c.place, JSON.stringify(c));
  }
});

t("the placing of a field is read with the layout and written again", () => {
  for (const place of ["50 45 100", "10,20", "", null]) {
    const lay = C.readLayout(layoutWith({ kind: "picture", takes: "art", place })).layout;
    assert.equal(lay.fields[1].place, place);
    assert.equal(JSON.parse(C.writeLayout(lay)).fields[1].place, place);
  }
});

t("the fields whose picture can be placed: the first cover one of each column", () => {
  const fill = { kind: "picture", takes: "art", fit: "fill" }, first = { kind: "picture", takes: "art", box: [0, 0, 1, 1] };
  const fields = [fill, { kind: "text", takes: "art" }, first, { kind: "picture", takes: "back" }, { ...first }, { kind: "picture", takes: "[id]" }];
  assert.deepEqual(C.placeFields({ fields }).map((field) => fields.indexOf(field)), [2, 3]);
  assert.deepEqual(C.placeFields(layout("creature-duel")).map((field) => field.takes), ["art"]);
  assert.deepEqual([C.placeFields(layout("party-quiz")), C.placeFields(null)], [[], []]);
});

t("the wheel is counted by its distance", () => {
  // events as [deltaY, ms after the one before, deltaMode]
  const turned = (...events) => {
    let wheel = {}, now = 5000;
    return events.map(([deltaY, wait = 10, deltaMode = 0]) => { wheel = C.turnWheel(wheel, { deltaY, deltaMode }, now += wait); return wheel.notches; });
  };
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  assert.deepEqual(turned([-100], [-100], [100], [250], [50]), [-1, -1, 1, 2, 1]);          // a mouse: one notch an event, and what is left counts on
  assert.deepEqual([sum(turned(...Array(60).fill([-4]))), sum(turned(...Array(60).fill([4])))], [-2, 2]);        // a touchpad: 240 px
  assert.deepEqual(turned([60], [-60], [-60]), [0, 0, -1]);                                 // the direction turns: nothing is left of the first
  assert.deepEqual([turned([60], [60, 299]), turned([60], [60, 300])], [[0, 1], [0, 0]]);   // a rest ends the turn
  assert.deepEqual(turned([3, 10, 1], [3, 10, 1], [-3, 10, 1]), [1, 1, -1]);                // three lines are one notch of a mouse wheel
  assert.deepEqual(turned([1, 10, 1], [1, 10, 1], [1, 10, 1], [1, 10, 1]), [0, 0, 1, 0]);   // and single lines add up to it
  assert.deepEqual(turned([-1, 10, 2]), [-1]);                                              // a page
  assert.deepEqual(turned([0], [99], [1]), [0, 0, 1]);
});

t("what a card keeps of a gesture", () => {
  const standard = [50, 45, 100];                           // what it would have without a value of its own
  for (const [before, now, left] of [
    [null, "50 45 100", null], [null, "77 45 100", "77 45 100"],                  // away and back; away
    ["", "50 45 100", ""], ["nonsense", "50 45 100", "nonsense"],                 // these count as none, and stay as they were
    ["50 45 100", "50 45 100", "50 45 100"], ["10 20 150", "10 20 150", "10 20 150"], ["10,20,150", "10 20 150", "10,20,150"], ["10.4 20", "10 20 100", "10.4 20"],
    ["10 20 150", "50 45 100", null],                                             // where the layout has it: the card follows it again
    ["10 20 150", "50 45 101", "50 45 101"], ["", "1 2 100", "1 2 100"], ["nonsense", "1 2 100", "1 2 100"],
  ]) assert.equal(C.placeAfter(before, now, standard), left, `${before} -> ${now}`);
  assert.equal(C.placeAfter("1 2 100", "51 45 100", [50.5, 45, 100]), "51 45 100");         // not exactly the layout's
  assert.equal(C.placeAfter(null, "51 45 100", [50.5, 45, 100]), null);                     // but it began there
});

t("the three number fields of a placing", () => {
  const none = [null, null, null], typed = (numbers, i, number) => { const got = C.typedPlace(numbers, i, number); return [got.numbers, got.place]; };
  assert.deepEqual(typed(none, 0, 30), [[30, 45, 100], "30 45 100"]);                       // one filled fills the others
  assert.deepEqual(typed(none, 2, 150.4), [[50, 45, 150], "50 45 150"]);
  assert.deepEqual(typed(none, 0, 0), [[0, 45, 100], "0 45 100"]);                          // 0 is a number
  assert.deepEqual(typed([30, 20, 150], 1, null), [[30, null, 150], "30 45 150"]);          // one emptied counts as the default
  assert.deepEqual(typed([30, null, null], 0, null), [none, ""]);                           // all empty: the field has none
  assert.deepEqual(typed([30, null, 150], 2, 200), [[30, 45, 200], "30 45 200"]);
  const numbers = [1, 2, 100];
  C.typedPlace(numbers, 0, 9);
  assert.deepEqual(numbers, [1, 2, 100]);                                                   // the given list is not changed
});

// ---------- writing marks into a text ----------
t("the reader with places says the same as the reader", () => {
  // Every character as parseRuns has it, without blanks; an icon as its name in braces.
  const isInk = (char) => !" \t\u00a0".includes(char);
  const drawn = (line) => C.parseRuns(line).flatMap(([kind, text]) => (kind === "icon" ? [...`{${text}}`].map((char) => [char, "icon"])
    : text.split("").map((char) => [char, kind === "text" ? "plain" : kind]))).filter(([char]) => isInk(char));
  const placed = (line) => C.lineStyles(line).styles.map((style, i) => [line[i], style]).filter(([char, style]) => style !== null && isInk(char));
  const compare = (line) => {
    const want = drawn(line), got = placed(line);
    assert.equal(got.map(([char]) => char).join(""), want.map(([char]) => char).join(""), line);
    want.forEach(([, kind], i) => { if (kind !== "icon") assert.equal(got[i][1], kind, `${line} at ${i}`); });
  };
  for (const { text } of CASES.parse_runs) compare(text);
  const bits = ["a", "b c", " ", "*", "**", "***", "{a}", "{*a*}", "{", "}", "{ }", "2 * 3", "."], next = randomNumbers(3);
  for (let i = 0; i < 20000; i++) compare(Array.from({ length: 1 + next(9) }, () => bits[next(bits.length)]).join(""));
  compare("*x ****y**** z*");           // italic, with three stars inside that are a mark and one that is drawn
  assert.deepEqual(C.lineStyles("*x ****y**** z*").styles.map((style) => style?.[0] ?? "-").join(""), "-iii---b---iii-");
  assert.equal(C.lineStyles("*x ****y**** z*").styles[7], "both");
  assert.deepEqual(C.lineStyles("**Deal *3* now**").stretches, [[0, 16, "bold", 2, false], [7, 10, "italic", 1, true]]);
  assert.deepEqual(C.lineStyles("**a** *b*").styles, [null, null, "bold", null, null, "plain", null, "italic", null]);
});

t("bold and italic go on and come off, as the card draws them", () => {
  for (const [text, start, end, mark, after, from, to] of [
    ["deal two damage", 5, 8, "**", "deal **two** damage", 7, 10],
    ["deal **two** damage", 7, 10, "**", "deal two damage", 5, 8],
    ["deal **two** damage", 5, 12, "**", "deal two damage", 5, 8],
    ["abc", 1, 1, "*", "a**bc", 2, 2],                                              // nothing chosen: the cursor ends between the marks
    ["deal **two** damage", 7, 10, "*", "deal ***two*** damage", 8, 11],             // the other style stays as it is
    ["deal *two* damage", 6, 9, "**", "deal ***two*** damage", 8, 11],
    ["deal ***two*** damage", 8, 11, "**", "deal *two* damage", 6, 9],              // three stars are both
    ["deal ***two*** damage", 8, 11, "*", "deal **two** damage", 7, 10],
    ["**Swift.** When", 2, 7, "**", "Swift**.** When", 0, 5],                       // a part of marked words
    ["**Swift.** When", 2, 7, "*", "***Swift*.** When", 3, 8], ["2*3 **Swift.** When", 6, 11, "*", "2*3 ***Swift*.** When", 7, 12],
    ["*a b c*", 3, 4, "**", "*a **b** c*", 5, 6], ["*a **b** c*", 5, 6, "**", "*a b c*", 3, 4],
    ["now*Calm*", 0, 3, "**", "**now***Calm*", 2, 5], ["***Calm***now", 10, 13, "*", "***Calm**now*", 9, 12],         // glued words of two styles, where the marks can say it
    ["**pay** {ember}", 2, 15, "**", "pay {ember}", 0, 11], ["**pay {ember}**", 2, 13, "*", "***pay {ember}***", 3, 14],       // an icon beside words does not count
    ["*pay {ember} **now***", 1, 17, "**", "***pay {ember} now***", 3, 17], ["***{ember}***", 3, 10, "*", "**{ember}**", 2, 9],
    ["\u00e9*}{a*}", 1, 4, "**", "\u00e9***}{a*}**", 4, 9],                         // a star that is drawn is chosen too, and the whole icon
    ["deal two damage", 4, 9, "**", "deal **two** damage", 7, 10],                  // blanks at the ends stay outside
    ["one two\nthree four", 4, 13, "**", "one **two**\n**three** four", 6, 19],     // no mark reaches over a line break
    ["one **two**\n**three** four", 6, 19, "**", "one two\nthree four", 4, 13],
    ["one **two**\nthree four", 6, 17, "**", "one **two**\n**three** four", 6, 19],
    ["a\n\nb", 0, 4, "*", "*a*\n\n*b*", 1, 7],
    ["ab  ", 2, 4, "**", "ab****  ", 4, 4],                                         // only blanks: as a cursor, and nothing is removed
    ["pay {ember} now", 4, 11, "**", "pay **{ember}** now", 6, 13],
    ["deal two damage", 0, 15, "*", "*deal two damage*", 1, 16],
    ["pay {ember} now", 7, 7, "**", "pay **{ember}** now", 6, 13],                  // an icon is one thing, also for a cursor inside it
    ["one two\r\nthree", 4, 14, "**", "one **two**\r\n**three**", 6, 20],
    ["**a** **b**", 0, 11, "**", "a b", 0, 3],                                      // the blank between them has no style
    ["*a* *b* c", 0, 7, "*", "a b c", 0, 3], ["**a** *b*", 0, 9, "**", "**a *b***", 2, 6],
    // Nothing chosen: on for what is typed next, and off again.
    ["", 0, 0, "**", "****", 2, 2], ["****", 2, 2, "**", "", 0, 0], ["**", 1, 1, "*", "", 0, 0],          // an empty pair goes
    ["**Swift.**", 8, 8, "**", "**Swift.**", 10, 10], ["**Swift.**", 2, 2, "**", "**Swift.**", 0, 0],     // the cursor steps out
    ["*The sky.*", 9, 9, "*", "*The sky.*", 10, 10], ["***two***", 6, 6, "**", "***two***", 8, 8],        // out of bold, and still in italic
    ["one\n*two* three", 8, 8, "*", "one\n*two* three", 9, 9], ["one\n*two* three", 5, 5, "*", "one\n*two* three", 4, 4],
    ["deal  damage", 5, 5, "**", "deal **** damage", 7, 7], ["ab", 1, 1, "**", "a****b", 3, 3],
    ["**Swift**", 5, 5, "**", "**Swi****ft**", 7, 7],                               // still bold "Swi" and bold "ft"
    ["pay {ember} now", 4, 4, "**", "pay ****{ember} now", 6, 6], ["pay {ember} now", 11, 11, "**", "pay {ember}**** now", 13, 13],            // beside an icon
    ["pay {ember} now", 0, 4, "**", "**pay** {ember} now", 2, 5], ["pay {ember} now", 11, 15, "**", "pay {ember} **now**", 14, 17],
    ["**a**b", 5, 6, "**", "**ab**", 3, 4], ["a**b**", 0, 1, "**", "**ab**", 2, 3],       // it touches marked words
    ["x****b**", 3, 3, "**", "xb**", 1, 1],                                         // with a letter typed the four stars are a pair that waits: it goes
    ["**a**", 5, 5, "**", "**a**", 3, 3], ["**a**", 0, 0, "**", "**a**", 2, 2],     // at the outer end of marked words: into them, to go on with them
    ["*The sky.*", 10, 10, "*", "*The sky.*", 9, 9], ["***two***", 0, 0, "**", "***two***", 2, 2],
    // Off inside marked words: they end in front of the cursor and begin again behind it, the blanks between the two halves.
    ["*The sky.*", 5, 5, "*", "*The* *sky.*", 6, 6], ["*The sky.*", 4, 4, "*", "*The* *sky.*", 5, 5], ["***two***", 4, 4, "**", "***t****wo***", 6, 6],
    ["***two***", 4, 4, "*", "***t**wo***", 5, 5], ["**Swift. x**", 9, 9, "*", "**Swift. **x**", 10, 10],
    ["**Swi****ft**", 7, 7, "**", "**Swift**", 5, 5], ["*T**he*", 3, 3, "*", "*The*", 2, 2], ["***t******wo***", 7, 7, "**", "***t**wo***", 5, 5],       // and on again: one stretch
    // A pair that a press has written is finished by the next press, and the blank typed last goes outside.
    ["**Swift. **", 9, 9, "**", "**Swift.** ", 11, 11], ["**a***b *", 8, 8, "*", "**a***b* ", 9, 9], ["**a****", 6, 6, "*", "**a**", 5, 5],       // beside the marks of other words
    // With a blank behind its first stars it is no pair for the reader, whatever is typed: a new one is written. The keys leave no such blank, a pasted text can.
    ["Deal** 3 damage**", 15, 15, "**", "Deal** 3 damage******", 17, 17], ["** two **", 7, 7, "**", "** two ******", 9, 9], ["**  **", 4, 4, "**", "**  ******", 6, 6],
    ["** a***b*", 4, 4, "**", "** a*******b*", 6, 6],
    ["**Q *i* **", 8, 8, "**", "**Q *i*** ", 10, 10], ["*Q **b** *", 9, 9, "*", "*Q **b*** ", 10, 10],       // marked words in it
    ["**Q **x **", 8, 8, "**", "**Q **x** ", 10, 10],                              // of two pairs the nearest one
    // The other key adds its own mark: in a pair that waits, and in words of the other style.
    ["**", 1, 1, "**", "******", 3, 3], ["*a* **", 5, 5, "**", "*a* ******", 7, 7], ["*Calm *", 6, 6, "**", "*Calm *****", 8, 8],
    ["**a**", 3, 3, "*", "**a****", 4, 4], ["**Swift.**", 8, 8, "*", "**Swift.****", 9, 9], ["***two***", 6, 6, "*", "***two***", 7, 7],
    ["*Calm*", 5, 5, "**", "*Calm*****", 7, 7], ["2*3 *The sky.*", 9, 9, "**", "2*3 *The ****sky.*", 11, 11],
    // Stars of the text with a blank behind them are no pair of the other mark: the press is written where it stands.
    ["2 * 3 * 4", 6, 6, "**", "2 * 3 ***** 4", 8, 8], ["Costs 2* or 3* mana", 13, 13, "**", "Costs 2* or 3***** mana", 15, 15],
    // A brace that nothing closes is a letter.
    ["pay {ti", 7, 7, "**", "pay {ti****", 9, 9], ["{ a", 1, 1, "*", "{** a", 2, 2], ["a {b c", 6, 6, "**", "a {b c****", 8, 8],
    ["a {b {c}", 5, 5, "**", "a {b ****{c}", 7, 7],                                 // the brace behind the cursor is the one of another icon
    ["*a ** b *", 8, 8, "*", "*a ** b* ", 9, 9],                                   // with stars of the text in the words
    ["** *y **", 6, 6, "**", "** *y ******", 8, 8],                                // no pair: "*y" between the stars would not be bold. A new one is written
    // Words that stand right against marks further on: until a letter is typed, the new stars are read together with those.
    ["Gain +**2** attack.", 0, 0, "**", "****Gain +**2** attack.", 2, 2], ["****Gain +**2** attack.", 2, 2, "**", "Gain +**2** attack.", 0, 0],
    ["**Q **Gain +**2** attack.", 4, 4, "**", "**Q** Gain +**2** attack.", 6, 6], ["**Q **Costs (*or more*)", 4, 4, "**", "**Q** Costs (*or more*)", 6, 6],
    ["Costs (*or more*)", 0, 0, "**", "****Costs (*or more*)", 2, 2], ["****Costs (*or more*)", 2, 2, "**", "Costs (*or more*)", 0, 0],
    // No pair: a star of the text in front, and words that have the mark behind. The cursor steps into them.
    ["2 * 3 *b*", 6, 6, "*", "2 * 3 *b*", 7, 7], ["a **b*", 3, 3, "*", "a b*", 2, 2], ["**a** x **b**", 8, 8, "**", "**a** x **b**", 10, 10],
    ["**a**", 4, 4, "**", "**a**", 5, 5], ["**a**", 1, 1, "**", "**a**", 0, 0],                                  // between the stars of a mark
    ["one\ntwo", 3, 7, "**", "one\n**two**", 6, 9], ["one\ntwo", 0, 4, "**", "**one**\ntwo", 2, 5], ["one\n\ntwo", 4, 4, "**", "one\n****\ntwo", 6, 6],
    ["*a **b** c*", 0, 11, "*", "a **b** c", 0, 9], ["**a *b* c**", 2, 9, "**", "a *b* c", 0, 7],                 // the marks inside stay
    // Rows of stars that a person typed.
    ["***", 2, 2, "**", "*******", 4, 4], ["***twoQ *** words", 8, 8, "**", "***twoQ** * words", 10, 10], ["*****", 3, 3, "**", "*", 1, 1], ["**two ***", 6, 6, "**", "**two** *", 8, 8],
    ["**a ** b**", 5, 5, "*", "**a  b**", 4, 4], ["*a*b*", 0, 4, "**", "***a*****b***", 3, 10],
  ]) assert.deepEqual(C.toggleMarks(text, start, end, mark), { text: after, start: from, end: to }, `${JSON.stringify(text)} ${start} ${end} ${mark}`);
});

t("marked words that are glued to the chosen ones are written anew with them", () => {
  // Italic beside italic can be said, so B on "Swift" is not refused: the two share their marks afterwards.
  assert.deepEqual(C.toggleMarks("***Swift****Haste*", 3, 8, "**"), { text: "*SwiftHaste*", start: 1, end: 6 });
  assert.deepEqual(C.toggleMarks("***Swift******Haste***", 3, 8, "**"), { text: "*Swift**Haste***", start: 1, end: 6 });
  assert.deepEqual(C.toggleMarks("**a***b*", 2, 3, "*"), { text: "***a**b*", start: 3, end: 4 });
  // A row of four glued styles cannot be written anew as a whole: then only the words that the choice touches are.
  assert.deepEqual(C.toggleMarks("***a*****b***cd*", 14, 15, "**"), { text: "***a*****b***c**d***", start: 16, end: 17 });
});

t("marks that would be read otherwise are not written", () => {
  for (const [text, start, end, mark, why] of [["two* x", 0, 3, "*", "stars"], ["2*3 = 6", 0, 1, "*", "stars"], ["one\n2*3", 0, 5, "*", "stars"],
    ["*The sky.*", 10, 10, "**", "touching"], ["**a**", 0, 0, "*", "touching"], ["*Calm*now", 6, 9, "**", "touching"],       // bold right behind italic
    ["{x*y} *b*", 9, 9, "**", "touching"],                                          // neither has one in the name of an icon
    ["2*3\n*a*", 7, 7, "**", "touching"],                                           // the star of another line has no part in it
    ["***", 1, 1, "**", "stars"], ["***c****", 6, 6, "*", "stars"],                 // a letter typed there would make marks of the stars
    ["a * b c *", 8, 8, "*", "stars"], ["x\n* a *", 6, 6, "*", "stars"],            // no pair, for a blank stands behind the first star
    // A star of the text is named only when it is the reason: with a letter in its place these would be refused as well.
    ["2 * 3 *b*", 9, 9, "**", "touching"], ["2*3 *Calm*now", 10, 13, "**", "touching"],
    ["a{*}", 0, 2, "*", "icon"], ["{}", 1, 1, "*", "icon"], ["{ }", 1, 1, "**", "icon"], ["a { } d", 3, 3, "*", "icon"]]) {       // letters would become an icon
    assert.deepEqual(C.toggleMarks(text, start, end, mark), { text, start, end, refused: true, why }, `${text} ${start} ${end} ${mark}`);
  }
});

t("B and I are two switches, as in Word", () => {
  for (const [text, start, end, key, after, from, to = from] of [
    // chosen words
    ["**Deal 3 damage**", 7, 8, "I", "**Deal *3* damage**", 8, 9], ["*The sky remembers.*", 5, 8, "B", "*The **sky** remembers.*", 7, 10], ["Deal **3** damage", 7, 8, "I", "Deal ***3*** damage", 8, 9],
    ["Deal ***3*** damage", 8, 9, "I", "Deal **3** damage", 7, 8], ["Deal ***3*** damage", 8, 9, "B", "Deal *3* damage", 6, 7], ["*The sky, they say*", 8, 14, "B", "*The sky**, they** say*", 10, 16],
    ["**a** b", 2, 7, "I", "***a** b*", 3, 8], ["***a b c***", 5, 6, "B", "***a** b **c***", 7, 8], ["*sky*", 2, 4, "B", "*s**ky***", 4, 6],
    // both keys, with nothing typed between
    ["", 0, 0, "B", "****", 2], ["****", 2, 2, "I", "******", 3], ["******", 3, 3, "I", "****", 2], ["******", 3, 3, "B", "**", 1], ["****", 2, 2, "B", "", 0],
    // at an end of marked words: the cursor steps over stars, or what is typed next gets its own
    ["***x***", 4, 4, "I", "***x***", 5], ["***x***", 4, 4, "B", "***x***", 6], ["*The sky.*", 9, 9, "B", "*The sky.*****", 11], ["*Q*", 2, 2, "B", "*Q*****", 4], ["**a**", 5, 5, "I", "**a****", 6],
    // inside marked words, and behind a blank in a pair that waits
    ["*The sky.*", 5, 5, "B", "*The ****sky.*", 7], ["**Deal damage**", 7, 7, "I", "**Deal **damage**", 8], ["***Deal damage***", 8, 8, "B", "***Deal** **damage***", 10],
    ["**Swift. **", 9, 9, "I", "**Swift. ****", 10], ["***two ***", 7, 7, "B", "***two** *", 9], ["**Q ****", 5, 5, "B", "**Q** **", 7],
    ["**b****", 6, 6, "B", "**b****", 4],                                           // the pair that waits stands right behind bold words: these go on
    // between the stars of a mark: the nearest end of them counts
    ["**a**", 4, 4, "B", "**a**", 5], ["**a**", 1, 1, "B", "**a**", 0],
  ]) assert.deepEqual(C.toggleMarks(text, start, end, key === "B" ? "**" : "*"), { text: after, start: from, end: to }, `${JSON.stringify(text)} ${start} ${end} ${key}`);
  // Bold right behind italic words is what no marks can say.
  for (const [text, at, mark] of [["*Calm*", 6, "**"], ["*Q*", 3, "**"], ["*The sky**** remembers.*", 10, "*"]]) {
    assert.deepEqual(C.toggleMarks(text, at, at, mark), { text, start: at, end: at, refused: true, why: "touching" }, `${text} ${at} ${mark}`);
  }
});

t("bold on, a word, bold off, and on with plain words", () => {
  const type = ({ text, start }, words) => ({ text: text.slice(0, start) + words + text.slice(start), start: start + words.length });
  const press = ({ text, start }, mark) => C.toggleMarks(text, start, start, mark);
  for (const mark of ["**", "*"]) {
    const typed = type(press(type(press({ text: "", start: 0 }, mark), "Swift."), mark), " When");
    assert.deepEqual(typed, { text: `${mark}Swift.${mark} When`, start: 11 + 2 * mark.length });
  }
  assert.equal(press(press({ text: "", start: 0 }, "**"), "**").text, "");
});

t("a blank typed right behind opening stars goes in front of them", () => {
  for (const [text, at, after, cursor] of [["****", 2, " ****", 3], ["Deal****", 6, "Deal ****", 7], ["**", 1, " **", 2], ["x\n****", 4, "x\n ****", 5],        // an empty pair
    ["**Swift**", 2, " **Swift**", 3], ["***two***", 3, " ***two***", 4], ["a*b*", 2, "a *b*", 3], ["**a****", 6, "**a** **", 7],          // words that have a mark
    ["***x***", 3, " ***x***", 4], ["******", 3, " ******", 4], ["******", 4, "** ****", 5], ["*T****he*", 4, "*T ****he*", 5], ["*a*****", 5, "*a *****", 6],
    ["***a* b**", 2, " ***a* b**", 3],                                             // not between the two stars of bold, though one star stands on each side
    ["****Gain +**2**", 2, " ****Gain +**2**", 3], ["t****odamage.**a**to*b c*", 3, "t ****odamage.**a**to*b c*", 4],        // a pair that is read with marks further on
    // between the stars of a mark: in front of stars that open, behind stars that close, and between a mark that ends and one that begins
    ["Deal **3** damage", 6, "Deal  **3** damage", 6], ["Deal **3** damage", 9, "Deal **3**  damage", 11], ["**a**", 1, " **a**", 1], ["**a***b*", 4, "**a** *b*", 6]]) {
    assert.deepEqual(C.typedBlank(text, at, at), { text: after, start: cursor, end: cursor }, `${JSON.stringify(text)} ${at}`);
  }
  assert.deepEqual(C.typedBlank("****", 2, 2, "\u00a0"), { text: "\u00a0****", start: 3, end: 3 });
  assert.deepEqual(C.typedBlank("a**b**", 3, 4), { text: "a ****", start: 4, end: 4 });                // typed over the chosen bold word
  assert.equal(C.typedBlank("a b", 0, 1), null);
  for (const [text, at, blank] of [["*T**he*", 3], ["**Swi****ft**", 7],          // words end there and begin again: a blank is right between them
    ["a * b", 3], ["2 **", 4], ["**a**", 5], ["*a*", 3], ["***a***", 4], ["**a*", 3], ["{a*", 3], ["", 0], ["*", 1], ["ab", 1], ["**a***b*", 5],
    ["**a****b**", 5], ["**a*** *", 6], ["{****", 3],                              // between two stretches, behind a star of the text, behind an open brace
    ["****", 2, "a"], ["****", 2, ""], ["****", 2, "  "], [`${"a".repeat(C.MOST_SHOWN)}****`, C.MOST_SHOWN + 2]]) {
    assert.equal(C.typedBlank(text, at, at, blank), null, `${JSON.stringify(text.slice(0, 20))} ${at}`);
  }
});

t("a line break typed inside marks ends them in front of it, and begins them again behind it", () => {
  for (const [text, at, after, cursor] of [
    ["**Swift.**", 8, "**Swift.**\n", 11], ["*The sky.*", 9, "*The sky.*\n", 11],                       // at the end of the words: the mark ends with the line
    ["**Swift. **", 9, "**Swift.** \n", 12], ["*Calm *", 6, "*Calm* \n", 8], ["****", 2, "\n", 1], ["**", 1, "\n", 1],        // a pair that waited for its words
    ["**Swift.When**", 8, "**Swift.**\n**When**", 11],                                                  // in the middle: both halves have the mark
    ["**Swift. When**", 8, "**Swift.**\n **When**", 11], ["**Swift. When**", 9, "**Swift.** \n**When**", 12],       // the blanks beside the break are outside
    ["*The sky.*", 1, "\n*The sky.*", 1], ["***two words***", 6, "***two***\n ***words***", 10],
    ["**ab cd**", 5, "**ab** \n**cd**", 8], ["**Q ****", 5, "**Q** \n", 7], ["**ab**", 5, "**ab**\n", 7], ["******", 3, "\n", 1], ["***Swift. ***", 10, "***Swift.*** \n", 14],
    ["*The **old** sky* waits", 9, "*The **ol***\n***d** sky* waits", 13], ["**a *b c* d**", 6, "**a *b***\n ***c* d**", 10],          // marks inside marks: each side has its own
    ["x\n**Swift. When**\ny", 10, "x\n**Swift.**\n **When**\ny", 13], ["{a} **b {c} d**", 11, "{a} **b {c}**\n **d**", 14],
  ]) assert.deepEqual(C.typedBreak(text, at, at), { text: after, start: cursor, end: cursor }, `${JSON.stringify(text)} ${at}`);
  // Chosen words that the break is typed over go first.
  assert.deepEqual(C.typedBreak("**Swift. When it**", 9, 13), { text: "**Swift.** \n **it**", start: 12, end: 12 });
  assert.deepEqual(C.typedBreak("**Swift.**", 4, 8), { text: "**Sw**\n", start: 7, end: 7 });
  // The browser's own line break: outside marks, in braces, and where the two halves would not be read as before.
  for (const [text, start, end] of [["plain text", 5, 5], ["a **b** c", 9, 9], ["a **b** c", 2, 2], ["a **b** c", 7, 7], ["a **b** c", 0, 0], ["**Sw", 4, 4],
    ["**ab**", 6, 6], ["**ab**", 0, 0], ["{a} **b {c} d**", 9, 9], ["*a b**a b*", 6, 6], ["*a b**a b*", 4, 4], ["2 * 3", 3, 3], ["", 0, 0], ["plain", 1, 3],
    // Stars of the text, as in a row of bullets, are no pair: a blank stands behind the first of them.
    ["* Flying * Haste", 9, 9], ["Flying* and Haste * once", 18, 18], ["2 * 3 * 4", 6, 6], ["** Flying ** Haste", 10, 10], ["Deal** 3**", 8, 8],
    ["*Bc Bc**de (x)* *{t} {*x", 16, 16],                                           // with the pair finished, a mark would reach around both lines
    [`${"a".repeat(C.MOST_SHOWN)} **b c**`, C.MOST_SHOWN + 4, C.MOST_SHOWN + 4]]) {                    // a line longer than a card shows is not read
    assert.equal(C.typedBreak(text, start, end), null, `${JSON.stringify(text.slice(0, 20))} ${start}`);
  }
  // In a list, a `|` ends the first part of a row: what stands behind it there is read for no mark, and loses its marks.
  const bar = (text, start, end) => C.typedBreak(text, start, end, "|") ?? { text, start, end, refused: true };
  for (const [text, at, after, cursor] of [["**Root Grip **", 12, "**Root Grip** |", 15], ["**Root Grip**", 11, "**Root Grip**|", 14],
    ["**Root Grip**", 6, "**Root**| Grip", 9], ["**Root *x* Grip**", 7, "**Root** |x Grip", 10], ["one\n*a b*", 6, "one\n*a*| b", 8],
    ["Root **Grip** x", 4, "Root| Grip x", 5], ["**Root Grip** and **Bite**", 6, "**Root**| Grip and Bite", 9], ["a **b** | c", 1, "a| b | c", 2],       // marked words behind it
    ["**Fire \u{1F525} *or* Ice**", 6, "**Fire**| \u{1F525} or Ice", 9],           // an emoji is two units: no letter behind it is lost
    ["**x *a* b** *c*", 4, "**x** |a b c", 7], ["a ***b*** c", 1, "a| b c", 2], ["**a b** | x", 4, "**a** |b | x", 7]]) {  // marks inside marks, and three stars
    const result = C.changeFirstPart(bar, text, at, at);
    assert.deepEqual([result.text, result.start, result.refused], [after, cursor, undefined], text);
  }
  for (const [text, at] of [["Root", 4], ["a | **b **", 8], ["**a** b", 7], ["* a * b", 4], ["a 2*3 b", 1], ["*{t}*", 3]]) assert.equal(C.changeFirstPart(bar, text, at, at).refused, true, text);
});

t("Backspace in a pair that nothing was typed into takes the pair", () => {
  for (const [text, at, after, cursor] of [["****", 2, "", 0], ["**", 1, "", 0], ["a****b", 3, "ab", 1], ["x\n**\ny", 3, "x\n\ny", 2],
    ["****Gain +**2**", 2, "Gain +**2**", 0], ["******", 3, "**", 1], ["**a****", 6, "**a**", 5], ["**Q ****", 5, "**Q **", 4], ["*a****b*", 4, "*ab*", 2],
    ["a **b*", 3, "a b*", 2],                                                       // a letter typed there would be italic
    // words that a press has ended in front of the cursor and begun again behind it: the press is taken back
    ["*T**he sky*", 3, "*The sky*", 2], ["**a****b**", 5, "**ab**", 3], ["*The **o****ld** sky*", 10, "*The **old** sky*", 8], ["***a******b***", 7, "***a**b***", 5]]) {
    assert.deepEqual(C.deletedPair(text, at, at), { text: after, start: cursor, end: cursor }, `${JSON.stringify(text)} ${at}`);
  }
  for (const [text, start, end] of [["**a**", 2, 2], ["**a**", 3, 3], ["**a**", 4, 4], ["**b****b**", 4, 4], ["***", 1, 1], ["** **", 3, 3], ["****", 2, 3], ["ab", 1, 1],
    ["*a***b*", 3, 3], ["**a** **b**", 5, 5], ["", 0, 0]]) assert.equal(C.deletedPair(text, start, end), null, `${JSON.stringify(text)} ${start}`);
});

// The judge of the checks that type: a style is two flags, bold 1 and italic 2, and a key switches its own.
const FLAGS = { text: 0, bold: 1, italic: 2, both: 3 }, KEYS = { B: ["**", 1], I: ["*", 2] }, isSpace = (char) => " \t\u00a0".includes(char);
const putIn = (text, at, piece) => text.slice(0, at) + piece + text.slice(at);
// What the reader draws, blanks left out: [[character or icon, flags or "icon"], ...], with ["\n", ""] at the end of every line.
const inkOf = (text) => text.split("\n").flatMap((line) => [...C.parseRuns(line).flatMap(([kind, run]) => (kind === "icon" ? [[`{${run}}`, kind]]
  : [...run].filter((char) => !isSpace(char)).map((char) => [char, FLAGS[kind]]))), ["\n", ""]]);
const inkWithout = (ink, chars) => String(ink.filter(([char]) => !chars.includes(char))), flagsIn = (ink, chars) => ink.filter(([char]) => chars.includes(char)).map(([, flags]) => flags);
const starsIn = (ink) => ink.filter(([char]) => char === "*").length;
// Typing as the page does it: a blank and a line break are asked for first.
function typeInto([text, at], words) {
  for (const char of words) {
    const moved = isSpace(char) ? C.typedBlank(text, at, at, char) : char === "\n" ? C.typedBreak(text, at, at) : null;
    [text, at] = moved ? [moved.text, moved.start] : [putIn(text, at, char), at + 1];
  }
  return [text, at];
}
// The rows of glued letters that marks can say at all, each as its styles, "31" for both and bold: every way to put up to six stars
// into the gaps of up to five letters, as it is read.
const SAYABLE = new Set();
for (let count = 1; count <= 5; count++) {
  for (let code = 0; code < 7 ** (count + 1); code++) {
    let text = "", rest = code;
    for (let gap = 0; gap <= count; gap++, rest = Math.floor(rest / 7)) text += "*".repeat(rest % 7) + "abcde".slice(gap, Math.min(gap + 1, count));
    const runs = C.parseRuns(text);
    if (!runs.some(([, run]) => run.includes("*"))) SAYABLE.add(runs.map(([kind, run]) => String(FLAGS[kind]).repeat(run.length)).join(""));
  }
}

t("a press, typed words, a press, typed words: the card draws what was meant, wherever a blank is typed", () => {
  const texts = ["", "Deal 3 damage.", "**Swift.** When this attacks, draw a card.", "*The sky remembers.*", "Pay {ember}{2}: deal **3** damage to *any* target.",
    "**Guard** *Flying*", "***two*** words", "a **b** c *d* e", "first line\n**second** line", "***Both*** words", "**Deal *3* damage** now", "*The **old** sky* waits"];
  const counts = { right: 0, odd: 0, refused: 0 };
  for (const base of texts) {
    const before = inkOf(base);
    for (let at = 0; at <= base.length; at++) {
      const probe = inkOf(putIn(base, at, "Q")), [here] = flagsIn(probe, "Q");       // the typed letters are Q, J and Z, which no text here has
      if (inkWithout(probe, "Q") !== String(before)) continue;            // the cursor stands inside an icon, or between the stars of a mark
      // A blank is typed first only behind a word, and last only in front of one. Anything else is odd typing, and may go wrong.
      let left = at - 1, right = at;
      while (base[left] === "*") left--;
      while (base[right] === "*") right++;
      const isInk = (char) => char !== undefined && char !== "\n" && !isSpace(char), inkBefore = isInk(base[left]), inkBehind = isInk(base[right]);
      for (const [mark, flag] of Object.values(KEYS)) {
        const first = C.toggleMarks(base, at, at, mark), about = JSON.stringify([base, at, mark]), typedAs = here ^ flag;
        if (first.refused) {              // only where bold would stand right behind italic words
          assert.ok(here === 0 && first.why === "touching", about);
          counts.refused++;
          continue;
        }
        // A line break behind the typed word: no star on the card, the word as meant, and all words that were there as they were.
        const broken = inkOf(typeInto([first.text, first.start], "Q\nJ")[0]);
        assert.ok(!starsIn(broken) && flagsIn(broken, "Q")[0] === typedAs && inkWithout(broken, "QJ\n") === inkWithout(before, "\n"), `${about} Enter`);
        for (const typed of ["Q", "Q J", " Q", "Q ", " Q ", "Q. "]) {
          const [text, cursor] = typeInto([first.text, first.start], typed), second = C.toggleMarks(text, cursor, cursor, mark);
          for (const after of ["Z", " Z", "Z "]) {
            const isOdd = (isSpace(typed[0]) && !inkBefore) || (isSpace(typed.at(-1)) && !inkBehind) || (isSpace(after[0]) && isSpace(typed.at(-1)))
              || (isSpace(after.at(-1)) && !inkBehind), told = `${about} ${JSON.stringify([typed, after])}`;
            if (second.refused) { assert.ok(isOdd, told); counts.odd++; continue; }
            const end = inkOf(typeInto([second.text, second.start], after)[0]), letters = (ink) => ink.filter(([char]) => !"QJZ.*".includes(char)).map(([char]) => char).join("");
            assert.equal(letters(end), letters(before), told);            // no letter is lost, whatever is typed
            const isRight = !starsIn(end) && inkWithout(end, "QJZ.") === inkWithout(before, ".") && flagsIn(end, "QJ").every((flags) => flags === typedAs)
              && flagsIn(end, "Z").every((flags) => flags === here);
            assert.ok(isRight || isOdd, told);
            counts[isRight ? "right" : "odd"]++;
          }
        }
      }
    }
  }
  assert.ok(counts.right > 8000 && counts.odd < 300 && counts.refused < 15, JSON.stringify(counts));
});

t("both keys, in every order: what is typed has the style of the switches", () => {
  const texts = ["", "Deal 3 damage.", "**Swift.** When this attacks, draw a card.", "*The sky remembers.*", "***Both*** words", "**Deal *3* damage** now", "*The **old** sky* waits"];
  const once = ["B", "I"], twice = [...once, "BB", "BI", "IB", "II"], counts = { right: 0, unsayable: 0, needless: 0, other: 0 };
  // A step is one or more keys, typed words, or "<" for Backspace.
  const words = twice.flatMap((first) => ["Q", " Q", "Q ", " Q "].flatMap((one) => [...(one.endsWith(" ") ? [] : [[first, one]]), ...(one === " Q " ? once : twice).flatMap((next) => (one.endsWith(" ") ? ["J"] : ["J", " J"]).map((two) => [first, one, next, two]))]));
  const others = twice.flatMap((first) => ["", ...twice].flatMap((next) => [...["Q", "Q ", " Q"].map((one) => [first, one, "\n", next, "J"]), [first, "\n", next, "J"],
    [first, "<", next, "J"], [first, "Q", "<", next, "J"]]).concat([[first, "<", "<", "J"], [first, "Q", "\n", "<", "J"]]));
  const known = new Map(), inkOnce = (text) => known.get(text) ?? known.set(text, inkOf(text)).get(text);          // the same texts come again and again
  const split = (steps) => steps.flatMap((step) => (/^[BI]+$/.test(step) ? [...step] : step ? [step] : []));
  // The style that a letter typed at a place gets, or null in an icon or a mark, where stars would come on the card.
  const styleAt = (text, at) => { const ink = inkOnce(putIn(text, at, "\u00a7")), [flags] = flagsIn(ink, "\u00a7"); return typeof flags === "number" && starsIn(ink) <= starsIn(inkOnce(text)) ? flags : null; };
  // The styles of what stands glued around the cursor, with the letter in the wanted style there; null beside an icon.
  const rowAt = (text, at, wanted) => {
    const line = putIn(text, at, "\u00a7").split("\n").find((one) => one.includes("\u00a7"));
    const drawn = C.parseRuns(line).flatMap(([kind, run]) => (kind === "icon" ? ["icon"] : [...run].map((char) => (isSpace(char) ? " " : char === "\u00a7" ? `<${wanted}` : String(FLAGS[kind])))));
    const place = drawn.findIndex((one) => one.startsWith("<")), first = drawn.slice(0, place).findLastIndex((one) => one === " " || one === "icon"), behind = drawn.findIndex((one, i) => i > place && (one === " " || one === "icon"));
    if (drawn[first] === "icon" || drawn[behind] === "icon") return null;
    const row = drawn.slice(first + 1, behind < 0 ? undefined : behind).map((one) => one.at(-1));
    return row.filter((flags, i) => flags !== row[i - 1]).join("");
  };
  const judge = (base, place, steps, before) => {
    const about = JSON.stringify([base, place, steps]), want = {};
    let text = base, at = place, now = styleAt(base, place);
    for (const step of steps) {
      if (KEYS[step]) {
        const [mark, flag] = KEYS[step], press = C.toggleMarks(text, at, at, mark);
        now ??= styleAt(text, at);
        if (press.refused) {
          assert.equal(press.why, "touching", about);
          if (now === null) return "other";                               // between the stars of a mark
          const row = rowAt(text, at, now ^ flag);
          if (row === null || row.length > 5) return "other";
          if (!SAYABLE.has(row)) return "unsayable";
          assert.ok(row === "3123" || row === "31232", `${about} ${row}`);
          return "needless";
        }
        [text, at] = [press.text, press.start];
        now = now === null ? styleAt(text, at) : now ^ flag;
        assert.notEqual(now, null, about);                                // out of the stars of a mark, whatever the press did
      } else if (step === "<") {
        const gone = C.deletedPair(text, at, at);
        if (!gone && !"QJ\n".includes(text[at - 1] ?? "?")) return "other";              // the browser would delete a star or a letter of the text
        [text, at] = gone ? [gone.text, gone.start] : [text.slice(0, at - 1) + text.slice(at), at - 1];
        for (const char of Object.keys(want)) if (!text.includes(char)) delete want[char];
        now = null;
      } else {
        now ??= styleAt(text, at);                                        // behind a line break or a Backspace: the style of the place
        assert.notEqual(now, null, about);
        [text, at] = typeInto([text, at], step);
        if (step === "\n") now = null; else want[step.trim()] = now;
      }
    }
    const end = inkOnce(text);
    assert.ok(!starsIn(end) && inkWithout(end, [...Object.keys(want), "\n"]) === before && Object.entries(want).every(([char, flags]) => flagsIn(end, char)[0] === flags), `${about} ${JSON.stringify(text)}`);
    return "right";
  };
  texts.forEach((base, i) => {
    const before = inkWithout(inkOf(base), "\n");
    for (const steps of [...words, ...(i < 4 ? others : [])].map(split)) for (let at = 0; at <= base.length; at++) counts[judge(base, at, steps, before)]++;
  });
  assert.ok(counts.right > 30000 && counts.unsayable > 5000 && counts.needless < 100, JSON.stringify(counts));
});

t("every row of styles that marks can say is typed with the two keys, and the others are refused", () => {
  const counts = { typed: 0, refused: 0 };
  for (const count of [2, 3]) {
    for (let code = 0; code < 4 ** count; code++) {
      const row = Array.from({ length: count }, (_, i) => (code >> (2 * i)) & 3), told = row.join("");
      let state = ["", 0], now = 0, why = null;
      for (const [i, flags] of [...row, 0].entries()) {                   // at the end all that is still on is switched off
        for (const [mark, flag] of Object.values(KEYS)) {
          if (why || !((now ^ flags) & flag)) continue;
          const press = C.toggleMarks(state[0], state[1], state[1], mark);
          if (press.refused) { if (i < count) why = press.why; continue; }
          [state, now] = [[press.text, press.start], now ^ flag];
        }
        if (!why && i < count) state = typeInto(state, "abc"[i]);
      }
      if (why) { assert.ok(why === "touching" && !SAYABLE.has(told), told); counts.refused++; continue; }
      assert.equal(String(inkOf(state[0])), String([...row.map((flags, i) => ["abc"[i], flags]), ["\n", ""]]), `${told} ${state[0]}`);
      counts.typed++;
    }
  }
  assert.deepEqual(counts, { typed: 70, refused: 10 });
});

t("a line longer than a card shows is not touched", () => {
  const most = "a".repeat(C.MOST_SHOWN), long = `${most}b`;
  for (const [text, start, end] of [[long, 0, 1], [long, 7, 7], [`${long}\nc`, 5, 4003], [`c\n${long}`, 0, 3], [`${long}\n`, 4001, 4002]]) {
    assert.deepEqual(C.toggleMarks(text, start, end, "**"), { text, start, end, refused: true, why: "long" });
  }
  assert.equal(C.toggleFlavour(`c\n${long}`, 3).why, "long");
  assert.equal(C.toggleMarks(most, 0, C.MOST_SHOWN, "**").text, `**${most}**`);
  assert.equal(C.toggleMarks("\u{1F409}".repeat(C.MOST_SHOWN), 0, 2, "**").refused, undefined);                 // characters, as Python counts them
  assert.equal(C.toggleMarks(`${long}\nc`, 4001, 4003, "**").text, `${long}\n**c**`);         // only its line break was chosen
});

t("50,000 presses of B and I: no letter changes, and the card draws what was meant", () => {
  const words = ["deal", "two", "damage.", "x", "to", "{ember}", "{3}", "{Blue Moon}", "each", "enemy,", "\u{1F409}", "**Swift.**", "**a**", "*b c*", "***d***", "*e **f** g*",
    "**h *i* j**", "***k** l*", "**m *n***"], loose = ["2 * 3", "a*b", "**", "*"], next = randomNumbers(12), marks = ["*", "**"], refused = { stars: 0, touching: 0, icon: 0 };
  // What the reader makes of a text: { all, kinds, look }, the drawn letters and icons in order, the flags of each, and both as one text.
  // Every letter of a text is another one here, so it is known again; a blank has no style.
  const drawn = (text) => {
    const parts = text.split("\n").map((line) => C.parseRuns(line).flatMap(([kind, run]) => (kind === "icon" ? [[`{${run}}`, kind]] : run.split("").map((char) => [char, FLAGS[kind]]))));
    const all = parts.map((line) => line.map(([part]) => part).join("")).join("\n"), kinds = new Map(parts.flat().filter(([part]) => !" *".includes(part)));
    return { all, kinds, look: `${all}\n${[...kinds]}` };
  };
  const starCount = ({ all }) => all.split("*").length, LETTER = "\ue8ff";
  let changed = 0, judged = 0;
  for (let i = 0; i < 50000; i++) {
    const pool = next(4) ? words : [...words, ...loose], between = [" ", " ", "", "\n"][next(4)];                // "": "**Swift.**When", a mark right at a word
    const plain = Array.from({ length: 1 + next(6) }, () => pool[next(pool.length)]).join(between);
    const text = plain.replace(/[^*{} \n]/g, (_, at) => String.fromCharCode(0xe000 + at));
    const a = next(text.length + 1), b = Math.min(text.length, a + next(12)), mark = marks[next(2)], flag = mark === "*" ? 2 : 1, about = JSON.stringify([plain, a, b, mark]);
    const press = C.toggleMarks(text, a, b, mark), before = drawn(text), after = drawn(press.text);
    if (press.refused) {
      const from = text.lastIndexOf("\n", a - 1) + 1, to = text.indexOf("\n", b) < 0 ? text.length : text.indexOf("\n", b);
      const hasStar = starCount(drawn(text.slice(from, to))) > 1 || starCount(drawn(putIn(text, a, LETTER).slice(from, to + 1))) > 1;
      assert.ok(["touching", "icon"].includes(press.why) || (press.why === "stars" && hasStar), `${press.why}: ${about}`);
      assert.deepEqual([press.text, press.start, press.end], [text, a, b], about);
      refused[press.why]++;
      continue;
    }
    changed++;
    assert.equal(press.text.replaceAll("*", ""), text.replaceAll("*", ""), about);
    if (press.start === press.end) {
      // Nothing was chosen. It is judged with a letter typed at the cursor: that has the other style now, and all else is drawn as it is
      // with a letter typed before. Between the stars of a mark only the stars on the card are counted: there must not come more.
      const typed = drawn(putIn(text, a, LETTER)), then = drawn(putIn(press.text, press.start, LETTER));
      if (text[a - 1] === "*" && text[a] === "*" && starCount(typed) > starCount(before)) { assert.ok(starCount(then) <= starCount(before), about); continue; }
      assert.equal(then.kinds.get(LETTER), typed.kinds.get(LETTER) ^ flag, about);
      then.kinds.delete(LETTER);
      typed.kinds.delete(LETTER);
      assert.equal(`${then.all.replace(LETTER, "")}${[...then.kinds]}`, `${typed.all.replace(LETTER, "")}${[...typed.kinds]}`, about);
      continue;
    }
    assert.equal(after.all, before.all, about);
    const chosen = [...before.kinds.keys()].filter((part) => { const at = text.indexOf(part); return at < b && at + part.length > a; }), letters = chosen.filter((part) => before.kinds.get(part) !== "icon");
    for (const [part, flags] of before.kinds) if (!letters.includes(part)) assert.equal(after.kinds.get(part), flags, about);
    // A star that is drawn as a star and chosen counts as a word without a style. It has no letter of its own here, so such a part is not judged.
    const styles = text.split("\n").flatMap((line) => [...C.lineStyles(line).styles, null]);
    if (!styles.slice(a, b).some((style, at) => style !== null && text[a + at] === "*")) {
      const had = letters.every((part) => before.kinds.get(part) & flag);
      for (const part of letters) assert.equal(after.kinds.get(part), had ? before.kinds.get(part) & ~flag : before.kinds.get(part) | flag, about);
      judged += letters.length > 0;
    }
    const second = C.toggleMarks(press.text, press.start, press.end, mark);
    if (second.refused) continue;
    const third = C.toggleMarks(second.text, second.start, second.end, mark);
    if (third.refused) continue;
    assert.equal(drawn(third.text).look, after.look, about);
    assert.equal(drawn(C.toggleMarks(third.text, third.start, third.end, mark).text).look, drawn(second.text).look, about);
  }
  assert.ok(changed > 40000 && judged > 20000 && refused.stars > 500 && refused.touching > 500, JSON.stringify({ changed, judged, refused }));
});

t("flavour text: the whole line in italic, and back", () => {
  const text = "Swift.\nThe sky is grey.";
  assert.deepEqual(C.toggleFlavour(text, 10), { text: "Swift.\n*The sky is grey.*", start: 8, end: 24 });
  assert.deepEqual(C.toggleFlavour("Swift.\n*The sky is grey.*", 12), { text, start: 7, end: 23 });
  assert.deepEqual(C.toggleFlavour("Swift.\n**The** sky is grey.", 12), { text: "Swift.\n***The** sky is grey.*", start: 10, end: 28 });        // what is bold stays bold
  assert.deepEqual(C.toggleFlavour("***The** sky is grey.*", 5), { text: "**The** sky is grey.", start: 2, end: 20 });
  assert.deepEqual(C.toggleFlavour("", 0), { text: "**", start: 1, end: 1 });
  assert.deepEqual(C.toggleFlavour("**", 1), { text: "", start: 0, end: 0 });                          // a second press on a line without words
  assert.deepEqual(C.toggleFlavour("a\n**\nb", 3), { text: "a\n\nb", start: 2, end: 2 });
  assert.deepEqual(C.toggleFlavour("one\rtwo", 1), { text: "*one*\rtwo", start: 1, end: 4 });
  assert.deepEqual(C.toggleFlavour("*one* *two*", 0), { text: "one two", start: 0, end: 7 });        // italic as a whole: a blank has no style
  // An icon beside italic words is not in their marks, so the line is no flavour text yet: it becomes one, and a second press takes it back.
  for (const [line, whole] of [["*The sky remembers.* {ember}", "*The sky remembers. {ember}*"], ["{ember} *Burn* all", "*{ember} Burn all*"], ["*Burn* {ember} *all*", "*Burn {ember} all*"]]) {
    const once = C.toggleFlavour(line, 3);
    assert.equal(once.text, whole, line);
    assert.deepEqual(C.splitParagraphs(once.text).map((p) => p.flavour), [true], line);
    assert.deepEqual(C.splitParagraphs(C.toggleFlavour(once.text, 3).text).map((p) => p.flavour), [false], line);
  }
  assert.deepEqual(C.toggleMarks("{ember} **3**", 0, 13, "**"), { text: "{ember} 3", start: 0, end: 9 });            // for B and I an icon beside the words does not count
});

t("a list takes marks and icons only in the first part of a row", () => {
  const row = "{ember} | Ember Breath | 30", rows = `${row}\n{tide} | Wave | 10`;
  for (const [text, start, end, isIn] of [[row, 0, 7, true], [row, 8, 8, true], [row, 10, 22, false], [row, 0, 27, false], [row, 9, 9, false], [row, 27, 27, false],
    [rows, 0, 34, false], [rows, 28, 34, true], [rows, 38, 38, false], ["Ember Breath", 0, 12, true], ["one\ntwo | 3", 0, 7, true], ["one\ntwo | 3", 0, 9, false],
    ["a | b\r\nc", 7, 8, true], ["a | b\r\nc", 5, 8, false], ["", 0, 0, true]]) assert.equal(C.inFirstPart(text, start, end), isIn, `${JSON.stringify(text)} ${start} ${end}`);
  const bold = (text, start, end) => C.toggleMarks(text, start, end, "**"), tide = (text, start, end) => C.insertToken(text, start, end, "tide");
  for (const [change, text, start, end, after, from, to] of [
    [bold, "Fire Breath | 30", 5, 11, "Fire **Breath** | 30", 7, 13], [tide, row, 7, 7, "{ember}{tide} | Ember Breath | 30", 13, 13],
    [C.toggleFlavour, "one\nFire Breath | *30", 6, 6, "one\n*Fire Breath* | *30", 5, 16],                      // the card reads the first part alone
    [bold, "a *b | c* d", 3, 4, "a ***b** | c* d", 5, 6], [bold, "a b* | *c", 0, 1, "**a** b* | *c", 2, 3], [tide, "{a | b}", 0, 2, "{tide} | b}", 6, 6],
    [bold, "one\ntwo | 3 | *", 0, 7, "**one**\n**two** | 3 | *", 2, 13]]) {
    const result = C.changeFirstPart(change, text, start, end);
    assert.deepEqual([result.refused ? "refused" : result.text, result.start, result.end], [after, from, to], text);
  }
  for (const change of [bold, tide, C.toggleFlavour]) assert.deepEqual(C.changeFirstPart(change, row, 10, 22), { text: row, start: 10, end: 22, refused: true, why: "list" });
  // A blank typed behind stars: in the first part they open a mark, in the next one they are letters.
  const blank = (text, start) => C.typedBlank(text, start, start) ?? { text, start, end: start, refused: true };
  assert.deepEqual(C.changeFirstPart(blank, "**** | ****", 2, 2), { text: " **** | ****", start: 3, end: 3 });
  assert.equal(C.changeFirstPart(blank, "**** | ****", 9, 9).refused, true);
});

t("where the text of a column is read for marks", () => {
  const lay = layout("monster-battle");
  assert.deepEqual(["attacks", "weak", "name", "art", "cost", "id"].map((column) => C.cellMarks(lay, column)), ["list", "text", null, null, null, null]);
  assert.deepEqual(["cost", "rules", "name", "type"].map((column) => C.cellMarks(layout("creature-duel"), column)), ["icons", "text", null, null]);
  assert.equal(C.cellMarks(null, "rules"), null);
  // A list that puts its rows together by a pattern reads marks only in the columns of the first part.
  const pattern = (takes) => ({ ...lay, fields: lay.fields.map((field) => (field.kind === "list" ? { ...field, takes } : field)) });
  assert.deepEqual(["attack", "kind", "damage"].map((column) => C.cellMarks(pattern("[attack] | [kind] | [damage]"), column)), ["list", null, null]);
  assert.deepEqual(["a", "b", "c", "d", "e"].map((column) => C.cellMarks(pattern("[a] [b] | [c]\n[d] | [e]"), column)), ["list", "list", null, "list", null]);
});

t("an icon is written at the cursor or over the marked text", () => {
  for (const [text, start, end, name, after, at] of [
    ["pay  now", 4, 4, "ember", "pay {ember} now", 11], ["pay X now", 4, 5, "3", "pay {3} now", 7], ["", 0, 0, "Blue Moon", "{Blue Moon}", 11],
    ["pay", 3, 3, "ember", "pay{ember}", 10], ["pay", 0, 0, "ember", "{ember}pay", 7],
    ["pay {ember} now", 7, 7, "tide", "pay {ember}{tide} now", 17],                 // a cursor inside an icon: behind it
    ["pay {ember} now", 6, 8, "tide", "pay {tide} now", 10],                        // a part of an icon: in its place
    ["{a}{b}", 1, 4, "c", "{c}", 3], ["{a}{b}", 3, 3, "c", "{a}{c}{b}", 6],
    ["pay {", 5, 5, "tide", "pay {tide}", 10], ["pay {ti", 7, 7, "tide", "pay {tide}", 10],            // an open brace is finished
    ["pay {TI", 7, 7, "tide", "pay {tide}", 10], ["pay { ", 6, 6, "tide", "pay {tide}", 10], ["pay {1", 6, 6, "12", "pay {12}", 8],
    ["pay {2 mana: draw", 17, 17, "tide", "pay {2 mana: draw{tide}", 23], ["pay {em", 7, 7, "tide", "pay {em{tide}", 13],       // but nothing typed is lost for it
    ["pay {}", 5, 5, "3", "pay {3}", 7], ["pay {ti now", 7, 11, "tide", "pay {ti{tide}", 13], ["{a\nb", 4, 4, "c", "{a\nb{c}", 7],
    ["{a\nb}", 1, 2, "c", "{{c}\nb}", 4], ["{a\nb}", 4, 4, "c", "{a\nb{c}}", 7],     // braces of two lines are no icon
  ]) assert.deepEqual(C.insertToken(text, start, end, name), { text: after, start: at, end: at }, `${text} ${start} ${end}`);
});

t("the last part of a cost is taken away, one at a time", () => {
  for (const [text, left] of [["{3}{ember}{ember}", "{3}{ember}"], ["{2} {dusk} ", "{2} "], ["{3}", ""], ["{3} {ember", "{3} {embe"], ["abc", "ab"], ["", ""],
    ["{3}\u{1F409}", "{3}"], ["{3}{ }", "{3}{ "], ["a}", "a"], ["{a{b}", "{a"], ["{a\nb}", "{a\nb"]]) assert.equal(C.removeLastToken(text), left, text);
});

t("the list after an open brace", () => {
  const names = ["ember", "tide", "Blue Moon"];
  for (const [text, cursor, offered] of [["pay {", 5, [...names, ...C.OFFERED_NUMBERS]], ["pay {em", 7, ["ember"]], ["pay {BL", 7, ["Blue Moon"]],
    ["pay {blue m", 11, ["Blue Moon"]], ["pay {moo", 8, ["Blue Moon"]], ["pay {e", 6, ["ember", "tide", "Blue Moon"]], ["pay {em} now", 7, ["ember"]], ["pay {x", 6, ["X"]]]) {
    assert.deepEqual(C.suggestTokens(text, cursor, names), { from: 4, names: offered }, text);
  }
  assert.deepEqual(C.suggestTokens("{", 1, []), { from: 0, names: C.OFFERED_NUMBERS });
  assert.deepEqual(C.suggestTokens("pay {", 5, ["a}b", "a{b", "a\nb", " \u00a0", "", "ok"]), { from: 4, names: ["ok", ...C.OFFERED_NUMBERS] });       // these cannot be written
  for (const [text, cursor] of [["pay {zz", 7], ["pay {ember}", 11], ["pay {em} and", 12], ["pay", 3], ["a {b\nc", 6], ["pay {em}", 6], ["", 0]]) {
    assert.equal(C.suggestTokens(text, cursor, names), null, text);
  }
  assert.deepEqual(C.suggestTokens("{e", 2, ["tide", "ember"]), { from: 0, names: ["ember", "tide"] });       // what starts with it comes first
  assert.deepEqual(C.suggestTokens("{em\n}", 3, names), { from: 0, names: ["ember"] });               // the brace of another line does not close it
  assert.deepEqual(C.suggestTokens("{", 1, ["a\rb", "ok"]).names, ["ok", ...C.OFFERED_NUMBERS]);
  assert.deepEqual(C.applySuggestion("{\nem", 4, "ember"), { text: "{\nem", start: 4, end: 4 });       // and none of another line is open
  assert.deepEqual(C.applySuggestion("pay {em now", 7, "ember"), { text: "pay {ember} now", start: 11, end: 11 });
  assert.deepEqual(C.applySuggestion("pay {em} now", 7, "ember"), { text: "pay {ember} now", start: 11, end: 11 });   // a closing brace is not doubled
  assert.deepEqual(C.applySuggestion("pay now", 3, "ember"), { text: "pay now", start: 3, end: 3 });                  // the cursor stands behind no open brace any more
});

t("a cost as parts for the small icons", () => {
  const find = (name) => (name.toLowerCase() === "ember" ? "ember" : null), part = (kind, name) => ({ kind, name });
  assert.deepEqual(C.costParts("{3}{ember} x {nothing}{X} {EMBER}", find),
    [part("number", "3"), part("icon", "ember"), part("unknown", "nothing"), part("number", "X"), part("icon", "ember")]);
  assert.deepEqual(C.costParts("{x}{12}{ 3 }", find), [part("unknown", "x"), part("number", "12"), part("number", "3")]);
  for (const none of ["2 ember {", "", "{ }", "{}"]) assert.deepEqual(C.costParts(none, find), [], none);
  assert.deepEqual(C.costParts("{3} {ember", find), [part("number", "3")]);
  assert.deepEqual(C.costParts("*{*}{3}", find), [part("number", "3")]);            // the stars are a mark there, and no icon is drawn
  assert.deepEqual(C.OFFERED_NUMBERS, ["0", "1", "2", "3", "4", "5", "X"]);
  const bits = ["{3}", "{ember}", "{X}", " ", "x", "{", "}", "{ }", "{a b}", "*", "{12}", "{x}", "2"], next = randomNumbers(5);
  for (let i = 0; i < 30000; i++) {                                                 // the same parts as the icons of the reader
    const text = Array.from({ length: 1 + next(7) }, () => bits[next(bits.length)]).join("");
    assert.deepEqual(C.costParts(text, () => null).map(({ name }) => name), C.parseRuns(text).filter(([kind]) => kind === "icon").map(([, name]) => name), text);
  }
});

t("the names of the icons that are offered", () => {
  const files = (...names) => names.map((name) => F(name));
  assert.deepEqual(C.iconNames(null), C.SAMPLE_NAMES.icons);
  assert.deepEqual(C.iconNames(files("rune10.png", "rune2.png", "Ember.png", "Blue Moon.webp")), ["Blue Moon", "dawn", "dusk", "Ember", "grove", "rune2", "rune10", "tide"]);
  assert.deepEqual(C.iconNames(files("sun.png", "SUN.jpg")).filter((name) => /sun/i.test(name)), ["sun"]);         // only the first is found
  assert.deepEqual(C.iconNames(files("a}b.png", "a{b.png", "3.png", "12.png", "X.png", "x.png")).filter((name) => !C.SAMPLE_NAMES.icons.includes(name)), ["x"]);
});

t("the part of a text that a change replaces", () => {
  for (const [before, after, from, to, text] of [["deal two now", "deal **two** now", 5, 8, "**two**"], ["a **b** c", "a b c", 2, 7, "b"], ["ab", "a**b", 1, 1, "**"],
    ["{3}{3}", "{3}", 3, 6, ""], ["abc", "abc", 3, 3, ""], ["", "x", 0, 0, "x"], ["\u{1F409}", "\u{1F40A}", 0, 2, "\u{1F40A}"], ["a\u{1F409}", "a\u{1F809}", 1, 3, "\u{1F809}"],
    ["\ud83d", "\u{1F409}", 0, 1, "\u{1F409}"], ["\u{1F409}", "\ud83d", 0, 2, "\ud83d"],                    // half an emoji, on either side
    ["\udc09", "\u{1F409}", 0, 1, "\u{1F409}"], ["\u{1F409}", "\udc09", 0, 2, "\udc09"]]) {
    assert.deepEqual(C.changedPart(before, after), { from, to, text }, `${before} -> ${after}`);
  }
});

// ---------- long runs ----------
t("a long run of blanks inside a text takes no time", () => {
  const run = (char, count = 100000) => `5${char.repeat(count)}x`, EM = "\u2003", NBSP = "\u00a0", half = (kind, text) => text.length;
  const files = [{ name: "drake.png", size: 1, modified: 1 }], sizes = (name) => ({ format: "itl-card-sizes", sizes: [{ name, width_mm: 50, height_mm: 50 }] });
  const slowest = {
    strip: () => C.strip(run(EM)),
    "strip, blanks at the ends": () => C.strip(`${run(EM)}${EM.repeat(100000)}`),
    "readDeck, a value": () => C.readDeck(JSON.stringify([{ name: "Strike", rules: run(EM) }])),
    "readDeck, around the cards": () => C.readDeck(`{"cards":[]${run(EM)}}`),
    "readCsv, a name": () => C.readCsv(`${run(" ")},b\r\nx,y`),
    "readCsv, a cell without a name": () => C.readCsv(`name,\r\nx,"${run("\n")}"`),
    findPicture: () => C.findPicture(files, run(NBSP)),
    matchByName: () => C.matchByName([{ id: "1", art: run(" ") }], "art", files, null),
    pictureSources: () => C.pictureSources({ fields: [] }, [{ a: `{${run(" ")}}` }]),
    pictureSubfolder: () => C.pictureSubfolder(run("-"), "art", run("-")),
    parseColour: () => C.parseColour(run(EM)),
    parseFill: () => C.parseFill(run(EM)),
    readSizes: () => C.readSizes(JSON.stringify(sizes(run(EM)))),
    fieldShown: () => C.fieldShown({ showIf: "a" }, { a: run(EM) }),
    isSheetColumn: () => C.isSheetColumn(run("\t")),
    "splitParagraphs, stars": () => C.splitParagraphs("5" + "**a ".repeat(1000)),                // as much as a field shows
    "splitParagraphs, three stars": () => C.splitParagraphs("5" + "***a ".repeat(800)),
    "splitParagraphs, blanks": () => C.splitParagraphs(run(" ", 4000)),
    unitWidth: () => C.unitWidth(["text", run(" ", 4000)], 10, half, true),
    "splitParagraphs, more than is shown": () => C.splitParagraphs(run(" ")),                   // 4,000 were quick enough before too
    "unitWidth, more than is shown": () => C.unitWidth(["text", run(" ")], 10, half, true),
    toggleMarks: () => C.toggleMarks(run(" "), 0, 100002, "**"),
    "toggleMarks, off again": () => C.toggleMarks(`**${run(NBSP)}**`, 2, 100004, "**"),
    "lineStyles, an open brace": () => C.lineStyles(`*{${"a".repeat(100000)}`),
    "toggleMarks, an open brace": () => C.toggleMarks(`{${"a".repeat(100000)}`, 5, 9, "*"),
    "toggleMarks, many lines": () => C.toggleMarks("a\n".repeat(50000), 0, 100000, "*"),
    toggleFlavour: () => C.toggleFlavour(run(" "), 1),
    "toggleMarks, stars": () => C.toggleMarks("**a ".repeat(25000), 0, 100000, "**"),            // 14 s without its limit
    "toggleMarks, stars at a cursor": () => C.toggleMarks("**a ".repeat(25000), 50000, 50000, "*"),
    "toggleMarks, stars, as much as a card shows": () => C.toggleMarks("**a ".repeat(1000), 0, 4000, "**"),
    "toggleFlavour, stars": () => C.toggleFlavour("**a ".repeat(25000), 5),
    "toggleFlavour, blanks, as much as a card shows": () => C.toggleFlavour(run(" ", 3990), 5),
    // 24 lines of bold words with 3,994 blanks between them, chosen at once: 7.7 s while every blank looked for the words beside it
    "toggleMarks, rows of blanks inside bold words": () => { const lines = Array(24).fill(`**a${" ".repeat(3994)}b**`).join("\n"); return C.toggleMarks(lines, 0, lines.length, "*"); },
    "typedBreak, a row of blanks inside bold words": () => C.typedBreak(`**a${" ".repeat(3994)}b**`, 2000, 2000),
    inFirstPart: () => C.inFirstPart(run(" "), 50000, 100001),
    changeFirstPart: () => C.changeFirstPart((text, start, end) => ({ text, start, end }), run(" "), 50000, 50000),
    insertToken: () => C.insertToken(run(" "), 1, 1, "ember"),
    "insertToken, an open brace": () => C.insertToken(`{${"a".repeat(100000)}`, 1, 1, "ember"),
    removeLastToken: () => C.removeLastToken(`{3}${run(" ")}${" ".repeat(100000)}`),
    "removeLastToken, an open brace": () => C.removeLastToken(`{${"a ".repeat(50000)}`),
    suggestTokens: () => C.suggestTokens(`{${run(" ")}`, 100003, ["ember"]),
    applySuggestion: () => C.applySuggestion(`{${run(" ")}`, 100003, "ember"),
    costParts: () => C.costParts(`{${run(" ")}}{${run(NBSP)}`, () => null),
    "costParts, an open brace": () => C.costParts(`{${"a".repeat(100000)}`, () => null),
    changedPart: () => C.changedPart(run(" "), run(" ", 100001)),
  };
  for (const [name, call] of Object.entries(slowest)) {
    const started = performance.now();
    call();
    const took = performance.now() - started;
    assert.ok(took < 3000, `${name} took ${Math.round(took)} ms`);          // a pattern that looks back takes minutes; a busy PC takes a second
  }
});

t("what is taken off the ends of a text", () => {
  for (const char of "\t\n\v\f\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000\u200a\u2028\u2029\u202f\u205f\u3000") assert.equal(C.strip(`${char}a${char}b${char}`), `a${char}b`);
  for (const char of "\ufeff\u200b\u180e\x1b!") assert.equal(C.strip(`${char}a${char}`), `${char}a${char}`);            // trim() takes the first of them
  assert.deepEqual([C.stripChars(" -a- ", "-"), C.stripChars("--a-b--", "-"), C.stripChars("---", "-"), C.stripChars("", " ")], [" -a- ", "a-b", "", ""]);
  assert.deepEqual([C.stripEnd("  a \t", " \t"), C.stripEnd(" \t", " \t"), C.stripEnd("a\n ", " \t"), C.stripEnd("", " ")], ["  a", "", "a\n", ""]);
});

t("the stamp of a card", () => {
  for (const [card, stamp] of CASES.card_stamp) assert.equal(C.cardStamp(card), stamp, JSON.stringify(card));
  assert.equal(C.cardStamp({}), "811c9dc5");
});

t("the stamp of the picture lists", () => {
  for (const [pictures, stamp] of CASES.pictures_stamp) {
    assert.equal(C.picturesStamp(pictures), stamp, JSON.stringify(pictures));
    assert.equal(C.picturesStamp(C.readDeck({ cards: [], pictures }).deck.pictures), stamp);
  }
});

t("the columns that every Composer gets through a wire", () => {
  for (const [ofEach, wired] of [[[], []], [[["art"]], ["art"]], [[["frame", "art"], ["art"]], ["art"]], [[["art"], []], []], [[["frame", "art"]], ["art", "frame"]]]) {
    assert.deepEqual(C.wiredByAll(ofEach), wired, JSON.stringify(ofEach));
  }
});

t("the key of what a run said of a card", () => {
  const key = C.runKey("l", "p", ["art"], "c");
  for (const other of [["m", "p", ["art"], "c"], ["l", "q", ["art"], "c"], ["l", "p", [], "c"], ["l", "p", ["frame"], "c"], ["l", "p", ["art", "frame"], "c"], ["l", "p", ["art"], "d"]]) {
    assert.notEqual(C.runKey(...other), key, JSON.stringify(other));
  }
  assert.equal(C.runKey("l", "p", ["art"], "c"), key);
  assert.equal(C.runKey("l", "p", ["frame", "art"], "c"), C.runKey("l", "p", ["art", "frame"], "c"));
  assert.equal(C.runKey("l", "p", ["deck", "art", "x"], "c"), key);
  for (const none of [undefined, null, "art"]) assert.equal(C.runKey("l", "p", none, "c"), C.runKey("l", "p", [], "c"));        // a report without `wired`
});

t("the lines of the report after a run", () => {
  const line = (index, stamp, file, label = stamp) => ({ index, stamp, file, label, warnings: [] });
  const before = { folder: "cards", cards: [line(0, "s1", "1.png"), line(1, "s2", "2.png"), line(2, "s3", "3.png")] };
  const one = (made, stamps, files, folder = "cards") => ({ folder, cards: made, stamps, files });
  const said = (report, old = before) => C.linesAfter(old, report).map(({ index, stamp, file }) => `${index} ${stamp} ${file}`);
  assert.deepEqual(said({ folder: "cards", cards: [line(0, "n1", "1.png")] }), ["0 n1 1.png"]);                       // a run of all cards
  assert.deepEqual(said(one([line(1, "n2", "2.png")], ["s1", "n2", "s3"], ["1.png", "2.png", "3.png"])), ["0 s1 1.png", "1 n2 2.png", "2 s3 3.png"]);
  assert.deepEqual(said(one([line(0, "b1", "b1.png")], ["b1", "b2", "b3"], ["b1.png", "b2.png", "b3.png"])), ["0 b1 b1.png"]);  // another deck in the same folder
  assert.deepEqual(said(one([line(1, "n2", "2.png")], ["s1", "n2", "s3"], ["1.png", "2.png", "3.png"], "other")), ["1 n2 2.png"]);
  // the first card was removed: the others stand one place further up, and no line is there twice
  assert.deepEqual(said(one([line(0, "s2", "2.png")], ["s2", "s3"], ["2.png", "3.png"])), ["0 s2 2.png", "1 s3 3.png"]);
  // a card that was changed since, and one whose file has another name now
  assert.deepEqual(said(one([line(0, "s1", "1.png")], ["s1", "x2", "s3"], ["1.png", "2.png", "3-2.png"])), ["0 s1 1.png"]);
  assert.deepEqual(said(one([line(1, "s2", "2.png")], ["s1", "s2"], ["1.png", "2.png"]), null), ["1 s2 2.png"]);          // no run before
});

t("the reasons of a card, from the warnings of its drawing", () => {
  const reasons = (...found) => C.cardReasons(found.map(([kind, message = "m"]) => ({ field: "f", kind, message })));
  assert.deepEqual(reasons(), []);
  assert.deepEqual(reasons(["picture"]), ["no picture"]);
  assert.deepEqual(reasons(["text"], ["icon"], ["picture"], ["text", "n"], ["picture", "n"]), ["no picture", "icon missing", "text too long"]);
  assert.deepEqual(reasons(["font", "no font"], ["text"], ["place", "a placing"], ["font", "no font"]), ["text too long", "no font", "a placing"]);
  assert.deepEqual(reasons(["font", "x".repeat(81)]), ["x".repeat(80)]);
  assert.deepEqual(reasons(["constructor", "odd"]), ["odd"]);
  const fast = '"speed" is not a number from 0 to 100', away = '"name" lies outside the card';
  assert.deepEqual(reasons(["layout", away], ["value", fast], ["text"]), ["text too long", away, fast]);
  assert.deepEqual(C.checkCounts([reasons(["value", fast]), reasons(["layout", away])]), { cards: 2, ready: 0, pictures: 0, icons: 0, text: 0, other: 2 });
});

t("the deck check counts cards, not warnings", () => {
  const cards = [[], ["no picture"], ["no picture", "text too long"], ["icon missing", "no font"], ["no font", "a placing"]];
  assert.deepEqual(C.checkCounts(cards), { cards: 5, ready: 1, pictures: 2, icons: 1, text: 1, other: 2 });
  assert.deepEqual(["pictures", "icons", "text", "other"].map((count) => cards.map((reasons) => Number(C.hasReason(reasons, count))).join("")),
    ["01100", "00010", "00100", "00011"]);
  assert.deepEqual(C.checkCounts([]), { cards: 0, ready: 0, pictures: 0, icons: 0, text: 0, other: 0 });
});

t("the status sentence", () => {
  const status = (cards, ready, seconds) => C.checkStatus({ cards, ready }, seconds);
  assert.equal(C.checkStatus(C.checkCounts([[], ["no picture"], ["no picture", "text too long"]])), "3 cards, 1 ready, 2 need a look. One run makes them all, about 6 s.");
  assert.equal(status(60, 60), "60 cards, 60 ready. One run makes them all, about 2 minutes.");
  assert.equal(status(1, 1), "1 card, 1 ready. One run makes it, about 2 s.");
  assert.equal(status(1, 0), "1 card, 0 ready, 1 needs a look. One run makes it, about 2 s.");
  assert.equal(status(0, 0), "No cards yet.");
  assert.equal(status(29, 29), "29 cards, 29 ready. One run makes them all, about 58 s.");
  assert.equal(status(30, 30), "30 cards, 30 ready. One run makes them all, about 1 minute.");
  assert.equal(status(30, 30, 1.99), "30 cards, 30 ready. One run makes them all, about 1 minute.");
  assert.equal(status(3, 3, 0.05), "3 cards, 3 ready. One run makes them all, about 1 s.");
  assert.equal(status(5000, 5000, 0.4), "5000 cards, 5000 ready. One run makes them all, about 33 minutes.");
});

const isNear = (a, b) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6), `${a} is not ${b}`);
const poker = (gap, margin) => C.printGrid(210, 297, 63.5, 88.9, gap, margin);

t("the print grid", () => {
  for (const { paper, card, gap, margin, cols, rows, landscape, first, last, xs } of CASES.print_grid) {
    const g = C.printGrid(...paper, ...card, gap, margin);
    assert.deepEqual([g.cols, g.rows, g.landscape, g.places.length], [cols, rows, landscape, cols * rows]);
    isNear(g.paper, landscape ? [...paper].reverse() : paper);
    if (first) { isNear(g.places[0], first); isNear(g.places.at(-1), last); isNear(g.xs, xs); }
  }
  assert.equal(C.printGrid(210, 297, 250, 250, 3, 5).error, "A card of 250 x 250 mm does not fit the page of 210 x 297 mm with a margin of 5 mm.");
  const wide = poker(500, 200);
  assert.deepEqual([wide.cols, wide.rows, wide.landscape], [2, 1, true]);
  for (const size of [0.1, 5e-324]) assert.match(C.printGrid(2000, 2000, size, size, 0, 0).error, /more than 20,000 of them/);
  assert.deepEqual([NaN, Infinity, "3", null, true, -1, 51, 2.5].map((v) => C.printNumber("gap_mm", v)), [3, 3, 3, 3, 3, 0, 50, 2.5]);
  assert.deepEqual([C.paperSize("US Letter, 8.5 x 11 in", 1, 1), C.paperSize(C.CUSTOM_PAPER, 1, 9999), C.paperSize("constructor", 300, 200)],
    [[215.9, 279.4], [20, 2000], [300, 200]]);
});

t("the cut marks", () => {
  for (const { gap, margin, kind, length, bleed, count, short, has } of CASES.cut_marks) {
    const g = poker(gap, margin), marks = C.cutMarks(g, 63.5, 88.9, C.MARK_KINDS[kind], length, 0.25, margin, bleed);
    assert.equal(marks.length, count);
    for (const mark of has) assert.ok(marks.some((m) => m.every((v, i) => Math.abs(v - mark[i]) < 1e-6)), String(mark));
    assert.equal(C.shortMarks(g, length, margin, bleed), short);
  }
  const g = poker(3, 5), [edge, cross, , none] = C.MARK_KINDS;
  assert.equal(C.shortMarks(g, 3, 5), true);
  assert.equal(C.marksNote(g, edge, 3, 5), "");                                          // 1.25 mm at the sides: shorter than asked, and no word
  assert.equal(C.marksNote(poker(4, 5), edge, 3, 5), "Cut marks at the page edge are shorter than 1 mm or left out: there is no more room between the cards and "
    + "the edge the printer can print. A smaller gap gives them room.");
  assert.match(C.marksNote(poker(4, 5), edge, 0.5, 5), /^Cut marks at the page edge are shorter than 0\.5 mm or left out/);
  assert.deepEqual([C.marksNote(g, edge, 1, 5), C.marksNote(g, cross, 3, 5), C.marksNote(g, none, 3, 5), C.marksNote(g, cross, 4, 5, 3)], ["", "", "", ""]);
  assert.match(C.marksNote(g, cross, 3, 5, 3), /above 3 mm/);
  assert.match(C.marksNote(C.printGrid(210, 297, 63.5, 94, 2, 5), edge, 3, 5), /^Cut marks at the page edge are shorter than 1 mm/);      // above and below alone
  const lay = { size: { bleed_mm: 2.54 } };
  assert.deepEqual(C.gridNote(lay, true, 1), [5.08, "The gap is 5.08 mm: cards with bleed need twice the bleed between them."]);
  assert.deepEqual([C.gridNote(lay, true, 6), C.gridNote(lay, false, 1)], [[6, ""], [1, ""]]);
  assert.match(C.gridNote({ size: { bleed_mm: 25.5 } }, true, 3).error, /at most 25 mm/);
});

t("which picture goes where on the sheets", () => {
  for (const { count, copies, order, notes, error } of CASES.sheet_order) {
    const found = C.sheetOrder(count, copies && copies.map((text) => ({ copies: text })));
    if (error) assert.deepEqual(found, { ok: false, error });
    else assert.deepEqual(found, [order, notes]);
  }
  assert.match(C.sheetOrder(21, Array(21).fill({ copies: "999" })).error, /^20,979 cards on the sheets/);
});

t("copies, mirrored backs, pages", () => {
  for (const [values, order, said] of CASES.copies) {
    assert.deepEqual(C.expandCopies(values.map((value) => (value === null ? {} : { copies: value }))),
      [order, said.map((start) => `${start} is no number of copies, it is printed once`)]);
  }
  const deck = (count, copies) => Array.from({ length: count }, () => ({ copies }));
  assert.equal(C.expandCopies([...deck(20, "999"), { copies: "20" }])[0].length, 20000);
  assert.match(C.expandCopies(deck(21, "999")).error, /^20,979 cards on the sheets are more than the 20,000 one run can lay out/);
  assert.equal(C.expandCopies(deck(25, "x"))[1].at(-1), "5 more cards have no number of copies there, they are printed once");
  const g = poker(3, 5), back = C.mirrorPlaces(g, 4), turned = C.printGrid(215.9, 279.4, 63.5, 88.9, 3, 5);
  assert.deepEqual(back, [g.places[2], g.places[1], g.places[0], g.places[5]]);
  assert.deepEqual(C.mirrorPlaces(turned, 5)[4], turned.places[7]);
  assert.deepEqual([C.pageCount(Array(10).fill(0), 9), C.pageCount([], 9)], [2, 0]);
});

t("the names of font files, and which ones a layout needs and lacks", () => {
  for (const good of CASES.font_names.good) assert.ok(C.fontFileOk(good), good);
  for (const bad of CASES.font_names.bad) assert.ok(!C.fontFileOk(bad), JSON.stringify(bad));
  const lay = layout("creature-duel");
  assert.deepEqual(C.layoutFonts(lay), ["Cinzel[wght].ttf", "EBGaramond[wght].ttf", "EBGaramond-Italic[wght].ttf"]);
  assert.deepEqual(C.missingFonts(lay, ["cinzel[wght].ttf", "EBGaramond[wght].ttf"]), ["EBGaramond-Italic[wght].ttf"]);
  assert.deepEqual(C.missingFonts(lay, C.layoutFonts(lay)), []);
  lay.fonts.title = { regular: "Almendra.ttf", bold: "Almendra-Bold.ttf", italic: "" };
  assert.deepEqual(C.layoutFonts(lay).slice(0, 2), ["Almendra.ttf", "Almendra-Bold.ttf"]);
  lay.fonts.more = { regular: "Almendra.ttf" };
  assert.deepEqual(C.missingFonts(lay, C.PACK_FONTS), ["Almendra.ttf", "Almendra-Bold.ttf"]);           // each once
  assert.equal(C.FALLBACK_FONT, "EBGaramond[wght].ttf");
  const there = readdirSync(new URL("../../web/cards/fonts", import.meta.url)).filter((name) => name.endsWith(".ttf"));
  assert.deepEqual(C.PACK_FONTS, there.sort(C.compareText));
  assert.ok(C.PACK_FONTS.includes(C.FALLBACK_FONT));
});

t("which file a role draws with, and what its files cannot do", () => {
  for (const { what, files, present, got } of CASES.role_files) assert.deepEqual(C.roleFiles(files, present), got, what);
  for (const [kind, regular, italic, bold, said] of CASES.font_lacks) assert.deepEqual(C.fontLacks("t", kind, { regular, italic, bold }), said, `${kind} ${said}`);
  assert.deepEqual(C.roleFiles(JSON.parse('{"__proto__": {"regular": "x.ttf"}}'), []).missing, []);
});

t("which font files are stored, and over which one", () => {
  const MB = 1024 * 1024, noName = "is no font file name: it must end in .ttf or .otf and be a plain name.";
  assert.equal(C.MOST_FONT_MB, 10);
  assert.equal(C.fontRefusal("a.woff2", 1), `"a.woff2" ${noName}`);
  assert.equal(C.fontRefusal("50%.ttf", 1), `"50%.ttf" ${noName}`);
  assert.equal(C.fontRefusal("x".repeat(300) + ".ttf", 1), `"${"x".repeat(60)}..." ${noName}`);
  for (const name of ["Cinzel[wght].ttf", "cinzel[WGHT].ttf"]) assert.equal(C.fontRefusal(name, 1), `"${name}" is a font of the pack. Give your file another name.`);
  assert.equal(C.fontRefusal("a.ttf", 10 * MB), "");
  assert.equal(C.fontRefusal("a.ttf", 10 * MB + 1), '"a.ttf" has 10.1 MB; a font file can have 10 MB at most.');
  assert.equal(C.fontRefusal("a.ttf", 11 * MB), '"a.ttf" has 11 MB; a font file can have 10 MB at most.');
  assert.equal(C.sameFont(["My.ttf", "my.ttf"], "my.ttf"), "my.ttf");               // the exact name first
  assert.equal(C.sameFont(["My.ttf", "MY.ttf"], "my.TTF"), "My.ttf");
  assert.equal(C.sameFont(["\u00c4.ttf"], "\u00e4.ttf"), "");                        // only A to Z have a case
  assert.equal(C.sameFont([], "a.ttf"), "");
  // What a stored file would overwrite: on Windows also a name in another case of a letter beyond A to Z.
  assert.equal(C.fontInPlace(["\u00c4.ttf"], "\u00e4.ttf"), "\u00c4.ttf");
  assert.equal(C.fontInPlace(["\u00c4.ttf", "\u00e4.ttf"], "\u00e4.ttf"), "\u00e4.ttf");
  assert.equal(C.fontInPlace(["\u00c4.ttf", "My.ttf", "my.ttf"], "MY.ttf"), "My.ttf");
  assert.equal(C.fontInPlace(["b.ttf"], "a.ttf"), "");
});

t("the axes of a font file", () => {
  for (const [what, data, axes] of CASES.font_axes) assert.deepEqual(C.fontAxes(new Uint8Array(Buffer.from(data, "hex"))), axes, what);
  const fonts = Object.fromEntries(C.PACK_FONTS.map((name) => [name, new Uint8Array(readFileSync(new URL("../../web/cards/fonts/" + name, import.meta.url)))]));
  assert.deepEqual(C.PACK_FONTS.map((name) => C.fontAxes(fonts[name])), [[], ["wght"], ["wght"], ["wght"], ["opsz", "wght"]]);
  const inter = fonts["Inter[opsz,wght].ttf"];
  for (let cut = 0; cut < 3000; cut++) assert.equal(C.fontAxes(inter.subarray(0, cut)), null);          // its axes stand behind that
  assert.equal(C.fontAxes(inter.subarray(0, 12 + 16 * (inter[4] * 256 + inter[5]))), null);             // its table list alone
  const next = randomNumbers(1), heads = [[0, 1, 0, 0], [..."OTTO"].map((c) => c.charCodeAt(0)), [..."true"].map((c) => c.charCodeAt(0))];
  for (let i = 0; i < 5000; i++) C.fontAxes(new Uint8Array([...heads[next(3)], ...Array.from({ length: next(200) }, () => next(256))]));      // never an error
  assert.equal(C.fontAxes(new Uint8Array([0, 1, 0, 0, 2, 1, ...Array(20000).fill(0)])), null);          // 513 tables
});

t("the characters a font file has, and what a text lacks", () => {
  const bytesOf = (hex) => new Uint8Array(Buffer.from(hex, "hex"));
  for (const [what, data, chars] of CASES.font_chars) assert.deepEqual(C.fontChars(bytesOf(data)), chars, what);
  for (const what of ["form 4: a list that ends before the run does", "form 12: more groups than the table holds", "form 6: more glyphs than the table holds"]) {
    const [, data, chars] = CASES.font_chars.find(([name]) => name === what);
    assert.deepEqual(C.fontChars(bytesOf(data + "01".repeat(200))), chars, `${what}, with the next table of the file behind it`);
  }
  for (const [what, text, chars, lacking] of CASES.chars_lacking) assert.deepEqual(C.charsLacking(text, chars), lacking, what);
  const fonts = Object.fromEntries(C.PACK_FONTS.map((name) => [name, new Uint8Array(readFileSync(new URL("../../web/cards/fonts/" + name, import.meta.url)))]));
  const chars = Object.fromEntries(C.PACK_FONTS.map((name) => [name, C.fontChars(fonts[name])]));
  assert.deepEqual(C.PACK_FONTS.map((name) => [chars[name].length, chars[name].reduce((sum, [a, b]) => sum + b - a + 1, 0)]),
    [[72, 461], [52, 367], [200, 1972], [199, 2091], [206, 2849]]);
  for (const [name, r] of Object.entries(chars)) {
    assert.ok(r.every(([a, b], i) => a <= b && (i === 0 || r[i - 1][1] + 1 < a)), name);
    assert.deepEqual(C.charsLacking("Gr\u00f6\u00dfe \u00e4\u00f6\u00fc \u00c4\u00d6\u00dc \u00df \u20ac \u2014 \u00b7 \u00d7 \u00bd 0189 AZ az", r), [], name);
    if (!name.startsWith("Inter")) assert.deepEqual(C.charsLacking("\u2665\u2605\u2713\ufe0f", r), ["\u2665", "\u2605", "\u2713", "\ufe0f"], name);
  }
  assert.deepEqual(C.charsLacking("\u1e9e\u0416", chars["Cinzel[wght].ttf"]), ["\u1e9e", "\u0416"]);
  assert.deepEqual(C.charsLacking("\u1e9e\u0416", chars["Inter[opsz,wght].ttf"]), []);
});

t("a broken table of characters is no error, and a good one is read quickly", () => {
  const inter = new Uint8Array(readFileSync(new URL("../../web/cards/fonts/Inter[opsz,wght].ttf", import.meta.url)));
  const next = randomNumbers(14), heads = [[0, 1, 0, 0], [..."OTTO"].map((c) => c.charCodeAt(0)), [..."true"].map((c) => c.charCodeAt(0))];
  for (let i = 0; i < 400; i++) C.fontChars(inter.subarray(0, next(inter.length)));
  for (let i = 0; i < 4000; i++) C.fontChars(new Uint8Array([...heads[next(3)], ...Array.from({ length: next(300) }, () => next(256))]));
  const data = new DataView(inter.buffer, inter.byteOffset), count = data.getUint16(4);
  const entry = Array.from({ length: count }, (_, i) => 12 + 16 * i).find((at) => String.fromCharCode(...inter.subarray(at, at + 4)) === "cmap");
  const at = data.getUint32(entry + 8), length = data.getUint32(entry + 12), alone = new Uint8Array(28 + length);      // a font of this one table
  alone.set([0, 1, 0, 0, 0, 1, 0, 16, 0, 0, 0, 0, ...inter.subarray(entry, entry + 4), 0, 0, 0, 0, 0, 0, 0, 28, ...inter.subarray(entry + 12, entry + 16)]);
  alone.set(inter.subarray(at, at + length), 28);
  assert.deepEqual(C.fontChars(alone), C.fontChars(inter));
  for (let i = 0; i < 3000; i++) {                                                 // the table with 1 to 6 bytes changed
    const table = alone.slice();
    for (let k = next(6); k >= 0; k--) table[28 + next(length)] = [0, 1, 255, next(256)][next(4)];
    const got = C.fontChars(table);
    assert.ok(got === null || got.every(([a, b]) => 0 <= a && a <= b && b <= 0x10ffff));
  }
  const start = performance.now();
  for (let i = 0; i < 50; i++) C.fontChars(inter);
  assert.ok(performance.now() - start < 1000);
});

t("how a missing character is named and said, and which file draws a run", () => {
  assert.equal(C.MOST_CHARS_NAMED, 8);
  for (const [char, name] of CASES.char_names) assert.equal(C.charName(char), name);
  for (const [role, slot, lacking, sentence] of CASES.lacking_sentences) assert.equal(C.lackingSentence(role, slot, lacking), sentence);
  for (const [kind, weight, hasItalic, hasBold, slot] of CASES.run_slot) assert.equal(C.runSlot(kind, weight, hasItalic, hasBold), slot, `${kind} ${weight} ${hasItalic} ${hasBold}`);
});

t("roles: set a font, add a role, remove one that is not used", () => {
  const lay = layout("creature-duel");
  const a = C.setRoleFont(lay, "title", "regular", "Almendra.ttf");
  assert.equal(a.fonts.title.regular, "Almendra.ttf");
  assert.equal(lay.fonts.title.regular, "Cinzel[wght].ttf");                       // the given layout is not changed
  assert.ok(!("italic" in C.setRoleFont(lay, "body", "italic", "").fonts.body));
  const b = C.addRole(lay, "number");
  assert.deepEqual(b.fonts.number, { regular: lay.fonts.body.regular });
  assert.deepEqual(C.addRole(lay, "title").fonts, lay.fonts);                      // a role that is there keeps its files
  assert.equal(C.addRole({ fonts: { sans: { regular: "a.ttf" }, x: { regular: "b.ttf" } } }, "n").fonts.n.regular, "a.ttf");
  assert.deepEqual(C.addRole({ fonts: {} }, "a").fonts, { a: { regular: C.FALLBACK_FONT } });
  assert.deepEqual(C.rolesInUse(lay), ["title", "body"]);
  assert.match(C.removeRole(lay, "title").error, /is used by/);
  assert.ok(!("number" in C.removeRole(b, "number").layout.fonts));
  assert.match(C.removeRole({ fonts: { a: {} }, fields: [] }, "a").error, /one font role at least/);
  const odd = C.addRole(lay, "__proto__");                                         // a name like any other
  assert.ok(Object.hasOwn(odd.fonts, "__proto__") && C.readLayout(C.writeLayout(odd)).ok);
  assert.deepEqual(Object.keys(C.removeRole(odd, "__proto__").layout.fonts), Object.keys(lay.fonts));
});

t("a font role named with digits only is refused, every other name keeps its place", () => {
  // A browser puts such a name before the other roles, the run leaves it where the file has it: the first role of the
  // two would differ, and with it the font of a cost disc. Of several the first as a text is named, as Python does.
  const withFonts = (fonts) => C.readLayout({ ...layoutWith({}), fonts });
  assert.equal(withFonts({ body: { regular: "a.ttf" }, 20: { regular: "a.ttf" }, 3: { regular: "a.ttf" } }).error,
    'The font role "20" of the card layout is named with digits only. Add a letter to its name: a browser '
    + "puts such a name before the other roles, so the draft would not match the cards.");
  const names = CASES.role_names;
  assert.deepEqual(Object.keys(withFonts(Object.fromEntries(names.map((name) => [name, { regular: "a.ttf" }]))).layout.fonts), names);
  for (const name of names) assert.deepEqual(Object.keys(withFonts({ body: {}, [name]: {} }).layout.fonts), ["body", name], name);
  // "+ Add a role" reads the layout it made and shows that sentence
  const lay = layout("creature-duel");
  assert.match(C.readLayout(C.addRole(lay, "7")).error, /^The font role "7" of the card layout is named with digits only\./);
  assert.ok(C.readLayout(C.addRole(lay, "7a")).ok);
});

console.log(`\n${n} checks passed`);
