# Move Speech Out Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. If a step does not fit what you find, stop and report; do not improvise.

**Goal:** The Breeze TTS and Whisper nodes live in a new pack, and this pack has no AI model code and tells users where the nodes went.

**Architecture:** The speech files are copied unchanged into a new repo. This pack then deletes them and gains a small front-end extension: a ComfyUI-free core module with the logic, and a thin module with the dialog.

**Tech Stack:** Python 3.12, pytest, ComfyUI V3 node API, browser JavaScript modules, Node 22 for the JS checks.

**Spec:** `docs/superpowers/specs/2026-12-16-move-speech-out-design.md`

## Global Constraints

- Repos: `E:\Repos\ComfyUI-IntoTheLatent-Utils` ("Utils", branch `feature/move-speech-out`) and the new `E:\Repos\ComfyUI-IntoTheLatent-Speech` ("Speech").
- GitHub account: run `gh auth switch --user Into-The-Latent` right before every push or `gh` call. Commit as `Into The Latent`; set that repo-locally in Speech with the same `user.name` and `user.email` as Utils.
- Speech is created **private**. Making it public, merging any PR and publishing are the user's decisions. Do none of them.
- Do not change `version` in the Utils `pyproject.toml`.
- Node IDs, display names, socket types, category `Into The Latent/audio` and the folders `models/breeze_tts` and `models/whisper` stay exactly as they are.
- No torch entry, torch floor, URL dependency or `accelerate` in either repo. No environment variable access, network module or process spawning in any `.py`, tests and comments included.
- Never install into or change `E:\AI\ComfyUI`, its venv or its `custom_nodes`, and never stop the ComfyUI on port 8188. It is the user's.
- On-screen tests run on the BenQ monitor only (`BNQ7F05`, non-primary, 16:9, `X < 0`).
- Read a file with the Read tool before editing it. Scripts over 6,000 characters or with double backslashes go into a file first.

## Review Focus

1. Undo, redo and tab switches reload the graph: the notice must not come back for the same workflow (Task 3).
2. Utils 1.16.0, which still has the speech nodes, and Speech are installed together: both load and Breeze runs (Task 2).
3. Workflow data without a node list, or with broken entries: the workflow still opens, no exception (Task 3).
4. The clipboard is not available, e.g. ComfyUI opened over a LAN address: the link is still readable and selectable in the dialog (Task 4).
5. Speech is installed but its requirements are missing: the dialog also says what to do in that case (Task 4).

## Test recipes

**Comfy-dependent tests.** Plain `python -m pytest` skips them. To run them, install pytest once with
`E:\AI\ComfyUI\venv\Scripts\python.exe -m pip install --target <scratch>\pytest_site pytest`, then use a runner script
that puts `<scratch>/pytest_site`, then the repo, then `E:/AI/ComfyUI` on `sys.path` in this order of priority with the
repo before ComfyUI, changes into the repo and calls `pytest.main`.

**Isolated ComfyUI.** Make `<scratch>\comfy_base` with `custom_nodes`, `models`, `input`, `output` and `user`. Put the
packs into `custom_nodes` with `git archive`. Make junctions `models\breeze_tts` and `models\whisper` to the folders in
`E:\AI\ComfyUI\models`. Start
`E:\AI\ComfyUI\venv\Scripts\python.exe E:\AI\ComfyUI\main.py --base-directory <scratch>\comfy_base --port 8199 --disable-auto-launch`.
Stop only this process. Remove the junctions with a non-recursive delete (`cmd /c rmdir`), never with a recursive one.

---

### Task 1: The new Speech pack

**Files (in Speech):**
- Copy from Utils `origin/main`, same paths: `LICENSE`, `.gitignore`, `conftest.py`, `.github/workflows/close-prs.yml`,
  `nodes/__init__.py`, `nodes/breeze_*.py`, `nodes/whisper_*.py`, `vendor/breeze-tts/`, `tests/test_breeze_*.py`,
  `tests/test_whisper_*.py`, `tests/test_requirements.py`,
  `docs/superpowers/specs/2026-09-14-breeze-tts-design.md`, `docs/superpowers/specs/2026-09-15-whisper-transcribe-design.md`,
  `docs/superpowers/plans/2026-09-15-breeze-tts.md`, `docs/superpowers/plans/2026-09-15-whisper-transcribe.md`
- Create: `__init__.py`, `pyproject.toml`, `requirements.txt`, `README.md`, `tests/test_pack.py`

**Interfaces:**
- Produces: a pack whose `NODE_CLASS_MAPPINGS` has exactly the ten IDs below, and a README with the heading `## Installation` (the notice links to `#installation`).

- [ ] **Step 1: Create the repo.** `git init -b main`, first commit with only `LICENSE`, `.gitignore` and a one-line README.
  `gh repo create Into-The-Latent/ComfyUI-IntoTheLatent-Speech --private --source . --push`, with the description
  `Breeze TTS 2 (text to speech, voice cloning) and Whisper (transcription) nodes for ComfyUI.` Then branch `feature/speech-nodes`.
- [ ] **Step 2: Copy the files** with `git archive` from Utils. `git diff --no-index` between both `vendor` folders must be empty.
- [ ] **Step 3: Write the failing test** `tests/test_pack.py`. It loads `__init__.py` the way `test_pack_registers_both_whisper_nodes` does, behind `pytest.importorskip("comfy_api")`:

```python
EXPECTED = {
    "ITLBreezeTTSLoader": "ITL Breeze TTS Loader",
    "ITLBreezeTTSUnload": "ITL Breeze TTS Unload",
    "ITLBreezeTTSVoiceClone": "ITL Breeze TTS Voice Clone",
    "ITLBreezeTTSVoiceCloneAdvanced": "ITL Breeze TTS Voice Clone Advanced",
    "ITLBreezeTTSVoiceDesign": "ITL Breeze TTS Voice Design",
    "ITLBreezeTTSVoiceDesignAdvanced": "ITL Breeze TTS Voice Design Advanced",
    "ITLBreezeTTSVoiceDirection": "ITL Breeze TTS Voice Direction",
    "ITLBreezeTTSVoiceDirectionAdvanced": "ITL Breeze TTS Voice Direction Advanced",
    "ITLWhisperLoader": "ITL Whisper Loader",
    "ITLWhisperTranscribe": "ITL Whisper Transcribe",
}

def test_pack_registers_exactly_the_speech_nodes():
    assert root.NODE_DISPLAY_NAME_MAPPINGS == EXPECTED
    assert set(root.NODE_CLASS_MAPPINGS) == set(EXPECTED)
    assert all(cls.define_schema().node_id == key for key, cls in root.NODE_CLASS_MAPPINGS.items())
```

- [ ] **Step 4: Run it** with the comfy-dependent recipe. Expected: FAIL, there is no `__init__.py`.
- [ ] **Step 5: Write `__init__.py`**: `ensure_on_path()` first, then the ten imports and both mappings, as in Utils. No `WEB_DIRECTORY`, because the pack has no front-end.
- [ ] **Step 6: Write `requirements.txt` and `pyproject.toml`.** Both list `transformers>=4.57,<6`, `numpy>=1.25`, `librosa>=0.10`,
  `soundfile>=0.13`, `huggingface_hub>=0.25`. `pyproject.toml`: name `comfyui-intothelatent-speech`, version `1.0.0`,
  the repository URL, the pytest block from Utils, no `[tool.comfy]` section.
- [ ] **Step 7: Correct the pack name** in comments, docstrings, install hints and `VENDORED.md` from `ComfyUI-IntoTheLatent-Utils` to
  `ComfyUI-IntoTheLatent-Speech`. Leave sentences alone that tell the history of Utils versions. No behaviour changes.
- [ ] **Step 8: Write the README** in this order: what the pack is and that its nodes come from Utils with the same IDs;
  `## Installation`; the two node sections from the Utils README; license (GPL-3.0 node code, Apache-2.0 vendored code,
  Breeze weights for research and non-commercial use, Whisper weights Apache-2.0). Keep the "Published for reference" and contact
  blocks. Installation covers:
  - `git clone https://github.com/Into-The-Latent/ComfyUI-IntoTheLatent-Speech` in `ComfyUI/custom_nodes`
  - portable, from the folder that holds `python_embeded`: `python_embeded\python.exe -m pip install -r ComfyUI\custom_nodes\ComfyUI-IntoTheLatent-Speech\requirements.txt`
  - venv: `pip install -r requirements.txt` with the venv active
  - restart ComfyUI
  - ComfyUI Manager's "Install via Git URL" only works with `allow_git_url_install = true` in the Manager's `config.ini`
  - "The nodes are still missing": the requirements are not installed, or ComfyUI was not restarted
- [ ] **Step 9: Run all tests**, plain and with the comfy-dependent recipe. Expected: no failures; with the recipe nothing from `comfy_api` is skipped.
- [ ] **Step 10: Commit and push**, then open a PR to `main`. The commit message names the Utils commit the files came from.

### Task 2: Prove Speech with the real models

**Files:** none in the repos; scripts and output in the scratch folder.

**Interfaces:**
- Consumes: the Speech branch from Task 1.
- Produces: `<scratch>\comfy_base`, reused in Task 5.

- [ ] **Step 1: Check the memory** with `nvidia-smi`. Breeze needs about 8.5 GiB free. If there is less, stop and report.
- [ ] **Step 2: Start the isolated ComfyUI with Speech only.** Expected: `/object_info` on port 8199 lists all ten IDs and the log has no import error.
- [ ] **Step 3: Breeze.** Queue a prompt over the API: Loader, Voice Design with the text `The quick brown fox jumps over the lazy dog.`, Save Audio.
  Expected: an audio file of 2 to 6 seconds. Much longer means the known noise failure.
- [ ] **Step 4: Whisper.** Transcribe that file with the `base` model, which is already on disk. Expected: the same sentence, ignoring case and punctuation. No download in the log.
- [ ] **Step 5: Both packs together.** Add Utils from `origin/main` (1.16.0) to `custom_nodes`, restart, repeat Step 3. Expected: no import error, correct audio.
- [ ] **Step 6: Report** the audio length, the transcript and the log lines. Stop the server.

### Task 3: Remove the speech code and add the notice logic (Utils)

**Files:**
- Delete: everything Task 1 copied from `nodes/breeze_*`, `nodes/whisper_*`, `vendor/`, `tests/test_breeze_*`, `tests/test_whisper_*` and the four documents
- Modify: `__init__.py`, `pyproject.toml`, `requirements.txt`, `tests/test_requirements.py`
- Create: `.comfyignore`, `web/js/moved_nodes_core.js`, `tests/js/moved_nodes.check.mjs`

**Interfaces:**
- Produces, from `web/js/moved_nodes_core.js`:
  - `MOVED_NODE_IDS: Set<string>`, the ten IDs of Task 1
  - `OLD_PACK_ID = "comfyui-intothelatent-utils"`, `NEW_PACK_AUX_ID = "Into-The-Latent/ComfyUI-IntoTheLatent-Speech"`
  - `INSTALL_URL = "https://github.com/Into-The-Latent/ComfyUI-IntoTheLatent-Speech#installation"`
  - `missingMovedNodes(missingNodeTypes) -> string[]`: the moved IDs, each once; entries are strings or `{ type }`
  - `repointMovedNodes(graphData, isInstalled: (type) => boolean) -> number`: changes the data in place, returns how many nodes it changed
  - `createOnceGate() -> (key) => boolean`: `true` only the first time a key is seen; `null` and `undefined` count as one key

- [ ] **Step 1: Write the failing guard test** in `tests/test_requirements.py`, using `ast` and `_published_python_files()`:

```python
MODEL_PACKAGES = {"transformers", "huggingface_hub", "librosa", "soundfile", "breeze_models", "breeze_infer", "diffusers", "accelerate"}

def test_pack_has_no_model_code():
    assert offenders == []                                    # "file:line package" of every import of MODEL_PACKAGES
    assert list((ROOT / "vendor").rglob("*.py")) == []        # leftover __pycache__ folders are fine
    names = {_package_name(s) for s in _requirements_lines()}
    assert names == {"pillow", "numpy"}
```

- [ ] **Step 2: Run it.** `python -m pytest tests/test_requirements.py -q`. Expected: FAIL with the Breeze and Whisper imports listed.
- [ ] **Step 3: Delete the files and references.** In `__init__.py` remove the `ensure_on_path` block, the imports and the mapping entries.
  `requirements.txt` and `pyproject.toml` keep `pillow>=10.3.0` and `numpy>=1.25`. In `tests/test_requirements.py` remove the four tests that
  read `VENDOR` and adjust the docstring; the dependency, URL and forbidden-pattern tests stay.
- [ ] **Step 4: Create `.comfyignore`** with `tests/`, `docs/` and `conftest.py`.
- [ ] **Step 5: Run all Python tests**, plain and with the comfy-dependent recipe. Expected: no failures. Commit.
- [ ] **Step 6: Write the failing JS check** `tests/js/moved_nodes.check.mjs`, in the style of `image_batch.check.mjs`:

```js
t("missing: strings and objects, each once, only moved nodes", () => {
  assert.deepEqual(C.missingMovedNodes(["ITLWhisperLoader", { type: "ITLBreezeTTSLoader" }, { type: "ITLBreezeTTSLoader" }, "KSampler"]),
    ["ITLWhisperLoader", "ITLBreezeTTSLoader"]);
  for (const bad of [undefined, null, {}, [null, 5, {}]]) assert.deepEqual(C.missingMovedNodes(bad), []);
});
t("repoint: origin changes at the top level and in subgraphs", () => {
  const node = () => ({ type: "ITLBreezeTTSLoader", properties: { cnr_id: "comfyui-intothelatent-utils", ver: "1.14.0", keep: 1 } });
  const g = { nodes: [node()], definitions: { subgraphs: [{ nodes: [node()] }] } };
  assert.equal(C.repointMovedNodes(g, () => false), 2);
  for (const n of [g.nodes[0], g.definitions.subgraphs[0].nodes[0]])
    assert.deepEqual(n.properties, { keep: 1, aux_id: "Into-The-Latent/ComfyUI-IntoTheLatent-Speech" });
});
t("repoint: a git install of the old pack (aux_id) changes too", () => {
  const g = { nodes: [{ type: "ITLWhisperLoader", properties: { aux_id: "Into-The-Latent/ComfyUI-IntoTheLatent-Utils", ver: "abc" } }] };
  assert.equal(C.repointMovedNodes(g, () => false), 1);
  assert.deepEqual(g.nodes[0].properties, { aux_id: "Into-The-Latent/ComfyUI-IntoTheLatent-Speech" });
});
t("repoint: installed, foreign and other nodes stay as they are", () => {
  const props = { cnr_id: "comfyui-intothelatent-utils", ver: "1.14.0" };
  assert.equal(C.repointMovedNodes({ nodes: [{ type: "ITLWhisperLoader", properties: { ...props } }] }, () => true), 0);
  assert.equal(C.repointMovedNodes({ nodes: [{ type: "ITLPromptBatch", properties: { ...props } }] }, () => false), 0);
  assert.equal(C.repointMovedNodes({ nodes: [{ type: "ITLWhisperLoader", properties: { cnr_id: "other" } }] }, () => false), 0);
});
t("repoint: broken data never throws", () => {
  for (const bad of [null, {}, { nodes: null }, { nodes: [null, {}, { type: "ITLWhisperLoader" }] }, { nodes: [], definitions: { subgraphs: [null, {}] } }])
    assert.equal(C.repointMovedNodes(bad, () => false), 0);
});
t("once: undo and tab switches of the same workflow stay quiet", () => {
  const first = C.createOnceGate();
  assert.deepEqual([first("a"), first("a"), first("b"), first("a"), first(null), first(undefined)], [true, false, true, false, true, false]);
});
```

- [ ] **Step 7: Run it.** `node tests/js/moved_nodes.check.mjs`. Expected: FAIL, the module does not exist.
- [ ] **Step 8: Write `web/js/moved_nodes_core.js`** with the interface above and the header comment style of `image_batch_core.js`. No ComfyUI imports.
- [ ] **Step 9: Run all JS checks** in `tests/js/`. Expected: all pass. Commit and push.

### Task 4: The dialog and the README (Utils)

**Files:**
- Create: `web/js/moved_nodes.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: everything Task 3 exports.

- [ ] **Step 1: Write the extension** `ITL.MovedNodes` with two hooks, each inside `try`/`catch` with `console.error`, so it can never stop a workflow from opening:
  - `beforeConfigureGraph(graphData)`: `repointMovedNodes(graphData, (type) => type in LiteGraph.registered_node_types)`
  - `afterConfigureGraph(missingNodeTypes, app, context)`: if `missingMovedNodes` is not empty and the once gate passes for
    `context?.graph?.id ?? app?.graph?.id`, show the dialog. ComfyUI calls this hook for saved and for API-format workflows. Muted and
    bypassed nodes are not reported by ComfyUI, and that is fine.
- [ ] **Step 2: Build the dialog** with DOM calls and `textContent`, never `innerHTML`, styled like the existing overlays (`.itl-wiz-fs`), one at a time. Text:
  - Title: `ITL Breeze TTS and Whisper have moved`
  - Body: `This workflow uses nodes that now live in their own pack, ComfyUI-IntoTheLatent-Speech. Your workflow and your downloaded models stay as they are.`
  - The link, visible and selectable, so it can be copied by hand when the clipboard is not available
  - Small print: `Already installed? Then its requirements are missing or ComfyUI needs a restart. The install page explains both.`
  - Buttons: `Open install page` (`window.open(INSTALL_URL, "_blank", "noopener")`), `Copy link` (shows `Copied` only when it worked, otherwise selects the link), `Close`
  - Escape and a click outside close it. Nothing is fetched or installed.
- [ ] **Step 3: README.** Replace both speech sections with one section `### Breeze TTS and Whisper (moved)` of two or three sentences and the link.
  Correct the installation paragraph (only Pillow and NumPy) and the credits.
- [ ] **Step 4: Check.** `node --check web/js/moved_nodes.js`, all JS checks, all Python tests. `git grep -il "breeze\|whisper"` lists only the README,
  this plan, its spec, the two `moved_nodes` files, their check and `tests/test_requirements.py`.
- [ ] **Step 5: Commit, push and open the PR** to `main`. The description says: do not merge before Speech is public and installed on the user's ComfyUI; and merge with
  `[skip ci]` in the merge commit, because `pyproject.toml` changes and that starts the publish workflow.

### Task 5: Check on screen and check the upload

**Files:** none in the repos; screenshots in the scratch folder.

- [ ] **Step 1: Start the isolated ComfyUI with the Utils branch only** and open it with Playwright on the BenQ. Make an old workflow: a UI-format file with
  `ITLBreezeTTSLoader`, `cnr_id` `comfyui-intothelatent-utils` and `ver` `1.14.0`.
- [ ] **Step 2: Open it** through ComfyUI's normal file open. Expected: one dialog with the text of Task 4. Screenshot. `app.graph.serialize()` shows the new `aux_id` on the node.
- [ ] **Step 3: Close it, move a node, press Ctrl+Z, switch to another tab and back.** Expected: the dialog does not return.
- [ ] **Step 4: Open the API-format file** `E:\Repos\video-skills\workflows\Voice\BreezeTTS - 1. Voice Design by Into the Latent.json`. Expected: the dialog appears.
- [ ] **Step 5: Add Speech, restart, open both again.** Expected: no dialog, no missing nodes, and the Voice Design workflow makes audio.
- [ ] **Step 6: Open a workflow without speech nodes.** Expected: no dialog and no console error from `ITL.MovedNodes`.
- [ ] **Step 7: Pack it as the registry would.** Install `comfy-cli` into a new scratch venv and run `comfy --skip-prompt node pack` in a clean clone of the branch. This only
  makes a local zip. Expected: the zip has no `tests/`, `docs/`, `vendor/` or `conftest.py`, and no file name with `breeze` or `whisper`. Never run `comfy node publish`.
- [ ] **Step 8: Clean up:** stop the server, remove the junctions without recursion, report with the screenshots' paths.

## After the tasks

1. A fresh Opus reviewer at high effort gets both diffs, the spec and this plan, without opinions from the session. Real findings are fixed on the same branches.
2. The user tests and decides about: merging Speech, making it public, installing it in `E:\AI\ComfyUI`.
3. Then Utils is merged with `[skip ci]`. If that is forgotten, the publish job runs for 1.16.0, a version that already exists, and is expected to fail.
4. The release of 2.0.0 is a separate PR, only after the user's explicit OK for that version. Afterwards check the registry status with `include_status_reason=true`.
5. `video-skills` names Utils as the source of the voice nodes in `README.md` and `.claude/skills/explainer/references/comfyui.md`. That is its own small change there.
