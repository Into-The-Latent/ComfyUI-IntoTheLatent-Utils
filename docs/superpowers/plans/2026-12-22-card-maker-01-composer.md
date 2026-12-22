# ITL Card Composer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The pack gets its first card node: ITL Card Composer makes a finished card from a layout file and card data, for each of five starter layouts, and carries the "How to support me" bar.

**Architecture:** A layout is a list of fields; `nodes/card_core.py` (standard library only) reads the files and fits text with an injected measuring function, `nodes/card_draw.py` draws with Pillow, `nodes/card_nodes.py` is the ComfyUI node. Starter layouts, fonts and sample pictures ship under `web/cards/`, so the browser can load the same files from plan 02 on.

**Tech Stack:** Python 3.12, Pillow, ComfyUI schema nodes (`comfy_api.latest.io`), ES modules in the browser.

**Spec:** `docs/issues/2026-12-22-card-maker-1-composer.md`, with `docs/issues/2026-12-22-card-maker-milestone.md`.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md` (working rules, reference material, shared interfaces, how to test).

**Branch:** `feature/card-composer` (exists; it stands on the milestone branch `feature/card-maker`, which holds the docs). The pull request's base is `feature/card-maker`. **Needs:** nothing.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- No new dependency; only Pillow and NumPy.
- The registry rules of the shared file, point 3, for every `.py` and `.js` written here.
- Sample pictures: the owner said yes on 2026-12-22. The folder `web/cards/samples/` stays under 0.9 MB.
- Fonts: only fonts under the Open Font License, each with its licence text beside it.
- No version bump.

## Review Focus

Inputs the issue does not spell out and that must not break the node. Each has its test in the task named.

1. A deck far bigger than memory (400 cards at 600 dpi): the run stops with a sentence before anything is drawn. Task 6.
2. A picture that is not plain RGB (RGBA with see-through parts, greyscale, palette, CMYK): drawn, no error. Task 5.
3. A field whose box lies partly or wholly outside the card, or has no width: no crash; the part on the card is drawn. Task 5.
4. A card value that is a number, `null` or missing for a column the layout reads: taken as text, or as empty. Tasks 2 and 5.
5. Braces that are no icon (`{`, `{}`, `{ }`) and characters the font lacks (an emoji): kept as text, drawn, no crash. Tasks 3 and 5.

## File Structure

| File | Does |
|---|---|
| `web/cards/layouts/*.json`, `web/cards/decks/*.json` | Five starter layouts and their sample decks (new) |
| `web/cards/fonts/` | Five font files and four licence texts (new) |
| `web/cards/samples/art|frames|icons/` | 5 pieces of art, 3 frames, 5 icons (new) |
| `nodes/card_core.py` | Reading layouts and decks, columns, colours, text runs, fitting (new) |
| `nodes/card_draw.py` | Fonts, pictures, drawing a card (new) |
| `nodes/card_nodes.py` | `ITLCardComposer` (new) |
| `__init__.py` | Registers the node (modify) |
| `web/js/card_support.js`, `web/js/card_composer.js` | The support bar; the Composer's part of the page (new) |
| `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/test_card_nodes.py`, `tests/js/card_support.check.mjs` | Tests (new) |
| `README.md` | Chapter "Card Maker", section "ITL Card Composer" (modify) |

---

### Task 1: The files that ship with the pack

**Files:**
- Create: `web/cards/layouts/{creature-duel,oracle-deck,stat-battle,party-quiz,monster-battle}.json`
- Create: `web/cards/decks/{latent-realms,oracle-of-dawn,beast-battle,pub-quiz,wild-drakes}.json`
- Create: `web/cards/fonts/` with `Cinzel[wght].ttf`, `EBGaramond[wght].ttf`, `EBGaramond-Italic[wght].ttf`, `BebasNeue-Regular.ttf`, `Inter[opsz,wght].ttf`, `OFL-Cinzel.txt`, `OFL-EBGaramond.txt`, `OFL-BebasNeue.txt`, `OFL-Inter.txt`
- Create: `web/cards/samples/art/*.jpg` (5), `web/cards/samples/frames/*.jpg` (3), `web/cards/samples/icons/*.png` (5)
- Test: `tests/test_card_core.py`

**Interfaces:**
- Produces: the folder `web/cards/` with the names above. A layout's sample deck is the deck file whose `"layout"` names it.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_card_core.py
import json
from pathlib import Path

import pytest

CARDS = Path(__file__).resolve().parent.parent / "web" / "cards"
STARTERS = ["creature-duel", "oracle-deck", "stat-battle", "party-quiz", "monster-battle"]
SAMPLE_DECKS = {"creature-duel": "latent-realms", "oracle-deck": "oracle-of-dawn", "stat-battle": "beast-battle",
                "party-quiz": "pub-quiz", "monster-battle": "wild-drakes"}


def test_the_shipped_files_are_there():
    for layout, deck in SAMPLE_DECKS.items():
        lay = json.loads((CARDS / "layouts" / f"{layout}.json").read_text(encoding="utf-8"))
        dk = json.loads((CARDS / "decks" / f"{deck}.json").read_text(encoding="utf-8"))
        assert lay["format"] == "itl-card-layout" and dk["format"] == "itl-card-deck" and dk["layout"] == layout
        assert "pictures" not in dk and len(dk["cards"]) >= 2
        for role, files in lay["fonts"].items():
            for file in files.values():
                assert (CARDS / "fonts" / file).is_file(), (layout, role, file)
    fonts = {p.name for p in (CARDS / "fonts").iterdir()}
    assert {"OFL-Cinzel.txt", "OFL-EBGaramond.txt", "OFL-BebasNeue.txt", "OFL-Inter.txt"} <= fonts
    samples = CARDS / "samples"
    assert sorted(p.stem for p in (samples / "icons").iterdir()) == ["dawn", "dusk", "ember", "grove", "tide"]
    assert sorted(p.stem for p in (samples / "frames").iterdir()) == ["frame-dawn", "frame-dusk-nostats", "frame-ember"]
    assert sorted(p.stem for p in (samples / "art").iterdir()) == [
        "cinderwing-drake", "dawnblade-paladin", "lantern-of-the-hollow", "mossback-behemoth", "tidecaller-adept"]
    assert sum(p.stat().st_size for p in samples.rglob("*") if p.is_file()) < 900_000


def test_every_sample_card_finds_its_pictures():
    for deck in SAMPLE_DECKS.values():
        for card in json.loads((CARDS / "decks" / f"{deck}.json").read_text(encoding="utf-8"))["cards"]:
            if card.get("art"):
                assert list((CARDS / "samples" / "art").glob(card["art"] + ".*")), card["art"]
            if card.get("frame"):
                assert list((CARDS / "samples" / "frames").glob(card["frame"] + ".*")), card["frame"]
```

- [ ] **Step 2: Run it to see it fail**

Run: `python -m pytest tests/test_card_core.py -q`
Expected: FAIL, the files are missing.

- [ ] **Step 3: Copy the starter files**

From `E:\AI\ideas\trading-card-game-with-comfyui\11_milestone\starter-files\`: the five layouts and five decks named above, unchanged. Leave `card-back.json` where it is; plan 09 brings it.

- [ ] **Step 4: Bring the fonts**

Copy the four font files from the work folder's `fonts\`. Fetch `Inter[opsz,wght].ttf` and the four licence texts from the Google Fonts repository (`https://github.com/google/fonts`, folders `ofl/inter`, `ofl/cinzel`, `ofl/ebgaramond`, `ofl/bebasneue`; each has an `OFL.txt`), and save the licence texts under the names above. No italic file for Inter: no starter layout uses it.

- [ ] **Step 5: Make the sample pictures**

A throwaway script in the scratchpad (not in the repo), with Pillow:
- art: `04_art\tries\<name>_s7.png` for the five names of the test, fitted to 640 px width, saved as `<name>.jpg`, quality 82;
- frames: `09_mockup\img\frame-ember.jpg`, `frame-dusk-nostats.jpg`, `frame-dawn.jpg`, copied unchanged;
- icons: `03_icons\final\<name>.png`, fitted to 256 px, saved as PNG with their see-through background.
If the folder ends above 0.9 MB, lower the art's quality in steps of 4 until it fits.

- [ ] **Step 6: Run the test**

Run: `python -m pytest tests/test_card_core.py -q`
Expected: 2 passed.

- [ ] **Step 7: Commit**

```bash
git add web/cards tests/test_card_core.py
git commit -m "feat(cards): starter layouts, sample decks, fonts and sample pictures"
```

---

### Task 2: Reading a layout and a deck

**Files:**
- Create: `nodes/card_core.py`
- Test: `tests/test_card_core.py`

**Interfaces:**
- Produces: `KINDS`, `read_layout`, `layout_columns`, `field_text`, `field_shown`, `pick`, `parse_colour`, `parse_fill`, `read_deck`, `card_px`, `card_label` (signatures in the shared file, "Plan 01").

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_core.py`)

```python
from nodes import card_core as C


def _layout(name):
    return C.read_layout((CARDS / "layouts" / f"{name}.json").read_text(encoding="utf-8"))


def test_starter_layouts_are_read():
    for name in STARTERS:
        lay = _layout(name)
        assert all(f["kind"] in C.KINDS and len(f["box"]) == 4 for f in lay["fields"])
    assert C.card_px(_layout("creature-duel")) == (750, 1050)
    assert C.card_px(_layout("creature-duel"), 600) == (1500, 2100)
    assert C.card_px(_layout("party-quiz")) == (1050, 750)
    assert C.card_px(_layout("oracle-deck")) == (827, 1417)


def test_columns_come_in_order_of_first_use():
    assert C.layout_columns(_layout("creature-duel")) == ["frame", "art", "name", "cost", "type", "rules", "power", "guard", "id"]
    assert C.layout_columns(_layout("stat-battle")) == ["team", "name", "art", "power", "speed", "magic", "defence", "wits", "id"]
    assert C.layout_columns(_layout("party-quiz")) == ["category", "id", "question", "answer"]


def test_field_text_and_shown():
    f = {"kind": "text", "takes": "[power] / [guard]", "showIf": "power", "box": [0, 0, 1, 1]}
    assert C.field_text(f, {"power": "5", "guard": "4"}) == "5 / 4"
    assert C.field_text({"takes": "name"}, {"name": "Drake"}) == "Drake"
    assert C.field_text({"takes": "[id] · x"}, {}) == " · x"
    assert C.field_text({}, {"a": "b"}) == ""
    assert C.field_shown(f, {"power": "5"}) and not C.field_shown(f, {"power": " "}) and not C.field_shown(f, {})
    assert not C.field_shown({"hide": True}, {})


def test_pick_and_colours():
    by = {"col": "team", "map": {"Fire": "#9b2c1f"}}
    assert C.pick(by, {"team": "Fire"}, "#555") == "#9b2c1f"
    assert C.pick(by, {"team": "Ice"}, "#555") == "#555" and C.pick(None, {}, "#555") == "#555"
    assert C.parse_colour("#fff") == (255, 255, 255, 255)
    assert C.parse_colour("#0000") == (0, 0, 0, 0)
    assert C.parse_colour("#2a1d10") == (42, 29, 16, 255)
    assert C.parse_colour("#e2c17866") == (226, 193, 120, 102)
    with pytest.raises(ValueError, match="colour"):
        C.parse_colour("red")


def test_parse_fill():
    assert C.parse_fill("#f4efe4") == {"kind": "solid", "colour": (244, 239, 228, 255)}
    g = C.parse_fill("linear-gradient(160deg,#f3b26a,#a8341c)")
    assert (g["kind"], g["angle"]) == ("gradient", 160.0)
    assert g["stops"] == [((243, 178, 106, 255), 0.0), ((168, 52, 28, 255), 1.0)]
    g = C.parse_fill("linear-gradient(#0000, #000000e0 55%)")
    assert g["angle"] == 180.0 and g["stops"] == [((0, 0, 0, 0), 0.0), ((0, 0, 0, 224), 0.55)]
    with pytest.raises(ValueError, match="gradient"):
        C.parse_fill("linear-gradient(#fff")


def test_a_broken_layout_gives_a_sentence():
    ok = {"format": "itl-card-layout", "version": 1, "name": "x", "size": {"width_mm": 63.5, "height_mm": 88.9}, "fields": []}
    lay = C.read_layout(ok)
    assert (lay["size"]["dpi"], lay["size"]["corner_mm"], lay["size"]["bleed_mm"], lay["size"]["safe_mm"]) == (300, 3, 3, 3)
    assert lay["background"] == "#ffffff" and lay["fonts"] == {}
    assert C.read_layout({**ok, "extra": 7})["extra"] == 7
    assert C.read_layout(json.dumps(ok))["name"] == "x"
    for change, words in [({"format": "something"}, "not a card layout"), ({"version": 2}, "newer"),
                          ({"fields": [{"kind": "hologram", "box": [0, 0, 1, 1]}]}, "field 1.*hologram"),
                          ({"fields": [{"kind": "text"}]}, "field 1.*box"),
                          ({"fields": [{"kind": "text", "box": [0, 0, "a", 1]}]}, "field 1.*box"),
                          ({"size": {}}, "size")]:
        with pytest.raises(ValueError, match=words):
            C.read_layout({**ok, **change})
    with pytest.raises(ValueError, match="not valid JSON"):
        C.read_layout("{nope")


def test_a_deck_is_read_in_four_forms():
    card = {"id": 1, "name": "Drake", "power": None}
    deck = {"format": "itl-card-deck", "version": 1, "name": "d", "layout": "creature-duel", "cards": [card]}
    for raw in [card, [card], {"cards": [card]}, deck]:
        assert C.read_deck(json.dumps(raw))["cards"] == [{"id": "1", "name": "Drake", "power": ""}]
    assert C.read_deck(deck)["layout"] == "creature-duel" and C.read_deck([card])["name"] == ""
    assert C.read_deck("")["cards"] == [] and C.read_deck("  ")["pictures"] == {}
    assert C.read_deck({**deck, "x": 1})["x"] == 1
    for raw, words in [("{nope", "not valid JSON"), ("7", "deck"), (json.dumps([3]), "card 1"),
                       (json.dumps({**deck, "version": 9}), "newer")]:
        with pytest.raises(ValueError, match=words):
            C.read_deck(raw)


def test_card_label():
    assert C.card_label({"id": "001", "name": "Drake"}, 0) == "Drake"
    assert C.card_label({"title": "The Tide"}, 0) == "The Tide"
    assert C.card_label({"id": "014", "question": "How many legs?"}, 0) == "014"
    assert C.card_label({}, 4) == "card 5"
```

- [ ] **Step 2: Run them to see them fail**

Run: `python -m pytest tests/test_card_core.py -q`
Expected: FAIL, `nodes.card_core` does not exist.

- [ ] **Step 3: Write `nodes/card_core.py` with the functions of "Plan 01" up to `read_deck`, and `card_px`, `card_label`**

The header says: standard library only, mirrored in `web/js/card_core.js`, keep the two in sync (as `nodes/image_batch_core.py`). Decisions the tests do not fix:
- `read_layout` fills `size.dpi` 300, `corner_mm`, `bleed_mm`, `safe_mm` 3 each, `background` `"#ffffff"`, `fonts` `{}`, `name` `""`. `size` needs `width_mm` and `height_mm`, both numbers above 0.
- `layout_columns` walks the fields in order and, for each field, takes the columns of `takes` (a plain name, or every `[name]` of a pattern), then `showIf`, then `colorBy.col`, then `fillBy.col`.
- A `takes` with a `[` in it is a pattern; a column that the card lacks gives an empty text.
- `card_px`: `round(mm / 25.4 * dpi)` for width and height; `dpi` defaults to the layout's.
- `card_label`: the card's `name`, else `title`, else `id`, else `"card <index + 1>"`.
- `read_deck`: an object with a list under `"cards"` is a deck; any other object is one card. Every value becomes text; `None` becomes `""`.
- `parse_fill` accepts a colour, or `linear-gradient([<angle>deg,] <colour> [<percent>%], ...)` with at least two stops; a stop without a percent is spread evenly; without an angle the angle is 180.

- [ ] **Step 4: Run the tests**

Run: `python -m pytest tests/test_card_core.py -q`
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_core.py tests/test_card_core.py
git commit -m "feat(cards): read card layouts and decks"
```

---

### Task 3: Text runs and fitting

**Files:**
- Modify: `nodes/card_core.py`
- Create: `tests/card_cases.json`
- Test: `tests/test_card_core.py`

**Interfaces:**
- Produces: `ICON_ADVANCE`, `parse_runs`, `split_paragraphs`, `fit_line`, `fit_block`, `block_height`; and the file `tests/card_cases.json`, which plan 02 reads from JavaScript too.

- [ ] **Step 1: Write `tests/card_cases.json`**

The measuring function of these cases is "half an em for every character": `width = len(text) * px * 0.5`.

```json
{
  "fit_line": [
    {"text": "aaaaaaaaaa", "width": 300, "start_px": 50, "px": 50.0, "shrunk": false},
    {"text": "aaaaaaaaaa", "width": 200, "start_px": 50, "px": 40.0, "shrunk": false},
    {"text": "aaaaaaaaaa", "width": 100, "start_px": 50, "px": 20.0, "shrunk": true},
    {"text": "aaaaaaaaaa", "width": 5, "start_px": 50, "px": 4.0, "shrunk": true},
    {"text": "", "width": 100, "start_px": 30, "px": 30.0, "shrunk": false}
  ],
  "fit_block": [
    {"text": "aaaa bbbb cccc\n*dddd*", "width": 100, "height": 100, "max_px": 20, "min_px": 10, "step": 0.25,
     "px": 20.0, "fits": true, "lines": [["aaaa "], ["bbbb ", "cccc"], ["dddd"]]},
    {"text": "aaaa bbbb cccc\n*dddd*", "width": 100, "height": 90, "max_px": 20, "min_px": 10, "step": 0.25,
     "px": 18.5, "fits": true, "lines": [["aaaa "], ["bbbb ", "cccc"], ["dddd"]]},
    {"text": "aaaa bbbb cccc\n*dddd*", "width": 100, "height": 30, "max_px": 20, "min_px": 10, "step": 0.25,
     "px": 10.0, "fits": false, "lines": [["aaaa ", "bbbb ", "cccc"], ["dddd"]]},
    {"text": "aaaaaaaa bb", "width": 100, "height": 100, "max_px": 20, "min_px": 20, "step": 0.25,
     "px": 20.0, "fits": true, "lines": [["aaaaaaaa "], ["bb"]]},
    {"text": "{ember} aa", "width": 100, "height": 100, "max_px": 20, "min_px": 20, "step": 0.25,
     "px": 20.0, "fits": true, "lines": [["ember", " ", "aa"]]}
  ]
}
```

- [ ] **Step 2: Write the failing tests** (append to `tests/test_card_core.py`)

```python
CASES = json.loads((Path(__file__).parent / "card_cases.json").read_text(encoding="utf-8"))


def half_em(kind, text, px):
    return len(text) * px * 0.5


def test_parse_runs():
    assert C.parse_runs("Deal **2** damage {ember} to *all*") == [
        ("text", "Deal "), ("bold", "2"), ("text", " damage "), ("icon", "ember"), ("text", " to "), ("italic", "all")]
    assert C.parse_runs("{ 3 }{X}") == [("icon", "3"), ("icon", "X")]
    assert C.parse_runs("2 * 3 = 6") == [("text", "2 * 3 = 6")]
    assert C.parse_runs("a { b {} c { } d") == [("text", "a { b {} c { } d")]      # braces that are no icon stay text
    assert C.parse_runs("") == []


def test_split_paragraphs_marks_flavour_text():
    p = C.split_paragraphs("**Swift.** Deals 2.\n\n*The sky is not blue.*\n")
    assert [x["flavour"] for x in p] == [False, True]
    assert p[1]["runs"] == [("italic", "The sky is not blue.")]
    assert C.split_paragraphs("") == []


@pytest.mark.parametrize("case", CASES["fit_line"])
def test_fit_line(case):
    assert C.fit_line(case["text"], case["width"], case["start_px"], half_em) == (case["px"], case["shrunk"])


@pytest.mark.parametrize("case", CASES["fit_block"])
def test_fit_block(case):
    r = C.fit_block(C.split_paragraphs(case["text"]), case["width"], case["height"], case["max_px"], case["min_px"],
                    case["step"], half_em)
    assert (r["px"], r["fits"]) == (case["px"], case["fits"])
    assert [[u[1] for u in line["units"]] for line in r["lines"]] == case["lines"]


def test_block_height():
    paragraphs = C.split_paragraphs("aaaa bbbb cccc\n*dddd*")
    lines = C.fit_block(paragraphs, 100, 100, 20, 10, 0.25, half_em)["lines"]
    assert C.block_height(lines, paragraphs, 20) == pytest.approx(97.0)
```

- [ ] **Step 3: Run them to see them fail**

Run: `python -m pytest tests/test_card_core.py -q`
Expected: FAIL, `parse_runs` is not defined.

- [ ] **Step 4: Add the functions to `nodes/card_core.py`**

The rules the signatures and cases do not fix by themselves:
- **Runs:** `**x**` is bold, `*x*` italic, `{name}` an icon whose name is the text between the braces without outer spaces. A name is any characters but braces, with at least one that is no space, because an icon is named after its file and a file name may hold spaces (`{Blue Moon}`). Empty braces and a brace without its partner stay text.
- **Paragraphs:** split at line breaks, empty lines dropped. A paragraph is flavour text when all its runs are italic.
- **`fit_line`:** start at `start_px`; while the text is wider than `width`, go down by 0.5, not below 4. "Shrunk a lot" is `px < start_px * 0.5`.
- **Breaking a paragraph into lines** (take it from `line_runs` and `layout_rules` of the prototype): text runs are cut into words that keep their trailing space, and runs of spaces; an icon is one unit of `ICON_ADVANCE * px`. A unit that does not fit starts a new line; whether it fits is asked without its trailing space; a unit of only spaces is dropped at a line start.
- **The last-line rule:** when a paragraph has more than one line and its last line holds exactly one word, move the last word of the line before down to it, but only if that line keeps at least one word and the new last line still fits `width`.
- **`block_height`:** every line is `1.2 * px` high; between two paragraphs `0.45 * px`; before a flavour paragraph `0.8 * px` more.
- **`fit_block`:** from `max_px` down by `step` to `min_px`: break, measure, stop at the first size whose height fits. If none fits, the result is the one at `min_px` with `fits` false.

- [ ] **Step 5: Run the tests**

Run: `python -m pytest tests/test_card_core.py -q`
Expected: all passed.

- [ ] **Step 6: Commit**

```bash
git add nodes/card_core.py tests/card_cases.json tests/test_card_core.py
git commit -m "feat(cards): text runs and fitting text into a box"
```

---

### Task 4: Fonts

**Files:**
- Create: `nodes/card_draw.py`
- Test: `tests/test_card_draw.py`

**Interfaces:**
- Consumes: `read_layout` (Task 2).
- Produces: `CARDS_DIR`, `class Fonts` with `get` and `measure` (shared file, "Plan 01").

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_draw.py
import os
from pathlib import Path

import pytest
from PIL import Image

from nodes import card_core as C
from nodes import card_draw as D

FONT_DIR = os.path.join(D.CARDS_DIR, "fonts")


def layout(name):
    return C.read_layout(Path(D.CARDS_DIR, "layouts", f"{name}.json").read_text(encoding="utf-8"))


def test_cards_dir_is_the_packs_folder():
    assert os.path.isfile(os.path.join(D.CARDS_DIR, "layouts", "creature-duel.json"))


def test_the_weight_axis_works():
    m = D.Fonts(layout("creature-duel"), [FONT_DIR]).measure("body")
    assert m("bold", "Cinderwing", 40) > m("text", "Cinderwing", 40) > 0
    assert m("text", "Cinderwing", 80) == pytest.approx(2 * m("text", "Cinderwing", 40), rel=0.05)


def test_italic_takes_the_italic_file():
    fonts = D.Fonts(layout("creature-duel"), [FONT_DIR])
    assert "Italic" in fonts.get("body", 30, italic=True).path
    assert "Italic" not in fonts.get("body", 30).path
    assert fonts.get("title", 30, italic=True).path == fonts.get("title", 30).path       # Cinzel has no italic file


def test_a_missing_font_is_a_sentence():
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "Nowhere.ttf"}
    with pytest.raises(ValueError, match="title.*Nowhere.ttf"):
        D.Fonts(lay, [FONT_DIR]).get("title", 30)
    with pytest.raises(ValueError, match="role.*headline"):
        D.Fonts(lay, [FONT_DIR]).get("headline", 30)
```

- [ ] **Step 2: Run them to see them fail**

Run: `python -m pytest tests/test_card_draw.py -q`
Expected: FAIL, `nodes.card_draw` does not exist.

- [ ] **Step 3: Write `CARDS_DIR` and `class Fonts` in `nodes/card_draw.py`**

`CARDS_DIR` is `<folder of this file>/../web/cards`, as an absolute path. `Fonts.get` looks the role's file up in each of `font_dirs` in turn, opens it with `ImageFont.truetype` at the rounded size, and sets the weight with `set_variation_by_axes([weight])` when a weight is given (wrapped as in `font()` of the prototype, because a static font has no axes). Fonts are cached by file, size and weight. `measure(role, weight)` returns a function `(kind, text, px)`: `"bold"` measures at weight 700, `"italic"` with the italic file, `"text"` at `weight` (400 when none), all through `font.getlength`.

- [ ] **Step 4: Run the tests**

Run: `python -m pytest tests/test_card_draw.py -q`
Expected: 4 passed. If `test_the_weight_axis_works` fails, the installed Pillow has no variable-font support: stop and report (the shared file's rule 8).

- [ ] **Step 5: Commit**

```bash
git add nodes/card_draw.py tests/test_card_draw.py
git commit -m "feat(cards): fonts with weight and italic"
```

---

### Task 5: Drawing a card

**Files:**
- Modify: `nodes/card_draw.py`
- Test: `tests/test_card_draw.py`

**Interfaces:**
- Consumes: everything of Tasks 2 to 4.
- Produces: `class Pictures`, `render_card`, `report_lines` (shared file, "Plan 01").

- [ ] **Step 1: Write the failing tests** (append to `tests/test_card_draw.py`)

```python
import json

SAMPLES = os.path.join(D.CARDS_DIR, "samples")
DECKS = {"creature-duel": "latent-realms", "oracle-deck": "oracle-of-dawn", "stat-battle": "beast-battle",
         "party-quiz": "pub-quiz", "monster-battle": "wild-drakes"}


def tiny(fields, **size):
    return C.read_layout({"format": "itl-card-layout", "version": 1, "name": "t", "background": "#000000",
                          "size": {"width_mm": 25.4, "height_mm": 25.4, "dpi": 100, "corner_mm": 5, **size},
                          "fonts": {"body": {"regular": "EBGaramond[wght].ttf", "italic": "EBGaramond-Italic[wght].ttf"}},
                          "fields": fields})


def draw(lay, card=None, **kw):
    kw.setdefault("font_dirs", [FONT_DIR])
    return D.render_card(lay, card or {}, kw.pop("pictures", D.Pictures(samples_dir=SAMPLES)), **kw)


@pytest.mark.parametrize("name", list(DECKS))
def test_every_starter_makes_its_sample_cards_without_a_report(name):
    lay = layout(name)
    deck = C.read_deck(Path(D.CARDS_DIR, "decks", f"{DECKS[name]}.json").read_text(encoding="utf-8"))
    for card in deck["cards"]:
        img, warnings = draw(lay, card)
        assert img.size == C.card_px(lay) and img.mode == "RGBA"
        assert warnings == [], (card, warnings)


def test_shapes():
    img, _ = draw(tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ff0000"},
                        {"kind": "shape", "box": [0.5, 0, 0.5, 1], "fillBy": {"col": "team", "map": {"Sea": "#0000ff"}}}]),
                  {"team": "Sea"})
    assert img.size == (100, 100)
    assert img.getpixel((25, 50)) == (255, 0, 0, 255) and img.getpixel((75, 50)) == (0, 0, 255, 255)
    img, _ = draw(tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "linear-gradient(#ff0000, #0000ff)"}]))
    top, bottom = img.getpixel((50, 2)), img.getpixel((50, 97))
    assert top[0] > 200 and top[2] < 55 and bottom[2] > 200 and bottom[0] < 55


def test_pictures_cover_and_fill():
    pic = Image.new("RGB", (200, 100), (255, 0, 0))
    pic.paste((0, 0, 255), (100, 0, 200, 100))                      # left half red, right half blue
    wired = D.Pictures(wired={"art": pic})
    cover, _ = draw(tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}]), {"art": "x"}, pictures=wired)
    assert cover.getpixel((10, 50))[0] > 200 and cover.getpixel((90, 50))[2] > 200     # the middle square of the picture
    fill, _ = draw(tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 0.5], "fit": "fill"}]), {"art": "x"}, pictures=wired)
    assert fill.getpixel((10, 25))[0] > 200 and fill.getpixel((90, 25))[2] > 200 and fill.getpixel((50, 75)) == (0, 0, 0, 255)


@pytest.mark.parametrize("mode", ["L", "P", "RGBA", "CMYK"])
def test_a_picture_of_any_colour_mode_is_drawn(mode):
    pic = Image.new("RGB", (40, 40), (200, 200, 200)).convert(mode)
    img, warnings = draw(tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}]), {"art": "x"},
                         pictures=D.Pictures(wired={"art": pic}))
    assert warnings == [] and img.getpixel((50, 50))[0] > 150


def test_what_is_missing_is_reported_and_the_card_is_still_made():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 0.4]},
                {"kind": "icons", "takes": "cost", "box": [0, 0.4, 1, 0.1]},
                {"kind": "textblock", "takes": "rules", "box": [0, 0.5, 1, 0.1], "font": "body", "max": 30, "min": 28}])
    img, warnings = draw(lay, {"art": "no-such-picture", "cost": "{ember}{nothing}", "rules": "word " * 60})
    assert img.size == (100, 100)
    assert sorted(w["kind"] for w in warnings) == ["icon", "picture", "text"]
    assert "nothing" in next(w["message"] for w in warnings if w["kind"] == "icon")
    assert "too long" in next(w["message"] for w in warnings if w["kind"] == "text")
    assert draw(lay, {})[1] == [{"field": "art", "kind": "picture", "message": 'no picture for "art"'}]


def test_show_if_turn_and_hide():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 0.5], "fill": "#ff0000", "showIf": "power"},
                {"kind": "shape", "box": [0, 0.5, 1, 0.5], "fill": "#00ff00", "hide": True}])
    assert draw(lay, {"power": ""})[0].getpixel((50, 25)) == (0, 0, 0, 255)
    assert draw(lay, {"power": "5"})[0].getpixel((50, 25)) == (255, 0, 0, 255)
    assert draw(lay, {"power": "5"})[0].getpixel((50, 75)) == (0, 0, 0, 255)
    turned = tiny([{"kind": "shape", "box": [0, 0, 1, 0.5], "rotate": 180,
                    "fill": "linear-gradient(#ff0000, #0000ff)"}])
    assert draw(turned)[0].getpixel((50, 2))[2] > 200            # the bottom of the gradient is now on top


def test_corners_and_dpi():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"}])
    assert draw(lay)[0].getpixel((0, 0))[3] == 255
    rounded = draw(lay, corners="round")[0]
    assert rounded.getpixel((0, 0))[3] == 0 and rounded.getpixel((50, 50))[3] == 255
    assert draw(lay, dpi=200)[0].size == (200, 200)


def test_boxes_off_the_card_and_odd_text_do_not_break_it():
    lay = tiny([{"kind": "shape", "box": [0.8, 0.8, 0.5, 0.5], "fill": "#ff0000"},
                {"kind": "shape", "box": [2, 2, 1, 1], "fill": "#ff0000"},
                {"kind": "text", "takes": "name", "box": [0, 0, 0, 0.2], "font": "body"},
                {"kind": "textblock", "takes": "rules", "box": [0, 0.2, 1, 0.5], "font": "body"}])
    img, _ = draw(lay, {"name": "No width", "rules": "An emoji \U0001F525, a brace { and {} and a star *"})
    assert img.getpixel((90, 90)) == (255, 0, 0, 255) and img.getpixel((50, 90)) == (0, 0, 0, 255)


def test_report_lines():
    cards = [{"name": "Drake"}, {"title": "The Tide"}]
    assert D.report_lines(cards, [[], [{"field": "art", "kind": "picture", "message": 'no picture for "art"'}]]) == [
        "\u2713 Drake", '\u26A0 The Tide: no picture for "art"']
```

- [ ] **Step 2: Run them to see them fail**

Run: `python -m pytest tests/test_card_draw.py -q`
Expected: FAIL, `Pictures` is not defined.

- [ ] **Step 3: Write `Pictures`, `render_card` and `report_lines`**

Port the drawing of the prototype (`card_composer.py`: `number_disc`, `icon`, `draw_rules`, `draw_cost`, `draw_single`, `place_art`, the rounded-corner mask of `compose`) and of `renderCard` in mock-up 3, driven by the field list. What the tests do not fix:
- **`Pictures.get(column, name)`:** a picture wired for that column first; then `folders[column]` (the deck's own folders; plan 05 gives them their form and fills them, here it is `None`); then `samples_dir`, in `frames/` for the column `frame` and in `art/` for every other column, the file whose name without ending equals `name`. `Pictures.icon(name)` looks in `folders["icons"]`, then `samples_dir/icons`. Every picture is opened with EXIF rotation applied and turned into RGBA.
- **All sizes in a field** (`max`, `min`, `lineW`, `borderW`) are for 300 dpi and are multiplied by `dpi / 300`.
- **text:** inner width is the box width minus `0.22 * box height` on each side (nothing off when centred); first size `box height * scale` (0.62 when the field names none); drawn in the vertical middle; `fit_line` reports "had to shrink a lot" as a `text` warning.
- **textblock:** inner box is the box minus `0.022 * card width` on every side; sizes from `max` (30) to `min` (14) in steps of 0.25; the block stands in the vertical middle; a flavour paragraph gets a rule above it, 40 % of the width, in the text colour at 40 % strength; text that does not fit is drawn at `min` and cut at the box.
- **picture:** `cover` scales to fill the box and cuts around the point 50 % across, 45 % down (plan 11 makes this free); `fill` stretches; `line` draws a border of `lineW` (1.5). A picture that is missing leaves the box as it is. The warning is `no picture for "<column>"` when the card's value is empty, and `"<value>" is not in the <art|frames> folder` otherwise; a `fill` picture with an empty value is no warning.
- **icons and icons in text:** an icon is drawn `0.95 em` high; a number or `X` is a disc drawn by code in the colours of the prototype with the layout's first font role; an unknown icon draws nothing and makes an `icon` warning naming it. In an `icons` field the icons are 92 % of the box height, set left or right by `align`.
- **statbar:** label, track and number in the columns 34 %, rest, 14 % of the box; the fill is `value` percent of the track, held between 0 and 100.
- **list:** one row per line of the text, cells split at `|`; the first cell is rich text, the second bold, the third right-aligned and 1.3 times as large; a thin line between rows.
- **shape:** `fill` or `fillBy`, `border` with `borderW` (2), `radius` in percent of the card width.
- **Turned fields** are drawn on a layer of their own and turned around the box's middle.
- **`corners="round"`** cuts the card with the layout's `corner_mm`; `"square"` leaves it full.
- A field is drawn only on the part of its box that lies on the card; a box without width or height is skipped.
- `report_lines` gives one line per card: a tick and `card_label`, or a warning sign, the label, a colon and the messages joined by `, `.

- [ ] **Step 4: Run the tests**

Run: `python -m pytest tests/test_card_draw.py -q`
Expected: all passed. A starter sample that reports "too long" or "shrink a lot" is a finding about that layout or its sample text: report it, do not loosen the test.

- [ ] **Step 5: Look at the five cards**

Write the first card of each starter to PNG files in the scratchpad and Read them. They must look like the five cards at the top of mock-up 3 (`09_mockup\shots\default.png`): same places, same fonts, the cost as icons, the flavour text set apart.

- [ ] **Step 6: Commit**

```bash
git add nodes/card_draw.py tests/test_card_draw.py
git commit -m "feat(cards): draw a card from a layout and a card"
```

---

### Task 6: The node

**Files:**
- Create: `nodes/card_nodes.py`
- Modify: `__init__.py` (import and both mappings, beside `ITLImageBatch`)
- Test: `tests/test_card_nodes.py`

**Interfaces:**
- Consumes: `read_layout`, `read_deck`, `card_px`, `render_card`, `Pictures`, `report_lines`, `CARDS_DIR`.
- Produces: `class ITLCardComposer`, node id `ITLCardComposer`, display name `ITL Card Composer`. Inputs in this order: `starter`, `layout`, `deck`, `art`, `frame`, `dpi`, `corners`. Outputs in this order: `cards` (IMAGE), `mask` (MASK), `report` (STRING). Later plans append inputs and outputs; they never reorder.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_nodes.py
import json

import pytest

pytest.importorskip("comfy_api")  # only runs inside a ComfyUI environment
import torch  # noqa: E402


def run(**kw):
    from nodes.card_nodes import ITLCardComposer
    kw = {"starter": "creature-duel", "deck": "", "dpi": "as in the layout", "corners": "square", **kw}
    return ITLCardComposer.execute(**kw).result


def test_a_starter_gives_its_sample_cards():
    cards, mask, report = run()
    assert cards.shape == (3, 1050, 750, 3) and cards.dtype == torch.float32
    assert mask.shape == (3, 1050, 750) and float(mask.min()) == 1.0
    assert len(report.splitlines()) == 3 and all(line.startswith("\u2713") for line in report.splitlines())


def test_one_card_a_wired_picture_and_the_dpi():
    red = torch.zeros((1, 64, 64, 3))
    red[..., 0] = 1.0
    card = {"art": "x", "title": "T", "number": "I", "meaning": "m"}
    cards, _, _ = run(starter="oracle-deck", deck=json.dumps(card), art=red, dpi="150")
    assert cards.shape == (1, 709, 413, 3)
    assert cards[0, 5, 5, 0] > 0.9 and cards[0, 5, 5, 2] < 0.1          # the oracle card is art from edge to edge


def test_a_wired_layout_wins_and_round_corners_show_in_the_mask():
    lay = {"format": "itl-card-layout", "version": 1, "name": "t", "size": {"width_mm": 25.4, "height_mm": 25.4, "dpi": 100},
           "fields": [{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#00ff00"}]}
    cards, mask, _ = run(layout=json.dumps(lay), deck=json.dumps({"id": "1"}), corners="round, see-through")
    assert cards.shape == (1, 100, 100, 3) and cards[0, 50, 50, 1] > 0.9
    assert float(mask[0, 0, 0]) == 0.0 and float(mask[0, 50, 50]) == 1.0


def test_broken_input_and_too_many_cards_stop_with_a_sentence():
    with pytest.raises(ValueError, match="not valid JSON"):
        run(deck="{nope")
    with pytest.raises(ValueError, match="not a card layout"):
        run(layout=json.dumps({"format": "x"}))
    with pytest.raises(ValueError, match="GB"):
        run(deck=json.dumps([{"id": str(i)} for i in range(400)]), dpi="600")


def test_the_fingerprint_follows_the_text():
    from nodes.card_nodes import ITLCardComposer as N
    base = dict(starter="creature-duel", deck="", dpi="300", corners="square")
    assert N.fingerprint_inputs(**base) == N.fingerprint_inputs(**base)
    assert N.fingerprint_inputs(**base) != N.fingerprint_inputs(**{**base, "deck": '{"name": "x"}'})
```

`709 x 413` is the tarot card at 150 dpi: `round(120 / 25.4 * 150)` and `round(70 / 25.4 * 150)`.

- [ ] **Step 2: Run them to see them fail**

Run the runner script of the shared file ("How to run the tests") with the ComfyUI Python.
Expected: FAIL, `nodes.card_nodes` does not exist.

- [ ] **Step 3: Write `ITLCardComposer` and register it**

Follow `nodes/image_batch.py` for the shape of the class and `nodes/save_civitai_metadata.py` for `is_output_node=True` and the `ui` result. Fixed here:
- Schema: `node_id="ITLCardComposer"`, `display_name="ITL Card Composer"`, `category="Into The Latent/cards"`, `is_output_node=True`, `search_aliases=["card", "cards", "trading card", "deck", "layout", "compose", "tcg"]`.
- Inputs: `io.Combo.Input("starter", options=<the names in web/cards/layouts, sorted>, default="creature-duel")`; `io.String.Input("layout", optional=True, force_input=True)`; `io.String.Input("deck", multiline=True, default="")`; `io.Image.Input("art", optional=True)`; `io.Image.Input("frame", optional=True)`; `io.Combo.Input("dpi", options=["as in the layout", "150", "300", "600"], default="as in the layout")`; `io.Combo.Input("corners", options=["square", "round, see-through"], default="square")`. Every input has a tooltip in the words of the issue's table.
- The node's `description` says what it is for in four lines, and that cards are made by a run and by nothing else.
- An empty `deck` means the sample deck of the layout in use: the deck in `web/cards/decks/` whose `"layout"` is the starter's name. A wired layout with an empty deck gives one empty card.
- A wired `art` or `frame` goes to the column of that name: one picture to every card, a batch of as many pictures as cards card by card; any other count stops with a sentence that names both numbers.
- Before drawing: `cards * width * height * 12` bytes above 4 GB stops with a sentence that names the size in GB and says to make the cards at 300 dpi or fewer at a time.
- `cards` is the RGB of every card as one float batch; `mask` is each card's alpha (1.0 everywhere for `square`); `report` is `report_lines` joined by line breaks.
- The made cards are also saved into ComfyUI's temp folder and returned as `ui={"images": [...]}`, so the node shows them (as stock Preview Image does).
- `fingerprint_inputs`: a hash over `starter`, the layout text, the deck text, `dpi`, `corners`, and the shape and sum of a wired `art` and `frame`.

- [ ] **Step 4: Run the tests**

Run the runner script.
Expected: 5 passed. Then `python -m pytest -q` (the registry guard among them): all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_nodes.py __init__.py tests/test_card_nodes.py
git commit -m "feat(cards): ITL Card Composer"
```

---

### Task 7: The support bar, the README, the check on screen

**Files:**
- Create: `web/js/card_support.js`, `web/js/card_composer.js`
- Create: `tests/js/card_support.check.mjs`
- Modify: `README.md` (a chapter "Card Maker" after "ITL Image Batch"; in "Credits & License" a line for the four font families and their licence)

**Interfaces:**
- Produces: `supportBar(node) -> { el, left }` and `SUPPORT_LINKS` from `web/js/card_support.js`. Every later card node calls `supportBar` first.

- [ ] **Step 1: Write the failing check**

```js
// tests/js/card_support.check.mjs
// Run: node tests/js/card_support.check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SUPPORT_LINKS, SUPPORT_TEXT } from "../../web/js/card_support.js";

const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
assert.deepEqual(SUPPORT_LINKS.map((l) => l.label), ["Patreon", "YouTube", "Newsletter"]);
for (const l of SUPPORT_LINKS) {
  assert.ok(l.href.startsWith("https://"), l.href);
  assert.ok(readme.includes(l.href), "not in the README's contact list: " + l.href);
  assert.ok(l.hint.length > 0);
}
assert.equal(SUPPORT_TEXT.button, "\u2665 How to support me");
assert.equal(SUPPORT_TEXT.lead, "The card nodes are free. If they save you time, this is how you can support the work:");
console.log("3 links, texts as in the issue");
```

- [ ] **Step 2: Run it to see it fail**

Run: `node tests/js/card_support.check.mjs`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Write `web/js/card_support.js`**

It must load in Node without a browser: nothing at the top level may touch `window` or `document`. Exports `SUPPORT_LINKS` (Patreon `https://patreon.com/AIKnowledgeCentral`, YouTube `https://www.youtube.com/@IntoTheLatent`, Newsletter `https://intothelatent.com/newsletter`, each with a hint of a few words as in mock-up 3), `SUPPORT_TEXT` and `supportBar(node)`. The bar is a full-width row: an empty left part (`left`) and, at the right end, the button. A click opens the panel under the button with the lead text and the three links as plain `<a target="_blank" rel="noopener">`; a click outside or Escape closes it; a second click on the button closes it. It never opens by itself and stores nothing. Take the look from `.nh .sup`, `.supa` and `SUPPORT` in mock-up 3.

- [ ] **Step 4: Write `web/js/card_composer.js`**

An extension as in `web/js/image_batch.js` (`app.registerExtension`, `beforeRegisterNodeDef`, `chainCallback(nodeType.prototype, "onNodeCreated", ...)`) for `ITLCardComposer`: add the bar as the node's first DOM widget (`node.addDOMWidget("card_support", "bar", supportBar(node).el, { serialize: false })`, moved to the top of `node.widgets`), and give the node a default width of 380.

- [ ] **Step 5: Run the checks**

Run: `node tests/js/card_support.check.mjs` and `python -m pytest -q`
Expected: the check prints its line; pytest passes (the guard reads the new `.js` files).

- [ ] **Step 6: Write the README chapter**

"## Card Maker" is a new chapter after the section "ITL Image Batch", with one section "### ITL Card Composer": what it is for (three sentences), the five starter layouts with one picture of five made cards (`assets/CardMaker-starters.jpg`, made from the cards of Task 5, at most 1600 px wide), how text is written (`**bold**`, `*italic*`, `{ember}`, `{3}`), the inputs and outputs as a table, and the layout file with its seven kinds as in the issue. Under "Credits & License": the fonts Cinzel, EB Garamond, Bebas Neue and Inter, under the SIL Open Font License, texts in `web/cards/fonts/`.

- [ ] **Step 7: Check on screen (BenQ)**

With the test ComfyUI of the shared file, do the five steps of "Check in the browser" of the issue. Note for the pull request what you saw at each step.

- [ ] **Step 8: Commit, push, open the pull request**

```bash
git add web/js/card_support.js web/js/card_composer.js tests/js/card_support.check.mjs README.md assets/CardMaker-starters.jpg
git commit -m "feat(cards): support bar on the Composer, README chapter"
gh auth switch --user Into-The-Latent
git push
gh pr create --base feature/card-maker --title "ITL Card Composer: a finished card from a layout file" --body-file <a file with the report>
```

The body names issue 1, the checks done on screen, the size of `web/cards/` in MB, and what is open.

---

### Task 8: Fixes from the review

Added on 2026-12-22, after Tasks 1 to 7 were built (pull request 32) and reviewed. Same branch, same pull request; no new one. Every point is decided; the reason is given in a sentence. The sample decks and layouts under `web/cards/` are **not** changed in this task.

**Files:**
- Modify: `nodes/card_core.py`, `nodes/card_draw.py`, `nodes/card_nodes.py`, `web/js/card_support.js`
- Modify: `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/test_card_nodes.py`, `tests/js/card_support.check.mjs`
- Modify, only if a card of it changes: `assets/CardMaker-starters.jpg`

**Interfaces:**
- Produces, new in `nodes/card_core.py`: `half_up(x: float) -> int`, `stat_part(text: str) -> float | None`.
- Changes behaviour, same signature: `parse_runs`, `split_paragraphs`, `fit_block`, `card_px`, `card_label`, `read_layout`.
- `tests/test_card_core.py` uses the measure `half_em(kind, text, px) = len(text) * px * 0.5`; every value below is worked out with it. An icon is `ICON_ADVANCE * px` = 21.4 px wide at 20 px.

Work part by part: write the tests of a part, see them fail, change the code, see everything pass, commit, push.

#### Part A: where a line breaks, and a long word

Reason: as built, a line can start with the full stop after a bold word or split two icons, and a word wider than its box is drawn at full size and cut.

- [ ] **A1: Add the cases to `tests/card_cases.json`, list `fit_block`** (they are read by the existing `test_fit_block`)

```json
{"text": "aaaa **bbbb**. cccc dddd eeee", "width": 90, "height": 100, "max_px": 20, "min_px": 20, "step": 0.25,
 "px": 20.0, "fits": true, "lines": [["aaaa "], ["bbbb", ". "], ["cccc "], ["dddd ", "eeee"]]},
{"text": "aa {ember}{ember}: bb", "width": 60, "height": 100, "max_px": 20, "min_px": 20, "step": 0.25,
 "px": 20.0, "fits": true, "lines": [["aa "], ["ember", "ember", ": "], ["bb"]]},
{"text": "aaaaaaaaaa bb", "width": 80, "height": 100, "max_px": 20, "min_px": 10, "step": 0.25,
 "px": 16.0, "fits": true, "lines": [["aaaaaaaaaa "], ["bb"]]},
{"text": "aaaaaaaaaaaaaaaaaaaa", "width": 80, "height": 100, "max_px": 20, "min_px": 10, "step": 0.25,
 "px": 10.0, "fits": false, "lines": [["aaaaaaaaaaaaaaaaaaaa"]]},
{"text": "aaaa\u00a0bbbb cc", "width": 50, "height": 100, "max_px": 10, "min_px": 10, "step": 0.25,
 "px": 10.0, "fits": true, "lines": [["aaaa\u00a0bbbb "], ["cc"]]}
```

And in `tests/test_card_core.py`:

```python
def test_marks_need_a_letter_right_inside_them():
    assert C.parse_runs("2 * 3 * 4") == [("text", "2 * 3 * 4")]
    assert C.parse_runs("** not bold **") == [("text", "** not bold **")]
    assert C.parse_runs("***Swift***") == [("bold", "Swift")]
    assert C.parse_runs("**Swift.** Deals *2*.") == [("bold", "Swift."), ("text", " Deals "), ("italic", "2"), ("text", ".")]


def test_fitting_a_block_skips_sizes_that_cannot_fit_and_finds_the_same():
    paragraphs = C.split_paragraphs("aaaa bbbb cccc\n*dddd*")
    calls = []
    def counting(kind, text, px):
        calls.append(px)
        return half_em(kind, text, px)
    r = C.fit_block(paragraphs, 100, 90, 2000, 10, 0.25, counting)
    assert (r["px"], r["fits"]) == (18.5, True)
    assert len(set(calls)) < 400            # not the 7,926 sizes from 2000 down
    assert C.fit_block([], 100, 90, 20, 10, 0.25, half_em) == {"px": 20.0, "fits": True, "lines": []}
```

- [ ] **A2: Run them to see them fail.** `python -m pytest tests/test_card_core.py -q`

- [ ] **A3: Change `nodes/card_core.py`**

1. **The marks.** A mark counts only when a character that is neither a space nor a star stands right inside it, on both sides. Three stars are bold (there is no bold italic font). Use this pattern, and number the groups in `_marked_parts` to match:
   ```python
   _INNER = r"([^\s*](?:.*?[^\s*])?)"
   _MARK = re.compile(rf"\*\*\*{_INNER}\*\*\*|\*\*{_INNER}\*\*|\*{_INNER}\*|" r"\{([^{}]*[^{}\s][^{}]*)\}")
   ```
2. **Only a space or a tab ends a word.** `_WORD = re.compile(r"[^ \t]+[ \t]*|[ \t]+")`; `_is_space`, `_word_starts` and `unit_width(ink=True)` test and strip `" \t"` only (no `str.isspace`, no bare `strip()`), and `split_paragraphs` strips `" \t"` from a line. So a non-breaking space keeps two words together, and Python and JavaScript agree on what a space is.
3. **Break between groups.** A group is the units up to and including the first one that ends with a space or tab; `**bbbb**.` and `{ember}{ember}:` are one group each. `_break_paragraph` walks the groups: a group that does not fit the rest of the line starts a new line; a group of spaces only is dropped at the start of a line. Only a group that is wider than the box by itself is placed unit by unit, as the old code placed every unit. The last-line rule stays as it is.
4. **A block also shrinks for its width.** In `fit_block`, a size fits when the height fits **and** no line is wider than `width` (`line_width`).
5. **Skip sizes that cannot fit.** At a size above `height / LINE_HEIGHT` one line is already too tall. With at least one paragraph, start at `tries = max(0, math.floor((top - height / LINE_HEIGHT) / step) - 1)` in place of 0; the sizes tried stay `top - tries * step`. Without paragraphs return `{"px": top, "fits": True, "lines": []}` at once.
6. **Add widths with a plain loop,** not with `sum()`: from Python 3.12 on `sum()` corrects rounding errors of floats, a JavaScript loop does not, and a `<= width` test could then choose another line break.

- [ ] **A4: Run everything.** `python -m pytest -q`. `test_a_word_wider_than_its_box_is_reported` in `tests/test_card_draw.py` may now find that its word fits after shrinking; give it a word that is wider than the box at `min` too, and keep its assertion.
- [ ] **A5: Commit and push.** `fix(cards): lines break only at a space, a long word makes the block shrink`

#### Part B: one way to round, a card's name, a stat

Reason: the browser twin of plan 02 must get the same numbers.

- [ ] **B1: Tests in `tests/test_card_core.py`**

```python
def test_whole_pixels_round_halves_up():
    assert [C.half_up(v) for v in (0.5, 1.5, 2.5, 412.5, 2.4999, -0.5)] == [1, 2, 3, 413, 2, 0]
    layout = C.read_layout({"format": "itl-card-layout", "size": {"width_mm": 69.85, "height_mm": 95.25}, "fields": []})
    assert C.card_px(layout, 150)[0] == 413          # 69.85 / 25.4 * 150 is exactly 412.5; round() gave 412


def test_a_card_label_is_one_line():
    assert C.card_label({"name": "Two\nLines  here"}, 0) == "Two Lines here"


def test_stat_part():
    assert [C.stat_part(v) for v in ("88", " 12 ", "7,5", "7.5", "0", "150", "-3")] == [0.88, 0.12, 0.075, 0.075, 0.0, 1.0, 0.0]
    assert [C.stat_part(v) for v in ("", "strong", "88%", "88/100", "1e3", "nan", "1.2.3")] == [None] * 7
```

- [ ] **B2: See them fail, then change `nodes/card_core.py`**
  - `half_up(x)` is `math.floor(x + 0.5)`. `card_px` uses it. No `round(` is left in `card_core.py`.
  - `card_label` turns every run of spaces, tabs and line breaks into one space and strips the ends (`re.sub(r"[ \t\r\n]+", " ", text).strip(" ")`).
  - `stat_part(text)`: the text is a number when it matches `^[ \t]*-?\d+(?:[.,]\d+)?[ \t]*$` (a decimal comma counts); the result is the number held between 0 and 100, divided by 100. Everything else is `None`.
- [ ] **B3: `draw_statbar` in `nodes/card_draw.py` uses `stat_part`.** A value that is not empty and gives `None` draws an empty bar and warns `self.warn_text("is not a number from 0 to 100")`. Extend `test_stat_bar_fill_is_the_value_between_0_and_100`: the value `"strong"` now gives exactly one warning of kind `"text"` whose message ends with `is not a number from 0 to 100`; `"7,5"` gives none.
- [ ] **B4: Run everything, commit, push.** `fix(cards): one rounding rule, one-line card names, stats that are no number are reported`

#### Part C: a layout that is wrong says where

Reason: issue 1, section 5 wants the part of the file and the reason named; today `"fill": "red"` stops the run only while a card is drawn, and without the field.

- [ ] **C1: Tests in `tests/test_card_core.py`**

```python
def _layout_with(**field):
    return {"format": "itl-card-layout", "size": {"width_mm": 63.5, "height_mm": 88.9},
            "fields": [{"kind": "shape", "box": [0, 0, 1, 1]}, {"kind": "text", "takes": "name", "box": [0, 0, 1, 0.1], **field}]}


@pytest.mark.parametrize("field, words", [
    ({"color": "red"}, ['field 2', '"color"', 'red']),
    ({"line": "#12"}, ['field 2', '"line"']),
    ({"fill": "linear-gradient(90deg, red, #fff)"}, ['field 2', '"fill"']),
    ({"colorBy": {"col": "type", "map": {"fire": "orange"}}}, ['field 2', '"colorBy"', 'orange']),
    ({"scale": 62}, ['field 2', '"scale"']),
    ({"scale": 0}, ['field 2', '"scale"']),
    ({"weight": 0}, ['field 2', '"weight"']),
    ({"max": -4}, ['field 2', '"max"']),
    ({"lineW": -1}, ['field 2', '"lineW"']),
    ({"cols": [0.5, -0.1]}, ['field 2', '"cols"']),
])
def test_a_wrong_value_in_a_field_names_the_field_and_the_key(field, words):
    with pytest.raises(ValueError) as e:
        C.read_layout(_layout_with(**field))
    assert all(w in str(e.value) for w in words), str(e.value)


def test_a_wrong_background_is_a_sentence():
    with pytest.raises(ValueError, match="background"):
        C.read_layout({**_layout_with(), "background": "white"})
```

- [ ] **C2: See them fail, then change `_read_field` and `read_layout`**
  - Every colour and fill is parsed when the layout is read, with the parser the drawing uses for that key (`parse_colour` or `parse_fill`; look in `nodes/card_draw.py` which one reads `color`, `line`, `border`, `fill`, `background`, and the values of the maps of `colorBy` and `fillBy`). The sentence is the one the parser gives, with the field and the key in front, in the style of the other sentences of `_read_field`: `The card layout has a problem in field 2 (name): "color": "red" is not a colour - ...`.
  - Ranges, each with a sentence that names the field, the key and what is allowed: `scale` above 0 and at most 2 (it is the text size as a part of the box height; 62 was meant as 0.62 and took 13 seconds); `weight` from 1 to 1000; `max` and `min` above 0; `lineW`, `borderW` and `radius` 0 or more; every number of `cols` 0 or more.
  - All five starter layouts still read (`test_starter_layouts_are_read`).
- [ ] **C3: Run everything, commit, push.** `fix(cards): a wrong colour or number in a layout names its field`

#### Part D: nothing vanishes without a word

Reason: a card that looks complete in the report but lacks a text is the worst kind of mistake for somebody who prints sixty of them.

- [ ] **D1: Tests in `tests/test_card_draw.py`** (use the helpers that file already has for a small layout and for drawing one card; `ink(picture)` below stands for "some pixel differs from the background")

  1. `test_a_line_in_a_narrow_box_is_drawn`: a `text` field with box `[0.1, 0.1, 0.12, 0.2]`, value `"7"`: the card has ink inside the box and there is no warning.
  2. `test_a_text_without_room_is_reported`: a `text` field with box `[0.1, 0.1, 0, 0.2]` (no width) and the value `"7"`: one warning of kind `"text"` ending with `is too long for its box`.
  3. `test_list_columns`: a `list` field with `"cols": [0.5, 0.3]` and the row `A | Fire | 30`: no warning, and there is ink in the right fifth of the box (the third cell got the rest, 0.2). With `"cols": [0.3, 0, 0.7]` and the same row: one warning ending with `is too long for its box` (the middle cell has no room). With `"cols": [2, 1, 1]`: no warning, and the ink of `30` ends inside the box (the widths were brought down to a sum of 1).
  4. `test_a_line_width_of_0_draws_no_line`: a `picture` field with `"line": "#000000", "lineW": 0` and a `shape` with `"border": "#000000", "borderW": 0`, both on a white card with a white fill: no black pixel anywhere.
  5. `test_a_small_max_is_kept`: a `textblock` with `"max": 10` and no `min`, a short text, at 300 dpi: the size used is at most 10 px. To see the size, patch `core.fit_block` for the test and read the `max_px` and `min_px` it gets: `(10, 10)`.
  6. `test_bold_words_are_never_lighter_than_their_field`: `Fonts.run_font(role, "bold", 40, 800)` and `Fonts.run_font(role, "text", 40, 800)` give the same width for `"Cinderwing"` with the role `title` of `creature-duel` (bold is the larger of 700 and the field's weight).

- [ ] **D2: See them fail, then change `nodes/card_draw.py`**
  - `cell`: a text that is not empty in a width of 0 or less warns `is too long for its box` before it returns.
  - `draw_text`: the space beside the line is `min(h * LINE_PAD, w * 0.12)` (none when centred, as now).
  - `draw_list`: with fewer than three numbers in `cols`, the missing columns share what is left of 1 in equal parts (nothing when none is left); more than three numbers: the first three; a sum above 1: all three divided by the sum. No default widths are added to given ones. Without `cols` the default stays `[0.3, 0.5, 0.2]`.
  - A default is used only when a key is missing or `null`, never because its value is 0: replace every `field.get(key) or default` for a number by a helper such as `_number(field, key, default)`. `lineW` or `borderW` of 0 draws no line.
  - `draw_textblock`: without `min`, the smallest size is the smaller of 14 and `max`.
  - Bold words: weight `max(BOLD_WEIGHT, weight or REGULAR_WEIGHT)`.
- [ ] **D3: Run everything, commit, push.** `fix(cards): no text or cell vanishes without a warning`

#### Part E: speed, stopping, odd pictures

- [ ] **E1: Tests**

```python
# tests/test_card_draw.py
def test_font_files_are_looked_up_per_card_not_per_measurement(monkeypatch):
    lay = C.read_layout((Path(D.CARDS_DIR) / "layouts" / "party-quiz.json").read_text(encoding="utf-8"))
    seen = []
    real = os.path.isfile
    monkeypatch.setattr(os.path, "isfile", lambda p: (seen.append(str(p)), real(p))[1])

    def lookups(words):
        seen.clear()
        draw(lay, {"category": "NATURE", "id": "014", "question": "word " * words, "answer": "x"})
        return len([p for p in seen if p.lower().endswith((".ttf", ".otf"))])

    assert lookups(60) == lookups(5)          # as built, 60 words asked the disk thousands of times more often
```

`draw`, `C`, `D` and `os` are what the file has; import `Path` if it is missing. In `tests/test_card_nodes.py` (ComfyUI environment):

  1. `test_a_one_channel_picture_can_be_wired`: `art=torch.rand(1, 32, 32, 1)` with the starter `creature-duel` runs and gives cards.
  2. `test_a_run_can_be_stopped`: patch the interrupt check the node calls so that it raises on its second call; `execute` with a deck of three cards raises that exception, and `render_card` (patched to count) ran exactly once.

- [ ] **E2: See them fail, then change the code**
  - `Fonts` in `nodes/card_draw.py` keeps the path of a role and style once found; `get` looks at its font cache before anything touches the disk.
  - `_wired_pictures` in `nodes/card_nodes.py`: `i.float().cpu()` before NumPy; a picture with one channel is repeated to three.
  - `execute` in `nodes/card_nodes.py`: before each card, ComfyUI's interrupt check; after each card, one step of a progress bar. Look the two up in `E:\AI\ComfyUI\comfy\model_management.py` (`throw_exception_if_processing_interrupted`) and `E:\AI\ComfyUI\comfy\utils.py` (`ProgressBar`) and use them as that code defines them. Only `card_nodes.py` may import ComfyUI.
- [ ] **E3: Run everything** (system Python, then the ComfyUI environment runner of the shared file), **commit, push.** `fix(cards): fonts found once, a run can be stopped, one-channel pictures`

#### Part F: the support panel

Reason: the support button is the owner's most important point, and its behaviour has no test; near the lower edge of the window the panel opens out of sight.

- [ ] **F1: Extend `tests/js/card_support.check.mjs`** with a small stand-in for `document` and `window` (elements with `children`, `style`, `addEventListener`, `removeEventListener`, `getBoundingClientRect`, `contains`; listeners kept in a list so they can be counted and fired). A reviewer's stub of this kind is in `C:\Users\Little God\AppData\Local\Temp\claude\s\806006330053\scratchpad\review01\`; read it and take what is useful. The check asserts, for a bar made by `supportBar(node)`:
  1. no panel before a click; one panel after a click on the button; none after a second click;
  2. open, then a click outside: none; open, then Escape: none;
  3. two bars: opening the second closes the first, so there is never more than one panel;
  4. open, then the node is removed (`node.onRemoved()`): none, and no listener of the bar is left on `document` or `window`;
  5. with the button's lower edge at 860 in a window 900 high and a panel 200 high, the panel's top is above the button (`top + 200 <= button top`); with the button at 100 it is below it.
  The check ends with one line, `card_support: N checks passed`, in place of the line it prints now.
- [ ] **F2: See it fail on point 5, then change `web/js/card_support.js`:** the panel opens upwards when it has no room below the button and has room above.
- [ ] **F3: Run all `node tests/js/*.check.mjs` and `python -m pytest -q`, commit, push.** `fix(cards): the support panel opens upwards near the lower edge, with a check of its behaviour`

#### Part G: close the task

- [ ] **G1: Draw the five README cards again** as Task 7 did. Replace `assets/CardMaker-starters.jpg` only if a card differs from the picture that is there; say in the report which cards changed and why.
- [ ] **G2: Check on screen (BenQ)** with the test ComfyUI of the shared file: the five starters still give their cards in one run (step 1 of the issue's "Check in the browser"); the support panel opens, closes on a click outside and on Escape, and opens upwards when the node sits at the lower edge of the window; a deck with the rules text `When it enters it gains **Swift**, and each {ember}{ember}: deals 2.` shows no line that starts with a comma or a colon and no pair of icons split over two lines.
- [ ] **G3: Add a comment to pull request 32** (`gh pr comment 32 --body-file <file>`) that lists what this task changed, with the test output. Do not open a new pull request and do not merge.

**Not in this task:** the wording of the sample decks (a question for the owner); the memory estimate; anything in `web/cards/`; the JavaScript twin (plan 02).

---

### Task 9: After the second review (done)

A record, not work to do: Task 8 was built and reviewed again on 2026-12-22, and the planning session made these changes itself, each with its test first. Where this differs from Task 8, this is what the code does.

- **The pattern of A3.1 was wrong.** It took the longest match when a mark held a single character, so `Deal **2** damage to **each** enemy` became one bold run with visible stars. A mark now ends at the first place it can. A mark inside the other kind is dropped and the outer one wins (`*Deals **2** damage.*` is italic as a whole). The patterns name their characters, with no `\s` and no `.`, and were run in Node against the cases. They are `_EDGE`, `_BOLD3_SRC`, `_BOLD_SRC`, `_ITALIC_SRC`, `_ICON_SRC` in `nodes/card_core.py`; the cases are the list `parse_runs` in `tests/card_cases.json`.
- **A3.3 and A3.4 left a gap.** A bold word wider than the box was broken from the full stop after it, each part fitted, and the size counted as fitting. `fit_block` now takes the largest size at which no group had to be broken, and only when no size down to `min` allows that, the largest size that fits with a broken group. `_break_paragraph` gives `(lines, torn)`.
- **The owner's decision on the samples** ("reword them"): see the milestone file, "Sample wording of our own". The monster deck is `wild-drakes`.
- **Smaller ones:** a cost written without braces is reported (`3 ember`), empty braces are not (`{[cost]}` with an empty column); a text block holding only a non-breaking space is empty; a fourth cell in a list row and words in a box wholly outside the card are reported; opening a support panel closes the one that is open, also without a mouse.
- **After the third review** (it read the points above and checked the node on the BenQ): a mark inside the other kind may touch the outer mark's edge (`**Pay *one***`, `*She said **no***`), and bold words do not run over another pair of stars; the outer patterns are `_OUTER_BOLD_SRC` and `_OUTER_ITALIC_SRC`, tried in the order three stars, italic, bold, icon, and they gave the same runs in Python and in Node for 40,000 random texts. Warnings ask `field_filled(field, card)`, so a pattern whose columns are all empty says nothing; a turned field is judged by where it ends up. The three sample frames had a checkerboard painted into their corners, which showed on every card with square corners: painted over with the frame's own colours. The credit line of `creature-duel` sits in the plate that the ember and the dawn frame share and is hidden on a card without stats, whose frame has no plate.
- **Tests added for what had none:** a tab as a place to break, stripping only space and tab from a paragraph, widths added one by one, a size just below the first one tried (`aa` in a box 36 high gives 30.0), no space beside a centred line, an empty `cols` list, more than three numbers in `cols`, a click without `pointerdown`.
