# Integration test for the Image Batch node — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
import json
import os

import pytest

pytest.importorskip("comfy_api")  # only runs inside a ComfyUI environment
import torch  # noqa: E402
from PIL import Image  # noqa: E402


@pytest.fixture
def input_dir(tmp_path, monkeypatch):
    import folder_paths
    monkeypatch.setattr(folder_paths, "get_input_directory", lambda: str(tmp_path))
    (tmp_path / "itl_image_batch").mkdir()
    return tmp_path


def _rows_json(*rows):
    return json.dumps([{"subfolder": "itl_image_batch", "type": "input", **r} for r in rows])


def _three(input_dir):
    Image.new("RGB", (16, 8), (255, 0, 0)).save(input_dir / "itl_image_batch" / "01.png")
    Image.new("RGBA", (8, 8), (0, 255, 0, 128)).save(input_dir / "itl_image_batch" / "02.png")
    Image.new("RGB", (4, 12), (0, 0, 255)).save(input_dir / "itl_image_batch" / "a.b.png")
    return _rows_json(
        {"name": "01.png", "positive": "one", "negative": "n1"},
        {"name": "02.png", "positive": "two", "negative": ""},
        {"name": "a.b.png", "positive": "three", "negative": "n3"},
    )


def _run(rows_json, index):
    from nodes.image_batch import ITLImageBatch
    return ITLImageBatch.execute(rows_json=rows_json, index=index).result


def test_each_index_gives_its_picture_prompts_and_name(input_dir):
    rows = _three(input_dir)
    image, mask, positive, negative, filename, index = _run(rows, 0)
    assert image.shape == (1, 8, 16, 3) and torch.allclose(image[0, 0, 0], torch.tensor([1.0, 0.0, 0.0]))
    assert mask.shape == (1, 64, 64) and mask.max() == 0           # no alpha -> stock 64x64 zeros
    assert (positive, negative, filename, index) == ("one", "n1", "01", 0)

    image, mask, positive, negative, filename, index = _run(rows, 1)
    assert image.shape == (1, 8, 8, 3)
    assert mask.shape == (1, 8, 8) and torch.allclose(mask, torch.full_like(mask, 1.0 - 128 / 255), atol=1e-3)
    assert (positive, negative, filename, index) == ("two", "", "02", 1)

    image, _, positive, negative, filename, index = _run(rows, 2)
    assert image.shape == (1, 12, 4, 3)                             # own size, no downscale
    assert (positive, negative, filename, index) == ("three", "n3", "a.b", 2)


def test_index_past_the_end_gives_the_last_row(input_dir):
    out = _run(_three(input_dir), 7)
    assert out[4] == "a.b" and out[5] == 2


def test_renamed_upload_still_gives_the_original_name(input_dir):
    Image.new("RGB", (8, 8)).save(input_dir / "itl_image_batch" / "07 (1).png")
    out = _run(_rows_json({"name": "07 (1).png", "source": "07.png", "positive": "x"}), 0)
    assert out[4] == "07"


def test_missing_file_names_the_row(input_dir):
    rows = _three(input_dir)
    os.remove(input_dir / "itl_image_batch" / "02.png")
    with pytest.raises(ValueError, match=r"Row 2 \('02.png'\).*gone"):
        _run(rows, 1)


def test_no_rows_raises(input_dir):
    with pytest.raises(ValueError, match="no pictures"):
        _run("[]", 0)


def test_path_cannot_leave_the_input_folder(input_dir):
    with pytest.raises(ValueError, match="escapes the input folder"):
        _run(json.dumps([{"name": "x.png", "subfolder": "../.."}]), 0)


def test_fingerprint_follows_index_prompt_and_file(input_dir):
    from nodes.image_batch import ITLImageBatch
    rows = _three(input_dir)
    fp = lambda r, i: ITLImageBatch.fingerprint_inputs(rows_json=r, index=i)  # noqa: E731
    first = fp(rows, 0)
    assert first == fp(rows, 0)                                     # same row, same file -> cached
    assert first != fp(rows, 1)                                     # another index
    edited = rows.replace('"one"', '"one, edited"')
    assert first != fp(edited, 0)                                   # another prompt
    Image.new("RGB", (32, 32), (9, 9, 9)).save(input_dir / "itl_image_batch" / "01.png")
    assert first != fp(rows, 0)                                     # the file changed on disk
    assert fp("{bad", 0) == "{bad"


def test_schema_matches_the_returned_outputs(input_dir):
    from nodes.image_batch import ITLImageBatch
    schema = ITLImageBatch.define_schema()
    assert [o.display_name for o in schema.outputs] == ["image", "mask", "positive", "negative", "filename", "index"]
    assert len(_run(_three(input_dir), 0)) == len(schema.outputs)
    assert [i.id for i in schema.inputs] == ["json_in", "rows_json", "index", "reset_index_at_batch_start"]


def test_registered_in_the_pack():
    import importlib.util
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    text = open(os.path.join(root, "__init__.py"), encoding="utf-8").read()
    assert '"ITLImageBatch": ITLImageBatch' in text and '"ITLImageBatch": "ITL Image Batch"' in text
    assert importlib.util.find_spec("nodes.image_batch") is not None
