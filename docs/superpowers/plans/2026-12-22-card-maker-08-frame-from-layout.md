# A Frame From the Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Layout node gives out a flat sketch of the card and the frame's panels as boxes for the ITL Ideogram 4 Prompt Builder, so an image model draws a frame whose panels sit where the layout puts the text.

**Architecture:** Which field is a plate, a window or a badge is a setting per field with a default by kind. `nodes/card_frame.py` turns the layout into panels and into the caption the Prompt Builder reads, using the pack's own `nodes/layout_formats.py` (never a second copy of that format); `web/js/card_frame.js` is its twin. `nodes/card_draw.py` draws the sketch. The Layout node gets two more outputs and a button that fills a Prompt Builder in the same workflow.

**Tech Stack:** Python, Pillow, ES modules, the pack's `layout_formats` in both languages.

**Spec:** `docs/issues/2026-12-22-card-maker-8-frame-from-layout.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`, then the section "Brought in line" below: where it and a task differ, it counts.

**Branch:** `feature/card-frame-from-layout`, cut from the milestone branch `feature/card-maker`. **Needs:** plan 02 merged.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- No AI inside the card nodes: the frame is made by the user's picture workflow.
- The field's setting is the key `frame` with one of `plate`, `window`, `badge`, `none`; its words are the key `frameWords`; the sentence for the whole frame is the layout's key `frameWords`.
- Defaults by kind: `text`, `textblock`, `list`, `statbar` are a plate; a `picture` with `cover` is a window; `icons` is a badge; a `shape` and a `picture` with `fill` are none.
- The sketch: the card's proportions, the longer side 1568 px, both sides multiples of 32; ground `#808080`, plates `#e8e0cc`, windows `#000000`, badges `#e8e0cc` with a line of `#202020`; no text.
- A hidden field is in neither output.
- One change to shipped code: a single line in `web/js/ideogram4_prompt_builder.js` that puts the builder's own import on its node. Nothing else in that file is touched.

## Review Focus

1. A layout with no panel at all (only shapes), or with every field hidden: the sketch is the plain ground, `frame_boxes` is a caption with no elements, and the button says there is nothing to send. Task 1 and Task 3.
2. Panels that overlap or reach past the card: boxes are held to the card and to the 0 to 1000 grid; overlapping panels are still separate. Task 1.
3. Words with quotes, line breaks or braces in "What it looks like": they arrive in the caption as text and do not break its JSON. Task 1.
4. A workflow with no Prompt Builder, with two, or with a MOSS builder only: a sentence; the one wired to `frame_boxes`, else a question which; MOSS is named as not built yet. Task 3.
5. A very wide or very tall card (20 x 300 mm): the sketch keeps its proportions as far as multiples of 32 allow and neither side falls below 64 px. Task 1.

## Brought in line with plans 01 to 07 and 11 to 13

Written on 2026-12-23, after plan 13 was merged (`21fdb95`), from the code as it is. **Where this section and a task below differ, this section counts.** Every point is decided. Plan 07 is merged (`1c643a4`): the Print Sheet finds the Layout node's text at its first output, as the Deckbuilder and the Composer do.

### What was checked and holds

- `nodes/layout_formats.py` has `norm_bbox`, `ideogram_scene`, `build_ideogram(boxes, scene, *, coord_mode, bbox_order, width, height)` and `parse_ideogram(cap) -> (boxes, scene)`; `web/js/layout_formats.js` has `normBbox`, `ideogramScene`, `buildIdeogram`, `parseIdeogram`. The plan's calls fit them.
- The starter layout `creature-duel` has its fields in the order the tests of Task 1 assume: 0 the frame (a picture with `fit: "fill"`), 1 art, 2 name, 3 cost (icons), 4 type, 5 rules, 6 `[power] · [guard]`, 7 the footer. So the seven panels of the test are right, and `fields[2]`, `[5]`, `[6]` are the name, the rules and the stats.
- A hidden field has the key `hide` (`field_shown` of `nodes/card_core.py`).
- The Prompt Builder's widgets `width` and `height` take 64 to 16384 in steps of 16; the sizes of the sketch are multiples of 32.

### Task 1

**1. The name of a panel** is `name`, else `label`, else `takes`, else the kind: the words the drawings use in their warnings (`_Card.warn`, `warn` in `web/js/card_draw.js`). The Layout editor's own `fieldName` ends in a word of its list `KIND_LOOK`, which Python does not have; a panel's name is for tests and for the names in the flat sketch, where the editor may show its own word.

**2. What a workflow can hold is held.** `frame` that is none of the four words counts as the default of the kind (the plan says so). `frameWords` of a field and of the layout: read with the text helper the layout reader uses for other texts, blanks at the ends cut (with `strip_chars`/`stripChars`, never a pattern that ends in `+$`: the shared file says why), cut to 300 characters (`MOST_FRAME_WORDS = 300` in `nodes/card_frame.py` and its twin). A value that is no text counts as empty. Reason: a layout comes from files and from saved workflows.

**3. `read_layout` keeps the three new keys** (checked on 2026-12-23: a field's `frame` and `frameWords` and the layout's `frameWords` come back from the reader as they went in). Add them to the test "a layout written and read again is the same, unknown keys kept" in both languages. The layout's stamp (`card_stamp({"layout": text})`) is of the text and needs nothing.

**3b. The numbers of Task 1's tests were run against the code as it is** (a prototype of `panel_kind`, `frame_panels`, `sketch_size` and `frame_caption` with the real `card_core` and `layout_formats`): the seven panels of `creature-duel`, the sizes 1120 x 1568, 1568 x 1120, 928 x 1568 and 96 x 1568, the held box `[0, 0.9, 0.3, 0.1]`, and a caption that `parse_ideogram` reads back with no difference at all.

**4. A caption with no panel** has `compositional_deconstruction.elements == []`, as the test says; `build_ideogram` gives that by itself.

**5. The JavaScript checks are a ninth file,** `tests/js/card_frame.check.mjs`; the loop `for f in tests/js/*.check.mjs` runs it. Say "nine" in the README or the shared file where "eight" is said of them, if anywhere.

### Task 2

**6. The Layout node reads its layout now, where it only handed the text on.** `execute` gives the text unchanged as its first output (the Composer's and the Deckbuilder's stamps are made of that text; do not write it anew), then the sketch and the boxes made from `read_layout(text)`. A text that cannot be read raises the reader's own sentence in the Layout node, where the Composer said it before. The test of plan 02 that takes one output takes the first of three.

**7. The sketch as a tensor:** a float batch of one picture, `(1, height, width, 3)`, values 0 to 1, made as the Composer makes its batch. The tests of the node run inside ComfyUI's environment (`tests/test_card_nodes.py`, the runner script); `tests/test_card_frame.py` and the sketch test in `tests/test_card_draw.py` run in the plain `python -m pytest -q`.

**8. Saved workflows keep working:** the two outputs are added behind `layout`. Nothing that looks for the Layout node's output by its place (the Deckbuilder, the Composer, after plan 07 the Print Sheet) changes.

### Task 3

**9. The Prompt Builder's `loadCaption(cap)` takes `{ obj, format }`** (what its `tryParseCaption` gives) **and replaces what the builder holds:** its boxes and the fields of the scene. So:
- `_itlLoadCaption` is called with `{ obj: frameCaption(layout), format: "ideogram" }`.
- A builder that already has boxes (`builder._boxes?.length`) is asked first, with the question the card pages use (`ask` of `web/js/card_ui.js`): `Replace the <n> boxes of the Prompt Builder?`, answers `Replace` and `Cancel`. Reason: the boxes there can be the user's own work.
- The hook line stands in the per-node part of `web/js/ideogram4_prompt_builder.js`, so the MOSS builder (the same file, another `spec`) gets it too. The button still takes only nodes of the type `ITLIdeogram4PromptBuilder`; MOSS stays out of scope, and the sentence of the plan says so.
- The builder's `width` and `height`: set the widget's value and call its `callback`, as the builder's own `setWidgetVal` does. A widget whose input is wired is left alone, and the sentence after sending says `The Prompt Builder's width and height come through a wire: set them to <w> x <h> there.`

**10. The settings follow the Layout editor's ways:** two rows in `drawSettings` made with its `row` and `select` helpers, an edit goes through the editor's own way to change a field (one step of undo per change, a typed text as the other text rows do it), and the default is never written into the layout (the key is removed when the choice is the default of the kind, or the words are empty).

**11. The flat sketch in the editor** is drawn by the page from `framePanels` with the colours of Global Constraints (`.itl-card-layout-card.flat` is there; its boxes get the panel colours in place of the kind colours, and a field that is no panel is not drawn). The names are written by the page. Nothing of the page's sketch goes to Python: the output is `render_sketch`.

**12. Nothing is built anew on an event the user did not cause, every text goes into the page with `textContent`, and the button's sentences stand in the editor's status line** (plans 06 and 12).

### Task 4

**13. Checks on screen run without a window** (shared file, "How to check on screen", point 7), in both node designs. Steps 3 and 5 of the issue need Ideogram 4.6 and a Qwen edit model: they are NOT run by the builder, no model is looked for and nothing is downloaded; the report names them as two steps for the owner. In their place: the boxes that arrive in the Prompt Builder are read back from its node (`_boxes`) and compared with `frame_panels`, and the sketch that the node gives is saved through a Preview or Save Image node and its tones are read at the middle of a plate, of the window and of the ground.

**14. The README picture** `assets/CardMaker-frame.jpg` is a screenshot of that check (the Layout node with the flat sketch on, beside the Prompt Builder with the boxes), cut and saved as the other `assets/CardMaker-*.jpg` were.

### Review Focus, added

6. A Prompt Builder that already holds boxes: nothing is replaced without the question. Task 3.
7. Words with HTML in "What it looks like" and in "The frame as a whole": shown as text in the editor and in the Prompt Builder. Task 3.
8. A layout text that cannot be read: the Layout node says the reader's sentence; the Composer behind it does not run. Task 2.

## File Structure

| File | Does |
|---|---|
| `nodes/card_frame.py`, `web/js/card_frame.js` | Panels, the sketch's size, the caption (new) |
| `nodes/card_draw.py` | `render_sketch` (modify) |
| `nodes/card_nodes.py` | `ITLCardLayout` gets `sketch` and `frame_boxes` (modify) |
| `web/js/card_layout.js` | The settings, the true flat sketch, the button (modify) |
| `web/js/ideogram4_prompt_builder.js` | One line: the import hook on the node (modify) |
| `tests/test_card_frame.py`, `tests/test_card_draw.py`, `tests/test_card_nodes.py`, `tests/js/card_frame.check.mjs` | Tests (new, modify, modify, new) |
| `README.md` | Section "A frame that fits" (modify) |

---

### Task 1: Panels, the sketch's size, the caption

**Files:**
- Create: `nodes/card_frame.py`, `web/js/card_frame.js`
- Test: `tests/test_card_frame.py`, `tests/js/card_frame.check.mjs`

**Interfaces:**
- Consumes: `read_layout` and the field helpers of `nodes/card_core.py`; `build_ideogram`, `ideogram_scene`, `parse_ideogram` of `nodes/layout_formats.py` (in JavaScript `web/js/layout_formats.js`, imported as `LF`).
- Produces: `PANEL_KINDS`, `PANEL_WORDS` (the default words per kind), `panel_kind`, `frame_panels`, `sketch_size`, `frame_caption`, `frame_boxes` (shared file, "Plan 08").

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_frame.py
import json
from pathlib import Path

from nodes import card_core as C
from nodes import card_frame as F
from nodes import layout_formats as LF

LAYOUTS = Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts"


def layout(name):
    return C.read_layout((LAYOUTS / f"{name}.json").read_text(encoding="utf-8"))


def test_which_fields_are_panels_by_default():
    kinds = [(p["name"], p["kind"]) for p in F.frame_panels(layout("creature-duel"))]
    assert kinds == [("art", "window"), ("name", "plate"), ("cost", "badge"), ("type", "plate"), ("rules", "plate"),
                     ("[power] · [guard]", "plate"), ("[id] · Latent Realms · art: AI", "plate")]      # the frame picture is none
    assert F.panel_kind({"kind": "shape"}) == "none" and F.panel_kind({"kind": "picture", "fit": "fill"}) == "none"
    assert F.panel_kind({"kind": "statbar"}) == "plate" and F.panel_kind({"kind": "list"}) == "plate"
    assert F.panel_kind({"kind": "shape", "frame": "plate"}) == "plate" and F.panel_kind({"kind": "text", "frame": "none"}) == "none"
    assert F.panel_kind({"kind": "text", "frame": "nonsense"}) == "plate"


def test_hidden_fields_and_set_fields():
    lay = layout("creature-duel")
    lay["fields"][2]["hide"] = True                                   # the name
    lay["fields"][6]["frame"] = "none"                                # the stats
    lay["fields"][5]["frameWords"] = 'a "parchment" box\n{with} braces'
    panels = F.frame_panels(lay)
    assert [p["name"] for p in panels] == ["art", "cost", "type", "rules", "[id] · Latent Realms · art: AI"]
    assert panels[3]["words"] == 'a "parchment" box\n{with} braces' and panels[0]["words"] == F.PANEL_WORDS["window"]
    assert F.frame_panels({**lay, "fields": [f for f in lay["fields"] if f["kind"] == "shape"]}) == []


def test_boxes_are_held_on_the_card():
    lay = layout("creature-duel")
    lay["fields"] = [{"kind": "text", "takes": "a", "box": [-0.2, 0.9, 0.5, 0.5]}, {"kind": "text", "takes": "b", "box": [2, 2, 1, 1]}]
    panels = F.frame_panels(lay)
    assert len(panels) == 1 and panels[0]["box"] == [0.0, 0.9, 0.3, 0.1]


def test_the_size_of_the_sketch():
    assert F.sketch_size(layout("creature-duel")) == (1120, 1568)     # 63.5 x 88.9
    assert F.sketch_size(layout("party-quiz")) == (1568, 1120)
    assert F.sketch_size(layout("oracle-deck")) == (928, 1568)        # 70 x 120
    thin = layout("creature-duel")
    thin["size"].update(width_mm=20, height_mm=300)
    assert F.sketch_size(thin) == (96, 1568)
    for name in ("creature-duel", "oracle-deck", "stat-battle"):
        w, h = F.sketch_size(layout(name))
        assert w % 32 == 0 and h % 32 == 0 and min(w, h) >= 64


def test_the_caption_reads_back_as_the_same_boxes():
    lay = layout("creature-duel")
    lay["frameWords"] = "an ornate fantasy card frame, ember red and gold"
    cap = F.frame_caption(lay)
    assert json.loads(F.frame_boxes(lay)) == cap
    boxes, scene = LF.parse_ideogram(cap)
    assert scene["high_level_description"] == "an ornate fantasy card frame, ember red and gold"
    panels = F.frame_panels(lay)
    assert len(boxes) == len(panels) == 7
    for box, panel in zip(boxes, panels):
        assert box["type"] == "obj" and box["desc"] == panel["words"]
        for got, want in zip((box["x"], box["y"], box["w"], box["h"]), panel["box"]):
            assert abs(got - want) <= 0.001
    empty = F.frame_caption({**lay, "fields": []})
    assert empty["compositional_deconstruction"]["elements"] == []
```

The numbers of the sketch: `1568 * 63.5 / 88.9 = 1120`; `1568 * 70 / 120 = 914.7`, to the nearest multiple of 32 is `928`; `1568 * 20 / 300 = 104.5`, to the nearest multiple of 32 is `96`.

`tests/js/card_frame.check.mjs` holds the same cases for `web/js/card_frame.js`, in the form of `tests/js/card_core.check.mjs`.

- [ ] **Step 2: Run them to see them fail**

Run: `python -m pytest tests/test_card_frame.py -q` and `node tests/js/card_frame.check.mjs`
Expected: FAIL, the modules do not exist.

- [ ] **Step 3: Write both files**

- `PANEL_WORDS`: `plate` "a calm plain panel for text", `window` "an empty window, flat black", `badge` "a small plain badge".
- `frame_panels`: the fields in order, without hidden ones and without those of the kind `none`; each `{"name": <the field's name as the editor shows it>, "kind", "box": <held on the card, rounded to 4 places>, "words": the field's `frameWords` or the default}`. A box that lies wholly off the card is left out.
- `sketch_size`: the longer side 1568; the other one `1568 * short / long`, to the nearest multiple of 32, not below 64.
- `frame_caption`: `build_ideogram(<one editor box per panel: x, y, w, h, "type": "obj", "text": "", "desc": words, "palette": []>, ideogram_scene(high_level_description=<the layout's frameWords or "a trading card frame">), width=<sketch width>, height=<sketch height>)`. `frame_boxes` is that as JSON text with `ensure_ascii=False`.
- The JavaScript twin uses the same functions of `web/js/layout_formats.js`.

- [ ] **Step 4: Run the tests**

Expected: all passed in both languages; `python -m pytest -q` green.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_frame.py web/js/card_frame.js tests/test_card_frame.py tests/js/card_frame.check.mjs
git commit -m "feat(cards): a layout's frame panels and their boxes for the Prompt Builder"
```

---

### Task 2: The sketch, and the node's two outputs

**Files:**
- Modify: `nodes/card_draw.py`, `nodes/card_nodes.py`
- Test: `tests/test_card_draw.py`, `tests/test_card_nodes.py`

**Interfaces:**
- Consumes: Task 1.
- Produces: `render_sketch(layout) -> Image` (RGB); `ITLCardLayout` outputs in this order: `layout` (STRING), `sketch` (IMAGE), `frame_boxes` (STRING).

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_card_draw.py
def test_the_flat_sketch():
    from nodes import card_frame as F
    lay = layout("creature-duel")
    img = D.render_sketch(lay)
    assert img.size == (1120, 1568) and img.mode == "RGB"
    at = lambda box, dx=0.5, dy=0.5: img.getpixel((round((box[0] + box[2] * dx) * 1120), round((box[1] + box[3] * dy) * 1568)))
    panels = {p["name"]: p for p in F.frame_panels(lay)}
    assert at(panels["art"]["box"]) == (0, 0, 0)                      # the window
    assert at(panels["rules"]["box"]) == (232, 224, 204)              # a plate
    assert at(panels["cost"]["box"]) == (232, 224, 204)               # a badge, inside its line
    assert img.getpixel((10, 10)) == (128, 128, 128)                  # the ground
    lay["fields"] = [f for f in lay["fields"] if f["kind"] == "shape"]
    assert set(D.render_sketch(lay).getdata()) == {(128, 128, 128)}
```

```python
# tests/test_card_nodes.py
def test_the_layout_node_gives_sketch_and_boxes():
    from nodes.card_nodes import ITLCardLayout
    text = (Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts" / "creature-duel.json").read_text(encoding="utf-8")
    out, sketch, boxes = ITLCardLayout.execute(layout_json=text).result
    assert json.loads(out)["name"] == "Creature duel"
    assert sketch.shape == (1, 1568, 1120, 3) and float(sketch.max()) <= 1.0
    assert len(json.loads(boxes)["compositional_deconstruction"]["elements"]) == 7
```

The older test of plan 02 unpacks one output: change it to take the first of three.

- [ ] **Step 2: Run them to see them fail**

Expected: FAIL, `render_sketch` is not defined.

- [ ] **Step 3: Write it**

`render_sketch`: a picture of `sketch_size` in the ground colour; every panel of `frame_panels` as a flat rectangle in its colour (Global Constraints), a badge with a line 4 px wide. No rounded corners, no text. The node gives the sketch as a float batch of one picture.

- [ ] **Step 4: Run the tests**

Run `python -m pytest -q` and the runner script.
Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add nodes/card_draw.py nodes/card_nodes.py tests/test_card_draw.py tests/test_card_nodes.py
git commit -m "feat(cards): the Layout node gives a flat sketch and the frame's boxes"
```

---

### Task 3: The settings, the true sketch, the button

**Files:**
- Modify: `web/js/card_layout.js`
- Modify: `web/js/ideogram4_prompt_builder.js` (one line)

**Interfaces:**
- Consumes: `panelKind`, `framePanels`, `frameCaption`, `PANEL_KINDS`, `PANEL_WORDS` from `web/js/card_frame.js`; `downstreamNodes`.
- Produces: on every ITL Ideogram 4 Prompt Builder node, `node._itlLoadCaption(cap)`.

- [ ] **Step 1: The hook in the Prompt Builder**

In `web/js/ideogram4_prompt_builder.js`, directly after the function `loadCaption(cap)` (the one with the comment "Apply a parsed caption to the editor and refresh everything."), add:

```js
      node._itlLoadCaption = (cap) => loadCaption(cap);   // for ITL Card Layout: "Send boxes to the Prompt Builder"
```

Look at how the builder's own import calls `loadCaption` (the lines after `doImport`): `_itlLoadCaption` must be given the same kind of value.

- [ ] **Step 2: The settings in the Layout editor**

- In a field's settings, two more lines: **In the frame** (a dropdown: "a plate", "a window", "a badge", "not in the frame"; it shows `panelKind(field)` and writes the key `frame` only when the choice differs from the default of the kind) and **What it looks like** (one line of text; the placeholder is the default of the chosen kind; it writes `frameWords`, and removes the key when empty). The second line is hidden for "not in the frame".
- Under the field list: **The frame as a whole**, one line of text that writes the layout's `frameWords`.
- **The switch "Flat sketch"** of plan 02 now shows the sketch as the output has it (the ground, plates, windows, badges in their colours) with the fields' names written in. The names are only in the editor.

- [ ] **Step 3: "Send boxes to the Prompt Builder"**

A button under "The frame as a whole":
1. no panel: say "This layout has no panel to send: every field is a shape, hidden, or set to 'not in the frame'.";
2. the builders are the nodes of the type `ITLIdeogram4PromptBuilder` in the graph. None: "There is no ITL Ideogram 4 Prompt Builder in this workflow." (with a MOSS builder present, add: "Boxes for MOSS-Image are not built yet."). One: that one. Several: the one among `downstreamNodes(node)` that is wired to `frame_boxes`; else a small menu with their titles;
3. set that builder's `width` and `height` widgets to the sketch's size, then `builder._itlLoadCaption(<what the builder's own import hands to loadCaption, built from frameCaption(layout)>)`;
4. say "7 boxes sent to the Prompt Builder."

- [ ] **Step 4: Commit**

```bash
git add web/js/card_layout.js web/js/ideogram4_prompt_builder.js
git commit -m "feat(cards): frame settings per field, and boxes sent to the Prompt Builder"
```

---

### Task 4: README, the check on screen, the pull request

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README**

In "Card Maker", after "ITL Card Layout": "### A frame that fits" with the two ways (boxes for Ideogram 4.6, the sketch for an edit model), one picture of each (`assets/CardMaker-frame.jpg`), and the three steps back into the deck: save the frame into the frames folder, read the folder again in the Deckbuilder, name it in the card's `frame` column.

- [ ] **Step 2: Check on screen (BenQ)**

Steps 1, 2 and 4 of "Check in the browser" of the issue (the sketch, the boxes over the builder's canvas, a frame without the stats panel after hiding that field). Steps 3 and 5 need Ideogram 4.6 and a Qwen edit model: ask the owner whether to run them (search `D:\Models` first; download nothing without asking) or name them as open for the owner. Also: the Prompt Builder's own import still works after the one-line change (`python -m pytest -q` and its existing checks pass; import a caption by hand once).

- [ ] **Step 3: Commit, push, open the pull request**

```bash
git add README.md assets/CardMaker-frame.jpg
git commit -m "docs(cards): a frame that fits, in the README"
gh auth switch --user Into-The-Latent
git push -u origin feature/card-frame-from-layout
gh pr create --base feature/card-maker --title "Card Layout: a frame from the layout" --body-file <a file with the report>
```

---

### Task 5: Fixes from the review

Added on 2026-12-24, after Tasks 1 to 4 were built and reviewed (pull request 42, head `646506c`). The review found nothing that crashes or spoils a file: Python and JavaScript give the same panels, sizes and JSON text on 120,000 random layouts, 120 hostile layouts sent by the button arrive as `frame_panels` says, and the builder's own checks pass in both node designs. It found one case of lost work, one "all is well" that is not true, a gap in the README, two differences between the languages for hand-made files, and 18 broken rules of 40 that no test notices. Same branch, same pull request. Every point is decided.

The reviewer's scripts and logs are in `C:\Users\Little God\AppData\Local\Temp\claude\s\806006330053\scratchpad\review08-pr42\`. Copy what helps; do not run them from there.

**Files:** `web/js/card_layout.js`, `web/js/ideogram4_prompt_builder.js`, `web/js/card_deckbuilder.js`, `nodes/card_frame.py`, `web/js/card_frame.js`, `nodes/card_core.py`, `web/js/card_core.js`, `tests/*`, `README.md`.

#### Part A: the button keeps what the builder owns

Seen by the review: send once, type a description, a background, a style with its words and a lighting in the builder, pick a style colour, send again. After "Replace" the description is "a trading card frame", background and lighting are empty, the style is `none`, the colours are gone. The question named only the boxes; with texts and no boxes there was no question. This is the normal loop of step 4 of the issue, and style and lighting can only be typed in the builder.

Decided: **the layout owns the boxes and the description, the builder owns the rest.** The button replaces the boxes and the description ("The frame as a whole", or its default). Background, style with its words, aesthetics, lighting, medium and the style colours of the builder stay as they are, also the ones that are not shown at the moment (a lighting typed while the style is `none`). Reason: the words of the panels and of the frame are typed in the Layout node, so they are sent each time; the rest has no place in a layout, so losing it at each send would make the loop useless. A question that only names the texts was ruled out: the person would have to type them again after every "Replace".

- [ ] **A1: The builder hands out its scene and takes it back** (`web/js/ideogram4_prompt_builder.js`). This widens the "one line" of point 9 of "Brought in line" to four touched lines, and no more:
  - `applyLayout(parsed, kept)`: the scene that is applied is `kept ?? ` the one read from the caption; the boxes always come from the caption.
  - `loadCaption(cap, kept)` passes `kept` on.
  - `node._itlScene = () => sceneFromWidgets();`
  - `node._itlLoadCaption = (cap, kept) => loadCaption(cap, kept);`
  - Check every other caller of `loadCaption` and `applyLayout`: none may pass a second argument by accident (a callback that gets an event or an index).
- [ ] **A2: `sendBoxes`** (`web/js/card_layout.js`) reads `builder._itlScene()` before anything changes, and loads the caption with that scene, in which only `high_level_description` is replaced by the one of `F.frameCaption(this.layout)` (after Part C it is never empty).
- [ ] **A3: The question names what goes.** With `old` boxes and `other` = the builder's description, trimmed, is not empty and differs from the one that is sent:
  - boxes and another description: `Replace the 7 boxes and the description of the Prompt Builder?` (`the 1 box and the description`)
  - boxes only: `Replace the 7 boxes of the Prompt Builder?` (as now)
  - another description only: `Replace the description of the Prompt Builder?`
  - neither: no question.
  - The answers stay "Replace" and "Cancel"; Cancel, Escape and a click outside change nothing, as now.
- [ ] **A4: A builder that cannot be seen.** `There is no ITL Ideogram 4 Prompt Builder in this workflow.` is not true when the builder is inside a subgraph or the Layout node is. New sentence: `No ITL Ideogram 4 Prompt Builder was found beside this node. One inside a subgraph, or outside this one, is not seen.` The MOSS half-sentence stays behind it.

#### Part B: a wire from the wrong output

The node has a second text output now, so `frame_boxes` can be wired into a `layout` input. Seen by the review: the Deckbuilder then shows "✓ Layout: creature-duel, 8 fields" and "✓ all texts fit", and the run stops in the Composer without naming the wire; with only the Deckbuilder wired wrongly the run succeeds and nothing says so.

- [ ] **B1: Only the first output is a layout** (`web/js/card_deckbuilder.js`). `upstreamLayoutNode` gives the node only when the link's `origin_slot` is 0. A workflow saved before this part has one output, slot 0. A new `wrongLayoutWire(node)` gives the name of the other output (`sketch` cannot be wired into a text input, so in practice `frame_boxes`) or `""`.
- [ ] **B2: The page says it.** The chip (line 1186 today) and the place of the draft (`noLayout`, line 979 today) say `"layout" is wired to the output frame_boxes: take the output layout` in place of "No layout is wired in". Look whether the Composer's or the Print Sheet's page says anything about its layout wire; if one does, the same there.
- [ ] **B3: The run says it** (`read_layout` in `nodes/card_core.py` and `readLayout` in `web/js/card_core.js`, with a shared case). An object without the layout's format that has the key `compositional_deconstruction` gets its own sentence: `This is not a card layout but the boxes of a frame (the output "frame_boxes" of ITL Card Layout): a card layout comes from its output "layout".` Everything else keeps the sentence it has.

#### Part C: the two languages agree on hand-made files

- [ ] **C1: `hide`.** Python reads `"hide": []` and `{}` as shown, JavaScript as hidden. `framePanels` of `web/js/card_frame.js` uses the rule `card_core.js` has for it (`isSet`, as `fieldShown` does; export it or give it a small named twin). Shared cases in `frame_boxes` of `tests/card_cases.json` with `hide` as `[]`, `{}`, `""`, `0`, `false` (a panel) and `"0"`, `[0]`, `{"a": 1}`, `true`, `1` (none).
- [ ] **C2: The edges of the words.** `_WORDS_EDGE` / `WORDS_EDGE` become the same 30 characters in both languages: everything Python's `str.strip()` or JavaScript's `trim()` takes off. Listed on 2026-12-24 with Python 3.13 and Node: U+0009 to U+000D, U+001C to U+001F, U+0020, U+0085, U+00A0, U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 (Python's 29) and U+FEFF (JavaScript's own). Reason: `build_ideogram` drops a description that is blank by its own language's rule, so words of one em space gave a caption without a description, and U+FEFF, U+001F and U+0085 gave different captions in the two languages.
  - Test in both languages: for every character `c` from U+0000 to U+FFFF outside the surrogates, the words `c + "a" + c` are read as `"a"` exactly when `c` is one of the 30, and what is read is unchanged by the language's own `strip()` / `trim()`. And `c` alone, for each of the 30, gives the default words for a panel and for the whole frame, so `high_level_description` is always there.
- [ ] **C3: A badge thinner than its line.** The line around a badge is `min(SKETCH_LINE_PX, min(width, height) // 2)` px in the sketch, in Python and in the editor's flat sketch; with 0 there is no line. Reason: Pillow paints a line of 4 px up to 4 px outside a box that is thinner. Test: a badge 3 px high changes no pixel outside its box.

#### Part D: tests that were missing

The review broke 40 rules; these went unnoticed and get a test:

- [ ] **The order in the sketch:** of two panels over the same place the later field is on top (a plate listed after a window is plate-coloured there). `tests/test_card_frame.py`.
- [ ] **The defaults are one set in both languages:** a new entry `frame_defaults` in `tests/card_cases.json` holds the three panel words, the card words, the ground, the three colours, the line colour, the line's width and the long side as plain values; both test files compare their module's constants with it.
- [ ] **A panel's name:** a field with only a `label` is named by it, one with only `takes` by that (both languages).
- [ ] **A field of height 0 is no panel** (a shared case beside "no width").
- [ ] **The tensor:** a pixel of the ground is exactly `128 / 255` in the `sketch` output (`tests/test_card_nodes.py`).

The page code has no test in the repo; Parts A and B are checked in the browser.

#### Part E: README

- [ ] **E1: What the button replaces.** The bullet "Send boxes to the Prompt Builder" says: it gives the builder one box per panel, the description and the size of the sketch; the builder's background, style, lighting and colours stay; it asks first when there are boxes or a description of your own.
- [ ] **E2: The wire does not bring the size.** Same bullet, the sentence about `import_json`: on this way set the builder's width and height by hand to the size of the sketch (the editor names it; 1120 x 1568 for a poker card), else the frame has other proportions than the card. The tooltip of the output `frame_boxes` in `nodes/card_nodes.py` gets half a sentence: `... of the ITL Ideogram 4 Prompt Builder; set its width and height to the sketch's size.`
- [ ] **E3: The cards are made again.** One sentence under the table of "In the frame": these settings are part of the layout, so after a change the next run makes the cards again.

#### Part F: close the task

- [ ] **F1: Run everything** (`python -m pytest -q`, the nine `node tests/js/*.check.mjs`, the tests inside ComfyUI), commit and push per part.
- [ ] **F2: Check in the browser,** without a window, in both node designs, one screenshot per point:
  1. A: send; in the builder type a description, a background, the style `art_style` with its words, aesthetics, a lighting, a medium, and pick a style colour; hide a field in the layout and send again. The question names the boxes and the description; after "Replace" the boxes are the new ones, the description is the layout's, everything else is as typed. The same with the style on `none` and a lighting typed before: it is still there when the style is switched back.
  2. A: a builder without boxes and with its own description: the question names the description only. A new builder: no question. Cancel, Escape and a click outside: builder, layout and undo list unchanged. One undo after sending brings back the boxes and the description.
  3. A: the builder's own Import, Paste and a template still load a whole caption with its scene (the kept scene is used by the button only).
  4. A4: a builder inside a subgraph and the Layout outside: the new sentence.
  5. B: `frame_boxes` into `layout` of the Deckbuilder and of the Composer: the chip and the draft say the sentence of B2, a run says the sentence of B3; with `layout` wired right everything is as before, and a workflow saved before this part (one output) still shows its layout.
  6. C1: a layout file with `"hide": []` on a field, opened: the editor, the button and `frame_boxes` of a run count the same panels.
  7. The steps of `steps.py` and `extra.py` once more.
- [ ] **F3: A comment on pull request 42** with what this task changed, the test output, and what was left. No new pull request, no merge.

**Known and left, from the review:** a change of the frame settings alone makes every card again at the next run and the Deckbuilder checks every card again (the settings are part of the layout's text, which is handed on unchanged; 1,000 cards were checked again within 4 s); a panel thinner than a thousandth of the card arrives as a box of width or height 0; the inputs for the words count UTF-16 units, so they take 150 emoji where the README says 300 characters; a card 1e-323 mm wide with a turned field is a ZeroDivisionError; half emoji are escaped by JavaScript and not by Python (the same value). Not from this part: ComfyUI cannot turn the Prompt Builder into a subgraph (its saved data holds `ideo.dock`); Ctrl+M typed in an input of the Layout editor mutes the node in the old design.

**How Task 5 ended** (2026-12-24, head of the fixes `d2692f6`): built as written, with these differences, all accepted.
- A1 came out as four changed lines and two new ones in `web/js/ideogram4_prompt_builder.js`; they are exactly the changes A1 lists.
- C1: the editor's list of fields, its boxes and the dot use `isSet` for `hide` too, or the editor and the button would count differently.
- C3: the line of a badge in the editor's flat sketch is an inner shadow; a CSS border has a whole pixel at least.
- E2: the editor does not name the sketch's size; the README points to a Preview Image on `sketch`.
- B2: the Print Sheet's page speaks of its layout wire and says the sentence too; the Composer's page says nothing of that wire.

**The second review** (a fresh reviewer on the diff of Task 5) said "fit to merge": every point built, nothing broken against `646506c`, Python and JavaScript alike on 160,000 random layouts, 64 of 68 broken rules noticed. Done after it, by the session itself and checked in the browser in both node designs (`mine.py`, 14 checks each, and the 48 of `steps.py` once more):
- A description that comes into the builder through a wire is the one a run uses. The button no longer asks about the text under that wire, and its line says: `Its description comes through a wire, so the one of this layout is not used in a run.`
- Three tests for rules that could be broken unnoticed: `badge_line` in Python with the sizes of the JavaScript check, and in both languages a text that is JSON and no object (`3`, `null`, `[1]`) with the plain sentence of a layout that is none.

**Known and left, from the second review:** `frame_boxes` or `layout` through a reroute into the Deckbuilder's `layout`: a wrong wire is named, the right one through a reroute shows "No layout is wired in" as before this part (the Deckbuilder does not look through reroutes for its layout; a run works); a builder description made only of U+FEFF looks empty and is still asked about; `frame_boxes` led out of a subgraph into a `layout` input was not tried.
