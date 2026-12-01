# Image Batch core — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# Pure (comfy-free) logic of the ITL Image Batch node (nodes/image_batch.py): parsing the hidden
# rows_json, picking the row for an index, the file name without its ending, and the three
# "Read from JSON" cases. Mirrored in web/js/image_batch_core.js — keep the two in sync.
#
# The prompt list "Read from JSON" takes is the one ITL Prompt Batch reads (parse_prompts of
# nodes/prompt_batch_core.py, reused here unchanged), plus an optional "image" key per entry.
import json
import logging

from .prompt_batch_core import parse_prompts

logger = logging.getLogger(__name__)

NO_ROWS = 'ITL Image Batch has no pictures - add them with "Add Images" or "Add Folder" first.'


def parse_rows(raw):
    """Parse the rows_json widget into ``[{"name", "subfolder", "type", "positive", "negative"}, ...]``.

    Each row may also carry ``source``: the file name the picture had on the user's disk, kept when
    ComfyUI's upload had to rename it (``07 (1).png`` for a second, different ``07.png``), so the
    ``filename`` output still says ``07``. An empty text or ``[]`` is no rows (``[]``). Raises
    ``ValueError`` with a readable sentence on anything malformed.
    """
    text = (raw or "").strip()
    if not text:
        return []
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise ValueError(f"The rows of ITL Image Batch are not valid JSON: {e.msg} "
                         f"(line {e.lineno}, column {e.colno}).") from e
    if not isinstance(data, list):
        raise ValueError('The rows of ITL Image Batch must be a JSON list, e.g. [{"name": "01.png"}, ...].')

    rows = []
    for i, entry in enumerate(data):
        where = f"Row {i + 1}"
        if not isinstance(entry, dict):
            raise ValueError(f"{where}: each row must be an object with a 'name' field.")
        name = entry.get("name")
        if not isinstance(name, str) or not name.strip():
            raise ValueError(f"{where}: 'name' must be a non-empty string.")
        row = {"name": name, "subfolder": "", "type": "input", "positive": "", "negative": ""}
        for key in ("subfolder", "positive", "negative"):
            value = entry.get(key)
            if value is None:
                continue
            if not isinstance(value, str):
                raise ValueError(f"{where}: '{key}' must be a string.")
            row[key] = value
        source = entry.get("source")
        if source is not None:
            if not isinstance(source, str):
                raise ValueError(f"{where}: 'source' must be a string.")
            if source.strip():
                row["source"] = source
        rows.append(row)
    return rows


def select_row(rows, index):
    """Pick the row at ``index``, clamping into range like ITL Prompt Batch.

    Returns ``(row, used_index)``. Raises ``ValueError`` when there are no rows.
    """
    count = len(rows)
    if not count:
        raise ValueError(NO_ROWS)
    try:
        idx = int(index)
    except (TypeError, ValueError):
        logger.warning("ITL Image Batch: index %r is not an int, using 0.", index)
        idx = 0
    if idx < 0:
        logger.warning("ITL Image Batch: index %d < 0, clamping to 0.", idx)
        idx = 0
    elif idx >= count:
        logger.warning("ITL Image Batch: index %d >= count %d, clamping to the last row.", idx, count)
        idx = count - 1
    return rows[idx], idx


def stem(name):
    """The file name without folder and ending: ``07.png`` -> ``07``, ``a.b.png`` -> ``a.b``.

    A leading dot is not an ending (``.png`` stays ``.png``).
    """
    base = str(name or "").replace("\\", "/").rsplit("/", 1)[-1]
    dot = base.rfind(".")
    return base[:dot] if dot > 0 else base


def row_label(row):
    """The name the user knows the row's picture by: its original file name if the upload renamed it."""
    return row.get("source") or row["name"]


def _match_key(name):
    return stem(name).lower()


def _prompt_images(prompts_raw):
    """The optional ``image`` of every entry of a prompt list (``None`` where an entry has none).

    ``parse_prompts`` has already validated the list's shape, so this only reads the extra key.
    """
    data = json.loads(prompts_raw.strip())
    if isinstance(data, dict):
        data = data["prompts"]
    images = []
    for i, entry in enumerate(data):
        image = entry.get("image") if isinstance(entry, dict) else None
        if image is not None and not isinstance(image, str):
            raise ValueError(f"Prompt #{i + 1}: 'image' must be a string (a picture's file name).")
        images.append(image if image and image.strip() else None)
    return images


def apply_prompts(rows, prompts_raw):
    """Fill the prompt boxes of existing rows from a prompt list. Never adds or removes rows.

    Three cases, checked in this order:

    1. ``name``: at least one entry names its picture (``"image": "03.png"``). Each such entry goes
       to every row whose file name matches, ignoring case and the ending. Entries that match no
       row, and entries in that list without an ``image``, are reported in ``unmatched``.
    2. ``all``: the list has exactly one entry; its prompts go into every row.
    3. ``order``: prompt 1 to row 1, prompt 2 to row 2, ... Left-over prompts are counted in
       ``extra_prompts``, left-over rows (which keep their text) in ``extra_rows``.

    A filled row takes the entry's positive and negative (no negative in the entry = empty).
    Returns ``(new_rows, report)``; ``report`` is ``{"mode", "filled", "unmatched", "extra_prompts",
    "extra_rows"}``. Raises ``ValueError`` on a malformed list and when there are no rows yet.
    """
    if not rows:
        raise ValueError("There are no rows yet - add pictures first, then read the prompts from JSON.")
    prompts = parse_prompts(prompts_raw)
    images = _prompt_images(prompts_raw)
    new_rows = [dict(r) for r in rows]
    report = {"mode": "", "filled": 0, "unmatched": [], "extra_prompts": 0, "extra_rows": 0}

    if any(images):
        report["mode"] = "name"
        filled = set()
        for k, ((positive, negative), image) in enumerate(zip(prompts, images)):
            if image is None:
                report["unmatched"].append(f"#{k + 1}")
                continue
            key = _match_key(image)
            hits = [i for i, r in enumerate(new_rows) if _match_key(row_label(r)) == key]
            if not hits:
                report["unmatched"].append(image)
            for i in hits:
                new_rows[i]["positive"], new_rows[i]["negative"] = positive, negative
                filled.add(i)
        report["filled"] = len(filled)
    elif len(prompts) == 1:
        report["mode"] = "all"
        positive, negative = prompts[0]
        for r in new_rows:
            r["positive"], r["negative"] = positive, negative
        report["filled"] = len(new_rows)
    else:
        report["mode"] = "order"
        n = min(len(prompts), len(new_rows))
        for i in range(n):
            new_rows[i]["positive"], new_rows[i]["negative"] = prompts[i]
        report["filled"] = n
        report["extra_prompts"] = len(prompts) - n
        report["extra_rows"] = len(new_rows) - n
    return new_rows, report
