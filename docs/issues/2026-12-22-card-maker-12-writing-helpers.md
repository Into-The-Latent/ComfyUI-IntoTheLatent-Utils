# Writing helpers in the Deckbuilder: buttons for bold, italic and icons, and help with costs

Issue 12 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 5.
Build it after issues 5 and 11; it has the number 12 only because it was asked for last.

## Problem
A card's text is written with marks: `**bold**`, `*italic*`, `{ember}` for an icon, `{3}` for a number. That is quick
for someone who knows the marks and the names of the icons, and a wall for everyone else. A cost like
`{3}{ember}{ember}` is the worst case: nothing but braces and names to remember.

The owner on mock-up 3, 2026-12-22: "I think that the user needs a helper for bold and italic and stuff so buttons.
also for the cost a autocomplete or something".

(The other half of that message, "the text block boxes need to be bigger", is in issue 4, because the boxes are built
there.)

## What to build
All of it in ITL Card Deckbuilder, as in mock-up 3. No change in Python: the marks stay what they are, the helpers only
write them.

### A row of buttons over every text block and list
In cards view, beside the column's name:

```
RULES  [B] [I] | (ember) (tide) (grove) (dusk) (dawn) (1) (2) (3) (X)
```
- **B** and **I:** with words marked, they put the marks around them. With nothing marked, they write the two marks
  and set the cursor between them. Pressed on words that already have the marks, they take the marks away.
  Ctrl+B and Ctrl+I do the same.
- **One button per icon** of the deck's icons folder (issue 5), showing the icon itself, with its name on hover. A
  click writes `{ember}` at the cursor. With more than ten icons, the first ten and a "more" button with a list that
  can be searched.
- **Numbers:** 1, 2, 3 and X as buttons. Any other number is typed: `{7}`.
- **Flavour text:** a button that makes the line the cursor is in italic as a whole. Such a line is set apart on the
  card by a short rule (issue 1).
- A click on a button never takes the cursor out of the text box.
- With no icons folder yet, the icons are the pack's samples.

In table view the same row stands once above the table and acts on the text box that was clicked last. Before any
click it says so.

### A cost is clicked, not typed
For a column that an **icons** field reads (the cost of the creature card):
- **Beside the column's name** the cost shows as small icons and number discs, as it will stand on the card, and
  follows every change. An icon that does not exist shows as a red disc.
- **A click into the field opens a palette under it:** every icon, the numbers 0 to 5 and X, and a key that takes the
  last one away. A click on an icon adds it at the cursor. The palette closes when the field is left.
- The field itself stays plain text, so a cost can still be typed, pasted, or come from a spreadsheet.

### A list of names while typing
In every text block, list and icons field: typing `{` opens a small list of the icon names and numbers under the
field. It narrows with every letter typed (`{em` leaves `ember`). Enter or Tab takes the first entry, the arrow keys
choose another, a click takes that one, Escape closes the list. The closing brace is written for you.

### What is not helped
A one-line text field (a name, a type line) has no marks and gets no buttons. Its text is set as it is typed.

### Code
The parts without a screen go into `web/js/card_core.js`, as pure functions, with tests:
- put marks around a range, or take them away when they are there;
- write an icon at a position;
- take the last icon away;
- the list for a text and a cursor position: which names, in which order;
- a cost as a list of parts for the small icons.

## Tests to add
`tests/js/card_core.check.mjs`:
- Bold and italic: around marked words; with nothing marked (the cursor ends between the marks); on words that have
  the marks already (they go); bold inside italic.
- An icon at the start, in the middle and at the end of a text; over marked words (they are replaced).
- Taking the last one away: from `{3}{ember}{ember}`, from a text that ends in a letter, from an empty text.
- The list: after `{`, after `{em`, after `{zz` (empty), after a closed `{ember}` (no list), with upper case typed.
- A cost into parts: icons, numbers, X, an unknown name, text between the braces that is ignored.

## Check in the browser (BenQ)
1. Mark two words in a rules text, press B: `**` around them, the draft shows them bold. Press B again: gone.
2. Click an icon button in the middle of a sentence: the icon is there, the cursor behind it, the text box still
   active.
3. Click into the cost: the palette. Build `{2}{dusk}{dusk}` with three clicks; take one away; the small icons beside
   the name follow.
4. Type `{du` in a rules text, press Tab: `{dusk}`.
5. Table view: click into a rules cell, press I in the row above the table.
6. A deck whose icons folder has 14 icons: ten buttons and "more".
7. Choose another icons folder (issue 5): the buttons and the list show the new icons.

## README
In "ITL Card Deckbuilder": one picture of a card's block with the buttons and the open palette, and the marks in a
small table for those who type them.

## Out of scope
A text box that shows bold as bold (the box shows the marks, the draft beside it shows the result). Colours and sizes
inside a text. A spell check. Buttons in the Layout node's settings.
