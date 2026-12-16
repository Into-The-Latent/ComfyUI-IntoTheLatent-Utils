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

console.log(`\n${n} checks passed`);
