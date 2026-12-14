# Integration test for the Ideogram 4.6 image edit nodes — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
import json

import pytest

pytest.importorskip("comfy_api")  # only runs inside a ComfyUI environment
import torch  # noqa: E402
from PIL import Image  # noqa: E402

REMOVE = {"type": "remove", "x": 0.25, "y": 0.25, "w": 0.25, "h": 0.25, "desc": "", "text": ""}
ADD = {"type": "add", "x": 0.5, "y": 0.5, "w": 0.25, "h": 0.25, "desc": "a duck", "text": ""}


@pytest.fixture
def folders(tmp_path, monkeypatch):
    import folder_paths
    (tmp_path / "in" / "itl_image_edit").mkdir(parents=True)
    monkeypatch.setattr(folder_paths, "get_input_directory", lambda: str(tmp_path / "in"))
    monkeypatch.setattr(folder_paths, "get_temp_directory", lambda: str(tmp_path / "temp"))
    picture = Image.new("RGB", (1000, 667), (200, 40, 10))
    picture.paste((10, 120, 230), (280, 190, 470, 310))          # a blue square inside the REMOVE box
    picture.save(tmp_path / "in" / "itl_image_edit" / "a.png")
    return tmp_path


PICTURE = json.dumps({"name": "a.png", "subfolder": "itl_image_edit", "type": "input"})


def _edit(**kw):
    from nodes.image_edit import ITLIdeogram46ImageEdit
    return ITLIdeogram46ImageEdit.execute(**kw)


def _protect(*args, **kw):
    from nodes.image_edit import ITLImageEditProtect
    return ITLImageEditProtect.execute(*args, **kw).result[0]


def test_the_stored_picture_is_sized_and_the_thing_is_gone(folders):
    out = _edit(picture=PICTURE, elements_data=json.dumps([REMOVE, ADD]))
    prompt, image, image_2, image_3, info, mask, bboxes, width, height = out.result
    assert (width, height) == (992, 672) and image.shape == (1, 672, 992, 3) and image.dtype == torch.float32
    assert torch.allclose(image[0, 200, 300], torch.tensor([200, 40, 10]) / 255, atol=0.02)      # the blue square is blurred away
    assert torch.allclose(image[0, 10, 10], torch.tensor([200, 40, 10]) / 255, atol=0.01)
    assert image_2 is None and image_3 is None
    assert mask.shape == (1, 672, 992) and mask[0, 200, 300] == 1 and mask[0, 400, 600] == 1 and mask[0, 0, 0] == 0
    assert bboxes == [[{"x": 248, "y": 168, "width": 248, "height": 168}, {"x": 496, "y": 336, "width": 248, "height": 168}]]
    changes = json.loads(prompt)["instruction_caption"]["content_change_instructions"]
    assert [c["type"] for c in changes] == ["object_remove", "object_add"] and changes[1]["bbox"] == [500, 500, 750, 750]
    assert info["protect"] is True and "itl_source" not in out.ui


def test_a_wire_wins_and_shows_its_picture_in_the_editor(folders):
    wired = torch.rand(2, 512, 768, 4)                           # a batch with alpha: the first picture counts
    out = _edit(picture=PICTURE, image=wired, image_2=torch.zeros(1, 300, 300, 3), elements_data=json.dumps([ADD]))
    assert out.result[1].shape == (1, 512, 768, 3) and torch.equal(out.result[1][0], wired[0, ..., :3])
    assert out.result[2].shape == (1, 288, 288, 3)
    shown = out.ui["itl_source"][0]
    assert shown["type"] == "temp" and Image.open(folders / "temp" / shown["filename"]).size == (768, 512)


def test_a_large_picture_is_shrunk():
    out = _edit(image=torch.zeros(1, 3000, 4000, 3), elements_data=json.dumps([REMOVE]), max_megapixels=1.0)
    assert out.result[7] * out.result[8] <= 1.05 * 1024 * 1024 and out.result[7] % 32 == 0


def test_sentences_for_what_is_missing(folders):
    with pytest.raises(ValueError, match="no picture yet"):
        _edit(elements_data=json.dumps([REMOVE]))
    with pytest.raises(ValueError, match="'b.png' is gone"):
        _edit(picture=json.dumps({"name": "b.png"}), elements_data=json.dumps([REMOVE]))
    with pytest.raises(ValueError, match=r"Edit 2 \(Add\): say what should be there"):
        _edit(picture=PICTURE, elements_data=json.dumps([REMOVE, dict(ADD, desc="")]))
    with pytest.raises(ValueError, match="escapes the input folder"):
        _edit(picture=json.dumps({"name": "x.png", "subfolder": "../.."}), elements_data=json.dumps([REMOVE]))


def test_without_an_edit_everything_behind_it_sits_out():
    from comfy_execution.graph_utils import ExecutionBlocker
    from nodes.image_edit import ITLIdeogram46ImageEdit as Node
    for kw in ({}, {"picture": PICTURE}, {"elements_data": json.dumps([dict(REMOVE, disabled=True)])}):
        out = _edit(**kw)
        assert len(out.result) == len(Node.define_schema().outputs)
        assert all(isinstance(r, ExecutionBlocker) and r.message is None for r in out.result)
        assert "skipped" in out.ui["itl_note"][0]


def test_a_wired_picture_shows_before_anything_is_drawn(folders):
    out = _edit(image=torch.rand(1, 512, 768, 3))
    assert out.ui["dims"] == [768, 512] and (folders / "temp" / out.ui["itl_source"][0]["filename"]).is_file()
    assert out.ui["itl_note"]


def test_protect_keeps_the_source_outside_the_edit():
    source = torch.full((1, 512, 512, 3), 0.5)
    info = _edit(image=source, elements_data=json.dumps([REMOVE])).result[4]
    result = torch.zeros(2, 512, 512, 3)
    out = _protect(result, info, match_colours=False)
    assert out.shape == (2, 512, 512, 3) and out.dtype == torch.float32
    assert out[1, 190, 190, 0] == 0 and out[1, 400, 400, 0] == 0.5
    assert _protect(torch.zeros(1, 256, 256, 3), info).shape == (1, 512, 512, 3)      # a result of another size is fitted


def test_protect_steps_aside_for_the_whole_picture_and_when_off():
    source, result = torch.full((1, 512, 512, 3), 0.5), torch.zeros(1, 512, 512, 3)
    for kw in ({"instruction": "Make it night"}, {"protect": False, "elements_data": json.dumps([REMOVE])}):
        assert _protect(result, _edit(image=source, **kw).result[4]) is result


def test_a_replaced_file_runs_again(folders):
    from nodes.image_edit import ITLIdeogram46ImageEdit as Node
    one = Node.fingerprint_inputs(picture=PICTURE)
    assert one == Node.fingerprint_inputs(picture=PICTURE)
    Image.new("RGB", (64, 64)).save(folders / "in" / "itl_image_edit" / "a.png")
    assert Node.fingerprint_inputs(picture=PICTURE) != one
    assert Node.fingerprint_inputs(picture="") == "none" and Node.fingerprint_inputs(picture='{"name": "gone.png"}') in ("missing", "none")


@pytest.mark.parametrize("protect", [True, False])
def test_the_original_comes_out_untouched_for_a_comparer(folders, protect):
    from nodes.image_edit import ITLImageEditProtect
    out = _edit(picture=PICTURE, protect=protect, elements_data=json.dumps([REMOVE]))
    image, original = ITLImageEditProtect.execute(torch.zeros(1, 672, 992, 3), out.result[4]).result
    assert original.shape == image.shape == (1, 672, 992, 3)
    assert torch.allclose(original[0, 250, 370], torch.tensor([10, 120, 230]) / 255, atol=0.02)      # the blue square is still there
    original.zero_()                                             # a later node that writes into it must not reach the cached source
    assert out.result[4]["source"].max() > 0.5


def test_both_nodes_are_registered_under_their_ids():
    from nodes.image_edit import ITLIdeogram46ImageEdit, ITLImageEditProtect
    for node, name in ((ITLIdeogram46ImageEdit, "ITLIdeogram46ImageEdit"), (ITLImageEditProtect, "ITLImageEditProtect")):
        assert node.define_schema().node_id == name
