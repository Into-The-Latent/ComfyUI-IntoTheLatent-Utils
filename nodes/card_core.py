# Card Maker core — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# Pure (comfy-free, Pillow-free) logic of the card nodes: reading layout and deck files, the columns a
# layout uses, colours and fills, text runs, and fitting text into a box. Standard library only.
# Mirrored in web/js/card_core.js - keep the two in sync. The drawing is in nodes/card_draw.py.
#
# The file formats are specified in docs/issues/2026-12-22-card-maker-1-composer.md. A broken file raises
# ValueError with one readable sentence that names the part and the reason.
import copy
import json
import math
import re

LAYOUT_FORMAT = "itl-card-layout"
FORMAT_VERSION = 1

KINDS = ("text", "textblock", "picture", "icons", "statbar", "list", "shape")

# The keys of a field the drawing reads, by the type it needs. Keys that are missing or null use their default.
_NUMBER_KEYS = ("weight", "scale", "max", "min", "lineW", "borderW", "radius", "rotate")
_TEXT_KEYS = ("takes", "showIf", "font", "align", "color", "label", "fit", "line", "fill", "border")
_BY_KEYS = ("colorBy", "fillBy")

_COLUMN = re.compile(r"\[([^\[\]]+)\]")
_HEX = re.compile(r"#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})")
_GRADIENT = re.compile(r"linear-gradient\((.*)\)", re.S)
_ANGLE = re.compile(r"(-?\d+(?:\.\d+)?)deg")
_STOP = re.compile(r"(#[0-9a-fA-F]+)(?:\s+(-?\d+(?:\.\d+)?)%)?")


# ---------- small helpers ----------
def _load_json(raw, what):
    try:
        return json.loads(raw.lstrip("\ufeff"))
    except json.JSONDecodeError as e:
        raise ValueError(f"{what} is not valid JSON: {e.msg} (line {e.lineno}, column {e.colno}).") from e


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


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
        if not _is_number(size.get(key)) or size[key] <= 0:
            raise ValueError(f'The size of the card layout needs "{key}", a number above 0.')
    for key, default in (("dpi", 300), ("corner_mm", 3), ("bleed_mm", 3), ("safe_mm", 3)):
        value = size.get(key)
        if value is None:
            value = default
        if not _is_number(value) or value < 0 or (key == "dpi" and value == 0):
            raise ValueError(f'The size of the card layout has a "{key}" that is not a usable number.')
        out[key] = value
    return out


def _read_fonts(fonts):
    if fonts is None:
        return {}
    if not isinstance(fonts, dict):
        raise ValueError('"fonts" of the card layout must be an object of font roles.')
    for role, files in fonts.items():
        if not isinstance(files, dict) or not all(isinstance(f, str) for f in files.values()):
            raise ValueError(f'The font role "{role}" of the card layout must name its files, '
                             'e.g. {"regular": "Cinzel[wght].ttf"}.')
    return fonts


def _read_field(field, index):
    where = f"field {index + 1}"
    if not isinstance(field, dict):
        raise ValueError(f"The card layout has a problem in {where}: a field must be an object.")
    kind = field.get("kind")
    if kind not in KINDS:
        raise ValueError(f'The card layout has a problem in {where}: the kind "{kind}" is not known '
                         f"(known: {', '.join(KINDS)}).")
    where = f"{where} ({field.get('name') or field.get('takes') or kind})"
    box = field.get("box")
    if not isinstance(box, list) or len(box) != 4 or not all(_is_number(v) for v in box):
        raise ValueError(f'The card layout has a problem in {where}: "box" must be four numbers, '
                         "x, y, width and height as parts of the card.")
    for key in _NUMBER_KEYS:
        if field.get(key) is not None and not _is_number(field[key]):
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must be a number.')
    for key in _TEXT_KEYS:
        if field.get(key) is not None and not isinstance(field[key], str):
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must be a text.')
    for key in _BY_KEYS:
        by = field.get(key)
        if by is not None and not (isinstance(by, dict) and isinstance(by.get("col"), str)
                                   and isinstance(by.get("map"), dict)
                                   and all(isinstance(v, str) for v in by["map"].values())):
            raise ValueError(f'The card layout has a problem in {where}: "{key}" must be '
                             '{"col": a column, "map": {value: colour}}.')
    cols = field.get("cols")
    if cols is not None and not (isinstance(cols, list) and all(_is_number(v) for v in cols)):
        raise ValueError(f'The card layout has a problem in {where}: "cols" must be a list of numbers.')
    return field


def read_layout(raw):
    """A layout file (JSON text or its parsed object), checked and with its defaults filled in.

    Unknown keys are kept. Raises ``ValueError`` with one sentence when the layout cannot be used.
    """
    data = _load_json(raw, "The card layout") if isinstance(raw, str) else copy.deepcopy(raw)
    if not isinstance(data, dict) or data.get("format") != LAYOUT_FORMAT:
        raise ValueError(f'This is not a card layout: a layout file says "format": "{LAYOUT_FORMAT}".')
    _check_version(data, "The card layout")
    fields = data.get("fields")
    if not isinstance(fields, list):
        raise ValueError('The card layout needs "fields", a list of fields.')
    background = data.get("background")
    if background is not None and not isinstance(background, str):
        raise ValueError('"background" of the card layout must be a colour, e.g. "#ffffff".')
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


def card_px(layout, dpi=None):
    """Width and height of a card in pixels, at the layout's DPI or the one given."""
    size = layout["size"]
    dpi = dpi or size["dpi"]
    return max(1, round(size["width_mm"] / 25.4 * dpi)), max(1, round(size["height_mm"] / 25.4 * dpi))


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
    if len(found) < 2 or not all(found):
        raise ValueError(f'"{fill}" is not a gradient this pack reads - write it as '
                         '"linear-gradient(160deg, #f3b26a, #a8341c 80%)" with two or more colours.')
    stops = [(parse_colour(s.group(1)), None if s.group(2) is None else float(s.group(2)) / 100) for s in found]
    return {"kind": "gradient", "angle": angle, "stops": _spread_stops(stops)}


# ---------- deck ----------
def read_deck(raw):
    """A deck: a deck file, a list of cards, or one card. Every value of a card becomes text.

    Returns ``{"name", "layout", "pictures", "cards"}`` plus the unknown keys of a deck file. An empty
    text is a deck without cards.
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
    else:
        data = {"cards": [data]}
    cards = []
    for i, card in enumerate(data["cards"]):
        if not isinstance(card, dict):
            raise ValueError(f"The deck has a problem in card {i + 1}: a card must be an object of "
                             'columns, e.g. {"name": "Drake"}.')
        cards.append({str(column): _as_text(value) for column, value in card.items()})
    pictures = data.get("pictures")
    return {**data, "name": _as_text(data.get("name")), "layout": _as_text(data.get("layout")),
            "pictures": pictures if isinstance(pictures, dict) else {}, "cards": cards}


def card_label(card, index):
    """The name a report uses for a card: its name, title or id, else its number in the deck."""
    for column in ("name", "title", "id"):
        text = _as_text(card.get(column)).strip()
        if text:
            return text
    return f"card {index + 1}"
