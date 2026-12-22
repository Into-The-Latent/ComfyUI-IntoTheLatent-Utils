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
