# ITL Card Composer: a finished card from a layout file

Issue 1 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs nothing else.

## Problem
The pack cannot make a card. The prototype of 2026-12-17 can, but its layout has seven fixed spots (name, cost, art,
type, rules, stats, footer), so it makes only one kind of card game. Mock-up 2 replaced the spots by fields; that
engine exists only as a page in the browser.

This issue brings the engine into the pack, fixes the file format of a layout, and puts the first card node on screen,
with the support button the owner asked for.

## What to build

### 1. The layout file, format `itl-card-layout`, version 1
A layout is one JSON file. The five starter layouts exist already as files in this format, exported from mock-up 3
(`11_milestone/starter-files/layouts` in the idea's work folder). Take them as they are.

```json
{
  "format": "itl-card-layout",
  "version": 1,
  "name": "Creature duel",
  "size": {"name": "Poker", "width_mm": 63.5, "height_mm": 88.9, "dpi": 300, "corner_mm": 3, "bleed_mm": 3, "safe_mm": 3},
  "background": "#3a3a3a",
  "fonts": {"title": {"regular": "Cinzel[wght].ttf"},
            "body": {"regular": "EBGaramond[wght].ttf", "italic": "EBGaramond-Italic[wght].ttf"}},
  "fields": [
    {"kind": "picture", "takes": "frame", "box": [0, 0, 1, 1], "fit": "fill"},
    {"kind": "picture", "takes": "art", "box": [0.085, 0.125, 0.83, 0.43], "line": "#1a120a"},
    {"kind": "text", "takes": "name", "box": [0.085, 0.05, 0.56, 0.06], "font": "title", "weight": 700, "color": "#2a1d10"},
    {"kind": "icons", "takes": "cost", "box": [0.6, 0.05, 0.315, 0.06], "align": "right"},
    {"kind": "textblock", "takes": "rules", "box": [0.085, 0.633, 0.83, 0.235], "font": "body", "max": 30, "min": 16},
    {"kind": "text", "takes": "[power] · [guard]", "box": [0.7, 0.88, 0.215, 0.068], "font": "title", "showIf": "power"}
  ]
}
```

- **`box`** is x, y, width, height as parts of the card (0 to 1), so a layout keeps its look at any size.
- **`fields`** are drawn in their order: the first one is at the back.
- **`takes`** is a column of the deck (`name`), or a pattern with columns in square brackets (`[power] · [guard]`).
- **Every field** may have `name` (shown in the editor), `rotate` (0, 90, 180, 270), `showIf` (a column: the field is
  drawn only when that column has a value) and `hide`.
- **Numbers for sizes inside a field** (`max`, `min`, `lineW`, `borderW`) are pixels at 300 dpi and grow with the DPI.
- **`fonts`** maps a role the fields use (`title`, `body`, any name) to font files: `regular`, and optionally `italic`
  and `bold`. With a variable font, `weight` and bold words set the weight axis. Without an italic file the regular
  file is used and the report says so.

| Kind | Reads | Own keys |
|---|---|---|
| `text` | one line | `font`, `weight`, `italic`, `align`, `color` or `colorBy`, `scale` (first size as a part of the box height, default 0.62) |
| `textblock` | many lines, with bold, italic and icons | `font`, `weight`, `align`, `color`, `max`, `min` |
| `picture` | a picture name | `fit`: `cover` (default, cropped to fill the box) or `fill` (stretched, for a frame); `line`, `lineW` |
| `icons` | a row of `{name}` and `{3}` | `align` |
| `statbar` | a number from 0 to 100 | `label`, `color` or `colorBy` |
| `list` | lines of `cell | cell | cell` | `cols` (widths as parts), `font`, `color` |
| `shape` | nothing | `fill` or `fillBy`, `border`, `borderW`, `radius` (percent of the card width) |

- **`colorBy` and `fillBy`** pick a colour by a column: `{"col": "team", "map": {"Fire": "#9b2c1f", "Sea": "#1c3f6e"}}`.
- **`fill`** is a colour, or this part of the CSS gradient form and nothing more:
  `linear-gradient([<angle>deg,] <colour> [<percent>%], <colour> [<percent>%], ...)`. The browser draft can hand it to
  CSS unchanged; Python parses it.
- **A file of a higher version** is refused with a sentence that says the pack is older than the file. Unknown keys are
  kept when a file is read and written again.

### 2. Text inside a field
- `**bold**`, `*italic*`, `{ember}` for the icon named `ember`, `{3}` or `{X}` for a number disc drawn by code.
- A line break starts a new paragraph. A paragraph that is italic as a whole is flavour text and gets a short rule above.
- **Fitting, one line (`text`):** start at box height x `scale`, shrink in steps of 0.5 px until the line fits the
  width. Below half the first size the report says "had to shrink a lot".
- **Fitting, block (`textblock`):** start at `max`, shrink in steps of 0.25 px down to `min` until all lines fit the
  height. If it still does not fit at `min`, draw it at `min`, cut it at the box and report "too long for its box".
- **No word alone on the last line** of a paragraph with more than one line: break one word earlier.
- An icon that does not exist is reported, and nothing is drawn in its place.

### 3. The engine: `nodes/card_core.py`
No ComfyUI imports. In: a layout, a card (a dict of column to text), a way to get a picture by column and name, the
DPI. Out: the card as an RGBA picture and a list of warnings, each with the field, a kind (`text`, `picture`, `icon`)
and a sentence. Port the drawing of the prototype (`card_composer.py`: runs of text, number discs, fit, rounded
corners), but driven by the field list. Text measuring goes through one function, so the tests can replace it.

### 4. What ships in the pack, under `web/cards/`
Under `web/` because the browser needs the same files from issue 2 on, and Python reads them from the same place.
- `layouts/`: the five starter layouts. `decks/`: their sample decks (a deck file is defined in issue 4; here it is
  only read: the list under `cards`).
- `fonts/`: Cinzel, EB Garamond with its italic, Bebas Neue, Inter with its italic, each with its OFL licence text. The
  mock-up used Segoe UI for the role `sans`; that is a Windows font and may not be shipped, so `sans` is Inter. The
  first four files are 1.8 MB together (measured). Inter is not in the work folder yet; expect about as much again
  for its two files, and say the real number in the pull request.
- `samples/`: 3 pieces of art, 3 frames and 5 icons from the test of 2026-12-17. In the size the mock-up uses they
  are 0.87 MB together (measured). They make the starter layouts show a complete card on the first run. **Needs the
  owner's yes** before they are added (our own pictures, but they would be given away with the pack).

### 5. The node `ITLCardComposer`, "ITL Card Composer", category `Into The Latent/cards`

| Input | Type | Notes |
|---|---|---|
| `starter` | combo | The layouts in `web/cards/layouts/`. Used while nothing is wired into `layout`. |
| `layout` | STRING, optional, socket | A layout as JSON. Wins over `starter`. |
| `deck` | STRING, multi-line | One card, a list of cards, or a deck file. Empty: the sample deck of the starter. |
| `art` | IMAGE, optional | Fills the column `art`. One picture goes to every card, a batch of as many pictures as cards goes card by card. |
| `frame` | IMAGE, optional | The same for the column `frame`. |
| `dpi` | combo | `as in the layout`, `150`, `300`, `600`. |
| `corners` | combo | `square`, or `round, see-through` (the corner radius of the layout). |

| Output | Type | Notes |
|---|---|---|
| `cards` | IMAGE | All cards as one batch (the cards of one layout have one size). |
| `mask` | MASK | The card shape with its round corners; all white for `square`. |
| `report` | STRING | One line per card: a tick and the card's name, or what is wrong with it. |

A picture is looked up in this order: the wired `art` or `frame`, then `web/cards/samples/`. Issue 5 puts the deck's
own folders in front of the samples.

The node is an output node (`is_output_node=True`, as the save nodes in `nodes/save_civitai_metadata.py`): ComfyUI's
Run button executes it also when nothing is wired to its outputs, and it shows the made cards with ComfyUI's own
preview. Cards are made by a run and by nothing else; what a node shows before a run is a draft (from issue 2 on).

A layout or a deck that cannot be read stops the run with one sentence that names the file part and the reason.
Give the node a `fingerprint_inputs` from its texts and the wired pictures, as `ITLImageBatch` has one.

### 6. The top bar with "How to support me"
The owner, 2026-12-22: "what's most important is that there has to be a button on top, how to support me."

- A bar as the first thing in the node, over its full width. The button sits at its right end and reads
  "♥ How to support me". The left part stays free for the file name and file buttons of issues 2 and 4.
- A click opens a small panel under the button; a click outside or Escape closes it. It says "The card nodes are free.
  If they save you time, this is how you can support the work:" and has three links, the ones from the README's
  contact list: Patreon (`https://patreon.com/AIKnowledgeCentral`), YouTube (`https://www.youtube.com/@IntoTheLatent`),
  Newsletter (`https://intothelatent.com/newsletter`). Patreon is the first.
- It never opens by itself, shows no reminder, counts nothing and stores nothing.
- One file, `web/js/card_support.js`, holds the bar, the panel and the three links, so every later card node gets the
  same bar from one call and the wording is changed in one place.

## Tests to add
`tests/test_card_core.py`:
- The five starter layouts are read, and each makes its sample cards at the right pixel size with an empty report.
- A layout with an unknown kind, a field without a box, or a higher version raises a `ValueError` with a readable sentence.
- `takes` as a column and as a pattern; `showIf` with a filled and an empty column; `colorBy` and `fillBy` with a
  value that is in the map and one that is not.
- Text runs: bold, italic, an icon, a number, `X`, an unknown icon (reported).
- Fitting with a replaced measuring function: the size found for a short and a long line; a block that fits at `max`,
  one that fits between, one that does not fit at `min` (reported); the last-line rule.
- The gradient form: angle given and not given, stops with and without percent, a broken string (a readable error).
- A bold word is wider than the same word in regular with the shipped variable fonts (this is the check that the
  weight axis works).
- A picture with `cover` and with `fill`: the crop box that comes out.

`tests/test_card_nodes.py` (inside ComfyUI, as `tests/test_image_batch.py`): the node gives a batch of the right shape,
uses a wired `art`, and stops with a sentence on a broken deck.

## Check in the browser (BenQ)
1. Add the node, run it with each of the five starters: five different, complete cards.
2. Wire a Load Image into `art`: that picture is on the card.
3. Change a word in `deck`, run again: only the text changed.
4. "How to support me": opens under the button, closes on a click outside and on Escape, each link opens a new tab.
5. `round, see-through`: the saved PNG has see-through corners.

## README
A chapter "Card Maker" with a section for this node: what it is for, the starter layouts, how text is written
(`**bold**`, `{ember}`, `{3}`), and the layout file with its kinds.

## Out of scope
The layout editor (issue 2), custom sizes and bleed in the picture (3), the deck table (4), picture folders (5), saving
under card names (6), printing (7).

## Notes
- The prototype's rarity gem and its "plate" behind text are not fields of their own: a plate is a `shape`, a gem is a
  `picture` or a `shape` with `fillBy`.
- No version bump in this pull request.
