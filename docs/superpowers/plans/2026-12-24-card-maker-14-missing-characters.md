# A Character the Font Does Not Have Is Said: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A card whose text uses a character its font has no glyph for gets a warning, with the same words in the draft and in the report of a run, before anybody finds boxes on finished cards.

**Architecture:** Both languages read the table of characters (`cmap`) of a font file from its bytes with a twin function, as `font_axes` reads the axes. The drawing of a card, in Python and in the page, notes for every run of words which of its characters the file that draws it does not have, and says them once per field. The rules were run as a prototype before this plan was written; the prototype's code is what Task 1 puts in.

**Tech Stack:** Python, Pillow, ES modules.

**Spec:** `docs/issues/2026-12-24-card-maker-14-missing-characters.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md` (working rules, global constraints, "Which file does what", how to run the tests, how to check on screen), and in it "What the build and the two reviews of plan 10 settled" and "… of plan 13 settled". Then plan 10 (`2026-12-22-card-maker-10-own-fonts.md`), its "Brought in line" section and Task 5: this plan builds on `Fonts`, `font_axes`, `font_lacks` and the page's `loaded` fonts as plan 10 left them.

**Branch:** `feature/card-missing-characters`, cut from the milestone branch `feature/card-maker` at `e4a28e9` (all thirteen parts and the moved example). The pull request has `feature/card-maker` as its base. Nothing goes to `main`.

**The prototype** is on the owner's machine in `E:\AI\ideas\trading-card-game-with-comfyui\11_milestone\drafts\proto\p14\`:

| File | What it is |
|---|---|
| `chars.py` | `font_chars(data)` with its helpers, and `has_char`. Task 1 puts these into `nodes/card_core.py`. Run as a script it compares the reading with fontTools and with what Pillow draws, on every font of the PC. |
| `chars.mjs` | The JavaScript twin, `fontChars(bytes)`. Task 1 puts it into `web/js/card_core.js`. |
| `say.py`, `say.mjs` | `chars_lacking`, `char_name`, `lacking_sentence`, `run_slot` and their twins. Task 1 puts them in. |
| `cases14.py`, `cases14.json` | The shared cases for `tests/card_cases.json`: 45 character tables made by hand with what they hold, 11 texts, 48 names, 9 sentences, 112 rows of "which file draws a run". `cases14.json` is what Task 1 merges in. |
| `verify14.mjs`, `blobs.py` | The cases against the JavaScript prototype; 9,045 broken tables against both. |

What the prototype showed (2026-12-24, Pillow 12.3.0, the system Python and ComfyUI's):

- **The reading is right.** On 330 font files (325 of `C:\Windows\Fonts`, the pack's five) it gives the same set of characters as fontTools' best table for every one. Of 69,884 characters compared with what Pillow draws, 6 differ, all in one font whose glyphs for two ligatures are empty.
- **Python and JavaScript agree** on all 330 files and on 9,045 broken, cut and hand-made tables; neither raised an error. The slowest file took 38 ms in Python (a CJK font of 16 MB) and 8 ms in JavaScript.
- **Pillow draws the "not there" sign for every character a font's table lacks,** also for unseen ones: U+FE0F and U+200D add the width of a box in Cinzel. (Measured without Pillow's shaping library, which Windows does not have. See "Known and left".)
- **A font with only a table for symbols draws no character of a text.** Wingdings, Webdings, Symbol and seven more on this PC: Pillow draws all 94 ASCII characters as "not there".
- **No starter warns.** No text of the six starters and five sample decks uses a character its fonts lack. The pack's fonts all have `ä ö ü ß € — · × ½`; of `♥ ★ ✓` only Inter has them (the first text of this plan said none: wrong); Cinzel and Bebas Neue have no Cyrillic.
- **A tab in a text block reaches Pillow** and is drawn as a box today, while the page shows a blank. One-line fields never hand on a tab.

## Global Constraints

- Everything in "Global constraints" of the shared file: standard library and Pillow only, no new dependency (fontTools is not one: it was used for the prototype alone), no `subprocess`, no network module, no environment variable through `os`, no server route, no plain `.connect(` in any shipped .py/.js/.mjs, comments included.
- No version bump: `pyproject.toml` is not touched.
- Cards whose texts have every character in their fonts are the same pixels as on `feature/card-maker`, and get no new warning.
- The sentences are fixed word for word; they are in `cases14.json`.
- A warning that is wrong is worse than none: where the table of characters cannot be read, nothing is said.
- Python and JavaScript say the same, for the same card, in the same order.

## Decisions

1. **What decides is what the finished card shows.** The page says what the run will say, although its own draft borrows the character from another font. The draft's drawing is not changed.
2. **`font_chars(data)` / `fontChars(bytes)`** gives rising ranges `[[first, last], …]` that do not touch, `[]` for a font that has tables of characters but none for Unicode, and `None`/`null` where it cannot tell (no single font, no `cmap`, a form that is not 4, 6, 10, 12 or 13, numbers that reach beyond the table, runs out of order). It never raises and does at most one step per code point of a table. The table is chosen in this order of (platform, encoding): (3,10), (0,6), (0,4), (3,1), (0,3), (0,2), (0,1), (0,0).
3. **`chars_lacking(text, chars)`** gives the characters of a text the font lacks, each once, in the order of the text; `[]` for `chars` that are not known. A character is a code point; half an emoji is one of its own.
4. **`char_name(char)`**: `"ß"` in quotes, or `U+XXXX` (four digits at least, capitals) for a code point of these ranges: 0–20, 7F–A0, AD, 300–36F, 2000–200F, 2028–202F, 205F–206F, 3000, D800–F8FF, FE00–FE0F, FEFF, FFF0–FFFF, E0000–10FFFF. The list is fixed in both files; no table of Unicode of either language is asked, they differ between versions.
5. **`lacking_sentence(role, slot, lacking)`**: `the font "title" has no "ß", so the card shows a box or a gap in its place`; with a file other than the regular one `the italic file of the font "body" has no …`; several joined by `, `, eight named at most (`MOST_CHARS_NAMED = 8`) and then ` and 12 more`; `their place` for more than one.
6. **`run_slot(kind, weight, has_italic, has_bold)`** names the file of a role that draws a run: `"regular"`, `"italic"` or `"bold"`. It is the rule `Fonts.run_font` and `Fonts.get` have today, written once: `both` without an italic file is `bold`; `bold` and `both` raise the weight to 700 at least; `italic` and `both` take the italic file, else the regular one; everything else takes the bold file from weight 600 on when there is one, else the regular one. Both drawings choose their file through it (Python `Fonts`, the page's `fontFamily`), so the check cannot name another file than the one that draws.
7. **Said once per field, role and file,** after the field is drawn, as a warning of the kind `font`: a field collects what its runs lack, in the order the files were first used and the characters first met, and says one sentence per file at its end. The sentences of `font_lacks` (bold, italic) stay where they are, before it.
8. **Only what is drawn is looked at:** the text of a run as it is handed to the drawing. The name of an icon, what was cut off as too long, and a field that is not shown are not.
9. **The number of a cost disc** is text in the first role of the layout at weight 800, and is looked at as that.
10. **A role whose regular file is missing** draws with the pack's body font (plan 10); the characters of that file count, and the sentence still names the role.
11. **A file whose characters are not known yet or at all says nothing:** in the page while it loads, in both for `None`.
12. **A tab in a text block is drawn and measured as a blank,** in the run as in the page. Today the run hands it to Pillow, which draws a box. The page's measuring does the same explicitly.
13. **Nothing is added to the "Fonts…" panel, the notes of a run or the line of the Layout node.** This is a thing of a card, as the bold and italic sentences are.

## Review Focus

Inputs the issue implies and no task's test would meet by itself; each has its test in the task named.

1. **A font with only a table for symbols** (Wingdings) as `title`: the card is drawn, eight characters are named and the rest counted, no error (Task 2).
2. **An emoji with its variation selector**, and a joiner: named `U+FE0F`, `U+200D`, not as unseen characters in quotes (Tasks 1, 2).
3. **Italic words whose italic file lacks a character the regular file has:** the sentence names the italic file, and plain words with the same character say nothing (Task 2).
4. **A big font and a big deck:** a CJK font of 16 MB, 400 cards: the table is read once per file and run, and the check of the Deckbuilder takes as long as before (Tasks 2, 3).
5. **A font file whose table is cut or in a form not known:** no warning, no error, the card is drawn (Tasks 1, 2).
6. **A character in a role, quotes and a backslash in a role's name, a `"` as the lacking character:** the sentence is the same in both languages (Task 1).
7. **Text that is cut off as too long, and the name of an icon** such as `{♥}`: not named (Task 2).
8. **A tab pasted from a spreadsheet** into a text block: a blank on the card, no warning (Task 2).

## File Structure

| File | Changes |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | New twins: `font_chars`, `chars_lacking`, `char_name`, `lacking_sentence`, `run_slot`; `MOST_CHARS_NAMED`. |
| `tests/card_cases.json` | New keys `font_chars`, `chars_lacking`, `char_names`, `lacking_sentences`, `run_slot` from `cases14.json`. |
| `nodes/card_draw.py` | `Fonts` keeps the characters of each file and chooses its file through `run_slot`; `_Card` collects and says what a field lacks; a tab is a blank. |
| `web/js/card_ui.js` | A loaded font keeps its characters; `roleChars`; `fontFamily` chooses through `runSlot`. |
| `web/js/card_draw.js` | Collects and says what a field lacks; measures a tab as a blank. |
| `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs` | The tests of the tasks. |
| `README.md` | Task 4. |

---

### Task 1: What a font has, what a text lacks, and how it is said

**Files:**
- Modify: `nodes/card_core.py` (behind `font_lacks`), `web/js/card_core.js` (behind `fontLacks`), `tests/card_cases.json`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Consumes: nothing new. `_FONT_HEADS` and `_MOST_FONT_TABLES` of `font_axes` are used for the table list; take the reading of the table list out of `font_axes` into one helper both use (`_font_table(data, tag) -> (start, length) | None`, in JavaScript `fontTable`), and keep `font_axes` giving what its cases say.
- Produces, in both languages (JavaScript in camel case):
  - `font_chars(data: bytes) -> list[list[int]] | None`
  - `chars_lacking(text: str, chars: list | None) -> list[str]`
  - `char_name(char: str) -> str`
  - `lacking_sentence(role: str, slot: str, lacking: list[str]) -> str`
  - `run_slot(kind: str, weight: int | None, has_italic: bool, has_bold: bool) -> str`
  - `MOST_CHARS_NAMED = 8`

- [ ] **Step 1: The cases.** Merge the five keys of `...\proto\p14\cases14.json` into `tests/card_cases.json`, unchanged.

- [ ] **Step 2: The failing tests** in `tests/test_card_core.py`:

```python
@pytest.mark.parametrize("what, data, chars", CASES["font_chars"], ids=[what for what, *_ in CASES["font_chars"]])
def test_font_chars(what, data, chars):
    assert C.font_chars(bytes.fromhex(data)) == chars


def test_font_chars_of_the_pack():
    fonts = {name: (FONTS / name).read_bytes() for name in C.PACK_FONTS}                # FONTS: web/cards/fonts, as the font_axes tests have it
    chars = {name: C.font_chars(data) for name, data in fonts.items()}
    assert {name: [len(r), sum(b - a + 1 for a, b in r)] for name, r in chars.items()} == {
        "BebasNeue-Regular.ttf": [72, 461], "Cinzel[wght].ttf": [52, 367], "EBGaramond-Italic[wght].ttf": [200, 1972],
        "EBGaramond[wght].ttf": [199, 2091], "Inter[opsz,wght].ttf": [206, 2849]}
    for name, r in chars.items():
        assert r == sorted(r) and all(a <= b for a, b in r) and all(r[i][1] + 1 < r[i + 1][0] for i in range(len(r) - 1)), name
        assert C.chars_lacking("Größe äöü ÄÖÜ ß € — · × ½ 0189 AZ az", r) == [], name
        assert C.chars_lacking("♥★✓\ufe0f", r) == ["♥", "★", "✓", "\ufe0f"] or name.startswith("Inter"), name
    assert C.chars_lacking("ẞЖ", chars["Cinzel[wght].ttf"]) == ["ẞ", "Ж"] and C.chars_lacking("ẞЖ", chars["Inter[opsz,wght].ttf"]) == []


def test_font_chars_never_raises():
    inter = (FONTS / "Inter[opsz,wght].ttf").read_bytes()
    rnd = random.Random(14)
    for cut in rnd.sample(range(len(inter)), 400):
        C.font_chars(inter[:cut])
    for _ in range(4000):
        C.font_chars(rnd.choice((b"\0\1\0\0", b"OTTO", b"true")) + rnd.randbytes(rnd.randint(0, 300)))
    at, length = C._font_table(inter, b"cmap")
    head = b"\0\1\0\0" + struct.pack(">HHHH", 1, 16, 0, 0) + b"cmap" + struct.pack(">III", 0, 28, length)     # a font of this one table
    assert C.font_chars(head + inter[at:at + length]) == C.font_chars(inter)
    for _ in range(3000):                                                               # the table with 1 to 6 bytes changed
        table = bytearray(inter[at:at + length])
        for _ in range(rnd.randint(1, 6)):
            table[rnd.randrange(length)] = rnd.choice((0, 1, 255, rnd.randrange(256)))
        got = C.font_chars(head + bytes(table))
        assert got is None or all(0 <= a <= b <= 0x10FFFF for a, b in got)


@pytest.mark.parametrize("what, text, chars, lacking", CASES["chars_lacking"], ids=[what for what, *_ in CASES["chars_lacking"]])
def test_chars_lacking(what, text, chars, lacking):
    assert C.chars_lacking(text, chars) == lacking


def test_char_names_sentences_and_slots():
    for char, name in CASES["char_names"]:
        assert C.char_name(char) == name, name
    for role, slot, lacking, sentence in CASES["lacking_sentences"]:
        assert C.lacking_sentence(role, slot, lacking) == sentence
    for kind, weight, has_italic, has_bold, slot in CASES["run_slot"]:
        assert C.run_slot(kind, weight, has_italic, has_bold) == slot, (kind, weight, has_italic, has_bold)
```

The same in `tests/js/card_core.check.mjs`, in the style of its `fontAxes` checks: the cases, the pack's five fonts with the same ten numbers and the same lacking characters, cut and random bytes without an error, and the changed tables. One time limit in each language: the largest table of the pack (`Inter`) is read 50 times in under a second.

- [ ] **Step 3: Run them to see them fail.** `python -m pytest -q tests/test_card_core.py -k "font_chars or chars_lacking or char_names"`: fail with `AttributeError`. `node tests/js/card_core.check.mjs`: fails.

- [ ] **Step 4: Put the prototype in.** `font_chars` with `_format4`, `_groups`, `_list`, `_merged` from `chars.py` (rename the helpers with a leading `_font_`), `has_char` as a private `_has_char`, and the four functions of `say.py`; the twins from `chars.mjs` and `say.mjs`. Keep them word for word where the file's style allows; the lines under `if __name__` and the reading of `process.argv` are the prototype's own and stay out. In JavaScript export `fontChars`, `charsLacking`, `charName`, `lackingSentence`, `runSlot`, `MOST_CHARS_NAMED`. Mention the five functions in the head comments of both files and in "Which file does what" of the shared file.

- [ ] **Step 5: Run the tests.** Both files pass; `python -m pytest -q` and all nine files of `tests/js` pass.

- [ ] **Step 6: Commit.** `feat(cards): which characters a font has, which a text lacks, and how that is said`

---

### Task 2: The run says what a card's fonts lack

**Files:**
- Modify: `nodes/card_draw.py` (`Fonts`, `_Card`)
- Test: `tests/test_card_draw.py`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `Fonts.run_file(role, kind, weight=None) -> tuple[str, str]`: the slot and the name of the file that draws such a run.
  - `Fonts.lacking(role, kind, text, weight=None) -> tuple[str, list[str]]`: the slot, and the characters of the text that file lacks.
  - `_Card.note_chars(role, kind, text, weight=None)` and `_Card.say_lacking()`.

- [ ] **Step 1: The failing tests** in `tests/test_card_draw.py`, with its helpers `tiny`, `draw`, `own_font`:

  - `test_what_the_reading_says_is_what_pillow_draws`: for each of `C.PACK_FONTS`, open it at 24 px; the "not there" look is `(getmask(c).size, bytes(getmask(c)), getlength(c))` of `chr(0x10FFFD)`. For 150 characters inside its `font_chars` (the first, last and middle of ranges, chosen with `random.Random(14)`) and for `♥ ★ ✓ 漢 \ufe0f \U0001f525 \t`: the character looks different from "not there" exactly when `font_chars` holds it. Leave out a character whose own mask and the "not there" mask are both empty (they cannot be told apart).
  - `test_a_character_the_font_lacks_is_said_once_and_the_card_is_made`: a layout of one text block in `body` (EB Garamond), rules `A heart ♥ and ♥ again, **bold ♥**.`: warnings are exactly `[{"field": "rules", "kind": "font", "message": 'the font "body" has no "♥", so the card shows a box or a gap in its place'}]`, and the picture is not empty.
  - `test_italic_words_name_the_italic_file`: an own font made from `Cinzel[wght].ttf` as the italic file of a role whose regular file is `Inter[opsz,wght].ttf`, rules `ẞ plain and *ẞ slanted*`: one warning, `the italic file of the font "…" has no "ẞ", …`.
  - `test_a_bold_file_is_named_and_a_heavy_field_too`: a role with a bold file of Cinzel bytes and Inter as regular: `**Ж**` names the bold file; the same text plain in a field of weight 700 names it too; in a field of weight 400 nothing is said.
  - `test_a_symbol_font_names_what_it_cannot_draw`: with `C:\Windows\Fonts\wingding.ttf` as an own font (the test is skipped where that file is not there, as the test with `monbaiti.ttf` is; the hand-made tables of the cases are no fonts Pillow can open). A card named `Cinderwing Drake` in it: one warning, `the font "…" has no "C", "i", "n", "d", "e", "r", "w", "g" and 4 more, so the card shows a box or a gap in their place` (the four are the blank, `D`, `a` and `k`), and the card is made.
  - `test_several_fields_and_files_each_say_their_own`: two fields in two roles that both lack `♥`: two warnings, each with its field and role; a field with `♥` and `★` in one role: one sentence with both, in the order of the text.
  - `test_what_is_not_drawn_is_not_named`: `{♥}` as the name of an icon that is not there gives the icon warning and no font warning; a text of 5,000 characters whose only `♥` stands behind `core.MOST_SHOWN` gives no font warning; a field hidden by `showIf` gives none.
  - `test_the_number_of_a_cost_is_text_too`: a layout whose first role is a font without digits (Wingdings, skipped without it), cost `{3}`: one warning for `"3"` in that role.
  - `test_a_tab_is_a_blank`: a text block `one\ttwo` is the same pixels as `one two`, with no warning; today it differs.
  - `test_the_slot_named_is_the_file_opened`: for the four kinds, the weights `None, 400, 599, 600, 800` and the eight sets of files a role can have (own fonts under three names): `Fonts.run_file(role, kind, weight)[1]` is the file name of `Fonts.run_font(role, kind, 20, weight).path`.
  - `test_a_table_that_cannot_be_read_says_nothing`: monkeypatch `core.font_chars` to give `None`: the card with `♥` has no font warning and is the same pixels as without the patch.
  - `test_the_characters_of_a_file_are_read_once`: 40 cards with one `Fonts`: `core.font_chars` is called once per file that draws (count the calls).
  - `test_no_starter_warns_of_a_character`: every starter with every card of its sample deck (`STARTERS`, `STARTER_DECKS`): no warning whose message holds `has no "` or `has no U+`.

- [ ] **Step 2: Run them to see them fail.**

- [ ] **Step 3: `Fonts`.** `_read[name]` holds a third value, the `font_chars` of the bytes it has read anyway (`None` for a file that is no font). `run_file` is the one place that turns a role, a kind and a weight into a slot and a name, through `core.run_slot` with what `files(role)` has; `run_font` and `get` take their file from it and keep their signatures and their cache key. `lacking` is `core.chars_lacking(text, the characters of that file)`.

- [ ] **Step 4: `_Card`.** `draw_field` empties `self.lacks` (a dict from `(role, slot)` to a list of characters) before the field is drawn and calls `say_lacking()` after `draw_<kind>` came back, also when it gave no layer and when the net of plan 10 caught an `OSError`. `check_marks(role, kind)` becomes `note_run(role, kind, text, weight)`: the marks as before, then `note_chars`. `draw_units` and `cell` call it with the text they draw; `number_disc` calls `note_chars(role, "text", label, 800)`. `say_lacking` warns `core.lacking_sentence(role, slot, chars)` per entry, in the order of the dict.

- [ ] **Step 5: The tab.** In `draw_units` the text of a unit is drawn with every tab as a blank, and the width function of `Fonts.measure` measures it so.

- [ ] **Step 6: Run the tests.** All of `tests/test_card_draw.py`; `python -m pytest -q`. Then the pixels: every card of every starter with every sample deck, and the cards with marked words that plan 10's check used, drawn on `feature/card-maker` and on this branch, are the same bytes (a script in the scratch folder; report the number of cards).

- [ ] **Step 7: Time.** 200 cards of `creature-duel` at 150 dpi, before and after, two rounds each: within the spread of the rounds. A deck of 400 cards with an own CJK font from `C:\Windows\Fonts` (the largest `.ttf` or `.otf` there; say which): the table is read once, and say what the reading cost.

- [ ] **Step 8: Commit.** `feat(cards): the run says which characters of a card its fonts do not have, and draws a tab as a blank`

---

### Task 3: The draft says the same

**Files:**
- Modify: `web/js/card_ui.js` (`loadFont`, `lookOf`, `fontFamily`; new `roleChars`), `web/js/card_draw.js` (`face`, `setFace`, `unit`, `cell`, `disc`, `drawField`, `measure`)
- Test: the browser checks of Task 4; `tests/js/card_core.check.mjs` has the rules.

**Interfaces:**
- Consumes: Task 1.
- Produces: `roleChars(layout, role) -> { regular, italic, bold } | null` in `card_ui.js`: for each slot the `fontChars` of the file the role draws with, `null` for a slot without a file and for a file that is not loaded yet or whose table cannot be read; `null` for a role that is not among the fonts of the layout.

- [ ] **Step 1: The loaded font keeps its characters.** In `loadFont`, beside `axes`: `chars = C.fontChars(bytes)`, set together with `axes` when the load is the newest one. A file that cannot be used has `chars: null`.

- [ ] **Step 2: One rule for the file.** `fontFamily(layout, role, italic, weight)` keeps its signature and takes the slot from `C.runSlot`. `card_draw.js`'s `face` computes the kind's slot the same way (it has the kind): give `card_ui.js` a function `runFile(layout, role, kind, weight) -> { slot, family, weight }` that both use, so that the family that is set and the slot that is checked come from one call.

- [ ] **Step 3: Collect and say.** The card job has `this.lacks = new Map()` (key `role + "\0" + slot`), emptied at the start of `drawField` and said at its end, on every way out of it, with `C.lackingSentence`, in the order of the map. `unit` and `cell` note the text they set, `disc` its label in the first role at weight 800. The text noted is the one the run draws: in `unit`, after the tab was made a blank. In the quick drawing of the Deckbuilder's check (`isQuick`) the same is collected: it costs no measuring.

- [ ] **Step 4: The tab.** `measure` measures a text with every tab as a blank, as `unit` draws it.

- [ ] **Step 5: Time.** The check of the Deckbuilder with 400 cards, before and after, three rounds each: within the spread.

- [ ] **Step 6: Commit.** `feat(cards): the draft says which characters of a card its fonts do not have`

---

### Task 4: README, the check in the browser, the pull request

**Files:**
- Modify: `README.md`, `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md` (the five functions in "Which file does what"; the row of this plan is there already)

- [ ] **Step 1: README.**
  - "Your own fonts": the two sentences that begin "A letter that a font does not have is an empty box on the finished card" become: "A character that a font does not have is a box or a gap on the finished card, while the draft borrows it from another font. The card says so, in the draft and in the report of a run, and names the character; the Deckbuilder marks the card. A sign such as `♥` or `★` is in none of the pack's fonts: use an icon for it, or a font that has it." The sentence about a font the browser reads and the run cannot stays.
  - "How text is written" (or "Bold, italic, icons and costs", where tabs and blanks are spoken of; if nowhere, at the end of "How text is written"): "A tab, as it comes with text copied out of a spreadsheet, is a blank."

- [ ] **Step 2: Check in the browser,** without a window (Playwright `headless=True`), in both node designs, with a test ComfyUI on port 8189 as the shared file says. The six steps of "Check in the browser" of the issue, and for each warning: the draft's sentence and the run's sentence are the same string. Then the Review Focus lines 1, 2, 3, 7 and 8 on screen. Screenshots of steps 1 and 3 in both designs.

- [ ] **Step 3: The three test runs.** `python -m pytest -q`; `for f in tests/js/*.check.mjs; do node "$f"; done`; inside ComfyUI's environment as the shared file says.

- [ ] **Step 4: Commit, push, open the pull request.**

```bash
gh auth switch --user Into-The-Latent
git push -u origin feature/card-missing-characters
gh pr create --base feature/card-maker --title "Cards: a character the font does not have is said" --body-file <a file with the report>
```

## Out of scope

Drawing a missing character with another font, in the run or as a box in the draft. A list of what a font holds in the "Fonts…" panel, or a word about it when a font is added. Ligatures, kerning and other shaping. A change of which layout engine Pillow uses. Anything in "Known and left" of plan 10.

## Known and left

- **Pillow with its shaping library** (the wheels for Linux and macOS have it, Windows has not): there unseen characters such as U+FE0F and U+200D are not drawn at all, so the warning names a character that leaves no box on such a system. The text of a card can also be a little wider or narrower there than on Windows, as before this plan.
- **The draft does not show the box.** It shows the borrowed character and the sentence. Where the borrowed character is wider than the font's box, the draft can break a line at another place than the card; the finished card is right, as the README says.
- **A font whose glyph for a character is empty** counts as having it (one font of 330 on the owner's PC, for two ligatures).

---

### Task 5: What the review of pull request #46 found

A fresh review (2026-12-24): the thirteen decisions built as written, Python and JavaScript the same on 94,820 font blobs and 108,000 other inputs, 960 cards without a missing character the same pixels and warnings as before, and of 362,526 characters in 329 fonts none said to be missing that Pillow draws. It found one rule of this plan that is wrong for a kind of font, one list that is too short, and nine breaks no test noticed. Everything below is decided. Same branch, same pull request.

**What the session's own tests added** (`...\proto\p14\tables.py`, fonts made with fontTools from Bebas Neue and from an `.otf` of the PC, 22 files, kept as `...\proto\p14\made\ttf-*.ttf`):

| The font has | Pillow draws |
|---|---|
| TrueType, only a table for symbols (3,0), with or without glyph names | nothing |
| OpenType (`OTTO`), only (3,0), or only the old Mac's (1,0), or both | every letter, by the names of its glyphs |
| (0,4) and (0,6) | with (0,4) |
| (0,6) and (3,1); (0,3) and (3,1) | with (3,1) |
| (0,3) and (0,6) | with (0,6) |
| (3,1) and (3,10); (0,4) and (3,10) | with (3,10) |
| two tables of the kind (3,1) | with the last |

The prototype (`chars.py`, `chars.mjs`, `say.py`, `say.mjs`, `cases14.py`, `cases14.json`) is corrected and run again: the same as fontTools on 330 fonts, 6 of 69,884 characters other than Pillow (the one font with empty glyphs), Python and JavaScript the same on 330 fonts and 9,045 broken tables, right or silent on all 22 made fonts.

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `tests/card_cases.json`, `README.md`
- Test: `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs`

#### Part A: a font without a table for Unicode (the fault)

Decision 2 said: tables of characters but none for Unicode means the font draws no text. That is true of a TrueType font with a table for symbols, and false of others: FreeType reads such a font's characters from the names of its glyphs. An `.otf` with only a symbol table drew "EMBER 12" cleanly while the draft and the run said it had none of these characters.

- [ ] **A1. `font_chars` gives `[]` only for a font that has no table for Unicode, has a table (3,0), and does not begin with `OTTO`.** In every other case without a table for Unicode it gives `None`: nothing is said. The glyph names are not read.
- [ ] **A2. The order of the tables is FreeType's:** (3,10), (0,4), (3,1), (0,6), (0,3), (0,2), (0,1), (0,0); and of two tables of one kind the last counts.
- [ ] **A3.** Take both from the corrected prototype (`chars.py`: `_TABLES`, `_SYMBOLS`, the two changed places in `font_chars`; `chars.mjs` the same), and replace the key `font_chars` of `tests/card_cases.json` by the one of the new `cases14.json` (56 cases; 13 are new or changed: the three "not known" where it said "no character", the symbol table with the old Mac's, the symbol table in an OpenType and in an Apple TrueType font, five on the order, (0,0) alone, two of one kind, and form 4 with a listed glyph 0 and a number to add).
- [ ] **A4. A test with real bytes** in `tests/test_card_draw.py`: `...\proto\p14\made\` is not in the repository, so make the fonts in the test from the pack's Bebas Neue by changing bytes, without fontTools: copy the font, find its `cmap` table with `core._font_table`, and write the platform and the encoding of its records. Every record set to (3,0): `font_chars` is `[]`, Pillow draws `A` to `Z` as "not there", and a card in that font names its characters. The OpenType case stays with the shared cases alone: a font with CFF outlines cannot be made by changing bytes of a TrueType one. Say so in a comment.

#### Part B: characters that are named by their number

- [ ] `_UNSEEN` / `UNSEEN` get the range 20D0–20FF (combining marks for symbols: the keycap U+20E3 of `3️⃣` sat on the quotation mark). Replace the key `char_names` of the cases by the new one (53 names).

#### Part C: the breaks no test noticed

- [ ] `tests/test_card_draw.py`: the weight of a one-line field reaches the check. A role with Inter as regular and a bold file of Cinzel bytes: a field of the kind `text` with weight 700 and the text `Ж` names the bold file; the label of a stat bar (it is set at weight 700) with `Ж` names it; the second column of a list row names it. Break `cell` so that it hands on no weight, and see all three fail.
- [ ] The order of (0,4) and (0,6), (0,0) alone, two of one kind, and form 4 with a listed glyph 0 are in the new cases (A3). Break each once in both languages.

#### Part D: README

- [ ] In "Your own fonts", after the sentence that the draft borrows a character from another font, add: "With a symbol font such as Wingdings the draft shows the font's own signs, and the finished card boxes: look at the finished card."

#### Part E: checks

- [ ] `python -m pytest -q`, the nine files of `tests/js`, the run in ComfyUI's environment.
- [ ] The 594 cards of your pixel check: still the same pixels and warnings as `e4a28e9`.
- [ ] In the browser, without a window, both node designs: the Wingdings step and the heart step of the issue again; and an `.otf` of `C:\Windows\Fonts` as an own font with a text it has: no warning, in the draft and in the run.

#### Known and left, in addition to the list at the end of this plan

- **Text that is drawn below or beside its box is looked at** (the issue says so now). Such a card also says "too long for its box".
- **The draft and the run can word one sentence differently** when the plain words' font has no blank, a piece of the line is wider than its box at the smallest size, and a blank follows it: the run drops that blank at the start of the next line and the draft names it (`U+0020`, a count that is one higher, or one sentence more). Such a card says "too long for its box". 3 of 5,419 sentences of random cards.
- **A font without a table for Unicode that is no TrueType symbol font** says nothing, also when it draws boxes: its glyph names are not read.
- **Combining marks outside 0300–036F and 20D0–20FF** (Hebrew, Arabic, Thai) are named in quotes and sit on the quotation mark.
- **A damaged font** (glyph numbers beyond its count, a form 4 table broken by hand) can give a wrong word either way.
- **Older than this plan:** a role whose name is a number (`"1"`) stands first in the page and where it was written in the run, so the font of a cost disc, and its sentence, can differ between draft and card. A role can be given such a name in "Fonts…". **Fixed by issue 15** (`docs/issues/2026-12-24-card-maker-15-role-names.md`): a layout with a role named with digits only is refused when it is read.
- **The page's part has no test in the repository** (`card_ui.js`, `card_draw.js`): seven breaks there went unnoticed. It is driven by browser scripts outside the repository, as in every part.
- **Reading the largest table one can build** (13 MB, form 12) takes 1.8 s in Python, once per run.

#### How Task 5 ended

Built in `2390731`, `0d9a0c6`, `846c6ef`, `c0c1090`; one README sentence moved to where it reads right in the commit of this paragraph.
The fixes were checked by the session against the measurement, not by a second reviewer: the repository's `font_chars` against what
Pillow draws on 340 fonts (the PC's, the pack's, the ten made ones) and 105,924 characters: none said to be missing that is drawn, six
said to be there that look missing, all in the one font with empty glyphs. Every new case and test was seen to fail by its break, in
both languages. 594 cards without a missing character: the same pixels and warnings as before the plan. In the browser, without a
window, in both node designs: the heart plain and in italic words, a tab, an own font without Cyrillic, and the letters taken out
again: the draft and the run say the same, 9 checks each.

Seen and left: an OpenType font whose tables were renamed to a symbol table by hand drew other letters than the text had, and boxes for
what it lacked, without a word, while the draft looked right. That is where "says nothing" ends; the font was made for the test.
