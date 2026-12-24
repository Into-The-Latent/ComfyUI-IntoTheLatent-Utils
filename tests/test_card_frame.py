# tests/test_card_frame.py
import json
from pathlib import Path

import pytest

from nodes import card_core as C
from nodes import card_draw as D
from nodes import card_frame as F
from nodes import layout_formats as LF

LAYOUTS = Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts"
CASES = json.loads((Path(__file__).parent / "card_cases.json").read_text(encoding="utf-8"))


def layout(name):
    return C.read_layout((LAYOUTS / f"{name}.json").read_text(encoding="utf-8"))


def layout_of(field, size=(63.5, 88.9), **more):
    return C.read_layout({"format": "itl-card-layout", "size": {"width_mm": size[0], "height_mm": size[1]}, "fields": [field], **more})


def test_which_fields_are_panels_by_default():
    kinds = [(p["name"], p["kind"]) for p in F.frame_panels(layout("creature-duel"))]
    assert kinds == [("art", "window"), ("name", "plate"), ("cost", "badge"), ("type", "plate"), ("rules", "plate"),
                     ("[power] · [guard]", "plate"), ("[id] · Latent Realms · art: AI", "plate")]      # the frame picture is none
    assert F.panel_kind({"kind": "shape"}) == "none" and F.panel_kind({"kind": "picture", "fit": "fill"}) == "none"
    assert F.panel_kind({"kind": "statbar"}) == "plate" and F.panel_kind({"kind": "list"}) == "plate"
    assert F.panel_kind({"kind": "shape", "frame": "plate"}) == "plate" and F.panel_kind({"kind": "text", "frame": "none"}) == "none"
    assert F.panel_kind({"kind": "text", "frame": "nonsense"}) == "plate"
    assert F.panel_kind({"kind": "text", "frame": ["none"]}) == F.panel_kind({"kind": "text", "frame": None}) == "plate"


def test_the_defaults_are_the_ones_of_the_page():
    d = CASES["frame_defaults"]
    assert (F.PANEL_WORDS, F.CARD_WORDS) == (d["words"], d["card_words"])
    assert (F.SKETCH_GROUND, F.SKETCH_COLOURS, F.SKETCH_LINE) == (d["ground"], d["colours"], d["line"])
    assert (F.SKETCH_LINE_PX, F.SKETCH_LONG) == (d["line_px"], d["long"])


def test_the_name_of_a_panel():
    box = {"kind": "statbar", "box": [0, 0, 1, 1]}
    for field, name in [({"name": "n", "label": "l", "takes": "t"}, "n"), ({"label": "l", "takes": "t"}, "l"), ({"label": "l"}, "l"),
                        ({"takes": "t"}, "t"), ({}, "statbar")]:
        assert F.frame_panels(layout_of({**box, **field}))[0]["name"] == name


def test_the_later_of_two_panels_is_on_top():
    window, plate = {"kind": "picture", "box": [0.1, 0.1, 0.5, 0.5]}, {"kind": "text", "box": [0.3, 0.3, 0.5, 0.5]}
    for fields, colour in [((window, plate), (232, 224, 204)), ((plate, window), (0, 0, 0))]:
        lay = {**layout_of(window, (70, 70)), "fields": list(fields)}
        assert D.render_sketch(lay).getpixel((627, 627)) == colour             # 0.4 of 1568: in both


def test_the_panels_of_the_other_starters():
    kinds = {name: [(p["name"], p["kind"]) for p in F.frame_panels(layout(name))] for name in
             ("oracle-deck", "stat-battle", "party-quiz", "monster-battle")}
    assert {kind for _, kind in kinds["oracle-deck"]} == {"window", "plate"}
    assert [kind for _, kind in kinds["stat-battle"]].count("plate") >= 5       # one for every bar
    assert "window" not in {kind for _, kind in kinds["party-quiz"]}
    for name, panels in kinds.items():
        shapes = [f for f in layout(name)["fields"] if f["kind"] == "shape"]
        assert len(panels) == len(layout(name)["fields"]) - len(shapes) and panels, name


def test_hidden_fields_and_set_fields():
    lay = layout("creature-duel")
    lay["fields"][2]["hide"] = True                                   # the name
    lay["fields"][6]["frame"] = "none"                                # the stats
    lay["fields"][5]["frameWords"] = 'a "parchment" box\n{with} braces'
    panels = F.frame_panels(lay)
    assert [p["name"] for p in panels] == ["art", "cost", "type", "rules", "[id] · Latent Realms · art: AI"]
    assert panels[3]["words"] == 'a "parchment" box\n{with} braces' and panels[0]["words"] == F.PANEL_WORDS["window"]
    assert [e["desc"] for e in json.loads(F.frame_boxes(lay))["compositional_deconstruction"]["elements"]] == [p["words"] for p in panels]
    assert F.frame_panels({**lay, "fields": [f for f in lay["fields"] if f["kind"] == "shape"]}) == []


def test_a_field_shown_only_if_is_a_panel_and_overlapping_ones_stay_apart():
    field = {"kind": "text", "takes": "a", "showIf": "a", "box": [0.1, 0.1, 0.5, 0.2]}
    lay = layout_of(field)
    lay["fields"].append({**field, "takes": "b", "name": "over it"})
    assert [(p["name"], p["box"]) for p in F.frame_panels(lay)] == [("a", field["box"]), ("over it", field["box"])]


def test_boxes_are_held_on_the_card():
    lay = layout("creature-duel")
    lay["fields"] = [{"kind": "text", "takes": "a", "box": [-0.2, 0.9, 0.5, 0.5]}, {"kind": "text", "takes": "b", "box": [2, 2, 1, 1]}]
    panels = F.frame_panels(lay)
    assert len(panels) == 1 and panels[0]["box"] == [0.0, 0.9, 0.3, 0.1]


@pytest.mark.parametrize("case", CASES["frame_boxes"], ids=lambda case: case["what"])
def test_the_place_of_a_panel(case):
    lay = layout_of(case["field"], case["size"])
    panels, elements = F.frame_panels(lay), F.frame_caption(lay)["compositional_deconstruction"]["elements"]
    if case["kind"] is None:
        assert panels == elements == []
        return
    assert [(p["kind"], p["box"]) for p in panels] == [(case["kind"], case["box"])]
    assert [(e["bbox"], e["desc"]) for e in elements] == [(case["bbox"], F.PANEL_WORDS[case["kind"]])]


@pytest.mark.parametrize("case", CASES["frame_words"], ids=lambda case: json.dumps(case["words"]))
def test_the_words_of_a_panel_and_of_the_whole_frame(case):
    lay = layout_of({"kind": "text", "box": [0, 0, 1, 1], "frameWords": case["words"]}, frameWords=case["words"])
    cap = json.loads(F.frame_boxes(lay))
    assert cap["compositional_deconstruction"]["elements"][0]["desc"] == (case["read"] or F.PANEL_WORDS["plate"])
    assert cap["high_level_description"] == (case["read"] or F.CARD_WORDS)


def test_the_edges_of_the_words():
    # all that strip() in Python or trim() in JavaScript takes off, in both languages
    edges = {chr(c) for r in [(9, 13), (0x1c, 0x20), (0x85, 0x85), (0xa0, 0xa0), (0x1680, 0x1680), (0x2000, 0x200a), (0x2028, 0x2029), (0x202f, 0x202f),
                              (0x205f, 0x205f), (0x3000, 0x3000), (0xfeff, 0xfeff)] for c in range(r[0], r[1] + 1)}
    assert len(edges) == 30
    lay = layout_of({"kind": "text", "box": [0, 0, 1, 1]})
    for c in map(chr, (*range(0xd800), *range(0xe000, 0x10000))):
        lay["fields"][0]["frameWords"] = c + "a" + c
        words = F.frame_panels(lay)[0]["words"]
        assert (words == "a") == (c in edges) and words == words.strip(), hex(ord(c))
    for c in edges:
        lay["fields"][0]["frameWords"] = lay["frameWords"] = c
        cap = F.frame_caption(lay)
        assert (cap["high_level_description"], F.frame_panels(lay)[0]["words"]) == (F.CARD_WORDS, F.PANEL_WORDS["plate"]), hex(ord(c))


def test_long_words_are_cut():
    lay = layout_of({"kind": "text", "box": [0, 0, 1, 1], "frameWords": "\U0001F409" * 301}, frameWords=" " + "x" * 5000)
    assert F.frame_panels(lay)[0]["words"] == "\U0001F409" * 300 and F.frame_caption(lay)["high_level_description"] == "x" * 300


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
    assert F.sketch_size(layout_of({"kind": "shape", "box": [0, 0, 1, 1]}, (70, 70))) == (1568, 1568)
    assert F.sketch_size(layout_of({"kind": "shape", "box": [0, 0, 1, 1]}, (2000, 0.5))) == (1568, 64)


def test_the_line_around_a_badge():
    sizes = [(100, 50), (9, 40), (8, 8), (7, 40), (40, 3), (2, 40), (1, 40)]       # the same as in the JavaScript check
    assert [F.badge_line(w, h) for w, h in sizes] == [4, 4, 4, 3, 1, 1, 0]


def test_the_boxes_of_a_frame_are_no_layout():
    with pytest.raises(ValueError, match='^This is not a card layout but the boxes of a frame .*its output "layout"\\.$'):
        C.read_layout(F.frame_boxes(layout("creature-duel")))
    with_the_key = {**layout("creature-duel"), "compositional_deconstruction": {}}
    assert C.read_layout(with_the_key)["compositional_deconstruction"] == {}            # a layout may have any key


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
