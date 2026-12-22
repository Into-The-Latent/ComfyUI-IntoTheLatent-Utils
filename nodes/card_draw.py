# Card Maker drawing — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# Draws a finished card with Pillow from a layout and a card (nodes/card_core.py reads both files and
# fits the text). No ComfyUI import and no AI: text set in a font stays sharp, is the same on every
# card and can be changed any time. The node is in nodes/card_nodes.py.
import os

from PIL import ImageFont

CARDS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "web", "cards"))

REGULAR_WEIGHT = 400
BOLD_WEIGHT = 700


def _set_weight(font, weight):
    """Set the weight axis of a variable font. A static font has none and stays as it is.

    The axes go by name: Inter has an optical size in front of its weight, and the weight given as the
    only value would be taken for that. The other axes keep the font's default.
    """
    try:
        axes = font.get_variation_axes()
        names = [str(a.get("name") or b"", "ascii", "replace") if isinstance(a.get("name") or b"", bytes)
                 else a["name"] for a in axes]
        if len(axes) > 1 and "Weight" not in names:
            return
        at = names.index("Weight") if "Weight" in names else 0
        font.set_variation_by_axes([weight if i == at else a["default"] for i, a in enumerate(axes)])
    except (OSError, AttributeError, NotImplementedError):
        pass


class Fonts:
    """The fonts of a layout: its roles (``title``, ``body``, ...) looked up in ``font_dirs``."""

    def __init__(self, layout, font_dirs):
        self.roles = layout["fonts"]
        self.font_dirs = list(font_dirs)
        self._cache = {}

    def _path(self, role, style):
        files = self.roles.get(role)
        if files is None:
            raise ValueError(f'The font role "{role}" is not among the "fonts" of the card layout.')
        name = files.get(style) or files.get("regular") or ""
        if name and os.path.basename(name) == name:
            for folder in self.font_dirs:
                path = os.path.join(folder, name)
                if os.path.isfile(path):
                    return path
        raise ValueError(f'The font of the role "{role}" is missing: there is no font file "{name}".')

    def has_italic(self, role):
        return bool((self.roles.get(role) or {}).get("italic"))

    def get(self, role, px, weight=None, italic=False):
        """The Pillow font of a role at a size. Without an italic or bold file the regular one is used."""
        style = "italic" if italic else "bold" if weight and weight >= 600 else "regular"
        path = self._path(role, style)
        key = (path, max(1, round(px)), weight)
        if key not in self._cache:
            try:
                font = ImageFont.truetype(path, key[1])
            except OSError as e:
                raise ValueError(f'The font file "{os.path.basename(path)}" of the role "{role}" '
                                 "cannot be read.") from e
            if weight:
                _set_weight(font, weight)
            self._cache[key] = font
        return self._cache[key]

    def run_font(self, role, kind, px, weight=None):
        """The font of a run: ``bold`` at weight 700, ``italic`` from the italic file, ``text`` as it is."""
        if kind == "bold":
            return self.get(role, px, BOLD_WEIGHT)
        return self.get(role, px, weight or REGULAR_WEIGHT, italic=kind == "italic")

    def measure(self, role, weight=None):
        """A measuring function ``(kind, text, px) -> width`` for ``fit_line`` and ``fit_block``."""
        def width(kind, text, px):
            return self.run_font(role, kind, px, weight).getlength(text)
        return width
