# tests/test_card_print.py
import re

import pytest
from PIL import Image

from nodes import card_core as C
from nodes import card_print as P

LAY = C.read_layout({"format": "itl-card-layout", "version": 1, "name": "t", "fields": [],
                     "size": {"width_mm": 63.5, "height_mm": 88.9, "dpi": 100, "bleed_mm": 2.54}})     # 250 x 350 px, 10 px bleed
OPTS = dict(paper=(210.0, 297.0), gap=3.0, margin=5.0, marks="short marks at the page edge",
            mark_length=3.0, mark_width=0.5, mark_colour="#ff0000")
WHITE, RED = (255, 255, 255), (255, 0, 0)


def cards(n, size=(250, 350)):
    return [Image.new("RGB", size, (0, 40 + i, 200)) for i in range(n)]


def px(mm, dpi=100):
    return tuple(round(v / 25.4 * dpi) for v in mm)


def last_count(path):
    """The pages of a PDF: one written page by page keeps the lists of pages of the steps before, the last one counts."""
    return int(re.findall(rb"/Count\s+(\d+)", path.read_bytes())[-1])


def test_what_kind_of_cards_these_are():
    assert P.card_kind((250, 350), LAY) == (100, False) and P.card_kind((270, 370), LAY) == (100, True)
    assert P.card_kind((750, 1050), LAY) == (300, False) and P.card_kind((810, 1110), LAY) == (300, True)
    with pytest.raises(ValueError, match="260 x 360.*250 x 350.*270 x 370"):
        P.card_kind((260, 360), LAY)


def test_pages_of_fronts():
    pages = list(P.build_pages(cards(10), LAY, **OPTS))               # poker cards on A4 with a 3 mm gap: 3 x 3
    assert [kind for _, kind in pages] == ["front", "front"]
    page = pages[0][0]
    assert page.size == (827, 1169) and page.mode == "RGB"            # A4 at 100 dpi
    g = C.print_grid(210, 297, 63.5, 88.9, 3, 5)
    x, y = px(g["places"][0])
    assert page.getpixel((x, y)) == page.getpixel((x + 249, y + 349)) == (0, 40, 200) and page.getpixel((2, 2)) == WHITE
    assert page.getpixel((x, y - 8)) == RED                           # a mark above the first cut
    assert page.getpixel((x, y - 1)) == WHITE                         # it does not touch the card
    x9, y9 = px(g["places"][8])
    assert pages[1][0].getpixel((x + 5, y + 5)) == (0, 49, 200) and pages[1][0].getpixel((x9 + 5, y9 + 5)) == WHITE


@pytest.mark.parametrize("marks", C.MARK_KINDS)
@pytest.mark.parametrize("size", [(250, 350), (270, 370)], ids=["cut size", "with bleed"])
def test_no_mark_lies_on_a_card(marks, size):
    page, _ = next(P.build_pages(cards(9, size), LAY, **{**OPTS, "gap": 5.08, "marks": marks, "mark_length": 20, "mark_width": 2}))
    reds = sum(count for count, colour in page.getcolors(1000) if colour == RED)
    assert (reds == 0) is (marks == "none")
    g = C.print_grid(210, 297, 63.5, 88.9, 5.08, 5)
    for i, place in enumerate(g["places"]):
        x, y = px(place)
        assert page.crop((x, y, x + 250, y + 350)).getcolors() == [(250 * 350, (0, 40 + i, 200))]


def test_marks_of_cards_with_bleed_stand_outside_the_bleed():
    page, _ = next(P.build_pages(cards(8, (270, 370)), LAY, **{**OPTS, "gap": 5.08}))
    g = C.print_grid(210, 297, 63.5, 88.9, 5.08, 5)
    x, y = px(g["places"][0])
    above = [page.getpixel((x, y - 10 - i)) for i in range(1, 16)]    # 0.5 mm are 2 px, and 3 mm are 12 px
    assert above[0] == WHITE and above[4] == above[9] == RED


def test_backs_lie_behind_their_fronts():
    back = Image.new("RGBA", (40, 40), (0, 255, 0, 128))
    pages = list(P.build_pages(cards(4), LAY, **{**OPTS, "marks": "none"}, back=back))
    assert [kind for _, kind in pages] == ["front", "back"]
    g = C.print_grid(210, 297, 63.5, 88.9, 3, 5)
    front, behind = (page for page, _ in pages)
    # what is printed at x on the front lies at (width - x) on the back, seen from behind
    for i, place in enumerate(g["places"]):
        x, y = px((place[0] + 63.5 / 2, place[1] + 20))
        assert (front.getpixel((x, y)) != WHITE) is (behind.getpixel((827 - x, y)) != WHITE) is (i < 4)
    r, green, b = behind.getpixel(px((g["places"][2][0] + 5, g["places"][2][1] + 5)))
    assert green == 255 and 120 < r == b < 135                        # see-through parts lie on white


def test_a_back_covers_the_card_and_is_cut_around_its_middle():
    wide = Image.new("RGB", (900, 350), (255, 0, 0))
    wide.paste((0, 0, 255), (325, 0, 575, 350))
    assert P.fit_back(wide, (250, 350)).getcolors() == [(250 * 350, (0, 0, 255))]
    assert P.fit_back([wide, Image.new("RGB", (5, 5))], (270, 370)).size == (270, 370)
    for mode in ("L", "P", "LA", "1", "RGBA"):
        assert P.fit_back(Image.new(mode, (3, 700)), (250, 350)).mode == "RGB"


def test_cards_with_bleed_keep_it_and_copies_repeat():
    gap, _ = C.grid_note(LAY, True, 1.0)
    pages = list(P.build_pages(cards(2, (270, 370)), LAY, **{**OPTS, "gap": gap}, order=[0, 0, 0, 1]))
    g = C.print_grid(210, 297, 63.5, 88.9, gap, 5)
    x, y = px(g["places"][0])
    assert pages[0][0].getpixel((x - 5, y - 5)) == (0, 40, 200)       # the bleed lies outside the cut
    x3, y3 = px(g["places"][3])
    assert pages[0][0].getpixel((x3 + 5, y3 + 5)) == (0, 41, 200)
    assert list(P.build_pages(cards(2), LAY, **OPTS, order=[])) == []


def test_a_pdf_is_written_page_by_page(tmp_path):
    path = tmp_path / "print.pdf"
    path.write_text("something older, and longer than nothing")
    writer = P.PdfWriter(str(path), 100, "output/x/print.pdf")
    for page, _ in P.build_pages(cards(10), LAY, **OPTS):
        writer.add(page)
        assert last_count(path) == writer.count                       # a whole file after every page
    data = path.read_bytes()
    assert data.startswith(b"%PDF") and writer.count == 2
    boxes = [[float(v) for v in box.split()] for box in re.findall(rb"/MediaBox\s*\[\s*([\d.\s]+)\]", data)]
    assert boxes and all(box == pytest.approx([0, 0, 595.3, 841.9], abs=1.0) for box in boxes)               # A4 in points
    with pytest.raises(ValueError, match=r"^The file output/x/no.pdf could not be written: .*Is it open in another program\?$"):
        P.PdfWriter(str(tmp_path / "missing" / "no.pdf"), 100, "output/x/no.pdf").add(page)


def test_a_pdf_that_pillow_cannot_go_on_with_gives_a_sentence(tmp_path, monkeypatch):
    writer = P.PdfWriter(str(tmp_path / "long.pdf"), 100, "output/long.pdf")
    page = Image.new("RGB", (20, 30))
    writer.add(page)

    def too_deep(*args, **kwargs):
        raise RecursionError("maximum recursion depth exceeded")

    monkeypatch.setattr(Image.Image, "save", too_deep)
    with pytest.raises(ValueError, match="output/long.pdf has 1 pages and can take no more"):
        writer.add(page)


def test_a_picture_knows_its_dpi(tmp_path):
    P.save_picture(cards(1)[0], str(tmp_path / "print-01.png"), 100)
    with Image.open(tmp_path / "print-01.png") as picture:
        assert picture.info["dpi"] == pytest.approx((100, 100), abs=0.5) and picture.size == (250, 350)
    with pytest.raises(ValueError, match="^The picture output/a.png could not be saved: "):
        P.save_picture(cards(1)[0], str(tmp_path / "missing" / "a.png"), 100, "output/a.png")


def test_single_cards_and_one_back(tmp_path):
    back = Image.new("RGB", (400, 100), (0, 255, 0))
    for n, size in ((1, (250, 350)), (3, (270, 370)), (60, (250, 350))):
        folder = tmp_path / f"set{n}"
        folder.mkdir()
        written = P.save_single_cards(cards(n, size), [f"card-{i + 1:03}.png" for i in range(n)], str(folder), 100, back=back)
        assert sorted(p.name for p in folder.iterdir()) == sorted(written) and written.count("back.png") == 1 and len(written) == n + 1
        with Image.open(folder / "back.png") as a, Image.open(folder / "card-001.png") as b:
            assert a.size == b.size == size and b.getpixel((0, 0)) == (0, 40, 200) and a.info["dpi"] == pytest.approx((100, 100), abs=0.5)
    assert P.save_single_cards(cards(1), ["a.png"], str(tmp_path), 100) == ["a.png"] and not (tmp_path / "back.png").exists()
    assert P.save_single_cards(cards(1), ["Back.png"], str(tmp_path), 100, back=back) == ["Back.png", "back-2.png"]
    assert P.back_name(["back.png", "BACK-2.png"]) == "back-3.png" and P.back_name(["x.png"]) == "back.png"
