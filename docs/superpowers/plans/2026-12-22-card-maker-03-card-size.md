# Card Size Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A card can have any size, typed in mm, inches or pixels; a size can be kept under "My sizes" and removed again; the layout knows bleed and safe edge, shows them as guides, and the Composer can make cards with bleed.

**Architecture:** Units, limits and the sizes file are pure functions in `nodes/card_core.py` with twins in `web/js/card_core.js`. Bleed is drawn by `nodes/card_draw.py`: the picture grows by a whole number of pixels on each side and the fields that reach a card edge are stretched into it. The size part of the Layout editor grows in `web/js/card_layout.js`; "My sizes" is one userdata file.

**Tech Stack:** Python, Pillow, ES modules, ComfyUI's userdata API.

**Spec:** `docs/issues/2026-12-22-card-maker-3-card-size.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-size`, cut from the milestone branch `feature/card-maker`. **Needs:** plan 02 merged.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- A layout file always holds millimetres. Units are only how a number is shown and typed.
- Limits: each side from 20 to 300 mm.
- "My sizes" is the one file `ComfyUI/user/default/itl/cards/sizes.json`, format `itl-card-sizes`, version 1.
- **Pixels with bleed:** the cut size in pixels plus `round(bleed_mm / 25.4 * dpi)` on each side, so the cut-size card lies unchanged in the middle. Poker at 300 dpi with 3 mm is 820 x 1120. (The issue's example says 821 x 1121; that was the mock-up rounding the whole size. The line under the size fields shows the build's numbers.)
- Texts exactly as in the issue: `Custom…`, `Save as my size…`, `Remove from my sizes`, the legend of the guides.

## Brought in line with plans 01 and 02 as built (2026-12-22)

This plan was written before the code existed. Plans 01 and 02 are merged; where this plan and the code disagree about what they built, the code is right. Read "What the build and the review of plan 01 settled" and "What the build and the two reviews of plan 02 settled" in the shared file. For this plan in particular:

- **Rounding:** every whole pixel in `card_core.py` comes from `half_up`, in the twin from `halfUp` (`Math.round`). That holds for `from_mm` to pixels and for the pixels of the bleed.
- **The reader's limits stay.** `read_layout` takes a side up to 2000 mm and up to 2400 dpi. The limits of this plan, 20 to 300 mm, are what the editor lets a person type and what `sizes.json` may hold. A layout file that already holds another size is shown as it is, as a custom size; it is not refused.
- **A box does not leave the card for the bleed.** A field that reaches an edge is stretched into the bleed by `edge_sides`. `moveBox` and `holdBox` of plan 02 stay as they are.
- **Where the size part lives:** `drawSize()` in `web/js/card_layout.js`, with `standardSize()` and `sizeLabel()` of `web/js/card_core.js`. The "Guides" switch is there, switched off (`guides` in `build()`); this plan switches it on.
- **Nothing from a file or a workflow is trusted.** `node.properties.cardUnit` comes with a workflow: only `mm`, `in` and `px` are taken, anything else is `mm`. A size's name from `sizes.json` is text on the page: it goes through `el` (never HTML). `read_sizes` leaves out a size whose name is no text, is longer than 60 characters, or whose sides are no numbers inside the limits, and reads at most 100 sizes. The path `itl/cards/sizes.json` is a fixed text in the code; no part of it comes from a file.
- **The same in both languages:** `parse_number`, `to_mm`, `from_mm`, `size_ok`, `read_sizes`, `write_sizes`, `edge_sides`, `crosses_safe_edge` and `card_px` with bleed give the same results and the same sentences. Put the cases both must agree on into `tests/card_cases.json` (a list `sizes`, a list `edges`), read by both test files, as plan 02 did with `layout_errors`. Patterns name their characters (no `\s`, no `.`).
- **A change that is "the same, only faster or stricter"** is compared with the old behaviour before it is committed, with real fonts and with odd values, not only with ordinary ones.
- **The new input `edge` of the Composer goes last,** after `corners`, so workflows saved before keep their values.
- The numbers of this plan's tests were run against the code: Poker at 300 dpi with 3 mm of bleed is 820 x 1120 px, at 600 dpi 1642 x 2242.

## Review Focus

1. A size typed as no number, as zero, negative, with a comma, or with its unit (`63,5`, `2.5 in`, `-4`, `abc`): a comma works; the rest turns the field red and the last good size stays. Task 1 and Task 4.
2. A `sizes.json` that is broken, was edited by hand, has a size outside the limits or two sizes of one name: the usable ones show, one line says what was left out, and saving a size does not lose the others. Task 1.
3. Bleed 0 with "with bleed": the cut-size card, no error. Task 2.
4. A field that reaches an edge and is turned by 90 or 180 degrees: its box on the card is what is stretched into the bleed. Task 2.
5. A 300 mm card at 600 dpi (7,087 px): the editor warns above 4,096 px, and the Composer's memory check of plan 01 still decides whether the run starts. Task 3.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | Units, limits, the sizes file, edge fields, safe-edge test (modify) |
| `nodes/card_draw.py` | `render_card(..., edge=...)` (modify) |
| `nodes/card_nodes.py` | Composer input `edge` (modify) |
| `web/js/card_layout.js` | The size part: custom, units, My sizes, DPI, corner, bleed, safe edge, guides (modify) |
| `web/js/card_draw.js` | Nothing new to draw; the guides are the editor's (no change) |
| `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/test_card_nodes.py`, `tests/js/card_core.check.mjs` | Tests (modify) |
| `README.md` | Sizes in "ITL Card Layout" (modify) |

---

### Task 1: Units, limits and the sizes file

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces (Python; JavaScript twins in camelCase): `SIZE_LIMITS_MM`, `to_mm`, `from_mm`, `parse_number`, `size_ok(width_mm, height_mm) -> bool`, `read_sizes`, `write_sizes`, and `card_px(layout, dpi=None, bleed=False)`.
- Produces (JavaScript only): `setCustomSize(layout, width_mm, height_mm) -> layout`, `addSize(sizes, name, width_mm, height_mm) -> sizes` (a size of that name is replaced), `removeSize(sizes, name) -> sizes`, `sizeChoice(layout, sizes) -> "p:<key>" | "m:<name>" | "custom"`.

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_core.py`)

```python
def test_units():
    assert C.to_mm(2.5, "in", 300) == pytest.approx(63.5)
    assert C.to_mm(750, "px", 300) == pytest.approx(63.5)
    assert C.to_mm(63.5, "mm", 600) == 63.5
    assert C.from_mm(63.5, "px", 300) == 750 and C.from_mm(63.5, "px", 600) == 1500
    assert C.from_mm(63.5, "in", 300) == pytest.approx(2.5)
    assert C.parse_number("63,5") == 63.5 and C.parse_number(" 2.5 ") == 2.5
    for bad in ("abc", "", "2.5 in", "1,2,3", None):
        assert C.parse_number(bad) is None


def test_size_limits():
    assert C.SIZE_LIMITS_MM == (20.0, 300.0)
    assert C.size_ok(20, 300) and not C.size_ok(19.9, 80) and not C.size_ok(80, 300.1) and not C.size_ok(0, -4)


def test_pixels_with_bleed():
    lay = _layout("creature-duel")
    assert C.card_px(lay, bleed=True) == (820, 1120) and C.card_px(lay, 600, bleed=True) == (1642, 2242)
    lay["size"]["bleed_mm"] = 0
    assert C.card_px(lay, bleed=True) == (750, 1050)


def test_the_sizes_file():
    one = {"name": "Dungeon tile", "width_mm": 80, "height_mm": 80}
    text = C.write_sizes([one])
    assert json.loads(text) == {"format": "itl-card-sizes", "version": 1, "sizes": [one]}
    assert C.read_sizes(text) == ([one], "") and C.read_sizes("") == ([], "")
    sizes, problem = C.read_sizes("{nope")
    assert sizes == [] and "sizes.json" in problem
    mixed = {"format": "itl-card-sizes", "version": 1, "sizes": [
        one, {"name": "", "width_mm": 50, "height_mm": 50}, {"name": "tiny", "width_mm": 5, "height_mm": 50},
        {"name": "Dungeon tile", "width_mm": 90, "height_mm": 90}, "words"]}
    sizes, problem = C.read_sizes(json.dumps(mixed))
    assert sizes == [{"name": "Dungeon tile", "width_mm": 90, "height_mm": 90}]      # of two with one name the later one counts
    assert "3" in problem
```

And the same in `tests/js/card_core.check.mjs` (`toMm`, `fromMm`, `parseNumber`, `sizeOk`, `cardPx` with `{ bleed: true }` as third argument, `readSizes` returning `{ sizes, problem }`, `writeSizes`), plus:

```js
t("custom size, my sizes, and which entry the dropdown shows", () => {
  const lay = layout("creature-duel");
  const mine = C.addSize([], "Dungeon tile", 80, 80);
  assert.equal(C.sizeChoice(lay, mine), "p:poker");
  const custom = C.setCustomSize(lay, 80, 80);
  assert.deepEqual([custom.size.name, custom.size.width_mm, custom.size.height_mm], ["Custom", 80, 80]);
  assert.equal(C.sizeChoice(custom, []), "custom");
  assert.equal(C.sizeChoice({ ...custom, size: { ...custom.size, name: "Dungeon tile" } }, mine), "m:Dungeon tile");
  assert.equal(C.sizeChoice({ ...custom, size: { ...custom.size, name: "Dungeon tile" } }, []), "custom");   // removed from the list: custom
  assert.deepEqual(C.addSize(mine, "Dungeon tile", 90, 90), [{ name: "Dungeon tile", width_mm: 90, height_mm: 90 }]);
  assert.deepEqual(C.removeSize(mine, "Dungeon tile"), []);
  assert.equal(C.sizeChoice(C.turnCard(lay), mine), "p:poker");                                              // a turned poker card is still Poker
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `python -m pytest tests/test_card_core.py -q` and `node tests/js/card_core.check.mjs`
Expected: FAIL, `to_mm` and `toMm` are not defined.

- [ ] **Step 3: Write the functions in both files**

Not fixed by the tests: `from_mm` rounds pixels to whole numbers and leaves mm and inches unrounded; `parse_number` accepts one decimal comma or point and outer spaces, nothing else; `read_sizes` never raises: what it cannot use it leaves out, and `problem` is one sentence that names the file and how many entries were left out; `write_sizes` writes the sizes in the given order.

- [ ] **Step 4: Run the tests**

Expected: all passed in both.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_core.py web/js/card_core.js tests/test_card_core.py tests/js/card_core.check.mjs
git commit -m "feat(cards): units, size limits and the file of own sizes"
```

---

### Task 2: Bleed in the finished card

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `nodes/card_draw.py`, `nodes/card_nodes.py`
- Test: `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/test_card_nodes.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces: `edge_sides(field, layout) -> set[str]` (twin `edgeSides`, giving a sorted array); `crosses_safe_edge(field, layout) -> bool` (twin `crossesSafeEdge`); `render_card(..., edge="cut")` with `edge` one of `"cut"`, `"bleed"`; a new warning kind `"bleed"`. The Composer gets the input `edge` (`"cut size"`, `"with bleed"`) after `corners`.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_core.py
def test_which_edges_a_field_reaches():
    lay = _layout("creature-duel")                                   # 63.5 x 88.9 mm
    assert C.edge_sides({"box": [0, 0, 1, 1]}, lay) == {"left", "top", "right", "bottom"}
    assert C.edge_sides({"box": [0, 0, 1, 0.5]}, lay) == {"left", "top", "right"}
    assert C.edge_sides({"box": [0.005, 0.1, 0.5, 0.5]}, lay) == {"left"}     # 0.3 mm from the edge counts
    assert C.edge_sides({"box": [0.01, 0.1, 0.5, 0.5]}, lay) == set()         # 0.6 mm does not


def test_text_over_the_safe_edge():
    lay = _layout("creature-duel")                                   # safe edge 3 mm = 4.7 % of the width
    assert C.crosses_safe_edge({"kind": "text", "box": [0.02, 0.5, 0.5, 0.1]}, lay)
    assert not C.crosses_safe_edge({"kind": "text", "box": [0.085, 0.05, 0.56, 0.06]}, lay)
    assert not C.crosses_safe_edge({"kind": "shape", "box": [0, 0, 1, 1]}, lay)       # only text, text blocks, lists and icons count
```

```python
# tests/test_card_draw.py
def test_bleed_grows_the_card_and_edge_fields_reach_into_it():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ff0000"},
                {"kind": "shape", "box": [0.25, 0.25, 0.5, 0.5], "fill": "#0000ff"}], bleed_mm=2.54)
    img, warnings = draw(lay, edge="bleed")
    assert img.size == (120, 120) and warnings == []                 # a 100 px card with 10 px of bleed on every side
    assert img.getpixel((2, 2)) == (255, 0, 0, 255)
    assert img.getpixel((36, 60)) == (0, 0, 255, 255) and img.getpixel((33, 60)) == (255, 0, 0, 255)   # the inner field did not move


def test_a_side_without_an_edge_field_gets_the_background_and_a_line():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 0.5], "fill": "#ff0000"}], bleed_mm=2.54)
    img, warnings = draw(lay, edge="bleed")
    assert img.getpixel((60, 117)) == (0, 0, 0, 255)
    assert [w["kind"] for w in warnings] == ["bleed"] and "bottom" in warnings[0]["message"]


def test_a_turned_edge_field_is_stretched_by_its_box_on_the_card():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "rotate": 180, "fill": "linear-gradient(#ff0000, #0000ff)"}], bleed_mm=2.54)
    img, _ = draw(lay, edge="bleed")
    assert img.getpixel((60, 2))[2] > 200 and img.getpixel((60, 117))[0] > 200


def test_bleed_zero_and_round_corners():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"}], bleed_mm=0)
    assert draw(lay, edge="bleed")[0].size == (100, 100)
    with pytest.raises(ValueError, match="bleed"):
        draw(tiny([]), edge="bleed", corners="round")
```

```python
# tests/test_card_nodes.py
def test_cards_with_bleed():
    cards, mask, _ = run(edge="with bleed")
    assert cards.shape == (3, 1120, 820, 3) and float(mask.min()) == 1.0
    with pytest.raises(ValueError, match="bleed"):
        run(edge="with bleed", corners="round, see-through")
```

The JavaScript check gets `edgeSides` and `crossesSafeEdge` with the same cases.

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, `edge_sides` is not defined; `render_card` knows no `edge`.

- [ ] **Step 3: Write it**

- `edge_sides`: a side is reached when the box's edge is within 0.5 mm of the card's edge on that side.
- `crosses_safe_edge`: for the kinds `text`, `textblock`, `list`, `icons`: true when any side of the box is closer to the cut than `safe_mm`.
- `render_card(..., edge="bleed")`: the picture is `card_px(layout, dpi, bleed=True)`. Every field is drawn where it would be on the cut-size card, moved in by the bleed. A field's box is first widened by the bleed on each side that `edge_sides` names, and the field is drawn into that wider box (a picture is fitted to the wider box, a shape fills it, a gradient runs over it); turning happens after that. A side that no drawn field reaches shows the layout's background and makes one warning of the kind `bleed`: `nothing reaches the <side> edge, so the bleed there is the background colour`.
- `edge="bleed"` with `corners="round"` raises: `A card with bleed is cut later, so it has square corners. Choose "square", or make it at cut size.`
- The Composer maps `"cut size"` to `"cut"` and `"with bleed"` to `"bleed"`, and its memory check uses the pixels with bleed.

- [ ] **Step 4: Run the tests**

Run: `python -m pytest -q`, `node tests/js/card_core.check.mjs`, the runner script.
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes web/js/card_core.js tests
git commit -m "feat(cards): cards with bleed, and which fields reach an edge"
```

---

### Task 3: The size part of the Layout editor

**Files:**
- Modify: `web/js/card_layout.js`

**Interfaces:**
- Consumes: Task 1 and 2; `files` and `askName`, `ask` from `web/js/card_ui.js`.

- [ ] **Step 1: Build it as in mock-up 3** (`sizeUI`, `sizeInfo`, and the handlers of `size`, `flip`, `sw`, `sh`, `unit`, `dpi`, `corner`, `bleed`, `safe`, `savesize`, `delsize`)

- The dropdown has the groups "Standard sizes", "My sizes (sizes.json)" and the entry `Custom…`; it shows `sizeChoice(layout, sizes)`.
- `Custom…` keeps the size the card has and makes Width and Height editable; a standard or own size shows them greyed.
- Unit: mm, in, px; the unit is kept per node (`node.properties.cardUnit`), never in the layout.
- Width and Height: `parseNumber`, `toMm`, `sizeOk`. A value that is no number or outside the limits turns the field red and changes nothing.
- The line under them: `<w> x <h> px at <dpi> dpi` and `with bleed <w> x <h> px`; above 4,096 px on a side a second line in yellow: "Above 4096 px a run gets slow."
- DPI 300 or 600; Corner, Bleed, Safe edge in mm, not below 0.
- **My sizes:** read `itl/cards/sizes.json` when the node is made and every time the dropdown is opened (`readSizes`; its `problem` goes to the status line). `Save as my size…` (shown for a custom size) asks for a name, asks again before it replaces a size of that name, reads the file afresh, adds, writes, and sets `size.name`. `Remove from my sizes` (shown for an own size) reads afresh, removes, writes, and sets `size.name` to `Custom`.
- **Guides** (the switch built in plan 02 now shows something): a red dashed line at the bleed, outside the card; a solid white line at the cut; a green dashed line at the safe edge; the one-line legend under the card. The editor's card area grows by the bleed while guides are on.
- A text, text block, list or icons field for which `crossesSafeEdge` is true gets a small yellow corner on its box and one line in its settings: "Closer to the cut than the safe edge."
- Every change goes through `node._cardLayoutChanged`, so undo covers sizes too.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_layout.js
git commit -m "feat(cards): own sizes, units, bleed and safe edge in the layout editor"
```

---

### Task 4: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "ITL Card Layout": sizes (the six, Custom, units), "My sizes" and where the file is, bleed and safe edge in two sentences each. In "ITL Card Composer": the input `edge`.

- [ ] **Step 2: Check on screen (BenQ)**

The six steps of "Check in the browser" of the issue. In addition, for the Review Focus: type `63,5`, `abc`, `-4`, `2.5 in` and `5` into Width; put a broken `sizes.json` into the test ComfyUI's user folder and open the dropdown; set 300 x 300 mm at 600 dpi and read the warning.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md
git commit -m "docs(cards): sizes, bleed and safe edge in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-size
gh pr create --base feature/card-maker --title "Card size: your own sizes, bleed and safe edge" --body-file <a file with the report>
```

---

### Task 5: The bleed is the card's own edge, mirrored

Added on 2026-12-22, after Tasks 1 to 4 were built (pull request 34). The builder showed that the rule of Task 2 gives a wrong card: a field that reaches an edge was widened by the bleed, so the frame picture of `creature-duel` grew from 750 x 1050 to 820 x 1120 px while the texts stayed, and its panels no longer sat under them. A text at the edge moved into the strip that is cut off. The rule is replaced. Same branch, same pull request.

**Decided:** with `edge="bleed"` the card is drawn exactly as with `edge="cut"` and square corners. Then the picture grows by `bleed_px(layout, dpi)` on every side, and the new strip is the card's own edge mirrored outwards: the pixel at distance d outside the cut line is the pixel at distance d inside it (the edge row itself is seen twice). The corners of the strip are mirrored both ways. A bleed wider than the card goes on mirroring. Reason: nothing on the card may move or change its size, whatever the layout holds, and a print shop only needs the edge to run on.

What goes with it:
- No field is widened, and no kind of field is treated differently. `edge_sides` (Python and its twin `edgeSides`), `into_bleed` and everything that only they use are removed, with their tests and their list `edges` in `tests/card_cases.json` when nothing else reads it. `crosses_safe_edge` and what it needs stay: the editor's hint uses them.
- The warning kind `bleed` is gone: a side that "nothing reaches" no longer exists. The report of a card with bleed has the same lines as at cut size.
- `nodes/card_nodes.py`: the input `edge`, the memory check with the pixels with bleed and the fingerprint stay as built.
- The editor (`web/js/card_layout.js`) is not changed by this task: the guides show where the bleed ends, the draft shows the card at cut size.

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `nodes/card_draw.py`
- Modify: `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/card_cases.json`, `tests/js/card_core.check.mjs`, `README.md`

- [ ] **Step 1: Replace the tests of Task 2 for the drawing** (`tests/test_card_draw.py`; `tiny` makes a card of 100 x 100 px, and `bleed_mm=2.54` is 10 px)

```python
def test_a_card_with_bleed_holds_the_cut_size_card_in_its_middle():
    for fields in ([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "linear-gradient(90deg, #ff0000, #0000ff)"},
                    {"kind": "text", "takes": "name", "box": [0, 0, 1, 0.3], "color": "#ffffff"}],
                   [{"kind": "shape", "box": [0, 0, 1, 0.5], "fill": "#ff0000", "rotate": 180},
                    {"kind": "shape", "box": [0.25, 0.25, 0.5, 0.5], "fill": "#0000ff"}]):
        lay = tiny(fields, bleed_mm=2.54)
        cut, cut_warnings = draw(lay, {"name": "Edge"})
        bled, warnings = draw(lay, {"name": "Edge"}, edge="bleed")
        assert bled.size == (120, 120) and warnings == cut_warnings
        assert bled.crop((10, 10, 110, 110)).tobytes() == cut.tobytes()


def test_the_bleed_is_the_cards_own_edge_mirrored():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "linear-gradient(135deg, #ff0000, #00ff00 50%, #0000ff)"}], bleed_mm=2.54)
    bled = draw(lay, edge="bleed")[0]
    for d in range(10):                                    # d pixels outside the cut line is d pixels inside it
        for at in (10, 37, 60, 109):
            assert bled.getpixel((9 - d, at)) == bled.getpixel((10 + d, at))          # left
            assert bled.getpixel((110 + d, at)) == bled.getpixel((109 - d, at))       # right
            assert bled.getpixel((at, 9 - d)) == bled.getpixel((at, 10 + d))          # top
            assert bled.getpixel((at, 110 + d)) == bled.getpixel((at, 109 - d))       # bottom
    assert bled.getpixel((0, 0)) == bled.getpixel((19, 19)) and bled.getpixel((119, 0)) == bled.getpixel((100, 19))   # corners, both ways


def test_a_bleed_wider_than_the_card_and_no_bleed():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 0.5], "fill": "#ff0000"}], bleed_mm=38.1)       # 150 px around a card of 100
    bled = draw(lay, edge="bleed")[0]
    assert bled.size == (400, 400) and bled.crop((150, 150, 250, 250)).tobytes() == draw(lay)[0].tobytes()
    assert draw(tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"}], bleed_mm=0), edge="bleed")[0].size == (100, 100)
    with pytest.raises(ValueError, match="bleed"):
        draw(tiny([]), edge="bleed", corners="round")
```

Take out the tests of Task 2 that pinned the widening and the warning (`test_bleed_grows_the_card_and_edge_fields_reach_into_it`, `test_a_side_without_an_edge_field_gets_the_background_and_a_line`, `test_a_turned_edge_field_is_stretched_by_its_box_on_the_card`, `test_bleed_zero_and_round_corners`, and whatever else tests `edge_sides`, `into_bleed` or the kind `bleed`). `test_cards_with_bleed` in `tests/test_card_nodes.py` stays as it is.

- [ ] **Step 2: Run them to see them fail** with the code as it is (the first one fails on a card whose field reaches an edge).

- [ ] **Step 3: Change `nodes/card_draw.py`:** draw the card as at cut size, then pad it. `numpy.pad(pixels, ((b, b), (b, b), (0, 0)), mode="symmetric")` on the RGBA picture does exactly what is decided above, also for a bleed wider than the card. Remove the widening, `edge_sides`, the warning, in both languages.

- [ ] **Step 4: Two comparisons, both must come out clean**
  1. With `edge="cut"`: all sample cards of the five starters are pixel for pixel what they are at `2ab5498`.
  2. With `edge="bleed"`: for all sample cards of the five starters, at the layout's dpi and at 150 and 600, the middle of the picture (without `bleed_px` on each side) is pixel for pixel the cut-size card, and the report is the same.

- [ ] **Step 5: README:** in "Card size, bleed and safe edge" and at the input `edge`: with bleed the card is the same card with its own edge mirrored outwards by the bleed; nothing on it moves. Take out what the text says about fields that reach an edge and about the line in the report.

- [ ] **Step 6: Run everything** (`python -m pytest -q`, all `node tests/js/*.check.mjs`, the tests inside ComfyUI), **commit, push.** `fix(cards): the bleed is the card's own edge mirrored, nothing on the card moves`

- [ ] **Step 7: Check on screen (BenQ):** the Composer with `with bleed` for `creature-duel` and `oracle-deck`: 820 x 1120 px and 897 x 1487 px; the frame's panels sit under their texts as at cut size; the strip shows the frame running on. One screenshot of each card at full size, looked at. Then a comment on pull request 34 (`gh pr comment 34 --body-file <file>`) that says what this task changed, with the test output and the two comparisons. No new pull request, no merge.

---

### Task 6: Fixes from the review

Added on 2026-12-22, after Tasks 1 to 5 were built and reviewed (pull request 34). The review found nothing against the rules and no way to do harm through `sizes.json` or a workflow, and the bleed in the finished card is right. It found two defects in the editor and some small ones. Same branch, same pull request. Every point is decided.

**Files:**
- Modify: `web/js/card_layout.js`, `nodes/card_core.py`, `web/js/card_core.js`, `README.md`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs`

#### Part A: a refused size changes nothing

Reason: every keystroke that was a number inside the limits was taken at once. Typing `500` into Width went through `5` (refused), `50` (taken) and `500` (refused), and left a red `500` in the field over a card 50 mm wide. "Save as my size…" then saved 50. Corner, Bleed and Safe edge did the same.

- [ ] **A1: Decided behaviour, for Width, Height, Corner, Bleed and Safe edge**
  - When a field gets the focus, the editor remembers the layout's size as it is then.
  - While typing, a text that is allowed is taken at once (the card follows), as now. A text that is not allowed turns the field red **and puts the remembered size back**. So after `500` the card is as wide as before the typing began.
  - When the field is left with a text that is not allowed, it shows the card's value again and the red goes.
  - One change is one step of undo: the layout before the focus and the layout after the field is left, not one step per keystroke.
  - "Save as my size…" always saves the size the card has, which is now never a half-typed one.
- [ ] **A2: Check it on screen with typed keys** (Part D). `fill()` of the test browser sets the whole value at once and cannot see this defect: use `press_sequentially` or `keyboard.type`.

#### Part B: `sizes.json` is not written over a file that cannot be read

Reason: `sizesToChange` reads the file and asks; `writeSizes` then reads it a second time and dropped that read's `problem`. A file that became unreadable or newer while the "Overwrite it?" question was open was replaced by a file with one size, and the status line said "Saved".

- [ ] **B1: Change `web/js/card_layout.js`**
  - The read right before a write counts. When it has a `problem` the person was not asked about in this step, nothing is written and the status line says the problem and `Nothing was saved.`
  - When a read has no problem and the status line still shows the last problem of `sizes.json`, that line is cleared. Reason: the warning stayed after the file was mended.

#### Part C: the readers, and the tests that were missing

- [ ] **C1: Cases and tests first**
  - `tests/card_cases.json`, list `sizes` (read by both languages): an entry named `Custom`, one named `Poker` and one named `bridge` (any case) are left out and counted in the problem line; the name `"\ufeff"` is kept and the name `"\u001c"` is left out, as Python gives it now (the twin must strip the same characters, not `trim()`).
  - List `safe_edge`: a text whose box starts 2.9 mm from the left edge of a Poker card crosses a safe edge of 3 mm; one at 3.0 mm does not.
  - `tests/test_card_core.py` and the JavaScript check: `bleed_px` of a layout with `bleed_mm` 3.175 at 100 dpi is 13 (it is exactly 12.5 pixels; `round` would give 12).
  - `tests/test_card_draw.py`: `edge="bleed"` with `corners="round"` raises also when the layout's bleed is 0.
- [ ] **C2: Change both readers:** `read_sizes` and its twin leave out a size whose name is `Custom` or the name of a standard size, whatever its case. Reason: the editor refuses to save such a name, and an entry of that name from a file edited by hand could not be removed in the editor.
- [ ] **C3: README**, in "Card size, bleed and safe edge": a size is taken when its field is left or as soon as what is typed is a size that is allowed; a red field means the card kept the size it had. And half a sentence at the safe edge: a text turned by another angle than a quarter turn is not checked against it.

#### Part D: close the task

- [ ] **D1: Run everything** (`python -m pytest -q`, all `node tests/js/*.check.mjs`, the tests inside ComfyUI), commit and push per part: `fix(cards): a size that is refused changes nothing` (A), `fix(cards): sizes.json is not written over a file that cannot be read` (B), `fix(cards): reserved names are left out of my sizes, and checks that were missing` (C).
- [ ] **D2: Check on screen (BenQ)** with the test ComfyUI, typed with real keys, a screenshot through the browser per point:
  1. A custom card of 80 x 80 mm. Select all in Width and type `500`: the field is red and the card is 80 x 80. Leave the field: it shows 80 again. The same with `1000`, `25 cm` and `-40`.
  2. Type `90` into Width: the card is 90 x 80. Undo once: 80 x 80.
  3. Bleed: type `1e2`: red, the bleed stays what it was. Type `5`: the red guide moves out.
  4. With a red `500` in Width, press "Save as my size…": what is saved is 80 x 80 (look into the file).
  5. `sizes.json` holds three sizes. Start "Save as my size…" with the name of one of them, so the question "Overwrite?" is open; replace the file by `{nope` on disk; press Overwrite: nothing is written (the file is still `{nope`), and the status line says so.
  6. Put a `sizes.json` with entries named `Custom`, `Poker` and one good one into the folder: only the good one is listed, and the status line counts the two.
  7. The six steps of the issue's "Check in the browser" still pass.
- [ ] **D3: A comment on pull request 34** with what this task changed and the test output. No new pull request, no merge.

**Known and left:** Python and JavaScript read a `sizes.json` differently when it holds a whole number of 5,000 digits or a value nested 3,000 deep (Python calls the whole file no JSON, the browser leaves out only that entry); only the browser reads this file. `to_mm` and `from_mm` with a dpi of 0 or a number near the limit of a float differ too; no layout that was read can hold such values. An API prompt saved before this branch has no `edge` and is refused; the node is not released.

---

### Task 7: Where plan 03 ended (done)

A record, not work to do. Task 6 was built on 2026-12-22 and checked by the planning session: 514 tests green, the checks in Node and the tests inside ComfyUI pass, the on-screen points were typed with real keys on the BenQ. There was no second full review: Task 6 carried out the review's own findings.

**Open, handed to plan 04:** the number fields in a field's settings of the Layout editor (box in mm, largest and smallest text size) still take a number on the way to a refused one. The shared file says how typed fields behave; plan 04 builds the helper and moves these fields to it.

**Known and left:** pressing Enter does not count as leaving a field; a line close to the card's edge shows twice in a mirrored bleed; no printed card was checked.
