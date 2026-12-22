# Pictures From Folders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Deckbuilder the user picks a folder each for art, frames and icons; the pictures are copied into ComfyUI's input folder, shown as thumbnails and pickers, matched to cards by name, and used by the Composer.

**Architecture:** The browser reads the picked folder (File System Access API, with a file-input fallback) and uploads each picture once through `/upload/image` into `input/itl_cards/<deck>/<folder>/`. The deck file remembers each folder's files, because ComfyUI cannot list a subfolder of `input` for the page. Order, matching and "what changed" are pure functions with twins. The Composer resolves a card's picture name to a path inside `input`.

**Tech Stack:** Python, Pillow, ES modules, File System Access API, IndexedDB, ComfyUI's `/upload/image` and `/view`.

**Spec:** `docs/issues/2026-12-22-card-maker-5-picture-folders.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-picture-folders`, cut from the milestone branch `feature/card-maker`. **Needs:** plan 04 merged.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- **A picked folder is copied, not linked** (milestone, "Decisions"). No server route, and the node never reads a path outside `input`.
- Picture files: `.png`, `.jpg`, `.jpeg`, `.webp`, any case, directly in the folder; subfolders are left out; natural name order (`2.png` before `10.png`).
- Uploads go to the subfolder `itl_cards/<deck name>/<folder name>` of `input`, with `overwrite` set, one after the other (as `uploadPicture` in `web/js/image_batch.js`).
- A card's picture value is the file name without its ending; matching ignores case and ending.
- A re-read never deletes anything.
- Texts exactly as in the issue and mock-up 3: `Choose folder…`, `Pick a folder on this PC…`, `Add single pictures…`, `Match pictures to cards by name`.

## Review Focus

1. A folder with 300 pictures, or a picture of 40 MB: the uploads run one after the other with a count in the status line ("Uploading 41 of 300…"), a failed one is named and the rest go on. Task 3, on screen.
2. File names with spaces, umlauts, `#`, `%`, `&`, a quote: uploaded, shown and found again; ComfyUI may rename a file on upload, and the name it gives back is the one that is kept. Tasks 1 and 3.
3. A deck saved under a new name, a folder renamed on disk, a browser without the folder API (Firefox), and a page reloaded so the folder handle needs permission again: the pictures stay; ⟳ asks for the folder again when it must. Task 3.
4. A deck whose `pictures` part names a `subfolder` with `..` or an absolute path (a file from somewhere else): refused with a sentence, nothing outside `input` is read. Tasks 1 and 2.
5. Two files that differ only in ending or case (`a.png`, `A.jpg`), and a card that names a picture that is no longer in the list: the first in name order is used and a line says so; the card keeps its value and is marked. Tasks 1 and 4.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | Order, the picture list, re-read, finding and matching, the safe path (modify) |
| `nodes/card_draw.py` | `Pictures` reads the deck's folders (modify) |
| `nodes/card_nodes.py` | The Composer uses the deck's `pictures`; the fingerprint knows the files (modify) |
| `web/js/card_deckbuilder.js` | The Pictures part, pickers, thumbnails, match by name (modify) |
| `web/js/card_pictures.js` | Picking a folder, uploading, remembering the folder handle (new) |
| `web/js/card_draw.js` | Nothing; the Deckbuilder hands it a `pictures` object for the deck (no change) |
| `tests/*` | Tests (modify) |
| `README.md` | The Pictures part in "ITL Card Deckbuilder" (modify) |

---

### Task 1: Order, finding, matching, re-reading, the safe path

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces (Python; twins in camelCase): `PICTURE_EXTS`, `natural_key`, `folder_pictures`, `reread`, `find_picture`, `match_by_name`, `picture_sources(layout, cards) -> list[str]`, `stem(name) -> str`, and Python only `safe_subpath`.
- A file entry is `{"name": str, "size": int, "modified": int}`. The deck's part: `deck["pictures"][<column or "icons">] = {"folder": str, "subfolder": str, "files": [entry]}`.

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_core.py`)

```python
def F(name, size=10, modified=1):
    return {"name": name, "size": size, "modified": modified}


def test_the_pictures_of_a_folder_in_natural_order():
    paths = ["set/10.png", "set/2.PNG", "set/1.jpg", "set/notes.txt", "set/sub/3.png", "set/b.webp", "set/a.jpeg", "set/.hidden.png"]
    assert C.folder_pictures(paths) == ["1.jpg", "2.PNG", "10.png", "a.jpeg", "b.webp"]
    assert C.folder_pictures(["s/ä.png", "s/B.png", "s/a.png"]) == ["a.png", "B.png", "ä.png"]
    assert C.stem("Cinderwing Drake.final.PNG") == "Cinderwing Drake.final" and C.stem("noext") == "noext"


def test_what_a_re_read_brings():
    known = [F("a.png"), F("b.png", 10, 1), F("gone.png")]
    found = [F("a.png"), F("b.png", 12, 1), F("c.png"), F("d.png", 5, 9)]
    r = C.reread(known, found)
    assert [f["name"] for f in r["new"]] == ["c.png", "d.png"] and [f["name"] for f in r["changed"]] == ["b.png"]
    assert [f["name"] for f in r["unchanged"]] == ["a.png"]
    assert [f["name"] for f in r["files"]] == ["a.png", "b.png", "c.png", "d.png", "gone.png"]     # nothing is dropped
    assert r["files"][1]["size"] == 12 and r["text"] == "2 new, 1 changed, 1 unchanged"


def test_a_cards_value_finds_its_file():
    files = [F("Cinderwing-Drake.png"), F("a.jpg"), F("A.png"), F("x y & z#1.webp")]
    assert C.find_picture(files, "cinderwing-drake")["name"] == "Cinderwing-Drake.png"
    assert C.find_picture(files, "CINDERWING-DRAKE.JPG")["name"] == "Cinderwing-Drake.png"      # the ending does not count
    assert C.find_picture(files, "a")["name"] == "a.jpg"                                       # of two, the first in order
    assert C.find_picture(files, "x y & z#1")["name"] == "x y & z#1.webp"
    assert C.find_picture(files, "nothing") is None and C.find_picture(files, "") is None


def test_match_by_name():
    files = [F("001_cinderwing-drake.png"), F("Lantern of the Hollow.jpg"), F("007.png"), F("art.png")]
    cards = [{"id": "001", "name": "Cinderwing Drake", "art": ""}, {"id": "004", "name": "Lantern of the Hollow", "art": ""},
             {"id": "007", "name": "Paladin", "art": ""}, {"id": "009", "name": "Ghost", "art": ""},
             {"id": "010", "name": "Kept", "art": "art"}]
    out, report = C.match_by_name(cards, "art", files, "name")
    assert [c["art"] for c in out] == ["001_cinderwing-drake", "Lantern of the Hollow", "007", "", "art"]
    assert report == {"matched": 3, "open": 1, "text": "3 cards got a picture by name, 1 still without"}
    assert cards[0]["art"] == ""                                                               # the given cards are not changed


def test_which_folders_a_deck_needs():
    assert C.picture_sources(_layout("creature-duel"), [{"cost": "{2}{dusk}"}]) == ["frame", "art", "icons"]
    assert C.picture_sources(_layout("oracle-deck"), [{"title": "x"}]) == ["art"]
    assert C.picture_sources(_layout("party-quiz"), [{"question": "a {ember} in a text"}]) == ["icons"]
    assert C.picture_sources(_layout("party-quiz"), [{"question": "{3} and {X} are numbers"}]) == []


def test_a_path_stays_inside_its_folder(tmp_path):
    base = str(tmp_path)
    assert C.safe_subpath(base, "itl_cards/d/art", "a.png") == str(tmp_path / "itl_cards" / "d" / "art" / "a.png")
    for sub, name in [("../x", "a.png"), ("itl_cards", "../../a.png"), ("C:/Windows", "a.png"), ("/etc", "a.png"), ("a", "b/c.png")]:
        with pytest.raises(ValueError, match="input folder"):
            C.safe_subpath(base, sub, name)
```

All but the last go into the JavaScript check with the twins.

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, `folder_pictures` is not defined.

- [ ] **Step 3: Write the functions in both files**

Not fixed by the tests:
- `natural_key`: lower case, runs of digits compared as numbers (take `naturalCompare` of `web/js/image_batch_core.js`).
- `folder_pictures(paths)`: paths are relative with forward slashes, the first part being the picked folder (`webkitRelativePath`); a path with exactly two parts and a picture ending counts; names starting with a dot do not.
- `reread`: a file is `changed` when its size or its `modified` differs; `files` is the list to keep: the found files in natural order, then the known ones that were not found.
- `find_picture`: compares `stem` in lower case; the given value may carry an ending.
- `match_by_name`: only cards whose cell is empty; keys are `slug` of the card's `id` and of its `name_column` value (`slug`: lower case, everything but letters and digits to `-`, trimmed; plan 06 makes it public, define it here); a file matches when its `slug` equals a key, contains it, or is contained in it (the last only when both the key and the file's `slug` have 4 or more characters, so a file called `a.png` does not match every card); the first match in file order wins; a key shorter than 2 characters is not used. `text` follows the pattern of the test, with "card" for one.
- `picture_sources`: the layout's picture columns in field order, then `"icons"` when the layout has an icons field or any card text holds `{name}` with a name that is no number and not `X`.
- `safe_subpath`: `os.path.abspath` of the joined path must lie under `base` (as `_input_path` in `nodes/multi_image_loader.py`), and `name` must not contain a slash or backslash. The sentence: `A picture path leaves ComfyUI's input folder: <subfolder>/<name>`.

- [ ] **Step 4: Run the tests**

Expected: all passed in both languages.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_core.py web/js/card_core.js tests/test_card_core.py tests/js/card_core.check.mjs
git commit -m "feat(cards): picture lists, matching by name and the safe path"
```

---

### Task 2: The Composer reads the deck's folders

**Files:**
- Modify: `nodes/card_draw.py`, `nodes/card_nodes.py`
- Test: `tests/test_card_draw.py`, `tests/test_card_nodes.py`

**Interfaces:**
- Consumes: `find_picture`, `safe_subpath`.
- Produces: `Pictures(wired, folders, samples_dir)` where `folders` is `{column: {"dir": absolute path, "files": [entry]}}`; `folders_of(deck, input_dir) -> dict` in `nodes/card_draw.py`, which builds that from `deck["pictures"]` through `safe_subpath`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_draw.py
def test_a_cards_picture_comes_from_the_decks_folder(tmp_path):
    art = tmp_path / "itl_cards" / "d" / "art"
    art.mkdir(parents=True)
    Image.new("RGB", (40, 40), (0, 255, 0)).save(art / "Green One.png")
    deck = {"pictures": {"art": {"folder": "art", "subfolder": "itl_cards/d/art", "files": [{"name": "Green One.png", "size": 1, "modified": 1}]}}}
    pictures = D.Pictures(folders=D.folders_of(deck, str(tmp_path)), samples_dir=SAMPLES)
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    assert draw(lay, {"art": "green one"}, pictures=pictures)[0].getpixel((50, 50)) == (0, 255, 0, 255)
    img, warnings = draw(lay, {"art": "cinderwing-drake"}, pictures=pictures)          # not in the folder: the sample is used
    assert warnings == []
    img, warnings = draw(lay, {"art": "nowhere"}, pictures=pictures)
    assert warnings[0]["message"] == '"nowhere" is not in the art folder'
    wired = D.Pictures(wired={"art": Image.new("RGB", (4, 4), (255, 0, 0))}, folders=D.folders_of(deck, str(tmp_path)))
    assert draw(lay, {"art": "green one"}, pictures=wired)[0].getpixel((50, 50)) == (255, 0, 0, 255)   # a wire wins


def test_a_deck_that_points_outside_input_is_refused(tmp_path):
    with pytest.raises(ValueError, match="input folder"):
        D.folders_of({"pictures": {"art": {"folder": "x", "subfolder": "../..", "files": []}}}, str(tmp_path))
```

```python
# tests/test_card_nodes.py
def test_the_composer_takes_pictures_from_the_deck(tmp_path, monkeypatch):
    import folder_paths
    monkeypatch.setattr(folder_paths, "get_input_directory", lambda: str(tmp_path))
    art = tmp_path / "itl_cards" / "d" / "art"
    art.mkdir(parents=True)
    Image.new("RGB", (40, 40), (0, 255, 0)).save(art / "g.png")
    deck = {"format": "itl-card-deck", "version": 1, "name": "d", "layout": "oracle-deck",
            "pictures": {"art": {"folder": "art", "subfolder": "itl_cards/d/art", "files": [{"name": "g.png", "size": 1, "modified": 1}]}},
            "cards": [{"art": "g", "title": "T", "number": "I", "meaning": "m"}]}
    cards, _, report = run(starter="oracle-deck", deck=json.dumps(deck))
    assert cards[0, 5, 5, 1] > 0.9 and cards[0, 5, 5, 0] < 0.1 and report.startswith("\u2713")
    from nodes.card_nodes import ITLCardComposer as N
    args = dict(starter="oracle-deck", deck=json.dumps(deck), dpi="300", corners="square")
    before = N.fingerprint_inputs(**args)
    Image.new("RGB", (41, 41), (0, 0, 255)).save(art / "g.png")
    assert N.fingerprint_inputs(**args) != before                                  # a replaced file makes the card again
```

Add `from PIL import Image` to the imports of `tests/test_card_nodes.py`.

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, `folders_of` is not defined.

- [ ] **Step 3: Write it**

`Pictures.get(column, name)` keeps its order: wired, then `folders[column]` through `find_picture`, then the samples. `Pictures.icon(name)`: `folders["icons"]`, then the sample icons. The Composer builds `folders_of(deck, folder_paths.get_input_directory())`. `fingerprint_inputs` adds, for every file of the deck's `pictures`, its size and modification time on disk (or "missing"), as `fingerprint_inputs` of `nodes/image_batch.py` does for one file.

- [ ] **Step 4: Run the tests**

Run `python -m pytest -q` and the runner script.
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_draw.py nodes/card_nodes.py tests/test_card_draw.py tests/test_card_nodes.py
git commit -m "feat(cards): the Composer takes pictures from the deck's folders"
```

---

### Task 3: Choosing a folder and bringing its pictures in

**Files:**
- Create: `web/js/card_pictures.js`
- Modify: `web/js/card_deckbuilder.js`

**Interfaces:**
- Consumes: Task 1; `popover`, `el`, `statusLine`.
- Produces (from `web/js/card_pictures.js`):
  - `pickFolder(key) -> Promise<{ folder, files: [File] } | null>`: the system's folder dialog; `key` is `<deck name>|<column>` and names the remembered handle
  - `rereadFolder(key) -> Promise<{ folder, files } | null | "ask">`: reads the remembered folder again; `"ask"` when there is no usable handle
  - `pickFiles() -> Promise<[File]>`
  - `uploadPictures(files, subfolder, onProgress) -> Promise<{ entries, failed }>`: entries as in Task 1, with the name ComfyUI gave back
  - `pictureUrl(part, name) -> string | null`: the `/view` URL of a card's picture, through `findPicture`
  - `deckPictures(deck) -> { url(column, name), iconUrl(name) }` for `drawCard`: the deck's folders first, then `samplePictures`

- [ ] **Step 1: Write `web/js/card_pictures.js`**

- `pickFolder`: with `window.showDirectoryPicker`, open it, keep the handle in IndexedDB (database `itl-cards`, store `folders`, key `key`), and read the files directly in it. Without it, an `<input type="file" webkitdirectory multiple>` as "Add Folder" in `web/js/image_batch.js`; the folder's name is the first part of `webkitRelativePath`.
- `rereadFolder`: take the handle from IndexedDB; ask for read permission when it is not granted (`queryPermission`, `requestPermission`); no handle or no permission gives `"ask"`.
- Files are filtered and ordered by `folderPictures`.
- `uploadPictures`: one `POST /upload/image` per file through `app.api.fetchApi`, with `subfolder`, `type=input`, `overwrite=true` (the form of `uploadPicture` in `web/js/image_batch.js`); `onProgress(done, total, name)`; a failed upload is collected with its name and the reason, the rest go on.
- `pictureUrl`: `/view?filename=...&type=input&subfolder=...` with every part through `encodeURIComponent`, and a `&t=<modified>` so a replaced picture is not served from the browser's cache.

- [ ] **Step 2: Add the Pictures part to the Deckbuilder**

Between the file bar and the list, as `picsBar` and `pickPics` of mock-up 3:
- one line per entry of `pictureSources(layout, cards)`: its name ("Art", "Frames", "Icons", or the column's name with a capital), the folder's name, "<n> pictures", up to seven thumbnails, `Choose folder…` and `⟳`;
- `Choose folder…` opens the small panel with `Pick a folder on this PC…`, `Add single pictures…` and the explanation of the issue (where the copies go; for pictures made in ComfyUI pick the folder the Save Image node writes to);
- a picked folder: `reread(known, found)` decides what is uploaded (new and changed), the part is set to `{ folder, subfolder: "itl_cards/<deck name>/<folder>", files }`, and the status line shows the report's text. "Add single pictures…" uploads and merges by name;
- `⟳`: `rereadFolder`; on `"ask"` the folder dialog opens;
- a deck that is still named `untitled` uses the subfolder `itl_cards/untitled-<6 random letters>`, kept in the part, so two unsaved decks do not share pictures;
- "Save as" under a new name leaves every `subfolder` as it is;
- with no layout wired, or a layout without pictures and icons: the one sentence of the issue.
- The draft and the Layout node's sample now get `deckPictures(deck)`.

- [ ] **Step 3: Commit**

```bash
git add web/js/card_pictures.js web/js/card_deckbuilder.js
git commit -m "feat(cards): pick a folder for art, frames and icons"
```

---

### Task 4: Pickers, thumbnails, match by name

**Files:**
- Modify: `web/js/card_deckbuilder.js`

**Interfaces:**
- Consumes: `pictureUrl`, `findPicture`, `matchByName`, `cellKind`.

- [ ] **Step 1: Build it**

- **A picture cell** becomes a button that shows the picture small and its name; a click opens a pop-over with a search box and the folder's pictures as thumbnails with names, `(no picture)` first. A value that `findPicture` does not find stays in the cell with the mark "not in the art folder" (the folder's own name).
- **The card's thumbnail** at the start of its line: 64 px in cards view, 30 px in table view, of the first picture column whose field is not `fit: fill`.
- **`Match pictures to cards by name`** under the folder lines, shown when the layout has a picture column that is not `fit: fill`: `matchByName` for each such column with the layout's first text column as `name_column`; the status line shows the report's text.
- Two files with one name: the folder's line shows "2 names occur twice; the first in order is used." (Review Focus 5.)
- Icons in the draft come from the icons folder; an unknown one is drawn red, as in mock-up 3.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_deckbuilder.js
git commit -m "feat(cards): picture pickers, thumbnails and match by name"
```

---

### Task 5: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "ITL Card Deckbuilder": the Pictures part, where the copies go, ⟳, file names and match by name, icons by file name.

- [ ] **Step 2: Check on screen (BenQ)**

The seven steps of "Check in the browser" of the issue. The folder dialog of the system cannot be driven by the test browser: for those steps, replace `window.showDirectoryPicker` in the page by a function that gives a made-up folder handle with real picture files, and say so in the pull request; name the real dialog as a step for the owner. For the Review Focus: 300 small pictures; names with spaces, `#`, `%`, `&`; a deck file edited to `"subfolder": "../.."`; `a.png` beside `A.jpg`.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md
git commit -m "docs(cards): picture folders in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-picture-folders
gh pr create --base feature/card-maker --title "Card Deckbuilder: pictures from folders" --body-file <a file with the report>
```
