# Card Maker core — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# Pure (comfy-free, Pillow-free) logic of the card nodes: reading layout and deck files, the columns and the font files a
# layout uses, decks as CSV, the cards a run makes, the pictures of a deck's folders and how they sit in their
# boxes, the file names of finished cards, where cards and cut marks lie on a printed page, units and the file of own
# sizes, colours and fills, text runs, and fitting text into a box. Standard library only.
# Mirrored in web/js/card_core.js - keep the two in sync. The drawing is in nodes/card_draw.py.
# What a font file can do is read from its bytes: font_axes, font_chars. chars_lacking, char_name and lacking_sentence say which
# characters of a text it does not have, run_slot which file of a role draws a run.
#
# The file formats are specified in docs/issues/2026-12-22-card-maker-1-composer.md. A broken file raises
# ValueError with one readable sentence that names the part and the reason.
import copy
import json
import math
import os
import re
import string
import struct
import unicodedata

LAYOUT_FORMAT = "itl-card-layout"
DECK_FORMAT = "itl-card-deck"
SIZES_FORMAT = "itl-card-sizes"
FORMAT_VERSION = 1

KINDS = ("text", "textblock", "picture", "icons", "statbar", "list", "shape")
ICON_ADVANCE = 1.07         # an icon in a text is this many em wide, the space around it included

LINE_HEIGHT = 1.2           # of a text block, in em
PARAGRAPH_GAP = 0.45        # between two paragraphs, in em
FLAVOUR_GAP = 0.8           # on top of that before a flavour paragraph, in em: room for the rule above it
SMALLEST_LINE_PX = 4        # a single line is never set smaller
_JUMP_TO_PX = 64            # fit_line skips no size below this one

# The keys of a field the drawing reads, by the type it needs. Keys that are missing or null use their default.
_NUMBER_KEYS = ("weight", "scale", "max", "min", "lineW", "borderW", "radius", "rotate")
_TEXT_KEYS = ("name", "takes", "showIf", "font", "align", "color", "label", "fit", "line", "fill", "border", "place")
_BY_KEYS = ("colorBy", "fillBy")
_COLOUR_KEYS = ("color", "line", "border", "colorBy")       # read by parse_colour
_FILL_KEYS = ("fill", "fillBy")                             # read by parse_fill
_MOST_TEXT_PX = 500         # the largest "max" and "min" of a text block
_TEXT_SIZE = (f"above 0 and at most {_MOST_TEXT_PX}", lambda v: 0 < v <= _MOST_TEXT_PX)
_LINE_SIZE = ("from 0 to 200", lambda v: 0 <= v <= 200)
_RANGES = {
    "scale": ("above 0 and at most 2 - it is the text size as a part of the box height", lambda v: 0 < v <= 2),
    "weight": ("from 1 to 1000", lambda v: 1 <= v <= 1000),
    "max": _TEXT_SIZE, "min": _TEXT_SIZE, "lineW": _LINE_SIZE, "borderW": _LINE_SIZE,
    "radius": ("from 0 to 100", lambda v: 0 <= v <= 100),
}

_MOST_MM = 2000             # the longest side of a card
_MOST_DPI = 2400
_MOST_BOX = 4               # how far the numbers of a box go, up and down: they are parts of the card
_MOST_FIELDS = 200
_MOST_FONT_ROLES = 50       # of one layout
_MOST_FONT_NAME = 200       # characters of a font role's name and of the name of one of its files
FONT_SLOTS = ("regular", "italic", "bold")     # the files a font role can have
WEIGHT_AXIS = "wght"        # the axis of a variable font that makes it bolder
# The font files in web/cards/fonts/: a page cannot list that folder.
PACK_FONTS = ("BebasNeue-Regular.ttf", "Cinzel[wght].ttf", "EBGaramond-Italic[wght].ttf", "EBGaramond[wght].ttf",
              "Inter[opsz,wght].ttf")
FALLBACK_FONT = "EBGaramond[wght].ttf"          # draws a role whose own font is not there
_FONT_HEADS = (b"\x00\x01\x00\x00", b"OTTO", b"true")         # how a file with one font begins
_MOST_FONT_TABLES = 512
_MOST_FONT_AXES = 64
# The tables of characters for Unicode a font can have, in the order FreeType (which draws for Pillow) takes them: the two for
# all of Unicode, then the others from the last in a font's list to the first.
_CHAR_TABLES = ((3, 10), (0, 4), (3, 1), (0, 6), (0, 3), (0, 2), (0, 1), (0, 0))
_SYMBOL_TABLE = (3, 0)      # a TrueType font with this one and none for Unicode draws no text
_MOST_CODE = 0x10FFFF
MOST_CHARS_NAMED = 8        # characters a sentence names; the rest is counted
# Code points that a sentence names as U+XXXX: a reader would not see them, or they would join their neighbours.
_UNSEEN = ((0x00, 0x20), (0x7F, 0xA0), (0xAD, 0xAD), (0x300, 0x36F), (0x2000, 0x200F), (0x2028, 0x202F), (0x205F, 0x206F),
           (0x20D0, 0x20FF), (0x3000, 0x3000), (0xD800, 0xF8FF), (0xFE00, 0xFE0F), (0xFEFF, 0xFEFF), (0xFFF0, 0xFFFF), (0xE0000, 0x10FFFF))
REGULAR_WEIGHT, BOLD_WEIGHT = 400, 700
BOLD_FROM = 600             # the weight from which on the bold file of a role draws
_LONG_KEYS = ("takes", "showIf", "label", "name")
_MOST_CHARS = 2000          # of the texts above; more is no name and no pattern, and takes long to read
MOST_SHOWN = 4000           # characters of a card that a field shows; the drawing leaves out the rest and says so

# A deck can come from a file or from another node; more than this is typed by no one and only makes the page stand still.
MOST_CARDS = 5000
MOST_COLUMNS = 200          # of one card
MOST_COLUMN_NAME = 200      # characters
MOST_VALUE = 100_000        # characters of one text of a card

MAKE = ("all cards", "only the chosen card")                # what a run of the Composer makes

PICTURE_EXTS = (".png", ".jpg", ".jpeg", ".webp")           # in any case
MOST_PICTURES = 2000        # of one folder of a deck
_MOST_FOLDERS = 20          # of a deck: one per picture column, and the icons
_MOST_FOLDER_NAME = 200     # characters
_MOST_PICTURE_NAME = 200
_MOST_WHOLE = 2 ** 53 - 1   # the largest whole number a browser holds exactly

DEFAULT_PLACE = (50.0, 45.0, 100.0)     # of a picture in its box: across, down and zoom in percent. A little above the middle
_MOST_ZOOM = 300.0
_PLACE_END = "_place"       # the column with the placing of a card's picture is the picture's column with this at its end

DEFAULT_FILE_NAME = "[id]_[name]"       # of a finished card: a pattern of columns
MOST_PATTERN = 300          # characters of file_name and of save_to
MOST_FILE_NAME = 120        # characters of a file name without ".png" and the suffix, and of the name of a folder
MOST_FILE_BYTES = 200       # of such a name in UTF-8: most file systems outside Windows hold 255 with all that comes behind it
MOST_SAVE_TO = 200          # characters of the whole folder
MOST_NAME_NOTES = 20        # about names that occur twice; the rest is counted

SIZE_LIMITS_MM = (20.0, 300.0)      # each side of a size a person types or keeps; a layout file may hold others
MOST_SIZES = 100            # of the file of own sizes
MOST_SIZE_NAME = 60         # characters of the name of one
# What no own size can be called, in any case: "Custom" and the standard sizes (STANDARD_SIZES in web/js/card_core.js).
_TAKEN_SIZE_NAMES = ("custom", "poker", "bridge", "tarot", "mini", "square", "jumbo")
_HAIR_MM = 0.01             # boxes are rounded parts of the card: 3 mm in a file may read as 2.9997
_SAFE_KINDS = ("text", "textblock", "list", "icons")        # what must not be cut into
_MOST_BLEED_PX = 100_000    # a wider bleed is a mistake in the file; far too large to make, but still a whole number

PAPERS = {"A4, 210 x 297 mm": (210.0, 297.0), "US Letter, 8.5 x 11 in": (215.9, 279.4), "A3, 297 x 420 mm": (297.0, 420.0)}
CUSTOM_PAPER = "Custom"
MARK_KINDS = ("short marks at the page edge", "a cross at every card corner", "lines across the page", "none")
# The lengths of the print sheet: the standard value, the smallest and the largest. A value outside is held to them.
PRINT_NUMBERS = {"paper_width_mm": (210, 20, 2000), "paper_height_mm": (297, 20, 2000), "margin_mm": (5, 0, 50), "gap_mm": (3, 0, 50),
                 "mark_length_mm": (3, 0.5, 20), "mark_width_mm": (0.25, 0.05, 2)}
MOST_ON_SHEETS = 20_000     # cards on the pages of one run, with their copies
_MARK_AWAY = 0.5            # mm from the cards to a mark at the page edge
_LEAST_MARK = 0.5           # mm: a shorter rest of such a mark is dropped
_SAID_MARK = 1.0            # mm: a mark at the page edge that is shorter than this is worth a word
_COPIES = re.compile(r"[0-9]{1,3}")

_COLUMN = re.compile(r"\[([^\[\]]+)\]")
_HEX = re.compile(r"#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})")
_GRADIENT = re.compile(r"linear-gradient\((.*)\)", re.S)
_ANGLE = re.compile(r"(-?\d+(?:\.\d+)?)deg")
# A mark counts only when a character that is neither a space nor a star stands right inside it, on both sides:
# "2 * 3 * 4" stays as written. Three stars are bold and italic, with no star between them but one that has a blank
# on each side ("***Gain 5 * X.***"): else "***a** b **c***" would be one stretch with its inner stars drawn. A mark ends at the first place it can (the "??"), so two marks
# in a paragraph are two marks. Italic words may hold bold ones (it ends at a single star only) and bold words
# italic ones; what stands in both marks is bold and italic.
# The classes are written out, with no "\s" and no ".", because those differ between Python and JavaScript.
_EDGE = r"[^ \t\u00a0*]"
_BOLD3_SRC = rf"\*\*\*({_EDGE}(?:(?:[^*\n]|(?<=[ \t\u00a0])\*(?=[ \t\u00a0]))*?{_EDGE})??)\*\*\*"
_BOLD_SRC = rf"\*\*({_EDGE}(?:[^\n]*?{_EDGE})??)\*\*"
_ITALIC_SRC = rf"\*({_EDGE}(?:(?:\*\*|[^*\n])*?{_EDGE})??)\*(?!\*)"
_ICON_SRC = r"\{([^{}]*[^{} \t\u00a0][^{}]*)\}"
# The outer marks of a paragraph. A mark of the other kind inside may touch their edge ("**Pay *one***",
# "*She said **no***"), and bold words do not run over another pair of stars ("**Swift. **Deals **2**" has one
# bold word, the 2). Italic is tried before bold, so "***No**, she said.*" is italic with a bold word in it. The
# three patterns above find the inner marks afterwards (_BOLD_IN, _ITALIC_IN).
_OUTER_BOLD_SRC = (rf"\*\*((?:\*(?=[^*\n]*{_EDGE}\*(?!\*)))?{_EDGE}"
                   rf"(?:(?:\*(?!\*)|[^*\n])*?(?:\*{_EDGE}(?:[^*\n]*?{_EDGE})??\*|{_EDGE}))??)\*\*")
_OUTER_ITALIC_SRC = (rf"\*((?:\*\*(?=[^*\n]*{_EDGE}\*\*))?{_EDGE}"
                     rf"(?:(?:\*\*|[^*\n])*?(?:\*\*{_EDGE}(?:[^*\n]*?{_EDGE})??\*\*|{_EDGE}))??)\*(?!\*)")
_MARK = re.compile("|".join((_BOLD3_SRC, _OUTER_ITALIC_SRC, _OUTER_BOLD_SRC, _ICON_SRC)))
_ICON = re.compile(_ICON_SRC)
_BOLD_IN = re.compile(_BOLD3_SRC + "|" + _BOLD_SRC)
_ITALIC_IN = re.compile(_ITALIC_SRC)
_NAME_EDGE = " \t\u00a0"     # what is stripped from an icon's name
_BLANK = " \t"               # what a line can be broken at; a non-breaking space keeps two words together
_WORD = re.compile(r"[^ \t]+[ \t]*|[ \t]+")
_STAT = re.compile(r"[ \t]*(-?[0-9]+(?:[.,][0-9]+)?)[ \t]*")
_NUMBER = re.compile(r"[ \t\u00a0]*(-?(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+))[ \t\u00a0]*")
# A placing: two or three numbers, and between two of them one comma, one semicolon or blanks. A run of blanks can be read in
# one way only, so that a long text which is no placing is refused at once.
_PLACE_NUMBER = r"(-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+))"
_PLACE_GAP = r"(?:[ \t\u00a0]+(?:[,;][ \t\u00a0]*)?|[,;][ \t\u00a0]*)"
_PLACE = re.compile(rf"[ \t\u00a0]*{_PLACE_NUMBER}{_PLACE_GAP}{_PLACE_NUMBER}(?:{_PLACE_GAP}{_PLACE_NUMBER})?[ \t\u00a0]*")
_WHOLE_NAME = re.compile(r"0|[1-9][0-9]*")
_CSV_NAME_EDGE = " \t\r\n\u00a0"                             # what is stripped from the name of a column in a sheet
_MOST_QUOTED = 60                                             # characters of a cell or a name that a sentence shows
_CSV_SEPARATORS = ",;\t"                                      # the first one wins a tie
_CSV_END = {sep: re.compile(rf"[{sep}\r\n]") for sep in ("".join(_CSV_SEPARATORS), *_CSV_SEPARATORS)}
# Uploads write over what is there, so a deck may only name a place that is one of the pictures of a deck.
_SUBFOLDER = re.compile(r"itl_cards/[A-Za-z0-9_-]{1,80}/[A-Za-z0-9_-]{1,80}")
_PIECE = re.compile(r"[0-9]+|[^0-9]")                         # of a name that is sorted
_BRACES = re.compile(r"\{([^{}]*)\}")                         # finds the icons of a long text in one pass
_NO_ICON = re.compile(r"[0-9]+|X|")                           # what stands in braces and is drawn by code, or is nothing
_NO_NAME = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f\ud800-\udfff]')     # what a file name cannot hold on Windows, and half an emoji
_DOTS = re.compile(r"\.{2,}")                                   # ComfyUI shows no file whose name has ".." in it
_GAPS = re.compile(r"([_\- ])[_\- ]+")                          # a run of separators shrinks to its first
_NAME_ENDS = "_- ."                                             # go from both ends of a name: Windows drops a dot there
_DEVICE = re.compile(r"(con|prn|aux|nul|com[0-9]|lpt[0-9])", re.I | re.A)       # no file on Windows can have such a name
# A percent sign is none for a font: ComfyUI decodes a file name that holds one a second time, and "%41" would become an "A".
_NO_FONT_NAME = r'/\\:*?"<>|%\x00-\x1f'
_FONT_FILE = re.compile(rf"[^.{_NO_FONT_NAME}][^{_NO_FONT_NAME}]*\.(?:[tT][tT][fF]|[oO][tT][fF])")
_ASCII_LOWER = str.maketrans(string.ascii_uppercase, string.ascii_lowercase)
_ONLY_DIGITS = re.compile(r"[0-9]+")        # a name that a browser puts before the other keys of an object, or looks like one
_STOP = re.compile(r"(#[0-9a-fA-F]+)(?:\s+(-?\d+(?:\.\d+)?)%)?")


# ---------- small helpers ----------
def half_up(x):
    """The nearest whole number, exact halves up as ``Math.round`` in the browser. Python's own rounds them to even."""
    return math.floor(x + 0.5)


def _load_json(raw, what):
    refused = []

    def refuse(word):           # json.loads reads these three words as numbers; they are no JSON, and a browser stops there
        refused.append(word)
        raise ValueError

    try:
        return json.loads(raw.lstrip("\ufeff"), parse_constant=refuse)
    except json.JSONDecodeError as e:
        raise ValueError(f"{what} is not valid JSON: {e.msg} (line {e.lineno}, column {e.colno}).") from e
    except RecursionError as e:
        raise ValueError(f"{what} is not valid JSON: it is nested too deeply.") from e
    except ValueError as e:     # one of the three words, or Python's own limit for the digits of a whole number
        why = f"{refused[0]} is not a number a file can hold" if refused else "a number in it has too many digits"
        raise ValueError(f"{what} is not valid JSON: {why}.") from e


def _quoted(text):
    """A text from a file as a sentence shows it."""
    return text if len(text) <= _MOST_QUOTED else text[:_MOST_QUOTED] + "..."


def _is_number(value):
    try:
        return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
    except OverflowError:       # a whole number too large for a float; a browser reads it as infinite
        return False


def _as_text(value):
    """A card's value as text: ``None`` is empty, 5 and 5.0 are "5" (as in the browser)."""
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def _check_version(data, what):
    version = data.get("version", FORMAT_VERSION)
    if _is_number(version) and version > FORMAT_VERSION:
        raise ValueError(f"{what} is of version {version}, newer than this pack can read "
                         f"(version {FORMAT_VERSION}) - update ComfyUI-IntoTheLatent-Utils.")


# ---------- layout ----------
def _read_size(size):
    if not isinstance(size, dict):
        size = {}
    out = {**size}
    for key in ("width_mm", "height_mm"):
        if not _is_number(size.get(key)) or not 0 < size[key] <= _MOST_MM:
            raise ValueError(f'The size of the card layout needs "{key}", a number above 0 and at most {_MOST_MM}.')
    for key, default in (("dpi", 300), ("corner_mm", 3), ("bleed_mm", 3), ("safe_mm", 3)):
        value = size.get(key)
        if value is None:
            value = default
        if not _is_number(value) or value < 0:
            raise ValueError(f'The size of the card layout has a "{key}" that is not a usable number.')
        if key == "dpi" and not 0 < value <= _MOST_DPI:
            raise ValueError(f'The "dpi" in the size of the card layout must be above 0 and at most {_MOST_DPI}.')
        out[key] = value
    if size.get("name") is not None and not isinstance(size["name"], str):
        raise ValueError('The card layout has a problem in its size: "name" must be a text.')
    return out


def _read_fonts(fonts):
    if fonts is None:
        return {}
    if not isinstance(fonts, dict):
        raise ValueError('"fonts" of the card layout must be an object of font roles.')
    if len(fonts) > _MOST_FONT_ROLES:
        raise ValueError(f"The card layout has {len(fonts)} font roles; it can have at most {_MOST_FONT_ROLES}.")
    # The first role of a layout draws what names no role, such as the number of a cost disc. A browser moves a name that is
    # a whole number to the front of an object and Python does not, so the two would draw with different fonts.
    numbered = sorted(role for role in fonts if _ONLY_DIGITS.fullmatch(role))
    if numbered:
        raise ValueError(f'The font role "{_quoted(numbered[0])}" of the card layout is named with digits only. Add a letter to its name: '
                         "a browser puts such a name before the other roles, so the draft would not match the cards.")
    for role, files in fonts.items():
        if len(role) > _MOST_FONT_NAME:
            raise ValueError(f"A font role of the card layout has a name of more than {_MOST_FONT_NAME} characters.")
        if not isinstance(files, dict) or not all(isinstance(f, str) for f in files.values()):
            raise ValueError(f'The font role "{role}" of the card layout must name its files, '
                             'e.g. {"regular": "Cinzel[wght].ttf"}.')
        if any(len(f) > _MOST_FONT_NAME for f in files.values()):
            raise ValueError(f'The font role "{role}" of the card layout names a file of more than {_MOST_FONT_NAME} characters.')
    return fonts


def _check_colours(where, key, texts):
    """Parse colours or fills while the layout is read, so a wrong one stops with its place. An empty one is not set."""
    parse = parse_fill if key in _FILL_KEYS or key == "background" else parse_colour
    for text in texts:
        try:
            if text:
                parse(text)
        except ValueError as e:
            raise ValueError(f'The card layout has a problem in {where}"{key}": {e}') from e


def _read_field(field, index):
    where = f"field {index + 1}"
    if not isinstance(field, dict):
        raise ValueError(f"The card layout has a problem in {where}: a field must be an object.")
    kind = field.get("kind")
    if kind not in KINDS:
        raise ValueError(f'The card layout has a problem in {where}: the kind "{kind}" is not known '
                         f"(known: {', '.join(KINDS)}).")
    named = next((v for v in (field.get("name"), field.get("takes")) if v and isinstance(v, str)), kind)
    where = f"{where} ({named if len(named) <= 60 else named[:60] + '...'})"
    box = field.get("box")
    if not isinstance(box, list) or len(box) != 4 or not all(_is_number(v) for v in box):
        raise ValueError(f'The card layout has a problem in {where}: "box" must be four numbers, '
                         "x, y, width and height as parts of the card.")
    if not all(-_MOST_BOX <= v <= _MOST_BOX for v in box):
        raise ValueError(f'The card layout has a problem in {where}: every number of "box" must be from -{_MOST_BOX} '
                         f"to {_MOST_BOX} - they are parts of the card, 0 to 1.")
    for key in _NUMBER_KEYS:
        if field.get(key) is not None and not _is_number(field[key]):
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must be a number.')
    for key, (allowed, is_allowed) in _RANGES.items():
        if field.get(key) is not None and not is_allowed(field[key]):
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must be {allowed}.')
    for key in _TEXT_KEYS:
        if field.get(key) is not None and not isinstance(field[key], str):
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must be a text.')
    for key in _LONG_KEYS:
        if len(field.get(key) or "") > _MOST_CHARS:
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must have at most {_MOST_CHARS} characters.')
    for key in _BY_KEYS:
        by = field.get(key)
        if by is not None and not (isinstance(by, dict) and isinstance(by.get("col"), str)
                                   and isinstance(by.get("map"), dict)
                                   and all(isinstance(v, str) for v in by["map"].values())):
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must be '
                             '{"col": a column, "map": {value: colour}}.')
    if field.get("place") and parse_place(field["place"]) is None:
        raise ValueError(f'The card layout has a problem in {where}: "place" must be two or three numbers, like "50 45 100".')
    cols = field.get("cols")
    if cols is not None and not (isinstance(cols, list) and all(_is_number(v) for v in cols)):
        raise ValueError(f'The card layout has a problem in {where}: "cols" must be a list of numbers.')
    if cols and min(cols) < 0:
        raise ValueError(f'The card layout has a problem in {where}: every number of "cols" must be 0 or more.')
    for key in _COLOUR_KEYS + _FILL_KEYS:
        value = field.get(key)
        _check_colours(f"{where}: ", key, value["map"].values() if isinstance(value, dict) else [value])
    return field


def read_layout(raw):
    """A layout file (JSON text or its parsed object), checked and with its defaults filled in.

    Unknown keys are kept. Raises ``ValueError`` with one sentence when the layout cannot be used.
    """
    data = _load_json(raw, "The card layout") if isinstance(raw, str) else copy.deepcopy(raw)
    if not isinstance(data, dict) or data.get("format") != LAYOUT_FORMAT:
        if isinstance(data, dict) and "compositional_deconstruction" in data:
            raise ValueError('This is not a card layout but the boxes of a frame (the output "frame_boxes" of ITL Card Layout): '
                             'a card layout comes from its output "layout".')
        raise ValueError(f'This is not a card layout: a layout file says "format": "{LAYOUT_FORMAT}".')
    _check_version(data, "The card layout")
    fields = data.get("fields")
    if not isinstance(fields, list):
        raise ValueError('The card layout needs "fields", a list of fields.')
    if len(fields) > _MOST_FIELDS:
        raise ValueError(f"The card layout has {len(fields)} fields; it can have at most {_MOST_FIELDS}.")
    background = data.get("background")
    if background is not None and not isinstance(background, str):
        raise ValueError('"background" of the card layout must be a colour, e.g. "#ffffff".')
    _check_colours("", "background", [background])
    return {
        **data,
        "name": _as_text(data.get("name")),
        "size": _read_size(data.get("size")),
        "background": background or "#ffffff",
        "fonts": _read_fonts(data.get("fonts")),
        "fields": [_read_field(f, i) for i, f in enumerate(fields)],
    }


def _takes_columns(field):
    takes = field.get("takes") or ""
    if "[" in takes:
        return _COLUMN.findall(takes)
    return [takes] if takes else []


def layout_columns(layout):
    """The deck columns a layout reads, in the order of their first use."""
    columns = {}
    for field in layout["fields"]:
        found = _takes_columns(field)
        found.append(field.get("showIf"))
        found.extend((field.get(key) or {}).get("col") for key in _BY_KEYS)
        columns.update((c, True) for c in found if c)
    return list(columns)


def field_text(field, card):
    """What a field shows for a card: the column named by ``takes``, or a pattern such as ``[power] / [guard]``."""
    takes = field.get("takes") or ""
    if "[" in takes:
        return _COLUMN.sub(lambda m: _as_text(card.get(m.group(1))), takes)
    return _as_text(card.get(takes)) if takes else ""


def field_filled(field, card):
    """Whether a card has something for a field: a column the field takes holds more than spaces.

    The pattern's own characters do not count: ``[power] / [guard]`` of a card without both is not filled.
    """
    return any(_as_text(card.get(column)).strip() for column in _takes_columns(field))


def field_shown(field, card):
    """Whether a field is drawn for a card: not hidden, and its ``showIf`` column has a value."""
    if field.get("hide"):
        return False
    column = field.get("showIf")
    return not column or bool(_as_text(card.get(column)).strip())


def pick(by, card, default):
    """The colour ``by["map"]`` gives for the card's value in the column ``by["col"]``, else ``default``."""
    if not by:
        return default
    return (by.get("map") or {}).get(_as_text(card.get(by.get("col")))) or default


def stat_part(text):
    """A stat as a part of its bar, 0 to 1 (a decimal comma counts), or ``None`` when it is not a number."""
    m = _STAT.fullmatch(text)
    return min(100.0, max(0.0, float(m.group(1).replace(",", ".")))) / 100 if m else None


def bleed_px(layout, dpi=None):
    """The width of the bleed in whole pixels, so that the card inside it is the card without bleed."""
    size = layout["size"]
    return half_up(min(_MOST_BLEED_PX, size["bleed_mm"] / 25.4 * (dpi or size["dpi"])))


def card_px(layout, dpi=None, bleed=False):
    """Width and height of a card in pixels, at the layout's DPI or the one given; with ``bleed`` on every side."""
    size = layout["size"]
    more = 2 * bleed_px(layout, dpi) if bleed else 0
    dpi = dpi or size["dpi"]
    return (max(1, half_up(size["width_mm"] / 25.4 * dpi)) + more,
            max(1, half_up(size["height_mm"] / 25.4 * dpi)) + more)


# ---------- the fonts of a layout ----------
def font_file_ok(name):
    """Whether a text can be the name of a font file: a plain name that ends in ``.ttf`` or ``.otf``, no path."""
    return isinstance(name, str) and len(name) <= _MOST_FONT_NAME and _FONT_FILE.fullmatch(name) is not None


def ascii_lower(text):
    """A text with the letters A to Z in lower case and all others as they are: the same in Python and in every browser."""
    return text.translate(_ASCII_LOWER)


def layout_fonts(layout):
    """Every font file a layout names, each once, in the order of its roles and of ``FONT_SLOTS``."""
    files = (role.get(slot) for role in layout["fonts"].values() for slot in FONT_SLOTS)
    return list(dict.fromkeys(file for file in files if file))


def role_files(files, present):
    """Which files a role draws with: ``{"regular", "italic", "bold", "missing"}``.

    ``files`` is the role in the layout, ``present`` holds the names that are there, the pack's first. A name is looked up as
    it stands, else without regard to the case of the letters A to Z; it comes back as ``present`` has it. One that is not
    there, or is no name for a font file, counts as not named: it is in ``missing`` as ``[slot, name]``, ``italic`` and
    ``bold`` are ``""`` then, and ``regular`` is the pack's body font.
    """
    out = {slot: "" for slot in FONT_SLOTS} | {"missing": []}
    for slot in FONT_SLOTS:
        name = files.get(slot)
        if not name:
            continue
        if font_file_ok(name):
            wanted = ascii_lower(name)
            out[slot] = name if name in present else next((p for p in present if ascii_lower(p) == wanted), "")
        if not out[slot]:
            out["missing"].append([slot, name])
    out["regular"] = out["regular"] or FALLBACK_FONT
    return out


def missing_fonts(layout, present):
    """The font files a layout names that are not among ``present``, each once."""
    missing = [name for files in layout["fonts"].values() for _, name in role_files(files, present)["missing"]]
    return list(dict.fromkeys(missing))


def _font_tables(data):
    """The table list of a font file, ``{tag: (start, length)}`` as it says it, or ``None`` for bytes that are no single font."""
    if len(data) < 12 or bytes(data[:4]) not in _FONT_HEADS:
        return None
    count = struct.unpack_from(">H", data, 4)[0]
    if count > _MOST_FONT_TABLES or 12 + 16 * count > len(data):
        return None
    tables = {}
    for i in range(count):
        tag, _, start, length = struct.unpack_from(">4sIII", data, 12 + 16 * i)
        tables.setdefault(tag, (start, length))
    return tables


def _font_table(data, tag):
    """``(start, length)`` of a table of a font file, or ``None`` when it is not there or reaches beyond the file."""
    found = (_font_tables(data) or {}).get(tag)
    return found if found and sum(found) <= len(data) else None


def font_axes(data):
    """The tags of the variation axes of a font file from its bytes, in the file's order: ``["opsz", "wght"]``.

    ``[]`` for a font of one weight, ``None`` for bytes that are no single TrueType or OpenType font. It never raises.
    """
    tables = _font_tables(data)
    if tables is None:
        return None
    if b"fvar" not in tables:
        return []
    start, length = tables[b"fvar"]
    if length < 16 or start + 16 > len(data):
        return None
    first, _, axes, size = struct.unpack_from(">HHHH", data, start + 4)
    if axes > _MOST_FONT_AXES or size < 4 or start + first + axes * size > len(data):
        return None
    places = [start + first + k * size for k in range(axes)]
    return [bytes(data[at:at + 4]).decode("latin-1") for at in places]


def font_lacks(role, kind, axes):
    """What the fonts of a role cannot do for marked words of a kind (``parse_runs``), as sentences for the card.

    ``axes`` has for each of ``FONT_SLOTS`` the ``font_axes`` of the file the role draws with, or ``None`` without such a file.
    """
    said, italic = [], axes["italic"]
    if kind in ("italic", "both") and italic is None:
        said.append(f'the font "{role}" has no italic file, so nothing in it is drawn italic')
    if kind == "both" and italic is not None:
        if WEIGHT_AXIS not in italic:
            said.append(f'the italic file of the font "{role}" has no weight to raise, so bold italic words are drawn italic')
    elif kind in ("bold", "both") and axes["bold"] is None and WEIGHT_AXIS not in axes["regular"]:
        said.append(f'the font "{role}" has no bold file and no weight to raise, so nothing in it is drawn bold')
    return said


def _font_merged(ranges):
    """Rising ranges with those that touch made one."""
    out = []
    for start, end in ranges:
        if out and start <= out[-1][1] + 1:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end])
    return out


def _font_format4(data, at, end):
    """Format 4: runs of codes, each with a number to add or with a list of glyphs."""
    if at + 16 > end:
        return None
    count = struct.unpack_from(">H", data, at + 6)[0] // 2
    ends, starts, deltas, offsets = (at + 14 + k for k in (0, 2 * count + 2, 4 * count + 2, 6 * count + 2))
    if count == 0 or offsets + 2 * count > end:
        return None
    ranges, before = [], -1
    for i in range(count):
        last, first, delta, offset = (struct.unpack_from(">H", data, base + 2 * i)[0] for base in (ends, starts, deltas, offsets))
        if first > last or first <= before:                # not in rising order: no table to trust
            return None
        before = last
        if offset == 0:                                     # glyph = code + delta; glyph 0 is "not there"
            gap = (-delta) & 0xFFFF
            if first <= gap <= last:
                ranges += [r for r in ([first, gap - 1], [gap + 1, last]) if r[0] <= r[1]]
            else:
                ranges.append([first, last])
            continue
        run = None
        for code in range(first, last + 1):
            place = offsets + 2 * i + offset + 2 * (code - first)
            glyph = struct.unpack_from(">H", data, place)[0] if place + 2 <= end else 0
            if glyph and (glyph + delta) & 0xFFFF:
                if run is None:
                    run = [code, code]
                    ranges.append(run)
                run[1] = code
            else:
                run = None
    return ranges


def _font_groups(data, at, end, same_glyph):
    """Formats 12 and 13: groups of (first code, last code, glyph)."""
    if at + 16 > end:
        return None
    count = struct.unpack_from(">I", data, at + 12)[0]
    if at + 16 + 12 * count > end:
        return None
    ranges, before = [], -1
    for i in range(count):
        first, last, glyph = struct.unpack_from(">III", data, at + 16 + 12 * i)
        if first > last or last > _MOST_CODE or first <= before:
            return None
        before = last
        if same_glyph:
            if glyph:
                ranges.append([first, last])
        elif glyph:
            ranges.append([first, last])
        elif first < last:                                  # the first code has glyph 0, the rest count up from 1
            ranges.append([first + 1, last])
    return ranges


def _font_list(data, at, end, wide):
    """Formats 6 and 10: one glyph per code from a first code on."""
    head = 20 if wide else 10
    if at + head > end:
        return None
    first, count = struct.unpack_from(">II", data, at + 12) if wide else struct.unpack_from(">HH", data, at + 6)
    if at + head + 2 * count > end or first + count - 1 > _MOST_CODE:
        return None
    ranges, run = [], None
    for k in range(count):
        if struct.unpack_from(">H", data, at + head + 2 * k)[0]:
            if run is None:
                run = [first + k, first + k]
                ranges.append(run)
            run[1] = first + k
        else:
            run = None
    return ranges


def font_chars(data):
    """The code points a font file has a glyph for, as rising ranges ``[[first, last], ...]`` that do not touch.

    ``[]`` for a TrueType font that has a table for symbols and none for Unicode. ``None`` when it cannot be told: bytes that
    are no single font, any other font without a table for Unicode, a table in a form that is not known, cut or not in
    order. It never raises.
    """
    found = _font_table(data, b"cmap")
    if found is None:
        return None
    start, length = found
    end = start + length
    if length < 4:
        return None
    count = struct.unpack_from(">H", data, start + 2)[0]
    if start + 4 + 8 * count > end:
        return None
    tables = {}
    for i in range(count):
        platform, encoding, offset = struct.unpack_from(">HHI", data, start + 4 + 8 * i)
        tables[platform, encoding] = start + offset         # of two of one kind the last counts, as FreeType has it
    at = next((tables[kind] for kind in _CHAR_TABLES if kind in tables), None)
    if at is None:                          # an OpenType font can draw by the names of its glyphs, which are not read here
        return [] if _SYMBOL_TABLE in tables and bytes(data[:4]) != b"OTTO" else None
    if at + 2 > end:
        return None
    form = struct.unpack_from(">H", data, at)[0]
    if form == 4:
        ranges = _font_format4(data, at, end)
    elif form in (12, 13):
        ranges = _font_groups(data, at, end, form == 13)
    elif form in (6, 10):
        ranges = _font_list(data, at, end, form == 10)
    else:
        ranges = None
    return None if ranges is None else _font_merged(ranges)


def _has_char(chars, code):
    low, high = 0, len(chars) - 1
    while low <= high:
        mid = (low + high) // 2
        if code < chars[mid][0]:
            high = mid - 1
        elif code > chars[mid][1]:
            low = mid + 1
        else:
            return True
    return False


def chars_lacking(text, chars):
    """The characters of a text that a font has no glyph for, each once, in the order of the text. ``chars`` are its
    ``font_chars``; with ``None`` (not known) nothing is said to lack."""
    if chars is None:
        return []
    return list(dict.fromkeys(char for char in text if not _has_char(chars, ord(char))))


def char_name(char):
    """How a sentence names a character: in quotes, or as ``U+FE0F`` when a reader would not see it there."""
    code = ord(char)
    return f"U+{code:04X}" if any(first <= code <= last for first, last in _UNSEEN) else f'"{char}"'


def lacking_sentence(role, slot, lacking):
    """The sentence for the characters a file of a role has no glyph for."""
    named = ", ".join(char_name(char) for char in lacking[:MOST_CHARS_NAMED])
    more = f" and {len(lacking) - MOST_CHARS_NAMED} more" if len(lacking) > MOST_CHARS_NAMED else ""
    font = f'the font "{role}"' if slot == "regular" else f'the {slot} file of the font "{role}"'
    return f"{font} has no {named}{more}, so the card shows a box or a gap in {'its' if len(lacking) == 1 else 'their'} place"


def run_slot(kind, weight, has_italic, has_bold):
    """Which file of a role draws a run: "regular", "italic" or "bold"."""
    if kind == "both" and not has_italic:
        kind = "bold"
    weight = weight or REGULAR_WEIGHT
    if kind in ("bold", "both"):
        weight = max(BOLD_WEIGHT, weight)
    if kind in ("italic", "both"):
        return "italic" if has_italic else "regular"
    return "bold" if weight >= BOLD_FROM and has_bold else "regular"


# ---------- the edges of the card ----------
def lies_across(field):
    """Whether a field is turned by a quarter: its box then lies across, around the same middle."""
    return (field.get("rotate") or 0) % 360 in (90, 270)


def _box_on_card(field, layout):
    """Where a field ends up, as left, top, right, bottom in mm. Between quarter turns it is the box before the turn."""
    x, y, w, h = field["box"]
    card_w, card_h = layout["size"]["width_mm"], layout["size"]["height_mm"]
    left, top, right, bottom = x * card_w, y * card_h, (x + w) * card_w, (y + h) * card_h
    if lies_across(field):
        mid_x, mid_y, half_w, half_h = (left + right) / 2, (top + bottom) / 2, (bottom - top) / 2, (right - left) / 2
        return mid_x - half_w, mid_y - half_h, mid_x + half_w, mid_y + half_h
    return left, top, right, bottom


def crosses_safe_edge(field, layout):
    """Whether the box of a text, text block, list or icons field is closer to the cut than the safe edge."""
    if field.get("kind") not in _SAFE_KINDS:
        return False
    size = layout["size"]
    left, top, right, bottom = _box_on_card(field, layout)
    return min(left, top, size["width_mm"] - right, size["height_mm"] - bottom) < size["safe_mm"] - _HAIR_MM


# ---------- units and own sizes ----------
def parse_number(text):
    """A typed number, with a decimal point or a decimal comma, or ``None``. Spaces around it do not count."""
    m = _NUMBER.fullmatch(text) if isinstance(text, str) else None
    value = float(m.group(1).replace(",", ".")) if m else math.inf
    return value if math.isfinite(value) else None


def to_mm(value, unit, dpi):
    """A length in ``"in"`` or ``"px"`` (at ``dpi``) in millimetres. Any other unit is millimetres already."""
    if unit == "in":
        return value * 25.4
    return value / dpi * 25.4 if unit == "px" else value


def from_mm(mm, unit, dpi):
    """Millimetres in a unit: whole pixels, inches and millimetres as they come."""
    if unit == "in":
        return mm / 25.4
    return half_up(mm / 25.4 * dpi) if unit == "px" else mm


def size_ok(width_mm, height_mm):
    """Whether both sides are numbers inside the limits of a size that is typed or kept."""
    low, high = SIZE_LIMITS_MM
    return all(_is_number(side) and low <= side <= high for side in (width_mm, height_mm))


def _is_size(entry):
    if not isinstance(entry, dict) or not isinstance(entry.get("name"), str):
        return False
    return (entry["name"].strip() != "" and len(entry["name"]) <= MOST_SIZE_NAME
            and entry["name"].lower() not in _TAKEN_SIZE_NAMES
            and size_ok(entry.get("width_mm"), entry.get("height_mm")))


def read_sizes(raw):
    """The file of own sizes: ``([{"name", "width_mm", "height_mm"}, ...], problem)``. It never raises.

    What cannot be used is left out, and ``problem`` is a sentence that says so, else "". An empty text (there
    is no such file yet) holds no sizes.
    """
    if not isinstance(raw, str) or not raw.strip():
        return [], ""
    try:
        data = _load_json(raw, "sizes.json")
    except ValueError:                                      # without the reason: a browser words it differently
        return [], "sizes.json cannot be read: it is not valid JSON."
    if not isinstance(data, dict) or data.get("format") != SIZES_FORMAT or not isinstance(data.get("sizes"), list):
        return [], "sizes.json cannot be read: it is no list of card sizes."
    if _is_number(data.get("version")) and data["version"] > FORMAT_VERSION:
        return [], "sizes.json cannot be read: it comes from a newer version of this pack."
    sizes, unusable, twice = {}, 0, False
    for entry in data["sizes"]:
        if not _is_size(entry) or (entry["name"] not in sizes and len(sizes) >= MOST_SIZES):
            unusable += 1
            continue
        twice = twice or entry["name"] in sizes
        sizes[entry["name"]] = {key: entry[key] for key in ("name", "width_mm", "height_mm")}
    words = []
    if unusable:
        words.append(f"{unusable} {'entry' if unusable == 1 else 'entries'} cannot be used and "
                     f"{'was' if unusable == 1 else 'were'} left out")
    if twice:
        words.append("of two sizes with one name the last one counts")
    return list(sizes.values()), f"sizes.json: {', and '.join(words)}." if words else ""


def write_sizes(sizes):
    """The text of the file of own sizes, in the order given. A whole number has no ".0", as in the browser."""
    def side(value):
        return int(value) if float(value).is_integer() else value
    entries = [{"name": s["name"], "width_mm": side(s["width_mm"]), "height_mm": side(s["height_mm"])} for s in sizes]
    return json.dumps({"format": SIZES_FORMAT, "version": FORMAT_VERSION, "sizes": entries}, indent=2, ensure_ascii=False) + "\n"


# ---------- colours ----------
def parse_colour(text):
    """``#rgb``, ``#rgba``, ``#rrggbb`` or ``#rrggbbaa`` as ``(r, g, b, a)``, each 0 to 255."""
    value = (text or "").strip()
    if not _HEX.fullmatch(value):
        raise ValueError(f'"{text}" is not a colour - write it as "#rrggbb" or "#rrggbbaa".')
    digits = value[1:]
    if len(digits) < 6:
        digits = "".join(c * 2 for c in digits)
    if len(digits) == 6:
        digits += "ff"
    return tuple(int(digits[i:i + 2], 16) for i in (0, 2, 4, 6))


def _spread_stops(stops):
    """Fill in the missing places of gradient stops, as CSS does."""
    places = [place for _, place in stops]
    places[0] = 0.0 if places[0] is None else places[0]
    places[-1] = 1.0 if places[-1] is None else places[-1]
    known = 0
    for i in range(1, len(places)):
        if places[i] is None:
            continue
        places[i] = max(places[i], places[known])      # a stop never lies before the one in front of it
        for k in range(known + 1, i):
            places[k] = places[known] + (places[i] - places[known]) * (k - known) / (i - known)
        known = i
    return [(colour, place) for (colour, _), place in zip(stops, places)]


def parse_fill(fill):
    """A fill: a colour, or ``linear-gradient([<angle>deg,] <colour> [<percent>%], ...)``."""
    text = (fill or "").strip()
    if not text.startswith("linear-gradient"):
        return {"kind": "solid", "colour": parse_colour(text)}
    m = _GRADIENT.fullmatch(text)
    parts = [p.strip() for p in m.group(1).split(",")] if m else []
    angle = 180.0
    if parts and _ANGLE.fullmatch(parts[0]):
        angle = float(_ANGLE.fullmatch(parts.pop(0)).group(1))
    found = [_STOP.fullmatch(p) for p in parts]
    if len(found) < 2 or not all(found) or not math.isfinite(angle):
        raise ValueError(f'"{fill}" is not a gradient this pack reads - write it as '
                         '"linear-gradient(160deg, #f3b26a, #a8341c 80%)" with two or more colours.')
    stops = [(parse_colour(s.group(1)), None if s.group(2) is None else float(s.group(2)) / 100) for s in found]
    return {"kind": "gradient", "angle": angle, "stops": _spread_stops(stops)}


# ---------- deck ----------
def _check_count(count):
    if count > MOST_CARDS:
        raise ValueError(f"The deck has {count} cards; it can have at most {MOST_CARDS}.")


def _check_card(card, index):
    """The card, a dict of texts, when it keeps the limits."""
    where = f"The deck has a problem in card {index + 1}:"
    if len(card) > MOST_COLUMNS:
        raise ValueError(f"{where} it has {len(card)} columns; a card can have at most {MOST_COLUMNS}.")
    for column, value in card.items():
        if len(column) > MOST_COLUMN_NAME:
            raise ValueError(f"{where} the name of a column can have at most {MOST_COLUMN_NAME} characters.")
        if len(value) > MOST_VALUE:
            raise ValueError(f'{where} the text in "{column}" has more than {MOST_VALUE} characters.')
    return card


def _check_pictures(pictures):
    """The folders of a deck, when they can be used; a deck without any has ``{}``."""
    if pictures is None:
        return {}
    if not isinstance(pictures, dict) or len(pictures) > _MOST_FOLDERS:
        raise ValueError(f'The deck has a problem in its pictures: "pictures" must be an object with at most {_MOST_FOLDERS} parts.')
    for column, part in pictures.items():
        where = f'The deck has a problem in the pictures of "{_quoted(column)}":'
        if not (isinstance(part, dict) and isinstance(part.get("folder"), str) and len(part["folder"]) <= _MOST_FOLDER_NAME
                and isinstance(part.get("subfolder"), str) and isinstance(part.get("files"), list)):
            raise ValueError(f'{where} it needs "folder", "subfolder" and "files".')
        if not is_picture_subfolder(part["subfolder"]):
            raise ValueError(f"{where} its place in ComfyUI's input folder must be itl_cards/<deck>/<folder>.")
        if len(part["files"]) > MOST_PICTURES:
            raise ValueError(f"{where} it lists more than {MOST_PICTURES} pictures.")
        for file in part["files"]:
            name = file.get("name") if isinstance(file, dict) else None
            shown = _quoted(name) if isinstance(name, str) else ""
            if not is_picture_name(name):
                raise ValueError(f'{where} "{shown}" is no picture file name.')
            if not all(_is_number(n) and 0 <= n <= _MOST_WHOLE and n == int(n) for n in (file.get("size"), file.get("modified"))):
                raise ValueError(f'{where} the size and the date of "{shown}" must be whole numbers.')
    return pictures


def read_deck(raw):
    """A deck: a deck file, a list of cards, or one card. Every value of a card becomes text.

    Returns ``{"name", "layout", "pictures", "cards"}`` plus the unknown keys of a deck file. An empty
    text is a deck without cards. Raises ``ValueError`` with one sentence when it is no deck or above the limits.
    """
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        raw = []
    data = _load_json(raw, "The deck") if isinstance(raw, str) else raw
    if isinstance(data, list):
        data = {"cards": data}
    elif not isinstance(data, dict):
        raise ValueError("This is not a deck: write one card as an object, a list of cards, or a deck file.")
    elif isinstance(data.get("cards"), list):
        _check_version(data, "The deck")
    elif data.get("format") == DECK_FORMAT:
        raise ValueError('The deck needs "cards", a list of cards.')
    elif data.get("format") in (LAYOUT_FORMAT, SIZES_FORMAT):
        raise ValueError(f'This is not a deck: the file says "format": "{data["format"]}".')
    else:
        data = {"cards": [data]}
    _check_count(len(data["cards"]))
    cards = []
    for i, card in enumerate(data["cards"]):
        if not isinstance(card, dict):
            raise ValueError(f"The deck has a problem in card {i + 1}: a card must be an object of "
                             'columns, e.g. {"name": "Drake"}.')
        cards.append(_check_card({str(column): _as_text(value) for column, value in card.items()}, i))
    return {**data, "name": _as_text(data.get("name")), "layout": _as_text(data.get("layout")),
            "pictures": _check_pictures(data.get("pictures")), "cards": cards}


def write_deck(deck):
    """The text of a deck file. Unknown keys of the deck are kept, and ``pictures`` is left out while it is empty."""
    known = {"format": DECK_FORMAT, "version": FORMAT_VERSION, "name": deck["name"], "layout": deck["layout"]}
    if deck.get("pictures"):
        known["pictures"] = deck["pictures"]
    more = {key: value for key, value in deck.items() if key not in known and key not in ("pictures", "cards")}
    return json.dumps({**known, **more, "cards": deck["cards"]}, indent=2, ensure_ascii=False) + "\n"


def all_columns(layout, cards):
    """``(shown, unused)``: the columns the layout reads, and the others the cards have. Without a layout all are shown.

    The placings of pictures are in neither list: ``place_columns`` gives them.

    The others come in the order of their first use, but names that are whole numbers come first, by their value. That is
    on purpose: a browser lists such keys of an object first, whatever the file says, and both must give the same order.
    """
    shown = layout_columns(layout) if layout else []
    known = {*shown, *_place_names(layout)}
    found = list(dict.fromkeys(column for card in cards for column in card if column not in known))
    numbers = sorted(filter(_WHOLE_NAME.fullmatch, found), key=lambda name: (len(name), name))
    others = numbers + [name for name in found if not _WHOLE_NAME.fullmatch(name)]
    return (shown, others) if layout else (others, [])


def place_columns(layout, cards):
    """The columns of the cards that hold the placing of a picture, in the order of the picture columns of the layout."""
    return [name for name in _place_names(layout) if any(name in card for card in cards)]


def select_cards(cards, make, card_number):
    """The cards a run makes, as ``[(index, card), ...]``. ``card_number`` counts from 1."""
    if not cards:
        raise ValueError("The deck has no cards - add one first.")
    if make != MAKE[1]:
        return list(enumerate(cards))
    if not 1 <= card_number <= len(cards):
        raise ValueError(f"There is no card {card_number}: the deck has {len(cards)} card{'' if len(cards) == 1 else 's'}.")
    return [(card_number - 1, cards[card_number - 1])]


# ---------- a deck as a sheet (CSV) ----------
def _csv_cell(text, at, end):
    """One cell that starts at ``at``: ``(its text, where it ends)``. ``end`` finds what a cell without quotes ends at.

    Quotes count at the start of a cell only, as in RFC 4180; what follows the closing quote belongs to the cell.
    """
    parts = []
    if text.startswith('"', at):
        start = at
        while True:
            close = text.find('"', at + 1)
            if close < 0:
                line = len(re.findall(r"\r\n|\r|\n", text[:start])) + 1
                raise ValueError(f"The sheet has a quoted cell that does not end. It starts in line {line}.")
            parts.append(text[at + 1:close])
            at = close + 1
            if not text.startswith('"', at):
                break
            parts.append('"')
    m = end.search(text, at)
    stop = m.start() if m else len(text)
    return "".join(parts) + text[at:stop], stop


def _csv_separator(text):
    """The one of comma, semicolon and tab that the first line holds most often outside quotes."""
    counts, at = dict.fromkeys(_CSV_SEPARATORS, 0), 0
    while True:
        _, at = _csv_cell(text, at, _CSV_END[_CSV_SEPARATORS])
        if at == len(text) or text[at] in "\r\n":
            return max(_CSV_SEPARATORS, key=counts.get)     # the first of equals
        counts[text[at]] += 1
        at += 1


def _csv_rows(text, separator):
    at, row = 0, []
    while at < len(text) or row:
        cell, at = _csv_cell(text, at, _CSV_END[separator])
        row.append(cell)
        if text.startswith(separator, at):
            at += 1
            continue
        yield row
        row, at = [], at + (2 if text.startswith("\r\n", at) else 1)


def _csv_names(header):
    """``[(place in the row, name of the column), ...]`` of the first line. A cell without a name is no column."""
    names = [(i, cell.strip(_CSV_NAME_EDGE)) for i, cell in enumerate(header)]
    names = [(i, name) for i, name in names if name]
    if len(names) > MOST_COLUMNS:
        raise ValueError(f"The sheet has {len(names)} columns; a card can have at most {MOST_COLUMNS}.")
    given, used, out = {name for _, name in names}, set(), []
    for i, name in names:
        own, count = name, 1
        while own in used or (count > 1 and own in given):  # "name", "name": the second one is "name_2"
            count += 1
            own = f"{name}_{count}"
        used.add(own)
        out.append((i, own))
    return out


def _check_csv_row(row, number, header, places):
    """Raises for a text that no column would take. A cell with nothing but blanks is none: Excel writes empty ones."""
    for i, cell in enumerate(row):
        if i in places or not cell.strip(_CSV_NAME_EDGE):
            continue
        shown = _quoted(cell)
        if i >= header:
            raise ValueError(f'Row {number} of the sheet has a text beyond its last column: "{shown}". '
                             "A text that holds the separator needs quotes around it.")
        raise ValueError(f'Row {number} of the sheet has a text in column {i + 1}, which has no name in the first line: '
                         f'"{shown}". Give the column a name, or empty it.')


def read_csv(text):
    """The cards of a sheet: the first line holds the names of the columns, every other line is a card.

    The separator is found in the first line. A line without any text is no card, and a short line has empty texts at its
    end. Raises ``ValueError`` as ``read_deck`` does, and for a text that stands in no column with a name. The sentence
    counts the rows as a spreadsheet does: empty ones too, and a text of several lines is in one row.
    """
    text = text.lstrip("\ufeff")
    first = len(text) - len(text.lstrip("\r\n"))              # empty lines above the first one
    names, cards, count = None, [], 0
    for number, row in enumerate(_csv_rows(text, _csv_separator(text[first:])), 1):
        if names is None:
            if row != [""]:
                names, header = _csv_names(row), len(row)
                places = {i for i, _ in names}
            continue
        _check_csv_row(row, number, header, places)
        card = {name: row[i] if i < len(row) else "" for i, name in names}
        if any(card.values()):
            count += 1
            if count <= MOST_CARDS:                         # the others are only counted
                cards.append(_check_card(card, count - 1))
    _check_count(count)
    return cards


def write_csv(columns, cards, separator=","):
    """A sheet for a spreadsheet and for ``read_csv``: ``\\r\\n``, and a byte order mark, so that Excel reads umlauts.

    ``separator`` is a comma or a semicolon. A column without a name is not written: it could not be read back.
    """
    def quoted(text):           # any separator is: which one a sheet has is found in its first line
        needs = any(mark in text for mark in ',;\t"\r\n') or text != text.strip(" \t")
        return '"' + text.replace('"', '""') + '"' if needs else text

    columns = [column for column in columns if column.strip(_CSV_NAME_EDGE)]
    lines = [separator.join(quoted(column) for column in columns)]
    lines += [separator.join(quoted(_as_text(card.get(column))) for column in columns) for card in cards]
    return "\ufeff" + "".join(line + "\r\n" for line in lines)


def card_label(card, index):
    """The name a report uses for a card, on one line: its name, title or id, else its number in the deck."""
    for column in ("name", "title", "id"):
        text = re.sub(r"[ \t\r\n]+", " ", _as_text(card.get(column))).strip(" ")
        if text:
            return text
    return f"card {index + 1}"


# ---------- pictures from folders ----------
# A deck remembers the pictures of its folders: deck["pictures"][<column or "icons">] is {"folder": <its name on the
# PC>, "subfolder": <where the copies are in ComfyUI's input folder>, "files": [{"name", "size", "modified"}]}.
def is_picture_name(name):
    """Whether a value can be the name of a picture in a folder: a plain file name with the ending of a picture.

    ComfyUI shows no file with two dots in a row in its name, so that is none.
    """
    return (isinstance(name, str) and 1 <= len(name) <= _MOST_PICTURE_NAME and name.lower().endswith(PICTURE_EXTS)
            and not name.startswith(".") and ".." not in name and not any(c in "/\\" or c < " " for c in name))


def is_picture_subfolder(text):
    """Whether a value is a place where a deck keeps the copies of a folder: ``itl_cards/<deck>/<folder>``, and nothing else."""
    return isinstance(text, str) and _SUBFOLDER.fullmatch(text) is not None


def stem(name):
    """A file name without the ending of a picture. Another ending is a part of the name."""
    ending = next((e for e in PICTURE_EXTS if name.lower().endswith(e)), "")
    return name[:len(name) - len(ending)]


def natural_key(name):
    """The key that sorts names with ``a.png`` before ``a1.png`` and ``2.png`` before ``10.png``, in any case.

    Names are compared piece by piece, a run of digits or one other character: two runs by their value, everything else by
    code point, where a run counts as the digit 0. Equal names go in the end by the names as they are. A browser's own order
    follows its language; this one is the same everywhere.
    """
    def key(piece):
        digits = piece.lstrip("0")
        return (0x30, len(digits), digits) if piece[0] in "0123456789" else (ord(piece), 0, "")
    return [key(piece) for piece in _PIECE.findall(name.lower())], name


def folder_pictures(paths):
    """The names of the pictures directly in a picked folder, in natural order. The paths start with that folder's name."""
    parts = [path.split("/") for path in paths]
    return sorted((p[1] for p in parts if len(p) == 2 and p[1].lower().endswith(PICTURE_EXTS) and not p[1].startswith(".")),
                  key=natural_key)


def reread(known, found):
    """What reading a folder again brings: the files that are ``new``, ``changed`` (another size or date) and ``unchanged``.

    ``files`` is the list to keep, the found ones in natural order and then the known ones that are gone from the folder:
    nothing is dropped. ``text`` says the three numbers.
    """
    before = {file["name"]: file for file in known}
    out = {"new": [], "changed": [], "unchanged": []}
    for file in found:
        old = before.pop(file["name"], None)
        same = old and (old["size"], old["modified"]) == (file["size"], file["modified"])
        out["unchanged" if same else "changed" if old else "new"].append(file)
    files = sorted(found, key=lambda file: natural_key(file["name"])) + list(before.values())
    return {**out, "files": files, "text": ", ".join(f"{len(out[part])} {part}" for part in out)}


def find_picture(files, value):
    """The file a card's value names, or ``None``: case, blanks around it and the ending do not count, the first one wins."""
    def plain(text):
        return text.strip(_CSV_NAME_EDGE).lower()

    text = _as_text(value)
    for wanted in (plain(text), plain(stem(text))):             # "a.png" is first the file "a.png.jpg", then "a.jpg"
        found = next((file for file in files if plain(stem(file["name"])) == wanted), None) if wanted else None
        if found:
            return found
    return None


# Marks that slug takes out: the accents of Latin, Greek and Cyrillic letters, the marks of symbols, and both blocks of
# variation selectors.
_SLUG_DROPS = re.compile("[\u0300-\u036f\u20d0-\u20ff\ufe00-\ufe0f\U000e0100-\U000e01ef]+")


def slug(text):
    """A text in lower case with hyphens between its words: the letters, digits and marks of any script, and no others.

    The accents of Latin, Greek and Cyrillic letters go, and so do the marks that only say how a sign looks (the ones in
    an emoji such as a heart, or around a keycap digit): they cannot be seen, and a name would not be found for them. The
    marks of other scripts stay: without them two Japanese names can become one, and a Hindi word loses its vowels.
    """
    plain = _SLUG_DROPS.sub("", unicodedata.normalize("NFKD", _as_text(text)))
    plain = unicodedata.normalize("NFC", plain.lower().replace("\u00df", "ss"))
    kept = [c if unicodedata.category(c)[0] in "LNM" else "-" for c in plain]
    return re.sub("-+", "-", "".join(kept)).strip("-")


def _match_keys(card, name_column):
    """What a file can be named after, as slugs: the card's id, and ``[its name, its title]``.

    A card with neither name nor title has ``name_column`` in their place. What is empty or there already is left out.
    """
    id_key, *names = [slug(card.get(key)) for key in ("id", "name", "title")]
    if not any(names) and name_column:
        names = [slug(card.get(name_column))]
    return id_key, [key for key in dict.fromkeys(names) if key and key != id_key]


def _number(text):
    """A slug of nothing but digits without its leading zeros, or ``None``: "1" and "001" are the same number."""
    return (text.lstrip("0") or "0") if text and not text.strip("0123456789") else None


class _FileNames:
    """The files of a folder by the parts of their names (a slug cut at "-"), so that no card looks at every file.

    A file is its place in the list. ``owned`` are the keys of all cards: a file with exactly such a name belongs to that
    card, and no other gets it for less than an equal name.
    """

    def __init__(self, files, owned):
        self.names = [slug(stem(file["name"])) for file in files]
        self.parts = [name.split("-") for name in self.names]
        self.first, self.numbers, self._by_part, self._by_name = {}, {}, {}, {}
        self._holding, self._held_by, self._best = {}, {}, {}           # what has been looked up
        for i, name in enumerate(self.names):
            if not name:
                continue
            self.first.setdefault(name, i)
            if _number(name):
                self.numbers.setdefault(_number(name), i)
            if name in owned:
                continue
            for part in set(self.parts[i]):
                self._by_part.setdefault(part, []).append(i)
            if len(name) >= 4:
                self._by_name.setdefault(name, []).append(i)
        self._counts = {len(self.parts[i]) for files in self._by_name.values() for i in files}      # of the parts of a name

    def holding(self, key):
        """``{file: the parts of its name that the key covers}`` for the files whose name holds the key as whole parts."""
        if key not in self._holding:
            parts, found = key.split("-"), {}
            rarest = min((self._by_part.get(part, []) for part in parts), key=len)
            for i in rarest if len(key) >= 2 else []:
                at = f"-{self.names[i]}-".find(f"-{key}-")
                if at >= 0:
                    start = self.names[i].count("-", 0, at)
                    found[i] = range(start, start + len(parts))
            self._holding[key] = found
        return self._holding[key]

    def held_by(self, key):
        """The files whose name the key holds as whole parts, when both have 4 or more characters."""
        if key not in self._held_by:
            parts = key.split("-") if len(key) >= 4 else []
            self._held_by[key] = {i for count in self._counts for at in range(len(parts) - count + 1)
                                  for i in self._by_name.get("-".join(parts[at:at + count]), [])}
        return self._held_by[key]

    def choices(self, id_key, name_keys):
        """The files that fit a card best, the best one first. Of these a card gets the first that no other card has."""
        equal = [self.first.get(id_key), min((self.first[key] for key in name_keys if key in self.first), default=None),
                 self.numbers.get(_number(id_key))]
        for i in equal:
            if i is not None:
                return [i]
        hits = tuple(key if self.holding(key) else "" for key in (id_key, *name_keys))
        if any(hits):                                       # many cards of one name ask for the same
            if hits not in self._best:
                self._best[hits] = self._best_holding(hits)
            return self._best[hits]
        return sorted({i for key in name_keys for i in self.held_by(key)}, key=lambda i: (-len(self.parts[i]), i))

    def _best_holding(self, hits):
        """Of the files that hold a key: the ones that hold the most of them, better a name than the id (the first of ``hits``)."""
        held = [self.holding(key) for key in hits if key]
        fewest = min(held, key=len)
        found = [i for i in fewest if all(i in files for files in held)] or {i for files in held for i in files}

        def rank(i):
            return len([1 for files in held if i in files]), any(i in self.holding(key) for key in hits[1:] if key)

        def others(i):
            return len(self.parts[i]) - len({part for files in held for part in files.get(i, ())})

        most = max(map(rank, found))
        return sorted((i for i in found if rank(i) == most), key=lambda i: (others(i), i))


def match_by_name(cards, column, files, name_column):
    """Give every card without a picture in ``column`` the file that is named like its id, its name or its title.

    Returns copies of the cards and ``{"matched", "open", "text"}``. A file whose name equals one of these keys comes first,
    the id before the others, and "001" is the number "1". Then comes a file whose name holds keys as whole words: the more of
    them the better, better a name than the id alone, better a picture that no card has yet, better with fewer other words.
    Then one whose name is held by the card's name or title. Of several equally good files the first one wins. A file that is
    named exactly like another card is left to that card.
    """
    keys = [_match_keys(card, name_column) for card in cards]
    names = _FileNames(files, {key for id_key, others in keys for key in (id_key, *others)})
    used = {slug(card.get(column)) for card in cards}
    out, matched, still_open = [], 0, 0
    for card, (id_key, others) in zip(cards, keys):
        if _as_text(card.get(column)).strip(_CSV_NAME_EDGE):
            out.append(card)
            continue
        choices = names.choices(id_key, others) if column in card or len(card) < MOST_COLUMNS else []
        if not choices:
            out.append(card)
            still_open += 1
            continue
        i = next((i for i in choices if names.names[i] not in used), choices[0])
        used.add(names.names[i])
        out.append({**card, column: stem(files[i]["name"])})
        matched += 1
    return out, {"matched": matched, "open": still_open,
                 "text": f"{matched} card{'' if matched == 1 else 's'} got a picture by name, {still_open} still without"}


def _picture_fields(layout):
    """The picture fields that take one column. A pattern puts a name together, and there is no folder for that."""
    return [field for field in (layout["fields"] if layout else [])
            if field.get("kind") == "picture" and field.get("takes") and "[" not in field["takes"]]


def picture_sources(layout, cards):
    """The folders a deck needs: the picture columns of the layout, then ``"icons"`` when a cost or a text can show some."""
    if not layout:
        return []
    fields = layout["fields"]
    names = [field["takes"] for field in _picture_fields(layout)]
    if any(f.get("kind") == "icons" for f in fields) or any(
            not _NO_ICON.fullmatch(name.strip(_NAME_EDGE))
            for card in cards for text in card.values() if "{" in _as_text(text) for name in _BRACES.findall(_as_text(text))):
        names.append("icons")
    return list(dict.fromkeys(names))


def safe_subpath(base, subfolder, name=""):
    """The path of a picture of a deck below ``base``, ComfyUI's input folder; without a name, the folder it is in."""
    folder = path = os.path.abspath(os.path.join(base, str(subfolder)))
    if name:
        path = os.path.abspath(os.path.join(folder, name))
    try:
        is_inside = os.path.commonpath([folder, path]) == folder and (path != folder or not name)
    except ValueError:                                      # on another drive
        is_inside = False
    if not is_inside or not is_picture_subfolder(subfolder) or "/" in name or "\\" in name:
        raise ValueError(f"A picture path leaves ComfyUI's input folder: {subfolder}/{name}")
    return path


# ---------- the files of the finished cards ----------
# These have no twin in the browser: the page shows a file name only from the report of a run. The stamp has one.
def clean_name(text):
    """A text as the name of a file or a folder: without what a name cannot hold, at most ``MOST_FILE_NAME`` characters and
    ``MOST_FILE_BYTES`` bytes."""
    name = _GAPS.sub(r"\1", _DOTS.sub(".", _NO_NAME.sub("-", text))).strip(_NAME_ENDS)[:MOST_FILE_NAME].strip(_NAME_ENDS)
    while len(name.encode("utf-8")) > MOST_FILE_BYTES:
        name = name[:-1].rstrip(_NAME_ENDS)
    first, dot, rest = name.partition(".")
    return f"{first}_{dot}{rest}" if _DEVICE.fullmatch(first) else name


def card_file_names(pattern, cards, suffix="", what="file_name"):
    """The file name of every card, with ``suffix`` and ".png" at its end, and notes about the names that occur twice.

    A ``[column]`` of the pattern becomes the card's value as ``slug`` writes it, the rest stays as it was typed, without a
    ".png" at its end: that is added. A card whose name comes out empty is called after its number. Two names are the same
    without regard to case, as on Windows; the later card then gets a number. ``what`` is the input the pattern comes from.
    """
    pattern = pattern or ""
    if len(pattern) > MOST_PATTERN:
        raise ValueError(f"{what} can have at most {MOST_PATTERN} characters.")
    pattern = pattern.strip(" \t")
    if pattern.lower().endswith(".png"):
        pattern = pattern[:-len(".png")].strip(" \t")
    pattern = pattern or DEFAULT_FILE_NAME
    names, taken, notes, twice = [], {}, [], 0
    last = {}                                               # the number a name got last: the ones before it are taken for good
    for i, card in enumerate(cards):
        name = clean_name(_COLUMN.sub(lambda m: slug(card.get(m.group(1))), pattern)) or f"card-{i + 1:03}"
        free, count = name, 1
        while free.lower() in taken:
            count = max(count, last.get(name, 1)) + 1
            end = f"-{count}"
            free = name[:MOST_FILE_NAME - len(end)].rstrip(_NAME_ENDS) + end
        if count > 1:
            last[name] = count
            twice += 1
            if twice <= MOST_NAME_NOTES:
                notes.append(f"Card {i + 1} has the same file name as card {taken[name.lower()] + 1}; it is saved as "
                             f"{free}{suffix}.png.")
        taken[free.lower()] = i
        names.append(f"{free}{suffix}.png")
    if twice > MOST_NAME_NOTES:
        notes.append(f"{twice - MOST_NAME_NOTES} more cards have a file name that another card has; each got a number at its end.")
    return names, notes


def folder_name(pattern, deck_name, what="save_to"):
    """The folder the cards are saved to, below ComfyUI's output folder and with "/" between its parts; "" is none.

    ``what`` is the input the pattern comes from, for the sentences.
    """
    pattern = (pattern or "").strip(" \t")
    if len(pattern) > MOST_PATTERN:
        raise ValueError(f"{what} can have at most {MOST_PATTERN} characters.")
    text = pattern.replace("[deck]", slug(deck_name) or "untitled").replace("\\", "/")
    parts = [part.strip(" ") for part in text.rstrip("/").split("/")] if text else []
    cleaned = [clean_name(part) for part in parts]
    is_long = lambda part: len(part) > MOST_FILE_NAME or len(part.encode("utf-8", "surrogatepass")) > MOST_FILE_BYTES
    if len(text) > MOST_SAVE_TO or any(map(is_long, parts)):
        raise ValueError(f"{what} can have at most {MOST_SAVE_TO} characters, and each folder in it at most {MOST_FILE_NAME} "
                         f"characters and {MOST_FILE_BYTES} bytes. A letter of another script can take 2 to 4 bytes.")
    if text.startswith("/") or re.match(r"[A-Za-z]:", text) or any(part in ("", ".", "..") for part in parts) or "" in cleaned:
        raise ValueError(f"The folder must lie inside ComfyUI's output folder: {text[:_MOST_QUOTED]}")
    return "/".join(cleaned)


def card_stamp(card):
    """Eight hex digits that change when a card changes, so the page can tell whether a report still speaks of it.

    FNV-1a over the columns in the order of their names as UTF-16 units: a browser keeps a column named "2" in front of
    "name", wherever the file has it. Of each name and each value first its length counts, then its units.
    """
    def units_of(text):
        data = text.encode("utf-16-le", "surrogatepass")
        return [low | high << 8 for low, high in zip(data[::2], data[1::2])]

    h = 0x811C9DC5
    for key in sorted(card, key=units_of):
        for text in (key, _as_text(card[key])):
            units = units_of(text)
            for unit in (len(units), *units):
                for byte in (unit & 0xFF, unit >> 8 & 0xFF, unit >> 16):
                    h = ((h ^ byte) * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def pictures_stamp(pictures):
    """The stamp of the picture lists of a deck, ``deck["pictures"]``: it changes with each file a card could show.

    It is the stamp of a card that has, in the column of each list, the place of the copies and a line for every file. The
    name the folder has on the person's PC does not count.
    """
    def lines(part):
        return [part["subfolder"], *(f"{file['name']} {int(file['size'])} {int(file['modified'])}" for file in part["files"])]

    return card_stamp({column: "\n".join(lines(part)) for column, part in pictures.items()})


# ---------- the print sheet ----------
# Where the cards and the cut marks lie on a page. All lengths are in mm, from the top left corner of the page.
def paper_size(paper, width, height):
    """``(width, height)`` of a paper of ``PAPERS``; of any other name the two numbers, which are the custom ones."""
    return PAPERS.get(paper) or (print_number("paper_width_mm", width), print_number("paper_height_mm", height))


def print_number(name, value):
    """A length of the print sheet, held to its range; the standard one when it is no number."""
    standard, low, high = PRINT_NUMBERS[name]
    return _held(value if _is_number(value) else standard, low, high)


def grid_note(layout, has_bleed, gap):
    """The gap between the cards, and a note when it had to be raised: cards with bleed need twice the bleed."""
    needed = 2 * layout["size"]["bleed_mm"] if has_bleed else 0
    most = PRINT_NUMBERS["gap_mm"][2]
    if needed > most:
        raise ValueError(f"The bleed of this layout is {needed / 2:g} mm; a print sheet can take at most {most / 2:g} mm.")
    if gap >= needed:
        return gap, ""
    return needed, f"The gap is {needed:g} mm: cards with bleed need twice the bleed between them."


def print_grid(paper_w, paper_h, card_w, card_h, gap, margin):
    """As many cards as fit inside the margins, in the middle of the page. The page is turned when it then holds more.

    ``places`` are the top left corners of the cards, row by row; ``xs`` are the left and right edges of every column, ``ys``
    the top and bottom ones of every row; ``paper`` is the page as it is used, ``landscape`` says that it was turned.
    """
    gap, margin = print_number("gap_mm", gap), print_number("margin_mm", margin)

    def count(w, h):            # the hair: three cards of 70 mm fill 210 mm, whatever the last digit of a float says
        fit = lambda room, size: max(0, math.floor(min(MOST_ON_SHEETS + 1, (room - 2 * margin + gap) / (size + gap) + 1e-9)))
        return fit(w, card_w), fit(h, card_h)

    (cols, rows), (turned_cols, turned_rows) = count(paper_w, paper_h), count(paper_h, paper_w)
    landscape = turned_cols * turned_rows > cols * rows
    if landscape:
        paper_w, paper_h, cols, rows = paper_h, paper_w, turned_cols, turned_rows
    what = f"A card of {card_w:g} x {card_h:g} mm"
    if cols * rows == 0:
        raise ValueError(f"{what} does not fit the page of {paper_w:g} x {paper_h:g} mm with a margin of {margin:g} mm.")
    if cols * rows > MOST_ON_SHEETS:
        raise ValueError(f"{what} is too small for a page of {paper_w:g} x {paper_h:g} mm: it would hold more than "
                         f"{MOST_ON_SHEETS:,} of them.")
    left = (paper_w - cols * card_w - (cols - 1) * gap) / 2
    top = (paper_h - rows * card_h - (rows - 1) * gap) / 2
    columns, lines = [left + c * (card_w + gap) for c in range(cols)], [top + r * (card_h + gap) for r in range(rows)]
    return {"cols": cols, "rows": rows, "landscape": landscape, "paper": (paper_w, paper_h),
            "places": [(x, y) for y in lines for x in columns],
            "xs": [edge for x in columns for edge in (x, x + card_w)], "ys": [edge for y in lines for edge in (y, y + card_h)]}


def _edge_rooms(grid, margin, bleed):
    """For the marks at the page edge ``(from, to)`` above, below, left and right: where the printer prints and no card lies."""
    xs, ys, (paper_w, paper_h) = grid["xs"], grid["ys"], grid["paper"]
    margin, away = print_number("margin_mm", margin), _MARK_AWAY + bleed
    return ((margin, ys[0] - away), (ys[-1] + away, paper_h - margin), (margin, xs[0] - away), (xs[-1] + away, paper_w - margin))


def cut_marks(grid, card_w, card_h, kind, length, width, margin, bleed=0):
    """The cut marks of a page as rectangles ``(x, y, width, height)``. The cards are drawn over them.

    A mark at the page edge stands 0.5 mm from the cards, outside their ``bleed``, and ends where the printer cannot print any
    more; a rest shorter than 0.5 mm is dropped.
    """
    length, width = print_number("mark_length_mm", length), print_number("mark_width_mm", width)
    xs, ys, (paper_w, paper_h) = grid["xs"], grid["ys"], grid["paper"]
    if kind == MARK_KINDS[0]:
        above, below, left, right = _edge_rooms(grid, margin, bleed)
        near = lambda room: (max(room[0], room[1] - length), room[1])           # the part of a room next to the cards
        far = lambda room: (room[0], min(room[1], room[0] + length))
        parts = lambda *rooms: [(start, end - start) for start, end in rooms if end - start >= _LEAST_MARK - 1e-9]
        beside_columns, beside_rows = parts(near(above), far(below)), parts(near(left), far(right))
        return ([(x - width / 2, start, width, size) for x in xs for start, size in beside_columns]
                + [(start, y - width / 2, size, width) for y in ys for start, size in beside_rows])
    if kind == MARK_KINDS[1]:
        bars = []
        for x in xs:
            for y in ys:
                start, end = max(0, x - length), min(paper_w, x + length)
                top, bottom = max(0, y - length), min(paper_h, y + length)
                bars += [(start, y - width / 2, end - start, width), (x - width / 2, top, width, bottom - top)]
        return bars
    if kind == MARK_KINDS[2]:
        return [(x - width / 2, 0, width, paper_h) for x in xs] + [(0, y - width / 2, paper_w, width) for y in ys]
    return []


def short_marks(grid, length, margin, bleed=0):
    """Whether a mark at the page edge has less room than its length, on any side."""
    length = print_number("mark_length_mm", length)
    return any(end - start < length - 1e-9 for start, end in _edge_rooms(grid, margin, bleed))


def marks_note(grid, kind, length, margin, bleed=0):
    """What a person should know about the cut marks of a page, or ""."""
    length = print_number("mark_length_mm", length)
    # Shorter than asked is the usual case and can be seen (poker cards on A4 leave 1.25 mm at the sides): a word only when a mark
    # is shorter than a millimetre, or left out.
    least = min(length, _SAID_MARK)
    if kind == MARK_KINDS[0] and any(end - start < least - 1e-9 for start, end in _edge_rooms(grid, margin, bleed)):
        return (f"Cut marks at the page edge are shorter than {least:g} mm or left out: there is no more room between the cards and "
                "the edge the printer can print. A smaller gap gives them room.")
    if kind == MARK_KINDS[1] and bleed >= length:
        return f"The bleed of the cards covers the crosses: only a mark length above {bleed:g} mm shows."
    return ""


def expand_copies(cards, column="copies"):
    """``(order, notes)``: the place of each card in the deck, as often as its column ``copies`` says, and what is wrong there.

    Empty or missing is once, 0 is none, at most 999. Anything else is once, with a note.
    """
    counts, notes, odd = [], [], 0
    for i, card in enumerate(cards):
        text = _as_text(card.get(column)).strip(_NAME_EDGE)
        is_count = _COPIES.fullmatch(text)
        counts.append(int(text) if is_count else 1)
        if text and not is_count:
            odd += 1
            if odd <= MOST_NAME_NOTES:
                notes.append(f'card {i + 1}: "{_quoted(text)}" is no number of copies, it is printed once')
    if odd > MOST_NAME_NOTES:
        notes.append(f"{odd - MOST_NAME_NOTES} more cards have no number of copies there, they are printed once")
    if sum(counts) > MOST_ON_SHEETS:
        raise ValueError(f"{sum(counts):,} cards on the sheets are more than the {MOST_ON_SHEETS:,} one run can lay out. "
                         "Print fewer copies, or fewer cards at a time.")
    return [i for i, count in enumerate(counts) for _ in range(count)], notes


def sheet_order(count, cards):
    """``(order, notes)``: which picture of a batch of ``count`` goes where on the sheets, as places in the batch.

    ``cards`` are those of the deck, or ``None`` without one. Copies count only when the batch has a picture for every card of it.
    """
    if cards is None:
        return list(range(count)), []
    in_deck = len(cards)
    if count == in_deck:
        order, notes = expand_copies(cards)
        if not order:
            raise ValueError("There is nothing to print: the column copies of every card says 0.")
        return order, notes
    note = (f"The sheet holds {count} of {in_deck} cards." if count < in_deck else
            f"There are {count} pictures in cards, but the deck has {in_deck} card{'' if in_deck == 1 else 's'}: each picture is "
            "printed once.")
    return list(range(count)), [note]


def mirror_places(grid, count):
    """The places of the first ``count`` backs of a page: in the rows of their cards, with the columns counted from the right."""
    cols, places = grid["cols"], grid["places"]
    return [places[i - i % cols + cols - 1 - i % cols] for i in range(count)]


def page_count(cards, per_page):
    """How many pages of fronts a list of cards takes."""
    return math.ceil(len(cards) / per_page) if per_page else 0


# ---------- a picture in its box ----------
# A placing is three numbers in percent, (across, down, zoom). Across and down are those of ``background-position`` in CSS: 0
# puts the left (top) edge of the picture on the one of the box, 100 the right (bottom) edge. At zoom 100 the picture just
# covers the box. A card keeps it as the text "50 35 115" in the column of its picture with "_place" at the end, a layout in
# "place" of a field.
def _held(value, low, high):
    return min(high, max(low, value))


def parse_place(text):
    """The placing a text holds, as ``(across, down, zoom)`` and brought into range, or ``None``. A zoom left out is 100."""
    m = _PLACE.fullmatch(text) if isinstance(text, str) else None
    if not m:
        return None
    across, down, zoom = (float(number or 100) for number in m.groups())
    return _held(across, 0.0, 100.0), _held(down, 0.0, 100.0), _held(zoom, 100.0, _MOST_ZOOM)


def write_place(place):
    """The text of a placing, in whole percent: ``"50 35 115"``."""
    return " ".join(str(half_up(value)) for value in place)


def _place_names(layout):
    """The place columns of the picture columns of a layout, in their order, also when no card has them."""
    read = layout_columns(layout) if layout else []
    names = dict.fromkeys(field["takes"] + _PLACE_END for field in _picture_fields(layout))
    return [name for name in names if name not in read]


def place_column(field, layout=None):
    """The column with a card's own placing of the picture of a field, or ``None``.

    There is none when the field does not take one column, and when the layout reads a column of that name itself: what a
    card has there is a text or a picture of the card, and no placing may be written over it.
    """
    takes = field.get("takes") or ""
    name = takes + _PLACE_END
    return None if not takes or "[" in takes or (layout and name in layout_columns(layout)) else name


def place_of(field, card, layout=None):
    """The placing of a field's picture on a card: the card's own, else the field's, else ``DEFAULT_PLACE``."""
    return parse_place(_as_text(card.get(place_column(field, layout)))) or parse_place(field.get("place")) or DEFAULT_PLACE


def place_problem(field, card, layout=None):
    """The sentence for a placing of a card that is there and cannot be read, or ``""``."""
    column = place_column(field, layout)
    text = _as_text(card.get(column))
    if not text.strip(_CSV_NAME_EDGE) or parse_place(text):
        return ""
    return f'the placing in "{_quoted(column)}" cannot be read; the layout\'s placing is used'


def cover_box(pic_w, pic_h, box_w, box_h, place):
    """The part of a picture that its box shows, as ``(left, top, right, bottom)`` in pixels of the picture."""
    across, down, zoom = place
    scale = max(box_w / pic_w, box_h / pic_h) * (zoom / 100)
    width, height = min(box_w / scale, pic_w), min(box_h / scale, pic_h)
    left, top = (pic_w - width) * (across / 100), (pic_h - height) * (down / 100)
    return left, top, min(left + width, pic_w), min(top + height, pic_h)


def drag_place(place, dx, dy, pic_w, pic_h, box_w, box_h):
    """The placing after the picture was dragged by ``dx`` and ``dy``, in the units of the box. It never leaves a part of the
    box empty, and a side on which the picture does not hang over the box stays as it is."""
    across, down, zoom = place
    scale = max(box_w / pic_w, box_h / pic_h) * (zoom / 100)
    over_x, over_y = pic_w * scale - box_w, pic_h * scale - box_h
    return (across if over_x < 1 else _held(across - dx / over_x * 100, 0.0, 100.0),
            down if over_y < 1 else _held(down - dy / over_y * 100, 0.0, 100.0), zoom)


# ---------- text ----------
# measure(kind, text, px) gives a width in pixels; its kinds are "text", "bold", "italic" and "both".
# The drawing passes one made from real fonts, the tests pass a simple rule.
def _marked_parts(paragraph):
    """The outer parts of a paragraph: ``[(kind, text), ...]`` with the kinds text, bold, italic, both, icon."""
    parts, at = [], 0
    for m in _MARK.finditer(paragraph):
        if m.start() > at:
            parts.append(("text", paragraph[at:m.start()]))
        if m.group(1) is not None:                                  # groups: three stars, italic, bold, icon
            parts.append(("both", _ITALIC_IN.sub(lambda inner: inner.group(1), m.group(1))))
        elif m.group(3) is not None or m.group(2) is not None:      # marks inside marked words add theirs: both
            outer, text, inside = ("bold", m.group(3), _ITALIC_IN) if m.group(3) is not None else ("italic", m.group(2), _BOLD_IN)
            begin = 0
            for inner in inside.finditer(text):
                if inner.start() > begin:
                    parts.append((outer, text[begin:inner.start()]))
                parts.append(("both", inner.group(1) if inner.group(1) is not None else inner.group(2)))
                begin = inner.end()
            if begin < len(text):
                parts.append((outer, text[begin:]))
        else:
            parts.append(("icon", m.group(4).strip(_NAME_EDGE)))
        at = m.end()
    if at < len(paragraph):
        parts.append(("text", paragraph[at:]))
    return parts


def parse_runs(paragraph):
    """``Deal **2** damage {ember}`` -> ``[("text", "Deal "), ("bold", "2"), ("text", " damage "), ("icon", "ember")]``.

    What is bold and italic has the kind "both": ``***two***``, and marks inside marked words, ``**Pay *one* now**``.
    An icon inside marked words is an icon too. Empty braces and a brace without its partner stay text.
    """
    runs = []
    for kind, text in _marked_parts(paragraph):
        if kind in ("text", "icon"):
            runs.append((kind, text))
            continue
        at = 0
        for m in _ICON.finditer(text):
            if m.start() > at:
                runs.append((kind, text[at:m.start()]))
            runs.append(("icon", m.group(1).strip(_NAME_EDGE)))
            at = m.end()
        if at < len(text):
            runs.append((kind, text[at:]))
    return runs


def split_paragraphs(text):
    """``[{"runs": [...], "flavour": bool}, ...]``: one per line that is not empty.

    A paragraph that is italic as a whole, with or without bold words in it, is flavour text.
    """
    paragraphs = []
    for line in re.split(r"\r\n|\r|\n", text or ""):
        line = line.strip(_BLANK)
        if line:
            flavour = all(kind in ("italic", "both") for kind, _ in _marked_parts(line))
            paragraphs.append({"runs": parse_runs(line), "flavour": flavour})
    return paragraphs


def fit_line(text, width, start_px, measure):
    """``(px, shrunk_a_lot)``: the size at which one line fits ``width``, at most ``start_px``."""
    px = float(start_px)
    if px > SMALLEST_LINE_PX:
        first = measure("text", text, px)
        if first > width:
            if width <= 0:
                px = float(SMALLEST_LINE_PX)
            else:
                # Widths grow with the size: go to a quarter above the size that would fit. Not below 64 px, where
                # letters are whole pixels wide and the width no longer follows the size.
                skip = min(math.floor((px - px * width / first * 1.25) / 0.5), math.floor((px - _JUMP_TO_PX) / 0.5))
                if skip > 0:
                    px = max(float(SMALLEST_LINE_PX), px - skip * 0.5)
    while px > SMALLEST_LINE_PX and measure("text", text, px) > width:
        px = max(float(SMALLEST_LINE_PX), px - 0.5)
    return px, px < start_px * 0.5


def _units(runs):
    """Runs cut into what a line can be broken between: words with their trailing space, spaces, icons."""
    units = []
    for kind, text in runs:
        if kind == "icon":
            units.append((kind, text))
        else:
            units.extend((kind, word) for word in _WORD.findall(text))
    return units


def _is_space(unit):
    return unit[0] != "icon" and not unit[1].strip(_BLANK)


def _ends_with_space(unit):
    return unit[0] != "icon" and unit[1].endswith(tuple(_BLANK))


def unit_width(unit, px, measure, ink=False):
    """The width of one unit of a line; with ``ink`` without its trailing space."""
    kind, text = unit
    if kind == "icon":
        return ICON_ADVANCE * px
    if ink:
        text = text.rstrip(_BLANK)
    return measure(kind, text, px) if text else 0.0


def _add_widths(start, units, px, measure, ink=False):
    """``start`` plus the widths of units; with ``ink`` without the space at the end of the last one.

    A plain loop, not ``sum()``: that corrects the rounding errors of floats, a loop in JavaScript does not,
    and the two could then break a line at different places.
    """
    width = start
    for i, unit in enumerate(units):
        width += unit_width(unit, px, measure, ink=ink and i == len(units) - 1)
    return width


def line_width(units, px, measure):
    """The width of a line of units, without the space at its end."""
    return _add_widths(0.0, units, px, measure, ink=True)


def _word_starts(units):
    """Where the words of a line start. Units without a space between them (``**Swift**.``) are one word."""
    return [i for i, unit in enumerate(units) if not _is_space(unit)
            and (i == 0 or _ends_with_space(units[i - 1]))]


def _groups(units):
    """Units cut into what stays together: up to and with the first one that ends with a space."""
    groups, group = [], []
    for unit in units:
        group.append(unit)
        if _ends_with_space(unit):
            groups.append(group)
            group = []
    if group:
        groups.append(group)
    return groups


def _break_paragraph(runs, width, px, measure):
    """``(lines, torn)``: ``torn`` says that a group of several units was too wide and had to be broken."""
    pieces, torn = [], False
    for group in _groups(_units(runs)):
        if line_width(group, px, measure) > width:      # only a group too wide by itself is broken between its parts
            pieces.extend([unit] for unit in group)
            torn = torn or len(group) > 1
        else:
            pieces.append(group)
    lines, line, used = [], [], 0.0
    for piece in pieces:
        if line and _add_widths(used, piece, px, measure, ink=True) > width:
            lines.append(line)
            line, used = [], 0.0
        if not line and all(map(_is_space, piece)):
            continue
        line.extend(piece)
        used = _add_widths(used, piece, px, measure)
    if line:
        lines.append(line)
    # No word alone on the last line: the last word of the line before comes down to it.
    if len(lines) > 1 and len(_word_starts(lines[-1])) == 1:
        starts = _word_starts(lines[-2])
        if len(starts) > 1:
            last = lines[-2][starts[-1]:] + lines[-1]
            if line_width(last, px, measure) <= width:
                lines[-2:] = [lines[-2][:starts[-1]], last]
    return lines, torn


def paragraph_gap(paragraph, px):
    """The space above a paragraph that is not the first."""
    return (PARAGRAPH_GAP + (FLAVOUR_GAP if paragraph["flavour"] else 0.0)) * px


def block_height(lines, paragraphs, px):
    """The height of broken lines at a size, with the gaps between their paragraphs."""
    height = len(lines) * LINE_HEIGHT * px
    for before, line in zip(lines, lines[1:]):
        if line["paragraph"] != before["paragraph"]:
            height += paragraph_gap(paragraphs[line["paragraph"]], px)
    return height


def fit_block(paragraphs, width, height, max_px, min_px, step, measure):
    """Break paragraphs into lines at the largest size, ``max_px`` down to ``min_px``, that fits the box.

    A size fits when the lines are not too high together and none of them is wider than the box. The first
    choice is the largest size at which nothing that belongs together (``**Swift**.``, ``{ember}{ember}:``) had
    to be broken; only when no size down to ``min_px`` allows that, the largest size that fits with such a break.

    Returns ``{"px", "fits", "lines": [{"paragraph": int, "units": [(kind, text)]}]}``; when nothing
    fits, the lines at ``min_px`` with ``fits`` false.
    """
    low = float(min_px)
    top = max(float(max_px), low)
    if not paragraphs:
        return {"px": top, "fits": True, "lines": []}
    # Above height / LINE_HEIGHT one line alone is too high: those sizes are skipped, the others stay the same.
    tries = max(0, math.floor((top - height / LINE_HEIGHT) / step) - 1)
    second = None                                       # the largest size that fits only with a broken group
    while True:
        px = max(low, top - tries * step)
        lines, torn = [], False
        for i, paragraph in enumerate(paragraphs):
            broken, was_torn = _break_paragraph(paragraph["runs"], width, px, measure)
            lines.extend({"paragraph": i, "units": units} for units in broken)
            torn = torn or was_torn
        fits = (block_height(lines, paragraphs, px) <= height
                and all(line_width(line["units"], px, measure) <= width for line in lines))
        if fits and not torn:
            return {"px": px, "fits": True, "lines": lines}
        if fits and second is None:
            second = {"px": px, "fits": True, "lines": lines}
        if px <= low:
            return second or {"px": px, "fits": False, "lines": lines}
        tries += 1
