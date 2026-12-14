# ITL Ideogram 4.6 Image Edit: draw the edit on the picture

Approved by the owner on 2026-12-14 from a clickable mock-up ("Yeah, great, perfect even. Build it").

## Problem
Ideogram 4.6 edits pictures, and it follows bounding boxes while doing so, although its prompting guide says edits
have none. Using that today means typing an instruction caption by hand, with box numbers on a 0-1000 grid. The pack's
Ideogram 4 Prompt Builder writes the text-to-image caption only: used for an edit, things it does not mention shrink
or vanish.

What was measured (two seeds each, int8 model, ComfyUI 0.48.2):

| Task | Result |
|---|---|
| put an object into a box (`bbox` key in the instruction caption) | box covered 91-98 %, 6 of 6 |
| the place in plain words | 0-13 % |
| change one of five identical mugs, box | 10 of 10 |
| remove one of five mugs: box in the caption | 4 of 10 clean |
| remove: area painted over with magenta | 8 of 10; 9 of 10 with the source put back outside |
| remove: circle line | 1 of 10; 10 of 10 with the source put back outside |
| remove, as built: area blurred away from its surroundings, no words needed | 9 of 10, and a balloon from a clear sky 2 of 2 |

## What to build

### Node "ITL Ideogram 4.6 Image Edit" (`ITLIdeogram46ImageEdit`, category `Into The Latent/image`)
The third member of the shared box editor (a spec in `registerLayoutSpec`, as the MOSS builder is).

- **Tools:** Add, Change, Text (drag a box, say what), Remove (drag a box, or a brush for odd shapes). The area of a
  Remove is filled softly from its surroundings in the picture the model gets; the source itself is never changed.
  (Planned as magenta paint. While building it turned out that paint only works when the caption says what is behind it:
  with a general sentence the model put a new mug into the gap, 4 of 10.)
- **The picture gets in** by: a wire from Load Image (shows at once), drop / paste / Open in the editor, "Take last
  result", the new button in the Prompt Builder, and "Go on with this picture" after a run. A picture that came in
  without a wire is copied once into `input/itl_image_edit`, so a saved workflow finds it again.
- **Whole picture** text field for edits of everything ("make it a snowy night").
- **What the model gets:** the picture with the removed things blurred away, and the caption, on demand.
- **Undo** for edits and for a replaced picture.
- **Run this edit:** queues only what hangs on this node, so a text-to-image part in the same workflow does not run again.
- Outputs: `prompt`, `image` (painted, sized), `image_2`, `image_3` (sized references), `edit_info`, `mask`, `bboxes`,
  `width`, `height`. Sizes are multiples of 32, at most `max_megapixels`.

### Node "ITL Image Edit Protect" (`ITLImageEditProtect`)
Takes the decoded result and `edit_info`, and puts the source back everywhere outside the edits: margin, soft edge,
colours matched at the edge. Does nothing when the switch is off or when the whole picture was to change.
Second output `original`: the source before the edit, for a before/after view in an image comparer.

### Prompt Builder
One new button, "Edit this picture", that sends the node's last result to the edit node of the same workflow.

## Approaches
- **Third spec of the shared editor, edit UI in its own file (chosen):** boxes, list, templates, dock and full screen
  stay one implementation. Needs a few general hooks in `ideogram4_prompt_builder.js`.
- A mode in the Prompt Builder: its scene fields (background, style, lighting) have no meaning for an edit.
- A separate editor: a second copy of 3500 lines.

A wire from the Prompt Builder's result into this node was ruled out as the main way: boxes can only be drawn once the
picture exists, and one run would make and edit it in one go.

## Out of scope
Dragging a thing to a new place (not tested), MOSS / Krea edits, and the release itself (a version bump is its own PR).

## Tests to add
`tests/test_image_edit_core.py` (caption, paint, mask, protect, sizes, messages), `tests/test_image_edit.py` (the nodes
inside ComfyUI), `tests/js/image_edit.check.mjs` (the JS mirror against the same golden caption).
