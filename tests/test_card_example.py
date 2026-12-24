# tests/test_card_example.py
import json
from pathlib import Path

# ComfyUI lists the workflows of a pack in its Templates window from a folder of exactly this name (app/custom_node_manager.py).
EXAMPLE = Path(__file__).resolve().parent.parent / "example_workflows" / "Card Maker by Into The Latent.json"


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
                 ("ITLCardLayout", "layout", "ITLCardPrintSheet", "layout"), ("ITLCardDeckbuilder", "deck", "ITLCardPrintSheet", "deck"),
                 ("ITLCardComposer", "cards", "ITLCardPrintSheet", "back")]:
        assert wire in wires, wire


def test_the_example_shows_the_files_of_the_pack():
    cards = EXAMPLE.parent.parent / "web" / "cards"
    nodes = json.loads(EXAMPLE.read_text(encoding="utf-8"))["nodes"]
    values = {n["type"]: n["widgets_values_named"] for n in nodes if n["type"] in ("ITLCardLayout", "ITLCardDeckbuilder", "ITLCardPrintSheet")}
    for text, file in [(values["ITLCardLayout"]["layout_json"], "layouts/creature-duel.json"), (values["ITLCardDeckbuilder"]["deck_json"], "decks/latent-realms.json")]:
        assert json.loads(text) == json.loads((cards / file).read_text(encoding="utf-8")), file
    # the back is made from the starter and is not saved among the cards
    composers = sorted((n["widgets_values_named"]["starter"], n["widgets_values_named"]["save_to"]) for n in nodes if n["type"] == "ITLCardComposer")
    assert composers == [("card-back", ""), ("creature-duel", "cards/[deck]")]
    assert values["ITLCardPrintSheet"]["backs"] == "a back page after each page" and values["ITLCardPrintSheet"]["save_pdf"] is True


def test_the_two_copies_of_the_values_agree_and_nothing_of_a_machine_is_in_the_file():
    import re
    text = EXAMPLE.read_text(encoding="utf-8")
    for node in json.loads(text)["nodes"]:
        # an older front-end reads the list, the newer one the names: both hold the same values in the same order
        assert node["widgets_values"] == list(node["widgets_values_named"].values()), node["type"]
    assert not re.search(r"[A-Za-z]:[\\/]{1,2}[A-Za-z]|/Users/|/home/|\\\\Users\\\\", text)          # no path of the machine it was made on


def test_the_example_has_its_preview_for_the_templates_window():
    # ComfyUI lists a pack's workflows only from a folder of this name, and shows the .jpg of the same name beside each.
    from PIL import Image
    root = EXAMPLE.parent.parent
    assert "example_workflows" in [p.name for p in root.iterdir()]                 # as the disk spells it: Windows forgives a capital
    flows = sorted(p for p in EXAMPLE.parent.iterdir() if p.suffix == ".json")
    assert EXAMPLE in flows and all(p.with_suffix(".jpg").name in [q.name for q in EXAMPLE.parent.iterdir()] for p in flows)
    with Image.open(EXAMPLE.with_suffix(".jpg")) as preview:
        assert preview.format == "JPEG" and preview.width == preview.height >= 400 and not preview.getexif()
        dark, light = preview.convert("L").getextrema()                           # read whole, and a picture of something
        assert light - dark > 150
    assert EXAMPLE.with_suffix(".jpg").stat().st_size < 300_000
