# Deck check and report: what is still missing, and cards saved under their names

Issue 6 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 5.

## Problem
A deck of 60 cards is finished when every card has its picture, every icon exists and every text fits its box. After
issue 5 the only way to know is to look at 60 cards. The finished cards also leave the Composer as a batch without
names, so a save node writes `ComfyUI_00001_.png`, and nobody can tell which file is which card.

The idea started with "tell the user that they need to do a number of steps". The check is where the node says which
of them are still open.

## What to build

### The check line of ITL Card Deckbuilder
A row of chips under the Pictures part, as in mock-up 3:

```
✓ Layout: creature-duel, 8 fields    ⚠ 3 cards without a picture    ✓ all icons found    ✓ all texts fit
```
- **Layout:** the name and the number of fields, or a warning when the layout has no fields or is not wired.
- **Pictures** (only when the layout has picture columns): the number of cards with an empty picture cell or a name
  that is not in its folder.
- **Icons** (only when icons are used): the number of cards with an icon that is not in the icons folder.
- **Text:** the number of cards with a text that does not fit, or that had to shrink a lot.
- A yellow chip is a button: a click shows only those cards, a second click or "Show all cards" shows all again.
- **Each card** carries its own mark at the start of its line: a green tick, or a yellow sign with the reasons in
  words ("no picture", "icon missing", "text too long"); in table view the sign alone, with the reasons on hover.
- The line under the list: "60 cards, 57 ready, 3 need a look. One run makes them all, about 2 minutes."

### Draft first, then the truth
- While you type, the marks come from the browser draft (rule 6 of the milestone).
- After a run, the Composer sends its report back to the page (the node's result data, read in `onExecuted`), and the
  Deckbuilder node it is wired to takes the text marks from that report. The Text chip then reads "checked by the last run".
  A card that was changed since is back on the draft's word.
- Where draft and report differ for a card, the report counts.

### The Composer: cards saved under their own names
New inputs:

| Input | Type | Notes |
|---|---|---|
| `save_to` | STRING | A folder under ComfyUI's `output`. Default `cards/[deck]`, where `[deck]` is the deck's name. Empty: nothing is saved. |
| `file_name` | STRING | A pattern of columns. Default `[id]_[name]`. |

New output, added after the existing ones: `filenames` (STRING, one name per line, in card order).

The files are written by Python during a run, into ComfyUI's `output` folder: a press on ComfyUI's Run button, or
"Make this card" for one card. After the run the node shows the folder: "Saved 60 cards to output/cards/latent-realms".

- A name is made from the pattern with the card's values, in lower case, everything but letters and digits turned
  into hyphens: `001_cinderwing-drake.png`. An empty result becomes `card-001`. Two cards with the same name: the
  second gets `-2`, and the report says so.
- **A file with the same name is overwritten.** That is the point: a card made again replaces its old picture. The
  node's description says it. Other files in the folder are left alone.
- With `corners` set to `round, see-through` the PNG has see-through corners. With `edge` set to `with bleed`
  (issue 3) the name ends in `_bleed`, so both kinds can lie in one folder.
- The path is checked to stay inside `output`.

### The Composer: looking at the deck
- A switch **One card | All cards** above the preview. "One card" shows the chosen card large with two arrows. "All
  cards" shows every card small, with a yellow sign on the ones the report names.
- Before the first run the preview is the draft and says "draft". After a run it shows the made cards.
- **The report** as a list under the preview: a green line per finished card with its file name, a yellow line with
  the reason for a card that needs a look. A click on a line chooses that card in the Deckbuilder node and in the preview.
- A click on a small card in "All cards" chooses it and switches to "One card".

## Tests to add
`tests/test_card_core.py`:
- The check as a pure function: a deck and the picture lists in, the counts per chip and the reasons per card out.
- File names: the pattern with one and two columns, a column that is empty, signs and umlauts, two equal names, an
  empty result.
- The report: one line per card in card order, with the wording the page shows.
- `save_to` with `..` or an absolute path is refused with a sentence.

`tests/test_card_nodes.py`: a run writes the files under their names, a second run overwrites them and leaves a
stranger file in the folder alone; `filenames` matches the files.

`tests/js/card_core.check.mjs`: the check and the file names, since the page shows both before a run.

## Check in the browser (BenQ)
1. A deck with one card without art, one with `{nothing}` and one with a far too long text: three yellow chips; each
   filters to its card.
2. Fix the three: all chips green.
3. Run `all cards`: files `001_...png` in `output/cards/<deck>`, the report lists them, "All cards" shows them.
4. Change one word, "Make this card": that one file is new (its date), the others are not.
5. Click a yellow report line: the Deckbuilder node jumps to that card.
6. A text that fits in the draft and not in Python, if one can be found: after the run the card is marked, and the
   chip says "checked by the last run".

## README
In "ITL Card Deckbuilder": the check line. In "ITL Card Composer": saving, the name pattern, that files are overwritten.

## Out of scope
Deck statistics (how many cards per cost or type). A spell check. Saving as JPEG or WebP.
