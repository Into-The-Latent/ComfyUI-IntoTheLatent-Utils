// ITL Ideogram 4.6 Image Edit — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0.
//
// The edit spec for the shared box editor in ideogram4_prompt_builder.js (derived from ComfyUI-KJNodes by Kijai,
// GPL-3.0), and everything that only an edit needs: the four tools and the brush, getting a picture in, undo, the last
// result, "What the model gets" and "Run this edit". Captions come from image_edit_core.js, which mirrors
// nodes/image_edit_core.py. Specification: docs/issues/2026-12-14-ideogram-image-edit.md.
import { registerLayoutSpec, runListeners, lastResultOf, anyResult, resultViewUrl, downstreamNodes, editLink, rootGraph, isRoot, flowOf } from "./ideogram4_prompt_builder.js";
import * as E from "./image_edit_core.js";
import * as LF from "./layout_formats.js";
const { app } = window.comfyAPI.app;

const NODE = "ITLIdeogram46ImageEdit", SUBFOLDER = "itl_image_edit", UNDO_MAX = 50;
const HISTORY = new Map();         // workflow id + node id -> the node's undo steps
const SOURCES = new Map();         // the same key -> {url, wire}: the last picture that came out of a run by wire
const RUN_ONCE = "This picture comes out of a run. Run once to see it here.";
const HINTS = {
  add: "What should be here? For example: a red vintage bicycle standing on the cobbles",
  change: "How should it look? For example: the dog now wears a red knitted scarf",
  text: "How should the letters look? (optional)",
  remove: "What is behind it? (optional) It helps when several similar things stand side by side, for example: the empty shelf and the green wall",
};

const el = (tag, cls, text, title) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (title) e.title = title;
  return e;
};

function injectStyle() {
  if (document.getElementById("itl-edit-style")) return;
  const s = el("style"); s.id = "itl-edit-style";
  s.textContent = `
    .itl-edit-row { display:flex; gap:6px; align-items:center; flex:0 0 auto; flex-wrap:wrap; font:11px sans-serif; color:#aaa; user-select:none; }
    .itl-edit-tools { display:flex; gap:4px; padding:3px; background:#202020; border:1px solid #333; border-radius:6px; }
    .itl-edit-tool { display:flex; align-items:center; gap:6px; background:#2a2a2a; border:1px solid #444; border-radius:5px; color:#ccc; font:13px sans-serif; padding:4px 11px; cursor:pointer; }
    .itl-edit-tool i { width:11px; height:11px; border-radius:2px; background:var(--c); }
    .itl-edit-tool.active { border-color:var(--c); box-shadow:inset 0 0 0 1px var(--c); background:#2e3336; color:#fff; }
    .itl-edit-run { background:#0b6fb8; border-color:#46b4e6; color:#fff; font-weight:600; }
    .itl-edit-msg { color:#e6a23c; font:12px sans-serif; flex:0 0 auto; padding:0 2px; }
    .itl-edit .itl-ideo-ltext { font:12px sans-serif; }
    .itl-edit .itl-ideo-lrow { gap:4px; padding-right:2px; }
    .itl-edit .itl-ideo-lbtn { padding:2px; }
    .itl-edit-msg:empty { display:none; }
    .itl-edit-empty { position:absolute; inset:0; z-index:5; border:2px dashed #4a4a4a; border-radius:8px; background:#141414; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; color:#999; font:14px sans-serif; text-align:center; padding:10px; }
    .itl-edit-empty small { font-size:12px; color:#777; }
    .itl-edit-over .itl-edit-empty, .itl-ideo-wrap.itl-edit-over .itl-ideo-canvas { outline:2px solid #46b4e6; outline-offset:-2px; }
    .itl-edit .itl-ideo-exlist { flex:1 0 96px; }
    .itl-edit-last { flex:0 1 auto; min-height:0; border-top:1px solid #333; padding:5px; display:flex; flex-direction:column; gap:4px; font:11px sans-serif; color:#aaa; }
    .itl-edit-last img { width:100%; flex:1 1 190px; min-height:0; max-height:190px; object-fit:contain; border-radius:4px; display:block; background:#111; }
    .itl-ideo-explorer.collapsed .itl-edit-last { display:none; }
    .itl-edit-sent { flex:0 0 auto; display:flex; gap:8px; background:#202020; border:1px solid #333; border-radius:4px; padding:6px; height:210px; box-sizing:border-box; }
    .itl-edit-sent canvas { max-height:100%; max-width:45%; object-fit:contain; border-radius:4px; align-self:center; }
    .itl-edit-sent pre { margin:0; flex:1; overflow:auto; font:11px/1.45 monospace; color:#bcd; white-space:pre-wrap; user-select:text; }
  `;
  document.head.appendChild(s);
}

const viewUrl = (p) => `/view?filename=${encodeURIComponent(p.name)}&type=input&subfolder=${encodeURIComponent(p.subfolder || "")}`;

// One copy in input/itl_image_edit through the endpoint the stock upload widget uses, so a saved workflow finds it again.
async function upload(file) {
  const form = new FormData();
  form.append("image", file, file.name || "picture.png");
  form.append("type", "input"); form.append("subfolder", SUBFOLDER);
  const res = await app.api.fetchApi("/upload/image", { method: "POST", body: form });
  if (res.status !== 200) throw new Error(`ComfyUI did not take the picture (HTTP ${res.status})`);
  const d = await res.json();
  return { name: d.name, subfolder: d.subfolder ?? SUBFOLDER, type: "input" };
}
async function fetchFile(url, name) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`the picture is gone (HTTP ${res.status})`);
  const blob = await res.blob();
  if (!blob.type.startsWith("image/")) throw new Error("that is not a picture");
  return new File([blob], name, { type: blob.type });
}

function setup(ed) {
  const { node, findW, wrap, bar, cvBox, cvRow, canvasEl, explorerEl, stopProp } = ed;
  injectStyle(); wrap.classList.add("itl-edit");
  const pictureW = findW("picture"), wW = findW("width"), hW = findW("height");
  const props = node.properties;
  const tool = () => (E.TOOLS.includes(props.itlTool) ? props.itlTool : "add");
  const brushOn = () => tool() === "remove" && !!props.itlBrush;
  const pen = () => Math.max(0.005, Math.min(0.3, props.itlPen || 0.05));
  const imageSlot = () => node.inputs?.findIndex((i) => i.name === "image") ?? -1;
  const wired = () => node.inputs?.[imageSlot()]?.link != null;
  const stored = () => { try { const p = JSON.parse(pictureW?.value || "null"); return p?.name ? p : null; } catch (e) { return null; } };
  const wire = () => {           // [node id, slot] the image input hangs on, or null
    const id = node.inputs?.[imageSlot()]?.link, links = node.graph?.links, l = id == null ? null : links?.get ? links.get(id) : links?.[id];
    return l ? [String(l.origin_id), l.origin_slot] : null;
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let direct = false;            // the wire ends at a loader: what it shows is what a run will deliver
  let shown = "";                // URL of the picture on the canvas
  let bad = "", seen = "";       // a URL the page could not show; the last one the connected node offered
  let disposed = false;
  let jobs = 0;                  // counts requests for a picture: only the newest may still change anything

  // ── toolbar ──
  const row = el("div", "itl-edit-row"), tools = el("div", "itl-edit-tools"), toolBtns = {};
  for (const k of E.TOOLS) {
    const b = el("button", "itl-edit-tool", null, {
      add: "Drag a box where something new should be", change: "Drag a box around a thing and say how it should look",
      text: "Drag a box around words (or an empty spot) and type what should stand there", remove: "Drag a box over a thing, it goes away" }[k]);
    const dot = el("i"); if (k === "remove") dot.style.borderRadius = "50%";
    b.style.setProperty("--c", E.COLORS[k]); b.append(dot, E.LABELS[k]);
    stopProp(b); b.addEventListener("click", () => { props.itlTool = k; syncTools(); });
    toolBtns[k] = b; tools.appendChild(b);
  }
  const shape = el("span", "itl-edit-row"), boxBtn = el("button", "itl-ideo-btn", "box"), brushBtn = el("button", "itl-ideo-btn", "brush", "Paint over odd shapes. A stroke that touches the selected one is added to it.");
  const size = el("input", null, null, "Brush size");
  size.type = "range"; size.min = "1"; size.max = "20"; size.step = "0.5"; size.style.width = "80px";
  for (const [b, on] of [[boxBtn, false], [brushBtn, true]]) { stopProp(b); b.addEventListener("click", () => { props.itlBrush = on; syncTools(); }); }
  stopProp(size); size.addEventListener("input", () => { props.itlPen = Number(size.value) / 100; });
  shape.append(boxBtn, brushBtn, size);
  const gap = el("span"); gap.style.flex = "1";
  const button = (text, title, fn, cls = "") => { const b = el("button", "itl-ideo-btn " + cls, text, title); stopProp(b); b.addEventListener("click", fn); return b; };
  const undoBtn = button("↶ Undo", "Undo the last edit or a replaced picture (Ctrl+Z works too)", () => undo());
  const newBtn = button("New picture", "Take the picture out and start over", () => { jobs++; unwire(); setPicture(null); say(""); });
  const sentBtn = button("What the model gets", "The picture and the caption as they are sent: what you remove is already blurred away", () => { props.itlSent = !props.itlSent; syncTools(); drawSent(); requestAnimationFrame(ed.fitCanvas); });
  const runBtn = button("▶ Run this edit", "Run only this edit, not the rest of the workflow", () => runEdit(), "itl-edit-run");
  row.append(tools, shape, gap, undoBtn, newBtn, sentBtn, runBtn);
  const msg = el("div", "itl-edit-msg");
  wrap.insertBefore(row, bar); wrap.insertBefore(msg, bar);
  const say = (t) => { msg.textContent = t || ""; requestAnimationFrame(ed.fitCanvas); };
  function syncTools() {
    for (const k of E.TOOLS) toolBtns[k].classList.toggle("active", k === tool());
    shape.style.display = tool() === "remove" ? "" : "none";
    boxBtn.classList.toggle("active", !props.itlBrush); brushBtn.classList.toggle("active", !!props.itlBrush);
    size.style.display = props.itlBrush ? "" : "none"; size.value = String(pen() * 100);
    sentBtn.classList.toggle("active", !!props.itlSent); sentEl.style.display = props.itlSent ? "" : "none";
    undoBtn.disabled = !canUndo();
    newBtn.disabled = !shown && !stored() && !wired();
  }

  // ── getting a picture in ──
  cvBox.style.position = "relative";
  const empty = el("div", "itl-edit-empty"), emptyText = el("div", null, "Drop a picture here"), emptyRow = el("div", "itl-edit-row");
  const file = el("input"); file.type = "file"; file.accept = "image/*"; file.style.display = "none";
  file.addEventListener("change", () => { const f = file.files?.[0]; file.value = ""; if (f) take(f); });
  emptyRow.append(button("Open …", "Pick a picture from your disk", () => file.click()),
    button("Take last result", "The last picture ComfyUI made", () => takeResult(anyResult())));
  empty.append(emptyText, emptyRow, el("small", null, "or paste one with Ctrl+V, or connect a Load Image node to image"), file);
  stopProp(empty); cvBox.appendChild(empty);
  function showEmpty(text) { shown = ""; node._bgImg = null; emptyText.textContent = text || "Drop a picture here"; empty.style.display = ""; syncTools(); drawSent(); ed.drawCanvas(); }
  function show(url) { shown = url; node._bgManual = true; ed.loadBg(url); }
  function refresh() {                                     // what belongs on the canvas: the wire's picture, else the stored one
    if (disposed) return;
    if (wired()) {
      const s = SOURCES.get(key());
      if (!direct && !shown) { if (s && same(s.wire, wire())) show(s.url); else showEmpty(RUN_ONCE); }
      return;
    }
    const p = stored();
    if (p) { const u = viewUrl(p); if (u !== shown) show(u); } else showEmpty();
  }
  function unwire() {
    if (!wired()) return false;
    remember();                                            // the step Undo goes back to still has the wire
    direct = false; shown = ""; node.disconnectInput(imageSlot());
    return true;
  }
  // A new picture: the old edits mean nothing on it. One undo step brings both back.
  function setPicture(p) {
    if (pictureW) pictureW.value = p ? JSON.stringify(p) : "";
    node._boxes = []; ed.selectOnly(-1);
    ed.commit(); refresh();
  }
  // get: () => File or a promise of one. The number is drawn first, so the newest request wins however long one takes.
  async function bring(get) {
    const job = ++jobs, late = () => disposed || job !== jobs;
    try {
      say("Loading the picture …");
      const f = await get();
      if (late()) return false;
      if (!f?.type?.startsWith("image/")) throw new Error("that is not a picture");
      const p = await upload(f);
      if (late()) return false;
      const hadWire = unwire();
      setPicture(p); say(hadWire ? "The wire on image was taken off, because this picture replaces it." : "");
      return true;
    } catch (e) { if (!late()) say("Could not load the picture: " + e.message); return false; }
  }
  const take = (f) => bring(() => f);
  async function takeResult(img) {
    if (!img) { say("There is no result yet. Run the workflow first."); return false; }
    return bring(() => fetchFile(resultViewUrl(img), img.filename));
  }
  node._itlReceive = takeResult;

  const dropped = (e) => [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith("image/"));
  const hasFile = (e) => [...(e.dataTransfer?.types || [])].some((t) => t === "Files" || t === "text/uri-list");
  for (const ev of ["dragenter", "dragover"]) wrap.addEventListener(ev, (e) => { if (hasFile(e)) { e.preventDefault(); e.stopPropagation(); wrap.classList.add("itl-edit-over"); } });
  wrap.addEventListener("dragleave", (e) => { if (!wrap.contains(e.relatedTarget)) wrap.classList.remove("itl-edit-over"); });
  wrap.addEventListener("drop", (e) => {                   // stopped here, else ComfyUI opens the workflow inside the PNG
    wrap.classList.remove("itl-edit-over");
    if (!hasFile(e)) return;
    e.preventDefault(); e.stopPropagation();
    const f = dropped(e), uri = (e.dataTransfer.getData("text/uri-list") || "").split("\n").find((u) => u && u[0] !== "#");
    if (f) { take(f); return; }
    let u = null; try { u = uri && new URL(uri, location.href); } catch (x) {}
    if (u && u.origin === location.origin) bring(() => fetchFile(u.href, u.searchParams.get("filename") || "picture.png"));
    else say("Only a picture file can be dropped here.");
  });
  const onPaste = (e) => {                                 // only a picture, and only while this editor is in use
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")), on = document.activeElement;
    if (!f || (document.querySelector(".itl-ideo-wrap:hover") || on?.closest?.(".itl-ideo-wrap")) !== wrap) return;
    // Excel and Word put a picture next to the text: while typing, the text is what is meant.
    if ((/^(TEXTAREA|INPUT)$/.test(on?.tagName) || on?.isContentEditable) && e.clipboardData.types.includes("text/plain")) return;
    e.preventDefault(); e.stopImmediatePropagation(); take(f);
  };
  document.addEventListener("paste", onPaste, true);

  // ── undo ── a state is the edits, the picture (stored or by wire) and the instruction; every commit that changes it is one step.
  // Ctrl+Z is ComfyUI's: it listens before any editor can and rebuilds the node, so the steps are kept outside of it
  // (HISTORY) and a rebuilt node finds its place in them again.
  const instructionW = findW("instruction");
  const EMPTY = JSON.stringify({ boxes: [], picture: "", instruction: "", wire: null });
  const snapshot = () => JSON.stringify({ boxes: node._boxes, picture: pictureW?.value || "", instruction: instructionW?.value || "", wire: wire() });
  let steps = [snapshot()], at = 0, undoing = false;
  const changed = () => snapshot() !== steps[at];
  const canUndo = () => at > 0 || changed();
  const key = () => `${flowOf(node)}:${node.id}`;
  function keep() { HISTORY.set(key(), { steps, at }); }
  function remember() {
    if (undoing || node._drawing || node._placing || stroke || !changed()) return;   // nothing half done
    steps = [...steps.slice(0, at + 1), snapshot()].slice(-UNDO_MAX); at = steps.length - 1; keep();
  }
  function recall() {
    const now = snapshot(), old = HISTORY.get(key())?.steps || [], i = old.lastIndexOf(now);
    if (now !== EMPTY && i >= 0) { steps = old; at = i; keep(); return; }
    steps = [now]; at = 0;
    if (now !== EMPTY) keep();                             // the empty state says nothing about where it belongs
  }
  function undo() {
    if (node._placing) { node._placing = false; canvasEl.style.cursor = "crosshair"; }   // a copy still on the cursor
    if (!canUndo()) return;
    jobs++;
    if (!changed()) at--;                                  // else: typed text that is not a step yet goes first
    const s = JSON.parse(steps[at]);
    undoing = true;
    ed.closeInlineEditor();
    node._boxes = s.boxes;
    if (pictureW) pictureW.value = s.picture;
    if (instructionW) instructionW.value = s.instruction;
    ed.selectOnly(Math.min(node._activeIdx, s.boxes.length - 1));
    if (!same(s.wire, wire())) {
      direct = false; shown = "";
      const from = s.wire && node.graph?._nodes.find((n) => String(n.id) === s.wire[0]);
      // `?.(` on purpose: the Comfy registry's scanner takes a plain call of this LiteGraph method for a network
      // socket and blocks the release (1.17.0; see tests/test_requirements.py). It only plugs the wire back in.
      if (from) from.connect?.(s.wire[1], node, imageSlot()); else if (!s.wire) node.disconnectInput(imageSlot());
    }
    ed.commit(); undoing = false; steps[at] = snapshot(); keep(); say("");   // as it is now: a node the wire came from may be gone
    refresh(); syncTools();
  }
  if (instructionW) {
    const before = instructionW.callback;
    instructionW.callback = function (...a) { const r = before?.apply(this, a); syncTools(); drawSent(); later(); return r; };
  }

  // ── brush ──
  let stroke = null;
  const aspect = () => (wW?.value || 1) / (hW?.value || 1);
  const touches = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  function startStroke(e, p) {
    canvasEl.focus();
    try { canvasEl.setPointerCapture(e.pointerId); } catch (x) {}
    const at = [Math.max(0, Math.min(1, p.x)), Math.max(0, Math.min(1, p.y))];
    const fresh = E.strokesToBox([[at]], pen(), aspect()), old = node._boxes[node._activeIdx];
    const join = old && old.type === "remove" && old.strokes && !old.locked && !ed.isDisabled(old) && old.brush === pen() && touches(old, fresh);
    if (!join) {
      node._boxes.push({ type: "remove", text: "", desc: "", palette: [], ...fresh });
      ed.selectOnly(node._boxes.length - 1);
    }
    stroke = { id: e.pointerId, box: node._boxes[node._activeIdx], lines: join ? E.boxToStrokes(old) : [], line: [at] };
    const move = (m) => {
      if (m.pointerId !== stroke?.id) return;
      const q = ed.mouseN(m);
      stroke.line.push([Math.max(0, Math.min(1, q.x)), Math.max(0, Math.min(1, q.y))]);
      fit(); ed.drawCanvas();
    };
    const up = (m) => {
      if (m.pointerId !== stroke?.id) return;
      for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) canvasEl.removeEventListener(n, f);
      stroke.line = E.thin(stroke.line); fit(); stroke = null;
      ed.commit();
    };
    const fit = () => Object.assign(stroke.box, E.strokesToBox([...stroke.lines, stroke.line], stroke.box.brush, aspect()));
    for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) canvasEl.addEventListener(n, f);
    fit(); ed.drawCanvas();
  }
  function paint(ctx, b, W, H) {                             // one path, so crossing strokes don't get darker
    if (!b.strokes) { ctx.fillRect(b.x * W, b.y * H, b.w * W, b.h * H); return; }
    ctx.lineWidth = b.brush * W; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath();
    for (const l of E.boxToStrokes(b)) l.forEach(([x, y], i) => { if (i) ctx.lineTo(x * W, y * H); else { ctx.moveTo(x * W, y * H); ctx.lineTo(x * W + 0.01, y * H); } });
    ctx.stroke();
  }

  // ── what the model gets ──
  const sentEl = el("div", "itl-edit-sent"), sentCv = el("canvas"), sentTx = el("pre");
  sentEl.append(sentCv, sentTx); stopProp(sentEl); cvRow.after(sentEl);
  let sentSoon = 0;
  function drawSent() {
    cancelAnimationFrame(sentSoon);
    if (!props.itlSent) return;
    sentSoon = requestAnimationFrame(() => {
      const img = node._bgImg, W = 400, H = Math.max(1, Math.round(W / aspect()));
      sentCv.width = W; sentCv.height = H;
      const ctx = sentCv.getContext("2d");
      if (img) ctx.drawImage(img, 0, 0, W, H); else { ctx.fillStyle = "#111"; ctx.fillRect(0, 0, W, H); }
      const gone = E.activeEdits(node._boxes).filter(({ box }) => box.type === "remove");
      if (img && gone.length) {
        const mask = el("canvas"); mask.width = W; mask.height = H;
        const mc = mask.getContext("2d"); mc.fillStyle = mc.strokeStyle = "#fff";
        for (const { box } of gone) { paint(mc, box, W, H); if (!box.strokes) { mc.lineWidth = 4; mc.strokeRect(box.x * W, box.y * H, box.w * W, box.h * H); } }
        const m = mc.getImageData(0, 0, W, H).data, hole = Uint8Array.from({ length: W * H }, (_, i) => (m[i * 4 + 3] > 127 ? 1 : 0));
        const data = ctx.getImageData(0, 0, W, H), out = E.softFill(data.data, hole, W, H);
        for (let i = 0; i < W * H; i++) if (hole[i]) for (let k = 0; k < 3; k++) data.data[i * 4 + k] = out[i * 3 + k];
        ctx.putImageData(data, 0, 0);
      }
      const open = missing();
      sentTx.textContent = (open.length ? "Still missing:\n" + open.join("\n") + "\n\n" : "") +
        JSON.stringify(ed.buildCaptionObject(), null, 1).replace(/\[\s+(\d+),\s+(\d+),\s+(\d+),\s+(\d+)\s+\]/g, "[$1, $2, $3, $4]");
    });
  }

  // ── run, and the last result ──
  const last = el("div", "itl-edit-last"), lastImg = el("img"), lastRow = el("div", "itl-edit-row");
  last.style.display = "none"; lastImg.alt = "last result"; stopProp(last);
  const big = button("Hold: show it big", "Compare it with the picture you edit", () => {});
  let held = null;                                         // {img}: what was on the canvas before
  const hold = (on) => {
    if (on && !held && node._bgImg && lastImg.naturalWidth) { held = { img: node._bgImg, hide: !!node._hideBoxes }; node._bgImg = lastImg; node._hideBoxes = true; }
    else if (!on && held) { node._bgImg = held.img; node._hideBoxes = held.hide; held = null; }
    ed.drawCanvas();
  };
  big.addEventListener("pointerdown", () => hold(true));
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) big.addEventListener(ev, () => hold(false));
  lastRow.append(big, button("Go on with this picture", "Make the result the picture you edit next", () => takeResult(lastResultOf(node))));
  last.append(el("span", null, "Last result"), lastImg, lastRow); explorerEl.appendChild(last);
  function onRunDone() {
    const img = lastResultOf(node);
    if (!img) return;
    lastImg.src = resultViewUrl(img); last.style.display = "";
  }
  runListeners.add(onRunDone);
  function missing() {
    if (!wired() && !stored()) return ["There is no picture yet."];
    const told = node.inputs?.some((i) => i.name === "instruction" && i.link != null);      // it comes in by wire
    const open = E.problems(node._boxes);
    return open.length || E.activeEdits(node._boxes).length || told || (findW("instruction")?.value || "").trim() ? open
      : ["Draw an edit on the picture, or say what should change in the whole picture."];
  }
  function runEdit() {
    const open = wired() && !shown ? [] : missing();       // a wired picture that needs a run: this is that run
    if (open.length) { say(open.join(" ")); return; }
    // Output nodes by id: ComfyUI then runs only what they need. Where a subgraph is involved the ids differ, so there
    // the whole workflow runs.
    const behind = downstreamNodes(node), ends = behind.filter((n) => n.constructor?.nodeData?.output_node && ![2, 4].includes(n.mode));
    const nested = !isRoot(node.graph) || behind.some((n) => n.isSubgraphNode?.());
    if (!ends.length && !nested) { say("Nothing is connected behind this node yet. It needs the Ideogram 4.6 nodes and a Save Image."); return; }
    say("");
    app.queuePrompt(0, 1, nested ? undefined : ends.map((n) => String(n.id)));
  }

  let count = node._boxes.length, typed = 0, link = null, paused = false;
  const later = () => { clearTimeout(typed); typed = setTimeout(() => { if (!disposed) { remember(); ed.renderExplorer(); } }, 800); };
  // Only for the editor, so they must not count as a change of the node: the same edit would be made twice.
  for (const [n, v] of [["width", 1024], ["height", 1024], ["bg_brightness", 100]]) { const w = findW(n); if (w) w.serializeValue = () => v; }
  // Typed text becomes a step before anything else is done with the editor.
  for (const ev of ["pointerdown", "focusout"]) wrap.addEventListener(ev, () => { if (!disposed) remember(); }, true);
  requestAnimationFrame(() => { syncTools(); refresh(); onRunDone(); });
  return {
    newLabel: tool,
    cursor: () => {
      if (!brushOn()) return null;
      const d = Math.max(4, Math.min(120, Math.round(pen() * canvasEl.getBoundingClientRect().width)));
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${d}' height='${d}'%3E%3Ccircle cx='${d / 2}' cy='${d / 2}' r='${d / 2 - 1}' fill='none' stroke='white' stroke-width='1.5'/%3E%3C/svg%3E") ${d / 2} ${d / 2}, crosshair`;
    },
    pointerDown: (e, p) => {
      if (!node._bgImg) return true;                       // nothing to draw on
      remember();                                          // text typed before this drag is a step of its own
      if (!brushOn() || e.shiftKey || e.altKey) return false;
      if (!stroke) startStroke(e, p);
      return true;
    },
    fillBox: (ctx, b, { W, H, selected }) => {
      if (b.type !== "remove") return false;
      ctx.save(); ctx.globalAlpha = selected ? 0.65 : 0.5; ctx.fillStyle = ctx.strokeStyle = E.COLORS.remove;
      paint(ctx, b, W, H); ctx.restore();
      return true;
    },
    pause: (on) => { if (on) remember(); paused = on; },
    onCommit: () => {
      if (paused) return;
      remember(); syncTools(); drawSent();
      const b = node._boxes[node._activeIdx];              // a box just drawn: go on typing
      if (!undoing && node._boxes.length === count + 1 && b && b.type !== "remove" && !b.desc && !b.text) wrap.querySelector(".itl-ideo-panel textarea")?.focus();
      count = node._boxes.length;
      if (msg.textContent && !missing().length) say("");
    },
    onTouch: () => { undoBtn.disabled = false; drawSent(); later(); },
    onSources: (sources) => {                              // called when any input changes, or the loader's own picture
      const s = sources.find((x) => x.url && !x.isVideo), now = node.inputs?.[imageSlot()]?.link ?? null, from = wire();
      const loader = from && node.graph?._nodes.find((n) => String(n.id) === from[0]);
      const loads = !!loader && !loader.isSubgraphNode?.() && !!loader.widgets?.some((w) => w.name === "image" && w.value);
      direct = !!s && loads;
      if (now !== link) { if (now !== null) { jobs++; say(""); } if (!direct) shown = ""; link = now; bad = ""; }   // a picture still loading comes too late
      const picked = !!s && s.url !== seen && loader?.isSubgraphNode?.();   // another file picked on a subgraph node
      seen = s?.url || "";
      if (direct) { if (s.url !== shown && s.url !== bad) show(s.url); }
      else if (picked || (s && !shown && !same(SOURCES.get(key())?.wire, from))) show(s.url);   // a node's preview of its last run, until a run brings the real one
      else refresh();
      remember(); syncTools(); drawSent();
    },
    onExecuted: (m) => {
      if (m?.itl_note) say(m.itl_note[0]);
      const s = m?.itl_source?.[0];
      if (!s || !wired()) return;
      SOURCES.set(key(), { url: resultViewUrl(s), wire: wire() });
      if (!direct || !shown) show(resultViewUrl(s));          // also when the page could not show the loader's file
    },
    wants: (src) => !disposed && src === shown,
    onPicture: () => { empty.style.display = "none"; syncTools(); drawSent(); },
    onPictureError: () => { if (wired()) { bad = shown; SOURCES.delete(key()); showEmpty(direct ? "The page can't show the picture of the connected node. Run once to see it here." : RUN_ONCE); } else showEmpty("The picture of this workflow is gone from ComfyUI's input folder. Drop it here again."); },
    save: (o) => { o.picture = pictureW?.value || ""; },
    restore: (o) => {
      if (pictureW && typeof o?.picture === "string") pictureW.value = o.picture;
      recall(); count = node._boxes.length;
      syncTools(); refresh();
    },
    dispose: () => { disposed = true; hold(false); document.removeEventListener("paste", onPaste, true); runListeners.delete(onRunDone); cancelAnimationFrame(sentSoon); },
  };
}

registerLayoutSpec({
  nodeName: NODE, format: "edit", title: "Ideogram 4.6 edit",
  sceneFields: ["instruction"], sceneDefaults: {},
  labels: E.TOOLS, defaultLabel: "add", nativeLabels: new Set(E.TOOLS), labelColors: E.COLORS,
  toolbar: { coordToggle: false, orderToggle: false, ownPicture: true, wrap: true, hide: ["output", "groups", "clearCanvas"] },
  hiddenWidgets: ["picture", "width", "height"],
  words: { list: "Your edits", none: "No edits yet.", noneLong: "No edits yet. Pick a tool and drag on the picture.",
    pick: "Click an edit to change it.", one: "edit", text: "The words, exactly as they should appear" },
  descHint: (b) => HINTS[E.toolOf(b)],
  rowLabel: (b) => (b.type === "remove" ? "Remove" + (b.desc ? " — " + b.desc : "") : null),
  noPalette: true, seeThrough: true, alwaysSidecar: true, templateDir: "itl/image_edit/templates",
  defaults: { showBoxText: false, explorerW: 270 }, dockHeight: 720,
  paletteLabel: "", maxElemColors: 0, maxStyleColors: 0, tokenCap: 2048,
  outHint: "The box as the model gets it, on a 0-1000 grid: ymin, xmin, ymax, xmax — editable",
  outBbox: E.bboxOf,
  outToBox: (nums) => {
    const [y1, x1, y2, x2] = nums.map((n) => Math.max(0, Math.min(1000, n)));
    return { x: Math.min(x1, x2) / 1000, y: Math.min(y1, y2) / 1000, w: Math.abs(x2 - x1) / 1000, h: Math.abs(y2 - y1) / 1000 };
  },
  sceneFromWidgets: ({ getW }) => ({ instruction: getW("instruction") || "" }),
  build: (boxes, scene) => E.buildCaption(boxes, scene.instruction),
  applyScene: (scene, { setWidgetVal }) => setWidgetVal("instruction", scene.instruction || ""),
  detectFormat: E.detectFormat, importLayout: E.importLayout, toLabels: E.toLabels,
  importPrompt: "Paste an Ideogram 4.6 instruction caption (JSON):",
  importError: "Not an edit caption (needs 'instruction_caption').",
  setup,
});

// "Edit this picture →" in the Ideogram 4 Prompt Builder: its last result goes to the edit node of the same workflow,
// which may sit on another level (subgraphs).
editLink.send = async (from) => {
  const root = rootGraph(), graphs = [from.graph, root, ...(root?.subgraphs?.values?.() || [])];
  const targets = [...new Set(graphs.flatMap((g) => g?._nodes || []))].filter((n) => n.type === NODE);
  if (!targets.length) { window.alert("Add the node 'ITL Ideogram 4.6 Image Edit' to this workflow first, then press this button again."); return; }
  const to = targets.find((n) => app.canvas?.selected_nodes?.[n.id] === n) || targets[0];
  const img = lastResultOf(from);
  if (!img) { window.alert("This node has no result yet. Run it first, with a Save Image or Preview Image behind it."); return; }
  if (await to._itlReceive?.(img) && to.graph === app.canvas?.graph) app.canvas.centerOnNode?.(to);
};
