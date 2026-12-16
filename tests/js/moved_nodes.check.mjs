// Checks for web/js/moved_nodes_core.js (the logic of the "Breeze TTS and Whisper have moved" notice).
// Run: node tests/js/moved_nodes.check.mjs
// (not wired into pytest on purpose: spawning a process from a published .py is something the registry scanner
// can flag - see test_no_python_file_trips_the_registry_env_or_network_rules).
import assert from "node:assert/strict";
import * as C from "../../web/js/moved_nodes_core.js";

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("constants: the ten moved IDs, the old pack, the new pack and its install page", () => {
  assert.deepEqual([...C.MOVED_NODE_IDS].sort(), [
    "ITLBreezeTTSLoader", "ITLBreezeTTSUnload",
    "ITLBreezeTTSVoiceClone", "ITLBreezeTTSVoiceCloneAdvanced",
    "ITLBreezeTTSVoiceDesign", "ITLBreezeTTSVoiceDesignAdvanced",
    "ITLBreezeTTSVoiceDirection", "ITLBreezeTTSVoiceDirectionAdvanced",
    "ITLWhisperLoader", "ITLWhisperTranscribe",
  ]);
  assert.equal(C.OLD_PACK_ID, "comfyui-intothelatent-utils");
  assert.equal(C.NEW_PACK_AUX_ID, "Into-The-Latent/ComfyUI-IntoTheLatent-Speech");
  assert.equal(C.INSTALL_URL, "https://github.com/Into-The-Latent/ComfyUI-IntoTheLatent-Speech#installation");
});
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

// API-format workflows: ComfyUI builds the missing list from _meta.cnr_id and never calls beforeConfigureGraph.
const SPEECH = "Into-The-Latent/ComfyUI-IntoTheLatent-Speech";
t("missing entries: the old cnrId (registry id or git aux_id, any case) points at the new pack", () => {
  const list = [
    { type: "ITLBreezeTTSLoader", nodeId: "1", cnrId: "comfyui-intothelatent-utils", isReplaceable: false },
    { type: "ITLWhisperLoader", nodeId: "2", cnrId: "Into-The-Latent/ComfyUI-IntoTheLatent-Utils" },
    { type: "ITLBreezeTTSVoiceDesign", nodeId: "3", cnrId: "ComfyUI-IntoTheLatent-UTILS" },
  ];
  assert.equal(C.repointMissingEntries(list), 3);
  assert.deepEqual(list.map((e) => e.cnrId), [SPEECH, SPEECH, SPEECH]);
  assert.deepEqual(list[0], { type: "ITLBreezeTTSLoader", nodeId: "1", cnrId: SPEECH, isReplaceable: false });
});
t("missing entries: foreign packs, other node types, string entries and the new pack stay as they are", () => {
  const list = [
    { type: "ITLBreezeTTSLoader", cnrId: "some-other-pack" },
    { type: "ITLPromptBatch", cnrId: "comfyui-intothelatent-utils" },
    "ITLWhisperLoader",
    { type: "ITLWhisperTranscribe" },
    { type: "ITLWhisperTranscribe", cnrId: SPEECH },
  ];
  const before = JSON.stringify(list);
  assert.equal(C.repointMissingEntries(list), 0);
  assert.equal(JSON.stringify(list), before);
});
t("missing entries: broken input returns 0 and never throws", () => {
  for (const bad of [undefined, null, {}, "x", 5, [null, 5, "a", {}, { type: 3, cnrId: "comfyui-intothelatent-utils" }, []]])
    assert.equal(C.repointMissingEntries(bad), 0);
});
t("loaded nodes: properties and last_serialization of a placeholder point at the new pack, installed nodes stay", () => {
  const old = () => ({ cnr_id: "comfyui-intothelatent-utils", ver: "abc" });
  const placeholder = { type: "ITLBreezeTTSLoader", properties: old(), last_serialization: { type: "ITLBreezeTTSLoader", properties: old() } };
  const installed = { type: "ITLWhisperLoader", properties: old() };
  const other = { type: "KSampler", properties: { cnr_id: "comfy-core", ver: "0.3" } };
  assert.equal(C.repointLoadedNodes([placeholder, installed, other], (t) => t === "ITLWhisperLoader"), 1);
  assert.deepEqual(placeholder.properties, { aux_id: SPEECH });
  assert.deepEqual(placeholder.last_serialization.properties, { aux_id: SPEECH });
  assert.deepEqual(installed.properties, old());
  assert.deepEqual(other.properties, { cnr_id: "comfy-core", ver: "0.3" });
  for (const bad of [undefined, null, {}, [null, 5, {}, { type: "ITLWhisperLoader", last_serialization: null }]])
    assert.equal(C.repointLoadedNodes(bad, () => false), 0);
});
t("notice: an open dialog does not use up a workflow's turn", () => {
  const gate = C.createOnceGate();
  const missing = ["ITLWhisperLoader"];
  assert.equal(C.noticeDue(missing, "a", false, gate), true);
  assert.equal(C.noticeDue(missing, "b", true, gate), false);    // "a" still open: "b" waits
  assert.equal(C.noticeDue(missing, "b", false, gate), true);    // next load of "b" shows it
  assert.equal(C.noticeDue(missing, "a", false, gate), false);
  assert.equal(C.noticeDue(["KSampler"], "c", false, gate), false);
  assert.equal(C.noticeDue(missing, "c", false, gate), true);    // the KSampler-only load did not use "c" up
});

console.log(`\n${n} checks passed`);
