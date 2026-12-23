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
