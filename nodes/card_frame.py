# Card Maker frame — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# The panels of a card's frame, taken from its layout, for an image model that draws the frame: which field is a plate,
# a window or a badge, the size and the colours of the flat sketch, and the caption that the ITL Ideogram 4 Prompt Builder
# reads. Standard library only; the caption is made by nodes/layout_formats.py, the pack's one home of that format.
# Mirrored in web/js/card_frame.js - keep the two in sync. The sketch itself is drawn in nodes/card_draw.py.
#
# The specification is docs/issues/2026-12-22-card-maker-8-frame-from-layout.md.
from .card_core import half_up, lies_across
from .layout_formats import build_ideogram, compact, ideogram_scene

PANEL_KINDS = ("plate", "window", "badge", "none")          # what the key "frame" of a field can say
PANEL_WORDS = {"plate": "a calm plain panel for text", "window": "an empty window, flat black", "badge": "a small plain badge"}
CARD_WORDS = "a trading card frame"                         # of the whole frame, when the layout says nothing
MOST_FRAME_WORDS = 300                                      # characters; the rest is left out

SKETCH_LONG = 1568                  # px of the longer side of the sketch
SKETCH_STEP = 32                    # both sides are multiples of this
SKETCH_LEAST = 64                   # px: no side is shorter
SKETCH_GROUND = "#808080"
SKETCH_COLOURS = {"plate": "#e8e0cc", "window": "#000000", "badge": "#e8e0cc"}
SKETCH_LINE = "#202020"             # around a badge
SKETCH_LINE_PX = 4                  # its width, in a badge that has room for it

# What is stripped from the words of a panel: all that strip() in Python or trim() in JavaScript takes off, so that neither finds
# words blank that the other one keeps.
_WORDS_EDGE = ("\t\n\v\f\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
               "\u2028\u2029\u202f\u205f\u3000\ufeff")
_GRID = 1000                        # of the boxes in a caption


def _words(value, default):
    """Words for the model as a layout holds them. A layout can come from anywhere: what is no text counts as empty."""
    text = value.strip(_WORDS_EDGE)[:MOST_FRAME_WORDS] if isinstance(value, str) else ""
    return text or default


def _rounded(value, steps):
    return half_up(value * steps) / steps


def panel_kind(field):
    """What a field is in the frame: its key ``frame``, or the default of its kind when that is none of PANEL_KINDS."""
    if field.get("frame") in PANEL_KINDS:
        return field["frame"]
    kind = field["kind"]
    if kind == "shape" or (kind == "picture" and field.get("fit") == "fill"):
        return "none"
    return {"picture": "window", "icons": "badge"}.get(kind, "plate")


def _held_box(field, layout):
    """The place of a field held on the card, as [x, y, width, height] in parts of it, or ``None`` when nothing of it is there.

    A field turned by a quarter lies across, around the same middle, as the finished card has it.
    """
    x, y, w, h = field["box"]
    if lies_across(field):
        aspect = layout["size"]["width_mm"] / layout["size"]["height_mm"]
        x, y, w, h = x + w / 2 - h / aspect / 2, y + h / 2 - w * aspect / 2, h / aspect, w * aspect
    left, top, right, bottom = (max(0.0, min(1.0, v)) for v in (x, y, x + w, y + h))
    box = [_rounded(v, 10_000) for v in (left, top, right - left, bottom - top)]
    return box if box[2] > 0 and box[3] > 0 else None


def frame_panels(layout):
    """The panels of the frame in the order of the fields: ``[{"name", "kind", "box", "words"}, ...]``.

    Hidden fields, fields that are not in the frame, and those that lie off the card are left out.
    """
    panels = []
    for field in layout["fields"]:
        kind = panel_kind(field)
        box = None if field.get("hide") or kind == "none" else _held_box(field, layout)
        if box:
            panels.append({"name": field.get("name") or field.get("label") or field.get("takes") or field["kind"],
                           "kind": kind, "box": box, "words": _words(field.get("frameWords"), PANEL_WORDS[kind])})
    return panels


def sketch_size(layout):
    """Width and height of the sketch in pixels: the card's proportions as far as multiples of 32 allow."""
    width, height = layout["size"]["width_mm"], layout["size"]["height_mm"]
    short = SKETCH_LONG * min(width, height) / max(width, height)
    short = max(SKETCH_LEAST, half_up(short / SKETCH_STEP) * SKETCH_STEP)
    return (SKETCH_LONG, short) if width > height else (short, SKETCH_LONG)


def badge_line(width, height):
    """The width in pixels of the line around a badge of this size in the sketch: never more than there is room for. 0 is no line."""
    return min(SKETCH_LINE_PX, min(width, height) // 2)


def _caption_box(panel):
    # The edges are put on the caption's grid here, exact halves up: build_ideogram and its twin round those differently.
    x, y, w, h = panel["box"]
    left, top, right, bottom = (_rounded(v, _GRID) for v in (x, y, x + w, y + h))
    return {"x": left, "y": top, "w": right - left, "h": bottom - top, "type": "obj", "text": "", "desc": panel["words"], "palette": []}


def frame_caption(layout):
    """The caption the ITL Ideogram 4 Prompt Builder reads: one element per panel, and the sentence for the whole frame."""
    width, height = sketch_size(layout)
    scene = ideogram_scene(high_level_description=_words(layout.get("frameWords"), CARD_WORDS))
    return build_ideogram([_caption_box(panel) for panel in frame_panels(layout)], scene, width=width, height=height)


def frame_boxes(layout):
    """``frame_caption`` as JSON text."""
    return compact(frame_caption(layout))
