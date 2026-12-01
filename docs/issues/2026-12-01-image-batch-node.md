# ITL Image Batch: run a folder of pictures through a workflow, one picture per run

## Problem
The pack can walk a list of **prompts**, one per queued run (ITL Prompt Batch). It has nothing that walks a folder of **pictures** the same way.

That is what an image-edit batch needs. Example, from the video "Training an Artstyle, Part 1: Creating the Dataset": 50 photos go through the Qwen Image 2.1 edit workflow, each with the same prompt, and each redraw has to keep the number of its photo (`07.png` in, `07` out).

What exists today does not cover it:

| Node | Why it does not fit |
|---|---|
| **ITL Multi Image Loader** | Holds up to 10 dropped files and gives them out together, as reference pictures for one run. It does not walk them. |
| **Load Image (from Folder)** (built into ComfyUI, experimental) | Reads only subfolders of ComfyUI's `input` folder. It loads every picture first and runs them all inside one job. It gives no file name, so the result cannot be named after its source. |
| **WAS "Load Image Batch" + an increment primitive** | A second node pack, and the index has to be reset by hand. This is the ritual ITL Prompt Batch was written to replace for text. |

## What to build
A node **ITL Image Batch** (`ITLImageBatch`, category `Into The Latent/image`): the picture analog of ITL Prompt Batch. Per queued run it gives out **one picture** of a folder, and the index moves on by one after each run.

The prompt for that picture comes from the workflow, as for any single picture:
- **the same prompt for every picture:** a normal prompt box, wired as usual;
- **one prompt per picture:** an ITL Prompt Batch node next to it. Both nodes walk their index by one per run, so picture N meets prompt N. This needs no code in this issue, but it is checked in the browser (see "Check in the browser").

### Inputs
| Name | Type | Notes |
|---|---|---|
| `folder` | STRING | The folder with the pictures. An absolute path, or a path relative to ComfyUI's `input` folder or `output` folder (looked for in that order). |
| `sort` | COMBO | `name` (default; natural order, so `2.png` comes before `10.png`) or `date`. |
| `index` | INT | Which picture this run gives out, 0-based. The front-end adds 1 after each queued run. |
| `reset_index_at_batch_start` | BOOLEAN | Default on. Sets the index to 0 when a new batch is queued. Same meaning as in ITL Prompt Batch. |

Pictures are files ending in `.png`, `.jpg`, `.jpeg` or `.webp`, in that folder only (no subfolders).

### Outputs
| Name | Type | Notes |
|---|---|---|
| `image` | IMAGE | The picture, at its own size, with EXIF rotation applied (as the Multi Image Loader does). |
| `mask` | MASK | From the alpha channel, as stock Load Image does; without alpha the stock 64x64 zeros. |
| `filename` | STRING | The file name without its ending (`07` for `07.png`), for the `filename_prefix` of a save node. |
| `index` | INT | The index used this run. |
| `count` | INT | How many pictures the folder holds. |

An index past the end clamps to the last picture, as ITL Prompt Batch does with prompts.

### Front-end (`web/js/image_batch.js`)
Follow `web/js/prompt_batch.js`:
- A button **"Check for images"**: asks the server how many pictures the folder holds, sets the index to 0, and shows a status line such as "50 images. Set the queue count to 50." An empty or missing folder shows the reason in red.
- The index is advanced by the node's own `afterQueued` hook, not by `control_after_generate`, so the user's "Widget Value Control Mode" setting cannot change the timing.
- `reset_index_at_batch_start` zeroes the index when a new batch is queued, with the same queue hook as Prompt Batch.
- A small preview of the current picture under the widgets is welcome but not required.

### Server
"Check for images" cannot list a folder from the browser. Add one GET route, for example `/itl/image_batch/count?folder=...&sort=...`, that returns the count and the first file names. It uses the same folder lookup as the node. The pack has no route of its own yet (`save_civitai_metadata.py` only sends progress text), so register it where the pack's `__init__.py` loads the nodes, guarded like the existing `PromptServer` import so the tests run without a server.

### Code layout
- `nodes/image_batch_core.py`: no ComfyUI imports. Resolving the folder, listing and sorting the files, picking one by index.
- `nodes/image_batch.py`: the node and the route. Loading a picture reuses `_load_image` of `nodes/multi_image_loader.py` (move it to a shared place if that is cleaner; do not copy it).
- Register the node in `nodes/__init__.py` beside `ITLPromptBatch`.

## Caching
ComfyUI must not hand out the picture of the last run. The index changes per run, which already makes the inputs differ. A changed file with the same name must be picked up too: give the node a `fingerprint_inputs` (or `IS_CHANGED`) built from the chosen file's size and modification time, as the Multi Image Loader does.

## Tests to add (`tests/test_image_batch_core.py`)
- A folder with `1.png`, `2.png`, `10.png` is walked in that order with `sort = name`.
- Files with other endings and subfolders are left out.
- Index 0, a middle index and the last index give the right file; an index past the end gives the last file.
- A relative folder is found under `input` first and under `output` second; an absolute path is taken as it is.
- A missing folder and an empty folder raise a `ValueError` whose text names the folder.
- The file name comes back without its ending, and a name with two dots (`a.b.png`) keeps the first part (`a.b`).

## Check in the browser
Not covered by the tests, so do it by hand in a running ComfyUI and say so in the PR:
1. A folder of 3 pictures, queue count 3: three runs, three different pictures, results named after their sources.
2. Queue the same batch again: it starts at the first picture.
3. ITL Image Batch and ITL Prompt Batch in one workflow, 3 pictures and 3 prompts, queue count 3: picture N is saved with prompt N.
4. "Widget Value Control Mode" set to "before": the walk is still 0, 1, 2.

## README
A section "ITL Image Batch" after "ITL Prompt Batch", with the ritual in three steps (pick the folder, "Check for images", set the queue count and run) and one sentence on pairing it with ITL Prompt Batch.

## Out of scope
- Subfolders, videos and audio.
- Reading a prompt from a text file beside each picture (`07.txt` for `07.png`). Useful for captions later; its own issue.
- Setting ComfyUI's queue count from the button.
- The example workflow for the video (`Qwen2-1- 4. Batch Image-edit`). It belongs to the video's project, not to this pack.

## Notes
- Version: a new node is a minor bump (1.14.0 to 1.15.0). Do not bump in the PR if merging must not publish yet; that is the owner's call at release time.
- The registry scan runs only on publish. A node that reads a folder the user typed in is common in node packs, but check the scan after the next release.
- Naming: the Multi Loader design note keeps "Batch" for the index-walk pattern of this pack. This node is that pattern, so "Image Batch" is the right name.
