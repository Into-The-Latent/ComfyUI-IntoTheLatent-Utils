# Image Batch node — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# The picture twin of ITL Prompt Batch (nodes/prompt_batch.py); specification in
# docs/issues/2026-12-01-image-batch-node.md.
"""Rows of one picture with its positive and negative prompt, walked one row per queued run.

The front-end (web/js/image_batch.js) uploads the pictures once into ComfyUI's input folder
(subfolder ``itl_image_batch``, as the Multi Loaders do) and keeps the rows in the hidden
``rows_json`` widget, which is what runs. Per queued run the node gives out the row at ``index``:
its picture (at its own size), mask, prompts and file name without its ending. The index is
advanced by the node's own ``afterQueued`` hook and zeroed at batch start, exactly as in Prompt
Batch. Parsing lives in nodes/image_batch_core.py and is mirrored in web/js/image_batch_core.js.
"""
import os

from comfy_api.latest import io

from .image_batch_core import parse_rows, row_label, select_row, stem
from .multi_image_loader import _input_path, _load_image


def _row_path(rows, index):
    """``(row, used_index, path)`` for ``index``. Raises a sentence naming the row when its file is gone."""
    row, idx = select_row(rows, index)
    path = _input_path(row)
    if not os.path.isfile(path):
        raise ValueError(f"Row {idx + 1} ({row_label(row)!r}): the picture is gone from ComfyUI's input "
                         "folder - add it to the node again or remove the row.")
    return row, idx, path


class ITLImageBatch(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ITLImageBatch",
            display_name="ITL Image Batch",
            category="Into The Latent/image",
            search_aliases=["batch", "image", "images", "folder", "prompt", "json", "queue", "index", "edit"],
            description="""
Rows of one picture with its positive and negative prompt, one row per queued run - the picture
twin of ITL Prompt Batch.

- Add Images / Add Folder (or drop pictures onto the node): each picture becomes a row. Add Folder
  takes every .png/.jpg/.jpeg/.webp directly in the folder, in natural name order (2 before 10).
  Pictures are uploaded once into ComfyUI's input folder (subfolder itl_image_batch).
- Type the prompts into the rows, or press "Read from JSON" to fill them from a JSON list wired into
  json_in: entries with an "image" go to the row with that picture; a single entry goes into every
  row; otherwise prompt 1 to row 1, prompt 2 to row 2. Rows are never added or removed by it.
- "Check for images" counts the rows, resets the index to 0 and tells you how many runs to queue.
- index advances by 1 after each queued run; reset_index_at_batch_start zeroes it when a batch is
  queued. An index past the end clamps to the last row.

Outputs the row's picture (its own size, EXIF rotation applied), mask (from alpha, as Load Image),
positive, negative, the file name without its ending (for a save node's filename_prefix) and the
index used.""",
            inputs=[
                io.String.Input(
                    "json_in", optional=True, force_input=True,
                    tooltip="Optional STRING socket. Wire a text node holding a JSON prompt list here, then press "
                            "\"Read from JSON\" to fill the rows' prompts. Ignored at run time.",
                ),
                io.String.Input(
                    "rows_json", default="[]",
                    tooltip="The rows as JSON. Hidden in the UI and kept in sync by the front-end - edit the rows, "
                            "not this.",
                ),
                io.Int.Input(
                    "index", default=0, min=0, max=1_000_000, step=1,
                    tooltip="Which row to give out this run (0-based). The front-end advances it by 1 after each "
                            "queued run. \"Check for images\" resets it to 0.",
                ),
                io.Boolean.Input(
                    "reset_index_at_batch_start", default=True,
                    tooltip="When on, the index is reset to 0 at the start of every queued batch, so each batch "
                            "starts from the first row. Off = the index keeps its value between batches.",
                ),
            ],
            outputs=[
                io.Image.Output(display_name="image"),
                io.Mask.Output(display_name="mask"),
                io.String.Output(display_name="positive"),
                io.String.Output(display_name="negative"),
                io.String.Output(display_name="filename"),
                io.Int.Output(display_name="index"),
            ],
        )

    @classmethod
    def execute(cls, json_in=None, rows_json="[]", index=0, reset_index_at_batch_start=True) -> io.NodeOutput:
        # json_in and reset_index_at_batch_start are front-end-only (see web/js/image_batch.js): json_in
        # is the source of the "Read from JSON" button and the toggle is a queue-time behaviour. Both are
        # accepted here only so they serialize / the socket exists.
        rows = parse_rows(rows_json)
        row, idx, path = _row_path(rows, index)
        image, mask = _load_image(path, "off", 0, idx + 1)
        return io.NodeOutput(image, mask, row["positive"], row["negative"], stem(row_label(row)), idx)

    @classmethod
    def fingerprint_inputs(cls, json_in=None, rows_json="[]", index=0, reset_index_at_batch_start=True):
        # Index, the chosen row's prompts and its file's size and modification time: a changed prompt
        # or a replaced picture re-runs the node, the same row with the same file does not.
        try:
            rows = parse_rows(rows_json)
            row, idx = select_row(rows, index)
        except ValueError:
            return rows_json
        sig = [str(idx), row["positive"], row["negative"], f"{row['subfolder']}/{row['name']}"]
        try:
            st = os.stat(_input_path(row))
            sig.append(f"{st.st_size}:{st.st_mtime_ns}")
        except (OSError, ValueError):
            sig.append("missing")
        return "|".join(sig)
