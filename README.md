# ComfyUI-IntoTheLatent-Utils

ComfyUI nodepack by Into The Latent

> ℹ️ **Published for reference.** Issues are disabled and pull requests are closed automatically —
> this repo doesn't accept contributions, and no support is provided. You're welcome to fork and
> adapt it under the GPL-3.0 license.

> 🔄 **This pack replaces `ComfyUI-AI2Go-Utils`,** which is no longer maintained. Node IDs changed
> (`AI2Go*` → `ITL*`), so workflows saved with the old pack won't pick these nodes up — keep the old
> pack installed if you need them, the two coexist without conflict.

## Contact

- **📹 YouTube:** [Into The Latent](https://www.youtube.com/@IntoTheLatent)
- **📬 Newsletter:** [AI News](https://intothelatent.com/newsletter)
- **🌐 Website:** [Into The Latent](https://intothelatent.com)
- **❤️ Patreon:** [AIKnowledgeCentral](https://patreon.com/AIKnowledgeCentral)
- **📆 Book a 1-on-1 Session:** [Stable Diffusion Coaching](https://koalendar.com/e/1hr-1-on-1-stable-diffusion)
- **✉️ Email:** BeyondMatrixDevelopments@gmail.com
- **🎨 Civitai:** [Into_The_Latent](https://civitai.com/user/Into_The_Latent)

## Installation

Clone into your ComfyUI `custom_nodes` directory and restart ComfyUI:

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/Into-The-Latent/ComfyUI-IntoTheLatent-Utils
```

Then install the pack's requirements (ComfyUI Manager does this for you; for a manual clone run
`pip install -r requirements.txt` with ComfyUI's Python). The pack only needs Pillow and NumPy, which
come with ComfyUI anyway. It can coexist with
ComfyUI-KJNodes — both Ideogram 4 nodes run side by side without conflict.

## Nodes

### ITL Ideogram 4 Prompt Builder

A visual prompt builder for **Ideogram 4's structured JSON caption** format. Draw bounding-box
**regions** on a canvas, describe each one, and the node assembles the caption — with a full
scene-graph **Overview**, region **parenting**, and named **groups** layered on top.

**Outputs:** `prompt` (the caption JSON), `preview` (a rendered overlay image), `bboxes`
(pixel-space boxes for SAM3 / crop nodes), `width`, `height`.

![How it works](assets/How-It-Works.jpg)

#### Region editor (canvas)

- **Draw** by dragging; move and resize with handles; **Ctrl-drag** to force-draw over an existing box.
- Per-region **type** (object / text), description, verbatim text, and a **color palette**; editable
  bbox fields (pixels + the 0–1000 grid).
- **Multi-select** — shift-drag marquee, shift-click toggle; **Alt-click** cycles overlapping boxes;
  **Del** / **Ctrl+C·V·D** to remove / copy / paste / duplicate.
- **Lock** regions, composition **guides** (thirds / grid / golden ratio / spiral), **snap-to-grid**,
  and adjustable label & box styling.
- **Background**: a connected reference image, the **last generated image** ("Grab BG"), or the
  **live sampling preview** — with a brightness control.
- Dockable / pinnable / fullscreen panel, a live **token estimate**, and output settings
  (compact/pretty JSON, normalized/absolute coords, `yx`/`xy` bbox order).

#### Overview (scene tree)

- A persistent, collapsible panel listing **every region** — click a row to select it (synced both
  ways with the canvas), so you can pick and edit a region without nudging it.
- **Ctrl/Cmd-click** to multi-select, **Shift-click** for a range.
- Lock, duplicate, and delete from the list; **drag a row — or a whole multi-selection — onto another
  to nest it**; drop on the header to send back to root.

#### Parenting & groups

- **Parent** any region under another: move a parent on the canvas and its children follow. Deleting a
  parent promotes its children to the grandparent (no surprise subtree wipe).
- **Groups** — right-click the Overview → *Create group from selection* to wrap regions in a **named**
  container:
  - Move the group → everything moves; **resize the group → its members scale**.
  - **Duplicate** the whole group, or **mirror** its members **horizontally / vertically**.
  - Deleting a group keeps its children.
  - Groups are editor-only organizers — **never part of the exported prompt**. Toggle their frames on
    the canvas with **👁️** (hidden by default; always listed in the Overview).

#### Copy / paste & interop

- **Copy** / **Paste** the caption JSON, and save/load named **Templates** (stored server-side).
  Each template can carry an optional **preview image** — click 📷 in the Templates menu to pick one
  (it's center-cropped to a 200×200 webp), or just drop a matching `<template-name>.{webp,png,jpg,jpeg}`
  next to the template file and it's picked up automatically.
- Copies carry a small `_itl` sidecar that preserves the full layout (groups + hierarchy) for a
  **lossless ITL → ITL** round-trip, while staying **two-way compatible with ComfyUI-KJNodes**:
  KJNodes ignores the extra data and loads the flat scene, and KJNodes captions load here flat too.
  The sidecar never reaches the model prompt.
- **Edit this picture →** hands the last picture made with this node to an *ITL Ideogram 4.6 Image Edit* node in the
  same workflow.

### ITL Ideogram 4.6 Image Edit

Draw on a picture what should change, and **Ideogram 4.6** changes it there. The node writes the instruction caption
with the box numbers, so you never type one. Needs ComfyUI 0.48.0 or newer.

![ITL Ideogram 4.6 Image Edit](assets/ImageEdit.png)

| Tool | What you do |
|---|---|
| **Add** | Drag a box where something new should be, and say what. |
| **Change** | Drag a box around a thing, and say how it should look. |
| **Text** | Drag a box around words (or an empty spot), and type what should stand there. |
| **Remove** | Drag a box over a thing. The **brush** is for odd shapes. No text needed. |

Several edits run in one go. For a change of the whole picture ("Make it a snowy night") write it into `instruction`.

**Getting a picture in:** drop, paste or open one in the editor, take the last result, press **Edit this picture →** in
the Ideogram 4 Prompt Builder, or connect a Load Image node to `image`. A picture that comes in without a wire is copied
into `input/itl_image_edit`, so a saved workflow finds it again. **Go on with this picture** makes the last result the
picture you edit next.

- **Run this edit** runs only what hangs on this node, not the part of the workflow that made the picture.
- **What the model gets** shows the picture and the caption. What you remove is already blurred away in the copy for the
  model, so it only has to clean the spot up; your picture is never changed.
- **Remove** next to similar things (one of five mugs): when something comes back, say what is behind it ("the empty shelf
  and the green wall"), or try another seed.
- **Undo** steps back through edits, texts and replaced pictures.
- `image_2` / `image_3`: more pictures to take things from ("the teapot from image 2").
- With nothing drawn and no instruction, the node and everything behind it is skipped.

**Wiring:** `prompt` → CLIP Text Encode → Set Reference Multi Latent (`image`, `image_2`, `image_3` and the VAE go in
there) → Basic Guider. `width` / `height` → Ideogram 4 Scheduler (12 steps, mu 1.25, std 2.25, alpha 0.25), sampler
`euler`, and the `empty_latent` of Set Reference Multi Latent as the latent. After VAE Decode comes:

### ITL Image Edit Protect

Puts your original back everywhere outside the edits, so an edit cannot change anything else. Connect the decoded
picture and `edit_info`. `margin` is how far an edit may reach beyond its box: raise it when a shadow or a corner is cut
off. The picture passes through unchanged when *protect the rest* is off in the edit node, or when the whole picture was
to change.

For a before/after view, connect `original` and `image` to an image comparer. Do not take the `image` output of the edit
node for it: the removed things are already blurred away there.

### ITL MOSS-Image Prompt Builder

The same bbox editor as the Ideogram 4 Prompt Builder — canvas, Overview, parenting, groups, templates,
live preview — producing **MOSS-Image's layout JSON** instead:

```json
{"summary":{"meta":["poster"],"canvas":"single","caption":"A minimalist travel poster."},
 "items":[{"label":"text","caption":"Large dark-blue uppercase title.","text":"EXPLORE","bbox":[-416,-384,-288,384]},
          {"label":"object","caption":"A flat blue mountain.","tags":["illustration"],"bbox":[-192,-288,384,288]}],
 "bbox_coord_space":"abs_centralized","bbox_format":"yxyx"}
```

- **Scene fields:** `caption` (the whole scene and style — this is the prompt when no region is placed),
  optional `meta` tags (comma-separated) and `canvas` (`single` / `multi_panel` / `collage`), plus a
  summary **palette** (the swatch row above the canvas).
- **Per region:** label (**object / character / text**), caption, verbatim text, optional **tags** and a
  color palette. An *unplaced* region (one without a box) is not exported — MOSS needs a bbox — and the
  Overview says so.
- **bbox = pixels of `width` × `height`, measured from the canvas centre**, `[ymin, xmin, ymax, xmax]`.
  The prompt carries no canvas size, so **generate at exactly the node's width/height** (wire its
  `width`/`height` outputs into the latent, or drive them from the Resolution Selector). An imported MOSS
  layout is read at the node's current width/height too. The inspector's `out:` field shows these
  centred pixels and is editable.
- **Outputs:** `prompt`, `preview`, `bboxes`, `width`, `height` — the same as the Ideogram node.
- **Per-region weight** — **Weak `<<` (0.5) · Normal `=` (1) · Strong `>` (1.25) · Very strong `>>` (1.5)**, set with
  the `weight:` buttons under the region type, or from the Overview's right-click menu (applies to the whole
  selection); the Overview shows the sign on every row. A weight other than Normal sends that region's caption as
  `(caption:weight)`, which [KJNodes](https://github.com/kijai/ComfyUI-KJNodes)' **MOSS-Image Prompt Weight**
  turns into attention weighting — wire the builder's `prompt` into that node (the editor warns when it isn't
  connected; without it the brackets reach the model as plain text). The effect is on the region's object, not
  confined to its area: the rest of the image can shift too. To drop a region entirely, disable it (eye) instead.
  Emphasis is capped at 1.5: KJ's boost works on the whole image, and above that one long caption — or a couple of
  emphasized regions — outweighs the layout (objects drift out of their boxes or get duplicated).

#### Ideogram 4 ⇄ MOSS-Image

Both builders accept **either** JSON on **Paste**, on the `import_json` socket and from **Templates**, and
convert it to their own format:

- Ideogram → MOSS: `high_level_description`, `background` and the style fields are joined into
  `summary.caption` as `<description> <background> Style: <photo|art style>, <aesthetics>, <lighting>,
  <medium>.` (empty fields dropped); the style palette becomes the summary palette; `obj` → `object`.
- MOSS → Ideogram: `summary.caption` becomes `background`; `character` → `obj`; `meta`, `canvas` and
  `tags` have no Ideogram field (tags stay on the region in the editor and come back when you paste
  into a MOSS node). The summary palette lands in the *Style colors* row — Ideogram only exports a
  palette inside `style_description`, so pick a style (photo / art style) to send it.
- Wire the Ideogram node's `prompt` into the MOSS node's `import_json` with `import_mode = always` and
  you have a live converter. Leave the Ideogram node's *absolute pixels* / *xy order* toggles at their
  defaults for that: the caption JSON carries no marker for them, so the converter assumes the 0–1000
  `yx` grid.

### ITL Ideogram 4 Style Wizard

A "click-together" helper for the **style fields** of an Ideogram 4 caption — so you don't have to type
`aesthetics` / `lighting` / `medium` / `photo` / `art_style` by hand.

- Wire the wizard's **`style`** output into a **Prompt Builder's `import_json`** input (the link just
  tells the wizard which builder to fill).
- Click **🪄 Open Style Wizard** to open a two-tab modal. On the **Pick styles** tab, toggle one or many
  chips per category (they're comma-joined) or type your own; a **search box** filters chips, a **live
  JSON preview** shows the assembled `style_description`, and a **status line** names the builder you're
  writing to (or warns if nothing's connected).
- **Photo vs. art_style** are both selectable; if you set both, a warning notes that only `photo` is
  applied (Ideogram allows only one).
- **Apply** pushes the picks to the connected builder without closing (handy for tweaking); **Apply &
  close** (and Esc / clicking the backdrop) does the same and closes. Either way the picks are
  **written straight into the builder's** style widgets — your bounding boxes, color palette, and
  `high_level_description` are left untouched, and the node emits an empty string at run time so the
  `import_json` wire never overwrites the builder's regions.

**Editable chip presets.** The chip lists live in
`ComfyUI/user/default/itl/ideogram4/WizardStylesDefault.json`. Edit them right in the wizard on the
**Edit presets** tab — add, rename, or delete chips per category, then **Save to file** (or **Discard** /
**Restore defaults**). You can also hand-edit the JSON (each entry's `key` must be one of `aesthetics`,
`lighting`, `medium`, `photo`, `art_style`). If the file is **missing or malformed**, the wizard falls
back to the built-in defaults and shows a warning (with the exact parse error) plus a **Restore
defaults** button that (re)creates the file.

### ITL MOSS-Image Style Wizard

The same chip-picker as the Ideogram 4 Style Wizard — same categories, same chips, same **Edit presets**
file (`WizardStylesDefault.json` is shared, so edits show up in both) — aimed at the **ITL MOSS-Image Prompt
Builder**. MOSS-Image has no style fields, so on close the picks are written into the builder like this:

- **Medium + Art Style → the builder's `meta` tags.** In a same-seed test a medium took effect from the
  tags (as well as from the caption).
- **Aesthetics + Lighting + Photo → one `Style: …` sentence at the end of the caption.** Lighting only
  reliably took effect from the caption text, not from the tags.

The wizard only ever replaces what it wrote itself: your own caption text and meta tags stay, and if you
edit or delete its sentence, closing the wizard without changing the picks leaves your edit alone. What it
last wrote is remembered on the builder node, so it survives saving and copy/paste. Ideogram-style values
such as `3d_render` are written as words (`3d render`). Wire the wizard's **`style`** output into the
builder's **`import_json`** — like the Ideogram wizard it outputs an empty string at run time, and the
builder doesn't treat it as an import (no needless re-runs).

### ITL Prompt Batch

Run a **list of prompts one at a time** across a queued batch — the text analog of the classic
"Load Image Batch + increment index" trick. ComfyUI has no real for-loop, so you queue N runs by hand
and this node walks the list, emitting one prompt per run.

**Outputs:** `positive`, `negative`, `index` (the 0-based index used this run — wire it into a
SaveImage filename so each file records *which prompt* made it).

![ITL Prompt Batch](assets/Batch.png)

#### Editing prompts

- A dynamic **row editor** (in the spirit of rgthree's Power Lora Loader): each row is a **positive**
  and **negative** text box side by side. **➕ Add Prompt** appends a row, **🗑** removes one, and the
  **⠿** handle drag-reorders. The node **auto-grows and auto-shrinks** to fit; stretch it wider for
  roomier boxes.
- **📥 Read from JSON** — wire a text/primitive node holding a JSON prompt list into the optional
  `json_in` socket, then click to **append** it to the rows.
- **🗑 Clear All** (directly under Read from JSON) wipes the list — click once to arm
  ("⚠ Sure? Click again"), click again within 4 s to confirm; it disarms itself otherwise.
- The rows are the source of truth; internally they serialize to the JSON array
  `[{"positive": "...", "negative": "..."}, ...]` (a bare string is treated as positive-only), stored
  in a hidden field that both saves with the workflow and drives execution.

#### JSON structure

The prompt list — whether typed into the rows or imported via **📥 Read from JSON** — is a JSON
**array**, one entry per queued run:

```json
[
  { "positive": "a red fox in the snow, highly detailed, 8k", "negative": "blurry, watermark" },
  { "positive": "a neon-lit city street at night, cinematic" }
]
```

- **`positive`** *(required)* — the prompt text; must be non-empty.
- **`negative`** *(optional)* — defaults to `""` when omitted or `null`.

The importer also accepts these convenience forms:

- A **bare string** entry is treated as positive-only — `["a red fox", "a neon city"]`.
- **`prompt`** works as an alias for `positive`.
- The array may be wrapped in an object — `{ "prompts": [ ... ] }`.

Each run emits the entry at `index` (0-based) and the batch walks `0, 1, 2, …`. Entries with an empty
`positive` are dropped when **Delete empty prompts** is on; otherwise they raise a "positive is empty"
error at run time.

#### Running a batch

1. Build the list, then click **🔍 Check for prompts** — it validates, counts N, resets the index to 0,
   and tells you how many runs to queue.
2. Set ComfyUI's **queue/run count to N** and run. The node advances `index` by 1 after each run
   (immune to the "Widget Value Control Mode" setting), walking 0, 1, 2… across the batch.

**Toggles.**

- **Reset index at batch start** (default on) — zero the index when a new batch is queued, so every
  batch starts from the first prompt.
- **Delete empty prompts** (default on) — drop rows with an empty positive on **Check** and just before
  a batch is queued, so blank rows never break a run or skew the count.

If the index ever overshoots the list (more runs than prompts), it clamps to the last prompt instead of
erroring.

### ITL Image Batch

The **picture twin of ITL Prompt Batch**: every row is **one picture with its positive and negative
prompt beside it**, and each queued run gives out one row. Made for image-edit batches: 50 photos through
an edit workflow, each with its prompt, and each result saved under the number of its photo (`07.png` in,
`07` out).

**Outputs:** `image` (the row's picture at its own size, EXIF rotation applied), `mask` (from the alpha
channel, as Load Image), `positive`, `negative`, `filename` (the picture's name without its ending — wire
it into a save node's `filename_prefix`) and `index`.

![ITL Image Batch](assets/ImageBatch.png)

#### The ritual

1. **Add the pictures.** **➕ Add Images** picks several pictures (or drop them onto the node);
   **📁 Add Folder** takes every `.png`, `.jpg`, `.jpeg` and `.webp` directly in a folder, in natural name
   order (`2.png` before `10.png`; subfolders are left out). The pictures are uploaded once into ComfyUI's
   `input/itl_image_batch` folder, so a saved workflow still finds them after a restart. There is no limit
   of 10: the list scrolls inside the node, 50 rows work.
2. **Fill the prompts.** Type them into the rows, or wire a text node with a JSON list into `json_in` and
   press **📥 Read from JSON** (see below). The prompt boxes grow with their text.
3. Press **🔍 Check for images**: it counts the rows, names rows without a positive prompt or with a
   picture that is gone from `input/`, resets the index to 0 and says how many runs to queue.
4. Set ComfyUI's **queue/run count** to that number and run. The amber row is the one the next run uses.

**⠿** reorders a row, **🗑** removes it, **🗑 Clear All** empties the list (click twice).
**Reset index at batch start** works as in Prompt Batch. A row whose picture is gone is marked red and
stops the run with a sentence that names it.

#### Read from JSON

It fills the prompt boxes of the rows that exist; it never adds or removes rows (rows come from
pictures). Three forms, checked in this order:

```json
[ {"image": "03.png", "positive": "... keep the dents in the helmet."},
  {"image": "07",     "positive": "... keep the white tail tip."} ]
```

1. **By picture name** — an entry with `image` goes to the row with that picture. Case and the ending are
   ignored (`03`, `03.png` and `03.PNG` all match `03.png`). Entries that match no row are listed in the
   status line.
2. **One prompt for all** — a list with exactly one entry fills every row:
   `[{"positive": "Turn this photo into a frame from a cel-shaded 3D video game."}]`
3. **By order** — otherwise prompt 1 goes to row 1, prompt 2 to row 2, and so on. Left-over prompts or
   rows are counted in the status line; left-over rows keep their text.

The entries are the ones ITL Prompt Batch reads (`positive` required, `negative` optional, a bare string
is positive only, `{"prompts": [...]}` is accepted), so a list written for Prompt Batch works here
unchanged.

### ITL Multi Loaders (Image, Audio & Video)

Drop **multiple files onto one node** and every file gets its **own output socket** — wire each
image, clip or video somewhere different in the same run. Six nodes, two flavors each:

| Node | Per file | Always |
|---|---|---|
| **Multi Image Loader** | `image_N` | `count` |
| **Multi Image Loader Advanced** | `image_N` + `mask_N` + `filename_N` | `count` |
| **Multi Audio Loader** | `audio_N` | `count` |
| **Multi Audio Loader Advanced** | `audio_N` + `filename_N` | `count` |
| **Multi Video Loader** | `video_N` + `audio_N` | `count` |
| **Multi Video Loader Advanced** | `video_N` + `audio_N` + `filename_N` | `count` |

- **Up to 10 files per node.** By default (`output_slots = auto`) sockets appear as you add files
  and disappear as you remove them. Files are uploaded into ComfyUI's `input/` folder (like the
  stock Load Image), so saved workflows survive restarts. Workflows holding 9 or 10 files need
  pack version **1.11.0 or newer**: an older front-end only knows about 8 and drops the extra
  files (and their wires) when the workflow loads.
- **`output_slots`:** pin a fixed socket count (1-10) instead of `auto` to keep the sockets — and
  your wires — in place while you swap files around. Extra sockets with no file behind them
  output nothing, so don't wire more than you actually load; when the pinned count is lower than
  the number of loaded files, the extra files simply aren't reachable (no socket carries them).
- **Drop the files onto the field, or click it to browse** — same field does both; no separate
  add button.
- **Hover a thumbnail to see the full image** (image loaders). Rest the pointer on a row's small
  thumbnail and a popup opens beside it with the picture scaled to fit your screen, plus its
  filename and pixel size. It closes as soon as the pointer leaves, or on any click, scroll or key.
- **Rows** show a thumbnail + pixel size (images) or a duration (audio). Drag the ⠿ grip to
  reorder, ✕ to remove, **Sort by name** for folder order. Row order = socket order.
- **Removing or reordering files shifts what each socket carries** — the node warns you in its
  status line whenever a change touches a socket that has a wire, so check your connections.
- **Per-row on/off toggle**, plus a **Toggle All** control above the list. Switching a row off is
  different from removing it: the row **keeps its socket position** — nothing shifts — and that
  socket simply outputs nothing (`None`) on the next run; `count` only counts the enabled files
  actually emitted. That's equivalent to leaving an **OPTIONAL** input unplugged, so it's safe for
  wires feeding optional inputs downstream. Don't switch off a row whose socket feeds a
  **REQUIRED** input — that node will fail on `None`.
- **Downscaling (image nodes):** set `downscale_mode` to `keep aspect ratio` (shrink keeping
  shape), `crop to square` (centered square) or `stretch to square` (forced square) and any image
  whose longest edge exceeds `max_size` is shrunk on load — `off` (the default) passes images
  through untouched. `keep aspect ratio` and `crop to square` never upscale; `stretch to square`
  may enlarge the shorter side (forcing a square does that). Masks are resized with their image;
  originals in `input/` are never modified.
- **Masks** (Advanced): inverted alpha, exactly like stock Load Image — files without an alpha
  channel yield the stock 64×64 empty mask.
- **Audio is never resampled** — each `audio_N` keeps its file's native sample rate.
- **`force_rate` (video nodes):** `0` (the default) leaves every clip at its own native frame
  rate, and `video_N` is handed back lazily without decoding a single frame — the free path. Any
  other value drops or duplicates frames so every clip runs at that rate while keeping its real
  running time (a 10s clip stays 10s), the same convention as VideoHelperSuite — but forcing a
  rate has to decode the clip's frames to do it, so it costs time and memory.
- **Video clips with no audio track** yield nothing on that file's `audio_N` socket — same as
  leaving an unplugged **OPTIONAL** input, so it's safe unless that socket feeds a **REQUIRED**
  input downstream.

### ITL Resolution Selector

Pick a model-valid **width/height** by aspect ratio and mode, and (optionally) push it straight into
a connected **Ideogram 4 Prompt Builder**.

- **Profiles** — `default` does no clamping (it just snaps each side to the **`snap_multiple`** field,
  default **8**, which is what most diffusion samplers require). Model profiles like **Ideogram 4**
  enforce their own rules (multiples of 16, 256–2048 px) and show a *"clamped to keep aspect"* warning
  when a request exceeds the cap. `default` is the default so the node is safe to drop into any
  workflow.
- **Modes** — `raw` (type width/height), `auto` (pick a ratio; edit one side, the other follows),
  `megapixel` (target megapixels + ratio; both computed), `input` (keep the exact ratio of the
  width/height **inputs** and size it to the megapixel target).
- **Aspect ratios** — named presets from **1:1 (Square)** to **3:1 (Wide Panorama)**, including **21:9 (Cinemascope)**. The list is
  square + landscape only; the **`⟷` flip button** transposes to portrait (16:9 → 9:16) and swaps
  width/height, so there's no duplicated 1:1.
- **Matching an existing image** — connect something like an image's dimensions into `width` and
  `height` and the node switches to **`input`** mode by itself (unplug either and it switches back).
  The ratio is then taken from those numbers **exactly** — a 1512×1080 source stays 1.400, it is not
  rounded to 4:3 — while you pick the size in **megapixels** and keep the usual `snap_multiple`
  rounding. The `aspect_ratio` picker and flip button step aside; a portrait source simply produces
  a portrait result. Because the connected values only exist while the graph runs, the readout says
  *"resolves at run time"* until the first execution, then reports the real numbers.
- The readout shows the resulting **W × H**, megapixels, and the effective ratio + orientation — in
  `input` mode the **detected** ratio and its nearest named preset (`auto 1.400 ≈ 4:3 Standard`,
  a label only; the exact ratio is what's used). Wire `width`/`height` into a Prompt Builder; edits
  push into its canvas live and also apply on execution.

### ITL Save Metadata (Civitai)

Two output nodes that save PNG(s) with an **A1111-style `parameters` text chunk** — the flat,
human-readable format Civitai actually parses to show the prompt and auto-link the checkpoint and
LoRAs. ComfyUI's stock Save Image embeds the raw `workflow`/`prompt` graph instead, which Civitai
can't reliably read back into a prompt — and for a dynamic workflow (our own **ITL Prompt Batch**
is the worst case: one graph, N prompts, disambiguated only by a run index) it's actively
misleading. These nodes trace the graph at save time to capture the **real prompt used on this
specific run**.

**ITL Save Metadata (Civitai)** (Basic) auto-traces everything — positive, negative, steps, CFG,
seed, sampler, scheduler, model, and LoRAs — by walking backward from the KSampler feeding the saved
image (falling back to "the only sampler in the graph" if that walk doesn't land on one). When the
positive/negative text comes from an **ITL Prompt Batch** node, the trace reads that node's
current `index` and resolves the exact line that ran for this queue item, not the whole batch list.

**ITL Save Metadata (Civitai) Advanced** adds optional override sockets — `positive`, `negative`,
`steps`, `cfg`, `seed`, `sampler_name`, `scheduler` — that win over the trace when wired. Wiring a
Prompt Batch node's `positive`/`negative` outputs straight into these sockets is the reliable path
for dynamic/batch prompts: no static-graph guessing, just the string that actually ran. Model and
LoRAs are always auto-traced on both nodes — a variable-length LoRA chain isn't practical to socket,
and it's static graph data regardless of which prompt ran.

The model/LoRA walk recognizes checkpoints and standalone diffusion models (**Load Diffusion Model** /
GGUF unet loaders), and picks up LoRAs from ComfyUI's stock **Load LoRA** (`LoraLoader` /
`LoraLoaderModelOnly`) as well as rgthree's **Power Lora Loader** and **Lora Loader Stack** — including
several LoRAs in one node. Disabled rows and empty (`None`) / zero-strength slots are skipped, matching
what actually loads.

The modular samplers used by many Flux / Krea templates work too. With **SamplerCustomAdvanced**, the
prompts, CFG and model are read from its guider (**CFGGuider**, **DualCFGGuider**, **BasicGuider**), the
seed from **RandomNoise**, the sampler from **KSamplerSelect**, and steps / scheduler / denoise from the
scheduler behind `sigmas` (**BasicScheduler**, also through **SplitSigmas**). **SamplerCustom** gets its
sampler and steps the same way. The dedicated core nodes are named by their class: sampler nodes such as
**SamplerEulerAncestral** or **SamplerDPMPP_2M_SDE**, and the **Karras**, **Exponential**,
**Polyexponential**, **Laplace**, **Beta** and **AlignYourSteps** schedulers. So a Karras schedule is saved
as e.g. "DPM++ 2M SDE Karras". A BasicGuider runs without CFG, so those images have no negative prompt
and no CFG value, and neither is reported as unresolved.

#### What gets written

One `parameters` chunk, A1111 order:

```
{positive} <lora:name:weight> ...
Negative prompt: {negative}
Steps: …, Sampler: …, CFG scale: …, Seed: …, Size: …, Model hash: …, Model: …, Lora hashes: "...", Version: ComfyUI
```

For Flux, the guidance set on **FluxGuidance** (or on **CLIPTextEncodeFlux**) is written after the CFG as
`Distilled CFG Scale: 3.5`, the field Forge uses for it. `CFG scale` stays the sampler's real CFG.

Each traced LoRA is appended to the positive line as a `<lora:name:weight>` tag and listed again in
`Lora hashes:` — both signals Civitai uses to auto-link the resource. Unknown/unresolved fields are
omitted, never guessed; if something can't be traced (e.g. two KSamplers in the graph, or a dynamic
prompt source the tracer doesn't recognize), a warning names the unresolved field(s) in the ComfyUI
log / node progress text, so you know to wire the Advanced node's sockets.

#### Test button

Both nodes have a **🔎 Test detection** button that runs the same trace against the *live* editor
graph and previews positive/negative, steps/cfg/sampler/seed, model, LoRAs, and any unresolved
fields — so you can check exactly what will be saved before queuing a run.

#### `save_workflow`

Off by default. **Off** — the PNG carries only the Civitai `parameters` chunk. **On** — it also
embeds the ComfyUI `workflow`/`prompt` chunks, the same as the stock Save Image, if you still want
the graph recoverable from the file.

#### Model & LoRA hashing

Civitai matches a checkpoint/LoRA to its resource page by **AutoV2** — the first 10 hex characters
of the file's full SHA-256. Hashing a multi-GB checkpoint is slow, so hashes are cached in
`.hash_cache.json` (in the pack folder, git-ignored) keyed by path + size + mtime: the **first save
of a new checkpoint or LoRA pays the hashing cost once**; every save after that is instant.

> **Verification pending:** the AutoV2 hash flavor is the one Civitai's own docs index against, but
> end-to-end confirmation — uploading a real image and watching Civitai auto-link the checkpoint and
> LoRA(s) — is still a pending manual check.

#### Assumption

Both nodes assume **one KSampler** in the workflow. Multi-sampler graphs (e.g. a hires-fix pass with
two KSamplers) aren't disambiguated by the trace; wire the Advanced node's override sockets in that
case.

### Breeze TTS and Whisper (moved)

The Breeze TTS (text to speech, voice cloning) and Whisper (transcription) nodes now live in their own
pack, [ComfyUI-IntoTheLatent-Speech](https://github.com/Into-The-Latent/ComfyUI-IntoTheLatent-Speech#installation).
They keep their names, so your workflows and your downloaded models work as before once that pack is
installed. When you open a workflow that uses them without it, this pack shows a short note with the link.

## Card Maker

Nodes that make the cards of a game, from the first box of the layout to the pages for your printer. You draw a card layout
once and type your cards into a table, and one run makes the whole deck. The pictures come from your own image workflows, and
every word is set in a font, so it stays sharp, and a changed word means one card made again and no new picture. The layout is a
list of fields that you choose yourself, so the same four nodes make a duel, an oracle deck, a quiz or any other card.

![Five of the six starter layouts](assets/CardMaker-starters.jpg)

There is no AI inside the card nodes, and no model to download. They are in the category `Into The Latent/cards`.

### The five steps

The example workflow `Card Maker by Into The Latent.json` has these steps as numbered groups. Open it in ComfyUI under **Templates** (search there
for `Card Maker`), or drag the file from `ComfyUI/custom_nodes/<the folder of this pack>/example_workflows/` onto the canvas. Then press Run. It needs nothing but this pack: it makes three sample cards and a PDF with a page
of fronts and a page of backs, in `output/cards/latent-realms/`.

![The example workflow with its five groups](assets/CardMaker-example.jpg)

| Step | Node | What you do |
|---|---|---|
| 1 Layout | [ITL Card Layout](#itl-card-layout) | Say where things sit on the card: drag a box, or open another starter with **Open ▾**. Another starter reads other columns, so open its sample deck in step 3 as well, or its cards stay empty; the table under [ITL Card Composer](#itl-card-composer) names the deck of each. |
| 2 Pictures | none | Make your art, icons and frames with your own picture workflows, and save them into three folders. Until then the cards use the sample pictures of the pack. |
| 3 Cards | [ITL Card Deckbuilder](#itl-card-deckbuilder) | Fill in one row per card, or read a sheet with **Import ▾**. Pick your three folders with **Choose folder…** and choose a picture on each card; **Match pictures to cards by name** does that for the cards that have none yet. **▶ Make this card** makes the chosen card again in about 2 seconds; the PDF follows with the next Run or with **▶ Make the print sheet**. |
| 4 Compose | [ITL Card Composer](#itl-card-composer) | Press ComfyUI's Run. It makes all cards and saves them under their names into `output/cards/`. |
| 5 Print | [ITL Card Print Sheet](#itl-card-print-sheet) | Get your cards on pages with cut marks, as a PDF or as pictures: nine poker cards on an A4 page, eight on US Letter or with bleed. The back is any picture you wire into `back`, with `backs` set to `a back page after each page`; in the example a second ITL Card Composer makes it from the starter `card-back`. |

### How the nodes are wired

```
ITL Card Layout ──layout──► ITL Card Deckbuilder ──deck──► ITL Card Composer ──cards──► ITL Card Print Sheet
       │                             │                             ▲                          ▲   ▲   ▲
       ├───────────layout────────────┼─────────────────────────────┘                          │   │   │
       └───────────layout────────────┼────────────────────────────────────────────────────────┘   │   │
                                     └────────────────deck (optional, for copies)─────────────────┘   │
                                                       Load Image ──back (optional)───────────────────┘
```

- **Three wires make cards:** the layout into the Deckbuilder and into the Composer, and the deck into the Composer.
- **Two more print them:** the cards and the layout into the Print Sheet. Wire the deck into it as well for copies and for the names of
  single cards. For the backs wire a picture into `back` and set `backs` to `a back page after each page`.
- **Your pictures are not wired.** Art, frames and icons come from the folders you pick in the Deckbuilder. The inputs `art` and `frame`
  of the Composer are there for a picture that comes straight from a workflow, to try one for example.
- **No save node is needed.** The Composer and the Print Sheet write their files themselves.

### ITL Card Layout

Here you draw where everything sits on the card. A **layout** is a list of fields, each in its own box on the
card and fed by a column of your deck: the box `name` shows what the column `name` says. You see the boxes on
a live draft of a card. Wire `layout` into the ITL Card Deckbuilder, where you type the cards, into the ITL Card
Composer, which makes them, and into the ITL Card Print Sheet.

![The layout editor](assets/CardMaker-layout.jpg)

Start with **Open ▾** and one of the six starters, five for the fronts of cards and one for a card back, or with **New** for an
empty card. Pick a kind and press **+ Add** for a new field; it lands in the middle of the card and takes a new column. There are
seven kinds:

| Kind | Shows | What you set for it |
|---|---|---|
| Text | one line, such as the name | font, align, colour |
| Text block | many lines, with bold, italic and icons | font, largest and smallest size, align, colour |
| Picture | the art or the frame | cover (cut to fill the box) or fill (stretched), and for cover its placing |
| Icons | a cost, as `{3}{ember}` | align |
| Stat bar | a number from 0 to 100 as a bar | label, colour |
| List | lines with up to three cells | font, colour |
| Shape | a plain area behind the others | fill |

- **Every field** also has a name, the column it takes (or a pattern such as `[power] · [guard]`), its box in
  millimetres, a turn, and "Show only if" for a field that appears only when a column has a value. More can be
  written into the file by hand, see [the layout file](#the-layout-file); the editor keeps what it does not know.
- **Placing** of a picture with cover is the part of it that every card starts with, as
  [three numbers](#place-a-picture-in-its-box). Empty means `50 45 100`, a little above the middle, where heads usually are. A
  card that has its own placing keeps it.
- **The list** has the field in front on top. The arrows, or dragging a line, bring a field forward or send it
  back; the dot hides it.
- **On the card,** drag a box to move it and its white corner to resize it. With "Snap 0.5 mm" on it lands on half
  millimetres. "Flat sketch" shows the panels of the frame as flat areas with their names, see [A frame that fits](#a-frame-that-fits).
- **Card size:** six standard sizes, your own, and a button that turns the card, see [below](#card-size-bleed-and-safe-edge).
- **Fonts:** five come with the pack, and you can add [your own](#your-own-fonts).
- **The draft** is drawn by your browser with the same fonts and rules as the finished card, in boxes 2 % narrower, so
  a text that fits here also fits there. Where the two differ, the finished card is right. It shows the card you have chosen in the ITL Card Deckbuilder behind it;
  without one a starter shows its sample cards. The two arrows step through them. A column the
  sample cards do not have shows its own name.

| Key | Does |
|---|---|
| Ctrl+Z, Ctrl+Y | undo and redo, 50 steps back, while the pointer is over the node |
| Arrow keys | move the chosen box by 0.5 mm, with Shift by 5 mm |
| Delete | removes the chosen field |
| Ctrl+D | duplicates it |

The arrow keys, Delete and Ctrl+D work while the pointer is over the card.

#### Card size, bleed and safe edge

- **Standard sizes:** Poker, Bridge, Tarot, Mini, Square and Jumbo.
- **Custom…** keeps the size the card has and lets you type another one, each side from 20 to 300 mm. Pick mm, inches or
  pixels as the unit; pixels are those of the DPI beside it, and a decimal comma works as well as a point. A size
  is taken as soon as what you type is one that is allowed, or when you leave the input. A red input means the card kept
  the size it had. The boxes are parts of the card, so every field keeps its place.
- **My sizes:** "Save as my size…" keeps a custom size under a name, and every layout can pick it from then on. "Remove
  from my sizes" takes it out of the list; the layouts that have it stay as they are. The list is the file
  `ComfyUI/user/default/itl/cards/sizes.json`.
- **DPI** is what the Composer uses for "as in the layout", **Corner** the radius of its round corners in mm. Under them
  you see how many pixels the card gets, without and with bleed.
- **Bleed** is the strip around the card that is printed and then cut off, so no white line shows when the cut is a little
  off. Print shops ask for 3 mm; the Composer adds it when its input `edge` is `with bleed`: the same card with its own
  edge mirrored outwards by the bleed. Nothing on the card moves.
- **Safe edge** is how far text should stay away from the cut. A text, text block, list or icons field that comes closer
  gets a yellow corner and a line in its settings; it is a hint and stops nothing. For a text turned by another angle
  than a quarter turn, its box before the turn is looked at.
- **Guides** shows the three lines on the card: red for the bleed, white for the cut, green for the safe edge.

#### Your own fonts

A layout has **font roles**: names such as `title` and `body` that stand for font files. The setting **Font** of a text, a text block or a list
picks a role, so one change of a role changes every field that uses it. **Fonts…** beside that setting shows the roles of the layout, each with its three
files and a sample word set in it:

- **regular** is the file the role is drawn with.
- **italic** draws the words in `*italic*`. Without one they are drawn upright, and the card says so.
- **bold** draws the words in `**bold**` and fields of a heavy weight. Most roles need none: a variable font, the kind with `[wght]` in its
  name at Google Fonts, is made bolder by itself. A font that has just one weight and no bold file
  is not drawn bold; for words in `**bold**` the card says so.
- Words that are bold and italic take the italic file and make it bolder. An italic file with just one weight stays as it is; the card
  says that too.

**+ Add a role** asks for a name. A name of digits only, such as `1`, is not taken: give it a letter, as in `cost 1`. The bin beside a role that no field uses removes it, except the last role of a layout.

**Add a font file…** brings in your own `.ttf` and `.otf` files, up to 10 MB each. They then stand under "My fonts" in every list, for all your layouts.
Web fonts (`.woff2`) and collections (`.ttc`) are not taken, and neither is a file with a percent sign in its name: rename that one. Your fonts are kept in
`ComfyUI/user/default/itl/cards/fonts/`. You can also put files there by hand: the next run finds them without a restart. The page sees a file that came or went
with that run or when you open **Fonts…**; a file you replaced by another of the same name it sees when you open **Fonts…**. If you use ComfyUI with several users, note that a run always reads the fonts of the user `default`.

**A layout names its fonts, it does not hold them.** When you open a layout whose fonts are not here, a line under the file bar names them,
with a button to add them. Until then a role without its regular file is drawn in EB Garamond, and a role without its italic or bold
file as if it had none, in the draft and in the finished cards. The report of a run says so once. As soon as the files are there, everything is
right again: at once when you add them here, and with the next run when you put them into the folder by hand.

A character that a font does not have is a box or a gap on the finished card, while the draft borrows it from another font. The card says so, in the
draft and in the report of a run, and names the character; the Deckbuilder marks the card. Of the pack's fonts only Inter has signs such as `♥` or `★`:
use an icon for them, or a font that has them. With a symbol font such as Wingdings the draft shows the font's own signs and the finished card
boxes: look at the finished card. A font that your browser reads and the run cannot is drawn in EB Garamond on the finished cards, and the report names it.

Give a font away with a layout only when its licence allows it. Fonts under the Open Font License, such as those from Google Fonts, may be
passed on; fonts that came with Windows may not.

#### Your layouts are files

**Save** and **Save as…** keep a layout as a JSON file in `ComfyUI/user/default/itl/cards/layouts/`; every
`.json` in that folder shows up in **Open ▾** under "My layouts", where the bin removes one. The starters cannot
be overwritten: Save makes a copy of your own. **Import** reads a file from anywhere, **Export** downloads one to
give away, and **{ } JSON** shows it as text. "● not saved" stands behind the name while the layout differs from
its file, and you are asked before such a layout would be replaced.

A workflow carries its own copy of the layout, so it also works where the file is missing.

### A frame that fits

A frame drawn by an image model looks best when its panels lie exactly where your layout puts the text. The Layout node
knows these places and gives them to the model in two ways. The card nodes draw no frame themselves: your own picture workflow does.

![The panels of a layout as a flat sketch, and the same panels as boxes in the Prompt Builder](assets/CardMaker-frame.jpg)

| Way | Output | For | How |
|---|---|---|---|
| Boxes | `frame_boxes` | Ideogram 4.6 | Put an [ITL Ideogram 4 Prompt Builder](#itl-ideogram-4-prompt-builder) into the workflow and press **Send boxes to the Prompt Builder** |
| Sketch | `sketch` | an edit model such as Qwen Image Edit | Wire `sketch` into its picture input and ask for a frame in your style that keeps every panel in its place |

**What each field is in the frame** you set in its settings, under **In the frame**:

| In the frame | Default for | In the sketch |
|---|---|---|
| a plate | text, text block, list, stat bar | light and flat: a calm panel that text will be set on |
| a window | a picture with cover | black: the place the art shows through |
| a badge | icons | light with a dark line: a small plain panel |
| not in the frame | a shape, and a picture with fill (the frame itself) | nothing, only the grey ground |

These settings are part of the layout, so after a change of them the next run makes the cards again.

- **What it looks like** is a line of words for that panel, such as "a parchment name plate". **The frame as a whole**, under the
  list of fields, is the sentence for all of it: "an ornate fantasy card frame, ember red and gold". Both go to the Prompt Builder
  with the boxes and are not in the sketch. Left empty, each has a plain default.
- **Send boxes to the Prompt Builder** gives it one box per panel, the description and the size of the sketch. The builder's
  background, style, lighting and colours stay as they are. It asks first when there are boxes or a description of your own. With
  several builders it takes the one that `frame_boxes` is wired to, else it asks which. A width, height or description that comes
  into the builder through a wire stays what the wire brings, and the Layout node says so.
- **The other way is a wire** from `frame_boxes` into the builder's `import_json`: a run then fills a builder that has no boxes yet, and
  with `import_mode` on `always` any builder. An import replaces everything in the builder, so on this way its background, style
  and lighting are emptied too. The wire does not bring the size: set the builder's `width` and `height` by hand to the size of
  the sketch (1120 x 1568 for a poker card; a Preview Image on `sketch` shows it), else the frame has other proportions than the
  card.
- **The sketch** has the proportions of the card, its longer side is 1568 px and both sides are multiples of 32. There is no text
  in it: the names you see with "Flat sketch" on are only in the editor.
- **A hidden field** (the dot in the list) is in neither. For a frame without the stats panel hide the stats, make the frame, and
  show them again. A field with "Show only if" is a panel like the others.

**Back into the deck** in three steps:

1. Save the finished frame as a picture into the folder you use for your frames.
2. In the ITL Card Deckbuilder read that folder again with **⟳**, see [Pictures from folders](#pictures-from-folders).
3. Choose the frame in the `frame` column of the cards.

### ITL Card Deckbuilder

Here you type the cards. Wire `layout` of the ITL Card Layout into it, and every column the layout reads gets its own
input: a text block a box with several lines, a column with a colour map a list of its values, everything else one
line. Wire `deck` into the ITL Card Composer.

- **Cards** shows one block per card, with room for long texts: a text box has five lines and grows to twelve.
  **Table** shows one line per card, for many cards.
- **The chosen card** has an amber border, and you see its draft in the node and as the sample card of the ITL Card Layout. A
  click anywhere in a card chooses it.
- **+ Add card** puts an empty card at the end. The two buttons on a card duplicate and remove it, and in "Cards" the grip
  ⠿ under its number drags it to another place. **Search** shows only the cards that hold your words in any text.
- **▶ Make this card** runs only the ITL Card Composer, for the chosen card: the quick look after a changed word. It does not
  change the Composer's own `make` and `card_number`: they keep showing what the next Run of ComfyUI does, which is the whole
  deck unless you set them otherwise.
- **The check line** over the list says what is still missing, see [below](#what-is-still-missing).
- **Another layout** never costs you a text. A column that the layout does not read stays in the deck, and a line under
  the list names it.
- **Delete and Backspace** never remove the node while you work in it: in a text they delete letters, and on a list of
  values they choose "(none)". To remove the node, click its title first, or use its menu.

[Buttons](#bold-italic-icons-and-costs) write bold, italic and icons into a text, and a cost is clicked together. A picture column is a picker, see
[Pictures from folders](#pictures-from-folders), and [Place](#place-a-picture-in-its-box) moves its picture in the box.

| Input | What it does |
|---|---|
| `layout` | From ITL Card Layout. Without it, the columns are the ones the cards have. |
| `json_in` (optional) | Cards as JSON from another node, taken when you press "Read from JSON". |

| Output | What it is |
|---|---|
| `deck` | The deck as JSON, for the ITL Card Composer. |
| `count` | The number of cards. |

#### What is still missing

A row of chips over the list says how far the deck is: whether a layout is wired, how many cards have no picture, an icon that
is not there, or a text that does not fit. A green chip is done. **A yellow chip that counts cards is a button:** it shows only those cards, and a
second click, or "Show all cards", shows all again.

- **Every card** has its own mark under its number: a green tick, or a yellow sign with the reason, `no picture`, `icon missing` or
  `text too long`. Anything else, a stat that is no number for example, stands there in its own words. In "Table" the sign stands
  alone; hold the pointer over it for the reason.
- **The line under the list** counts: "60 cards, 57 ready, 3 need a look. One run makes them all, about 2 minutes." The time is a
  guess until the first run, then it is what your last run of several cards took per card.
- **A yellow chip "2 fonts missing"** means that the layout names fonts that are not here; hold the pointer over it for their names, and see
  [Your own fonts](#your-own-fonts). It is said once, no card is marked for it.
- **While you type** the marks come from the draft, a moment after the last key. A change of the layout or of the picture folders
  checks all cards again; with thousands of cards that takes a while, and the chip says how far it is. The check rests while you type.
- **A picture wired into `art` or `frame`** of the ITL Card Composer counts as there, so the cards need none of their own in that column.
  The draft leaves its box empty and says so under the card, and the card's picture cell says "(through the wire)". With several
  Composers behind the deck, only a wire that all of them have counts. Whether a wire really brings a picture is known for sure only
  after a run, because a node further up may be muted. Until then the page takes a wire as bringing one, unless the node at its other
  end is muted or bypassed; it looks at that again at every change in the deck, and a run corrects it.
- **After a run** the finished cards have the last word, and the chip says "checked by the last run". The run's word counts as long as
  the card, the layout, the picture folders and these wires are as the run had them: change one of them, and the draft speaks again until
  the next run. A font file that is added or replaced through **Fonts…** does the same, and so
  does one that came into the folder or went from it by hand, once a run has found that. A run of an ITL Card Composer that has another layout than this node says nothing about the cards here.

#### Bold, italic, icons and costs

A card's text is written with marks. You do not have to know them: buttons and lists write them for you.

![The buttons over a text box, and the palette of a cost](assets/CardMaker-writing.jpg)

- **The buttons** stand over the texts in which the card reads marks: the text blocks and the lists of the layout. They come when the
  pointer or the cursor is in the card. A list takes bold, italic and icons only in the first part of a row, before the first `|`. A one-line
  field, such as a name, and a cost have no bold or italic.
- **B** and **I** are two switches, as in Word: B changes bold and leaves italic as it is, I changes italic and leaves bold as it is. So a
  word can be bold, italic, or both. **Ctrl+B** and **Ctrl+I** do the same as the buttons.
- With words marked, B makes all of them bold, or takes bold away when all of them have it. With nothing marked, it switches bold for what
  you type next: press it, type, and press it again where the bold words end. Inside italic words you so type words that are bold and italic.
  I does the same for italic. Enter ends the marks too, and in a list the `|`: no mark reaches over a line or into the next part of a row.
  Without any of these, a space in front of the closing stars keeps the card from reading them. Right behind bold words, B goes on with
  them. Backspace in a pair of stars that is still empty takes the pair.
- One thing the marks cannot say: bold words right behind italic ones, with no space between them. Then the text stays as it is and the
  node says so. Type the space first, and then press B.
- **The icons** beside them write an icon at the cursor, and so do the numbers **1**, **2**, **3** and **X**. They are the pictures of the deck's
  [icons folder](#pictures-from-folders) and the samples of the pack. With more than ten, **more** opens all of them with a search.
- **"…"** makes the line the cursor is in italic as a whole: flavour text, which the card sets apart with a short line. Words that
  are bold in it stay bold. In a list it is the first part of the row.
- **A cost** shows beside its name as small icons; an icon that does not exist is a red disc. They show what you typed, not what the layout
  adds: when it puts the braces around the column itself (`"takes": "{[cost]}"`), a name without braces shows no icon here, though the card
  has it. A click into the field opens a palette with every icon, the numbers 0 to 5 and X, and **⌫**, which takes the last one away.
- **Type `{`** in a text box or a cost, and a list of the names opens. It narrows as you type, also by a part of a name. Enter or Tab takes
  the marked one, the arrow keys mark another, a click takes that one, and Escape closes the list.
- In **Table** the buttons stand once above the table and act on the text box you clicked last.
- Ctrl+Z in the text box takes back what a button wrote, also when you pressed it while you were in another box: the box it writes into gets the
  cursor.

For those who type the marks:

| You type | You get |
|---|---|
| `**bold**` | bold words |
| `*italic*` | italic words; a whole line of them is flavour text |
| `***both***` | words that are bold and italic |
| `**Deal *3* damage**` | marks inside marked words add theirs: here the 3 is bold and italic |
| `{ember}` | the icon of that name |
| `{3}`, `{X}` | a number on a disc; any number works, `{12}` too |

Stars that are not meant as marks (`2*3`) can stand in the way of the buttons. Then the text stays as it is and the node says so, as it does for
a line of more than 4,000 characters. More about the marks is told [below](#how-text-is-written).

#### Pictures from folders

Above the cards stands one line for every picture column of the layout (**Art**, **Frames**, or the name of the column), and
one for the **Icons** when the layout or a text uses some. Each takes its pictures from a folder of yours.

- **Choose folder… > Pick a folder on this PC…** reads every `.png`, `.jpg`, `.jpeg` and `.webp` directly in the folder, not
  the ones in its subfolders, with `2.png` before `10.png`. For pictures made in ComfyUI, pick the folder your Save Image
  node writes to, for example `output/cards/art`. Another folder than before starts the list anew: the pictures of the old one
  are no longer listed, their copies stay on the disk, and a card whose picture the new folder does not have is marked.
- **Add single pictures…** adds pictures, or replaces the ones of the same name (upper and lower case do not count), and leaves
  the rest alone. A folder that is chosen for a column with nothing but single pictures joins them; they stay in the list.
- **The pictures are copied** into `ComfyUI/input/itl_cards/<deck>/<folder>/`. Both are cleaned forms of the names: other
  signs than plain letters, digits, `_` and `-` are replaced, and the folder's part starts with the column and ends in a
  short code, as in `art-pics-3f9a1c` for the folder `pics` of **Art**. Your folder is never changed, and the deck and a saved workflow
  keep working when it moves. "Save as…" under another name keeps using the same copies.
- **⟳** brings in what is new or changed in the folder; the line under the file bar says how much that was. A picture that
  is gone from the folder stays in the deck and on its cards. Chrome, Edge and the ComfyUI desktop app remember the folder
  and may ask once whether they may read it again; Firefox opens the folder dialog each time. When the dialog opens, the same
  rule holds as for "Choose folder…": another folder starts the list anew.
- **A deck opened on another PC** has the list of its pictures, but not the copies, and a line under the folder says so. ⟳ or
  "Choose folder…" with the same folder makes the missing copies again. A picture that is in neither the folder nor ComfyUI's
  input folder any more is then named under the folder, and marked on its cards, which keep its name.
- **Stay on the workflow until the copying is done.** After a change of the workflow tab or an undo during it, the copies are
  there but the deck does not list them; ⟳ lists them.
- **On a card,** the cell shows the picture and its name; a click opens the pictures of the folder with a search. The card
  keeps the file name without its ending, and upper and lower case do not count. A name that is not in the folder stays and
  is marked. Of `a.png` and `A.jpg` the first in order is used, and the line of the folder says that a name occurs twice.
- **Match pictures to cards by name** gives every card that has no picture yet the one that is named like its `id`, its `name`
  or its `title` (a card with neither name nor title: like the first text of the layout). A picture named exactly like one of
  them is taken first; then one whose name holds them as whole words, the more of them the better and with the fewest other
  words, as `001_cinderwing-drake.png` holds the id `001` and the name "Cinderwing Drake", and Save Image's
  `goblin_00001_.png` the name "Goblin". A picture that is another card's exact name is left to that card. Cards of one name
  take turns among numbered pictures (`forest-1.png`, `forest-2.png`). A picture that is set already is never changed.
- **An icon** is a file of the icons folder: `{ember}` is `ember.png`. An icon that is not there is a red mark in the draft.
- Without a folder, and for names it does not have, the sample pictures and icons of the pack are used.

A folder can have up to 2,000 pictures. ComfyUI takes files of up to 100 MB unless it was started with another
`--max-upload-size`. A picture that cannot be copied is named, and the others are taken. A file with two dots in a row in its
name (`wait..what.png`) is left out, because ComfyUI does not show it.

#### Place a picture in its box

A picture rarely has the shape of its box: a 16:9 picture in a 4:3 box loses its left and right end. **✥ Place**, under the
picture of a card and first among its small buttons, lets you choose the part that stays.

![Place a picture in its box](assets/CardMaker-place.jpg)

- **Drag** the picture. A picture wider than the box moves sideways, a taller one up and down; it never leaves a part of the
  box empty. **Zoom** with the slider or the mouse wheel over the picture, from 100 % (it just fills the box) to 300 %, and it
  moves both ways. The arrow keys move it by 1 %, with Shift by 10 %.
- The draft of the card follows, and the finished card shows the same part. The picture file is never changed.
- **Reset** puts the card back to the placing of the layout. **Same for all cards** gives every card of the deck this one, after
  a question.
- A card keeps its placing when you choose another picture for it. **Reset** takes it back.
- A layout with several picture columns has a tab for each. A picture that the layout stretches over its box, such as the frame,
  has no placing.
- The page must be able to show the picture: with art that only comes through a wire into the ITL Card Composer there is nothing
  to drag. The numbers count for such art too.

**In a sheet** you can write the numbers yourself. The placing of `art` is in the column `art_place`, as `across down zoom` in
percent:

| Value | Means |
|---|---|
| `50 45 100` | the middle, a little above it: what a card without a value gets, unless the layout has a placing of its own |
| `0 50 100` | the left end of a wide picture; `100` is its right end |
| `50 0 100` | the top of a tall picture; `100` is its bottom |
| `50 35 150` | half as large again; across and down say which part is seen |

The zoom may be left out, and commas or semicolons may stand between the numbers. Numbers out of range are brought into it: across
and down from 0 to 100, zoom from 100 to 300. A value that cannot be read counts as empty, and the draft and the report say so.
The node does not list the column and its search does not look at placings, but the deck file has the column, and so has a sheet
as soon as one card has a placing. A column that the layout itself reads under the name `<column>_place` is not used for placings:
it stays a text or a picture of the card like any other, and the picture of `<column>` then has no **✥ Place**.

#### Your decks are files

The bar on top works like the one of the layout. **Save** and **Save as…** keep a deck as a JSON file in
`ComfyUI/user/default/itl/cards/decks/`, **Open ▾** lists the six sample decks (one of them is the single card of the card back)
and your own, and a workflow carries its own copy of the deck. A deck file is a list of cards with a name, and every value in it is a text:

```json
{
  "format": "itl-card-deck",
  "version": 1,
  "name": "my-duel",
  "layout": "creature-duel",
  "cards": [
    {"id": "001", "name": "Ash Hatchling", "cost": "{1}{ember}", "power": "2", "guard": "1"}
  ]
}
```

`layout` is the layout the deck was made with. It is only a hint: with another layout wired in the node says so, and the
deck works all the same. A button behind that line makes the wired layout the deck's own, and when you save the wired layout
under a new name, the deck takes the new name by itself. A deck with folders also has `pictures`: for every picture column,
and for `icons`, the folder's name, the place of the copies and the list of the files. The pictures themselves are not in the
file: for another PC, copy `ComfyUI/input/itl_cards/` along with it, or take your folder along and choose it there.

- **Import ▾** reads a deck file, a plain list of cards as JSON, or a sheet as CSV. It takes the place of the cards that are
  there, after a question. A sheet and a plain list hold no folders for the pictures, so the ones of the open deck are kept,
  also with "Read from JSON". A deck file that has folders brings its own.
- **A CSV sheet** has the names of the columns in its first line and one card in every other line. The separator can be a
  comma, a semicolon or a tab; the node finds out by itself. In Excel, save as "CSV UTF-8", or letters such as ü are lost.
  A text that stands in no column with a name is refused with its row, so nothing is lost without a word.
- **Export ▾** writes the deck as JSON, or as CSV for a spreadsheet, with all columns, also the ones the layout does not read.
  A column without a name is left out of a sheet, and the node says so.
- **Read from JSON** appears when something is wired into `json_in`: a text node, or a language model that you asked to write
  cards as a JSON list. When the text is only made in a run, run the workflow once and then press the button.
- A deck can have up to 5,000 cards with 200 columns each.

#### CSV and Excel

**Export ▾** has two entries for a sheet, and the one that fits your browser's language comes first:

- **Deck as CSV, semicolons** for an Excel where numbers are written `1,5` (German, French, Spanish ...).
- **Deck as CSV, commas** for an Excel where numbers are written `1.5`, and for Google Sheets.

With the wrong one, Excel puts every line into one column. Import reads both.

**A double-click on the file lets Excel change your texts.** `001` becomes `1`, `1/2` and `3-4` become dates, a text that
starts with `=`, `+` or `-` is taken for a formula, and long numbers lose digits. The node cannot bring back what Excel
changed. This way is meant to keep every text as you typed it:

1. In an empty Excel sheet, choose Data > From Text/CSV and pick the file.
2. In the window that shows the sheet, set "Data Type Detection" to "Do not detect data types". Excel then takes every
   column as text.
3. When the top line shows your column names, press "Load". When it says Column1, Column2 ..., press "Transform Data" and
   then "Use First Row as Headers". If a step called "Changed Type" appears in the list of steps after that, remove it: it
   would turn `001` into `1` again. Then press "Close & Load".
4. When you are done, save as "CSV UTF-8", and read that file with **Import ▾**.

These steps follow Microsoft's description of the Text/CSV import; they were not tried in every Excel. Look at one card
with a text like `001` before you rely on them.

### ITL Card Composer

It makes finished cards from two things: a **layout** (where everything sits on the card) and a **deck**
(what each card says). Pick a starter layout and press Run, and you see its sample cards; type your own
card into `deck`, run again, and you see that card in place of the sample cards. Cards are made by a run and by nothing else; the
node shows them when they are done, and saves each one [under its own name](#saving-the-cards).

Under the pictures (in ComfyUI's new node design: over them) stands the report of the last run: a green line for every finished card
with its file, a yellow one with what is wrong with it. A click on a line chooses that card in the ITL Card Deckbuilder wired into `deck`.

| Starter | Size | For | Its sample deck |
|---|---|---|---|
| `creature-duel` | Poker, 63.5 x 88.9 mm | a duel with creatures, costs and rules | `latent-realms` |
| `oracle-deck` | Tarot, 70 x 120 mm | one picture from edge to edge with a title and its meaning | `oracle-of-dawn` |
| `stat-battle` | Poker, 63.5 x 88.9 mm | comparing stats, drawn as bars | `beast-battle` |
| `party-quiz` | Poker turned, 88.9 x 63.5 mm | a question, and the answer upside down | `pub-quiz` |
| `monster-battle` | Poker, 63.5 x 88.9 mm | monsters with a life total and a list of attacks | `wild-drakes` |
| `card-back` | Poker, 63.5 x 88.9 mm | the back of the cards: two gold borders and one line, the column `game` | `card-back` |

A starter and its sample deck belong together: the deck has the columns the layout reads. Open both, the layout in the ITL Card Layout and
the deck in the ITL Card Deckbuilder, to see a game of that kind.

The name of the sample game stands on the cards. On the fronts it is part of a small line at the foot, `[id] · Latent Realms · art: AI`
in `creature-duel`: choose that field in the ITL Card Layout and change **Takes**. On the back it is the column `game`: type
`{"game": "MY DUEL"}` into `deck` of the Composer that makes the back.

#### Inputs and outputs

| Input | What it does |
|---|---|
| `starter` | One of the six starter layouts, five for fronts and `card-back` for a back. Used while nothing is wired into `layout`. |
| `layout` (optional) | A layout from the ITL Card Layout node, or any layout as JSON text. Wins over `starter`. |
| `deck` | From the ITL Card Deckbuilder, or typed as JSON: one card, a list of cards, or a deck file. Empty: the sample deck of the starter. |
| `art` (optional) | A picture for the column `art`. One picture goes to every card, a batch of as many pictures as cards goes card by card. |
| `frame` (optional) | The same for the column `frame`. |
| `dpi` | `as in the layout`, `150`, `300` or `600`. |
| `corners` | `square`, or `round, see-through` with the corner radius of the layout. |
| `edge` | `cut size`, or `with bleed`: the same card with its own edge mirrored outwards by the bleed of the layout on every side, so the picture is bigger and nothing on the card moves. Needs `square` corners, because such a card is cut later. |
| `make` | `all cards`, or `only the chosen card`. "Make this card" on the ITL Card Deckbuilder makes one card and leaves this as it is. |
| `card_number` | Which card that is, counted from 1. |
| `save_to` | The folder the cards are saved to, inside ComfyUI's `output` folder. `[deck]` is the name of the deck. Empty: nothing is saved. |
| `file_name` | The name of each card's file, with columns of the deck in square brackets: `[id]_[name]`. Without `.png`: it is added. |

| Output | What it is |
|---|---|
| `cards` | The cards that were made, as one image batch. |
| `mask` | The card shape: white is card, black is a cut corner. All white for `square`. |
| `report` | One line per card: a tick and its name, or what is wrong with it (a missing picture or icon, a text that is too long). The card is made anyway. At the end, where the cards were saved. |
| `filenames` | The file names of the made cards, one per line, in the order of the deck. |

#### Saving the cards

A run writes every card as a PNG into `output/cards/<name of the deck>`, for example
`output/cards/latent-realms/001_cinderwing-drake.png`.

- **A file of the same name is overwritten.** That is the point: a card made again takes the place of its old picture. Other files in
  the folder are left alone, also those of cards that you have removed from the deck or given another name.
- **The name** comes from `file_name`: a column in square brackets becomes the card's text in lower case, with hyphens for everything
  that is no letter and no digit. A card without a text there is called `card-001` after its number. Two cards with one name: the
  second gets `-2`, and the report says so.
- **"Make this card"** writes only that card, under the name it has in the whole deck.
- With `corners` set to `round, see-through` the PNG has see-through corners. With `edge` set to `with bleed` the name ends in
  `_bleed`, so both kinds can lie in one folder.
- Nothing but the picture is in the file, no workflow: a card goes to a print shop or to other people.
- ComfyUI does not make a run again in which nothing has changed. If you delete files in the folder, change something, `dpi` for
  example, or empty `save_to` for one run, to get them back.

A card is a list of columns and texts. Which columns there are is up to the layout; this one fits
`creature-duel`:

```json
{"id": "101", "frame": "frame-ember", "art": "cinderwing-drake", "name": "Ash Hatchling",
 "cost": "{1}{ember}", "type": "Beast · Drake", "power": "2", "guard": "1",
 "rules": "**Swift.** When it lands, pay {ember} to draw a card.\n*Small teeth, large plans.*"}
```

`art` and `frame` name a picture without its ending. A wired picture comes first, then the deck's folders (see
[Pictures from folders](#pictures-from-folders)), then the pictures that come with the pack, in `web/cards/samples/`. A
picture that is missing or cannot be read leaves its box empty and is named in the report. When you replace a file in
`ComfyUI/input/itl_cards/` by hand, the next run makes the cards again.

#### How text is written

| You type | You get |
|---|---|
| `**Swift.**` | bold |
| `*Its light shows only what is already gone.*` | italic; a paragraph that is italic as a whole is flavour text and gets a short line above it |
| `***Swift***` | bold and italic |
| `**Deal *3* damage**`, `*The **old** sky*` | marks inside marked words add theirs: the 3 and "old" are bold and italic |
| `{ember}` | the icon of that name: a file of the deck's icons folder, or one of the pack (`dawn`, `dusk`, `ember`, `grove`, `tide`) |
| `{3}`, `{X}` | a number on a disc, for costs |
| `\n` in JSON | a new paragraph |

A star only marks words when it stands right next to them: `2 * 3` stays as you typed it, `2*3*4` would set
the 3 in italics. The same holds inside words that are bold and italic: `***Gain 5 * X.***` keeps its star. A line that is italic as a whole stays flavour text when some of its words are bold as well. Bold and
italic words are set in the italic font file of the layout, at the weight of bold. What a font needs for this is in
[Your own fonts](#your-own-fonts).

A text that is too long gets smaller until it fits its box. When it does not fit at the smallest size the
layout allows, it is cut there and the report says so. A line breaks only at a space, so `**Swift**.` and
`{ember}{ember}:` stay together. A tab, as it comes with text copied out of a spreadsheet, is a blank.

#### The layout file

A layout is one JSON file; the starters are in `web/cards/layouts/` and are good examples to copy.

```json
{
  "format": "itl-card-layout",
  "version": 1,
  "name": "My layout",
  "size": {"width_mm": 63.5, "height_mm": 88.9, "dpi": 300, "corner_mm": 3},
  "background": "#3a3a3a",
  "fonts": {"title": {"regular": "Cinzel[wght].ttf"},
            "body": {"regular": "EBGaramond[wght].ttf", "italic": "EBGaramond-Italic[wght].ttf"}},
  "fields": [
    {"kind": "picture", "takes": "art", "box": [0.085, 0.125, 0.83, 0.43], "line": "#1a120a"},
    {"kind": "text", "takes": "name", "box": [0.085, 0.05, 0.56, 0.06], "font": "title", "weight": 700, "color": "#f6efe0"},
    {"kind": "textblock", "takes": "rules", "box": [0.085, 0.633, 0.83, 0.235], "font": "body", "color": "#f6efe0"},
    {"kind": "text", "takes": "[power] · [guard]", "box": [0.7, 0.88, 0.215, 0.068], "font": "title", "color": "#f6efe0", "showIf": "power"}
  ]
}
```

- `box` is x, y, width and height as parts of the card, 0 to 1. The first field is at the back.
- `size` needs `width_mm` and `height_mm`. `dpi` (300), `corner_mm`, `bleed_mm` and `safe_mm` (3 each) may be left out.
- `takes` is a column of the deck (`name`), or a pattern with columns in brackets (`[power] · [guard]`).
- Every field may have `name`, `rotate` (degrees), `showIf` (drawn only when that column has a value) and `hide`.
- For [a frame that fits](#a-frame-that-fits) a field may have `frame` (`plate`, `window`, `badge` or `none`) and `frameWords`, and the
  layout itself `frameWords` for the whole frame; at most 300 characters each.
- `max`, `min`, `lineW` and `borderW` are pixels at 300 dpi and grow with the DPI.
- `fonts` names the files of the roles the fields use. These come with the pack: `Cinzel[wght].ttf`,
  `EBGaramond[wght].ttf`, `EBGaramond-Italic[wght].ttf`, `BebasNeue-Regular.ttf`, `Inter[opsz,wght].ttf`. A role has a `regular`
  file and can have an `italic` and a `bold` one. A role's name has a character that is no digit: `1` is refused, `cost 1` is read. [Your own fonts](#your-own-fonts) go by their file names too, without a folder.

| Kind | Shows | Its own keys |
|---|---|---|
| `text` | one line | `font`, `weight`, `italic`, `align`, `color` or `colorBy`, `scale` (first size as a part of the box height, 0.62) |
| `textblock` | many lines, with bold, italic and icons | `font`, `weight`, `align`, `color`, `max` (30), `min` (14) |
| `picture` | a picture | `fit`: `cover` (cut to fill the box) or `fill` (stretched, for a frame); `place` (`"50 45 100"`: across, down and zoom in percent, for `cover`); `line`, `lineW` |
| `icons` | a row of `{name}` and `{3}` | `align` |
| `statbar` | a number from 0 to 100 as a bar | `label`, `color` or `colorBy` |
| `list` | lines of `cell \| cell \| cell` | `cols` (three widths as parts), `font`, `color` |
| `shape` | a plain or rounded area | `fill` or `fillBy`, `border`, `borderW`, `radius` (percent of the card width) |

`colorBy` and `fillBy` pick a colour by a column: `{"col": "team", "map": {"Fire": "#9b2c1f", "Sea": "#1c3f6e"}}`.
A fill is a colour or `linear-gradient(160deg, #f3b26a, #a8341c 80%)`.

### ITL Card Print Sheet

It puts finished cards on pages for your printer, with cut marks and backs, and saves them as a PDF or as pictures. It needs nothing
after it: a run writes the files. Which wires go into it is drawn in [How the nodes are wired](#how-the-nodes-are-wired).

![The print sheet with its sketch, and a page it made](assets/CardMaker-print.jpg)

`layout` is needed because a picture has only pixels: the layout says how large a card is in millimetres. The node shows a sketch of
every page, with the cards as numbered boxes, and what a run will write. Where it cannot know how many cards a run makes, the boxes are empty and
it says why. "Make the print sheet" runs only this node and what it needs; ComfyUI's
own Run makes it together with the rest of the workflow. Afterwards the node lists the files, and a click opens one.

**Print at 100 %.** Printer dialogs like to choose "fit to page"; the cards then come out too small. At 100 % a poker card measures
63.5 x 88.9 mm.

| Input | What it does |
|---|---|
| `cards` | The cards from the Composer, at cut size or with bleed. |
| `layout` | The same layout the Composer has. |
| `deck` (optional) | From the Deckbuilder. Gives the copies and the names of single cards. |
| `back` (optional) | One picture for the back of all cards: from Load Image, or from a second Composer with a layout for the back, such as the starter `card-back`. It is scaled to cover the card and cut around its middle. |
| `paper` | `A4, 210 x 297 mm`, `US Letter, 8.5 x 11 in`, `A3, 297 x 420 mm`, or `Custom` with `paper_width_mm` and `paper_height_mm`. The page is turned when it holds more cards that way. |
| `margin_mm` | The edge your printer cannot print. |
| `gap_mm` | The space between two cards; `0` puts them edge to edge. Cards with bleed need twice the bleed, so a smaller gap is raised to that. |
| `cut_marks` | See below. `mark_width_mm` and `mark_colour` hold for all of them, `mark_length_mm` for the first two. |
| `backs` | `no back pages`, as it starts, or `a back page after each page`. A picture in `back` alone makes no back page, and the node says so. |
| `save_pdf`, `save_pages`, `save_cards` | What is saved, in any mix. |
| `file_name` | Folder and name of the files inside ComfyUI's `output` folder. `[deck]` is the name of the deck. |
| `card_file_name` | The name of a single card, as `file_name` of the Composer. Used with `save_cards`. |

The output `pages` has the pages as pictures, for whoever wants to do more with them. Nothing has to be wired to it. When the pages
together are too large for the memory, it holds only the first; the files are complete all the same.

**Cut marks.** No mark is ever drawn on a card.

| Kind | For |
|---|---|
| `short marks at the page edge` | Scissors or a cutter: a short line outside the cards for every cut. They end where the printer cannot print any more; when there is little room they come out shorter, and the node says so when one is under a millimetre or left out. A wide mark is centred on its cut, so up to half of its width can lie in the edge the printer cannot print. |
| `a cross at every card corner` | Cutting card by card. |
| `lines across the page` | A ruler and a knife: thin lines from edge to edge, seen in the gaps and the margins. |
| `none` | |

**Backs.** With `backs` on `a back page after each page`, every page of cards is followed by a page with the backs, mirrored left to right, so that front and back meet. Print on both
sides and turn the paper over its **long** side when the page stands upright, and over its **short** side when it lies across; the node
says which one it is. A home printer can be off by a millimetre between front and back. Make the cards `with bleed` in the
Composer, and that does not show. When a second Composer makes the back, set its `edge` to `with bleed` as well: a back at cut size is
enlarged to cover the bleed, and its border then lies close to the cut.

**What is saved,** by default into `output/cards/<name of the deck>`:

- `save_pdf`: `print.pdf`, every page in its true size.
- `save_pages`: `print-01.png`, `print-02.png` and so on, at the DPI of the cards.
- `save_cards`: the folder `print-cards` with every card as its own picture, each once, and `back.png` once when a back is wired. That
  is what a print shop or a game simulator asks for. For a print shop, make the cards `with bleed`.

Files of the same name are overwritten, other files in the folders are left alone. A PDF that is open in another program may not let itself be
overwritten; the run then stops and says so. In the PDF every page is a JPEG picture of high quality (92), so a page of A4 at 300 dpi
takes about 1 to 4 MB; the pictures per page and per card are PNG files without any loss. A run that is stopped leaves a PDF with the
pages made so far.

**Copies.** Give the deck a column `copies` (the Deckbuilder takes it in with a sheet or a JSON file) and wire `deck`: a card with `3` is
on the pages three times, one with `0` not at all, and an empty cell is one. Copies multiply cards on pages, not files.

### Files and folders

What you make is in three places, all inside the ComfyUI folder. Layouts, decks and sizes are small text files, and your fonts lie beside them:

```
ComfyUI/user/default/itl/cards/
├── layouts/       your layouts, one .json each
├── decks/         your decks, one .json each
├── fonts/         your own font files, .ttf and .otf
└── sizes.json     the card sizes under "My sizes"
```

The pictures from your folders are copied, so that a deck keeps working when a folder of yours moves:

```
ComfyUI/input/itl_cards/
└── <deck>/
    ├── art-<folder>-<code>/       the copies of one art folder
    ├── frame-<folder>-<code>/
    └── icons-<folder>-<code>/
```

The finished cards and the print sheet go to `ComfyUI/output/cards/<name of the deck>/`.

**Save** keeps a layout or a deck in the first of these places, for this ComfyUI. **Export** writes the same file to your downloads, to
give it away or to take it to another PC, and **Import** reads such a file from anywhere. A deck file names its pictures but does not hold
them, see [Your decks are files](#your-decks-are-files). A workflow carries its own copy of the layout and the deck, so it opens without
any of these files; only your pictures and your own fonts are not in it.

### Why the text is not drawn by AI

In a test, an image model that is good at text spelled plain words right. But it wrote costs as words, drew garbled icons in the middle of
a text, and changed the frame from one seed to the next. And a typo meant a whole new card; here you change the word and keep the picture.

### Rights

The rules of a game are free to use; the look, the symbols and the names of a published game are not.

## Credits & License

Licensed under **GPL-3.0** — see [LICENSE](LICENSE).

Only the **Ideogram 4 Prompt Builder** node, its canvas editor and the **MOSS-Image Prompt Builder** built on
that same editor are derived from [**ComfyUI-KJNodes**](https://github.com/kijai/ComfyUI-KJNodes) by
**Kijai** (GPL-3.0). Huge thanks to Kijai for that original work — the derived files retain their attribution.

Everything else in this pack — the **Ideogram 4** and **MOSS-Image Style Wizards**, the **Resolution Selector**, the
**Prompt Batch** node, the **Save Metadata (Civitai)** nodes, the **Multi Loaders** and the
**Card Maker** — is original development by
**Into The Latent**.

The **Card Maker** ships the fonts **Cinzel**, **EB Garamond**, **Bebas Neue** and **Inter**, each under the SIL Open
Font License; the licence texts are beside them in [web/cards/fonts/](web/cards/fonts/).

Because the pack includes Kijai's GPL-3.0 code, the whole pack is released under **GPL-3.0** as well.
