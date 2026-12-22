# ITL Card Print Sheet: pages with cut marks, as a PDF

Issue 7 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 4, and
issue 3 for bleed.

## Problem
Finished cards are single pictures. To hold a deck in the hand they must be on paper: nine cards on a page for the
home printer, or pages with bleed for a print shop. Mock-up 1 had a print sheet, mock-up 2 lost it, and "Print: 3 mm
bleed, print sheet with cut marks, card back" has been an open point of the idea since the first day.

## What to build

### The node `ITLCardPrintSheet`, "ITL Card Print Sheet"

| Input | Type | Notes |
|---|---|---|
| `cards` | IMAGE | The Composer's batch. |
| `layout` | STRING, socket | For the card's size in millimetres, its DPI and its bleed. A picture alone has only pixels. |
| `deck` | STRING, optional, socket | When wired: a card is put on the sheet as often as its `copies` column says (empty or missing: once). |
| `back` | IMAGE, optional | One picture for the back of every card. |
| `paper` | combo | `A4`, `Letter`, `A3`. |
| `cut` | combo | `cut marks, a gap between cards` or `cards edge to edge`. |
| `margin_mm` | FLOAT | The edge the printer cannot print. Default 5. |
| `backs` | combo | `no back pages`, `a back page after each page`. |
| `file_name` | STRING | Default `cards/[deck]/print`, under ComfyUI's `output`. |

| Output | Type | Notes |
|---|---|---|
| `pages` | IMAGE | The pages as pictures, at the layout's DPI. |
| `pdf` | STRING | The path of the PDF that was written. |

The node has the top bar of issue 1.

### Placing the cards
- The grid is as many columns and rows as fit inside the margins. The page is turned to landscape when that fits more
  cards. Poker cards on A4 with cut marks: 3 x 3, nine a page.
- **Cut marks, a gap between cards:** the gap is twice the layout's bleed when the cards come `with bleed` (each card
  keeps its own bleed), else 3 mm. Short lines outside the grid mark every cut. The cards themselves are not drawn on.
- **Cards edge to edge:** no gap; neighbours share one cut. For cards at `cut size` only. With cards that have bleed,
  the run stops with a sentence that says to switch one of the two.
- Whether the batch is `with bleed` is seen from its pixel size against the layout's size. A batch that matches
  neither stops the run with both sizes in the sentence.
- The grid is centred on the page. Empty places on the last page stay white.

### Backs
With `a back page after each page`, every page of fronts is followed by a page with `back` in the same places,
mirrored left to right, so that front and back meet when the paper is turned over its long side. The description says
which side to turn over, and that a home printer can be off by a millimetre, which the bleed is for.

### The PDF
Written with Pillow alone (`save` with `save_all`, `append_images` and `resolution`), so the page has its true size in
millimetres. RGB. A file of the same name is overwritten. The path is checked to stay inside `output`.

### When the PDF is written
The owner's question on mock-up 3, 2026-12-22: "a press on the run button would save the PDF? or where is that
executed from?"

- **Yes, by a run.** The node is an output node (`is_output_node=True`, as the save nodes in
  `nodes/save_civitai_metadata.py`), so ComfyUI's Run button executes it also when nothing is wired to its outputs.
  The PDF is written by Python on the ComfyUI machine, during that run, into ComfyUI's `output` folder. Nothing is
  written while you edit.
- **"▶ Make the PDF"**, a button on the node: queues only what this node needs (the Composer and what feeds it), the
  way "Run this edit" does in `web/js/image_edit.js`. For a workflow that also holds picture nodes, so those do not
  run again for a PDF.
- **After the run** the node shows where the file is, with a link that opens or downloads it through ComfyUI's own
  `/view`: "Saved: output/cards/latent-realms/print.pdf".
- **Before a run** the pages in the node are the browser draft, and the node says "draft".
- **Fewer cards than the deck has:** when `deck` is wired and the batch holds fewer cards than the deck (the Composer
  was set to one card), the line under the pages says so in yellow: "The PDF holds 1 of 60 cards."

### In the node
The pages as small pictures with two arrows, and one line: "9 cards a page, portrait. 60 cards make 7 pages."

## Tests to add
`tests/test_card_core.py`, the grid as a pure function (paper, card, gap, margin in; columns, rows, turn and the place
of every card and mark out):
- Poker on A4, Letter and A3, with marks and edge to edge; Tarot; a landscape card; a card too big for the page (a
  sentence, not a crash).
- `copies`: 1, 3, 0 and a word in the column.
- Back pages: the places are the fronts' places mirrored.

`tests/test_card_nodes.py`: the PDF has the right number of pages and the page size of the paper in points; the pages
come back as a batch.

## Check in the browser (BenQ)
1. Nine sample cards on A4: 3 x 3 with marks. Print the page at 100 %: a card measures 63.5 x 88.9 mm.
2. `cards edge to edge` with cut-size cards: no gaps. With bleed cards: the sentence.
3. Back pages: hold the printed sheet against the light, the backs lie behind the fronts.
4. A deck with `copies` 3 on one card: that card is there three times.
5. Tarot and a custom square size.
6. ComfyUI's Run with nothing wired to the node's outputs: the PDF is written, and the link in the node opens it.
7. "Make the PDF" in a workflow that also has a sampler: the sampler does not run.

## README
A section "ITL Card Print Sheet": paper, the two ways to cut, backs and which side to turn, the `copies` column,
printing at 100 %.

## Out of scope
CMYK and colour profiles. A different back per card. Upload formats of single print shops. A sheet for Tabletop
Simulator.
