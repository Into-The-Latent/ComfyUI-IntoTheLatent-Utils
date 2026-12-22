# tests/test_card_draw.py
import os
from pathlib import Path

import pytest
from PIL import Image

from nodes import card_core as C
from nodes import card_draw as D

FONT_DIR = os.path.join(D.CARDS_DIR, "fonts")


def layout(name):
    return C.read_layout(Path(D.CARDS_DIR, "layouts", f"{name}.json").read_text(encoding="utf-8"))


def test_cards_dir_is_the_packs_folder():
    assert os.path.isfile(os.path.join(D.CARDS_DIR, "layouts", "creature-duel.json"))


def test_the_weight_axis_works():
    m = D.Fonts(layout("creature-duel"), [FONT_DIR]).measure("body")
    assert m("bold", "Cinderwing", 40) > m("text", "Cinderwing", 40) > 0
    assert m("text", "Cinderwing", 80) == pytest.approx(2 * m("text", "Cinderwing", 40), rel=0.05)


def test_italic_takes_the_italic_file():
    fonts = D.Fonts(layout("creature-duel"), [FONT_DIR])
    assert "Italic" in fonts.get("body", 30, italic=True).path
    assert "Italic" not in fonts.get("body", 30).path
    assert fonts.get("title", 30, italic=True).path == fonts.get("title", 30).path       # Cinzel has no italic file


def test_a_missing_font_is_a_sentence():
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "Nowhere.ttf"}
    with pytest.raises(ValueError, match="title.*Nowhere.ttf"):
        D.Fonts(lay, [FONT_DIR]).get("title", 30)
    with pytest.raises(ValueError, match="role.*headline"):
        D.Fonts(lay, [FONT_DIR]).get("headline", 30)


def test_the_weight_reaches_a_font_with_two_axes():
    # Inter has an optical size in front of its weight: one value alone would be taken for the optical size
    m = D.Fonts(layout("party-quiz"), [FONT_DIR]).measure("sans", 800)
    regular = D.Fonts(layout("party-quiz"), [FONT_DIR]).measure("sans")
    assert m("text", "Cinderwing", 40) > regular("text", "Cinderwing", 40)
