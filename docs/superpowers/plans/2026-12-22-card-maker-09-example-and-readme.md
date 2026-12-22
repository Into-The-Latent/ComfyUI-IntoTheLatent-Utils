# Example Workflow and README Chapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One example workflow that walks through the five steps of making a deck and runs on a fresh install, a sixth starter layout for a card back, and the README chapter "Card Maker" put in order.

**Architecture:** No node changes. The example is built in a running ComfyUI and saved from it, so it has the form the current front-end writes. The card back is made by a second Card Composer with the starter layout `card-back`, so the example needs no file in ComfyUI's input folder.

**Tech Stack:** ComfyUI's front-end (the graph is built through its own API in the page), Markdown.

**Spec:** `docs/issues/2026-12-22-card-maker-9-example-and-readme.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

**Branch:** `feature/card-example-readme`, cut from the milestone branch `feature/card-maker`. **Needs:** plans 01 to 07 merged (issues 1 to 7). Plans 11, 12, 08 and 10 may be merged or not; the chapter gets their sections when they are.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- The example runs as it is on a fresh install of the pack: no model, no other custom node, no file to fetch, **no Load Image** (that node needs a file in ComfyUI's `input` folder).
- The example is saved from a running ComfyUI, not written by hand, and loaded once more before it is committed.
- Group titles: `1 Layout`, `2 Pictures`, `3 Cards`, `4 Compose`, `5 Print`.
- This plan changes no node. A fault in a node that a check here finds is fixed in this pull request and named in it.
- README pictures go to `assets/`, at most 1600 px wide, JPEG.

## Review Focus

1. The example opened in a ComfyUI that already has other workflows open, and opened twice: it loads without a missing-node notice, and its nodes do not pick up layouts or decks of the other tab. Task 2.
2. A first run on a machine without any layout or deck saved (an empty `user/default/itl/cards/`): everything comes from the workflow itself and the pack's `web/cards/`. Task 4.
3. The example after a ComfyUI restart, and after the pack folder is named differently (`ComfyUI-IntoTheLatent-Utils` from git, `comfyui-intothelatent-utils` from the Manager): fonts and sample pictures are still found. Task 4.
4. Names in the README that drifted from the build: every button, input and file name the chapter mentions exists with that spelling. Task 3.
5. The example file's size: no embedded pictures; under 200 KB. Task 2.

## File Structure

| File | Does |
|---|---|
| `web/cards/layouts/card-back.json`, `web/cards/decks/card-back.json` | The sixth starter and its one-card deck (new) |
| `Examples/Card Maker by Into The Latent.json` | The example (new) |
| `tests/test_card_draw.py`, `tests/test_card_example.py` | Tests (modify, new) |
| `README.md`, `assets/CardMaker-*.jpg` | The chapter and its pictures (modify, new) |

---

### Task 1: The starter layout for a card back

**Files:**
- Create: `web/cards/layouts/card-back.json`, `web/cards/decks/card-back.json`
- Test: `tests/test_card_draw.py`

**Interfaces:**
- Produces: a starter `card-back` (two borders on a dark gradient, one line of text that takes the column `game`), which the Composer's `starter` list picks up by itself.

- [ ] **Step 1: Extend the test**

In `tests/test_card_draw.py`, add `"card-back": "card-back"` to `DECKS`, so `test_every_starter_makes_its_sample_cards_without_a_report` covers it.

- [ ] **Step 2: Run it to see it fail**

Run: `python -m pytest tests/test_card_draw.py -q`
Expected: FAIL, the layout file is missing.

- [ ] **Step 3: Copy the two files**

From `E:\AI\ideas\trading-card-game-with-comfyui\11_milestone\starter-files\layouts\card-back.json` and `...\decks\card-back.json`, unchanged.

- [ ] **Step 4: Run the tests**

Run: `python -m pytest -q`
Expected: all passed. Read the made card once as a picture: a dark card with a gold border and the words "LATENT REALMS".

- [ ] **Step 5: Commit**

```bash
git add web/cards/layouts/card-back.json web/cards/decks/card-back.json tests/test_card_draw.py
git commit -m "feat(cards): a starter layout for a card back"
```

---

### Task 2: The example workflow

**Files:**
- Create: `Examples/Card Maker by Into The Latent.json`
- Test: `tests/test_card_example.py`

**Interfaces:**
- Consumes: the four card nodes as merged.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_card_example.py
import json
from pathlib import Path

EXAMPLE = Path(__file__).resolve().parent.parent / "Examples" / "Card Maker by Into The Latent.json"


def test_the_example_holds_the_five_steps_and_nothing_foreign():
    flow = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    types = [n["type"] for n in flow["nodes"]]
    assert types.count("ITLCardLayout") == 1 and types.count("ITLCardDeckbuilder") == 1
    assert types.count("ITLCardComposer") == 2 and types.count("ITLCardPrintSheet") == 1
    allowed = {"ITLCardLayout", "ITLCardDeckbuilder", "ITLCardComposer", "ITLCardPrintSheet", "Note", "MarkdownNote", "PreviewImage"}
    assert set(types) <= allowed, set(types) - allowed
    assert sorted(g["title"] for g in flow["groups"]) == ["1 Layout", "2 Pictures", "3 Cards", "4 Compose", "5 Print"]
    assert EXAMPLE.stat().st_size < 200_000 and "data:image" not in EXAMPLE.read_text(encoding="utf-8")


def test_the_example_is_wired_as_the_milestone_says():
    flow = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    by_id = {n["id"]: n for n in flow["nodes"]}
    wires = set()
    for link in flow["links"]:
        link = link if isinstance(link, list) else [link["id"], link["origin_id"], link["origin_slot"], link["target_id"], link["target_slot"]]
        source, target = by_id[link[1]], by_id[link[3]]
        wires.add((source["type"], source["outputs"][link[2]]["name"], target["type"], target["inputs"][link[4]]["name"]))
    for wire in [("ITLCardLayout", "layout", "ITLCardDeckbuilder", "layout"), ("ITLCardLayout", "layout", "ITLCardComposer", "layout"),
                 ("ITLCardDeckbuilder", "deck", "ITLCardComposer", "deck"), ("ITLCardComposer", "cards", "ITLCardPrintSheet", "cards"),
                 ("ITLCardLayout", "layout", "ITLCardPrintSheet", "layout"), ("ITLCardComposer", "cards", "ITLCardPrintSheet", "back")]:
        assert wire in wires, wire
```

- [ ] **Step 2: Run it to see it fail**

Run: `python -m pytest tests/test_card_example.py -q`
Expected: FAIL, the file does not exist.

- [ ] **Step 3: Build the workflow in the test ComfyUI**

With the test ComfyUI and the browser of the shared file, by a script in the scratchpad that works in the page through ComfyUI's own graph API (make the nodes, set their widgets, wire them, add the groups and notes), then takes `app.graph.serialize()` and writes it to the file. What it holds, left to right:

| Group | Nodes | The note in it |
|---|---|---|
| `1 Layout` | ITL Card Layout, showing `creature-duel` | "Where things sit on the card. Drag a box, or open another starter with Open." |
| `2 Pictures` | a note only | "Your art, icons and frames come from your own picture workflows. Save them into three folders and pick those in step 3 with 'Choose folder…'. Until then the cards use the sample pictures of the pack." |
| `3 Cards` | ITL Card Deckbuilder with the sample deck `latent-realms` | "One row per card. Type, or read a CSV with Import. 'Make this card' makes the chosen card again in about 2 seconds." |
| `4 Compose` | ITL Card Composer (`make`: all cards, `save_to`: `cards/[deck]`) | "ComfyUI's Run makes all cards and saves them under their names into output/cards/." |
| `5 Print` | ITL Card Print Sheet (A4, 3 mm gap, short marks, back pages, one PDF); a second ITL Card Composer with `starter`: `card-back`, its `cards` wired into `back` | "Nine cards a page with cut marks, as a PDF or as pictures. The back is any picture you wire into 'back'; here a second Composer makes it." |

The groups carry one colour each. The Layout node's `layout` goes to the Deckbuilder, the first Composer and the Print Sheet; the Deckbuilder's `deck` to the first Composer.

- [ ] **Step 4: Load it again and run it**

In a fresh page of the test ComfyUI: load the saved file, queue once. Expected: three card files and `print.pdf` (two pages: fronts and backs) under the test ComfyUI's `output/cards/latent-realms/`, and no red node. Do it once more with a second workflow open in another tab (Review Focus 1).

- [ ] **Step 5: Run the tests**

Run: `python -m pytest -q`
Expected: all passed.

- [ ] **Step 6: Commit**

```bash
git add "Examples/Card Maker by Into The Latent.json" tests/test_card_example.py
git commit -m "feat(cards): example workflow, the five steps of making a deck"
```

---

### Task 3: The README chapter

**Files:**
- Modify: `README.md`
- Create: `assets/CardMaker-example.jpg` (and any `assets/CardMaker-*.jpg` the earlier plans did not bring)

- [ ] **Step 1: Put the chapter in order**

"## Card Maker" stands after the section "ITL Image Batch". Its parts, in this order:
1. **What it is for:** four sentences, and the picture of five different cards (`assets/CardMaker-starters.jpg` of plan 01).
2. **The five steps:** the table of Task 2 in words, with a picture of the example workflow (`assets/CardMaker-example.jpg`, a screenshot of the whole workflow from Task 2) and the line that it is in `Examples/`.
3. **How the nodes are wired:** the picture of the milestone file.
4. The node sections as the earlier plans wrote them, in the order Layout, ("A frame that fits" when plan 08 is merged), Deckbuilder, Composer, Print Sheet. Read each against the build and correct what drifted.
5. **Files and folders:** the tree under `ComfyUI/user/default/itl/cards/` and under `ComfyUI/input/itl_cards/`, and what Export and Import are for.
6. **Why the text is not drawn by AI:** three sentences from the test of 2026-12-17: a text model spelled plain words right, but it wrote costs as words, garbled icons inside text, changed the frame from seed to seed, and a typo meant a new card.
7. **Rights:** one sentence: the rules of a game are free to use; the look, symbols and names of a published game are not.

- [ ] **Step 2: Check every name**

For each button, input, output and file name in the chapter: find it in the code (`grep` in `nodes/` and `web/js/`). List what did not match and how it was resolved (Review Focus 4).

- [ ] **Step 3: Commit**

```bash
git add README.md assets
git commit -m "docs(cards): the Card Maker chapter in order"
```

---

### Task 4: The check on a fresh install, the pull request

- [ ] **Step 1: A fresh install**

A second test ComfyUI base folder with nothing in `user/` and `input/`, the pack as the only custom node, once under the folder name `ComfyUI-IntoTheLatent-Utils` and once as `comfyui-intothelatent-utils` (two junctions). In each: load the example, queue once; the four steps of "Check" of the issue. Restart the test ComfyUI and queue again.

- [ ] **Step 2: Push and open the pull request**

```bash
gh auth switch --user Into-The-Latent
git push -u origin feature/card-example-readme
gh pr create --base feature/card-maker --title "Card Maker: example workflow and README chapter" --body-file <a file with the report>
```
