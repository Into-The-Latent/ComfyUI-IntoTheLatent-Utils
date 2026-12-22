/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The editor of the ITL Card Layout node: the card size and the list of fields on the left, the card with a box over
 * every field on the right, and the settings of the chosen field under it. The card under the boxes is a draft drawn
 * by the browser (web/js/card_draw.js); the finished card is made by the ITL Card Composer. The bar on top keeps layouts
 * as files (fileBar in web/js/card_ui.js), in itl/cards/layouts/ of ComfyUI's user folder.
 *
 * The layout lives as JSON text in the hidden widget `layout_json`, which is what Python reads and what a workflow
 * saves. On the page, for the other card nodes:
 *   node._cardLayout                   the layout as an object, or null while the text in the widget cannot be read
 *   node._cardLayoutChanged(reason)    call it after a change of that object: writes the widget, keeps a step for undo
 *                                      and draws. The reasons are "typing" (the step is kept after a rest, and the
 *                                      settings are left alone), "setting" (the settings are left alone), and none
 *   node._cardSample                   { cards, index }: the cards the draft can show. A column that a card does not
 *                                      have shows its own name
 */
import { addMiddleClickPan, addWheelPassthrough, chainCallback, hideWidgetForGood } from "./utility.js";
import { supportBar } from "./card_support.js";
import * as C from "./card_core.js";
import { assetUrl, claimKey, el, fileBar, injectStyle, isAsking, loadFonts, statusLine } from "./card_ui.js";
import { drawCard, samplePictures } from "./card_draw.js";
const { app } = window.comfyAPI.app;

const NODE_ID = "ITLCardLayout";
const LAYOUTS_DIR = "itl/cards/layouts";
const DEFAULT_WIDTH = 700, MIN_WIDTH = 620;
const CARD_ROOM = [364, 430];           // the largest card, in a node of the default width; it grows with the node
const SNAP_MM = 0.5;
const NUDGE_MM = 0.5, BIG_NUDGE_MM = 5;
const STATES = 51;                      // undo keeps 50 steps back: the layout as it is now is one of the states
const TYPING_REST = 800;                // ms without a key until typed text counts as a step
const MOST_TYPED = 2;                   // the largest width and height that can be typed, as parts of the card
const COPY_STEP = 0.03;                 // how far beside the field its copy lands, as a part of the card

const KIND_LOOK = {
  text: ["Text", "#9ac7f0"], textblock: ["Text block", "#d0a0f0"], picture: ["Picture", "#8fd18f"], icons: ["Icons", "#f0c674"],
  statbar: ["Stat bar", "#f0a07a"], list: ["List", "#7ad0c8"], shape: ["Shape", "#c0c0c0"],
};
const FIT_WORDS = { cover: "cover: cut to fill the box", fill: "fill: stretched, for a frame" };

const FONT = `-apple-system,"Segoe UI",Roboto,sans-serif`;
injectStyle("itl-card-layout-style", `
  .itl-card-layout{width:100%;box-sizing:border-box;font:12px/1.4 ${FONT};color:#ddd;outline:none}
  .itl-card-layout-in{display:flex;flex-direction:column;gap:6px;padding-bottom:6px}
  .itl-card-layout-cols{display:grid;grid-template-columns:226px minmax(0,1fr);gap:12px}
  .itl-card-layout input:not([type=checkbox]),.itl-card-layout select{box-sizing:border-box;width:100%;min-width:0;height:26px;
    background:#1e1e1e;color:#e6e6e6;border:1px solid #4b4b4b;border-radius:5px;font:12.5px ${FONT};padding:3px 6px}
  .itl-card-layout input:focus,.itl-card-layout select:focus{outline:none;border-color:#e0a030}
  .itl-card-layout input.bad{border-color:#ff6060;background:#3a2020}
  .itl-card-layout input[type=color]{padding:2px}
  .itl-card-layout-lbl{font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:#9a9;margin:0 0 3px}
  .itl-card-layout-lbl span{text-transform:none;letter-spacing:0;color:#777;margin-left:4px}
  .itl-card-layout-row{display:flex;gap:6px;align-items:center}
  .itl-card-layout-row select{flex:1}
  .itl-card-layout .itl-card-btn.on{border-color:#e0a030;color:#e0a030}
  .itl-card-layout-list{display:flex;flex-direction:column;gap:3px;max-height:396px;overflow:auto;margin-bottom:8px;overscroll-behavior:contain}
  .itl-card-layout-list>div{flex:none;padding:4px 6px;border-radius:5px;background:#2b2b2b;border:1px solid #3a3a3a;cursor:pointer;
    display:flex;gap:6px;align-items:center}
  .itl-card-layout-list>div.on{border-color:#e0a030}
  .itl-card-layout-list>div.hid{opacity:.5}
  .itl-card-layout-list>div.over{border-color:#46b4e6}
  .itl-card-layout-list i{font-style:normal;font-size:10px;padding:0 4px;border-radius:3px;color:#111;white-space:nowrap}
  .itl-card-layout-list b{flex:1;min-width:0;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .itl-card-layout-list button{background:none;border:0;color:#999;cursor:pointer;padding:0 2px;font-size:10px}
  .itl-card-layout-list button:hover{color:#fff}
  .itl-card-layout-tools{display:flex;gap:6px 12px;align-items:center;color:#bbb;margin-bottom:8px;flex-wrap:wrap}
  .itl-card-layout-tools label{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
  .itl-card-layout-tools label.off{opacity:.45}
  .itl-card-layout-tools input{margin:0}
  .itl-card-layout-tools .itl-card-btn{padding:1px 6px}
  .itl-card-layout-sample{margin-left:auto;white-space:nowrap}
  .itl-card-layout-card{position:relative;margin:0 auto;overflow:hidden;user-select:none;touch-action:none;outline:1px solid #ffffffaa;background:#1b1b1b}
  .itl-card-layout-card>.itl-card-draft{position:absolute;inset:0;opacity:.6;pointer-events:none}
  .itl-card-layout-card.flat>.itl-card-draft{display:none}
  .itl-card-layout-box{position:absolute;box-sizing:border-box;border:2px dashed #ffffffaa;cursor:move}
  .itl-card-layout-chosen{position:absolute;box-sizing:border-box;border:2px solid #e0a030;background:#e0a03022;pointer-events:none}
  .itl-card-layout-box span{position:absolute;left:2px;top:1px;max-width:calc(100% - 4px);box-sizing:border-box;overflow:hidden;
    text-overflow:ellipsis;font-size:10px;line-height:1.3;color:#111;background:#ffffffcc;padding:0 3px;border-radius:2px;white-space:nowrap}
  .itl-card-layout-handle{position:absolute;width:11px;height:11px;box-sizing:border-box;background:#fff;border:1px solid #000;cursor:nwse-resize}
  .itl-card-layout-warn{margin-top:6px;min-height:16px;color:#e0a030;font-size:11.5px;text-align:center}
  .itl-card-layout-set{display:grid;grid-template-columns:84px minmax(0,1fr);gap:5px 8px;align-items:center;margin-top:8px}
  .itl-card-layout-set>.wide{grid-column:1/3}
  .itl-card-layout-four{display:flex;gap:5px}
  .itl-card-layout-four label{display:flex;align-items:center;gap:3px;color:#999;flex:1;min-width:0}
  .itl-card-layout-four .itl-card-btn{flex:1}
`);

// ---------- what the pack ships: read once ----------
const once = (read) => { let kept = null; return () => (kept ??= read().catch((e) => { kept = null; throw e; })); };
async function shippedFiles(folder, names) {
  return Promise.all(names.map(async (name) => {
    const answer = await fetch(assetUrl(`${folder}/${name}.json`));
    if (!answer.ok) throw new Error(`${name}.json of the pack could not be read (${answer.status}).`);
    return { name, text: await answer.text() };
  }));
}
const starters = once(() => shippedFiles("layouts", C.STARTERS));
const starterDecks = once(async () => (await shippedFiles("decks", C.STARTER_DECKS)).map((d) => C.readDeck(d.text).deck));

// The sample cards of a layout: those of the starter it came from. A starter's name stays in the file, so this also
// finds them for a copy that was saved, exported or loaded with a workflow. Any other layout gets one empty card.
async function sampleCards(layout) {
  try {
    const starter = (await starters()).find((s) => layout.name && C.readLayout(s.text).layout.name === layout.name);
    const deck = starter && (await starterDecks()).find((d) => d.layout === starter.name);
    if (deck?.cards.length) return deck.cards;
  } catch (e) { console.warn("[ITL Card Layout]", e); }
  return [{}];
}

// A card for the draft: where it does not have a column of the layout, the column's own name is the text.
const filledCard = (layout, card) => ({ ...Object.fromEntries(C.layoutColumns(layout).map((c) => [c, c])), ...card });

const emptyLayout = () => C.readLayout({
  format: "itl-card-layout", version: 1, name: "Untitled", size: { name: "Poker", width_mm: 63.5, height_mm: 88.9 },
  background: "#f4efe4", fonts: C.PACK_FONTS, fields: [],
}).layout;

const fieldName = (f) => f.name || f.label || f.takes || KIND_LOOK[f.kind][0];
const hex = ([r, g, b]) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
const isTextField = (e) => e instanceof HTMLElement
  && ((e.tagName === "INPUT" && e.type !== "checkbox") || e.tagName === "TEXTAREA" || e.isContentEditable);
const number = (text) => (/^\s*-?(\d+([.,]\d*)?|[.,]\d+)\s*$/.test(text) ? Number(text.replace(",", ".")) : null);

// ---------- a layout file in the lists of the file bar ----------
function describeLayout(text) {
  const read = C.readLayout(text);
  if (!read.ok) throw new Error(read.error);
  const count = read.layout.fields.length;
  return `${C.sizeLabel(read.layout)} \u00b7 ${count} field${count === 1 ? "" : "s"}`;
}

async function previewLayout(text, element) {
  const { ok, layout } = C.readLayout(text);
  if (!ok) return;
  const [cards] = await Promise.all([sampleCards(layout), loadFonts(layout)]);
  const card = el("div"), { width_mm, height_mm } = layout.size;
  element.append(card);
  drawCard(card, layout, filledCard(layout, cards[0]), Math.min(40, 52 * width_mm / height_mm), samplePictures);
}

// ---------- the editor of one node ----------
class LayoutEditor {
  constructor(node, widget) {
    Object.assign(this, { node, widget, chosen: -1, snap: true, flat: false, loads: 0, typing: 0 });
    node._cardLayout = null;
    node._cardSample = { cards: [{}], index: 0 };
    node._cardLayoutChanged = (reason) => this.changed(reason);
    this.root = el("div", "itl-card-layout");
    this.root.tabIndex = -1;
    this.inner = el("div", "itl-card-layout-in");
    this.root.append(this.inner);
    this.bar = supportBar(node);
    this.inner.append(this.bar.el);
    this.status = statusLine(this.inner);
    this.files = fileBar({
      label: "layout", dir: LAYOUTS_DIR, starters, starterNames: C.STARTERS,
      current: () => widget.value,
      open: (text) => { widget.value = text; this.rebuild(); },
      blank: () => C.writeLayout(emptyLayout()),
      describe: describeLayout, preview: previewLayout,
      importers: [{ label: "A layout file (.json)", hint: "", accept: ".json",
        read: (text) => { const read = C.readLayout(text); return read.ok ? { ok: true, text } : read; } }],
      exporters: [{ label: "Layout as JSON", hint: "", fileName: () => `${this.files.name()}.json`, text: () => widget.value }],
      remember: (state) => { node.properties.cardFile = state; },
      recall: () => node.properties.cardFile,
      say: this.status.say,
    });
    this.bar.left.append(this.files.el);
    this.build();
    const onKey = (e) => this.key(e);
    window.addEventListener("keydown", onKey, true);
    chainCallback(node, "onRemoved", () => { window.removeEventListener("keydown", onKey, true); clearTimeout(this.typing); });
  }

  get layout() { return this.node._cardLayout; }

  // ----- the parts that stay -----
  build() {
    const left = el("div"), right = el("div"), cols = el("div", "itl-card-layout-cols");
    const label = (text, hint) => { const l = el("div", "itl-card-layout-lbl", text); if (hint) l.append(el("span", "", hint)); return l; };

    this.size = el("select");
    this.size.addEventListener("change", () => this.edit(() => { this.node._cardLayout = C.setStandardSize(this.layout, this.size.value); }));
    this.turn = this.button("\u21c4", "Turn the card: portrait or landscape", () => this.edit(() => { this.node._cardLayout = C.turnCard(this.layout); }));
    const sizeRow = el("div", "itl-card-layout-row");
    sizeRow.append(this.size, this.turn);
    this.pixels = el("div", "itl-card-hint");
    this.pixels.style.margin = "4px 0 12px";

    this.list = el("div", "itl-card-layout-list");
    this.list.addEventListener("wheel", (e) => {            // the list scrolls first; at its ends the canvas zooms
      const { scrollTop, clientHeight, scrollHeight } = this.list;
      if (e.deltaY < 0 ? scrollTop > 0 : scrollTop + clientHeight < scrollHeight - 1) e.stopPropagation();
    }, { passive: true });
    const kinds = el("select");
    for (const [kind, [words]] of Object.entries(KIND_LOOK)) kinds.append(new Option(words, kind));
    const addRow = el("div", "itl-card-layout-row");
    addRow.append(kinds, this.button("+ Add", "Put a new field into the middle of the card", () => this.addField(kinds.value)));
    left.append(label("Card size"), sizeRow, this.pixels, label("Fields", "the top one is in front"), this.list, addRow);

    this.tools = el("div", "itl-card-layout-tools");
    const check = (text, on, run, title) => {
      const l = el("label", "", "", title), box = el("input");
      box.type = "checkbox";
      box.checked = on;
      box.addEventListener("change", () => run(box.checked));
      l.append(box, text);
      this.tools.append(l);
      return l;
    };
    const guides = check("Guides", false, () => {}, "Bleed and safe edge: they come with the next step of the Card Maker");
    guides.classList.add("off");
    guides.firstElementChild.disabled = true;
    check(`Snap ${SNAP_MM} mm`, true, (on) => { this.snap = on; }, "Dragged boxes land on whole steps of half a millimetre");
    check("Flat sketch", false, (on) => { this.flat = on; this.drawCard(); }, "The boxes as flat colours with their names, without the card");
    this.undo = this.button("\u21b6", "Undo (Ctrl+Z)", () => this.travel("undo"));
    this.redo = this.button("\u21b7", "Redo (Ctrl+Y)", () => this.travel("redo"));
    const steps = el("span", "itl-card-layout-row");
    steps.append(this.undo, this.redo);
    this.tools.append(steps);
    const sample = el("span", "itl-card-layout-sample", "Sample card ");
    this.sampleNo = el("b");
    const step = (by) => {
      const s = this.node._cardSample;
      s.index = (s.index + by + s.cards.length) % s.cards.length;
      this.drawCard();
    };
    sample.append(this.button("\u25c0", "The card before", () => step(-1)), " ", this.sampleNo, " ", this.button("\u25b6", "The next card", () => step(1)));
    this.tools.append(sample);

    this.card = el("div", "itl-card-layout-card");
    this.draft = el("div");
    this.boxes = el("div");
    this.card.append(this.draft, this.boxes);
    this.card.addEventListener("pointerdown", (e) => this.grab(e));
    this.warnings = el("div", "itl-card-layout-warn");
    this.settings = el("div", "itl-card-layout-set");
    right.append(this.tools, this.card, this.warnings, this.settings);
    cols.append(left, right);
    this.right = right;
    this.inner.append(cols);
  }

  button(text, title, run) {
    const b = el("button", "itl-card-btn", text, title);
    b.addEventListener("click", run);
    return b;
  }

  // ----- the layout -----
  /** Read the layout from the hidden widget: for a new node, after a workflow has loaded, and for an opened file. */
  rebuild() {
    const read = C.readLayout(this.widget.value);
    this.node._cardLayout = read.ok ? read.layout : null;   // a text that cannot be read is left as it is
    this.status.say(read.ok ? "" : read.error, read.ok ? "" : "error");
    this.chosen = read.ok ? read.layout.fields.length - 1 : -1;
    this.node._cardSample = { cards: [{}], index: 0 };
    clearTimeout(this.typing);
    this.typing = 0;
    this.history = C.makeHistory(STATES);
    this.keepStep();
    this.draw();
    const load = ++this.loads, layout = this.shown();
    Promise.all([sampleCards(layout), loadFonts(layout)]).then(([cards]) => {
      if (load !== this.loads) return;
      this.node._cardSample = { cards, index: 0 };
      this.drawCard();
    });
  }

  shown() { return this.layout ?? emptyLayout(); }

  changed(reason = "") {
    if (reason !== "typing") this.endTyping();              // what was typed before is a step of its own
    this.write(C.writeLayout(this.layout));
    if (reason === "typing") {
      clearTimeout(this.typing);
      this.typing = setTimeout(() => this.endTyping(), TYPING_REST);
      this.showSteps();
    } else this.keepStep();
    if (reason) { this.drawCard(); this.drawList(); } else this.draw();
  }

  // ----- undo and redo: the texts of the widget -----
  keepStep() {
    this.history.push(this.widget.value);
    this.showSteps();
  }

  endTyping() {
    if (!this.typing) return;
    clearTimeout(this.typing);
    this.typing = 0;
    this.keepStep();
  }

  showSteps() {
    this.undo.disabled = !this.history.canUndo() && !this.typing;
    this.redo.disabled = !this.history.canRedo();
  }

  travel(way) {
    this.endTyping();
    const text = this.history[way]();
    if (text === null) return;
    const inside = this.root.contains(document.activeElement);
    this.write(text);
    this.node._cardLayout = C.readLayout(text).layout;
    this.chosen = Math.min(Math.max(this.chosen, 0), this.layout.fields.length - 1);
    this.status.say("");
    this.showSteps();
    this.draw();
    if (inside) this.root.focus({ preventScroll: true });   // the input that had it is gone; the keys stay with the node
  }

  // ----- keys -----
  isUnderPointer() {
    if (this.root.matches(":hover") || this.root.closest("[data-node-id]")?.matches(":hover")) return true;
    const { canvas } = app;                                 // the node's title and edges are drawn on the canvas
    return Boolean(canvas?.canvas?.matches(":hover")) && canvas.node_over === this.node;
  }

  key(e) {
    const at = document.activeElement, inside = this.root.contains(at);
    if (isTextField(at) && !inside) return;
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, name = e.key.toLowerCase();
    if (ctrl && (name === "z" || name === "y")) {
      if (!inside && !this.isUnderPointer()) return;
      claimKey(e);
      if (isAsking()) return;                               // what the question is about must not change behind it
      this.travel(name === "y" || e.shiftKey ? "redo" : "undo");
      return;
    }
    if (isTextField(at) || !this.card.matches(":hover")) return;
    const way = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[name];
    const isRemove = (name === "delete" || name === "backspace") && !ctrl, isCopy = ctrl && name === "d";
    if (!isRemove && !isCopy && !(way && !ctrl && !e.altKey)) return;
    claimKey(e);                                            // also without a field: Delete must not remove the whole node
    const field = this.layout?.fields[this.chosen];
    if (!field || isAsking()) return;
    if (isRemove) this.removeField();
    else if (isCopy) this.copyField();
    else {
      const by = C.mmToBox(way.concat(0, 0).map((v) => v * (e.shiftKey ? BIG_NUDGE_MM : NUDGE_MM)), this.layout);
      field.box = C.moveBox(field.box, by[0], by[1]);
      this.changed(e.repeat ? "typing" : "setting");
      this.showBox(field);
    }
  }

  write(text) {
    this.widget.value = text;
    this.files.refresh();
    this.node.setDirtyCanvas?.(true, true);
  }

  /** Run a change of the layout, unless there is none that can be changed. */
  edit(change, reason) {
    if (!this.layout) {
      this.status.say(`${C.readLayout(this.widget.value).error} Start with New, or open another layout.`, "error");
      this.draw();
      return;
    }
    change(this.layout.fields[this.chosen]);
    this.changed(reason);
  }

  choose(index) {
    if (index === this.chosen) return;
    this.chosen = index;
    this.drawBoxes();
    this.drawList();
    this.drawSettings();
  }

  // Whether there is room for one more field: a layout with too many could not be read again.
  hasRoom() {
    const isFull = this.layout?.fields.length >= C.MOST_FIELDS;
    if (isFull) this.status.say(`A layout can have at most ${C.MOST_FIELDS} fields.`, "warn");
    return !isFull;
  }

  addField(kind) {
    if (!this.hasRoom()) return;
    this.edit(() => {
      const { layout } = this;
      if (!Object.keys(layout.fonts).length) {              // a text cannot be set without one, nor a number of a cost
        layout.fonts = structuredClone(C.PACK_FONTS);
        loadFonts(layout).then(() => this.drawCard());
      }
      layout.fields.push(C.newField(kind, layout));
      this.chosen = layout.fields.length - 1;
    });
  }

  removeField() {
    this.edit((field) => {
      if (!field) return;
      this.layout.fields.splice(this.chosen, 1);
      this.chosen = Math.min(this.chosen, this.layout.fields.length - 1);
    });
  }

  copyField() {
    if (!this.hasRoom()) return;
    this.edit((field) => {
      if (!field) return;
      const copy = structuredClone(field);
      copy.box = C.moveBox(copy.box, COPY_STEP, COPY_STEP);
      this.layout.fields.splice(++this.chosen, 0, copy);
    });
  }

  moveField(from, to) {
    if (from === to || to < 0 || to >= this.layout.fields.length) return;
    this.edit(() => {
      const [field] = this.layout.fields.splice(from, 1);
      this.layout.fields.splice(to, 0, field);
      this.chosen = to;
    });
  }

  // ----- drawing -----
  draw() {
    this.drawSize();
    this.drawCard();
    this.drawList();
    this.drawSettings();
  }

  drawSize() {
    const layout = this.shown(), standard = C.standardSize(layout), [w, h] = C.cardPx(layout);
    this.size.replaceChildren(...C.STANDARD_SIZES.map((s) => new Option(`${s.name} ${s.width_mm} x ${s.height_mm} mm`, s.key)));
    if (!standard) {
      const own = new Option(C.sizeLabel(layout), "own");
      own.disabled = true;
      this.size.append(own);
    }
    this.size.value = standard?.key ?? "own";
    this.turn.classList.toggle("on", layout.size.width_mm > layout.size.height_mm);
    this.pixels.textContent = `${w} x ${h} px at ${layout.size.dpi} dpi`;
  }

  /** The draft, the boxes over it, and what is wrong with the card. */
  drawCard() {
    const layout = this.shown(), { cards, index } = this.node._cardSample, card = cards[index] ?? {};
    const [mw, mh] = [layout.size.width_mm, layout.size.height_mm];
    const grow = Math.max(0.5, (this.right.clientWidth || CARD_ROOM[0] + 60) / (CARD_ROOM[0] + 60));
    const width = Math.round(mw * Math.min(CARD_ROOM[0] / mw, CARD_ROOM[1] / mh) * grow);
    this.card.style.width = width + "px";
    this.card.style.height = width * mh / mw + "px";
    this.card.classList.toggle("flat", this.flat);
    this.sampleNo.textContent = `${Math.min(index, cards.length - 1) + 1} of ${cards.length}`;
    const found = drawCard(this.draft, layout, filledCard(layout, card), width, samplePictures);
    // A column that only shows its own name is no picture, no icon and no number, and may not fit: no mistake of the layout.
    const named = new Set(layout.fields.filter((f) => !C.layoutColumns({ fields: [f] }).some((c) => Object.hasOwn(card, c)))
      .map((f) => f.name || f.label || f.takes || f.kind));
    const wrong = found.filter((w) => !named.has(w.field) || w.kind === "font" || w.message.includes("outside"));
    this.warnings.textContent = wrong.length ? `\u26a0 ${wrong[0].message}${wrong.length > 1 ? ` (and ${wrong.length - 1} more)` : ""}` : "";
    this.warnings.title = wrong.map((w) => w.message).join("\n");
    this.drawBoxes();
  }

  drawBoxes() {
    const { fields } = this.shown(), place = (node, [x, y, w, h]) => {
      Object.assign(node.style, { left: x * 100 + "%", top: y * 100 + "%", width: w * 100 + "%", height: h * 100 + "%" });
      return node;
    };
    const boxes = fields.flatMap((field, i) => {
      if (field.hide) return [];
      const box = place(el("div", "itl-card-layout-box"), field.box);
      box.dataset.i = i;
      if (this.flat) {
        box.style.background = KIND_LOOK[field.kind][1] + "66";
        box.append(el("span", "", fieldName(field)));
      }
      return [box];
    });
    const field = fields[this.chosen];
    if (field && !field.hide) {                             // over all boxes; the handle never outside the card
      const handle = el("div", "itl-card-layout-handle"), [x, y, w, h] = field.box;
      handle.style.left = `clamp(0px, ${(x + w) * 100}% - 7px, 100% - 11px)`;
      handle.style.top = `clamp(0px, ${(y + h) * 100}% - 7px, 100% - 11px)`;
      boxes.push(place(el("div", "itl-card-layout-chosen"), field.box), handle);
    }
    this.boxes.style.cssText = "position:absolute;inset:0";
    this.boxes.replaceChildren(...boxes);
  }

  drawList() {
    const { fields } = this.shown(), scroll = this.list.scrollTop;
    this.list.replaceChildren(...fields.map((field, i) => {
      const row = el("div", (i === this.chosen ? "on" : "") + (field.hide ? " hid" : ""));
      const [words, colour] = KIND_LOOK[field.kind], tag = el("i", "", words);
      tag.style.background = colour;
      const act = (sign, title, run) => {
        const b = el("button", "", sign, title);
        b.addEventListener("click", (e) => { e.stopPropagation(); run(); });
        return b;
      };
      row.append(tag, el("b", "", fieldName(field), fieldName(field)),
        act("\u25b2", "Bring forward", () => this.moveField(i, i + 1)),
        act("\u25bc", "Send back", () => this.moveField(i, i - 1)),
        act(field.hide ? "\u25cb" : "\u25cf", "Show or hide on the card", () => this.edit(() => { if (field.hide) delete field.hide; else field.hide = true; })));
      row.addEventListener("click", () => this.choose(i));
      row.draggable = true;
      row.addEventListener("dragstart", (e) => { this.dragged = i; e.dataTransfer.effectAllowed = "move"; e.stopPropagation(); });
      row.addEventListener("dragend", () => { this.dragged = null; });
      row.addEventListener("dragover", (e) => { if (this.dragged != null) { e.preventDefault(); row.classList.add("over"); } });
      row.addEventListener("dragleave", () => row.classList.remove("over"));
      row.addEventListener("drop", (e) => {
        if (this.dragged == null) return;
        e.preventDefault();
        e.stopPropagation();
        const from = this.dragged;
        this.dragged = null;
        row.classList.remove("over");
        this.moveField(from, i);
      });
      return row;
    }).reverse());
    this.list.scrollTop = scroll;
    const on = this.list.querySelector(".on");
    if (on && this.list.clientHeight) {                     // the chosen line is in sight; the page itself never scrolls
      const top = on.offsetTop - this.list.offsetTop;
      if (top < this.list.scrollTop) this.list.scrollTop = top;
      else if (top + on.offsetHeight > this.list.scrollTop + this.list.clientHeight) {
        this.list.scrollTop = top + on.offsetHeight - this.list.clientHeight;
      }
    }
  }

  // ----- the settings of the chosen field -----
  drawSettings() {
    const layout = this.shown(), field = layout.fields[this.chosen], rows = [];
    const row = (label, ...content) => rows.push(el("span", "", label), ...content);
    if (!field) {
      if (this.layout && !layout.fields.length) {
        rows.push(el("div", "itl-card-hint wide", "An empty card. Add the first field on the left: a picture for the art, a text for the name."));
      }
      this.settings.replaceChildren(...rows);
      return;
    }
    const { kind } = field, is = (...kinds) => kinds.includes(kind);
    // An empty value is a key that is not set.
    const set = (key, value, reason = "typing") => this.edit(() => {
      if (value === "" || value == null) delete field[key]; else field[key] = value;
    }, reason);
    const textInput = (key, title) => {
      const input = el("input", "", null, title);
      input.value = field[key] ?? "";
      input.maxLength = C.MOST_CHARS;
      input.addEventListener("input", () => set(key, input.value));
      return input;
    };
    const select = (key, options, value, read = (v) => v) => {
      const box = el("select");
      for (const [v, words] of options) box.append(new Option(words, v));
      box.value = value;
      box.addEventListener("change", () => set(key, read(box.value), "setting"));
      return box;
    };
    // An input for a number: what is none leaves the field as it was and turns the input red.
    const numberInput = (label, value, isAllowed, use) => {
      const l = el("label", "", label), input = el("input");
      input.inputMode = "decimal";
      input.value = value;
      input.addEventListener("input", () => {
        const v = number(input.value), good = v !== null && isAllowed(v);
        input.classList.toggle("bad", !good);
        if (good) use(v);
      });
      l.append(input);
      return l;
    };
    const four = (...content) => { const box = el("span", "itl-card-layout-four"); box.append(...content); return box; };
    // A colour the picker can show; the part of a colour that makes it see-through is kept.
    const colourInput = (key, standard) => {
      const input = el("input"), old = C.parseColour(field[key] || standard);
      input.type = "color";
      input.value = hex(old);
      const rest = old[3] === 255 ? "" : old[3].toString(16).padStart(2, "0");
      input.addEventListener("input", () => set(key, input.value + rest));
      return input;
    };

    row("Kind", el("b", "", KIND_LOOK[kind][0]));
    row("Name", textInput("name", "Shown in the list and in the report. Empty: the column it takes"));
    if (!is("shape")) row("Takes", textInput("takes", "A column of the deck, or a pattern such as [power] / [guard]"));
    if (is("text", "textblock", "list")) {
      const roles = Object.entries(layout.fonts).map(([role, files]) => [role, `${role} (${(files.regular ?? "").replace(/(\[.*)?\.[^.]*$/, "")})`]);
      const used = field.font ?? "";
      if (!Object.hasOwn(layout.fonts, used)) roles.unshift([used, used || "the layout's own"]);
      row("Font", select("font", roles, used));
    }
    if (is("textblock")) {
      const most = field.max ?? 30, isSize = (v) => v > 0 && v <= C.MOST_TEXT_PX;
      row("Size", four(numberInput("largest", most, isSize, (v) => set("max", v)),
        numberInput("smallest", field.min ?? Math.min(14, most), isSize, (v) => set("min", v))));
    }
    if (is("text", "textblock", "icons")) row("Align", select("align", ["left", "center", "right"].map((a) => [a, a]), field.align || "left"));
    if (is("text", "textblock", "list", "statbar")) {
      row("Colour", field.colorBy ? el("span", "itl-card-hint", `by the column ${field.colorBy.col}, as written in the file`)
        : colourInput("color", is("statbar") ? "#777777" : "#222222"));
    }
    if (is("shape")) {
      if (field.fillBy) row("Fill", el("span", "itl-card-hint", `by the column ${field.fillBy.col}, as written in the file`));
      else if (field.fill?.includes("gradient")) row("Fill", el("span", "itl-card-hint", "a gradient, as written in the file"));
      else {
        const none = this.button("No fill", "Only the border shows", () => this.edit(() => { delete field.fill; }));
        none.style.flex = "0 0 auto";
        none.classList.toggle("on", !field.fill);
        row("Fill", four(colourInput("fill", "#ffffff"), none));
      }
    }
    if (is("statbar")) row("Label", textInput("label", "The word in front of the bar"));
    if (is("picture")) row("Fit", select("fit", Object.entries(FIT_WORDS), field.fit === "fill" ? "fill" : "cover"));
    // A typed place is held on the card, a typed size is taken as it is, up to twice the card.
    const partOf = (mm, i) => C.mmToBox([mm, mm, mm, mm], layout)[i];
    this.boxInputs = C.boxToMm(field.box, layout).map((v, i) => numberInput("XYWH"[i], v,
      (mm) => i < 2 || (partOf(mm, i) > 0 && partOf(mm, i) <= MOST_TYPED), (mm) => this.edit(() => {
        const to = partOf(mm, i), box = [...field.box];
        if (i < 2) field.box = C.moveBox(box, i ? 0 : to - box[0], i ? to - box[1] : 0);
        else { box[i] = to; field.box = box; }
      }, "typing")));
    for (const label of this.boxInputs) {                    // left with a number: show where the card has held it
      label.addEventListener("change", () => { if (!label.querySelector(".bad")) this.showBox(field); });
    }
    row("Box, mm", four(...this.boxInputs));
    const turns = [0, 90, 180, 270], turn = field.rotate ?? 0;
    row("Turn", select("rotate", (turns.includes(turn) ? turns : [...turns, turn]).map((a) => [a, a]), turn, (v) => Number(v) || null));
    const columns = C.layoutColumns(layout);
    row("Show only if", select("showIf", [["", "always"], ...columns.map((c) => [c, c])], field.showIf || ""));
    row("", four(this.button("Duplicate", "A copy of this field beside it", () => this.copyField()),
      this.button("Remove this field", "", () => this.removeField())));
    this.settings.replaceChildren(...rows);
  }

  // ----- dragging a box, or the handle at its corner -----
  grab(e) {
    if (e.button !== 0 || !this.layout) return;
    const resize = e.target.classList.contains("itl-card-layout-handle"), hit = e.target.closest(".itl-card-layout-box");
    if (!resize && !hit) return;
    e.preventDefault();
    e.stopPropagation();
    if (this.root.contains(document.activeElement)) document.activeElement.blur();      // the keys go to the card now
    if (hit) this.choose(Number(hit.dataset.i));
    const field = this.layout.fields[this.chosen], start = [...field.box], area = this.card.getBoundingClientRect();
    const id = e.pointerId;
    this.card.setPointerCapture(id);
    let frame = 0;
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const dx = (ev.clientX - e.clientX) / area.width, dy = (ev.clientY - e.clientY) / area.height;
      if (!dx && !dy) return;
      const box = resize ? [start[0], start[1], Math.min(start[2] + dx, 1 - start[0]), Math.min(start[3] + dy, 1 - start[1])]
        : [start[0] + dx, start[1] + dy, start[2], start[3]];
      const [x, y, w, h] = this.snap ? C.snapBox(box, this.layout, SNAP_MM) : box;
      field.box = resize ? C.holdBox([start[0], start[1], w, h]) : C.moveBox(start, x - start[0], y - start[1]);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { this.drawCard(); this.showBox(field); });
    };
    const end = (ev) => {
      if (ev.pointerId !== id) return;
      cancelAnimationFrame(frame);
      for (const [type, run] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) this.card.removeEventListener(type, run);
      if (field.box.some((v, i) => v !== start[i])) this.changed();
    };
    for (const [type, run] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) this.card.addEventListener(type, run);
  }

  showBox(field) {
    C.boxToMm(field.box, this.layout).forEach((v, i) => {
      const input = this.boxInputs[i].querySelector("input");
      input.value = v;
      input.classList.remove("bad");
    });
  }
}

app.registerExtension({
  name: "ITL.CardLayout",

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData?.name !== NODE_ID) return;

    chainCallback(nodeType.prototype, "onNodeCreated", function () {
      const node = this, widget = node.widgets.find((w) => w.name === "layout_json");
      hideWidgetForGood(node, widget);
      widget.hidden = true;
      const editor = new LayoutEditor(node, widget);
      node._cardLayoutEditor = editor;
      addWheelPassthrough(editor.root);
      addMiddleClickPan(editor.root);
      const dom = node.addDOMWidget("card_layout", "editor", editor.root, { serialize: false });

      // The node is as high as its content; a wider node gets a larger card.
      let height = 0, width = 0;
      const fit = () => {
        const h = Math.max(editor.inner.scrollHeight, 8);
        dom.computeSize = () => [MIN_WIDTH, h + 8];
        const want = node.computeSize?.();
        if (want) node.setSize([Math.max(node.size[0], MIN_WIDTH), want[1]]);
        node.setDirtyCanvas?.(true, true);
      };
      const watch = new ResizeObserver(() => {
        const w = editor.right.clientWidth, h = editor.inner.scrollHeight;
        if (w && w !== width) { width = w; editor.drawCard(); }
        if (h && h !== height) { height = h; fit(); }
      });
      watch.observe(editor.inner);
      chainCallback(node, "onRemoved", () => watch.disconnect());

      node.properties.cardFile ??= { name: C.STARTERS[0], origin: "starter" };      // what layout_json starts with
      editor.rebuild();
      editor.files.reload();
      // Only a new node: a loaded or pasted one keeps its saved size.
      requestAnimationFrame(() => {
        if (!node._cardConfigured && node.size[0] < DEFAULT_WIDTH) node.setSize([DEFAULT_WIDTH, node.size[1]]);
        fit();
      });
    });

    chainCallback(nodeType.prototype, "onConfigure", function () {
      this._cardConfigured = true;
      requestAnimationFrame(() => {
        this._cardLayoutEditor?.rebuild();
        this._cardLayoutEditor?.files.reload();
      });
    });
  },
});
