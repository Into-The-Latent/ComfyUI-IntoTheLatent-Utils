# ITL Card Print Sheet: pages for the printer, as a PDF or as pictures

Issue 7 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 4, and
issue 3 for bleed.

## Problem
Finished cards are single pictures. To hold a deck in the hand they must be on paper: nine cards on a page for the
home printer, or pages with bleed for a print shop. Mock-up 1 had a print sheet, mock-up 2 lost it, and "Print: 3 mm
bleed, print sheet with cut marks, card back" has been an open point of the idea since the first day.

The first draft of this issue had two fixed ways to cut and saved a PDF only. The owner's questions on mock-up 3,
2026-12-22, changed it: "where do the card backs come from?", "why cant the user choos his own cut marks", "what is
letter?", "Why cant we save as Images?", "Why does the print sheet has output nodes", "how are the Nodes connected?"

## What to build

### The node `ITLCardPrintSheet`, "ITL Card Print Sheet"

| Input | Type | Notes |
|---|---|---|
| `cards` | IMAGE | The Composer's batch. |
| `layout` | STRING, socket | From ITL Card Layout: the card's size in millimetres, its DPI and its bleed. A picture alone has only pixels. |
| `deck` | STRING, optional, socket | When wired: a card is put on the sheet as often as its `copies` column says (empty or missing: once). |
| `back` | IMAGE, optional | The picture for the back of the cards. See "Backs". |
| `paper` | combo | `A4, 210 x 297 mm`, `US Letter, 8.5 x 11 in`, `A3, 297 x 420 mm`, `Custom`. |
| `paper_width_mm`, `paper_height_mm` | FLOAT | Used with `Custom`. |
| `margin_mm` | FLOAT | The edge the printer cannot print. Default 5. |
| `gap_mm` | FLOAT | The space between two cards. Default 3. `0` puts the cards edge to edge. |
| `cut_marks` | combo | `short marks at the page edge` (default), `a cross at every card corner`, `lines across the page`, `none`. |
| `mark_length_mm` | FLOAT | Default 3. |
| `mark_width_mm` | FLOAT | Default 0.25. |
| `mark_colour` | colour | Default black. |
| `backs` | combo | `no back pages`, `a back page after each page`. |
| `save_as` | combo | `one PDF`, `pictures, one PNG a page`, `a PDF and pictures`. |
| `file_name` | STRING | Default `cards/[deck]/print`, under ComfyUI's `output`. |

| Output | Type | Notes |
|---|---|---|
| `pages` | IMAGE | The pages as pictures, at the layout's DPI. |

The node has the top bar of issue 1.

**Why it has an output at all.** The node saves its files itself and needs nothing after it. `pages` is there for
whoever wants to do more with the pages inside ComfyUI: look at them in a preview node, or hand them to a save node of
their own. The first draft also gave out the PDF's path as text; that is dropped, nobody needs it.

### How it is wired
```
ITL Card Layout ──layout──► ITL Card Deck ──deck──► ITL Card Composer ──cards──► ITL Card Print Sheet
       │                          │                        ▲                          ▲   ▲   ▲
       ├──────────layout──────────┼────────────────────────┘                          │   │   │
       └──────────layout──────────┼───────────────────────────────────────────────────┘   │   │
                                  └───────────deck (optional, for copies)─────────────────┘   │
                                                     Load Image ──back (optional)─────────────┘
```
The same picture is in the milestone file, and mock-up 3 shows it above the nodes.

### Paper
- The names say the size, because "Letter" alone means nothing outside North America: US Letter is the standard
  printer paper of the USA and Canada, 8.5 x 11 inches (215.9 x 279.4 mm), as A4 is in Europe.
- `Custom` takes any width and height in mm, for a print shop's sheet.

### Placing the cards
- The grid is as many columns and rows as fit inside the margins with the gap. The page is turned to landscape when
  that fits more cards. Poker cards on A4 with a 3 mm gap: 3 x 3, nine a page.
- The grid is centred on the page. Empty places on the last page stay white.
- **Cards that come with bleed** (the Composer's `edge` set to `with bleed`, issue 3) keep their bleed around them.
  The gap is then at least twice the bleed; a smaller number is raised to that, and the line under the pages says so.
  Whether the batch has bleed is seen from its pixel size against the layout's size. A batch that matches neither
  stops the run with both sizes in the sentence.

### Cut marks, chosen by the user
The owner: "why cant the user choos his own cut marks". Four kinds, and length, width and colour for all of them:
- **Short marks at the page edge:** a short line outside the grid for every cut. Nothing is drawn between or on the
  cards. The usual way for a home printer and scissors or a cutter.
- **A cross at every card corner:** for cutting card by card. The parts of a cross that would lie on a card are not
  drawn.
- **Lines across the page:** a thin line from edge to edge of the page along every cut, under the cards, so it shows
  only in the gaps and the margins. For a ruler and a knife.
- **None.**

Marks are never drawn on a card. With a gap of 0 the marks between cards fall away by themselves; the ones at the page
edge stay.

### Backs
The owner: "where do the card backs come from?"

- **From a picture you wire into `back`.** Any picture: a file through Load Image, something a picture workflow made,
  or the output of a second Card Composer that has a layout for the back (so a back can have text and a frame too).
  One back for all cards.
- It is fitted to the card's size like the art is: scaled to cover the card and cut in the middle. With cards that
  have bleed it covers the bleed too.
- With `backs` set to `a back page after each page`, every page of fronts is followed by a page of backs in the same
  places, mirrored left to right, so that front and back meet when the paper is turned over its long side. The node's
  description says which side to turn, and that a home printer can be off by a millimetre, which the bleed is for.
- `a back page after each page` with nothing wired into `back` stops the run with a sentence that says what to wire.
- The node shows the wired back small beside the pages.

### Saving
The owner: "Why cant we save as Images?" It can, with `save_as`:
- **One PDF:** `<file_name>.pdf`, every page in its true size in millimetres, written with Pillow alone (`save` with
  `save_all`, `append_images` and `resolution`). RGB.
- **Pictures, one PNG a page:** `<file_name>-01.png`, `-02.png`, ... at the layout's DPI, with the DPI written into
  the file so a print program shows the right size.
- **A PDF and pictures:** both.
- Files of the same name are overwritten. The path is checked to stay inside `output`.

### When the files are written
The owner's earlier question: "a press on the run button would save the PDF? or where is that executed from?"

- **By a run.** The node is an output node (`is_output_node=True`, as the save nodes in
  `nodes/save_civitai_metadata.py`), so ComfyUI's Run button executes it also when nothing is wired to `pages`. The
  files are written by Python on the ComfyUI machine, during that run, into ComfyUI's `output` folder. Nothing is
  written while you edit.
- **"▶ Make the print sheet"**, a button on the node: queues only what this node needs (the Composer and what feeds
  it), the way "Run this edit" does in `web/js/image_edit.js`. For a workflow that also holds picture nodes, so those
  do not run again for a print sheet.
- **After the run** the node shows where the files are, with a link that opens or downloads the PDF through ComfyUI's
  own `/view`: "Saved: output/cards/latent-realms/print.pdf".
- **Before a run** the pages in the node are the browser draft, and the node says "draft".
- **Fewer cards than the deck has:** when `deck` is wired and the batch holds fewer cards than the deck (the Composer
  was set to one card), the line under the pages says so in yellow: "The sheet holds 1 of 60 cards."

### In the node
The pages as small pictures with two arrows ("Page 2 of 14, the backs"), and one line: "9 cards a page, portrait.
60 cards make 7 pages and 7 pages of backs."

## Tests to add
`tests/test_card_core.py`, the grid as a pure function (paper, card, gap, margin in; columns, rows, turn and the place
of every card and every mark out):
- Poker on A4, US Letter and A3, with a gap of 3 and of 0; Tarot; a landscape card; a custom paper; a card too big for
  the page (a sentence, not a crash).
- Bleed cards: the gap raised to twice the bleed.
- Each kind of cut mark: where the marks lie, that none lies on a card, and that `none` gives none.
- `copies`: 1, 3, 0 and a word in the column.
- Back pages: the places are the fronts' places mirrored, also on a last page that is not full.

`tests/test_card_nodes.py`: the PDF has the right number of pages and the paper's size in points; the PNGs have the
right pixel size and DPI; `a PDF and pictures` writes both; back pages without a wired `back` stop with the sentence.

## Check in the browser (BenQ)
1. Nine sample cards on A4: 3 x 3 with short marks. Print the page at 100 %: a card measures 63.5 x 88.9 mm.
2. Each kind of cut mark, a red colour, a longer length: the preview and the PDF agree.
3. Gap 0: the cards touch. Bleed cards with gap 1: the gap is raised, and the line says so.
4. A Load Image into `back`, back pages on: hold the printed sheet against the light, the backs lie behind the fronts.
5. A second Card Composer with a back layout into `back`: the same.
6. `pictures, one PNG a page`: the files are there and open at the right size in a print program.
7. A deck with `copies` 3 on one card: that card is there three times.
8. US Letter, A3 and a custom paper; Tarot and a custom square card.
9. ComfyUI's Run with nothing wired to `pages`: the files are written, and the link in the node opens the PDF.
10. "Make the print sheet" in a workflow that also has a sampler: the sampler does not run.

## README
A section "ITL Card Print Sheet": how it is wired, paper, gap and the four kinds of cut marks, backs and which side to
turn, PDF or pictures, the `copies` column, printing at 100 %.

## Out of scope
CMYK and colour profiles. A different back per card. Upload formats of single print shops. A sheet for Tabletop
Simulator. Marks that are drawn on the cards.
