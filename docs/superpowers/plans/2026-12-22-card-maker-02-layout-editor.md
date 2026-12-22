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
