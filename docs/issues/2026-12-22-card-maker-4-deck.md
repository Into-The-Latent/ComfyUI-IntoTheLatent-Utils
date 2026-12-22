# ITL Card Deckbuilder: the cards as a table, saved as a JSON file

Issue 4 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 2.

## Problem
After issue 2 the cards are still typed as JSON into the Composer's text box. The first report on the idea already
said it: "a deck typed as JSON in a text box is no fun, so the node needs a table to fill in, like ITL Prompt Batch".
The owner, 2026-12-22: "what's important is for the decks to save out the deck as a JSON file".

## What to build

### The node `ITLCardDeckbuilder`, "ITL Card Deckbuilder"

| Input | Type | Notes |
|---|---|---|
| `layout` | STRING, socket | From ITL Card Layout. Its fields say which columns the table has. |
| `json_in` | STRING, optional, socket | Cards as JSON from another node. Only read when "Read from JSON" is pressed, as in ITL Prompt Batch. |

| Output | Type | Notes |
|---|---|---|
| `deck` | STRING | The deck as JSON, for the Composer and the Print Sheet. |
| `count` | INT | The number of cards. |

A hidden widget `deck_json` holds the deck and is saved with the workflow. The node has the top bar of issue 1, with
the file part on its left.

### The columns come from the layout
- One column for every column the layout reads: from `takes` (a name or the names in a pattern), `showIf`, `colorBy`
  and `fillBy`, in the order of first use. The function is the one tested in issue 2 (`card_core`).
- The node finds the layout by following its `layout` wire to an ITL Card Layout node and reading that node's layout.
  When something else feeds the socket, the columns are the ones found in the cards themselves.
- **How a cell is edited** follows the field that reads the column: a text block or a list gets a box with several
  lines; a column with a colour map gets a dropdown of the map's values; a picture column gets a text box for the
  picture's name (the picker comes with issue 5); everything else gets one line.
- **A column the layout does not read** stays in the deck and is not shown. A line under the table says so:
  "2 columns are not used by this layout: rarity, artist." Nothing is ever deleted because a layout changed.

### Two views, one deck
- **Cards:** one block per card, each column with its label, as in mock-up 2. Good for a few cards and long texts.
- **Table:** one line per card, one column per column, the header stays in place when scrolling. Good for 60 cards.
- In both: a click chooses a card (amber border), **Search** filters the cards by any text, and each card has
  Duplicate and Remove. "+ Add card" adds an empty one at the end. The grip reorders by dragging (cards view).
- The list scrolls inside the node. 60 cards must work smoothly, 200 should.
- One line of help above the list: `{ember}` icon, `{3}` number, `**bold**`, `*italic*`.

### The text boxes get room
The owner on mock-up 3, 2026-12-22: "I think the text block boxes need to be bigger". It is the same point as for ITL
Prompt Batch and ITL Image Batch ("the prompt boxes for the current batch prompt are tiny by default"), so the same
numbers hold:

- The node's default width is about 760 px.
- **Cards view:** a text block or a list takes the whole width of its card and shows **at least 5 lines** without
  scrolling. It grows with its text up to 12 lines, then scrolls inside.
- **Table view:** a text block is at least 320 px wide and shows at least 3 lines; it grows up to 8.
- Text is plain, editable and 13 px or larger. Widening the node widens the boxes; the thumbnail keeps its size.
- The buttons for bold, italic and icons and the help with costs are issue 12.

### The deck file, format `itl-card-deck`, version 1
```json
{
  "format": "itl-card-deck",
  "version": 1,
  "name": "latent-realms",
  "layout": "creature-duel",
  "cards": [
    {"id": "001", "name": "Cinderwing Drake", "cost": "{3}{ember}{ember}", "type": "Creature - Drake",
     "rules": "**Swift.** When Cinderwing Drake enters, ...", "power": "5", "guard": "4", "art": "cinderwing-drake"}
  ]
}
```
- Every value is text. `layout` is the name of the layout file the deck was made with; it is a hint, not a link.
- Issue 5 adds the key `pictures`. Unknown keys are kept when a file is read and written again.
- The five sample decks exist in this format, exported from mock-up 3 (`11_milestone/starter-files/decks`).

### The file bar
```
[ latent-realms.json  ● not saved ]   New  Open ▾  Save  Save as…  Import ▾  Export ▾  { } JSON
```
The same behaviour as the layout's file bar in issue 2 (the code is shared), with these differences:
- **Where files go:** `ComfyUI/user/default/itl/cards/decks/<name>.json`.
- **Open ▾** lists each deck with its number of cards and the layout it names. When that is not the layout wired in, a
  line under the bar says "This deck was made with the layout party-quiz." The deck opens all the same.
- **Import ▾:** "A deck file (.json)" or "A sheet (.csv)".
  - JSON may be a deck file, a plain list of cards, or `{"cards": [...]}`. Numbers become text.
  - CSV: the first line holds the column names, one line per card. Comma, semicolon or tab is found by itself
    (Excel with German settings writes semicolons). UTF-8 with or without a byte order mark. Quoted cells may hold
    line breaks.
  - An import replaces the cards after a question when the deck is not empty.
- **Export ▾:** "Deck as JSON" or "Deck as CSV" (comma, UTF-8 with a byte order mark, so Excel reads the umlauts; all
  columns, also the ones the layout does not read).
- **Read from JSON** (a button, shown while `json_in` is wired): reads the text of the node wired into `json_in`, the
  way ITL Prompt Batch does (`web/js/prompt_batch.js`, the function above line 100 that follows the link to the
  source node), with the same reader as Import. When the source node has no text of its own, because its text only
  exists after a run (a language model that writes the cards), the button takes what arrived on the last run: the
  Deckbuilder node hands that text back to the page in its result data.

### The draft of the chosen card
The node shows the chosen card as a draft (the renderer of issue 2), small, beside the list in table view and above it
in cards view. The Layout node this deck is wired to shows the same card as its sample card.

### The Composer makes the whole deck
- Its `deck` input now gets this node's output.
- New inputs: `make` (`all cards` or `only the chosen card`) and `card_number` (which one, starting at 1).
- **"Make this card"**, a button on the Deckbuilder node: sets `card_number` and `make` on the Composers wired to it and
  queues only what hangs on those, as "Run this edit" does in `web/js/image_edit.js`. This is the 2-second loop after
  a changed word. Right after queuing, the button puts `make` and `card_number` back to what they were, so the next
  press on ComfyUI's Run makes all cards again (a queued run keeps the values it was queued with).
- With `all cards`, `cards` is the batch of all cards and `report` has one line per card.

## Tests to add
`tests/test_card_core.py`:
- A deck file, a plain list and `{"cards": [...]}` are read; numbers become text; a broken file raises a `ValueError`
  with a readable sentence; unknown keys survive reading and writing.
- CSV with comma, semicolon and tab; quotes, doubled quotes and a line break inside a cell; with and without a byte
  order mark; a file read and written back is unchanged.
- Columns the layout does not read are kept and named.
- `make` and `card_number`: the first, a middle and the last card; a number past the end stops with a sentence.

`tests/js/card_core.check.mjs`: the same reading and CSV cases, since Import runs in the browser.

## Check in the browser (BenQ)
1. Wire a Layout with `creature-duel`: the table has its columns. Change the layout to `party-quiz`: the columns
   change, the old cards' texts are still in the file ("{ } JSON").
2. Type three cards, switch between Cards and Table, search for a word.
3. Save as, reload the page, Open: the deck is back.
4. Export as CSV, open it in Excel, change a word, save, Import: the word is in the table.
5. "Make this card" after a changed word: one card is made, in about 2 s, and nothing else in the workflow runs.
6. Queue with `all cards` and three cards: three cards in the preview.
7. 60 cards (duplicate): the list scrolls, typing stays quick, the saved workflow brings all 60 back.
8. "How to support me" is on the node.
9. The rules box of a card shows 5 lines without scrolling at the node's default width, and grows to 12 with a long text.

## README
A section "ITL Card Deckbuilder": the two views, the file bar, the deck file, CSV with the three separators, "Read from
JSON" for cards written by a language model.

## Out of scope
The picture picker and the folders (issue 5). The check line and saving under card names (6). Two layouts in one deck.
Reading a Google Sheet.
