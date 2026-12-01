# ITL Prompt Batch: the prompt boxes are tiny by default

## Problem
A freshly added ITL Prompt Batch node gets ComfyUI's default width. A row then splits that width evenly between the positive and the negative box, so each box is about 120 px wide, in 11.5 px type. A prompt of a few sentences cannot be read without widening the node by hand. The owner: "the prompt boxes for the current batch prompt are tiny by default."

## Fix (`web/js/prompt_batch.js`)
1. **A freshly added node starts 640 px wide.** A saved workflow keeps the width it was saved with, because its size is restored after the node is created.
2. **The positive box takes two thirds of the text width,** the negative box one third (it is empty in most workflows).
3. **The type is 13 px** instead of 11.5 px, and a box is at least 104 px high, which is 5 lines at that size.

Nothing else changes: the rows, the JSON, the walk and the buttons stay as they are. No Python is touched.

## Check in the browser
Not covered by a test, so do it in a running ComfyUI and say so in the PR:
1. Add a new ITL Prompt Batch node: it is about 640 px wide, and the positive box shows 5 lines without scrolling.
2. Load a workflow saved before this change with a narrow Prompt Batch node: it keeps its saved width, and its rows are not drawn over the buttons.
3. Widen and narrow the node by hand: the boxes follow, the positive box stays about twice as wide as the negative.
4. Add and remove a row: the node still grows and shrinks to fit.

## Notes
- The new ITL Image Batch node (`2026-12-01-image-batch-node.md`) asks for the same room for its prompts, so the two nodes look alike.
- No version bump in this PR.
