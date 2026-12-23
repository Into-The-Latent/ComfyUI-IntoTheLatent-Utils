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

## Brought in line with plans 01 to 04 as built (2026-12-22)

Written after plan 04 was merged (`feature/card-maker` at `10a48b9`). **Where this section and a task below differ, this section counts.** Read "Plan 04" and "What the build and the two reviews of plan 04 settled" in the shared file first.

### What is there already and is used

- **The deck carries `pictures` already.** `read_deck` (both languages) gives `pictures` as `{}` when the file has none, and `write_deck` leaves it out while it is empty. Nothing checks what is in it yet: this plan adds that (decision 1).
- **`Pictures(wired=None, folders=None, samples_dir=None)`** in `nodes/card_draw.py` has `folders` already; nothing fills or reads it yet. `get(column, name)` is: wired, then the samples (`frames` for the column `frame`, `art` for every other).
- **The warning for a value without a picture exists:** `"<name>" is not in the art folder` (or `frames folder`), in `draw_picture` of `nodes/card_draw.py` and in the draft of `web/js/card_draw.js`. Keep those words. The cell's mark of Task 4 is the same text without the name (`not in the art folder`, `not in the frames folder`); "the folder's own name" in Task 4 means these two words, not the name of the picked folder.
- **The editor** is the class `DeckEditor` in `web/js/card_deckbuilder.js`, reached as `node._cardDeckEditor`. Its parts are appended to `inner` in this order: the support bar with the file bar, `madeWith`, the status line, `tools`, `main`, `foot`, `actions`. The Pictures part goes between the status line and `tools`.
- **Cells** are made in `cellInput(card, { name, kind, choices })`, after `cellColumn(card, column)` has said how the cell is built. The picker goes where `kind === "picture"`. `C.cellKind(layout, column)` gives the kind. A picture field whose `takes` is a pattern (`[a]-[b]`) does not make a picture column; `picture_sources` follows the same rule (a picture field counts when its `takes` is the column's name itself).
- **Built cards are kept** in the map `blocks` and built again only when the columns or the view change. When a folder's files change what a cell offers: `this.blocks.clear()` and `this.redraw()`.
- **The list is built in pieces of 40** as they come into sight. Thumbnails exist only for built cards.
- **Changing the deck:** `editor.edit(change, reason)`, or `node._cardDeckChanged(reason)` after a change of `node._cardDeck`. A cell is read with `C.cellText(card, name)` and set with `C.setCell(card, name, value)`, never by plain assignment.
  - With any reason but `"typing"`, every built card then shows what the deck holds, and `edit` tells ComfyUI that one change is complete (`keepStep`). So a picture chosen in the picker, a picked folder and a "match by name" are each one step of ComfyUI's undo, with nothing more to do. Each of them is **one** call of `edit`.
- **The draft** is `drawCard(this.pic, layout, card, DRAFT_WIDTH, samplePictures)` in `drawDraft()`; the Layout node's sample card (`web/js/card_layout.js`, line 682) and the pictures of its Open list (line 149, with `{ quick: true }`) use `samplePictures` too. The draft and the sample card get `deckPictures(deck)` in this plan; the Open list keeps the samples.
- **The file bar** has the settings `named(text, name)`, `saved(name, before)` and `opened()`; "Save as" under a new name leaves every `subfolder` as it is.
- **Keys and the wheel:** the editor keeps Delete and Backspace whenever the focus is inside it and not in a text field (`key()`), and the list takes the focus on a `pointerdown` that lands on no `input`, `select`, `textarea` or `button`. A picture cell is a `button`, so both leave it alone. A pop-over keeps its own keys (`popover` in `web/js/card_ui.js`). A list that scrolls inside a pop-over needs `data-capture-wheel="true"` and the focus, as the card list has it.
- **The Composer** has `make` and `card_number`; wired pictures go by the place of the card in the deck. Nothing of that changes here.
- **`uploadPicture` in `web/js/image_batch.js` does not set `overwrite`** (it lets ComfyUI rename). Take its form, and add the field `overwrite` with the value `true`.

### Decisions added, each because the part comes from a file or a folder

1. **`read_deck` checks `pictures`, in both languages,** with cases in the list `deck_errors` of `tests/card_cases.json`. A deck that fails is refused with a sentence, as for its cards.
   - `pictures` is an object with at most 20 parts. A part's key is a column name or `icons`. (A picture column that is itself called `icons` shares the icons folder; that is accepted.)
   - A part is an object with `folder` (text, at most 200 characters), `subfolder` (text, see 2) and `files` (a list of at most 2,000 entries, `MOST_PICTURES`).
   - A file entry has `name`, `size` and `modified`. `name`: 1 to 200 characters, a picture ending, no `/`, no `\`, no character below U+0020, not starting with a dot. `size` and `modified`: whole numbers from 0 to 2^53 - 1 (not `true` or `false`).
   - Sentences: `The deck has a problem in its pictures: "pictures" must be an object with at most 20 parts.` and `The deck has a problem in the pictures of "<part>": <what>.` with `<what>` one of: `it needs "folder", "subfolder" and "files"` · `its place in ComfyUI's input folder must be itl_cards/<deck>/<folder>` · `it lists more than 2000 pictures` · `"<name>" is no picture file name` · `the size and the date of "<name>" must be whole numbers`. A shown name is cut at 60 characters, with `...` behind it.
2. **A `subfolder` is exactly `itl_cards/<a>/<b>`,** where `<a>` and `<b>` are each 1 to 80 of the characters `A-Z a-z 0-9 _ -`. Checked by `is_picture_subfolder(text)` (twins), used by `read_deck` and again inside `safe_subpath`, which raises its one sentence (`A picture path leaves ComfyUI's input folder: <subfolder>/<name>`) for a subfolder of another form too.
   - Reason: uploads overwrite. A deck from someone else must not be able to point an upload, or a read, at another folder of `input`.
   - The name is made in the browser only, by `pictureSubfolder(deckName, folderName)` in `web/js/card_pictures.js`: in each of the two names every run of other characters becomes `-`, outer `-` go, the rest is cut to 60 characters; when that changed or cut anything, `-` and six hex digits of a hash of the full name are added (FNV-1a, 32 bit, over the UTF-16 units), so two folders that differ only in such characters do not share a place; an empty result is `x` with the hash. The hash needs no twin. Check it in `tests/js/card_core.check.mjs` if the function can live in `card_core.js` without a DOM; put it there then.
   - A deck still called `untitled` gets `untitled-<6 random lower-case letters>` as `<a>`, as Task 3 says.
3. **Order is defined exactly, without `localeCompare`,** because Python cannot follow a browser's language rules. `natural_key` (twins): the name in lower case (`lower()`, `toLowerCase()`), cut into runs of the digits `0-9` and runs of everything else. Two names are compared run by run: two digit runs by their value (leading zeros off, the shorter is smaller, then as text), a digit run before a text run, two text runs by code point. A tie (`2.png`, `02.png`) is settled by the two names themselves, by code point. In JavaScript compare code points (`codePointAt`), not strings with `<`, which goes by UTF-16 units. Shared cases in a new list `natural` of `tests/card_cases.json`, among them `a2, a10, a02, A1, ä, B, İ, ẞ, Σ`, an emoji, `\uffff`, and a digit run of 30 digits. In JavaScript the twin is a compare function; `naturalCompare` of `web/js/image_batch_core.js` is not used.
4. **`slug` is public from this plan on, with the rules and the test of plan 06, Task 1:** lower case; Unicode form NFKD with the marks (category M) dropped; `ß` becomes `ss`; every run of characters that are not letters or digits (categories L and N) becomes `-`; outer `-` go; `None` gives `""`. Python uses `unicodedata` (standard library), JavaScript `normalize("NFKD")` and `\p{M}`, `\p{L}`, `\p{N}`. Shared cases in a list `slug`: `Cinderwing Drake` gives `cinderwing-drake`, `  Ümlaut & Co. ` gives `umlaut-co`, `Straße_9` gives `strasse-9`, `東京 Tower` gives `東京-tower`, `???` gives the empty text. Plan 06 then only uses it.
5. **`find_picture` and matching go through the same lower case in both languages.** If a shared case shows a letter that Python and JavaScript lower differently, stop and report it; do not invent a rule.
6. **What makes a card again when a picture file changed.** ComfyUI does not hand a wired input to `fingerprint_inputs` (it is `None` there), and the deck usually comes through a wire. So:
   - `ITLCardDeckbuilder.fingerprint_inputs` adds the state on disk of every file of the deck's `pictures` (size and modification time, or `missing`) to `deck_json`. ComfyUI makes everything behind a node again when that node's fingerprint changes, so the Composer follows.
   - `ITLCardComposer.fingerprint_inputs` adds the same when `deck` is typed into its own widget (the test of Task 2).
   - One helper in `nodes/card_nodes.py` does both. A deck that cannot be read adds nothing; the run says the sentence.
   - Test in `tests/test_card_nodes.py`, beside the one of Task 2: the Deckbuilder's fingerprint changes when a listed file is replaced on disk. In the browser check: replace a file in `input/itl_cards/...` by hand, press Run, and the card is made again, with the deck coming through the wire.
7. **The remembered folder is found by the part's `subfolder`,** not by `<deck name>|<column>`: the `subfolder` stays the same when the deck is saved under a new name, so ⟳ keeps working. The interface of Task 3 becomes:
   - `pickFolder() -> Promise<{ folder, files, handle } | null>` (`handle` is `null` in a browser without the folder dialog)
   - `rememberFolder(key, handle)`, called once the `subfolder` is known
   - `rereadFolder(key) -> Promise<{ folder, files } | "ask">`
   - A browser that refuses IndexedDB (a private window) counts as "no remembered folder": `"ask"`, never an error on screen.
8. **Uploads.** One file after the other; the form is `image` (with the bare `file.name`), `type=input`, `subfolder`, `overwrite=true`. The name ComfyUI gives back is the one that is kept.
   - A file whose name fails the check of decision 1 is not uploaded; the status line counts them and names the first three.
   - A file ComfyUI refuses as too large (HTTP 413; its limit is 100 MB unless `--max-upload-size` says otherwise) is collected as failed with that reason in plain words; the rest go on.
   - More than 2,000 pictures in one folder: the first 2,000 in order are taken, and the status line says how many were left out.
9. **Thumbnails are `<img>` elements with `loading="lazy"` and `decoding="async"`,** their address set as a property, never as HTML. ComfyUI's `/view` has no small version of a picture, so:
   - a card's thumbnail exists only while its card is built (the pieces of 40);
   - the picker's pop-over shows at most 60 pictures at a time; the search narrows them, and a line says `60 of 300 shown. Type to find the others.`;
   - measure a folder of 300 pictures of about 2 MB each in the browser (time until the picker can be used, and typing in a cell while thumbnails load) and put the numbers into the pull request.
10. **Texts from a file are text.** A folder name, a file name and a card's value reach the page through `textContent` and element properties only, and a shown name is cut at 60 characters with `...`.

### What this replaces further down

- Global Constraints, the upload line: decisions 2 and 8.
- Task 1, "Not fixed by the tests": the lines for `natural_key` (decision 3), the `slug` inside `match_by_name` (decision 4) and `safe_subpath` (decision 2).
- Task 2, Step 3: the sentence about `fingerprint_inputs` (decision 6).
- Task 3: the interface of `pickFolder` and `rereadFolder` and the key of the remembered folder (decision 7), and the uploads (decision 8).
- Task 4: thumbnails and the picker (decision 9), and what "the folder's own name" means.
- Task 5, the check on screen: see "How to check on screen" in the shared file, point 7. When the BenQ is the only screen that is on, the browser runs without a window.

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

---

### Task 6: Fixes from the review

Added on 2026-12-23, after Tasks 1 to 5 were built and reviewed (pull request 36, head `46aeddc`). The review could not make the page or Python read or write outside `itl_cards/<a>/<b>`: 18 hostile subfolders and 10 hostile file names were refused with their sentence and no request was sent; the twins agreed on about 90,000 random cases; undo, keys and the wheel behave. It found two defects that put wrong pictures on cards and four that a user will meet. Three of them are rules of this plan that were wrong, not mistakes of the build. Same branch, same pull request. Every point is decided.

The reviewer's scripts and screenshots are in `...\scratchpad\review09\` (`r1.py` to `r6.py`, `match.mjs`, `fuzz*.py|mjs`, `mut.py`, `shots\`). Copy what helps to reproduce a case into your own folder; do not run them from there.

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `nodes/card_draw.py`, `web/js/card_deckbuilder.js`, `web/js/card_pictures.js`, `README.md`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs`

#### Part A: match by name takes the picture that is meant (must be fixed before the merge)

Reason: the first file in order that holds a key anywhere won. Cards "Goblin" and "Goblin King" with `goblin.png` and `goblin-king.png` both got `goblin-king`; "Elf" got `self-portrait.png`, "Orc" got `sorcerer.png`, an id `12` got `2012-sun.png`. And the name was read from the layout's first text field, which for the starter `oracle-deck` is `number`, so its cards matched nothing by title. The rule of Task 1 was wrong; this replaces it.

- [ ] **A1: Cases first,** in a shared list `match` of `tests/card_cases.json`, read by both languages. Among them, each as cards, files and the expected cells:
  - "Goblin" and "Goblin King" with `goblin.png`, `goblin-king.png`: `goblin` and `goblin-king`.
  - "Drake" with `cinderwing-drake.png`, `drake.png`: `drake`. "Drake" with only `cinderwing-drake.png`: `cinderwing-drake`.
  - No match: "Elf" with `self-portrait.png`; "Orc" with `sorcerer.png`; "Ice" with `dice.png`; "Ember" with `september.png`; id `12` with `2012-sun.png`.
  - id `12`, name "Moon" with `2012-sun.png`, `moon.png`: `moon`. id `12` with `12-moon.png`: `12-moon`.
  - "Cinderwing Drake, the Red" with `cinderwing-drake.png`: `cinderwing-drake` (the key holds the file's name).
  - A card with `title` and no `name` (the oracle deck): matched by its title.
  - A card with neither, and the name column `question`: matched by that column.
  - A key of one letter that is two UTF-16 units long is not used; a key and a file name of four such letters count as four (the two mutations that survived the tests).
  - The case of Task 1's test stays and passes.
- [ ] **A2: The rule,** in both languages. Signature unchanged: `match_by_name(cards, column, files, name_column)`.
  - **The keys of a card** are the `slug` of its `id`, of its `name` and of its `title`, each when it has 2 or more characters. A card with neither a name nor a title also gets the `slug` of its `name_column` value (the layout's first text field, as now; it may be `None`). Characters are counted by code point.
  - **A key is in a name as whole parts** when the name equals it, starts with it and a `-`, ends with a `-` and it, or holds it between two `-`. (`slug` has turned every other separator into `-`.)
  - **Three passes over the files, in order.** The first pass that finds a file ends the search for that card; inside a pass the first file in order wins.
    1. A file whose `slug` equals a key.
    2. A file whose `slug` holds a key as whole parts.
    3. A key that holds a file's `slug` as whole parts, when both have 4 or more characters.
  - Only cards whose cell is empty, the report and its text: as they are.
- [ ] **A3:** `tests/test_card_core.py` and `tests/js/card_core.check.mjs` read the list. Run both and see them pass.

#### Part B: every column has its own place (must be fixed before the merge)

Reason: the place of the copies was made from the deck's name and the folder's name only. Art from one folder `pics` and frames from another folder `pics` got the same place; the frame `a.png` overwrote the art `a.png`, and ⟳ on Art then read the frames folder.

- [ ] **B1:** `pictureSubfolder(deckName, part, folderName)`: `<b>` is made from the text `<part>-<folder name>` (the part is the column's name, or `icons`) by the cleaning that is there: runs of other characters become `-`, outer `-` go, cut to 60, and the hash of the full text is added when that changed or cut anything. So Art from `pics` goes to `itl_cards/<deck>/art-pics`.
- [ ] **B2: A cleaned name that Windows keeps for a device** (`con`, `prn`, `aux`, `nul`, `com1` to `com9`, `lpt1` to `lpt9`, any case) counts as changed, so it gets the hash. Reason: with a deck called `nul` every upload failed with error 500. For `<a>` and `<b>`.
- [ ] **B3: Checks** in `tests/js/card_core.check.mjs` (the function is in `card_core.js`): two parts with one folder name give two places; a device name gets the hash; every result passes `isPictureSubfolder`.

#### Part C: choosing a folder, and what the list becomes

Reasons: (1) a copy that is missing in `input` counted as "unchanged" and was never made again, neither by ⟳ nor by "Choose folder…": that meets everyone who opens a deck on another PC or gets a workflow from someone. (2) "Add single pictures…" sorted the whole list, so a file that is gone from the folder moved in front of the one that replaced it, and a card fell back to the old picture. (3) Another folder chosen for the same column was merged with the old list without a word. (4) A picture added while a folder was being read again was lost from the list.

- [ ] **C1: The list logic becomes functions without a DOM in `web/js/card_core.js`,** with checks in `tests/js/card_core.check.mjs`. `card_pictures.js` and `bringIn` had no automated test, and four findings live there. At least:
  - `addSingles(files, entries)`: an entry whose name is in the list takes that entry's place; a new name goes to the end. Nothing else moves.
  - what a read of the folder gives: `reread(known, found)` as it is, plus the names whose copy is missing, which count as changed (C2);
  - what a failed upload leaves: the entry the list had before, in its place; a new file whose upload failed is not listed.
- [ ] **C2: Missing copies are made again.** After `reread`, and before the uploads, ask ComfyUI for every file that counts as unchanged: `HEAD` on its `/view` address, at most 8 at a time. An answer 404 makes the file "changed"; any other answer leaves it. (Only 404: a name ComfyUI refuses answers 400.) The status line adds `3 copies were missing and were made again.` The reviewer measured 300 such questions in 0.41 s.
- [ ] **C3: "Choose folder…" with another folder starts the list anew.** The same folder is one that the remembered handle calls the same (`isSameEntry`), or, where there is no handle, one with the same name. For the same folder nothing changes: it is a read like ⟳. For another folder the part becomes that folder's files, in a place made by B1; the copies of the folder before stay on disk and are no longer listed. The status line adds `The 2 pictures of the folder chosen before are no longer listed.` when there were any. A card whose picture is no longer listed keeps its value and is marked, as the plan has it.
- [ ] **C4: One read at a time, and nothing is lost.** The mark that a part is being read is set before the first `await`. After the uploads the part is taken from the deck again and the result is merged into what is there then, so a picture added meanwhile stays.
- [ ] **C5: A refusal becomes a sentence.** A `subfolder` that fails the check at upload time (it can only come from code that changed `node._cardDeck`) is said in the status line; today it is an error in the console only.

#### Part D: an import that brings only cards keeps the folders

Reason: importing a CSV sheet or a plain list, and "Read from JSON", gave the deck an empty `pictures`. The cells then said "not in the art folder", and choosing the folder again copied every picture a second time into a new place. The sheet through Excel and cards from a language model are the two main ways cards come in.

- [ ] **D1:** when the text that is imported has no `pictures` of its own (a sheet, a plain list, a deck file without that part), the `pictures` of the open deck stay. A deck file with `pictures` brings its own. For Import and for "Read from JSON".
- [ ] **D2:** the status line after such an import adds `The folders for the pictures were kept.` when the deck had any.

#### Part E: names and order

- [ ] **E1: The order of names is the one a file manager shows.** Reason: by decision 3 as I wrote it, `a1.png` and `a2.png` came before `a.png`. Corrected rule, twins: the name in lower case is cut into runs of the digits `0-9` and **single** other characters. Two names are compared piece by piece: two digit runs by their value (leading zeros off, the shorter is smaller, then as text); otherwise by code point, where a digit run counts as the code point of `0`. The shorter name is first when one is the start of the other; a tie is settled by the two names themselves, by code point. In Python the key of a digit run is `(0x30, the length without leading zeros, the digits)` and of another character `(its code point, 0, "")`. Shared cases in `natural`: `a.png`, `a1.png`, `a2.png`, `a10.png` in that order; `a-1.png` before `a1.png`; the cases that are there keep their results, or you report which changed.
- [ ] **E2: A name with `..` in it is no picture file name** (`is_picture_name`, twins, a shared case). Reason: ComfyUI's `/view` refuses such a name, so its thumbnail can never be shown. Such a file is not copied; the status line counts and names it with the others of decision 8.
- [ ] **E3: Enter in the picker's search box** chooses the first picture that is shown; "(no picture)" only when it is the only entry.

#### Part F: a picture of the deck's folder that cannot be used does not stop the run

Reason: a file that is listed but is no picture (`text.png`, a file of 0 bytes) ended the whole run with `The picture "text.png" cannot be read`, while a missing one only left its card without art, and said nothing.

- [ ] **F1: Tests first,** in `tests/test_card_draw.py`: a listed file that cannot be read as a picture, and a listed file that is not on disk. In both the card is made, and the report has the sentence.
- [ ] **F2:** in `nodes/card_draw.py`, for a picture or icon that comes from the deck's folder:
  - it cannot be read: the card is made without it, and the warning is `"<name>" in the art folder cannot be read as a picture` (`frames folder`, `icons folder`);
  - it is listed but not on disk: `the copy of "<name>" is missing in ComfyUI's input folder`.
  - A sample picture of the pack that cannot be read keeps raising, as plan 01 settled: that is a broken pack, not a user's file.
- [ ] **F3: The page says it too.** A thumbnail or a picture of the draft that fails to load, for a file the part lists, puts a line under that folder's line: `Some copies are missing in ComfyUI's input folder. ⟳ brings them back.` It goes after a read that made them again.

#### Part G: README

- [ ] **G1:** in "Pictures from folders":
  - a deck opened on another PC: ⟳ or "Choose folder…" makes the missing copies again;
  - `<deck>` and `<folder>` in the path are cleaned forms of the names, and the folder's part starts with the column (`art-pics`);
  - an import of a sheet, a list or "Read from JSON" keeps the folders;
  - stay on the workflow until an upload is done: after a change of the workflow tab or an undo during it, the copies are there but the deck does not list them, and ⟳ lists them;
  - how matching by name decides (the three passes, in two sentences).

#### Part H: close the task

- [ ] **H1: Run everything** (`python -m pytest -q`, all `node tests/js/*.check.mjs`, the tests inside ComfyUI), and commit and push per part, with messages that say what changed for the user.
- [ ] **H2: Check in the browser,** without a window (shared file, "How to check on screen", point 7), the folder dialog replaced as in Task 5, one screenshot per point:
  1. Cards "Goblin" and "Goblin King", files `goblin.png` and `goblin-king.png`: each gets its own. The starter `oracle-deck` with files named after its titles: all three matched.
  2. Art from a folder `pics` and frames from another folder `pics`: two places on disk, each card shows its own art and frame, ⟳ on Art reads the art folder.
  3. Delete the copies in the test `input` folder; ⟳: they are made again and the status line says so. The same with "Choose folder…". Before that, with the copies gone and the page loaded anew: the line of F3 shows.
  4. A folder with `drake.jpg`; replace it by `drake.png`; ⟳; "Add single pictures…" with `zzz.png`: the card still shows `drake.png`.
  5. Choose another folder for Art: the list is the new folder's, the sentence of C3 shows, a card with a picture of the old folder is marked.
  6. Export as CSV, import the file: the folders are there, the cells are not marked, nothing is copied again. "Read from JSON" with a plain list: the same.
  7. A folder with `a.png`, `a1.png`, `a2.png`, `a10.png`: the picker shows them in that order. A file `wait..what.png`: not copied, named in the status line.
  8. A listed `text.png` that is no picture, and a listed file whose copy is deleted: Run makes all cards, and the Composer's report has both sentences.
  9. Enter in the picker's search chooses the first picture.
  10. The seven steps of the issue's "Check in the browser" still pass. Undo: one step each for a picked folder, a match by name, a chosen picture.
- [ ] **H3: A comment on pull request 36** with what this task changed, the test output, and what was left. No new pull request, no merge.

**Known and left:** two decks of the same name in two nodes share one place of copies. `x.png` and `X.png` from a file system that keeps both become one file on Windows. A file called like a Windows device (`nul.png`) is not caught. The fingerprint of a deck with 20 folders of 2,000 files takes about 4 s on every run; one folder of 2,000 takes 0.3 s. The system's real folder dialog, a real Firefox and the ComfyUI desktop app were not driven.

---

### Task 7: Fixes from the second review

Added on 2026-12-23, after Task 6 was built and a second review looked at its commits (`132c548..ed6c9bc`). That review found no file read or written outside `itl_cards/<a>/<b>`, the twins agreeing on 33,000 random cases, and 200,000 made places all accepted. It found that matching by name is still wrong as soon as file names carry a number or another word, and some smaller points. The matching rule of Task 6 was wrong, not its build. Same branch, same pull request. Every point is decided.

The reviewer's scripts and screenshots are in `...\scratchpad\review10\` (`match_cases.py`, `b1.py` to `b5.py`, `badpics.py`, `shots\`). Copy what helps; do not run them from there.

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `nodes/card_draw.py`, `web/js/card_deckbuilder.js`, `web/js/card_pictures.js`, `README.md`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs`

#### Part A: match by name, the third rule (must be fixed before the merge)

Reason: the second pass of Task 6 took the first file in order that held any key. Cards `001` "Goblin King" and `002` "Goblin" with `001_goblin-king.png` and `002_goblin.png` both got the king, although that is the README's own pattern. "Goblin" and "Dark Goblin" with the names ComfyUI's Save Image writes (`goblin_00001_.png`, `dark_goblin_00001_.png`) both got the dark one. This rule replaces A2 of Task 6. It was run as a prototype against the 38 cases below and against the 20 cases the repo has; all 38 pass.

- [ ] **A1: Cases first.** The shared list `match` of `tests/card_cases.json` becomes the 38 cases below, plus the cases that are there now. A case says `matched` and `open` outright (the tests compare them with the report), because a card that had its picture before counts in neither; a case of the old list gets them added. Three cases of the old list change their result, as meant:
  - "Drake" with `drakes.png`, `old_drake_2.png`, `drake 3.png` now gets `drake 3` (fewer words left over).
  - id `12`, name "Moon" with `moon.png`, `12.png` now gets `12` (an equal id before an equal name).
  - the id of one letter outside the first plane with a file of exactly that name now gets it (an equal name counts at any length).

```json
[
  {"what": "exact names", "cards": [{"name": "Goblin"}, {"name": "Goblin King"}], "files": ["goblin-king.png", "goblin.png"], "name_column": null, "cells": ["goblin", "goblin-king"], "matched": 2, "open": 0},
  {"what": "exact beats holding", "cards": [{"name": "Drake"}], "files": ["cinderwing-drake.png", "drake.png"], "name_column": null, "cells": ["drake"], "matched": 1, "open": 0},
  {"what": "holding when alone", "cards": [{"name": "Drake"}], "files": ["cinderwing-drake.png"], "name_column": null, "cells": ["cinderwing-drake"], "matched": 1, "open": 0},
  {"what": "no part of a word 1", "cards": [{"name": "Elf"}], "files": ["self-portrait.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1},
  {"what": "no part of a word 2", "cards": [{"name": "Orc"}], "files": ["sorcerer.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1},
  {"what": "no part of a word 3", "cards": [{"name": "Ice"}], "files": ["dice.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1},
  {"what": "no part of a word 4", "cards": [{"name": "Ember"}], "files": ["september.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1},
  {"what": "no part of a number", "cards": [{"id": "12"}], "files": ["2012-sun.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1},
  {"what": "name exact beside a number", "cards": [{"id": "12", "name": "Moon"}], "files": ["2012-sun.png", "moon.png"], "name_column": null, "cells": ["moon"], "matched": 1, "open": 0},
  {"what": "id as a whole part", "cards": [{"id": "12"}], "files": ["12-moon.png"], "name_column": null, "cells": ["12-moon"], "matched": 1, "open": 0},
  {"what": "the card's name is longer", "cards": [{"name": "Cinderwing Drake, the Red"}], "files": ["cinderwing-drake.png"], "name_column": null, "cells": ["cinderwing-drake"], "matched": 1, "open": 0},
  {"what": "by title", "cards": [{"number": "VI", "title": "The River"}], "files": ["river-vision.png", "the-river.png"], "name_column": null, "cells": ["the-river"], "matched": 1, "open": 0},
  {"what": "the name column, without it", "cards": [{"question": "Blue Moon"}], "files": ["blue-moon.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1},
  {"what": "the name column", "cards": [{"question": "Blue Moon"}], "files": ["blue-moon.png"], "name_column": "question", "cells": ["blue-moon"], "matched": 1, "open": 0},
  {"what": "the name column, card with an id", "cards": [{"id": "077", "question": "Blue Moon"}], "files": ["blue-moon.png"], "name_column": "question", "cells": ["blue-moon"], "matched": 1, "open": 0},
  {"what": "the name column is not used beside a name", "cards": [{"name": "Sun", "question": "Blue Moon"}], "files": ["blue-moon.png"], "name_column": "question", "cells": [""], "matched": 0, "open": 1},
  {"what": "task 1", "cards": [{"id": "001", "name": "Cinderwing Drake"}, {"id": "004", "name": "Lantern of the Hollow"}, {"id": "007", "name": "Paladin"}, {"id": "009", "name": "Ghost"}, {"id": "010", "name": "Kept", "art": "art"}], "files": ["001_cinderwing-drake.png", "007.png", "art.png", "Lantern of the Hollow.jpg"], "name_column": null, "cells": ["001_cinderwing-drake", "Lantern of the Hollow", "007", "", "art"], "matched": 3, "open": 1},
  {"what": "review 2a: id and name", "cards": [{"id": "001", "name": "Goblin King"}, {"id": "002", "name": "Goblin"}], "files": ["001_goblin-king.png", "002_goblin.png"], "name_column": null, "cells": ["001_goblin-king", "002_goblin"], "matched": 2, "open": 0},
  {"what": "review 2b: Save Image names", "cards": [{"name": "Goblin"}, {"name": "Dark Goblin"}], "files": ["dark_goblin_00001_.png", "goblin_00001_.png"], "name_column": null, "cells": ["goblin_00001_", "dark_goblin_00001_"], "matched": 2, "open": 0},
  {"what": "review 2c: a word in front", "cards": [{"name": "Goblin"}, {"name": "Goblin King"}], "files": ["art_goblin-king.png", "art_goblin.png"], "name_column": null, "cells": ["art_goblin", "art_goblin-king"], "matched": 2, "open": 0},
  {"what": "review 2c: a word behind", "cards": [{"name": "Goblin"}, {"name": "Goblin King"}], "files": ["goblin-king-v2.png", "goblin-v2.png"], "name_column": null, "cells": ["goblin-v2", "goblin-king-v2"], "matched": 2, "open": 0},
  {"what": "review 2d: numbered variants", "cards": [{"id": "01", "name": "Goblin"}, {"id": "02", "name": "Ogre"}], "files": ["goblin-01.png", "goblin-02.png", "ogre-01.png", "ogre-02.png"], "name_column": null, "cells": ["goblin-01", "ogre-02"], "matched": 2, "open": 0},
  {"what": "an equal name before a longer one", "cards": [{"id": "01"}], "files": ["01.png", "x-01.png"], "name_column": null, "cells": ["01"], "matched": 1, "open": 0},
  {"what": "ids of one character, exactly", "cards": [{"id": "1"}, {"id": "2"}, {"id": "3"}, {"id": "4"}, {"id": "5"}, {"id": "6"}, {"id": "7"}, {"id": "8"}, {"id": "9"}, {"id": "10"}, {"id": "11"}, {"id": "12"}], "files": ["1.png", "2.png", "3.png", "4.png", "5.png", "6.png", "7.png", "8.png", "9.png", "10.png", "11.png", "12.png"], "name_column": null, "cells": ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"], "matched": 12, "open": 0},
  {"what": "a number is a number", "cards": [{"id": "1"}, {"id": "2"}, {"id": "010"}], "files": ["001.png", "002.png", "10.png"], "name_column": null, "cells": ["001", "002", "10"], "matched": 3, "open": 0},
  {"what": "a short id is not looked for inside a name", "cards": [{"id": "1", "name": "Axe"}], "files": ["goblin-1.png", "sword_00001_.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1},
  {"what": "the picture of another card is left alone", "cards": [{"name": "Goblin"}, {"name": "Goblin King"}], "files": ["goblin-king.png"], "name_column": null, "cells": ["", "goblin-king"], "matched": 1, "open": 1},
  {"what": "the picture of another card is left alone, the other way", "cards": [{"name": "Dark Knight"}, {"name": "Knight"}], "files": ["knight.png"], "name_column": null, "cells": ["", "knight"], "matched": 1, "open": 1},
  {"what": "without its owner it is taken", "cards": [{"name": "Dark Knight"}], "files": ["knight.png"], "name_column": null, "cells": ["knight"], "matched": 1, "open": 0},
  {"what": "two cards of one name share an equal name", "cards": [{"name": "Forest"}, {"name": "Forest"}], "files": ["forest.png"], "name_column": null, "cells": ["forest", "forest"], "matched": 2, "open": 0},
  {"what": "two cards of one name take turns", "cards": [{"name": "Forest"}, {"name": "Forest"}, {"name": "Forest"}], "files": ["forest-1.png", "forest-2.png"], "name_column": null, "cells": ["forest-1", "forest-2", "forest-1"], "matched": 3, "open": 0},
  {"what": "a picture a card has already is tried last", "cards": [{"name": "Forest", "art": "forest-1"}, {"name": "Forest"}], "files": ["forest-1.png", "forest-2.png"], "name_column": null, "cells": ["forest-1", "forest-2"], "matched": 1, "open": 0},
  {"what": "id before name when both are equal names", "cards": [{"id": "001", "name": "Goblin"}], "files": ["001.png", "goblin.png"], "name_column": null, "cells": ["001"], "matched": 1, "open": 0},
  {"what": "the name before an id alone", "cards": [{"id": "01", "name": "Goblin"}], "files": ["goblin-02.png", "ogre-01.png"], "name_column": null, "cells": ["goblin-02"], "matched": 1, "open": 0},
  {"what": "marks of other scripts stay", "cards": [{"name": "\u30d1\u30f3"}, {"name": "\u30d0\u30f3"}], "files": ["\u30d0\u30f3.png", "\u30d1\u30f3.png"], "name_column": null, "cells": ["\u30d1\u30f3", "\u30d0\u30f3"], "matched": 2, "open": 0},
  {"what": "accents of Latin letters go", "cards": [{"name": "Caf\u00e9 \u00dcber"}], "files": ["cafe-uber.png"], "name_column": null, "cells": ["cafe-uber"], "matched": 1, "open": 0},
  {"what": "four letters outside the first plane count as four", "cards": [{"name": "\ud801\udc00\ud801\udc01\ud801\udc02\ud801\udc03 x"}], "files": ["\ud801\udc00\ud801\udc01\ud801\udc02\ud801\udc03.png"], "name_column": null, "cells": ["\ud801\udc00\ud801\udc01\ud801\udc02\ud801\udc03"], "matched": 1, "open": 0},
  {"what": "three such letters are too short for that", "cards": [{"name": "\ud801\udc00\ud801\udc01\ud801\udc02 x"}], "files": ["\ud801\udc00\ud801\udc01\ud801\udc02.png"], "name_column": null, "cells": [""], "matched": 0, "open": 1}
]
```

- [ ] **A2: `slug` keeps the marks of other scripts** (twins, shared list `slug`). Reason: it dropped every mark, so `パン` and `バン` were one name, and Hindi and Thai words lost their vowels. New rule: Unicode form NFKD; the marks U+0300 to U+036F go (the accents of Latin, Greek and Cyrillic letters); lower case; `ß` becomes `ss`; Unicode form NFC; every run of characters that are not letters, digits or marks (categories L, N, M) becomes `-`; outer `-` go. The case `プー` in the list changes to give `プー`; add `パン` and `バン` (two results), `Việt Nam` (`viet-nam`) and a Hindi word that keeps its vowel signs. Every other case keeps its result.
- [ ] **A3: The rule,** in both languages. Signature and report as they are. Lengths are counted by code point. The **parts** of a name are its `slug` cut at `-`.
  - **The keys of a card:** its id key, the `slug` of `id`; and its name keys, the `slug` of `name` and of `title`, and of its `name_column` value when it has neither a name nor a title. Empty ones and doubles are left out; a name key that equals the id key is left out.
  - **A file belongs to a card** when its `slug` equals one of that card's keys. A file that belongs to another card of the deck is never given for less than an equal name (grades 2 and 1 below). Every card of the deck counts here, also one that has its picture already.
  - **A picture is used** when a card of the deck has it in this column, before the match or by it.
  - **For each card with an empty cell, every file gets a rank; the highest wins, and among equals the first in the list.** No file with a rank: the card stays without.
    - **Grade 3, the same name.** The file's `slug` equals the id key: `(3, 2)`. It equals a name key: `(3, 1)`. Both are only digits and the same number (`1` and `001`): `(3, 0)`.
    - **Grade 2, the file holds a key.** A key of 2 or more characters stands in the file's parts as one run. Rank `(2, how many keys it holds, 1 when a name key is among them, 1 when the picture is not used yet, minus the number of the file's parts that no held key covers)`.
    - **Grade 1, a name key holds the file.** The file's `slug` has 4 or more characters and its parts stand as one run in a name key of 4 or more characters. Rank `(1, 1 when not used yet, the number of the file's parts)`.
  - The prototype's core, as the reference; where these words and the cases differ from your reading, the cases decide:

```python
DIGITS = set("0123456789")


def is_number(s):
    return s != "" and set(s) <= DIGITS


def holds(big, small):
    """Whether the parts `small` stand in `big` as one run; gives the place of the first such run, or -1."""
    n = len(small)
    for i in range(len(big) - n + 1):
        if big[i:i + n] == small:
            return i
    return -1


def keys_of(card, name_column):
    def blank(v):
        return slug(v) == ""
    ident = slug(card.get("id"))
    names = [slug(card.get("name")), slug(card.get("title"))]
    if blank(card.get("name")) and blank(card.get("title")) and name_column:
        names.append(slug(card.get(name_column)))
    names = [k for i, k in enumerate(names) if k and k not in names[:i]]
    return ident, [k for k in names if k != ident]


def match_by_name(cards, column, files, name_column=None):
    names = [f["name"] if isinstance(f, dict) else f for f in files]            # in the order of the list
    slugs = [slug(stem(n)) for n in names]
    parts = [s.split("-") for s in slugs]
    all_keys = [keys_of(c, name_column) for c in cards]
    # a file that is the exact name of a card belongs to that card: no other card gets it for a partial fit
    owners = {}
    for ci, (ident, ns) in enumerate(all_keys):
        for fi, s in enumerate(slugs):
            if s and (s == ident or s in ns):
                owners.setdefault(fi, set()).add(ci)
    used = {slug(c.get(column)) for c in cards if slug(c.get(column))}
    out, matched, still = [], 0, 0
    for ci, card in enumerate(cards):
        card = dict(card)
        if slug(card.get(column)) == "":
            ident, ns = all_keys[ci]
            best = None                                                       # (rank tuple, -place in the list)
            for fi, s in enumerate(slugs):
                if not s:
                    continue
                rank = None
                if s == ident:
                    rank = (3, 2, 0, 0, 0)
                elif s in ns:
                    rank = (3, 1, 0, 0, 0)
                elif is_number(s) and is_number(ident) and int(s) == int(ident):
                    rank = (3, 0, 0, 0, 0)
                elif fi not in owners or owners[fi] <= {ci}:
                    free = 0 if s in used else 1
                    held = [k for k in ([ident] if len(ident) >= 2 else []) + [k for k in ns if len(k) >= 2]
                            if holds(parts[fi], k.split("-")) >= 0]
                    if held:
                        covered = set()
                        for k in held:
                            at = holds(parts[fi], k.split("-"))
                            covered.update(range(at, at + len(k.split("-"))))
                        rank = (2, len(held), 1 if any(k in ns for k in held) else 0, free, -(len(parts[fi]) - len(covered)))
                    elif len(s) >= 4 and any(len(k) >= 4 and holds(k.split("-"), parts[fi]) >= 0 for k in ns):
                        rank = (1, free, len(parts[fi]), 0, 0)
                if rank is not None and (best is None or (rank, -fi) > best):
                    best = (rank, -fi)
            if best is not None:
                card[column] = stem(names[-best[1]])
                used.add(slug(card[column]))
                matched += 1
            else:
                still += 1
        out.append(card)
    return out, {"matched": matched, "open": still}
```

- [ ] **A4: It must stay quick.** 5,000 cards with 2,000 files took 2.4 s before this change. Do not compare every card with every file part by part: index the files by their parts once, and look only at the files that share a part with a key. Measure 2,000 with 2,000 and 5,000 with 2,000 in the browser and in Python; more than 3 s in the browser is a finding to report.
- [ ] **A5: A random comparison of the twins,** your own: at least 20,000 calls with names made of few words, ids of one to three digits, files with numbers and extra words, letters of other scripts; result and report must be the same.
- [ ] **A6: README,** "Match pictures to cards by name": a picture named exactly like a card's id, name or title is taken first; then one whose name holds them as whole words, the more of them the better and with the fewest other words; a picture that is another card's exact name is left to that card; cards of one name take turns among numbered pictures. Three sentences, with `001_cinderwing-drake.png` and Save Image's `goblin_00001_.png` as the examples.

#### Part B: the line about missing copies tells the truth

Reason: the set of missing copies was only cleared for files that were uploaded. After the copies had been put back by hand, ⟳ said "3 unchanged" but the line stayed and the pictures stayed broken until the page was loaded again. And for a picture that is gone from the folder and from `input`, the line kept promising "⟳ brings them back".

- [ ] **B1:** every read asks about every listed file that was not uploaded in it (the `HEAD` questions of Task 6, C2, now also for the files that are gone from the folder). What is there is no longer missing, and its pictures are shown again (`showAgain`). What is not there and was not uploaded stays missing.
- [ ] **B2: Two lines, never a wrong one.**
  - Before any read, when a picture failed to load and ComfyUI answered 404: `Some copies are missing in ComfyUI's input folder. ⟳ brings them back.` (as now).
  - After a read, while copies are still missing: `2 pictures are in neither the folder nor ComfyUI's input folder any more: drake.png, moon.png.` With one: `1 picture is in neither …: drake.png.` The first three names, then `and 4 more`. Their cards keep their values and are marked.
- [ ] **B3: One question per file, not per key.** The answer for a file is kept until the next read; a listed file that is no picture caused a `HEAD` at every typed key.
- [ ] **B4:** `fileUrl` gives `null` for a file name that fails `isPictureName`, as it does for a place that fails its check. Reason: a name put into `node._cardDeck` by code was asked for.

#### Part C: single pictures and folders

- [ ] **C1: A first folder keeps the single pictures.** Reason: four pictures added with "Add single pictures…" left the list when a folder was chosen afterwards, with the sentence "The 4 pictures of the folder chosen before are no longer listed", though no folder had been chosen; and it only happened when the folder was not called like the column.
  - A part that was made by single pictures has an empty `folder` (shown as `single pictures` in the line). `read_deck` takes an empty `folder`.
  - Choosing a folder for such a part is the first folder: its files join the list, the singles stay in it, the place stays the part's place, and the part gets the folder's name. No sentence about a folder before.
  - "Another folder starts the list anew" (Task 6, C3) is for a part whose `folder` is not empty.
- [ ] **C2: ⟳ that has to ask follows the same rule as "Choose folder…".** Reason: when ⟳ had to open the dialog and another folder was picked, its pictures were written over the old copies. The same folder (by the remembered handle where there is one, else by its name) is read again; another folder starts the list anew in a place of its own, with the sentence of C3.
- [ ] **C3: `addSingles` compares names without regard to case.** `A.png` added when `a.png` is listed takes that entry's place, under the new name: on Windows they are one file.

#### Part D: an import during a copy

- [ ] **D1:** the folders an import keeps are looked up when the cards are replaced, not when Import was pressed. Reason: with the question "Replace the 3 cards?" open while a first folder was being copied, the import left `pictures` empty and 25 copied pictures were unknown to the deck.

#### Part E: no file of the deck's folder stops the run

- [ ] **E1: Test first,** in `tests/test_card_draw.py`: a listed file for which the opening raises `RuntimeError` (monkeypatch `Image.open`, or a damaged AVIF if one can be made small) gives the warning of Task 6, F2, and the card is made.
- [ ] **E2:** for a picture or icon from the deck's folder, **any** `Exception` while it is opened and decoded is that warning. Reason: Pillow raised `RuntimeError` for damaged AVIF files with a `.png` ending (140 of 60,000 damaged files), and `struct.error` before; the list of kinds will never be complete. A sample of the pack keeps the exceptions it has.

#### Part F: small things

- [ ] **F1:** a held Enter key does not choose in the picker (`e.repeat`). Reason: the repeats of the key that opened the picker reached the search and replaced the picture.
- [ ] **F2:** a shared case in `match` for a card with an id and no name and title, matched by its name column (it is among the 38).

#### Part G: close the task

- [ ] **G1: Run everything** (`python -m pytest -q`, all `node tests/js/*.check.mjs`, the tests inside ComfyUI), and commit and push per part.
- [ ] **G2: Check in the browser,** without a window, the folder dialog replaced as before, one screenshot per point:
  1. Cards `001` "Goblin King" and `002` "Goblin" with `001_goblin-king.png`, `002_goblin.png`: each its own. "Goblin" and "Dark Goblin" with `goblin_00001_.png`, `dark_goblin_00001_.png`: each its own. Cards with the ids 1 to 12 and files `1.png` to `12.png`: all twelve.
  2. A deck without its copies: the line shows. Put the copies back into the test `input` folder by hand; ⟳: the line goes and the pictures show, without loading the page again.
  3. A listed picture that is gone from the folder and from `input`; ⟳: the second line names it.
  4. Four single pictures for Art, then a folder `pics` for Art: the four are still listed, no sentence about a folder before.
  5. ⟳ after the remembered folder was forgotten (clear the page's IndexedDB), with another folder picked: a place of its own, the old copies untouched.
  6. Import with its question open while a folder is being copied; answer it after the copying: the folder is in the deck.
  7. Hold Enter on a picture cell for a second: the picture is the same afterwards.
  8. The seven steps of the issue's "Check in the browser" still pass.
- [ ] **G3: A comment on pull request 36** with what this task changed, the test output, the speed of matching, and what was left. No new pull request, no merge.

**Known and left:** without the browser's folder dialog, another folder of the same name cannot be told from the same folder. A card whose title equals another card's name gets that card's picture. `1`, `01` and `001` are the same number only for a file whose whole name is a number. No automated test covers `missingCopies`, `isSameFolder`, `noteMissing`, `chooseFolder` and `bringIn`; they are checked in the browser. ⟳ with 2,000 listed files asks 2,000 questions and takes about 6 s.

---

### Task 8: Where plan 05 ended (done)

Written on 2026-12-23, for the record. Nothing here is left to do.

- **Tasks 1 to 5** were built in four commits (`7f03f88` to `46aeddc`), **Task 6** in eight (`bbc1c52` to `86a4549`), **Task 7** in seven (`537ca7f` to `c55aa94`).
- **Two reviews.** Neither could make the page or Python read or write outside `itl_cards/<a>/<b>`. The first found the matching by name and the places of the copies wrong; the second found the matching still wrong for file names with numbers or other words. Both times the rule in this plan was wrong, not the build.
- **The third rule for matching** (Task 7, Part A) was run as a prototype against 38 cases before it was written down. After the build, the repo's `match_by_name` and the prototype gave the same cells on 40,000 random decks and folders (my run) and on 80,000 (the builder's); Python and JavaScript agreed on the same 80,000.
- **Changed by me after the builder's rounds,** in `ed6c9bc` and `ae1bea8`:
  - The folder's part of a place always ends in a hash of the column and the folder's name, and another folder of the same name for the same column gets a place of its own.
  - Enter in the picker's search does nothing when no picture is found. (E3 of Task 6 let it empty the cell.)
  - `slug` also takes out the marks that only say how a sign looks (variation selectors, the marks of symbols): a card called "❤️ Ace" found `ace.png` no more.
  - For single pictures the line about missing copies names "Add single pictures…", not ⟳.
- **Checked at the end:** `python -m pytest -q` 753 passed, 8 skipped; all eight `tests/js/*.check.mjs` pass (card_core 63); 25 passed inside ComfyUI. The `slug` twins agree on 30,000 random texts with marks, selectors and emoji.
- **Speed:** matching 5,000 cards with 2,000 files takes under half a second in the browser (2.4 s before Task 7, 7.3 s before Task 6).
- **In the browser:** every check ran without a window, with the folder dialog replaced by real folders of the browser's own file system.
- **Not checked by anyone:** the system's real folder dialog, a real Firefox, the ComfyUI desktop app.
- What the later plans need from this one is in the shared file, under "Plan 05".
