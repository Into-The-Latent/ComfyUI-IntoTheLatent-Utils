# tests/test_card_print.py
import io
import random
import re

import pytest
from PIL import Image, ImageChops, ImageStat, JpegImagePlugin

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


def test_what_kind_of_cards_these_are():
    assert P.card_kind((250, 350), LAY) == (100, False) and P.card_kind((270, 370), LAY) == (100, True)
    assert P.card_kind((750, 1050), LAY) == (300, False) and P.card_kind((810, 1110), LAY) == (300, True)
    assert P.card_kind((1500, 2100), LAY) == (600, False) and P.card_kind((1620, 2220), LAY) == (600, True)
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


def read_pdf(path):
    """A PDF of ``PdfWriter`` read by its own table: every object stands where the table says. Gives the boxes of the pages in points."""
    data = path.read_bytes()
    assert data.startswith(b"%PDF-1.4\n") and data.endswith(b"%%EOF\n")
    start = int(re.search(rb"startxref\n(\d+)\n%%EOF\n$", data).group(1))
    size = int(re.match(rb"xref\n0 (\d+)\n", data[start:]).group(1))
    table = data[start + len(b"xref\n0 %d\n" % size):]
    assert table[:20] == b"0000000000 65535 f \n"
    for number in range(1, size):
        row = table[number * 20:number * 20 + 20]
        assert row.endswith(b" 00000 n \n") and data[int(row[:10]):].startswith(b"%d 0 obj\n" % number), number
    count = int(re.search(rb"/Type /Pages /Count (\d+)", data).group(1))
    boxes = [[float(v) for v in box.split()] for box in re.findall(rb"/MediaBox \[([\d. ]+)\]", data)]
    assert count == len(boxes) == (size - 3) // 3
    for found in re.finditer(rb"/Filter /DCTDecode /Length (\d+) >>\nstream\n", data):          # every picture is a JPEG of the length it names
        end = found.end() + int(found.group(1))
        assert data[found.end():found.end() + 2] == b"\xff\xd8" and data[end - 2:end + 10] == b"\xff\xd9\nendstream"
        assert Image.open(io.BytesIO(data[found.end():end])).mode == "RGB"
    return boxes


def pages_of(path):
    """What a reader draws: ``[(picture, (width, height) in points), ...]``, found from the trailer over the list of the pages."""
    data = path.read_bytes()
    table = int(re.search(rb"startxref\n(\d+)\n%%EOF\n$", data).group(1))
    rows = data[table:].split(b"\n", 2)[2]

    def an_object(number):
        start = int(rows[number * 20:number * 20 + 10])
        head, _, rest = data[start:].partition(b" >>\nstream\n") if b">>\nstream\n" in data[start:start + 300] else (data[start:].split(b"\nendobj")[0], b"", b"")
        length = re.search(rb"/Length (\d+)", head) if rest else None
        return head, rest[:int(length.group(1))] if length else b""

    def number_in(head, words):
        return int(re.search(words + rb" (\d+) 0 R", head).group(1))

    catalog, _ = an_object(number_in(data[table:], rb"/Root"))
    listed, _ = an_object(number_in(catalog, rb"/Type /Catalog /Pages"))
    found = []
    for number in re.findall(rb"(\d+) 0 R", re.search(rb"/Kids \[(.*?)\]", listed).group(1)):
        page, _ = an_object(int(number))
        assert b"/Type /Page " in page
        size = re.search(rb"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]", page).groups()
        _, contents = an_object(number_in(page, rb"/Contents"))
        assert contents == b"q %s 0 0 %s 0 0 cm /Im0 Do Q" % size       # upright, over the whole page
        head, picture = an_object(number_in(page, rb"/XObject << /Im0"))
        picture = Image.open(io.BytesIO(picture))
        assert b"/Width %d /Height %d " % picture.size in head
        found.append((picture, tuple(map(float, size))))
    return found


def test_every_page_of_a_pdf_draws_its_own_picture(tmp_path):
    colours = [(250, 10, 10), (10, 250, 10), (10, 10, 250)]
    path, page = tmp_path / "three.pdf", Image.new("RGB", (100, 200), WHITE)
    path.write_bytes(b"%PDF-1.4 older " * 50_000)                      # and far longer
    writer = P.PdfWriter(str(path), 100)
    for i, colour in enumerate(colours):
        page.paste(colour, (0, 0, 100, 100))                            # the upper half
        writer.add(page.resize((100, 200 + i)))
    writer.close()
    read_pdf(path)
    assert b"older" not in path.read_bytes()
    pages = pages_of(path)
    assert [picture.size for picture, _ in pages] == [(100, 200), (100, 201), (100, 202)]
    assert [size for _, size in pages] == [(72.0, 144.0), (72.0, 144.72), (72.0, 145.44)]
    for (picture, _), colour in zip(pages, colours):
        assert all(abs(a - b) <= 4 for a, b in zip(picture.getpixel((50, 40)), colour)) and min(picture.getpixel((50, 160))) > 250


def test_the_pictures_in_a_pdf_are_of_high_quality(tmp_path):
    rnd = random.Random(1)
    noise = Image.frombytes("RGB", (300, 200), b"".join(bytes([rnd.randrange(256)]) * 3 for _ in range(300 * 200)))
    writer = P.PdfWriter(str(tmp_path / "noise.pdf"), 100)
    writer.add(noise)
    writer.close()
    [(picture, _)] = pages_of(tmp_path / "noise.pdf")
    assert JpegImagePlugin.get_sampling(picture) == 0                   # full colour detail
    assert all(mean <= 4 for mean in ImageStat.Stat(ImageChops.difference(picture, noise)).mean)


def test_the_page_of_a_pdf_has_the_dpi_of_the_cards(tmp_path):
    big = cards(1, (750, 1050))                                         # of 300 dpi; the layout says 100
    dpi, _ = P.card_kind(big[0].size, LAY)
    writer = P.PdfWriter(str(tmp_path / "big.pdf"), dpi)
    writer.add(next(P.build_pages(big, LAY, **OPTS))[0])
    writer.close()
    [(picture, size)] = pages_of(tmp_path / "big.pdf")
    assert picture.size == (2480, 3508) and size == pytest.approx((595.3, 841.9), abs=0.5)


def test_a_page_that_lies_across_lies_across_in_the_pdf(tmp_path):
    writer = P.PdfWriter(str(tmp_path / "across.pdf"), 100)
    for page, _ in P.build_pages(cards(9), LAY, **{**OPTS, "paper": (215.9, 279.4)}):       # US Letter, 4 x 2 on the turned page
        writer.add(page)
    writer.close()
    assert [(picture.size, size) for picture, size in pages_of(tmp_path / "across.pdf")] == [((1100, 850), (792.0, 612.0))] * 2


def test_a_page_too_large_for_a_jpeg_is_refused(tmp_path):
    writer = P.PdfWriter(str(tmp_path / "long.pdf"), 2400, "output/long.pdf")
    with pytest.raises(ValueError, match="^A page of 65501 x 2 px is too large for a PDF: a side can have 65,500 px at most. Make the cards"):
        writer.add(Image.new("RGB", (65_501, 2)))
    with pytest.raises(ValueError, match="^A page of 2 x 65501 px is too large for a PDF"):
        writer.add(Image.new("RGB", (2, 65_501)))
    assert not (tmp_path / "long.pdf").exists()
    writer.add(Image.new("RGB", (65_500, 2)))                           # the largest there is
    writer.close()
    assert len(read_pdf(tmp_path / "long.pdf")) == 1


@pytest.mark.parametrize("error", [OSError, ValueError])
def test_a_page_that_makes_no_jpeg_gives_the_sentence(tmp_path, monkeypatch, error):
    def broken(*args, **kwargs):
        raise error("broken data stream when writing image file")

    monkeypatch.setattr(Image.Image, "save", broken)
    with pytest.raises(ValueError, match="^The file output/x.pdf could not be written: broken data stream"):
        P.PdfWriter(str(tmp_path / "x.pdf"), 100, "output/x.pdf").add(Image.new("RGB", (5, 5)))


def test_a_mark_thinner_than_a_pixel_is_one_pixel_wide():
    page, _ = next(P.build_pages(cards(9), LAY, **{**OPTS, "mark_width": 0.05}))       # 0.2 px
    y = px(C.print_grid(210, 297, 63.5, 88.9, 3, 5)["places"][0])[1]
    reds = [x for x in range(page.width) if page.getpixel((x, y - 8)) == RED]
    assert len(reds) == 6 and all(b - a > 1 for a, b in zip(reds, reds[1:]))          # one for each side of the three columns
    x = px(C.print_grid(210, 297, 63.5, 88.9, 3, 5)["places"][0])[0]
    reds = [y for y in range(page.height) if page.getpixel((x - 5, y)) == RED]
    assert len(reds) == 6 and all(b - a > 1 for a, b in zip(reds, reds[1:]))          # and one pixel high at the sides of the three rows


def test_a_pdf_is_written_page_by_page(tmp_path):
    path = tmp_path / "print.pdf"
    path.write_text("something older, and longer than nothing")
    writer = P.PdfWriter(str(path), 100, "output/x/print.pdf")
    for page, _ in P.build_pages(cards(10), LAY, **OPTS):
        writer.add(page)
    writer.close()
    writer.close()                                                    # a second time does nothing
    boxes = read_pdf(path)
    assert writer.count == len(boxes) == 2
    assert all(box == pytest.approx([0, 0, 595.3, 841.9], abs=1.0) for box in boxes)                       # A4 in points
    # the picture in the file is the page: the same size, and nearly the same colours
    data = path.read_bytes()
    found = re.search(rb"/Filter /DCTDecode /Length (\d+) >>\nstream\n", data)
    first = Image.open(io.BytesIO(data[found.end():found.end() + int(found.group(1))]))
    page = next(P.build_pages(cards(10), LAY, **OPTS))[0]
    assert first.size == page.size == (827, 1169)
    g = C.print_grid(210, 297, 63.5, 88.9, 3, 5)
    x, y = px(g["places"][0])
    assert all(abs(a - b) <= 6 for a, b in zip(first.getpixel((x + 60, y + 60)), page.getpixel((x + 60, y + 60))))
    with pytest.raises(ValueError, match=r"^The file output/x/no.pdf could not be written: .*Is it open in another program\?$"):
        P.PdfWriter(str(tmp_path / "missing" / "no.pdf"), 100, "output/x/no.pdf").add(page)


def test_a_pdf_that_was_stopped_is_a_whole_file_and_none_without_pages(tmp_path):
    stopped = P.PdfWriter(str(tmp_path / "stopped.pdf"), 300)
    stopped.add(Image.new("RGBA", (40, 60), (255, 0, 0, 128)))        # any picture becomes RGB
    stopped.close()
    assert read_pdf(tmp_path / "stopped.pdf") == [[0, 0, 9.6, 14.4]]
    P.PdfWriter(str(tmp_path / "none.pdf"), 300).close()
    assert not (tmp_path / "none.pdf").exists()


def test_a_long_pdf_takes_no_longer_per_page(tmp_path):
    import time
    page, took = Image.new("RGB", (62, 88), (10, 20, 30)), []
    for pages in (300, 1500):
        writer, started = P.PdfWriter(str(tmp_path / f"{pages}.pdf"), 30), time.perf_counter()
        for _ in range(pages):
            writer.add(page)
        writer.close()
        took.append(time.perf_counter() - started)
        assert len(read_pdf(tmp_path / f"{pages}.pdf")) == pages     # Pillow's own writer gives up near 1,000
    assert took[1] < 20 * took[0] + 2, took                           # five times the pages: with Pillow's writer far more than a hundred times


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
