# Ideogram 4.6 Image Edit nodes — part of ComfyUI-IntoTheLatent-Utils.
#
# Shares its visual editor with the Ideogram 4 Prompt Builder (nodes/ideogram4_nodes.py,
# web/js/ideogram4_prompt_builder.js), which is derived from ComfyUI-KJNodes by Kijai,
# licensed under GPL-3.0; this file and pack remain GPL-3.0.
# Upstream: https://github.com/kijai/ComfyUI-KJNodes
#
"""Draw an edit on a picture; the node writes what Ideogram 4.6 needs for it.

``ITLIdeogram46ImageEdit`` turns boxes (Add / Change / Text / Remove) into the instruction caption and gives out the
picture with the Remove areas blurred away, sized for the model. ``ITLImageEditProtect`` takes the finished edit and
puts the source back everywhere outside the boxes. The picture comes from the wire when one is connected, else it is
the one stored with the node (the hidden ``picture`` widget, written by web/js/image_edit.js).
Specification: docs/issues/2026-12-14-ideogram-image-edit.md.
"""
import os
import uuid

import numpy as np
import torch
from PIL import Image

from comfy_api.latest import io
from comfy_execution.graph_utils import ExecutionBlocker

from . import image_edit_core as core
from . import layout_formats as lf
from .multi_image_loader import _input_path, _load_image

EditInfo = io.Custom("ITL_EDIT_INFO")
OUTPUTS = 9                                                  # of ITLIdeogram46ImageEdit


def _tensor(array):
    return torch.from_numpy(np.ascontiguousarray(array)).unsqueeze(0)


def _sized(image, max_megapixels):
    """First picture of an IMAGE batch as a [H, W, 3] float array at a size the model reads."""
    array = image[0, ..., :3].detach().cpu().float().numpy()
    if array.shape[-1] == 1:                                 # a grey picture
        array = np.repeat(array, 3, -1)
    width, height = core.target_size(array.shape[1], array.shape[0], max_megapixels)
    return core.resize(array, width, height)


def _stored_picture(picture):
    stored = core.parse_picture(picture)
    if stored is None:
        raise ValueError("ITL Ideogram 4.6 Image Edit: there is no picture yet. Drop one into the editor, "
                         "or connect a Load Image node to 'image'.")
    path = _input_path(stored)
    if not os.path.isfile(path):
        raise ValueError(f"ITL Ideogram 4.6 Image Edit: the picture {stored['name']!r} is gone from ComfyUI's input "
                         "folder. Drop it into the editor again.")
    return _load_image(path, "off", 0, 1)[0]


def _show(array):
    """Save a wired picture to the temp folder, so the editor can show one that only exists after a run."""
    import folder_paths
    folder = folder_paths.get_temp_directory()
    os.makedirs(folder, exist_ok=True)
    name = f"itl_image_edit_{uuid.uuid4().hex[:12]}.jpg"
    Image.fromarray((array * 255).round().clip(0, 255).astype(np.uint8)).save(os.path.join(folder, name), quality=92)
    return {"filename": name, "subfolder": "", "type": "temp"}


class ITLIdeogram46ImageEdit(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ITLIdeogram46ImageEdit",
            display_name="ITL Ideogram 4.6 Image Edit",
            category="Into The Latent/image",
            search_aliases=["ideogram", "edit", "inpaint", "remove", "object", "bbox", "instruction caption"],
            is_experimental=True,
            description="""
Draw on a picture what Ideogram 4.6 should change. Pick a tool and drag a box:

- Add: something new appears in the box. Say what.
- Change: the thing in the box changes. Say how it should look.
- Text: the words in the box change. Type them exactly.
- Remove: what is in the box goes away. Switch to the brush for odd shapes.

Get a picture in: drop, paste or open it in the editor, connect a Load Image node, or press
"Edit this picture" in the ITL Ideogram 4 Prompt Builder.

Wiring: prompt goes into CLIP Text Encode, image into Set Reference Multi Latent (image_2 and image_3 behind it),
width and height into the Ideogram 4 Scheduler (12 steps, mu 1.25, std 2.25, alpha 0.25). After VAE Decode,
ITL Image Edit Protect takes edit_info and puts your original back everywhere outside the boxes.

With nothing drawn and no instruction, this node and everything behind it is skipped, so it can share a workflow
with the part that makes the picture. Needs ComfyUI 0.48.0 or newer for the model itself.""",
            inputs=[
                io.String.Input("instruction", multiline=True, default="",
                                tooltip="For an edit of the whole picture, e.g. 'Make it a snowy night'. Leave it empty when "
                                        "only your boxes should change. While it is filled, nothing is protected."),
                io.Boolean.Input("protect", default=True, label_on="protect the rest", label_off="off",
                                 tooltip="ITL Image Edit Protect puts your original back everywhere outside the edits. Only "
                                         "works with that node behind VAE Decode, and not for an edit of the whole picture."),
                io.Float.Input("max_megapixels", default=4.0, min=0.25, max=16.0, step=0.25,
                               tooltip="Larger pictures are shrunk to about this size before the edit. 4 is about 2048 x 2048."),
                io.Image.Input("image", optional=True,
                               tooltip="The picture to edit. Connected, it is used instead of the one in the editor."),
                io.Image.Input("image_2", optional=True, tooltip="A second picture, for 'the teapot from image 2'."),
                io.Image.Input("image_3", optional=True, tooltip="A third picture, for 'the jacket from image 3'."),
                io.String.Input("picture", default="", socketless=True, advanced=True,
                                tooltip="The picture stored with the node (managed by the node UI)."),
                io.Int.Input("width", default=1024, min=16, max=16384, socketless=True, advanced=True,
                             tooltip="Size of the picture in the editor (managed by the node UI)."),
                io.Int.Input("height", default=1024, min=16, max=16384, socketless=True, advanced=True,
                             tooltip="Size of the picture in the editor (managed by the node UI)."),
                io.String.Input("elements_data", default="", socketless=True, advanced=True,
                                tooltip="Serialized edits from the editor (managed by the node UI)."),
                io.Int.Input("bg_brightness", default=100, min=0, max=100, socketless=True, advanced=True,
                             tooltip="Brightness of the picture in the editor (managed by the node UI slider)."),
                io.String.Input("output_format", default="compact", socketless=True, advanced=True,
                                tooltip="Output JSON formatting (set via the editor toolbar): 'compact' or 'pretty'."),
            ],
            outputs=[
                io.String.Output(display_name="prompt"),
                io.Image.Output(display_name="image", tooltip="The picture for the model: sized, with a soft blur where something is removed."),
                io.Image.Output(display_name="image_2"),
                io.Image.Output(display_name="image_3"),
                EditInfo.Output(display_name="edit_info", tooltip="For ITL Image Edit Protect."),
                io.Mask.Output(display_name="mask", tooltip="White where you edit."),
                io.BoundingBox.Output(display_name="bboxes"),
                io.Int.Output(display_name="width"),
                io.Int.Output(display_name="height"),
            ],
        )

    @classmethod
    def execute(cls, instruction="", protect=True, max_megapixels=4.0, picture="", width=1024, height=1024,
                elements_data="", bg_brightness=100, output_format="compact", image=None, image_2=None,
                image_3=None) -> io.NodeOutput:
        boxes = lf.parse_json_list(elements_data)
        edits, whole = core.active_edits(boxes), instruction.strip()
        if not edits and not whole:                          # nothing asked for: everything behind this node sits out
            ui = {"itl_note": ["Nothing to edit yet, so this part was skipped. Draw an edit on the picture first."]}
            if image is not None:                            # but its picture is here now: show it, so it can be drawn on
                source = _sized(image, max_megapixels)
                ui.update(dims=[source.shape[1], source.shape[0]], itl_source=[_show(source)])
            return io.NodeOutput(*[ExecutionBlocker(None)] * OUTPUTS, ui=ui)
        open_points = core.problems(boxes)
        if open_points:
            raise ValueError("ITL Ideogram 4.6 Image Edit: " + " ".join(open_points))

        source = _sized(image if image is not None else _stored_picture(picture), max_megapixels)
        height, width = source.shape[:2]
        references = [None if ref is None else _tensor(_sized(ref, max_megapixels)) for ref in (image_2, image_3)]
        prompt = core.caption_json(core.build_caption(boxes, instruction), output_format == "pretty")
        info = {"source": source, "boxes": [b for _, b in edits], "protect": bool(protect) and not whole}
        ui = {"dims": [width, height]}
        if image is not None:
            ui["itl_source"] = [_show(source)]
        return io.NodeOutput(prompt, _tensor(core.clear_removals(source, boxes)), *references, info,
                             torch.from_numpy(core.edits_mask(boxes, width, height)).unsqueeze(0),
                             lf.bbox_outputs([b for _, b in edits], width, height), width, height, ui=ui)

    @classmethod
    def fingerprint_inputs(cls, instruction="", protect=True, max_megapixels=4.0, picture="", width=1024, height=1024,
                           elements_data="", bg_brightness=100, output_format="compact", image=None, image_2=None,
                           image_3=None):
        # The stored file's size and modification time, so a replaced picture re-runs the node. width, height and
        # bg_brightness only concern the editor.
        stored = core.parse_picture(picture)
        try:
            st = os.stat(_input_path(stored)) if stored else None
            return f"{st.st_size}:{st.st_mtime_ns}" if st else "none"
        except (OSError, ValueError):
            return "missing"


class ITLImageEditProtect(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ITLImageEditProtect",
            display_name="ITL Image Edit Protect",
            category="Into The Latent/image",
            search_aliases=["ideogram", "edit", "protect", "snapback", "composite", "restore"],
            is_experimental=True,
            description="""
Puts your original back everywhere outside the edits, so an edit cannot change anything else.

Goes between VAE Decode and Save Image: image is the finished edit, edit_info comes from
ITL Ideogram 4.6 Image Edit. The picture passes through unchanged when "protect the rest" is off there,
or when the whole picture was to change.

original is your picture before the edit, for an image comparer.""",
            inputs=[
                io.Image.Input("image", tooltip="The decoded edit."),
                EditInfo.Input("edit_info", tooltip="From ITL Ideogram 4.6 Image Edit."),
                io.Float.Input("margin", default=0.02, min=0.0, max=0.5, step=0.005,
                               tooltip="How far an edit may reach beyond its box, as a fraction of the picture's width. "
                                       "Raise it when a shadow or a corner is cut off."),
                io.Float.Input("feather", default=0.02, min=0.0, max=0.25, step=0.005, advanced=True,
                               tooltip="Softness of the edge, as a fraction of the picture's width."),
                io.Boolean.Input("match_colours", default=True, advanced=True,
                                 tooltip="Take back the slight colour shift of the model, so no edge shows."),
            ],
            outputs=[
                io.Image.Output(display_name="image"),
                io.Image.Output(display_name="original", tooltip="Your picture before the edit, in the size it was edited at. For an image "
                                                                 "comparer: the edit node's own image output already has "
                                                                 "the Remove areas blurred."),
            ],
        )

    @classmethod
    def execute(cls, image, edit_info, margin=0.02, feather=0.02, match_colours=True) -> io.NodeOutput:
        source = edit_info["source"]
        if not edit_info["protect"]:
            return io.NodeOutput(image, _tensor(source.copy()))         # a copy: edit_info stays cached
        height, width = source.shape[:2]
        out = [core.protect(source, core.resize(frame[..., :3].detach().cpu().float().numpy(), width, height),
                            edit_info["boxes"], margin, feather, match_colours) for frame in image]
        return io.NodeOutput(torch.from_numpy(np.stack(out)), _tensor(source.copy()))
