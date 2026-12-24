# Milestone "Card Maker": a whole deck of cards made in ComfyUI

Proposed on 2026-12-22 from mock-up 3. Not approved yet: nothing is built before the owner says so.

## Goal
You draw a card layout once, type your cards into a table, and one run makes the whole deck: the art, the icons and the
frame come from the image nodes you already use, and every word is set in a font. A changed word redoes one card in
about 2 seconds, and no picture is made again. The layout is a list of fields you add yourself, so the same nodes make
a creature duel, an oracle deck, a stat battle, a quiz or a monster game.

Why it is worth building (research of 2026-12-17): no ComfyUI node makes a card from a layout and editable card data.
The card nodes that exist stamp one fixed frame or copy one published game. Card tools outside ComfyUI (nanDECK,
Dextrous, Component Studio) merge a sheet into a template but have no AI, and the online AI card makers let the AI draw
the text, which cannot be corrected and differs from card to card.

## What the owner asked for on 2026-12-22

| Wish | Where it lands |
|---|---|
| Card layouts are stored as JSON files | Issue 1 (the file format), issue 2 (New, Open, Save, Save as, Import, Export) |
| A custom card size, and own sizes that can be kept and removed again | Issue 3 |
| The deck is saved as a JSON file | Issue 4 |
| A folder to choose the art from | Issue 5 |
| A button on top, "How to support me" (named the most important point) | Issue 1: it ships with the first node and sits on every card node from then on |
| "A good concept, but it feels incomplete" | Table view and CSV (4), the deck check and the report (6), the print sheet (7), the frame from the layout (8), the example workflow in numbered steps (9), own fonts (10) |

Asked on mock-up 3, the same day:

| Question or wish | Where it lands |
|---|---|
| "a press on the run button would save the PDF? or where is that executed from?" | Rule 6 below, and "When the files are written" in issue 7 |
| "where do the card backs come from?" | Issue 7, "Backs": a picture wired into `back` |
| "why cant the user choos his own cut marks" | Issue 7: four kinds of marks, with length, width and colour, and a free gap |
| "what is letter?" | Issue 7: the paper names say their size, and there is a custom paper |
| "Why cant we save as Images?" | Issue 7: three switches, a PDF, a picture per page, a picture per card |
| "One Image = one card. In that case save only one back" | Issue 7: "a picture per card" writes each card as its own file and `back.png` once |
| "Why does the print sheet has output nodes" | Issue 7: the path output is dropped; `pages` stays and is explained |
| "how are the Nodes connected?" | "How the nodes are wired" below, and the picture in mock-up 3 |
| "the card deck misses a move Image around thing" for a 16:9 picture in a 4:3 box | Issue 11 |
| "call the ITL Card Deck ITL Card Deckbuilder" | Done in every issue: the node is `ITLCardDeckbuilder`, "ITL Card Deckbuilder". What it builds is still called a deck. |
| "are these nodes 2 in the screenshot?" (the Icons, Art and Frames boxes of mock-up 3) | No. They stand for folders that the user's own picture workflows fill. Mock-up 3 now draws them as folders, and the example workflow has a note there, no node (issue 9). |
| "the text block boxes need to be bigger" | Issue 4, "The text boxes get room" |
| "a helper for bold and italic and stuff so buttons. also for the cost a autocomplete or something" | Issue 12 |

## The nodes
Category `Into The Latent/cards`. All four are schema nodes (`io.ComfyNode`), as the rest of the pack.

| Node | Id | Takes | Gives |
|---|---|---|---|
| ITL Card Layout | `ITLCardLayout` | nothing | `layout` (STRING), from issue 8 also `sketch` (IMAGE) and `frame_boxes` (STRING) |
| ITL Card Deckbuilder | `ITLCardDeckbuilder` | `layout`, optional `json_in` | `deck` (STRING), `count` (INT) |
| ITL Card Composer | `ITLCardComposer` | `layout`, `deck`, optional `art` and `frame` (IMAGE) | `cards` (IMAGE), `mask`, `report`, from issue 6 also `filenames` |
| ITL Card Print Sheet | `ITLCardPrintSheet` | `cards`, `layout`, optional `deck` and `back` | `pages` (IMAGE), optional to use |

`layout` and `deck` travel as JSON text on purpose: a text node or a language model can feed a deck, and the formats are
documented.

### How the nodes are wired
```
ITL Card Layout ──layout──► ITL Card Deckbuilder ──deck──► ITL Card Composer ──cards──► ITL Card Print Sheet
       │                             │                             ▲                          ▲   ▲   ▲
       ├───────────layout────────────┼─────────────────────────────┘                          │   │   │
       └───────────layout────────────┼────────────────────────────────────────────────────────┘   │   │
                                     └────────────────deck (optional, for copies)─────────────────┘   │
                                                       Load Image ──back (optional)───────────────────┘
```
- **Three wires are needed to make cards:** the layout into the Deckbuilder and into the Composer, the deck into the Composer.
- **Two more for printing:** the cards and the layout into the Print Sheet.
- **Pictures are not wired.** Art, frames and icons come from the folders picked in the Deckbuilder (issue 5). The optional
  `art` and `frame` inputs of the Composer are for trying one picture on one card.
- **The Composer and the Print Sheet save their files themselves** and need no save node after them.

## The issues, in build order
One issue is one pull request, and each pull request goes into the milestone branch `feature/card-maker`, not into
`main`. After each one there is something to use and to judge on screen. The rows are in the
order to build them. Issues 11 and 12 were asked for after the first ten were written, issue 13 on 2026-12-23, while the
milestone was built, and issue 14 on 2026-12-24, after its thirteen parts were merged, so their numbers are out of line. Issue 15, of the same day,
is a defect that the review of issue 14 found.

| Step | Issue | Needs | What you can do afterwards |
|---|---|---|---|
| 1 | 1: [Card Composer: a card from a layout file](2026-12-22-card-maker-1-composer.md) | nothing | Run a workflow and get a finished card from each of the five starter layouts. The support button is on the node. |
| 2 | 2: [Card Layout: draw the layout, keep it as a JSON file](2026-12-22-card-maker-2-layout-editor.md) | 1 | Drag boxes, add fields, save, open, import and export layouts. |
| 3 | 3: [Card size: your own sizes, bleed and safe edge](2026-12-22-card-maker-3-card-size.md) | 2 | Type any size, keep it under "My sizes", see bleed and safe edge. |
| 4 | 4: [Card Deckbuilder: the cards as a table, saved as a JSON file](2026-12-22-card-maker-4-deck.md) | 2 | Type a deck in text boxes with room, save it, read a CSV, make all cards in one run. |
| 5 | 5: [Pictures from folders: art, frames, icons](2026-12-22-card-maker-5-picture-folders.md) | 4 | Pick the art folder, match pictures to cards by name. |
| 6 | 11: [Place a picture in its box](2026-12-22-card-maker-11-place-picture.md) | 5 | Move and zoom a card's art, for a 16:9 picture in a 4:3 box. |
| 7 | 12: [Writing helpers in the Deckbuilder](2026-12-22-card-maker-12-writing-helpers.md) | 5 | Buttons for bold, italic and icons, a palette for costs, a list of icon names while typing. |
| 8 | 6: [Deck check and report](2026-12-22-card-maker-6-check-and-report.md) | 5 | See what is still missing, save the cards under their own names. |
| 9 | 13: [Bold and italic together, as in Word](2026-12-23-card-maker-13-bold-italic.md) | 1, 12 | Make a word bold and italic at once; B and I are two switches. |
| 10 | 7: [Card Print Sheet](2026-12-22-card-maker-7-print-sheet.md) | 3, 4 | Get a PDF, a picture per page or a picture per card, with your own cut marks. |
| 11 | 8: [A frame from the layout](2026-12-22-card-maker-8-frame-from-layout.md) | 2 | Let Ideogram or Qwen draw a frame whose panels sit where the layout wants them. |
| 12 | 9: [Example workflow and README chapter](2026-12-22-card-maker-9-example-and-readme.md) | 1 to 7 | Open one workflow that walks through the steps 1 to 5. |
| 13 | 10: [Your own fonts in a card layout](2026-12-22-card-maker-10-own-fonts.md) | 2 | Bring in a font file and use it on the cards. |
| 14 | 14: [A character the font does not have is said](2026-12-24-card-maker-14-missing-characters.md) | 1, 6, 10 | See in the draft which characters of a card its font cannot draw, before a run shows boxes. |
| 15 | 15: [A font role cannot be named with digits only](2026-12-24-card-maker-15-role-names.md) | 2, 10 | The number of a cost disc has the same font in the draft and on the card, whatever the roles are called. |

Issue 3 and issue 4 do not need each other, and neither do 7, 8 and 10. Steps 1 to 9 give a deck of finished cards and
are the owner's wishes in their order; steps 10 to 15 round it off.

## Rules for every issue of this milestone

1. **The support button.** Every card node has the top bar from issue 1 with "How to support me". A pull request
   that adds a card node without it is not done.
2. **No AI inside the card nodes.** They only place pictures and set text. No model code, no downloads. The pack keeps
   its two requirements, Pillow and NumPy.
3. **Registry rules.** No server route, no network call, no process spawning, no environment variables in any shipped
   file. Links are plain `<a target="_blank" rel="noopener">` elements. Never write a plain `.connect(`
   (`tests/test_requirements.py` checks this; it must stay green).
4. **Where files live.** Layouts, decks, sizes and own fonts are files under `ComfyUI/user/default/itl/cards/`, written
   and read by the front-end through ComfyUI's userdata API, the way the Prompt Builder keeps its templates
   (`listTemplateNames`, `loadTemplate`, `saveTemplate` in `web/js/ideogram4_prompt_builder.js`). Pictures are uploaded
   once into `ComfyUI/input/itl_cards/` through `/upload/image`, the way ITL Image Batch does it
   (`web/js/image_batch.js`).
5. **A workflow carries its own copy.** Each node keeps its current layout or deck in a hidden widget, as ITL Image
   Batch keeps `rows_json`. So a saved or shared workflow works without the files. The file is the copy in the library,
   and the node says "not saved" while the two differ.
6. **Draft in the browser, truth in Python.** While you edit, the node shows a draft drawn by the browser with the same
   font files and the same fitting rule. The finished card is drawn by Python (Pillow). Where the two disagree, Python
   is right, and its report is what the deck shows after a run.
   **Files are written by a run only.** ComfyUI's Run button makes all cards and the print sheet and writes them into
   ComfyUI's `output` folder; the Composer and the Print Sheet are output nodes. "Make this card" (Deckbuilder) and "Make the
   print sheet" (Print Sheet) queue only their part of the workflow. Every node that wrote something says where.
7. **Core without ComfyUI.** Formats, fitting and drawing go into `nodes/card_core.py`, which imports nothing from
   ComfyUI and is tested on its own. Logic the front-end needs too is mirrored in `web/js/card_core.js`, and both files
   say so, as `image_batch_core.py` and `image_batch_core.js` do.
8. **No copied game.** Starter layouts, sample pictures, names and symbols are our own. Nothing may look like the
   frame, the symbols or the wording of a published card game.
9. **No version bump in a pull request.** A merge that changes the version publishes the pack. Releasing is the owner's
   decision.
10. **On-screen checks run on the BenQ monitor,** never on the LG.

## Decisions, with the reason, and what was ruled out

- **Fields, not fixed spots.** A layout is a list of fields (text, text block, picture, icons, stat bar, list, shape),
  each in a box and fed from a column of the deck. The owner's point of 2026-12-17: fixed spots for name, cost and
  rules make only one kind of game.
- **Files in ComfyUI's user folder, plus Import and Export.** Saving to any path on the disk was ruled out: the browser
  cannot write there, and a server route of our own is against rule 3. Export and Import cover sharing a file.
- **A picked folder is copied, not linked.** The owner asked to pick a folder for the art. ComfyUI can only list the
  top level of its `output` and `input` folders (`/internal/files/...`), so a live link to `output/cards/art` would
  need a server route of our own. Ruled out for this milestone because of rule 3. The folder is read by the browser and
  its pictures are copied into `input`, and "Read again" brings in new and changed pictures.
- **A draft in the browser.** Asking Python for every preview was ruled out: 2 seconds of waiting while a box is
  dragged, and it would need a server route or a queued run per mouse move.
- **In the Utils pack, not in a pack of its own.** The card nodes are pure Pillow, with no model and no download, so
  they carry none of the registry risk that moved the speech nodes out.
- **A milestone branch, `feature/card-maker`.** The owner on 2026-12-22: "make it a milestone branch dont merge to main
  yet". The pull requests of all its issues go into it. Nothing of the milestone goes to `main` before the owner
  says so. The name starts with `feature/` because only `feature/`, `bugfix/` and `hotfix/` are allowed.
- **Sample wording of our own.** A reviewer found the first sample decks close to the two best-known card games in
  their wording; the owner on 2026-12-22: "reword them". So the samples say `Beast · Drake` for a type line, `5 · 4`
  for the two numbers of a creature, `120 Life`, `Weak against`, and "Steadfast" with a sentence of its own; the
  monster deck is `wild-drakes`. Mock-up 3 still shows the older wording; the files in `web/cards/` are the truth.
- **One layout per deck.** Cards that differ (a creature with stats, a spell without) are covered by "show only if" and
  by the frame picture of each card. Two layouts in one deck is left out.

## Left out of this milestone
Two layouts in one deck. Round and hexagon tiles. A sheet for Tabletop Simulator. AI that writes the card texts. A live
link to a folder. Reading a Google Sheet. A designer for the card back (a back is a picture you bring).

## Known risks
- The browser draft and the Python card can break a line at different words, because the two measure text slightly
  differently. The draft therefore fits text into a box that is 2 % narrower, and the report of a run is shown in the
  deck (issue 6).
- The starter fonts are variable fonts. Pillow needs a FreeType build with variation support to set their weight. The
  prototype of 2026-12-17 did this inside ComfyUI 0.48.2 without trouble; issue 1 has a test for it.
- The registry scanner has flagged harmless JavaScript before (1.17.0). The guard test runs over `.js` files too.
- The card nodes stay on `feature/card-maker` until the owner lets them into `main`, so a release made in between
  ships none of them. The longer the branch lives, the further `main` moves away from it (`__init__.py` and the README
  are touched by both); taking `main` into `feature/card-maker` now and then keeps the last merge small.

## Where the design work is
Outside this repo, with the idea's work files: mock-up 3 of 2026-12-22 (a clickable page, with "{ } JSON" and Export
showing the real file formats), the five starter layouts and their sample decks exported from it (`11_milestone/starter-files`),
the research with sources, and the prototype node of 2026-12-17, which still has fixed spots.
