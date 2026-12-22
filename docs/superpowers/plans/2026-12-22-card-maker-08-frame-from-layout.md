# A Frame From the Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Layout node gives out a flat sketch of the card and the frame's panels as boxes for the ITL Ideogram 4 Prompt Builder, so an image model draws a frame whose panels sit where the layout puts the text.

**Architecture:** Which field is a plate, a window or a badge is a setting per field with a default by kind. `nodes/card_frame.py` turns the layout into panels and into the caption the Prompt Builder reads, using the pack's own `nodes/layout_formats.py` (never a second copy of that format); `web/js/card_frame.js` is its twin. `nodes/card_draw.py` draws the sketch. The Layout node gets two more outputs and a button that fills a Prompt Builder in the same workflow.

**Tech Stack:** Python, Pillow, ES modules, the pack's `layout_formats` in both languages.

**Spec:** `docs/issues/2026-12-22-card-maker-8-frame-from-layout.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`.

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
                     ("[power] / [guard]", "plate"), ("[id] · Latent Realms · art: AI", "plate")]      # the frame picture is none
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
