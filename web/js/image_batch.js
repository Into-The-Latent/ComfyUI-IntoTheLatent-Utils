/*
 * Part of ComfyUI-IntoTheLatent-Utils.
 *
 * Front-end for the ITL Image Batch node. GPL-3.0, like the rest of the pack.
 *
 * The picture twin of ITL Prompt Batch (web/js/prompt_batch.js): every row is one picture with its positive and
 * negative prompt beside it, drag-to-reorder (⠿) and per-row remove (🗑). Buttons:
 *   • 📥 Read from JSON - fills the prompt boxes of the existing rows from the JSON list wired into `json_in`
 *     (by picture name, one entry for all, or by order; see applyPrompts in image_batch_core.js). It never adds
 *     or removes rows: rows are made by pictures.
 *   • ➕ Add Images / 📁 Add Folder - pick pictures, or a folder (every .png/.jpg/.jpeg/.webp directly in it, in
 *     natural name order). Dropping pictures onto the node works too. Each picture is uploaded once into
 *     ComfyUI's input/ folder (subfolder itl_image_batch) through /upload/image, as the Multi Loaders do
 *     (web/js/multi_loader.js), so a saved workflow survives a restart and no path on disk is ever read.
 *   • 🗑 Clear All - two-step confirm, as in Prompt Batch.
 *   • 🔍 Check for images - counts the rows and empty prompts, resets the index to 0, says how many runs to queue.
 *
 * The rows are serialized into the hidden `rows_json` widget, which is what the Python `execute` reads. The walk
 * is Prompt Batch's: an `afterQueued` hook bumps `index` by 1 after each queued run (immune to the "Widget Value
 * Control Mode" setting) and a global queue hook zeroes it at batch start when "reset_index_at_batch_start" is
 * on. The row the index points at gets an amber border and is scrolled into view; the list scrolls inside the
 * node once it is taller than about four rows. The prompt boxes get room on purpose (the owner's requirement):
 * the node starts 760 px wide, the positive box takes two thirds of the text width, shows five lines without
 * scrolling and grows with its text up to twelve lines.
 */
import { chainCallback } from "./utility.js";
import * as C from "./image_batch_core.js";
const { app } = window.comfyAPI.app;

const NODE_ID = "ITLImageBatch";
const SUBFOLDER = "itl_image_batch";
const DEFAULT_WIDTH = 760;
const MIN_WIDTH = 520;
// Prompt box geometry: 13px text on 18px lines, 5px padding and a 1px border top and bottom.
const LINE_PX = 18, BOX_EXTRA_PX = 12, MIN_LINES = 5, MAX_LINES = 12;
const BOX_MIN_PX = MIN_LINES * LINE_PX + BOX_EXTRA_PX;
const BOX_MAX_PX = MAX_LINES * LINE_PX + BOX_EXTRA_PX;

const findWidget = (node, name) => node.widgets?.find((w) => w.name === name);

function setIndex(node, value) {
  const idxW = findWidget(node, "index");
  if (!idxW) return;
  idxW.value = value;
  idxW.callback?.(value);
  node.setDirtyCanvas?.(true, true);
}

function hideWidget(w) {
  if (!w) return;
  w.hidden = true;
  w.computeSize = () => [0, -4];
}

// Read the JSON string from the plain text/primitive node wired into `json_in` (as in prompt_batch.js).
function readConnectedJson(node) {
  const inp = (node.inputs || []).find((i) => i.name === "json_in");
  if (!inp) return { ok: false, error: "No json_in input on this node." };
  if (inp.link == null) return { ok: false, error: "Nothing connected - wire a text/JSON node into json_in." };
  const links = node.graph?.links;
  const link = links?.get ? links.get(inp.link) : links?.[inp.link];
  if (!link) return { ok: false, error: "json_in link could not be resolved." };
  const origin = node.graph?.getNodeById(link.origin_id);
  if (!origin) return { ok: false, error: "Source node for json_in not found." };
  for (const w of origin.widgets || []) {
    if (typeof w.value === "string" && w.value.trim()) return { ok: true, raw: w.value };
  }
  return { ok: false, error: "Source node has no readable text value (only static text/primitive nodes can be imported)." };
}

// Upload one picture into input/itl_image_batch, through the endpoint the stock upload widget uses. When ComfyUI
// already has an identical file there it hands back that name; a different file with the same name comes back
// renamed ("07 (1).png"), and the row then keeps the original name in `source` for the filename output.
async function uploadPicture(file) {
  const form = new FormData();
  // The bare name: a file from a folder picker is otherwise sent as "folder/01.png" (its webkitRelativePath),
  // and ComfyUI would try to write into a subfolder that does not exist.
  form.append("image", file, file.name);
  form.append("type", "input");
  form.append("subfolder", SUBFOLDER);
  const api = window.comfyAPI?.api?.api;
  const res = api?.fetchApi
    ? await api.fetchApi("/upload/image", { method: "POST", body: form })
    : await fetch("/upload/image", { method: "POST", body: form });
  if (res.status !== 200) throw new Error(`upload of ${file.name} failed (HTTP ${res.status})`);
  const data = await res.json();
  const row = { name: data.name, subfolder: data.subfolder ?? SUBFOLDER, type: "input", positive: "", negative: "" };
  if (data.name !== file.name) row.source = file.name;
  return row;
}

const viewUrl = (r) => `/view?filename=${encodeURIComponent(r.name)}&type=input&subfolder=${encodeURIComponent(r.subfolder || "")}`;

function ensureStyles() {
  if (document.getElementById("itl-ib-style")) return;
  const s = document.createElement("style");
  s.id = "itl-ib-style";
  s.textContent = `
  .itl-ib{display:flex;flex-direction:column;width:100%;box-sizing:border-box;
    font:12px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif;color:#d3d3d0;padding:1px 0}
  .itl-ib-content{display:flex;flex-direction:column;gap:6px;width:100%;padding-bottom:4px}
  .itl-ib.ib-over .itl-ib-content{outline:1px dashed #46b4e6;outline-offset:2px;border-radius:8px}
  .itl-ib .ib-head{display:flex;justify-content:space-between;padding:0 2px;font-size:10.5px;color:#8b8b86}
  .itl-ib .ib-head .img{color:#46b4e6}.itl-ib .ib-head .pos{color:#5cae6d}.itl-ib .ib-head .neg{color:#c86b6b}
  .itl-ib .ib-empty{padding:14px 8px;text-align:center;color:#6d6d68;font-size:11.5px;
    border:1px dashed #3a3a38;border-radius:7px}
  .itl-ib .ib-list{position:relative;display:flex;flex-direction:column;gap:6px;max-height:600px;overflow-y:auto;
    padding-right:2px;overscroll-behavior:contain}
  .itl-ib .ib-row{display:flex;align-items:stretch;gap:7px;background:#262625;flex:none;
    border:1px solid #3a3a38;border-radius:8px;padding:7px}
  .itl-ib .ib-row.ib-current{border-color:#e0a03c;box-shadow:0 0 0 1px #e0a03c inset}
  .itl-ib .ib-row.ib-missing{border-color:#e0555a;box-shadow:0 0 0 1px #e0555a inset}
  .itl-ib .ib-row.ib-drag{opacity:.45}
  .itl-ib .ib-row.ib-over{border-color:#46b4e6;box-shadow:0 0 0 1px #46b4e6 inset}
  .itl-ib .ib-grip{align-self:center;color:#6d6d68;font-size:15px;cursor:grab;user-select:none;line-height:1}
  .itl-ib .ib-num{align-self:center;flex:none;width:20px;height:20px;border-radius:50%;
    background:#333331;color:#8b8b86;font:600 11px/20px ui-monospace,Consolas,monospace;text-align:center}
  .itl-ib .ib-row.ib-current .ib-num{background:#e0a03c;color:#1a1a19}
  .itl-ib .ib-pic{position:relative;flex:none;align-self:flex-start;width:110px;height:110px;border-radius:5px;
    overflow:hidden;background:#1a1a19}
  .itl-ib .ib-pic img{display:block;width:100%;height:100%;object-fit:cover}
  .itl-ib .ib-cap{position:absolute;left:0;right:0;bottom:0;padding:1px 4px;background:rgba(0,0,0,.65);
    color:#d3d3d0;font:10px ui-monospace,Consolas,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .itl-ib .ib-cap .ib-now{display:none;color:#e0a03c}
  .itl-ib .ib-row.ib-current .ib-cap .ib-now{display:inline}
  .itl-ib .ib-row.ib-missing .ib-cap{background:#5a1f22;color:#ffd0d0}
  .itl-ib .ib-gone{position:absolute;inset:0 0 16px 0;display:none;align-items:center;justify-content:center;
    text-align:center;color:#e0555a;font-size:11px;padding:4px}
  .itl-ib .ib-row.ib-missing .ib-gone{display:flex}
  .itl-ib .ib-fields{display:flex;gap:7px;flex:1;min-width:0}
  .itl-ib .ib-field{min-width:0;display:flex;flex-direction:column;gap:3px}
  .itl-ib .ib-field.pos{flex:2 1 0}.itl-ib .ib-field.neg{flex:1 1 0}
  .itl-ib .ib-lbl{font-size:9px;letter-spacing:.06em;text-transform:uppercase;font-weight:600}
  .itl-ib .ib-field.pos .ib-lbl{color:#5cae6d}.itl-ib .ib-field.neg .ib-lbl{color:#c86b6b}
  .itl-ib textarea{width:100%;box-sizing:border-box;resize:none;overflow-y:hidden;
    min-height:${BOX_MIN_PX}px;max-height:${BOX_MAX_PX}px;height:${BOX_MIN_PX}px;
    background:#1a1a19;border:1px solid #33332f;border-radius:5px;padding:5px 7px;
    color:#d3d3d0;font:13px/${LINE_PX}px -apple-system,"Segoe UI",Roboto,sans-serif;outline:none}
  .itl-ib textarea:focus{border-color:#46b4e6}
  .itl-ib .ib-field.pos textarea{border-left:2px solid #5cae6d}
  .itl-ib .ib-field.neg textarea{border-left:2px solid #c86b6b}
  .itl-ib .ib-foot{text-align:center;color:#8b8b86;font-size:10.5px;padding:1px 0 0}
  .itl-ib .ib-foot::before{content:"▾ "}
  .itl-ib .ib-trash{align-self:center;flex:none;color:#6d6d68;font-size:13px;cursor:pointer;padding:2px}
  .itl-ib .ib-trash:hover{color:#c86b6b}
  `;
  document.head.appendChild(s);
}

// Grow a prompt box with its text: at least five lines, at most twelve, then it scrolls inside.
function growBox(ta) {
  if (!ta.isConnected) return;
  ta.style.height = "auto";
  const want = ta.scrollHeight + 2;                 // scrollHeight has the padding, not the border
  ta.style.height = Math.min(Math.max(want, BOX_MIN_PX), BOX_MAX_PX) + "px";
  ta.style.overflowY = want > BOX_MAX_PX ? "auto" : "hidden";
}

app.registerExtension({
  name: "ITL.ImageBatch",

  // Before a batch is queued, zero the index of every Image Batch node whose "reset_index_at_batch_start" is on
  // (Prompt Batch's hook, with its own marker so the two wrappers chain instead of skipping each other).
  async setup() {
    const orig = app.queuePrompt;
    if (typeof orig !== "function" || orig._itlImageBatchWrapped) return;
    const wrapped = async function (...args) {
      try {
        for (const node of app.graph?._nodes || []) {
          if (node?.comfyClass !== NODE_ID && node?.type !== NODE_ID) continue;
          const resetW = findWidget(node, "reset_index_at_batch_start");
          if (!resetW || resetW.value !== false) setIndex(node, 0);
        }
      } catch (e) {
        console.error("[ITL ImageBatch] batch-start index reset failed:", e);
      }
      return orig.apply(this, args);
    };
    wrapped._itlImageBatchWrapped = true;
    app.queuePrompt = wrapped;
  },

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData?.name !== NODE_ID) return;
    ensureStyles();

    chainCallback(nodeType.prototype, "onNodeCreated", function () {
      const node = this;
      const jsonW = findWidget(node, "rows_json");
      hideWidget(jsonW);
      node._ibRows = [];
      let dragIndex = -1;
      let rowEls = [];
      let markedIndex = null;

      const idxW = findWidget(node, "index");
      if (idxW) {
        idxW.afterQueued = () => setIndex(node, (parseInt(idxW.value, 10) || 0) + 1);
        idxW.serializeValue = () => { const v = parseInt(idxW.value, 10); return Number.isFinite(v) && v >= 0 ? v : 0; };
      }

      // ── Rows editor (DOM widget). editorEl is the widget root (ComfyUI pins its height each frame); the head and
      // the scrolling list live in contentEl, whose natural height is measured so the node grows and shrinks. ──
      const editorEl = document.createElement("div");
      editorEl.className = "itl-ib";
      const contentEl = document.createElement("div");
      contentEl.className = "itl-ib-content";
      editorEl.append(contentEl);
      const rowsWidget = node.addDOMWidget("image_batch_rows", "rows", editorEl, { serialize: false });

      function syncJson() {
        if (jsonW) jsonW.value = C.serializeRows(node._ibRows);
      }

      function fitToContent() {
        const h = Math.max(contentEl.scrollHeight, 8);
        rowsWidget.computeSize = () => [MIN_WIDTH, h + 8];
        const want = node.computeSize?.();
        if (want) node.setSize([Math.max(node.size[0], MIN_WIDTH), want[1]]);
        node.setDirtyCanvas?.(true, true);
      }
      const syncSize = () => requestAnimationFrame(fitToContent);

      const growAll = () => contentEl.querySelectorAll("textarea").forEach(growBox);

      // Re-fit when the content's natural height changes (rows attached late on a fresh load, boxes growing), and
      // re-grow the boxes when the width changes (a wider node wraps the text onto fewer lines).
      let lastFitH = 0, lastW = 0;
      const ro = new ResizeObserver(() => {
        const w = contentEl.clientWidth;
        if (w && w !== lastW) { lastW = w; growAll(); node._ibUpdateFoot?.(); }
        const h = contentEl.scrollHeight;
        if (h && h !== lastFitH) { lastFitH = h; fitToContent(); }
      });
      ro.observe(contentEl);
      chainCallback(node, "onRemoved", () => ro.disconnect());

      // Status line (read-only DOM widget).
      const statusEl = document.createElement("div");
      statusEl.style.cssText = "width:100%;box-sizing:border-box;padding:3px 6px;text-align:center;line-height:1.4;font:12px sans-serif;";
      const setStatus = (text, color) => { statusEl.textContent = text; statusEl.style.color = color; node.setDirtyCanvas?.(true, true); };
      node._ibSetStatus = setStatus;

      const missingRows = () => node._ibRows.map((r, i) => (r._missing ? i + 1 : 0)).filter(Boolean);

      // Mark the row the next run uses (amber) and scroll it into view inside the list (never the page).
      function markCurrent() {
        const n = rowEls.length;
        const raw = parseInt(idxW?.value, 10);
        const i = n ? Math.min(Math.max(Number.isFinite(raw) ? raw : 0, 0), n - 1) : -1;
        markedIndex = idxW?.value;
        rowEls.forEach((el, k) => el.classList.toggle("ib-current", k === i));
        const el = rowEls[i], list = el?.parentElement;
        if (!el || !list || !list.clientHeight) return;
        if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 2;
        else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
          list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 2;
        }
      }
      node._ibMarkCurrent = markCurrent;
      if (idxW) chainCallback(idxW, "callback", () => markCurrent());

      function render() {
        contentEl.replaceChildren();
        rowEls = [];
        const n = node._ibRows.length;

        const head = document.createElement("div");
        head.className = "ib-head";
        head.innerHTML = `<span>Images and prompts${n ? ` · ${n} row${n === 1 ? "" : "s"}` : ""}</span>`
          + `<span><span class="img">image</span> / <span class="pos">positive</span> / <span class="neg">negative</span></span>`;
        contentEl.appendChild(head);

        if (!n) {
          const empty = document.createElement("div");
          empty.className = "ib-empty";
          empty.textContent = "No pictures - press ➕ Add Images or 📁 Add Folder, or drop pictures here.";
          contentEl.appendChild(empty);
          return;
        }

        const list = document.createElement("div");
        list.className = "ib-list";
        // Keep a wheel over the list for the list while it can still scroll; at its ends the canvas zooms as usual.
        list.addEventListener("wheel", (e) => {
          const up = e.deltaY < 0;
          const canScroll = up ? list.scrollTop > 0 : list.scrollTop + list.clientHeight < list.scrollHeight - 1;
          if (canScroll) e.stopPropagation();
        }, { passive: true });

        node._ibRows.forEach((row, k) => {
          const el = document.createElement("div");
          el.className = "ib-row" + (row._missing ? " ib-missing" : "");

          const grip = document.createElement("span");
          grip.className = "ib-grip";
          grip.textContent = "⠿";
          grip.title = "Drag to reorder";
          grip.addEventListener("mousedown", () => { el.draggable = true; });
          el.addEventListener("mouseup", () => { el.draggable = false; });
          el.addEventListener("dragstart", (e) => { dragIndex = k; e.dataTransfer.effectAllowed = "move"; el.classList.add("ib-drag"); });
          el.addEventListener("dragend", () => { el.draggable = false; dragIndex = -1; el.classList.remove("ib-drag"); list.querySelectorAll(".ib-over").forEach((x) => x.classList.remove("ib-over")); });
          el.addEventListener("dragover", (e) => { if (dragIndex < 0) return; e.preventDefault(); if (dragIndex !== k) el.classList.add("ib-over"); });
          el.addEventListener("dragleave", () => el.classList.remove("ib-over"));
          el.addEventListener("drop", (e) => {
            if (dragIndex < 0) return;                // files dropped from outside: the editor's drop handler adds them
            e.preventDefault(); e.stopPropagation();
            el.classList.remove("ib-over");
            if (dragIndex !== k) {
              const [moved] = node._ibRows.splice(dragIndex, 1);
              node._ibRows.splice(k, 0, moved);
              render(); syncJson();
            }
          });

          const num = document.createElement("span");
          num.className = "ib-num";
          num.textContent = String(k + 1);

          const pic = document.createElement("div");
          pic.className = "ib-pic";
          const img = document.createElement("img");
          img.decoding = "async";
          img.alt = C.rowLabel(row);
          img.addEventListener("load", () => {
            pic.title = `${C.rowLabel(row)} · ${img.naturalWidth}×${img.naturalHeight}`;
          });
          img.addEventListener("error", () => {
            row._missing = true;
            el.classList.add("ib-missing");
            pic.title = `${C.rowLabel(row)} is gone from ComfyUI's input folder - add it again or remove the row.`;
          });
          img.src = viewUrl(row);
          const gone = document.createElement("div");
          gone.className = "ib-gone";
          gone.textContent = "picture missing";
          const cap = document.createElement("div");
          cap.className = "ib-cap";
          cap.textContent = C.rowLabel(row);
          const now = document.createElement("span");
          now.className = "ib-now";
          now.textContent = " · now";
          cap.appendChild(now);
          pic.append(img, gone, cap);

          const fields = document.createElement("div");
          fields.className = "ib-fields";
          for (const key of ["positive", "negative"]) {
            const f = document.createElement("div");
            f.className = "ib-field " + (key === "positive" ? "pos" : "neg");
            const lbl = document.createElement("span");
            lbl.className = "ib-lbl";
            lbl.textContent = key;
            const ta = document.createElement("textarea");
            ta.value = row[key] || "";
            ta.placeholder = key === "positive" ? "prompt…" : "(optional)";
            ta.addEventListener("input", () => { row[key] = ta.value; syncJson(); growBox(ta); });
            ta.addEventListener("pointerdown", (e) => e.stopPropagation());
            f.append(lbl, ta);
            fields.appendChild(f);
          }

          const trash = document.createElement("span");
          trash.className = "ib-trash";
          trash.textContent = "🗑";
          trash.title = "Remove this row";
          trash.addEventListener("click", () => { node._ibRows.splice(k, 1); render(); syncJson(); syncSize(); });

          el.append(grip, num, pic, fields, trash);
          list.appendChild(el);
          rowEls.push(el);
        });
        contentEl.appendChild(list);

        // Under a list that scrolls: how many rows are out of sight, so a cut-off row never looks like the end.
        const foot = document.createElement("div");
        foot.className = "ib-foot";
        const updateFoot = () => {
          const overflow = list.scrollHeight > list.clientHeight + 1;
          foot.style.display = overflow ? "" : "none";
          if (!overflow) return;
          const top = list.scrollTop, bottom = top + list.clientHeight;
          // A row counts as seen when at least half of it is in view.
          const seen = rowEls.filter((el) => Math.min(el.offsetTop + el.offsetHeight, bottom) - Math.max(el.offsetTop, top) >= el.offsetHeight / 2);
          if (!seen.length) { foot.textContent = `${rowEls.length} rows - the list scrolls`; return; }
          const first = rowEls.indexOf(seen[0]) + 1, last = rowEls.indexOf(seen[seen.length - 1]) + 1;
          foot.textContent = `rows ${first} to ${last} of ${rowEls.length} - the list scrolls`;
        };
        list.addEventListener("scroll", updateFoot, { passive: true });
        contentEl.appendChild(foot);
        node._ibUpdateFoot = updateFoot;
        requestAnimationFrame(() => { growAll(); markCurrent(); updateFoot(); });
      }
      node._ibRender = render;

      // Rebuild the rows from the hidden JSON (on create, and after a workflow loads). A malformed value is left
      // alone so it can be seen and fixed, and the status says what is wrong.
      node._ibRebuild = () => {
        const res = C.parseRows(jsonW?.value);
        node._ibRows = res.ok ? res.rows : [];
        if (!res.ok) setStatus("❌ " + res.error, "#e0555a");
        render(); syncSize();
      };

      // ── Adding pictures (Add Images, Add Folder, drop). Uploads run one after the other; a picture that is
      // already in the list (ComfyUI hands back the same file) is not added twice. ──
      const isPicture = (f) => f.type.startsWith("image/") || (f.type === "" && C.isPictureName(f.name));
      async function addFiles(files, how) {
        const pics = [...files].filter(isPicture).sort((a, b) => C.naturalCompare(a.name, b.name));
        const ignored = files.length - pics.length;
        if (!pics.length) { setStatus(`⚠ No pictures found${how === "folder" ? " directly in that folder" : ""} (.png, .jpg, .jpeg, .webp).`, "#e0a03c"); return; }
        let added = 0, twice = 0, failed = null;
        for (let i = 0; i < pics.length; i++) {
          setStatus(`Uploading ${i + 1} of ${pics.length}…`, "#8a8a8a");
          let row;
          try { row = await uploadPicture(pics[i]); } catch (e) { failed = e.message; break; }
          if (node._ibRows.some((r) => r.name === row.name && (r.subfolder || "") === (row.subfolder || ""))) { twice++; continue; }
          node._ibRows.push(row);
          added++;
        }
        syncJson(); render(); syncSize();
        const n = node._ibRows.length;
        const parts = [`Added ${added} picture${added === 1 ? "" : "s"} - ${n} row${n === 1 ? "" : "s"} in all`];
        if (twice) parts.push(`${twice} already in the list`);
        if (ignored) parts.push(`${ignored} other file${ignored === 1 ? "" : "s"} left out`);
        if (failed) setStatus(`❌ ${failed} - ${parts.join("; ")}.`, "#e0555a");
        else setStatus(`${twice || ignored ? "⚠" : "✅"} ${parts.join("; ")}.`, twice || ignored ? "#e0a03c" : "#46b4e6");
      }
      node._ibAddFiles = addFiles;

      function pick(folder) {
        const picker = document.createElement("input");
        picker.type = "file";
        picker.multiple = true;
        if (folder) picker.webkitdirectory = true;
        else picker.accept = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";
        picker.onchange = () => {
          if (!picker.files?.length) return;
          addFiles(folder ? C.folderPictures(picker.files) : picker.files, folder ? "folder" : "images");
        };
        picker.click();
      }

      // Files dropped on the rows editor; stopPropagation beats ComfyUI's global drop handler, which would try to
      // open them as a workflow. Drops elsewhere on the node arrive through onDragDrop below.
      const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
      for (const ev of ["dragenter", "dragover"]) {
        editorEl.addEventListener(ev, (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); editorEl.classList.add("ib-over"); });
      }
      editorEl.addEventListener("dragleave", () => editorEl.classList.remove("ib-over"));
      editorEl.addEventListener("drop", (e) => {
        editorEl.classList.remove("ib-over");
        if (!e.dataTransfer?.files?.length) return;
        e.preventDefault(); e.stopPropagation();
        addFiles(e.dataTransfer.files, "drop");
      });
      node.onDragOver = (e) => hasFiles(e);
      node.onDragDrop = (e) => {
        if (!e.dataTransfer?.files?.length) return false;
        addFiles(e.dataTransfer.files, "drop");
        return true;
      };

      // ── Buttons (native, as in Prompt Batch). Created in display order; Read is then hoisted above index. ──
      const readBtn = node.addWidget("button", "📥 Read from JSON", null, () => {
        const res = readConnectedJson(node);
        if (!res.ok) { setStatus("❌ " + res.error, "#e0555a"); return; }
        const applied = C.applyPrompts(node._ibRows, res.raw);
        if (!applied.ok) { setStatus("❌ " + applied.error, "#e0555a"); return; }
        node._ibRows = applied.rows;
        render(); syncJson(); syncSize();
        const r = applied.report;
        const warn = r.unmatched.length || r.extra_prompts;
        setStatus((warn ? "⚠ " : "✅ ") + C.describeReport(r), warn ? "#e0a03c" : "#46b4e6");
      });
      readBtn.serialize = false;

      const addBtn = node.addWidget("button", "➕ Add Images", null, () => pick(false));
      addBtn.serialize = false;
      const folderBtn = node.addWidget("button", "📁 Add Folder", null, () => pick(true));
      folderBtn.serialize = false;

      // Two-step confirm instead of a blocking confirm() (see prompt_batch.js for why).
      const CLEAR_LABEL = "🗑 Clear All";
      let clearArmTimer = null;
      const disarmClear = () => {
        if (clearArmTimer != null) { clearTimeout(clearArmTimer); clearArmTimer = null; }
        clearBtn.label = CLEAR_LABEL;
        node.setDirtyCanvas?.(true, true);
      };
      const clearBtn = node.addWidget("button", CLEAR_LABEL, null, (v, canvas, n, pos, event) => {
        if (event && typeof event.button === "number" && event.button !== 0) return;
        if (!node._ibRows.length) { setStatus("Nothing to clear.", "#8a8a8a"); return; }
        if (clearArmTimer == null) {
          clearBtn.label = "⚠ Sure? Click again";
          clearArmTimer = setTimeout(disarmClear, 4000);
          setStatus(`Removes all ${node._ibRows.length} row${node._ibRows.length === 1 ? "" : "s"} - click again within 4s to confirm.`, "#e0a03c");
          node.setDirtyCanvas?.(true, true);
          return;
        }
        disarmClear();
        node._ibRows = [];
        render(); syncJson(); syncSize();
        setStatus('Cleared. Press "Add Images" or "Add Folder" to start again.', "#8a8a8a");
      });
      clearBtn.serialize = false;

      // Ask ComfyUI whether each row's file is still there. The thumbnails alone can't tell: the browser keeps a
      // picture it has shown in memory even after the file is deleted from input/.
      async function probeMissing() {
        const api = window.comfyAPI?.api?.api;
        await Promise.all(node._ibRows.map(async (row, k) => {
          try {
            const url = viewUrl(row);
            const opts = { method: "HEAD", cache: "no-store" };
            const res = api?.fetchApi ? await api.fetchApi(url, opts) : await fetch(url, opts);
            row._missing = res.status === 404;
          } catch { /* network trouble: leave the row as it is */ }
          rowEls[k]?.classList.toggle("ib-missing", !!row._missing);
        }));
      }

      const checkBtn = node.addWidget("button", "🔍 Check for images", null, async () => {
        if (!node._ibRows.length) { setStatus("❌ " + C.checkSummary([]).text, "#e0555a"); return; }
        setStatus("Checking the pictures…", "#8a8a8a");
        await probeMissing();
        const sum = C.checkSummary(node._ibRows, missingRows());
        setIndex(node, 0);
        setStatus(`${sum.ok ? "✅" : "⚠"} ${sum.text} (index reset to 0)`, sum.ok ? "#46b4e6" : "#e0a03c");
      });
      checkBtn.serialize = false;

      node.addDOMWidget("image_batch_status", "info", statusEl, { serialize: false });
      setStatus('Add pictures, fill their prompts - then press "Check for images".', "#8a8a8a");

      // Final order: [rows_json(hidden), read, index, reset, rows, add images, add folder, clear, check, status].
      const move = (w, beforeName) => {
        const arr = node.widgets, cur = arr.indexOf(w);
        if (cur > -1) arr.splice(cur, 1);
        const at = arr.findIndex((x) => x.name === beforeName);
        arr.splice(at > -1 ? at : arr.length, 0, w);
      };
      move(readBtn, "index");
      move(rowsWidget, "➕ Add Images");

      node._ibRebuild();

      // A new node starts wide enough for the prompt boxes; a loaded or pasted one keeps its saved size.
      requestAnimationFrame(() => {
        if (!node._ibConfigured && node.size[0] < DEFAULT_WIDTH) node.setSize([DEFAULT_WIDTH, node.size[1]]);
        fitToContent();
      });

      // Catch every way the index can change (typed in, restored, set by another script) for the amber mark.
      chainCallback(node, "onDrawForeground", () => { if (idxW && idxW.value !== markedIndex) markCurrent(); });
    });

    // Mirror the small scalars by name into node properties (Prompt Batch's fix for the positional restore that
    // shifts values after serialize=false buttons). rows_json is widget #0 and stays positional.
    const MIRRORED = ["index", "reset_index_at_batch_start"];
    chainCallback(nodeType.prototype, "onSerialize", function (o) {
      const mirror = {};
      for (const name of MIRRORED) {
        const w = findWidget(this, name);
        if (w) mirror[name] = w.value;
      }
      o.properties = o.properties || {};
      o.properties.itl_ib = mirror;
    });

    chainCallback(nodeType.prototype, "onConfigure", function (info) {
      const node = this;
      node._ibConfigured = true;
      const mirror = info?.properties?.itl_ib;
      if (mirror && typeof mirror === "object") {
        for (const name of MIRRORED) {
          const w = findWidget(node, name);
          if (w && mirror[name] !== undefined) w.value = mirror[name];
        }
      }
      requestAnimationFrame(() => node._ibRebuild?.());
    });
  },
});
