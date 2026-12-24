# tests/test_card_core.py
import json
import random
import re
import struct
import time
from pathlib import Path

import pytest

CARDS = Path(__file__).resolve().parent.parent / "web" / "cards"
FONTS = CARDS / "fonts"
STARTERS = ["creature-duel", "oracle-deck", "stat-battle", "party-quiz", "monster-battle", "card-back"]
SAMPLE_DECKS = {"creature-duel": "latent-realms", "oracle-deck": "oracle-of-dawn", "stat-battle": "beast-battle",
                "party-quiz": "pub-quiz", "monster-battle": "wild-drakes", "card-back": "card-back"}


def test_the_shipped_files_are_there():
    for layout, deck in SAMPLE_DECKS.items():
        lay = json.loads((CARDS / "layouts" / f"{layout}.json").read_text(encoding="utf-8"))
        dk = json.loads((CARDS / "decks" / f"{deck}.json").read_text(encoding="utf-8"))
        assert lay["format"] == "itl-card-layout" and dk["format"] == "itl-card-deck" and dk["layout"] == layout
        assert "pictures" not in dk and len(dk["cards"]) >= (1 if layout == "card-back" else 2)      # one back for all cards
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
    framed = {"frameWords": "red and gold", "fields": [{"kind": "text", "box": [0, 0, 1, 1], "frame": "badge", "frameWords": "a disc"}]}
    assert {key: C.read_layout({**ok, **framed})[key] for key in framed} == framed      # what a frame is made of stays too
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


CASES = json.loads((Path(__file__).parent / "card_cases.json").read_text(encoding="utf-8"))


def half_em(kind, text, px):
    return len(text) * px * 0.5


def stepped(kind, text, px):
    """Letters of whole pixels, as Pillow sets small text: a size can grow without the width growing."""
    return len(text) * C.half_up(px * 0.25)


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


@pytest.mark.parametrize("case", CASES["fit_line_stepped"], ids=lambda case: str(case["start_px"]))
def test_fit_line_with_letters_of_whole_pixels(case):
    assert C.fit_line(case["text"], case["width"], case["start_px"], stepped) == (case["px"], case["shrunk"])


@pytest.mark.parametrize("measure", [half_em, stepped])
def test_fit_line_gives_what_the_plain_loop_gives(measure):
    def plain_loop(text, width, start_px):
        px = float(start_px)
        while px > C.SMALLEST_LINE_PX and measure("text", text, px) > width:
            px = max(float(C.SMALLEST_LINE_PX), px - 0.5)
        return px, px < start_px * 0.5

    rnd = random.Random(20261222)
    for _ in range(5000):
        text, start_px = "i" * rnd.randint(0, 60), rnd.uniform(1, 400)
        width = rnd.choice([0, -3, *[rnd.uniform(0.1, 900)] * 8])
        assert C.fit_line(text, width, start_px, measure) == plain_loop(text, width, start_px), (text, width, start_px)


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


def test_an_icon_inside_bold_or_italic_words_is_an_icon():
    assert C.parse_runs("**Pay {3}:** draw") == [("bold", "Pay "), ("icon", "3"), ("bold", ":"), ("text", " draw")]
    assert C.parse_runs("***Pay {3}:*** draw") == [("both", "Pay "), ("icon", "3"), ("both", ":"), ("text", " draw")]
    p = C.split_paragraphs("*The {ember} never sleeps.*\n{ember} *burns*")
    assert [x["flavour"] for x in p] == [True, False]


def test_the_last_line_rule_moves_a_whole_word():
    # "bb" and "." are two runs but one word; the line before must keep a word
    r = C.fit_block(C.split_paragraphs("aaaa **bb**. cccc"), 90, 100, 20, 20, 0.25, half_em)
    assert [[u[1] for u in line["units"]] for line in r["lines"]] == [["aaaa "], ["bb", ". ", "cccc"]]
    r = C.fit_block(C.split_paragraphs("aaaa cccc"), 60, 100, 20, 20, 0.25, half_em)
    assert [[u[1] for u in line["units"]] for line in r["lines"]] == [["aaaa "], ["cccc"]]


def test_marks_need_a_letter_right_inside_them():
    assert C.parse_runs("2 * 3 * 4") == [("text", "2 * 3 * 4")]
    assert C.parse_runs("** not bold **") == [("text", "** not bold **")]
    assert C.parse_runs("***Swift***") == [("both", "Swift")]
    assert C.parse_runs("**Swift.** Deals *2*.") == [("bold", "Swift."), ("text", " Deals "), ("italic", "2"), ("text", ".")]


@pytest.mark.parametrize("case", CASES["parse_runs"], ids=lambda case: case["text"])
def test_marks_in_a_paragraph(case):
    # several marks in one paragraph, and a mark inside another: what stands in both is bold and italic
    assert C.parse_runs(case["text"]) == [tuple(run) for run in case["runs"]]
    assert [p["flavour"] for p in C.split_paragraphs(case["text"])] == [case["flavour"]]


def test_made_up_lines_are_read_as_in_the_page():
    # full of stars and braces, the same lines in both languages; a stamp for every hundred of them
    case, seed, stamps = CASES["made_up_lines"], 7, []

    def below(most):
        nonlocal seed
        seed = seed * 16807 % 2147483647
        return seed % most

    for _ in case["stamps"]:
        told = []
        for _ in range(100):
            line = "".join([case["bits"][below(len(case["bits"]))] for _ in range(1 + below(9))])
            told += [f"{line} -> {p['flavour']:d} {'|'.join(f'{kind}:{text}' for kind, text in p['runs'])}" for p in C.split_paragraphs(line)]
        stamps.append(C.card_stamp({"lines": "\n".join(told)}))
    assert stamps == case["stamps"]


def test_a_torn_group_is_only_the_second_choice():
    def fit(text, width, min_px):
        r = C.fit_block(C.split_paragraphs(text), width, 100, 20, min_px, 0.25, half_em)
        return r["px"], r["fits"], [[u[1] for u in line["units"]] for line in r["lines"]]

    # the bold word and its full stop stay together, and the block shrinks for that, as it does without the marks
    assert fit("**aaaaaaaaa**. bb", 90, 10) == (18.0, True, [["aaaaaaaaa", ". "], ["bb"]])
    assert fit("aaaaaaaaa. bb", 90, 10) == (18.0, True, [["aaaaaaaaa. "], ["bb"]])
    # no size down to min keeps them together: the largest size at which the parts fit one by one
    assert fit("**aaaaaaaaaaaa**. bb", 70, 11) == (11.5, True, [["aaaaaaaaaaaa"], [". ", "bb"]])


def test_only_a_space_or_a_tab_is_stripped_from_a_paragraph():
    assert C.split_paragraphs(" \t\u00a0x \t") == [{"runs": [("text", "\u00a0x")], "flavour": False}]


def test_widths_are_added_one_by_one():
    # a plain loop, as JavaScript adds: ten times 0.1 is not 1.0 (sum() of Python 3.12 would correct that)
    assert C.line_width([("text", "a")] * 10, 1, lambda kind, text, px: 0.1) == 0.9999999999999999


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


def test_a_group_wider_than_the_box_is_broken_between_its_parts():
    # 4 + 4 + 2 letters without a space, in a box of 6: the parts are placed one by one
    r = C.fit_block(C.split_paragraphs("a **bbbb***cccc*dd"), 60, 200, 20, 20, 0.25, half_em)
    assert [[u[1] for u in line["units"]] for line in r["lines"]] == [["a ", "bbbb"], ["cccc", "dd"]]


def test_whole_pixels_round_halves_up():
    assert [C.half_up(v) for v in (0.5, 1.5, 2.5, 412.5, 2.4999, -0.5)] == [1, 2, 3, 413, 2, 0]
    layout = C.read_layout({"format": "itl-card-layout", "size": {"width_mm": 69.85, "height_mm": 95.25}, "fields": []})
    assert C.card_px(layout, 150)[0] == 413          # 69.85 / 25.4 * 150 is exactly 412.5; round() gave 412


def test_a_card_label_is_one_line():
    assert C.card_label({"name": "Two\nLines  here"}, 0) == "Two Lines here"


def test_stat_part():
    assert [C.stat_part(v) for v in ("88", " 12 ", "7,5", "7.5", "0", "150", "-3")] == [0.88, 0.12, 0.075, 0.075, 0.0, 1.0, 0.0]
    assert [C.stat_part(v) for v in ("", "strong", "88%", "88/100", "1e3", "nan", "1.2.3")] == [None] * 7


def _layout_with(**field):
    return {"format": "itl-card-layout", "size": {"width_mm": 63.5, "height_mm": 88.9},
            "fields": [{"kind": "shape", "box": [0, 0, 1, 1]}, {"kind": "text", "takes": "name", "box": [0, 0, 1, 0.1], **field}]}


@pytest.mark.parametrize("case", CASES["layout_errors"], ids=lambda case: json.dumps(case["field"])[:80])
def test_a_wrong_value_in_a_field_names_the_field_and_the_key(case):
    with pytest.raises(ValueError) as e:
        C.read_layout(_layout_with(**case["field"]))
    assert all(w in str(e.value) for w in case["words"]), str(e.value)


@pytest.mark.parametrize("case", CASES["layout_errors_top"], ids=lambda case: json.dumps(case["change"]))
def test_a_wrong_value_outside_the_fields_is_named(case):
    with pytest.raises(ValueError) as e:
        C.read_layout({**_layout_with(), **case["change"]})
    assert all(w in str(e.value) for w in case["words"]), str(e.value)


@pytest.mark.parametrize("text", ["3", "null", "[1]", '"compositional_deconstruction"', "true"])
def test_a_text_that_is_json_and_no_object_is_no_layout(text):
    with pytest.raises(ValueError) as e:
        C.read_layout(text)
    assert str(e.value) == 'This is not a card layout: a layout file says "format": "itl-card-layout".'


def test_where_a_problem_is_uses_texts_only():
    # the same sentences as in tests/js/card_core.check.mjs, whatever the name of the field is
    for field, words in [({"name": {"toString": 1}}, 'field 2 (name): "name" must be a text.'),
                         ({"name": 5, "takes": None}, 'field 2 (text): "name" must be a text.'),
                         ({"takes": 5}, 'field 2 (text): "takes" must be a text.'),
                         ({"name": "Rules", "max": 501}, 'field 2 (Rules): "max" must be above 0 and at most 500.')]:
        with pytest.raises(ValueError) as e:
            C.read_layout(_layout_with(**field))
        assert str(e.value) == f"The card layout has a problem in {words}"


def test_the_largest_sizes_are_read():
    size = {"width_mm": 2000, "height_mm": 2000, "dpi": 2400, "name": None}
    layout = C.read_layout({**_layout_with(max=500, min=500, lineW=200, borderW=200, radius=100, box=[-4, -4, 4, 4]), "size": size})
    assert (layout["size"]["width_mm"], layout["size"]["height_mm"], layout["size"]["dpi"]) == (2000, 2000, 2400)
    with pytest.raises(ValueError, match='"max"'):
        C.read_layout(_layout_with(max=4000))


def test_a_layout_has_at_most_200_fields():
    field = {"kind": "shape", "box": [0, 0, 1, 1]}
    assert len(C.read_layout({**_layout_with(), "fields": [field] * 200})["fields"]) == 200
    with pytest.raises(ValueError, match="200"):
        C.read_layout({**_layout_with(), "fields": [field] * 201})


@pytest.mark.parametrize("key", ["takes", "showIf", "label", "name"])
def test_the_texts_of_a_field_have_at_most_2000_characters(key):
    for letter in "a\U0001F409":                                        # an emoji is one character in both languages
        assert C.read_layout(_layout_with(**{key: letter * 2000}))["fields"][1][key] == letter * 2000
        with pytest.raises(ValueError, match=f'field 2.*"{key}".*2000') as e:
            C.read_layout(_layout_with(**{key: letter * 2001}))
        assert len(str(e.value)) < 300                                  # a sentence, not the whole text


@pytest.mark.parametrize("value", ["9" * 5000, "[" * 100000 + "]" * 100000], ids=["5000 digits", "100000 lists"])
def test_json_python_cannot_hold_is_a_sentence(value):
    with pytest.raises(ValueError, match="^The card layout is not valid JSON: [^:]*[.]$"):
        C.read_layout('{"format": "itl-card-layout", "size": {"width_mm": %s, "height_mm": 88.9}, "fields": []}' % value)
    with pytest.raises(ValueError, match="^The deck is not valid JSON: [^:]*[.]$"):
        C.read_deck('[{"power": %s}]' % value)


def test_a_whole_number_too_large_for_a_float_is_no_number():
    layout = {**_layout_with(), "version": 10 ** 400}
    assert C.read_layout(layout)["version"] == 10 ** 400                # as in the browser, which reads it as infinite
    with pytest.raises(ValueError, match="width_mm"):
        C.read_layout({**_layout_with(), "size": {"width_mm": 10 ** 400, "height_mm": 88.9}})


@pytest.mark.parametrize("word", ["NaN", "Infinity", "-Infinity"])
def test_nan_and_infinity_are_no_json(word):
    with pytest.raises(ValueError, match="The card layout is not valid JSON"):
        C.read_layout('{"format": "itl-card-layout", "size": {"width_mm": %s, "height_mm": 88.9}, "fields": []}' % word)
    with pytest.raises(ValueError, match="The deck is not valid JSON"):
        C.read_deck('[{"power": %s}]' % word)


def test_fitting_a_line_does_not_walk():
    calls = []

    def counting(kind, text, px):
        calls.append(px)
        return half_em(kind, text, px)

    assert C.fit_line("aaaaaaaaaa", 100, 1000000, counting) == (20.0, True)
    assert len(calls) < 100


def test_a_wrong_background_is_a_sentence():
    with pytest.raises(ValueError, match="background"):
        C.read_layout({**_layout_with(), "background": "white"})


def test_the_limits_of_a_field_themselves_are_fine():
    # a gradient is a fill, a background and a value of fillBy; an empty colour is one that is not set
    C.read_layout({**_layout_with(scale=2, weight=1000, max=0.5, min=0.5, lineW=0, borderW=0, radius=0, cols=[0, 1],
                                  fill="linear-gradient(#fff, #000)", color="", line=None, border="",
                                  fillBy={"col": "a", "map": {"x": "linear-gradient(#fff, #000)", "y": ""}}),
                   "background": "linear-gradient(#fff, #000)"})


def test_units():
    assert C.to_mm(2.5, "in", 300) == pytest.approx(63.5)
    assert C.to_mm(750, "px", 300) == pytest.approx(63.5)
    assert C.to_mm(63.5, "mm", 600) == 63.5
    assert C.from_mm(63.5, "px", 300) == 750 and C.from_mm(63.5, "px", 600) == 1500
    assert C.from_mm(63.5, "in", 300) == pytest.approx(2.5)
    assert C.parse_number("63,5") == 63.5 and C.parse_number(" 2.5 ") == 2.5
    for bad in ("abc", "", "2.5 in", "1,2,3", None):
        assert C.parse_number(bad) is None


def test_units_give_what_the_browser_gives():
    for text, number in CASES["numbers"]:
        assert C.parse_number(text) == number, text
    for value, unit, dpi, mm in CASES["to_mm"]:
        assert C.to_mm(value, unit, dpi) == pytest.approx(mm), (value, unit)
    for mm, unit, dpi, value in CASES["from_mm"]:
        assert C.from_mm(mm, unit, dpi) == pytest.approx(value), (mm, unit)
    for width, height, good in CASES["size_ok"]:
        assert C.size_ok(width, height) is good, (width, height)


def test_size_limits():
    assert C.SIZE_LIMITS_MM == (20.0, 300.0)
    assert C.size_ok(20, 300) and not C.size_ok(19.9, 80) and not C.size_ok(80, 300.1) and not C.size_ok(0, -4)


def test_pixels_with_bleed():
    lay = _layout("creature-duel")
    assert C.card_px(lay, bleed=True) == (820, 1120) and C.card_px(lay, 600, bleed=True) == (1642, 2242)
    assert C.bleed_px(lay) == 35 and C.bleed_px(lay, 600) == 71
    lay["size"]["bleed_mm"] = 3.175
    assert C.bleed_px(lay, 100) == 13                           # exactly 12.5 pixels: a half goes up, as in the browser
    lay["size"]["bleed_mm"] = 0
    assert C.card_px(lay, bleed=True) == (750, 1050)
    lay["size"]["bleed_mm"] = 1e308                             # a file can say so: too large to make, but a number
    assert C.bleed_px(lay, 2400) == C.bleed_px(lay) == 100_000


def test_the_sizes_file():
    one = {"name": "Dungeon tile", "width_mm": 80, "height_mm": 80}
    text = C.write_sizes([one])
    assert json.loads(text) == {"format": "itl-card-sizes", "version": 1, "sizes": [one]}
    assert C.read_sizes(text) == ([one], "") and C.read_sizes("") == ([], "")
    sizes, problem = C.read_sizes("{nope")
    assert sizes == [] and "sizes.json" in problem
    mixed = {"format": "itl-card-sizes", "version": 1, "sizes": [
        one, {"name": "", "width_mm": 50, "height_mm": 50}, {"name": "tiny", "width_mm": 5, "height_mm": 50},
        {"name": "Dungeon tile", "width_mm": 90, "height_mm": 90}, "words"]}
    sizes, problem = C.read_sizes(json.dumps(mixed))
    assert sizes == [{"name": "Dungeon tile", "width_mm": 90, "height_mm": 90}]      # of two with one name the later one counts
    assert "3" in problem


@pytest.mark.parametrize("case", CASES["sizes"], ids=lambda case: json.dumps(case["raw"])[:80])
def test_the_sizes_file_is_read_as_in_the_browser(case):
    assert C.read_sizes(case["raw"]) == (case["sizes"], case["problem"])


def test_a_sizes_file_holds_at_most_100_sizes():
    many = [{"name": f"size {i}", "width_mm": 50, "height_mm": 50} for i in range(103)]
    sizes, problem = C.read_sizes(json.dumps({"format": "itl-card-sizes", "version": 1, "sizes": many + many[:1]}))
    assert sizes == many[:100] and problem.startswith("sizes.json: 3 entries ")
    assert C.read_sizes(None) == ([], "")


def test_the_text_of_the_sizes_file():
    sizes = [{"name": "Kachel \u00fc", "width_mm": 80.0, "height_mm": 80.5, "more": 1}, {"name": "b", "width_mm": 20, "height_mm": 300}]
    assert C.write_sizes(sizes) == """{
  "format": "itl-card-sizes",
  "version": 1,
  "sizes": [
    {
      "name": "Kachel \u00fc",
      "width_mm": 80,
      "height_mm": 80.5
    },
    {
      "name": "b",
      "width_mm": 20,
      "height_mm": 300
    }
  ]
}
"""


def test_text_over_the_safe_edge():
    lay = _layout("creature-duel")                                   # safe edge 3 mm = 4.7 % of the width
    assert C.crosses_safe_edge({"kind": "text", "box": [0.02, 0.5, 0.5, 0.1]}, lay)
    assert not C.crosses_safe_edge({"kind": "text", "box": [0.085, 0.05, 0.56, 0.06]}, lay)
    assert not C.crosses_safe_edge({"kind": "shape", "box": [0, 0, 1, 1]}, lay)       # only text, text blocks, lists and icons count


@pytest.mark.parametrize("case", CASES["safe_edge"], ids=lambda case: json.dumps(case["field"]))
def test_the_safe_edge_as_in_the_browser(case):
    lay = _layout("creature-duel")
    lay["size"].update(case["size"])
    assert C.crosses_safe_edge(case["field"], lay) is case["crosses"]


def test_no_text_of_a_starter_crosses_the_safe_edge():
    for name in STARTERS:
        lay = _layout(name)
        assert not [f for f in lay["fields"] if C.crosses_safe_edge(f, lay)], name


def test_csv_out_and_back():
    cards = [{"id": "001", "name": 'Drake, the "Red"', "rules": "line one\nline two"}, {"id": "002", "name": "\u00dcmlaut", "rules": ""}]
    text = C.write_csv(["id", "name", "rules"], cards)
    assert text.startswith("\ufeffid,name,rules\r\n") and text.endswith("\r\n")
    assert C.read_csv(text) == cards
    assert C.write_csv(["id", "missing"], [{"id": "1"}]) == "\ufeffid,missing\r\n1,\r\n"


def test_csv_in_from_a_spreadsheet():
    assert C.read_csv("id;name\r\n1;Drake\r\n2;Tide\r\n") == [{"id": "1", "name": "Drake"}, {"id": "2", "name": "Tide"}]
    assert C.read_csv("id\tname\n1\tDrake\n") == [{"id": "1", "name": "Drake"}]
    assert C.read_csv("id,name\n1,Drake\n\n,\n") == [{"id": "1", "name": "Drake"}]          # empty lines are no cards
    assert C.read_csv("") == [] and C.read_csv("id,name\n") == []
    assert C.read_csv("id,name\n1\n") == [{"id": "1", "name": ""}]                          # a short line
    assert C.read_csv(" id , name \n1,2\n") == [{"id": "1", "name": "2"}]                   # names are trimmed
    assert C.read_csv("id,name,name,\n1,a,b,\n") == [{"id": "1", "name": "a", "name_2": "b"}]
    assert C.read_csv('<b>,"a""b",__proto__\n1,2,3\n') == [{"<b>": "1", 'a"b': "2", "__proto__": "3"}]
    assert C.read_csv('id;rules\n1;"a;b\nc"\n') == [{"id": "1", "rules": "a;b\nc"}]


@pytest.mark.parametrize("case", CASES["csv"], ids=lambda case: json.dumps(case["text"])[:60])
def test_csv_is_read_as_in_the_browser(case):
    if "error" in case:
        with pytest.raises(ValueError) as e:
            C.read_csv(case["text"])
        assert str(e.value) == case["error"]
    else:
        assert C.read_csv(case["text"]) == case["cards"]


def test_csv_is_written_as_in_the_browser():
    for case in CASES["csv_out"]:
        assert C.write_csv(case["columns"], case["cards"], case.get("separator", ",")) == case["text"]
        assert [{c: v for c, v in card.items() if v} for card in C.read_csv(case["text"])] == case["cards"]


def test_a_sheet_has_the_limits_of_a_deck():
    assert len(C.read_csv("id\n" + "1\n" * 5000)) == 5000
    with pytest.raises(ValueError, match="^The deck has 5001 cards; it can have at most 5000.$"):
        C.read_csv("id\n" + "1\n" * 5001)
    with pytest.raises(ValueError, match="^The sheet has 201 columns; a card can have at most 200.$"):
        C.read_csv(",".join(["a"] * 201) + "\n1\n")
    assert list(C.read_csv(",".join(["a"] * 200) + "\n1\n")[0])[-1] == "a_200"
    with pytest.raises(ValueError, match="card 1: the name of a column can have at most 200"):
        C.read_csv("a" * 201 + "\n1\n")
    with pytest.raises(ValueError, match='card 2: the text in "id" has more than 100000'):
        C.read_csv("id\n1\n" + "1" * 100001)


def test_columns_shown_and_columns_kept():
    lay = _layout("party-quiz")
    shown, unused = C.all_columns(lay, [{"id": "1", "question": "q", "rarity": "rare"}, {"artist": "me", "category": "Nature"}])
    assert shown == ["category", "id", "question", "answer"] and unused == ["rarity", "artist"]
    assert C.all_columns(None, [{"b": "1", "a": "2"}, {"c": "3"}]) == (["b", "a", "c"], [])


@pytest.mark.parametrize("case", CASES["columns"], ids=lambda case: json.dumps(case["takes"]))
def test_columns_come_in_the_order_of_the_browser(case):
    lay = None if case["takes"] is None else {"fields": [{"kind": "text", "takes": takes} for takes in case["takes"]]}
    assert C.all_columns(lay, case["cards"]) == (case["shown"], case["unused"])


def test_which_cards_a_run_makes():
    cards = [{"id": "1"}, {"id": "2"}, {"id": "3"}]
    assert C.select_cards(cards, "all cards", 2) == [(0, cards[0]), (1, cards[1]), (2, cards[2])]
    assert C.select_cards(cards, "only the chosen card", 2) == [(1, cards[1])]
    assert C.select_cards(cards, "only the chosen card", 3) == [(2, cards[2])]
    for number in (0, 4):
        with pytest.raises(ValueError, match="3 cards"):
            C.select_cards(cards, "only the chosen card", number)
    with pytest.raises(ValueError, match="no cards"):
        C.select_cards([], "all cards", 1)
    assert C.MAKE == ("all cards", "only the chosen card")


@pytest.mark.parametrize("case", CASES["select"], ids=lambda case: f"{case['make']}, {case['number']} of {case['cards']}")
def test_cards_are_chosen_as_in_the_browser(case):
    cards = [{"id": str(i)} for i in range(case["cards"])]
    if "error" in case:
        with pytest.raises(ValueError) as e:
            C.select_cards(cards, case["make"], case["number"])
        assert str(e.value) == case["error"]
    else:
        assert C.select_cards(cards, case["make"], case["number"]) == [(i, cards[i]) for i in case["picked"]]


def test_a_deck_written_and_read_again():
    deck = C.read_deck({"format": "itl-card-deck", "version": 1, "name": "d", "layout": "creature-duel", "x": 1,
                        "cards": [{"id": "1", "<b>": "y"}]})
    assert json.loads(C.write_deck(deck)) == {"format": "itl-card-deck", "version": 1, "name": "d", "layout": "creature-duel",
                                              "x": 1, "cards": [{"id": "1", "<b>": "y"}]}
    assert json.loads(C.write_deck(C.read_deck([{"a": 1}])))["cards"] == [{"a": "1"}]


def test_the_text_of_a_deck_file():
    deck = C.read_deck({"x": {"y": []}, "cards": [{"id": "\u00fc"}], "name": "d", "layout": "l",
                        "pictures": {"art": {"folder": "a", "subfolder": "itl_cards/d/a", "files": []}}})
    assert C.write_deck(deck) == """{
  "format": "itl-card-deck",
  "version": 1,
  "name": "d",
  "layout": "l",
  "pictures": {
    "art": {
      "folder": "a",
      "subfolder": "itl_cards/d/a",
      "files": []
    }
  },
  "x": {
    "y": []
  },
  "cards": [
    {
      "id": "\u00fc"
    }
  ]
}
"""
    for name in SAMPLE_DECKS.values():
        text = (CARDS / "decks" / f"{name}.json").read_text(encoding="utf-8")
        assert json.loads(C.write_deck(C.read_deck(text))) == json.loads(text)


def _made_deck(cards, columns, name, value, letter):
    card = {letter * name: letter * value, **{f"c{i}": "" for i in range(1, columns)}}
    return json.dumps([card] * cards)


@pytest.mark.parametrize("case", CASES["deck_errors"], ids=lambda case: str(case.get("make") or case["raw"])[:90])
def test_a_deck_that_cannot_be_used_says_why(case):
    raw = _made_deck(**case["make"]) if "make" in case else case["raw"]
    if case["error"] is None:
        assert C.read_deck(raw)["cards"]
        return
    with pytest.raises(ValueError) as e:
        C.read_deck(raw)
    assert str(e.value) == case["error"]


def F(name, size=10, modified=1):
    return {"name": name, "size": size, "modified": modified}


def _names(files):
    return [f["name"] for f in files]


def test_the_pictures_of_a_folder_in_natural_order():
    for case in CASES["folder_pictures"]:
        assert C.folder_pictures(case["paths"]) == case["names"]
    assert C.stem("Cinderwing Drake.final.PNG") == "Cinderwing Drake.final" and C.stem("noext") == "noext"
    assert C.stem("v1.2") == "v1.2" and C.stem("a.png.jpg") == "a.png"              # only the ending of a picture is one


@pytest.mark.parametrize("names", CASES["natural"], ids=lambda names: json.dumps(names)[:60])
def test_names_come_in_the_order_of_the_browser(names):
    rnd = random.Random(20261222)
    for _ in range(20):
        assert sorted(rnd.sample(names, len(names)), key=C.natural_key) == names


def test_slug():
    for text, wanted in CASES["slug"]:
        assert C.slug(text) == wanted, repr(text)


def test_what_a_re_read_brings():
    for case in CASES["reread"]:
        r = C.reread(case["known"], case["found"])
        for part in ("new", "changed", "unchanged", "files"):
            assert _names(r[part]) == case[part]
        assert r["text"] == case["text"]
    r = C.reread([F("b.png", 10, 1)], [F("b.png", 12, 1)])
    assert r["files"] == r["changed"] == [F("b.png", 12, 1)]                        # what is found now counts


def test_a_cards_value_finds_its_file():
    files = CASES["find_picture"]["files"]
    for value, name in CASES["find_picture"]["cases"]:
        assert (C.find_picture(files, value) or {}).get("name") == name, repr(value)


def test_match_by_name():
    for case in CASES["match_by_name"]:
        before = json.dumps(case["cards"])
        out, report = C.match_by_name(case["cards"], case["column"], case["files"], case["name_column"])
        assert [c[case["column"]] if case["column"] in c else "" for c in out] == case["values"]
        assert report == {key: case[key] for key in ("matched", "open", "text")}
        assert json.dumps(case["cards"]) == before                                  # the given cards are not changed


@pytest.mark.parametrize("case", CASES["match"], ids=lambda case: case.get("what") or json.dumps([case["cards"], case["files"]])[:90])
def test_match_by_name_takes_the_picture_that_is_meant(case):
    out, report = C.match_by_name(case["cards"], "art", [F(name) for name in case["files"]], case["name_column"])
    assert [c.get("art", "") for c in out] == case["cells"]
    assert (report["matched"], report["open"]) == (case["matched"], case["open"])


def test_a_match_gives_no_card_more_columns_than_it_can_have():
    full = {f"c{i}": "x" for i in range(200)}
    assert C.match_by_name([{**full, "c0": "ab"}], "art", [F("ab.png")], "c0")[1]["matched"] == 0
    assert C.match_by_name([{**full, "c0": "ab", "c1": ""}], "c1", [F("ab.png")], "c0")[1]["matched"] == 1


def test_which_folders_a_deck_needs():
    assert C.picture_sources(_layout("creature-duel"), [{"cost": "{2}{dusk}"}]) == ["frame", "art", "icons"]
    assert C.picture_sources(_layout("oracle-deck"), [{"title": "x"}]) == ["art"]
    assert C.picture_sources(_layout("party-quiz"), [{"question": "a {ember} in a text"}]) == ["icons"]
    assert C.picture_sources(_layout("party-quiz"), [{"question": "{3} and {X} are numbers"}]) == []
    for case in CASES["picture_sources"]:
        layout = None if case["fields"] is None else {"fields": case["fields"]}
        assert C.picture_sources(layout, case["cards"]) == case["sources"]
    assert C.picture_sources({"fields": []}, [{"a": "{" + "a" * 100_000}]) == []     # and it does not take minutes


def test_a_path_stays_inside_its_folder(tmp_path):
    base = str(tmp_path)
    assert C.safe_subpath(base, "itl_cards/d/art", "a.png") == str(tmp_path / "itl_cards" / "d" / "art" / "a.png")
    for sub, name in [("../x", "a.png"), ("itl_cards", "../../a.png"), ("C:/Windows", "a.png"), ("/etc", "a.png"), ("a", "b/c.png"),
                      ("itl_image_batch", "a.png"), ("itl_cards/d/art", "../a.png"), ("itl_cards/d/art", "..\\a.png"),
                      ("itl_cards/d/art", ".."), (None, "a.png")]:
        with pytest.raises(ValueError, match="^A picture path leaves ComfyUI's input folder: ") as e:
            C.safe_subpath(base, sub, name)
        assert str(e.value).endswith(f": {sub}/{name}")


def test_a_list_of_single_pictures_has_no_folder():
    deck = {"cards": [], "pictures": {"art": {"folder": "", "subfolder": "itl_cards/d/art-1", "files": [F("a.png")]}}}
    assert C.read_deck(deck)["pictures"] == deck["pictures"]


def test_a_part_lists_at_most_2000_pictures():
    def deck(count):
        files = [F(f"{i}.png") for i in range(count)]
        return {"cards": [], "pictures": {"art": {"folder": "a", "subfolder": "itl_cards/d/a", "files": files}}}
    assert len(C.read_deck(deck(2000))["pictures"]["art"]["files"]) == 2000 == C.MOST_PICTURES
    with pytest.raises(ValueError) as e:
        C.read_deck(deck(2001))
    assert str(e.value) == 'The deck has a problem in the pictures of "art": it lists more than 2000 pictures.'


# ---------- the placing of a picture ----------
def test_reading_and_writing_a_placing():
    assert C.DEFAULT_PLACE == (50.0, 45.0, 100.0)
    assert C.parse_place("50 35 115") == (50.0, 35.0, 115.0)
    assert C.parse_place(" 0  100 ") == (0.0, 100.0, 100.0)                  # a zoom left out is 100
    assert C.parse_place("50,35,115") == (50.0, 35.0, 115.0) and C.parse_place("50; 35; 115") == (50.0, 35.0, 115.0)
    assert C.parse_place("-20 140 50") == (0.0, 100.0, 100.0)                # held in range
    assert C.parse_place("50 50 900") == (50.0, 50.0, 300.0)
    for bad in ("", None, "left top", "50", "1 2 3 4"):
        assert C.parse_place(bad) is None
    assert C.write_place((50, 35.4, 115.2)) == "50 35 115"
    assert C.write_place((0.5, 35.5, 100)) == "1 36 100"                     # exact halves go up, as in the browser


@pytest.mark.parametrize("case", CASES["place"], ids=lambda case: json.dumps(case["text"]))
def test_a_placing_is_read_as_in_the_browser(case):
    assert C.parse_place(case["text"]) == (None if case["place"] is None else tuple(case["place"]))


def test_a_long_text_is_no_placing_and_takes_no_time():
    for text in ("5" + " " * 100_000 + "x", "5 5" + " " * 100_000 + "x", " " * 100_000, "5" * 100_000, "5," * 50_000):
        started = time.perf_counter()
        assert C.parse_place(text) is None
        assert time.perf_counter() - started < 0.5
    assert C.parse_place("9" * 400 + " 5") == (100.0, 5.0, 100.0)


@pytest.mark.parametrize("case", CASES["cover_box"])
def test_the_part_of_the_picture_that_is_shown(case):
    assert C.cover_box(*case["pic"], *case["box"], tuple(case["place"])) == pytest.approx(tuple(case["shown"]))


def test_the_shown_part_never_leaves_the_picture():
    rng = random.Random(11)
    for _ in range(5000):
        pic = rng.randint(1, 5000), rng.randint(1, 5000)
        place = rng.choice((0, 100, rng.uniform(0, 100))), rng.choice((0, 100, rng.uniform(0, 100))), rng.uniform(100, 300)
        left, top, right, bottom = C.cover_box(*pic, rng.randint(1, 2000), rng.randint(1, 2000), place)
        assert 0 <= left < right <= pic[0] and 0 <= top < bottom <= pic[1]


def test_a_cards_placing_wins_over_the_fields():
    field = {"kind": "picture", "takes": "art", "place": "10 20 150"}
    assert C.place_of(field, {"art_place": "50 35 115"}) == (50.0, 35.0, 115.0)
    assert C.place_of(field, {"art_place": ""}) == (10.0, 20.0, 150.0) and C.place_of(field, {}) == (10.0, 20.0, 150.0)
    assert C.place_of(field, {"art_place": "nonsense"}) == (10.0, 20.0, 150.0)
    assert C.place_of({"kind": "picture", "takes": "art"}, {}) == C.DEFAULT_PLACE
    # a name that a pattern puts together is no column, and has no column for a placing
    assert C.place_of({"kind": "picture", "takes": "[art]"}, {"art_place": "1 2", "[art]_place": "1 2"}) == C.DEFAULT_PLACE


@pytest.mark.parametrize("case", CASES["place_of"], ids=lambda case: json.dumps(case["card"]))
def test_the_first_field_of_a_layout_is_placed_as_in_the_browser(case):
    lay = _layout_with_fields(case["fields"])
    assert C.place_of(lay["fields"][0], case["card"], lay) == tuple(case["place"])
    assert C.place_problem(lay["fields"][0], case["card"], lay) == case["problem"]


def test_a_column_that_the_layout_reads_is_no_place_column():
    art = {"kind": "picture", "takes": "art"}
    assert C.place_column(art) == C.place_column(art, {"fields": [art]}) == "art_place"
    for other in ({"kind": "text", "takes": "art_place"}, {"kind": "text", "takes": "[art_place]/9"}, {"kind": "shape", "showIf": "art_place"}):
        assert C.place_column(art, {"fields": [other, art]}) is None


def test_a_placing_that_cannot_be_read_has_a_sentence():
    field = {"kind": "picture", "takes": "art"}
    assert C.place_problem(field, {"art_place": "left top"}) == (
        'the placing in "art_place" cannot be read; the layout\'s placing is used')
    for fine in ({}, {"art_place": ""}, {"art_place": " \u00a0\r\n"}, {"art_place": "50,35"}):
        assert C.place_problem(field, fine) == ""
    assert C.place_problem({"kind": "picture", "takes": "[art]"}, {"[art]_place": "x"}) == ""


def test_dragging_moves_the_picture_with_the_mouse():
    # a 1600 x 900 picture in a 400 x 300 box is shown 533 px wide: 133 px can be moved across, nothing down
    assert C.drag_place((50, 45, 100), -133.33, 40, 1600, 900, 400, 300) == pytest.approx((100.0, 45.0, 100.0), abs=0.1)
    assert C.drag_place((50, 45, 100), 66.67, 0, 1600, 900, 400, 300) == pytest.approx((0.0, 45.0, 100.0), abs=0.1)
    assert C.drag_place((50, 45, 100), 9999, 0, 1600, 900, 400, 300)[0] == 0.0          # never an empty strip
    assert C.drag_place((50, 50, 100), 10, 10, 800, 600, 400, 300) == (50, 50, 100)     # the same shape: nothing to move


@pytest.mark.parametrize("case", CASES["drag_place"], ids=lambda case: json.dumps([case["by"], case["sizes"]]))
def test_dragging_as_in_the_browser(case):
    assert C.drag_place(tuple(case["place"]), *case["by"], *case["sizes"]) == pytest.approx(tuple(case["to"]))


def test_place_columns_are_not_listed():
    lay, cards = _layout("creature-duel"), [{"name": "x", "art_place": "50 35 115", "frame_place": "", "rarity": "rare", "note_place": "x"}]
    shown, unused = C.all_columns(lay, cards)
    assert "art_place" not in shown and unused == ["rarity", "note_place"]          # only for picture columns
    assert C.place_columns(lay, cards) == ["frame_place", "art_place"]              # in the order of the picture columns
    assert C.place_columns(lay, [{"art": "x"}]) == [] and C.place_columns(None, cards) == []


@pytest.mark.parametrize("case", CASES["place_columns"], ids=lambda case: json.dumps(case["cards"])[:60])
def test_place_columns_as_in_the_browser(case):
    lay = case["fields"] and _layout_with_fields(case["fields"])
    assert C.all_columns(lay, case["cards"]) == (case["shown"], case["unused"])
    assert C.place_columns(lay, case["cards"]) == case["place"]


def _layout_with_fields(fields):
    return C.read_layout({"format": "itl-card-layout", "size": {"width_mm": 63.5, "height_mm": 88.9},
                          "fields": [{"box": [0, 0, 1, 1], **field} for field in fields]})


def test_the_placing_of_a_field_is_read_with_the_layout():
    for place in ("50 45 100", "10,20", "", None):
        assert _layout_with_fields([{"kind": "picture", "takes": "art", "place": place}])["fields"][0]["place"] == place


# ---------- the files of the finished cards ----------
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
    assert C.card_file_names("[name]", [{"name": "\u6771\u4eac"}])[0] == ["\u6771\u4eac.png"]


@pytest.mark.parametrize("pattern, name", [
    ('a/b\\c:d*e?f"g<h>i|j', "a-b-c-d-e-f-g-h-i-j"), ("x..y...z", "x.y.z"), ("..[id]..", "7"), (".hidden", "hidden"), ("CON", "CON_"), ("con.x", "con_.x"),
    ("Com1", "Com1_"), ("com10", "com10"), ("nul.", "nul_"), ("a\tb\nc", "a-b-c"), ("__a  -_b__", "a b"), ("[id] [name]", "7 ab"), ("Card [ID]", "Card"),
    ("[id][id]", "77"), ("   ", "7_ab"), ("[", "["), ("[]", "[]"), ("\u00e9", "\u00e9"), ("???", "card-001"),
])
def test_what_a_file_name_cannot_hold(pattern, name):
    assert C.card_file_names(pattern, [{"id": "7", "name": "Ab"}])[0] == [f"{name}.png"]


@pytest.mark.parametrize("pattern, name", [
    ("[id].png", "7"), ("[id].PNG", "7"), ("[id].png ", "7"), (".png", "7_ab"), (" .Png\t", "7_ab"), ("a.png.png", "a.png"), ("a.pngx", "a.pngx"), ("a.jpg", "a.jpg"),
    ("png", "png"), ("[id]png", "7png"),
])
def test_png_at_the_end_of_the_pattern_is_taken_off_once(pattern, name):
    assert C.card_file_names(pattern, [{"id": "7", "name": "Ab"}])[0] == [f"{name}.png"]


@pytest.mark.parametrize("text, name", [
    ("\u6771" * 120, "\u6771" * 66), ("\U0001F409" * 120, "\U0001F409" * 50), ("\u00e9" * 120, "\u00e9" * 100), ("x" * 300, "x" * 120),
    ("a\ud83db", "a-b"), ("a\udc09b", "a-b"), ("\ud83d", ""),                            # half an emoji
    ("\u6771" * 65 + "ab. -_" + "\u6771", "\u6771" * 65 + "ab"),                         # what stands at the new end goes too
    ("x" * 118 + ". y", "x" * 118), ("x" * 119 + " " + "y", "x" * 119),
    ("lpt0", "lpt0_"), ("LPT9.txt", "LPT9_.txt"), ("lpt10", "lpt10"), ("a\x7fb", "a-b"),
], ids=["3 bytes", "4 bytes", "2 bytes", "1 byte", "first half", "second half", "half alone", "end after bytes", "end after characters", "blank at the end",
        "lpt0", "lpt9", "lpt10", "u+007f"])
def test_a_name_is_cut_to_what_a_file_system_holds(text, name):
    assert C.clean_name(text) == name
    assert len(name.encode("utf-8")) <= C.MOST_FILE_BYTES


def test_the_number_of_a_twin_stands_behind_a_letter():
    # the shortening for "-2" ends in front of the blank and the dot, so they go: no "x .-2"
    name = "x" * 116 + ". yz"
    assert len(name) == 120 and C.clean_name(name) == name
    assert C.card_file_names(name, [{}, {}])[0] == [name + ".png", "x" * 116 + "-2.png"]
    # other scripts get a name for every card too
    names = C.card_file_names("[n]", [{"n": "\u6771" * 200}] * 12)[0]
    assert len(set(names)) == 12 and all(len(name.encode("utf-8")) < 255 for name in names)


def test_no_two_cards_get_one_file_name():
    names = lambda pattern, values: C.card_file_names(pattern, [{"n": value} for value in values])[0]
    assert names("[n]", ["a", "a", "a-2", "A"]) == ["a.png", "a-2.png", "a-2-2.png", "a-3.png"]
    assert names("X[n]", ["a", "A"]) == ["Xa.png", "Xa-2.png"]
    long = names("[n]", ["y" * 200] * 12)
    assert all(len(name) == 124 for name in long) and len(set(long)) == 12 and long[-1].endswith("-12.png")
    assert names("[n]", [12, None, True, 1.5]) == ["12.png", "card-002.png", "true.png", "1-5.png"]
    many, notes = C.card_file_names("same", [{}] * 50)
    assert len({name.lower() for name in many}) == 50 and len(notes) == 21 and notes[-1].startswith("29 more cards")
    with pytest.raises(ValueError, match="file_name can have at most 300"):
        C.card_file_names("x" * 301, [{}])


def test_the_names_of_the_largest_deck_take_no_time():
    started = time.perf_counter()
    assert len(set(C.card_file_names("same", [{}] * C.MOST_CARDS)[0])) == C.MOST_CARDS
    assert time.perf_counter() - started < 2


def test_the_folder_cards_are_saved_to():
    assert C.folder_name("cards/[deck]", "Latent Realms") == "cards/latent-realms"
    assert C.folder_name("cards/[deck]", "") == "cards/untitled" and C.folder_name("", "x") == C.folder_name("  ", "x") == ""
    assert C.folder_name("my cards\\set 1/", "x") == "my cards/set 1" and C.folder_name("a/ b /c", "x") == "a/b/c"
    assert C.folder_name("cards/[deck]/[deck]", "A/B") == "cards/a-b/a-b" and C.folder_name("con/x:y", "d") == "con_/x-y"
    for bad in ("../x", "cards/../../x", "C:/x", "c:x", "/x", "\\\\server\\share", "cards/[deck]/..", "a//b", "a/./b", "a/.../b", "a/ /b", "/"):
        with pytest.raises(ValueError, match="output folder"):
            C.folder_name(bad, "d")
    for long in ("x" * 201, "x" * 121, "x" * 301):
        with pytest.raises(ValueError, match="at most"):
            C.folder_name(long, "d")
    assert C.folder_name("a/" + "\u6771" * 66, "d") == "a/" + "\u6771" * 66                                    # 198 bytes
    for long in ("a/" + "\u6771" * 67, "\U0001F409" * 51, "x" * 121):
        with pytest.raises(ValueError, match="at most 120 characters and 200 bytes"):
            C.folder_name(long, "d")
    assert C.folder_name("a\ud83db", "d") == "a-b"


def test_the_stamp_of_a_card():
    for card, stamp in CASES["card_stamp"]:
        assert C.card_stamp(card) == stamp, card
    assert C.card_stamp({}) == "811c9dc5" and C.card_stamp({"n": "\U0001F409"}) == "73482952"
    assert C.card_stamp({"id": "001", "name": "Cinderwing Drake"}) == "a0e9d0e2"


def test_the_stamp_of_the_picture_lists():
    for pictures, stamp in CASES["pictures_stamp"]:
        assert C.pictures_stamp(pictures) == stamp, pictures
        assert C.pictures_stamp(C.read_deck({"cards": [], "pictures": pictures})["pictures"]) == stamp          # as a run reads it
    half = {"art": {"folder": "Art", "subfolder": "itl_cards/d/art-1a2b", "files": [{"name": "a.png", "size": 10.0, "modified": 5.0}]}}
    assert C.pictures_stamp(half) == C.card_stamp({"art": "itl_cards/d/art-1a2b\na.png 10 5"})               # a browser has no 10.0


# ---------- long runs ----------
def _run(char, count=100_000):
    return "5" + char * count + "x"


@pytest.mark.parametrize("call", [
    lambda: C.read_deck(json.dumps([{"name": "Strike", "rules": _run("\u2003")}], ensure_ascii=False)),
    lambda: C.read_deck('{"cards":[]' + _run("\u2003") + "}"),
    lambda: C.read_csv(_run(" ") + ",b\r\nx,y"),
    lambda: C.read_csv('name,\r\nx,"' + _run("\n") + '"'),
    lambda: C.find_picture([{"name": "drake.png"}], _run("\u00a0")),
    lambda: C.match_by_name([{"id": "1", "art": _run(" ")}], "art", [{"name": "drake.png"}], None),
    lambda: C.picture_sources({"fields": []}, [{"a": "{" + _run(" ") + "}"}]),
    lambda: C.parse_colour(_run("\u2003")),
    lambda: C.parse_fill(_run("\u2003")),
    lambda: C.read_sizes(json.dumps({"format": "itl-card-sizes", "sizes": [{"name": _run("\u2003"), "width_mm": 50, "height_mm": 50}]})),
    lambda: C.field_shown({"showIf": "a"}, {"a": _run("\u2003")}),
    lambda: C.split_paragraphs(_run(" ")),
    lambda: C.split_paragraphs("5" + "***a " * 800),        # as much as a field shows
    lambda: C.unit_width(("text", _run(" ")), 10, lambda kind, text, px: len(text), ink=True),
    lambda: C.card_file_names("[a]", [{"a": _run(" ")}]),
    lambda: C.card_stamp({"a": _run(" ")}),
], ids=["read_deck value", "read_deck raw", "read_csv name", "read_csv no name", "find_picture", "match_by_name", "picture_sources", "parse_colour",
        "parse_fill", "read_sizes", "field_shown", "split_paragraphs", "split_paragraphs stars", "unit_width", "card_file_names", "card_stamp"])
def test_a_long_run_of_blanks_inside_a_text_takes_no_time(call):
    started = time.perf_counter()
    try:
        call()
    except ValueError:                                      # a refusal must be quick too
        pass
    assert time.perf_counter() - started < 1


# ---------- the print sheet ----------
A4_POKER = (210, 297, 63.5, 88.9)


@pytest.mark.parametrize("case", CASES["print_grid"])
def test_the_print_grid(case):
    g = C.print_grid(*case["paper"], *case["card"], case["gap"], case["margin"])
    assert (g["cols"], g["rows"], g["landscape"]) == (case["cols"], case["rows"], case["landscape"])
    assert len(g["places"]) == case["cols"] * case["rows"]
    assert g["paper"] == (tuple(reversed(case["paper"])) if case["landscape"] else tuple(case["paper"]))
    if "first" in case:
        assert g["places"][0] == pytest.approx(tuple(case["first"])) and g["places"][-1] == pytest.approx(tuple(case["last"]))
        assert g["xs"] == pytest.approx(case["xs"])


def test_a_card_that_fits_no_page_and_numbers_out_of_range():
    with pytest.raises(ValueError, match="does not fit the page of 210 x 297 mm with a margin of 5 mm"):
        C.print_grid(210, 297, 250, 250, 3, 5)
    wide = C.print_grid(210, 297, 63.5, 88.9, 500, 200)             # held: gap 50, margin 50
    assert (wide["cols"], wide["rows"], wide["landscape"]) == (2, 1, True)
    for size in (0.1, 5e-324):
        with pytest.raises(ValueError, match="more than 20,000 of them"):
            C.print_grid(2000, 2000, size, size, 0, 0)
    odd = [float("nan"), float("inf"), "3", None, True]
    assert [C.print_number("gap_mm", v) for v in (*odd, -1, 51, 2.5)] == [3] * 5 + [0, 50, 2.5]
    assert C.paper_size("US Letter, 8.5 x 11 in", 1, 1) == (215.9, 279.4)
    assert C.paper_size(C.CUSTOM_PAPER, 1, 9999) == (20, 2000) and C.paper_size("Custom", 300, 200) == (300, 200)


@pytest.mark.parametrize("case", CASES["cut_marks"])
def test_the_places_of_the_cut_marks(case):
    g, kind = C.print_grid(*A4_POKER, case["gap"], case["margin"]), C.MARK_KINDS[case["kind"]]
    marks = [tuple(round(v, 3) for v in m) for m in C.cut_marks(g, 63.5, 88.9, kind, case["length"], 0.25, case["margin"], case["bleed"])]
    assert len(marks) == case["count"] and all(tuple(mark) in marks for mark in case["has"]), marks[:3]
    assert C.short_marks(g, case["length"], case["margin"], case["bleed"]) is case["short"]


def test_no_mark_at_the_page_edge_lies_on_a_card_or_where_the_printer_cannot_print():
    rnd, dropped = random.Random(7), 0
    for _ in range(3000):
        paper = rnd.choice([(210, 297), (215.9, 279.4), (rnd.uniform(60, 600), rnd.uniform(60, 600))])
        card = rnd.choice([(63.5, 88.9), (70, 120), (rnd.uniform(20, 150), rnd.uniform(20, 150))])
        margin, length, width = rnd.choice([0, 5, rnd.uniform(0, 30)]), rnd.uniform(0.5, 20), rnd.uniform(0.05, 2)
        bleed = rnd.choice([0, 0, 3])
        try:
            g = C.print_grid(*paper, *card, rnd.choice([2 * bleed, rnd.uniform(2 * bleed, 20)]), margin)
        except ValueError:
            continue
        w, h = g["paper"]
        marks = C.cut_marks(g, *card, C.MARK_KINDS[0], length, width, margin, bleed)
        if len(marks) < 2 * len(g["xs"]) + 2 * len(g["ys"]):
            dropped += 1
            assert C.short_marks(g, length, margin, bleed)
        for left, top, across, down in marks:
            upright = any(abs(left + width / 2 - x) < 1e-9 for x in g["xs"]) and abs(across - width) < 1e-9
            start, end, room = (top, top + down, h) if upright else (left, left + across, w)
            assert margin - 1e-6 <= start and end <= room - margin + 1e-6
            assert not any(left < x + card[0] + bleed and x - bleed < left + across and top < y + card[1] + bleed and y - bleed < top + down
                           for x, y in g["places"])
    assert dropped > 50


def test_the_notes_of_the_sheet():
    g = C.print_grid(*A4_POKER, 3, 5)
    assert C.short_marks(g, 3, 5) and C.marks_note(g, C.MARK_KINDS[0], 3, 5) == ""        # 1.25 mm at the sides: shorter than asked, and no word
    note = C.marks_note(C.print_grid(*A4_POKER, 4, 5), C.MARK_KINDS[0], 3, 5)                # a gap of 4 leaves 0.25 mm: the marks at the sides are left out
    assert note.startswith("Cut marks at the page edge are shorter than 1 mm or left out") and "A smaller gap" in note
    assert C.marks_note(C.print_grid(*A4_POKER, 4, 5), C.MARK_KINDS[0], 0.5, 5).startswith("Cut marks at the page edge are shorter than 0.5 mm")
    assert C.marks_note(g, C.MARK_KINDS[0], 1, 5) == C.marks_note(g, C.MARK_KINDS[1], 3, 5) == C.marks_note(g, C.MARK_KINDS[3], 3, 5) == ""
    assert "above 3 mm" in C.marks_note(g, C.MARK_KINDS[1], 3, 5, bleed=3) and C.marks_note(g, C.MARK_KINDS[1], 4, 5, bleed=3) == ""
    tight = C.print_grid(210, 297, 63.5, 94, 2, 5)                                         # 2.25 mm at the sides, nothing above and below
    assert tight["cols"] == tight["rows"] == 3 and C.marks_note(tight, C.MARK_KINDS[0], 3, 5) == note
    lay = {"size": {"bleed_mm": 2.54}}
    assert C.grid_note(lay, True, 1.0) == (5.08, "The gap is 5.08 mm: cards with bleed need twice the bleed between them.")
    assert C.grid_note(lay, True, 6.0) == (6.0, "") and C.grid_note(lay, False, 1.0) == (1.0, "")
    with pytest.raises(ValueError, match="at most 25 mm"):
        C.grid_note({"size": {"bleed_mm": 25.5}}, True, 3.0)


@pytest.mark.parametrize("values, order, said", CASES["copies"])
def test_the_copies_of_a_deck(values, order, said):
    found, notes = C.expand_copies([{} if value is None else {"copies": value} for value in values])
    assert found == order and len(notes) == len(said)
    assert all(note == f"{start} is no number of copies, it is printed once" for note, start in zip(notes, said))


@pytest.mark.parametrize("case", CASES["sheet_order"])
def test_which_picture_goes_where_on_the_sheets(case):
    cards = None if case["copies"] is None else [{"copies": text} for text in case["copies"]]
    if "error" in case:
        with pytest.raises(ValueError, match="^" + re.escape(case["error"]) + "$"):
            C.sheet_order(case["count"], cards)
    else:
        assert C.sheet_order(case["count"], cards) == (case["order"], case["notes"])


def test_too_many_copies_and_many_wrong_ones():
    assert len(C.expand_copies([{"copies": "999"}] * 20 + [{"copies": "20"}])[0]) == 20_000
    with pytest.raises(ValueError, match="^20,979 cards on the sheets are more than the 20,000 one run can lay out"):
        C.expand_copies([{"copies": "999"}] * 21)
    order, notes = C.expand_copies([{"copies": "x"}] * 25)
    assert len(order) == 25 and len(notes) == 21 and notes[-1].startswith("5 more cards")
    assert C.expand_copies([{"number": "2"}], column="number")[0] == [0, 0]


def test_mirrored_backs_and_pages():
    g = C.print_grid(*A4_POKER, 3, 5)
    back = C.mirror_places(g, 4)                                    # 3 in the first row, 1 in the second
    assert back[0] == pytest.approx(g["places"][2]) and back[2] == pytest.approx(g["places"][0])
    assert back[3] == pytest.approx(g["places"][5])                 # the first of a row lies at the right end on the back
    turned = C.print_grid(215.9, 279.4, 63.5, 88.9, 3, 5)           # 4 columns
    assert C.mirror_places(turned, 5)[4] == turned["places"][7]
    assert (C.page_count(list(range(10)), 9), C.page_count([], 9)) == (2, 0)


# ---------- the fonts of a layout ----------
def test_font_file_names():
    for good in CASES["font_names"]["good"]:
        assert C.font_file_ok(good), good
    for bad in CASES["font_names"]["bad"]:
        assert not C.font_file_ok(bad), bad


def test_the_fonts_a_layout_needs_and_lacks():
    lay = _layout("creature-duel")
    assert C.layout_fonts(lay) == ["Cinzel[wght].ttf", "EBGaramond[wght].ttf", "EBGaramond-Italic[wght].ttf"]
    assert C.missing_fonts(lay, ["cinzel[wght].ttf", "EBGaramond[wght].ttf"]) == ["EBGaramond-Italic[wght].ttf"]
    assert C.missing_fonts(lay, C.layout_fonts(lay)) == []
    lay["fonts"]["title"] = {"regular": "Almendra.ttf", "bold": "Almendra-Bold.ttf", "italic": ""}
    assert C.layout_fonts(lay)[:2] == ["Almendra.ttf", "Almendra-Bold.ttf"]
    lay["fonts"]["more"] = {"regular": "Almendra.ttf"}
    assert C.missing_fonts(lay, C.PACK_FONTS) == ["Almendra.ttf", "Almendra-Bold.ttf"]              # each once
    assert C.FALLBACK_FONT == "EBGaramond[wght].ttf"


def test_the_pack_fonts_that_the_core_names_are_there():
    assert C.PACK_FONTS == tuple(sorted(p.name for p in (CARDS / "fonts").iterdir() if p.suffix == ".ttf"))
    assert C.FALLBACK_FONT in C.PACK_FONTS


@pytest.mark.parametrize("case", CASES["role_files"], ids=lambda case: case["what"])
def test_which_file_a_role_draws_with(case):
    assert C.role_files(case["files"], case["present"]) == case["got"]
    assert C.role_files(case["files"], dict.fromkeys(case["present"])) == case["got"]


def test_a_font_role_named_with_digits_only_is_refused_with_its_reason():
    # A browser puts such a name before the other roles, the run leaves it where the file has it: the first role of the
    # two would differ, and with it the font of a cost disc. Of several the first as a text is named, in both languages.
    fonts = {"body": {"regular": "a.ttf"}, "20": {"regular": "a.ttf"}, "3": {"regular": "a.ttf"}}
    with pytest.raises(ValueError) as e:
        C.read_layout({**_layout_with(), "fonts": fonts})
    assert str(e.value) == ('The font role "20" of the card layout is named with digits only. Add a letter to its name: a browser '
                            "puts such a name before the other roles, so the draft would not match the cards.")


def test_every_other_role_name_is_read_and_keeps_its_place():
    names = CASES["role_names"]
    assert list(C.read_layout({**_layout_with(), "fonts": {name: {"regular": "a.ttf"} for name in names}})["fonts"]) == names
    for name in names:
        assert list(C.read_layout({**_layout_with(), "fonts": {"body": {}, name: {}}})["fonts"]) == ["body", name], name


@pytest.mark.parametrize("what, data, axes", CASES["font_axes"], ids=[what for what, *_ in CASES["font_axes"]])
def test_the_axes_of_a_font_file(what, data, axes):
    assert C.font_axes(bytes.fromhex(data)) == axes


def test_the_axes_of_the_packs_fonts_and_of_broken_ones():
    fonts = {name: (CARDS / "fonts" / name).read_bytes() for name in C.PACK_FONTS}
    assert {name: C.font_axes(data) for name, data in fonts.items()} == {
        "BebasNeue-Regular.ttf": [], "Cinzel[wght].ttf": ["wght"], "EBGaramond-Italic[wght].ttf": ["wght"],
        "EBGaramond[wght].ttf": ["wght"], "Inter[opsz,wght].ttf": ["opsz", "wght"]}
    inter = fonts["Inter[opsz,wght].ttf"]
    assert {str(C.font_axes(inter[:cut])) for cut in range(3000)} == {"None"}                       # its axes stand behind that
    at = 12 + 16 * int.from_bytes(inter[4:6], "big")
    assert C.font_axes(inter[:at]) is None                                                          # its table list alone
    rnd = random.Random(1)
    for _ in range(5000):
        C.font_axes(rnd.choice((b"\0\1\0\0", b"OTTO", b"true")) + rnd.randbytes(rnd.randint(0, 200)))       # never an error
    assert C.font_axes(b"\0\1\0\0\2\1" + bytes(20000)) is None                                      # 513 tables


@pytest.mark.parametrize("kind, regular, italic, bold, said", CASES["font_lacks"])
def test_what_the_fonts_of_a_role_cannot_do(kind, regular, italic, bold, said):
    assert C.font_lacks("t", kind, {"regular": regular, "italic": italic, "bold": bold}) == said


@pytest.mark.parametrize("what, data, chars", CASES["font_chars"], ids=[what for what, *_ in CASES["font_chars"]])
def test_font_chars(what, data, chars):
    assert C.font_chars(bytes.fromhex(data)) == chars


def test_font_chars_of_the_pack():
    fonts = {name: (FONTS / name).read_bytes() for name in C.PACK_FONTS}
    chars = {name: C.font_chars(data) for name, data in fonts.items()}
    assert {name: [len(r), sum(b - a + 1 for a, b in r)] for name, r in chars.items()} == {
        "BebasNeue-Regular.ttf": [72, 461], "Cinzel[wght].ttf": [52, 367], "EBGaramond-Italic[wght].ttf": [200, 1972],
        "EBGaramond[wght].ttf": [199, 2091], "Inter[opsz,wght].ttf": [206, 2849]}
    for name, r in chars.items():
        assert r == sorted(r) and all(a <= b for a, b in r) and all(r[i][1] + 1 < r[i + 1][0] for i in range(len(r) - 1)), name
        assert C.chars_lacking("Gr\u00f6\u00dfe \u00e4\u00f6\u00fc \u00c4\u00d6\u00dc \u00df \u20ac \u2014 \u00b7 \u00d7 \u00bd 0189 AZ az", r) == [], name
        assert C.chars_lacking("\u2665\u2605\u2713\ufe0f", r) == ["\u2665", "\u2605", "\u2713", "\ufe0f"] or name.startswith("Inter"), name
    assert C.chars_lacking("\u1e9e\u0416", chars["Cinzel[wght].ttf"]) == ["\u1e9e", "\u0416"]
    assert C.chars_lacking("\u1e9e\u0416", chars["Inter[opsz,wght].ttf"]) == []


def test_font_chars_reads_nothing_behind_the_table():
    cut = {what: (bytes.fromhex(data), chars) for what, data, chars in CASES["font_chars"]}
    for what in ("form 4: a list that ends before the run does", "form 12: more groups than the table holds", "form 6: more glyphs than the table holds"):
        data, chars = cut[what]
        assert C.font_chars(data + b"\1" * 200) == chars, what                                      # the next table of the file


def test_font_chars_never_raises():
    inter = (FONTS / "Inter[opsz,wght].ttf").read_bytes()
    rnd = random.Random(14)
    for cut in rnd.sample(range(len(inter)), 400):
        C.font_chars(inter[:cut])
    for _ in range(4000):
        C.font_chars(rnd.choice((b"\0\1\0\0", b"OTTO", b"true")) + rnd.randbytes(rnd.randint(0, 300)))
    at, length = C._font_table(inter, b"cmap")
    head = b"\0\1\0\0" + struct.pack(">HHHH", 1, 16, 0, 0) + b"cmap" + struct.pack(">III", 0, 28, length)     # a font of this one table
    assert C.font_chars(head + inter[at:at + length]) == C.font_chars(inter)
    for _ in range(3000):                                                                           # the table with 1 to 6 bytes changed
        table = bytearray(inter[at:at + length])
        for _ in range(rnd.randint(1, 6)):
            table[rnd.randrange(length)] = rnd.choice((0, 1, 255, rnd.randrange(256)))
        got = C.font_chars(head + bytes(table))
        assert got is None or all(0 <= a <= b <= 0x10FFFF for a, b in got)


def test_the_characters_of_a_font_are_read_quickly():
    inter = (FONTS / "Inter[opsz,wght].ttf").read_bytes()                                           # the largest table of the pack
    start = time.perf_counter()
    for _ in range(50):
        C.font_chars(inter)
    assert time.perf_counter() - start < 1


@pytest.mark.parametrize("what, text, chars, lacking", CASES["chars_lacking"], ids=[what for what, *_ in CASES["chars_lacking"]])
def test_chars_lacking(what, text, chars, lacking):
    assert C.chars_lacking(text, chars) == lacking


def test_char_names_sentences_and_slots():
    for char, name in CASES["char_names"]:
        assert C.char_name(char) == name, name
    for role, slot, lacking, sentence in CASES["lacking_sentences"]:
        assert C.lacking_sentence(role, slot, lacking) == sentence
    for kind, weight, has_italic, has_bold, slot in CASES["run_slot"]:
        assert C.run_slot(kind, weight, has_italic, has_bold) == slot, (kind, weight, has_italic, has_bold)
