/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
 *
 * The "Breeze TTS and Whisper have moved" notice. The ten speech nodes now live in ComfyUI-IntoTheLatent-Speech with
 * the same node IDs. Two graph-load hooks, each inside try/catch so they can never stop a workflow from opening:
 *   • beforeConfigureGraph - points the saved origin of moved nodes that are not installed at the new pack, before
 *     ComfyUI collects the missing nodes (otherwise ComfyUI would offer this pack, which no longer has them).
 *   • afterConfigureGraph - first, on every load, points ComfyUI's missing-node entries and the placeholder nodes at
 *     the new pack: API-format workflows never pass through beforeConfigureGraph. Then, when moved nodes are
 *     missing, shows one dialog with the install page of the new pack, once per workflow until the page is reloaded
 *     (ComfyUI also reloads the graph on undo, redo and tab switches). A load while the dialog is open does not use
 *     up that workflow's turn.
 * The dialog only opens a link or copies it. Nothing is fetched or installed. The logic lives in moved_nodes_core.js.
 */
import * as C from "./moved_nodes_core.js";
const { app } = window.comfyAPI.app;

const TITLE = "ITL Breeze TTS and Whisper have moved";
const BODY = "This workflow uses nodes that now live in their own pack, ComfyUI-IntoTheLatent-Speech. "
  + "Your workflow and your downloaded models stay as they are.";
const SMALL_PRINT = "Already installed? Then its requirements are missing or ComfyUI needs a restart. "
  + "The install page explains both.";

const showOnce = C.createOnceGate();
let openOverlay = null;

function ensureStyles() {
  if (document.getElementById("itl-moved-style")) return;
  const s = document.createElement("style");
  s.id = "itl-moved-style";
  // Same look as the Style Wizard overlay (.itl-wiz-fs / .itl-wiz-panel in ideogram4_style_wizard.js).
  s.textContent = `
    .itl-moved-fs { position:fixed; inset:0; z-index:9200; background:rgba(0,0,0,0.72); display:flex; align-items:center; justify-content:center; }
    .itl-moved-panel { width:min(560px,92vw); max-height:90vh; overflow-y:auto; display:flex; flex-direction:column; gap:12px; box-sizing:border-box; padding:16px 18px; background:#1a1a1a; border:1px solid #444; border-radius:8px; box-shadow:0 12px 48px rgba(0,0,0,0.6); font:13px/1.5 sans-serif; color:#ddd; }
    .itl-moved-title { font-weight:600; font-size:15px; color:#eee; }
    .itl-moved-body { margin:0; }
    .itl-moved-link { background:#141414; border:1px solid #333; border-radius:4px; color:#8fbfd6; font:12px/1.4 monospace; padding:7px 9px; word-break:break-all; user-select:all; -webkit-user-select:all; cursor:text; }
    .itl-moved-small { margin:0; color:#999; font-size:12px; }
    .itl-moved-buttons { display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; }
    .itl-moved-btn { background:#333; border:1px solid #555; border-radius:4px; color:#bbb; font:12px sans-serif; cursor:pointer; padding:5px 14px; }
    .itl-moved-btn:hover { border-color:#46b4e6; color:#fff; }
    .itl-moved-btn.primary { border-color:#46b4e6; color:#46b4e6; background:#2a3a42; }
  `;
  document.head.appendChild(s);
}

function selectText(el) {
  const sel = window.getSelection?.();
  if (!sel) return;
  sel.removeAllRanges();
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.addRange(range);
}

function showMovedDialog() {
  if (openOverlay) return;                       // one at a time
  ensureStyles();

  const ov = document.createElement("div");
  ov.className = "itl-moved-fs";
  const panel = document.createElement("div");
  panel.className = "itl-moved-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", TITLE);
  ov.appendChild(panel);

  const title = document.createElement("div");
  title.className = "itl-moved-title";
  title.textContent = TITLE;
  const body = document.createElement("p");
  body.className = "itl-moved-body";
  body.textContent = BODY;
  const link = document.createElement("div");
  link.className = "itl-moved-link";
  link.textContent = C.INSTALL_URL;
  link.title = "The install page - select it and copy it by hand if Copy link does not work";
  const small = document.createElement("p");
  small.className = "itl-moved-small";
  small.textContent = SMALL_PRINT;

  const buttons = document.createElement("div");
  buttons.className = "itl-moved-buttons";
  const button = (label, primary) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "itl-moved-btn" + (primary ? " primary" : "");
    b.textContent = label;
    return b;
  };
  const openBtn = button("Open install page", true);
  const copyBtn = button("Copy link", false);
  const closeBtn = button("Close", false);
  buttons.append(openBtn, copyBtn, closeBtn);
  panel.append(title, body, link, small, buttons);

  function close() {
    document.removeEventListener("keydown", onKey, true);
    ov.remove();
    openOverlay = null;
  }
  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  }

  openBtn.addEventListener("click", () => { window.open(C.INSTALL_URL, "_blank", "noopener"); });
  copyBtn.addEventListener("click", async () => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(C.INSTALL_URL); copied = true; }
    } catch { copied = false; }
    if (copied) copyBtn.textContent = "Copied";
    else selectText(link);                       // no clipboard (e.g. ComfyUI opened over a LAN address): Ctrl+C
  });
  closeBtn.addEventListener("click", close);
  ov.addEventListener("mousedown", (e) => { if (e.target === ov) close(); });
  document.addEventListener("keydown", onKey, true);

  document.body.appendChild(ov);
  openOverlay = ov;
  openBtn.focus();
}

// Installed means registered with LiteGraph; without LiteGraph's list nothing is touched.
function isInstalled(type) {
  const registered = window.LiteGraph?.registered_node_types;
  return !registered || type in registered;
}

app.registerExtension({
  name: "ITL.MovedNodes",

  beforeConfigureGraph(graphData) {
    try {
      C.repointMovedNodes(graphData, isInstalled);
    } catch (e) {
      console.error("[ITL MovedNodes] could not update the moved nodes' origin:", e);
    }
  },

  afterConfigureGraph(missingNodeTypes, appArg, context) {
    // API-format workflows: ComfyUI shows its missing-nodes panel from this same array after this hook, and saves
    // the placeholders' properties. An API workflow is flat, so the graph's top-level nodes are all there is.
    try {
      C.repointMissingEntries(missingNodeTypes);
      const graph = context?.graph ?? appArg?.graph;
      C.repointLoadedNodes(Array.from(graph?.nodes ?? graph?._nodes ?? []), isInstalled);
    } catch (e) {
      console.error("[ITL MovedNodes] could not update the missing nodes' origin:", e);
    }
    try {
      if (!C.noticeDue(missingNodeTypes, context?.graph?.id ?? appArg?.graph?.id, !!openOverlay, showOnce)) return;
      showMovedDialog();
    } catch (e) {
      console.error("[ITL MovedNodes] could not show the moved-nodes notice:", e);
    }
  },
});
