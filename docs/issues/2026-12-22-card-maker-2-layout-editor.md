# ITL Card Layout: draw the layout, keep it as a JSON file

Issue 2 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 1.

## Problem
After issue 1 a layout is a JSON file, but the only way to make one is to type it. The owner, 2026-12-22: "card
layouts need to be stored as JSON files". Storing needs a place to save to, a list to open from, and a way to bring a
file in and give one away.

## What to build

### The node `ITLCardLayout`, "ITL Card Layout"
- Output `layout` (STRING): the layout as JSON. Issue 8 adds two more outputs.
- A hidden widget `layout_json` holds the layout and is saved with the workflow (rule 5 of the milestone).
- The top bar of issue 1, with the file part on its left (below).
- The editor of mock-up 3, group 1: the field list on the left, the card with its boxes on the right, the settings of
  the chosen field under the card.

### The file bar
```
[ creature-duel.json  ● not saved ]   New  Open ▾  Save  Save as…  Import  Export  { } JSON
```
- **Where files go:** `ComfyUI/user/default/itl/cards/layouts/<name>.json`, through the userdata API (rule 4).
- **New:** an empty card in Poker size, named `untitled`.
- **Open ▾:** a list with a small picture of each layout, its size and its number of fields: first "Starter layouts"
  (the five from `web/cards/layouts/`, read-only), then "My layouts" (every `.json` in the folder).
- **Save:** writes the file. A starter cannot be overwritten: Save on a starter does what Save as does.
- **Save as…:** asks for a name. Characters that a file name cannot have are replaced, as `tplSafe` does in the Prompt
  Builder. A name that exists asks before it overwrites.
- **Import:** picks a `.json` from anywhere. A file that is not a card layout, or of a higher version, is refused with
  a sentence. An imported layout is open and "not saved" until Save.
- **Export:** downloads the layout as `<name>.json`.
- **{ } JSON:** shows the file as text, with a Copy button.
- **"not saved"** shows while the layout in the node differs from the file of that name. Opening another layout, or
  New, while it shows asks first: Save, Discard, Cancel.
- Removing a layout from the folder: a bin on each line under "My layouts", with a second click to confirm.

### The fields
- **The list** shows every field with its kind as a coloured tag and its name. The top line is the field in front.
  Per line: bring forward, send back (also by dragging the line), hide. A click selects it on the card too.
- **Add:** a dropdown with the seven kinds and "+ Add". The new field lands in the middle of the card and takes a new
  column (`new_text`, `new_picture`, ...).
- **On the card:** drag a box to move it, drag a handle to resize it. With Snap on, positions and sizes land on
  0.5 mm. The arrow keys move the chosen box by 0.5 mm, with Shift by 5 mm. Delete removes it, Ctrl+D duplicates it.
- **Settings of the chosen field:** Kind (shown, not changed), Name, Takes, and what its kind has (issue 1's table):
  Font, largest and smallest size, Align, Colour, Fill, Label, Fit; then the box as X, Y, W, H in millimetres, Turn,
  "Show only if" (a dropdown of the layout's columns), Duplicate, Remove.
- **Undo and redo** (Ctrl+Z, Ctrl+Y) for every change to fields and size, at least 50 steps.

### The card size, in this issue
A dropdown with six standard sizes and a button that turns the card (portrait or landscape):
Poker 63.5 x 88.9 mm, Bridge 57 x 89, Tarot 70 x 120, Mini 44 x 63, Square 70 x 70, Jumbo 88.9 x 127. Own sizes, bleed
and safe edge come with issue 3.

### The draft on the card
- `web/js/card_draw.js` draws a card in the browser from a layout and a card, for all seven kinds, with the font files
  from `web/cards/fonts/` and the fitting rule of issue 1 (rule 6 of the milestone). It fits text into a box taken
  2 % narrower, so a line that fits in the draft also fits in Python.
- **Sample card:** the draft shows real text. It takes the cards of the ITL Card Deckbuilder that this layout is wired into
  (from issue 4 on), else the sample deck of the starter the layout came from, else the column names as text. Two
  arrows step through them.
- **Flat sketch:** a switch that shows the boxes as flat colours with their names, without the card. (The picture
  output of it is issue 8.)

### The Composer
Its `layout` input now gets the Layout node's output. Nothing else changes there.

## How to build the editor
The pack has a shared box editor (`registerLayoutSpec` in `web/js/ideogram4_prompt_builder.js`) that three nodes use:
drawing, moving and resizing boxes, a list, snap, templates kept as userdata files, dock and full screen. The
implementation plan decides, after reading that code, between two ways:

- **A fourth spec of the shared editor (preferred).** Boxes, list, dock and full screen stay one implementation, which
  was the reason for the same choice in the Image Edit issue.
- **An editor of its own for the card nodes.** Right only if the shared editor's regions cannot carry seven kinds with
  their own settings without many special cases.

The plan states which one and why. The look and the behaviour above hold for both.

## Tests to add
- `tests/js/card_core.check.mjs`: a layout file is read and written back unchanged, with unknown keys kept; the
  columns of a layout come out in order of first use (from `takes`, patterns, `showIf`, `colorBy`, `fillBy`); the
  fitting rule gives the same sizes as `card_core.py` for the same measured widths (one shared list of cases, as the
  golden caption of the Image Edit tests).
- `tests/test_card_core.py`: the same list of cases on the Python side.

## Check in the browser (BenQ)
1. Open each starter, move and resize a box, add one field of each kind, undo back to the start.
2. Save as `my-duel`, reload the page: it is under "My layouts" and opens as saved.
3. Export it, remove it, Import the file: it is back and "not saved".
4. Open another layout with unsaved changes: the question comes, and each of its three answers does what it says.
5. Wire the layout into the Composer and run: the card matches the draft (same boxes, same line breaks for the samples).
6. Save the workflow, restart ComfyUI, load it: the layout is there without its file.
7. "How to support me" is on the node.

## README
A section "ITL Card Layout" in the Card Maker chapter: fields and kinds, the file bar, where the files are.

## Out of scope
Own sizes, bleed and safe edge (issue 3). The deck (4). Own fonts (10). The outputs `sketch` and `frame_boxes` (8).
