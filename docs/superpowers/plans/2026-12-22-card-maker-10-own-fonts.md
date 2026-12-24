# Your Own Fonts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A layout can use the user's own font files: brought in from the Layout node, kept in ComfyUI's user folder, used by the draft and by the finished card; a layout that names a font that is not there still makes cards and says what is missing.

**Architecture:** A layout names font files per role and does not carry them. Python looks a file up in the pack's `web/cards/fonts/` and then in `user/default/itl/cards/fonts/`; the page loads the same files (the user's through the userdata API). What a layout needs and what is missing are pure functions with twins. A missing file never stops a run: the role is drawn with the pack's body font and the report says so.

**Tech Stack:** Python, Pillow, ES modules, the browser's `FontFace`, ComfyUI's userdata API.

**Spec:** `docs/issues/2026-12-22-card-maker-10-own-fonts.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-own-fonts`, cut from the milestone branch `feature/card-maker`. **Needs:** plan 02 merged.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- Own fonts live in `ComfyUI/user/default/itl/cards/fonts/`, written through the userdata API. No server route.
- A font file name is a plain name ending in `.ttf` or `.otf`; a name with a path is refused.
- **A font that is not found does not stop the run** (this replaces the `ValueError` of plan 01 for a missing file): the role is drawn with `EBGaramond[wght].ttf` of the pack, and one warning of the kind `font` names the role, the file and the two folders. A role that no font is given to still raises.
- No fonts are fetched from the web, and fonts installed in Windows are not read.
- The sentence about licences from the issue stands in the panel.

## Review Focus

1. A font file that is no font (a renamed text file), an empty file, a 40 MB file: refused in the page with a sentence before it is stored (over 10 MB, or the browser cannot load it); in Python a file that cannot be opened counts as not found. Tasks 2 and 3.
2. Two layouts that name the same font file with different capitals, and a file replaced by another of the same name: found without regard to case; the draft and the next run show the new file. Tasks 1 and 3.
3. A static font without a bold file and a text with `**bold**`, a role without an italic file and italic text, and a variable font without a weight axis: drawn regular, one warning per card and role, not one per word. Task 2.
4. A layout exported to another machine where its fonts are missing: it opens, shows the line with the missing files, makes cards in the body font, and is right again once the files are added, without a restart. Tasks 2 and 3.
5. More than one ComfyUI user: Python reads the folder of the user `default`; the page says so when it runs as another user. Task 3.

## Brought in line with plans 01 to 09 and 11 to 13

Written on 2026-12-24, before the build, against the code of `feature/card-maker` after plan 09 (`de13522`). Where this section and a task below disagree, this section holds. Every point is decided; the prototypes behind them are in `E:\AI\ideas\trading-card-game-with-comfyui\11_milestone\drafts\proto\p10\` (`axes.py`, `mem.py`, `mem2.py`, `share.py`).

### What was checked and holds

- `read_layout` keeps `fonts` as the layout has it: an object of roles, each an object of file names (at most 50 roles, 200 characters a name). Nothing changes there.
- `app.api.storeUserData(path, blob, { overwrite: true, stringify: false, throwOnError: true })` stores a binary file (the Prompt Builder stores its template pictures so); `getUserData(path)` gives a `Response`, so `.arrayBuffer()`; `listUserDataFullInfo(dir)` gives `path`, `size`, `modified`. `files` of `web/js/card_ui.js` is for `.json` texts; the fonts get their own three small functions beside it.
- The server reads the user `default` unless ComfyUI runs with `--multi-user`; the page's user is `app.api.user` (empty or `default` in the usual case).
- The Print Sheet takes finished pictures and the Layout's `sketch` has no text: nothing to do in either.

### 1. A font's axes are read from its bytes, by a twin (new in Task 1)

`font_axes(data)` in `nodes/card_core.py`, `fontAxes(bytes)` in `web/js/card_core.js`: the tags of the variation axes in the file's own order, e.g. `["opsz", "wght"]`; `[]` for a static font; `None` / `null` when the bytes are no single TrueType or OpenType font (the first four bytes are `00 01 00 00`, `OTTO` or `true`; a collection `ttcf`, `wOFF`, `wOF2` and everything else is none). It reads the table list (at most 512 tables), finds `fvar`, and reads at most 64 axes; whatever points outside the bytes gives `None`. It never raises.

Reason: the page has to know as well as Python whether a font can be made bold, or the deck check and the run say different things of the same card; the browser's `FontFace` does not tell. And `_set_weight` goes by the axis *name* "Weight" today and sets the only axis of a one-axis font whatever it is: a font with only a width axis would get its width set to 700.

Checked: on 345 files (the pack's five and Windows' own) the list has the length and the order of Pillow's `get_variation_axes()` (Inter: `opsz`, `wght`; Segoe UI Variable: `wght`, `opsz`); 15 collections give `None`; 3,000 cuts of a font and 20,000 random blobs give `None` without an error.

- `_set_weight(font, weight, axes)` sets the axis at the place of `"wght"` in `axes` and leaves a font without one as it is. A weight outside the axis' range is taken by FreeType (5000 gave the heaviest).
- Tests in both languages: the pack's four variable fonts and the static one by their real files; a collection head, `wOFF`, `wOF2`, an empty file, a text, a file cut after its table list, a table list that points at an `fvar` outside the bytes.

### 2. Which file a role draws with: one rule, a twin (new in Task 1)

`role_files(files, present)` / `roleFiles(files, present)`: `files` is the role's object from the layout, `present` the names that are there, the pack's first, then the user's, each in code point order. It gives `{"regular", "italic", "bold", "missing"}`: the names as they are spelled in `present` (or `""`), and `missing` as a list of `[slot, name]`.

- A name is looked up exactly first, else without regard to the case of the letters A to Z only. Reason: that is the same in both languages and on every disk; Unicode case tables differ between Python and the browsers.
- A name that fails `font_file_ok` is never found (it is in `missing` as it stands). **No name from a layout is ever made into a path:** Python opens only what its own listing of the two folders holds, so a name with a path, a drive or a device name of Windows reaches no file. This replaces the `ValueError` "must be a plain file name" of Task 2 and its test line: a layout with such a name makes cards like one whose font is not there.
- **What is missing counts as not named.** A missing `italic` or `bold` file leaves the role without one (it is drawn as point 4 says). A missing or unnamed `regular` file is `FALLBACK_FONT`. A role that is not among the layout's fonts still raises in Python and warns in the page, as today.
- `font_file_ok(name)`: a text of 1 to 200 characters that ends in `.ttf` or `.otf` (any case), has something in front of the ending, does not begin with a dot, and holds none of `/ \ : * ? " < > |` and no character below U+0020. The bad list of the plan's test gets: `"x\n.ttf"`, `"a*b.ttf"`, a name of 201 characters.
- `PACK_FONTS` is pinned in both core files (the five names) with a test that it is the `.ttf` files of `web/cards/fonts/`: the page cannot list that folder.

### 3. A missing font is said once, not on every card

A font that is not there is a thing of the layout. On every card it would paint a deck of 60 yellow, fill the report with 60 long lines and bury what is wrong with single cards.

- **Python:** `Fonts.notes` is a list of sentences, each once. `render_card(..., fonts=None)`: with a `Fonts` handed in, the notes stay with the caller; without one it makes its own and appends each note as `{"field": "", "kind": "font", "message": ...}`, so a lone call loses nothing. The Composer hands one in (point 5) and puts the notes **first** in the report's lines and into the `notes` of the report for the page.
- **The sentences** (role and file in straight double quotes):
  - `The font file "<file>" of the role "<role>" was not found: the role is drawn in the pack's body font.`
  - `The italic font file "<file>" of the role "<role>" was not found: the role is drawn without an italic file.` (and `bold`)
  - `... is no font that can be read: ...` in place of `was not found` when the file is there and `font_axes` gives `None` or Pillow cannot open it.
  - Behind them, once: `Fonts are looked for in <pack folder> and <user folder>. Add your own with "Fonts…" in ITL Card Layout.`
- The plan's test `report.startswith("\u26A0")` holds: each note line begins with the warning sign.
- **The page:** `missingFont` no longer warns on a card for a file that is not there; the draft uses what `roleFiles` gives. It still warns for a role that is not among the fonts. `loadFonts(layout)` resolves to `{ missing }` with `missing` as `[{ role, slot, file }]`; the callers that ignore the result today (in `web/js/card_layout.js` and `web/js/card_deckbuilder.js`) stay as they are.
- **Where it is said:** the Layout node's line under the file bar (Task 3, Step 3); a chip of its own in the Deckbuilder, `⚠ 2 fonts missing`, with the names as its tooltip; the Composer's report. `cardReasons` and the counts of plan 06 are not touched.

### 4. Bold and italic without their files: the sentences of plan 13, once per field

One form for all, as plan 13 settled it for italic (`check_italic`, once per field through `warn`). The plan's `The role "<role>" has no bold font; bold words are set regular.` and "once per card and role" are replaced.

| The words are | The role has | Drawn with | Said on the card |
|---|---|---|---|
| bold | a `bold` file | that file | nothing |
| bold | no `bold` file, `wght` in the regular file | the regular file at 700 or the field's weight if larger | nothing |
| bold | neither | the regular file | `the font "<role>" has no bold file and no weight to raise, so nothing in it is drawn bold` |
| italic | an `italic` file | that file | nothing |
| italic | none | the regular file | `the font "<role>" has no italic file, so nothing in it is drawn italic` (as today) |
| both | an `italic` file with `wght` | that file at the weight of bold | nothing |
| both | an `italic` file without `wght` | that file | `the italic file of the font "<role>" has no weight to raise, so bold italic words are drawn italic` |
| both | no `italic` file | as bold | the italic sentence, and the bold one when that row says so |

- Only marked words are meant. A field whose own weight is 600 or more with a font that cannot do it is drawn as it is and says nothing: the draft shows it.
- The page draws the same and says the same: `face()` of `web/js/card_draw.js` asks `card_ui.js` for the role's files and their axes. A family is registered with the weight range "1 1000" as today, so the browser makes no false bold of its own.
- The plan's `test_bold_and_italic_without_their_files` holds with these sentences (two messages for one field).

### 5. One `Fonts` for a run, and fonts opened from the path

Today every card makes its own `Fonts`, so every card opens its fonts again. With own fonts it would also list two folders and read the files for their axes once per card.

- The Composer makes one `Fonts(lay, [pack fonts, user_font_dir()])` per run and passes it to every `render_card`. Measured on the five starters, 40 cards each: 3.9 to 6.2 s become 3.0 to 4.1 s for four of them (the fifth was within the noise of the machine), and 120 to 220 openings become 3 to 7.
- `Fonts` lists each folder once (`os.scandir`, files that end in `.ttf` or `.otf`; a folder that is not there is empty), reads each file it uses once for `font_axes`, and tries it once with Pillow. 2,000 files are listed in 6 ms.
- **Fonts are opened from their path, never from bytes held in memory.** Measured: 512 sizes of a 0.9 MB font opened from bytes cost 470 MB, of a 22 MB font 11 GB; Pillow copies the bytes for every size. On Windows it does the same by itself when the path has a letter outside ASCII (128 sizes of a 22 MB font: 5.6 GB).
- So the kept sizes have a budget: `Fonts` keeps a font object while the file sizes of all kept ones are at most 128 MB together, and always the last 4; the oldest goes first. A usual run keeps 3 to 7.
- Test: a `Fonts` with a budget of two file sizes keeps drawing right through 20 sizes and holds at most 4 objects.

### 6. A changed font folder makes the cards again

A font added later, or replaced by another of the same name, changes the cards and none of the Composer's inputs. And the layout is wired, so the fingerprint cannot know which fonts it names.

- `fingerprint_inputs` of the Composer adds the state of the whole user font folder: name, size and time of every `.ttf` and `.otf` file, sorted (`_fonts_on_disk()`, beside `_pictures_on_disk`). Test: a file added, replaced and removed each changes the fingerprint; no folder is the same as an empty one.
- The page: when a font is stored, the fonts are loaded again (a new family name per load of a file, so no measuring kept for the old one is used), every Layout node and Deckbuilder draws again, and the Deckbuilder forgets what runs said of its cards, as `showAgain` does. The key of a run (`runKey`) is not changed.
- A file replaced outside the page is used by the next run; the draft shows it after the Fonts panel was opened or the page was loaded again. The page lists the user's folder when it is loaded, when the panel opens, after storing, and when a layout names a file it does not know (at most once in 5 s), not at every change of the layout.

### 7. Storing a font (Task 3)

`storeFont(file)` refuses, each with its sentence in the status line:
- a name that fails `fontFileOk`: `"<name>" is no font file name: it must end in .ttf or .otf and be a plain name.`
- a name of the pack, without regard to case: `"<name>" is a font of the pack. Give your file another name.`
- more than 10 MB: `"<name>" has <n> MB; a font file can have 10 MB at most.`
- bytes for which `fontAxes` gives `null`: `"<name>" is no TrueType or OpenType font (collections and web fonts are not taken).`
- a file the browser cannot load as a `FontFace`: `"<name>" cannot be read as a font.`

A name that is there asks before it is overwritten. Check in the browser that a name with a blank, `#`, `%`, `+`, `&`, an umlaut and a CJK letter is stored and read back; if one of them is not, `font_file_ok` refuses that character in both languages and the README names it.

The lists of the panel hold the pack's fonts, then at most 300 of the user's in name order, with `The folder holds <n> font files; the first 300 are listed.` when there are more; a file the layout names is always in its own list, as `<name> (missing)` when it is not there, so opening the panel changes nothing by itself.

### 8. Tasks, changed

- **Task 1** also makes `font_axes`, `role_files`, `PACK_FONTS` with their twins and shared cases in `tests/card_cases.json` (`font_names`, `role_files`). `missing_fonts(layout, present)` gives the file names of `role_files(...)["missing"]` over all roles, each once.
- **Task 2:** `Fonts.warnings` of the plan is `Fonts.notes` (point 3); the `ValueError` for a name with a path is gone (point 2); `test_a_missing_font_is_a_sentence` of plan 01 is rewritten, not deleted: the role that is not there still raises. `user_font_dir()` as written. Add `_fonts_on_disk` (point 6) and the one `Fonts` per run (point 5).
- **Task 3:** as written, with points 3, 6 and 7. The chip in the Deckbuilder is in `web/js/card_deckbuilder.js` (add it to the files of the task).
- **Task 4:** checks on screen run without a window, in both node designs, with a screenshot each. The "own" font is one of the pack's under another name; the static one is `BebasNeue-Regular.ttf` under another name. Nothing is downloaded. Firefox stays untried and is named as such.

### Review Focus, added

6. A run of 5,000 cards with an own font: no folder is listed and no font file is read per card (count the calls in a test), and the memory does not grow with the number of cards.
7. A layout whose font names are hostile (`../../x.ttf`, `CON.ttf`, `C:x.ttf`, a name of 200 emoji, the same name twice with other capitals): cards are made, each name is in the notes once, no file outside the two folders is opened.
8. The page and Python say the same of the same card: for the four rows of point 4 that say something, the warnings of the draft and of the run are equal, word for word.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | Font file names, what a layout needs, what is missing, changing roles (modify) |
| `nodes/card_draw.py` | `Fonts` looks in two folders and falls back (modify) |
| `nodes/card_nodes.py` | The Composer passes the user's font folder (modify) |
| `web/js/card_ui.js` | `loadFonts` also loads the user's files (modify) |
| `web/js/card_layout.js` | The "Fonts…" panel and the line about missing fonts (modify) |
| `tests/*` | Tests (modify) |
| `README.md` | Fonts in "ITL Card Layout" (modify) |

---

### Task 1: What a layout needs and what is missing

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces (Python; twins in camelCase): `FONT_SLOTS = ("regular", "italic", "bold")`, `FALLBACK_FONT = "EBGaramond[wght].ttf"`, `font_file_ok`, `layout_fonts`, `missing_fonts`.
- Produces (JavaScript only): `setRoleFont(layout, role, slot, file) -> layout` (an empty file removes the slot), `addRole(layout, name) -> layout`, `removeRole(layout, name) -> { ok, layout, error }` (refused while a field uses it), `rolesInUse(layout) -> string[]`.

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_core.py`)

```python
def test_font_file_names():
    for good in ("Almendra-Bold.ttf", "My Font.otf", "Cinzel[wght].ttf", "A.TTF"):
        assert C.font_file_ok(good), good
    for bad in ("../x.ttf", "a/b.ttf", "a\\b.ttf", "x.exe", "", ".ttf", "x.ttf.exe", "C:x.ttf", None, "x.woff2"):
        assert not C.font_file_ok(bad), bad


def test_the_fonts_a_layout_needs_and_lacks():
    lay = _layout("creature-duel")
    assert C.layout_fonts(lay) == ["Cinzel[wght].ttf", "EBGaramond[wght].ttf", "EBGaramond-Italic[wght].ttf"]
    assert C.missing_fonts(lay, ["cinzel[wght].ttf", "EBGaramond[wght].ttf"]) == ["EBGaramond-Italic[wght].ttf"]
    assert C.missing_fonts(lay, C.layout_fonts(lay)) == []
    lay["fonts"]["title"] = {"regular": "Almendra.ttf", "bold": "Almendra-Bold.ttf", "italic": ""}
    assert C.layout_fonts(lay)[:2] == ["Almendra.ttf", "Almendra-Bold.ttf"]
    assert C.FALLBACK_FONT == "EBGaramond[wght].ttf"
```

The JavaScript check gets the same, plus:

```js
t("roles: set a font, add a role, remove one that is not used", () => {
  const lay = layout("creature-duel");
  const a = C.setRoleFont(lay, "title", "regular", "Almendra.ttf");
  assert.equal(a.fonts.title.regular, "Almendra.ttf");
  assert.equal(lay.fonts.title.regular, "Cinzel[wght].ttf");                       // the given layout is not changed
  assert.ok(!("italic" in C.setRoleFont(lay, "body", "italic", "").fonts.body));
  const b = C.addRole(lay, "number");
  assert.deepEqual(b.fonts.number, { regular: lay.fonts.body.regular });
  assert.deepEqual(C.rolesInUse(lay), ["title", "body"]);
  assert.match(C.removeRole(lay, "title").error, /is used by/);
  assert.ok(!("number" in C.removeRole(b, "number").layout.fonts));
});
```

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, `font_file_ok` is not defined.

- [ ] **Step 3: Write the functions in both files**

`layout_fonts`: every file of every role, in the order of the roles and of `FONT_SLOTS`, each once, empty values left out. `missing_fonts`: those of them that `present` does not hold, compared without regard to case. `addRole` gives the new role the regular file of the layout's first role. `rolesInUse`: the `font` of every field that has one, each once, in field order.

- [ ] **Step 4: Run the tests**

Expected: all passed in both languages.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_core.py web/js/card_core.js tests/test_card_core.py tests/js/card_core.check.mjs
git commit -m "feat(cards): which fonts a layout needs and which are missing"
```

---

### Task 2: Python finds own fonts and falls back

**Files:**
- Modify: `nodes/card_draw.py`, `nodes/card_nodes.py`
- Test: `tests/test_card_draw.py`, `tests/test_card_nodes.py`

**Interfaces:**
- Consumes: `font_file_ok`, `FALLBACK_FONT`.
- Produces: `Fonts(layout, font_dirs)` with `Fonts.warnings` (a list of `{"field": "", "kind": "font", "message": str}`, each message once); `render_card` adds them to its warnings; `user_font_dir() -> str` in `nodes/card_nodes.py`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_draw.py
import shutil


def test_an_own_font_is_found_in_the_second_folder(tmp_path):
    shutil.copy(os.path.join(FONT_DIR, "BebasNeue-Regular.ttf"), tmp_path / "MyFont.ttf")
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "myfont.TTF"}                 # found without regard to case
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    assert fonts.get("title", 30).path.endswith("MyFont.ttf") and fonts.warnings == []


def test_a_font_that_is_not_there_falls_back_and_says_so(tmp_path):
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "Nowhere.ttf"}
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    assert fonts.get("title", 30).path.endswith("EBGaramond[wght].ttf")
    fonts.get("title", 40)
    assert len(fonts.warnings) == 1 and fonts.warnings[0]["kind"] == "font"       # said once, not per size
    assert "title" in fonts.warnings[0]["message"] and "Nowhere.ttf" in fonts.warnings[0]["message"]
    (tmp_path / "Broken.ttf").write_text("this is no font", encoding="utf-8")
    lay["fonts"]["title"] = {"regular": "Broken.ttf"}
    assert D.Fonts(lay, [FONT_DIR, str(tmp_path)]).get("title", 30).path.endswith("EBGaramond[wght].ttf")
    lay["fonts"]["title"] = {"regular": "../Cinzel[wght].ttf"}
    with pytest.raises(ValueError, match="plain file name"):
        D.Fonts(lay, [FONT_DIR]).get("title", 30)
    with pytest.raises(ValueError, match="role.*headline"):
        D.Fonts(layout("creature-duel"), [FONT_DIR]).get("headline", 30)


def test_bold_and_italic_without_their_files(tmp_path):
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "display"}])
    lay["fonts"]["display"] = {"regular": "BebasNeue-Regular.ttf"}                # a static font: no weight axis, no italic
    _, warnings = draw(lay, {"rules": "plain **bold** and **more bold** and *italic* and *more*"})
    messages = [w["message"] for w in warnings if w["kind"] == "font"]
    assert len(messages) == 2 and any("bold" in m for m in messages) and any("italic" in m for m in messages)
    _, warnings = draw(layout("creature-duel"), {"rules": "**bold** and *italic*", "name": "x"})
    assert [w for w in warnings if w["kind"] == "font"] == []                      # the starter's fonts can do both
```

Change `test_a_missing_font_is_a_sentence` of plan 01: a missing file no longer raises (the new test above covers it); the unknown role still does.

```python
# tests/test_card_nodes.py
def test_the_composer_reads_the_users_fonts(tmp_path, monkeypatch):
    import folder_paths
    monkeypatch.setattr(folder_paths, "get_user_directory", lambda: str(tmp_path))
    fonts = tmp_path / "default" / "itl" / "cards" / "fonts"
    fonts.mkdir(parents=True)
    from nodes import card_draw as D
    import shutil
    shutil.copy(Path(D.CARDS_DIR, "fonts", "BebasNeue-Regular.ttf"), fonts / "Mine.ttf")
    lay = json.loads(Path(D.CARDS_DIR, "layouts", "party-quiz.json").read_text(encoding="utf-8"))
    lay["fonts"]["display"] = {"regular": "Mine.ttf"}
    _, _, report = run(layout=json.dumps(lay), deck=json.dumps({"id": "1", "category": "Nature", "question": "Why?", "answer": "so"}))
    assert report.startswith("\u2713")
    lay["fonts"]["display"] = {"regular": "Gone.ttf"}
    _, _, report = run(layout=json.dumps(lay), deck=json.dumps({"id": "1", "category": "Nature", "question": "Why?", "answer": "so"}))
    assert "Gone.ttf" in report and report.startswith("\u26A0")
```

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, a missing font still raises.

- [ ] **Step 3: Write it**

- `Fonts.get`: the file name must pass `font_file_ok`, else `ValueError("The font of the role <role> must be a plain file name: <name>")`. Look in each folder for a file of that name without regard to case. Not found, or `ImageFont.truetype` cannot open it: use `FALLBACK_FONT` from the first folder and add one warning: `The font <file> of the role "<role>" is not in <folder 1> or <folder 2>; the pack's body font is used.`
- Bold: a `bold` file when the role has one; else the weight axis at 700; when the font has no weight axis (`get_variation_axes` raises or names none), the regular file and one warning `The role "<role>" has no bold font; bold words are set regular.` Italic without an italic file: the regular file and one warning in the same form. Each warning once per `Fonts` object.
- `render_card` makes one `Fonts` per call and appends its warnings.
- `user_font_dir()` is `<folder_paths.get_user_directory()>/default/itl/cards/fonts`; the Composer passes `[<pack fonts>, user_font_dir()]`.

- [ ] **Step 4: Run the tests**

Run `python -m pytest -q` and the runner script.
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_draw.py nodes/card_nodes.py tests/test_card_draw.py tests/test_card_nodes.py
git commit -m "feat(cards): own fonts from the user folder, with a fallback that says so"
```

---

### Task 3: The "Fonts…" panel and the draft

**Files:**
- Modify: `web/js/card_ui.js`, `web/js/card_layout.js`

**Interfaces:**
- Consumes: Task 1; `files`, `popover`, `ask`, `assetUrl`; `app.api.storeUserData`, `app.api.getUserData`, `app.api.listUserDataFullInfo`.
- Produces: `loadFonts(layout) -> Promise<{ missing: string[] }>` (it now looks in the pack's fonts, then the user's); `userFonts() -> Promise<string[]>`; `storeFont(file) -> Promise<{ ok, name, error }>`.

- [ ] **Step 1: Loading**

- `userFonts`: the `.ttf` and `.otf` files of `itl/cards/fonts` (as `listTemplateNames` in `web/js/ideogram4_prompt_builder.js` lists a folder).
- `loadFonts`: for each file of `layoutFonts(layout)`: the pack's file when the pack ships one of that name, else the user's, read through `app.api.getUserData` as a blob and registered as a `FontFace`; a file that is in neither, or that the browser cannot load, goes into `missing`, and its role is drawn with the pack's body font. A file is loaded again when its size or date changed (Review Focus 2).
- `storeFont`: refuses a name that fails `fontFileOk`, a file over 10 MB, and a file the browser cannot load as a `FontFace`; then stores it with `app.api.storeUserData("itl/cards/fonts/<name>", file, { overwrite: true, stringify: false, throwOnError: true })`, the way the Prompt Builder stores a template's preview picture.

- [ ] **Step 2: The panel**

A button "Fonts…" beside the Font setting of a field, as the issue shows it:
- one line per role: its name, the three dropdowns `regular`, `italic`, `bold` (first the pack's fonts, then the user's; `italic` and `bold` have an empty entry), and a sample word ("Cinderwing 123") set in that role;
- "+ Add a role" asks for a name (`addRole`); a role that no field uses has a bin (`removeRole`; its error is said in the status line);
- "Add a font file…" picks `.ttf` and `.otf` files; a file of a name that exists asks before it overwrites; the lists and the samples follow at once;
- the sentence: "Give a font away with a layout only when its licence allows it. Fonts under the Open Font License, such as those from Google Fonts, may be passed on; fonts that came with Windows may not."
- when the page does not run as the user `default`: one line, "Fonts are read from the user 'default' when cards are made."
- every change goes through `node._cardLayoutChanged` and reloads the fonts.

- [ ] **Step 3: The line about missing fonts**

After a layout is opened, imported or changed: when `loadFonts` names missing files, a line under the file bar: "This layout uses 2 fonts that are not installed: Almendra-Bold.ttf, Almendra.ttf." with the button "Add a font file…". It goes away when nothing is missing.

- [ ] **Step 4: Commit**

```bash
git add web/js/card_ui.js web/js/card_layout.js
git commit -m "feat(cards): the Fonts panel, own font files, and the line about missing fonts"
```

---

### Task 4: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`, `docs/issues/2026-12-22-card-maker-10-own-fonts.md` (nothing to change if it already says that a missing font does not stop the run)

- [ ] **Step 1: README**

In "ITL Card Layout": roles, your own fonts and where they are kept, what happens when a font is missing, and the sentence about licences.

- [ ] **Step 2: Check on screen (BenQ)**

The four steps of "Check in the browser" of the issue, with an OFL font from the work folder's `fonts\` copied under another name as the "own" font. For the Review Focus: a text file renamed to `.ttf`; a font replaced by another of the same name.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md
git commit -m "docs(cards): own fonts in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-own-fonts
gh pr create --base feature/card-maker --title "Card Layout: your own fonts" --body-file <a file with the report>
```
