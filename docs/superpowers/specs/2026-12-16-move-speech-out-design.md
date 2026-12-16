# Move the Breeze TTS and Whisper nodes into their own pack

Status: approved 2026-12-16. The new repo starts private and becomes public once the user has tested it.

## Why

Version 1.15.0 of this pack is blocked on the Comfy registry with the label `rce-remote-code`, and
1.16.0 is pending with the same speech code inside. The registry names no file or line, so there is
nothing specific to fix. The Breeze model code is the likely cause but this is not proven. Breeze and
Whisper are the only parts of the pack that download and run AI models, so both leave.

## Goals

- This pack contains no model code, no model download and no model loading.
- The speech nodes keep working, from a new pack, in workflows that were saved before the split.
- Somebody who opens such a workflow without the new pack is told inside ComfyUI where the nodes went.

## Not part of this

- No registry entry and no ComfyUI Manager list entry for the new pack. Both can come later.
- No changes to how the Breeze or Whisper nodes behave.
- No promise of approval: the split removes the likely causes, the registry still decides.

## Approaches considered

| Approach | Trade-off | Result |
|---|---|---|
| Own pack, GitHub only | Cannot get this pack blocked again; harder to find | **Chosen** |
| Own pack, also on the registry | Easier to find; may be blocked again | Possible later |
| Drop Breeze, point to another pack | Least work; existing workflows break | Rejected |

Placeholder nodes under the old names are ruled out: ComfyUI keeps the node that loads last, normally this
pack on Windows, so a placeholder would replace the working node.

## The new pack: `ComfyUI-IntoTheLatent-Speech`

Public repo `Into-The-Latent/ComfyUI-IntoTheLatent-Speech`, GPL-3.0 (the vendored Breeze code stays
Apache-2.0 with its own `LICENSE` and `NOTICE`).

- **Moves over unchanged:** `nodes/breeze_*.py`, `nodes/whisper_*.py`, `vendor/breeze-tts/`, their tests,
  their README sections, and their four spec and plan documents.
- **Stays identical:** node IDs, display names, socket types, the menu category, and the model folders
  `models/breeze_tts` and `models/whisper`. Nothing is downloaded again.
- **Requirements:** `transformers>=4.57,<6`, `numpy>=1.25`, `librosa>=0.10`, `soundfile>=0.13`,
  `huggingface_hub>=0.25`. Never torch, never a URL.
- **Tests:** the dependency, vendoring and forbidden-pattern checks of `tests/test_requirements.py` go along,
  so a later registry entry stays possible.
- **README:** starts with the install steps, because the notice links there: clone into `custom_nodes`,
  install the requirements with ComfyUI's own Python (portable and venv), restart. It also covers
  "Install via Git URL", which is off by default in the Manager.
- **No publish workflow.**

## This pack

- **Removed:** everything listed above, the `vendor` folder, and the `sys.path` change in `__init__.py`.
- **Requirements:** only `pillow>=10.3.0` and `numpy>=1.25` remain.
- **Guard test:** fails if a published Python file imports `transformers`, `huggingface_hub`, `librosa` or
  `soundfile`, or if a `vendor` folder comes back. The existing registry checks stay.
- **`.comfyignore`:** `tests/`, `docs/`, `conftest.py` and `.github/` are no longer sent to the registry.
- **README:** the speech sections become one short section that links to the new pack.

### The notice

`web/js/moved_nodes_core.js` holds the logic without ComfyUI, `web/js/moved_nodes.js` the dialog, tested by
`tests/js/moved_nodes.check.mjs`, the same split as `image_batch`.

- It knows the ten moved node IDs: eight `ITLBreezeTTS*` and two `ITLWhisper*`.
- When a workflow opens and one of them is not installed, one dialog appears, however many are missing.
  It says that the nodes moved, that the workflow and downloaded models stay as they are, and offers
  **Open install page**, **Copy link** and **Close**.
- It appears once per workflow until the page is reloaded, because ComfyUI also reloads the graph on undo and on
  tab switches. It never appears when the new pack's nodes are loaded.
- It only opens a link. It never installs or downloads anything.
- Before ComfyUI collects the missing nodes (`beforeConfigureGraph`), the remembered origin of these nodes is
  changed from `cnr_id: comfyui-intothelatent-utils` to `aux_id: Into-The-Latent/ComfyUI-IntoTheLatent-Speech`
  and the old `ver` is removed, also inside subgraphs. Otherwise ComfyUI would offer this pack, which no
  longer has the nodes. Nodes that are installed are left alone.
- API-format workflows never pass through `beforeConfigureGraph`; for them the missing-node entries and the
  placeholder nodes are pointed at the new pack in `afterConfigureGraph`, before ComfyUI shows its own panel.

## Order of work

1. Create the new repo and prove it works: its tests pass, and Breeze and Whisper each run once for real.
2. Remove the speech code here and add the notice, in one PR.
3. Check in ComfyUI: an old Breeze workflow shows the notice without the new pack, and runs with it.
4. Install the new pack in `E:\AI\ComfyUI` **before** this pack is updated there. The `video-skills`
   voice scripts use the Breeze nodes; their IDs do not change, but the nodes have to be present.
   Its README and ComfyUI reference should then name the new pack.
5. Release in a separate PR, only after explicit permission. Proposed version: 2.0.0, because nodes leave
   the pack. Afterwards check the registry status.

## Left to the builder

Wording and styling of the dialog within ComfyUI's look, and the layout of the new README.
