# Card size: your own sizes, bleed and safe edge

Issue 3 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 2.

## Problem
Issue 2 offers six standard sizes. A game with square tiles, big oracle cards or a size a print shop names cannot be
made. The owner, 2026-12-22: "for card size we need custom, and we need to be able to load and unload the custom size
here."

Read here as: a size can be typed in freely, kept under a name so it can be picked again later in any layout, and
taken out of that list again.

## What to build
All of it in the "Card size" part of ITL Card Layout, as in mock-up 3.

### The dropdown
Three groups: **Standard sizes** (the six of issue 2), **My sizes**, and the entry **Custom…**.

### Custom
- Choosing "Custom…" keeps the size the card has and makes Width and Height editable.
- **Unit:** mm, inches or pixels. Pixels mean pixels at the DPI of the layout. The file always holds millimetres.
- A decimal comma is accepted as well as a point.
- **Limits:** each side from 20 to 300 mm. Outside: the field turns red and the last good size stays.
- The button that turns the card works for every size.
- Under the fields, the size in pixels at the DPI, and the size with bleed: "750 x 1050 px at 300 dpi, with bleed
  820 x 1120 px". Above 4096 px on a side a line warns that the run gets slow.

### My sizes
- **"Save as my size…"** (shown while the size is custom) asks for a name and adds the size to the list. The layout
  then shows that name.
- **"Remove from my sizes"** (shown while a size of mine is chosen) takes it out of the list. The layout keeps its
  size, now as a custom size. Layouts saved with that size are not touched: a layout file holds its millimetres.
- The list is one file, `ComfyUI/user/default/itl/cards/sizes.json`, shared by all layouts:
  ```json
  {"format": "itl-card-sizes", "version": 1, "sizes": [{"name": "Dungeon tile", "width_mm": 80, "height_mm": 80}]}
  ```
  It is read when the node is made and when the dropdown is opened, so a size saved in one node shows in the others.
- A name that exists asks before it overwrites.

### DPI, corner, bleed, safe edge
- **DPI:** 300 or 600. It is the size "as in the layout" of the Composer.
- **Corner:** the radius in mm (3 mm is a normal playing card). 0 gives square corners.
- **Bleed:** in mm (3 mm is what print shops ask for). It is the strip around the card that is printed and then cut off.
- **Safe edge:** in mm. Text closer to the cut than this can be cut into.
- **Guides** on the card, with a switch: a red dashed line at the bleed, a white line at the cut, a green dashed line
  at the safe edge, and a one-line legend under the card.
- A text or icons field whose box crosses the safe edge gets a yellow corner mark in the editor and a line in the
  field's settings. It is a hint and stops nothing.

### What a new size does to the fields
Boxes are parts of the card, so every field keeps its place and its share of the card. The millimetres shown in the
settings change with the size.

### Bleed in the finished card
The Composer gets an input `edge`: `cut size` (default) or `with bleed`.
- With bleed, the picture grows by the bleed on every side. The card itself is drawn exactly as at cut size and lies
  unchanged in the middle. The strip around it is the card's own edge, mirrored outwards: what lies 2 mm inside the
  cut line is seen again 2 mm outside it. So a frame, a background or art that runs to the edge runs on into the
  bleed, and nothing on the card moves or changes its size.
- (Changed on 2026-12-22. The first rule stretched every field that reached an edge into the bleed. A frame picture
  then grew from 750 x 1050 to 820 x 1120 px while the texts stayed, and its panels no longer sat under them.)
- `with bleed` gives square corners. `round, see-through` with it stops the run with a sentence, because a card with
  bleed is cut later.

## Tests to add
`tests/test_card_core.py`:
- mm, inches and pixels turn into the same millimetres and back; the decimal comma.
- The limits.
- Pixel size at 300 and 600 dpi, with and without bleed.
- A card with bleed holds the cut-size card unchanged in its middle, and its strip is that card's edge mirrored.
- The sizes file is read and written; a broken file gives an empty list and a readable line, not an error.

`tests/js/card_core.check.mjs`: the same unit cases, since the editor converts in the browser.

## Check in the browser (BenQ)
1. Custom, 80 x 80 mm: the card is square, the fields keep their places.
2. Switch the unit to inches and to pixels: the numbers change, the card does not.
3. "Save as my size…" as "Dungeon tile"; add a second Layout node: the size is in its list.
4. "Remove from my sizes": gone from both nodes after opening the dropdown; the layout still is 80 x 80.
5. Guides on and off; bleed 5 mm: the red line moves out.
6. Composer with `with bleed`: the frame runs to the edge of the bigger picture; the texts and the frame's panels are
   where they are at cut size.

## README
In "ITL Card Layout": sizes, "My sizes" and where the file is, bleed and safe edge in two sentences each.

## Out of scope
Round and hexagon cards. A size list that comes from a print shop. Cut marks (issue 7).
