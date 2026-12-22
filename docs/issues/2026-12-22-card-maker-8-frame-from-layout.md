# A frame from the layout: the flat sketch and the boxes

Issue 8 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 2.

## Problem
A card frame drawn by an image model looks far better than shapes, but only when its panels sit exactly where the
layout puts the text. The test of 2026-12-17 found two ways that do this, both done by hand so far:

| Way | Result in the test |
|---|---|
| Ideogram 4.6, one box of the ITL Prompt Builder per panel | Every panel where the layout wants it, 7 to 10 s a frame, five matching frames |
| Qwen edit of a flat sketch of the layout | Panels kept in place too, about 50 s |

One lesson from it: every place that holds text needs its own box in the frame prompt, or the model fills it with
ornament. And the best idea of that day: the same boxes can do both jobs. This is what makes the card nodes more than
a card tool: the frame is made to fit your layout.

## What to build

### Two more outputs on ITL Card Layout

| Output | Type | Notes |
|---|---|---|
| `sketch` | IMAGE | The layout as flat areas, for an edit model. |
| `frame_boxes` | STRING | The panels as boxes for the ITL Ideogram 4 Prompt Builder. |

### Which fields are panels
Every field gets one more setting, **In the frame**:
- **A plate** (default for text, text block, list, stat bar): a calm panel that text will be set on.
- **A window** (default for a picture with `cover`): the place the art shows through.
- **A badge** (default for icons): a small plain panel.
- **Not in the frame** (default for shapes and for a picture that is the frame itself).

And a line of words, **What it looks like**, used for the model: "a parchment name plate". Each kind has a plain
default, so the outputs work before anything is typed.

Fields that touch are still separate panels. A field with "Show only if" is a panel like the others; a deck that needs
a frame with and without it makes two frames by hiding the field for the second one (the eye in the field list), which
the sketch and the boxes follow.

### The sketch
- The card's shape in its true proportions, the longer side 1568 px, both sides a multiple of 32.
- A neutral mid-grey ground; plates in a light flat tone; windows in flat black; badges in a light flat tone with a
  dark line. No text, no names.
- The switch "Flat sketch" of the editor (issue 2) shows the same picture with the names written in. Names are never in
  the output.

### The boxes
The form the Prompt Builder reads: for each panel its place on the 0 to 1000 grid and its words. Use
`nodes/layout_formats.py` for the grid and the form (`norm_bbox`, `build_ideogram`, `import_layout`), do not write a
second one. The whole frame gets one sentence of its own, typed in the Layout node under **The frame as a whole**
("an ornate fantasy card frame, ember red and gold"), which becomes the scene's description.

### "Send boxes to the Prompt Builder"
A button on the Layout node. It fills an ITL Ideogram 4 Prompt Builder in the same workflow with one region per panel,
through the builder's own import (`loadCaption` in `web/js/ideogram4_prompt_builder.js`), and sets its width and
height to the card's proportions. With no builder in the workflow it says so; with several it takes the one wired to
`frame_boxes`, else asks which.

### The frame comes back as a picture
Nothing new is needed for that: the frame is saved by the picture workflow into the frames folder, the deck reads it
(issue 5), and the card's `frame` column names it. The README shows the loop in three steps.

## Tests to add
`tests/test_card_core.py`:
- The panels of each starter layout: which fields are plates, windows, badges and none, by default and when set.
- Parts of the card to the 0 to 1000 grid, for a portrait, a landscape and a square card.
- The sketch: its size for each of those, and the tone found in the middle of a plate, of a window and of the ground.
- A hidden field is in neither output.

`tests/js/card_core.check.mjs`: the boxes the button sends are the ones `frame_boxes` holds.

## Check in the browser (BenQ)
1. `creature-duel`: the sketch shows name plate, art window, type line, rules box, stats and footer; the cost row is a
   badge.
2. "Send boxes to the Prompt Builder": the builder shows the same boxes over its canvas.
3. Run the builder with Ideogram 4.6: the frame's panels lie under the layout's fields when the frame is used on a card.
4. Hide the stats field, send again, run: a frame without the stats panel.
5. The sketch through a Qwen edit: the panels stay in place.

## README
A section "A frame that fits": the two ways with a picture of each, and the three steps back into the deck.

## Out of scope
Making the frame inside the card nodes (rule 2: no AI in them). Recolouring a finished frame (it broke in the test:
make each colour from the sketch or the boxes instead). MOSS-Image boxes; the format code can do them later.

## Notes
The idea's open point "Your pick: frame way for the video (Ideogram boxes, Qwen from the sketch, or both)" stays the
owner's. This issue builds both outputs, because the second one costs little, and the video chooses.
