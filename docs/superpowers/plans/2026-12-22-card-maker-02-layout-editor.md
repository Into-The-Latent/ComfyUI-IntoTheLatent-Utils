# ITL Card Layout Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A node ITL Card Layout in which a layout is drawn (fields in boxes on a live draft of the card) and kept as a JSON file: New, Open, Save, Save as, Import, Export.

**Architecture:** The editor is a DOM editor of its own in `web/js/card_layout.js`; the layout lives in the node's hidden `layout_json` widget and travels to the Composer as text. `web/js/card_core.js` mirrors `nodes/card_core.py`, `web/js/card_draw.js` draws the draft in the browser, `web/js/card_ui.js` holds what all card nodes share on the page, among it the file bar that plan 04 reuses for decks.

**Tech Stack:** ES modules in the browser, ComfyUI's userdata API, Python schema node, Node.js for the checks.

**Spec:** `docs/issues/2026-12-22-card-maker-2-layout-editor.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-layout-editor`, cut from the milestone branch `feature/card-maker`. **Needs:** plan 01 merged.

**Decided here (the issue left it to the plan): an editor of its own, not a fourth spec of the shared box editor.** The shared editor (`registerLayoutSpec` in `web/js/ideogram4_prompt_builder.js`) is built around regions that carry a label, a description and colours and end in a caption: its forty hooks are `build`, `importLayout`, `sceneFields`, `labels`, `paletteLabel` and the like, and it draws boxes on a canvas over a background picture. A card field has seven kinds with their own settings and sits on a live card. Fitting that in would mean special cases in a 3,600-line file that three shipped nodes depend on. The card editor reuses the pack's small pieces instead: `chainCallback` and `hideWidgetForGood` from `web/js/utility.js`, the userdata calls the Prompt Builder uses for its templates, and the look of mock-up 3.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- Files go to `ComfyUI/user/default/itl/cards/layouts/<name>.json` through the userdata API only.
- `web/js/card_core.js` has no DOM and no ComfyUI import; it must load in Node.
- The draft is a draft: it fits text into a box taken 2 % narrower than Python does (milestone, "Known risks").
- The six standard sizes: Poker 63.5 x 88.9, Bridge 57 x 89, Tarot 70 x 120, Mini 44 x 63, Square 70 x 70, Jumbo 88.9 x 127 (mm).
- Button texts exactly as in the issue: `New`, `Open ▾`, `Save`, `Save as…`, `Import`, `Export`, `{ } JSON`, and the mark `● not saved`.

## Review Focus

1. A file with a strange name (`../x`, `con`, `a/b`, 200 characters, only dots, an emoji): saved under a safe name, never outside the layouts folder. Task 2.
2. A layout written by hand with keys the editor does not know, or a newer version: unknown keys survive Open and Save; a newer version is refused with a sentence and nothing is changed. Tasks 1 and 7.
3. The userdata folder does not exist yet, or the server answers with an error: the Open list shows the starters and says in one line that own layouts could not be read; Save says what failed. Task 3.
4. A box dragged off the card, resized to nothing, or typed as `-5` or as text in the millimetre fields: held on the card with a smallest size; a field that cannot be read keeps its last value. Task 6.
5. A layout with 60 fields, and a workflow loaded with a broken `layout_json`: the editor stays usable; the broken text is left as it is and the status line says what is wrong (as `_ibRebuild` in `web/js/image_batch.js`). Task 5.

## File Structure

| File | Does |
|---|---|
| `web/js/card_core.js` | Twin of `nodes/card_core.py`; writing a layout; names; sizes; boxes; undo (new) |
| `web/js/card_ui.js` | Elements, styles, pop-over, status line, userdata files, asset URLs, fonts, the file bar (new) |
| `web/js/card_draw.js` | The draft of a card as DOM (new) |
| `web/js/card_layout.js` | The Layout node's editor (new) |
| `nodes/card_nodes.py`, `__init__.py` | `ITLCardLayout` (modify) |
| `tests/js/card_core.check.mjs`, `tests/card_cases.json`, `tests/test_card_nodes.py` | Tests (new, modify, modify) |
| `README.md` | Section "ITL Card Layout" (modify) |

---

### Task 1: The JavaScript twin of the core

**Files:**
- Create: `web/js/card_core.js`
- Create: `tests/js/card_core.check.mjs`

**Interfaces:**
- Consumes: `tests/card_cases.json` and the behaviour of `nodes/card_core.py` (plan 01).
- Produces: `KINDS`, `ICON_ADVANCE`, `readLayout`, `layoutColumns`, `fieldText`, `fieldShown`, `pick`, `parseColour`, `parseFill`, `readDeck`, `parseRuns`, `splitParagraphs`, `fitLine`, `fitBlock`, `blockHeight`, `cardPx`, `cardLabel`, `halfUp`, `unitWidth`, `lineWidth`, `paragraphGap`, `LINE_HEIGHT`, `PARAGRAPH_GAP`, `FLAVOUR_GAP`, `SMALLEST_LINE_PX`, `writeLayout`. Readers return `{ ok: true, layout }`, `{ ok: true, deck }` or `{ ok: false, error }`. Tuples become arrays, dicts objects.

- [ ] **Step 1: Write the failing check**

```js
// tests/js/card_core.check.mjs
// Checks for web/js/card_core.js, the twin of nodes/card_core.py. Run: node tests/js/card_core.check.mjs
// The cases are the ones of tests/test_card_core.py, and tests/card_cases.json is read by both.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../../web/js/card_core.js";

const file = (rel) => readFileSync(new URL("../../" + rel, import.meta.url), "utf8");
const CASES = JSON.parse(file("tests/card_cases.json"));
const layout = (name) => C.readLayout(file(`web/cards/layouts/${name}.json`)).layout;
const halfEm = (kind, text, px) => text.length * px * 0.5;
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("starter layouts are read, sizes in pixels", () => {
  for (const name of ["creature-duel", "oracle-deck", "stat-battle", "party-quiz", "monster-battle"]) {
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
  for (const c of CASES.fit_block) {
    const r = C.fitBlock(C.splitParagraphs(c.text), c.width, c.height, c.max_px, c.min_px, c.step, halfEm);
    assert.deepEqual([r.px, r.fits], [c.px, c.fits], JSON.stringify(c));
    assert.deepEqual(r.lines.map((l) => l.units.map((u) => u[1])), c.lines, JSON.stringify(c));
  }
});

t("a layout written and read again is the same, unknown keys kept, number lists on one line", () => {
  for (const name of ["creature-duel", "oracle-deck", "stat-battle", "party-quiz", "monster-battle"]) {
    const text = file(`web/cards/layouts/${name}.json`);
    assert.deepEqual(JSON.parse(C.writeLayout(C.readLayout(text).layout)), JSON.parse(text), name);
  }
  const out = C.writeLayout({ ...C.readLayout(file("web/cards/layouts/oracle-deck.json")).layout, mine: { a: 1 } });
  assert.equal(JSON.parse(out).mine.a, 1);
  assert.match(out, /"box": \[0, 0, 1, 1\]/);
});

console.log(`\n${n} checks passed`);
```

- [ ] **Step 2: Run it to see it fail**

Run: `node tests/js/card_core.check.mjs`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Write `web/js/card_core.js`**

Function by function the twin of `nodes/card_core.py`, same rules, same sentences in the errors. The header says so and names the check, as `web/js/image_batch_core.js` does. `readLayout` keeps the keys of the file in their order and fills defaults only where a key is missing, so writing gives the file back. `writeLayout` is `JSON.stringify(layout, null, 2)` with every list of plain numbers put on one line (take `pretty` from mock-up 3), and a line break at the end.

The sentence for text that is no JSON starts as in Python (`The card layout is not valid JSON: `); the reason behind the colon is the browser's own and may differ.

One difference from Python must be handled: the starter files hold the filled defaults already, so "written and read again is the same" holds for them. Do not add keys the file did not have.

Read "What the build of plan 01 settled" in the shared file before you write the twin. Two points bite here: `halfUp` is `Math.round` (Python's `half_up` exists so both give the same pixel count, e.g. 2.75 in at 150 dpi is 413 in both), and a line breaks only at a space (`_break_paragraph` and `_word_starts` in `nodes/card_core.py`). Add to `tests/card_cases.json` whatever case you need to pin a rule in both languages; a case added there must pass in `tests/test_card_core.py` too. That file has a third list since the review of plan 01, `parse_runs` (`{ text, runs, flavour }`): the check of Step 1 reads it as well and asserts `parseRuns(text)` against `runs` and the flavour of `splitParagraphs(text)[0]` against `flavour`. Take the mark patterns (`_EDGE`, `_BOLD3_SRC`, `_BOLD_SRC`, `_ITALIC_SRC`, `_ICON_SRC`) from `nodes/card_core.py` character for character; they were run in Node against all cases of that list.

- [ ] **Step 4: Run the checks**

Run: `node tests/js/card_core.check.mjs` and `python -m pytest -q`
Expected: every check passes (the eight of Step 1 and the ones you added for `parse_runs` and `layout_errors`); pytest green.

- [ ] **Step 4b: One list of wrong layouts for both languages**

`read_layout` refuses wrong values with a sentence that names the field and the key (plan 01, Task 8, Part C): colours and fills, `scale`, `weight`, `max`, `min`, `lineW`, `borderW`, `radius`, `cols`, `background`. The twin must refuse the same layouts with the same sentences. Move the rows of `test_a_wrong_value_in_a_field_names_the_field_and_the_key` in `tests/test_card_core.py` into `tests/card_cases.json` as the list `layout_errors` (`{ "field": {...}, "words": [...] }`), let that test read the list, and add a check to `tests/js/card_core.check.mjs` that reads it too: for each row, `readLayout` of the same two-field layout gives `ok: false` and an `error` that holds every one of the words. Then one check that compares the whole sentence: run `python -c` once by hand to print the sentences Python gives for three of the rows, and assert those three texts in the check, so "the same sentences" is pinned and not only the words.

- [ ] **Step 5: Commit**

```bash
git add web/js/card_core.js tests/js/card_core.check.mjs
git commit -m "feat(cards): the core in JavaScript, checked against the same cases"
```

---

### Task 2: Names, sizes, boxes and undo as pure functions

**Files:**
- Modify: `web/js/card_core.js`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces:
  - `safeName(text) -> string`
  - `sameJson(a, b) -> boolean`
  - `STANDARD_SIZES` = `[{ key, name, width_mm, height_mm }]`
  - `sizeLabel(layout) -> string` (for example `"Poker 63.5 x 88.9 mm"`, `"Custom 80 x 80 mm"`)
  - `setStandardSize(layout, key) -> layout` and `turnCard(layout) -> layout` (both return a changed copy)
  - `boxToMm(box, layout) -> [x, y, w, h]` and `mmToBox(mm, layout) -> box`
  - `holdBox(box) -> box` (on the card, not smaller than 2 % x 1.5 %)
  - `snapBox(box, layout, stepMm) -> box`
  - `newField(kind, layout) -> field`
  - `makeHistory(limit) -> { push(state), undo(), redo(), canUndo(), canRedo() }` (states are JSON texts)

- [ ] **Step 1: Write the failing checks** (append before the last `console.log`)

```js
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
```

`boxToMm` rounds to 2 decimals. `holdBox` first caps the size at the whole card and at the smallest size, then moves the box until it lies on the card.

- [ ] **Step 2: Run it to see it fail**

Run: `node tests/js/card_core.check.mjs`
Expected: FAIL at "file names are made safe".

- [ ] **Step 3: Add the functions to `web/js/card_core.js`**

Not fixed by the checks:
- `safeName`: cut the text at every `/` and `\`; drop the parts that are empty or hold only dots and spaces (so `../../x` is `x`); join the rest with `_` (so `a/b` is `a_b`); drop a trailing `.json`; the characters `: * ? " < > |` become `_`; leading and trailing dots and spaces go; a Windows device name (`con`, `prn`, `aux`, `nul`, `com1`-`com9`, `lpt1`-`lpt9`, any case) gets `_` at its end; at most 80 characters; empty becomes `untitled`.
- `turnCard` swaps width and height and leaves the boxes as they are (they are parts of the card).
- `setStandardSize` sets `size.name`, `width_mm`, `height_mm`; a layout that was turned stays turned.
- `sizeLabel` uses `size.name` when the size equals that standard size in either direction or the name is no standard name; else `Custom`.
- `newField`: box `[0.25, 0.4, 0.5, 0.08]`, for `textblock` and `list` `[0.25, 0.4, 0.5, 0.2]`; `font` the layout's first role for kinds with text; `color` `"#222222"`; a shape gets `fill` `"#ffffff"`; a statbar `label` `"New stat"`; `takes` is `new_<kind>`, with `_2`, `_3` when the layout reads that column already.
- `makeHistory(limit)` keeps at most `limit` states in all, the current one among them. `undo()` and `redo()` give the state to show, or `null` at the end. A push after an undo drops what could be redone. Pushing the state that is current already changes nothing.

- [ ] **Step 4: Run the checks**

Run: `node tests/js/card_core.check.mjs`
Expected: every check passes; the last line names their number (six more than after Task 1).

- [ ] **Step 5: Commit**

```bash
git add web/js/card_core.js tests/js/card_core.check.mjs
git commit -m "feat(cards): names, sizes, boxes and undo for the layout editor"
```

---

### Task 3: What the card nodes share on the page

**Files:**
- Create: `web/js/card_ui.js`

**Interfaces:**
- Consumes: `safeName`, `sameJson` (Task 2); `supportBar` (plan 01).
- Produces (all from `web/js/card_ui.js`):
  - `el(tag, cls, text, title)`, `injectStyle(id, css)`
  - `assetUrl(rel)`: the URL of `web/cards/<rel>`, built from `import.meta.url`
  - `loadFonts(layout) -> Promise`: registers every file of `layout.fonts` with `document.fonts` under the family name `itl-card-<file name without ending>`; `fontFamily(layout, role, italic) -> string`
  - `popover(anchor, content, width) -> { close }`
  - `statusLine(parent) -> { say(text, kind) }`, kinds `"ok"`, `"warn"`, `"error"`, `""`
  - `files = { list(dir), read(path), write(path, text), remove(path) }`: `list` gives names without `.json`, sorted, and `[]` when the folder is missing; `read` gives text or `null`; `write` and `remove` give `true` or throw an `Error` with a sentence
  - `ask(anchor, question, answers) -> Promise<string>`: a small panel with buttons, for "Save, Discard, Cancel" and "overwrite?"
  - `askName(anchor, question, proposal) -> Promise<string | null>`
  - `fileBar(opts) -> { el, name(), setName(name, origin), refresh() }` with
    ```js
    opts = {
      label,          // "layout" or "deck", used in the texts
      dir,            // "itl/cards/layouts"
      starters,       // async () => [{ name, text }], shown first and read-only; () => [] for none
      current,        // () => the JSON text in the node now
      open,           // (text, name, origin) => void; origin: "starter" | "mine" | "import" | "new"
      blank,          // () => the JSON text New makes
      describe,       // (text) => the small second line in the Open list
      preview,        // (text, element) => void, draws the small picture of an entry; optional
      importers,      // [{ label, hint, accept, read: (text, fileName) => ({ ok, text, name, error }) }]
      exporters,      // [{ label, hint, fileName: () => string, text: () => string }]
      remember,       // (state) => void and
      recall,         // () => state: keeps { name, origin } with the node (node.properties)
      say,            // (text, kind) => void, the node's status line
    }
    ```

- [ ] **Step 1: Write `web/js/card_ui.js`**

Browser only; it may import `card_core.js`, `card_support.js`, and `app` from `window.comfyAPI.app`. The behaviour of the file bar, from the issue ("The file bar"):
- The bar shows `<name>.json` and, while `!sameJson(current(), text last saved or opened)`, the mark `● not saved`. `refresh()` checks again; the editors call it after every change.
- **New:** `open(blank(), "untitled", "new")`.
- **Open ▾:** a pop-over with "Starter layouts" (from `starters`) and "My layouts" (from `files.list(dir)`), each entry with `preview`, the name and `describe`; own entries have a bin that asks once before it removes. When the list cannot be read, one line says so and the starters still show.
- **Save:** for the origin `"starter"` or `"new"` it does what Save as does; else `files.write`.
- **Save as…:** `askName`, then `safeName`; a name that exists asks before it overwrites; a starter's name is refused with a sentence.
- **Import:** one importer runs at once; several show a small menu first (label and hint). The file is read as text and given to `read`; a refusal is said in the status line and nothing changes.
- **Export:** the same with `exporters`; a download through a temporary `<a download>`.
- **{ } JSON:** a window over the page with the file as text, a Copy and a Close button.
- New, Open and Import while "not saved" shows ask first: Save, Discard, Cancel.
- With one importer the button reads `Import`, with several `Import ▾`; the same for Export.
- After a workflow loads, the bar recalls `{ name, origin }` and reads that file once to know whether the node's text is saved.

Take the look from `.fbar`, `#pop`, `.mi`, `#modal`, `.toast` and the functions `fileBar`, `fileAct`, `openLayouts`, `openPop`, `modal` of mock-up 3. The pop-over is a child of `document.body`, placed under its anchor in page coordinates, so the node's canvas zoom does not clip it.

- [ ] **Step 2: Check that nothing here trips the guard**

Run: `python -m pytest tests/test_requirements.py -q`
Expected: passed.

- [ ] **Step 3: Commit**

```bash
git add web/js/card_ui.js
git commit -m "feat(cards): shared page helpers and the file bar"
```

This file has no check of its own in Node: everything in it needs a browser. It is exercised by Task 8 on screen.

---

### Task 4: The draft of a card in the browser

**Files:**
- Create: `web/js/card_draw.js`

**Interfaces:**
- Consumes: `card_core.js`; `loadFonts`, `fontFamily`, `injectStyle` from `card_ui.js`.
- Produces: `drawCard(root, layout, card, width, pictures) -> warnings`, where `pictures = { url(column, name), iconUrl(name) }` (each gives a URL or `null`) and warnings are `[{ field, kind, message }]` as in Python. `samplePictures` is the object that serves the pack's samples: `url` looks in `samples/frames/<name>.jpg` for the column `frame`, else `samples/art/<name>.jpg`; `iconUrl` in `samples/icons/<name>.png`.

- [ ] **Step 1: Write `web/js/card_draw.js`**

Port `renderCard` of mock-up 3 to the real layout format: kinds `textblock`, `picture`, `statbar` (the mock-up calls them `block`, `image`, `bar`), `takes` in place of `col` and `pattern`. Use the core for everything that has a rule: `fieldShown`, `fieldText`, `pick`, `parseRuns`, `splitParagraphs`. Text is fitted by letting the browser lay it out and shrinking, as the mock-up does, with these differences:
- the box counts as 2 % narrower than it is (padding of 1 % of the box width on each side, on top of the field's own);
- the font of a role is `fontFamily(layout, role, italic)`;
- sizes from `max` and `min` are multiplied by `width / cardPx(layout, 300)[0]`;
- the card element has `font-optical-sizing: none`, so Inter is set at its default optical size as Python sets it (shared file, "What the build of plan 01 settled");
- what stands together without a space (a word with the marks, icons and characters that touch it: `**Swift**.`, `{ember}{ember}:`) goes into one element with `white-space: nowrap`, so the browser can only break a line where Python breaks it; a non-breaking space stays one;
- the widths of list columns and the space beside a single line are those of `nodes/card_draw.py` (shared file, "What the browser draft must copy").
Warnings carry the same `kind` and the same sentences as `render_card` in `nodes/card_draw.py`. The card element gets the class `itl-card-draft`.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_draw.js
git commit -m "feat(cards): the draft of a card in the browser"
```

It is checked on screen in Task 8, against the cards Python makes.

---

### Task 5: The node, and its editor with fields and boxes

**Files:**
- Modify: `nodes/card_nodes.py`, `__init__.py`, `tests/test_card_nodes.py`
- Create: `web/js/card_layout.js`

**Interfaces:**
- Consumes: Tasks 1 to 4; `supportBar`.
- Produces:
  - `class ITLCardLayout`, node id `ITLCardLayout`, display name `ITL Card Layout`; input `layout_json` (STRING, default: the text of `web/cards/layouts/creature-duel.json`); output `layout` (STRING).
  - On the page: `node._cardLayout` (the layout object), `node._cardLayoutChanged(reason)` (writes `layout_json`, pushes undo, redraws, refreshes the file bar), `node._cardSample` (`{ cards, index }`).

- [ ] **Step 1: Write the failing test** (append to `tests/test_card_nodes.py`)

```python
def test_the_layout_node_hands_its_layout_on():
    from nodes.card_nodes import ITLCardLayout
    text = (Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts" / "party-quiz.json").read_text(encoding="utf-8")
    (out,) = ITLCardLayout.execute(layout_json=text).result
    assert json.loads(out)["name"] == "Party quiz"
    cards, _, _ = run(layout=out, deck=json.dumps({"category": "Nature", "question": "Why?", "answer": "so", "id": "1"}))
    assert cards.shape == (1, 750, 1050, 3)
    with pytest.raises(ValueError, match="not a card layout"):
        ITLCardLayout.execute(layout_json='{"format": "x"}')
```

Add `from pathlib import Path` to the imports of the file.

- [ ] **Step 2: Run it to see it fail**

Run the runner script of the shared file.
Expected: FAIL, `ITLCardLayout` cannot be imported.

- [ ] **Step 3: Write `ITLCardLayout` and register it**

`execute` reads the text with `read_layout` (so a broken layout stops the run here, with its sentence) and gives the text on unchanged. No `is_output_node`. Tooltip of `layout_json`: "The layout as JSON. Hidden in the UI and kept in sync by the editor."

- [ ] **Step 4: Run the tests**

Run the runner script, then `python -m pytest -q`.
Expected: all passed.

- [ ] **Step 5: Write the editor, first part: `web/js/card_layout.js`**

An extension for `ITLCardLayout`, built as `web/js/image_batch.js` is (hide `layout_json` with `hideWidgetForGood`, one DOM widget for the editor, rebuild from the hidden widget on create and after a workflow loads, a status line). Default node width 700. Inside, as group 1 of mock-up 3 (`editor`, `settings`, `drag`, the `addf` handler):
- the support bar with the file bar's place on its left (the bar itself comes in Task 7);
- **left:** the size dropdown with the six standard sizes and the turn button (`setStandardSize`, `turnCard`); the field list, top line in front, each line with the kind as a coloured tag, the name, forward, back, hide; the dropdown of kinds and "+ Add" (`newField`);
- **right:** the card as a draft (`drawCard` with `samplePictures`) at 60 % strength, a box over every field that is not hidden, the chosen one in amber with a handle; the switches Guides (off until plan 03 gives it something to show), "Snap 0.5 mm", "Flat sketch"; "Sample card" with two arrows;
- **under the card:** the settings of the chosen field, by kind as in the issue's table, the box as X, Y, W, H in millimetres (`boxToMm`, `mmToBox`), Turn, "Show only if", Duplicate, "Remove this field".
- Dragging a box moves it, dragging the handle resizes it; both go through `holdBox` and, with Snap on, `snapBox`.
- A field's name is its `name`, else its `label`, else its `takes`, else its kind.
- **Sample card:** the sample deck of the starter the layout came from (`web/cards/decks/`, by the deck's `"layout"`), else one card whose every column holds its own name. Plan 04 adds the cards of a wired Deckbuilder in front.
- A `layout_json` that cannot be read is left as it is; the status line shows the sentence, and the editor shows an empty card (Review Focus 5).
- Every change goes through `node._cardLayoutChanged`, which writes `writeLayout(node._cardLayout)` into the widget.

- [ ] **Step 6: Commit**

```bash
git add nodes/card_nodes.py __init__.py tests/test_card_nodes.py web/js/card_layout.js
git commit -m "feat(cards): ITL Card Layout with fields and boxes"
```

---

### Task 6: Undo, the keyboard, typed boxes

**Files:**
- Modify: `web/js/card_layout.js`

**Interfaces:**
- Consumes: `makeHistory`, `holdBox`, `snapBox`, `mmToBox`.

- [ ] **Step 1: Add to the editor**

- **Undo and redo:** `makeHistory(50)` per node; `_cardLayoutChanged` pushes the layout's text, but a drag pushes once when the mouse is let go, and typing pushes after 800 ms of rest. Ctrl+Z and Ctrl+Y (also Ctrl+Shift+Z) while the pointer is over the node or a field of it has the focus; two small buttons beside the switches do the same. The keys must not reach ComfyUI's own undo: stop the event.
- **Arrow keys** move the chosen box by 0.5 mm, with Shift by 5 mm. **Delete** removes the chosen field. **Ctrl+D** duplicates it (a copy 3 % lower and to the right, chosen afterwards). Only while the pointer is over the card area and no text field has the focus.
- **Typed boxes:** a value that is no number leaves the field as it was and turns the input red until it is one; a number goes through `mmToBox` and `holdBox`.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_layout.js
git commit -m "feat(cards): undo, keys and typed boxes in the layout editor"
```

---

### Task 7: The file bar on the Layout node

**Files:**
- Modify: `web/js/card_layout.js`

**Interfaces:**
- Consumes: `fileBar`, `files`, `assetUrl`, `drawCard`, `readLayout`, `writeLayout`, `sizeLabel`.

- [ ] **Step 1: Put the file bar into the left part of the support bar**

```js
fileBar({
  label: "layout", dir: "itl/cards/layouts",
  starters: /* the five files of web/cards/layouts, fetched through assetUrl */,
  current: () => node.widgets.find((w) => w.name === "layout_json").value,
  open: (text, name, origin) => { /* readLayout; on ok set node._cardLayout, clear the history, redraw */ },
  blank: () => /* a layout named "Untitled": Poker size, background "#f4efe4", no fields */,
  describe: (text) => /* sizeLabel + " · " + n + " fields" */,
  preview: (text, element) => /* drawCard at 40 px width with the layout's sample card */,
  importers: [{ label: "A layout file (.json)", hint: "", accept: ".json", read: /* readLayout; refuse what is no layout */ }],
  exporters: [{ label: "Layout as JSON", hint: "", fileName: () => name + ".json", text: /* current */ }],
  remember: (s) => { node.properties.cardFile = s; }, recall: () => node.properties.cardFile,
  say: status.say,
})
```
An imported or opened file of a newer version is refused by `readLayout`; `open` is then not called and the node keeps what it had (Review Focus 2). `_cardLayoutChanged` calls `bar.refresh()`.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_layout.js
git commit -m "feat(cards): save, open, import and export layouts"
```

---

### Task 8: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In the chapter "Card Maker", before "ITL Card Composer": a section "### ITL Card Layout" with what a layout is (fields in boxes, seven kinds, one table), the file bar and where the files are kept (`ComfyUI/user/default/itl/cards/layouts/`), the keys, and one picture of the node (`assets/CardMaker-layout.jpg`, a screenshot from the check below).

- [ ] **Step 2: Check on screen (BenQ)**

The seven steps of "Check in the browser" of the issue, with the test ComfyUI of the shared file. In addition:
- for each of the five starters, the draft beside the card the Composer makes: the same boxes, and for the sample cards the same line breaks; say where they differ;
- Review Focus 1: Save as `../../evil` and as `con`; look into `<test ComfyUI>\user\default\itl\cards\layouts\` and name the files that were written;
- Review Focus 3: with the folder `itl\cards` removed, Open ▾ still lists the starters; Save then makes the folder;
- Review Focus 5: a layout with 60 duplicated fields stays usable; a workflow whose `layout_json` is `{nope` loads with the sentence in the status line.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md assets/CardMaker-layout.jpg
git commit -m "docs(cards): ITL Card Layout in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-layout-editor
gh pr create --base feature/card-maker --title "ITL Card Layout: draw the layout, keep it as a JSON file" --body-file <a file with the report>
```

---

### Task 9: Fixes from the review

Added on 2026-12-22, after Tasks 1 to 8 were built (pull request 33) and reviewed. Same branch, same pull request. Every point is decided; the reason is given in a sentence. Parts A and B change `nodes/card_core.py` too: the planning session decided that, because the twin and Python must refuse and compute the same.

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `web/js/card_ui.js`, `web/js/card_draw.js`, `web/js/card_layout.js`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

Work part by part: write the tests and checks of a part, see them fail, change the code, see everything pass (`python -m pytest -q`, all `node tests/js/*.check.mjs`), commit, push.

#### Part A: a file name cannot leave the layouts folder

Reason: the reviewer overwrote `user/default/victim.json` twice without being asked. Once through a workflow whose `properties.cardFile` named `../../../victim` (the bar trusted it and Save wrote there), once through an imported file named `a%2f..%2fvictim2.json` (ComfyUI decodes a name that holds `%` a second time). `comfy.settings.json` lies in that folder.

- [ ] **A1: Checks in `tests/js/card_core.check.mjs`**

```js
t("a percent sign cannot stay in a file name", () => {
  assert.equal(C.safeName("a%2f..%2f..%2fvictim"), "a_2f.._2f.._2fvictim");
  assert.equal(C.safeName("50% off"), "50_ off");
  assert.equal(C.safeName("%"), "_");
});

t("only a name that is safe as it stands is a file's name", () => {
  for (const name of ["my-duel", "My duel 2", "🐉 drake", "con_"]) assert.equal(C.isSafeName(name), true, name);
  for (const name of ["../../../victim", "a/b", "a%2fb", "con", "x.json", " x", "", 5, null, { a: 1 }, ["x"]]) assert.equal(C.isSafeName(name), false, JSON.stringify(name));
});
```

- [ ] **A2: Change the code**
  - `safeName` in `web/js/card_core.js`: `%` becomes `_`, with the other characters.
  - New in `web/js/card_core.js`: `isSafeName(name) -> boolean`: a text for which `safeName(name) === name`.
  - `web/js/card_ui.js`: what `recall()` gives (it comes with a workflow) is used only when it is an object whose `origin` is one of `"starter"`, `"mine"`, `"import"`, `"new"` and whose `name` passes `isSafeName`. A name that does not pass is replaced by `safeName(String(name))` when it is a text or number, else by `untitled`, and the origin becomes `"import"`, so the next Save asks for a name. An unknown origin becomes `"import"` too.
  - One function in `card_ui.js` builds the path of a file, `dir + "/" + name + ".json"`, and every read, write and remove of the bar goes through it. It throws an `Error` with a sentence when `!isSafeName(name)`; the bar says that sentence in the status line.
  - A Save that throws for any reason says so in the status line and changes nothing.
- [ ] **A3: Run everything, commit, push.** `fix(cards): a file name from a workflow or a file cannot leave the layouts folder`

#### Part B: no value in a file freezes the page, and both languages refuse the same

Reason: a text block with `"max": 1e17` never came back in the browser (above 1e16 a JavaScript number does not change when 1 is added), and opening the Open list was enough, because it draws a preview of every file. A field's `name` that was an object stopped the Open list in the middle.

- [ ] **B1: Cases in `tests/card_cases.json`**

To the list `fit_line`:
```json
{"text": "aaaaaaaaaa", "width": 100, "start_px": 1000000, "px": 20.0, "shrunk": true},
{"text": "aaaaaaaaaa", "width": 101, "start_px": 1000000.25, "px": 19.75, "shrunk": true},
{"text": "aaaa", "width": 0, "start_px": 1000000, "px": 4.0, "shrunk": true},
{"text": "", "width": 0, "start_px": 30, "px": 30.0, "shrunk": false},
{"text": "aaaaaaaaaaaaaaaaaaaaaa", "width": 5.9, "start_px": 3.9, "px": 3.9, "shrunk": false}
```
To the list `layout_errors` (rows for field 2 of the two-field layout):
```json
{"field": {"max": 1e17}, "words": ["field 2", "\"max\""]},
{"field": {"min": 4001}, "words": ["field 2", "\"min\""]},
{"field": {"name": {"toString": 1}}, "words": ["field 2", "\"name\""]},
{"field": {"takes": 5}, "words": ["field 2", "\"takes\""]},
{"field": {"weight": true}, "words": ["field 2", "\"weight\""]},
{"field": {"colorBy": {}}, "words": ["field 2", "\"colorBy\""]},
{"field": {"box": [0, 0, true, 1]}, "words": ["field 2", "\"box\""]}
```
A new list `layout_errors_top`, rows of `{ "change": {...}, "words": [...] }`; `change` is laid over the two-field layout as a whole (`{**layout, **change}`):
```json
{"change": {"size": {"width_mm": 1e9, "height_mm": 88.9}}, "words": ["width_mm"]},
{"change": {"size": {"width_mm": 63.5, "height_mm": 2001}}, "words": ["height_mm"]},
{"change": {"size": {"width_mm": 63.5, "height_mm": 88.9, "dpi": 2401}}, "words": ["dpi"]},
{"change": {"size": {"width_mm": 63.5, "height_mm": 88.9, "name": 5}}, "words": ["size", "name"]},
{"change": {"fonts": []}, "words": ["\"fonts\""]},
{"change": {"background": "white"}, "words": ["background"]}
```
Both languages read all three lists: a parametrised test in `tests/test_card_core.py` for `layout_errors_top` (as the one for `layout_errors`), and the check in `tests/js/card_core.check.mjs`. Also in both:
  - a size of exactly 2000 mm, a dpi of exactly 2400 and a `max` of exactly 4000 are read;
  - `read_layout` of a text that holds `NaN` or `Infinity` as a value (`'{"format": "itl-card-layout", "size": {"width_mm": NaN, "height_mm": 88.9}, "fields": []}'`) is refused with a sentence that holds `not valid JSON`;
  - the line fitting does not walk: with a measure that counts its calls, `fit_line("aaaaaaaaaa", 100, 1000000, counting)` gives `(20.0, True)` with fewer than 100 calls.

- [ ] **B2: Change `nodes/card_core.py` and its twin, the same in both**
  - Ranges, each with a sentence in the style of the others: `max` and `min` above 0 and at most 4000; `width_mm` and `height_mm` above 0 and at most 2000; `dpi` above 0 and at most 2400.
  - `name` of a field and `name` of the size must be a text when they are there (`"name" must be a text.`). The part of the sentence that says where (`field 2 (...)`) uses the field's `name`, else its `takes`, only when that is a text; else the kind. So the sentence is the same in both languages whatever the file holds.
  - `NaN`, `Infinity` and `-Infinity` are no JSON: `read_layout` and `read_deck` refuse a text that holds them (`json.loads(..., parse_constant=...)` raising), with the sentence for text that is no JSON.
  - `fit_line` goes to the right neighbourhood at once and then steps as before, so its result does not change:
    ```python
    px = float(start_px)
    if px > SMALLEST_LINE_PX:
        first = measure("text", text, px)
        if first > width:
            if width <= 0:
                px = float(SMALLEST_LINE_PX)
            else:                       # widths grow with the size: a quarter above the size that would fit
                skip = math.floor((px - px * width / first * 1.25) / 0.5)
                if skip > 0:
                    px = max(float(SMALLEST_LINE_PX), px - skip * 0.5)
    while px > SMALLEST_LINE_PX and measure("text", text, px) > width:
        px = max(float(SMALLEST_LINE_PX), px - 0.5)
    return px, px < start_px * 0.5
    ```
    (Run against the old loop on 20,000 random cases with the tests' measure and on 1,500 with a real font: the same result every time.)
  - `web/js/card_draw.js`: its own search for a size (`search`) is bounded the same way: it never starts above the box height and it ends after a fixed number of steps, whatever the numbers are.
  - `web/js/card_layout.js` and `web/js/card_ui.js`: what is shown from a file (`describe`, the preview, the names in the lists) is turned into text in one helper and drawn inside a `try`; a file that cannot be described is listed with its file name and the words `cannot be read`, and the list goes on.
- [ ] **B3: Run everything, commit, push.** `fix(cards): limits for sizes in a layout, line fitting without the walk, names must be texts`

#### Part C: the file bar does not overwrite or fail without a word

- [ ] **C1: Change `web/js/card_ui.js`**
  - **A save that is still running** when another layout is opened: the bar counts its turns (it has `turn`); what comes back from a write is used only when the turn is still the one that started it. Reason: the reviewer ended with "Oracle deck" in the node under the name `one.json`, and the next Save wrote it there.
  - **The file changed under the node.** Before a Save over a file of one's own (origin `mine`) the bar reads the file; when it exists and is not the text this node last read or wrote, it asks `<name>.json was changed since you opened it. Overwrite it?` with `Overwrite` and `Cancel`. Reason: two Layout nodes on one file, or a workflow that names a file you have with other content, overwrote without a question.
  - **The starters cannot be fetched:** the Open list says so in one line and still lists "My layouts"; Save as still works, and refuses a starter's name by the list of names in `card_core.js`. Reason: an empty panel, and a Save as that did nothing and said nothing.
  - **`claimKey`:** the assignment that wraps ComfyUI's `undoRedo` is inside a `try`. When it cannot be made, the editor's keys still work, and nothing is thrown.
  - **The `{ } JSON` window** closes when its node is removed.
- [ ] **C2: Check on screen** (Part E) and by a small stand-in where one can be written without a browser; `card_ui.js` has no check of its own in Node and needs none added for this.
- [ ] **C3: Run everything, commit, push.** `fix(cards): the file bar asks before it overwrites a changed file, and says when something fails`

#### Part D: the editor

- [ ] **D1: Checks in `tests/js/card_core.check.mjs`**

```js
t("moving a box keeps its size", () => {
  assert.deepEqual(C.moveBox([0.1, 0.5, 0.8, 0.004], 0, 0.01), [0.1, 0.51, 0.8, 0.004]);        // a thin line stays thin
  assert.deepEqual(C.moveBox([0.1, 0.5, 0.8, 0.004], 0.5, 0.9), [0.2, 0.996, 0.8, 0.004]);      // held on the card
  assert.deepEqual(C.moveBox([-0.05, -0.04, 1.1, 1.08], 0.3, -0.3), [0, -0.08, 1.1, 1.08]);      // bigger than the card: it keeps covering it
  assert.deepEqual(C.moveBox([0.2, 0.2, 0.3, 0.3], -1, -1), [0, 0, 0.3, 0.3]);
});
```
(`0.5 + 0.01`, `1 - 0.004` and `1 - 1.08` are not exact in floating point: compare with a tolerance of 1e-9.)

- [ ] **D2: Change the code**
  - New in `web/js/card_core.js`: `moveBox(box, dx, dy) -> box`: width and height stay; x is held between `min(0, 1 - w)` and `max(0, 1 - w)`, y the same with the height. Dragging a box and the arrow keys use it. `holdBox` stays for the handle (resizing by hand). A typed width or height may be anything above 0 and up to 2; a typed X or Y goes through `moveBox`. Reason: an arrow key made a thin line 0.004 high into one 0.015 high, and an art box that reached over the edge was cut to the card.
  - While a question of the bar is open ("Save, Discard, Cancel", a name, "Overwrite?"), the editor's keys do nothing. Reason: Delete removed a field behind the open question.
  - `web/js/card_draw.js`: a number disc whose font file is missing gives the warning the other texts give (`missingFont`); in a text block "is too long for its box" comes before a missing icon, as in `render_card`.
- [ ] **D3: Run everything, commit, push.** `fix(cards): moving a box keeps its size, keys rest while a question is open`

#### Part E: close the task

- [ ] **E1: Check on screen (BenQ)** with the test ComfyUI of the shared file, a screenshot per point:
  1. A workflow whose Layout node has `properties.cardFile = {"name": "../../../victim", "origin": "mine"}`, with a file `victim.json` put into `<test ComfyUI>\user\default\` beforehand: after loading, Save does not write there (it asks for a name); `victim.json` is unchanged.
  2. Import a file named `a%2f..%2f..%2fvictim2.json` and Save: the file is written inside `itl\cards\layouts\` under a name without `%`.
  3. A layout file in `itl\cards\layouts\` that holds a text block with `"max": 1e17`, and one whose field has `"name": {"toString": 1}`: the Open list opens at once and lists every other file; the two are named as files that cannot be read.
  4. Two Layout nodes on the same file: change and save the first, then save the second: the question comes; Cancel leaves the file as the first wrote it.
  5. With the starter files made to fail (route them to an error in the test browser): the Open list says so and lists "My layouts"; Save as writes.
  6. A thin shape (`box` height 0.004) moved with the arrow keys and by dragging keeps its height. With "Save, Discard, Cancel" open, Delete does not remove a field.
  7. The seven steps of the issue's "Check in the browser" still pass (New, Open, Save, Save as, Import, Export, the Composer run from a wired layout, undo).
- [ ] **E2: Add a comment to pull request 33** (`gh pr comment 33 --body-file <file>`) that lists what this task changed, with the test output. No new pull request, no merge.

**Not in this task:** fields that reach into the bleed (plan 03 decides how far a box may leave the card); the mark "not saved" when another node changed the file (it compares with what this node last read or wrote; the question before Save covers the loss); numbers beyond 2^53 or below 1e-5 as card values.

---

### Task 10: After the second review

Added on 2026-12-22. Task 9 was built and reviewed again. The file names hold: the reviewer tried about 65 kinds of names through the real file bar against the real server, and nothing was written, read or removed outside `itl/cards/layouts/`. What follows is what it found besides. Same branch, same pull request. Every point is decided.

**Files:**
- Modify: `nodes/card_core.py`, `nodes/card_draw.py`, `web/js/card_core.js`, `web/js/card_draw.js`, `web/js/card_ui.js`, `web/js/card_layout.js`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs`

Work part by part: tests and checks first, see them fail, change the code, see everything pass, commit, push.

#### Part A: the line fitting gives what the plain loop gave

Reason: the `fit_line` of Task 9 assumed that a text gets wider in proportion to its size. With Pillow it grows in steps (whole pixels per letter at small sizes), so the jump could land below a size that fits: `"i" * 53` in EB Garamond, width 55.678, start 9.0 came out at 4.0 where the plain loop gives 7.0. It showed on small text only, in 36 of 2,470 cards made of narrow letters.

- [ ] **A1: Cases and tests**

A new list `fit_line_stepped` in `tests/card_cases.json`, read by both languages with the measure "every letter is `half_up(px * 0.25)` pixels wide" (`len(text) * C.half_up(px * 0.25)`, in JavaScript `text.length * C.halfUp(px * 0.25)`):
```json
{"text": "iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii", "width": 100, "start_px": 10, "px": 9.5, "shrunk": false},
{"text": "iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii", "width": 100, "start_px": 100000, "px": 9.5, "shrunk": true}
```
(The text is fifty times `i`. At `e2bbf38` the first case gives 8.5.)

In `tests/test_card_core.py`, a test that keeps the plain loop as a helper of its own and compares: for 5,000 random cases with a fixed seed (texts of 0 to 60 equal letters, widths of 0, -3 or between 0.1 and 900, starts between 1 and 400), `C.fit_line` gives exactly what the plain loop gives, with the half-em measure and with the stepped one. In `tests/test_card_draw.py`: `C.fit_line("i" * 53, 55.678, 9.0, measure)` with the measure of the role `body` of `creature-duel` equals the plain loop's result for the same call.

- [ ] **A2: Change `fit_line` in both languages:** the jump never goes below 64 px.
```python
                skip = min(math.floor((px - px * width / first * 1.25) / 0.5), math.floor((px - 64) / 0.5))
```
The rest stays. Below 64 px the loop walks as before (at most 120 steps); above it a text does grow in proportion. Run by the planning session: the same result as the plain loop in 30,000 random cases with each of the two measures; the test "fewer than 100 calls" still holds (90).
- [ ] **A3: Run everything, commit, push.** `fix(cards): fitting a line never jumps below 64 px, so small text is as before`

#### Part B: no file stalls the page or ends in a raw error

Reason: values the limits of Task 9 still allow took seconds to minutes (a largest size of 4000 px with 300 words: 5 s in the browser, 7 s in Python; 10,000 fields: over 45 s; a `takes` of 100,000 letters: 15 s), and the Open list draws a preview of every file. Three inputs ended in a raw Python error instead of a sentence.

- [ ] **B1: Cases and tests**

To `layout_errors` (field 2): `{"max": 501}`, `{"min": 501}`, `{"lineW": 201}`, `{"borderW": 201}`, `{"radius": 101}`, `{"box": [0, 0, 4.5, 1]}`, `{"box": [-4.5, 0, 1, 1]}` (words: `field 2` and the key), `{"weight": N}` where N is a whole number of 400 digits written out in the file (words `field 2`, `"weight"`), and `{"fill": "linear-gradient(Ddeg, #000, #fff)"}` where D is 400 digits (words `field 2`, `"fill"`).

In code, in both languages:
  - a layout with 200 fields is read, one with 201 is refused with a sentence that holds `200`;
  - a `takes` of 2,000 characters is read, one of 2,001 is refused, naming the field and `"takes"`; the same for `showIf`, `label` and a field's `name`;
  - `max` of exactly 500, `lineW` of exactly 200, `radius` of exactly 100 and a box of `[-4, -4, 4, 4]` are read (the test that read a `max` of 4000 now reads 500, and 4000 is refused);
  - a text that is no JSON because a number in it has 5,000 digits, and one of 100,000 nested lists, give the sentence for text that is no JSON: Python must not let a `ValueError` or `RecursionError` of its own through, and the twin's readers give `{ ok: false, error }` for a `RangeError`.
  
In `tests/test_card_draw.py`: a text block whose card value has 4,001 characters is drawn from its first 4,000 and gives one warning that ends with `is longer than 4000 characters - the rest is left out`; with 4,000 there is no such warning.

- [ ] **B2: Change the code, the same rule and sentence in both languages**
  - `_is_number` / its twin: a whole number too large to be a float is no number (catch the `OverflowError`).
  - `_load_json`: any `ValueError` or `RecursionError` from reading becomes the sentence for text that is no JSON. The twin's guard (`guarded`) turns a `RangeError` into `{ ok: false, error }` too, for every reader.
  - Limits, each with a sentence in the style of the others: `max` and `min` at most 500 (the constant both files have for it, and the editor's inputs, follow); `lineW` and `borderW` at most 200; `radius` at most 100; every number of `box` between -4 and 4; at most 200 fields; `takes`, `showIf`, `label` and a field's `name` at most 2,000 characters; the angle of a gradient must be a number a float can hold (a fill whose angle is not is refused like any wrong fill).
  - Drawing, `nodes/card_draw.py` and `web/js/card_draw.js`: what a field shows for a card is cut to 4,000 characters, with the warning above (kind `text`). `draw_list` in `card_draw.py` and its like in the draft find the size of the first cell with `fit_line`'s way of going down (never a walk from a size of thousands).
  - The five starters still read and draw without a warning.
- [ ] **B3: Run everything, commit, push.** `fix(cards): tighter limits in a layout, long texts are cut with a warning, no raw errors`

#### Part C: the file bar

- [ ] **C1: Checks in `tests/js/card_core.check.mjs`**

```js
t("a safe name stays safe when it is made safe again", () => {
  for (const name of ["x.json.json", "x.json.json.json", "a.JSON. .json", "x".repeat(78) + ".json.json", " lead", "50% off", "../x", "con", "con.txt"]) {
    const once = C.safeName(name);
    assert.equal(C.isSafeName(once), true, `${name} -> ${once}`);
    assert.equal(C.safeName(once), once, name);
  }
  assert.equal(C.safeName("x.json.json"), "x");
});

t("a file that is there may be opened and removed unless its name could leave the folder", () => {
  for (const name of ["x.json", " lead", "x".repeat(90), "my-duel", "con"]) assert.equal(C.isListedName(name), true, name);
  for (const name of ["50% off", "a/b", "a\\b", "a:b", "..", ".", "", "a\u0000b", "a\nb", 5, null]) assert.equal(C.isListedName(name), false, JSON.stringify(name));
});
```

- [ ] **C2: Change the code**
  - `safeName` strips the ending `.json` (with dots and spaces behind it) as often as it is there, and once more after the cut to 80 characters.
  - New `isListedName(name)` in `web/js/card_core.js`: a text that is not empty, is not `.` or `..`, and holds none of `/ \ % :` and no control character. The bar reads and removes a file of the folder when its name passes `isListedName`; it writes only under a name that passes `isSafeName`, as now. A listed file whose name does not pass `isListedName` says `rename this file to open it` in the list. Reason: `x.json.json`, a name with a leading space and one of 90 letters could be neither opened nor removed since Task 9, without need.
  - Opening a file from the list: the read and what follows are inside the `try`, so a file that cannot be read says so in the status line.
  - The question before a Save: not asked when the file already holds exactly the text that is being saved. When this node has not read or written the file since the workflow loaded, the question is `<name>.json holds another layout than this workflow. Overwrite it?`; else it stays `<name>.json was changed since you opened it. Overwrite it?`.
- [ ] **C3: Run everything, commit, push.** `fix(cards): odd file names can be opened and removed again, the question before a save says what is the case`

#### Part D: close the task

- [ ] **D1: Check on screen (BenQ)** with the test ComfyUI of the shared file, a screenshot per point:
  1. The five starters: the draft and the card the Composer makes from the wired layout have the same line breaks (as step 5 of the issue).
  2. Files in `itl\cards\layouts\` named `x.json.json`, ` lead.json` and one of 90 letters open and can be removed from the list; `50% off.json` says `rename this file to open it`.
  3. A layout file with `"max": 4000` and one with 201 fields are listed as files that cannot be read; the list opens at once.
  4. A workflow saved with unsaved layout changes, loaded again: Save asks with the sentence about "another layout than this workflow"; a second Save right after does not ask.
  5. Points 1 and 2 of Task 9, step E1 (the tampered workflow name and the name with `%`) still hold; name the files on disk before and after.
- [ ] **D2: Add a comment to pull request 33** that lists what this task changed, with the test output. No new pull request, no merge.

**Left as it is, on purpose:** a card of 2000 x 2000 mm at 2400 dpi is refused by the Composer's own memory check, not by the reader; 5,000 gradient stops and 10,000 characters in a column that is not drawn do no harm; a whole number of 5,000 digits under a key the layout does not know is refused by Python and read as `null` by the browser (no file a person writes has one).

---

### Task 11: Where plan 02 ended (done)

A record, not work to do. Task 10 was built on 2026-12-22 and checked by the planning session: the line fitting in the repo gives what the plain loop gives in 40,000 random cases with two measures and in 1,200 with a real font; the sample cards are pixel for pixel what they were; the limits refuse with a sentence; the on-screen points passed on the BenQ. There was no third full review: Task 10 carried out the second review's own findings against fixed checks.

**Known and left:** a text block at the limits (a whole card, `max` 500, thousands of characters) takes seconds to fit in both languages (about 17 s in the browser at the worst). `fit_block` tries every quarter pixel from the top; a faster search that keeps the result was not built, because the last "same result, only faster" change (`fit_line` in Task 9) was wrong for small text. It needs a file made to be slow. Plan 04 makes the small pictures of a list draw without the search.
