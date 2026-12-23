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

## Brought in line with plans 01 to 11 as built (2026-12-23)

Written after plan 11 was merged. **Where this section and a task below differ, this section counts.** Read "Plan 04", "Plan 05", "Plan 11" and their lists "What the build and the reviews settled" in the shared file first.

Every text function of this plan was run as a prototype before the handoff, against the card's own reader (`parseRuns` and its patterns in `web/js/card_core.js`). The cases below are what the prototype gives. If your code disagrees with a case, your code is wrong, or you report the case; do not change it on your own.

### What the card's reader does (plan 01, settled), found by running it

- **A run is bold or italic, never both.** `***two***` is drawn bold. In `**a *b* c**` everything is bold and in `*a **b** c*` everything is italic: the outer mark wins and the stars inside are not drawn.
- A mark needs a character that is no blank and no star at both of its inner ends, and never reaches over a line break.
- An icon inside marked words is an icon. `{3}` and `{X}` (digits, or a capital X) are numbers; `{x}` is an icon called x.
- Stars that are no mark (`2 * 3`) are drawn as stars.

So the plan's "italic on bold makes three stars, and back" describes something a card cannot show. **Decided (and the owner was told on 2026-12-23): a word is plain, bold or italic.** B on italic words makes them bold, I on bold words makes them italic, the same button again makes them plain.

### Decisions

1. **`toggleMarks(text, start, end, mark)` works on what the reader makes of the text,** line by line:
   - Read the line into one style per character: plain, bold, italic, or "a star that is a mark". This needs the reader with places: a function in `web/js/card_core.js` built on the same `MARK`, `BOLD_IN`, `ITALIC_IN` and `ICON` as `markedParts`, so the two cannot drift apart.
   - The chosen part is grown to whole icons (`{...}`, also inside marked words), then loses marks and blanks at its ends. Nothing left: the mark is written twice at the cursor, the cursor between, nothing is removed.
   - All chosen characters have the wanted style: they become plain. Otherwise they get it. Over several lines there is one decision: plain only when every chosen character of every line has the style.
   - Written anew is the chosen part and every marked stretch it reaches into or touches. Its characters are grouped into runs of one style; a marked run gives the blanks at its ends to the outside; then `**run**`, `*run*`, or the plain run.
   - **What was written is read again.** Every character that is no blank must be drawn as it was meant, and every other one as before. If not (loose stars in a text can do that), nothing is changed, the function gives `refused: true`, and the status line says `The stars in this text would be read as marks, so nothing was changed.`
   - The selection afterwards is the chosen words.
2. **The cases of `toggleMarks`** (text, start, end, mark, then the result). They replace the two test blocks of Task 1 for it.

   | Text | From | To | Mark | Result | Selection |
   |---|---|---|---|---|---|
   | `deal two damage` | 5 | 8 | `**` | `deal **two** damage` | 7 to 10 |
   | `deal **two** damage` | 7 | 10 | `**` | `deal two damage` | 5 to 8 |
   | `deal **two** damage` | 5 | 12 | `**` | `deal two damage` | 5 to 8 |
   | `abc` | 1 | 1 | `*` | `a**bc` | 2 to 2 |
   | `deal **two** damage` | 7 | 10 | `*` | `deal *two* damage` | 6 to 9 |
   | `deal *two* damage` | 6 | 9 | `**` | `deal **two** damage` | 7 to 10 |
   | `deal ***two*** damage` | 8 | 11 | `**` | `deal two damage` | 5 to 8 |
   | `deal ***two*** damage` | 8 | 11 | `*` | `deal *two* damage` | 6 to 9 |
   | `**Swift.** When` | 2 | 7 | `**` | `Swift**.** When` | 0 to 5 |
   | `*a b c*` | 3 | 4 | `**` | `*a* **b** *c*` | 6 to 7 |
   | `*a **b** c*` | 5 | 6 | `**` | `*a* **b** *c*` | 6 to 7 |
   | `deal two damage` | 4 | 9 | `**` | `deal **two** damage` | 7 to 10 |
   | `one two\nthree four` | 4 | 13 | `**` | `one **two**\n**three** four` | 6 to 19 |
   | `one **two**\n**three** four` | 6 | 19 | `**` | `one two\nthree four` | 4 to 13 |
   | `one **two**\nthree four` | 6 | 17 | `**` | `one **two**\n**three** four` | 6 to 19 |
   | `a\n\nb` | 0 | 4 | `*` | `*a*\n\n*b*` | 1 to 7 |
   | `ab  ` | 2 | 4 | `**` | `ab****  ` | 4 to 4 |
   | `pay {ember} now` | 4 | 11 | `**` | `pay **{ember}** now` | 6 to 13 |
   | `deal two damage` | 0 | 15 | `*` | `*deal two damage*` | 1 to 16 |

   Beyond them, a random check of your own: after 50,000 presses on texts made of words, icons, numbers and marks, no press has changed a letter, no press on a text without loose stars was refused, and a second and third press give the same drawing as the first and the text before it.
3. **`toggleFlavour(text, cursor)` is `toggleMarks` on the whole line with `*`.** A line that holds bold words becomes italic as a whole. The three cases of Task 1 hold; add `("Swift.\n**The** sky is grey.", 12)` giving `Swift.\n*The sky is grey.*`, 8 to 24.
4. **An icon is one thing for `insertToken` too.** A selection that reaches into an icon takes all of it; a bare cursor inside an icon puts the new one behind it. Cases beside the three of Task 1: `("pay {ember} now", 7, 7, "tide")` gives `pay {ember}{tide} now`, 17; `("pay {ember} now", 6, 8, "tide")` gives `pay {tide} now`, 10.
5. **A name that cannot be written is not offered:** one with `{`, `}` or a line break in it, or only blanks. Such a file can be in an icons folder. Case: `suggestTokens("pay {", 5, ["a}b", "ok"])` offers `ok` and the numbers.
6. **`suggestTokens` also finds a name by a part of it:** names that start with what was typed come first, then names that hold it. `("pay {moo", 8, names)` gives "Blue Moon". The cases of Task 1 hold.
7. **`costParts(text, find)` takes a function, not a list.** `find(name)` gives the icon's name as it is kept, or `null`; it is the question the drawing asks (`deckPictures(deck).iconUrl(name)` says whether there is one). Reason: a deck's folder finds an icon without regard to case, the pack's samples do not, and a list could not say which. A number is `[0-9]+` or a capital `X`, as `_Card.icon` in `nodes/card_draw.py` has it. The two cases of Task 1 hold with `find` in place of the list; add `"{x}{12}{ 3 }"` giving unknown `x`, number `12`, number `3`. On random texts it must name the same parts as the icons of `parseRuns`.
8. **`removeLastToken` takes away one whole character,** also one outside the first plane (`"{3}🐉"` gives `{3}`).
9. **The text box's own undo.** In Chrome `setRangeText` does not go into a text box's undo history; `document.execCommand("insertText", false, text)` on the selected range does. `applyToBox` selects the range that changes and uses `execCommand` when it is there and gives `true`, else `setRangeText`, else the value. Check in the browser: press B, then Ctrl+Z in the box; the marks are gone and the words are selected or the cursor is where it was.
10. **Steps of ComfyUI's undo:** a helper pressed while the box has the focus is typing (`edit(..., "typing")` through the box's `input` event); the step is kept when the box is left. A helper pressed in table view for a box that does not have the focus is one `edit` of its own.
11. **Keys:** Ctrl+B and Ctrl+I in a text box go through `claimKey`. While the list of names is open, arrow up, arrow down, Enter, Tab and Escape are claimed too; a held key does nothing (`e.repeat`), and Enter needs `preventDefault()` as in `openPicker`.
12. **Buttons never take the focus from the box:** they act on `mousedown` with its default prevented. They are `button` elements, so the list's own `pointerdown` handler leaves them alone.
13. **Cells that are text boxes only because of a line break** (`cellColumn`) get the helpers like every `long` cell. A cell that shows more than its value (the small icons beside a cost) sets `input.itlShow`, which `showCells` calls after every change except typing.
14. **Icons:** the names are the stems of `partOf(deck, "icons")?.files` and the pack's `C.SAMPLE_NAMES.icons`, without doubles, in the order of names (`naturalCompare`); the small picture is `thumb(url, title, "icon")`, its address `deckPictures(deck).iconUrl(name)`. An unknown icon in the small row is the red disc with "?" the draft has.
15. **Pop-overs:** `openPanel(anchor, content, width, onClose)`; a list that scrolls needs `data-capture-wheel="true"` and the focus inside. Pictures of a deck in a pop-over need the capturing `error` listener of `noteMissing`.
16. **Texts from a deck or a folder are text:** icon names in buttons, tooltips and the list go through `textContent` and `title`, cut as elsewhere.
17. **Trimming** uses the helper plan 11 put into `web/js/card_core.js`; no pattern with `+$` on a card's text.

### What this replaces further down

- Review Focus 1 and 2: "stars are counted" and "the marks go around exactly the selection" give way to decision 1.
- Task 1: the test blocks for `toggleMarks` (decision 2) and the descriptions of `toggleMarks`, `toggleFlavour`, `insertToken`, `suggestTokens`, `costParts` and `removeLastToken` in Step 3 (decisions 1 and 3 to 8). `costParts` takes `find`.
- Task 2: `applyToBox` (decision 9); the keys (decision 11).
- Task 3: the icons and the list (decisions 5, 6, 14, 15).
- Task 4, the check on screen: the browser runs without a window while the BenQ is the only screen that is on (shared file, "How to check on screen", point 7).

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

---

### Task 5: Fixes from the review

Added on 2026-12-23, after Tasks 1 to 4 were built and reviewed (pull request 38, head `631d72c`). The review found the text functions solid: in 1.5 million random presses no letter was changed or lost, `lineStyles` agreed with `parseRuns` on 600,000 lines, and Python's reader agreed with JavaScript's on what the presses wrote. It found two everyday uses that still put stars or braces on the finished card without a word, and five smaller points. Both of the first are rules of this plan that were wrong or missing, not mistakes of the build. Same branch, same pull request. Every point is decided.

The texts in this task were run through the card's reader before it was written: each "is drawn as" below is what `parseRuns` gives.

The reviewer's scripts are in `...\scratchpad\review12\` (`a1.py` to `a8.py`, `one.mjs`, `typeoff.mjs`, `fix\card_deckbuilder.js` with its tried fix for Part C). Copy what helps; do not run them from there.

**Files:**
- Modify: `web/js/card_core.js`, `web/js/card_deckbuilder.js`, `README.md`
- Modify: `tests/js/card_core.check.mjs`

#### Part A: the buttons act only where the card reads marks (must be fixed before the merge)

Reason: a list reads marks and icons only in the first part of a row; the other parts are plain text. And a one-line field does not read them at all. But every text box of several lines got the full row. In the starter `monster-battle`, with the row `{ember} | Ember Breath | 30`: "Ember Breath" marked and B pressed, and the card showed `**Ember Breath**`; an icon button behind it, and the card showed `Ember Breath{tide}` as letters. A name with a line break in it got the row too, and B drew `**Two** lines`. Decision 13 above was wrong for such a field.

- [ ] **A1: Which boxes have helpers.** A column whose field in the layout is a text block: all of them. A column whose field is a list: all of them, held to the first part of a row (A2). A cost (an icons field): the palette and the small icons, and from the shared row only icons and numbers (A3). **Every other box has none:** no row, no Ctrl+B or Ctrl+I, no list after `{`. That is also a one-line column that is a text box only because its text has a line break, a column the layout does not read, and every column while no layout is wired.
- [ ] **A2: In a list, a press outside the first part changes nothing.** The first part of a row is the line up to its first `|`. A new function without a DOM in `web/js/card_core.js`, `inFirstPart(text, start, end)`: true when on every line the chosen stretch touches, it ends at or before that line's first `|` (a line without one is all first part; a bare cursor counts as a stretch of no length). When it is false, B, I, flavour text, an icon, a number and a name from the list after `{` change nothing, and the status line says `A list shows bold, italic and icons only in the first part of a row.` Checks for it: `{ember} | Ember Breath | 30` with 0 to 7 true, 8 to 8 true, 10 to 22 false, 0 to 27 false; two rows marked from the first part of one into the next false; a row without `|` true.
- [ ] **A3: On a cost, B, I and flavour text do nothing** and say `A cost has no bold or italic.` Reason: from the shared row they wrote stars into the cost.

#### Part B: with nothing chosen, B and I behave as in every editor (must be fixed before the merge)

Reason: decision 1 wrote the mark twice at the cursor, always. "Bold on, type, bold off, type on" then left `**Swift.** When****`, which is drawn as bold "Swift." and the letters ` When****`. B twice in an empty box left eight stars. Directly behind italic words, B gave `*The sky.*****`, which is drawn with all its stars and no italic at all.

- [ ] **B1: Cases first** (text, cursor, mark, then the result and the cursor). They join the table of decision 2.

  | Text | Cursor | Mark | Result | Cursor after | Why |
  |---|---|---|---|---|---|
  | (empty) | 0 | `**` | `****` | 2 | the pair, as before |
  | `****` | 2 | `**` | (empty) | 0 | an empty pair goes |
  | `**` | 1 | `*` | (empty) | 0 | the same for italic |
  | `**Swift.**` | 8 | `**` | `**Swift.**` | 10 | steps out behind the closing mark |
  | `**Swift.**` | 2 | `**` | `**Swift.**` | 0 | steps out in front of the opening mark |
  | `*The sky.*` | 9 | `*` | `*The sky.*` | 10 | the same for italic |
  | `***two***` | 6 | `**` | `***two***` | 9 | three stars are bold |
  | `deal  damage` | 5 | `**` | `deal **** damage` | 7 | the pair, as before |
  | `ab` | 1 | `**` | `a****b` | 3 | the pair, as before |
  | `**Swift**` | 5 | `**` | `**Swi****ft**` | 7 | still drawn as bold "Swi" and bold "ft" |
  | `*The sky.*` | 10 | `**` | refused, `why: "touching"` | | the pair would touch a mark and end the italic |
  | `**a**` | 3 | `*` | refused, `why: "touching"` | | the same |

  And the whole flow as one check: an empty text; B; `Swift.` typed at the cursor; B; ` When` typed at the cursor: the text is `**Swift.** When`.
- [ ] **B2: The rule for nothing chosen,** in this order:
  1. **An empty pair goes.** The stars around the cursor are exactly the mark and the mark again, no star more on either side, and the reader draws all of them as stars (they are no marks): they are taken away.
  2. **The cursor steps out.** It stands at the inner end of a marked stretch of this style (only that stretch's closing stars are between it and the stretch's end): it moves behind them. At the inner start: in front of them. The text does not change; the function gives the text and the new cursor, without `refused`.
  3. **Otherwise the pair is written,** the cursor between, and what was written is read again: the new stars must be drawn as stars, every other character as before, and the icons must be the same. If not, nothing is changed and the function gives `refused: true, why: "touching"`.
- [ ] **B3: Two sentences for a refused press,** and `toggleMarks` says which with `why`:
  - `why: "stars"`, when the line has a star that the reader draws as a star: `The stars in this text would be read as marks, so nothing was changed.`
  - `why: "touching"`, otherwise: `Bold and italic words need a space between them, so nothing was changed.` Reason: `**Swift.** When` with "Swift" marked and I pressed has no loose star; italic cannot stand directly against bold. It happens in the pack's own sample deck.
- [ ] **B4: Blanks have no style.** A chosen part counts as "all of it has the style" when every character of it that is no blank has. Case: `**a** **b**` marked as a whole (0 to 11), B: the result is `a b`, 0 to 3. (It was `**a b**` first, and plain only on the second press.) The same for flavour text on a line of two italic parts.
- [ ] **B5: What a press leaves must have the same icons.** The reading-again of decision 1 also compares which braces are icons before and after (the icons of `parseRuns`, in order). Reason: with broken braces a press turned letters into an icon: `é*}{a*}` with 1 to 4 marked and B gave `é**}{a}**`, which draws an icon `a`. Such a press is refused with `why: "stars"`.
- [ ] **B6: A line of more than 4,000 characters is not touched** (`MOST_SHOWN`, the most a field shows). `toggleMarks` and `toggleFlavour` give `refused: true, why: "long"` before they read it, and the sentence is `This line has more than 4,000 characters. A card does not show that much, so nothing was changed.` Reason: on one line of `**a ` repeated, a press took 14 s at 100,000 characters; the pattern for marks of plan 01 is slow on such a text and is not changed. The check "a long run of blanks inside a text takes no time" gets `toggleMarks` and `toggleFlavour` with that text.

#### Part C: one way to write into a box

- [ ] **C1: A button pressed for a box without the focus gives it the focus first,** with the cursor at the end of its text, and then writes as typing does. The branch of `write` for a box without the focus goes. Reason: with it, the press and what was typed before in another box became one step of ComfyUI's undo, Ctrl+Z needed three presses to show anything, and Ctrl+Z in the box did not take the press back, though the README says it does. This replaces the second sentence of decision 10.
- [ ] **C2: An icon or number button directly behind an open brace finishes it.** `insertToken` with a bare cursor that `openBrace` finds a brace for does what `applySuggestion` does. Cases: `("pay {", 5, 5, "tide")` gives `pay {tide}`, 10; `("pay {ti", 7, 7, "tide")` gives `pay {tide}`, 10. Reason: `pay {{tide}` is drawn with a brace in front of the icon. The palette of a cost goes the same way.
- [ ] **C3: Ctrl+B and Ctrl+I never leave a text field of the node.** In every text field inside the Deckbuilder (a one-line cell, a cost, the search, a field of the file bar) they are claimed with `claimKey`; where there are no helpers they do nothing. Reason: in a one-line field Ctrl+B reached ComfyUI, which bypassed the selected node without a word. It was so before this plan, but the README now teaches the key.
- [ ] **C4: The palette and the list of names close when their box is scrolled out of sight** in the card list.

#### Part D: the rows of buttons are built when they are needed

- [ ] **D1:** a card's rows of buttons are built when the pointer or the focus first enters that card, not with the card. The line they stand in keeps its height from the start, so nothing moves when they come. Reason: with every text box carrying about 18 buttons, a change that is not typing went from 190 ms to 285 ms with 200 built cards and from 2.1 s to 3.0 s with 2,000, and the elements in the node doubled. Measure both again and report them; the times before this plan are the aim.
- [ ] **D2:** Ctrl+B, Ctrl+I and the list after `{` work in a box whose row is not built yet.

#### Part E: checks that were missing

- [ ] **E1:** one check each for the mutations that survived: a cursor directly before and directly behind an icon (`chosenPart`); a marked stretch that only touches the chosen part, on either side (`restyled`); a chosen part that starts or ends at a line break; a chosen part with marks inside that are not drawn (`*a **b** c*` made plain); three stars inside italic words (`lineStyles`); names that start with the typed letters before names that hold them, and no looking past a line break (`suggestTokens`); `openBrace` across a line break; `canBeWritten` with `\r`; `toggleFlavour` on a line that ends in a lone `\r`; both halves of the emoji check in `changedPart`.
- [ ] **E2:** the random check of decision 2 gets texts whose words are joined without a blank too (`**Swift.**When`, a mark directly against a word or another mark), and counts the refusals by `why`. No press may change a letter or leave a text drawn otherwise than meant; a refusal with `why: "stars"` on a text without a star drawn as a star is a failure.

#### Part F: README

- [ ] **F1:** in "Bold, italic, icons and costs": the buttons stand over text blocks and lists; a list takes them only in the first part of a row; a one-line field and a cost have no bold or italic; bold and italic words need a space between them; Ctrl+Z in the text box takes back what a button wrote, also when the box did not have the focus before. Correct "as it will stand on the card" for the small icons of a cost: a layout that puts braces around the column itself (`"takes": "{[cost]}"`) is not shown by them.

#### Part G: close the task

- [ ] **G1: Run everything** (`python -m pytest -q`, all `node tests/js/*.check.mjs`, the tests inside ComfyUI), and commit and push per part.
- [ ] **G2: Check in the browser,** without a window, with real mouse presses and typed keys, in both node designs, one screenshot per point:
  1. `monster-battle`: "Ember Breath" marked, B: nothing changes, the sentence shows. The same for an icon button behind it and for I on `30`. In the first part of the row B works, and the finished card shows it.
  2. A name with a line break in it: no row of buttons, Ctrl+B does nothing and does not reach ComfyUI.
  3. An empty rules box: Ctrl+B, type `Swift.`, Ctrl+B, type ` When`: the box holds `**Swift.** When` and the draft shows it. B twice in an empty box: empty again.
  4. Behind `*The sky.*`, B: refused with the sentence about a space. `**Swift.** When` with "Swift" marked, I: the same sentence.
  5. Type ` TYPED` in card 1, then press an icon button over card 2: the box of card 2 has the focus; Ctrl+Z in it takes the icon back; with the focus outside, one Ctrl+Z takes the icon back and the next one the typed words.
  6. `pay {`, then an icon button: `pay {tide}`.
  7. Ctrl+B with the cursor in a name, in a cost and in the search: the node is not bypassed.
  8. The palette open, the list of cards scrolled until its box is out of sight: the palette is gone.
  9. 200 and 2,000 cards: the time of a change that is not typing, and of a typed key, before this task and after it.
  10. The steps of the issue's "Check in the browser" still pass.
- [ ] **G3: A comment on pull request 38** with what this task changed, the numbers of D1, the test output, and what was left. No new pull request, no merge.

### Task 6: What the check of Task 5 changed

Added on 2026-12-23. Task 5 was built as written (commits `9e631a8` to `f424253`). The check of it found that Part B was still too narrow, and it was changed in the same branch (commit `e1f07e1`). This task records what holds now. Where it differs from Task 5, this task counts.

**Why.** B2 stepped out of marked words only when no blank stood beside the stars. The check ran "press, type, press, type" on nine card texts, at every place of the cursor, with six typed texts (`Q`, `Q J`, ` Q`, `Q `, ` Q `, `Q. `) and three after the second press: of 5,900 sequences 1,164 ended as meant. "Deal", Ctrl+B, " 3 damage" left `Deal** 3 damage**`, which is drawn with its stars; Ctrl+B, "Swift. ", Ctrl+B, "When" left `**Swift. ******When`. A reader takes no mark that has a blank on its inner side, so every blank typed beside the stars broke them.

**Files:** `web/js/card_core.js` (`pressedAt`, `typedBlank`, `toggleFlavour`, `insertToken`, `cellMarks`), `web/js/card_deckbuilder.js` (`REFUSED`, `typeBlank`), `tests/js/card_core.check.mjs`, `README.md`.

#### The rule for a press with nothing chosen (replaces B2)

What a press writes is read again by the card's reader **with a letter typed at the cursor**: that letter must be drawn as meant, and every other character as before. The line without the letter does not count, because stars that wait for their words can be read together with marks further on (`****Costs (**Swift**)` is drawn with "Costs (" in bold until a letter stands in the pair). In this order:

1. **A pair that an earlier press wrote is finished.** The mark stands right behind the cursor, and in front of it stand the same stars again (the nearest place that fits; up to four places are tried, a star that the reader takes for a mark is none of them). The words between get the mark, the blanks at their ends go outside, and the cursor stands behind them. With nothing between, the pair goes. What it is compared with is the line without the pair: all of that must be drawn as it would be then, and no star that is a mark now may be drawn afterwards. An empty pair whose stars are all drawn as stars is read as it stands: nothing else may be drawn in another way without it. A star more on an outer side that is drawn as a star means these are other stars than a pair (`***two ***`).
2. **At an end of words that have the mark, the cursor steps over their stars** and nothing is written: at an inner end out of them, at an outer end into them (B behind `**Swift**` goes on with them). Between two such stretches (`**Swi**|**ft**`) they become one again.
3. **Inside words that have the mark, they end in front of the cursor and begin again behind it,** with the blanks around the cursor between the two halves: `*The |sky.*` becomes `*The* |*sky.*`.
4. **Inside words of the other style nothing is done,** `why: "inside"`. A word is bold or italic, never both, and a pair written there would not be seen.
5. **Else the pair is written,** and the cursor stands between.

Before all of them: a cursor behind an open brace is refused with `why: "icon"`.

| Text | Cursor | Mark | Result | Cursor after | Rule |
|---|---|---|---|---|---|
| `**Swift. **` | 9 | `**` | `**Swift.** ` | 11 | 1 |
| `Deal** 3 damage**` | 15 | `**` | `Deal **3 damage**` | 17 | 1 |
| `**  **` | 4 | `**` | two blanks | 2 | 1 |
| `**Q **Gain +**2** attack.` | 4 | `**` | `**Q** Gain +**2** attack.` | 6 | 1, read with the marks further on |
| `****Gain +**2** attack.` | 2 | `**` | `Gain +**2** attack.` | 0 | 1 |
| `**a ** b**` | 5 | `*` | refused, `why: "stars"` | | 1 does not fit: without the two stars "a b" would be bold |
| `2 * 3 *b*` | 6 | `*` | the same text | 7 | 2: the star of the text is no beginning of a pair |
| `**a**` | 5 | `**` | the same text | 3 | 2, into the words |
| `**Swi****ft**` | 7 | `**` | `**Swift**` | 5 | 2 |
| `*The sky.*` | 5 | `*` | `*The* *sky.*` | 6 | 3 |
| `*T**he*` | 3 | `*` | `*The*` | 2 | 1: the two halves of rule 3, with nothing typed |
| `*The sky.*` | 5 | `**` | refused, `why: "inside"` | | 4 |
| `**a**` | 3 | `*` | refused, `why: "inside"` | | 4 (Task 5 said "touching") |
| `Gain +**2** attack.` | 0 | `**` | `****Gain +**2** attack.` | 2 | 5 (Task 5 refused it) |
| `*The sky.*` | 10 | `**` | refused, `why: "touching"` | | 5: bold cannot follow italic without a blank |
| `{}` | 1 | `*` | refused, `why: "icon"` | | (the build of Task 5 said "touching") |

All cases of B1 hold but `**a**`, 3, `*`.

#### A blank typed right behind opening stars goes in front of them

`typedBlank(text, cursor, blank)` in `web/js/card_core.js` gives the text with the blank in front of the stars and the cursor where it was, or null when the blank can be typed as it is. The stars are an empty pair (one or two stars, and as many behind the cursor), or the opening stars of words that have a mark. The page asks it in `beforeinput`, for one typed blank in a box that reads marks, and writes the result as typing (`typeBlank`); in a list it holds only in the first part of a row. So "Deal", Ctrl+B, " 3 damage" gives `Deal **3 damage**` with no second press. Stars that end italic words and begin them again (`*T*|*he*`) look like an empty pair and are told apart by how they are drawn: in italic. There a blank stays where it is typed.

A blank typed in front of the closing stars is not moved: more bold words can follow it. Bold or italic that is not switched off stays broken by such a blank until the next word is typed or the key is pressed; the README says so.

#### Smaller points

- **`why: "icon"`** for a press that would change which braces are icons (B5 said "stars") and for a cursor inside braces. Sentence: `There is no bold or italic inside the braces of an icon, so nothing was changed.` **`why: "inside"`**: `A word is bold or italic, never both. Mark the words to change them.`
- **A list that puts its rows together by a pattern** (`"takes": "[attack] | [kind] | [damage]"`): `cellMarks` gives "list" only for the columns that stand in front of the first `|` of their line of the pattern. The others land in a part the card reads no marks in, and have no buttons.
- **An icon button behind an open brace finishes it only when what was typed since is a part of the name pressed** (case ignored, blanks at the ends ignored). Else the icon is written at the cursor. This replaces the rule of C2: `pay {2 mana: draw` and an icon button took the eleven typed characters away.
- **Flavour text on a line without words** acts as the key does: the first press writes the pair, the second takes it away. (The second was refused.)
- **The limit of the check "a long run of blanks inside a text takes no time" is 3 s.** At 1 s it failed twice on a busy PC; the mistake it guards against takes 14 s.

#### Checks

- `tests/js/card_core.check.mjs` has 94 checks. New: "a blank typed right behind opening stars goes in front of them", and "a press, typed words, a press, typed words: the card draws what was meant, wherever a blank is typed", which runs the sequences above and is judged by `parseRuns`. In it, typing is natural when a blank is typed first only behind a word and last only in front of one; every natural sequence must end as meant (3,556 do), and no sequence may lose a letter.
- The random check of 50,000 presses judges a press with nothing chosen as the function judges itself, with a letter typed at the cursor.
- Thirty-one changes that break the new code were tried one at a time; 28 are noticed by a check. The three that are not are second guards that no known text reaches (the icons compared in rule 1 and in rule 5, and the drawing compared in rule 1 beside the marks that must stay marks).
- On 1,500 generated texts of plain words, icons and marked words (about 800,000 sequences), every natural sequence ended as meant but one kind: a blank typed last inside a pair in front of an icon, with no press after it.
- In the browser, without a window, with typed keys, in both node designs: `card12-fixes\mine1.py` (twelve points) and `mine2.py` (the list by a pattern); no error in the console.

#### Known and left

- A pair that nothing is typed into stays as stars until the key is pressed again there.
- A blank typed last inside a pair, and no press after it: the stars are drawn. The draft shows it at once.
- Texts with three stars or with bold inside italic words, which the buttons never write: a press there is refused more often, and after odd typing it can leave stars.
- `**A**word**B**`, marked words with a word right between them: after a blank typed last inside the first, the second press steps into the next words instead of finishing the pair.
- A column that a one-line field takes first and a text block later has no buttons; `cellMarks` follows the first field, as `cellKind` does.
- An icon whose name holds `|` breaks a row when it is written into a list.
- A list breaks its rows also at rare characters (U+2028, U+2029, form feed, vertical tab, U+0085, U+001C to U+001E), which the buttons do not take for line breaks. They come only by pasting.
- Ctrl+B with the focus in a dropdown of a card is ComfyUI's key. Only text fields claim it.

**Known and left:** for a cost whose layout puts braces around the column itself, the small icons show nothing. With 4,000 characters of `**a ` in a box, a typed key takes about a second, because the draft looks for the text size at every key (plan 04 names it). The buttons act on `mousedown`, so a screen reader's click does not press them. A real Firefox, a real input method for Chinese or Japanese and a touchscreen were not tried.

### Task 7: Fixes from the second review

Added on 2026-12-23. A fresh review of the whole fix round (`631d72c..54c32a0`) found the text functions sound again: no letter changed or lost in 400,000 random presses, Python's reader and JavaScript's agree on 264,103 lines the functions wrote, a blank moved in front of the stars is one step of Ctrl+Z, and the page still writes when `execCommand` is refused. It found one everyday use that leaves stars on the card, and six smaller points. All are decided and built in the same branch. Where this task differs from Tasks 5 and 6, this task counts.

**Files:** `web/js/card_core.js` (`finishPair`, `pressedAt`, `restyled`, `typedBlank`, `typedBreak`, `deletedPair`, `inBraces`), `web/js/card_deckbuilder.js` (`typing`, in place of `typeBlank`), `tests/js/card_core.check.mjs`, `README.md`.

| Found | Decided |
|---|---|
| **Enter while bold, italic or flavour text is on** left `**Swift.` and `When.**` on two lines, both with their stars; the key then made it worse | A line break typed inside marks ends them in front of it (`typedBreak`) |
| **In a list, a `|` typed while bold is on** left `**Root Grip`, `Ember`, `40**` on the card | The same function, with `|` |
| **B, then I** in a pair that is still empty said "The stars in this text ...", though no star was typed | The pair of the other mark ends there, and the press counts behind it |
| **Backspace in an empty pair** left three stars that the key did not take away | Backspace or Delete there takes the pair (`deletedPair`) |
| **A star of the text anywhere in the line** was named as the reason, though the press would be refused without it as well | The press is asked again with letters in place of such stars |
| **One `{` that nothing closes** refused B and I for the rest of the line | Refused only between braces, that is, when a `}` follows |
| **A blank typed over the one chosen bold word** left `** **` | `typedBlank` takes the chosen words away first |

#### What is typed (the page asks in `beforeinput`, for a box whose text is read for marks)

Each function gets `(text, start, end)` and gives `{ text, start, end }` to write in place of the key, or null when the key is the browser's. In a list they go through `changeFirstPart`, so they hold in the first part of a row only.

- **`typedBreak(text, start, end, typed = "\n")`**, for Enter, and with `typed = "|"` for a `|` in a list.
  - With the cursor inside words that have a mark, or at one of their inner ends: the words in front of the break keep the mark and the words behind it get it anew, each with the blanks beside the break outside. With words behind it the cursor stands in them, behind their opening stars, when no blank is between; so typing goes on in the mark. With no words behind it the mark ends with the line.
  - With the cursor in front of the closing stars of a pair that waits for its words: the pair is finished in front of the break (`finishPair`), or goes when it is empty.
  - Behind a `|` the card reads no marks: there the words lose theirs, and of marks inside them only what is drawn is left.
  - Null (the browser's own break) outside marks, with words chosen, between braces, on a line of more than 4,000 characters, and when the two halves would not be read as before (a break inside italic words that stand in bold ones).
- **`typedBlank(text, start, end, blank)`** as in Task 6, with the chosen words taken away first.
- **`deletedPair(text, start, end)`**, for Backspace and Delete with nothing chosen: with a star on each side of the cursor that are a pair with nothing in it (as `finishPair` judges it), the pair goes.

| Text | Cursor | Key | Result | Cursor after |
|---|---|---|---|---|
| `**Swift.**` | 8 | Enter | `**Swift.**`, break | 11 |
| `**Swift. **` | 9 | Enter | `**Swift.** `, break | 12 |
| `****` | 2 | Enter | break | 1 |
| `**Swift.When**` | 8 | Enter | `**Swift.**`, break, `**When**` | 13 |
| `**Swift. When**` | 8 | Enter | `**Swift.**`, break, ` **When**` | 11 |
| `**Swift. When**` | 9 | Enter | `**Swift.** `, break, `**When**` | 14 |
| `**a *b c* d**` | 6 | Enter | the browser's | |
| `**Root Grip **` | 12 | `\|` in a list | `**Root Grip** \|` | 15 |
| `**Root Grip**` | 6 | `\|` in a list | `**Root**\| Grip` | 9 |
| `**Root *x* Grip**` | 7 | `\|` in a list | `**Root** \|x Grip` | 10 |
| `****` | 2 | Backspace | empty | 0 |
| `a****b` | 3 | Backspace | `ab` | 1 |
| `*T**he*` | 3 | Backspace | `*The*` | 2 |
| `**a**` | 2 | Backspace | the browser's | |
| `a**b**`, "b" chosen | 3 to 4 | a blank | `a ****` | 4 |

#### The press with nothing chosen: the other key, the reason, the braces

Rule 1 of Task 6 is the function `finishPair(line, read, at, mark)` now, used by the press, by Enter and by Backspace. Between rule 1 and rule 2 of Task 6 there is a new one:

- **A pair of the other mark, or words that have it, end right behind the cursor: they end there, and the press counts behind them.** An empty pair of the other mark so becomes one of this mark; a pair with words is finished and the new one begun behind its blanks; at the inner end of words of the other style the cursor steps out and the pair is written there, if the reader takes it. In the middle of words of the other style the press is refused with `why: "inside"`, as before.
- **`why`:** a refusal that would be "stars" is asked again with a letter in place of every star that is drawn as a star. Refused there too, it has that reason; else it is "stars".
- **Braces:** a press is refused with `why: "icon"` only when the cursor stands between braces: a `{` in front of it on the line with no `}` between, and a `}` behind it before the next `{`.

| Text | Cursor | Mark | Result | Cursor after |
|---|---|---|---|---|
| `****` | 2 | `*` | `**` | 1 |
| `**` | 1 | `**` | `****` | 2 |
| `**Swift. **` | 9 | `*` | `**Swift.** **` | 12 |
| `**a**` | 3 | `*` | `**a****` | 6 (Task 6 refused it) |
| `*Calm*` | 5 | `**` | refused, `why: "touching"` | |
| `**Swift. x**` | 9 | `*` | refused, `why: "inside"` | |
| `2 * 3 *b*` | 9 | `**` | refused, `why: "touching"` (was "stars") | |
| `pay {ti` | 7 | `**` | `pay {ti****` | 9 (Task 6 refused it) |
| `a {b {c}` | 5 | `**` | `a {b ****{c}` | 7 |
| `{}` | 1 | `*` | refused, `why: "icon"` | |

#### Checks and numbers

- `tests/js/card_core.check.mjs` has 96 checks. New: "a line break typed inside marks ends them in front of it, and begins them again behind it" and "Backspace in a pair that nothing was typed into takes the pair". The check of the typing sequences types Enter as well: at every place of the cursor in the nine texts, a press, a word, Enter and a word leave no star on the card.
- Twenty-seven changes that break the new code were tried one at a time; 23 are noticed by a check. The four that are not are second guards (in `typedBreak` the test for braces and each of the two readings alone, in `deletedPair` the length of what was taken away).
- All tests on the last commit: `python -m pytest -q` 860 passed, 8 skipped; the eight JavaScript checks pass; inside ComfyUI 25 passed.
- In the browser, without a window, with typed keys, in both node designs, no error in the console: `card12-fixes\mine3.py` (every case of the table "Found" above, Ctrl+Z after Enter, a cost and a plain line untouched), and again `mine1.py`, `mine2.py`, `g1.py`, `g3.py`.
- The times that Part D of Task 5 asked for (the builder's, medians, all cards built; the reviewer measured about 210 ms and 1.8 to 2.1 s for the last column):

  | Cards | | before the helpers | first build | now |
  |---|---|---|---|---|
  | 200 | a change that is not typing | 205 ms | 305 ms | 227 ms |
  | 200 | a typed key | 55 ms | 58 ms | 56 ms |
  | 2,000 | a change that is not typing | 1,827 ms | 2,911 ms | 2,088 ms |
  | 2,000 | a typed key | 107 ms | 142 ms | 114 ms |

#### Known and left, on top of Task 6

- With an input method that composes (Chinese, Japanese, many phone keyboards) a blank or a line break is the browser's, so the stars can stay broken until the next press of the key.
- Pasted text is the browser's: ` 3 damage` pasted into a new pair gives `Deal** 3 damage**`; the next press of B repairs it.
- After Ctrl+Z of a line break that was written inside marks, the browser marks the blank it put back.
- A line break inside italic words that stand in bold ones, which the buttons never write, is the browser's and leaves stars.
- No check in the repo runs `web/js/card_deckbuilder.js`; the page is checked by the browser scripts of each task, which are not in the repo.
- A real Firefox was not driven. With `execCommand` refused, the page writes the text without it, and the change is then no step of the text box's own undo.

### Task 8: The typing rules made narrower, and where it ended

Added on 2026-12-23. A third review looked at the commit of Task 7 alone (`54c32a0..67941bd`). Every row of Task 7's tables gave what the plan says, about a million random keys lost no letter and put no cursor in a wrong place, and the press cannot loop. It found that three of the new rules did too much, one lost letter and three smaller points. All are decided and built. Where this task differs from Task 7, this task counts.

| Found | Decided |
|---|---|
| **Enter in the middle of bold words, then Backspace,** left stars: the cursor stood behind the new opening stars, and Backspace took one of them | After Enter the cursor stands right behind the break, as after any Enter. Backspace then takes the break, and both halves stay bold |
| **Enter in front of a star the person typed** (`* Flying \|* Haste`, a row of bullets) took the stars for a pair and made "Flying" italic | For Enter, a `\|` and the other key, stars with a blank right behind them are no beginning of a pair (`finishPair` with `isSure`). A press never leaves a blank there |
| **The other key did the same** (`2 * 3 \|* 4`, Ctrl+B), and refused `Costs 2* or 3\|* mana` with "Bold and italic words need a space ..." | The same limit. And when the press behind a finished pair is refused, the press is judged where it stands |
| **A `\|` in a list lost letters** behind an emoji when marks stood inside marks | The stars are told apart by UTF-16 units, as the styles count them |
| **A `\|` in front of marked words** left their stars in the next part of the row | Everything behind the `\|` in the first part loses its marks: the stars that were marks in the line go |
| **Enter over chosen words in bold** left stars on both lines | The chosen words go first, as for a blank |
| **Ctrl+Backspace in an empty pair** left two stars | `deleteWordBackward` and `deleteWordForward` are asked as Backspace is |

Two more points came from running the reviewer's own script on the changed code:

- With a pair finished in front of a line break, each of the two lines is read again alone. In stars of the text the reader can find a mark around both of them, which the break would tear (`*Bc Bc**de (x)* \|*{t} {*x`): then the key is the browser's.
- A `|` typed between the two stars of a mark is the browser's.

| Text | Cursor | Key | Result | Cursor after |
|---|---|---|---|---|
| `**Swift.When**` | 8 | Enter | `**Swift.**`, break, `**When**` | 11 (Task 7: 13) |
| `**Swift. When**` | 9 | Enter | `**Swift.** `, break, `**When**` | 12 (Task 7: 14) |
| `* Flying * Haste` | 9 | Enter | the browser's | |
| `Deal** 3**` | 8 | Enter | the browser's (Task 7 finished the pair) | |
| `**Swift. When it**`, "When" chosen | 9 to 13 | Enter | `**Swift.** `, break, ` **it**` | 12 |
| `2 * 3 * 4` | 6 | Ctrl+B | `2 * 3 ***** 4` | 8 |
| `Root **Grip** x` | 4 | `\|` in a list | `Root\| Grip x` | 5 |
| `**Fire 🔥 *or* Ice**` | 6 | `\|` in a list | `**Fire**\| 🔥 or Ice` | 9 |
| `* a * b` | 4 | `\|` in a list | the browser's | |

#### Checks and numbers on the last commit

- `tests/js/card_core.check.mjs`: 96 checks. `python -m pytest -q`: 860 passed, 8 skipped. The other seven JavaScript checks pass. Inside ComfyUI: 25 passed.
- Fifteen changes that break the code of this task were tried one at a time; 13 are noticed by a check. The two that are not cannot be reached by a known text (a refusal behind a finished pair of the other mark; the icons compared at a line break beside the two readings).
- The reviewer's script (`review12c\fuzz2.mjs`, random keys on texts full of stars, judged by `parseRuns`), about 250,000 keys a run, six runs, the commit of Task 7 against this one: letters lost at a `|` 190 to 230, now 0; a `|` of ours that left more stars on the card about 1,600, now about 50; a `|` of the browser that did about 6,600, now about 3,400. What is left needs marks inside marks or braces with stars in them. No run found a lost letter or a wrong cursor.
- The typing sequences of Task 6 on the nine texts: all 3,592 natural ones end as meant; on 800 generated texts 270,616 do, and the one kind that does not is the blank typed last inside a pair with no key after it.
- In the browser, without a window, with typed keys, in both node designs, no error in the console: `card12-fixes\mine3.py` with the cases of the table above, and again `mine1.py`, `mine2.py`, `g1.py`, `g3.py`.

#### Known and left, on top of Tasks 6 and 7

- `Deal`, Ctrl+B, a blank, Backspace: the pair goes and the blank stays, so what is typed next is plain.
- Backspace or Delete between two stars that the person typed, with nothing between them, takes both.
- A pair with a blank right behind its opening stars (it can come from a pasted text or from a keyboard that composes) is not finished by Enter or by the other key; the pair's own key finishes it.
- Stars that a person typed and that look like a pair with words in it (`2 *3 |* 4`) are taken for one by Enter.
- With the text at its limit of 100,000 characters, Enter inside bold words is the browser's and leaves stars on both lines.
- After Enter in the middle of bold words the cursor stands in front of the second half: what is typed there is plain until B is pressed.

#### Where it ended

Three reviews, three rounds of fixes, same branch, one pull request (38). The lesson for the plans that follow is in the shared file: a rule about what is typed is run as sequences of keys against the reader, at every place of the cursor, before it is built.
