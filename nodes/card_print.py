# Card Maker print sheet — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# Lays finished cards out on pages and writes the files, with Pillow alone. Comfy-free. Where a card and a cut mark lie on a
# page is worked out in nodes/card_core.py ("the print sheet"); web/js/card_print.js draws its sketch of a page by the same
# numbers. Specified in docs/issues/2026-12-22-card-maker-7-print-sheet.md.
import io
import os

from PIL import Image, ImageOps

from .card_core import bleed_px, card_px, cut_marks, half_up, mirror_places, parse_colour, print_grid

_DPIS = (150, 300, 600)         # what ITL Card Composer offers beside the DPI of the layout
_WHITE = (255, 255, 255)
_MOST_JPEG_PX = 65_500          # of a side of a JPEG
_JPEG_QUALITY = 92             # of a page in the PDF, with full colour detail; Pillow's own PDF writer takes 75


def card_kind(size_px, layout):
    """``(dpi, has bleed)`` of cards with this size in pixels. Raises ``ValueError`` when the layout makes no such cards."""
    dpis = (layout["size"]["dpi"], *_DPIS)
    for dpi in dpis:
        for has_bleed in (False, True):
            if tuple(size_px) == card_px(layout, dpi, bleed=has_bleed):
                return dpi, has_bleed
    by = lambda size: f"{size[0]} x {size[1]}"
    raise ValueError(f"The cards are {by(size_px)} px. This layout makes {by(card_px(layout))} px at {dpis[0]:g} dpi "
                     f"({by(card_px(layout, bleed=True))} with bleed). Are they from another layout?")


def fit_back(back, size_px):
    """The picture for the back of the cards, or the first of a list of them: scaled to cover this size, cut around its middle, on white."""
    picture = back[0] if isinstance(back, (list, tuple)) else back
    if picture.mode != "RGB":
        picture = picture.convert("RGBA")
        picture = Image.alpha_composite(Image.new("RGBA", picture.size, (*_WHITE, 255)), picture).convert("RGB")
    return ImageOps.fit(picture, size_px, Image.Resampling.LANCZOS)


def page_px(paper, dpi):
    """Width and height of a page in pixels."""
    return tuple(half_up(side / 25.4 * dpi) for side in paper)


def build_pages(cards, layout, *, paper, gap, margin, marks, mark_length, mark_width, mark_colour, back=None, order=None):
    """The pages one after the other, as ``(picture, "front" | "back")``.

    The cards come at cut size or with bleed; the cut edge of each lies on the grid. The cut marks are drawn first, so none lies
    on a card. ``order`` has the place in ``cards`` of every card on the sheets; without it each is there once. With a ``back``
    every page of fronts is followed by one with a back behind each of its cards.
    """
    if order is None:
        order = range(len(cards))
    if not len(order):
        return
    size_px, size = cards[0].size, layout["size"]
    dpi, has_bleed = card_kind(size_px, layout)
    edge = bleed_px(layout, dpi) if has_bleed else 0
    in_px = lambda mm: half_up(mm / 25.4 * dpi)
    grid = print_grid(*paper, size["width_mm"], size["height_mm"], gap, margin)
    empty = Image.new("RGB", page_px(grid["paper"], dpi), _WHITE)
    for x, y, width, height in cut_marks(grid, size["width_mm"], size["height_mm"], marks, mark_length, mark_width, margin,
                                         size["bleed_mm"] if has_bleed else 0):
        left, top = in_px(x), in_px(y)
        empty.paste(parse_colour(mark_colour)[:3], (left, top, left + max(1, in_px(width)), top + max(1, in_px(height))))
    if back is not None:
        back = fit_back(back, size_px)

    def filled(pictures, places):
        page = empty.copy()
        for picture, (x, y) in zip(pictures, places):
            page.paste(picture, (in_px(x) - edge, in_px(y) - edge))
        return page

    per_page = len(grid["places"])
    for start in range(0, len(order), per_page):
        on_page = [cards[i] for i in order[start:start + per_page]]
        yield filled(on_page, grid["places"]), "front"
        if back is not None:
            yield filled([back] * len(on_page), mirror_places(grid, len(on_page))), "back"


def _why(error):
    return getattr(error, "strerror", None) or error


class PdfWriter:
    """A PDF that is written page by page: one page is in memory at a time, and the time grows with the pages, not faster.

    Every page is one JPEG picture in its true size. The file is written here and not by Pillow: Pillow reads the whole
    file again for every page it appends (200 pages took 42 s, and near 1,000 it gives up). The file is a whole PDF once
    ``close`` has run. ``close`` may be called at any time and more than once, also after a run that was stopped: the file
    then holds the pages written so far. With no page there is no file.

    ``shown`` is the path as a sentence names it. A file of the same name is written over.
    """

    def __init__(self, path, dpi, shown=None):
        self.path, self.dpi, self.shown, self.count = path, dpi, shown or path, 0
        self._file, self._places, self._pages = None, {}, []      # where every object stands in the file; the numbers of the page objects

    def _fails(self, error):
        return ValueError(f"The file {self.shown} could not be written: {_why(error)}. Is it open in another program?")

    def _object(self, number, body, stream=None):
        self._places[number] = self._file.tell()
        self._file.write(b"%d 0 obj\n" % number + body)
        if stream is not None:
            self._file.write(b"\nstream\n" + stream + b"\nendstream")
        self._file.write(b"\nendobj\n")

    def add(self, page):
        data, (width, height) = io.BytesIO(), page.size
        if max(width, height) > _MOST_JPEG_PX:
            raise ValueError(f"A page of {width} x {height} px is too large for a PDF: a side can have {_MOST_JPEG_PX:,} px at most. "
                             "Make the cards at a lower dpi, or save a picture per page.")
        try:
            page.convert("RGB").save(data, "JPEG", quality=_JPEG_QUALITY, subsampling=0)
        except (OSError, ValueError) as e:
            raise self._fails(e) from e
        data = data.getvalue()
        w, h = (b"%.3f" % (side * 72 / self.dpi) for side in (width, height))          # in points, 72 to the inch
        first = 3 + 3 * self.count                                 # objects 1 and 2 are the catalog and the list of the pages
        draw = b"q %s 0 0 %s 0 0 cm /Im0 Do Q" % (w, h)
        try:
            if self._file is None:
                self._file = open(self.path, "wb")
                self._file.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")  # the second line says that this is no text file
            self._object(first, b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 "
                                b"/Filter /DCTDecode /Length %d >>" % (width, height, len(data)), data)
            self._object(first + 1, b"<< /Length %d >>" % len(draw), draw)
            self._object(first + 2, b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %s %s] /Resources << /XObject << /Im0 %d 0 R >> >> "
                                    b"/Contents %d 0 R >>" % (w, h, first, first + 1))
        except OSError as e:
            raise self._fails(e) from e
        self._pages.append(first + 2)
        self.count += 1

    def close(self):
        if self._file is None:
            return
        try:
            self._object(2, b"<< /Type /Pages /Count %d /Kids [%s] >>" % (self.count, b" ".join(b"%d 0 R" % n for n in self._pages)))
            self._object(1, b"<< /Type /Catalog /Pages 2 0 R >>")
            size, start = 3 + 3 * self.count, self._file.tell()
            self._file.write(b"xref\n0 %d\n0000000000 65535 f \n" % size)
            self._file.write(b"".join(b"%010d 00000 n \n" % self._places[n] for n in range(1, size)))
            self._file.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (size, start))
        except OSError as e:
            raise self._fails(e) from e
        finally:
            self._file.close()
            self._file = None


def save_picture(picture, path, dpi, shown=None):
    """Write a picture as a PNG that knows its DPI, over a file of the same name."""
    try:
        picture.save(path, format="PNG", compress_level=4, dpi=(dpi, dpi))
    except (OSError, ValueError) as e:
        raise ValueError(f"The picture {shown or path} could not be saved: {_why(e)}") from e


def back_name(names):
    """The file name of the back beside the files of the cards: ``back.png``, or with a number when a card has that name."""
    taken, name, number = {name.lower() for name in names}, "back.png", 1
    while name in taken:
        number += 1
        name = f"back-{number}.png"
    return name


def save_single_cards(cards, names, folder, dpi, back=None, shown=None, before_card=lambda: None):
    """Write every card under its name, and the back once, in the size of the cards. Gives the names of the files.

    ``before_card`` is called before each card.
    """
    where = lambda name: (os.path.join(folder, name), dpi, f"{shown or folder}/{name}")
    for card, name in zip(cards, names):
        before_card()
        save_picture(card, *where(name))
    if back is None:
        return list(names)
    save_picture(fit_back(back, cards[0].size), *where(back_name(names)))
    return [*names, back_name(names)]
