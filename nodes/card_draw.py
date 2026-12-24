# Card Maker drawing — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# Draws a finished card with Pillow from a layout and a card (nodes/card_core.py reads both files and
# fits the text). No ComfyUI import and no AI: text set in a font stays sharp, is the same on every
# card and can be changed any time. It also draws the flat sketch of a layout, for a model that makes
# the frame; nodes/card_frame.py says what is in it. The node is in nodes/card_nodes.py.
import math
import os
import re
import struct

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps

from . import card_core as core
from . import card_frame

CARDS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "web", "cards"))

BLOCK_PAD = 0.022                   # the space around a text block, as a part of the card width
LINE_PAD = 0.22                     # the space beside a single line, as a part of its box height ...
LINE_PAD_MOST = 0.12                # ... and at most this part of its box width, so a narrow box keeps room for its text
LIST_COLS = (0.3, 0.5, 0.2)         # the widths of the three columns of a list without "cols"
WORD_KINDS = ("text", "textblock", "icons", "statbar", "list")      # the kinds that show what a card says
_EMPTY_BRACES = re.compile(r"\{[ \t\u00a0]*\}")
_LINE_ENDS = re.compile(r"[\x00-\x1f\x7f\x85\u2028\u2029]+")        # a name in a line of the report must not end the line
DISC_DARK, DISC_LIGHT = "#2a1d10", "#d9ccb0"
MAX_FIELD_AREA = 16                 # a field bigger than this many cards is a mistake in the layout

PACK_FONT_DIR = os.path.join(CARDS_DIR, "fonts")
FONT_BUDGET = 128 * 1024 * 1024     # bytes: the font files behind all sizes that are kept open, each size counted by itself
LEAST_FONTS = 4                     # sizes that are kept however large their files are
_FONT_PROBE = "Ag0"                 # what a font has to set before it is used: some open and fail at their first letter


def font_files(folder):
    """The font files directly in a folder as ``os.DirEntry``, in the order of their names; ``[]`` when it is not there."""
    try:
        with os.scandir(folder) as entries:
            return sorted((e for e in entries if e.name.lower().endswith((".ttf", ".otf")) and e.is_file()), key=lambda e: e.name)
    except OSError:
        return []


def _set_weight(font, weight, axes):
    """Set the weight axis of a variable font. A font without one stays as it is.

    ``axes`` are its ``font_axes``: Inter has an optical size in front of its weight, and the weight given as the only value
    would be taken for that. The other axes keep the font's default.
    """
    if core.WEIGHT_AXIS not in axes:
        return
    at = axes.index(core.WEIGHT_AXIS)
    try:
        font.set_variation_by_axes([weight if i == at else a["default"] for i, a in enumerate(font.get_variation_axes())])
    except (OSError, AttributeError, NotImplementedError):
        pass


class Fonts:
    """The fonts of a layout: its roles (``title``, ``body``, ...) looked up in ``font_dirs``, the pack's folder first.

    One object serves a whole run: the folders are listed once and each file is read once. A font that is not there, or
    is none, does not stop the run: ``notes`` says it, once, and ``role_files`` what is drawn in its place. Only names that
    the folders themselves have are opened, so no name of a layout is ever a path.
    """

    def __init__(self, layout, font_dirs, budget=FONT_BUDGET):
        self.roles = layout["fonts"]
        self.font_dirs = list(font_dirs)
        self.budget = budget
        self.notes = []             # what is wrong with the fonts of the layout, as sentences
        self._there = {}            # the name of a font file -> its path
        pack = {core.ascii_lower(name) for name in core.PACK_FONTS}
        for i, folder in enumerate(self.font_dirs):
            for file in font_files(folder):
                if i == 0 or core.ascii_lower(file.name) not in pack:       # the name of a pack font means that one, here and on the page
                    self._there.setdefault(file.name, file.path)
        self._read = {}             # the name of a file -> its axes, or None when it is no font, its size in bytes and its font_chars
        self._cache = {}            # (file, px, weight) -> the Pillow font; the one used last stands at the end
        self._kept = 0              # the bytes of the files behind the kept fonts
        self._files = {role: self._files_of(role, files) for role, files in self.roles.items()}
        if self.notes:
            self.notes.append(f"Fonts are looked for in {' and '.join(map(str, self.font_dirs))}. "
                              'Add your own with "Fonts\u2026" in ITL Card Layout.')

    def _files_of(self, role, files):
        found = core.role_files(files, self._there)
        missing = dict(found["missing"])
        for slot in core.FONT_SLOTS:
            if slot in missing:
                self._note(role, slot, missing[slot], "was not found")
            elif files.get(slot) and self._axes(found[slot]) is None:
                self._note(role, slot, files[slot], "is no font that can be read")
                found[slot] = core.FALLBACK_FONT if slot == "regular" else ""
        return found

    def _note(self, role, slot, file, what):
        role, file = (_LINE_ENDS.sub(" ", text) for text in (role, file))
        which = "" if slot == "regular" else f"{slot} "
        then = {"regular": "in the pack's body font", "italic": "without an italic file", "bold": "without a bold file"}[slot]
        self.notes.append(f'The {which}font file "{file}" of the role "{role}" {what}: the role is drawn {then}.')

    def _axes(self, name):
        """The ``font_axes`` of a file of the folders, or ``None`` when it is no font that can be opened and drawn with."""
        if name not in self._read:
            axes, size, chars = None, 0, None
            try:
                with open(self._there[name], "rb") as f:
                    data = f.read()
                axes, size = core.font_axes(data), len(data)
                if axes is not None:
                    font = ImageFont.truetype(self._there[name], 20)
                    font.getlength(_FONT_PROBE)
                    font.getmask(_FONT_PROBE)
                    chars = core.font_chars(data)
            except (KeyError, OSError, ValueError, Image.DecompressionBombError):              # the last: letters of a mad size
                axes = None
            self._read[name] = axes, size, chars
        return self._read[name][0]

    def files(self, role):
        """The files a role draws with, by ``FONT_SLOTS``; ``""`` where it has none."""
        if role not in self._files:
            raise ValueError(f'The font role "{role}" is not among the "fonts" of the card layout.')
        return self._files[role]

    def has_italic(self, role):
        return bool(self.files(role)["italic"])

    def lacks(self, role, kind):
        """What the role cannot do for words of this kind, as sentences (``font_lacks``)."""
        files = self.files(role)
        return core.font_lacks(role, kind, {slot: self._axes(files[slot]) if files[slot] else None for slot in core.FONT_SLOTS})

    def run_file(self, role, kind, weight=None):
        """The file that draws a run, as its slot and its name (``run_slot``): the one place that chooses it."""
        files = self.files(role)
        slot = core.run_slot(kind, weight, bool(files["italic"]), bool(files["bold"]))
        return slot, files[slot]

    def lacking(self, role, kind, text, weight=None):
        """The slot of the file that draws a run, and which characters of its text that file does not have."""
        slot, name = self.run_file(role, kind, weight)
        self._axes(name)                                    # reads the file when that was not done yet
        return slot, core.chars_lacking(text, self._read[name][2])

    def get(self, role, px, weight=None, italic=False):
        """The Pillow font of a role at a size. Without an italic or bold file the regular one is used."""
        return self._sized(self.run_file(role, "italic" if italic else "text", weight)[1], px, weight)

    def _sized(self, name, px, weight):
        axes = self._axes(name)
        if axes is None:                                    # only the pack's own font can be missing here
            raise ValueError(f'The font file "{name}" of the pack is missing or cannot be read.')
        key = (name, max(1, round(px)), weight if core.WEIGHT_AXIS in axes else None)
        if key in self._cache:
            self._cache[key] = self._cache.pop(key)
        else:
            self._cache[key] = self._open(*key, axes)
            self._kept += self._read[name][1]
            while self._kept > self.budget and len(self._cache) > LEAST_FONTS:
                oldest = next(iter(self._cache))
                del self._cache[oldest]
                self._kept -= self._read[oldest[0]][1]
        return self._cache[key]

    def _open(self, name, size, weight, axes):
        # From its path, never from the bytes: Pillow copies those for every size, 11 GB for 512 sizes of a font of 22 MB.
        try:
            font = ImageFont.truetype(self._there[name], size)
        except OSError as e:                                # it was there at the start of the run
            raise ValueError(f'The font file "{name}" cannot be read any more.') from e
        if weight:
            _set_weight(font, weight, axes)
        return font

    def run_font(self, role, kind, px, weight=None):
        """The font of a run: ``bold`` at weight 700 or the field's own if that is larger, ``italic`` from the
        italic file, ``both`` from the italic file at the weight of bold, ``text`` as it is. A role without an italic
        file draws ``both`` as ``bold``: it can have a bold file."""
        name, weight = self.run_file(role, kind, weight)[1], weight or core.REGULAR_WEIGHT
        if kind in ("bold", "both"):
            weight = max(core.BOLD_WEIGHT, weight)
        return self._sized(name, px, weight)

    def measure(self, role, weight=None):
        """A measuring function ``(kind, text, px) -> width`` for ``fit_line`` and ``fit_block``, with the kinds of
        ``run_font``. A tab is as wide as the blank that is drawn for it."""
        widths = {}                 # breaking a line asks for the same word several times

        def width(kind, text, px):
            text = text.replace("\t", " ")
            key = (kind, text, px)
            if key not in widths:
                widths[key] = self.run_font(role, kind, px, weight).getlength(text)
            return widths[key]
        return width


# ---------- pictures ----------
def _to_rgba(image):
    """Any picture as RGBA, with its EXIF rotation applied."""
    image = ImageOps.exif_transpose(image)
    if image.mode.startswith("I;16"):           # 16-bit greyscale: a plain convert would cut it off at 255
        image = Image.fromarray((np.asarray(image) // 256).astype(np.uint8))
    elif image.mode == "CMYK":
        image = image.convert("RGB")
    return image.convert("RGBA")


def _open_picture(path):
    try:
        with Image.open(path) as image:
            return _to_rgba(image)
    except (OSError, SyntaxError, ValueError, struct.error, Image.DecompressionBombError) as e:      # struct: broken EXIF data
        raise ValueError(f'The picture "{os.path.basename(path)}" cannot be read: {e}.') from e


def _find_by_stem(folder, name):
    """The picture in ``folder`` whose name without ending is ``name``, or ``None``."""
    if not name or not os.path.isdir(folder):
        return None
    for file in sorted(os.listdir(folder)):
        stem, ending = os.path.splitext(file)
        if stem == name and ending.lower() in core.PICTURE_EXTS:
            return os.path.join(folder, file)
    return None


def folders_of(deck, input_dir):
    """The folders of a deck for ``Pictures``: ``{column: {"dir": absolute path, "files": [...]}}``.

    ``input_dir`` is ComfyUI's input folder. Raises ``ValueError`` for a folder or a file that lies elsewhere.
    """
    folders = {}
    for column, part in (deck.get("pictures") or {}).items():
        for file in part["files"]:
            core.safe_subpath(input_dir, part["subfolder"], file["name"])
        folders[column] = {"dir": core.safe_subpath(input_dir, part["subfolder"]), "files": part["files"]}
    return folders


class PictureProblem(ValueError):
    """A picture of a deck's folder that is listed and cannot be used, as a sentence. The card is made without it."""


class Pictures:
    """Where a card's pictures come from: wired ones first, then the deck's folders, then the pack's samples.

    ``wired`` maps a column to a picture; it goes to every card drawn with this object. ``folders`` comes from
    ``folders_of``; its part ``icons`` holds the icons. A file of a folder that is not there or is no picture raises
    ``PictureProblem``; a sample that cannot be read is a broken pack and stops the run.
    """

    def __init__(self, wired=None, folders=None, samples_dir=None):
        self.wired = dict(wired or {})
        self.folders = dict(folders or {})
        self.samples_dir = samples_dir
        self._icons = {}

    def _from_folder(self, column, name):
        folder = self.folders.get(column)
        file = core.find_picture(folder["files"], name) if folder else None
        if file is None:
            return None
        path = os.path.join(folder["dir"], file["name"])
        if not os.path.isfile(path):
            raise PictureProblem(f'the copy of "{name}" is missing in ComfyUI\'s input folder')
        try:
            return _open_picture(path)
        except Exception as e:                              # Pillow raises errors of many kinds for damaged files
            word = {"frame": "frames", "icons": "icons"}.get(column, "art")
            raise PictureProblem(f'"{name}" in the {word} folder cannot be read as a picture') from e

    def _sample(self, folder, name):
        path = _find_by_stem(os.path.join(self.samples_dir, folder), name) if self.samples_dir else None
        return _open_picture(path) if path else None

    def get(self, column, name):
        """The picture for a column's value as an RGBA picture, or ``None``."""
        if self.wired.get(column) is not None:
            return _to_rgba(self.wired[column])
        found = self._from_folder(column, name)
        return found if found is not None else self._sample("frames" if column == "frame" else "art", name)

    def icon(self, name):
        """The icon of a name as an RGBA picture, or ``None``."""
        if name not in self._icons:
            try:
                found = self._from_folder("icons", name)
            except PictureProblem as problem:               # kept as well: a deck asks for its icons many times
                found = problem
            self._icons[name] = found if found is not None else self._sample("icons", name)
        icon = self._icons[name]
        if isinstance(icon, PictureProblem):
            raise PictureProblem(str(icon))
        return icon


# ---------- shapes ----------
def _round_mask(width, height, radius):
    """A filled mask with smooth round corners (Pillow draws them with steps, so they are made bigger first)."""
    mask = Image.new("L", (width, height), 255)
    r = min(round(radius), width // 2, height // 2)
    if r > 0:
        big = Image.new("L", (r * 8, r * 8), 0)
        ImageDraw.Draw(big).ellipse((0, 0, r * 8 - 1, r * 8 - 1), fill=255)
        disc = big.resize((r * 2, r * 2), Image.BOX)
        for x, y in ((0, 0), (r, 0), (0, r), (r, r)):
            mask.paste(disc.crop((x, y, x + r, y + r)), (x and width - r, y and height - r))
    return mask


def _filled(size, colour, mask):
    """A layer of one colour behind a mask; the colour's own transparency counts too."""
    layer = Image.new("RGBA", size, colour)
    layer.putalpha(mask.point([round(v * colour[3] / 255) for v in range(256)]))
    return layer


def _gradient(width, height, angle, stops):
    """A linear gradient as CSS draws it: 0 degrees runs up, 90 to the right, 180 down."""
    turn = math.radians(angle)
    dx, dy = math.sin(turn), -math.cos(turn)
    length = abs(width * dx) + abs(height * dy)
    x = (np.arange(width, dtype=np.float32) + 0.5 - width / 2) * dx
    y = (np.arange(height, dtype=np.float32) + 0.5 - height / 2) * dy
    t = (x[None, :] + y[:, None]) / length + 0.5
    places = [place for _, place in stops]
    # Colours are mixed with their transparency multiplied in, so a see-through stop adds no grey.
    alpha = np.interp(t, places, [c[3] for c, _ in stops])
    channels = [np.interp(t, places, [c[i] * c[3] / 255 for c, _ in stops]) * 255 / np.maximum(alpha, 1e-6)
                for i in range(3)]
    pixels = np.stack([*channels, alpha], axis=-1)
    return Image.fromarray(np.clip(np.rint(pixels), 0, 255).astype(np.uint8))


def _fill_layer(width, height, fill, mask=None):
    fill = core.parse_fill(fill)
    if fill["kind"] == "solid":
        return _filled((width, height), fill["colour"], mask or Image.new("L", (width, height), 255))
    layer = _gradient(width, height, fill["angle"], fill["stops"])
    if mask is not None:
        layer.putalpha(ImageChops.multiply(layer.getchannel("A"), mask))
    return layer


def _over(canvas, layer, x, y):
    """Lay ``layer`` over ``canvas`` at a place that may lie partly or wholly outside of it."""
    left, top = max(0, x), max(0, y)
    right, bottom = min(canvas.width, x + layer.width), min(canvas.height, y + layer.height)
    if left < right and top < bottom:
        canvas.alpha_composite(layer.crop((left - x, top - y, right - x, bottom - y)), (left, top))


# ---------- one card ----------
def _number(field, key, default):
    """A number of a field; the default only when the key is missing or null, never because the number is 0."""
    value = field.get(key)
    return default if value is None else value


def _list_cols(field):
    """The widths of the three columns of a list as parts of its box: missing ones share the rest of 1."""
    cols = field.get("cols")
    if cols is None:
        return list(LIST_COLS)
    cols = cols[:3]
    missing = 3 - len(cols)
    if missing:
        cols = cols + [max(0.0, 1 - sum(cols)) / missing] * missing
    total = sum(cols)
    return [c / total for c in cols] if total > 1 else cols


class _Card:
    """Draws the fields of one card. Each ``draw_<kind>`` returns a layer and how far it reaches out of the box."""

    def __init__(self, layout, card, pictures, dpi, fonts):
        self.layout, self.card, self.pictures = layout, card, pictures
        self.size = core.card_px(layout, dpi)
        self.k = (dpi or layout["size"]["dpi"]) / 300           # sizes inside a field are given for 300 dpi
        self.fonts = fonts
        self.warnings = []
        self.field = {}
        self.lacks = {}             # of the field: (role, slot) -> the characters its words use and that file does not have

    # ----- helpers -----
    def warn(self, kind, message):
        field = self.field
        name = field.get("name") or field.get("label") or field.get("takes") or field["kind"]
        warning = {"field": name, "kind": kind, "message": message}
        if warning not in self.warnings:
            self.warnings.append(warning)

    def warn_text(self, words, kind="text"):
        field = self.field
        self.warn(kind, f'"{field.get("name") or field.get("label") or field.get("takes")}" {words}')

    def shown_text(self):
        """What the field says for this card, without what lies behind the most characters a field shows."""
        text = core.field_text(self.field, self.card)
        if len(text) > core.MOST_SHOWN:
            self.warn_text(f"is longer than {core.MOST_SHOWN} characters - the rest is left out")
        return text[:core.MOST_SHOWN]

    def warn_no_room(self):
        """For a field whose box has no width or height: what the card says there is missing on it."""
        if self.field["kind"] in WORD_KINDS and core.field_filled(self.field, self.card):
            self.warn_text("is too long for its box")

    def warn_outside(self):
        """For a field that does not touch the card: what the card says there is missing on it."""
        if self.field["kind"] in WORD_KINDS and core.field_filled(self.field, self.card):
            self.warn_text("lies outside the card", "layout")

    def role(self, *wanted):
        """The font role of the field, else the first of ``wanted`` the layout has, else its first role."""
        roles = self.layout["fonts"]
        named = self.field.get("font")
        if named or not roles:
            return named or "body"
        return next((r for r in wanted if r in roles), next(iter(roles)))

    def colour(self, default="#222222"):
        return core.parse_colour(core.pick(self.field.get("colorBy"), self.card, self.field.get("color") or default))

    def text_layer(self, w, h, colour):
        """An empty layer in the text's own colour, so the soft edges of the letters do not turn grey."""
        layer = Image.new("RGBA", (w, h), (*colour[:3], 0))
        return layer, ImageDraw.Draw(layer)

    def note_run(self, role, kind, text, weight):
        """Before a run is drawn: say what the fonts of its role cannot do for marked words, which are drawn as near to it as
        they can be, and keep the characters its file does not have."""
        for problem in self.fonts.lacks(role, kind):
            self.warn("font", problem)
        self.note_chars(role, kind, text, weight)

    def note_chars(self, role, kind, text, weight=None):
        """Keep which characters of a text that is drawn the file that draws it does not have, for ``say_lacking``."""
        slot, lacking = self.fonts.lacking(role, kind, text, weight)
        if lacking:
            kept = self.lacks.setdefault((role, slot), [])
            kept += [char for char in lacking if char not in kept]

    def say_lacking(self):
        """One sentence per file for the characters the words of the field use and it does not have."""
        for (role, slot), lacking in self.lacks.items():
            self.warn("font", core.lacking_sentence(role, slot, lacking))

    # ----- icons -----
    def number_disc(self, label, d):
        """A number or X of a cost: drawn by code, so it is always readable."""
        layer = _filled((d, d), core.parse_colour(DISC_DARK), _round_mask(d, d, d / 2))
        rim = max(1, round(d * 0.08))
        inner = d - 2 * rim
        if inner > 0:
            _over(layer, _filled((inner, inner), core.parse_colour(DISC_LIGHT), _round_mask(inner, inner, inner / 2)),
                  rim, rim)
        role = next(iter(self.layout["fonts"]), "body")
        self.note_chars(role, "text", label, 800)
        px, _ = core.fit_line(label, d * 0.76, d * 0.62, self.fonts.measure(role, 800))
        font = self.fonts.get(role, px, 800)
        left, top, right, bottom = font.getbbox(label, anchor="ls")
        ImageDraw.Draw(layer).text(((d - left - right) / 2, (d - top - bottom) / 2), label, font=font,
                                   fill=core.parse_colour(DISC_DARK), anchor="ls")
        return layer

    def icon(self, name, d):
        """An icon or number disc ``d`` pixels high, or ``None`` (reported) when there is no such icon."""
        d = max(1, round(d))
        if re.fullmatch(r"[0-9]+|X", name):
            return self.number_disc(name, d)
        try:
            picture = self.pictures.icon(name)
        except PictureProblem as problem:
            self.warn("icon", str(problem))
            return None
        if picture is None:
            self.warn("icon", f'no icon named "{name}"')
            return None
        scale = d / max(picture.size)
        size = tuple(max(1, round(side * scale)) for side in picture.size)
        layer = Image.new("RGBA", (d, d), (0, 0, 0, 0))
        layer.paste(picture.resize(size, Image.LANCZOS), ((d - size[0]) // 2, (d - size[1]) // 2))
        return layer

    # ----- text -----
    def draw_units(self, layer, draw, units, x, base, px, role, weight, colour):
        """Set the units of one line from ``x`` on, standing on ``base``. A tab is a blank, as on the page."""
        measure = self.fonts.measure(role, weight)
        for unit in units:
            kind, text = unit
            if kind == "icon":
                d = max(1, round(px * 0.95))
                icon = self.icon(text, d)
                if icon is not None:
                    _over(layer, icon, round(x + (core.ICON_ADVANCE * px - d) / 2), round(base - d * 0.86))
            else:
                text = text.replace("\t", " ")
                self.note_run(role, kind, text, weight)
                draw.text((x, base), text, font=self.fonts.run_font(role, kind, px, weight), fill=colour, anchor="ls")
            x += core.unit_width(unit, px, measure)

    def baseline(self, role, px, weight, top, height):
        """Where letters stand so that they sit in the middle of a line, as a browser places them."""
        ascent, descent = self.fonts.run_font(role, "text", px, weight).getmetrics()
        return top + (height + ascent - descent) / 2

    def cell(self, layer, draw, text, x, w, h, top, start_px, role, colour, *, kind="text", weight=None, align="left"):
        """One line of plain text in a part of a field."""
        text = " ".join(text.split())
        if not text:
            return
        if w <= 0:
            self.warn_text("is too long for its box")
            return
        measure = self.fonts.measure(role, weight)
        px, shrunk = core.fit_line(text, w, start_px, lambda _, t, p: measure(kind, t, p))
        width = measure(kind, text, px)
        if width > w:
            self.warn_text("is too long for its box")
        elif shrunk:
            self.warn_text("had to shrink a lot")
        self.note_run(role, kind, text, weight)
        x += {"left": 0, "center": (w - width) / 2, "right": w - width}.get(align, 0)
        draw.text((x, self.baseline(role, px, weight, top, h)), text, font=self.fonts.run_font(role, kind, px, weight),
                  fill=colour, anchor="ls")

    def draw_text(self, w, h):
        field, colour = self.field, self.colour()
        align = field.get("align") or "left"
        pad = 0 if align == "center" else min(h * LINE_PAD, w * LINE_PAD_MOST)
        layer, draw = self.text_layer(w, h, colour)
        self.cell(layer, draw, self.shown_text(), pad, w - 2 * pad, h, 0,
                  h * _number(field, "scale", 0.62), self.role("body"), colour, kind="italic" if field.get("italic") else "text",
                  weight=field.get("weight"), align=align)
        return layer, 0

    def draw_textblock(self, w, h):
        field, colour = self.field, self.colour()
        role, weight = self.role("body"), field.get("weight")
        layer, draw = self.text_layer(w, h, colour)
        text = self.shown_text()
        paragraphs = core.split_paragraphs(text)
        pad = BLOCK_PAD * self.size[0]
        inner_w, inner_h = w - 2 * pad, h - 2 * pad
        if not paragraphs or not text.strip():                          # also a lone non-breaking space
            return layer, 0
        if inner_w <= 0 or inner_h <= 0:
            self.warn_text("is too long for its box")
            return layer, 0
        measure = self.fonts.measure(role, weight)
        most = _number(field, "max", 30)
        least = _number(field, "min", min(14, most))
        block = core.fit_block(paragraphs, inner_w, inner_h, most * self.k, least * self.k, 0.25 * self.k, measure)
        px, lines = block["px"], block["lines"]
        widths = [core.line_width(line["units"], px, measure) for line in lines]
        if not block["fits"]:
            self.warn_text("is too long for its box")
        y = pad + max(0.0, (inner_h - core.block_height(lines, paragraphs, px)) / 2)
        line_h = core.LINE_HEIGHT * px
        before = None
        for line, width in zip(lines, widths):
            at = line["paragraph"]
            if before is not None and at != before:
                gap = core.paragraph_gap(paragraphs[at], px)
                if paragraphs[at]["flavour"]:
                    rule_y = y + gap / 2
                    draw.line((w * 0.3, rule_y, w * 0.7, rule_y), fill=(*colour[:3], round(colour[3] * 0.4)),
                              width=max(1, round(self.k * 1.5)))
                y += gap
            before = at
            x = pad + {"center": (inner_w - width) / 2, "right": inner_w - width}.get(field.get("align"), 0)
            self.draw_units(layer, draw, line["units"], x, self.baseline(role, px, weight, y, line_h), px, role, weight,
                            colour)
            y += line_h
        return layer, 0

    # ----- the other kinds -----
    def draw_picture(self, w, h):
        field = self.field
        column, name = field.get("takes") or "", core.field_text(field, self.card).strip()
        try:
            picture = self.pictures.get(column, name)
        except PictureProblem as problem:
            self.warn("picture", str(problem))
            return None, 0
        fill = field.get("fit") == "fill"
        if picture is None:
            if name:
                folder = "frames" if column == "frame" else "art"
                self.warn("picture", f'"{name}" is not in the {folder} folder')
            elif not fill:
                self.warn("picture", f'no picture for "{column or "picture"}"')
            return None, 0
        if fill:
            shown = picture.resize((w, h), Image.LANCZOS)
        else:
            problem = core.place_problem(field, self.card, self.layout)
            if problem:
                self.warn("place", problem)                             # it has its picture: no "picture" is missing
            part = core.cover_box(*picture.size, w, h, core.place_of(field, self.card, self.layout))
            shown = picture.resize((w, h), Image.LANCZOS, box=part)
        line_w = _number(field, "lineW", 1.5)
        if not field.get("line") or not line_w:
            return shown, 0
        out = max(1, round(line_w * self.k))                            # the line runs around the box, not over the picture
        layer = Image.new("RGBA", (w + 2 * out, h + 2 * out), core.parse_colour(field["line"]))
        layer.paste((0, 0, 0, 0), (out, out, out + w, out + h))
        layer.alpha_composite(shown, (out, out))
        return layer, out

    def draw_icons(self, w, h):
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        runs = core.parse_runs(self.shown_text())
        names = [text for kind, text in runs if kind == "icon"]
        # What is not an icon, as it stands apart ("3{ember}4" -> "3 4"). Braces alone are no mistake: a layout
        # may put them around a column, "{[cost]}", and the column may be empty or bring braces of its own.
        loose = " ".join(" ".join(_EMPTY_BRACES.sub(" ", text).replace("{", " ").replace("}", " ")
                                  for kind, text in runs if kind != "icon").split())
        if loose:                                                       # "3 ember" draws nothing: say so
            self.warn("icon", f'"{loose}" is not in braces - write an icon as {{ember}}, a number as {{3}}')
        if not names:
            return layer, 0
        d, gap = h * 0.92, h * 0.92 * 0.08
        total = len(names) * d + (len(names) - 1) * gap
        if total > w:                                                   # a long cost gets smaller instead of being cut
            d, gap, total = d * w / total, gap * w / total, w
        x = {"right": w - total, "center": (w - total) / 2}.get(self.field.get("align"), 0)
        for name in names:
            icon = self.icon(name, d)
            if icon is not None:
                _over(layer, icon, round(x), round((h - icon.height) / 2))
            x += d + gap
        return layer, 0

    def draw_statbar(self, w, h):
        field, grey = self.field, core.parse_colour("#333333")
        value = self.shown_text().strip()
        part = core.stat_part(value)
        if part is None:
            part = 0.0
            if value:
                self.warn_text("is not a number from 0 to 100", "value")
        layer, draw = self.text_layer(w, h, grey)
        role, px = self.role("sans", "body"), h * 0.5
        label_w, number_w, gap = w * 0.34, w * 0.14, w * 0.03
        self.cell(layer, draw, field.get("label") or "", 0, label_w, h, 0, px, role, grey, weight=core.BOLD_WEIGHT)
        self.cell(layer, draw, value, w - number_w, number_w, h, 0, px, role, grey, weight=core.BOLD_WEIGHT, align="right")
        track_w, track_h = round(w - label_w - number_w - 2 * gap), max(1, round(h * 0.46))
        if track_w > 0:
            x, y = round(label_w + gap), (h - track_h) // 2
            mask = _round_mask(track_w, track_h, track_h / 2)
            _over(layer, _filled((track_w, track_h), core.parse_colour("#00000022"), mask), x, y)
            fill_w = round(track_w * part)
            if fill_w > 0:
                bar = Image.new("L", (track_w, track_h), 0)
                bar.paste(_round_mask(fill_w, track_h, track_h / 2), (0, 0))
                _over(layer, _filled((track_w, track_h), self.colour("#777777"), ImageChops.multiply(bar, mask)), x, y)
        return layer, 0

    def draw_list(self, w, h):
        field, colour = self.field, self.colour()
        role, weight = self.role("body"), field.get("weight")
        layer, draw = self.text_layer(w, h, colour)
        rows = [row for row in self.shown_text().splitlines() if row.strip()]
        if not rows:
            return layer, 0
        cols = _list_cols(field)
        row_h = h / len(rows)
        px = h / max(2, len(rows)) * 0.3
        measure = self.fonts.measure(role, weight)
        for i, row in enumerate(rows):
            top = i * row_h
            cells = [c.strip() for c in row.split("|")]
            if any(cells[3:]):                                          # a row has three cells; more would vanish
                self.warn_text("has a row with more than three cells", "value")
            cells = (cells + ["", "", ""])[:3]
            units = core.parse_runs(cells[0])
            size, shrunk = core.fit_line(cells[0], cols[0] * w, px, lambda _, t, p: core.line_width(units, p, measure))
            if core.line_width(units, size, measure) > cols[0] * w:
                self.warn_text("is too long for its box")
            elif shrunk:
                self.warn_text("had to shrink a lot")
            self.draw_units(layer, draw, units, 0, self.baseline(role, size, weight, top, row_h), size, role, weight, colour)
            self.cell(layer, draw, cells[1], cols[0] * w, cols[1] * w, row_h, top, px, role, colour, weight=core.BOLD_WEIGHT)
            self.cell(layer, draw, cells[2], (cols[0] + cols[1]) * w, cols[2] * w, row_h, top, px * 1.3, role, colour,
                      weight=800, align="right")
            if i:
                thin = max(1, round(self.k))
                _over(layer, Image.new("RGBA", (w, thin), (0, 0, 0, 51)), 0, round(top))
        return layer, 0

    def draw_shape(self, w, h):
        field = self.field
        radius = _number(field, "radius", 0) / 100 * self.size[0]
        mask = _round_mask(w, h, radius)
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        fill = core.pick(field.get("fillBy"), self.card, field.get("fill") or ("#555555" if field.get("fillBy") else ""))
        if fill:
            layer.alpha_composite(_fill_layer(w, h, fill, mask))
        border_w = _number(field, "borderW", 2)
        if field.get("border") and border_w:
            line = max(1, round(border_w * self.k))
            ring = mask
            if w > 2 * line and h > 2 * line:
                hole = Image.new("L", (w, h), 0)
                hole.paste(_round_mask(w - 2 * line, h - 2 * line, max(0, radius - line)), (line, line))
                ring = ImageChops.subtract(mask, hole)
            layer.alpha_composite(_filled((w, h), core.parse_colour(field["border"]), ring))
        return layer, 0

    # ----- the whole card -----
    def draw_field(self, canvas, field):
        self.field, self.lacks = field, {}
        x, y, w, h = field["box"]
        if w <= 0 or h <= 0:
            self.warn_no_room()
            return
        if w * h > MAX_FIELD_AREA or max(map(abs, field["box"])) > 100:
            raise ValueError(f'The box of the field "{field.get("name") or field.get("takes") or field["kind"]}" is far '
                             "bigger than the card - its numbers are parts of the card, 0 to 1.")
        left, top = round(x * self.size[0]), round(y * self.size[1])
        right, bottom = round((x + w) * self.size[0]), round((y + h) * self.size[1])
        if right <= left or bottom <= top:
            self.warn_no_room()
            return
        try:
            layer, out = getattr(self, "draw_" + field["kind"])(right - left, bottom - top)
        except OSError:                     # out of a font: pictures and icons have their own errors, see Pictures
            if field["kind"] not in WORD_KINDS:
                raise
            self.warn_text("cannot be drawn with its font, so the field is left empty", "font")
            layer = None
        self.say_lacking()
        if layer is None:
            return
        turn = _number(field, "rotate", 0) % 360
        if turn:
            layer = layer.rotate(-turn, Image.BICUBIC, expand=True)
            left += round((right - left - layer.width) / 2)
            top += round((bottom - top - layer.height) / 2)
        else:
            left, top = left - out, top - out
        if left >= self.size[0] or top >= self.size[1] or left + layer.width <= 0 or top + layer.height <= 0:
            self.warn_outside()                                         # where it ends up, turned or not
            return
        _over(canvas, layer, left, top)

    def draw(self, corners):
        canvas = Image.new("RGBA", self.size, (255, 255, 255, 255))
        canvas.alpha_composite(_fill_layer(*self.size, self.layout["background"]))
        for field in self.layout["fields"]:
            if core.field_shown(field, self.card):
                self.draw_field(canvas, field)
        if corners == "round":
            radius = self.layout["size"]["corner_mm"] / 25.4 * self.k * 300
            canvas.putalpha(_round_mask(*self.size, radius))
        return canvas


def _with_bleed(picture, bleed):
    """The card with its own edge mirrored outwards by ``bleed`` pixels on every side.

    What lies d pixels inside the cut line is seen again d pixels outside it, also when the bleed is wider
    than the card. The card itself stays as it is, in the middle.
    """
    around = (bleed, bleed)
    return Image.fromarray(np.pad(np.asarray(picture), (around, around, (0, 0)), mode="symmetric"))


def render_card(layout, card, pictures, *, dpi=None, corners="square", font_dirs=None, edge="cut", fonts=None):
    """Draw one card. Returns the RGBA picture and what is wrong with it.

    ``layout`` comes from ``read_layout``, ``pictures`` is a ``Pictures``. ``corners="round"`` cuts the
    card with the layout's corner radius. ``edge="bleed"`` adds the layout's bleed on every side: the same
    card with its own edge mirrored outwards. A warning is ``{"field", "kind", "message"}`` with the kinds
    text, picture, icon, font, place (a placing that cannot be read), value (a value the field cannot show) and layout (a box
    that is not on the card); the card is made anyway.

    ``fonts`` is the ``Fonts`` of a run that makes several cards: its ``notes`` stay with it. Without one the card opens its
    fonts from ``font_dirs`` by itself, and the notes are warnings of the card.
    """
    if edge == "bleed" and corners == "round":
        raise ValueError('A card with bleed is cut later, so it has square corners. Choose "square", or make it at cut size.')
    own = Fonts(layout, font_dirs or [PACK_FONT_DIR]) if fonts is None else None
    job = _Card(layout, card, pictures, dpi, fonts or own)
    picture = job.draw(corners)
    if own:
        job.warnings += [{"field": "", "kind": "font", "message": note} for note in own.notes]
    if edge == "bleed":
        picture = _with_bleed(picture, core.bleed_px(layout, dpi))
    return picture, job.warnings


def render_sketch(layout):
    """The layout as flat areas, for an image model: the panels of the frame on a plain ground, without any text. RGB."""
    def colour(text):
        return core.parse_colour(text)[:3]

    width, height = card_frame.sketch_size(layout)
    sketch = Image.new("RGB", (width, height), colour(card_frame.SKETCH_GROUND))
    draw = ImageDraw.Draw(sketch)
    for panel in card_frame.frame_panels(layout):
        x, y, w, h = panel["box"]
        left, top, right, bottom = round(x * width), round(y * height), round((x + w) * width), round((y + h) * height)
        if right > left and bottom > top:                               # Pillow counts the last pixel in
            line_w = card_frame.badge_line(right - left, bottom - top) if panel["kind"] == "badge" else 0
            line = {"outline": colour(card_frame.SKETCH_LINE), "width": line_w} if line_w else {}
            draw.rectangle((left, top, right - 1, bottom - 1), fill=colour(card_frame.SKETCH_COLOURS[panel["kind"]]), **line)
    return sketch


def report_lines(cards, warnings, places=None):
    """One line per card: a tick and its name, or a warning sign, its name and what is wrong.

    ``places`` are the places of the cards in their deck, counted from 0, when they are not all of it.
    """
    lines = []
    for i, card, found in zip(range(len(cards)) if places is None else places, cards, warnings):
        label = core.card_label(card, i)
        lines.append(f"\u26A0 {label}: {', '.join(w['message'] for w in found)}" if found else f"\u2713 {label}")
    return lines
