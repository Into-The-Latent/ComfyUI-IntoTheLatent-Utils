# Ideogram 4.6 image edit, comfy-free core — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
#
# Mirrored by web/js/image_edit_core.js (caption, summary, problems); keep the two in step. Specification in
# docs/issues/2026-12-14-ideogram-image-edit.md.
"""The instruction caption of an Ideogram 4.6 edit from the editor's boxes, and the pixels around it.

An edit is a box of the shared editor ({x, y, w, h} fractions, type, text, desc) whose type is the tool that made it:
``add``, ``change``, ``text`` or ``remove``. A box drawn with the brush also carries ``strokes`` (polylines, as
fractions of the box) and ``brush`` (pen width as a fraction of the picture's width).
"""
import json

import numpy as np
from PIL import Image, ImageDraw

from .layout_formats import exported_boxes, norm_bbox, num, text

TOOLS = ("add", "change", "text", "remove")
LABELS = {"add": "Add", "change": "Change", "text": "Text", "remove": "Remove"}
ENTRY_TYPES = {"add": "object_add", "change": "object_reference:object_modify",
               "text": "text_reference:text_modify", "remove": "object_remove"}
PAINT = (255, 0, 255)                                        # what a Remove area looks like to the model
GRID = 32                                                    # reference pictures are read in 32 px steps
MIN_SIDE = 256


# ── edits ──────────────────────────────────────────────────────────────────────────────────────

def tool(box):
    return box.get("type") if box.get("type") in TOOLS else "change"


def active_edits(boxes):
    """The edits that count: placed, switched on, no groups. Their number is the one the editor shows."""
    keep = {id(b) for b in exported_boxes(boxes)}
    out = []
    for i, box in enumerate(boxes):
        if id(box) not in keep or box.get("nobbox"):
            continue
        nums = [num(box.get(k)) for k in ("x", "y", "w", "h")]
        if any(v is None for v in nums) or not nums[2] or not nums[3]:
            continue
        out.append((i + 1, box))
    return out


def problems(boxes):
    """One sentence per edit that cannot be sent yet."""
    out = []
    for n, box in active_edits(boxes):
        kind = tool(box)
        if kind == "text" and not text(box.get("text")).strip():
            out.append(f"Edit {n} (Text): type the words that should appear there.")
        elif kind in ("add", "change") and not text(box.get("desc")).strip():
            what = "what should be there" if kind == "add" else "how it should look"
            out.append(f"Edit {n} ({LABELS[kind]}): say {what}.")
    return out


# ── caption ────────────────────────────────────────────────────────────────────────────────────

def _sentence(s):
    s = " ".join(s.split())
    return s if not s or s[-1] in ".!?" else s + "."


def _bare(s):
    return " ".join(s.split()).rstrip(".!? ")


def entry_desc(box):
    kind, desc = tool(box), text(box.get("desc")).strip()
    if kind == "remove":
        behind = _bare(desc) or "what is around it"
        return f"Remove the magenta paint on image 1; behind it is only {behind}, nothing else."
    if kind == "text":
        words = text(box.get("text")).strip()
        return f'The text here now reads "{words}"' + (f", {_bare(desc)}." if desc else ".")
    return _sentence(desc)


def summary(edits):
    """The high level sentence when the user wrote none: what the edits are, in a few words each."""
    parts = []
    for _, box in edits:
        kind, desc = tool(box), _bare(text(box.get("desc")))
        if kind == "remove":
            parts.append("the painted thing gone")
        elif kind == "text":
            parts.append(f'the text "{text(box.get("text")).strip()}"')
        else:
            parts.append(("added: " if kind == "add" else "changed: ") + desc)
    return "The same picture from image 1 with these changes: " + "; ".join(parts) + "."


def build_caption(boxes, instruction=""):
    """The instruction caption, keys in the order Ideogram's caption checker wants them."""
    edits, whole = active_edits(boxes), " ".join(text(instruction).split())
    changes = [{"type": ENTRY_TYPES[tool(b)], "bbox": norm_bbox(b), "desc": entry_desc(b)} for _, b in edits]
    if whole:                                                # everything may change: only the things themselves stay
        same = [{"type": "background_reference",
                 "desc": "The people, the things and their places from image 1, apart from what is asked for."}]
        style_same = []
    else:
        same = [{"type": "background_reference", "desc": "Everything else of image 1 stays exactly as it is."}]
        style_same = [{"type": "style_reference", "desc": "The look, the colours and the light of image 1."}]
    return {"instruction_caption": {
        "high_level_instruction": _sentence(whole) if whole else summary(edits),
        "content_change_instructions": changes,
        "content_that_stay_the_same": same,
        "style_change_instructions": [],
        "style_that_stay_the_same": style_same}}


def caption_json(caption, pretty=False):
    if pretty:
        return json.dumps(caption, ensure_ascii=False, indent=4)
    return json.dumps(caption, ensure_ascii=False, separators=(",", ":"))


# ── pixels ─────────────────────────────────────────────────────────────────────────────────────

def target_size(width, height, max_megapixels=4.0):
    """Multiples of 32 near the picture's own size: shrunk to ``max_megapixels``, a short side under 256 px enlarged."""
    scale = min(1.0, (max_megapixels * 1024 * 1024 / (width * height)) ** 0.5)
    scale = max(scale, MIN_SIDE / min(width, height))
    return tuple(max(MIN_SIDE, round(v * scale / GRID) * GRID) for v in (width, height))


def edit_area(box, width, height):
    """Boolean [height, width] array of one edit: its box, or its brush strokes."""
    area = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(area)
    x, y, w, h = (num(box.get(k)) or 0.0 for k in ("x", "y", "w", "h"))
    strokes = box.get("strokes")
    if isinstance(strokes, list) and strokes and tool(box) == "remove":
        pen = max(1.0, (num(box.get("brush")) or 0.05) * width)
        for line in strokes:
            pts = [((x + p[0] * w) * width, (y + p[1] * h) * height) for p in line
                   if isinstance(p, (list, tuple)) and len(p) == 2 and num(p[0]) is not None and num(p[1]) is not None]
            if len(pts) > 1:
                draw.line(pts, fill=255, width=max(1, round(pen)), joint="curve")
            for px, py in pts:                               # round ends and joints
                draw.ellipse([px - pen / 2, py - pen / 2, px + pen / 2, py + pen / 2], fill=255)
    else:
        x1, x2 = sorted((x, x + w))
        y1, y2 = sorted((y, y + h))
        draw.rectangle([round(x1 * width), round(y1 * height), round(x2 * width) - 1, round(y2 * height) - 1], fill=255)
    return np.asarray(area) > 127


def paint_removals(image, boxes):
    """Copy of a [H, W, 3] float picture with every Remove area filled with the marker colour."""
    out = np.array(image, dtype=np.float32, copy=True)
    for _, box in active_edits(boxes):
        if tool(box) == "remove":
            out[edit_area(box, out.shape[1], out.shape[0])] = np.array(PAINT, dtype=np.float32) / 255.0
    return out


def edits_mask(boxes, width, height):
    """Float [H, W] mask of everything that is edited."""
    out = np.zeros((height, width), dtype=np.float32)
    for _, box in active_edits(boxes):
        out[edit_area(box, width, height)] = 1.0
    return out


# ── protect ────────────────────────────────────────────────────────────────────────────────────

def _box_mean(a, r):
    """Mean over a (2r+1) square, edges repeated."""
    if r < 1:
        return a.astype(np.float64)
    out = a.astype(np.float64)
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis)
        n = c.shape[axis]
        out = (np.take(c, range(2 * r + 1, n), axis) - np.take(c, range(0, n - 2 * r - 1), axis)) / (2 * r + 1)
    return out


def _grow(area, r):
    return _box_mean(area, r) > 1e-9


def protect(source, result, boxes, margin=0.02, feather=0.02, match_colours=True):
    """The result inside the edits, the source everywhere else ([H, W, 3] float pictures of one size).

    The result counts fully up to ``margin`` around an edit and fades out over ``2 * feather`` after that (both as
    fractions of the width). The model shifts the colours of a whole picture slightly; ``match_colours`` measures
    that shift in the fading rim of each edit and takes it back, so no edge shows.
    """
    source = np.asarray(source, dtype=np.float32)
    result = np.asarray(result, dtype=np.float32)
    height, width = source.shape[:2]
    m, f = max(0, round(margin * width)), max(1, round(feather * width))
    areas = [edit_area(b, width, height) for _, b in active_edits(boxes)]
    out = source.copy()
    for i, area in enumerate(areas):
        rows, cols = np.flatnonzero(area.any(1)), np.flatnonzero(area.any(0))
        if not len(rows):
            continue
        reach = m + 2 * f + 1                                # only the surroundings of this edit are worked on
        win = (slice(max(0, rows[0] - reach), rows[-1] + reach + 1), slice(max(0, cols[0] - reach), cols[-1] + reach + 1))
        weight = np.clip(_box_mean(_grow(area[win], m + f), f), 0.0, 1.0)
        weight[weight > 1 - 1e-9] = 1.0
        new = result[win]
        if match_colours:
            rim = (weight > 0.02) & (weight < 0.98)
            for k, other in enumerate(areas):
                if k != i:
                    rim &= ~other[win]
            if rim.sum() >= 64:
                new = new + np.clip(np.median(source[win][rim] - new[rim], axis=0), -0.06, 0.06)
        w = weight[..., None]
        out[win] = out[win] * (1 - w) + np.clip(new, 0.0, 1.0) * w
    return out.astype(np.float32)


def resize(image, width, height):
    """[H, W, 3] float picture at another size (Lanczos); the same array when the size fits already."""
    image = np.asarray(image, dtype=np.float32)
    if image.shape[:2] == (height, width):
        return image
    planes = [np.asarray(Image.fromarray(image[..., c], mode="F").resize((width, height), Image.LANCZOS)) for c in range(3)]
    return np.clip(np.stack(planes, -1), 0.0, 1.0).astype(np.float32)


def parse_picture(picture_json):
    """The picture stored with the node: {name, subfolder, type} in ComfyUI's input folder, or None."""
    try:
        p = json.loads(picture_json) if picture_json and picture_json.strip() else None
    except ValueError:
        return None
    if not isinstance(p, dict) or not text(p.get("name")).strip():
        return None
    return {"name": text(p["name"]), "subfolder": text(p.get("subfolder")), "type": "input"}
