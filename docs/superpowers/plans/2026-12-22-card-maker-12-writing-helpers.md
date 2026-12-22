# Writing Helpers in the Deckbuilder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Deckbuilder, buttons write bold, italic, icons and numbers into a card's text; a cost is clicked together from a palette; typing `{` opens a list of the icon names.

**Architecture:** The marks stay what they are (`**bold**`, `*italic*`, `{ember}`, `{3}`); the helpers only write them. Everything that changes a text is a pure function in `web/js/card_core.js`, checked in Node; `web/js/card_deckbuilder.js` wires them to buttons, a palette and a list. No Python changes.

**Tech Stack:** ES modules, Node.js for the checks.

**Spec:** `docs/issues/2026-12-22-card-maker-12-writing-helpers.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-writing-helpers`, cut from the milestone branch `feature/card-maker`. **Needs:** plan 05 merged (the icons folder). Does not need plan 11.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- No change in Python and none in the file formats.
- A click on a helper never takes the cursor out of the text box (the buttons act on `mousedown` and prevent its default, as in mock-up 3).
- The icons are the deck's icons folder; with none, the pack's samples.
- Numbers offered: as buttons `1`, `2`, `3`, `X`; in the palette and in the list `0` to `5` and `X`. Any number can be typed.
- A one-line text field (a name, a type line) gets no helpers.

## Review Focus

1. Bold on text that is italic, italic on text that is bold, and marks that are already there somewhere inside the selection: stars are counted, not guessed, so `**two**` made italic becomes `***two***` and back. Task 1.
2. A selection that spans a line break or starts and ends in the middle of words; and Undo (Ctrl+Z) in the text box after a button: the marks go around exactly the selection; the browser's own undo still works. Tasks 1 and 2.
3. An icons folder with 40 icons, with names that hold spaces or capitals, or with none at all: ten buttons and "more"; names are written as they are in the folder and found again without regard to case; with no icons only numbers are offered. Tasks 1 and 3.
4. The list while the text box scrolls or sits at the bottom edge of the node: it stays with the box and inside the window; Escape, a click outside and leaving the box close it. Task 3.
5. A cost typed by hand with spaces, text or broken braces (`{3} {ember`, `2 ember`): the small icons show what can be read and a red disc for what cannot; the key that takes the last one away never eats more than one part. Task 1.

## File Structure

| File | Does |
|---|---|
| `web/js/card_core.js` | The pure text functions (modify) |
| `web/js/card_deckbuilder.js` | Buttons, the shared row in table view, the palette, the list (modify) |
| `tests/js/card_core.check.mjs` | Checks (modify) |
| `README.md` | The helpers in "ITL Card Deckbuilder" (modify) |

---

### Task 1: The text functions

**Files:**
- Modify: `web/js/card_core.js`
- Test: `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces: `toggleMarks(text, start, end, mark)`, `insertToken(text, start, end, name)`, `removeLastToken(text)`, `suggestTokens(text, cursor, names)`, `applySuggestion(text, cursor, name)`, `costParts(text, names)`, `toggleFlavour(text, cursor)`, `OFFERED_NUMBERS = ["0", "1", "2", "3", "4", "5", "X"]`. Those that change a text return `{ text, start, end }`, the new text and the new selection.

- [ ] **Step 1: Write the failing checks** (append before the last `console.log`)

```js
t("bold and italic go on and come off", () => {
  assert.deepEqual(C.toggleMarks("deal two damage", 5, 8, "**"), { text: "deal **two** damage", start: 7, end: 10 });
  assert.deepEqual(C.toggleMarks("deal **two** damage", 7, 10, "**"), { text: "deal two damage", start: 5, end: 8 });
  assert.deepEqual(C.toggleMarks("deal **two** damage", 5, 12, "**"), { text: "deal two damage", start: 5, end: 8 });
  assert.deepEqual(C.toggleMarks("abc", 1, 1, "*"), { text: "a**bc", start: 2, end: 2 });          // nothing marked: the cursor ends between
  assert.deepEqual(C.toggleMarks("*a **b** c*", 5, 6, "**"), { text: "*a b c*", start: 3, end: 4 });
});

t("stars are counted: italic on bold makes three, and back", () => {
  assert.deepEqual(C.toggleMarks("deal **two** damage", 7, 10, "*"), { text: "deal ***two*** damage", start: 8, end: 11 });
  assert.deepEqual(C.toggleMarks("deal ***two*** damage", 8, 11, "*"), { text: "deal **two** damage", start: 7, end: 10 });
  assert.deepEqual(C.toggleMarks("deal ***two*** damage", 8, 11, "**"), { text: "deal *two* damage", start: 6, end: 9 });
  assert.deepEqual(C.toggleMarks("deal *two* damage", 6, 9, "**"), { text: "deal ***two*** damage", start: 8, end: 11 });
});

t("an icon is written at the cursor or over the marked text", () => {
  assert.deepEqual(C.insertToken("pay  now", 4, 4, "ember"), { text: "pay {ember} now", start: 11, end: 11 });
  assert.deepEqual(C.insertToken("pay X now", 4, 5, "3"), { text: "pay {3} now", start: 7, end: 7 });
  assert.deepEqual(C.insertToken("", 0, 0, "Blue Moon"), { text: "{Blue Moon}", start: 11, end: 11 });
});

t("the last part of a cost is taken away, one at a time", () => {
  assert.equal(C.removeLastToken("{3}{ember}{ember}"), "{3}{ember}");
  assert.equal(C.removeLastToken("{2} {dusk} "), "{2} ");
  assert.equal(C.removeLastToken("{3}"), "");
  assert.equal(C.removeLastToken("{3} {ember"), "{3} {embe");                                  // a broken brace: one character
  assert.equal(C.removeLastToken("abc"), "ab");
  assert.equal(C.removeLastToken(""), "");
});

t("the list after an open brace", () => {
  const names = ["ember", "tide", "Blue Moon"];
  assert.deepEqual(C.suggestTokens("pay {", 5, names), { from: 4, names: ["ember", "tide", "Blue Moon", "0", "1", "2", "3", "4", "5", "X"] });
  assert.deepEqual(C.suggestTokens("pay {em", 7, names), { from: 4, names: ["ember"] });
  assert.deepEqual(C.suggestTokens("pay {BL", 7, names), { from: 4, names: ["Blue Moon"] });
  assert.deepEqual(C.suggestTokens("pay {blue m", 11, names), { from: 4, names: ["Blue Moon"] });
  assert.deepEqual(C.suggestTokens("{", 1, []), { from: 0, names: ["0", "1", "2", "3", "4", "5", "X"] });
  for (const [text, cursor] of [["pay {zz", 7], ["pay {ember}", 11], ["pay {em} and", 12], ["pay", 3], ["a {b\nc", 6]]) {
    assert.equal(C.suggestTokens(text, cursor, names), null, text);
  }
  assert.deepEqual(C.applySuggestion("pay {em now", 7, "ember"), { text: "pay {ember} now", start: 11, end: 11 });
  assert.deepEqual(C.applySuggestion("pay {em} now", 7, "ember"), { text: "pay {ember} now", start: 11, end: 11 });   // a closing brace is not doubled
});

t("a cost as parts for the small icons", () => {
  assert.deepEqual(C.costParts("{3}{ember} x {nothing}{X} {EMBER}", ["ember"]), [
    { kind: "number", name: "3" }, { kind: "icon", name: "ember" }, { kind: "unknown", name: "nothing" },
    { kind: "number", name: "X" }, { kind: "icon", name: "ember" }]);
  assert.deepEqual(C.costParts("2 ember {", ["ember"]), []);
  assert.deepEqual(C.OFFERED_NUMBERS, ["0", "1", "2", "3", "4", "5", "X"]);
});

t("flavour text: the whole line in italic, and back", () => {
  const text = "Swift.\nThe sky is grey.";
  assert.deepEqual(C.toggleFlavour(text, 10), { text: "Swift.\n*The sky is grey.*", start: 8, end: 24 });
  assert.deepEqual(C.toggleFlavour("Swift.\n*The sky is grey.*", 12), { text, start: 7, end: 23 });
  assert.deepEqual(C.toggleFlavour("", 0), { text: "**", start: 1, end: 1 });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `node tests/js/card_core.check.mjs`
Expected: FAIL, `toggleMarks` is not a function.

- [ ] **Step 3: Write the functions**

- **`toggleMarks`:** first, when the selection itself starts and ends with the mark, look at the text inside. Then count the stars that touch the selection on each side (`before`, `after`). Bold counts as there when both counts are 2 or 3; italic when both are 1 or 3. There: take `mark.length` stars away on each side. Not there: put the mark on each side. The returned selection is the same words.
- **`insertToken`:** `{name}` in place of the selection, the cursor behind it. The name is written as given.
- **`removeLastToken`:** when the text, without the spaces at its end, ends in a complete `{...}`, that part and the spaces behind it go; else one character.
- **`suggestTokens`:** looks back from the cursor on the same line for a `{` with no `}` after it; what is typed since is the start of a name, compared without regard to case. The names offered are the given ones and then `OFFERED_NUMBERS`, those that start with what was typed. Nothing to offer, or no open brace: `null`. `from` is the place of the `{`.
- **`applySuggestion`:** what stands from the `{` to the cursor becomes `{name}`; a `}` directly behind the cursor is taken as the closing one.
- **`costParts`:** every `{...}` in order; a number or `X` is a number; a name that is in `names` without regard to case is an icon under the name as the folder has it; anything else unknown. Text outside braces is ignored.
- **`toggleFlavour`:** the line the cursor is in, without its outer spaces; when it starts and ends with a single star and has more than the two stars, they go; else one star on each side. The selection is the line's words.

- [ ] **Step 4: Run the checks**

Expected: all passed; `python -m pytest -q` green.

- [ ] **Step 5: Commit**

```bash
git add web/js/card_core.js tests/js/card_core.check.mjs
git commit -m "feat(cards): text functions for bold, italic, icons and costs"
```

---

### Task 2: The row of buttons

**Files:**
- Modify: `web/js/card_deckbuilder.js`

**Interfaces:**
- Consumes: Task 1; `cellKind`; the icons of `deck.pictures.icons` or the samples; `pictureUrl`.
- Produces: `applyToBox(box, result)`: writes `result.text` into a text box, sets the selection, and fires the box's `input` event, so the card's data and the draft follow.

- [ ] **Step 1: Build it** (port `toolbarHTML`, `act` and the shared row of mock-up 3)

- **Cards view:** beside the label of every `long` cell: `B`, `I`, a divider, one button per icon (the icon itself, its name on hover), the numbers `1`, `2`, `3`, `X`, and a button for flavour text (label `"…"` in italic, title "Flavour text: the whole line in italic"). More than ten icons: the first ten and a button "more" that opens a pop-over with a search box and all icons.
- **Table view:** the same row once above the table. It acts on the `long` or `icons` box that had the focus last; before any, a press says "Click into a text box first; the buttons act on that one."
- Every button acts on `mousedown` with its default prevented, takes the box's `selectionStart` and `selectionEnd`, calls its function and `applyToBox`. A box without the focus gets the change at its end.
- **Ctrl+B and Ctrl+I** in a `long` box do what the buttons do; the keys are stopped so ComfyUI does not get them.
- `applyToBox` changes the value through `box.setRangeText(...)` where the browser has it, so the box's own undo keeps working (Review Focus 2); else by setting `value`.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_deckbuilder.js
git commit -m "feat(cards): buttons for bold, italic, icons and numbers"
```

---

### Task 3: The palette of a cost, and the list while typing

**Files:**
- Modify: `web/js/card_deckbuilder.js`

**Interfaces:**
- Consumes: `costParts`, `removeLastToken`, `insertToken`, `suggestTokens`, `applySuggestion`; `popover`.

- [ ] **Step 1: Build it** (port `cellHTML`, `paletteHTML`, `chips`, `suggest`, `take` of mock-up 3)

- **An `icons` cell** shows, beside its label, the cost as small icons and number discs from `costParts`; an unknown part is a red disc with the name on hover. It follows every change of the field.
- **The palette** opens under the field while the field has the focus: every icon, the numbers of `OFFERED_NUMBERS`, and a key (⌫) that calls `removeLastToken`. It is laid over what is below it and does not move the rows. It closes when the field loses the focus.
- **The list:** in every `long` and `icons` box, after each `input` event, `suggestTokens(value, selectionStart, names)`. A result opens a pop-over under the box with the offered names (the icon or disc, then `{name}`), the first one marked. Arrow up and down move the mark, Enter and Tab take the marked one through `applySuggestion` and `applyToBox`, a click takes that one, Escape closes. While the list is open, those keys do not reach the box. The list closes when nothing is offered, when the box loses the focus, and on a click outside. It is placed again when the box or the node scrolls, and flips above the box when there is no room below (Review Focus 4).

- [ ] **Step 2: Commit**

```bash
git add web/js/card_deckbuilder.js
git commit -m "feat(cards): a palette for costs and a list of icon names while typing"
```

---

### Task 4: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "ITL Card Deckbuilder": one picture of a card's block with the buttons and the open palette (`assets/CardMaker-writing.jpg`), and the marks in a small table for those who type them.

- [ ] **Step 2: Check on screen (BenQ)**

The seven steps of "Check in the browser" of the issue. For the Review Focus: Ctrl+Z in a text box after pressing B; an icons folder with 40 icons and with names like `Blue Moon.png`; the list in the last card of a scrolled list.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md assets/CardMaker-writing.jpg
git commit -m "docs(cards): writing helpers in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-writing-helpers
gh pr create --base feature/card-maker --title "Card Deckbuilder: buttons for bold, italic and icons, and help with costs" --body-file <a file with the report>
```
