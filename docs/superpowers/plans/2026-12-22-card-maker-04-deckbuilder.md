# ITL Card Deckbuilder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A node ITL Card Deckbuilder in which the cards are typed as a table whose columns follow the layout, saved as a JSON file, read from and written to CSV; the Composer makes the whole deck in one run, or one card on a button.

**Architecture:** The deck lives in the node's hidden `deck_json` widget and goes to the Composer as text. CSV, columns and the choice of cards are pure functions in `nodes/card_core.py` with twins in `web/js/card_core.js`. The editor is `web/js/card_deckbuilder.js`; it finds its layout by following the `layout` wire to the ITL Card Layout node and reuses the file bar of plan 02.

**Tech Stack:** Python schema nodes, ES modules, ComfyUI's userdata API and prompt queue.

**Spec:** `docs/issues/2026-12-22-card-maker-4-deck.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-deckbuilder`, cut from the milestone branch `feature/card-maker`. **Needs:** plans 02 and 03 merged (both are).

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- The node is `ITLCardDeckbuilder`, "ITL Card Deckbuilder". What it builds is a deck: the output is `deck`, the file format `itl-card-deck`, the menu entries "Deck as JSON" and "Deck as CSV".
- Files go to `ComfyUI/user/default/itl/cards/decks/<name>.json`.
- Every value of a card is text. A column the layout does not read is kept and never deleted.
- **The text boxes get room** (the issue's section of that name): default node width 760 px; in cards view a text block or list takes the card's whole width and shows at least 5 lines, growing to 12; in table view at least 320 px wide and 3 lines, growing to 8; text 13 px or larger.
- CSV out: comma, `\r\n`, UTF-8 with a byte order mark. CSV in: comma, semicolon or tab, found from the first line.
- 60 cards must work smoothly, 200 should.

## Brought in line with plans 01 to 03 as built (2026-12-22)

This plan was written before the code existed. Plans 01, 02 and 03 are merged; where this plan and the code disagree about what they built, the code is right. Read the three lists "What the build and the review … settled" in the shared file (plans 01, 02 and 03). For this plan in particular:

- **The file bar is used as it is** (`fileBar` in `web/js/card_ui.js`, "Shared interfaces → Plan 02" in the shared file). It builds every path itself and writes only under a name that passes `isSafeName`; do not build a path to a deck file anywhere else. Pass `starterNames: C.STARTER_DECKS`. Its first importer's `read` also checks every file the bar opens or saves, so the first importer is the deck's JSON reader. `describe(text)` throws an `Error` with a sentence for a file it cannot read. Call `refresh()` after every change of the deck text and `reload()` after a workflow has loaded. The question before a save uses the bar's `label`, so a deck gets "holds another deck than this workflow".
- **Nothing from a file or a workflow is trusted.** A deck file, a CSV, the text on `json_in` and `node.properties` of a shared workflow all hold untrusted text. Column names and cell texts reach the page as text nodes or as `value` (through `el`), never as HTML, never inside a `style`, a URL or an attribute built by joining texts. `node._cardChosen` and whatever else the node keeps in `properties` is checked when it is read back (a whole number inside the deck, else the first card).
- **Limits of a deck, the same in Python and JavaScript, each with a sentence:** at most 5,000 cards; at most 200 columns in a card; a column name of at most 200 characters; a value of at most 100,000 characters. A file that is imported is refused above 20 MB before it is parsed (the browser only). `read_csv` applies the same limits. Reason: plan 02's review froze the page with values no person would type; a deck comes from files too. A shown text is cut at 4,000 characters when it is drawn (plan 02), so a long value does not stall the drawing.
- **Columns whose names are whole numbers.** JavaScript lists such keys of an object first, in rising order, whatever order they were written in. So that both languages agree, `all_columns` and `write_csv` use this order for the columns the layout does not read: first the names that are whole numbers without a sign or leading zero (`"0"`, `"7"`, `"12"`), by their value, then all others in the order of their first appearance. Python does this on purpose; say so in a comment, and put cases into `tests/card_cases.json`.
- **The same in both languages:** `read_csv`, `write_csv`, `all_columns`, `select_cards`, `write_deck` and the limits give the same results and the same sentences; their cases go into `tests/card_cases.json` (lists `csv`, `columns`, `select`, `deck_errors`), read by both test files. Patterns name their characters (no `\s`, no `.`). `__proto__`, `constructor` and `toString` as column names are plain keys in both (build cards with `Object.fromEntries` or a `Map`, look up with an own-key test).
- **The Composer's new inputs go last,** after `edge`: `make`, then `card_number`.
- **The Layout node's sample:** `node._cardSample = { cards, index }` is reset whenever a layout is opened or loaded; the Deckbuilder sets it again after that and calls `node._cardLayoutEditor.drawCard()`. `node._cardLayout` is `null` while its text cannot be read. `drawCard` needs `loadFonts(layout)` first.
- **Keys rest while a question is open:** check `isAsking()` (from `web/js/card_ui.js`) before the editor acts on a key.
- **Check typed fields with typed keys** (`press_sequentially` or `keyboard.type`, not `fill()`), and take screenshots through the browser, never of the whole screen.
- I ran this plan's expectations against the code: `read_deck` keeps unknown keys and adds an empty `pictures`; `party-quiz` reads the columns `category`, `id`, `question`, `answer`; the choices of `team` in `stat-battle` are `Fire`, `Forest`, `Sea`; the label of a card without a name is its `id`.

## Task 0: Two leftovers of plans 02 and 03, before the Deckbuilder

**Files:**
- Modify: `web/js/card_ui.js`, `web/js/card_layout.js`, `web/js/card_draw.js`

Reason: both were found by reviews, are small, and the Deckbuilder builds on the same pieces.

- [ ] **Step 1: One helper for a typed number, in `web/js/card_ui.js`.** `numberField(opts) -> { el, show() }` with `opts = { read() -> number, take(number), parse(text) -> number | null, allowed(number) -> boolean, format(number) -> text, held() -> anything, putBack(held), done() }`. It behaves as the shared file says under "What the build and the review of plan 03 settled": on focus it calls `held()` and keeps the result; while typing, a text that `parse` reads and `allowed` takes goes to `take`; any other text turns the field red and calls `putBack` with what was held; on `blur` a refused text is replaced by `format(read())` and the red goes, and `done()` is called once (the editor makes its step of undo there). The size fields of plan 03 (`buildSizeInputs` in `web/js/card_layout.js`) move to this helper without changing what they do.
- [ ] **Step 2: The number fields of a field's settings in the Layout editor** (the box X, Y, W, H in millimetres, largest and smallest text size, and any other typed number there) use the helper. Before: typing `500` into W took `50` on the way and left a red `500` over a box 50 mm wide.
- [ ] **Step 3: A small picture of a card does not search for text sizes.** `drawCard(root, layout, card, width, pictures)` in `web/js/card_draw.js`: when `width` is below 120 px, a text block is set at its smallest size and a single line at its first size, with what does not fit hidden, and no warnings are worked out for texts. Reason: the Open list draws a 40 px picture of every layout file, and a layout made to be slow (a text block over the whole card at the largest size with thousands of characters) took seconds per picture. At 40 px no text can be read anyway.
- [ ] **Step 4: Check on screen (BenQ), with typed keys:** in the Layout editor, choose a text block and type `500` into W of its box: red, and the box is as wide as before; leave the field: it shows the old width. Type `40`: the box is 40 mm wide; one undo brings the old width back. The same for "largest". The size fields of plan 03 still behave (type `500` into Width of a custom card). The Open list still shows a small picture of each starter, and a layout file in the folder that holds a text block over the whole card with `"max": 500` and a `takes` of 2,000 characters does not hold the list up (it opens in well under a second).
- [ ] **Step 5: Run everything, commit, push.** `fix(cards): typed numbers of the layout editor go through one helper, small card pictures do not search for text sizes`

## Review Focus

1. A CSV from Excel: a byte order mark, semicolons, quoted cells with line breaks and doubled quotes; and a first line with an empty or a repeated column name. Read without loss; a repeated name gets `_2`; a column without a name is left out with its cells. Task 1.
2. Column names that are not plain words (`<b>`, `a"b`, a name with spaces, `__proto__`, `constructor`): shown as text in the page, and kept through deck file and CSV. Task 1 and Task 3.
3. 200 cards: typing in one card does not redraw the others, the list scrolls inside the node, and the workflow saves and loads them all. Task 3, on screen.
4. A deck opened or imported for another layout, and a layout changed under a full deck: no cell is lost; a line names the layout the deck was made with and the columns that are not shown. Tasks 1 and 4.
5. "Make this card" with no Composer wired, with a muted one, with two, and pressed twice quickly: a sentence when there is none; muted ones are skipped; every live one is set and put back; two presses queue two runs of one card each. Task 5.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | CSV, columns, choice of cards, writing a deck, cell kinds, search, moving cards (modify) |
| `nodes/card_nodes.py`, `__init__.py` | `ITLCardDeckbuilder`; the Composer's `make` and `card_number` (modify) |
| `web/js/card_deckbuilder.js` | The Deckbuilder's editor (new) |
| `web/js/card_layout.js` | The sample card follows a wired Deckbuilder (modify) |
| `tests/test_card_core.py`, `tests/test_card_nodes.py`, `tests/js/card_core.check.mjs` | Tests (modify) |
| `README.md` | Section "ITL Card Deckbuilder" (modify) |

---

### Task 1: CSV, columns and the choice of cards

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces (Python; twins in camelCase, tuples as arrays): `read_csv`, `write_csv`, `all_columns`, `select_cards`, `write_deck`.
- Produces (JavaScript only): `cellKind(layout, column) -> "picture" | "choice" | "long" | "icons" | "line"`, `choices(layout, column) -> string[]`, `filterCards(cards, query) -> number[]`, `moveCard(cards, from, to) -> cards`, `blankCard(columns) -> card`, `MAKE = ["all cards", "only the chosen card"]`.

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_core.py`)

```python
def test_csv_out_and_back():
    cards = [{"id": "001", "name": 'Drake, the "Red"', "rules": "line one\nline two"}, {"id": "002", "name": "Ümlaut", "rules": ""}]
    text = C.write_csv(["id", "name", "rules"], cards)
    assert text.startswith("\ufeffid,name,rules\r\n") and text.endswith("\r\n")
    assert C.read_csv(text) == cards
    assert C.write_csv(["id", "missing"], [{"id": "1"}]) == "\ufeffid,missing\r\n1,\r\n"


def test_csv_in_from_a_spreadsheet():
    assert C.read_csv("id;name\r\n1;Drake\r\n2;Tide\r\n") == [{"id": "1", "name": "Drake"}, {"id": "2", "name": "Tide"}]
    assert C.read_csv("id\tname\n1\tDrake\n") == [{"id": "1", "name": "Drake"}]
    assert C.read_csv("id,name\n1,Drake\n\n,\n") == [{"id": "1", "name": "Drake"}]          # empty lines are no cards
    assert C.read_csv("") == [] and C.read_csv("id,name\n") == []
    assert C.read_csv("id,name\n1\n") == [{"id": "1", "name": ""}]                          # a short line
    assert C.read_csv(" id , name \n1,2\n") == [{"id": "1", "name": "2"}]                   # names are trimmed
    assert C.read_csv("id,name,name,\n1,a,b,c\n") == [{"id": "1", "name": "a", "name_2": "b"}]
    assert C.read_csv('<b>,"a""b",__proto__\n1,2,3\n') == [{"<b>": "1", 'a"b': "2", "__proto__": "3"}]
    assert C.read_csv('id;rules\n1;"a;b\nc"\n') == [{"id": "1", "rules": "a;b\nc"}]


def test_columns_shown_and_columns_kept():
    lay = _layout("party-quiz")
    shown, unused = C.all_columns(lay, [{"id": "1", "question": "q", "rarity": "rare"}, {"artist": "me", "category": "Nature"}])
    assert shown == ["category", "id", "question", "answer"] and unused == ["rarity", "artist"]
    assert C.all_columns(None, [{"b": "1", "a": "2"}, {"c": "3"}]) == (["b", "a", "c"], [])


def test_which_cards_a_run_makes():
    cards = [{"id": "1"}, {"id": "2"}, {"id": "3"}]
    assert C.select_cards(cards, "all cards", 2) == [(0, cards[0]), (1, cards[1]), (2, cards[2])]
    assert C.select_cards(cards, "only the chosen card", 2) == [(1, cards[1])]
    assert C.select_cards(cards, "only the chosen card", 3) == [(2, cards[2])]
    for number in (0, 4):
        with pytest.raises(ValueError, match="3 cards"):
            C.select_cards(cards, "only the chosen card", number)
    with pytest.raises(ValueError, match="no cards"):
        C.select_cards([], "all cards", 1)


def test_a_deck_written_and_read_again():
    deck = C.read_deck({"format": "itl-card-deck", "version": 1, "name": "d", "layout": "creature-duel", "x": 1,
                        "cards": [{"id": "1", "<b>": "y"}]})
    assert json.loads(C.write_deck(deck)) == {"format": "itl-card-deck", "version": 1, "name": "d", "layout": "creature-duel",
                                              "x": 1, "cards": [{"id": "1", "<b>": "y"}]}
    assert json.loads(C.write_deck(C.read_deck([{"a": 1}])))["cards"] == [{"a": "1"}]
```

The same cases go into `tests/js/card_core.check.mjs`. One trap there: a JavaScript object literal with the key
`__proto__` sets the prototype instead of a key, so compare that case through `JSON.stringify`, and let `readCsv`
build its cards with `Object.fromEntries`, which makes it a plain key. Plus:

```js
t("how a cell is edited, search, moving, a blank card", () => {
  const duel = layout("creature-duel"), stat = layout("stat-battle");
  assert.deepEqual(["frame", "art", "name", "cost", "rules", "power", "nothing"].map((c) => C.cellKind(duel, c)),
    ["picture", "picture", "line", "icons", "long", "line", "line"]);
  assert.equal(C.cellKind(stat, "team"), "choice");
  assert.deepEqual(C.choices(stat, "team"), ["Fire", "Forest", "Sea"]);
  assert.equal(C.cellKind(layout("monster-battle"), "attacks"), "long");
  const cards = [{ name: "Cinderwing Drake" }, { name: "Tide", rules: "a drake appears" }, { name: "Lantern" }];
  assert.deepEqual(C.filterCards(cards, " DRAKE "), [0, 1]);
  assert.deepEqual(C.filterCards(cards, ""), [0, 1, 2]);
  assert.deepEqual(C.moveCard(cards, 2, 0).map((c) => c.name), ["Lantern", "Cinderwing Drake", "Tide"]);
  assert.equal(cards[0].name, "Cinderwing Drake");                                  // the given list is not changed
  assert.deepEqual(C.blankCard(["id", "name"]), { id: "", name: "" });
  assert.deepEqual(C.MAKE, ["all cards", "only the chosen card"]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `python -m pytest tests/test_card_core.py -q` and `node tests/js/card_core.check.mjs`
Expected: FAIL, `write_csv` and `writeCsv` are not defined.

- [ ] **Step 3: Write the functions in both files**

Not fixed by the tests:
- `read_csv`: a byte order mark at the start is dropped; the separator is the one of comma, semicolon and tab that the first line holds most often outside quotes (a tie goes to the comma); quotes as in RFC 4180. Python may use the `csv` module; the twin parses by hand (take `fromCSV` of mock-up 3 and add the separator).
- `write_csv`: a cell with a comma, a quote, a line break or outer spaces is quoted.
- `all_columns(layout, cards)`: shown are `layout_columns(layout)`; unused are the cards' other keys in order of first appearance. Without a layout, shown are all keys.
- `select_cards` counts cards from 1; the sentence for a wrong number names the number and how many cards there are.
- `write_deck`: keys in the order `format`, `version`, `name`, `layout`, `pictures` (left out while empty), unknown keys, `cards`; the cards' number lists do not occur, so plain `indent=2`.
- `cellKind`: by the first field that reads the column: `picture` for a picture field; `icons` for an icons field; `long` for a text block or list; `choice` when a `colorBy` or `fillBy` of any field maps that column; else `line`.

- [ ] **Step 4: Run the tests**

Expected: all passed in both.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_core.py web/js/card_core.js tests/test_card_core.py tests/js/card_core.check.mjs
git commit -m "feat(cards): CSV, deck columns and the choice of cards"
```

---

### Task 2: The node, and the Composer making a deck

**Files:**
- Modify: `nodes/card_nodes.py`, `__init__.py`
- Test: `tests/test_card_nodes.py`

**Interfaces:**
- Produces:
  - `class ITLCardDeckbuilder`, node id `ITLCardDeckbuilder`, display name `ITL Card Deckbuilder`. Inputs in this order: `layout` (STRING, `force_input=True`, optional), `json_in` (STRING, `force_input=True`, optional), `deck_json` (STRING, default `""`). Outputs: `deck` (STRING), `count` (INT). Its `ui` result carries `{"itl_card_json_in": [<the text that arrived on json_in, or "">]}`.
  - The Composer gets, after `edge`: `make` (combo of `MAKE`, default `"all cards"`) and `card_number` (INT, default 1, min 1, max 100000).

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_nodes.py`)

```python
QUIZ = (Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts" / "party-quiz.json").read_text(encoding="utf-8")


def test_the_deckbuilder_hands_its_deck_on():
    from nodes.card_nodes import ITLCardDeckbuilder
    deck = {"format": "itl-card-deck", "version": 1, "name": "d", "layout": "party-quiz",
            "cards": [{"id": "1", "category": "Nature", "question": "Why?", "answer": "so"}, {"id": "2"}]}
    out = ITLCardDeckbuilder.execute(layout=QUIZ, json_in='[{"id": "9"}]', deck_json=json.dumps(deck))
    text, count = out.result
    assert count == 2 and json.loads(text)["cards"][0]["question"] == "Why?"
    assert out.ui["itl_card_json_in"] == ['[{"id": "9"}]']
    assert ITLCardDeckbuilder.execute(deck_json="").result[1] == 0
    with pytest.raises(ValueError, match="not valid JSON"):
        ITLCardDeckbuilder.execute(deck_json="{nope")


def test_the_composer_makes_the_deck_or_one_card():
    deck = json.dumps([{"id": str(i), "category": "Nature", "question": f"Q{i}", "answer": "a"} for i in (1, 2, 3)])
    cards, _, report = run(layout=QUIZ, deck=deck, make="all cards")
    assert cards.shape[0] == 3 and len(report.splitlines()) == 3
    cards, _, report = run(layout=QUIZ, deck=deck, make="only the chosen card", card_number=2)
    assert cards.shape[0] == 1 and report.splitlines() == ["\u2713 2"]
    with pytest.raises(ValueError, match="3 cards"):
        run(layout=QUIZ, deck=deck, make="only the chosen card", card_number=7)
```

`run` of plan 01 fills `make="all cards"` and `card_number=1` when they are not given; add them to its defaults.

- [ ] **Step 2: Run them to see them fail**

Run the runner script.
Expected: FAIL, `ITLCardDeckbuilder` cannot be imported.

- [ ] **Step 3: Write it**

- `ITLCardDeckbuilder.execute` reads `deck_json` with `read_deck` (a broken deck stops here with its sentence) and gives out `write_deck` of it and the number of cards. `layout` and `json_in` are only used by the page; they are accepted so the sockets exist, as `json_in` in `nodes/image_batch.py`. `json_in` is handed back to the page in `ui` (how `ui` is given: `nodes/save_civitai_metadata.py`). `fingerprint_inputs` is the deck text.
- The Composer uses `select_cards(deck["cards"], make, card_number)`; a wired `art` batch of as many pictures as the deck has cards still goes card by card, by the card's place in the deck. The report keeps one line per made card.
- Register the node beside `ITLCardLayout`.

- [ ] **Step 4: Run the tests**

Run the runner script and `python -m pytest -q`.
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_nodes.py __init__.py tests/test_card_nodes.py
git commit -m "feat(cards): ITL Card Deckbuilder node; the Composer makes a deck or one card"
```

---

### Task 3: The editor: cards, table, room for text

**Files:**
- Create: `web/js/card_deckbuilder.js`
- Modify: `web/js/card_layout.js` (the sample card)

**Interfaces:**
- Consumes: Task 1; `drawCard`, `samplePictures` (plan 02); `supportBar`; `statusLine`, `el`, `injectStyle`.
- Produces: `upstreamLayout(node)`, `composersBehind(node)` (exported from `web/js/card_deckbuilder.js`); on the node `_cardDeck` (the deck object), `_cardChosen` (index), `_cardDeckChanged(reason)` (writes `deck_json`, refreshes the file bar and the marks), `_cardRedraw()`.

- [ ] **Step 1: Write the editor**

An extension for `ITLCardDeckbuilder`, built as `web/js/image_batch.js` is (hidden `deck_json`, one DOM widget, rebuild on create and after a workflow loads, a status line; a broken `deck_json` is left alone and its sentence shown). Default width 760. As group 3 of mock-up 3 (`rows`, `cellInput`, `columns`, `marks`), without what later plans add (pictures part, check line, Place, writing buttons):
- **`upstreamLayout(node)`**: follow the link of the input `layout` to its source node, as `readConnectedJson` in `web/js/prompt_batch.js` does; when that node is an `ITLCardLayout`, give its `_cardLayout`; else `null`. The editor asks again whenever the graph's links change and whenever that Layout node reports a change (the Layout editor calls `_cardRedraw` on every Deckbuilder behind it, found with `downstreamNodes` from `web/js/ideogram4_prompt_builder.js`).
- **Columns:** `allColumns(layout, cards)`. Under the list one line when columns are not shown: "2 columns are not used by this layout: rarity, artist."
- **Cards view:** one block per card: its number, then every column with its label and an input by `cellKind`: `line` and `icons` an `<input>`, `long` a `<textarea>`, `choice` a `<select>` of `choices`, `picture` an `<input>` for the name (plan 05 turns it into a picker). A grip to drag the block to another place (`moveCard`), and the buttons Duplicate and Remove.
- **Table view:** one line per card, the header fixed while scrolling.
- **Room for text:** the numbers of "Global Constraints". A text box grows with its text between its smallest and largest height (as `growAll` in `web/js/image_batch.js`).
- **Search** above the list (`filterCards`); **"+ Add card"** under it (`blankCard` of the shown columns, added at the end and chosen).
- **A click** in a card chooses it: amber border, `node._cardChosen`.
- **The draft of the chosen card** (`drawCard`): above the list in cards view, beside it in table view, 150 px wide. No layout wired: one line instead, "Wire an ITL Card Layout into `layout` to see the card."
- One line of help above the list: `{ember} icon   {3} number   **bold**   *italic*`.
- **Typing** changes only that card's data, the draft and, after a rest of 150 ms, what depends on all cards; it never rebuilds the list (Review Focus 3). The list is built in pieces of 40 cards as it scrolls, so 200 cards do not make 200 blocks at once.
- Column names and cell texts go into the page as text nodes or `value`, never as HTML (Review Focus 2).

- [ ] **Step 2: Let the Layout node's sample follow**

In `web/js/card_layout.js`: the sample cards are, first, the cards of the first Deckbuilder behind the Layout node (its `_cardDeck.cards`, starting at its `_cardChosen`); then, as before, the starter's sample deck; then the column names.

- [ ] **Step 3: Commit**

```bash
git add web/js/card_deckbuilder.js web/js/card_layout.js
git commit -m "feat(cards): the Deckbuilder's cards and table view"
```

---

### Task 4: Deck files, CSV, "Read from JSON"

**Files:**
- Modify: `web/js/card_deckbuilder.js`

**Interfaces:**
- Consumes: `fileBar`, `files`, `assetUrl` (plan 02); `readDeck`, `writeDeck`, `readCsv`, `writeCsv`, `allColumns`.

- [ ] **Step 1: Put the file bar into the left part of the support bar**

```js
fileBar({
  label: "deck", dir: "itl/cards/decks",
  starters: /* the files of web/cards/decks, fetched through assetUrl */,
  current: () => node.widgets.find((w) => w.name === "deck_json").value,
  open: (text, name, origin) => { /* readDeck; on ok set node._cardDeck with name = the file's name, choose card 1, redraw */ },
  blank: () => /* a deck with one blank card of the shown columns, "layout": the wired layout's file name */,
  describe: (text) => /* "<n> cards · layout <name>" */,
  importers: [
    { label: "A deck file (.json)", hint: "saved or exported by this node, or a plain list of cards", accept: ".json", read: /* readDeck */ },
    { label: "A sheet (.csv)", hint: "the first line holds the column names, one line per card", accept: ".csv", read: /* readCsv into a deck */ },
  ],
  exporters: [
    { label: "Deck as JSON", hint: "the file this node saves", fileName: () => name + ".json", text: /* current */ },
    { label: "Deck as CSV", hint: "for a spreadsheet; Import reads it back", fileName: () => name + ".csv", text: /* writeCsv of shown and unused columns */ },
  ],
  remember: (s) => { node.properties.cardFile = s; }, recall: () => node.properties.cardFile,
  say: status.say,
})
```
- An import into a deck that has cards asks first: "Replace the 12 cards of this deck?" with Replace and Cancel.
- A deck whose `"layout"` is not the name of the wired Layout node's file gets a line under the bar: "This deck was made with the layout party-quiz." Nothing else happens.
- **"Read from JSON"**: a button in the row of Search, shown while `json_in` is wired. It takes the text of the node wired into `json_in` (the way `readConnectedJson` does); when that node has no text widget, the text of the last run (`node.onExecuted` keeps `message.itl_card_json_in[0]`); with neither, a sentence that says to run once. The text goes through the JSON importer.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_deckbuilder.js
git commit -m "feat(cards): deck files, CSV in and out, Read from JSON"
```

---

### Task 5: "Make this card"

**Files:**
- Modify: `web/js/card_deckbuilder.js`

**Interfaces:**
- Consumes: `downstreamNodes`, `isRoot`, `rootGraph` from `web/js/ideogram4_prompt_builder.js`; the Composer's widgets `make` and `card_number`.

- [ ] **Step 1: Add the button beside "+ Add card"**

`composersBehind(node)`: the `ITLCardComposer` nodes among `downstreamNodes(node)` that are neither muted nor bypassed (`mode` 2 or 4). On a press:
1. none: say "No ITL Card Composer is wired to this deck yet." and stop;
2. remember each one's `make` and `card_number`, set them to `"only the chosen card"` and `node._cardChosen + 1`;
3. queue with `app.queuePrompt(0, 1, <their ids as strings>)`, the way `runEdit` in `web/js/image_edit.js` does, with the same care for subgraphs (inside one, queue the whole workflow);
4. right after the call returns, put the remembered values back. A queued run keeps the values it was queued with, so the next press on ComfyUI's Run makes all cards again.
Say in the status line: "Card 2 is being made."

- [ ] **Step 2: Commit**

```bash
git add web/js/card_deckbuilder.js
git commit -m "feat(cards): Make this card runs one card and nothing else"
```

---

### Task 6: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "Card Maker", between "ITL Card Layout" and "ITL Card Composer": a section "### ITL Card Deckbuilder" with the two views, the file bar and where decks are kept, the deck file, CSV with the three separators, "Read from JSON" for cards written by a language model, and "Make this card". In "ITL Card Composer": `make` and `card_number`.

- [ ] **Step 2: Check on screen (BenQ)**

The nine steps of "Check in the browser" of the issue. For the Review Focus in addition: a CSV saved by Excel with German settings; a column renamed to `<b>` in a layout; 200 cards by duplicating, with a look at how typing feels and whether the saved workflow brings them back; "Make this card" with no Composer, a muted one, two, and pressed twice.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md
git commit -m "docs(cards): ITL Card Deckbuilder in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-deckbuilder
gh pr create --base feature/card-maker --title "ITL Card Deckbuilder: the cards as a table, saved as a JSON file" --body-file <a file with the report>
```

---

### Task 7: Fixes from the review

Added on 2026-12-22, after Task 0 and Tasks 1 to 6 were built and reviewed (pull request 35, head `ea1f0e1`). The review found the twins, the file bar and the typed numbers sound: about 160,000 random sheets and as many random decks gave the same result in both languages, no hostile text became HTML, and no file name left `itl/cards/decks/`. It found one defect that loses card text, and seven that a user will meet. Same branch, same pull request. Every point is decided.

The reviewer's scripts and screenshots are in `...\scratchpad\review07\` (`r1.py` to `r14.py`, `xl.py`, `shots\`). Copy what helps to reproduce a case into your own folder; do not run them from there.

**Files:**
- Modify: `web/js/card_deckbuilder.js`, `web/js/card_ui.js`, `web/js/card_layout.js`, `web/js/card_draw.js`, `nodes/card_core.py`, `web/js/card_core.js`, `README.md`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_nodes.py`, `tests/js/card_core.check.mjs`, and `tests/js/card_support.check.mjs` or a new `tests/js/card_ui.check.mjs` (Part I)

#### Part A: a text with a line break keeps it (must be fixed before the merge)

Reason: `cellInput` makes an `<input>` for every kind but `long` and `choice`, and a browser takes the line breaks out of an `<input>`. With no layout wired every column is a one-line cell. A card with `rules` = `"a\nb"` showed `ab`, and one typed `!` wrote `"ab!"` into the deck. The same for `name` = `"Two\nlines"` under `creature-duel`. This breaks "no cell is lost".

- [ ] **A1: Decided behaviour.** A cell whose text holds `\n` or `\r` when its card is built is built as a `long` cell (a text box, with the room and the growing of one), whatever the column's kind is. A dropdown stays a dropdown: it does not change its value. The cell stays a text box until its card is built again, also when the line break is deleted.
- [ ] **A2: Left as it is:** a text of several lines pasted into a one-line cell arrives on one line. The browser does that, and it is seen at once.
- [ ] **A3: Check on screen** (Part J, points 1 and 2).

#### Part B: Delete and Backspace never remove the node from inside the editor

Reason: the editor handles no keys. With the focus on a dropdown or a button of the node, Delete removed the whole Deckbuilder with its cards (6 of 6 tries). A click inside the node already selects it. The Layout editor guards against this (`key()` in `web/js/card_layout.js`: "Delete must not remove the whole node").

- [ ] **B1: Decided behaviour.** A `keydown` listener on `window` in the capture phase, taken away in `onRemoved`, as the Layout editor has it. For Delete and Backspace without Ctrl, Meta or Alt:
  - The focus is in a text field (ours or any other): nothing is done; the key edits the text.
  - Otherwise, when the focus is inside the editor's root, or the pointer is over it (`root.matches(":hover")`): the key is kept with `claimKey(e)`.
    - On a dropdown of a cell it chooses `(none)` and runs the dropdown's change.
    - Anywhere else it does nothing to the deck, and the status line says, as a warning: `Delete does not remove the node while its cards have the focus or the pointer is over them. Click the node's title first, or use the node's menu.` (Reworded after the build: with the focus on a button of the node and the pointer on the title, the first wording told the person to do what they were doing.)
  - While a question of the file bar is open (`isAsking()`), the key is kept and nothing happens.
- [ ] **B2: Check on screen** (Part J, point 3).

#### Part C: "Make this card" says what happened

Reason: `makeChosen` ignores what `app.queuePrompt` gives back. ComfyUI gives `false` without an error both when the server refuses the run and when it is still sending another run; in the second case the press is put in line and, because the widgets are put back at once, makes all cards. The status line said "Card 2 is being made." in both cases. Three more cases said something untrue.

- [ ] **C1: `makeCard` tells the three outcomes apart.** It notes whether one of its swapped `serializeValue` functions was called during the call.
  - `app.queuePrompt` gave `false` and none was called: ComfyUI was busy. Status, as a warning: `ComfyUI was still sending another run, so this press was put in line behind it and makes all cards. Press again for card 2 alone.`
  - It gave `false` and one was called: the run was refused. Status, as an error: `ComfyUI did not take the run for card 2. Its message says why.`
  - Anything else: `Card 2 is being made.`
  - Reason for not doing more: the press cannot be taken out of ComfyUI's line again, and keeping the swapped values longer would reach the other run. Telling the truth is the fix.
- [ ] **C2: A Composer whose `make` or `card_number` comes through a wire is left out of the press.** The swap cannot reach a wired input, and the run would make the card the wire names. When other Composers remain, the status line adds ` A Composer that takes make or card_number through a wire was left out.` When none remains: `The ITL Card Composer behind this deck takes make or card_number through a wire, so the card cannot be chosen here. Use Run.`
- [ ] **C3: No Composer found, two sentences instead of one.**
  - Composers hang behind the deck, but every one is muted or bypassed: `Every ITL Card Composer behind this deck is muted or bypassed.`
  - None: `No ITL Card Composer was found behind this deck. One inside a subgraph is not seen from outside it: use Run there.`
  - `composersBehind` keeps giving the ones that run; how the others are found is yours (a second export, or a setting).
- [ ] **C4: Inside a subgraph, try to run only the Composer.** Today the whole workflow is queued there, while the button and the README say "only the ITL Card Composer".
  - The server names a node inside a subgraph by the ids of the subgraph nodes that lead to it from the root graph, then its own id, joined by `:` (the reviewer saw `6:3`). Work that name out for each Composer and hand the names to `app.queuePrompt` in place of `undefined`. A subgraph used by several subgraph nodes gives several names; all of them count. When a name cannot be worked out, the whole workflow is queued, as now.
  - **Check, on screen:** Deckbuilder and Composer in a subgraph, an Empty Image wired to a Preview Image outside it. After the press the Preview has not run, and the Composer made one card.
  - **If the check passes:** the tooltip and the README stay as they are.
  - **If it does not pass in the installed ComfyUI (frontend 1.61.21):** keep queueing the whole workflow there and say so in three places. Status: `Card 2 is being made. Inside a subgraph the whole workflow runs for it.` Tooltip of the button: `Makes only the chosen card. Inside a subgraph the rest of the workflow runs too.` The same sentence in the README. Report which of the two it became.
- [ ] **C5: README,** in "Make this card": the Composer's own `make` and `card_number` are not changed by a press; they keep showing what the next Run does.

#### Part D: the wheel scrolls the list in ComfyUI's new node design

Reason: in the new node design the wheel over the card list zoomed the canvas (10 of 10 tries); in the classic design it scrolls. ComfyUI hands the wheel to an element only when it carries `data-capture-wheel="true"` and holds the focus, or holds the element that has it.

- [ ] **D1: Decided behaviour.** The list (`this.list`) gets `data-capture-wheel="true"` and `tabIndex = -1`, with no outline. A `pointerdown` inside the list that lands on nothing that takes the focus by itself gives the list the focus (`focus({ preventScroll: true })`). So after a click anywhere in the list the wheel scrolls it; before any click it zooms the canvas, as ComfyUI's own text boxes do. The classic design keeps scrolling as it does now.
- [ ] **D2: Check on screen** in both designs (Part J, point 5).

#### Part E: CSV and Excel

Reason: the export always uses commas. An Excel with German settings, opening the file by double-click, puts every line into one column; saved and imported again, three cards came back as six wrong ones without a word. And `read_csv` drops a text that stands beyond the last column (`1,Drake, the Red,Swift` loses "Swift"), against the rule that nothing vanishes silently.

- [ ] **E1: Cases and tests first** (`tests/card_cases.json`, read by both languages): `csv_out` with semicolons; in `csv` the two refusals of E3 with their sentences, and a row with empty cells beyond the last column, which stays allowed.
- [ ] **E2: `write_csv(columns, cards, separator=",")`,** twins; `separator` is `,` or `;`. The quoting stays as it is: a cell with any of comma, semicolon, tab, quote or line break is quoted, whatever the separator.
- [ ] **E3: `read_csv` refuses what it dropped,** twins. Rows are counted as a spreadsheet shows them: the first line of the file is row 1 and empty lines count.
  - A text beyond the last cell of the first line: `Row 4 of the sheet has a text beyond its last column: "Swift". A text that holds the separator needs quotes around it.`
  - A text in a column whose cell in the first line is empty: `Row 2 of the sheet has a text in column 4, which has no name in the first line: "x". Give the column a name, or empty it.`
  - The shown text is cut at 60 characters. Empty cells beyond the last column, and empty columns without a name, stay allowed: Excel writes them.
  - This replaces "what stands in a column without a name is left out" in Task 1.
- [ ] **E4: Two export entries instead of "Deck as CSV".**
  - `Deck as CSV, semicolons`, hint `for Excel where numbers are written 1,5 (German, French, Spanish ...)`
  - `Deck as CSV, commas`, hint `for Excel where numbers are written 1.5, and for Google Sheets`
  - The one that fits the browser comes first: semicolons when `new Intl.NumberFormat().format(1.5)` holds a comma.
  - A column whose name is empty after stripping is not written (it could not be read back). The status line then adds `1 column without a name is not in the sheet.`
  - After a CSV export the status line says: `Exported 12 cards as beast-battle.csv. Opened by double-click, Excel changes texts like 001 or 1/2: see "CSV and Excel" in the README.`
- [ ] **E5: README,** a part "CSV and Excel" in "ITL Card Deckbuilder":
  - which of the two entries to take;
  - that a double-click lets Excel change texts: `001` becomes `1`, `1/2` and `3-4` become dates, a text that starts with `=`, `+` or `-` is taken for a formula, long numbers lose digits;
  - the way that keeps them: Data > From Text/CSV, every column set to Text; save as "CSV UTF-8";
  - that the node cannot bring back what Excel changed.
- [ ] **E6: Decided against:** a mark in front of texts that start with `=`, `+` or `-`. Card texts start that way often (`+1 power`), and the mark would change them for every other program.

#### Part F: a small picture is asked for, not guessed

Reason: `drawCard` took every card drawn narrower than 120 px for a small picture of a list. A narrow card in the Layout editor (45 x 180 mm is drawn 112 px wide) then showed no text warning, with its text block at the smallest size.

- [ ] **F1:** `drawCard(root, layout, card, width, pictures, { quick = false } = {})`. Only the previews of the Open lists pass `quick: true`. `SMALL_PX` and the guess from the width go.
- [ ] **F2: Check on screen** (Part J, point 7).

#### Part G: the line "This deck was made with the layout ..."

Reason: a starter layout cannot be saved over, so the first Save of a changed layout gives it a new name. From then on the deck typed for it showed "This deck was made with the layout creature-duel." for good; only editing the JSON by hand removed it. Nearly every user would see it.

- [ ] **G1: A deck follows its layout to a new name.**
  - `fileBar` gets the optional setting `saved(name, before)`: called after Save or Save as has written the file, with the new name and the name the bar showed before.
  - The Layout editor passes it and calls `_cardLayoutSaved?.(name, before)` on every node of `deckbuildersBehind(node)`.
  - The Deckbuilder sets `node._cardLayoutSaved`: when the deck's `layout` is `before` or empty, and is not `name`, it becomes `name`, through `edit`, so the deck shows "not saved".
- [ ] **G2: The line gets one button** behind its text: `Use it with <name of the wired layout> from now on`, with the title `Only changes the layout the deck remembers. No card is changed.` It sets the deck's `layout` to the wired layout's file name, through `edit`; the line goes. The names are text, cut as the line cuts them.
- [ ] **G3: Check on screen** (Part J, point 8).

#### Part H: `_cardDeckChanged` keeps its word, and a typed text is a step of undo

- [ ] **H1: `_cardDeckChanged(reason)` with any reason but `"typing"`** leaves every built card showing what the deck holds. Reason: the header of `card_deckbuilder.js` promises it to the other card nodes, and plans 05, 11 and 12 will set cells from outside. Today a built input keeps its old text, and typing there writes the old text back. A built card whose cell needs another kind of input afterwards (Part A, or a value that is no entry of its dropdown) is built again.
- [ ] **H2: One step of undo for a typed text.** Reason: the reviewer typed ` of the deep` into a name, removed another card and pressed Ctrl+Z: the card came back and the typed text was gone, because ComfyUI had put both into one step.
  - When a typed cell is left after its text changed (the input's `change` event), tell ComfyUI that one change is complete. Look in the installed frontend for the public way (`graph.beforeChange()` and `afterChange()`, the canvas's `emitBeforeChange` and `emitAfterChange`, or the change tracker's `checkState()`), take the one that works, and guard it for a ComfyUI that has none.
  - **Check:** Part J, point 10. **If nothing public works:** change nothing for it and report it under "known and left".

#### Part I: tests that were missing

- [ ] **I1:** `tests/test_card_nodes.py`: a wired `frame` batch with `make` = `only the chosen card` uses the frame of the card's place. (Changing `frames[places[i]]` to `frames[i]` passed every test.)
- [ ] **I2:** a shared case in `csv`: empty lines above the first line of a sheet with semicolons; the separator is found in the first line that has text.
- [ ] **I3:** a shared case in `deck_errors`: a sizes file (`itl-card-sizes`) given as a deck is refused, in both languages.
- [ ] **I4:** `numberField` of `web/js/card_ui.js`: a refused text puts the held value back; leaving the field shows the value again; one `done` per edit. Put the checks where `card_ui.js` loads under stubs that exist already. If that needs more than about 40 new lines of stubs, leave it and say so.

#### Part J: close the task

- [ ] **J1: Run everything** (`python -m pytest -q`, all `node tests/js/*.check.mjs`, the tests inside ComfyUI), and commit and push per part, with messages that say what changed for the user, for example `fix(cards): a card text with a line break keeps it` (A).
- [ ] **J2: Check on screen (BenQ)** with the test ComfyUI, typed with real keys, one screenshot per point through the browser:
  1. No layout wired; "{ } JSON" with a card whose `rules` is `a\nb`: the cell is a text box with two lines. Type `!` at its end: the deck holds `a\nb!`.
  2. `creature-duel` wired, a card whose `name` is `Two\nlines`: the same.
  3. `stat-battle`, the focus on a dropdown: Delete chooses `(none)`, the node stays. The focus on "Table", then on "+ Add card": Delete leaves the node and shows the sentence. Six tries, no node lost. With the pointer on the node's title, Delete still removes the node.
  4. "Make this card": a refused run (a `dpi` the server rejects) shows the sentence of C1; a press right after Run (batch count 4) shows the other one; a Composer with `card_number` wired is left out; all Composers muted shows the sentence of C3; the subgraph check of C4.
  5. Classic design and new node design, a deck of 30 cards: click into the list, turn the wheel: the list scrolls and the canvas does not zoom.
  6. Export with semicolons, change one word in the file, import it: the word is in the table. A sheet with `1,Drake, the Red,Swift` is refused with its sentence.
  7. A card of 45 x 180 mm in the Layout editor with a text far too long: the warning shows. The Open list with the slow layout of Task 0 still opens in under half a second.
  8. A starter layout with three typed cards; change the layout and Save it under a new name: no "made with" line, the deck shows "not saved". Open the party-quiz deck under `creature-duel`: the line shows; press its button: the line goes; Save and open again: no line.
  9. In the browser's console: `cards[0].name = "From outside"` on `node._cardDeck`, then `node._cardDeckChanged()`: the input shows it, and typing after it keeps it.
  10. Type ` of the deep` behind a name, click Remove on another card, Ctrl+Z: the card is back and the text is still there. Ctrl+Z again: the text is gone.
  11. The nine steps of the issue's "Check in the browser" still pass.
- [ ] **J3: A comment on pull request 35** with what this task changed, the test output, and what was left. No new pull request, no merge.

**Known and left:** an import into a deck that is not saved asks two questions. A Composer inside a subgraph is not found from a Deckbuilder outside it. A column name with a blank at its start or end comes back from a sheet without it. A text of several lines pasted into a one-line cell arrives on one line. What Excel changed in a sheet cannot be brought back.

---

### Task 8: Where plan 04 ended (done)

Written on 2026-12-22, for the record. Nothing here is left to do.

- **Task 7 was built** in nine commits (`c89581e` to `3b059b1`). Both decision trees took the better branch: inside a subgraph only the Composer runs (C4), and a typed text is a step of undo of its own (H2). For H2 the builder also tells ComfyUI after every change made by a button, because ComfyUI looks at the graph before a click does its work.
- **A second review** looked at the fix commits only. It found nothing that blocks the merge. It ran 180,000 random sheets through both languages without a difference, never lost the node to a key, and found one step of undo for each kind of change. It asked for two small fixes and noted four more points.
- **Changed after it,** in `fc7b72d` and `d76dff9`:
  - Open, New, Import and "Read from JSON" are a step of undo of their own (the file bar's new setting `opened`).
  - The README's Excel steps turn type detection off in the import window ("Do not detect data types"), as Microsoft's description of the Text/CSV import has it. They say that they were not tried in every Excel.
  - A Composer that sits only in muted or bypassed subgraphs counts as resting. Before, a press there said that ComfyUI was still sending another run.
  - The sentence for a press that was put in line says "makes what the Composer itself is set to", not "all cards".
  - A cell that is being typed in keeps the focus and its cursor when a change comes from outside.
  - The Delete sentence says to click the node's title first.
  - Four shared cases: a lone `\r` is quoted, and what counts as blank is the pack's own list.
- **Checked at the end:** `python -m pytest -q` 585 passed, 8 skipped; all eight `tests/js/*.check.mjs` pass; 23 passed inside ComfyUI. The three code changes of `d76dff9` were checked in a headless browser with the second reviewer's scripts (undo after Open, New and Import; the muted subgraph; typing after a change from outside).
- **On screen:** the builder's checks ran on the BenQ. During the second review the LG went off and the BenQ became the only screen, so the later checks ran in a headless browser, which opens no window.
- **Not checked by anyone:** a sheet in Excel itself.
- What the later plans need from this one is in the shared file, under "Plan 04".
