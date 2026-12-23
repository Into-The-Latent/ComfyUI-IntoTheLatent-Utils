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

---

### Task 6: Fixes from the review

Added on 2026-12-23, after Tasks 1 to 5 were built and reviewed (pull request 39, head `c61278f`). The review found no way to write outside ComfyUI's output folder, to overwrite the card of a sibling, or to bring HTML into the page; Python's stamp and JavaScript's agree on 4,000 hostile decks; names for 5,000 cards of one name are all different. It found two ways in which the page says "ready" of cards that are not, a pass that holds the page longer than planned, and seven smaller points. Same branch, same pull request. Every point is decided.

The reviewer's scripts and screenshots are in `...\scratchpad\review06\` (`speed.py` holds its search by halves). Copy what helps; do not run them from there.

**Files:** `nodes/card_core.py`, `nodes/card_draw.py`, `nodes/card_nodes.py`, `web/js/card_core.js`, `web/js/card_draw.js`, `web/js/card_deckbuilder.js`, `web/js/card_composer.js`, `tests/*`, `README.md`.

#### Part A: the run's word counts only for the layout and the pictures the run had (must be fixed before the merge)

Reason: the page kept a look of the layout from the moment a run started. A run is made with the layout from the moment it was queued, so with another job in the queue and a rules box made smaller meanwhile the page said "40 cards, 40 ready, checked by the last run" of 40 cards that do not fit. And a Composer with a starter of its own gave its word on the cards of a Deckbuilder that shows another layout. Decision 3 of "Brought in line" covered the card and not what it is drawn with.

- [ ] **A1: Two stamps more in the report,** made by Python of what the run really read:
  - `"layout"`: `card_stamp({"layout": text})`, where `text` is the layout text as it came in through the wire, unchanged, or the text of the starter's file. `{"a": 1}` as text gives `dc21445b`, an empty text `779235a9`.
  - `"pictures"`: `pictures_stamp(deck["pictures"])`, new in `nodes/card_core.py` with the twin `picturesStamp` in `web/js/card_core.js` and shared cases: `card_stamp` of a card that has, for every column of the lists, the text made of the subfolder and then one line per file, `<name> <size> <modified>`, joined with line breaks. For `{"art": {"folder": "Art", "subfolder": "itl_cards/d/art-1a2b", "files": [{"name": "a.png", "size": 10, "modified": 5}, {"name": "b.jpg", "size": 7, "modified": 0}]}, "icons": {"folder": "i", "subfolder": "itl_cards/d/icons-9z", "files": []}}` that card is `{"art": "itl_cards/d/art-1a2b\na.png 10 5\nb.jpg 7 0", "icons": "itl_cards/d/icons-9z"}` and the stamp `cb904579`; with no lists it is `811c9dc5`.
- [ ] **A2: The Deckbuilder keeps the run's warnings by the card's stamp,** not by its place, with the two stamps of the report. The run's word counts for a card when the card's stamp is among them, the report's `layout` is the stamp of the text of the Layout node wired into the Deckbuilder (the value of its `layout_json`, which the Layout node hands on unchanged), and the report's `pictures` is the stamp of the deck's lists as they are now. The listener for `execution_start` and the kept look go.
  - A Composer with a starter of its own, or with another layout, so gives no word on the cards: the stamps differ. Its own list still shows its report.
  - Removing, adding or moving other cards changes nothing for a card.
  - The Text chip says ", checked by the last run" only when every card is covered in this way.
- [ ] **A3: README:** the run's word counts while the card, the layout and the picture folders are as the run had them.

#### Part B: the pass is faster, and rests while someone types (must be fixed before the merge)

Reason: measured by the reviewer: one card takes 18 to 54 ms, a card with very long rules 400 to 500 ms, and a typed key needed 105 ms to show during a pass over 2,000 cards (21 to 33 ms without one), up to 783 ms with long rules. `fitBlock` in `web/js/card_draw.js` tries every size from the top in steps of 0.25 px and makes the browser lay out the page at each: about 2.5 s of 3.0 s of drawing 200 cards. A text that fits at no size is not kept in `sizes` and is searched again every time.

- [ ] **B1: `fitBlock` searches by halves** between the smallest and the largest size, in the same steps. It must give the same size as the search from the top for every text: compare, before and after, the size, the warnings and the place of every block for all cards of the five sample decks and for 200 made-up cards of which 30 have rules of 2,000 characters and more. One difference: stop and report.
- [ ] **B2: A text that fits at no size is kept in `sizes` too,** so it is searched once.
- [ ] **B3: The pass rests while someone types:** no slice starts within 400 ms after a key went down in a text field of the node.
- [ ] **B4: A slice ends after the card with which it has passed 8 ms.** That replaces "at most 8 ms" of decision 2: a card cannot be stopped half way.
- [ ] **B5: Measure and report,** before this task and after it, for 200 cards, 2,000 cards, and 200 cards of which 30 have very long rules: the time of the whole pass, the longest stretch the page is held, and the time from a key to its letter on screen while a pass runs.

#### Part C: the Composer's list after a run of one card

Reason: with `save_to` as `cards`, deck A run and then "Make this card" in deck B, the list showed one line of B among three of A, because the lines of before were kept by folder and number of cards alone. And a click on the line of a removed card chose the card that now stands at its place.

- [ ] **C1: A report of fewer cards than the deck has gains `"stamps"` and `"files"`:** the stamp and the file name of every card of the deck, in order. (The names are made for all cards anyway.)
- [ ] **C2: `linesAfter`:** the lines of the made cards come from the report. For every other place of the deck, the line of before is kept only when it was saved to the same folder, its stamp is `stamps` at that place and its file name is `files` at that place; it stands at that place. All other lines of before go. A report of all cards replaces the list.
- [ ] **C3: A click on a line** chooses the card at the line's place when it has the line's stamp, else the first card with that stamp. With no such card nothing is chosen and the list says `That card is not in the deck any more.` No falling back to the place.

#### Part D: smaller points

- [ ] **D1: `.png` at the end of `file_name` is taken off,** once, in any case; the tooltip says `Without .png: it is added.` `[id].png` is the pattern `[id]`; `.png` alone is the default; `a.png.png` is `a.png`; `a.pngx` stays. Reason: `[id].png` gave `001.png.png`.
- [ ] **D2: A name is cut to 200 bytes of UTF-8 as well,** in `clean_name` behind the cut to 120 characters, character by character from the end, without a blank, dot, hyphen or underscore at the new end. And a lone half of an emoji becomes `-` (`\ud800-\udfff` joins the characters a name cannot hold). Reason: most file systems outside Windows hold 255 bytes of a name, and 120 Japanese characters are 360. Cases: 120 times `東` give 66 characters (198 bytes); 120 times `🐉` give 50 (200 bytes); 120 times `é` give 100 (200 bytes); 300 times `x` give 120; `a`, a lone first half of an emoji and `b` give `a-b`. `folder_name` refuses a part of more than 200 bytes as it refuses one of more than 120 characters, and its sentence names both numbers.
- [ ] **D3: Two kinds more for warnings,** in both drawings: `value` for "is not a number from 0 to 100" and "has a row with more than three cells"; `layout` for "lies outside the card" and for the box of a field that is far too big. They had the kind `text`, so a stat with the value `fast` was counted under "text that does not fit" and marked "text too long". Now they stand under "another warning" with their own words.
- [ ] **D4: The seconds a card takes** come from runs of two cards and more. Reason: after "Make this card" the estimate jumped from 4 s to 9 s for 40 cards.
- [ ] **D5: With a filter on, the list is filtered again when the focus leaves a card.** Reason: a card that was put right stayed in the list while the chip already said one card less.
- [ ] **D6: README:** the heading "Bold, italic, icons and costs" stands twice in a row; one goes.

#### Part E: tests that were missing

- [ ] A run that is stopped at its second card has saved the first (the cards are written as they are made).
- [ ] `clean_name`: the cut of blanks and dots after the shortening, and in front of `-2`; `lpt0` and `lpt9`; U+007F; the cases of D2.
- [ ] The report's label of a card without a name is `card <its place>`, also for the third card.
- [ ] The kinds `place`, `value` and `layout` in Python. For the page's drawing there is no test without a browser; check them there (Part F).

#### Part F: close the task

- [ ] **F1: Run everything** (`python -m pytest -q`, the eight `node tests/js/*.check.mjs`, the tests inside ComfyUI), commit and push per part.
- [ ] **F2: Check in the browser,** without a window, in both node designs, one screenshot per point:
  1. 40 cards; start a run, queue a second one, make the rules box too small before the second starts: after it, the chip does not say "checked by the last run" until a run was made with that layout, and the cards that do not fit are yellow.
  2. A Composer with the starter `party-quiz` and no wire in `layout`, behind a Deckbuilder whose layout is `creature-duel`: after a run the Deckbuilder's marks are the draft's.
  3. A card moved to another place and another card removed after a run: the cards that are unchanged keep the run's word.
  4. Deck A run with `save_to` as `cards`, deck B opened, "Make this card": the list shows the one line of B.
  5. A card removed after a run, a click on its line: nothing is chosen, and the sentence shows.
  6. `[id].png` as `file_name`: `001.png`.
  7. A stat with the value `fast`: "another warning", with its own words.
  8. After "Make this card" the estimate of the status line is the one of the last full run.
  9. A filter, the card put right, a click into another card: the list has one card less.
  10. The numbers of B5.
- [ ] **F3: A comment on pull request 39** with what this task changed, the numbers of B5, the test output, and what was left. No new pull request, no merge.

### Task 7: Fixes from the second review

Added on 2026-12-23, after Task 6 was built and reviewed a second time (pull request 39, head `688ea7c`). The review confirmed Task 6: Python's stamps and JavaScript's agree on 12,000 lists, the search by halves gives the same size on 3,720 cards, and the pass rests while someone types. It found two faults that Task 6 brought in (Parts A and B), one that the plan never covered (Part C) and one small old one (Part D). Same branch, same pull request. Every point is decided.

The reviewer's scripts are in `...\scratchpad\review06b\`: `t3.py` and `t3f.py` show the fault of Part A with real clicks, `t4.py` to `t7.py` the others. Copy what helps; do not run them from there.

**Files:** `nodes/card_nodes.py`, `web/js/card_core.js`, `web/js/card_deckbuilder.js`, `web/js/card_composer.js`, `tests/test_card_nodes.py`, `tests/js/card_core.check.mjs`, `README.md`. Nothing else: not `web/js/card_ui.js`, not the drawings.

#### Part A: with a chip on, a card stays while someone works on it

Reason: D5 of Task 6 was built as "when the cursor leaves a text of the card". So a card that was just put right left the list under the click on its own "Place" button, its picture button or its dropdown, and with Tab from its last text to its first button. The panel opened and closed at once, and nothing could be placed or chosen.

- [ ] **A1: `writtenCard()` becomes `workedCard()`:** the card whose block holds `document.activeElement`, whatever that element is: a text, a button, a dropdown. `refilter()` and `findCards()` use it.
- [ ] **A2: `refilter()` does nothing while a panel of the node is open (`this.panel`) or a question is open (`isAsking()`),** as it does nothing while the pointer is pressed. Reason: the focus is in the panel then, not in the card, and a list that moves under an open panel takes the panel's button away.
- [ ] **A3: When a panel closes** (in `openPanel`, in the function that `popover` calls at the close, after `onClose`):
  - if the anchor is a `BUTTON`, is still in the page, and the focus is nowhere (`document.activeElement` is `document.body` or nothing), the anchor gets the focus, with `preventScroll`;
  - then `this.refilterSoon()`.
  - Not for an anchor that is no button. Reason: the panel of the icon helper hangs on a text box and closes when that box is left; taking the focus back there would hold the cursor in the box.
  - A panel that closes because of a click somewhere else gives the focus to its button first; the click then moves it on. That is wanted: the card leaves the list only when the click went outside it.
- [ ] **A4: `placeAll`** calls `this.refilterSoon()` after its question was answered.

What must hold, with real clicks and keys, in both node designs (chip "unknown icon" on, a card put right by typing a good cost):
1. A press on its "Place": the panel opens and stays. Move the picture, press Escape: the card is still in the list and "Place" has the focus. A click into another card: the list has one card less.
2. A press on its picture button: the panel stays, a picture can be chosen, the card has it afterwards and is still in the list.
3. `monster-battle`: a click on its dropdown `element`: it opens and a value can be chosen.
4. Tab from its last text to its first button: the card stays, the button has the focus.
5. The icon helper is open over its cost box; Tab: the helper closes and the focus is in the next box, not pulled back.
6. Tab on from the last button of the card into the next card: the card leaves the list, and the focus is in the next card.
7. "Give it to all" in the placing panel, answered with "Cancel": the placing panel is open again and the card is in the list.

If one of these cannot be reached with A1 to A4 as written, stop and report what happens instead.

#### Part B: after a change of the layout or of a folder, the old chips do not stay while someone types

Reason: the pass rests while someone types (B3 of Task 6), and it told nothing before its first slice. With a rules box made too small and typing that began at once, the page said "40 cards, 40 ready, checked by the last run" for 6 seconds. Before Task 6 it said "checking … 18 of 40" after 0.8 s.

- [ ] **B1: `progress` is `null` while no pass tells how far it is, else the number of cards it has judged, 0 included.** It starts as `null`, not 0.
- [ ] **B2: `recheck()` notes that the look is new** (`this.isLookNew = true`, where it clears `check.drawn`); `judgedAll()` sets it back.
- [ ] **B3: A slice that has to wait for the typing tells at once when the look is new:** in the `wait > 0` branch of `slice()`, when `this.isLookNew` and (`this.counts` or `this.progress !== at`): `this.counts = null`, `this.progress = at`, `this.drawCheck()`, `this.drawFoot()`. Not when the look is the same: then only the card that is typed is in doubt.
- [ ] **B4: `drawCheck()` asks `progress !== null`** wherever it asked whether `progress` is true, and draws the chips of the cards when `seen?.cards` or when a pass tells and there are cards. So a pass that has judged nothing yet shows `checking … 0 of 40` and no other chip of the cards.

What must hold: 40 cards with "all texts fit, checked by the last run"; make the rules box so small that nothing fits and type into a card at once, a key every 200 ms for 6 s. From 1 s after the change to the end of the typing the chips say `checking … 0 of 40` (or a higher number) and the line under the list says `40 cards.`; "40 ready" does not show after the first second. The same with an art folder that is chosen while someone types. And without typing, a deck of 5 cards shows no `checking …` at all after a change of the layout: the pass is over before it would tell.

#### Part C: a picture wired into the Composer

Reason: a picture can come through a wire into `art` or `frame` of the ITL Card Composer. The Deckbuilder did not know. Before a run every card was "no picture" although the run would give it one; after a run it was "ready"; a card that was then edited was "no picture" again; and with the wire taken off after a run the page still said "every card has its pictures, checked by the last run". Decision 3 of "Brought in line" let the run's word count for pictures too, and nothing said that the wire is part of what the run had.

Decided: **a column that a wire into the Composer fills needs no picture in the deck, and the run's word counts only while the wires are as the run had them.** With several Composers behind a deck, only a wire that all of them have counts: the check says what holds in every run.

- [ ] **C1: The report says what was wired:** `"wired"`, the names among `art` and `frame`, in that order, whose input had a picture in that run; `[]` without one. In `_report_for_page`, which gets them from `execute`.
- [ ] **C2: Three things more in `web/js/card_core.js`,** for the page alone, with checks:

  ```js
  export const WIRED_COLUMNS = ["art", "frame"];          // the columns that a wire into the ITL Card Composer can fill

  /** The columns that every Composer behind a deck gets through a wire; `ofEach` has the wired inputs of each. Without a Composer, none. */
  export const wiredByAll = (ofEach) => WIRED_COLUMNS.filter((name) => ofEach.length > 0 && ofEach.every((wired) => wired.includes(name)));

  /** The key of what a run said of a card. It counts only for the same layout, lists of pictures, wires into the Composer and card. */
  export const runKey = (layout, pictures, wired, card) =>
    `${layout} ${pictures} ${WIRED_COLUMNS.filter((name) => Array.isArray(wired) && wired.includes(name)).join("+")} ${card}`;
  ```

- [ ] **C3: The Deckbuilder knows the wires.** `wiredByAll` of the Composers that `composersBehind(this.node)` gives, each with the names of `WIRED_COLUMNS` whose input has a link. `takeStamps()` keeps them in `drawnWith` beside the two stamps and looks at them when it asks whether anything changed. `takeReport` keeps a card's warnings under `runKey(report.layout, report.pictures, report.wired, stamp)`, `runOf` reads with `runKey` of the two stamps of now, the wires of now and the card. The `look` of `recheck()` gains the wires, so all cards are judged again when a wire comes or goes.
- [ ] **C4: The check takes a wired column as filled:** in `judge`, `url` gives `NO_FILE` for a column that is wired, whatever the card names there; else as now. So there is no `picture` warning for it, and a placing that is wrong is still said, as in Python.
- [ ] **C5: The draft of the chosen card** (`drawDraft`) gets the same: `NO_FILE` for a wired column, the real address for every other. Its box is empty then, and a line under the draft says why, when the layout has a picture field that takes a wired column: `art comes through a wire into the ITL Card Composer. A run shows it.`, with `frame` likewise, and for both `art and frame come through wires into the ITL Card Composer. A run shows them.` The draft reads the wires that `takeStamps()` noted; it does not walk the graph at every key.
- [ ] **C6: The Composer tells its Deckbuilder when its wires change:** its `onConnectionsChange` also calls `deckbuilderOf(this)?._cardRedraw?.()`.
- [ ] **C7: README,** in "What is still missing": a picture wired into `art` or `frame` of the ITL Card Composer counts as there, so the cards need none of their own in that column; with several Composers behind the deck only a wire that all of them have counts; and the run's word counts while the card, the layout, the picture folders and these wires are as the run had them.

Known and left: a Composer in another graph than the Deckbuilder (a subgraph), or one behind a reroute whose wire is cut, is seen only at the next change in the Deckbuilder. What the Layout node shows as its sample stays as it is.

**Added after the build (2026-12-23), from the builder's open points; all in `web/js/card_deckbuilder.js`:**

- **A wire from a node that is muted or bypassed does not count** (`wiredColumns`). Reason: the link is still there, but a run gets no picture through a muted node, so the page said "every card has its pictures" while the run's own report said "no picture". A bypassed node may hand a picture on or not; the page does not follow that, so it does not count either. Nothing tells the page when a node is muted: `takeReport` looks at the wires again and draws the node anew when they are others, and every change in the deck looks too.
- **A card stays in the list while a panel hangs on one of its buttons** (`workedCard` asks the open panel's button first). Reason: "Reset" in the placing panel draws the whole list, the focus was in the panel, and the card that had been put right left the list with the panel.
- **A picture cell names the wire:** `(through the wire)` in place of `(no picture)`, `the wire comes first` behind a name, and `wire` in the small picture of the card. The wires are part of the look of the cards, so the cards are built anew when a wire comes or goes.
- The builder's `countAgain()`: `takeReport` and `showAgain` count at once only when no pass tells and the look is not new; else the pass that is on its way takes it in.

**Changed after the third review (2026-12-23).** It found that the first and the third of these additions were wrong, and three gaps of Part A. All in `web/js/card_deckbuilder.js`, one line in `web/js/card_composer.js`, one assert in `tests/test_card_nodes.py`:

- **The run says what was wired, and the page believes it** (`wiredInto`, `wiresOf`, the memory `wires`). Reason: with a reroute or a subgraph between the picture and the Composer, the node that is muted is not the one at the wire. The page took the wire as bringing a picture, the run's report said `wired: []`, the run's word was kept under a key the page never asked for, and "every card has its pictures" stayed after every run. Now `_cardTakeReport(report, composer)` keeps what the run said for that Composer, with its wires as a text (the link of `art` and of `frame`, and the mode of the node at the other end). While that text is the same, the run's word is what the Composer gets through wires; a name counts only while its input still has a link. With other wires the page guesses again: a wire counts unless the node at its other end is muted or bypassed.
- **Nothing is built anew when the wires change** (`showWires`, called by `takeStamps`, which now says whether the wires are others). The wires are no part of the look of the cards any more. Reason: `takeReport` drew the node anew, which threw the text boxes away: the end of a run took the cursor out of a card, closed an open panel, and lost the keys typed next. And a mute that was noticed by typing changed the marks but not the cells and the draft. `takeReport` calls `recheck()` when the wires are others.
- **The card that someone works on stays in the list also when the search finds it no more** (`findCards`), as it stays when it was put right. Only a card that is in the list is kept.
- **A click on a card beside its boxes and buttons is work on that card** (`touched`, read by `workedCard` while the list itself has the focus). Reason: the list takes the focus at such a click, so the card that was put right vanished under the pointer.
- **A question that is closed gives the focus back to its button** (`backTo`, shared with the panels; `placeAll`). Reason: "Same for all cards", closed with Escape or answered, left the focus nowhere, and the card left the list.

Known and left: a wire that is changed while a run is under way can be taken wrongly until the next run or the next change of the wires, because the page keeps the run's word for the wires it sees when the report comes. A run that began before "Read the folder again" and ends after it can say "no picture" once more of a copy that is back; the next run corrects it. A muted Composer, or a node muted further up, is noticed at the next run, not before.

**After the fourth review (2026-12-23), which said "fit to merge" and named three small points; all three are in:**

- **With a search and no chip, the card that was worked on leaves the list when it is left** (`isNarrowed`; `refilterSoon` and `refilter` act for a search as for a chip). Reason: the change before kept that card in the list, and nothing filtered again without a chip, so it stayed for good and the line under the list counted it as a match.
- **Every Deckbuilder that counts a Composer among its own hears of its runs** (`deckbuildersOf`, exported by `web/js/card_deckbuilder.js`; `takeRun` of the Composer). Reason: `composersBehind` follows the deck through any node, `deckbuilderOf` only through reroutes. With a "Preview as Text" between the deck and the Composer the Deckbuilder judged by that Composer's wires and never got its report, so a muted picture source was never corrected. A click on a line of the report still goes to `deckbuilderOf`.
- **A redraw that a wire causes keeps the cursor** (`redrawSoon` goes through `keepFocus`). Reason: in the new node design a text box keeps the focus while a wire is drawn; when the wire was let go, the list was put together anew and the cursor was gone.

#### Part D: copies that were made again

- [ ] **D1: `showAgain()` forgets what the runs said** (`check.run.clear()`, `checks.keep`), and calls `judgedAll()` when no pass tells (`progress === null`). Reason: a run said "no picture" of a card whose copy was gone from ComfyUI's input folder; "Read the folder again" made the copy again, and the card stayed yellow "checked by the last run", because the lists and so the stamp were the same.

#### Part E: tests

- [ ] Python, `tests/test_card_nodes.py`: `wired` of a run without a wired picture, with `art`, with `frame`, with both.
- [ ] `tests/js/card_core.check.mjs`: `runKey` differs when the layout, the pictures, the wires or the card differ; the order of the wires and a name that is none of the two change nothing; a report without `wired` reads as none. `wiredByAll`: `[]` gives `[]`; `[["art"]]` gives `["art"]`; `[["frame", "art"], ["art"]]` gives `["art"]`; `[["art"], []]` gives `[]`.
- [ ] Break each of the four parts of `runKey` once (leave it out of the key) and see that a check fails; put it back.
- [ ] The page code of Parts A, B and D has no test in the repo. That is known; it is checked in the browser.

#### Part F: close the task

- [ ] **F1: Run everything** (`python -m pytest -q`, the eight `node tests/js/*.check.mjs`, the tests inside ComfyUI), commit and push per part.
- [ ] **F2: Check in the browser,** without a window, in both node designs, one screenshot per point:
  1. The seven points of Part A.
  2. The three cases of Part B.
  3. A deck without art and a picture wired into the Composer's `art`: before a run the chips say "every card has its pictures" and the line under the draft names the wire; after a run "checked by the last run"; a letter typed into a card leaves that card green; with the wire taken off, the cards are "no picture" at once and the chip does not say "checked by the last run".
  4. Two Composers behind the deck, one with a picture wired into `art` and one without: the cards are "no picture".
  5. Part D: the copy of a picture deleted from ComfyUI's input folder, a run, "Read the folder again": the card is green.
  6. The older checks of this plan that still run (`main1`, `main3`, `main4` of the builder of Task 6) show no change.
- [ ] **F3: A comment on pull request 39** with what this task changed, the test output, and what was left. No new pull request, no merge.
