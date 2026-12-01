# Tests for the Image Batch core — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
import json

import pytest

from nodes.image_batch_core import apply_prompts, parse_rows, row_label, select_row, stem


def _rows(*names, positive="", negative=""):
    return [{"name": n, "subfolder": "itl_image_batch", "type": "input", "positive": positive, "negative": negative}
            for n in names]


# ── parse_rows ──────────────────────────────────────────────────────────────────────────────────

def test_parse_rows_fills_defaults():
    raw = json.dumps([
        {"name": "01.png", "subfolder": "itl_image_batch", "type": "input", "positive": "a fox", "negative": "blur"},
        {"name": "02.png"},
    ])
    assert parse_rows(raw) == [
        {"name": "01.png", "subfolder": "itl_image_batch", "type": "input", "positive": "a fox", "negative": "blur"},
        {"name": "02.png", "subfolder": "", "type": "input", "positive": "", "negative": ""},
    ]


def test_parse_rows_empty_is_no_rows():
    assert parse_rows("") == []
    assert parse_rows("  ") == []
    assert parse_rows("[]") == []
    assert parse_rows(None) == []


def test_parse_rows_keeps_source_name():
    rows = parse_rows(json.dumps([{"name": "07 (1).png", "source": "07.png"}]))
    assert rows[0]["source"] == "07.png"
    assert row_label(rows[0]) == "07.png"
    assert row_label(parse_rows(json.dumps([{"name": "08.png"}]))[0]) == "08.png"


@pytest.mark.parametrize("raw, words", [
    ("{not json", "not valid JSON"),
    (json.dumps({"name": "a.png"}), "must be a JSON list"),
    (json.dumps(["a.png"]), "Row 1: each row must be an object"),
    (json.dumps([{"name": "a.png"}, {"name": ""}]), "Row 2: 'name' must be a non-empty string"),
    (json.dumps([{"name": "a.png", "positive": 5}]), "Row 1: 'positive' must be a string"),
])
def test_parse_rows_malformed_raises_a_sentence(raw, words):
    with pytest.raises(ValueError, match=words):
        parse_rows(raw)


# ── select_row ──────────────────────────────────────────────────────────────────────────────────

def test_select_row_by_index():
    rows = _rows("01.png", "02.png", "03.png")
    assert select_row(rows, 0) == (rows[0], 0)
    assert select_row(rows, 1) == (rows[1], 1)
    assert select_row(rows, 2) == (rows[2], 2)


def test_select_row_clamps():
    rows = _rows("01.png", "02.png", "03.png")
    assert select_row(rows, 9) == (rows[2], 2)     # past the end -> last row
    assert select_row(rows, -1) == (rows[0], 0)
    assert select_row(rows, None) == (rows[0], 0)


def test_select_row_without_rows_raises():
    with pytest.raises(ValueError, match="no pictures"):
        select_row([], 0)


# ── stem ────────────────────────────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("name, expected", [
    ("07.png", "07"), ("a.b.png", "a.b"), ("photo.JPEG", "photo"), ("noext", "noext"),
    (".png", ".png"), ("sub/07.png", "07"), ("sub\\07.webp", "07"),
])
def test_stem(name, expected):
    assert stem(name) == expected


# ── apply_prompts: by order ─────────────────────────────────────────────────────────────────────

def test_order_three_rows_three_prompts():
    rows = _rows("1.png", "2.png", "3.png")
    raw = json.dumps([{"positive": "p1", "negative": "n1"}, {"positive": "p2"}, {"positive": "p3"}])
    new, report = apply_prompts(rows, raw)
    assert [(r["positive"], r["negative"]) for r in new] == [("p1", "n1"), ("p2", ""), ("p3", "")]
    assert report == {"mode": "order", "filled": 3, "unmatched": [], "extra_prompts": 0, "extra_rows": 0}
    assert rows[0]["positive"] == ""               # the input rows are not changed in place


def test_order_three_rows_two_prompts_keeps_row_three():
    rows = _rows("1.png", "2.png", "3.png", positive="old", negative="old n")
    new, report = apply_prompts(rows, json.dumps(["p1", "p2"]))
    assert [r["positive"] for r in new] == ["p1", "p2", "old"]
    assert new[2]["negative"] == "old n"
    assert report["filled"] == 2 and report["extra_rows"] == 1 and report["extra_prompts"] == 0


def test_order_two_rows_three_prompts_reports_left_over():
    rows = _rows("1.png", "2.png")
    new, report = apply_prompts(rows, json.dumps(["p1", "p2", "p3"]))
    assert [r["positive"] for r in new] == ["p1", "p2"]
    assert len(new) == 2                           # never adds rows
    assert report["extra_prompts"] == 1 and report["extra_rows"] == 0


# ── apply_prompts: one entry ────────────────────────────────────────────────────────────────────

def test_one_entry_fills_every_row():
    rows = _rows("1.png", "2.png", "3.png", positive="old")
    new, report = apply_prompts(rows, json.dumps([{"positive": "same", "negative": "n"}]))
    assert all((r["positive"], r["negative"]) == ("same", "n") for r in new)
    assert report["mode"] == "all" and report["filled"] == 3


# ── apply_prompts: by name ──────────────────────────────────────────────────────────────────────

def test_by_name_matches_with_and_without_ending_and_in_any_case():
    rows = _rows("01.png", "02.png", "03.png", "04.png", positive="old")
    raw = json.dumps([
        {"image": "03.png", "positive": "helmet"},
        {"image": "01", "positive": "fisherman", "negative": "blur"},
        {"image": "04.PNG", "positive": "fox"},
    ])
    new, report = apply_prompts(rows, raw)
    assert [r["positive"] for r in new] == ["fisherman", "old", "helmet", "fox"]   # 02 not named: keeps its text
    assert new[0]["negative"] == "blur"
    assert report["mode"] == "name" and report["filled"] == 3 and report["unmatched"] == []


def test_by_name_reports_entries_without_a_row():
    rows = _rows("01.png", "02.png")
    raw = json.dumps([{"image": "02.png", "positive": "x"}, {"image": "99.png", "positive": "y"}, {"positive": "z"}])
    new, report = apply_prompts(rows, raw)
    assert [r["positive"] for r in new] == ["", "x"]
    assert report["unmatched"] == ["99.png", "#3"]
    assert report["filled"] == 1


def test_by_name_wins_over_one_entry():
    rows = _rows("01.png", "02.png")
    new, report = apply_prompts(rows, json.dumps([{"image": "02.png", "positive": "only two"}]))
    assert [r["positive"] for r in new] == ["", "only two"]
    assert report["mode"] == "name"


def test_by_name_uses_the_original_name_of_a_renamed_upload():
    rows = [{"name": "07 (1).png", "source": "07.png", "subfolder": "", "type": "input", "positive": "", "negative": ""}]
    new, _ = apply_prompts(rows, json.dumps([{"image": "07.png", "positive": "seven"}]))
    assert new[0]["positive"] == "seven"


def test_bad_image_value_raises():
    with pytest.raises(ValueError, match="'image' must be a string"):
        apply_prompts(_rows("1.png"), json.dumps([{"image": 3, "positive": "x"}]))


# ── apply_prompts: the Prompt Batch list, unchanged ─────────────────────────────────────────────

@pytest.mark.parametrize("raw", [
    json.dumps([{"positive": "a", "negative": "na"}, {"positive": "b"}]),
    json.dumps(["a", "b"]),
    json.dumps({"prompts": [{"positive": "a", "negative": "na"}, "b"]}),
    json.dumps([{"prompt": "a", "negative": "na"}, {"positive": "b"}]),
])
def test_prompt_batch_lists_are_accepted(raw):
    new, report = apply_prompts(_rows("1.png", "2.png"), raw)
    assert [r["positive"] for r in new] == ["a", "b"]
    assert report["mode"] == "order"


def test_malformed_prompt_list_raises_the_prompt_batch_sentence():
    with pytest.raises(ValueError, match="Malformed JSON"):
        apply_prompts(_rows("1.png"), "{nope")
    with pytest.raises(ValueError, match="'positive' is empty"):
        apply_prompts(_rows("1.png"), json.dumps([{"positive": " "}]))


def test_no_rows_says_add_pictures_first():
    with pytest.raises(ValueError, match="add pictures first"):
        apply_prompts([], json.dumps(["a"]))
