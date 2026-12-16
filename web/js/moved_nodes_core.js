/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
 *
 * Pure logic of the "Breeze TTS and Whisper have moved" notice (web/js/moved_nodes.js). The ten speech nodes left
 * this pack for ComfyUI-IntoTheLatent-Speech with the same node IDs. When a workflow that uses them opens without
 * the new pack, the notice says where they went, once per workflow. Before ComfyUI collects the missing nodes, the
 * remembered origin of these nodes (cnr_id of this pack, or aux_id of a git install of it) is pointed at the new
 * pack, so ComfyUI does not offer this pack, which no longer has them. Nodes that are installed stay as they are.
 * API-format workflows skip that step (ComfyUI reads their _meta.cnr_id directly), so there the missing-node entries
 * and the placeholder nodes are pointed at the new pack after loading instead (repointMissingEntries,
 * repointLoadedNodes). No ComfyUI imports, so the functions can be checked outside the browser (tests/js/moved_nodes.check.mjs).
 */

export const MOVED_NODE_IDS = new Set([
  "ITLBreezeTTSLoader",
  "ITLBreezeTTSUnload",
  "ITLBreezeTTSVoiceClone",
  "ITLBreezeTTSVoiceCloneAdvanced",
  "ITLBreezeTTSVoiceDesign",
  "ITLBreezeTTSVoiceDesignAdvanced",
  "ITLBreezeTTSVoiceDirection",
  "ITLBreezeTTSVoiceDirectionAdvanced",
  "ITLWhisperLoader",
  "ITLWhisperTranscribe",
]);

export const OLD_PACK_ID = "comfyui-intothelatent-utils";
export const OLD_PACK_AUX_ID = "Into-The-Latent/ComfyUI-IntoTheLatent-Utils";
export const NEW_PACK_AUX_ID = "Into-The-Latent/ComfyUI-IntoTheLatent-Speech";
export const INSTALL_URL = "https://github.com/Into-The-Latent/ComfyUI-IntoTheLatent-Speech#installation";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const sameText = (a, b) => typeof a === "string" && a.toLowerCase() === b.toLowerCase();

// The moved IDs among ComfyUI's missing node types, each once, in the order they come. An entry is the type string
// or an object with a `type`; anything else is skipped.
export function missingMovedNodes(missingNodeTypes) {
  if (!Array.isArray(missingNodeTypes)) return [];
  const found = [];
  for (const entry of missingNodeTypes) {
    const type = typeof entry === "string" ? entry : isObject(entry) ? entry.type : undefined;
    if (typeof type === "string" && MOVED_NODE_IDS.has(type) && !found.includes(type)) found.push(type);
  }
  return found;
}

// Was this node saved from this pack (registry install: cnr_id, git install: aux_id)?
function fromOldPack(props) {
  return sameText(props.cnr_id, OLD_PACK_ID) || sameText(props.aux_id, OLD_PACK_AUX_ID);
}

function repointList(nodes, isInstalled) {
  if (!Array.isArray(nodes)) return 0;
  let changed = 0;
  for (const node of nodes) {
    if (!isObject(node) || typeof node.type !== "string" || !MOVED_NODE_IDS.has(node.type)) continue;
    const props = node.properties;
    if (!isObject(props) || !fromOldPack(props)) continue;
    let installed = false;
    try { installed = !!isInstalled(node.type); } catch { installed = false; }
    if (installed) continue;
    delete props.cnr_id;
    delete props.ver;
    props.aux_id = NEW_PACK_AUX_ID;
    changed++;
  }
  return changed;
}

// Point the moved nodes that are not installed at the new pack, at the top level and inside subgraph definitions.
// Changes graphData in place and returns how many nodes it changed. Broken data is skipped, never thrown on.
export function repointMovedNodes(graphData, isInstalled) {
  if (!isObject(graphData) || typeof isInstalled !== "function") return 0;
  let changed = repointList(graphData.nodes, isInstalled);
  const subgraphs = isObject(graphData.definitions) ? graphData.definitions.subgraphs : undefined;
  if (Array.isArray(subgraphs)) {
    for (const sg of subgraphs) if (isObject(sg)) changed += repointList(sg.nodes, isInstalled);
  }
  return changed;
}

const isOldPackId = (v) => sameText(v, OLD_PACK_ID) || sameText(v, OLD_PACK_AUX_ID);

// API-format workflows: ComfyUI's missing-node entries ({ type, cnrId, ... }) carry the old pack as cnrId, and
// ComfyUI offers that pack in its own missing-nodes panel. Points the moved ones at the new pack in place and
// returns how many it changed. Strings, other node types and other packs stay as they are; broken data gives 0.
export function repointMissingEntries(missingNodeTypes) {
  if (!Array.isArray(missingNodeTypes)) return 0;
  let changed = 0;
  for (const entry of missingNodeTypes) {
    if (!isObject(entry) || typeof entry.type !== "string" || !MOVED_NODE_IDS.has(entry.type)) continue;
    if (!isOldPackId(entry.cnrId)) continue;
    entry.cnrId = NEW_PACK_AUX_ID;
    changed++;
  }
  return changed;
}

// The loaded graph's nodes (API-format workflows): a placeholder of a missing node keeps its origin twice, in
// `properties` and in `last_serialization.properties` (what it is saved as). Both are pointed at the new pack, so a
// workflow saved afterwards names it. Installed nodes stay as they are. Returns how many nodes changed.
export function repointLoadedNodes(nodes, isInstalled) {
  if (!Array.isArray(nodes) || typeof isInstalled !== "function") return 0;
  let changed = 0;
  for (const node of nodes) {
    if (!isObject(node)) continue;
    const own = repointList([node], isInstalled);
    const saved = node.last_serialization;
    const savedChanged = isObject(saved)
      ? repointList([{ type: typeof saved.type === "string" ? saved.type : node.type, properties: saved.properties }], isInstalled)
      : 0;
    if (own || savedChanged) changed++;
  }
  return changed;
}

// Whether to show the notice for this load. An open dialog does not use up the workflow's turn: the notice then
// comes with the workflow's next load (a tab switch, for example) instead of never.
export function noticeDue(missingNodeTypes, key, dialogOpen, gate) {
  if (!missingMovedNodes(missingNodeTypes).length) return false;
  if (dialogOpen) return false;
  return gate(key);
}

// A gate that lets each key through once: ComfyUI reloads the graph on undo, redo and tab switches, and the notice
// must not come back for the same workflow. null and undefined count as one key.
export function createOnceGate() {
  const seen = new Set();
  const NO_KEY = Symbol("no key");
  return (key) => {
    const k = key == null ? NO_KEY : key;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  };
}
