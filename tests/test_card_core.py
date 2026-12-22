# tests/test_card_core.py
import json
from pathlib import Path

import pytest

CARDS = Path(__file__).resolve().parent.parent / "web" / "cards"
STARTERS = ["creature-duel", "oracle-deck", "stat-battle", "party-quiz", "monster-battle"]
SAMPLE_DECKS = {"creature-duel": "latent-realms", "oracle-deck": "oracle-of-dawn", "stat-battle": "beast-battle",
                "party-quiz": "pub-quiz", "monster-battle": "pocket-drakes"}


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
