# tests/test_card_nodes.py
import json
import os
import re
import shutil
from pathlib import Path

import pytest

pytest.importorskip("comfy_api")  # only runs inside a ComfyUI environment
import torch  # noqa: E402
from PIL import Image  # noqa: E402


@pytest.fixture(autouse=True)
def temp_dir(tmp_path, monkeypatch):
    # the node saves its previews and its cards there: never into the ComfyUI these tests run in
    import folder_paths
    monkeypatch.setattr(folder_paths, "get_temp_directory", lambda: str(tmp_path))
    monkeypatch.setattr(folder_paths, "get_output_directory", lambda: str(tmp_path / "output"))
    return tmp_path


def compose(**kw):
    from nodes.card_nodes import ITLCardComposer
    kw = {"starter": "creature-duel", "deck": "", "dpi": "as in the layout", "corners": "square", "make": "all cards", "card_number": 1,
          "save_to": "", "file_name": "[id]_[name]", **kw}
    return ITLCardComposer.execute(**kw)


def run(**kw):
    return compose(**kw).result[:3]


def test_a_starter_gives_its_sample_cards():
    cards, mask, report = run()
    assert cards.shape == (3, 1050, 750, 3) and cards.dtype == torch.float32
    assert mask.shape == (3, 1050, 750) and float(mask.min()) == 1.0
    assert len(report.splitlines()) == 3 and all(line.startswith("\u2713") for line in report.splitlines())


def test_the_starter_for_a_card_back_is_in_the_list_and_gives_one_card():
    from nodes.card_nodes import ITLCardComposer
    starters = next(i for i in ITLCardComposer.define_schema().inputs if i.id == "starter").options
    assert "card-back" in starters and len(starters) == 6
    cards, _, report = run(starter="card-back")
    assert cards.shape == (1, 1050, 750, 3) and report.splitlines() == ["\u2713 card 1"]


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


def test_art_goes_card_by_card_or_stops_with_both_numbers():
    two = torch.zeros((2, 8, 8, 3))
    two[0, ..., 0], two[1, ..., 2] = 1.0, 1.0
    deck = json.dumps([{"title": "a"}, {"title": "b"}])
    cards, _, _ = run(starter="oracle-deck", deck=deck, art=two)
    assert cards[0, 5, 5, 0] > 0.9 and cards[1, 5, 5, 2] > 0.9
    with pytest.raises(ValueError, match="2 pictures.*art.*3 cards"):
        run(art=two)
    with pytest.raises(ValueError, match="no cards"):
        run(deck="[]")


def test_the_previews_keep_the_see_through_corners(temp_dir):
    from nodes.card_nodes import ITLCardComposer
    out = ITLCardComposer.execute(corners="round, see-through")
    assert len(out.ui["images"]) == 3
    for item in out.ui["images"]:
        with Image.open(temp_dir / item["subfolder"] / item["filename"]) as im:
            assert item["type"] == "temp" and im.mode == "RGBA" and im.getpixel((0, 0))[3] == 0


def test_the_node_is_registered_under_its_schema_id():
    from nodes.card_nodes import ITLCardComposer
    schema = ITLCardComposer.define_schema()
    assert schema.node_id == "ITLCardComposer" and schema.is_output_node
    assert [i.id for i in schema.inputs] == ["starter", "layout", "deck", "art", "frame", "dpi", "corners", "edge", "make", "card_number",
                                              "save_to", "file_name"]
    assert [o.display_name for o in schema.outputs] == ["cards", "mask", "report", "filenames"]
    assert [i.default for i in schema.inputs[-2:]] == ["cards/[deck]", "[id]_[name]"]


@pytest.mark.parametrize("dtype", [torch.float32, torch.float16, torch.bfloat16])
def test_a_one_channel_picture_can_be_wired(dtype):
    cards, _, report = run(art=torch.rand(1, 32, 32, 1).to(dtype))
    assert cards.shape == (3, 1050, 750, 3)
    assert all(line.startswith("\u2713") for line in report.splitlines())


def test_a_run_can_be_stopped(monkeypatch):
    import comfy.model_management
    from nodes import card_nodes
    checks, drawn, real = [], [], card_nodes.render_card

    class Stopped(BaseException):
        pass

    def check():
        checks.append(1)
        if len(checks) == 2:
            raise Stopped()

    def render(*args, **kw):
        drawn.append(1)
        return real(*args, **kw)

    monkeypatch.setattr(comfy.model_management, "throw_exception_if_processing_interrupted", check)
    monkeypatch.setattr(card_nodes, "render_card", render)
    with pytest.raises(Stopped):
        run(deck=json.dumps([{"name": "a"}, {"name": "b"}, {"name": "c"}]))
    assert len(drawn) == 1


def test_the_progress_bar_goes_one_step_per_card(monkeypatch):
    import comfy.utils
    steps = []
    monkeypatch.setattr(comfy.utils, "PROGRESS_BAR_HOOK", lambda value, total, preview, node_id=None: steps.append((value, total)))
    monkeypatch.setattr(comfy.utils, "PROGRESS_THROTTLE_MIN_INTERVAL", 0)
    run()
    assert steps == [(1, 3), (2, 3), (3, 3)]


def test_the_layout_node_hands_its_layout_on():
    from nodes.card_nodes import ITLCardLayout
    text = (Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts" / "party-quiz.json").read_text(encoding="utf-8")
    out, *_ = ITLCardLayout.execute(layout_json=text).result
    assert out == text                                                # not written anew: the stamps of a run are made of it
    assert json.loads(out)["name"] == "Party quiz"
    cards, _, _ = run(layout=out, deck=json.dumps({"category": "Nature", "question": "Why?", "answer": "so", "id": "1"}))
    assert cards.shape == (1, 750, 1050, 3)
    with pytest.raises(ValueError, match="not a card layout"):
        ITLCardLayout.execute(layout_json='{"format": "x"}')


def test_the_layout_node_gives_sketch_and_boxes():
    from nodes.card_nodes import ITLCardLayout
    text = (Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts" / "creature-duel.json").read_text(encoding="utf-8")
    out, sketch, boxes = ITLCardLayout.execute(layout_json=text).result
    assert json.loads(out)["name"] == "Creature duel"
    assert sketch.shape == (1, 1568, 1120, 3) and sketch.dtype == torch.float32 and float(sketch.min()) == 0 and float(sketch.max()) <= 1.0
    assert sketch[0, 10, 10].tolist() == [torch.tensor(128 / 255, dtype=torch.float32).item()] * 3      # the ground
    assert len(json.loads(boxes)["compositional_deconstruction"]["elements"]) == 7


def test_the_prompt_builder_reads_the_frame_boxes():
    from nodes.card_nodes import ITLCardLayout, _read_file
    from nodes.layout_formats import import_layout, loads_layout
    boxes = ITLCardLayout.execute(layout_json=_read_file("layouts", "party-quiz")).result[2]
    found, scene, *_ = import_layout(loads_layout(boxes), "ideogram", 1568, 1120)
    assert len(found) == len(json.loads(boxes)["compositional_deconstruction"]["elements"]) > 0
    assert scene["high_level_description"] == "a trading card frame"


def test_the_layout_node_starts_with_a_layout_that_can_be_used():
    from nodes.card_core import read_layout
    from nodes.card_nodes import ITLCardLayout
    schema = ITLCardLayout.define_schema()
    assert schema.node_id == "ITLCardLayout" and not schema.is_output_node
    assert [i.id for i in schema.inputs] == ["layout_json"] and [o.display_name for o in schema.outputs] == ["layout", "sketch", "frame_boxes"]
    assert read_layout(schema.inputs[0].default)["name"] == "Creature duel"


def test_cards_with_bleed():
    cards, mask, _ = run(edge="with bleed")
    assert cards.shape == (3, 1120, 820, 3) and float(mask.min()) == 1.0
    with pytest.raises(ValueError, match="bleed"):
        run(edge="with bleed", corners="round, see-through")


def test_the_bleed_counts_for_the_memory_and_for_the_fingerprint():
    from nodes.card_nodes import ITLCardComposer as N
    lay = {"format": "itl-card-layout", "size": {"width_mm": 25.4, "height_mm": 25.4, "dpi": 100, "bleed_mm": 1e308}, "fields": []}
    assert run(layout=json.dumps(lay))[0].shape == (1, 100, 100, 3)
    with pytest.raises(ValueError, match="GB"):
        run(layout=json.dumps(lay), edge="with bleed")
    assert N.fingerprint_inputs(edge="cut size") != N.fingerprint_inputs(edge="with bleed")
    assert N.fingerprint_inputs() == N.fingerprint_inputs(edge="cut size")


QUIZ = (Path(__file__).resolve().parent.parent / "web" / "cards" / "layouts" / "party-quiz.json").read_text(encoding="utf-8")


def test_the_deckbuilder_hands_its_deck_on():
    from nodes.card_nodes import ITLCardDeckbuilder
    deck = {"format": "itl-card-deck", "version": 1, "name": "d", "layout": "party-quiz",
            "cards": [{"id": "1", "category": "Nature", "question": "Why?", "answer": "so"}, {"id": "2"}]}
    out = ITLCardDeckbuilder.execute(layout=QUIZ, json_in='[{"id": "9"}]', deck_json=json.dumps(deck))
    text, count = out.result
    assert count == 2 and json.loads(text)["cards"][0]["question"] == "Why?"
    assert out.ui["itl_card_json_in"] == ['[{"id": "9"}]']
    assert ITLCardDeckbuilder.execute(deck_json="").result[1] == 0
    with pytest.raises(ValueError, match="not valid JSON"):
        ITLCardDeckbuilder.execute(deck_json="{nope")


def test_the_deckbuilder_is_registered_and_runs_again_only_for_another_deck():
    from nodes.card_nodes import ITLCardDeckbuilder as N
    schema = N.define_schema()
    assert schema.node_id == "ITLCardDeckbuilder" and schema.display_name == "ITL Card Deckbuilder"
    assert not schema.is_output_node and getattr(schema, "has_intermediate_output", True)
    assert [i.id for i in schema.inputs] == ["layout", "json_in", "deck_json"] and [o.display_name for o in schema.outputs] == ["deck", "count"]
    assert N.execute(deck_json="[]").ui["itl_card_json_in"] == [""]
    assert N.fingerprint_inputs(deck_json="[]") == N.fingerprint_inputs(layout=None, json_in=None, deck_json="[]")
    assert N.fingerprint_inputs(deck_json="[]") != N.fingerprint_inputs(deck_json="[{}]")


def test_the_composer_makes_the_deck_or_one_card():
    deck = json.dumps([{"id": str(i), "category": "Nature", "question": f"Q{i}", "answer": "a"} for i in (1, 2, 3)])
    cards, _, report = run(layout=QUIZ, deck=deck, make="all cards")
    assert cards.shape[0] == 3 and len(report.splitlines()) == 3
    all_of_them = cards
    cards, _, report = run(layout=QUIZ, deck=deck, make="only the chosen card", card_number=2)
    assert cards.shape[0] == 1 and report.splitlines() == ["\u2713 2"]
    assert torch.equal(cards[0], all_of_them[1])
    with pytest.raises(ValueError, match="3 cards"):
        run(layout=QUIZ, deck=deck, make="only the chosen card", card_number=7)


def test_the_chosen_card_keeps_its_number_and_its_picture():
    three = torch.zeros((3, 8, 8, 3))
    for i in range(3):
        three[i, ..., i] = 1.0
    deck = json.dumps([{"title": ""}] * 3)
    cards, _, report = run(starter="oracle-deck", deck=deck, art=three, make="only the chosen card", card_number=3)
    assert cards.shape[0] == 1 and cards[0, 5, 5, 2] > 0.9 and "card 3" in report
    with pytest.raises(ValueError, match="2 pictures.*art.*3 cards"):
        run(starter="oracle-deck", deck=deck, art=three[:2], make="only the chosen card", card_number=3)
    # the sample deck of a starter, and only the memory of the one card counts
    assert run(make="only the chosen card", card_number=2)[2].splitlines() == ["\u2713 Lantern of the Hollow"]
    many = json.dumps([{"id": str(i)} for i in range(400)])
    assert run(deck=many, dpi="600", make="only the chosen card", card_number=400)[0].shape[0] == 1


def test_the_chosen_card_gets_the_frame_of_its_place():
    three = torch.zeros((3, 8, 8, 3))
    for i in range(3):
        three[i, ..., i] = 1.0
    lay = json.dumps({"format": "itl-card-layout", "version": 1, "size": {"width_mm": 63.5, "height_mm": 88.9}, "background": "#ffffff",
                      "fields": [{"kind": "picture", "takes": "frame", "fit": "fill", "box": [0, 0, 1, 1]}]})
    for number in (1, 2, 3):
        cards, _, _ = run(layout=lay, deck=json.dumps([{}] * 3), frame=three, make="only the chosen card", card_number=number)
        assert cards.shape[0] == 1 and [round(float(v)) for v in cards[0, 500, 300]] == [int(i == number - 1) for i in range(3)]


def test_make_and_the_card_number_count_for_the_fingerprint():
    from nodes.card_nodes import ITLCardComposer as N
    one = dict(make="only the chosen card", card_number=1)
    assert N.fingerprint_inputs() == N.fingerprint_inputs(make="all cards", card_number=1) != N.fingerprint_inputs(**one)
    assert N.fingerprint_inputs(**one) != N.fingerprint_inputs(**{**one, "card_number": 2})
    assert N.fingerprint_inputs(card_number=5) == N.fingerprint_inputs(card_number=1)       # it does not count for all cards


def _user_fonts(tmp_path, monkeypatch):
    import folder_paths
    monkeypatch.setattr(folder_paths, "get_user_directory", lambda: str(tmp_path / "user"))
    return tmp_path / "user" / "default" / "itl" / "cards" / "fonts"


def _quiz(**fonts):
    from nodes import card_draw as D
    lay = json.loads(Path(D.CARDS_DIR, "layouts", "party-quiz.json").read_text(encoding="utf-8"))
    lay["fonts"]["display"] = fonts
    return {"layout": json.dumps(lay), "deck": json.dumps([{"id": str(i), "category": "Nature", "question": "Why?", "answer": "so"} for i in (1, 2)])}


def test_the_composer_reads_the_users_fonts(tmp_path, monkeypatch):
    fonts = _user_fonts(tmp_path, monkeypatch)
    fonts.mkdir(parents=True)
    from nodes import card_draw as D
    shutil.copy(Path(D.CARDS_DIR, "fonts", "BebasNeue-Regular.ttf"), fonts / "Mine.ttf")
    own, _, report = run(**_quiz(regular="Mine.ttf"))
    assert report.startswith("\u2713")
    assert torch.equal(own, run(**_quiz(regular="BebasNeue-Regular.ttf"))[0])
    out = compose(**_quiz(regular="Gone.ttf"))
    lines, notes = out.result[2].splitlines(), json.loads(out.ui["itl_card_report"][0])["notes"]
    assert lines[0].startswith('\u26A0 The font file "Gone.ttf" of the role "display" was not found: ')
    assert lines[1] == f'\u26A0 Fonts are looked for in {D.PACK_FONT_DIR} and {fonts}. Add your own with "Fonts\u2026" in ITL Card Layout.'
    assert [line[0] for line in lines[2:]] == ["\u2713", "\u2713"]                 # once, and no word on the cards
    assert notes == [line[2:] for line in lines[:2]]
    assert all(card["warnings"] == [] for card in json.loads(out.ui["itl_card_report"][0])["cards"])
    assert not torch.equal(out.result[0], own)


def test_the_font_files_count_for_the_fingerprint(tmp_path, monkeypatch):
    fonts = _user_fonts(tmp_path, monkeypatch)
    from nodes.card_nodes import ITLCardComposer as N
    without = N.fingerprint_inputs()
    fonts.mkdir(parents=True)
    assert N.fingerprint_inputs() == without                                       # no folder is the same as an empty one
    (fonts / "notes.txt").write_text("x")
    assert N.fingerprint_inputs() == without
    (fonts / "Mine.ttf").write_bytes(b"one")
    seen = [without, N.fingerprint_inputs()]
    (fonts / "Mine.ttf").write_bytes(b"other")
    seen.append(N.fingerprint_inputs())
    assert N.fingerprint_inputs() == seen[-1]
    (fonts / "Mine.ttf").write_bytes(b"third")                                     # of the same size, only the time is another
    os.utime(fonts / "Mine.ttf", ns=(1_700_000_000_000_000_000, 1_700_000_000_000_000_000))
    seen.append(N.fingerprint_inputs())
    (fonts / "\u6f22\udce4.otf" if os.name != "nt" else fonts / "\u6f22.otf").write_bytes(b"two")
    seen.append(N.fingerprint_inputs())
    assert len(set(seen)) == 5
    for file in fonts.iterdir():
        file.unlink()
    assert N.fingerprint_inputs() == without


def test_one_fonts_serves_the_whole_run(tmp_path, monkeypatch):
    fonts = _user_fonts(tmp_path, monkeypatch)
    from nodes import card_draw as D, card_nodes
    made = []
    monkeypatch.setattr(card_nodes, "Fonts", lambda *a: made.append(a[1]) or D.Fonts(*a))
    run(**_quiz(regular="BebasNeue-Regular.ttf"))
    assert made == [[D.PACK_FONT_DIR, str(fonts)]]


def _deck_with_pictures(tmp_path, monkeypatch):
    """A deck of one oracle card with a green picture in ComfyUI's input folder: (the deck's text, the folder)."""
    import folder_paths
    monkeypatch.setattr(folder_paths, "get_input_directory", lambda: str(tmp_path))
    art = tmp_path / "itl_cards" / "d" / "art"
    art.mkdir(parents=True)
    Image.new("RGB", (40, 40), (0, 255, 0)).save(art / "g.png")
    deck = {"format": "itl-card-deck", "version": 1, "name": "d", "layout": "oracle-deck",
            "pictures": {"art": {"folder": "art", "subfolder": "itl_cards/d/art", "files": [{"name": "g.png", "size": 1, "modified": 1}]}},
            "cards": [{"art": "g", "title": "T", "number": "I", "meaning": "m"}]}
    return json.dumps(deck), art


def test_the_composer_takes_pictures_from_the_deck(tmp_path, monkeypatch):
    deck, art = _deck_with_pictures(tmp_path, monkeypatch)
    cards, _, report = run(starter="oracle-deck", deck=deck)
    assert cards[0, 5, 5, 1] > 0.9 and cards[0, 5, 5, 0] < 0.1 and report.startswith("\u2713")
    from nodes.card_nodes import ITLCardComposer as N
    args = dict(starter="oracle-deck", deck=deck, dpi="300", corners="square")
    before = N.fingerprint_inputs(**args)
    assert N.fingerprint_inputs(**args) == before
    Image.new("RGB", (41, 41), (0, 0, 255)).save(art / "g.png")
    assert N.fingerprint_inputs(**args) != before                                  # a replaced file makes the card again
    (art / "g.png").unlink()
    cards, _, report = run(starter="oracle-deck", deck=deck)
    assert cards.shape[0] == 1 and 'the copy of "g" is missing in ComfyUI\'s input folder' in report        # it stops nothing
    (art / "g.png").write_bytes(b"no picture")
    cards, _, report = run(starter="oracle-deck", deck=deck)
    assert cards.shape[0] == 1 and '"g" in the art folder cannot be read as a picture' in report


def test_the_deckbuilder_runs_again_when_a_listed_picture_was_replaced(tmp_path, monkeypatch):
    # the Composer does not see a deck that comes through a wire, but it follows the node the deck comes from
    from nodes.card_nodes import ITLCardDeckbuilder as N
    deck, art = _deck_with_pictures(tmp_path, monkeypatch)
    seen = [N.fingerprint_inputs(deck_json=deck), N.fingerprint_inputs(deck_json=deck)]
    assert seen[0] == seen[1] and json.loads(N.execute(deck_json=deck).result[0])["pictures"]["art"]["folder"] == "art"
    Image.new("RGB", (41, 41), (0, 0, 255)).save(art / "g.png")
    seen.append(N.fingerprint_inputs(deck_json=deck))
    (art / "g.png").unlink()
    seen.append(N.fingerprint_inputs(deck_json=deck))
    assert len(set(seen)) == 3
    # a deck that cannot be read, or one that points elsewhere, adds nothing: the run says the sentence
    for broken in ("{nope", deck.replace("itl_cards/d/art", "../..")):
        assert N.fingerprint_inputs(deck_json=broken) == broken
        with pytest.raises(ValueError, match="not valid JSON|must be itl_cards/<deck>/<folder>"):
            N.execute(deck_json=broken)


# ---------- saving ----------
@pytest.fixture
def out_dir(temp_dir):
    return temp_dir / "output"


def deck3(**more):
    return json.dumps({"format": "itl-card-deck", "version": 1, "name": "Pub Quiz", "layout": "party-quiz", "cards": [
        {"id": "014", "category": "Nature", "question": "Cow?", "answer": "yes"},
        {"id": "027", "category": "Science", "question": "Legs?", "answer": "eight"},
        {"id": "027", "category": "History", "question": "Paper?", "answer": "papyrus"}], **more})


def told(out):
    return json.loads(out.ui["itl_card_report"][0])


QUIZ_RUN = dict(starter="party-quiz", dpi="150", save_to="cards/[deck]", file_name="[id]")


def test_cards_are_saved_under_their_names(out_dir):
    from nodes.card_core import card_stamp
    out = compose(**QUIZ_RUN, deck=deck3())
    cards, mask, report, filenames = out.result
    assert filenames.splitlines() == ["014.png", "027.png", "027-2.png"]
    folder = out_dir / "cards" / "pub-quiz"
    assert sorted(p.name for p in folder.iterdir()) == ["014.png", "027-2.png", "027.png"]
    page = told(out)
    assert (page["folder"], page["saved"]) == ("cards/pub-quiz", 3) and page["seconds"] > 0 and len(out.ui["images"]) == 3
    assert [(c["index"], c["label"], c["file"]) for c in page["cards"]] == [(0, "014", "014.png"), (1, "027", "027.png"), (2, "027", "027-2.png")]
    assert [c["stamp"] for c in page["cards"]] == [card_stamp(card) for card in json.loads(deck3())["cards"]]
    assert "Card 3 has the same file name as card 2" in page["notes"][0]
    assert report.splitlines()[3:] == [*page["notes"], "Saved 3 cards to output/cards/pub-quiz"]
    # nothing but the picture is in the file, and it is the card
    data = (folder / "014.png").read_bytes()
    assert not any(chunk in data for chunk in (b"tEXt", b"iTXt", b"zTXt", b"eXIf"))
    with Image.open(folder / "014.png") as im:
        assert im.mode == "RGB" and im.info == {} and torch.equal(torch.tensor(list(im.getpixel((9, 9)))), (cards[0, 9, 9] * 255).round().int())


def test_a_second_run_overwrites_and_leaves_strangers_alone(out_dir):
    compose(**QUIZ_RUN, deck=deck3())
    folder = out_dir / "cards" / "pub-quiz"
    (folder / "mine.txt").write_text("keep", encoding="utf-8")
    before = {p.name: p.read_bytes() for p in folder.iterdir()}
    for name in before:
        if name != "mine.txt":
            (folder / name).write_bytes(b"old")
    out = compose(**QUIZ_RUN, deck=deck3(), make="only the chosen card", card_number=3)
    after = {p.name: p.read_bytes() for p in folder.iterdir()}
    assert after == {**before, "014.png": b"old", "027.png": b"old"}    # one card was made, under the name it has in the deck
    assert out.result[3] == "027-2.png" and [c["index"] for c in told(out)["cards"]] == [2] and told(out)["saved"] == 1
    assert out.result[2].splitlines()[-1] == "Saved 1 card to output/cards/pub-quiz"


def test_round_corners_and_bleed(out_dir):
    compose(**{**QUIZ_RUN, "save_to": "a"}, deck=deck3(), corners="round, see-through")
    with Image.open(out_dir / "a" / "014.png") as im:
        assert im.mode == "RGBA" and im.getpixel((0, 0))[3] == 0
        size = im.size
    out = compose(**{**QUIZ_RUN, "save_to": "a"}, deck=deck3(), edge="with bleed")
    assert out.result[3].splitlines() == ["014_bleed.png", "027_bleed.png", "027-2_bleed.png"] and len(list((out_dir / "a").iterdir())) == 6
    with Image.open(out_dir / "a" / "014_bleed.png") as im:
        assert im.mode == "RGB" and im.size > size


def test_nothing_is_saved_without_a_folder(out_dir):
    out = compose(**{**QUIZ_RUN, "save_to": " "}, deck=deck3())
    assert not out_dir.exists() and out.result[3].splitlines() == ["014.png", "027.png", "027-2.png"]
    assert (told(out)["folder"], told(out)["saved"], told(out)["notes"]) == ("", 0, []) and len(out.result[2].splitlines()) == 3


def test_a_folder_or_a_name_that_cannot_be_used_stops_before_a_card_is_made(out_dir, monkeypatch):
    from nodes import card_nodes
    monkeypatch.setattr(card_nodes, "render_card", lambda *args, **kw: pytest.fail("a card was drawn"))
    for bad in ("../x", "C:/x", "/x"):
        with pytest.raises(ValueError, match="output folder"):
            compose(**{**QUIZ_RUN, "save_to": bad}, deck=deck3())
    with pytest.raises(ValueError, match="file_name"):
        compose(**{**QUIZ_RUN, "file_name": "x" * 301}, deck=deck3())
    assert not out_dir.exists()
    monkeypatch.setattr(card_nodes, "folder_name", lambda pattern, name: "../x")       # the path is looked at once more
    with pytest.raises(ValueError, match="output folder"):
        compose(**QUIZ_RUN, deck=deck3())


def test_a_card_that_cannot_be_written_stops_the_run_and_is_named(out_dir):
    (out_dir / "cards" / "pub-quiz" / "027.png").mkdir(parents=True)
    with pytest.raises(ValueError, match="output/cards/pub-quiz/027.png"):
        compose(**QUIZ_RUN, deck=deck3())
    (out_dir / "file").write_text("x", encoding="utf-8")
    with pytest.raises(ValueError, match="output/file"):
        compose(**{**QUIZ_RUN, "save_to": "file"}, deck=deck3())


def test_the_report_says_which_layout_and_which_pictures_the_run_had(out_dir):
    from nodes.card_core import card_stamp, pictures_stamp
    from nodes.card_nodes import _read_file, ITLCardDeckbuilder, ITLCardLayout
    starter = _read_file("layouts", "party-quiz")
    page = told(compose(**QUIZ_RUN, deck=deck3()))
    assert (page["layout"], page["pictures"]) == (card_stamp({"layout": starter}), "811c9dc5")
    # through the wires, as the page has them: the text of the Layout node, and the lists of the Deckbuilder
    pictures = {"art": {"folder": "Art", "subfolder": "itl_cards/d/art-1a2b", "files": [{"name": "a.png", "size": 10, "modified": 5}]}}
    text = json.dumps(json.loads(starter)) + "\n "
    wired, deck = ITLCardLayout.execute(text).result[0], ITLCardDeckbuilder.execute(deck_json=deck3(pictures=pictures)).result[0]
    page = told(compose(**QUIZ_RUN, layout=wired, deck=deck))
    assert (page["layout"], page["pictures"]) == (card_stamp({"layout": text}), pictures_stamp(pictures))
    assert page["layout"] != card_stamp({"layout": starter})


def test_the_report_says_what_was_wired_into_the_composer(out_dir):
    red = torch.zeros((1, 8, 8, 3))
    assert told(compose(**QUIZ_RUN, deck=deck3()))["wired"] == []
    assert told(compose(**QUIZ_RUN, deck=deck3(), art=red))["wired"] == ["art"]
    assert told(compose(**QUIZ_RUN, deck=deck3(), frame=red))["wired"] == ["frame"]
    assert told(compose(**QUIZ_RUN, deck=deck3(), frame=red, art=torch.zeros((3, 8, 8, 3))))["wired"] == ["art", "frame"]
    assert told(compose(**QUIZ_RUN, deck=deck3(), art=red, make="only the chosen card", card_number=2))["wired"] == ["art"]     # of one card too


def test_the_report_of_one_card_names_the_stamps_and_files_of_the_whole_deck(out_dir):
    from nodes.card_core import card_stamp
    whole = told(compose(**QUIZ_RUN, deck=deck3()))
    assert "stamps" not in whole and "files" not in whole                 # its lines say the same
    one = told(compose(**QUIZ_RUN, deck=deck3(), make="only the chosen card", card_number=3, edge="with bleed"))
    assert one["stamps"] == [card_stamp(card) for card in json.loads(deck3())["cards"]] == [c["stamp"] for c in whole["cards"]]
    assert one["files"] == ["014_bleed.png", "027_bleed.png", "027-2_bleed.png"] and one["cards"][0]["file"] == one["files"][2]
    alone = json.dumps({"cards": json.loads(deck3())["cards"][:1]})
    assert "stamps" not in told(compose(**QUIZ_RUN, deck=alone, make="only the chosen card"))      # all cards there are


def test_the_report_for_the_page_stays_small(out_dir):
    rows = "|".join("abcd")
    card = {"name": "n" * 500, "art": "a" * 400, "attacks": "\n".join([rows] * 3), "cost": "".join(f"{{no{i}}}" for i in range(40))}
    out = compose(starter="monster-battle", deck=json.dumps([card]), dpi="150")
    (entry,) = told(out)["cards"]
    assert len(entry["label"]) == 200 and all(len(w["message"]) <= 300 for w in entry["warnings"]) and len(entry["warnings"]) <= 20
    assert all(set(w) == {"kind", "message"} for w in entry["warnings"]) and "picture" in [w["kind"] for w in entry["warnings"]]


def test_a_card_without_a_name_is_called_after_its_place(out_dir):
    deck = json.dumps([{"name": "One"}, {}, {"question": "Paper?"}])
    assert [c["label"] for c in told(compose(**QUIZ_RUN, deck=deck))["cards"]] == ["One", "card 2", "card 3"]
    one = told(compose(**QUIZ_RUN, deck=deck, make="only the chosen card", card_number=3))
    assert [(c["index"], c["label"]) for c in one["cards"]] == [(2, "card 3")]


def test_a_run_that_is_stopped_keeps_the_cards_it_has_made(out_dir, monkeypatch):
    import comfy.model_management
    asked = []

    def stop_at_the_second():
        asked.append(1)
        if len(asked) == 2:
            raise comfy.model_management.InterruptProcessingException()

    monkeypatch.setattr(comfy.model_management, "throw_exception_if_processing_interrupted", stop_at_the_second)
    with pytest.raises(comfy.model_management.InterruptProcessingException):
        compose(**QUIZ_RUN, deck=deck3())
    assert [p.name for p in (out_dir / "cards" / "pub-quiz").iterdir()] == ["014.png"]
    with Image.open(out_dir / "cards" / "pub-quiz" / "014.png") as im:
        im.load()                                                           # the whole file is there


def test_the_folder_and_the_name_count_for_the_fingerprint():
    from nodes.card_nodes import ITLCardComposer as N
    assert N.fingerprint_inputs() == N.fingerprint_inputs(save_to="cards/[deck]", file_name="[id]_[name]")
    assert len({N.fingerprint_inputs(), N.fingerprint_inputs(save_to=""), N.fingerprint_inputs(file_name="[id]")}) == 3


# ---------- the print sheet ----------
SHEET_LAYOUT = {"format": "itl-card-layout", "version": 1, "name": "t", "fields": [],
                "size": {"width_mm": 63.5, "height_mm": 88.9, "dpi": 100, "bleed_mm": 2.54}}


def sheet(n=3, **kw):
    from nodes.card_nodes import ITLCardPrintSheet
    args = dict(cards=torch.rand((n, 350, 250, 3)), layout=json.dumps(SHEET_LAYOUT), paper="A4, 210 x 297 mm", paper_width_mm=210.0,
                paper_height_mm=297.0, margin_mm=5.0, gap_mm=3.0, cut_marks="short marks at the page edge", mark_length_mm=3.0,
                mark_width_mm=0.25, mark_colour="#000000", backs="no back pages", save_pdf=True, save_pages=False, save_cards=False,
                file_name="cards/[deck]/print", card_file_name="[id]_[name]")
    return ITLCardPrintSheet.execute(**{**args, **kw})


def printed(out):
    return json.loads(out.ui["itl_card_print"][0])


def my_deck(*cards, name="My Deck"):
    return json.dumps({"format": "itl-card-deck", "version": 1, "name": name, "cards": cards})


THREE = ({"id": "1", "name": "Drake", "copies": "3"}, {"id": "2", "name": "Tide"}, {"id": "3", "name": "Moss"})
BACK = {"back": torch.zeros((1, 50, 50, 3)), "backs": "a back page after each page"}


def files_in(folder):
    return sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file())


def test_the_print_sheet_is_registered():
    from nodes.card_nodes import ITLCardPrintSheet
    schema = ITLCardPrintSheet.define_schema()
    assert schema.node_id == "ITLCardPrintSheet" and schema.is_output_node and schema.display_name == "ITL Card Print Sheet"
    assert [i.id for i in schema.inputs] == [
        "cards", "layout", "deck", "back", "paper", "paper_width_mm", "paper_height_mm", "margin_mm", "gap_mm", "cut_marks", "mark_length_mm",
        "mark_width_mm", "mark_colour", "backs", "save_pdf", "save_pages", "save_cards", "file_name", "card_file_name"]
    assert [i.default for i in schema.inputs[4:]] == ["A4, 210 x 297 mm", 210, 297, 5, 3, "short marks at the page edge", 3, 0.25, "#000000",
                                                      "no back pages", True, False, False, "cards/[deck]/print", "[id]_[name]"]
    assert [o.display_name for o in schema.outputs] == ["pages"]


def test_the_print_sheet_writes_a_pdf(out_dir, temp_dir):
    out = sheet(10)
    assert out.result[0].shape == (2, 1169, 827, 3)
    told = printed(out)
    assert told["files"] == ["cards/untitled/print.pdf"] and (told["per_page"], told["pages"], told["back_pages"]) == (9, 2, 0)
    assert (told["folder"], told["landscape"], told["cards"], told["deck_cards"], told["on_sheets"]) == ("cards/untitled", False, 10, None, 10)
    assert files_in(out_dir) == ["cards/untitled/print.pdf"]
    assert len(out.ui["images"]) == 2
    with Image.open(temp_dir / out.ui["images"][0]["subfolder"] / out.ui["images"][0]["filename"]) as im:
        assert im.height == 800 and out.ui["images"][0]["type"] == "temp"


@pytest.mark.parametrize("pdf", [True, False])
@pytest.mark.parametrize("pages", [True, False])
@pytest.mark.parametrize("cards", [True, False])
def test_each_mix_of_the_three_switches(out_dir, pdf, pages, cards):
    out = sheet(3, deck=my_deck(*THREE), **BACK, save_pdf=pdf, save_pages=pages, save_cards=cards)
    wanted = (["print.pdf"] * pdf + ["print-01.png", "print-02.png"] * pages
              + [f"print-cards/{name}.png" for name in ("1_drake", "2_tide", "3_moss", "back")] * cards)
    told = printed(out)
    assert sorted(told["files"]) == files_in(out_dir) == sorted(f"cards/my-deck/{name}" for name in wanted)
    assert (told["pages"], told["back_pages"], told["cards"], told["deck_cards"], told["on_sheets"]) == (2, 1, 3, 3, 5)
    assert out.result[0].shape[0] == 2 and told["folder"] == ("cards/my-deck" if wanted else "")
    if pages:
        with Image.open(out_dir / "cards" / "my-deck" / "print-02.png") as im:
            assert im.size == (827, 1169) and im.info["dpi"] == pytest.approx((100, 100), abs=0.5)


def test_single_cards_with_bleed_with_a_back_and_without_a_deck(out_dir):
    out = sheet(cards=torch.rand((2, 370, 270, 3)), deck=my_deck({"id": "back"}, {"id": "x"}), **BACK, save_pdf=False, save_cards=True,
                card_file_name="[id]", file_name="set", gap_mm=1.0)
    assert files_in(out_dir) == ["set-cards/back.png", "set-cards/back_bleed.png", "set-cards/x_bleed.png"]
    assert any("twice the bleed" in note for note in printed(out)["notes"])
    for file in files_in(out_dir):
        with Image.open(out_dir / file) as im:
            assert im.size == (270, 370)
    named = sheet(1, deck=my_deck({"id": "back"}), **BACK, save_pdf=False, save_cards=True, card_file_name="[id].png", file_name="b/s")
    assert files_in(out_dir / "b") == ["s-cards/back-2.png", "s-cards/back.png"] and "back-2.png" in " ".join(printed(named)["notes"])
    sheet(2, save_pdf=False, save_cards=True, file_name="n/s")
    assert files_in(out_dir / "n") == ["s-cards/card-001.png", "s-cards/card-002.png"]


def test_a_file_name_without_a_folder_and_ones_that_cannot_be_used(out_dir):
    assert printed(sheet(1, file_name="print.pdf", save_pages=True))["files"] == ["print.pdf", "print-01.png"]
    assert files_in(out_dir) == ["print-01.png", "print.pdf"]
    assert printed(sheet(1, file_name=r"a\[deck]", deck=my_deck({"id": "1"})))["files"] == ["a/my-deck.pdf"]
    before = files_in(out_dir)
    for file_name, words in [("../x", "output folder"), ("/x", "output folder"), ("C:/x/y", "output folder"), ("a/../x", "output folder"),
                             ("//x", "output folder"), ("", "needs a name"), ("a/", "needs a name"), ("a/..", "needs a name"),
                             ("a/.pdf", "needs a name"), ("a" * 301, "file_name can have at most 300"),
                             ("a" * 130 + "/x", "The folder in file_name can have at most 200")]:
        with pytest.raises(ValueError, match=words):
            sheet(1, file_name=file_name)
    assert files_in(out_dir) == before
    sheet(1, file_name="", save_pdf=False)                                                     # nothing is saved, so no name is needed


def test_the_sentences_of_the_print_sheet(out_dir):
    for words, kw in [("another layout", {"cards": torch.rand((1, 360, 260, 3))}), ('wire one into "back"', {"backs": "a back page after each page"}),
                      ("does not fit", {"paper": "Custom", "paper_width_mm": 10.0, "paper_height_mm": 10.0}),
                      ("^mark_colour is no colour: write it as #rrggbb", {"mark_colour": "red"}), ("There are no cards", {"cards": torch.rand((0, 350, 250, 3))}),
                      ("The text wired into deck is no deck: ", {"deck": "{nope"}), ("The text wired into layout is no layout: ", {"layout": "{}"}),
                      ("nothing to print", {"deck": my_deck(*[{"copies": "0"}] * 3)}), ("29,970 cards on the sheets", {
                          "cards": torch.rand((30, 350, 250, 3)), "deck": my_deck(*[{"copies": "999"}] * 30)})]:
        with pytest.raises(ValueError, match=words):
            sheet(**kw)
    assert not out_dir.exists()                                                                # all of it before a file is written


def test_a_deck_of_another_number_of_cards_is_said(out_dir):
    deck = my_deck({"id": "1", "copies": "5"}, {"id": "2", "copies": "x"}, {"id": "3"})
    few = printed(sheet(1, deck=deck))
    assert "The sheet holds 1 of 3 cards." in few["notes"] and (few["on_sheets"], few["deck_cards"]) == (1, 3)
    assert "There are 4 pictures in cards, but the deck has 3 cards: each picture is printed once." in printed(sheet(4, deck=deck))["notes"]
    same = printed(sheet(3, deck=deck))
    assert same["on_sheets"] == 7 and any(note.startswith('card 2: "x"') for note in same["notes"])


def test_numbers_out_of_range_are_held(out_dir):
    from nodes.card_nodes import ITLCardPrintSheet
    told = printed(sheet(1, gap_mm=500.0, margin_mm=float("nan"), mark_length_mm=99.0, mark_width_mm=0.0))
    assert told["per_page"] == 4 and told["landscape"] is False
    assert printed(sheet(1, paper="Custom", paper_width_mm=330.0, paper_height_mm=200.0))["landscape"] is True
    assert ITLCardPrintSheet.validate_inputs(gap_mm=500.0) is True


def test_pages_too_big_for_one_batch_are_still_written(out_dir, monkeypatch):
    import nodes.card_nodes as N
    monkeypatch.setattr(N, "MAX_GB", 0.02)                                 # two A4 pages at 100 dpi are 23 MB
    out = sheet(10, save_pages=True)
    assert out.result[0].shape[0] == 1 and "first page" in " ".join(printed(out)["notes"])
    data = (out_dir / "cards" / "untitled" / "print.pdf").read_bytes()
    assert re.findall(rb"/Count\s+(\d+)", data)[-1] == b"2" and len(printed(out)["files"]) == 3
    monkeypatch.setattr(N, "MAX_GB", 0.01)
    with pytest.raises(ValueError, match="A page of 827 x 1169 pixels needs 0.0 GB"):
        sheet(1)


def test_a_print_sheet_can_be_stopped(out_dir, monkeypatch):
    import comfy.model_management
    asked = []

    def stop_at_the_third():
        asked.append(1)
        if len(asked) == 3:
            raise comfy.model_management.InterruptProcessingException()

    monkeypatch.setattr(comfy.model_management, "throw_exception_if_processing_interrupted", stop_at_the_third)
    with pytest.raises(comfy.model_management.InterruptProcessingException):
        sheet(3, save_cards=True)                                          # one page, then the second card
    assert files_in(out_dir) == ["cards/untitled/print-cards/card-001.png", "cards/untitled/print.pdf"]


def in_px(*mm):
    return tuple(int(v / 25.4 * 100 + 0.5) for v in mm)


def is_colour(pages, page, x, y, colour):
    """Whether a pixel of the output ``pages`` has this colour, 0 or 1 for each channel."""
    return pages[page, y, x].tolist() == list(colour)


def test_the_settings_of_the_marks_reach_the_pages(out_dir):
    def marks(**kw):
        return sheet(cards=torch.zeros((9, 350, 250, 3)), gap_mm=0.0, **kw).result[0]

    # With a gap of 0 the cards begin at 9.75, 15.15 mm. A mark above the first cut goes from 11.65 to 14.65 mm.
    white, black, red = (1, 1, 1), (0, 0, 0), (1, 0, 0)
    x, _ = in_px(9.75, 0)
    y, far = in_px(13, 10)
    plain = marks()
    assert is_colour(plain, 0, x, y, black) and is_colour(plain, 0, x, far, white) and is_colour(plain, 0, x - 3, y, white)
    assert is_colour(marks(cut_marks="none"), 0, x, y, white)
    assert is_colour(marks(cut_marks="lines across the page"), 0, x, 2, black) and is_colour(plain, 0, x, 2, white)
    assert is_colour(marks(mark_colour="#ff0000"), 0, x, y, red)
    assert is_colour(marks(mark_length_mm=6.0), 0, x, far, black)                       # from 8.65 mm
    assert is_colour(marks(mark_width_mm=2.0), 0, x - 3, y, black)
    assert is_colour(marks(margin_mm=9.5, mark_length_mm=6.0), 0, x, in_px(9)[0], white)      # it ends where the printer cannot print
    assert is_colour(marks(margin_mm=2.0, mark_length_mm=20.0), 0, x, in_px(3)[0], black)
    behind = marks(mark_colour="#ff0000", **{**BACK, "back": torch.ones((1, 50, 50, 3))})
    assert behind.shape[0] == 2 and is_colour(behind, 1, x, y, red)


def test_the_page_of_the_pdf_has_the_dpi_of_the_cards_not_of_the_layout(out_dir):
    out = sheet(cards=torch.zeros((1, 1050, 750, 3)), save_pages=True, save_cards=True, back=BACK["back"])     # of 300 dpi; the layout says 100
    data = (out_dir / "cards" / "untitled" / "print.pdf").read_bytes()
    assert out.result[0].shape == (1, 3508, 2480, 3)
    assert [float(v) for v in re.search(rb"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]", data).groups()] == pytest.approx([595.3, 841.9], abs=0.5)
    pictures = [out_dir / file for file in printed(out)["files"][1:]]
    assert [p.name for p in pictures] == ["print-01.png", "card-001.png", "back.png"]
    for path in pictures:
        with Image.open(path) as im:
            assert im.info["dpi"] == pytest.approx((300, 300), abs=0.5)


def test_pages_that_lie_across_are_told_and_so_is_a_mark_without_room(out_dir):
    told = printed(sheet(9, paper="US Letter, 8.5 x 11 in"))
    assert (told["landscape"], told["per_page"], told["pages"]) == (True, 8, 2)
    data = (out_dir / "cards" / "untitled" / "print.pdf").read_bytes()
    assert re.findall(rb"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]", data) == [(b"792.000", b"612.000")] * 2
    assert printed(sheet(1))["notes"] == []
    [note] = printed(sheet(1, gap_mm=4.0))["notes"]
    assert note.startswith("Cut marks at the page edge are shorter than 1 mm or left out")


def test_the_pdf_is_whole_after_an_error(out_dir):
    (out_dir / "cards" / "untitled" / "print-02.png").mkdir(parents=True)                       # the second page picture cannot be saved
    with pytest.raises(ValueError, match="The picture output/cards/untitled/print-02.png could not be saved"):
        sheet(20, save_pages=True)
    data = (out_dir / "cards" / "untitled" / "print.pdf").read_bytes()
    assert data.endswith(b"%%EOF\n") and re.findall(rb"/Count (\d+)", data) == [b"2"] and data.count(b"/Type /Page ") == 2
    start = int(re.search(rb"startxref\n(\d+)\n", data).group(1))
    assert data[start:].startswith(b"xref\n0 9\n")


def test_no_back_pages_with_a_back_wired(out_dir):
    out = sheet(3, back=BACK["back"], save_pages=True)
    told = printed(out)
    assert out.result[0].shape[0] == 1 and (told["pages"], told["back_pages"]) == (1, 0)
    assert told["files"] == ["cards/untitled/print.pdf", "cards/untitled/print-01.png"]
    unused = 'A picture is wired into "back", but "backs" says "no back pages": no back page is made.'
    assert unused in told["notes"]                                              # a back that nothing uses is said
    assert unused not in printed(sheet(3, back=BACK["back"], save_cards=True))["notes"]       # saved once: it is used
    assert unused not in printed(sheet(3, back=BACK["back"], backs="a back page after each page"))["notes"]
    assert unused not in printed(sheet(3))["notes"]


def test_every_page_holds_its_own_picture(out_dir):
    cards = torch.zeros((20, 350, 250, 3))
    for i in range(20):
        cards[i] = i / 51                                                  # a grey of its own: 5 of 255 apart
    out = sheet(cards=cards, save_pages=True)
    told, pages = printed(out), out.result[0]
    assert told["files"] == ["cards/untitled/print.pdf", *(f"cards/untitled/print-0{i}.png" for i in (1, 2, 3))] and len(pages) == 3
    x, y = in_px(6.75 + 30, 12.15 + 40)                                    # in the first card of a page
    for i, first in enumerate((0, 9, 18)):
        assert pages[i, y, x].tolist() == pytest.approx([first / 51] * 3, abs=0.002)
        with Image.open(out_dir / told["files"][i + 1]) as im:
            assert im.getpixel((x, y)) == (first * 5,) * 3


def test_a_run_that_is_stopped_between_two_pages_leaves_a_whole_pdf(out_dir, monkeypatch):
    import comfy.model_management
    asked = []

    def stop_at_the_second():
        asked.append(1)
        if len(asked) == 2:
            raise comfy.model_management.InterruptProcessingException()

    monkeypatch.setattr(comfy.model_management, "throw_exception_if_processing_interrupted", stop_at_the_second)
    with pytest.raises(comfy.model_management.InterruptProcessingException):
        sheet(20)
    data = (out_dir / "cards" / "untitled" / "print.pdf").read_bytes()
    assert data.endswith(b"%%EOF\n") and re.findall(rb"/Count (\d+)", data) == [b"1"] and data.count(b"/Type /Page ") == 1
    start = int(re.search(rb"startxref\n(\d+)\n", data).group(1))
    assert data[start:].startswith(b"xref\n0 6\n")
