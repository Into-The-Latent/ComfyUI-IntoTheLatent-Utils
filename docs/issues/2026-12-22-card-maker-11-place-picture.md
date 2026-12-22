# Place a picture in its box: move and zoom, per card

Issue 11 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 5.
Build it right after issue 5; it has the number 11 only because it was asked for last.

## Problem
A picture rarely has the shape of its box. The art box of the creature card is about 4:3; pictures from a picture
model are often 16:9 or upright. Issue 1 fills the box and cuts off what does not fit, always around the same point.
For half of the cards that cuts off the wrong part: the head, the sword, the thing the card is about.

The owner on mock-up 3, 2026-12-22: "the card deck misses a move Image around thing for when the Images are 16:9 for
example and the design is more 4:3 or something".

## What to build

### In ITL Card Deckbuilder: "Place"
- Every card with a picture gets a button **"✥ Place"**: under its thumbnail in cards view, and as the first of the
  small buttons of its line in both views. For a layout with several picture columns that are not stretched (not the
  frame), the panel has one tab per column.
- It opens a small panel, as in mock-up 3:
  - The picture inside a frame that has **the shape of the field's box** (for the creature card 52.7 x 38.2 mm), so
    what is seen there is what the card shows.
  - **Drag** the picture to move it. A picture wider than the box moves sideways, a taller one up and down. It cannot
    be dragged so far that the box shows an empty strip.
  - **Zoom:** a slider from 100 % (the picture just fills the box) to 300 %, and the mouse wheel over the picture.
    Zoomed in, the picture moves both ways.
  - The numbers in words: "across 50 %, down 35 %, zoom 115 %".
  - **Reset** puts the card back to the layout's own placing.
  - **Same for all cards** gives every card of the deck this placing, after a question.
- The draft of the card (in the Deckbuilder, in the Layout node's sample and in the Composer) follows while dragging.
- The arrow keys move by 1 %, with Shift by 10 %, while the panel is open.

### Where it is kept
In the card, in a column named after the picture column with `_place` at its end:

```json
{"id": "001", "name": "Cinderwing Drake", "art": "cinderwing-drake", "art_place": "50 35 115"}
```
- Three numbers: across in percent, down in percent, zoom in percent.
- **Across and down** work like `background-position` in CSS: 0 puts the picture's left (or top) edge on the box's
  edge, 100 its right (or bottom) edge, 50 is the middle.
- **Zoom** 100 means the picture just covers the box; 200 shows it twice as large.
- An empty or missing value means the field's own placing. A value that cannot be read counts as empty, and the report
  says so.
- The column is not shown in the table, but it is in the deck file, and it travels through CSV export and import like
  every other column. So a spreadsheet can set it too.

### In the layout: the placing every card starts with
A picture field with `fit: cover` gets a setting **Placing**, kept as `"place": "50 45 100"` in the layout file, with
the same three numbers. `50 45 100` is the default, the value the prototype used (a little above the middle, where
heads usually are). A card's `_place` wins over it.

### The engine
`card_core` gets one function for it, used by Python and mirrored for the draft:
1. Scale the picture so that it just covers the box, times the zoom.
2. Shift it by (box size minus scaled size) times across, and the same down.
3. Cut at the box.

Pictures with `fit: fill` (a frame) ignore placing. The back of the print sheet (issue 7) is always placed in the
middle.

`fingerprint_inputs` of the Composer already takes the deck's text in, so a changed placing makes the card again.

## Tests to add
`tests/test_card_core.py`, the cut-out as a pure function (picture size, box size and the three numbers in; the part of
the picture that is shown out):
- A 16:9 picture in a 4:3 box at across 0, 50 and 100: the left part, the middle, the right part; down has no effect.
- An upright picture in the same box: across has no effect, down has.
- Zoom 200: half the picture's width and height are shown, around the given point.
- A picture with exactly the box's shape at zoom 100: all of it, whatever across and down say.
- Values below 0, above 100, a zoom below 100, words instead of numbers: brought into range or counted as empty.
- A card's value wins over the field's; an empty card value falls back to the field's.

`tests/js/card_core.check.mjs`: the same cases, because the draft and the panel compute the same in the browser.

## Check in the browser (BenQ)
1. A 16:9 picture on the creature card: "Place", drag to the right end, the card's draft follows; run: the finished
   card shows the same part as the panel.
2. An upright picture: it moves up and down only, until zoomed in.
3. Zoom to 200 %, drag into a corner: no empty strip can be dragged in.
4. Reset: back to the layout's placing.
5. "Same for all cards": the question, then all cards changed.
6. Export the deck as CSV: the column `art_place` is there. Change a value in the sheet, import: the card follows.
7. Change "Placing" of the field in the Layout node: cards without their own value follow, cards with one do not.

## README
In "ITL Card Deckbuilder": "Place", with one picture of the panel, and the three numbers for those who fill them in a sheet.

## Out of scope
Turning or mirroring a picture. Finding the face or the subject automatically. Cropping the picture file itself (the
file is never changed).
