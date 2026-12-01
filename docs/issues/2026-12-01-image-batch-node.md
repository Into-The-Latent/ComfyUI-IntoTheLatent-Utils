# ITL Image Batch: pictures and their prompts side by side, one row per run

## Problem
The pack can walk a list of **prompts**, one per queued run (ITL Prompt Batch). It has nothing that walks **pictures** the same way, each together with its prompt.

That is what an image-edit batch needs. Example, from the video "Training an Artstyle, Part 1: Creating the Dataset": 50 photos go through the Qwen Image 2.1 edit workflow, each with a prompt, and each redraw has to keep the number of its photo (`07.png` in, `07` out).

What exists today does not cover it:

| Node | Why it does not fit |
|---|---|
| **ITL Multi Image Loader** | Holds up to 10 dropped files and gives them out together, as reference pictures for one run. It does not walk them, and it knows no prompts. |
| **ITL Prompt Batch** | Walks prompts only. |
| **Load Image (from Folder)** (built into ComfyUI, experimental) | Reads only subfolders of ComfyUI's `input` folder, loads every picture first, runs them all inside one job, and gives no file name. |

## What to build
A node **ITL Image Batch** (`ITLImageBatch`, category `Into The Latent/image`). It looks and works like ITL Prompt Batch, with one difference: every row has a **picture** on the left, and its positive and negative prompt beside it. Per queued run the node gives out one row: the picture and its prompts. The index moves on by one after each run.

The agreed look is the mockup of 2026-12-01 (rows side by side, "Read from JSON" on top, "Add Images", "Add Folder", "Clear All", "Check for images"). The owner's words on the first draft, which had a folder field and no rows: "dont like it. i would see side by side with a JSON importer like the batch prompt importer i already have."

### Inputs
| Name | Type | Notes |
|---|---|---|
| `json_in` | STRING, optional, socket only | A JSON list of prompts, as in ITL Prompt Batch. Only read when "Read from JSON" is pressed; ignored at run time. |
| `rows_json` | STRING, hidden | The rows, kept in sync by the front-end. This is what runs. One entry per row: `{"name", "subfolder", "type": "input", "positive", "negative"}`. |
| `index` | INT | Which row this run gives out, 0-based. The front-end adds 1 after each queued run. |
| `reset_index_at_batch_start` | BOOLEAN | Default on. Same meaning as in ITL Prompt Batch. |

### Outputs
| Name | Type | Notes |
|---|---|---|
| `image` | IMAGE | The row's picture, at its own size, with EXIF rotation applied. |
| `mask` | MASK | From the alpha channel, as stock Load Image does; without alpha the stock 64x64 zeros. |
| `positive` | STRING | The row's positive prompt. |
| `negative` | STRING | The row's negative prompt. |
| `filename` | STRING | The picture's file name without its ending (`07` for `07.png`), for the `filename_prefix` of a save node. |
| `index` | INT | The index used this run. |

An index past the end clamps to the last row, as ITL Prompt Batch does. A node with no rows stops the run with a sentence that says to add pictures.

### How pictures get in
As in the Multi Image Loader: files are uploaded once to ComfyUI's `input` folder (the `/upload/image` endpoint), and the row keeps `name`, `subfolder`, `type`. So a saved workflow survives a restart, and no path on disk is read by the node.

- **Add Images:** a file picker for several pictures, and dropping pictures onto the node.
- **Add Folder:** a folder picker (`<input type="file" webkitdirectory>`). Every `.png`, `.jpg`, `.jpeg` and `.webp` directly in that folder is added, in natural name order (`2.png` before `10.png`). Subfolders are left out.
- Uploads go into the subfolder `itl_image_batch` of `input`. A file with the same name and the same size as one already in the list is not added twice.
- There is **no limit of 10**: that limit exists in the Multi Loaders because each file has its own output socket. This node has one `image` output. 50 rows must work, 200 should.
- **Clear All** empties the list. The bin on a row removes that row. The grip reorders rows by dragging.

### Read from JSON
The button reads the JSON list wired into `json_in` and fills the prompt boxes of the rows that exist. It never adds or removes rows, because rows are made by pictures. Three cases, checked in this order:

1. **An entry names its picture** (`{"image": "03.png", "positive": "..."}`): the prompt goes to the row with that file name. The match ignores case and the file ending (`03`, `03.png` and `03.PNG` all match `03.png`). Entries that match no row are listed in the status line.
2. **The list has exactly one entry:** its prompts go into every row.
3. **Otherwise, by order:** prompt 1 to row 1, prompt 2 to row 2, and so on. Left-over prompts or left-over rows are counted in the status line, and left-over rows keep what they had.

The entry form is the one ITL Prompt Batch reads (`positive` required, `negative` optional, a bare string is positive only, a `{"prompts": [...]}` wrapper is accepted), plus the optional `image`. So a list written for Prompt Batch works here unchanged. With no rows yet, the button says to add pictures first.

### The prompt boxes get room
This is a requirement from the owner: "Make sure the prompt gets enough space because the prompt boxes for the current batch prompt are tiny by default."

- The node's default width is about 760 px.
- In a row, the picture is about 110 px square. The **positive** box takes about two thirds of the remaining width, the negative box one third.
- The positive box shows **at least 5 lines** of text without scrolling. Both boxes grow with their text up to about 12 lines, then scroll inside.
- Widening the node widens the boxes. The picture stays the same size.
- The prompt in a box is plain, editable text at a readable size (13 px or more).

### The rest of the front-end (`web/js/image_batch.js`)
Follow `web/js/prompt_batch.js` for the walk and `web/js/multi_loader.js` for uploads and thumbnails:
- The row the current `index` points at is marked with an amber border and scrolled into view.
- The list scrolls inside the node once it is taller than about 4 rows, so 50 rows do not make a node 6000 px tall.
- **"Check for images":** counts the rows, names how many have an empty positive prompt, sets the index to 0, and shows "50 images, 50 prompts. Set ComfyUI runs to 50." in the status line.
- The index is advanced by the node's own `afterQueued` hook, not by `control_after_generate`, and `reset_index_at_batch_start` zeroes it when a new batch is queued, both exactly as in Prompt Batch.
- A row whose file is gone from `input` is marked in red, and the run stops with a sentence that names the row.

### Code layout
- `nodes/image_batch_core.py`: no ComfyUI imports. Parsing `rows_json`, picking a row by index, the file name without its ending, and the three "Read from JSON" cases as a pure function (rows + prompts in, rows + a short report out). The JS mirrors it; say so in both files, as `prompt_batch_core.py` does.
- `nodes/image_batch.py`: the node. Loading a picture reuses the Multi Image Loader's loading code with downscaling off (move the shared part to a common place if that is cleaner; do not copy it).
- Register the node in the pack's `__init__.py` beside `ITLPromptBatch`.

## Caching
ComfyUI must not hand out the picture of the last run. Give the node a `fingerprint_inputs` built from the index, the chosen row's prompts and the chosen file's size and modification time, as the Multi Image Loader does for its files.

## Tests to add (`tests/test_image_batch_core.py`)
- Rows are parsed; a malformed `rows_json` raises a `ValueError` with a readable sentence.
- Index 0, a middle index and the last index give the right row; an index past the end gives the last row; no rows raises.
- The file name comes back without its ending; `a.b.png` gives `a.b`.
- Read from JSON, by order: 3 rows and 3 prompts; 3 rows and 2 prompts (row 3 keeps its text); 2 rows and 3 prompts (one left over, reported).
- Read from JSON, one entry: it fills all rows.
- Read from JSON, by name: matches with and without the ending and in another case; an entry with no row is reported; rows not named keep their text.
- A Prompt Batch list (objects, bare strings, the `{"prompts": [...]}` wrapper) is accepted unchanged.

## Check in the browser
Not covered by the tests, so do it in a running ComfyUI and say in the PR what was done:
1. Add Folder with 5 pictures named so that natural order matters (`1, 2, 10`): the rows come in that order.
2. Read from JSON in all three cases.
3. Queue count 3 with 3 rows: three runs, three different pictures, each saved under its own file name with its own prompt.
4. Queue the same batch again: it starts at row 1.
5. "Widget Value Control Mode" set to "before": the walk is still 0, 1, 2.
6. 50 rows: the list scrolls, the node stays usable, saving and reloading the workflow brings all 50 rows back.
7. The positive box of a row shows 5 lines without scrolling at the default node width.

## README
A section "ITL Image Batch" after "ITL Prompt Batch": what it is for, the ritual (add pictures, read the prompts from JSON or type them, "Check for images", set the queue count, run), and the three JSON forms.

## Out of scope
- Videos and audio.
- Reading a prompt from a text file beside each picture (`07.txt` for `07.png`). Useful for captions later; its own issue.
- Setting ComfyUI's queue count from the button.
- Reading this node's prompts in the Save Civitai Metadata tracer, as it does for ITL Prompt Batch.
- The example workflow for the video (`Qwen2-1- 4. Batch Image-edit`). It belongs to the video's project, not to this pack.

## Notes
- Version: a new node is a minor bump (1.14.0 to 1.15.0). Do not bump in the PR; merging must not publish. That is the owner's call at release time.
- Naming: the Multi Loader design note keeps "Batch" for the index-walk pattern of this pack. This node is that pattern, so "Image Batch" is the right name.
- This PR also carries `2026-12-01-prompt-batch-box-size.md`: the prompt boxes of ITL Prompt Batch itself get the same room (the owner folded it in after the handoff).
