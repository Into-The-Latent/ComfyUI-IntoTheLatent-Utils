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
