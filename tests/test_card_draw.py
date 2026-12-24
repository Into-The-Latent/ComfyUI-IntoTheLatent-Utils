# tests/test_card_draw.py
import json
import os
import random
import shutil
import string
import struct
from pathlib import Path

import pytest
from PIL import Image

from nodes import card_core as C
from nodes import card_draw as D
from nodes import card_frame as F

FONT_DIR = os.path.join(D.CARDS_DIR, "fonts")


def layout(name):
    return C.read_layout(Path(D.CARDS_DIR, "layouts", f"{name}.json").read_text(encoding="utf-8"))


def test_cards_dir_is_the_packs_folder():
    assert os.path.isfile(os.path.join(D.CARDS_DIR, "layouts", "creature-duel.json"))


def test_the_weight_axis_works():
    m = D.Fonts(layout("creature-duel"), [FONT_DIR]).measure("body")
    assert m("bold", "Cinderwing", 40) > m("text", "Cinderwing", 40) > 0
    assert m("text", "Cinderwing", 80) == pytest.approx(2 * m("text", "Cinderwing", 40), rel=0.05)


def test_a_small_line_gets_the_size_the_plain_loop_finds():
    # Pillow sets small letters in whole pixels, so their width does not follow the size in proportion
    text, width, start_px = "i" * 53, 55.678, 9.0
    measure = D.Fonts(layout("creature-duel"), [FONT_DIR]).measure("body")
    px = start_px
    while px > C.SMALLEST_LINE_PX and measure("text", text, px) > width:
        px = max(float(C.SMALLEST_LINE_PX), px - 0.5)
    assert C.fit_line(text, width, start_px, measure) == (px, px < start_px * 0.5)
    assert px > C.SMALLEST_LINE_PX                                      # else the case shows nothing


def test_italic_takes_the_italic_file():
    fonts = D.Fonts(layout("creature-duel"), [FONT_DIR])
    assert "Italic" in fonts.get("body", 30, italic=True).path
    assert "Italic" not in fonts.get("body", 30).path
    assert fonts.get("title", 30, italic=True).path == fonts.get("title", 30).path       # Cinzel has no italic file


def test_a_missing_role_is_a_sentence():
    lay = layout("creature-duel")
    with pytest.raises(ValueError, match="role.*headline"):
        D.Fonts(lay, [FONT_DIR]).get("headline", 30)
    lay["fields"][-1]["font"] = "headline"                              # and so for a card with a field of that role
    with pytest.raises(ValueError, match="role.*headline"):
        draw(lay, {"id": "1", "name": "x", "power": "1"})


def own_font(folder, name, of="BebasNeue-Regular.ttf"):
    folder.mkdir(parents=True, exist_ok=True)
    shutil.copy(os.path.join(FONT_DIR, of), folder / name)


WHERE = 'Fonts are looked for in {} and {}. Add your own with "Fonts\u2026" in ITL Card Layout.'


def test_an_own_font_is_found_in_the_second_folder(tmp_path):
    own_font(tmp_path, "MyFont.ttf")
    own_font(tmp_path, "Cinzel[wght].ttf")
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "myfont.TTF"}                   # found without regard to case
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    assert fonts.get("title", 30).path == str(tmp_path / "MyFont.ttf") and fonts.notes == []
    fonts = D.Fonts(layout("creature-duel"), [FONT_DIR, str(tmp_path)])
    assert fonts.get("title", 30).path == os.path.join(FONT_DIR, "Cinzel[wght].ttf")            # the pack's folder comes first


def test_a_file_with_the_name_of_a_pack_font_is_left_out(tmp_path):
    own_font(tmp_path, "cinzel[wght].ttf")                              # the bytes of Bebas Neue
    lay = layout("creature-duel")
    for name in ("cinzel[wght].ttf", "Cinzel[wght].ttf", "CINZEL[WGHT].TTF"):
        lay["fonts"]["title"] = {"regular": name}
        fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
        assert fonts.get("title", 30).path == os.path.join(FONT_DIR, "Cinzel[wght].ttf") and fonts.notes == []


def test_a_font_that_is_not_there_falls_back_and_says_so_once(tmp_path):
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "Nowhere.ttf", "italic": "Slanted.ttf", "bold": "Fat.otf"}
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    for px in (30, 40):
        for more in ({}, {"weight": 700}, {"italic": True}):
            assert fonts.get("title", px, **more).path.endswith("EBGaramond[wght].ttf")
    assert not fonts.has_italic("title")
    assert fonts.notes == [
        'The font file "Nowhere.ttf" of the role "title" was not found: the role is drawn in the pack\'s body font.',
        'The italic font file "Slanted.ttf" of the role "title" was not found: the role is drawn without an italic file.',
        'The bold font file "Fat.otf" of the role "title" was not found: the role is drawn without a bold file.',
        WHERE.format(FONT_DIR, tmp_path)]


def test_a_file_that_is_no_font_counts_as_not_there(tmp_path):
    (tmp_path / "Text.ttf").write_text("this is no font", encoding="utf-8")
    (tmp_path / "Empty.ttf").write_bytes(b"")
    whole = Path(FONT_DIR, "BebasNeue-Regular.ttf").read_bytes()
    (tmp_path / "Head.ttf").write_bytes(whole[:12 + 16 * int.from_bytes(whole[4:6], "big")] + bytes(100))        # its table list is right
    (tmp_path / "Folder.ttf").mkdir()
    lay = layout("creature-duel")
    for name, what in (("Text.ttf", "is no font that can be read"), ("Empty.ttf", "is no font that can be read"),
                       ("Head.ttf", "is no font that can be read"), ("Folder.ttf", "was not found")):
        lay["fonts"]["title"] = {"regular": name, "bold": name}
        fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
        assert fonts.get("title", 30, 700).path.endswith("EBGaramond[wght].ttf")
        assert fonts.notes[0] == f'The font file "{name}" of the role "title" {what}: the role is drawn in the pack\'s body font.'
        assert fonts.notes[1].startswith(f'The bold font file "{name}" of the role "title" {what}: ') and len(fonts.notes) == 3


class FailsAtALetter:
    """A font that opens and cannot draw, as monbaiti.ttf of Windows, or cannot even measure."""

    def __init__(self, path, error, at):
        self.path, self.error, self.at = path, error, at

    def getlength(self, *_, **__):
        if self.at == "getlength":
            raise self.error
        return 1.0

    def getmask(self, *_, **__):
        if self.at == "getmask":
            raise self.error


@pytest.mark.parametrize("error, at", [(OSError("invalid reference"), "getlength"), (OSError("invalid reference"), "getmask"),
                                       (Image.DecompressionBombError("too large"), "getmask")])
def test_a_font_that_opens_and_cannot_draw_counts_as_no_font(tmp_path, monkeypatch, error, at):
    own_font(tmp_path, "Odd.ttf")
    real = D.ImageFont.truetype
    monkeypatch.setattr(D.ImageFont, "truetype", lambda path, *a, **k: FailsAtALetter(path, error, at) if str(path).endswith("Odd.ttf") else real(path, *a, **k))
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 1], "font": "odd", "color": "#ffffff"}])
    lay["fonts"]["odd"] = {"regular": "Odd.ttf"}
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    assert fonts.notes[0] == 'The font file "Odd.ttf" of the role "odd" is no font that can be read: the role is drawn in the pack\'s body font.'
    assert fonts.get("odd", 30).path.endswith("EBGaramond[wght].ttf")
    img, warnings = D.render_card(lay, {"name": "Drake"}, D.Pictures(), fonts=fonts)
    lay["fonts"]["odd"] = {"regular": "EBGaramond[wght].ttf"}
    assert warnings == [] and img.tobytes() == draw(lay, {"name": "Drake"})[0].tobytes()


MONBAITI = Path("C:/Windows/Fonts/monbaiti.ttf")


@pytest.mark.skipif(not MONBAITI.is_file(), reason="this font comes with Windows")
def test_a_font_of_windows_that_cannot_draw(tmp_path):
    shutil.copy(MONBAITI, tmp_path / "monbaiti.ttf")
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "monbaiti.ttf"}
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    assert D.render_card(lay, {"name": "Drake", "rules": "x"}, D.Pictures(samples_dir=SAMPLES), fonts=fonts)[0].size == (750, 1050)
    assert "is no font that can be read" in fonts.notes[0]


def test_an_error_out_of_a_font_empties_one_field_and_not_the_run(monkeypatch):
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 0.5], "font": "bad", "color": "#ffffff"},
                {"kind": "text", "takes": "name", "box": [0, 0.5, 1, 0.5], "font": "body", "color": "#ffffff"}])
    lay["fonts"]["bad"] = lay["fonts"]["body"]
    whole, real = draw(lay, {"name": "Drake"})[0], D.Fonts.run_font

    def run_font(self, role, *a, **k):
        if role == "bad":
            raise OSError("invalid reference")
        return real(self, role, *a, **k)

    monkeypatch.setattr(D.Fonts, "run_font", run_font)
    img, warnings = draw(lay, {"name": "Drake"})
    assert warnings == [{"field": "name", "kind": "font",
                         "message": '"name" cannot be drawn with its font, so the field is left empty'}]
    half = (0, 50, 100, 100)
    assert img.crop(half).tobytes() == whole.crop(half).tobytes() and img.crop((0, 0, 100, 50)).getextrema()[0] == (0, 0)
    monkeypatch.setattr(D._Card, "draw_shape", lambda self, w, h: run_font(None, "bad"))        # only words come out of a font
    with pytest.raises(OSError):
        draw(tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"}]))


def test_hostile_font_names_reach_no_file(tmp_path, monkeypatch):
    own_font(tmp_path / "fonts", "Good.ttf")
    own_font(tmp_path, "x.ttf")                                         # one folder up
    names = ["../x.ttf", "..\\x.ttf", str(tmp_path / "x.ttf"), "CON.ttf", "C:x.ttf", "\U0001f525" * 200, "Gone.ttf", "GONE.ttf", "a\nb.ttf"]
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 1], "font": f"r{i}"} for i in range(len(names))])
    lay["fonts"] = {f"r{i}": {"regular": name} for i, name in enumerate(names)}
    lay = C.read_layout(json.dumps(lay))
    opened, real = [], open
    monkeypatch.setattr("builtins.open", lambda file, *a, **k: (opened.append(str(file)), real(file, *a, **k))[1])
    tried, truetype = [], D.ImageFont.truetype
    monkeypatch.setattr(D.ImageFont, "truetype", lambda file, *a, **k: (tried.append(str(file)), truetype(file, *a, **k))[1])
    _, warnings = draw(lay, {"name": "x"}, font_dirs=[FONT_DIR, str(tmp_path / "fonts")])
    notes = [w["message"] for w in warnings]
    assert len(notes) == len(names) + 1 and all(w["kind"] == "font" and w["field"] == "" for w in warnings)
    for name in names:
        assert len([n for n in notes if f'"{name.replace(chr(10), " ")}"' in n]) == 1, name
    assert not any("\n" in note for note in notes)
    assert {os.path.dirname(p) for p in opened + tried if p.lower().endswith("ttf")} == {FONT_DIR}


def test_bold_and_italic_without_their_files():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "display"}])
    lay["fonts"]["display"] = {"regular": "BebasNeue-Regular.ttf"}      # a static font: no weight axis, no italic
    _, warnings = draw(lay, {"rules": "plain **bold** and **more bold** and *italic* and *more*"})
    no_bold = 'the font "display" has no bold file and no weight to raise, so nothing in it is drawn bold'
    no_italic = 'the font "display" has no italic file, so nothing in it is drawn italic'
    assert [w["message"] for w in warnings if w["kind"] == "font"] == [no_bold, no_italic]              # once per field, not per word
    assert [w["message"] for w in draw(lay, {"rules": "***both***"})[1]] == [no_italic, no_bold]
    assert draw(lay, {"rules": "plain"})[1] == []
    lay["fields"][0]["weight"] = 700                                    # only marked words are meant
    assert draw(lay, {"rules": "plain"})[1] == []
    lay["fonts"]["display"]["bold"] = "Cinzel[wght].ttf"
    assert draw(lay, {"rules": "**bold**"})[1] == []
    _, warnings = draw(layout("creature-duel"), {"rules": "**bold** and *italic* and ***both***", "name": "x"})
    assert [w for w in warnings if w["kind"] == "font"] == []           # the starter's fonts can do all


def test_a_line_that_is_italic_as_a_whole_says_it_once_and_reads_no_marks():
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 0.3], "font": "display", "italic": True}])
    lay["fonts"]["display"] = {"regular": "BebasNeue-Regular.ttf"}
    said = ['the font "display" has no italic file, so nothing in it is drawn italic']
    assert [w["message"] for w in draw(lay, {"name": "Drake"})[1]] == said
    assert [w["message"] for w in draw(lay, {"name": "a **b** c"})[1]] == said                          # its stars are drawn as they stand
    del lay["fields"][0]["italic"]
    assert draw(lay, {"name": "a **b** c"})[1] == []


def test_the_weight_goes_to_its_own_axis_and_to_no_other(tmp_path, monkeypatch):
    # The axis is found by its tag in the file: a font whose only axis is the width keeps its width
    data = Path(FONT_DIR, "Cinzel[wght].ttf").read_bytes()
    at = data.index(b"wght", int.from_bytes(data[data.index(b"fvar") + 8:data.index(b"fvar") + 12], "big"))
    (tmp_path / "Wide.ttf").write_bytes(data[:at] + b"wdth" + data[at + 4:])
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 1], "font": "wide"}])
    lay["fonts"]["wide"] = {"regular": "Wide.ttf"}
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    assert fonts.get("wide", 40, 700).getlength("Drake") == fonts.get("wide", 40).getlength("Drake")
    assert "no weight to raise" in fonts.lacks("wide", "bold")[0]


def test_a_run_keeps_few_sizes_of_a_large_font():
    lay = layout("creature-duel")
    size = os.path.getsize(os.path.join(FONT_DIR, "EBGaramond[wght].ttf"))
    small, plain = D.Fonts(lay, [FONT_DIR], budget=2 * size), D.Fonts(lay, [FONT_DIR])
    for px in [*range(20, 40), *range(20, 40)]:
        assert small.get("body", px, 700).getlength("Swift strike") == plain.get("body", px, 700).getlength("Swift strike")
        assert len(small._cache) <= D.LEAST_FONTS
    assert small._kept == size * len(small._cache) and len(plain._cache) == 20
    small.get("body", 36, 700)                                          # used again: it is not the oldest any more
    small.get("body", 50, 700)
    assert ("EBGaramond[wght].ttf", 36, 700) in small._cache


def test_the_budget_of_a_run_counts_what_is_kept():
    lay = layout("creature-duel")
    fonts = D.Fonts(lay, [FONT_DIR], budget=0)
    for i in range(200):
        fonts.get(*[("title", 20 + i % 7), ("body", 20 + i % 11, 700), ("body", 30 + i % 5, None, True)][i % 3])
        assert len(fonts._cache) == min(D.LEAST_FONTS, i + 1)
        assert fonts._kept == sum(os.path.getsize(os.path.join(FONT_DIR, name)) for name, *_ in fonts._cache)


def test_a_static_font_is_kept_once_for_all_weights():
    lay = layout("creature-duel")
    lay["fonts"]["display"] = {"regular": "BebasNeue-Regular.ttf"}
    fonts = D.Fonts(lay, [FONT_DIR])
    assert fonts.get("display", 30, 400) is fonts.get("display", 30, 700) and len(fonts._cache) == 1
    assert fonts.get("title", 30, 400) is not fonts.get("title", 30, 700) and len(fonts._cache) == 3


def test_a_line_end_in_a_name_does_not_end_the_line_of_its_note():
    lay = tiny([])
    lay["fonts"] = {f"a{end}b": {"regular": f"c{end}d.ttf"} for end in ("\u2028", "\n")}
    notes = D.Fonts(C.read_layout(json.dumps(lay)), [FONT_DIR]).notes
    assert notes[:2] == ['The font file "c d.ttf" of the role "a b" was not found: the role is drawn in the pack\'s body font.'] * 2
    assert len(notes) == 3 and all(len(note.splitlines()) == 1 for note in notes)


def test_a_font_file_that_goes_during_a_run_is_a_sentence(tmp_path):
    own_font(tmp_path, "Mine.ttf")
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "Mine.ttf"}
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    (tmp_path / "Mine.ttf").unlink()
    with pytest.raises(ValueError, match=r'^The font file "Mine\.ttf" cannot be read any more\.$'):
        fonts.get("title", 30)


def test_the_bold_file_draws_from_the_weight_600_on():
    lay = layout("creature-duel")
    lay["fonts"]["title"] = {"regular": "Cinzel[wght].ttf", "bold": "BebasNeue-Regular.ttf"}
    fonts = D.Fonts(lay, [FONT_DIR])
    assert [os.path.basename(fonts.get("title", 30, weight).path) for weight in (None, 599, 600, 900)] == [
        "Cinzel[wght].ttf", "Cinzel[wght].ttf", "BebasNeue-Regular.ttf", "BebasNeue-Regular.ttf"]


def test_a_run_lists_the_folders_and_reads_the_files_once(tmp_path, monkeypatch):
    own_font(tmp_path, "Mine.ttf")
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "body"}])
    lay["fonts"]["body"]["regular"] = "Mine.ttf"
    lay["fonts"]["other"] = {"regular": "Mine.ttf"}
    listed, read, real_list, real_open = [], [], os.scandir, open
    monkeypatch.setattr(os, "scandir", lambda folder: (listed.append(str(folder)), real_list(folder))[1])
    monkeypatch.setattr("builtins.open", lambda file, *a, **k: (read.append(os.path.basename(str(file))), real_open(file, *a, **k))[1])
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    for i in range(50):
        assert D.render_card(lay, {"rules": f"card {i} **bold** *italic*"}, D.Pictures(), fonts=fonts)[1] == [
            {"field": "rules", "kind": "font", "message": fonts.lacks("body", "bold")[0]}]              # the notes stay with the run
    assert listed == [FONT_DIR, str(tmp_path)]
    assert sorted(f for f in read if f.endswith("ttf")) == ["EBGaramond-Italic[wght].ttf", "Mine.ttf"]


def test_the_weight_reaches_a_font_with_two_axes():
    # Inter has an optical size in front of its weight: one value alone would be taken for the optical size
    m = D.Fonts(layout("party-quiz"), [FONT_DIR]).measure("sans", 800)
    regular = D.Fonts(layout("party-quiz"), [FONT_DIR]).measure("sans")
    assert m("text", "Cinderwing", 40) > regular("text", "Cinderwing", 40)


SAMPLES = os.path.join(D.CARDS_DIR, "samples")
DECKS = {"creature-duel": "latent-realms", "oracle-deck": "oracle-of-dawn", "stat-battle": "beast-battle",
         "party-quiz": "pub-quiz", "monster-battle": "wild-drakes", "card-back": "card-back"}


def tiny(fields, **size):
    return C.read_layout({"format": "itl-card-layout", "version": 1, "name": "t", "background": "#000000",
                          "size": {"width_mm": 25.4, "height_mm": 25.4, "dpi": 100, "corner_mm": 5, **size},
                          "fonts": {"body": {"regular": "EBGaramond[wght].ttf", "italic": "EBGaramond-Italic[wght].ttf"}},
                          "fields": fields})


def draw(lay, card=None, **kw):
    kw.setdefault("font_dirs", [FONT_DIR])
    return D.render_card(lay, card or {}, kw.pop("pictures", D.Pictures(samples_dir=SAMPLES)), **kw)


@pytest.mark.parametrize("name", list(DECKS))
def test_every_starter_makes_its_sample_cards_without_a_report(name):
    lay = layout(name)
    deck = C.read_deck(Path(D.CARDS_DIR, "decks", f"{DECKS[name]}.json").read_text(encoding="utf-8"))
    for card in deck["cards"]:
        img, warnings = draw(lay, card)
        assert img.size == C.card_px(lay) and img.mode == "RGBA"
        assert warnings == [], (card, warnings)


def test_shapes():
    img, _ = draw(tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ff0000"},
                        {"kind": "shape", "box": [0.5, 0, 0.5, 1], "fillBy": {"col": "team", "map": {"Sea": "#0000ff"}}}]),
                  {"team": "Sea"})
    assert img.size == (100, 100)
    assert img.getpixel((25, 50)) == (255, 0, 0, 255) and img.getpixel((75, 50)) == (0, 0, 255, 255)
    img, _ = draw(tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "linear-gradient(#ff0000, #0000ff)"}]))
    top, bottom = img.getpixel((50, 2)), img.getpixel((50, 97))
    assert top[0] > 200 and top[2] < 55 and bottom[2] > 200 and bottom[0] < 55


def test_pictures_cover_and_fill():
    pic = Image.new("RGB", (200, 100), (255, 0, 0))
    pic.paste((0, 0, 255), (100, 0, 200, 100))                      # left half red, right half blue
    wired = D.Pictures(wired={"art": pic})
    cover, _ = draw(tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}]), {"art": "x"}, pictures=wired)
    assert cover.getpixel((10, 50))[0] > 200 and cover.getpixel((90, 50))[2] > 200     # the middle square of the picture
    fill, _ = draw(tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 0.5], "fit": "fill"}]), {"art": "x"}, pictures=wired)
    assert fill.getpixel((10, 25))[0] > 200 and fill.getpixel((90, 25))[2] > 200 and fill.getpixel((50, 75)) == (0, 0, 0, 255)


@pytest.mark.parametrize("mode", ["L", "P", "RGBA", "CMYK"])
def test_a_picture_of_any_colour_mode_is_drawn(mode):
    pic = Image.new("RGB", (40, 40), (200, 200, 200)).convert(mode)
    img, warnings = draw(tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}]), {"art": "x"},
                         pictures=D.Pictures(wired={"art": pic}))
    assert warnings == [] and img.getpixel((50, 50))[0] > 150


def test_what_is_missing_is_reported_and_the_card_is_still_made():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 0.4]},
                {"kind": "icons", "takes": "cost", "box": [0, 0.4, 1, 0.1]},
                {"kind": "textblock", "takes": "rules", "box": [0, 0.5, 1, 0.1], "font": "body", "max": 30, "min": 28}])
    img, warnings = draw(lay, {"art": "no-such-picture", "cost": "{ember}{nothing}", "rules": "word " * 60})
    assert img.size == (100, 100)
    assert sorted(w["kind"] for w in warnings) == ["icon", "picture", "text"]
    assert "nothing" in next(w["message"] for w in warnings if w["kind"] == "icon")
    assert "too long" in next(w["message"] for w in warnings if w["kind"] == "text")
    assert draw(lay, {})[1] == [{"field": "art", "kind": "picture", "message": 'no picture for "art"'}]


def test_show_if_turn_and_hide():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 0.5], "fill": "#ff0000", "showIf": "power"},
                {"kind": "shape", "box": [0, 0.5, 1, 0.5], "fill": "#00ff00", "hide": True}])
    assert draw(lay, {"power": ""})[0].getpixel((50, 25)) == (0, 0, 0, 255)
    assert draw(lay, {"power": "5"})[0].getpixel((50, 25)) == (255, 0, 0, 255)
    assert draw(lay, {"power": "5"})[0].getpixel((50, 75)) == (0, 0, 0, 255)
    turned = tiny([{"kind": "shape", "box": [0, 0, 1, 0.5], "rotate": 180,
                    "fill": "linear-gradient(#ff0000, #0000ff)"}])
    assert draw(turned)[0].getpixel((50, 2))[2] > 200            # the bottom of the gradient is now on top


def test_corners_and_dpi():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"}])
    assert draw(lay)[0].getpixel((0, 0))[3] == 255
    rounded = draw(lay, corners="round")[0]
    assert rounded.getpixel((0, 0))[3] == 0 and rounded.getpixel((50, 50))[3] == 255
    assert draw(lay, dpi=200)[0].size == (200, 200)


def test_boxes_off_the_card_and_odd_text_do_not_break_it():
    lay = tiny([{"kind": "shape", "box": [0.8, 0.8, 0.5, 0.5], "fill": "#ff0000"},
                {"kind": "shape", "box": [2, 2, 1, 1], "fill": "#ff0000"},
                {"kind": "text", "takes": "name", "box": [0, 0, 0, 0.2], "font": "body"},
                {"kind": "textblock", "takes": "rules", "box": [0, 0.2, 1, 0.5], "font": "body"}])
    img, _ = draw(lay, {"name": "No width", "rules": "An emoji \U0001F525, a brace { and {} and a star *"})
    assert img.getpixel((90, 90)) == (255, 0, 0, 255) and img.getpixel((50, 90)) == (0, 0, 0, 255)


def test_report_lines():
    cards = [{"name": "Drake"}, {"title": "The Tide"}]
    assert D.report_lines(cards, [[], [{"field": "art", "kind": "picture", "message": 'no picture for "art"'}]]) == [
        "\u2713 Drake", '\u26A0 The Tide: no picture for "art"']


def test_stat_bar_fill_is_the_value_between_0_and_100():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"},
                {"kind": "statbar", "takes": "power", "label": "P", "box": [0, 0, 1, 0.4], "font": "body", "color": "#ff0000"}])
    full, half, none = ([draw(lay, {"power": v})[0].getpixel((x, 20)) for x in (45, 75)] for v in ("250", 50, "strong"))
    red = (255, 0, 0, 255)
    assert full == [red, red] and half[0] == red and half[1] != red and red not in none
    no_number = [w for w in draw(lay, {"power": "strong"})[1] if w["message"].endswith("is not a number from 0 to 100")]
    assert [w["kind"] for w in no_number] == ["value"]
    assert draw(lay, {"power": "7,5"})[1] == [] and draw(lay, {"power": ""})[1] == []


def test_a_word_wider_than_its_box_is_reported():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 0.4, 1], "font": "body", "max": 60, "min": 60}])
    assert [w["message"] for w in draw(lay, {"rules": "Unbreakable"})[1]] == ['"rules" is too long for its box']
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 0.3], "font": "body"}])
    assert draw(lay, {"name": "Two\nlines"})[1] == []                       # one line: the break becomes a space
    lay["fields"][0]["box"] = [0, 0, 0.3, 0.2]
    assert "shrink a lot" in draw(lay, {"name": "A long name"})[1][0]["message"]


def test_italic_words_without_an_italic_file_are_reported_once():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "body"}])
    del lay["fonts"]["body"]["italic"]
    assert [w["kind"] for w in draw(lay, {"rules": "*one* two *three*"})[1]] == ["font"]


def test_bold_and_italic_words_take_the_italic_file_at_the_weight_of_bold():
    fonts = D.Fonts(layout("creature-duel"), [FONT_DIR])
    m = fonts.measure("body")
    assert m("both", "Swift strike", 40) > m("italic", "Swift strike", 40)
    assert m("both", "Swift strike", 40) != m("bold", "Swift strike", 40)
    assert "Italic" in fonts.run_font("body", "both", 40).path

    def width(kind, weight):
        return fonts.run_font("body", kind, 40, weight).getlength("Swift strike")

    assert width("both", 800) > width("both", 500) == width("both", None)           # never lighter than the field


def test_bold_and_italic_words_on_a_card():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "body", "color": "#ffffff"}])
    pictures = {text: draw(lay, {"rules": text}) for text in ("***Swift***", "*Swift*", "**Swift**")}
    assert [warnings for _, warnings in pictures.values()] == [[], [], []]
    assert len({img.tobytes() for img, _ in pictures.values()}) == 3
    words, _ = draw(lay, {"rules": "a **b *c* d** e"})                      # marks inside marked words
    assert words.tobytes() != draw(lay, {"rules": "a **b c d** e"})[0].tobytes()


def test_bold_and_italic_words_without_an_italic_file_are_reported_once():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "body"},
                {"kind": "list", "takes": "moves", "box": [0, 0, 1, 1], "font": "body"}])
    del lay["fonts"]["body"]["italic"]
    said = draw(lay, {"rules": "*Swift*"})[1]
    assert [w["kind"] for w in said] == ["font"]
    assert draw(lay, {"rules": "***Swift***"})[1] == said
    assert draw(lay, {"rules": "***Swift*** and *slow* and **now *or* never**"})[1] == said
    assert [w["kind"] for w in draw(lay, {"moves": "***Bite*** | Fire | 30"})[1]] == ["font"]


def test_bold_and_italic_words_take_the_bold_file_of_a_role_without_an_italic_one():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "body"}])
    lay["fonts"]["body"] = {"regular": "EBGaramond[wght].ttf", "bold": "BebasNeue-Regular.ttf"}
    m = D.Fonts(lay, [FONT_DIR]).measure("body")
    assert m("both", "Swift strike", 40) == m("bold", "Swift strike", 40) != m("italic", "Swift strike", 40)
    both, bold = draw(lay, {"rules": "***Swift***"}), draw(lay, {"rules": "**Swift**"})
    assert [w["kind"] for w in both[1]] == ["font"] and bold[1] == []
    assert both[0].tobytes() == bold[0].tobytes()


def test_an_italic_file_of_one_weight_is_drawn_as_it_is():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": "body"}])
    lay["fonts"]["body"]["italic"] = "BebasNeue-Regular.ttf"
    both, italic = draw(lay, {"rules": "***Swift***"}), draw(lay, {"rules": "*Swift*"})
    assert both[0].tobytes() == italic[0].tobytes() and italic[1] == []
    assert [w["message"] for w in both[1]] == [
        'the italic file of the font "body" has no weight to raise, so bold italic words are drawn italic']


def test_a_box_far_bigger_than_the_card_is_a_sentence():
    with pytest.raises(ValueError, match='field 1.*"box"'):             # stopped when the layout is read ...
        tiny([{"kind": "shape", "box": [0, 0, 750, 1050], "fill": "#ff0000"}])
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ff0000"}])
    lay["fields"][0]["box"] = [0, 0, 750, 1050]                         # ... and one that came another way when it is drawn
    with pytest.raises(ValueError, match="far bigger than the card"):
        draw(lay)


def test_a_picture_file_that_cannot_be_read_is_a_sentence(tmp_path):
    (tmp_path / "art").mkdir()
    (tmp_path / "art" / "broken.png").write_bytes(b"no picture")
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    with pytest.raises(ValueError, match="broken.png.*cannot be read"):
        draw(lay, {"art": "broken"}, pictures=D.Pictures(samples_dir=str(tmp_path)))
    assert draw(lay, {"art": "../art/broken"}, pictures=D.Pictures(samples_dir=str(tmp_path)))[1][0]["kind"] == "picture"


PLAYING_CARD = {"width_mm": 63.5, "height_mm": 88.9, "dpi": 300}        # 750 x 1050 pixels


def ink(picture, box=(0, 0, 1, 1)):
    """Where a part of a picture differs from the black background: (left, top, right, bottom), or None."""
    (w, h), (x, y, bw, bh) = picture.size, box
    return picture.convert("RGB").crop((round(x * w), round(y * h), round((x + bw) * w), round((y + bh) * h))).getbbox()


def too_long(warnings):
    return [w["kind"] for w in warnings if w["message"].endswith("is too long for its box")]


def test_a_line_in_a_narrow_box_is_drawn():
    box = [0.1, 0.1, 0.12, 0.2]
    img, warnings = draw(tiny([{"kind": "text", "takes": "name", "box": box, "color": "#ffffff"}], **PLAYING_CARD), {"name": "7"})
    assert ink(img, box) and warnings == []


@pytest.mark.parametrize("kind", ["text", "textblock", "list", "icons", "statbar"])
def test_a_text_without_room_is_reported(kind):
    for box in ([0.1, 0.1, 0, 0.2], [0.1, 0.1, 0.2, 0], [0.1, 0.1, 0.0001, 0.2]):
        lay = tiny([{"kind": kind, "takes": "name", "box": box}], **PLAYING_CARD)
        warnings = draw(lay, {"name": "7"})[1]
        assert len(warnings) == 1 and too_long(warnings) == ["text"], box
        assert draw(lay, {"name": " "})[1] == []


def test_list_columns():
    box = [0.1, 0.1, 0.8, 0.4]

    def row(cols):
        lay = tiny([{"kind": "list", "takes": "moves", "box": box, "color": "#ffffff", "cols": cols}], **PLAYING_CARD)
        return draw(lay, {"moves": "A | Fire | 30"})

    img, warnings = row([0.5, 0.3])                                     # the third column gets the rest
    assert warnings == [] and ink(img, [0.1 + 0.8 * 0.8, 0.1, 0.8 * 0.2, 0.4])
    assert row([0.5])[0].tobytes() == row([0.5, 0.25, 0.25])[0].tobytes()          # two columns share it
    _, warnings = row([0.3, 0, 0.7])                                    # no room for the middle cell
    assert len(warnings) == 1 and too_long(warnings) == ["text"]
    img, warnings = row([2, 1, 1])                                      # brought down to a sum of 1
    assert warnings == [] and ink(img, [0.1 + 0.8 * 0.75, 0.1, 0.8 * 0.25, 0.4])
    assert img.tobytes() == row([0.5, 0.25, 0.25])[0].tobytes()
    assert row([])[0].tobytes() == row([1 / 3, 1 / 3, 1 / 3])[0].tobytes()           # an empty list: three equal columns
    assert row([0.5, 0.25, 0.25, 1])[0].tobytes() == row([0.5, 0.25, 0.25])[0].tobytes()    # the first three count


def test_a_line_width_of_0_draws_no_line():
    white = D.Pictures(wired={"art": Image.new("RGB", (40, 40), (255, 255, 255))})
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"},
                {"kind": "picture", "takes": "art", "box": [0.1, 0.1, 0.3, 0.3], "line": "#000000", "lineW": 0},
                {"kind": "shape", "box": [0.5, 0.5, 0.3, 0.3], "fill": "#ffffff", "border": "#000000", "borderW": 0}])
    assert draw(lay, {"art": "x"}, pictures=white)[0].getcolors() == [(100 * 100, (255, 255, 255, 255))]
    for field, key in ((lay["fields"][1], "lineW"), (lay["fields"][2], "borderW")):
        field[key] = None                                               # without a width there is the default line
        assert len(draw(lay, {"art": "x"}, pictures=white)[0].getcolors()) > 1
        field[key] = 0


def test_a_small_max_is_kept(monkeypatch):
    seen, real = [], C.fit_block

    def fit_block(paragraphs, width, height, max_px, min_px, step, measure):
        seen.append((max_px, min_px))
        return real(paragraphs, width, height, max_px, min_px, step, measure)

    monkeypatch.setattr(D.core, "fit_block", fit_block)
    for limits in ({"max": 10}, {}, {"max": 20, "min": 18}):
        draw(tiny([{"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], **limits}], dpi=300), {"rules": "Short."})
    assert seen == [(10, 10), (30, 14), (20, 18)]


def test_bold_words_are_never_lighter_than_their_field():
    fonts = D.Fonts(layout("creature-duel"), [FONT_DIR])

    def width(kind, weight):
        return fonts.run_font("title", kind, 40, weight).getlength("Cinderwing")

    assert width("bold", 800) == width("text", 800) > width("bold", 500) == width("bold", None)


def test_font_files_are_looked_up_per_card_not_per_measurement(monkeypatch):
    lay = layout("party-quiz")
    seen, real_list, real_open = [], os.scandir, open
    monkeypatch.setattr(os, "scandir", lambda folder: (seen.append(str(folder)), real_list(folder))[1])
    monkeypatch.setattr("builtins.open", lambda file, *a, **k: (seen.append(str(file)), real_open(file, *a, **k))[1])

    def lookups(words):
        seen.clear()
        draw(lay, {"category": "NATURE", "id": "014", "question": "word " * words, "answer": "x"})
        return len([p for p in seen if p.lower().endswith((".ttf", ".otf")) or p == FONT_DIR])

    assert lookups(60) == lookups(5) > 0      # as built, 60 words asked the disk thousands of times more often


def test_a_cost_written_without_braces_is_reported():
    lay = tiny([{"kind": "icons", "takes": "cost", "box": [0, 0, 1, 0.2]}])
    for cost in ("3", "3 ember", "{3} ember"):                          # what is not in braces draws nothing
        warnings = draw(lay, {"cost": cost})[1]
        assert [w["kind"] for w in warnings] == ["icon"] and "braces" in warnings[0]["message"], cost
    assert "ember" in draw(lay, {"cost": "{3} ember"})[1][0]["message"]
    for cost in ("{3}{ember}", " {3} {ember} ", ""):
        assert draw(lay, {"cost": cost})[1] == [], cost
    assert '"3 4"' in draw(lay, {"cost": "3{ember}4"})[1][0]["message"]      # the loose parts, as they stand apart


def test_empty_braces_in_a_cost_are_no_mistake():
    # a layout may put the braces around a column: "{[cost]}{[element]}" with the plain values 3 and ember
    lay = tiny([{"kind": "icons", "takes": "{[cost]}{[element]}", "box": [0, 0, 1, 0.2]}])
    for card in ({"cost": "3", "element": "ember"}, {"cost": "3", "element": ""}, {"cost": "", "element": ""}):
        assert draw(lay, card)[1] == [], card


def test_a_text_block_that_holds_only_spaces_is_empty():
    lay = tiny([{"kind": "textblock", "takes": "rules", "box": [0.1, 0.1, 0.03, 0.2]}], **PLAYING_CARD)   # no room inside
    assert draw(lay, {"rules": "\u00a0"})[1] == [] and draw(lay, {"rules": " \t\n "})[1] == []
    assert too_long(draw(lay, {"rules": "x"})[1]) == ["text"]


CUT = "is longer than 4000 characters - the rest is left out"


@pytest.mark.parametrize("kind", ["textblock", "text", "list", "icons", "statbar"])
def test_a_text_of_more_than_4000_characters_is_cut_with_a_warning(kind):
    lay = tiny([{"kind": kind, "takes": "rules", "box": [0, 0, 1, 1]}])
    words = ("word " * 800)[:3999]
    long, warnings = draw(lay, {"rules": words + "zQ"})
    cut = [w for w in warnings if w["message"].endswith(CUT)]
    assert [(w["kind"], w["field"]) for w in cut] == [("text", "rules")] and '"rules"' in cut[0]["message"]
    short, warnings = draw(lay, {"rules": words + "z"})
    assert not [w for w in warnings if w["message"].endswith(CUT)]
    assert long.tobytes() == short.tobytes()                            # drawn from the first 4000


def test_the_first_cell_of_a_list_does_not_walk_down_from_a_large_size(monkeypatch):
    sizes, real = set(), C.line_width

    def line_width(units, px, measure):
        sizes.add(px)
        return real(units, px, measure)

    monkeypatch.setattr(D.core, "line_width", line_width)
    lay = tiny([{"kind": "list", "takes": "moves", "box": [0, 0, 0.5, 4]}], **PLAYING_CARD)    # starts at 630 px
    warnings = draw(lay, {"moves": "some words **here** that are long enough {ember} | a | b"})[1]
    assert len(sizes) < 150 and any("shrink a lot" in w["message"] for w in warnings)


def test_a_fourth_cell_in_a_list_row_is_reported():
    lay = tiny([{"kind": "list", "takes": "moves", "box": [0.1, 0.1, 0.8, 0.4]}], **PLAYING_CARD)
    warnings = draw(lay, {"moves": "A | Fire | 30 | extra"})[1]
    assert [w["kind"] for w in warnings] == ["value"] and warnings[0]["message"].endswith("has a row with more than three cells")
    assert draw(lay, {"moves": "A | Fire | 30 |"})[1] == []                 # an empty fourth cell is no mistake


def outside(warnings):
    return [w["kind"] for w in warnings if w["message"].endswith("lies outside the card")]


def test_words_outside_the_card_are_reported():
    for box in ([1.2, 0.1, 0.3, 0.1], [-0.5, 0.1, 0.3, 0.1], [0.1, -0.5, 0.3, 0.1], [0.1, 1.2, 0.3, 0.1]):
        off = tiny([{"kind": "text", "takes": "name", "box": box}], **PLAYING_CARD)
        warnings = draw(off, {"name": "7"})[1]
        assert len(warnings) == 1 and outside(warnings) == ["layout"], box
        assert draw(off, {"name": ""})[1] == []
    partly = tiny([{"kind": "text", "takes": "name", "box": [0.9, 0.1, 0.3, 0.1]}], **PLAYING_CARD)
    assert draw(partly, {"name": "7"})[1] == []                             # the part on the card is drawn
    turned = tiny([{"kind": "text", "takes": "name", "box": [4, 4, 0.3, 0.1], "rotate": 180}], **PLAYING_CARD)
    assert outside(draw(turned, {"name": "7"})[1]) == ["layout"]              # a turned field far away as well
    # a narrow box beside the card that reaches onto it once it is turned: 15 x 630 pixels become 630 x 15
    reaches = tiny([{"kind": "text", "takes": "name", "box": [1.01, 0.2, 0.02, 0.6], "rotate": 90}], **PLAYING_CARD)
    assert outside(draw(reaches, {"name": "7"})[1]) == []


def test_an_empty_pattern_says_nothing():
    # the pattern's own characters are no words: "{[cost]}" and "[a] | [b]" with empty columns have nothing to lose
    for field in ({"kind": "icons", "takes": "{[cost]}"}, {"kind": "list", "takes": "[a] | [b]"},
                  {"kind": "text", "takes": "[a] / [b]"}):
        for box in ([1.2, 0.1, 0.3, 0.1], [0.1, 0.1, 0, 0.2]):
            lay = tiny([{**field, "box": box}], **PLAYING_CARD)
            assert draw(lay, {"cost": "", "a": " ", "b": ""})[1] == [], (field, box)
    lay = tiny([{"kind": "text", "takes": "[a] / [b]", "box": [0.1, 0.1, 0, 0.2]}], **PLAYING_CARD)
    assert too_long(draw(lay, {"a": "1"})[1]) == ["text"]                   # one column with a value is enough


def test_braces_around_braces_are_no_mistake():
    lay = tiny([{"kind": "icons", "takes": "{[cost]}", "box": [0, 0, 1, 0.2]}])
    assert draw(lay, {"cost": "{3}{ember}"})[1] == []                       # "{{3}{ember}}": both icons are drawn
    assert draw(lay, {"cost": "3"})[1] == []


def test_a_centred_line_has_no_space_beside_it(monkeypatch):
    seen, real = [], C.fit_line

    def fit_line(text, width, start_px, measure):
        seen.append(width)
        return real(text, width, start_px, measure)

    monkeypatch.setattr(D.core, "fit_line", fit_line)
    for align in ("center", "left"):
        field = {"kind": "text", "takes": "name", "box": [0.1, 0.1, 0.4, 0.1], "align": align}
        draw(tiny([field], **PLAYING_CARD), {"name": "7"})
    # the box is 300 x 105 pixels; beside a line that is not centred: 22 % of the height, at most 12 % of the width
    assert seen == pytest.approx([300, 300 - 2 * 0.22 * 105])


# ---------- cards with bleed ----------
def test_a_card_with_bleed_holds_the_cut_size_card_in_its_middle():
    for fields in ([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "linear-gradient(90deg, #ff0000, #0000ff)"},
                    {"kind": "text", "takes": "name", "box": [0, 0, 1, 0.3], "color": "#ffffff"}],
                   [{"kind": "shape", "box": [0, 0, 1, 0.5], "fill": "#ff0000", "rotate": 180},
                    {"kind": "shape", "box": [0.25, 0.25, 0.5, 0.5], "fill": "#0000ff"}]):
        lay = tiny(fields, bleed_mm=2.54)
        cut, cut_warnings = draw(lay, {"name": "Edge"})
        bled, warnings = draw(lay, {"name": "Edge"}, edge="bleed")
        assert bled.size == (120, 120) and warnings == cut_warnings
        assert bled.crop((10, 10, 110, 110)).tobytes() == cut.tobytes()


def test_the_bleed_is_the_cards_own_edge_mirrored():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "linear-gradient(135deg, #ff0000, #00ff00 50%, #0000ff)"}], bleed_mm=2.54)
    bled = draw(lay, edge="bleed")[0]
    for d in range(10):                                    # d pixels outside the cut line is d pixels inside it
        for at in (10, 37, 60, 109):
            assert bled.getpixel((9 - d, at)) == bled.getpixel((10 + d, at))          # left
            assert bled.getpixel((110 + d, at)) == bled.getpixel((109 - d, at))       # right
            assert bled.getpixel((at, 9 - d)) == bled.getpixel((at, 10 + d))          # top
            assert bled.getpixel((at, 110 + d)) == bled.getpixel((at, 109 - d))       # bottom
    assert bled.getpixel((0, 0)) == bled.getpixel((19, 19)) and bled.getpixel((119, 0)) == bled.getpixel((100, 19))   # corners, both ways


def test_a_bleed_wider_than_the_card_and_no_bleed():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 0.5], "fill": "#ff0000"}], bleed_mm=38.1)       # 150 px around a card of 100
    bled = draw(lay, edge="bleed")[0]
    assert bled.size == (400, 400) and bled.crop((150, 150, 250, 250)).tobytes() == draw(lay)[0].tobytes()
    assert [bled.getpixel((200, y))[0] for y in (260, 320, 399)] == [0, 255, 255]                  # 10, 70 and 149 px below the cut line
    assert draw(tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"}], bleed_mm=0), edge="bleed")[0].size == (100, 100)
    for bleed_mm in (3, 0):
        with pytest.raises(ValueError, match="bleed"):
            draw(tiny([], bleed_mm=bleed_mm), edge="bleed", corners="round")


def test_words_in_the_bleed_are_reported():
    lay = tiny([{"kind": "shape", "box": [0, 0, 1, 1], "fill": "#ffffff"},
                {"kind": "text", "takes": "name", "box": [0.1, -0.09, 0.8, 0.08], "font": "body"}], bleed_mm=2.54)
    want = [{"field": "name", "kind": "layout", "message": '"name" lies outside the card'}]
    assert draw(lay, {"name": "Drake"})[1] == want and draw(lay, {"name": "Drake"}, edge="bleed")[1] == want


@pytest.mark.parametrize("name", [*DECKS, "gradient"])
def test_the_sample_cards_with_bleed_are_those_of_cut_size_with_a_strip_around(name):
    lay = layout("monster-battle" if name == "gradient" else name)
    if name == "gradient":
        lay["background"] = "linear-gradient(30deg, #ff0000, #0000ff80 40%, #00ff00)"
        lay["fields"] = [{"kind": "shape", "box": [0.2, 0.3, 0.41, 0.07], "rotate": turn, "fill": "#00aa0077", "border": "#ffffff"}
                         for turn in (90, 30)]
    deck = C.read_deck(Path(D.CARDS_DIR, "decks", f"{DECKS.get(name, 'wild-drakes')}.json").read_text(encoding="utf-8"))
    for dpi in (150, 203):
        px = C.bleed_px(lay, dpi)
        for card in deck["cards"]:
            cut, cut_warnings = draw(lay, card, dpi=dpi)
            whole, warnings = draw(lay, card, dpi=dpi, edge="bleed")
            assert whole.size == C.card_px(lay, dpi, bleed=True) and warnings == cut_warnings
            assert whole.crop((px, px, px + cut.width, px + cut.height)).tobytes() == cut.tobytes()


def test_a_report_line_can_have_the_card_s_own_number():
    assert D.report_lines([{}, {"name": "Drake"}], [[], []], places=[6, 1]) == ["\u2713 card 7", "\u2713 Drake"]


def _part(subfolder, *names):
    return {"folder": "x", "subfolder": subfolder, "files": [{"name": name, "size": 1, "modified": 1} for name in names]}


def test_a_cards_picture_comes_from_the_decks_folder(tmp_path):
    art = tmp_path / "itl_cards" / "d" / "art"
    art.mkdir(parents=True)
    Image.new("RGB", (40, 40), (0, 255, 0)).save(art / "Green One.png")
    deck = {"pictures": {"art": {"folder": "art", "subfolder": "itl_cards/d/art", "files": [{"name": "Green One.png", "size": 1, "modified": 1}]}}}
    pictures = D.Pictures(folders=D.folders_of(deck, str(tmp_path)), samples_dir=SAMPLES)
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    assert draw(lay, {"art": "green one"}, pictures=pictures)[0].getpixel((50, 50)) == (0, 255, 0, 255)
    img, warnings = draw(lay, {"art": "cinderwing-drake"}, pictures=pictures)          # not in the folder: the sample is used
    assert warnings == []
    img, warnings = draw(lay, {"art": "nowhere"}, pictures=pictures)
    assert warnings[0]["message"] == '"nowhere" is not in the art folder'
    wired = D.Pictures(wired={"art": Image.new("RGB", (4, 4), (255, 0, 0))}, folders=D.folders_of(deck, str(tmp_path)))
    assert draw(lay, {"art": "green one"}, pictures=wired)[0].getpixel((50, 50)) == (255, 0, 0, 255)   # a wire wins


def test_a_deck_that_points_outside_input_is_refused(tmp_path):
    for part in (_part("../.."), _part("itl_image_batch"), _part("itl_cards/d/art", "../a.png"), _part("itl_cards/d/art", "a.png", "b/c.png")):
        with pytest.raises(ValueError, match="input folder"):
            D.folders_of({"pictures": {"art": part}}, str(tmp_path))
    assert D.folders_of({"pictures": {}}, str(tmp_path)) == D.folders_of({}, str(tmp_path)) == {}


FULL = {"kind": "picture", "box": [0, 0, 1, 1]}


def test_a_picture_whose_copy_is_gone_leaves_its_box_empty(tmp_path):
    parts = {"art": _part("itl_cards/d/art", "gone.png", "cinderwing-drake.png"), "frame": _part("itl_cards/d/frame", "gone.png"),
             "icons": _part("itl_cards/d/icons", "ember.png")}
    pictures = D.Pictures(folders=D.folders_of({"pictures": parts}, str(tmp_path)), samples_dir=SAMPLES)
    img, warnings = draw(tiny([{**FULL, "takes": "art"}]), {"art": "gone"}, pictures=pictures)
    assert img.getpixel((50, 50)) == (0, 0, 0, 255)
    assert warnings == [{"field": "art", "kind": "picture", "message": 'the copy of "gone" is missing in ComfyUI\'s input folder'}]
    # A sample of the same name does not take its place: the card would be made with another picture than the deck shows.
    for column, name in (("art", "cinderwing-drake"), ("frame", "gone")):
        img, warnings = draw(tiny([{**FULL, "takes": column}]), {column: name}, pictures=pictures)
        assert img.getpixel((50, 50)) == (0, 0, 0, 255)
        assert [w["message"] for w in warnings] == [f'the copy of "{name}" is missing in ComfyUI\'s input folder']
    img, warnings = draw(tiny([{"kind": "icons", "takes": "cost", "box": [0, 0, 1, 1]}]), {"cost": "{ember}{ember}{2}"}, pictures=pictures)
    assert warnings == [{"field": "cost", "kind": "icon", "message": 'the copy of "ember" is missing in ComfyUI\'s input folder'}]


def test_a_file_that_is_no_picture_leaves_its_box_empty(tmp_path):
    parts = {}
    for column in ("art", "frame", "icons"):
        folder = tmp_path / "itl_cards" / "d" / column
        folder.mkdir(parents=True)
        (folder / "text.png").write_bytes(b"no picture")
        (folder / "empty.png").write_bytes(b"")
        Image.effect_noise((40, 40), 50).save(folder / "whole.png")
        (folder / "half.png").write_bytes((folder / "whole.png").read_bytes()[:400])
        parts[column] = _part(f"itl_cards/d/{column}", "text.png", "empty.png", "half.png", "whole.png")
    pictures = D.Pictures(folders=D.folders_of({"pictures": parts}, str(tmp_path)), samples_dir=SAMPLES)
    for column, folder in (("art", "art"), ("frame", "frames")):
        for name in ("text", "empty", "half"):
            img, warnings = draw(tiny([{**FULL, "takes": column}]), {column: name}, pictures=pictures)
            assert img.getpixel((50, 50)) == (0, 0, 0, 255)
            assert [(w["kind"], w["message"]) for w in warnings] == [("picture", f'"{name}" in the {folder} folder cannot be read as a picture')]
        assert draw(tiny([{**FULL, "takes": column}]), {column: "whole"}, pictures=pictures)[1] == []
    lay = tiny([{"kind": "icons", "takes": "cost", "box": [0, 0, 1, 0.5]}, {"kind": "textblock", "takes": "rules", "box": [0, 0.5, 1, 0.5]}])
    for _ in range(2):                                      # the second card says it too
        warnings = draw(lay, {"cost": "{text}{whole}", "rules": "Pay {text}."}, pictures=pictures)[1]
        assert [(w["field"], w["message"]) for w in warnings if w["kind"] == "icon"] == [
            (field, '"text" in the icons folder cannot be read as a picture') for field in ("cost", "rules")]


def test_icons_come_from_the_decks_folder_then_from_the_samples(tmp_path):
    folder = tmp_path / "itl_cards" / "d" / "icons"
    folder.mkdir(parents=True)
    Image.new("RGB", (40, 40), (0, 255, 0)).save(folder / "Ember.png")
    pictures = D.Pictures(folders=D.folders_of({"pictures": {"icons": _part("itl_cards/d/icons", "Ember.png")}}, str(tmp_path)), samples_dir=SAMPLES)
    lay = tiny([{"kind": "icons", "takes": "cost", "box": [0, 0, 1, 1]}])
    img, warnings = draw(lay, {"cost": "{ember}"}, pictures=pictures)
    assert img.getpixel((40, 50)) == (0, 255, 0, 255) and warnings == []
    assert draw(lay, {"cost": "{tide}"}, pictures=pictures)[1] == []
    assert [w["message"] for w in draw(lay, {"cost": "{nothing}"}, pictures=pictures)[1]] == ['no icon named "nothing"']


def test_a_picture_too_large_to_open_does_not_stop_the_run(tmp_path, monkeypatch):
    folder = tmp_path / "itl_cards" / "d" / "art"
    folder.mkdir(parents=True)
    Image.new("RGB", (40, 40)).save(folder / "big.png")
    pictures = D.Pictures(folders=D.folders_of({"pictures": {"art": _part("itl_cards/d/art", "big.png")}}, str(tmp_path)))
    lay = tiny([{**FULL, "takes": "art"}])
    fonts = D.Fonts(lay, [FONT_DIR])                        # they are tried with a few letters, larger than the limit of this test
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 100)
    warnings = draw(lay, {"art": "big"}, pictures=pictures, fonts=fonts)[1]
    assert [w["message"] for w in warnings] == ['"big" in the art folder cannot be read as a picture']

    def broken(image):                                      # what Pillow does with some broken EXIF data
        raise struct.error("required argument is not an integer")
    monkeypatch.undo()
    monkeypatch.setattr(D.ImageOps, "exif_transpose", broken)
    warnings = draw(tiny([{**FULL, "takes": "art"}]), {"art": "big"}, pictures=pictures)[1]
    assert [w["message"] for w in warnings] == ['"big" in the art folder cannot be read as a picture']


def test_no_kind_of_damaged_file_stops_the_run(tmp_path, monkeypatch):
    parts = {}
    for column in ("art", "icons"):
        folder = tmp_path / "itl_cards" / "d" / column
        folder.mkdir(parents=True)
        Image.new("RGB", (40, 40)).save(folder / "bad.png")
        parts[column] = _part(f"itl_cards/d/{column}", "bad.png")
    whole = Image.open

    def damaged(path, *args, **kw):                         # what Pillow raises for some damaged AVIF files, and what no one foresees
        if str(path).endswith("bad.png"):
            raise error
        return whole(path, *args, **kw)
    monkeypatch.setattr(Image, "open", damaged)
    lay = tiny([{**FULL, "takes": "art", "box": [0, 0, 1, 0.5]}, {"kind": "icons", "takes": "cost", "box": [0, 0.5, 1, 0.5]}])
    for error in (RuntimeError("Failed to decode image: Truncated data"), KeyError("x"), ZeroDivisionError(), MemoryError()):
        pictures = D.Pictures(folders=D.folders_of({"pictures": parts}, str(tmp_path)), samples_dir=SAMPLES)
        img, warnings = draw(lay, {"art": "bad", "cost": "{bad}{ember}"}, pictures=pictures)
        assert img.size == (100, 100) and [(w["field"], w["message"]) for w in warnings] == [
            ("art", '"bad" in the art folder cannot be read as a picture'), ("cost", '"bad" in the icons folder cannot be read as a picture')]
    # A sample of the pack is no user's file: what is wrong with it is not kept quiet.
    (tmp_path / "samples" / "art").mkdir(parents=True)
    (tmp_path / "samples" / "art" / "bad.png").write_bytes(b"")
    with pytest.raises(MemoryError):
        draw(lay, {"art": "bad"}, pictures=D.Pictures(samples_dir=str(tmp_path / "samples")))


# ---------- the placing of a picture ----------
def halves():
    pic = Image.new("RGB", (200, 100), (255, 0, 0))
    pic.paste((0, 0, 255), (100, 0, 200, 100))                      # left half red, right half blue
    return D.Pictures(wired={"art": pic})


def test_a_card_places_its_picture():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    left = draw(lay, {"art": "x", "art_place": "0 50 100"}, pictures=halves())[0]
    assert left.getpixel((5, 50))[0] > 200 and left.getpixel((95, 50))[0] > 200          # the left square: all red
    right = draw(lay, {"art": "x", "art_place": "100 50 100"}, pictures=halves())[0]
    assert right.getpixel((5, 50))[2] > 200 and right.getpixel((95, 50))[2] > 200
    zoomed = draw(lay, {"art": "x", "art_place": "0 0 200"}, pictures=halves())[0]
    assert zoomed.getpixel((95, 95))[0] > 200                                           # the top left quarter of the left square


def test_a_picture_is_placed_in_a_box_that_is_not_square():
    red, green, blue, yellow = (255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0)
    pic = Image.new("RGB", (400, 400), red)                 # red and green above, blue and yellow below
    for colour, place in ((green, (200, 0, 400, 200)), (blue, (0, 200, 200, 400)), (yellow, (200, 200, 400, 400))):
        pic.paste(colour, place)
    for box, (w, h) in (([0, 0, 1, 0.5], (100, 50)), ([0, 0, 0.5, 1], (50, 100))):
        lay, wide = tiny([{"kind": "picture", "takes": "art", "box": box}]), w > h
        for place, corners in {
            "0 0 100": (red, green, red, green) if wide else (red, red, blue, blue),           # above, or on the left
            "100 100 100": (blue, yellow, blue, yellow) if wide else (green, green, yellow, yellow),
            "50 50 100": (red, green, blue, yellow),
            "100 0 200": (green, green, green, green), "0 100 200": (blue, blue, blue, blue),
        }.items():
            img = draw(lay, {"art": "x", "art_place": place}, pictures=D.Pictures(wired={"art": pic}))[0]
            assert [img.getpixel(at)[:3] for at in ((3, 3), (w - 4, 3), (3, h - 4), (w - 4, h - 4))] == list(corners), (box, place)


def test_the_field_gives_the_placing_cards_start_with_and_fill_ignores_it():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1], "place": "100 50 100"}])
    assert draw(lay, {"art": "x"}, pictures=halves())[0].getpixel((5, 50))[2] > 200
    assert draw(lay, {"art": "x", "art_place": "0 50 100"}, pictures=halves())[0].getpixel((5, 50))[0] > 200
    fill = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1], "fit": "fill", "place": "100 50 300"}])
    img = draw(fill, {"art": "x", "art_place": "100 50 300"}, pictures=halves())[0]
    assert img.getpixel((5, 50))[0] > 200 and img.getpixel((95, 50))[2] > 200


def test_a_placing_that_cannot_be_read_is_reported():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    _, warnings = draw(lay, {"art": "x", "art_place": "left top"}, pictures=halves())
    assert [(w["kind"], w["message"]) for w in warnings] == [
        ("place", 'the placing in "art_place" cannot be read; the layout\'s placing is used')]
    fill = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1], "fit": "fill"}])
    for lay, card in ((fill, {"art": "x", "art_place": "left top"}), (lay, {"art": "x", "art_place": ""}), (lay, {"art": "x", "art_place": "50,35"})):
        assert draw(lay, card, pictures=halves())[1] == []


def test_a_column_that_the_layout_reads_is_not_taken_for_a_placing():
    art = {"kind": "picture", "takes": "art", "box": [0, 0, 1, 1], "place": "100 50 100"}
    lay = tiny([art, {"kind": "text", "takes": "name", "showIf": "art_place", "box": [0, 0, 1, 0.1]}])
    for value in ("0 50 100", "yes"):
        img, warnings = draw(lay, {"art": "x", "art_place": value}, pictures=halves())
        assert img.getpixel((5, 50))[2] > 200 and warnings == []        # where the layout has it: all blue


def test_without_a_placing_a_picture_is_cut_where_it_always_was():
    grey = Image.linear_gradient("L").resize((90, 230))
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 1]}])
    wanted = grey.convert("RGBA").resize((100, 100), Image.LANCZOS, box=(0, 140 * 0.45, 90, 140 * 0.45 + 90))
    img = draw(lay, {"art": "x"}, pictures=D.Pictures(wired={"art": grey}))[0]
    assert img.tobytes() == wanted.tobytes()
    assert draw(lay, {"art": "x", "art_place": "50 45 100"}, pictures=D.Pictures(wired={"art": grey}))[0].tobytes() == wanted.tobytes()


def test_a_picture_of_one_pixel_can_be_zoomed_into_a_corner():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 1, 0.3]}])
    for size in ((1, 1), (1, 500), (500, 1), (333, 77)):
        for place in ("0 0 300", "100 100 300", "33 67 173"):
            img, warnings = draw(lay, {"art": "x", "art_place": place}, pictures=D.Pictures(wired={"art": Image.new("RGB", size, "#ff0000")}))
            assert warnings == [] and img.getpixel((0, 0)) == img.getpixel((99, 29)) == (255, 0, 0, 255)            # no empty strip


def test_two_fields_and_a_turned_one_use_the_cards_placing():
    lay = tiny([{"kind": "picture", "takes": "art", "box": [0, 0, 0.5, 0.5]},
                {"kind": "picture", "takes": "art", "box": [0.5, 0.5, 0.5, 0.5], "rotate": 90, "place": "0 0 100"}])
    img = draw(lay, {"art": "x", "art_place": "100 50 100"}, pictures=halves())[0]
    assert img.getpixel((3, 25))[2] > 200 and img.getpixel((75, 53))[2] > 200 and img.getpixel((75, 96))[2] > 200


def test_the_flat_sketch():
    lay = layout("creature-duel")
    img = D.render_sketch(lay)
    assert img.size == (1120, 1568) and img.mode == "RGB"

    def at(box, dx=0.5, dy=0.5):
        return img.getpixel((round((box[0] + box[2] * dx) * 1120), round((box[1] + box[3] * dy) * 1568)))

    panels = {p["name"]: p for p in F.frame_panels(lay)}
    assert at(panels["art"]["box"]) == (0, 0, 0)                      # the window
    assert at(panels["rules"]["box"]) == (232, 224, 204)              # a plate
    assert at(panels["cost"]["box"]) == (232, 224, 204)               # a badge, inside its line
    assert img.getpixel((10, 10)) == (128, 128, 128)                  # the ground
    assert {colour for _, colour in img.getcolors()} == {(0, 0, 0), (232, 224, 204), (128, 128, 128), (32, 32, 32)}        # flat, and no text
    lay["fields"] = [f for f in lay["fields"] if f["kind"] == "shape"]
    assert [colour for _, colour in D.render_sketch(lay).getcolors()] == [(128, 128, 128)]


@pytest.mark.parametrize("size, px", [((63.5, 88.9), (1120, 1568)), ((88.9, 63.5), (1568, 1120)), ((70, 70), (1568, 1568)), ((300, 20), (1568, 96))])
def test_a_badge_has_its_line_inside_its_box(size, px):
    lay = C.read_layout({"format": "itl-card-layout", "size": {"width_mm": size[0], "height_mm": size[1]},
                         "fields": [{"kind": "icons", "box": [0.25, 0.25, 0.5, 0.5]}]})
    img = D.render_sketch(lay)
    (w, h), line, inside, ground = px, (32, 32, 32), (232, 224, 204), (128, 128, 128)
    assert img.size == px
    row = [img.getpixel((w // 4 + dx, h // 2)) for dx in (-1, 0, 3, 4)]
    column = [img.getpixel((w // 2, h * 3 // 4 + dy)) for dy in (-5, -4, -1, 0)]
    assert row == [ground, line, line, inside] and column == [inside, line, line, ground]


@pytest.mark.parametrize("px, line", [(8, 4), (7, 3), (3, 1), (2, 1), (1, 0)])
def test_the_line_of_a_thin_badge_stays_in_its_box(px, line):
    # Pillow paints a line of 4 px beside a rectangle that is thinner
    lay = C.read_layout({"format": "itl-card-layout", "size": {"width_mm": 70, "height_mm": 70},
                         "fields": [{"kind": "icons", "box": [0.25, 0.25, 0.5, px / 1568]}]})
    img = D.render_sketch(lay)
    ground = img.copy()
    ground.paste((128, 128, 128), (392, 392, 392 + 784, 392 + px))
    assert ground.getcolors() == [(1568 * 1568, (128, 128, 128))]     # nothing outside the box
    column = [img.getpixel((784, 392 + dy)) for dy in range(px)]
    assert column == [(32, 32, 32)] * line + [(232, 224, 204)] * (px - 2 * line) + [(32, 32, 32)] * line


def test_a_sketch_of_odd_boxes():
    lay = layout("creature-duel")
    lay["fields"] = [{"kind": "text", "box": [-0.5, -0.5, 1, 1]}, {"kind": "icons", "box": [0.8, 0.8, 0.002, 0.002]},
                     {"kind": "text", "box": [0.7, 0.1, 0.0001, 0.5]}, {"kind": "text", "hide": True, "box": [0, 0.9, 1, 0.1]}]
    img = D.render_sketch(lay)
    assert img.getpixel((0, 0)) == img.getpixel((559, 783)) == (232, 224, 204)
    assert img.getpixel((560, 784)) == img.getpixel((784, 400)) == img.getpixel((500, 1500)) == (128, 128, 128)
    assert img.getpixel((897, 1255)) == (32, 32, 32)                  # 2 px wide: only its line has room


# ---------- characters a font does not have ----------
HEART = 'the font "body" has no "\u2665", so the card shows a box or a gap in its place'
WINGDINGS = Path("C:/Windows/Fonts/wingding.ttf")
needs_wingdings = pytest.mark.skipif(not WINGDINGS.is_file(), reason="this font comes with Windows")


def rules_block(font="body", **more):
    return {"kind": "textblock", "takes": "rules", "box": [0, 0, 1, 1], "font": font, "color": "#ffffff", **more}


def messages(found):
    return [w["message"] for w in found[1]]


@pytest.mark.parametrize("name", C.PACK_FONTS)
def test_what_the_reading_says_is_what_pillow_draws(name):
    path = os.path.join(FONT_DIR, name)
    chars, font = C.font_chars(Path(path).read_bytes()), D.ImageFont.truetype(path, 24)

    def look(char):
        mask = font.getmask(char)
        return mask.size, bytes(mask), font.getlength(char)

    not_there = look(chr(0x10FFFD))
    codes = sorted({code for first, last in chars for code in (first, last, (first + last) // 2)})
    codes += [code for first, last in chars for code in range(first, last + 1) if code not in codes][:max(0, 150 - len(codes))]
    others = "\u2665\u2605\u2713\u6f22\ufe0f\U0001f525\t"
    seen = 0
    for char in [chr(code) for code in random.Random(14).sample(codes, 150)] + list(others):
        drawn = look(char)
        if not any(drawn[1]) and not any(not_there[1]):
            continue                                                    # two empty masks cannot be told apart
        assert (drawn != not_there) == (C.chars_lacking(char, chars) == []), (name, hex(ord(char)))
        seen += 1
    assert seen > 100


def test_a_character_the_font_lacks_is_said_once_and_the_card_is_made():
    img, warnings = draw(tiny([rules_block()]), {"rules": "A heart \u2665 and \u2665 again, **bold \u2665**."})
    assert warnings == [{"field": "rules", "kind": "font", "message": HEART}]
    assert len(img.getcolors(10000)) > 1


def test_italic_words_name_the_italic_file(tmp_path):
    own_font(tmp_path, "Slanted.ttf", of="Cinzel[wght].ttf")
    lay = tiny([rules_block("mine")])
    lay["fonts"]["mine"] = {"regular": "Inter[opsz,wght].ttf", "italic": "Slanted.ttf"}
    dirs = [FONT_DIR, str(tmp_path)]
    said = ['the italic file of the font "mine" has no "\u1e9e", so the card shows a box or a gap in its place']
    assert messages(draw(lay, {"rules": "\u1e9e plain and *\u1e9e slanted*"}, font_dirs=dirs)) == said
    assert messages(draw(lay, {"rules": "\u1e9e plain and ***\u1e9e both***"}, font_dirs=dirs)) == said
    assert messages(draw(lay, {"rules": "\u1e9e plain and *slanted*"}, font_dirs=dirs)) == []


def test_a_bold_file_is_named_and_a_heavy_field_too(tmp_path):
    own_font(tmp_path, "Heavy.ttf", of="Cinzel[wght].ttf")
    said = ['the bold file of the font "mine" has no "\u0416", so the card shows a box or a gap in its place']
    for text, weight, found in (("**\u0416**", None, said), ("\u0416", 700, said), ("\u0416", 600, said), ("\u0416", 400, []), ("\u0416", 599, [])):
        lay = tiny([rules_block("mine", weight=weight)])
        lay["fonts"]["mine"] = {"regular": "Inter[opsz,wght].ttf", "bold": "Heavy.ttf"}
        assert messages(draw(lay, {"rules": text}, font_dirs=[FONT_DIR, str(tmp_path)])) == found, (text, weight)


@pytest.mark.parametrize("field, value", [
    ({"kind": "text", "weight": 700}, "\u0416"),
    ({"kind": "statbar", "label": "\u0416"}, "50"),                      # a label is set at weight 700 ...
    ({"kind": "list"}, "x|\u0416|y"),                                    # ... and so is the second column of a list
], ids=["text", "statbar", "list"])
def test_the_weight_of_a_line_reaches_the_check(tmp_path, field, value):
    own_font(tmp_path, "Heavy.ttf", of="Cinzel[wght].ttf")
    lay = tiny([{"takes": "value", "box": [0, 0, 1, 1], "font": "mine", **field}])
    lay["fonts"]["mine"] = {"regular": "Inter[opsz,wght].ttf", "bold": "Heavy.ttf"}
    assert [m for m in messages(draw(lay, {"value": value}, font_dirs=[FONT_DIR, str(tmp_path)])) if "has no" in m] == [
        'the bold file of the font "mine" has no "\u0416", so the card shows a box or a gap in its place']


@needs_wingdings
def test_a_symbol_font_names_what_it_cannot_draw(tmp_path):
    shutil.copy(WINGDINGS, tmp_path / "Signs.ttf")
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 0.3], "font": "signs", "color": "#ffffff"}])
    lay["fonts"]["signs"] = {"regular": "Signs.ttf"}
    img, warnings = draw(lay, {"name": "Cinderwing Drake"}, font_dirs=[FONT_DIR, str(tmp_path)])
    assert warnings == [{"field": "name", "kind": "font", "message":
                         'the font "signs" has no "C", "i", "n", "d", "e", "r", "w", "g" and 4 more, so the card shows a box or a gap in their place'}]
    assert img.size == (100, 100)


def test_a_font_with_only_a_table_for_symbols_draws_no_text(tmp_path):
    # Made from a pack font by naming all its tables of characters as ones for symbols. An OpenType font (.otf) with only such a
    # table draws text by the names of its glyphs; it cannot be made from the bytes of a TrueType font, so it is in the shared cases alone.
    data = bytearray(Path(FONT_DIR, "BebasNeue-Regular.ttf").read_bytes())
    at, _ = C._font_table(data, b"cmap")
    for i in range(struct.unpack_from(">H", data, at + 2)[0]):
        struct.pack_into(">HH", data, at + 4 + 8 * i, 3, 0)             # platform and encoding of the record
    (tmp_path / "Signs.ttf").write_bytes(data)
    assert C.font_chars(bytes(data)) == []
    font = D.ImageFont.truetype(str(tmp_path / "Signs.ttf"), 24)

    def look(char):
        mask = font.getmask(char)
        return mask.size, bytes(mask), font.getlength(char)

    assert {look(char) for char in string.ascii_uppercase} == {look(chr(0x10FFFD))}
    lay = tiny([rules_block("signs")])
    lay["fonts"]["signs"] = {"regular": "Signs.ttf"}
    assert messages(draw(lay, {"rules": "Ember"}, font_dirs=[FONT_DIR, str(tmp_path)])) == [
        'the font "signs" has no "E", "m", "b", "e", "r", so the card shows a box or a gap in their place']


def test_several_fields_and_files_each_say_their_own():
    lay = tiny([{"kind": "text", "takes": "name", "box": [0, 0, 1, 0.3], "font": "title"}, {**rules_block(), "box": [0, 0.3, 1, 0.7]}])
    lay["fonts"]["title"] = {"regular": "Cinzel[wght].ttf"}
    assert draw(lay, {"name": "x \u2665", "rules": "\u2665"})[1] == [
        {"field": "name", "kind": "font", "message": HEART.replace("body", "title")}, {"field": "rules", "kind": "font", "message": HEART}]
    both = 'the font "body" has no {}, so the card shows a box or a gap in their place'
    assert messages(draw(lay, {"rules": "a \u2665 b \u2605 c \u2665"})) == [both.format('"\u2665", "\u2605"')]
    assert messages(draw(lay, {"rules": "a \u2605\n\nb \u2665"})) == [both.format('"\u2605", "\u2665"')]
    # One sentence per file, in the order in which the words use them, behind what the role cannot do for marked words
    assert messages(draw(lay, {"rules": "*\u2605* \u2665 *\u2665*"})) == [
        'the italic file of the font "body" has no "\u2605", "\u2665", so the card shows a box or a gap in their place', HEART]
    lay["fields"][1]["font"] = "title"
    assert messages(draw(lay, {"rules": "\u2665 *x*"})) == ['the font "title" has no italic file, so nothing in it is drawn italic', HEART.replace("body", "title")]


def test_what_is_not_drawn_is_not_named():
    lay = tiny([rules_block()])
    assert messages(draw(lay, {"rules": "a {\u2665} b"})) == ['no icon named "\u2665"']
    assert not [m for m in messages(draw(lay, {"rules": "word " * 1000 + "\u2665"})) if "has no" in m]
    lay["fields"][0]["showIf"] = "name"
    assert messages(draw(lay, {"rules": "\u2665"})) == [] and messages(draw(lay, {"rules": "\u2665", "name": "x"})) == [HEART]


def test_an_emoji_names_the_unseen_character_it_brings():
    lay = tiny([rules_block()])
    lay["fonts"]["body"] = {"regular": "Cinzel[wght].ttf"}
    said = 'the font "body" has no "\u2764", U+FE0F, U+200D, "\U0001f525", so the card shows a box or a gap in their place'
    assert messages(draw(lay, {"rules": "\u2764\ufe0f\u200d\U0001f525"})) == [said]


@needs_wingdings
def test_the_number_of_a_cost_is_text_too(tmp_path):
    shutil.copy(WINGDINGS, tmp_path / "Signs.ttf")
    lay = tiny([{"kind": "icons", "takes": "cost", "box": [0, 0, 1, 0.3], "name": "cost"}])
    lay["fonts"] = {"signs": {"regular": "Signs.ttf"}, **lay["fonts"]}
    found = draw(lay, {"cost": "{3}{ember}"}, font_dirs=[FONT_DIR, str(tmp_path)])
    assert found[1] == [{"field": "cost", "kind": "font", "message": 'the font "signs" has no "3", so the card shows a box or a gap in its place'}]


def test_the_number_of_a_cost_is_drawn_by_the_bold_file(tmp_path):
    shutil.copy(Path(FONT_DIR, "Cinzel[wght].ttf"), tmp_path / "Heavy.ttf")
    lay = tiny([{"kind": "icons", "takes": "cost", "box": [0, 0, 1, 0.3]}])
    lay["fonts"]["body"]["bold"] = "Heavy.ttf"
    asked, real = [], D.Fonts.lacking
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(D.Fonts, "lacking", lambda self, *a: (asked.append(a), real(self, *a))[1])
        draw(lay, {"cost": "{3}"}, font_dirs=[FONT_DIR, str(tmp_path)])
    assert asked == [("body", "text", "3", 800)]
    assert D.Fonts(lay, [FONT_DIR, str(tmp_path)]).run_file("body", "text", 800) == ("bold", "Heavy.ttf")


def test_a_tab_is_a_blank():
    lay = tiny([rules_block()])
    plain, tab = draw(lay, {"rules": "one two **three four**"}), draw(lay, {"rules": "one\ttwo **three\tfour**"})
    assert tab[1] == plain[1] == [] and tab[0].tobytes() == plain[0].tobytes()
    lay = tiny([{"kind": "list", "takes": "rules", "box": [0, 0, 1, 1], "color": "#ffffff"}])
    plain, tab = draw(lay, {"rules": "one two|3|4"}), draw(lay, {"rules": "one\ttwo|3|4"})
    assert tab[1] == plain[1] and tab[0].tobytes() == plain[0].tobytes()


@pytest.mark.parametrize("regular", ["Plain.ttf", "Gone.ttf"])
@pytest.mark.parametrize("italic", ["Slanted.ttf", ""])
@pytest.mark.parametrize("bold", ["Heavy.ttf", ""])
def test_the_slot_named_is_the_file_opened(tmp_path, regular, italic, bold):
    for name in ("Plain.ttf", "Slanted.ttf", "Heavy.ttf"):
        own_font(tmp_path, name)
    lay = tiny([])
    lay["fonts"]["mine"] = {"regular": regular, "italic": italic, "bold": bold}
    fonts = D.Fonts(lay, [FONT_DIR, str(tmp_path)])
    files = {"regular": regular if regular == "Plain.ttf" else C.FALLBACK_FONT, "italic": italic, "bold": bold}
    for kind in ("text", "bold", "italic", "both"):
        for weight in (None, 400, 599, 600, 800):
            slot, name = fonts.run_file("mine", kind, weight)
            assert name == files[slot] == os.path.basename(fonts.run_font("mine", kind, 20, weight).path), (kind, weight)
            assert slot == C.run_slot(kind, weight, bool(italic), bool(bold))


def test_a_role_without_its_file_is_judged_by_the_font_that_draws_it():
    lay = tiny([rules_block("mine")])
    lay["fonts"]["mine"] = {"regular": "Gone.ttf"}
    said = [w["message"] for w in draw(lay, {"rules": "\u0416 \u2665"})[1] if w["field"]]
    assert said == [HEART.replace("body", "mine")]                      # the pack's body font has the first of the two


def test_a_table_that_cannot_be_read_says_nothing(monkeypatch):
    lay, card = tiny([rules_block()]), {"rules": "A heart \u2665"}
    before = draw(lay, card)
    monkeypatch.setattr(C, "font_chars", lambda data: None)
    after = draw(lay, card)
    assert messages(before) == [HEART] and after[1] == [] and after[0].tobytes() == before[0].tobytes()


def test_the_characters_of_a_file_are_read_once(monkeypatch):
    lay, read, real = tiny([rules_block()]), [], C.font_chars
    monkeypatch.setattr(C, "font_chars", lambda data: (read.append(len(data)), real(data))[1])
    fonts = D.Fonts(lay, [FONT_DIR])
    for i in range(40):
        assert messages(draw(lay, {"rules": f"card {i} \u2665 **\u2665** *x*"}, fonts=fonts)) == [HEART]
    assert sorted(read) == sorted(os.path.getsize(os.path.join(FONT_DIR, name)) for name in lay["fonts"]["body"].values())


def test_what_a_field_lacks_is_said_whatever_becomes_of_it(monkeypatch):
    lay = tiny([{**rules_block(), "box": [2, 0, 1, 1]}, {**rules_block(), "takes": "name"}])
    assert messages(draw(lay, {"rules": "\u2665", "name": "x"})) == [HEART, '"rules" lies outside the card']           # and only in its own field

    def text(self, *a, **k):
        raise OSError("invalid reference")

    monkeypatch.setattr(D.ImageDraw.ImageDraw, "text", text)
    assert messages(draw(tiny([rules_block()]), {"rules": "\u2665"})) == ['"rules" cannot be drawn with its font, so the field is left empty', HEART]


@pytest.mark.parametrize("name", list(DECKS))
def test_no_starter_warns_of_a_character(name):
    lay = layout(name)
    fonts = D.Fonts(lay, [FONT_DIR])
    for card in C.read_deck(Path(D.CARDS_DIR, "decks", f"{DECKS[name]}.json").read_text(encoding="utf-8"))["cards"]:
        assert not [m for m in messages(draw(lay, card, dpi=100, fonts=fonts)) if 'has no "' in m or "has no U+" in m]
