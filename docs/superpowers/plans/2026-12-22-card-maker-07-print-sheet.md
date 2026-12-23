# ITL Card Print Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A node ITL Card Print Sheet that lays the cards out on pages with the user's own gap and cut marks, with backs, and saves a PDF, a picture per page, or a picture per card with the back once.

**Architecture:** Where a card and a mark lie on a page is a pure function in `nodes/card_core.py` with a twin for the page's sketch. `nodes/card_print.py` builds the pages with Pillow and writes the files. The node is an output node; its settings are stock widgets, and its part of the page shows a sketch of a page before a run and where the files are after it (see "Brought in line", point 13).

**Tech Stack:** Python, Pillow (the PDF page by page, `Image.save(path, "PDF", append=True)`), ComfyUI schema node, ES modules.

**Spec:** `docs/issues/2026-12-22-card-maker-7-print-sheet.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`, then the section "Brought in line" below: where it and a task differ, it counts.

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

## Brought in line with plans 01 to 06 and 11 to 13

Written on 2026-12-23, after plan 06 was merged (`5d22817`), from the code as it is and from a prototype (`proto\print7.py`, `proto\pdf7.py` in `E:\AI\ideas\trading-card-game-with-comfyui\11_milestone\drafts\`; it gives every number of Task 1). **Where this section and a task below differ, this section counts.** Every point is decided.

### The grid and the marks (Task 1)

**1. The count of the grid gets a hair.** `cols = floor((room - 2 * margin + gap) / (size + gap) + 1e-9)`, rows likewise, in both languages. Reason: with floats, three cards of 70 mm on 210 mm with no gap and no margin came out as 2. New shared case: paper `[210, 297]`, card `[70, 99]`, gap 0, margin 0 gives 3 columns and 3 rows, not turned.

**2. Marks at the page edge are cut at the edge that can be printed, and stand 0.5 mm from the grid, not 1.** Reason: with poker cards on A4 and a gap of 3 the grid begins 6.75 mm from the left edge. A mark of 3 mm that ends 1 mm from the grid lies from 2.75 to 5.75 mm, and `margin_mm` says the printer cannot print the first 5.
- A mark of the kind `short marks at the page edge` lies between `margin` and `grid - 0.5` on its side; where that room is shorter than the asked length the mark is as long as the room; a rest of less than 0.5 mm is dropped. So no mark leaves the page (with a margin of 0 and a length of 20 the prototype gave `y = -8.85`).
- `cut_marks(grid, card_w, card_h, kind, length, width, margin)` takes the margin as its last argument (the grid does not hold it), held between 0 and 50 as in `print_grid`.
- It gives the rectangles as before. A second function says what was shortened: `short_marks(grid, length, margin) -> bool`, true when a mark at the page edge has less room than `length` on any side. The node's note for it: `The cut marks at the page edge are shorter than <n> mm: there is no more room between the cards and the edge the printer can print. A smaller gap gives them room.`
- Not chosen: more margin in the count of the grid. It would take the third column from poker cards on A4, the main use.
- The rule was run as a prototype (`proto\print7b.py`, its `cut_marks` and `short_marks` are the code to follow): on 39,199 random pages no mark lies outside the edge that can be printed and none touches a card; marks were dropped for lack of room on 2,875 of them, each time with `short_marks` true.
- The numbers of the plan's test change: the first mark above the grid is `(6.625, 8.65, 0.25, 3)` (it ends 0.5 mm above `12.15`). Add the mark at the left of the first row: `x` from 5 to 6.25, so `(5, 12.025, 1.25, 0.25)`: 1.25 mm long, because the room between the margin and the grid is 1.75 mm and 0.5 of it stays free. With these numbers `short_marks` is true for a length of 3 and false for a length of 1.
- The crosses and the lines across the page are as the plan has them; a part of a cross that would lie outside the page is cut at the page.

**3. `expand_copies` reads a value as the cards of a deck are read.** The value through `_as_text` (a deck from JSON can hold the number 3, or 2.0, which is "2"), blanks cut with `strip(" \t\u00a0")`, then `[0-9]{1,3}` as a whole: at most 999 copies of one card. Empty or missing is 1, `0` is none, anything else is 1 with the note. And a limit for the whole: more than 20,000 cards on the sheets of one run raises `<n> cards on the sheets are more than the 20,000 one run can lay out. Print fewer copies, or fewer cards at a time.` Reason: 5,000 cards with 999 copies each would be five million. The plan's test stays; add `{"copies": 3}` (three times), `{"copies": "1000"}` (once, with the note) and the limit.

**4. `mirror_places` holds on a turned page** (checked in the prototype: 4 columns, the fifth card lies in column 4 of row 2). No change; add that case.

### Pages and files (Task 2)

**5. The PDF is written page by page.** The first page with `save(path, "PDF", resolution=dpi)`, every further one with `save(path, "PDF", resolution=dpi, append=True)`. Tried with Pillow 12.3 in ComfyUI's Python: six pages of A4 at 300 dpi, the right page size, 849 KB against 806 KB in one call. So only one page is in memory, `save_pdf` takes a generator, and **the second making of the pages for big batches in Task 3 goes**: the pages are made once, each is written to every file that is wanted, and kept for `pages` only while the batch stays under the limit.
- A file written like this keeps the page objects of the steps before. The test counts the pages by the last `/Count` in the file, not by `/Type /Page`.
- `save_pdf(pages, path, dpi)` so becomes a writer that is fed: `PdfWriter(path, dpi)` with `add(page)` and `count`, or a generator loop inside the node; the builder chooses, the test is "ten cards give a file whose last `/Count` is 2 and whose page size is A4 in points".
- A PDF that cannot be written (the file is open in a viewer on Windows) raises `The file output/<folder>/<name>.pdf could not be written: <reason>. Is it open in another program?`

**6. Names and folders come from plan 06, with no second rule.**
- `file_name` (default `cards/[deck]/print`) is a folder pattern and a file stem: cut at the last `/` (a `\` counts as `/`, as in `folder_name`). The folder part goes through `folder_name(pattern, deck_name)`, the stem through `clean_name`; a stem that is empty after that raises `file_name needs a name behind the last "/", as in cards/[deck]/print.`
- The path through `_output_path` and `_make_folder` of `nodes/card_nodes.py`.
- A `file_name` without a `/` (`print`) writes into ComfyUI's output folder itself. That is the one case in which no folder is asked of `_output_path`, which refuses the output folder; the single cards then lie in `output/print-cards/`, which goes through `_output_path` as every folder.
- The single cards: folder `<stem>-cards` beside the PDF, names from `card_file_names(card_file_name, <the deck's cards>, suffix)` with the suffix `_bleed` when the batch has bleed, as the Composer names them; without a deck, or with a deck of another number of cards than the batch, `card-001.png` and so on. `back.png` once. If a card is named `back.png` by its pattern, the back is `back-2.png`; say so in the notes.
- `[deck]` without a wired deck is `untitled`, as `folder_name` has it.

**7. `card_kind` tries the layout's DPI first, then 150, 300, 600, each at cut size and with bleed** (the Composer's `dpi` choices). Keep the sentence of the plan. A batch of pictures with a fourth channel cannot come (IMAGE is RGB).

**8. The memory limit is the Composer's `MAX_GB`,** not a new constant: the plan's `MAX_BATCH_BYTES` does not exist. `pages` holds all pages while `count * width * height * 12 / 1e9` stays under `MAX_GB`, else the first page with the note of the plan. The test sets `N.MAX_GB` small with `monkeypatch`.

### The node (Task 3)

**9. `mark_colour` is read with `parse_colour`;** a text that is no colour raises `mark_colour is no colour: write it as #rrggbb, for example #000000.`

**10. Numbers are held, not refused:** gap 0 to 50, margin 0 to 50, mark length 0.5 to 20, mark width 0.05 to 2, a custom paper side 20 to 2,000 mm. A value that is no finite number counts as the default. Reason: a workflow can hold anything.

**11. The report for the page is `ui["itl_card_print"]`: one JSON text** with `folder`, `files` (paths under `output`, `/` between the parts), `per_page`, `pages`, `back_pages`, `landscape`, `cards` (in the batch), `deck_cards` (or null), `on_sheets` (with copies), `notes`. The node also keeps ComfyUI's own preview: `ui["images"]` are the made pages, small (at most 800 px high), in the temp folder.

**12. Wires that can be wrong are said, not guessed:** `cards` of another number than the deck (the note of the plan); a `deck` that cannot be read (`The text wired into deck is no deck: <reason>`, as the Composer says it); a `layout` that cannot be read likewise.

### The node's part of the page (Task 4)

**13. ComfyUI's own preview shows the made pages; the node adds a sketch before a run and the list of files after it.** This follows the owner's choice for the Composer on 2026-12-23 (ComfyUI's preview and a report under it) and replaces the drawn draft of the plan.
- **Before a run:** a small sketch of one page in its proportions: the cards as boxes with their number in the deck, the marks in their colour and at their places, the margin as a dotted line. Two arrows when there is more than one page ("Page 2 of 14, the backs"). Under it the line of the plan ("9 cards a page, portrait. 60 cards make 7 pages and 7 pages of backs.") and what a run will write. No card is drawn before a run: the Deckbuilder has the draft of a card, and nine drafts a page at every change of a number would cost what plan 06 measured for a check pass.
- The sketch needs the card's size and the number of cards: from the Layout node wired into `layout` (`upstreamLayoutNode`-like lookup; export what is needed from `web/js/card_deckbuilder.js`, do not copy it) and from the Deckbuilder wired into `deck`. Without them it says what to wire.
- **After a run:** ComfyUI's preview has the pages. Under it one line per file that was written, as a link to `/view?filename=…&subfolder=…&type=output` (`target="_blank"`, the names through `encodeURIComponent`), and the notes in yellow. The lines are built as elements with `textContent`, never as HTML.
- The widget of this part follows what plan 06 settled for the Composer's report: `serialize = false`, never the height 0, the wheel rule, `memory()` for what must survive an undo, and hearing of a run through the `executed` event and `onExecuted` both.
- `paper_width_mm` and `paper_height_mm` are shown only with `Custom`, `card_file_name` only with `save_cards`; `mark_colour` gets a colour picker beside it. Hide a widget as the pack's other nodes do it (look at `web/js/image_edit.js` and the Layout editor); a hidden widget keeps its value.
- **"▶ Make the print sheet"** queues this node alone, with the care for subgraphs of `makeCard` in `web/js/card_deckbuilder.js` (`serverNames`); export it, do not copy it.

**14. Nothing in the page is built anew on an event the user did not cause** (plan 06): the end of a run changes the list of files and nothing else.

### The check on screen (Task 5)

**15. Without a window** (shared file, "How to check on screen", point 7). "Print the page at 100 % and measure" and "hold the sheet against the light" cannot be done by a script. In their place: read the PDF's page size in points; compare the place of a card and of a mark in the page picture, in pixels, with the grid in mm; compare the places of fronts and backs in two page pictures. The report says that nobody printed a page, and names the two steps for the owner.

**16. Bold and italic together (plan 13)** changes nothing here: the print sheet takes finished pictures.

### Changed after the build (2026-12-23)

**17. The PDF is written by the pack itself, not by Pillow** (`PdfWriter` in `nodes/card_print.py`; this replaces point 5). Reason: the builder measured what point 5 had not: Pillow reads the whole file again for every page it appends. 100 pages took 6 s, 200 pages 42 s, and near 1,000 pages Pillow gives up; the prototype of point 5 had tried six pages. A PDF of pictures is a simple file: every page is one JPEG picture (quality 92, full colour detail) in its true size, the objects are written one after the other, and the list of pages and the table of the objects are written at the end. 2,000 pages take 2 s, one page is in memory, and the file size is as before. `close()` writes the end of the file; the node calls it also when a run was stopped, so the file holds the pages made so far. With no page there is no file.
- It was checked with a reader that is not ours: Windows' own PDF reader (`Windows.Data.Pdf`, from PowerShell 5.1: `proto\readpdf.ps1`) reads the files with the right number of pages and the right size (595.20 x 841.92 pt for A4) and draws a page with the cards and the marks at their places. The tests read the file back by its own table (`read_pdf` in `tests/test_card_print.py`).
- Not chosen: 25 pages per append with Pillow (it keeps 25 pages in memory and still rewrites the file again and again).

**18. Which side to turn the paper over** depends on how the page lies: the backs are mirrored left to right, so an upright page is turned over its long side and a page that lies across over its short side. The builder found that the plan named the long side for all; the node's description, the README and the line under the sketch name the right side.

**19. What the builder settled, and stays:** the marks of cards with bleed stand 0.5 mm outside the bleed (`cut_marks` and `short_marks` take `bleed` as an optional last argument); `grid_note` lies in `nodes/card_core.py` with a twin, because the sketch needs it; a page that would hold over 20,000 cards, a single page above `MAX_GB` and a bleed above 25 mm are refused with a sentence; `validate_inputs` lets numbers out of range through to be held; `[deck]` works in the file's own name and a typed `.pdf` or `.png` is taken off; with more pictures than the deck has cards each picture is printed once; marks are drawn on back pages too; the sketch looks every 300 ms at the values and the wired nodes, because no event tells it of their changes; the small picture of the wired back beside the pages is left out.

**20. The note about short marks is said only when a mark at the page edge is under a millimetre or left out** (`marks_note`; this changes the note of point 2). Reason: with the settings a new node has, poker cards on A4 with a gap of 3, the marks at the sides are 1.25 mm long, and the node showed a yellow note from the first moment. Shorter than asked is the usual case and can be seen in the sketch and on the page. `short_marks` still says whether a mark is shorter than asked.

### Review Focus, added

6. A mark that leaves the page, lies on a card, or lies in the edge the printer cannot print. Task 1.
7. A `file_name` that would leave the output folder, is empty, ends in `/`, or names a file that is open: a sentence. Task 3.
8. 5,000 cards with copies: the limit of 20,000, and the time and memory of a long PDF (written page by page). Tasks 1 and 3.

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

---

### Task 6: Fixes from the review

Added on 2026-12-23, after Tasks 1 to 5 were built and reviewed (pull request 41, head `d1cfacb`). The review found no file written outside ComfyUI's output folder (about 1,670 names, 1,000 of them written), no card written over another, no broken PDF (20 files read by Windows' own reader, among them 2,000 pages, a run that was stopped and a full disk), no card, mark or back at a wrong place (209 random runs against its own arithmetic), and Python and JavaScript alike on 4,000 random cases. It found five places where the sketch or the node's own line says something that is not true, two small faults in Python, and 24 broken rules of 57 that no test notices. Same branch, same pull request. Every point is decided.

The reviewer's scripts and logs are in `...\scratchpad\review07\ps\`. Copy what helps; do not run them from there.

**Files:** `nodes/card_core.py`, `web/js/card_core.js`, `nodes/card_nodes.py`, `nodes/card_print.py`, `web/js/card_print.js`, `tests/*`, `README.md` if a sentence changes.

#### Part A: the sketch says what a run does

- [ ] **A1: Which card goes where is one rule in both languages.** `_sheet_order` of `nodes/card_nodes.py` moves to `nodes/card_core.py` as `sheet_order(count, cards)` with the twin `sheetOrder` and shared cases: `count` is the number of pictures in the batch, `cards` the deck's cards or `None`; it gives `(order, notes)` and raises (in JavaScript: gives the error as the other functions of the sheet do) with the sentence it has now when every card says 0 copies. The node and `planOf` of `web/js/card_print.js` both call it. `planOf` gives it the number of pictures the Composer will make: 1 with "only the chosen card", else the number of cards of the Composer's deck.
  - So a deck of one card with `copies` 3 and "only the chosen card" shows three cards, as the run prints them (the sketch showed one).
  - So a deck wired into the sheet that is another one than the Composer's shows what the run says: `There are 5 pictures in cards, but the deck has 2 cards: each picture is printed once.` (the sketch showed 18 cards). The Composer's deck is `sheetSources(composer).deckNode`.
- [ ] **A2: An input of the sheet that comes through a wire** cannot be seen by the sketch: `Sketch.see()` asks for every value whether its input is linked, as it does for the Composer's. The sketch still draws with the value the node itself holds, and one plain line under it says: `gap_mm comes through a wire: the sketch shows the value of this node, a run may differ.` With several: `gap_mm and mark_colour come through wires: the sketch shows the values of this node, a run may differ.` With `file_name` or `card_file_name` wired, the line "A run writes into …" gives way to `Where a run writes comes through a wire.`
- [ ] **A3: `card_number` beyond the deck** with "only the chosen card": the sketch shows no page and says the sentence the Composer says in a run, `There is no card 9: the deck has 4 cards.` (it showed all cards).
- [ ] **A4: "The print sheet is being made." goes when the run fails or is stopped.** The node listens to `execution_error` and `execution_interrupted` of `app.api` and clears that line; the listeners go when the node is removed, as the one for `executed` does.

#### Part B: two small faults in Python

- [ ] **B1: A page with a side of more than 65,500 px** cannot be a JPEG, so not a page of the PDF. `PdfWriter.add` says so before it makes the picture: `A page of <w> x <h> px is too large for a PDF: a side can have 65,500 px at most. Make the cards at a lower dpi, or save a picture per page.` Reason: Pillow's own error came through (`broken data stream when writing image file`). Whatever else goes wrong while the JPEG is made becomes the sentence "could not be written" too.
- [ ] **B2: Known and left, write it into the README's table of marks in half a sentence:** a wide mark at the page edge is centred on its cut, so up to half of its width can lie in the edge the printer cannot print.

#### Part C: tests that were missing

For the PDF (`tests/test_card_print.py`; `read_pdf` checks the table and the pictures, not what a page draws):
- [ ] Every page draws its own picture, upright and in full size: the page object names its picture and its contents, the contents are exactly `q <w> 0 0 <h> 0 0 cm /Im0 Do Q` with the page's size, and the trailer names `/Root`. With three pages of three colours, page 2 holds the second colour (order), and no two pages the same picture.
- [ ] The quality: a page of fine noise comes back from the PDF with a mean difference of at most 4 of 255 per channel (with quality 20 it is far more), and the JPEG has no colour detail left out (Pillow says the sampling of a JPEG it opens).
- [ ] The page size follows the DPI of the cards, not of the layout: cards of 750 x 1050 px with a layout of 100 dpi give A4 in points.
- [ ] A new PDF over an older, longer file leaves nothing of the old one behind.

For the node (`tests/test_card_nodes.py`, in ComfyUI's environment):
- [ ] A run that is stopped between two pages leaves a whole PDF with the first page (the stop comes from `throw_exception_if_processing_interrupted`, set to raise at its second call).
- [ ] The settings reach the pages: `cut_marks` set to `none` leaves the place of a mark white; `mark_colour` red makes it red; a doubled `mark_length_mm` and `mark_width_mm` and another `margin_mm` change the pixels they should; marks are on the back pages too.
- [ ] `backs` set to `no back pages` makes no back page, also with a back wired.
- [ ] The `pages` output holds the right picture on its second and third page, and three pages of `save_pages` are three names in the list of files.
- [ ] A mark thinner than a pixel is still drawn one pixel wide.

For the core (both languages where there is a twin):
- [ ] `card_kind` knows cards of 600 dpi.
- [ ] A shared case for the hair of point 1 that needs it: find numbers for which the count is one less without the `1e-9` (the case of the plan, 70 mm on 210 mm, comes out right without it), and put them into `tests/card_cases.json`.
- [ ] `marks_note` speaks when only the marks above and below are short (a page that is tight in its height), not only for the sides.
- [ ] The shared cases of `sheet_order` (A1): the deck as the batch with copies; fewer pictures; more pictures; no deck; one card with copies 3; every card 0.

The page code has no test in the repo; Part A is checked in the browser.

#### Part D: close the task

- [ ] **D1: Run everything** (`python -m pytest -q`, the eight `node tests/js/*.check.mjs`, the tests inside ComfyUI), commit and push per part.
- [ ] **D2: Check in the browser,** without a window, in both node designs, one screenshot per point: the four points of Part A as the review describes them (a PrimitiveFloat of 30 into `gap_mm`, a text into `file_name`; one card with copies 3 and "only the chosen card"; a second Deckbuilder with 2 cards of 9 copies into the sheet while the Composer has 5; card 9 of 4; a Custom paper of 20 x 20 and the button, then an interrupt), and the ten steps of the issue once more.
- [ ] **D3: A comment on pull request 41** with what this task changed, the test output, and what was left. No new pull request, no merge.

**Known and left, from the review:** the timer of a sheet in a workflow tab that is open in the background goes on (ComfyUI keeps those nodes alive; ten sheets on a deck of 5,000 cards take 3 to 4 % of the page's time); a number passed straight into `mark_colour` by another node's code is not a text; Adobe's and the browsers' PDF viewers were not tried, Windows' was.

---

### Task 7: Fixes from the second review

Added on 2026-12-23, after Task 6 was built and reviewed (pull request 41, head `4b09e4a`). The review found no fault in Python: `sheet_order` gives the same in both languages and the same as before the move on 6,010 cases, and 23 of the 24 broken rules of the first review are noticed now. It found two faults that Task 6 brought into the page, one older crash, and more set-ups in which the sketch shows what it cannot know. Same branch, same pull request. Every point is decided. All of Part A and B is in `web/js/card_print.js`.

The reviewer's scripts are in `...\scratchpad\review07b\` (`line.py` for A1, `cmp1.py` and `prim.py` for B, `backs.py` for A3). Copy what helps; do not run them from there.

#### Part A: the faults

- [ ] **A1: "The print sheet is being made." stands for as long as a run of this node waits or works, and no longer.** Task 6 cleared it at every failed or stopped run of the page, also of another node, so it went while this node's run still waited in line (a failing sheet in front: gone after 0.3 s, 45 s before the end). The node counts its runs:
  - one more for every press that ComfyUI took (also the one that "waits in line behind" another);
  - one less when this node's report comes;
  - one less at `execution_error` or `execution_interrupted` when the node that the event names (`node_id`, the last part of it behind a `:`) is this node or one that stands in front of it (walk the inputs back; export what `web/js/card_deckbuilder.js` has for it, or use `downstreamNodes` of the named node);
  - none left when ComfyUI's queue is empty: the `status` event with `exec_info.queue_remaining` 0 (that covers a run taken out of the queue, and ComfyUI started anew behind the page).
  - The line stands while the count is above 0. The line about waiting behind another run follows the same count. The report of a first run does not clear the line while a second one waits.
- [ ] **A2: A deck without cards** shows no page and says `The deck has no cards yet.`, whatever the Composer's `make` says. Task 6 showed one card with "only the chosen card" (before it, the sketch said this sentence).
- [ ] **A3: The arrow to a back page when the number of cards is not known** threw (`numbers` is null in `mirrorPlaces(grid, numbers.length)`), and the sketch stood still afterwards. A page whose cards are not known shows every place of the grid as an empty box, on a front page and on a back page.
- [ ] **A4: "Where a run writes comes through a wire."** only when `file_name` is wired. With `card_file_name` wired and `save_cards` on, the line about where a run writes stays and gains `The names of the single cards come through a wire.`

#### Part B: what the sketch cannot know, it says

Reason: the review found eight set-ups in which the sketch showed cards and pages that a run does not make, with no word (the Composer's `make` or `edge` through a wire; another node between the Composer and the sheet; pictures from another node; a Composer without a Deckbuilder; a Deckbuilder or a Composer that is muted or bypassed). One rule for all of them:

- [ ] **B1: The sketch counts cards only along the plain way:** `cards` comes from an ITL Card Composer, straight or through reroutes; that Composer and the Deckbuilder at its `deck` are neither muted nor bypassed; its `make`, `card_number` and `edge` do not come through a wire; and the Deckbuilder at its `deck` can be seen. Anything else: the sketch shows one page with every place as an empty box, the words say `The number of pages is not known: <reason>.` and nothing about cards per deck, and the reason is the first of these that applies:
  - `the pictures in cards do not come straight from an ITL Card Composer`
  - `a node in front of this one is muted or bypassed`
  - `<make | card_number | edge> of the Composer comes through a wire`
  - `the deck of the Composer cannot be seen from here`
  With `edge` through a wire the grid itself can be another one (bleed): the line says so with its reason, and the sketch draws the grid without bleed.
- [ ] **B2: A node wired into `deck` or `back` of the sheet that is muted gives the run nothing:** the sketch takes that input as not wired (no deck: each picture once, the folder `untitled`; no back: the sentence about back pages that the run says). One that is bypassed, or a `deck` that is no Deckbuilder straight or through reroutes, cannot be seen: the reason `the deck wired into this node cannot be seen from here` (or `the node wired into back is bypassed`), and the rule of B1.
- [ ] Task 6's two own decisions stay and fall under this rule: a deck that the page cannot see, and `card_number` through a wire.

#### Part C: tests that were still missing

- [ ] A PDF of pages that lie across has pages that lie across: poker cards on US Letter (4 x 2, turned) give 792 x 612 pt (`tests/test_card_print.py`), and the node's report says `landscape`.
- [ ] The limit of 65,500 px holds for the height too (2 x 65501), and a `ValueError` while the JPEG is made becomes the sentence "could not be written" as an `OSError` does.
- [ ] A thin mark that lies across (the marks at the sides) is drawn one pixel high.
- [ ] The page pictures and the single cards carry the DPI of the cards, not of the layout (cards at 300 dpi with a layout of 100).
- [ ] The PDF is closed after an error that is no interrupt (a page picture that cannot be saved): the file is whole with the pages before it.
- [ ] The node's report carries the note about short marks (a gap of 4).

#### Part D: close the task

- [ ] **D1: Run everything** (`python -m pytest -q`, the eight `node tests/js/*.check.mjs`, the tests inside ComfyUI), commit and push per part.
- [ ] **D2: Check in the browser,** without a window, in both node designs, one screenshot per point:
  1. A1: a failing sheet (paper 20 x 20) in front of a sheet that takes long (40 cards at 600 dpi): the second one's line stands until its own run ends. Two presses on one sheet with a change between, the first one stopped: the line stands until the second ends. A waiting run cleared from the queue: the line goes when the queue is empty.
  2. A2: a Deckbuilder without cards, with and without "only the chosen card".
  3. A3: back pages on, nothing wired into `cards` and `deck`, the arrow to page 2 and a change of `gap_mm` on that page: no error in the console, the sketch follows.
  4. B: the eight set-ups of the review's table: each shows the empty boxes and its reason, or what the run makes.
  5. The ten steps of the issue and the points of Task 6 once more.
- [ ] **D3: A comment on pull request 41** with what this task changed, the test output, and what was left. No new pull request, no merge.

**Known and left:** a Composer in a subgraph with the sheet outside it; two sheets behind one Composer count a failure of that Composer for both.

**After the build of Task 7 and the third review (2026-12-24): fit to merge after one small fix.** The plain way works: 22 random set-ups give the run's pages, and the same sketch as before the round. The fix: a bypassed node at `back` made the sketch lose its cards also with "no back pages" (B2 had asked for that reason; the back never changes the number of pages). A bypassed node at `back` now counts as none, as a muted one does: a Load Image hands nothing on, and the sketch says the run's sentence about back pages.

**Known and left, from the builder and the third review:**
- The line "The print sheet is being made." is counted by number, not by run: another run with the sheet or the Composer in it that reports, fails or is stopped while a press of the button still waits takes that press from the count, and the line goes early. ComfyUI's own queue shows the truth then. Counting by run would need the id of each run, which ComfyUI's page does not hand to a node.
- A press that "waits in line behind" a run which ComfyUI then refuses leaves its line until the next run empties the queue.
- A reroute that is muted is not seen (few people mute a reroute); a bypassed one is.
- A sheet in a subgraph that is used at two places gets two reports for one press.
- An undo during a run builds the node anew: the line is gone while the run works on.
- A muted or bypassed Layout node is not said by the sketch.
- A bypassed node at `back` that does hand a picture on (one with a picture input of its own) is taken as none by the sketch.

