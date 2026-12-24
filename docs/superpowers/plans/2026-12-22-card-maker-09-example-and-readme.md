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

## Brought in line with plans 01 to 08 and 11 to 13

Written on 2026-12-24, after plan 08 was merged, from the code as it is. **Where this section and a task below differ, this section counts.** Every point is decided.

### Task 1: the sixth starter

**1. The two files are copied unchanged.** Checked on 2026-12-24: `card-back.json` (layout and deck) of `E:\AI\ideas\trading-card-game-with-comfyui\11_milestone\starter-files\` is read by today's `read_layout` and `read_deck` and gives a card of 750 x 1050 px without a warning: a dark gradient, two gold borders, "LATENT REALMS" in Cinzel.

**2. The list of starters is pinned in more places than Task 1 names.** A sixth starter needs all of these, in one commit:
- `STARTERS` and `STARTER_DECKS` in `web/js/card_core.js` (a check compares them with the files in `web/cards/layouts` and `web/cards/decks`);
- `STARTERS` in `tests/test_card_core.py`, and `DECKS` in `tests/test_card_draw.py` (the plan has this one);
- the README's "five starters" and "five sample decks" (the sentence about Open in "ITL Card Layout", the one about Open in "Your decks are files", the caption of the picture, the row `starter` of the Composer's inputs): six, of which one is a card back;
- the picture `assets/CardMaker-starters.jpg` shows five cards and stays; its caption says "five of the six".
- The Composer's `starter` list is made from the files and follows by itself; `card-back` stands in it and in the Layout editor's "Open" beside the others.

**3. The card back has no picture field and one text.** Its deck has one card. Whatever lists "the sample cards of a starter" (the Composer without a deck, the Layout editor's sample) must work with one card; the test of every starter covers the drawing.

### Task 2: the example

**4. The Print Sheet as built (plan 07).** Its inputs: `cards`, `layout`, `deck`, `back`, `paper`, `paper_width_mm`, `paper_height_mm`, `margin_mm`, `gap_mm`, `cut_marks`, `mark_length_mm`, `mark_width_mm`, `mark_colour`, `backs` (`no back pages` / `a back page after each page`), `save_pdf`, `save_pages`, `save_cards`, `file_name`, `card_file_name`. The example also wires the Deckbuilder's `deck` into the sheet's `deck` (copies, and the names of single cards): add `("ITLCardDeckbuilder", "deck", "ITLCardPrintSheet", "deck")` to the test's wires.

**5. The second Composer, for the back,** gets `save_to` empty: it would write `cards/card-back/...` beside the deck's cards otherwise. Its `starter` is `card-back`, nothing is wired into its `layout` and `deck`.

**6. What a run of the example writes:** the sample deck `latent-realms` has three cards. In `output/cards/latent-realms/`: three card files from the Composer and `print.pdf` with two pages (one of fronts, one of backs). Read the PDF's page count and size with Windows' own reader (`drafts\proto\readpdf.ps1` in the idea's folder, PowerShell 5.1).

**7. The example is saved as the front-end itself saves a workflow.** Build it by script through the graph API in the headless page, then take the text the front-end writes for "Save" or "Export" (find that call in the installed front-end; `app.graph.serialize()` alone can lack what a saved file has). Load the file again in a fresh page before it is committed, in both node designs.

**8. The sketches and the checks must be right in the example:** after one run of the whole example the Deckbuilder's chips say "checked by the last run" (the back's Composer has another layout and says nothing about the deck's cards), the Print Sheet's sketch shows three numbered boxes and a page of backs, and no node shows a yellow note.

**9. The frame of plan 08** has no place in the example (it needs an image model); the README's chapter points to its section.

### Task 3: the README chapter

**10. The chapter is there** (`## Card Maker`: Layout with "A frame that fits", Deckbuilder, Composer, Print Sheet, and their parts). This task adds the parts around them (what it is for, the five steps, how the nodes are wired, files and folders, why the text is not drawn by AI, rights) and reads every section against the build. Bold and italic together (plan 13) and the print sheet's PDF (plan 07) are described already: check them, do not write them anew.

**11. "Check every name" is a script, not a reading:** take every word in backticks and every button name in bold from the chapter and look for it in `nodes/` and `web/js/`; the report lists what was not found and what was done about it.

**12. Pictures** are screenshots of the headless browser, cut, at most 1600 px wide, JPEG. There are `CardMaker-layout.jpg`, `CardMaker-place.jpg`, `CardMaker-starters.jpg`, `CardMaker-writing.jpg` and `CardMaker-frame.jpg`. New: `CardMaker-example.jpg`, and one of the Print Sheet with its sketch and a made page if there is none.

### Task 4: the fresh install

**13. Two base folders, one junction each,** never two junctions to the pack in one ComfyUI. Each is removed with `cmd /c rmdir`, never with a recursive delete. The pack's folder name in the second is `comfyui-intothelatent-utils`: fonts, sample pictures and starter files must be found by both names (the page builds their addresses from the extension's own address: check `assetUrl` in `web/js/card_ui.js`).

**14. Checks on screen run without a window,** in both node designs.

### Review Focus, added

6. A sixth starter that is listed in one place and not in another: the Layout editor's "Open", the Composer's `starter`, the checks. Task 1.
7. The example opened on a machine where the user already saved a layout or a deck named like a starter (`creature-duel`): the example's nodes show the workflow's own layout and deck, not the user's file. Task 2.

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

---

## How the plan ended

Built on 2026-12-24 as written (pull request 43), with these differences, all accepted:
- `.gitignore` ignored `Examples/` as a whole; it now ignores everything in it but the example of this plan.
- The notes of the example are `MarkdownNote` nodes with their text as a heading, so they can be read at the zoom the file opens with.
- The fresh install was tried in two new base folders, one per folder name of the pack, each also after a restart.
- `assets/CardMaker-layout.jpg` was taken again: the old picture lacked the card size, the bleed and the frame settings.

**The review** (a fresh reviewer on the whole pull request) found no fault in the code and ten in the text: places where a newcomer who follows the README ends up with something else than it says. Fixed by the session itself, checked with the tests and in the browser in both node designs (the example loaded and run, the notes still fit):
- Another starter needs its own sample deck, or the cards stay empty while every chip is green. The five steps say it, and the table of the starters names the deck of each.
- A picture in `back` alone makes no back page: `backs` starts as `no back pages`. The README says it in four places, and **the node says it too**, in its sketch and in the report of a run: `A picture is wired into "back", but "backs" says "no back pages": no back page is made.` It is silent with `save_cards` on, where the back is saved once.
- A back from a second Composer needs `with bleed` there as well, or its border lies close to the cut.
- Choosing a folder changes no card by itself; "nine cards a page" holds for poker cards on A4 at cut size; "Make this card" leaves the PDF as it was; where the example file is; how to change the name of the sample game on the fronts and on the back; five smaller sentences.
- A test more: the two copies of the values in the example agree, and the file holds no path of a machine.

**Known and left:** a layout opened without its deck shows green chips over empty cards (two grey lines name the other layout and the unused columns); the picture `assets/CardMaker-example.jpg` shows the notes of steps 1 and 5 with their first wording; ComfyUI's Templates window lists the example on Windows only, because it looks for a folder `examples` and ours is `Examples` (the owner's choice of the folder is open); the statements of the chapter on reading folders again, CSV and Excel, the writing buttons, placing a picture and own sizes were compared with the code, not tried again in a run; what the Manager offers somebody who opens the example without the pack was not tried.

**After the merge, 2026-12-24:** the example moved from `Examples/` to `example_workflows/`, on the owner's word. ComfyUI lists the
workflows of a pack in its Templates window from a folder named `example_workflows` (`app/custom_node_manager.py`); `Examples` was
found on Windows only, where capitals do not count. `.gitignore` ignores `Examples/` as a whole again, as before this plan. Where
the text above says `Examples/`, read `example_workflows/`.
