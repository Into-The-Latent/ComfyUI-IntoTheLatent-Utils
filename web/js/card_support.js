/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The top bar of every card node, with the "How to support me" button at its right end. The left part stays free
 * for the file name and file buttons of the node. A click on the button opens a small panel under it, or above it
 * when only there is room; a click outside, Escape or a second click closes it. It never opens by itself, counts
 * nothing and stores nothing.
 *
 * The wording and the links are kept here only, so they are changed in one place. Nothing at the top level touches
 * the browser: tests/js/card_support.check.mjs loads this file in Node.
 */
export const SUPPORT_LINKS = [
  { mark: "\u2665", label: "Patreon", hint: "the workflows and files from the videos", href: "https://patreon.com/AIKnowledgeCentral" },
  { mark: "\u25B6", label: "YouTube", hint: "subscribe to Into The Latent", href: "https://www.youtube.com/@IntoTheLatent" },
  { mark: "\u2709", label: "Newsletter", hint: "AI news by mail", href: "https://intothelatent.com/newsletter" },
];

export const SUPPORT_TEXT = {
  button: "\u2665 How to support me",
  lead: "The card nodes are free. If they save you time, this is how you can support the work:",
};

const PANEL_WIDTH = 320;
const GAP = 6;              // between the button and the panel
const MARGIN = 8;           // between the panel and the edge of the window

function ensureStyles() {
  if (document.getElementById("itl-card-support-style")) return;
  const s = document.createElement("style");
  s.id = "itl-card-support-style";
  s.textContent = `
  .itl-card-bar{display:flex;align-items:center;gap:8px;width:100%;height:100%;box-sizing:border-box;padding:2px 0;
    font:12px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif;color:#ddd}
  .itl-card-bar-left{flex:1;min-width:0;display:flex;align-items:center;gap:5px}
  .itl-card-support{flex:none;background:#3a2530;border:1px solid #a8506e;color:#ffb3c8;border-radius:99px;
    padding:3px 11px;font:11.5px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;white-space:nowrap}
  .itl-card-support:hover{background:#4a2c3a;border-color:#ffb3c8}
  .itl-card-support-panel{position:fixed;z-index:10000;box-sizing:border-box;width:${PANEL_WIDTH}px;padding:10px;
    background:#2b2b2b;border:1px solid #666;border-radius:9px;box-shadow:0 8px 28px #000a;color:#ddd;
    font:12.5px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif}
  .itl-card-support-link{display:flex;flex-direction:column;padding:7px 9px;border:1px solid #555;border-radius:7px;
    margin-top:6px;text-decoration:none;color:#ddd}
  .itl-card-support-link:hover{border-color:#ffb3c8}
  .itl-card-support-link b{color:#ffb3c8}
  .itl-card-support-link span{color:#aaa;font-size:12px}
  `;
  document.head.appendChild(s);
}

function make(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function buildPanel() {
  const panel = make("div", "itl-card-support-panel");
  panel.append(make("div", "", SUPPORT_TEXT.lead));
  for (const l of SUPPORT_LINKS) {
    const a = make("a", "itl-card-support-link");
    a.href = l.href;
    a.target = "_blank";
    a.rel = "noopener";
    a.append(make("b", "", `${l.mark} ${l.label}`), make("span", "", l.hint));
    panel.append(a);
  }
  return panel;
}

let closeOpen = null;       // closes the panel that is open: there is never a second one

// The panel hangs on the page, not in the node, so the node cannot cut it off and the canvas zoom does not shrink
// it. While it is open it follows its button (the canvas can be moved) and goes away together with it.
// Gives the function that closes it, or null when it had to close at once.
function openPanel(button, onClose) {
  closeOpen?.();            // also when the other button was pressed without the mouse: that sends no pointerdown
  const panel = buildPanel();
  document.body.append(panel);
  let frame = 0;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("keydown", onKey, true);
    panel.remove();
    if (closeOpen === close) closeOpen = null;
    onClose();
  };
  const onDown = (e) => { if (!panel.contains(e.target) && !button.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const follow = () => {
    const r = button.getBoundingClientRect();
    if (!button.isConnected || !r.width) { close(); return; }
    const left = Math.min(r.right - PANEL_WIDTH, window.innerWidth - PANEL_WIDTH - MARGIN);
    panel.style.left = Math.max(MARGIN, left) + "px";
    const height = panel.offsetHeight;
    const fitsBelow = r.bottom + GAP + height <= window.innerHeight - MARGIN;
    const fitsAbove = r.top - GAP - height >= MARGIN;
    panel.style.top = (fitsBelow || !fitsAbove ? r.bottom + GAP : r.top - GAP - height) + "px";
    frame = requestAnimationFrame(follow);
  };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("keydown", onKey, true);
  closeOpen = close;
  follow();
  return closed ? null : close;
}

/** The top bar of a card node: `el` is the bar, `left` its empty left part for the node's own controls. */
export function supportBar(node) {
  ensureStyles();
  const el = make("div", "itl-card-bar");
  const left = make("div", "itl-card-bar-left");
  const button = make("button", "itl-card-support", SUPPORT_TEXT.button);
  button.type = "button";
  let close = null;
  button.addEventListener("click", () => {
    if (close) close();
    else close = openPanel(button, () => { close = null; });
  });
  const onRemoved = node.onRemoved;           // the panel goes away together with the node
  node.onRemoved = function (...args) {
    close?.();
    return onRemoved?.apply(this, args);
  };
  el.append(left, button);
  return { el, left };
}
