/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The ITL Card Print Sheet's part of the page. The pages and the files are made by a run (nodes/card_nodes.py, nodes/card_print.py) and
 * the pages are shown by ComfyUI's own picture preview. Around that the node has
 *   - the support bar, a colour picker beside `mark_colour`, and only those inputs that count: the sides of the paper with the paper
 *     "Custom", the name of a single card with `save_cards`;
 *   - a sketch of one page: the cards as numbered boxes, the cut marks at their places, the margin as a dotted line. No card is drawn. The
 *     places are worked out in web/js/card_core.js ("the print sheet"), as Python does it. What it is drawn from is the Layout, the
 *     Deckbuilder and the Composer wired into the node, and its own inputs;
 *   - "Make the print sheet", which runs this node and what it needs, and nothing else of the workflow;
 *   - the files of the last run as links, under the preview. They come as `itl_card_print`, one JSON text: { folder, files, per_page, pages,
 *     back_pages, landscape, cards, deck_cards, on_sheets, notes }.
 */
import { chainCallback } from "./utility.js";
import * as C from "./card_core.js";
import { addFittingWidget, addSupportBar, keepUnderPreview, onRunOf, scrollingList } from "./card_composer.js";
import { deckbuilderOf, isAsleep, keepStep, memory, runAlone, saidOfWrongWire, serverNames, sheetSources, sourceBehind, wrongLayoutWire } from "./card_deckbuilder.js";
import { el, injectStyle, statusLine } from "./card_ui.js";
import { downstreamNodes, flowOf, isRoot } from "./ideogram4_prompt_builder.js";
const { app } = window.comfyAPI.app;

const NODE_ID = "ITLCardPrintSheet";
const NEVER = 2, BYPASS = 4;            // the modes of a node that does not run
const DEFAULT_WIDTH = 400;
const LONG_SIDE = 330;                  // px of the longer side of the sketch
const COLOUR_HEIGHT = 28, SKETCH_HEIGHT = 420, FILES_HEIGHT = 27;             // of the parts until they are measured
const LOOK = 300;                       // ms between two looks at what the sketch is drawn from
const MOST_BOXES = 1000;                // cards of a page that are drawn one by one
const MOST_NOTES = 4;                   // of the sketch; a run says all of them
const MOST_FILES = 300;                 // lines that are built at once
const INPUTS = ["paper", "paper_width_mm", "paper_height_mm", "margin_mm", "gap_mm", "cut_marks", "mark_length_mm", "mark_width_mm", "mark_colour",
  "backs", "save_pdf", "save_pages", "save_cards", "file_name"];              // what the sketch and its words are made from
const PLACES = ["file_name", "card_file_name"];         // of the files: the sketch itself does not show them
const MAKING = "The print sheet is being made.", WAITING = "ComfyUI was still sending another run. This one waits in line behind it.";
const WITH_BACKS = "a back page after each page", WITH_BLEED = "with bleed";
const SVG = "http://www.w3.org/2000/svg";

injectStyle("itl-card-print-style", `
  .itl-card-print{width:100%;box-sizing:border-box;font:12px/1.45 -apple-system,"Segoe UI",Roboto,sans-serif;color:#bbb}
  .itl-card-print-in{display:flex;flex-direction:column;gap:6px;padding:2px 0 4px}
  .itl-card-print-colour{display:flex;align-items:center;gap:8px;padding:0 8px}
  .itl-card-print-colour input{flex:none;width:44px;height:20px;padding:0;border:1px solid #555;border-radius:4px;background:none;cursor:pointer}
  .itl-card-print-nav{display:flex;align-items:center;justify-content:center;gap:8px}
  .itl-card-print svg{display:block;margin:0 auto;max-width:100%;height:auto;background:#fff;box-shadow:0 1px 6px #0008}
  .itl-card-print-note{color:#e0a030;overflow-wrap:anywhere}
  .itl-card-print .itl-card-btn{padding:6px 9px}
  .itl-card-print-nav .itl-card-btn{padding:2px 9px}
  .itl-card-report-line a{color:#8fb8ff}
`);

const counted = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const widgetOf = (node, name) => node?.widgets?.find((w) => w.name === name);
const isLinked = (node, name) => Boolean(node?.inputs?.some((i) => i.name === name && i.link != null));
const failed = (result) => result.ok === false;

// ---------- the sketch of a page ----------
/**
 * Which pictures come into `cards`: { made }, the number of each in the deck of the Composer; { wrong }, the sentence of a run that makes
 * none; or { reason }, why nobody knows it here. They are counted only along the plain way: an ITL Card Composer, straight or through
 * reroutes, with a Deckbuilder at its `deck`, both of them running, and none of the inputs that count through a wire.
 */
function picturesFor(composer) {
  if (!composer) return { reason: "the pictures in cards do not come straight from an ITL Card Composer" };
  const deckNode = deckbuilderOf(composer), cards = deckNode?._cardDeck?.cards;
  if ([composer, deckNode].some((n) => n && [NEVER, BYPASS].includes(n.mode))) return { reason: "a node in front of this one is muted or bypassed" };
  if (cards?.length === 0) return { wrong: "The deck has no cards yet." };
  const wired = ["make", "card_number", "edge"].find((name) => isLinked(composer, name));
  if (wired) return { reason: `${wired} of the Composer comes through a wire` };
  if (!cards) return { reason: "the deck of the Composer cannot be seen from here" };
  const made = C.selectCards(cards, widgetOf(composer, "make").value, widgetOf(composer, "card_number").value);
  return failed(made) ? { wrong: made.error } : { made: made.map(([index]) => index + 1) };
}

/**
 * What the sketch shows, worked out from the values of the inputs and from what is wired, or { missing } with a sentence. `made` has the
 * numbers of the pictures that come into `cards`, or null when they are not known. `deck` are the cards of the deck wired into the node, or
 * null. `cards` of the plan is what lies on the sheets: the numbers of the cards, or null.
 */
function planOf({ size, wrong, made, deck, hasBleed, hasBack, isLayoutLinked, wrongWire, values: v }) {
  if (wrongWire) return { missing: `${saidOfWrongWire(wrongWire)}.` };
  if (!size) {
    return { missing: isLayoutLinked ? "The layout behind this wire cannot be seen from here, so there is no sketch. A run works all the same."
      : "Wire the ITL Card Layout into layout to see a page here." };
  }
  if (wrong) return { missing: wrong };
  const { width_mm: cardW, height_mm: cardH, bleed_mm } = size, bleed = hasBleed ? bleed_mm : 0, notes = [];
  const gap = C.gridNote({ size }, hasBleed, C.printNumber("gap_mm", v.gap_mm));
  if (failed(gap)) return { missing: gap.error };
  const grid = C.printGrid(...C.paperSize(v.paper, v.paper_width_mm, v.paper_height_mm), cardW, cardH, gap[0], v.margin_mm);
  if (failed(grid)) return { missing: grid.error };
  let cards = null;
  if (made) {
    const order = C.sheetOrder(made.length, deck);
    if (failed(order)) return { missing: order.error };
    cards = order[0].map((i) => made[i]);
    notes.push(...order[1]);
  }
  const colour = C.parseColour(v.mark_colour);
  notes.push(...[gap[1], C.marksNote(grid, v.cut_marks, v.mark_length_mm, v.margin_mm, bleed),
    failed(colour) && "mark_colour is no colour: write it as #rrggbb, for example #000000.",
    v.backs === WITH_BACKS && !hasBack && 'Back pages need a picture: wire one into "back", or choose "no back pages".',
    // The sentence of the run. With save_cards the back is saved once, so it is used.
    v.backs !== WITH_BACKS && hasBack && !v.save_cards && 'A picture is wired into "back", but "backs" says "no back pages": no back page is made.'].filter(Boolean));
  return { grid, cardW, cardH, bleed, cards, notes, hasBacks: v.backs === WITH_BACKS, colour: failed(colour) ? "#000000" : `rgb(${colour.slice(0, 3).join(",")})`,
    margin: C.printNumber("margin_mm", v.margin_mm),
    marks: C.cutMarks(grid, cardW, cardH, v.cut_marks, v.mark_length_mm, v.mark_width_mm, v.margin_mm, bleed) };
}

function shape(tag, attributes, text) {
  const e = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) e.setAttribute(name, value);
  if (text != null) e.textContent = text;
  return e;
}

const box = ([x, y, width, height], look) => shape("rect", { x, y, width, height, ...look });

/** One page of a plan as a drawing in mm. `numbers` are those of its cards, in the order of the places; with null every place is an empty box. */
function drawPage({ grid, cardW, cardH, bleed, margin, marks, colour }, numbers, isBack) {
  const [width, height] = grid.paper, px = Math.max(width, height) / LONG_SIDE;         // mm that are one pixel of the sketch
  const page = shape("svg", { viewBox: `0 0 ${width} ${height}`, width: width / px, height: height / px, class: "itl-card-print-page" });
  const line = { fill: "none", "stroke-width": px };
  const places = !numbers ? grid.places : isBack ? C.mirrorPlaces(grid, numbers.length) : grid.places.slice(0, numbers.length);
  if (places.length > MOST_BOXES) {             // too small to see one by one
    const [left, top] = grid.places[0], [right, bottom] = [grid.xs.at(-1), grid.ys.at(-1)];
    page.append(box([left, top, right - left, bottom - top], { fill: "#dfe3ea", stroke: "#8a93a3", "stroke-width": px }));
    return page;
  }
  // A mark thinner than a pixel is drawn one pixel wide, around the same middle.
  page.append(...marks.map(([x, y, w, h]) => {
    const wide = Math.max(w, px), high = Math.max(h, px);
    return box([x - (wide - w) / 2, y - (high - h) / 2, wide, high], { fill: colour, class: "mark" });
  }));
  if (margin > 0) {
    page.append(box([margin, margin, width - 2 * margin, height - 2 * margin], { ...line, stroke: "#9aa3b2", "stroke-dasharray": `${px} ${3 * px}`, class: "margin" }));
  }
  const look = { fill: isBack ? "#d8cfe6" : "#dfe3ea", stroke: "#8a93a3", "stroke-width": px };
  places.forEach(([x, y], i) => {
    if (bleed) page.append(box([x - bleed, y - bleed, cardW + 2 * bleed, cardH + 2 * bleed], { fill: isBack ? "#ebe6f2" : "#eef0f4", class: "bleed" }));
    page.append(box([x, y, cardW, cardH], { ...look, class: "card" }));
    if (!numbers) return;
    page.append(shape("text", { x: x + cardW / 2, y: y + cardH / 2, "font-size": Math.min(cardW, cardH) * 0.32, "text-anchor": "middle",
      "dominant-baseline": "central", fill: "#4a5160", "font-family": "sans-serif" }, numbers[i]));
  });
  return page;
}

/** The node in the graph of `node` that an id of ComfyUI's server names, or undefined; a node in a subgraph has the ids that lead to it in front. */
function namedNode(node, id) {
  const path = String(id ?? "").split(":");
  const depth = serverNames(node).map((name) => name.split(":").slice(0, -1)).find((before) => before.every((part, i) => part === path[i]))?.length;
  return depth === undefined ? undefined : node.graph.nodes.find((n) => String(n.id) === path[depth]);
}

/**
 * The line under the button. It says that the print sheet is being made for as long as a run that was asked for here waits or works, so the
 * runs are counted: a run that fails, is stopped or is taken out of ComfyUI's queue brings no report.
 */
class RunLine {
  constructor(node, parent) {
    Object.assign(this, { node, status: statusLine(parent), runs: 0, sending: 0, words: "", kind: "", line: MAKING });
    const onEnd = ({ detail }) => {
      const named = (detail?.workflow_id ?? flowOf(node)) === flowOf(node) ? namedNode(node, detail?.node_id) : null;
      if (named && (named === node || downstreamNodes(named).includes(node))) this.count(-1);
    };
    // Nothing is left in the queue. A press that is just being sent is not in it yet.
    const onStatus = ({ detail }) => { if (detail?.exec_info?.queue_remaining === 0) this.count(Math.min(0, this.sending - this.runs)); };
    const heard = [["execution_error", onEnd], ["execution_interrupted", onEnd], ["status", onStatus]];
    for (const [type, listener] of heard) app.api.addEventListener(type, listener);
    chainCallback(node, "onRemoved", () => { for (const [type, listener] of heard) app.api.removeEventListener(type, listener); });
  }

  /** What a press has to say; it stands until the next press or report. */
  say(words, kind = "") {
    Object.assign(this, { words, kind });
    this.show();
  }

  count(change) {
    this.runs = Math.max(0, this.runs + change);
    this.show();
  }

  show() { this.status.say([this.words, this.runs ? this.line : ""].filter(Boolean).join(" "), this.words ? this.kind : ""); }

  /** The report of a run is there. */
  report() {
    this.words = "";
    this.count(-1);
  }

  /** Ask ComfyUI for a run. It counts from the press on: a short one may be over before ComfyUI's answer is here. */
  async send(ask) {
    this.sending++;
    Object.assign(this, { words: "", line: MAKING });
    this.count(1);
    try {
      const outcome = await ask();
      if (outcome === "busy") this.line = WAITING;
      if (outcome !== "refused") { this.show(); return; }
      this.words = "ComfyUI did not take the run. Its message says why.";
    } catch (e) { this.words = `The print sheet could not be queued: ${e.message}`; } finally { this.sending--; }
    this.kind = "error";
    this.count(-1);
  }
}

class Sketch {
  /** `beforeLook` is called before every look at the values. */
  constructor(node, beforeLook) {
    Object.assign(this, { node, beforeLook, at: 0, pages: 1, look: "", plan: null });
    this.root = el("div", "itl-card-print");
    this.inner = el("div", "itl-card-print-in");
    this.root.append(this.inner);
    this.nav = el("div", "itl-card-print-nav");
    this.pageText = el("span");
    const turn = (words, title, by) => {
      const b = el("button", "itl-card-btn", words, title);
      b.addEventListener("click", () => { this.at = (this.at + by + this.pages) % this.pages; this.draw(); });      // from the last page on to the first
      return b;
    };
    this.nav.append(turn("\u25c0", "The page before", -1), this.pageText, turn("\u25b6", "The next page", 1));
    this.page = el("div");
    this.words = el("div");
    this.run = el("button", "itl-card-btn", "\u25b6 Make the print sheet", "Runs this node and what it needs, and nothing else of the workflow");
    this.run.addEventListener("click", () => this.make());
    this.inner.append(this.nav, this.page, this.words, this.run);
    this.status = new RunLine(node, this.inner);
    this.see();
    // The layout, the deck and the settings of the Composer change in other nodes, and an undo or another extension sets a value without a
    // word. So the node looks, and draws only when something that counts is another than before.
    const timer = setInterval(() => { if (!document.hidden) this.see(); }, LOOK);
    chainCallback(node, "onRemoved", () => clearInterval(timer));
  }

  /** Draw again when what the sketch shows has changed. */
  see() {
    this.beforeLook();
    const { node } = this, { layoutNode, composer } = sheetSources(node), { made = null, wrong = "", reason = "" } = picturesFor(composer);
    const values = Object.fromEntries(INPUTS.map((name) => [name, widgetOf(node, name)?.value]));
    // What comes from a muted node is nothing, as if no wire were there. A bypassed one hands on what comes into itself.
    const isThere = (name) => isLinked(node, name) && sourceBehind(node, name)?.mode !== NEVER, isPassed = (name) => sourceBehind(node, name)?.mode === BYPASS;
    const deck = isThere("deck") && !isPassed("deck") ? deckbuilderOf(node)?._cardDeck ?? null : null, isDeckHidden = isThere("deck") && !deck;
    // A bypassed node at `back` counts as none, as a muted one: a Load Image hands nothing on. The back never changes the number of pages.
    const unseen = reason || (isDeckHidden ? "the deck wired into this node cannot be seen from here" : "");
    const isEdgeWired = isLinked(composer, "edge");
    const from = { size: layoutNode?._cardLayout?.size ?? null, wrong, made: unseen ? null : made, reason: unseen, isEdgeWired, isDeckHidden,
      hasBleed: !isEdgeWired && widgetOf(composer, "edge")?.value === WITH_BLEED, hasBack: isThere("back") && !isPassed("back"), isLayoutLinked: isLinked(node, "layout"), wrongWire: wrongLayoutWire(node), values,
      linked: [...INPUTS, "card_file_name"].filter((name) => isLinked(node, name)), deckName: deck?.name ?? "" };
    const copies = deck?.cards.map((card) => C.cellText(card, "copies")) ?? null, look = JSON.stringify([from, copies]);
    if (look === this.look) return;
    Object.assign(this, from, { look });
    this.plan = planOf({ ...from, deck: copies?.map((text) => ({ copies: text })) ?? null });
    this.draw();
  }

  draw() {
    const { plan } = this, { grid, cards, hasBacks } = plan, perPage = grid?.places.length;
    const fronts = cards ? C.pageCount(cards, perPage) : 1, isEmpty = Boolean(plan.missing), pages = fronts * (hasBacks ? 2 : 1);
    const wired = this.wiredLine(), last = wired ? [el("div", "", wired)] : [];
    this.nav.style.display = !isEmpty && pages > 1 ? "" : "none";
    this.page.style.display = isEmpty ? "none" : "";
    if (isEmpty) {
      this.page.replaceChildren();
      this.words.replaceChildren(el("div", "itl-card-print-note", plan.missing), ...last);
      return;
    }
    this.pages = pages;
    this.at = Math.min(this.at, pages - 1);
    const isBack = hasBacks && this.at % 2 === 1, front = hasBacks ? Math.floor(this.at / 2) : this.at;
    this.pageText.textContent = `Page ${this.at + 1}${cards ? ` of ${pages}` : ""}${isBack ? ", the backs" : ""}`;
    this.page.replaceChildren(drawPage(plan, cards && cards.slice(front * perPage, (front + 1) * perPage), isBack));
    const shown = plan.notes.slice(0, MOST_NOTES), more = plan.notes.length - shown.length;
    this.words.replaceChildren(el("div", "", this.countLine(fronts)), el("div", "itl-card-hint", this.saveLine(pages)), ...last,
      ...shown.map((note) => el("div", "itl-card-print-note", note)), ...(more ? [el("div", "itl-card-print-note", `and ${counted(more, "more note")}`)] : []));
  }

  /** "9 cards a page, portrait. 60 cards make 7 pages and 7 pages of backs.", or why the number of pages is not known. */
  countLine(fronts) {
    const { grid: { places, paper: [width, height] }, cards, hasBacks } = this.plan, isAcross = width > height;
    const first = `${counted(places.length, "card")} a page, ${isAcross ? "landscape" : "portrait"}.`;
    const turn = hasBacks ? ` For the backs turn the paper over its ${isAcross ? "short" : "long"} side.` : "";
    if (!cards) {
      return `${first} The number of pages is not known: ${this.reason}.${this.isEdgeWired ? " With bleed the grid can be another one." : ""}${turn}`;
    }
    const made = hasBacks ? `${counted(fronts, "page")} and ${counted(fronts, "page")} of backs` : counted(fronts, "page");
    return `${first} ${counted(cards.length, "card")} ${cards.length === 1 ? "makes" : "make"} ${made}.${turn}`;
  }

  /** Says which of the values come through a wire: what a wire brings is known only in a run. */
  wiredLine() {
    const names = this.linked.filter((name) => !PLACES.includes(name));
    if (!names.length) return "";
    return names.length === 1 ? `${names[0]} comes through a wire: the sketch shows the value of this node, a run may differ.`
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} come through wires: the sketch shows the values of this node, a run may differ.`;
  }

  /** What a run will write. The names are cleaned by Python, so the list of files after a run is the one that counts. */
  saveLine(pages) {
    const { made, values: { save_pdf, save_pages, save_cards, file_name } } = this;
    if (!save_pdf && !save_pages && !save_cards) return "Nothing is saved. The pages still leave the node through pages.";
    if (this.linked.includes("file_name")) return "Where a run writes comes through a wire.";
    const typed = `${file_name ?? ""}`.trim().replaceAll("\\", "/").replace(/\.(pdf|png)$/i, ""), at = typed.lastIndexOf("/") + 1;
    const named = (text) => (this.isDeckHidden ? text : text.replaceAll("[deck]", C.slug(this.deckName) || "untitled")), stem = named(typed.slice(at));
    const cards = made ? counted(made.length, "card") : "a picture per card", back = this.hasBack ? ", and the back once" : "";
    const more = !made ? " and so on" : pages > 1 ? ` to ${stem}-${String(pages).padStart(2, "0")}.png` : "";
    const parts = [save_pdf && `${stem}.pdf`, save_pages && `${stem}-01.png${more}`,
      save_cards && `the folder ${stem}-cards/ with ${cards}${back}`].filter(Boolean);
    const names = save_cards && this.linked.includes("card_file_name") ? " The names of the single cards come through a wire." : "";
    return `A run writes into output/${named(typed.slice(0, at))}: ${parts.join("; ")}.${names}`;
  }

  async make() {
    const { node, status } = this, open = ["cards", "layout"].filter((name) => !isLinked(node, name));
    if (open.length) {
      status.say(`Wire ${open.map((name) => (name === "cards" ? "the ITL Card Composer into cards" : "the ITL Card Layout into layout")).join(" and ")} first.`, "warn");
      return;
    }
    if ([NEVER, BYPASS].includes(node.mode) || isAsleep(node)) { status.say("This node is muted or bypassed, or its subgraph is.", "warn"); return; }
    await status.send(() => runAlone([node], { save_pdf: widgetOf(node, "save_pdf").value }));
  }
}

// ---------- the files of the last run ----------
const sheets = memory();

/** The report of a run as an object, or null for anything else. */
function readReport(output) {
  try {
    const report = JSON.parse(output.itl_card_print[0]);
    return Array.isArray(report.files) && Array.isArray(report.notes) ? report : null;
  } catch { return null; }
}

/** The address of a file under ComfyUI's output folder. */
function outputUrl(file) {
  const at = file.lastIndexOf("/") + 1;
  return app.api.apiURL(`/view?filename=${encodeURIComponent(file.slice(at))}&subfolder=${encodeURIComponent(file.slice(0, Math.max(0, at - 1)))}&type=output`);
}

class FileList {
  constructor(node) {
    Object.assign(this, { node, last: null, isWhole: false });
    this.root = el("div", "itl-card-report");
    this.inner = el("div", "itl-card-report-in");
    this.list = scrollingList();
    this.end = el("div", "itl-card-report-end");
    this.inner.append(this.list, this.end);
    this.root.append(this.inner);
    this.draw();
  }

  takeRun(output) {
    const report = readReport(output);
    if (!report) return false;
    this.last = report;
    this.isWhole = false;
    sheets.keep(this.node, { last: report });
    this.draw();
    return true;
  }

  /** The node was built anew by an undo: its last run is still the one that counts. */
  recall() {
    Object.assign(this, sheets.of(this.node));
    this.draw();
  }

  line(file) {
    const line = el("div", "itl-card-report-line", "\u2713 "), link = el("a", "", `output/${file}`, "Open this file in another tab");
    Object.assign(link, { href: outputUrl(file), target: "_blank", rel: "noopener", draggable: false });
    line.append(link);
    return line;
  }

  draw() {
    const { last, list } = this;
    list.style.display = last?.files.length || last?.notes.length ? "" : "none";
    if (!last) { this.end.textContent = "Run to make the pages."; return; }
    const shown = this.isWhole ? last.files : last.files.slice(0, MOST_FILES), more = el("button", "itl-card-btn", `Show all ${last.files.length}`);
    more.addEventListener("click", () => { this.isWhole = true; this.draw(); });
    list.replaceChildren(...last.notes.map((note) => el("div", "itl-card-report-note", note)), ...shown.map((file) => this.line(file)),
      ...(shown.length < last.files.length ? [more] : []));
    const made = `${counted(last.pages, "page")}${last.back_pages ? `, ${last.back_pages} of them backs` : ""}`;
    this.end.textContent = last.files.length ? `${made}. Saved ${counted(last.files.length, "file")} to output/${last.folder}`
      : `${made}. Nothing was saved: save_pdf, save_pages and save_cards are off.`;
  }
}

// ---------- the inputs ----------
/** A colour picker as a line under `mark_colour`. */
function addColourPicker(node) {
  const widget = widgetOf(node, "mark_colour"), root = el("div", "itl-card-print"), line = el("label", "itl-card-print-colour", "Pick the colour of the marks");
  const input = el("input");
  input.type = "color";
  line.prepend(input);
  root.append(line);
  const show = () => {
    const colour = C.parseColour(widget.value);
    if (!failed(colour)) input.value = `#${colour.slice(0, 3).map((part) => part.toString(16).padStart(2, "0")).join("")}`;
  };
  input.addEventListener("input", () => {
    widget.value = input.value;
    widget.callback?.(input.value);
    node.setDirtyCanvas?.(true, true);
  });
  input.addEventListener("change", keepStep);
  const mine = addFittingWidget(node, "card_print_colour", root, line, COLOUR_HEIGHT);
  node.widgets.splice(node.widgets.indexOf(mine), 1);
  node.widgets.splice(node.widgets.indexOf(widget) + 1, 0, mine);
  return show;
}

/** Show or hide an input. A hidden one keeps its value, and one with a wire stays: its socket would go with it. */
function setShown(node, name, isWanted) {
  const widget = widgetOf(node, name), isShown = isWanted || isLinked(node, name);
  if (!widget || isShown === !widget.hidden) return false;
  if (!isShown) widget.itlComputeSize = widget.computeSize;
  widget.hidden = !isShown;
  widget.computeSize = isShown ? widget.itlComputeSize : () => [0, -4];
  return true;
}

function showInputs(node) {
  const isCustom = widgetOf(node, "paper").value === C.CUSTOM_PAPER, before = node.computeSize()[1];
  const changed = [setShown(node, "paper_width_mm", isCustom), setShown(node, "paper_height_mm", isCustom),
    setShown(node, "card_file_name", Boolean(widgetOf(node, "save_cards").value))];
  if (!changed.includes(true)) return;
  if (!node._itlCardLoading) node.setSize([node.size[0], node.size[1] + node.computeSize()[1] - before]);
  node.setDirtyCanvas?.(true, true);
}

app.registerExtension({
  name: "ITL.CardPrintSheet",

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData?.name !== NODE_ID) return;

    chainCallback(nodeType.prototype, "onNodeCreated", function () {
      const node = this;
      addSupportBar(node);
      const showColour = addColourPicker(node), sketch = node._cardSheet = new Sketch(node, () => { showInputs(node); showColour(); });
      const files = node._cardSheetFiles = new FileList(node);
      addFittingWidget(node, "card_print", sketch.root, sketch.inner, SKETCH_HEIGHT);
      node._cardSheetFilesWidget = addFittingWidget(node, "card_print_files", files.root, files.inner, FILES_HEIGHT);
      node._cardSheetTake = (output) => { if (files.takeRun(output)) sketch.status.report(); };
      onRunOf(node, node._cardSheetTake);

      // Only a new node: a loaded or pasted one keeps its saved size.
      requestAnimationFrame(() => {
        if (!node._itlCardConfigured) node.setSize([Math.max(node.size[0], DEFAULT_WIDTH), node.computeSize()[1]]);
      });
    });

    chainCallback(nodeType.prototype, "onConfigure", function () {
      this._itlCardConfigured = true;
      this._cardSheetFiles?.recall();
      this._itlCardLoading = true;              // the saved size is the one with these inputs
      this._cardSheet?.see();
      this._itlCardLoading = false;
    });

    chainCallback(nodeType.prototype, "onExecuted", function (message) {
      if (!isRoot(this.graph)) this._cardSheetTake?.(message);          // elsewhere onRunOf hears of it: a report counts once
    });

    chainCallback(nodeType.prototype, "onDrawBackground", function () { keepUnderPreview(this, this._cardSheetFilesWidget); });
  },
});
