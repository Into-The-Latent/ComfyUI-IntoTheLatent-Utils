# ITL Card Print Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A node ITL Card Print Sheet that lays the cards out on pages with the user's own gap and cut marks, with backs, and saves a PDF, a picture per page, or a picture per card with the back once.

**Architecture:** Where a card and a mark lie on a page is a pure function in `nodes/card_core.py` with a twin for the page's draft. `nodes/card_print.py` builds the pages with Pillow and writes the files. The node is an output node; its settings are stock widgets, and its part of the page shows the pages as a draft before a run and where the files are after it.

**Tech Stack:** Python, Pillow (PDF through `Image.save(..., save_all=True)`), ComfyUI schema node, ES modules.

**Spec:** `docs/issues/2026-12-22-card-maker-7-print-sheet.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-print-sheet`, cut from the milestone branch `feature/card-maker`. **Needs:** plans 03, 04 and 06 merged (bleed; the deck; `card_file_names` and `folder_name`).

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- The node is an output node and needs nothing after it. Its only output is `pages` (IMAGE).
- Paper names say their size: `A4, 210 x 297 mm`, `US Letter, 8.5 x 11 in`, `A3, 297 x 420 mm`, `Custom`.
- Cut marks: `short marks at the page edge`, `a cross at every card corner`, `lines across the page`, `none`. A mark is never drawn on a card: marks are drawn first, cards over them.
- Cards with bleed keep their bleed; the gap is then at least twice the bleed.
- Saving is three switches in any mix: one PDF; a picture per page; a picture per card with **one** `back.png`.
- Files of the same name are overwritten; every path stays inside ComfyUI's `output`.
- The colour of the marks is a STRING input holding `#rrggbb` (default `#000000`); the page puts a colour picker on it.

## Review Focus

1. A batch whose pixel size fits no DPI of the layout, with or without bleed (cards from another layout, or resized on the way): the run stops with a sentence that names both sizes. Task 3.
2. Nothing to print: no cards, or a `copies` column that is 0 everywhere; and `copies` as `2.5`, `-1`, `x`, `3 `: a sentence; odd values count as 1 with a line in the report, `0` as none. Task 1.
3. Numbers that make no sense: a gap of 500, a margin of 200, a mark length of 0 or 99, a custom paper of 10 x 10: held to a range (gap 0 to 50, margin 0 to 50, mark length 0.5 to 20, mark width 0.05 to 2), or the sentence that the card does not fit the page. Tasks 1 and 3.
4. A back of another shape, with see-through parts, or as a batch of several pictures: the first picture, covered and centred, on white. Task 2.
5. Pages too big for memory as one batch (A3 at 600 dpi, 40 pages): every file is still written, page by page; `pages` gives the first page only and the report says so. Task 3.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | The grid, the marks, copies, mirrored places (modify) |
| `nodes/card_print.py` | Pages, the PDF, page pictures, single cards with one back (new) |
| `nodes/card_nodes.py`, `__init__.py` | `ITLCardPrintSheet` (modify) |
| `web/js/card_print.js` | The node's part of the page (new) |
| `tests/test_card_core.py`, `tests/test_card_print.py`, `tests/test_card_nodes.py`, `tests/js/card_core.check.mjs` | Tests (modify, new, modify, modify) |
| `README.md` | Section "ITL Card Print Sheet" (modify) |

---

### Task 1: The grid, the marks, copies

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`, `tests/card_cases.json`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces (Python; twins in camelCase, tuples as arrays): `PAPERS`, `MARK_KINDS = ("short marks at the page edge", "a cross at every card corner", "lines across the page", "none")`, `print_grid`, `cut_marks`, `expand_copies(cards, column="copies") -> tuple[list[int], list[str]]`, `mirror_places(grid, count) -> list[tuple[float, float]]`, `page_count(cards, per_page) -> int`. All lengths in mm.

- [ ] **Step 1: Add the cases to `tests/card_cases.json`**

```json
"print_grid": [
  {"paper": [210, 297], "card": [63.5, 88.9], "gap": 3, "margin": 5, "cols": 3, "rows": 3, "landscape": false,
   "first": [6.75, 12.15], "last": [139.75, 195.95], "xs": [6.75, 70.25, 73.25, 136.75, 139.75, 203.25]},
  {"paper": [210, 297], "card": [63.5, 88.9], "gap": 0, "margin": 5, "cols": 3, "rows": 3, "landscape": false,
   "first": [9.75, 15.15], "last": [136.75, 192.95], "xs": [9.75, 73.25, 73.25, 136.75, 136.75, 200.25]},
  {"paper": [215.9, 279.4], "card": [63.5, 88.9], "gap": 3, "margin": 5, "cols": 4, "rows": 2, "landscape": true},
  {"paper": [297, 420], "card": [63.5, 88.9], "gap": 3, "margin": 5, "cols": 6, "rows": 3, "landscape": true},
  {"paper": [210, 297], "card": [70, 120], "gap": 3, "margin": 5, "cols": 2, "rows": 2, "landscape": false},
  {"paper": [210, 297], "card": [88.9, 63.5], "gap": 3, "margin": 5, "cols": 3, "rows": 3, "landscape": true}
]
```

- [ ] **Step 2: Write the failing tests** (append to `tests/test_card_core.py`)

```python
@pytest.mark.parametrize("case", CASES["print_grid"])
def test_the_print_grid(case):
    g = C.print_grid(*case["paper"], *case["card"], case["gap"], case["margin"])
    assert (g["cols"], g["rows"], g["landscape"]) == (case["cols"], case["rows"], case["landscape"])
    assert len(g["places"]) == case["cols"] * case["rows"]
    assert g["paper"] == (tuple(reversed(case["paper"])) if case["landscape"] else tuple(case["paper"]))
    if "first" in case:
        assert g["places"][0] == pytest.approx(tuple(case["first"])) and g["places"][-1] == pytest.approx(tuple(case["last"]))
        assert g["xs"] == pytest.approx(case["xs"])


def test_a_card_that_fits_no_page_and_numbers_out_of_range():
    with pytest.raises(ValueError, match="does not fit"):
        C.print_grid(210, 297, 250, 250, 3, 5)
    wide = C.print_grid(210, 297, 63.5, 88.9, 500, 200)             # held: gap 50, margin 50
    assert (wide["cols"], wide["rows"], wide["landscape"]) == (2, 1, True)


def test_cut_marks():
    g = C.print_grid(210, 297, 63.5, 88.9, 3, 5)
    edge = C.cut_marks(g, 63.5, 88.9, "short marks at the page edge", 3, 0.25)
    assert len(edge) == 24 and (6.625, 8.15, 0.25, 3) in [tuple(round(v, 3) for v in m) for m in edge]
    lines = C.cut_marks(g, 63.5, 88.9, "lines across the page", 3, 0.25)
    assert len(lines) == 12 and (6.625, 0, 0.25, 297) in [tuple(round(v, 3) for v in m) for m in lines]
    assert len(C.cut_marks(g, 63.5, 88.9, "a cross at every card corner", 3, 0.25)) == 72
    assert C.cut_marks(g, 63.5, 88.9, "none", 3, 0.25) == []
    inside = lambda m: any(x < m[0] and m[0] + m[2] < x + 63.5 and y < m[1] and m[1] + m[3] < y + 88.9 for x, y in g["places"])
    assert not any(inside(m) for m in edge)                         # no edge mark lies on a card


def test_copies_and_mirrored_backs():
    cards = [{"copies": "3"}, {"copies": ""}, {}, {"copies": "0"}, {"copies": "x"}, {"copies": " 2 "}, {"copies": "2.5"}, {"copies": "-1"}]
    order, notes = C.expand_copies(cards)
    assert order == [0, 0, 0, 1, 2, 4, 5, 5, 6, 7] and len(notes) == 3 and "card 5" in notes[0]
    assert C.expand_copies([{"copies": "0"}]) == ([], [])
    g = C.print_grid(210, 297, 63.5, 88.9, 3, 5)
    back = C.mirror_places(g, 4)                                    # 3 in the first row, 1 in the second
    assert back[0] == pytest.approx(g["places"][2]) and back[2] == pytest.approx(g["places"][0])
    assert back[3] == pytest.approx(g["places"][5])                 # the first of a row lies at the right end on the back
    assert (C.page_count(list(range(10)), 9), C.page_count([], 9)) == (2, 0)
```

The first mark of `edge` in that test: the first cut line is at `x = 6.75`; a mark 0.25 wide is centred on it (`6.625`), 3 long, and ends 1 mm above the grid (`12.15 - 1 - 3 = 8.15`).

- [ ] **Step 3: Run them to see them fail**

Expected: FAIL, `print_grid` is not defined.

- [ ] **Step 4: Write the functions in both files**

- **`print_grid`:** gap held between 0 and 50, margin between 0 and 50. For the paper as given and turned: `cols = floor((paper_w - 2 * margin + gap) / (card_w + gap))`, rows the same with heights. The direction with more cards wins; equal counts keep the paper as given. No card in either direction raises `A card of <w> x <h> mm does not fit the page of <w> x <h> mm with a margin of <m> mm.` The grid is centred. `places` are the top left corners row by row; `xs` and `ys` are the left and right (top and bottom) edges of every column (row), in order; `paper` is the page as used.
- **`cut_marks`** gives rectangles `(x, y, width, height)`: at the page edge, for every `x` of `xs` one mark above the grid and one below (`length` long, `width` wide, centred on the cut, 1 mm away from the grid), and the same for every `y` at the left and the right; across the page, one rectangle per cut from edge to edge; a cross, at every pair of `xs` and `ys`, one horizontal and one vertical bar of `2 * length`, centred on the corner. Length held between 0.5 and 20, width between 0.05 and 2.
- **`expand_copies`:** the card's index once for an empty or missing value, as often as a whole number says, never for `0`. A value that is no whole number from 0 up counts as 1 and gives the note `card <n>: "<value>" is no number of copies, it is printed once`.
- **`mirror_places`:** the place of the `i`-th card on a back page: its row, and the column counted from the right.

- [ ] **Step 5: Run the tests**

Expected: all passed in both languages.

- [ ] **Step 6: Commit**

```bash
git add nodes/card_core.py web/js/card_core.js tests/card_cases.json tests/test_card_core.py tests/js/card_core.check.mjs
git commit -m "feat(cards): the print grid, cut marks, copies and mirrored backs"
```

---

### Task 2: Pages and files

**Files:**
- Create: `nodes/card_print.py`
- Test: `tests/test_card_print.py`

**Interfaces:**
- Consumes: Task 1; `card_px`, `parse_colour`; `card_file_names` (plan 06).
- Produces:
  ```python
  def card_kind(size_px: tuple[int, int], layout: dict) -> tuple[int, bool]     # (dpi, has bleed); raises when it fits none
  def fit_back(back: "Image.Image", size_px: tuple[int, int]) -> "Image.Image"  # covered, centred, on white, RGB
  def build_pages(cards: list["Image.Image"], layout: dict, *, paper: tuple[float, float], gap: float, margin: float,
                  marks: str, mark_length: float, mark_width: float, mark_colour: str,
                  back: "Image.Image | None" = None, order: list[int] | None = None):
          # a generator of (page picture RGB, "front" | "back"); cards come at cut size or with bleed
  def save_pdf(pages, path: str, dpi: int) -> int                               # pages written
  def save_page_pictures(pages, path_stem: str, dpi: int) -> list[str]          # "<stem>-01.png", ...
  def save_single_cards(cards, names: list[str], folder: str, dpi: int, back=None) -> list[str]
  def grid_note(layout: dict, has_bleed: bool, gap: float) -> tuple[float, str]  # (the gap used, a note or "")
  ```

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_print.py
import re

import pytest
from PIL import Image

from nodes import card_core as C
from nodes import card_print as P

LAY = C.read_layout({"format": "itl-card-layout", "version": 1, "name": "t", "fields": [],
                     "size": {"width_mm": 63.5, "height_mm": 88.9, "dpi": 100, "bleed_mm": 2.54}})     # 250 x 350 px, 10 px bleed
OPTS = dict(paper=(210.0, 297.0), gap=3.0, margin=5.0, marks="short marks at the page edge",
            mark_length=3.0, mark_width=0.5, mark_colour="#ff0000")


def cards(n, size=(250, 350)):
    return [Image.new("RGB", size, (0, 40 + i, 200)) for i in range(n)]


def test_what_kind_of_cards_these_are():
    assert P.card_kind((250, 350), LAY) == (100, False) and P.card_kind((270, 370), LAY) == (100, True)
    assert P.card_kind((750, 1050), LAY) == (300, False)
    with pytest.raises(ValueError, match="260 x 360.*250 x 350"):
        P.card_kind((260, 360), LAY)


def test_pages_of_fronts():
    pages = list(P.build_pages(cards(10), LAY, **OPTS))               # poker cards on A4 with a 3 mm gap: 3 x 3
    assert [kind for _, kind in pages] == ["front", "front"]
    page = pages[0][0]
    assert page.size == (827, 1169) and page.mode == "RGB"            # A4 at 100 dpi
    g = C.print_grid(210, 297, 63.5, 88.9, 3, 5)
    x, y = (round(v / 25.4 * 100) for v in g["places"][0])
    assert page.getpixel((x + 5, y + 5)) == (0, 40, 200) and page.getpixel((2, 2)) == (255, 255, 255)
    assert page.getpixel((x, y - 8)) == (255, 0, 0)                   # a red mark above the first cut
    x9, y9 = (round(v / 25.4 * 100) for v in g["places"][8])
    assert pages[1][0].getpixel((x + 5, y + 5)) == (0, 49, 200) and pages[1][0].getpixel((x9 + 5, y9 + 5)) == (255, 255, 255)


def test_backs_lie_behind_their_fronts():
    back = Image.new("RGBA", (40, 40), (0, 255, 0, 128))
    pages = list(P.build_pages(cards(4), LAY, **{**OPTS, "marks": "none"}, back=back))
    assert [kind for _, kind in pages] == ["front", "back"]
    g = C.print_grid(210, 297, 63.5, 88.9, 3, 5)
    px = lambda place: tuple(round(v / 25.4 * 100) + 20 for v in place)
    back_page = pages[1][0]
    assert back_page.getpixel(px(g["places"][2]))[1] > 120             # the first card's back lies at the right end
    assert back_page.getpixel(px(g["places"][5]))[1] > 120             # the fourth card: second row, right end
    assert back_page.getpixel(px(g["places"][3])) == (255, 255, 255)


def test_cards_with_bleed_keep_it_and_copies_repeat():
    gap, note = P.grid_note(LAY, True, 1.0)
    assert gap == pytest.approx(5.08) and "twice the bleed" in note
    assert P.grid_note(LAY, False, 1.0) == (1.0, "")
    pages = list(P.build_pages(cards(2, (270, 370)), LAY, **{**OPTS, "gap": gap}, order=[0, 0, 0, 1]))
    g = C.print_grid(210, 297, 63.5, 88.9, gap, 5)
    x, y = (round(v / 25.4 * 100) for v in g["places"][0])
    assert pages[0][0].getpixel((x - 5, y - 5)) == (0, 40, 200)       # the bleed lies outside the cut
    x3, y3 = (round(v / 25.4 * 100) for v in g["places"][3])
    assert pages[0][0].getpixel((x3 + 5, y3 + 5)) == (0, 41, 200)


def test_the_files(tmp_path):
    pages = [p for p, _ in P.build_pages(cards(10), LAY, **OPTS)]
    assert P.save_pdf(iter(pages), str(tmp_path / "print.pdf"), 100) == 2
    data = (tmp_path / "print.pdf").read_bytes()
    assert data.startswith(b"%PDF") and len(re.findall(rb"/Type\s*/Page\b(?!s)", data)) == 2
    box = [float(v) for v in re.search(rb"/MediaBox\s*\[\s*([\d.\s]+)\]", data).group(1).split()]
    assert box[2] == pytest.approx(595.3, abs=1.0) and box[3] == pytest.approx(841.9, abs=1.0)          # A4 in points
    names = P.save_page_pictures(iter(pages), str(tmp_path / "print"), 100)
    assert [n.rsplit("-", 1)[1] for n in names] == ["01.png", "02.png"]
    assert Image.open(names[0]).info["dpi"] == pytest.approx((100, 100), abs=0.5)


def test_single_cards_and_one_back(tmp_path):
    back = Image.new("RGB", (400, 100), (0, 255, 0))
    for n in (1, 3, 60):
        folder = tmp_path / f"set{n}"
        written = P.save_single_cards(cards(n), [f"card-{i + 1:03}.png" for i in range(n)], str(folder), 100, back=back)
        assert len(list(folder.glob("card-*.png"))) == n and len(list(folder.glob("back.png"))) == 1 and len(written) == n + 1
        assert Image.open(folder / "back.png").size == Image.open(folder / "card-001.png").size == (250, 350)
    P.save_single_cards(cards(1), ["a.png"], str(tmp_path / "none"), 100)
    assert (tmp_path / "none" / "a.png").is_file() and not (tmp_path / "none" / "back.png").exists()
```

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, `nodes.card_print` does not exist.

- [ ] **Step 3: Write `nodes/card_print.py`**

- **`card_kind`:** for the DPI of the layout, then 150, 300, 600: the size equals `card_px(layout, dpi)` (cut size) or `card_px(layout, dpi, bleed=True)`. No match raises `The cards are <w> x <h> px. This layout makes <w> x <h> px at <dpi> dpi (<w> x <h> with bleed). Are they from another layout?`
- **`grid_note`:** with bleed, a gap below twice the layout's bleed is raised to it, with the note `The gap is <n> mm: cards with bleed need twice the bleed between them.`
- **`build_pages`:** the page is the paper at the cards' DPI, white. The grid is made for the card at cut size. First the marks in `mark_colour`, then the cards: a card with bleed is pasted so that its cut edge lies on the grid. `order` (from `expand_copies`) says which card goes where; without it, each card once. With `back`, every page of fronts is followed by a page of backs at `mirror_places`, the back made with `fit_back` to the size of the cards. It is a generator, so a long deck does not hold every page at once.
- **`fit_back`:** the first picture when it is a list; pasted on white when it has see-through parts; scaled to cover the size and cut around its middle.
- **`save_pdf`:** the first page's `save(path, "PDF", save_all=True, append_images=<the rest>, resolution=dpi)`. **`save_page_pictures`:** `<stem>-01.png` and so on, with `dpi=(dpi, dpi)`. **`save_single_cards`:** each card under its name, with the DPI, then `back.png` once when a back is given, `fit_back` to the cards' size. All three make the folder when it is missing and return what they wrote.

- [ ] **Step 4: Run the tests**

Run: `python -m pytest tests/test_card_print.py -q`
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_print.py tests/test_card_print.py
git commit -m "feat(cards): print pages, PDF, page pictures and single cards with one back"
```

---

### Task 3: The node

**Files:**
- Modify: `nodes/card_nodes.py`, `__init__.py`
- Test: `tests/test_card_nodes.py`

**Interfaces:**
- Produces: `class ITLCardPrintSheet`, node id `ITLCardPrintSheet`, display name `ITL Card Print Sheet`, `is_output_node=True`. Inputs in this order: `cards` (IMAGE), `layout` (STRING, `force_input=True`), `deck` (STRING, `force_input=True`, optional), `back` (IMAGE, optional), `paper` (combo: the keys of `PAPERS`, then `Custom`), `paper_width_mm` (FLOAT 210), `paper_height_mm` (FLOAT 297), `margin_mm` (FLOAT 5), `gap_mm` (FLOAT 3), `cut_marks` (combo of `MARK_KINDS`), `mark_length_mm` (FLOAT 3), `mark_width_mm` (FLOAT 0.25), `mark_colour` (STRING `#000000`), `backs` (combo: `no back pages`, `a back page after each page`), `save_pdf` (BOOLEAN, on), `save_pages` (BOOLEAN, off), `save_cards` (BOOLEAN, off), `file_name` (STRING `cards/[deck]/print`), `card_file_name` (STRING `[id]_[name]`). Output: `pages` (IMAGE). `ui`: `{"images": [...], "itl_card_print": [<JSON text>]}` with `{"files": [...], "folder": str, "per_page": int, "pages": int, "notes": [...], "cards": int, "deck_cards": int | null}`.

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_nodes.py`)

```python
def sheet(out_dir, n=3, **kw):
    from nodes.card_nodes import ITLCardPrintSheet
    lay = json.dumps({"format": "itl-card-layout", "version": 1, "name": "t", "fields": [],
                      "size": {"width_mm": 63.5, "height_mm": 88.9, "dpi": 100, "bleed_mm": 2.54}})
    args = dict(cards=torch.rand((n, 350, 250, 3)), layout=lay, paper="A4, 210 x 297 mm", paper_width_mm=210.0, paper_height_mm=297.0,
                margin_mm=5.0, gap_mm=3.0, cut_marks="short marks at the page edge", mark_length_mm=3.0, mark_width_mm=0.25,
                mark_colour="#000000", backs="no back pages", save_pdf=True, save_pages=False, save_cards=False,
                file_name="cards/[deck]/print", card_file_name="[id]_[name]")
    return ITLCardPrintSheet.execute(**{**args, **kw})


def test_the_print_sheet_writes_a_pdf(out_dir):
    out = sheet(out_dir, 10)
    assert out.result[0].shape == (2, 1169, 827, 3)
    told = json.loads(out.ui["itl_card_print"][0])
    assert told["files"] == ["cards/untitled/print.pdf"] and (told["per_page"], told["pages"]) == (9, 2)
    assert (out_dir / "cards" / "untitled" / "print.pdf").is_file()


def test_each_mix_of_the_three_switches(out_dir):
    deck = json.dumps({"format": "itl-card-deck", "version": 1, "name": "My Deck", "cards": [
        {"id": "1", "name": "Drake", "copies": "3"}, {"id": "2", "name": "Tide"}, {"id": "3", "name": "Moss"}]})
    back = torch.zeros((1, 50, 50, 3))
    out = sheet(out_dir, 3, deck=deck, back=back, save_pdf=False, save_pages=True, save_cards=True, backs="a back page after each page")
    told = json.loads(out.ui["itl_card_print"][0])
    folder = out_dir / "cards" / "my-deck"
    assert sorted(p.name for p in folder.iterdir()) == ["print-01.png", "print-02.png", "print-cards"]
    assert sorted(p.name for p in (folder / "print-cards").iterdir()) == ["1_drake.png", "2_tide.png", "3_moss.png", "back.png"]
    assert told["pages"] == 2 and told["cards"] == 3 and told["deck_cards"] == 3
    nothing = sheet(out_dir, 3, save_pdf=False)
    assert json.loads(nothing.ui["itl_card_print"][0])["files"] == [] and nothing.result[0].shape[0] == 1


def test_the_sentences_of_the_print_sheet(out_dir):
    with pytest.raises(ValueError, match="another layout"):
        sheet(out_dir, cards=torch.rand((1, 360, 260, 3)))
    with pytest.raises(ValueError, match="back"):
        sheet(out_dir, backs="a back page after each page")
    with pytest.raises(ValueError, match="does not fit"):
        sheet(out_dir, paper="Custom", paper_width_mm=10.0, paper_height_mm=10.0)
    with pytest.raises(ValueError, match="output folder"):
        sheet(out_dir, file_name="../x")
    few = sheet(out_dir, 1, deck=json.dumps([{"id": "1"}, {"id": "2"}, {"id": "3"}]))
    assert "1 of 3" in " ".join(json.loads(few.ui["itl_card_print"][0])["notes"])


def test_pages_too_big_for_one_batch_are_still_written(out_dir, monkeypatch):
    import nodes.card_nodes as N
    monkeypatch.setattr(N, "MAX_BATCH_BYTES", 20_000_000)                 # two A4 pages at 100 dpi are 23 MB
    out = sheet(out_dir, 10)
    assert out.result[0].shape[0] == 1 and "first page" in " ".join(json.loads(out.ui["itl_card_print"][0])["notes"])
    assert (out_dir / "cards" / "untitled" / "print.pdf").stat().st_size > 1000
```

- [ ] **Step 2: Run them to see them fail**

Run the runner script.
Expected: FAIL, `ITLCardPrintSheet` cannot be imported.

- [ ] **Step 3: Write the node and register it**

- The cards of the batch become PIL pictures; `card_kind` gives DPI and bleed; `grid_note` the gap. `MAX_BATCH_BYTES` is the module constant the Composer's memory check uses (4 GB); name it so if plan 01 called it otherwise.
- With `deck` wired: `expand_copies` gives the order on the pages (the notes go into `notes`), and when the batch holds fewer cards than the deck, `order` is each card of the batch once and a note says `The sheet holds <n> of <m> cards.` With a batch of as many cards as the deck, copies apply.
- `backs` set to back pages without a wired `back` raises `Back pages need a picture: wire one into "back", or choose "no back pages".`
- The folder and the file stem come from `folder_name` applied to `file_name` (its last part is the stem, the rest the folder; `[deck]` from the deck's name, `untitled` without a deck).
- Pages are made once and written as they come: the PDF (through a list when `save_pdf` is on; see the note below), the page pictures, and, with `save_cards`, the folder `<stem>-cards` with names from `card_file_names(card_file_name, <the deck's cards>)` when a deck with as many cards as the batch is wired, else `card-001.png` and so on, and `back.png` once when `back` is wired.
- `pages` is the batch of all pages; above `MAX_BATCH_BYTES` it is the first page only, with the note `The pages are too large to hand on together; "pages" holds the first page only. All files were written.` In that case the pages are generated a second time for the PDF instead of being held in a list.
- `ui["images"]`: every page saved small (at most 800 px high) into ComfyUI's temp folder, for the node's own view.
- The description says which side to turn the paper for the backs (the long side), that a home printer can be off by a millimetre, and to print at 100 %.

- [ ] **Step 4: Run the tests**

Run the runner script and `python -m pytest -q`.
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_nodes.py __init__.py tests/test_card_nodes.py
git commit -m "feat(cards): ITL Card Print Sheet"
```

---

### Task 4: The node's part of the page

**Files:**
- Create: `web/js/card_print.js`

**Interfaces:**
- Consumes: `supportBar`; `printGrid`, `cutMarks`, `expandCopies`, `mirrorPlaces`, `PAPERS`; `drawCard`; `downstreamNodes`, `isRoot` from `web/js/ideogram4_prompt_builder.js`.

- [ ] **Step 1: Build it** (port `printSheet` of mock-up 3)

- The support bar first. The stock widgets stay as they are; `paper_width_mm` and `paper_height_mm` are hidden unless `paper` is `Custom`; `card_file_name` is hidden unless `save_cards` is on; `mark_colour` gets a colour picker beside it that writes `#rrggbb` into the widget.
- **The pages as a draft** under the widgets: the page in its proportions, the cards as drafts (from the Layout and the Deckbuilder found by walking the wires back from `cards` and `layout`), the marks in their colour, a back page when backs are on (the wired back cannot be known before a run: a grey card with the word "back"), two arrows with "Page 2 of 14, the backs", and the word "draft". It follows every widget.
- With `save_cards` on, a strip under the page: the cards small, a plus sign, one back with "back, once".
- **The line under it:** "9 cards a page, portrait. 60 cards make 7 pages and 7 pages of backs." and what a run will write, as in mock-up 3.
- **"▶ Make the print sheet":** queues this node alone, `app.queuePrompt(0, 1, [String(node.id)])`, with the same care for subgraphs as `runEdit` in `web/js/image_edit.js`.
- **After a run** (`onExecuted`, `message.itl_card_print`): the made pages replace the draft; a line "Saved: output/cards/latent-realms/print.pdf" with a link to `/view?filename=print.pdf&subfolder=cards%2Flatent-realms&type=output` (`target="_blank"`), one line per kind of file written; the notes in yellow.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_print.js
git commit -m "feat(cards): the Print Sheet's pages, button and saved files in the page"
```

---

### Task 5: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "Card Maker", after "ITL Card Composer": "### ITL Card Print Sheet" with how it is wired (the picture of the issue), paper, gap and the four kinds of cut marks, backs and which side to turn, the three ways to save, the `copies` column, printing at 100 %.

- [ ] **Step 2: Check on screen (BenQ)**

The ten steps of "Check in the browser" of the issue. Printing a page and measuring a card, and holding a sheet against the light, cannot be done by the session: name them as steps for the owner. In their place, open the PDF and read its page size, and compare the places of fronts and backs in the two page pictures.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md
git commit -m "docs(cards): ITL Card Print Sheet in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-print-sheet
gh pr create --base feature/card-maker --title "ITL Card Print Sheet: pages for the printer, as a PDF or as pictures" --body-file <a file with the report>
```
