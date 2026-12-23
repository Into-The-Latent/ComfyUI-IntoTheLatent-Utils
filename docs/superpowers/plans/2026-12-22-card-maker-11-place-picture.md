# Place a Picture in Its Box Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A card's picture can be moved and zoomed inside its box, per card, so a 16:9 picture shows the right part in a 4:3 box.

**Architecture:** The placing is three numbers (across %, down %, zoom %), kept per card in a column `<picture column>_place` and as a default per field in the layout. One pure function says which part of the picture is shown; Python and the browser draft both use it. The Deckbuilder gets a "Place" panel.

**Tech Stack:** Python, Pillow, ES modules.

**Spec:** `docs/issues/2026-12-22-card-maker-11-place-picture.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-place-picture`, cut from the milestone branch `feature/card-maker`. **Needs:** plan 05 merged.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- The value is text: `"50 35 115"`. Across and down from 0 to 100, as `background-position` in CSS; zoom from 100 to 400, 100 meaning the picture just covers the box. A zoom left out is 100.
- The default is `50 45 100`, what plan 01 drew.
- The column `<picture column>_place` is not shown in the table and is not named among the unused columns, but it is in the deck file and in CSV.
- A picture with `fit: fill` ignores placing. The picture file is never changed.
- Texts as in the issue: the button `✥ Place`, `Reset`, `Same for all cards`.

## Brought in line with plans 01 to 05 as built (2026-12-23)

Written after plan 05 was merged (`feature/card-maker` at `e892ca9`). **Where this section and a task below differ, this section counts.** Read "Plan 04", "Plan 05" and their lists "What the build and the reviews settled" in the shared file first.

The numbers of this plan were run as a prototype before the handoff: all eight `cover_box` cases, every expected value of the tests for `parse_place`, `write_place` and `drag_place`, and the CSS of decision 2 against `cover_box` on 20,000 random pictures and boxes (the largest difference was a millionth of a millionth of a picture pixel). If your code disagrees with an expected value of Task 1, your code is wrong, or you report the value; do not change it on your own.

### What is there already and is used

- **A cover picture is drawn in Python** by `_Card.draw_picture` in `nodes/card_draw.py`: `COVER_POINT = (0.5, 0.45)`, and the shown part is held inside the picture with `min(w / scale, picture.width)`. It returns early on `PictureProblem` (a listed file that is missing or cannot be read); every caller of `Pictures.get` and `Pictures.icon` catches that.
- **In the page** it is `picture()` in `web/js/card_draw.js`: an `<img>` made by `this.image(url, "cover")`, placed with `this.place(...)`, with `objectPosition = COVER_POINT` (`"50% 45%"`).
- **The Deckbuilder** (`DeckEditor` in `web/js/card_deckbuilder.js`): `cardThumb(card)` is the thumbnail at the start of a card's line, in `.itl-card-deck-left`; `this.artColumn`; `C.artColumns(layout)` gives the picture columns that are not `fit: fill`; `pictureOf(card, column)` gives the address of a card's picture or `null`; `openPanel(anchor, content, width)` is a pop-over that its own button closes again; `noteMissing(img)` notices a picture that fails to load and must be told by every new place that shows a deck picture (a capturing `error` listener, as the picker's box has it).
- **Changing the deck:** `editor.edit(change, reason)`. With any reason but `"typing"` the built cards show the deck afterwards and ComfyUI is told that one change is complete (`keepStep`). A cell is read with `C.cellText` and set with `C.setCell`.
- **`editor.isReading`** is true while a folder is read or copied; `editor.reading(run)` starts such work.
- **Typed numbers** go through `numberField` of `web/js/card_ui.js`: a refused text changes nothing, and leaving the field makes one step of the Layout editor's undo.
- **The CSV export** writes `C.allColumns(layout, cards).flat()` (`sheet()` in `makeFileBar`).
- **`read_layout`** takes the texts of a field from `_TEXT_KEYS`; a key it does not know stays in the layout untouched.

### Decisions added

1. **`cover_box` gives what is drawn today at the default.** It holds the shown part inside the picture with the same `min` on both axes as `draw_picture` has now. `COVER_POINT` goes in both files; `DEFAULT_PLACE` takes its place. Check: the sample cards of the five starters before and after Task 2, pixel for pixel; 0 may differ.
2. **The draft shows the same part through CSS** on the `<img>` it has: `object-fit: cover`, `object-position: <across>% <down>%`, `transform: scale(<zoom / 100>)`, `transform-origin: <across>% <down>%`. The element the picture sits in must cut off what the zoom pushes out (`overflow: hidden`); look whether the field's box does that already. Nothing of this for `fit: fill`.
3. **One limit for the zoom: 100 to 300,** as the issue says for the slider. `parse_place` holds a larger number at 300; the wheel and the slider end there. The test line `C.parse_place("50 50 900") == (50.0, 50.0, 400.0)` of Task 1 changes to `300.0`, and "zoom between 100 and 400" in Step 4 and in Global Constraints to 300.
4. **`parse_place`, written out** (no `\s`): the text is two or three numbers; a number is digits with an optional `.` and more digits, or `.` and digits, with an optional `-` in front; between two numbers stands one comma, one semicolon or blanks, with blanks around it allowed; blanks are space, tab and U+00A0. Anything else is `None`: no exponent (`1e2`), no decimal comma (the comma separates), not a single number, not four. `write_place` rounds with `half_up` (`35.5` gives `36`). Shared cases in a new list `place` of `tests/card_cases.json` for both languages, with the lines of the test and `"50.5 35"`, `"1e2 5"`, `"50 , 35"`.
5. **A field's `place` is read by `read_layout`,** in both languages: a text; when it is there and not empty it must be what `parse_place` takes, else the layout is refused with `The card layout has a problem in field <n>: "place" must be two or three numbers, like "50 45 100".` A shared case in `layout_errors`. `writeLayout` keeps the key.
6. **The `_place` columns and the sheet.** `all_columns` leaves them out of both lists, as Task 1 says. A new function `place_columns(layout, cards)` (twins) gives them, in the order of the picture columns; the CSV export writes shown, unused and place columns, in that order. The limit of 200 columns counts them, because a card holds them. A `_place` column whose start is no picture column of the layout is an ordinary column.
7. **One drag is one step of undo.** While the picture is dragged, every move writes the value with the reason `"typing"` (the list is left alone, the draft follows); when the pointer is released, ComfyUI is told once (`keepStep`). The same for the wheel (after a rest of 300 ms without a notch) and for a held arrow key (when it is released). `Reset` and `Same for all cards` are one `edit` each.
8. **Keys and the wheel in the panel.** It is a pop-over and keeps its keys; the arrow keys work while the focus is inside it, so the panel takes the focus when it opens. The wheel listener must not be passive, or the page scrolls. A held key or a wheel notch that changes nothing (the value is at its limit) writes nothing.
9. **Which picture the panel shows:** the one the page can see, `pictureOf(card, column)`. When that is `null` (no picture, a missing copy, or art that only comes through a wire into the Composer) the panel does not open and the button says `This card has no picture the page can show. Choose one first.` (This replaces the plan's sentence: a wired picture is a case of its own.) The panel's `<img>` has the capturing `error` listener of `noteMissing`.
10. **The panel's frame has the shape of the field's box before it is turned.** With two fields for one column, the first one's.
11. **The layout's "Placing" line** uses three `numberField` inputs (across 0 to 100, down 0 to 100, zoom 100 to 300). All three empty removes the key; one filled fills the other two with the defaults.
12. **The panel does not open while a folder is being read** (`editor.isReading`); the button is disabled then.
13. **Texts from a deck are text:** the column's name and the card's name in the panel go through `textContent`, cut as elsewhere.

### What this replaces further down

- Global Constraints, first point, and Task 1, Step 4: the zoom's limit (decision 3) and how a placing is read (decision 4).
- Task 1, the test `test_reading_and_writing_a_placing`: the one line named in decision 3.
- Task 1, `all_columns`: decision 6 adds `place_columns` and the export.
- Task 2, Step 3: decisions 1 and 2.
- Task 3: decisions 7 to 13. The Zoom slider goes from 100 to 300.
- Task 4, the check on screen: see "How to check on screen" in the shared file, point 7. When the BenQ is the only screen that is on, the browser runs without a window.

## Review Focus

1. A picture with exactly the shape of its box, and one that is smaller than the box: across and down have no effect at zoom 100; a small picture is scaled up, never shown with an empty strip. Task 1.
2. Values out of range, a zoom below 100, words, one number only, a value with commas (`50,35,115` from a spreadsheet): held in range, or counted as empty with a line in the report; commas between the numbers are accepted. Task 1.
3. Dragging in a panel whose picture has not finished loading, and a card without a picture: nothing moves and nothing breaks; the button says the card has no picture yet. Task 3.
4. "Same for all cards" on a deck of 200 cards, and Undo of it: one question, one change; the deck's "not saved" mark shows. Task 3.
5. A layout whose picture field is turned, and a picture column used by two fields: the panel shows the first field's shape; both fields use the card's value. Tasks 2 and 3.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | Reading and writing a placing, the part of the picture shown, hiding the `_place` columns (modify) |
| `nodes/card_draw.py`, `web/js/card_draw.js` | Use the placing when a picture is drawn (modify) |
| `web/js/card_deckbuilder.js` | The button and the panel (modify) |
| `web/js/card_layout.js` | The field setting "Placing" (modify) |
| `tests/card_cases.json`, `tests/*` | Tests (modify) |
| `README.md` | "Place" in "ITL Card Deckbuilder" (modify) |

---

### Task 1: The numbers and the part of the picture they show

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `tests/card_cases.json`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces (Python; twins in camelCase, tuples as arrays): `DEFAULT_PLACE`, `parse_place`, `write_place`, `cover_box`, `place_of(field, card) -> tuple[float, float, float]`, `drag_place(place, dx, dy, pic_w, pic_h, box_w, box_h) -> place`; and `all_columns` now leaves the `_place` columns out.

- [ ] **Step 1: Add the cases to `tests/card_cases.json`**

```json
"cover_box": [
  {"pic": [1600, 900], "box": [400, 300], "place": [0, 50, 100], "shown": [0, 0, 1200, 900]},
  {"pic": [1600, 900], "box": [400, 300], "place": [50, 0, 100], "shown": [200, 0, 1400, 900]},
  {"pic": [1600, 900], "box": [400, 300], "place": [100, 100, 100], "shown": [400, 0, 1600, 900]},
  {"pic": [900, 1600], "box": [400, 300], "place": [50, 0, 100], "shown": [0, 0, 900, 675]},
  {"pic": [900, 1600], "box": [400, 300], "place": [0, 100, 100], "shown": [0, 925, 900, 1600]},
  {"pic": [1600, 900], "box": [400, 300], "place": [50, 50, 200], "shown": [500, 225, 1100, 675]},
  {"pic": [800, 600], "box": [400, 300], "place": [0, 100, 100], "shown": [0, 0, 800, 600]},
  {"pic": [40, 30], "box": [400, 300], "place": [50, 50, 100], "shown": [0, 0, 40, 30]}
]
```

- [ ] **Step 2: Write the failing tests** (append to `tests/test_card_core.py`)

```python
def test_reading_and_writing_a_placing():
    assert C.DEFAULT_PLACE == (50.0, 45.0, 100.0)
    assert C.parse_place("50 35 115") == (50.0, 35.0, 115.0)
    assert C.parse_place(" 0  100 ") == (0.0, 100.0, 100.0)                  # a zoom left out is 100
    assert C.parse_place("50,35,115") == (50.0, 35.0, 115.0) and C.parse_place("50; 35; 115") == (50.0, 35.0, 115.0)
    assert C.parse_place("-20 140 50") == (0.0, 100.0, 100.0)                # held in range
    assert C.parse_place("50 50 900") == (50.0, 50.0, 400.0)
    for bad in ("", None, "left top", "50", "1 2 3 4"):
        assert C.parse_place(bad) is None
    assert C.write_place((50, 35.4, 115.2)) == "50 35 115"


@pytest.mark.parametrize("case", CASES["cover_box"])
def test_the_part_of_the_picture_that_is_shown(case):
    assert C.cover_box(*case["pic"], *case["box"], tuple(case["place"])) == pytest.approx(tuple(case["shown"]))


def test_a_cards_placing_wins_over_the_fields():
    field = {"kind": "picture", "takes": "art", "place": "10 20 150"}
    assert C.place_of(field, {"art_place": "50 35 115"}) == (50.0, 35.0, 115.0)
    assert C.place_of(field, {"art_place": ""}) == (10.0, 20.0, 150.0) and C.place_of(field, {}) == (10.0, 20.0, 150.0)
    assert C.place_of(field, {"art_place": "nonsense"}) == (10.0, 20.0, 150.0)
    assert C.place_of({"kind": "picture", "takes": "art"}, {}) == C.DEFAULT_PLACE


def test_dragging_moves_the_picture_with_the_mouse():
    # a 1600 x 900 picture in a 400 x 300 box is shown 533 px wide: 133 px can be moved across, nothing down
    assert C.drag_place((50, 45, 100), -133.33, 40, 1600, 900, 400, 300) == pytest.approx((100.0, 45.0, 100.0), abs=0.1)
    assert C.drag_place((50, 45, 100), 66.67, 0, 1600, 900, 400, 300) == pytest.approx((0.0, 45.0, 100.0), abs=0.1)
    assert C.drag_place((50, 45, 100), 9999, 0, 1600, 900, 400, 300)[0] == 0.0          # never an empty strip
    assert C.drag_place((50, 50, 100), 10, 10, 800, 600, 400, 300) == (50, 50, 100)     # the same shape: nothing to move


def test_place_columns_are_not_listed():
    lay = _layout("creature-duel")
    shown, unused = C.all_columns(lay, [{"name": "x", "art_place": "50 35 115", "frame_place": "", "rarity": "rare", "note_place": "x"}])
    assert "art_place" not in shown and unused == ["rarity", "note_place"]          # only for picture columns
```

The JavaScript check gets the same cases through the twins.

- [ ] **Step 3: Run them to see them fail**

Expected: FAIL, `parse_place` is not defined.

- [ ] **Step 4: Write the functions in both files**

- `parse_place`: two or three numbers separated by spaces, commas or semicolons; across and down held between 0 and 100, zoom between 100 and 400; anything else is `None`.
- `write_place`: three whole numbers with single spaces.
- `cover_box(pic_w, pic_h, box_w, box_h, place)`: `scale = max(box_w / pic_w, box_h / pic_h) * zoom / 100`; the shown part is `box_w / scale` by `box_h / scale` picture pixels; its left is `(pic_w - shown_w) * across / 100`, its top `(pic_h - shown_h) * down / 100`. Returns `(left, top, right, bottom)`.
- `drag_place`: the picture on screen is `pic_w * scale` by `pic_h * scale`; what hangs over is that minus the box; moving the mouse right by `dx` lowers across by `dx / overhang_x * 100`; an axis without overhang (less than one pixel) does not change; the result is held between 0 and 100.
- `all_columns`: a key that ends in `_place` and whose start is a picture column of the layout is in neither list.

- [ ] **Step 5: Run the tests**

Expected: all passed in both languages.

- [ ] **Step 6: Commit**

```bash
git add nodes/card_core.py web/js/card_core.js tests/card_cases.json tests/test_card_core.py tests/js/card_core.check.mjs
git commit -m "feat(cards): a placing for pictures and the part of the picture it shows"
```

---

### Task 2: Drawing with the placing

**Files:**
- Modify: `nodes/card_draw.py`, `web/js/card_draw.js`
- Test: `tests/test_card_draw.py`

**Interfaces:**
- Consumes: `place_of`, `cover_box`, `parse_place`.

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_draw.py`)

```python
def halves():
    pic = Image.new("RGB", (200, 100), (255, 0, 0))
    pic.paste((0, 0, 255), (100, 0, 200, 100))                      # left half red, right half blue
    return D.Pictures(wired={"art": pic})


def test_a_card_places_its_picture():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    left = draw(lay, {"art": "x", "art_place": "0 50 100"}, pictures=halves())[0]
    assert left.getpixel((5, 50))[0] > 200 and left.getpixel((95, 50))[0] > 200          # the left square: all red
    right = draw(lay, {"art": "x", "art_place": "100 50 100"}, pictures=halves())[0]
    assert right.getpixel((5, 50))[2] > 200 and right.getpixel((95, 50))[2] > 200
    zoomed = draw(lay, {"art": "x", "art_place": "0 0 200"}, pictures=halves())[0]
    assert zoomed.getpixel((95, 95))[0] > 200                                           # the top left quarter of the left square


def test_the_field_gives_the_placing_cards_start_with_and_fill_ignores_it():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1], "place": "100 50 100"}])
    assert draw(lay, {"art": "x"}, pictures=halves())[0].getpixel((5, 50))[2] > 200
    assert draw(lay, {"art": "x", "art_place": "0 50 100"}, pictures=halves())[0].getpixel((5, 50))[0] > 200
    fill = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1], "fit": "fill", "place": "100 50 300"}])
    img = draw(fill, {"art": "x", "art_place": "100 50 300"}, pictures=halves())[0]
    assert img.getpixel((5, 50))[0] > 200 and img.getpixel((95, 50))[2] > 200


def test_a_placing_that_cannot_be_read_is_reported():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    _, warnings = draw(lay, {"art": "x", "art_place": "left top"}, pictures=halves())
    assert [w["kind"] for w in warnings] == ["picture"] and "art_place" in warnings[0]["message"]
```

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, the first card shows red and blue (the middle of the picture).

- [ ] **Step 3: Use the placing**

In `render_card`, a `cover` picture is cut with `cover_box` for `place_of(field, card)` and scaled to the box; a card value that is not empty and that `parse_place` cannot read makes the warning `the placing in "art_place" cannot be read; the layout's placing is used`. In `web/js/card_draw.js`, a `cover` picture is an `<img>` in the field's box with `object-fit: cover`, `object-position: <across>% <down>%`, `transform: scale(<zoom / 100>)` and `transform-origin: <across>% <down>%` (as `renderCard` in mock-up 3 does it), which shows the same part as `coverBox`.

- [ ] **Step 4: Run the tests**

Run: `python -m pytest -q`
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_draw.py web/js/card_draw.js tests/test_card_draw.py
git commit -m "feat(cards): pictures are drawn with their placing"
```

---

### Task 3: The "Place" panel, and the layout's setting

**Files:**
- Modify: `web/js/card_deckbuilder.js`, `web/js/card_layout.js`

**Interfaces:**
- Consumes: `placeOf`, `writePlace`, `dragPlace`, `coverBox`; `pictureUrl` (plan 05); `popover`, `ask`.

- [ ] **Step 1: The button and the panel in the Deckbuilder** (port `openPlace` of mock-up 3)

- A button `✥ Place` under the card's thumbnail in cards view, and as the first of the small buttons of a card's line in both views, when the layout has a picture column that is not `fit: fill`. On a card without a picture it says "This card has no picture yet. Choose one first."
- The panel: the picture in a frame that has the shape of the field's box (300 px on its longer side), tabs when the layout has several such columns; a Zoom slider from 100 to 300 with the number beside it; the line "across 50 %, down 35 %"; `Reset`; `Same for all cards`; the explanation with the box's size in mm and the column's name.
- **Drag** changes across and down through `dragPlace`, with the picture's `naturalWidth` and `naturalHeight`; before the picture has loaded, a drag does nothing. **The wheel** over the picture changes the zoom by 10 a notch. **Arrow keys** move by 1, with Shift by 10, while the panel is open.
- Every change writes `writePlace` into the card's `<column>_place`, redraws the drafts, and goes through `node._cardDeckChanged`.
- `Reset` removes the card's value. `Same for all cards` asks ("Give all 60 cards this placing?") and then writes the value into every card as one change.

- [ ] **Step 2: "Placing" in the Layout editor**

In the settings of a picture field with `fit: cover`: one line "Placing" with three number inputs (across, down, zoom) that write the field's `place`; empty means the default and removes the key.

- [ ] **Step 3: Commit**

```bash
git add web/js/card_deckbuilder.js web/js/card_layout.js
git commit -m "feat(cards): move and zoom a card's picture"
```

---

### Task 4: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "ITL Card Deckbuilder": "Place", with one picture of the panel (`assets/CardMaker-place.jpg`), and the three numbers for those who fill them in a sheet.

- [ ] **Step 2: Check on screen (BenQ)**

The seven steps of "Check in the browser" of the issue: among them, that the finished card shows the same part of the picture as the panel. For the Review Focus: a picture with the box's own shape; a value `50,35,115` typed into a CSV; "Same for all cards" on 200 cards.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md assets/CardMaker-place.jpg
git commit -m "docs(cards): placing a picture in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-place-picture
gh pr create --base feature/card-maker --title "Card Deckbuilder: place a picture in its box" --body-file <a file with the report>
```

---

### Task 5: Fixes from the review

Added on 2026-12-23, after Tasks 1 to 4 were built and reviewed (pull request 37, head `59a9b06`). The review found the drawing, the numbers and the undo steps sound: 430,023 random cases of the twins with one difference that no real input reaches, 526 sample pictures drawn by the old and the new code with none differing, and the finished card within 1.3 pixels of the panel. It found one defect that is older than this plan and stops the page, one way to lose a card's text, and four smaller points. Same branch, same pull request. Every point is decided.

The reviewer's scripts are in `...\scratchpad\review11\` (`b1.py` to `b9.py`). Copy what helps; do not run them from there.

**Files:**
- Modify: `web/js/card_core.js`, `nodes/card_core.py`, `web/js/card_deckbuilder.js`, `README.md`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs`

#### Part A: a long run of blanks no longer stops the page (must be fixed before the merge)

Reason: `web/js/card_core.js` takes blanks off the ends of a text with patterns of the form `^X+|X+$`. A browser tries the second half at every place of a long run, so the time grows with its square. A deck with one text of `"Strike"`, 100,000 blanks and `"hard"`, which the limits allow, froze the page for 18.5 s when it was opened, and again for every picture address looked up. `readDeck` strips the whole deck text, so any column is enough. This is older than this plan; it is fixed here because a deck from someone else must not hang the page. Python is not affected: it uses `str.strip`.

- [ ] **A1: One helper in `web/js/card_core.js`** that takes the characters of a given list off both ends of a text by walking in from each end, and one for the end only. No pattern with `+$` or `+|` on a text that comes from a deck, a sheet, a layout or a file name.
- [ ] **A2: Every place the review names uses it:** `STRIP` (and so `strip`, `readDeck`, `fieldFilled`, `fieldShown`, `parseColour`, `parseFill`, `readLayout`, `readSizes`), `CSV_NAME_EDGE` (`readCsv`, `findPicture`, `matchByName`, `isSheetColumn`), `NAME_EDGE` (`pictureSources`, the name of an icon), `BLANK_EDGE` (`splitParagraphs`), the `[ \t]+$` of `unitWidth`, the `^ +| +$` of the card's label (line 770), `trimName` (line 1318), and the `^-+|-+$` of `pictureSubfolder`. Look for others of the same form in the card files of `web/js/` and treat them the same.
- [ ] **A3: The result must not change by one character.** Each list of characters stays what its pattern had (`SPACE` is its own list; a sheet's names lose space, tab, `\r`, `\n` and U+00A0; an icon's name space, tab and U+00A0; a line space and tab). Proof: for every exported function that A2 touches, compare the file before this task with the file after it on at least 20,000 random texts each (blanks of every kind at the ends and inside, other scripts, empty texts); 0 may differ. The file before is `git show 59a9b06:web/js/card_core.js`, copied into your scratch folder.
- [ ] **A4: A check that would have caught it,** in `tests/js/card_core.check.mjs`: each of `strip`, `readDeck`, `readCsv`, `findPicture`, `matchByName`, `pictureSources`, `pictureSubfolder`, `parseColour`, `readSizes`, `splitParagraphs` and `unitWidth` on its worst input of the review's table, with a run of 100,000 characters (4,000 for the last two, which are never given more), returns in under one second. They took 5 to 70 s. In `tests/test_card_core.py` the same for the Python twins that exist, so nobody brings the slowness in there later.
- [ ] **A5: Measure and report** the table of the review again: function, input, time before, time after.

#### Part B: a column the layout reads is never a placing (must be fixed before the merge)

Reason: with a layout that has the picture columns `art` and `art_place`, the second lost its picker, and one drag in the tab "Art" wrote `50 0 100` over the picture's name. The same for a text field that takes `art_place`. Decision 6 above only thought of columns the layout does not know.

- [ ] **B1: Cases first,** shared, in `place_columns` and one for `all_columns`: a layout with the picture columns `art` and `art_place`; a layout whose text field takes `art_place`; a layout that only uses `art_place` in `showIf` or in a pattern (`[art_place] of 9`).
- [ ] **B2: The rule,** in both languages: a picture column has a place column only when no field of the layout reads `<column>_place` (the layout's own columns, as `layout_columns` gives them). Otherwise `place_column` gives nothing for it, `place_columns` and the hiding in `all_columns` leave it out, `place_of` uses only the field's `place`, and `place_problem` says nothing about it.
- [ ] **B3: The page:** such a column has no `✥ Place` button and no tab in the panel; its picker and its cell are as for every other column. When a layout has no column left that can be placed, the button is not there.

#### Part C: the panel

- [ ] **C1: The wheel or an arrow key during a drag is kept.** Reason: the drag remembered the placing of its start, and the next mouse move wrote the old zoom back (`77 45 150`, `77 45 160`, `77 45 150`). After any change that does not come from the drag itself, the drag starts anew from the placing and the pointer's place as they are then.
- [ ] **C2: The wheel is counted by distance, not by events.** Reason: 60 small events of a touchpad went straight to 300 %. Add up `deltaY` (a line of `deltaMode` 1 counts as 16 px, a page as 100 px); every full 100 px is one notch of 10; the rest is kept for the next event and dropped after a rest of 300 ms or when the direction turns.
- [ ] **C3: Only the first pointer drags** (`isPrimary`). Reason: two fingers made the picture jump between two places.
- [ ] **C4: A gesture that changes nothing leaves nothing.** Reason: a card without a placing of its own, dragged away and back, ended with `art_place: "50 45 100"` and a step of undo, and no longer followed its layout. When a drag, a turn of the wheel, a held key or a pull of the slider ends with the deck's text as it was before it began, nothing is written and ComfyUI is not told. When it ends on exactly the placing the card would have without a value of its own, the card's value is removed, as `Reset` does.
- [ ] **C5: "Cancel" in the question of "Same for all cards" opens the panel again,** on the same tab.
- [ ] **C6: The slider's tooltip** says `Arrow keys move the picture. Page Up and Page Down change the zoom.`
- [ ] **C7: These rules become functions without a DOM in `web/js/card_core.js`,** with checks: the wheel's adding up (C2), what a gesture leaves in the card (C4), and what the three number fields of the Layout editor give (all empty removes the key, one filled fills the others).

#### Part D: the search does not look into placings

- [ ] **D1:** `filterCards(cards, query, skip = [])`; the Deckbuilder hands it `placeColumns(layout, cards)`. Reason: after "Same for all cards" a search for `100` found every card, and a search for `10` to find card `010` showed the whole deck. A check for it.

#### Part E: tests that were missing

- [ ] **E1:** `tests/test_card_draw.py`: a placed picture in a box that is not square (2:1), with marks that tell left from right and top from bottom. (Width and height swapped in the call of `cover_box` passed every test.)
- [ ] **E2:** shared cases for `drag_place`: an upright picture dragged down and up (the direction of `down`), and an overhang of just under and just over one pixel.
- [ ] **E3:** a case that fails when the place column shows up in the shown columns, and one that reads the column's name in the warning `the placing in "art_place" cannot be read; the layout's placing is used`.
- [ ] **E4:** in `tests/js/card_core.check.mjs`, random boxes and pictures for `coverBox`: the shown part is inside the picture and not empty (Python has it).

#### Part F: README

- [ ] **F1:** in "Place a picture in its box": a card keeps its placing when another picture is chosen for it, and `Reset` takes it back; the search does not look at placings; a column the layout itself reads under the name `<column>_place` is not used for placings.

#### Part G: close the task

- [ ] **G1: Run everything** (`python -m pytest -q`, all `node tests/js/*.check.mjs`, the tests inside ComfyUI), and commit and push per part.
- [ ] **G2: Check in the browser,** without a window, one screenshot per point:
  1. A deck with one text of `"Strike"`, 100,000 blanks and `"hard"`: it opens at once (give the time; it was 18.5 s). A sheet whose first line has such a run in a name: the same.
  2. A layout with the picture columns `art` and `art_place`: both have their picker; dragging in the panel changes neither picture's name; there is no tab for `art`.
  3. Hold the picture, turn the wheel one notch, move on: the zoom stays.
  4. Sixty wheel events of 4 px: the zoom changes by two notches, not to 300 %.
  5. A card without a placing, dragged away and back to where it was: no `art_place`, no step of undo. Dragged away and left there: one step.
  6. "Same for all cards", then a search for `100`: only cards with 100 in what can be seen.
  7. "Same for all cards", Cancel: the panel is open again.
  8. The steps of the issue's "Check in the browser" still pass; the sample cards are pixel for pixel as before.
- [ ] **G3: A comment on pull request 37** with what this task changed, the table of A5, the test output, and what was left. No new pull request, no merge.

**Known and left:** Python takes up to about one second per card for a text built to be slow (4,000 characters of `**a ` repeated, the most a field shows): the pattern for marks, settled in plan 01, is at fault, and a run can be stopped between two cards. The Layout node's sample card follows a drag after a rest of 150 ms, the draft beside the panel at once. When there is no room below, the panel opens upwards and can cover the draft. The panel's page code has no automated test beyond the functions of C7. A real touchpad, a touchscreen and a real Firefox were not tried.

---

### Task 6: Where plan 11 ended (done)

Written on 2026-12-23, for the record. Nothing here is left to do.

- **Tasks 1 to 4** were built in four commits (`59b01e0` to `59a9b06`), **Task 5** in six (`736f7a7` to `52cc1a9`).
- **One review.** It found the numbers, the drawing and the undo steps sound, and confirmed a defect in older code: a text with a long run of blanks froze the page. Its fix (Task 5, Part A) changed how every text is trimmed in the browser; the old file and the new one give the same result on 25,000 random texts for each of 26 functions (the builder's run) and on 20,000 for each of 18 (my own). The readers that took 10 to 60 s on 100,000 characters take a few milliseconds.
- **No second review.** The change that could have broken something old is the trimming, and that was compared against the old code on random texts by two parties; the rest of Task 5 is small and was checked in the browser.
- **Changed by me after the builder's round,** in `74af056`:
  - A layout has at most 50 font roles, and a role's name and the names of its files have at most 200 characters. A file name of thousands of brackets froze the Layout editor (a pattern in `web/js/card_layout.js`); with 200 characters that pattern takes a tenth of a millisecond.
  - Three lines of the wheel are one notch. With 16 px a line, a browser that counts in lines needed two notches for one step of the zoom.
- **Checked at the end:** `python -m pytest -q` 860 passed, 8 skipped; all eight `tests/js/*.check.mjs` pass (card_core 77); 25 passed inside ComfyUI. The sample cards are pixel for pixel as before (84 by the builder, 526 by the reviewer).
- **In the browser:** every check ran without a window.
- **Not checked by anyone:** a real touchpad, a touchscreen, a real Firefox.
- What the later plans need from this one is in the shared file, under "Plan 11".
