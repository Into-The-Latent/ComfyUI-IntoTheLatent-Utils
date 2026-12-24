/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The editor of the ITL Card Layout node: the card size and the list of fields on the left, the card with a box over
 * every field on the right, and the settings of the chosen field under it. The card under the boxes is a draft drawn
 * by the browser (web/js/card_draw.js); the finished card is made by the ITL Card Composer. The bar on top keeps layouts
 * as files (fileBar in web/js/card_ui.js), in itl/cards/layouts/ of ComfyUI's user folder; the sizes a person keeps are
 * in itl/cards/sizes.json beside it, one list for all layouts.
 *
 * "Fonts…" beside the Font setting of a field shows the font files of the layout and brings in files of the user's own; they are kept
 * in itl/cards/fonts/. A line under the bar names the fonts of the layout that are not there.
 *
 * It also says what every field is in the frame that an image model draws (web/js/card_frame.js), shows the flat sketch
 * the node gives out, and sends the panels of the frame as boxes to an ITL Ideogram 4 Prompt Builder of the same workflow.
 *
 * The layout lives as JSON text in the hidden widget `layout_json`, which is what Python reads and what a workflow
 * saves. On the page, for the other card nodes:
 *   node._cardLayout                   the layout as an object, or null while the text in the widget cannot be read
 *   node._cardLayoutChanged(reason)    call it after a change of that object: writes the widget, keeps a step for undo
 *                                      and draws. The reasons are "typing" (the step is kept after a rest, or when
 *                                      the input of a number is left, and the settings are left alone), "setting"
 *                                      (the settings are left alone), and none
 *   node._cardSample                   { cards, index, pictures }: the cards the draft can show. A column that a card does
 *                                      not have shows its own name. They are the cards of the first ITL Card Deckbuilder
 *                                      that `layout` is wired to, with the pictures of its deck, else those of the
 *                                      starter the layout came from, with the pack's samples
 * Every change of the layout is told to the Deckbuilders behind the node (node._cardRedraw), and so is the name it was
 * saved under (node._cardLayoutSaved).
 */
import { addMiddleClickPan, addWheelPassthrough, chainCallback, hideWidgetForGood } from "./utility.js";
import { supportBar } from "./card_support.js";
import * as C from "./card_core.js";
import * as F from "./card_frame.js";
import { ask, askName, claimKey, el, fileBar, files, fontFamily, injectStyle, isAsking, isOtherUser, isTextField, loadFonts, numberField, onFontsChanged, pickFiles, popover,
  retryFonts, roleSlots, starterDecks, starterLayouts, statusLine, storeFont, userFonts } from "./card_ui.js";
import { drawCard, samplePictures } from "./card_draw.js";
import { deckPictures } from "./card_pictures.js";
import { deckbuildersBehind, keepStep } from "./card_deckbuilder.js";
import { downstreamNodes } from "./ideogram4_prompt_builder.js";
const { app } = window.comfyAPI.app;

const NODE_ID = "ITLCardLayout", BUILDER_ID = "ITLIdeogram4PromptBuilder", MOSS_ID = "ITLMossImagePromptBuilder";
const LAYOUTS_DIR = "itl/cards/layouts";
const SIZES_FILE = "itl/cards/sizes.json";
const DEFAULT_WIDTH = 700, MIN_WIDTH = 620;
const CARD_ROOM = [364, 430];           // the largest card, in a node of the default width; it grows with the node
const SNAP_MM = 0.5;
const NUDGE_MM = 0.5, BIG_NUDGE_MM = 5;
const STATES = 51;                      // undo keeps 50 steps back: the layout as it is now is one of the states
const TYPING_REST = 800;                // ms without a key until typed text counts as a step
const MOST_TYPED = 2;                   // the largest width and height that can be typed, as parts of the card
const UNITS = ["mm", "in", "px"];
const DPIS = [300, 600];
const SLOW_PX = 4096;                   // above this a run takes long
const MOST_LISTED = 300;                // of the user's own font files in a list of the panel "Fonts…"
const MOST_LOST = 5;                    // fonts that are not there and are named in the line under the bar; its tooltip names all
const ADD_FONT = "Add a font file\u2026", SAMPLE_WORDS = "Cinderwing 123";
const FONTS_WIDTH = 760;                // px of the panel "Fonts…"
const COPY_STEP = 0.03;                 // how far beside the field its copy lands, as a part of the card

const KIND_LOOK = {
  text: ["Text", "#9ac7f0"], textblock: ["Text block", "#d0a0f0"], picture: ["Picture", "#8fd18f"], icons: ["Icons", "#f0c674"],
  statbar: ["Stat bar", "#f0a07a"], list: ["List", "#7ad0c8"], shape: ["Shape", "#c0c0c0"],
};
const FRAME_CHOICES = [["plate", "a plate"], ["window", "a window"], ["badge", "a badge"], ["none", "not in the frame"]];
const MOST_TITLE = 36;                  // characters of the title of a node on a button
const FIT_WORDS = { cover: "cover: cut to fill the box", fill: "fill: stretched, for a frame" };

const FONT = `-apple-system,"Segoe UI",Roboto,sans-serif`;
injectStyle("itl-card-layout-style", `
  .itl-card-layout{width:100%;box-sizing:border-box;font:12px/1.4 ${FONT};color:#ddd;outline:none}
  .itl-card-layout-in{display:flex;flex-direction:column;gap:6px;padding-bottom:6px}
  .itl-card-layout-cols{display:grid;grid-template-columns:226px minmax(0,1fr);gap:12px}
  .itl-card-layout input:not([type=checkbox]),.itl-card-layout select{box-sizing:border-box;width:100%;min-width:0;height:26px;
    background:#1e1e1e;color:#e6e6e6;border:1px solid #4b4b4b;border-radius:5px;font:12.5px ${FONT};padding:3px 6px}
  .itl-card-layout input:focus,.itl-card-layout select:focus{outline:none;border-color:#e0a030}
  .itl-card-layout input[type=color]{padding:2px}
  .itl-card-layout-lbl{font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:#9a9;margin:0 0 3px}
  .itl-card-layout-lbl span{text-transform:none;letter-spacing:0;color:#777;margin-left:4px}
  .itl-card-layout-row{display:flex;gap:6px;align-items:center}
  .itl-card-layout-row select{flex:1}
  .itl-card-layout .itl-card-btn.on{border-color:#e0a030;color:#e0a030}
  .itl-card-layout-size{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);gap:5px 6px;align-items:center;margin-top:6px}
  .itl-card-layout-size>span{color:#999;font-size:11.5px}
  .itl-card-layout input:disabled{opacity:.5}
  .itl-card-layout-info{margin:6px 0 0}
  .itl-card-layout-info>div:last-child{color:#e0a030}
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
  .itl-card-layout-tools input{margin:0}
  .itl-card-layout-tools .itl-card-btn{padding:1px 6px}
  .itl-card-layout-sample{margin-left:auto;white-space:nowrap}
  .itl-card-layout-around{box-sizing:content-box;margin:0 auto}
  .itl-card-layout-around.bleed{outline:1.5px dashed #e06060;background:repeating-linear-gradient(45deg,#3a2626,#3a2626 6px,#302020 6px,#302020 12px)}
  .itl-card-layout-around.guides>.itl-card-layout-card{outline:1.5px solid #fff}
  .itl-card-layout-safe{position:absolute;box-sizing:border-box;border:1.5px dashed #6fdc8c;pointer-events:none}
  .itl-card-layout-legend{margin-top:7px;font-size:11px;color:#999;text-align:center}
  .itl-card-layout-legend i{display:inline-block;width:14px;border-top:2px dashed;vertical-align:middle;margin:0 4px 0 8px}
  .itl-card-layout-card{position:relative;overflow:hidden;user-select:none;touch-action:none;outline:1px solid #ffffffaa;background:#1b1b1b}
  .itl-card-layout-card>.itl-card-draft{position:absolute;inset:0;opacity:.6;pointer-events:none}
  .itl-card-layout-card.flat{background:${F.SKETCH_GROUND}}
  .itl-card-layout-card.flat>.itl-card-draft{display:none}
  .itl-card-layout-panel{position:absolute}
  .itl-card-layout-box{position:absolute;box-sizing:border-box;border:2px dashed #ffffffaa;cursor:move}
  .itl-card-layout-chosen{position:absolute;box-sizing:border-box;border:2px solid #e0a030;background:#e0a03022;pointer-events:none}
  .itl-card-layout-panel span{position:absolute;left:2px;top:1px;max-width:calc(100% - 4px);box-sizing:border-box;overflow:hidden;
    text-overflow:ellipsis;font-size:10px;line-height:1.3;color:#111;background:#ffffffcc;padding:0 3px;border-radius:2px;white-space:nowrap}
  .itl-card-layout-handle{position:absolute;width:11px;height:11px;box-sizing:border-box;background:#fff;border:1px solid #000;cursor:nwse-resize}
  .itl-card-layout-near{position:absolute;width:11px;height:11px;background:#ffd23c;clip-path:polygon(0 0,100% 0,100% 100%);pointer-events:none}
  .itl-card-layout-warn{margin-top:6px;min-height:16px;color:#e0a030;font-size:11.5px;text-align:center}
  .itl-card-layout-set{display:grid;grid-template-columns:84px minmax(0,1fr);gap:5px 8px;align-items:center;margin-top:8px}
  .itl-card-layout-set>.wide{grid-column:1/3}
  .itl-card-layout-set>.near{color:#ffd23c}
  .itl-card-layout-set>[hidden]{display:none}
  .itl-card-layout-four{display:flex;gap:5px}
  .itl-card-layout-four label{display:flex;align-items:center;gap:3px;color:#999;flex:1;min-width:0}
  .itl-card-layout-four .itl-card-btn{flex:1}
  .itl-card-layout-lost{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;color:#e0a030;overflow-wrap:anywhere}
  .itl-card-layout-lost[hidden]{display:none}
  .itl-card-layout-lost span{min-width:0}
  .itl-card-fonts-line{display:grid;grid-template-columns:86px repeat(3,minmax(0,1fr)) 150px 26px;gap:6px;align-items:center;margin-bottom:5px}
  .itl-card-fonts-line b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .itl-card-fonts select{box-sizing:border-box;width:100%;min-width:0;height:26px;background:#1e1e1e;color:#e6e6e6;border:1px solid #4b4b4b;
    border-radius:5px;font:12px ${FONT};padding:2px 4px}
  .itl-card-fonts select:focus{outline:none;border-color:#e0a030}
  .itl-card-fonts select.lost,.itl-card-fonts-user{color:#e0a030}
  .itl-card-fonts-sample{overflow:hidden;white-space:nowrap;font-size:17px;line-height:26px;color:#eee;font-synthesis:none}
`);

// The sample cards of a layout: those of the starter it came from. A starter's name stays in the file, so this also
// finds them for a copy that was saved, exported or loaded with a workflow. Any other layout gets one empty card.
async function sampleCards(layout) {
  try {
    const starter = (await starterLayouts()).find((s) => layout.name && C.readLayout(s.text).layout.name === layout.name);
    const deck = starter && (await starterDecks()).map((d) => C.readDeck(d.text).deck).find((d) => d.layout === starter.name);
    if (deck?.cards.length) return deck.cards;
  } catch (e) { console.warn("[ITL Card Layout]", e); }
  return [{}];
}

// A card for the draft: where it does not have a column of the layout, the column's own name is the text.
const filledCard = (layout, card) => ({ ...Object.fromEntries(C.layoutColumns(layout).map((c) => [c, c])), ...card });

const emptyLayout = () => C.readLayout({
  format: "itl-card-layout", version: 1, name: "Untitled", size: { name: "Poker", width_mm: 63.5, height_mm: 88.9 },
  background: "#f4efe4", fonts: C.FIRST_FONTS, fields: [],
}).layout;

const fieldName = (f) => f.name || f.label || f.takes || KIND_LOOK[f.kind][0];
const textOnly = (value) => (typeof value === "string" ? value : "");           // the reader leaves the words for the frame as they are
const hex = ([r, g, b]) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
const roundTo = (value, places) => Number(value.toFixed(places));
const option = (words, value, isDisabled = false) => { const o = new Option(words, value); o.disabled = isDisabled; return o; };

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
  drawCard(card, layout, filledCard(layout, cards[0]), Math.min(40, 52 * width_mm / height_mm), samplePictures, { quick: true });
}

// ---------- the panel "Fonts…" ----------
/**
 * The fonts of the layout, one line per role: its three files and a word set in it. It stays the same while it is open: show() writes what
 * has changed into the lines there are, so a dropdown keeps the focus and the panel its place when a font has been loaded.
 */
class FontsPanel {
  constructor(editor) {
    Object.assign(this, { editor, lines: new Map(), own: [] });
    this.root = el("div", "itl-card-fonts");
    const head = el("div", "itl-card-fonts-line itl-card-hint"), buttons = el("div", "itl-card-pop-row");
    head.append(...["role", ...C.FONT_SLOTS, "", ""].map((words) => el("span", "", words)));
    this.list = el("div");
    this.more = el("div", "itl-card-hint");
    buttons.style.justifyContent = "space-between";
    buttons.append(editor.button("+ Add a role", "A name that the Font setting of a field can choose", () => editor.job(() => editor.addRole())),
      editor.button(ADD_FONT, "Keep .ttf and .otf files in ComfyUI's user folder", () => editor.job(() => editor.addFonts(editor.fontsButton))));
    this.root.append(el("div", "itl-card-pop-head", "Fonts of this layout"), head, this.list, this.more, buttons,
      el("div", "itl-card-hint itl-card-pop-foot", "Give a font away with a layout only when its licence allows it. Fonts under the Open Font License, "
        + "such as those from Google Fonts, may be passed on; fonts that came with Windows may not."));
    if (isOtherUser()) this.root.append(el("div", "itl-card-fonts-user", "Fonts are read from the user 'default' when cards are made."));
  }

  makeLine(role) {
    const { editor } = this, root = el("div", "itl-card-fonts-line");
    const boxes = C.FONT_SLOTS.map((slot) => {
      const box = el("select", "", null, `The ${slot} font file of ${role}`);
      box.addEventListener("change", () => editor.edit(() => { editor.node._cardLayout = C.setRoleFont(editor.layout, role, slot, box.value); }));
      return box;
    });
    const sample = el("span", "itl-card-fonts-sample", SAMPLE_WORDS), bin = el("button", "itl-card-bin", "\u{1F5D1}", "Remove this role");
    bin.addEventListener("click", () => editor.job(() => editor.dropRole(role)));
    root.append(el("b", "", role, role), ...boxes, sample, bin);
    return { root, boxes, sample, bin };
  }

  /** The user's own files for the lists, the names in the order of the alphabet. */
  takeOwn(names) {
    this.own = names.sort((a, b) => a.localeCompare(b));
    this.more.textContent = names.length > MOST_LISTED ? `The folder holds ${names.length} font files; the first ${MOST_LISTED} are listed.` : "";
    this.show();
  }

  showFiles(box, { slot, name, lack }) {
    const own = this.own.slice(0, MOST_LISTED), isPack = C.PACK_FONTS.includes(name);
    if (name && !isPack && !own.includes(name)) own.unshift(name);                   // so opening the panel changes nothing by itself
    const look = JSON.stringify([own, name, lack]);
    if (box.itlLook === look) return;
    box.itlLook = look;
    const group = (words, options) => { const g = el("optgroup"); g.label = words; g.append(...options); return g; };
    const entry = (file) => option(file === name && lack ? `${file} (${lack})` : file, file);
    box.replaceChildren(...(slot !== "regular" || !name ? [option("none", "")] : []), group("Fonts of the pack", C.PACK_FONTS.map(entry)),
      ...(own.length ? [group("My fonts", own.map(entry))] : []));
    box.value = name;
    box.classList.toggle("lost", lack !== "");
  }

  show() {
    const layout = this.editor.shown(), roles = Object.keys(layout.fonts), used = C.rolesInUse(layout);
    for (const [role, line] of this.lines) if (!roles.includes(role)) { line.root.remove(); this.lines.delete(role); }
    roles.forEach((role, i) => {
      if (!this.lines.has(role)) this.lines.set(role, this.makeLine(role));
      const { root, boxes, sample, bin } = this.lines.get(role), family = fontFamily(layout, role);
      if (this.list.children[i] !== root) this.list.insertBefore(root, this.list.children[i] ?? null);
      roleSlots(layout.fonts[role]).forEach((slot, k) => this.showFiles(boxes[k], slot));
      if (sample.itlFamily !== family) sample.style.fontFamily = sample.itlFamily = family;
      bin.style.visibility = used.includes(role) || roles.length < 2 ? "hidden" : "";
    });
  }
}

// ---------- the editor of one node ----------
class LayoutEditor {
  constructor(node, widget) {
    Object.assign(this, { node, widget, chosen: -1, guides: true, snap: true, flat: false, loads: 0, typing: 0, sizes: [],
      ownSample: [{}],                                      // the sample cards while no Deckbuilder is wired
      // The fonts of the layout as they were loaded last, as text, and the number of loadings: only what the last one finds counts.
      fontLook: "", fontLoads: 0, fontsPanel: null });
    node._cardLayout = null;
    node._cardSample = { cards: [{}], index: 0 };
    node._cardLayoutChanged = (reason) => this.changed(reason);
    this.root = el("div", "itl-card-layout");
    this.root.tabIndex = -1;
    this.inner = el("div", "itl-card-layout-in");
    this.root.append(this.inner);
    this.bar = supportBar(node);
    this.lostLine = el("div", "itl-card-layout-lost");
    this.lostWords = el("span");
    this.lostLine.append(this.lostWords, this.button(ADD_FONT, "Keep .ttf and .otf files in ComfyUI's user folder", (e) => this.job(() => this.addFonts(e.currentTarget))));
    this.lostLine.hidden = true;
    this.inner.append(this.bar.el, this.lostLine);
    const line = statusLine(this.inner);
    this.status = { say: (text, kind) => { this.said = text; line.say(text, kind); } };
    this.files = fileBar({
      label: "layout", dir: LAYOUTS_DIR, starters: starterLayouts, starterNames: C.STARTERS,
      current: () => widget.value,
      open: (text) => { widget.value = text; this.rebuild(); },
      blank: () => C.writeLayout(emptyLayout()),
      describe: describeLayout, preview: previewLayout,
      importers: [{ label: "A layout file (.json)", hint: "", accept: ".json",
        read: (text) => { const read = C.readLayout(text); return read.ok ? { ok: true, text } : read; } }],
      exporters: [{ label: "Layout as JSON", hint: "", fileName: () => `${this.files.name()}.json`, text: () => widget.value }],
      remember: (state) => { node.properties.cardFile = state; this.tellDecks(); },
      recall: () => node.properties.cardFile,
      // The decks made with this layout follow it to its new name: a starter can only be saved under another one.
      saved: (name, before) => { for (const deckNode of deckbuildersBehind(node)) deckNode._cardLayoutSaved?.(name, before); },
      say: this.status.say,
    });
    this.bar.left.append(this.files.el);
    this.build();
    const onKey = (e) => this.key(e);
    window.addEventListener("keydown", onKey, true);
    const unfollow = onFontsChanged(() => this.readFonts());
    chainCallback(node, "onRemoved", () => { window.removeEventListener("keydown", onKey, true); clearTimeout(this.typing); unfollow(); });
  }

  get layout() { return this.node._cardLayout; }

  // ----- the parts that stay -----
  build() {
    const left = el("div"), right = el("div"), cols = el("div", "itl-card-layout-cols");
    const label = (text, hint) => { const l = el("div", "itl-card-layout-lbl", text); if (hint) l.append(el("span", "", hint)); return l; };

    this.size = el("select", "", null, "A standard size, one of your own, or Custom to type one");
    this.size.addEventListener("change", () => this.chooseSize(this.size.value));
    // Another node, or another tab, may have kept a size since: the list is read again whenever it is opened.
    for (const type of ["pointerdown", "keydown"]) this.size.addEventListener(type, (e) => { if (!e.repeat) this.readSizes(); });
    this.turn = this.button("\u21c4", "Turn the card: portrait or landscape", () => this.edit(() => { this.node._cardLayout = C.turnCard(this.layout); }));
    const sizeRow = el("div", "itl-card-layout-row");
    sizeRow.append(this.size, this.turn);
    this.sizeGrid = el("div", "itl-card-layout-size");
    this.buildSizeInputs();
    this.pixels = el("div", "itl-card-hint itl-card-layout-info");
    this.keepSize = this.button("Save as my size\u2026", "Keep this size under a name, for every layout", () => this.job(() => this.saveSize()));
    this.dropSize = this.button("Remove from my sizes", "Take this size out of the list. The layouts that have it stay as they are", () => this.job(() => this.removeSize()));
    const sizeButtons = el("div", "itl-card-layout-row");
    sizeButtons.style.margin = "6px 0 14px";
    sizeButtons.append(this.keepSize, this.dropSize);

    this.list = el("div", "itl-card-layout-list");
    this.list.addEventListener("wheel", (e) => {            // the list scrolls first; at its ends the canvas zooms
      const { scrollTop, clientHeight, scrollHeight } = this.list;
      if (e.deltaY < 0 ? scrollTop > 0 : scrollTop + clientHeight < scrollHeight - 1) e.stopPropagation();
    }, { passive: true });
    const kinds = el("select");
    for (const [kind, [words]] of Object.entries(KIND_LOOK)) kinds.append(new Option(words, kind));
    const addRow = el("div", "itl-card-layout-row");
    addRow.append(kinds, this.button("+ Add", "Put a new field into the middle of the card", () => this.addField(kinds.value)));
    addRow.style.marginBottom = "14px";
    this.frameWords = el("input", "", null, "For the image model that draws the frame, such as: an ornate fantasy card frame, ember red and gold");
    this.frameWords.placeholder = F.CARD_WORDS;
    this.frameWords.maxLength = F.MOST_FRAME_WORDS;
    this.frameWords.addEventListener("input", () => this.edit(() => {
      if (this.frameWords.value) this.layout.frameWords = this.frameWords.value; else delete this.layout.frameWords;
    }, "typing"));
    this.send = this.button("Send boxes to the Prompt Builder", "Fill the ITL Ideogram 4 Prompt Builder of this workflow with one box per panel of the frame",
      () => this.job(() => this.sendBoxes()));
    this.send.style.cssText = "width:100%;margin-top:6px";
    left.append(label("Card size"), sizeRow, this.sizeGrid, this.pixels, sizeButtons, label("Fields", "the top one is in front"), this.list, addRow,
      label("The frame as a whole"), this.frameWords, this.send);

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
    check("Guides", true, (on) => { this.guides = on; this.drawCard(); }, "The lines of the bleed, the cut and the safe edge");
    check(`Snap ${SNAP_MM} mm`, true, (on) => { this.snap = on; }, "Dragged boxes land on whole steps of half a millimetre");
    check("Flat sketch", false, (on) => { this.flat = on; this.drawCard(); }, "The frame's panels as the output sketch has them, with the names of the fields written in");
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
    this.safeLine = el("div", "itl-card-layout-safe");
    this.boxes = el("div");
    this.sketch = el("div");                                // the panels of the frame, with "Flat sketch" on
    this.card.append(this.draft, this.sketch, this.safeLine, this.boxes);
    this.around = el("div", "itl-card-layout-around");      // the card with its bleed
    this.around.append(this.card);
    this.legend = el("div", "itl-card-layout-legend");
    for (const [words, colour, line] of [["bleed: printed, then cut off", "#e06060", "dashed"], ["cut", "#fff", "solid"], ["keep text inside", "#6fdc8c", "dashed"]]) {
      const sign = el("i");
      sign.style.borderTop = `2px ${line} ${colour}`;
      this.legend.append(sign, words);
    }
    this.card.addEventListener("pointerdown", (e) => this.grab(e));
    this.warnings = el("div", "itl-card-layout-warn");
    this.settings = el("div", "itl-card-layout-set");
    // One button for every field: the panel hangs on it and stays open while the settings are written anew.
    this.fontsButton = this.button("Fonts\u2026", "The font files of this layout, and your own", () => this.openFonts());
    this.fontsButton.style.flex = "none";
    right.append(this.tools, this.around, this.legend, this.warnings, this.settings);
    cols.append(left, right);
    this.right = right;
    this.inner.append(cols);
  }

  button(text, title, run) {
    const b = el("button", "itl-card-btn", text, title);
    b.addEventListener("click", run);
    return b;
  }

  // ----- the card size -----
  /** The unit Width and Height are shown in. It is the node's, not the layout's, and may come with a workflow. */
  get unit() {
    const { cardUnit } = this.node.properties;
    return UNITS.includes(cardUnit) ? cardUnit : UNITS[0];
  }

  /** An input for a number of the layout (numberField); all that is typed in it is one step of undo. */
  numberInput(title, opts) {
    const field = numberField({ parse: C.parseNumber, format: String, done: () => this.endTyping(), ...opts });
    field.el.title = title;
    field.el.addEventListener("focus", () => this.endTyping());                 // what was typed elsewhere is a step of its own
    return field;
  }

  buildSizeInputs() {
    // The card follows what is typed. `sizeWith` gives the size of the layout with the number, or null.
    const input = (title, read, sizeWith) => {
      const setSize = (size) => {
        this.edit(() => { this.layout.size = size; }, "typing");
        if (!this.layout) return;
        this.drawPixels();
        this.drawSettings();                                // its millimetres follow the size of the card
      };
      const field = this.numberInput(title, { read, allowed: (value) => sizeWith(value) !== null, take: (value) => setSize(sizeWith(value)),
        held: () => this.layout?.size, putBack: setSize });
      field.el.addEventListener("change", () => { if (!field.el.classList.contains("bad")) this.drawSize(); });
      return field;
    };
    const side = (key, title) => input(title, () => this.shownSide(key), (value) => {
      const layout = this.shown(), { size } = layout, sides = { width_mm: size.width_mm, height_mm: size.height_mm };
      sides[key] = roundTo(C.toMm(value, this.unit, size.dpi), 3);
      // Each side by itself: a file may hold a larger one.
      return C.sizeOk(sides[key], sides[key]) ? C.setCustomSize(layout, sides.width_mm, sides.height_mm).size : null;
    });
    const margin = (key, title) => input(title, () => this.shown().size[key],
      (value) => (value < 0 ? null : { ...this.shown().size, [key]: value }));
    const limits = `From ${C.SIZE_LIMITS_MM.join(" to ")} mm`;
    this.sides = { width_mm: side("width_mm", limits), height_mm: side("height_mm", limits) };
    this.margins = {
      corner_mm: margin("corner_mm", "The radius of the round corners in mm. 0 gives square corners"),
      bleed_mm: margin("bleed_mm", "The strip around the card, in mm, that is printed and then cut off"),
      safe_mm: margin("safe_mm", "Text closer to the cut than this, in mm, can be cut into"),
    };
    this.unitBox = el("select", "", null, "The unit of Width and Height. Pixels are those of the DPI beside it");
    this.unitBox.append(...UNITS.map((unit) => option(unit, unit)));
    this.unitBox.addEventListener("change", () => { this.node.properties.cardUnit = this.unitBox.value; this.drawSize(); });
    this.dpi = el("select", "", null, "Pixels per inch: the Composer's size \"as in the layout\"");
    this.dpi.addEventListener("change", () => this.edit(() => { this.layout.size.dpi = Number(this.dpi.value); }));
    const { width_mm, height_mm } = this.sides, { corner_mm, bleed_mm, safe_mm } = this.margins;
    for (const [words, box] of [["Width", width_mm], ["Height", height_mm], ["Unit", this.unitBox], ["DPI", this.dpi],
      ["Corner", corner_mm], ["Bleed", bleed_mm], ["Safe edge", safe_mm], ["", el("span", "", "in mm")]]) {
      this.sizeGrid.append(el("span", "", words), box.el ?? box);
    }
  }

  /** Width or height in the unit of the node, as it is shown. */
  shownSide(key) {
    const { size } = this.shown();
    return roundTo(C.fromMm(size[key], this.unit, size.dpi), this.unit === "in" ? 3 : 2);
  }

  chooseSize(choice) {
    const mine = this.sizes.find((s) => choice === `m:${s.name}`);
    this.edit(() => {
      const { size } = this.layout;
      if (choice.startsWith("p:")) this.node._cardLayout = C.setStandardSize(this.layout, choice.slice(2));
      else if (mine) this.node._cardLayout = C.setOwnSize(this.layout, mine);
      else this.node._cardLayout = C.setCustomSize(this.layout, size.width_mm, size.height_mm);
    });
  }

  /** The file as { sizes, problem }. When nothing is wrong with it any more, the status line stops saying so. */
  async sizesOnDisk() {
    const read = C.readSizes(await files.read(SIZES_FILE));
    if (!read.problem && this.sizesProblem && this.said === this.sizesProblem) this.status.say("");
    return read;
  }

  /** Read "My sizes" again. What is wrong with the file goes to the status line, but not over what is wrong with the layout. */
  async readSizes() {
    let found = this.sizes, problem;
    try { ({ sizes: found, problem } = await this.sizesOnDisk()); } catch (e) { problem = e.message; }
    if (problem && this.layout) {
      this.sizesProblem = problem;                          // the line as it stands there, to be cleared when the file is mended
      this.status.say(problem, "warn");
    }
    this.takeSizes(found);
  }

  takeSizes(sizes) {
    if (C.writeSizes(sizes) === C.writeSizes(this.sizes)) return;               // the open list is left alone when nothing is new
    this.sizes = sizes;
    this.drawSize();
  }

  // Save or remove a size, or send the boxes. What goes wrong is said, and the layout stays as it is.
  async job(run) {
    try { await run(); } catch (e) { this.status.say(e.message, "error"); }
  }

  /** The file now, as { sizes, problem }, or null when a person rather keeps one that can be read only in part, or not at all. */
  async sizesToChange(anchor) {
    const read = await this.sizesOnDisk();
    const isFine = !read.problem || await ask(anchor, `${read.problem} Writing it now keeps only the sizes that can be read.`, ["Write it", "Cancel"]) === "Write it";
    return isFine ? read : null;
  }

  /**
   * Change the file as it is now: a question may have been open for long. `agreed` is the problem of the file that a person
   * was asked about; with any other one nothing is written.
   */
  async writeSizes(change, agreed) {
    const { sizes: found, problem } = await this.sizesOnDisk();
    if (problem && problem !== agreed) {
      this.sizesProblem = `${problem} Nothing was saved.`;
      throw new Error(this.sizesProblem);
    }
    const sizes = change(found);
    await files.write(SIZES_FILE, C.writeSizes(sizes));
    this.takeSizes(sizes);
  }

  // Name the size of the layout, if it still is the one that was meant.
  nameSize({ width_mm, height_mm }, name) {
    const size = this.layout?.size;
    if (size?.width_mm !== width_mm || size.height_mm !== height_mm) return;
    this.edit(() => { this.node._cardLayout = C.setOwnSize(this.layout, { name, width_mm, height_mm }); });
  }

  async saveSize() {
    const size = this.shown().size, { width_mm, height_mm } = size, sides = (s) => `${roundTo(s.width_mm, 2)} x ${roundTo(s.height_mm, 2)} mm`;
    if (!C.sizeOk(width_mm, height_mm)) throw new Error(`A size can be kept when each side is from ${C.SIZE_LIMITS_MM.join(" to ")} mm.`);
    const name = await askName(this.keepSize, "Name of this size", "My card");
    if (name === null) return;
    if (C.cutText(name, C.MOST_SIZE_NAME)[1]) throw new Error(`The name of a size can have at most ${C.MOST_SIZE_NAME} characters.`);
    if (C.isSizeNameTaken(name)) throw new Error(`"${name}" is a name of the size list itself. Take another name.`);
    const read = await this.sizesToChange(this.keepSize);
    if (!read) return;
    const { sizes, problem } = read, same = sizes.find((s) => s.name === name);
    if (!same && sizes.length >= C.MOST_SIZES) throw new Error(`sizes.json can hold at most ${C.MOST_SIZES} sizes. Remove one first.`);
    if (same && await ask(this.keepSize, `"${name}" exists already, ${sides(same)}. Overwrite it?`, ["Overwrite", "Cancel"]) !== "Overwrite") return;
    await this.writeSizes((now) => C.addSize(now, name, width_mm, height_mm), problem);
    this.nameSize(size, name);
    this.status.say(`Saved in sizes.json: ${name}, ${sides(size)}. It is now in the list for every layout.`, "ok");
  }

  async removeSize() {
    const { size } = this.shown(), { name } = size;
    const read = await this.sizesToChange(this.dropSize);
    if (!read) return;
    await this.writeSizes((now) => C.removeSize(now, name), read.problem);
    if (this.layout?.size.name === name) this.nameSize(size, "Custom");
    this.status.say(`"${name}" removed from sizes.json. This layout keeps its size as a custom size.`, "ok");
  }

  // ----- the boxes for the Prompt Builder -----
  /** The Prompt Builder that gets the boxes, or null when there is none or none was chosen: the only one, else the one behind `frame_boxes`. */
  async choosePromptBuilder() {
    const { graph, outputs } = this.node, ofType = (id) => (graph?.nodes ?? []).filter((n) => n.type === id || n.comfyClass === id);
    const builders = ofType(BUILDER_ID);
    if (!builders.length) {
      const moss = ofType(MOSS_ID).length ? " Boxes for MOSS-Image are not built yet." : "";
      this.status.say(`No ITL Ideogram 4 Prompt Builder was found beside this node. One inside a subgraph, or outside this one, is not seen.${moss}`, "warn");
      return null;
    }
    const behind = downstreamNodes({ graph, outputs: outputs.filter((o) => o.name === "frame_boxes") });
    const wired = builders.filter((n) => behind.includes(n)), found = builders.length > 1 && wired.length ? wired : builders;
    if (found.length === 1) return found[0];
    const names = found.map((n) => `${C.cutText(String(n.title ?? ""), MOST_TITLE)[0]} (#${n.id})`);            // the number: titles can be the same
    return found[names.indexOf(await ask(this.send, "Which Prompt Builder gets the boxes?", [...names, "Cancel"]))] ?? null;
  }

  /**
   * Fill a Prompt Builder with the panels of the frame. The layout owns the boxes and the description; background, style, lighting and
   * colours are typed in the builder and stay. What is replaced there is asked about.
   */
  async sendBoxes() {
    if (!this.layout) { this.edit(null); return; }          // says what is wrong with it
    this.status.say("");                                    // what was said of the boxes before
    if (!F.framePanels(this.layout).length) {
      this.status.say("This layout has no panel to send: every field is a shape, hidden, or set to 'not in the frame'.", "warn");
      return;
    }
    const builder = await this.choosePromptBuilder();
    if (!builder) return;
    const obj = F.frameCaption(this.layout), { high_level_description } = obj;
    // A description that comes into the builder through a wire is the one a run uses: the layout's is not asked about, and said to be unused.
    const isWired = (name) => builder.inputs?.find((i) => i.name === name)?.link != null, isDescriptionWired = isWired("high_level_description");
    const old = builder._boxes.length, other = isDescriptionWired ? "" : C.strip(textOnly(builder._itlScene().high_level_description));
    const goes = [old && `${old} box${old === 1 ? "" : "es"}`, other && other !== high_level_description && "description"].filter(Boolean);
    if (goes.length && await ask(this.send, `Replace the ${goes.join(" and the ")} of the Prompt Builder?`, ["Replace", "Cancel"]) !== "Replace") return;
    const scene = { ...builder._itlScene(), high_level_description };
    const wired = [], [width, height] = F.sketchSize(this.layout);
    for (const [name, value] of [["width", width], ["height", height]]) {
      const widget = builder.widgets?.find((w) => w.name === name);
      if (isWired(name)) wired.push([name, value]);
      else if (widget) {
        widget.value = value;
        widget.callback?.(value);
      }
    }
    builder._itlLoadCaption({ obj, format: "ideogram" }, scene);
    keepStep();                                             // what the builder had comes back with ComfyUI's undo
    const count = F.framePanels(this.layout).length, names = wired.map(([name]) => name), isBoth = wired.length > 1;
    const byHand = wired.length ? ` The Prompt Builder's ${names.join(" and ")} come${isBoth ? "" : "s"} through a wire: set ${isBoth ? "them" : "it"} to ${wired.map(([, value]) => value).join(" x ")} there.` : "";
    const unused = isDescriptionWired ? " Its description comes through a wire, so the one of this layout is not used in a run." : "";
    this.status.say(`${count} box${count === 1 ? "" : "es"} sent to the Prompt Builder.${byHand}${unused}`, byHand || unused ? "warn" : "ok");
  }

  // ----- the layout -----
  /** Read the layout from the hidden widget: for a new node, after a workflow has loaded, and for an opened file. */
  rebuild() {
    const read = C.readLayout(this.widget.value);
    this.node._cardLayout = read.ok ? read.layout : null;   // a text that cannot be read is left as it is
    this.status.say(read.ok ? "" : read.error, read.ok ? "" : "error");
    this.chosen = read.ok ? read.layout.fields.length - 1 : -1;
    this.ownSample = [{}];
    this.node._cardSample = { cards: this.ownSample, index: 0 };
    clearTimeout(this.typing);
    this.typing = 0;
    this.history = C.makeHistory(STATES);
    this.keepStep();
    this.draw();
    this.tellDecks();
    const load = ++this.loads, layout = this.shown();
    Promise.all([sampleCards(layout), this.readFonts()]).then(([cards]) => {
      if (load !== this.loads) return;
      this.ownSample = cards;
      this.takeSample();
    });
  }

  /** The Deckbuilders behind this node follow the layout: its columns, and its file name. */
  tellDecks() {
    for (const deckNode of deckbuildersBehind(this.node)) deckNode._cardRedraw?.();
  }

  /** Show the chosen card of the first Deckbuilder behind this node, or a card of its own. */
  takeSample() {
    const deckNode = deckbuildersBehind(this.node)[0], cards = deckNode?._cardDeck?.cards ?? [];
    if (cards.length) this.node._cardSample = { cards, index: deckNode._cardChosen, pictures: deckPictures(deckNode._cardDeck) };
    else if (this.node._cardSample.cards !== this.ownSample) this.node._cardSample = { cards: this.ownSample, index: 0 };
    this.drawCard();
  }

  shown() { return this.layout ?? emptyLayout(); }

  changed(reason = "") {
    if (reason !== "typing") this.endTyping();              // what was typed before is a step of its own
    this.write(C.writeLayout(this.layout));
    if (reason === "typing") {
      clearTimeout(this.typing);
      // The input of a number keeps its one step when it is left, not after a rest.
      const at = document.activeElement, isInNumber = this.root.contains(at) && at.classList.contains("itl-card-number");
      this.typing = isInNumber ? -1 : setTimeout(() => this.endTyping(), TYPING_REST);
      this.showSteps();
    } else this.keepStep();
    if (reason) { this.drawCard(); this.drawList(); } else this.draw();
    this.followFonts();
  }

  // ----- the fonts -----
  /** Load the fonts when the layout names others than before. */
  followFonts() { if (JSON.stringify(this.shown().fonts) !== this.fontLook) this.readFonts(); }

  /** Load the fonts of the layout, draw with them, and say which are not there. */
  async readFonts() {
    const load = ++this.fontLoads, layout = this.shown();
    this.fontLook = JSON.stringify(layout.fonts);
    const { missing } = await loadFonts(layout);
    if (load !== this.fontLoads) return;
    this.showLost(missing);
    this.drawCard();
    this.fontsPanel?.show();
  }

  showLost(missing) {
    const names = [...new Map(missing.map(({ file, lack }) => [file, lack === "missing" ? file : `${file} (${lack})`])).values()], one = names.length === 1;
    const more = names.length > MOST_LOST ? ` and ${names.length - MOST_LOST} more` : "";
    this.lostWords.textContent = `This layout uses ${names.length} font${one ? " that is" : "s that are"} not installed: ${names.slice(0, MOST_LOST).map(C.quoted).join(", ")}${more}.`;
    this.lostWords.title = names.join("\n");
    this.lostLine.hidden = !names.length;
  }

  openFonts() {
    if (this.fontsPanel) { this.fontsPanel.close(); return; }
    if (!this.layout) { this.edit(null); return; }          // says what is wrong with it
    const panel = this.fontsPanel = new FontsPanel(this);
    panel.show();
    panel.close = popover(this.fontsButton, panel.root, FONTS_WIDTH, () => { if (this.fontsPanel === panel) this.fontsPanel = null; }).close;
    retryFonts();
    this.job(async () => panel.takeOwn(await userFonts()));
  }

  /** Ask something while the panel "Fonts…" may be open: there is one pop-over at a time, so it comes back afterwards, at its place. */
  async askBesideFonts(question) {
    const top = this.fontsPanel?.root.parentElement.scrollTop, answer = await question();
    if (top !== undefined && !this.fontsPanel && this.fontsButton.isConnected) {
      this.openFonts();
      this.fontsPanel?.root.parentElement?.scrollTo(0, top);
    }
    return answer;
  }

  /** Bring in font files. What becomes of each is said; no role is given one by itself. */
  async addFonts(anchor) {
    const stored = [], refused = [];
    for (const file of await pickFiles(".ttf,.otf")) {
      const { ok, name, error } = await storeFont(file, (there) => this.askBesideFonts(async () =>
        await ask(anchor, `"${C.quoted(there)}" is there already. Overwrite it?`, ["Overwrite", "Cancel"]) === "Overwrite"));
      if (ok) stored.push(C.quoted(name)); else if (error) refused.push(error);
    }
    const said = [stored.length ? `Added ${stored.join(", ")}.` : "", ...refused].filter(Boolean).join(" ");
    if (said) this.status.say(said, refused.length ? "error" : "ok");
    if (stored.length) this.job(async () => this.fontsPanel?.takeOwn(await userFonts()));
  }

  async addRole() {
    const name = await this.askBesideFonts(() => askName(this.fontsButton, "Name of the role", "", "Add"));
    if (name === null || !this.layout) return;
    if (Object.hasOwn(this.layout.fonts, name)) throw new Error(`There is a role "${C.quoted(name)}" already.`);
    const read = C.readLayout(C.addRole(this.layout, name));                    // it can be one role too many, or a name that is too long
    if (!read.ok) throw new Error(read.error);
    this.edit(() => { this.node._cardLayout = read.layout; });
  }

  dropRole(role) {
    const { ok, layout, error } = C.removeRole(this.layout, role);
    if (!ok) throw new Error(error);
    this.edit(() => { this.node._cardLayout = layout; });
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
    this.followFonts();
    if (inside) this.root.focus({ preventScroll: true });   // the input that had it is gone; the keys stay with the node
  }

  // ----- keys -----
  isUnderPointer() {
    if (this.root.matches(":hover") || this.root.closest("[data-node-id]")?.matches(":hover")) return true;
    const { canvas } = app;                                 // the node's title and edges are drawn on the canvas
    return Boolean(canvas?.canvas?.matches(":hover")) && canvas.node_over === this.node;
  }

  key(e) {
    const at = document.activeElement, isInPanel = Boolean(this.fontsPanel?.root.contains(at)), inside = isInPanel || this.root.contains(at);
    if (isTextField(at) && !inside) return;
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, name = e.key.toLowerCase();
    if (ctrl && (name === "z" || name === "y")) {
      if (!inside && !this.isUnderPointer()) return;
      claimKey(e);
      if (isAsking()) return;                               // what the question is about must not change behind it
      this.travel(name === "y" || e.shiftKey ? "redo" : "undo");
      return;
    }
    if (isTextField(at) || isInPanel || !this.card.matches(":hover")) return;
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
      this.showBox();
    }
  }

  write(text) {
    this.widget.value = text;
    this.files.refresh();
    this.tellDecks();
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
        layout.fonts = structuredClone(C.FIRST_FONTS);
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
    this.fontsPanel?.show();
    this.frameWords.value = textOnly(this.shown().frameWords);
  }

  drawSize() {
    const layout = this.shown(), { size } = layout, choice = C.sizeChoice(layout, this.sizes);
    const group = (words, options) => { const g = el("optgroup"); g.label = words; g.append(...options); return g; };
    const entry = (s, value) => option(`${s.name} ${roundTo(s.width_mm, 2)} x ${roundTo(s.height_mm, 2)} mm`, value);
    this.size.replaceChildren(
      group("Standard sizes", C.STANDARD_SIZES.map((s) => entry(s, `p:${s.key}`))),
      group("My sizes (sizes.json)", this.sizes.length ? this.sizes.map((s) => entry(s, `m:${s.name}`)) : [option("none yet", "none", true)]),
      option("Custom\u2026", "custom"));
    this.size.value = choice;
    this.turn.classList.toggle("on", size.width_mm > size.height_mm);
    for (const field of [...Object.values(this.sides), ...Object.values(this.margins)]) field.show();
    for (const field of Object.values(this.sides)) field.el.disabled = choice !== "custom";
    this.unitBox.value = this.unit;
    this.dpi.replaceChildren(...(DPIS.includes(size.dpi) ? DPIS : [...DPIS, size.dpi]).map((dpi) => option(dpi, dpi)));
    this.dpi.value = size.dpi;
    this.keepSize.style.display = choice === "custom" ? "" : "none";
    this.dropSize.style.display = choice.startsWith("m:") ? "" : "none";
    this.drawPixels();
  }

  /** How many pixels the card has, without and with its bleed. */
  drawPixels() {
    const layout = this.shown(), cut = C.cardPx(layout), whole = C.cardPx(layout, null, { bleed: true });
    this.pixels.replaceChildren(el("div", "", `${cut.join(" x ")} px at ${layout.size.dpi} dpi`),
      el("div", "", `with bleed ${whole.join(" x ")} px`),
      el("div", "", Math.max(...whole) > SLOW_PX ? `Above ${SLOW_PX} px a run gets slow.` : ""));
  }

  /** The draft, the boxes over it, and what is wrong with the card. */
  drawCard() {
    const layout = this.shown(), { cards, index, pictures } = this.node._cardSample, card = cards[index] ?? {};
    const [mw, mh] = [layout.size.width_mm, layout.size.height_mm];
    const room = this.right.clientWidth || CARD_ROOM[0] + 60, grow = Math.max(0.5, room / (CARD_ROOM[0] + 60));
    // A bleed wider than the card is drawn as wide as the card. The card gets smaller when there is no room for both.
    const bleed = this.guides ? Math.min(layout.size.bleed_mm / mw, 1) : 0, safe = layout.size.safe_mm / mw;
    const width = Math.round(Math.min(mw * Math.min(CARD_ROOM[0] / mw, CARD_ROOM[1] / mh) * grow, room / (1 + 2 * bleed)));
    this.around.style.width = width + "px";
    this.around.style.padding = bleed * width + "px";
    this.around.classList.toggle("bleed", bleed > 0);
    this.around.classList.toggle("guides", this.guides);
    this.legend.style.display = this.guides ? "" : "none";
    this.safeLine.style.inset = safe * width + "px";
    this.safeLine.style.display = this.guides && safe > 0 && safe * 2 < Math.min(1, mh / mw) ? "" : "none";
    this.card.style.width = width + "px";
    this.card.style.height = width * mh / mw + "px";
    this.card.classList.toggle("flat", this.flat);
    this.sampleNo.textContent = `${Math.min(index, cards.length - 1) + 1} of ${cards.length}`;
    const found = drawCard(this.draft, layout, filledCard(layout, card), width, pictures ?? samplePictures);
    // A column that only shows its own name is no picture, no icon and no number, and may not fit: no mistake of the layout.
    const named = new Set(layout.fields.filter((f) => !C.layoutColumns({ fields: [f] }).some((c) => Object.hasOwn(card, c)))
      .map((f) => f.name || f.label || f.takes || f.kind));
    const wrong = found.filter((w) => !named.has(w.field) || w.kind === "font" || w.message.includes("outside"));
    this.warnings.textContent = wrong.length ? `\u26a0 ${wrong[0].message}${wrong.length > 1 ? ` (and ${wrong.length - 1} more)` : ""}` : "";
    this.warnings.title = wrong.map((w) => w.message).join("\n");
    this.drawBoxes();
  }

  drawBoxes() {
    const layout = this.shown(), { fields } = layout, place = (node, [x, y, w, h]) => {
      Object.assign(node.style, { left: x * 100 + "%", top: y * 100 + "%", width: w * 100 + "%", height: h * 100 + "%" });
      return node;
    };
    // The sketch as render_sketch in nodes/card_draw.py makes it; only the names are the page's.
    const [sketchW, sketchH] = F.sketchSize(layout), shownPart = parseFloat(this.card.style.width) / sketchW;
    this.sketch.replaceChildren(...(this.flat ? F.framePanels(layout) : []).map((panel) => {
      const area = place(el("div", "itl-card-layout-panel"), panel.box);
      area.style.background = F.SKETCH_COLOURS[panel.kind];
      // A shadow, because a border has a whole pixel at least and would make a thin badge larger.
      const [x, y, w, h] = panel.box, px = (from, to, side) => Math.round(to * side) - Math.round(from * side);
      const line = panel.kind === "badge" ? F.badgeLine(px(x, x + w, sketchW), px(y, y + h, sketchH)) : 0;
      if (line) area.style.boxShadow = `inset 0 0 0 ${line * shownPart}px ${F.SKETCH_LINE}`;
      area.append(el("span", "", panel.name));
      return area;
    }));
    const boxes = fields.flatMap((field, i) => {
      if (C.isSet(field.hide) || (this.flat && F.panelKind(field) === "none")) return [];
      const box = place(el("div", "itl-card-layout-box"), field.box);
      box.dataset.i = i;
      if (!C.crossesSafeEdge(field, layout)) return [box];
      const near = el("div", "itl-card-layout-near"), [x, y, w] = field.box;            // in the corner of the box, never outside the card
      near.style.left = `clamp(0px, ${(x + w) * 100}% - 11px, 100% - 11px)`;
      near.style.top = `clamp(0px, ${y * 100}%, 100% - 11px)`;
      return [box, near];
    });
    const field = fields[this.chosen];
    if (this.near) this.near.hidden = !field || !C.crossesSafeEdge(field, layout);
    if (field && !C.isSet(field.hide)) {                    // over all boxes; the handle never outside the card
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
      const row = el("div", (i === this.chosen ? "on" : "") + (C.isSet(field.hide) ? " hid" : ""));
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
        act(C.isSet(field.hide) ? "\u25cb" : "\u25cf", "Show or hide on the card", () => this.edit(() => { if (C.isSet(field.hide)) delete field.hide; else field.hide = true; })));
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
    this.near = el("div", "itl-card-hint wide near", "Closer to the cut than the safe edge.");
    const row = (label, ...content) => rows.push(el("span", "", label), ...content);
    if (!field) {
      if (this.layout && !layout.fields.length) {
        rows.push(el("div", "itl-card-hint wide", "An empty card. Add the first field on the left: a picture for the art, a text for the name."));
      }
      this.settings.replaceChildren(...rows);
      return;
    }
    let fitBox = null;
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
    const labelled = (words, input) => { const l = el("label", "", words); l.append(input.el); return l; };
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
      const fontRow = el("span", "itl-card-layout-row");
      fontRow.append(select("font", roles, used), this.fontsButton);
      row("Font", fontRow);
    }
    if (is("textblock")) {
      const textSize = (words, key, read) => {
        const input = this.numberInput("", { read, allowed: (v) => v > 0 && v <= C.MOST_TEXT_PX,
          take: (v) => set(key, v), held: () => field[key], putBack: (v) => set(key, v) });
        input.show();
        return labelled(words, input);
      };
      const most = () => field.max ?? 30;
      row("Size", four(textSize("largest", "max", most), textSize("smallest", "min", () => field.min ?? Math.min(14, most()))));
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
    if (is("picture")) {
      fitBox = select("fit", Object.entries(FIT_WORDS), field.fit === "fill" ? "fill" : "cover");
      const placing = [el("span", "", "Placing"), four(...this.placeInputs(field).map(([words, input]) => labelled(words, input)))];
      const showPlacing = () => { for (const part of placing) part.hidden = field.fit === "fill"; };             // a stretched picture has none
      fitBox.addEventListener("change", showPlacing);
      showPlacing();
      row("Fit", fitBox);
      rows.push(...placing);
    }
    // A typed place is held on the card, a typed size is taken as it is, up to twice the card.
    const partOf = (mm, i) => C.mmToBox([mm, mm, mm, mm], layout)[i];
    const setBox = (box) => this.edit(() => { field.box = box; }, "typing");
    this.boxInputs = [..."XYWH"].map((_, i) => this.numberInput("", {
      read: () => C.boxToMm(field.box, layout)[i],
      allowed: (mm) => i < 2 || (partOf(mm, i) > 0 && partOf(mm, i) <= MOST_TYPED),
      take: (mm) => {
        const to = partOf(mm, i), { box } = field;
        setBox(i < 2 ? C.moveBox(box, i ? 0 : to - box[0], i ? to - box[1] : 0) : box.with(i, to));
      },
      held: () => field.box, putBack: setBox,
    }));
    for (const input of this.boxInputs) {
      input.show();                                         // and left with a number: show where the card has held it
      input.el.addEventListener("change", () => { if (!input.el.classList.contains("bad")) this.showBox(); });
    }
    row("Box, mm", four(...this.boxInputs.map((input, i) => labelled("XYWH"[i], input))));
    this.near.hidden = !C.crossesSafeEdge(field, layout);
    rows.push(this.near);
    const turns = [0, 90, 180, 270], turn = field.rotate ?? 0;
    row("Turn", select("rotate", (turns.includes(turn) ? turns : [...turns, turn]).map((a) => [a, a]), turn, (v) => Number(v) || null));
    const columns = C.layoutColumns(layout);
    row("Show only if", select("showIf", [["", "always"], ...columns.map((c) => [c, c])], field.showIf || ""));
    const inFrame = select("frame", FRAME_CHOICES, F.panelKind(field), (kind) => (kind === F.panelKind({ ...field, frame: null }) ? "" : kind));
    inFrame.title = "What this field is in a frame that an image model draws";
    const looks = textInput("frameWords", "Words for the image model that draws the frame, such as: a parchment name plate");
    looks.value = textOnly(field.frameWords);
    looks.maxLength = F.MOST_FRAME_WORDS;
    const looksRow = [el("span", "", "What it looks like"), looks];
    const showInFrame = () => {                             // the default follows the kind, and "fit" of a picture
      const panel = F.panelKind(field);
      inFrame.value = panel;
      looks.placeholder = F.PANEL_WORDS[panel] ?? "";
      for (const part of looksRow) part.hidden = panel === "none";
    };
    for (const box of [inFrame, fitBox]) box?.addEventListener("change", showInFrame);
    showInFrame();
    row("In the frame", inFrame);
    rows.push(...looksRow);
    row("", four(this.button("Duplicate", "A copy of this field beside it", () => this.copyField()),
      this.button("Remove this field", "", () => this.removeField())));
    this.settings.replaceChildren(...rows);
  }

  /**
   * The three numbers of a field's placing, as [[word, numberField], ...]. They are all empty while the field has none; one number
   * brings the defaults into the others, and when the last one is emptied the field has none again.
   */
  placeInputs(field) {
    const read = () => C.parsePlace(field.place) ?? [null, null, null];
    let numbers = read();
    const setPlace = (place) => this.edit(() => { if (place) field.place = place; else delete field.place; }, "typing");
    const showOthers = (i) => inputs.forEach(([, input], k) => { if (k !== i) input.show(); });
    const input = (word, title, low, high, i) => {
      const box = this.numberInput(title, {
        read: () => numbers[i], format: (number) => (number === null ? "" : String(number)),
        parse: (text) => (/^[ \t\u00a0]*$/.test(text) ? NaN : C.parseNumber(text)),            // NaN: emptied, which is allowed
        allowed: (number) => Number.isNaN(number) || (number >= low && number <= high),
        take: (number) => {
          const typed = C.typedPlace(numbers, i, Number.isNaN(number) ? null : number);
          numbers = typed.numbers;
          setPlace(typed.place);
          showOthers(i);
        },
        held: () => field.place, putBack: (place) => { setPlace(place); numbers = read(); showOthers(i); },
      });
      box.el.placeholder = C.DEFAULT_PLACE[i];
      box.el.addEventListener("change", () => { if (!box.el.classList.contains("bad")) box.show(); });          // the whole percent that is kept
      box.show();
      return [word, box];
    };
    const where = "0 to 100 %, as background-position in CSS. Empty: ", standard = C.DEFAULT_PLACE;
    const inputs = [
      input("across", `The part of the picture its box shows: 0 is the left end, 100 the right end. ${where}${standard[0]}`, 0, 100, 0),
      input("down", `0 is the top of the picture, 100 its bottom. ${where}${standard[1]}`, 0, 100, 1),
      input("zoom", `100 to ${C.MOST_ZOOM} %; at 100 the picture just covers its box. Empty: ${standard[2]}`, 100, C.MOST_ZOOM, 2),
    ];
    return inputs;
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
      frame = requestAnimationFrame(() => { this.drawCard(); this.showBox(); });
    };
    const end = (ev) => {
      if (ev.pointerId !== id) return;
      cancelAnimationFrame(frame);
      for (const [type, run] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) this.card.removeEventListener(type, run);
      if (field.box.some((v, i) => v !== start[i])) this.changed();
    };
    for (const [type, run] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) this.card.addEventListener(type, run);
  }

  showBox() {
    for (const input of this.boxInputs) input.show();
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
      editor.readSizes();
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
        this._cardLayoutEditor?.readSizes();
      });
    });

    // A Deckbuilder was wired to this node or taken off.
    chainCallback(nodeType.prototype, "onConnectionsChange", function () {
      setTimeout(() => this._cardLayoutEditor?.takeSample(), 0);
    });
  },
});
