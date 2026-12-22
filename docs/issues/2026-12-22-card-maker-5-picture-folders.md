# Pictures from folders: art, frames, icons

Issue 5 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 4.

## Problem
After issue 4 a card's art is a name typed into a text box, and the picture behind it must be wired in by hand or be
one of the samples. A deck of 60 cards has 60 pieces of art, a handful of frames and a set of icons. The owner,
2026-12-22: the deck needs "to pick a folder to choose the art from".

## What to build

### The "Pictures" part of ITL Card Deckbuilder
Between the file bar and the list, as in mock-up 3. One line for every picture column of the layout (`art`, `frame`,
or whatever the layout calls them), and one line "Icons" when the layout has an icons field or a card text holds an
icon like `{ember}`. A layout without pictures and icons shows one sentence instead.

```
Art     📁 art      60 pictures   [thumbnails]   Choose folder…  ⟳
Frames  📁 frames    7 pictures   [thumbnails]   Choose folder…  ⟳
Icons   📁 icons     5 pictures   [thumbnails]   Choose folder…  ⟳
[ Match pictures to cards by name ]
```

### Choose folder…
A small panel with two buttons and three sentences of explanation:
- **"Pick a folder on this PC…"** opens the folder dialog of the system. Every `.png`, `.jpg`, `.jpeg` and `.webp`
  directly in the folder is read, in natural name order (`2.png` before `10.png`). Subfolders are left out.
- **"Add single pictures…"** adds or replaces pictures by name without touching the rest.
- The text says where the copies go, and that for pictures made in ComfyUI you pick the folder your Save Image node
  writes to (for example `output/cards/art`).

**The pictures are copied.** Each one is uploaded once into `ComfyUI/input/itl_cards/<deck name>/<folder name>/`
through `/upload/image`, as ITL Image Batch does. So the deck file and a saved workflow keep working when the folder
on the PC moves, and the node never reads a path on the disk. The reason a live link was ruled out is in the milestone.

### ⟳ Read again
Brings in what changed in the folder: new pictures are added, changed ones (another size or another date) are uploaded
again over the old copy, unchanged ones are skipped. The status line says "3 new, 1 changed, 56 unchanged".
- In Chrome, Edge and the ComfyUI desktop app the folder is remembered (`showDirectoryPicker`, the handle kept in the
  browser's IndexedDB per deck and line), so ⟳ needs no dialog. The browser may ask once per session whether it may
  read the folder again.
- In browsers without that (Firefox), ⟳ opens the folder dialog again. The picker falls back to
  `<input type="file" webkitdirectory>`, as "Add Folder" in ITL Image Batch.
- A picture that is gone from the folder stays in the list and on its cards. Nothing is deleted by a re-read.

### What the deck file remembers
```json
"pictures": {
  "art":   {"folder": "art",    "subfolder": "itl_cards/latent-realms/art",
            "files": [{"name": "cinderwing-drake.png", "size": 1048576, "modified": 1766400000}]},
  "frame": {"folder": "frames", "subfolder": "itl_cards/latent-realms/frames", "files": []},
  "icons": {"folder": "icons",  "subfolder": "itl_cards/latent-realms/icons",  "files": []}
}
```
- The keys are the layout's picture columns, plus `icons`.
- The list of files is kept in the deck because ComfyUI cannot list a subfolder of `input` for the browser.
- "Save as" under a new deck name keeps `subfolder` as it is: the pictures are not copied a second time.

### A card's picture
- The value in the card is the file name without its ending: `cinderwing-drake`. Matching ignores upper and lower
  case and the ending. Of two files with the same name and different endings, the first in name order counts, and a
  line says so.
- **The cell** of a picture column becomes a picker: the current picture small, and a list with thumbnails and a
  search box. "(no picture)" is the first entry.
- **The card's thumbnail** stands at the start of its line: 64 px in cards view, 30 px in table view. For a layout
  with several picture columns it is the first one that is not stretched to the whole card (not the frame).
- A name that is not in the folder stays in the cell and is marked: "not in the art folder".

### Match pictures to cards by name
One button. For every card with an empty picture cell: take the picture whose file name equals, or holds, the card's
`id` or its name (the first text column), both brought to lower case with hyphens. The status line says "42 cards got a
picture by name, 3 still without". A filled cell is never changed.

This is the link to the picture workflow: when that workflow saves each piece of art under the card's id or name
(for example `001_cinderwing-drake.png`), one click sets all of them.

### Icons
`{ember}` in a text is the file `ember.*` of the icons folder. The draft marks an unknown icon in red; the report
names it. Numbers and `X` in braces stay number discs drawn by code.

### The Composer
- Reads a card's pictures from the deck's `pictures`: `input/<subfolder>/<file>`. The path is checked to stay inside
  `input`, as `nodes/multi_image_loader.py` checks its files.
- Order of lookup: a wired `art` or `frame`, then the deck's folders, then the pack's samples.
- A picture that is missing leaves its box empty (the layout's background shows) and makes a line in the report. The
  run goes on.
- `fingerprint_inputs` takes in the size and date of the files used, so a picture replaced on disk is not served from
  the cache.

## Tests to add
`tests/test_card_core.py`:
- Natural name order; the endings that count; subfolders left out (the function gets relative paths).
- Read again as a pure function: the remembered list and the folder's files in, the lists of new, changed and
  unchanged out.
- A card's value finds its file without the ending and in another case; two files with one name.
- Match by name: by `id`, by name, a card that has a picture already (unchanged), a card with no match.
- The path check: a `subfolder` with `..` is refused.

`tests/js/card_core.check.mjs`: order, read again and match by name, since they run in the browser.

## Check in the browser (BenQ)
1. Choose a folder with 6 pictures for Art: thumbnails in the line, pickers in the cells.
2. "Match pictures to cards by name" with file names that hold the cards' names.
3. Add a picture to the folder on disk and change another one, ⟳: "1 new, 1 changed, 4 unchanged", and the changed
   one shows in the draft and in the next run.
4. Choose the icons folder, write `{ember}` and `{nothing}` in a text: one icon, one red mark.
5. Run with `all cards`: every card has its own art.
6. Save the workflow, restart ComfyUI, load it, run: the pictures are there although the folder was renamed on disk.
7. The same in Firefox: ⟳ opens the folder dialog.

## README
In "ITL Card Deckbuilder": the Pictures part, where the copies go, ⟳, file names and match by name, icons by file name.

## Out of scope
Moving and zooming a picture inside its box: that is issue 11, built right after this one.
A live link to a folder. Subfolders. Pictures from the web. Making the missing art from the deck (a list of prompts
for the cards without a picture): a good next step, its own issue after this milestone.
