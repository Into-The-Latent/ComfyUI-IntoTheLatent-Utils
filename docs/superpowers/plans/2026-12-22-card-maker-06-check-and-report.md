# Deck Check and Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Deckbuilder says what is still missing in a deck (pictures, icons, text that does not fit), and the Composer saves every card under its own name and shows the whole deck with a report you can click.

**Architecture:** The check is a pure function over the layout, the cards and the picture lists, with a twin for the page; the text part comes from the browser draft while typing and from the Composer's report after a run. File names come from a pattern of columns. The Composer writes its PNGs into ComfyUI's output folder and hands its report to the page in its `ui` result.

**Tech Stack:** Python, Pillow, ES modules, ComfyUI's `executed` result data.

**Spec:** `docs/issues/2026-12-22-card-maker-6-check-and-report.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-check-report`, cut from the milestone branch `feature/card-maker` at `055f292` (plans 01 to 05, 11 and 12 merged).

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- The Composer's new inputs come after the ones it has; its new output `filenames` comes after `report`. Nothing is reordered.
- `save_to` is a folder under ComfyUI's `output`, default `cards/[deck]`; empty means nothing is saved. `file_name` is a pattern of columns, default `[id]_[name]`.
- **A file of the same name is overwritten.** Other files in the folder are left alone. Every path stays inside `output`.
- Where the draft and the report of a run differ for a card, the report counts.
- The three reasons a card can carry, in these words: `no picture`, `icon missing`, `text too long`.
- Texts of the chips and the status line as in the issue and in mock-up 3 (`checkStrip`, `status`).

## Review Focus

1. Cards whose names give no usable file name: empty, only signs (`???`), a Windows device name (`CON`), 300 characters, names in another script (`東京`), two cards with one name. Each gets a file; nothing is overwritten by a sibling; the report names what was changed. Task 1.
2. `save_to` as `../x`, an absolute path, a name with `[deck]` for an unnamed deck, or a folder that cannot be written: refused with a sentence, or `cards/untitled`; a failed write names the file and stops the run. Task 2.
3. A run of one card ("Make this card") into a folder that holds the whole deck: only that card's file is written; the report in the page keeps the other cards' lines. Tasks 2 and 3.
4. The report of a run arriving for a deck that was edited meanwhile (a card removed, a text changed): a card's line from the run is used only while that card's stamp is the same; otherwise the draft speaks. Task 3.
5. A deck where every card needs a look, and one with none: the chips, the filter and "Show all cards" still make sense; a filter that leaves no card says so. Task 3.

## Brought in line with plans 01 to 12

Added on 2026-12-23, before the build, after plans 01 to 05, 11 and 12 were merged into `feature/card-maker`. The code was read again and the rules below were run as a prototype (`names6.py` and `names6.mjs`; Python and JavaScript gave the same on 30,000 random names, folders and cards). **Where this section and the tasks below differ, this section counts.** Every point is decided.

### What is there already

- `slug` is public in both languages since plan 05, with shared cases. All cases of `test_slug` in Task 1 hold. Nothing to build; keep the test.
- The Composer has `edge` since plan 03. Its inputs are now `starter, layout, deck, art, frame, dpi, corners, edge, make, card_number`; the two new ones come after `card_number`.
- Both drawings give every card its warnings as `{field, kind, message}`, with the same messages. The kinds are `picture`, `icon`, `text` and `font`. In the page, `drawCard(root, layout, card, width, pictures, { quick })` decides about pictures and icons from the deck's lists at once, without loading a picture, and measures text with a canvas, so its root need not be in the document.
- The Deckbuilder hears about a run in `takeRun` (the `executed` event of the api, and `onExecuted` inside a subgraph). `composersBehind(node)` finds the Composers behind a Deckbuilder; `sourceOf(node, inputName)` goes one wire back, through reroutes.

### Decisions

**1. The check is made of the warnings of the drawing, not of a second reading of the deck.** Reason: the drawing knows cases a second reading would get wrong: a sample picture of the pack stands in for a missing folder, a hidden field needs no picture, a copy can be missing in ComfyUI's input folder, a wired picture replaces a column. Two readings would give two truths. This replaces `check_deck`, `check_status` and `REASONS` of Task 1, with their Python tests.

- The functions are for the page alone, in `web/js/card_core.js`, with checks in `tests/js/card_core.check.mjs`. Python needs none: it has the run.
  - `cardReasons(warnings) -> [word, ...]`: one word per kind, each once, in this order: `picture` gives `no picture`, `icon` gives `icon missing`, `text` gives `text too long`; a warning of another kind gives its own message, cut at 80 characters.
  - `checkCounts(reasonsOfCards) -> { cards, ready, pictures, icons, text, other }`: how many cards have each of the three words, and how many have another reason.
  - `checkStatus(counts, secondsPerCard = 2) -> text`: the sentences of `test_the_status_sentence` in Task 1, with the cases moved to the JavaScript check. From 60 seconds on in whole minutes.
- **A placing that cannot be read gets the kind `place`** in both drawings (`nodes/card_draw.py`, `draw_picture`; `web/js/card_draw.js`, the same place). Reason: it had the kind `picture`, and the chip would say "without a picture" of a card that has one.
- **A card is ready when its drawing has no warning.** The chips: Layout; Pictures (cards with `no picture`); Icons; Text; and, only when there are such cards, "<n> cards with another warning" for cards whose reasons are none of the three words. Reason: without that chip a card could be marked yellow and no chip would find it.
- The Pictures chip is left out when the layout has no picture field; the Icons chip when `pictureSources` has no `"icons"`.

**2. The reasons come from the draft, in slices.** For every card the page draws the card into an element that is not in the document, with the draft's width, and keeps its warnings. One card takes about as long as the draft; 5,000 cards must not freeze the page.

- A pass over all cards runs in slices of at most 8 ms, one slice per `setTimeout(0)`, after the fonts of the layout are loaded. It starts when a deck is opened and 300 ms after the last change of the layout or of the picture lists, and a new start ends the one that runs. While it runs the Text chip reads `checking … 120 of 5000` and the status line does not count yet.
- After a change of a card, only that card is drawn again, 150 ms after the last change.
- Measure a pass with 200 and with 2,000 cards and report the times.

**3. After a run the run's warnings count, for every kind.** `node._cardTakeReport(report)` keeps, per place in the deck, the stamp and the warnings of the run. A card whose stamp is still the same has the run's warnings in place of the draft's. When every card is covered, the Text chip ends in `, checked by the last run`. A run of one card replaces only that card's entry. Reason for every kind, not text alone: with a picture wired into the Composer, the run has a picture where the draft has none.

**4. A card's stamp** tells whether it was changed since the run. `card_stamp(card)` in `nodes/card_core.py` and `cardStamp(card)` in `web/js/card_core.js`, with shared cases in `tests/card_cases.json`: FNV-1a, 32 bits, eight hex digits, over the columns in the order of their names as UTF-16 units (a browser keeps a column named "2" in front of "name", wherever the file has it); of each name and each value first its length, then its units; of each number three bytes, the lowest first. The code is below. This replaces `text` in the report: the values of 5,000 cards would be megabytes on every run.

**5. File names: Python alone.** `clean_name`, `card_file_names`, `folder_name` in `nodes/card_core.py`, no twin. Reason: the page shows a file name only from the report of a run. The rules, all in the code below:

- The pattern is `[id]_[name]` when it is empty or blank. `file_name` and `save_to` can have at most 300 characters.
- A `[column]` becomes `slug` of the card's value. The rest of the pattern stays as typed.
- `< > : " / \ | ? *`, everything below U+0020 and U+007F become `-`. A run of dots becomes one dot (ComfyUI shows no file whose name has `..` in it). A run of `_`, `-` and blanks shrinks to its first. `_`, `-`, blank and dot go from both ends (Windows drops a dot or a blank at the end; a dot in front hides a file elsewhere).
- At most 120 characters, counted as Python counts them; the cut does not end in one of those four.
- A name whose part in front of its first dot is `con`, `prn`, `aux`, `nul`, `com0` to `com9` or `lpt0` to `lpt9`, in any case, gets `_` behind that part.
- An empty name is `card-<number with three digits>`.
- Two names are the same without regard to case. The later card gets `-2`, `-3` and so on, until the name is free; the number counts toward the 120. A note says so for the first 20 such cards, one more note counts the rest.
- The names are made for all cards of the deck, so a card keeps its name when one card is made.
- A folder: `[deck]` is `slug` of the deck's name, or `untitled`. Backslashes are slashes; a slash at the end goes; each part is cleaned as a name. Refused with a sentence: more than 200 characters, a part of more than 120, a slash in front, a drive letter, a part that is empty, `.` or `..` or that is empty after the cleaning.
- In `nodes/card_nodes.py` the joined path is checked once more against ComfyUI's output folder with `os.path.commonpath`, as `safe_subpath` does it for the input folder.

**6. The Composer.**

- Inputs `save_to` (STRING, default `cards/[deck]`) and `file_name` (STRING, default `[id]_[name]`) after `card_number`. Output `filenames` after `report`: the names of the made cards, one per line, also when nothing is saved.
- A card is saved as PNG with `compress_level=4`: RGB for square corners, RGBA for round ones. **Nothing but the picture is in the file**, no workflow. Reason: a card goes to a print shop or to other people.
- With `edge` set to `with bleed` the suffix is `_bleed`.
- A write that fails (no room, no right, a folder of that name) stops the run with a sentence that names the file.
- `report` gets, after the lines of the cards, the notes and the line `Saved <n> cards to output/<folder>`.
- The `ui` result keeps `images` and gets `itl_card_report`, a list with one JSON text:
  ```json
  {"folder": "cards/latent-realms", "saved": 3, "seconds": 1.4, "notes": [],
   "cards": [{"index": 0, "label": "Cinderwing Drake", "file": "001_cinderwing-drake.png", "stamp": "a0e9d0e2",
              "warnings": [{"kind": "text", "message": "\"rules\" is too long for its box"}]}]}
  ```
  `index` is the place in the deck. A label is cut at 200 characters, a message at 300, the warnings of a card at 20. `seconds` is the time the cards of this run took; the page uses it for "about ..." in the status line once it has one, in place of 2 s a card.
- The description of the node says that a file of the same name is overwritten.
- **Known and left:** a run in which nothing has changed is not made by ComfyUI again, so files that were deleted in the folder do not come back by it. The README says so.

**7. The Composer's page: ComfyUI's own preview stays, and the report comes under it.** The owner was asked twice which of the two it should be and did not answer; this is the option that was recommended. Reason: a view of our own beside the stock preview would show every card twice, and leaving the stock preview out takes the cards out of ComfyUI's queue and history. This replaces Task 4: no switch "One card | All cards", no draft in the Composer.

- A part under the widgets, in `web/js/card_composer.js`: after a run, one line per made card in the order of the deck, green with a tick and the file name, yellow with the reasons; then the notes; then `Saved 60 cards to output/cards/latent-realms`. Before the first run it says `Run to make the cards.`
- A click on a line chooses that card in the Deckbuilder that is wired into `deck` (through reroutes) and brings it into sight there. Export what is needed from `web/js/card_deckbuilder.js`.
- At most 300 lines are built; a line "Show all <n>" builds the rest.
- The list has its own height with a scroll bar and follows the wheel rule of the shared file.
- The Composer's page hears of a run as the Deckbuilder does (`executed` of the api, and `onExecuted`), reads `itl_card_report`, and hands it to that Deckbuilder (`_cardTakeReport`).

**8. The filter of the chips** is one more condition in what `drawList` takes as found, beside the search. With a filter that leaves no card the list says `No card has this warning. Show all cards.`

### The code of the names and the stamp

```python
DEFAULT_FILE_NAME = "[id]_[name]"
MOST_PATTERN = 300              # characters of file_name and of save_to
MOST_FILE_NAME = 120            # characters of a file name without ".png" and the suffix
MOST_SAVE_TO = 200
MOST_NAME_NOTES = 20            # about names that occur twice; the rest is counted
_NO_NAME = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]')             # what a file name cannot hold on Windows
_DOTS = re.compile(r"\.{2,}")                                   # ComfyUI shows no file whose name has ".." in it
_GAPS = re.compile(r"([_\- ])[_\- ]+")                          # a run of separators shrinks to its first
_NAME_ENDS = "_- ."                                             # go from both ends of a name
_DEVICE = re.compile(r"(con|prn|aux|nul|com[0-9]|lpt[0-9])", re.I | re.A)


def clean_name(text):
    name = _GAPS.sub(r"\1", _DOTS.sub(".", _NO_NAME.sub("-", text))).strip(_NAME_ENDS)[:MOST_FILE_NAME].strip(_NAME_ENDS)
    first, dot, rest = name.partition(".")
    return f"{first}_{dot}{rest}" if _DEVICE.fullmatch(first) else name


def card_file_names(pattern, cards, suffix=""):
    pattern = pattern if (pattern or "").strip(" \t") else DEFAULT_FILE_NAME
    if len(pattern) > MOST_PATTERN:
        raise ValueError(f"file_name can have at most {MOST_PATTERN} characters.")
    names, taken, notes, twice = [], {}, [], 0
    for i, card in enumerate(cards):
        name = clean_name(_COLUMN.sub(lambda m: slug(card.get(m.group(1))), pattern)) or f"card-{i + 1:03}"
        free, count = name, 1
        while free.lower() in taken:
            count += 1
            end = f"-{count}"
            free = name[:MOST_FILE_NAME - len(end)].rstrip(_NAME_ENDS) + end
        if count > 1:
            twice += 1
            if twice <= MOST_NAME_NOTES:
                notes.append(f"Card {i + 1} has the same file name as card {taken[name.lower()] + 1}; it is saved as {free}{suffix}.png.")
        taken[free.lower()] = i
        names.append(f"{free}{suffix}.png")
    if twice > MOST_NAME_NOTES:
        notes.append(f"{twice - MOST_NAME_NOTES} more cards have a file name that another card has; each got a number at its end.")
    return names, notes


def folder_name(pattern, deck_name):
    pattern = (pattern or "").strip(" \t")
    if len(pattern) > MOST_PATTERN:
        raise ValueError(f"save_to can have at most {MOST_PATTERN} characters.")
    text = pattern.replace("[deck]", slug(deck_name) or "untitled").replace("\\", "/")
    parts = [part.strip(" ") for part in text.rstrip("/").split("/")] if text else []
    cleaned = [clean_name(part) for part in parts]
    if len(text) > MOST_SAVE_TO or any(len(part) > MOST_FILE_NAME for part in parts):
        raise ValueError(f"save_to can have at most {MOST_SAVE_TO} characters, and each folder in it at most {MOST_FILE_NAME}.")
    if text.startswith("/") or re.match(r"[A-Za-z]:", text) or any(part in ("", ".", "..") for part in parts) or "" in cleaned:
        raise ValueError(f"The folder must lie inside ComfyUI's output folder: {text[:60]}")
    return "/".join(cleaned)


def card_stamp(card):
    units_of = lambda text: [int.from_bytes(text.encode("utf-16-le", "surrogatepass")[i:i + 2], "little") for i in range(0, 2 * len(text.encode("utf-16-le", "surrogatepass")) // 2, 2)]
    h = 0x811C9DC5
    for key in sorted(card, key=units_of):
        for text in (key, _as_text(card[key])):
            units = units_of(text)
            for unit in (len(units), *units):
                for byte in (unit & 0xFF, unit >> 8 & 0xFF, unit >> 16):
                    h = ((h ^ byte) * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"
```

In JavaScript the stamp sorts with `Object.keys(card).sort()`, takes a value with `cellText`, multiplies with `Math.imul` and keeps the number unsigned with `>>> 0`. `card_stamp({})` is `811c9dc5`; `{"id": "001", "name": "Cinderwing Drake"}` gives `a0e9d0e2`; `{"n": "🐉"}` gives `73482952`.

### Cases for the tests

Names, with one card `{"id": "7", "name": "Ab"}` and the pattern on the left:

| Pattern | Name |
|---|---|
| `a/b\c:d*e?f"g<h>i\|j` | `a-b-c-d-e-f-g-h-i-j.png` |
| `x..y...z` | `x.y.z.png` |
| `..[id]..` | `7.png` |
| `.hidden` | `hidden.png` |
| `CON` | `CON_.png` |
| `con.x` | `con_.x.png` |
| `Com1` | `Com1_.png` |
| `com10` | `com10.png` |
| `nul.` | `nul_.png` |
| `__a  -_b__` | `a b.png` |
| `[id] [name]` | `7 ab.png` |
| `Card [ID]` | `Card.png` |
| three blanks | `7_ab.png` |
| `[` | `[.png` |

- `[n]` with the values `a`, `a`, `a-2`, `A`: `a.png`, `a-2.png`, `a-2-2.png`, `a-3.png`.
- `[n]` with twelve cards of 200 times `y`: twelve names of 124 characters, all different, the last ends in `-12.png`.
- `same` with fifty cards: fifty names, 21 notes, the last begins `29 more cards`.
- `[n]` with the values 12, none, true and 1.5: `12.png`, `card-002.png`, `true.png`, `1-5.png`.
- The cases of `test_file_names_from_a_pattern` in Task 1 hold as written.

Folders: `cards/[deck]` with "Latent Realms" gives `cards/latent-realms`, with an empty name `cards/untitled`; an empty or blank pattern gives an empty text; `my cards\set 1/` gives `my cards/set 1`; `a/ b /c` gives `a/b/c`; `cards/[deck]/[deck]` with `A/B` gives `cards/a-b/a-b`; `con/x:y` gives `con_/x-y`. Refused: `../x`, `cards/../../x`, `C:/x`, `c:x`, `/x`, `\\server\share`, `cards/[deck]/..`, `a//b`, `a/./b`, `a/.../b`, `a/ /b`, `/`, 201 times `x`, 121 times `x`.

### What changes in the tasks

- **Task 1** builds: `clean_name`, `card_file_names`, `folder_name`, `card_stamp` in Python; `cardStamp`, `cardReasons`, `checkCounts`, `checkStatus` in JavaScript; the kind `place` in both drawings. Its Python tests of the check and of the status sentence go; their cases move to the JavaScript check, written for the functions above.
- **Task 2** as written, with decision 6 (`stamp` and `seconds` in place of `text`).
- **Task 3** as written, with decisions 1 to 3 and 8.
- **Task 4** is decision 7.
- **Task 5**: the check in the browser is without a window (shared file, "How to check on screen", point 7), in both node designs. Steps 3 and 5 of the issue are checked against ComfyUI's own preview and the report list.

### Out of scope, on top of the issue

A view of the deck of our own in the Composer (the switch "One card | All cards", the draft before a run). File names in the page before a run. Files that come back when they were deleted and nothing else changed.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py` | File names, the folder, a card's stamp (modify) |
| `web/js/card_core.js` | A card's stamp, the reasons, the counts, the status sentence (modify) |
| `nodes/card_draw.py`, `web/js/card_draw.js` | The kind `place` for a placing that cannot be read (modify) |
| `nodes/card_nodes.py` | The Composer saves, gives `filenames`, hands its report to the page (modify) |
| `web/js/card_deckbuilder.js` | The check line, marks, the filter, the status line (modify) |
| `web/js/card_composer.js` | The report list under ComfyUI's own preview (modify) |
| `tests/*` | Tests (modify) |
| `README.md` | The check line; saving (modify) |

---

### Task 1: File names, the check, the status sentence

**Files:**
- Modify: `nodes/card_core.py`, `web/js/card_core.js`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces (Python; twins in camelCase):
  - `slug(text) -> str`
  - `card_file_names(pattern, cards, suffix="") -> tuple[list[str], list[str]]` (names with `.png`, and notes)
  - `folder_name(pattern, deck_name) -> str`
  - `check_deck(layout, cards, files, text_warnings=None) -> dict` with `files = {"<column>" | "icons": [entry]}`; result `{"fields": int, "pictures": int | None, "icons": int | None, "text": int | None, "cards": [[reason, ...]]}`
  - `check_status(result) -> str`
  - `REASONS = ("no picture", "icon missing", "text too long")`

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_core.py`)

```python
def test_slug():
    assert C.slug("Cinderwing Drake") == "cinderwing-drake"
    assert C.slug("  Ümlaut & Co. ") == "umlaut-co" and C.slug("Straße_9") == "strasse-9"
    assert C.slug("東京 Tower") == "東京-tower" and C.slug("???") == "" and C.slug(None) == ""


def test_file_names_from_a_pattern():
    cards = [{"id": "001", "name": "Cinderwing Drake"}, {"id": "002", "name": ""}, {"id": "", "name": "???"},
             {"id": "001", "name": "Cinderwing Drake"}, {"id": "", "name": "CON"}, {"id": "9", "name": "x" * 300}]
    names, notes = C.card_file_names("[id]_[name]", cards)
    assert names[:5] == ["001_cinderwing-drake.png", "002.png", "card-003.png", "001_cinderwing-drake-2.png", "con_.png"]
    assert len(names[5]) == 124 and names[5].startswith("9_xxx") and names[5].endswith(".png")
    assert notes == ["Card 4 has the same file name as card 1; it is saved as 001_cinderwing-drake-2.png."]
    assert C.card_file_names("[id]_[name]", cards[:1], "_bleed")[0] == ["001_cinderwing-drake_bleed.png"]
    assert C.card_file_names("", cards[:2])[0] == ["001_cinderwing-drake.png", "002.png"]          # an empty pattern is the default
    assert C.card_file_names("card [nothing]", cards[:1])[0] == ["card.png"]
    assert C.card_file_names("[name]", [{"name": "東京"}])[0] == ["東京.png"]


def test_the_folder_cards_are_saved_to():
    assert C.folder_name("cards/[deck]", "Latent Realms") == "cards/latent-realms"
    assert C.folder_name("cards/[deck]", "") == "cards/untitled" and C.folder_name("", "x") == ""
    assert C.folder_name("my cards\\set 1/", "x") == "my cards/set 1"
    for bad in ("../x", "cards/../../x", "C:/x", "/x", "cards/[deck]/.."):
        with pytest.raises(ValueError, match="output folder"):
            C.folder_name(bad, "d")


def test_the_deck_check():
    lay = _layout("creature-duel")
    files = {"art": [F("cinderwing-drake.jpg")], "frame": [F("frame-ember.jpg")], "icons": [F("ember.png")]}
    cards = [{"art": "cinderwing-drake", "frame": "frame-ember", "cost": "{3}{ember}", "rules": "ok {ember}"},
             {"art": "", "frame": "frame-ember", "cost": "{nothing}", "rules": ""},
             {"art": "lost", "frame": "", "cost": "", "rules": "{X} {2}"}]
    r = C.check_deck(lay, cards, files, [[], [], [{"field": "rules", "kind": "text", "message": "x"}]])
    assert (r["fields"], r["pictures"], r["icons"], r["text"]) == (8, 2, 1, 1)
    assert r["cards"] == [[], ["no picture", "icon missing"], ["no picture", "text too long"]]
    assert C.check_deck(lay, cards, files)["text"] is None                              # no text warnings given: not judged here
    quiz = C.check_deck(_layout("party-quiz"), [{"question": "plain"}], {})
    assert quiz["pictures"] is None and quiz["icons"] is None and quiz["cards"] == [[]]
    assert C.check_deck({**lay, "fields": []}, [], files)["fields"] == 0


def test_the_status_sentence():
    assert C.check_status({"cards": [[], ["no picture"], ["no picture", "text too long"]]}) == \
        "3 cards, 1 ready, 2 need a look. One run makes them all, about 6 s."
    assert C.check_status({"cards": [[]] * 60}) == "60 cards, 60 ready. One run makes them all, about 2 minutes."
    assert C.check_status({"cards": [[]]}) == "1 card, 1 ready. One run makes it, about 2 s."
    assert C.check_status({"cards": []}) == "No cards yet."
```

`F` is the helper of plan 05's tests. The JavaScript check gets the same cases.

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, `card_file_names` is not defined (and `slug`, if plan 05 kept it private, is not public yet).

- [ ] **Step 3: Write the functions in both files**

- **`slug`:** lower case; accents taken off (Unicode form NFKD, combining marks dropped); `ß` becomes `ss`; every run of characters that are not letters or digits of any script becomes `-`; outer `-` dropped. Plan 05 made a private one for matching by name: make that the public one, with these rules.
- **`card_file_names`:** every `[column]` of the pattern becomes `slug` of the card's value; everything else in the pattern stays, but characters a file name cannot hold become `-`; separators (`_`, `-`, space) at the start and end go, and a run of them shrinks to its first; an empty result is `card-<number, three digits>`; a Windows device name gets `_` at its end; the name without `.png` is at most 120 characters; a name that an earlier card has gets `-2`, `-3`, with a note in the words of the test; `suffix` goes before `.png` and does not count toward the 120.
- **`folder_name`:** `[deck]` becomes `slug` of the deck's name, `untitled` when that is empty; backslashes become slashes; outer slashes go; a part `..`, a drive letter or a leading slash raises `The folder must lie inside ComfyUI's output folder: <text>`.
- **`check_deck`:** `fields` is the number of fields. `pictures` is `None` when the layout has no picture column, else the number of cards with the reason `no picture`: a picture column whose field is not `fit: fill` is empty, or any picture column names a file that `find_picture` does not find in its list. `icons` is `None` when `picture_sources` has no `"icons"`, else the number of cards with an `{name}` that is no number, not `X`, and not in `files["icons"]`. `text` is `None` without `text_warnings`, else the number of cards with a warning of the kind `text`. `cards` holds each card's reasons in the order of `REASONS`.
- **`check_status`:** the sentences of the test; two seconds a card; from 60 seconds on in whole minutes, rounded.

- [ ] **Step 4: Run the tests**

Expected: all passed in both languages.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_core.py web/js/card_core.js tests/test_card_core.py tests/js/card_core.check.mjs
git commit -m "feat(cards): file names for cards, the deck check and its status sentence"
```

---

### Task 2: The Composer saves, and tells the page what it made

**Files:**
- Modify: `nodes/card_nodes.py`
- Test: `tests/test_card_nodes.py`

**Interfaces:**
- Consumes: `card_file_names`, `folder_name`, `select_cards`.
- Produces: inputs `save_to` (STRING, default `cards/[deck]`) and `file_name` (STRING, default `[id]_[name]`) after `card_number`; output `filenames` (STRING, one name per line) after `report`; and in the `ui` result `{"itl_card_report": [<JSON text>]}` with
  ```json
  {"folder": "cards/latent-realms", "saved": 3, "notes": [],
   "cards": [{"index": 0, "label": "Cinderwing Drake", "file": "001_cinderwing-drake.png", "text": "<the card's values joined>", "warnings": []}]}
  ```
  `index` is the card's place in the deck; `text` lets the page see whether the card changed since (Review Focus 4).

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_nodes.py`)

```python
@pytest.fixture
def out_dir(tmp_path, monkeypatch):
    import folder_paths
    monkeypatch.setattr(folder_paths, "get_output_directory", lambda: str(tmp_path))
    return tmp_path


def deck3():
    return json.dumps({"format": "itl-card-deck", "version": 1, "name": "Pub Quiz", "layout": "party-quiz", "cards": [
        {"id": "014", "category": "Nature", "question": "Cow?", "answer": "yes"},
        {"id": "027", "category": "Science", "question": "Legs?", "answer": "eight"},
        {"id": "027", "category": "History", "question": "Paper?", "answer": "papyrus"}]})


def test_cards_are_saved_under_their_names(out_dir):
    from nodes.card_nodes import ITLCardComposer
    out = ITLCardComposer.execute(starter="party-quiz", deck=deck3(), dpi="150", corners="square", make="all cards",
                                  card_number=1, save_to="cards/[deck]", file_name="[id]")
    cards, mask, report, filenames = out.result
    assert filenames.splitlines() == ["014.png", "027.png", "027-2.png"]
    folder = out_dir / "cards" / "pub-quiz"
    assert sorted(p.name for p in folder.iterdir()) == ["014.png", "027-2.png", "027.png"]
    told = json.loads(out.ui["itl_card_report"][0])
    assert (told["folder"], told["saved"]) == ("cards/pub-quiz", 3) and [c["index"] for c in told["cards"]] == [0, 1, 2]
    assert "Card 3 has the same file name as card 2" in told["notes"][0] and "027-2.png" in report


def test_a_second_run_overwrites_and_leaves_strangers_alone(out_dir):
    kw = dict(starter="party-quiz", deck=deck3(), dpi="150", save_to="cards/[deck]", file_name="[id]")
    run(**kw)
    folder = out_dir / "cards" / "pub-quiz"
    (folder / "mine.txt").write_text("keep", encoding="utf-8")
    first = (folder / "014.png").stat().st_mtime_ns
    run(**kw, make="only the chosen card", card_number=2)
    assert (folder / "014.png").stat().st_mtime_ns == first            # one card was made: the others are untouched
    assert (folder / "mine.txt").read_text(encoding="utf-8") == "keep"
    assert len(list(folder.glob("*.png"))) == 3


def test_round_corners_bleed_and_no_saving(out_dir):
    from PIL import Image as PILImage
    run(starter="party-quiz", deck=deck3(), dpi="150", corners="round, see-through", save_to="a", file_name="[id]")
    assert PILImage.open(out_dir / "a" / "014.png").mode == "RGBA"
    run(starter="party-quiz", deck=deck3(), dpi="150", save_to="", file_name="[id]")
    assert not (out_dir / "cards").exists()
    with pytest.raises(ValueError, match="output folder"):
        run(starter="party-quiz", deck=deck3(), save_to="../x")
```

`run` of plan 01 gets the defaults `save_to=""` and `file_name="[id]_[name]"`, and returns the first three results as before, so the older tests keep passing and write nothing. If plan 03 is merged, add a test that `edge="with bleed"` saves `014_bleed.png`.

- [ ] **Step 2: Run them to see them fail**

Run the runner script.
Expected: FAIL, the Composer knows no `save_to`.

- [ ] **Step 3: Write it**

- The folder is `folder_name(save_to, deck["name"])` under `folder_paths.get_output_directory()`, made when missing. The names come from `card_file_names(file_name, <all cards of the deck>, "_bleed" for cards with bleed)`, so a card keeps its name whether the run makes all cards or one; only the made cards are written.
- A card is saved as PNG with `compress_level=4`: RGB for square corners, RGBA with see-through corners for `round, see-through`. A write that fails stops the run with a sentence that names the file.
- `report` gets, after the lines of the cards, the notes of `card_file_names` and the line `Saved <n> cards to output/<folder>`. `filenames` is the made cards' names, one per line.
- The `ui` result keeps `images` and gets `itl_card_report` as above. The description of the node says that files of the same name are overwritten.

- [ ] **Step 4: Run the tests**

Run the runner script and `python -m pytest -q`.
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_nodes.py tests/test_card_nodes.py
git commit -m "feat(cards): the Composer saves cards under their own names"
```

---

### Task 3: The check line in the Deckbuilder

**Files:**
- Modify: `web/js/card_deckbuilder.js`

**Interfaces:**
- Consumes: `checkDeck`, `checkStatus`, `REASONS`; `drawCard` (for the draft's text warnings); the pictures part of plan 05; `composersBehind`.
- Produces: `node._cardTakeReport(report)`: called by the Composer's page code with the parsed `itl_card_report`.

- [ ] **Step 1: Build it** (port `checkStrip`, `badges`, `status` of mock-up 3)

- **The chips** under the Pictures part: "Layout: <file name>, <n> fields" (a warning when there are no fields or no layout is wired); "every card has its pictures" or "<n> cards without a picture"; "all icons found" or "<n> cards with an unknown icon"; "all texts fit" or "<n> cards with text that does not fit". A chip is left out when its number is `None`.
- A yellow chip is a button: a click shows only those cards; a second click, or the chip "Show all cards", shows all. A filter that leaves no card shows "No card matches."
- **Each card** carries a mark at the start of its line: a green tick, or a yellow sign with its reasons in words; in table view the sign alone, with the reasons on hover.
- **The text part while typing** comes from the draft: for each card, `drawCard` into an element off screen at 300 px width, its warnings of the kind `text`. This runs 150 ms after the last change, for the changed card only; for all cards when the layout changes.
- **After a run:** `_cardTakeReport` keeps, per card index, the run's warnings and the card's `text`. For a card whose values still give that `text`, the run's word replaces the draft's; the Text chip then ends in ", checked by the last run" when every card is covered by the run.
- **The line under the list** is `checkStatus`.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_deckbuilder.js
git commit -m "feat(cards): the Deckbuilder says what is still missing"
```

---

### Task 4: The Composer's view: one card, all cards, the report

**Files:**
- Modify: `web/js/card_composer.js`

**Interfaces:**
- Consumes: `drawCard`, `deckPictures`; the node's `executed` message (`message.itl_card_report`, `message.images`); `upstreamLayout`-style lookup of the Layout and Deckbuilder wired into the Composer.

- [ ] **Step 1: Build it** (port `composer` and `report` of mock-up 3)

- The stock preview of the node is replaced by a part of our own under the widgets: the switch **One card | All cards**, the card or the cards, and the report as a list.
- **Before a run** the cards are the draft (from the wired Layout and Deckbuilder) and the part says "draft". **After a run** they are the made pictures (`message.images` through `/view`), for the cards that run made.
- **One card:** the chosen card large, two arrows, "Card 2 of 60". **All cards:** every card about 100 px wide, a yellow sign on those the report names; a click chooses the card and switches to One card.
- **The report:** a green line per finished card with its file name, a yellow line with the reason for one that needs a look; then the notes; then "Saved 60 cards to output/cards/latent-realms". A click on a card's line chooses it here and in the Deckbuilder (`_cardChosen` and its redraw).
- On `executed`, parse `itl_card_report` and hand it to every Deckbuilder wired into this Composer (`_cardTakeReport`). The report of a run that made one card replaces only that card's line (Review Focus 3).
- With no Layout or Deckbuilder wired (a starter, or text from another node), there is no draft; the part shows the made cards and the report text.

- [ ] **Step 2: Commit**

```bash
git add web/js/card_composer.js
git commit -m "feat(cards): the Composer shows one card or all cards, with a report"
```

---

### Task 5: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "ITL Card Deckbuilder": the check line. In "ITL Card Composer": saving, the name pattern, that files of the same name are overwritten, the output `filenames`.

- [ ] **Step 2: Check on screen (BenQ)**

The six steps of "Check in the browser" of the issue. For the Review Focus: a card named `CON` and one named `???`; `save_to` as `../x`; "Make this card" into a folder that holds the whole deck, with a look at the files' dates; a card edited between the run and the look at the chips.

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md
git commit -m "docs(cards): the deck check and saving cards in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-check-report
gh pr create --base feature/card-maker --title "Card Maker: deck check, report, and cards saved under their names" --body-file <a file with the report>
```
