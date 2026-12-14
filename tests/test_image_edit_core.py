# Tests for the Ideogram 4.6 image edit core — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
import json
import pathlib

import numpy as np
import pytest

from nodes import image_edit_core as core

GOLDEN = json.loads((pathlib.Path(__file__).parent / "golden_image_edit.json").read_text(encoding="utf-8"))


def box(kind="remove", x=0.25, y=0.25, w=0.25, h=0.25, **kw):
    return dict({"type": kind, "x": x, "y": y, "w": w, "h": h, "desc": "", "text": ""}, **kw)


# ── caption (the same golden file runs in tests/js/image_edit.check.mjs) ──

def test_caption_matches_the_golden_file():
    cap = core.build_caption(GOLDEN["boxes"])
    assert cap == GOLDEN["caption"]
    assert json.dumps(cap) == json.dumps(GOLDEN["caption"])      # key order too: Ideogram checks it


def test_an_edit_of_the_whole_picture_keeps_only_the_things():
    assert core.build_caption(GOLDEN["boxes"][:1], GOLDEN["instruction"]) == GOLDEN["whole"]


def test_caption_json_keeps_letters_and_is_one_line_by_default():
    out = core.caption_json(core.build_caption([box("text", text="Übergröße")]))
    assert "Übergröße" in out and "\n" not in out and '": ' not in out
    assert "\n" in core.caption_json(core.build_caption([box()]), pretty=True)


def test_problems_name_the_edit_by_the_number_the_editor_shows():
    boxes = [box("add", desc="off", disabled=True), box("add"), box("change", desc=" "), box("text"), box("remove")]
    assert core.problems(boxes) == [
        "Edit 2 (Add): say what should be there.",
        "Edit 3 (Change): say how it should look.",
        "Edit 4 (Text): type the words that should appear there."]


def test_broken_boxes_are_left_out():
    junk = [None, "x", {}, box(x="abc"), box(w=0), {"type": "add"}]
    assert core.active_edits(junk) == []
    assert core.tool({"type": "obj"}) == "change"                # a box pasted from a Prompt Builder
    text_numbers = core.active_edits([box(x="0.1", desc="")])[0][1]
    assert core.bbox_of(text_numbers) == [250, 100, 500, 350]


def test_a_box_thinner_than_a_pixel_is_one_pixel():
    for b in (box(w=0.0005), box(h=0.0001), box(x=1.0, w=0.00001), box(x=0.999, y=0.999, w=0.001, h=0.001)):
        assert core.edit_area(b, 256, 256).sum() >= 1


# ── sizes ──

@pytest.mark.parametrize("size, mp, want", [
    ((1024, 1024), 4, (1024, 1024)), ((1000, 667), 4, (992, 672)), ((2048, 2048), 4, (2048, 2048)),
    ((4000, 3000), 4, (2368, 1760)), ((200, 100), 4, (512, 256)), ((1536, 1024), 1, (1248, 832)),
    ((4032, 3024), 1, (1152, 896)), ((8000, 1000), 0.25, (2048, 256))])
def test_target_size(size, mp, want):
    got = core.target_size(*size, mp)
    assert got == want and all(v % 32 == 0 and v >= 256 for v in got)


def test_resize_keeps_a_fitting_picture_and_the_value_range():
    a = np.random.default_rng(1).random((64, 96, 3), dtype=np.float32)
    assert core.resize(a, 96, 64) is a
    b = core.resize(a, 48, 32)
    assert b.shape == (32, 48, 3) and b.dtype == np.float32 and b.min() >= 0 and b.max() <= 1


# ── paint and mask ──

def test_remove_blurs_the_thing_away_and_touches_nothing_else():
    ramp = np.repeat(np.linspace(0.2, 0.8, 200, dtype=np.float32)[None, :, None], 100, 0).repeat(3, -1)   # a wall with a light fall-off
    src = ramp.copy()
    src[30:45, 60:90] = [1, 0, 0]                                # a red thing on it
    keep = src.copy()
    out = core.clear_removals(src, [box("remove"), box("add", x=0.6, desc="a"), box("remove", x=0.6, y=0.6, disabled=True)])
    assert np.array_equal(src, keep) and out.dtype == np.float32
    assert np.abs(out[25:50, 50:100] - ramp[25:50, 50:100]).max() < 0.01      # the wall goes on as if nothing had stood there
    rest = np.ones((100, 200), bool)
    rest[22:53, 47:103] = False
    assert np.array_equal(out[rest], src[rest])
    assert np.array_equal(core.clear_removals(src, [box("add", desc="a")]), src)


def test_the_fill_matches_the_golden_points_of_the_editor():
    g = json.loads((pathlib.Path(__file__).parent / "golden_soft_fill.json").read_text(encoding="utf-8"))
    y, x = np.mgrid[0:g["h"], 0:g["w"]].astype(np.float32)
    a, hole = np.stack([x / g["w"], y / g["h"], (x + y) / (g["w"] + g["h"])], -1), np.zeros((g["h"], g["w"]), bool)
    hole[10:41, 33:70] = hole[50:, :12] = True
    a[hole] = 1
    out = core._membrane(a, hole)
    for (row, col), want in g["points"]:
        assert np.abs(out[row, col] - want).max() < 0.01
    assert np.array_equal(out[~hole], a[~hole])


def test_remove_at_the_border_and_over_the_whole_picture():
    src = np.full((90, 130, 3), 0.3, np.float32)
    src[:30, :40] = 1.0
    assert np.abs(core.clear_removals(src, [box("remove", 0, 0, 0.35, 0.4)]) - 0.3).max() < 0.01
    whole = core.clear_removals(src, [box("remove", 0, 0, 1, 1)])
    assert np.isfinite(whole).all() and whole.shape == src.shape


def test_a_brush_stroke_paints_the_stroke_not_the_box():
    b = box("remove", 0, 0, 1, 1, brush=0.1, strokes=[[[0.2, 0.5], [0.8, 0.5]]])
    area = core.edit_area(b, 200, 100)
    assert area[50, 100] and area[50, 36] and not area[50, 25] and not area[20, 100] and not area[80, 100]
    dot = core.edit_area(box("remove", 0, 0, 1, 1, brush=0.1, strokes=[[[0.5, 0.5]]]), 200, 100)
    assert dot[50, 100] and dot.sum() < 600
    assert core.edit_area(box("add", strokes=[[[0, 0]]], brush=0.01), 200, 100).sum() == 50 * 25   # only Remove has a brush


def test_mask_covers_every_active_edit():
    m = core.edits_mask([box("add", 0, 0, 0.5, 0.5, desc="a"), box("remove", 0.5, 0.5, 0.5, 0.5), box("add", 0.5, 0, 0.5, 0.5, disabled=True)], 40, 20)
    assert m[:10, :20].all() and m[10:, 20:].all() and not m[:10, 20:].any() and m.dtype == np.float32


# ── protect ──

def test_protect_takes_the_edit_and_keeps_the_rest():
    rng = np.random.default_rng(3)
    src = (0.4 + 0.2 * rng.random((200, 400, 3))).astype(np.float32)
    res = np.clip(src + 0.03, 0, 1)                              # the model's slight colour shift
    res[20:60, 300:380] = 0.0                                    # damage far from the edit
    res[80:120, 120:180] = [0.9, 0.1, 0.1]                       # the edit itself
    out = core.protect(src, res, [box("change", 0.3, 0.4, 0.15, 0.2, desc="x")])
    assert np.array_equal(out[20:60, 300:380], src[20:60, 300:380])
    assert np.abs(out[85:115, 130:170] - [0.87, 0.07, 0.07]).max() < 0.005   # the shift is taken back here too
    far = np.ones((200, 400), bool)
    far[40:160, 80:220] = False
    assert np.array_equal(out[far], src[far])
    assert np.abs(core.protect(src, res, [box("change", 0.3, 0.4, 0.15, 0.2, desc="x")], match_colours=False)[100, 150] - [0.9, 0.1, 0.1]).max() < 1e-6


def test_protect_the_margin_is_full_and_the_edge_is_soft():
    src, res = np.zeros((200, 200, 3), np.float32), np.ones((200, 200, 3), np.float32)
    out = core.protect(src, res, [box("remove", 0.4, 0.4, 0.2, 0.2)], margin=0.05, feather=0.05, match_colours=False)[100, :, 0]
    assert (out[70:130] == 1).all() and (out[:49] == 0).all() and (out[151:] == 0).all()
    assert (np.diff(out[49:71]) >= 0).all() and 0.3 < out[60] < 0.7


def test_protect_works_at_the_border_and_with_a_whole_picture_box():
    src, res = np.zeros((64, 64, 3), np.float32), np.ones((64, 64, 3), np.float32)
    assert (core.protect(src, res, [box("remove", 0, 0, 1, 1)], match_colours=True) == 1).all()
    corner = core.protect(src, res, [box("remove", 0, 0, 0.25, 0.25)], match_colours=False)
    assert corner[0, 0, 0] == 1 and corner[63, 63, 0] == 0
    assert np.array_equal(core.protect(src, res, []), src)


@pytest.mark.parametrize("flip", [False, True])
def test_protect_an_edit_inside_another_leaves_no_patch(flip):
    src = np.full((200, 200, 3), 0.5, np.float32)
    boxes = [box("change", 0.2, 0.2, 0.6, 0.6, desc="a"), box("change", 0.45, 0.45, 0.1, 0.1, desc="b")]
    out = core.protect(src, src + 0.04, boxes[::-1] if flip else boxes)
    assert np.abs(out - 0.5).max() < 1e-6


def test_protect_does_not_recolour_an_edit_that_changed_its_surroundings():
    src = np.full((200, 200, 3), 0.5, np.float32)
    res = np.zeros_like(src) + np.array([0.85, 0.2, 0.2], np.float32)
    assert np.abs(core.protect(src, res, [box("change", 0.3, 0.3, 0.4, 0.4, desc="a red wall")])[100, 100] - [0.85, 0.2, 0.2]).max() < 1e-6


def test_parse_picture():
    assert core.parse_picture('{"name": "a.png", "subfolder": "s", "type": "temp"}') == {"name": "a.png", "subfolder": "s", "type": "input"}
    for bad in ("", "  ", "x", "[]", "{}", '{"name": 3}', '{"name": ""}', None):
        assert core.parse_picture(bad) in (None, {"name": "3", "subfolder": "", "type": "input"})
