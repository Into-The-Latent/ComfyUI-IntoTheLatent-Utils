# tests/test_card_nodes.py
import json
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
    (out,) = ITLCardLayout.execute(layout_json=text).result
    assert json.loads(out)["name"] == "Party quiz"
    cards, _, _ = run(layout=out, deck=json.dumps({"category": "Nature", "question": "Why?", "answer": "so", "id": "1"}))
    assert cards.shape == (1, 750, 1050, 3)
    with pytest.raises(ValueError, match="not a card layout"):
        ITLCardLayout.execute(layout_json='{"format": "x"}')


def test_the_layout_node_starts_with_a_layout_that_can_be_used():
    from nodes.card_core import read_layout
    from nodes.card_nodes import ITLCardLayout
    schema = ITLCardLayout.define_schema()
    assert schema.node_id == "ITLCardLayout" and not schema.is_output_node
    assert [i.id for i in schema.inputs] == ["layout_json"] and [o.display_name for o in schema.outputs] == ["layout"]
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
