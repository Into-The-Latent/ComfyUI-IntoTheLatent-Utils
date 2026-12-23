# Card Maker print sheet — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# Lays finished cards out on pages and writes the files, with Pillow alone. Comfy-free. Where a card and a cut mark lie on a
# page is worked out in nodes/card_core.py ("the print sheet"); web/js/card_print.js draws its sketch of a page by the same
# numbers. Specified in docs/issues/2026-12-22-card-maker-7-print-sheet.md.
import os

from PIL import Image, ImageOps

from .card_core import bleed_px, card_px, cut_marks, half_up, mirror_places, parse_colour, print_grid

_DPIS = (150, 300, 600)         # what ITL Card Composer offers beside the DPI of the layout
_WHITE = (255, 255, 255)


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
    """A PDF that is written page by page, so that only one page is in memory. It is a whole file after every page.

    ``shown`` is the path as a sentence names it. A file of the same name is written over.
    """

    def __init__(self, path, dpi, shown=None):
        self.path, self.dpi, self.shown, self.count = path, dpi, shown or path, 0

    def add(self, page):
        try:
            page.save(self.path, "PDF", resolution=self.dpi, **({"append": True} if self.count else {}))
        except RecursionError as e:             # Pillow reads the file again for every page, one level deeper each time
            raise ValueError(f"The file {self.shown} has {self.count} pages and can take no more. Print fewer cards at a time, "
                             "or save a picture per page.") from e
        except (OSError, ValueError, RuntimeError) as e:
            raise ValueError(f"The file {self.shown} could not be written: {_why(e)}. Is it open in another program?") from e
        self.count += 1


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
