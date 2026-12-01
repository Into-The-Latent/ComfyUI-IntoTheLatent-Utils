# Plan: ITL Image Batch

Builds the node of `docs/issues/2026-12-01-image-batch-node.md`. Read that issue first: it is the specification
(inputs, outputs, the three "Read from JSON" cases, the size of the prompt boxes). This plan only adds the order of
work, the code to follow, and the checks. Where the two disagree, the issue wins; say so in the report.

Branch: `feature/image-batch` (exists, holds the issue and this plan). One PR at the end, against `main`.

## Decided, do not reopen
- The node is a **new** node. ITL Prompt Batch and the Multi Loaders are not changed in behaviour. Moving shared
  code out of `nodes/multi_image_loader.py` is allowed when the Multi Image Loader's tests still pass unchanged.
- Pictures are **uploaded to `input/`** like the Multi Loaders do. No folder path is read on the server and no server
  route is added. Reason: saved workflows survive, and nothing reads a path the user typed.
- No limit of 10 rows.
- The state lives in one hidden STRING widget, `rows_json`, as `files_json` does in the Multi Loaders and
  `prompts_json` in Prompt Batch.
- No version bump in `pyproject.toml`. Merging must not publish.
- New code is GPL-3.0 with the same header comment style as the neighbouring files.

## Code to read and follow
| For | Read |
|---|---|
| The node class, the schema, hidden widgets, the index input | `nodes/prompt_batch.py` |
| A pure core mirrored in JS, and its tests | `nodes/prompt_batch_core.py`, `tests/test_prompt_batch_core.py` |
| Loading a picture, the mask, the fingerprint | `nodes/multi_image_loader.py`, `nodes/multi_loader_core.py`, `tests/test_multi_image_loader.py` |
| Rows, the grip, the bin, the status line, `afterQueued`, the reset at batch start, growing the node | `web/js/prompt_batch.js` |
| Uploading files, thumbnails, the hover preview, drop handling | `web/js/multi_loader.js` |
| Registration | `__init__.py` (the `ITLPromptBatch` lines) |
| The look to match | `assets/Batch.png` and the mockup `E:\AI\explainer\output\mockups\itl-image-batch\mockup.png` (outside the repo; do not copy it in) |

## Tasks

### 1. The core and its tests
- `nodes/image_batch_core.py`: `parse_rows(raw)`, `select_row(rows, index)`, `stem(name)`,
  `apply_prompts(rows, prompts_raw)` returning the new rows and a short report (how many filled, which entries matched
  no row, how many left over). It reuses `parse_prompts` of `prompt_batch_core.py` where it can and adds the optional
  `image` key without changing what Prompt Batch accepts.
- `tests/test_image_batch_core.py` with the cases the issue lists.
- **Check:** `python -m pytest tests/test_image_batch_core.py -q` passes, and
  `python -m pytest tests/test_prompt_batch_core.py tests/test_multi_image_loader.py tests/test_multi_loader_core.py -q`
  passes as before. Find the Python the pack's tests run with first (try the repo's own venv, then
  `E:\AI\SFX\ComfyUI`'s Python); say in the report which one you used.

### 2. The node
- `nodes/image_batch.py`: `ITLImageBatch`, as the issue's tables say. Pictures load with downscaling off.
  `fingerprint_inputs` as the issue's "Caching" says.
- Register it in `__init__.py`: class mapping and display name "ITL Image Batch".
- Add node tests in the style of `tests/test_multi_image_loader.py` (a temp input folder, a real small PNG): the
  right picture, prompts and file name come out for an index; a missing file raises a sentence that names the row;
  no rows raises.
- **Check:** `python -m pytest tests -q` shows no new failure. One test,
  `test_basic_node_writes_parameters_chunk`, is known to fail on `main` already; anything else failing is yours.

### 3. The front-end
- `web/js/image_batch.js`, registered like the other extensions of the pack.
- Everything under "How pictures get in", "Read from JSON", "The prompt boxes get room" and "The rest of the
  front-end" in the issue.
- The JS copy of `apply_prompts` must give the same result as the Python one. If the pack's JS checks
  (`tests/js/*.check.mjs`) offer a pattern for testing pure JS functions, add a check for it there.
- **Check:** done in task 4.

### 4. Try it in a real ComfyUI, without touching the running one
The ComfyUI on port 8188 (`E:\AI\SFX\ComfyUI`) is in use and loads its **own** clone of this pack from its
`custom_nodes`. Do not restart it, do not switch its clone to this branch, never call `/free` on it.

- Start a **second** ComfyUI from `E:\AI\SFX\ComfyUI` on another port (for example 8199) on the CPU (`--cpu`), set up
  so that it loads this repo's working copy of the pack. Ways to try: an extra `custom_nodes` path through
  `--extra-model-paths-config`, or a separate `--base-directory` / user and input directory with a folder that holds
  a junction to this repo. Give it its own `--input-directory`, `--output-directory` and `--user-directory` in a
  scratch folder under `E:\AI\explainer\output\tmp\image-batch-test\`, so nothing lands in the real ones. A workflow
  of ITL Image Batch into Preview Image or Save Image needs no model, so the CPU is enough.
- Drive its page with a Chrome without a window (Playwright or Puppeteer, whatever is at hand, for example in
  `E:\Repos\video-skills\node_modules`). Do the seven browser checks of the issue. Take a screenshot for each and
  look at it. Keep them in the scratch folder.
- Stop the second ComfyUI when done.
- **If the second instance cannot be made to load the pack within a fair try (about 20 minutes), stop and report
  what you tried.** Do not fall back to the running instance.
- **Check:** the seven checks, each with a screenshot you looked at, and the queue run of check 3 with three saved
  files named after their sources.

### 5. README and the PR
- The README section the issue describes. A screenshot of the real node from task 4 may go into `assets/` (keep it
  under 300 KB) and into that section.
- Commit after each task with a message in the style of the log (`feat(image-batch): ...`, `test(...)`,
  `docs(...)`), ending with `Co-Authored-By: Claude Opus <noreply@anthropic.com>` in the form the handoff gives.
  Push the branch after each task.
- Open **one** PR against `main` with `gh` (account `Into-The-Latent`; switch with
  `gh auth switch --user Into-The-Latent` before pushing). Do not merge it. The PR text says what was built, what was
  checked and how (tests, the second ComfyUI, which checks by screenshot), and what was **not** checked.

## Out of scope
Everything the issue lists as out of scope, and any change to the video project or to `E:\Repos\video-skills`.

## Report
Changes per file, the test output, the seven browser checks with what each screenshot showed, how the second ComfyUI
was started, the PR's address, and every point where you left the issue or this plan, with the reason.
