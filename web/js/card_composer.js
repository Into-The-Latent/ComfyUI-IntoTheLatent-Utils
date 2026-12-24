/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The ITL Card Composer's part of the page: the support bar as the first thing on the node, a size that gives the deck text
 * room, and the report of the last run as the last thing. The cards themselves are made by a run (nodes/card_nodes.py) and shown
 * by ComfyUI's own picture preview.
 *
 * The report has a line for every card that was made: its file, and what is wrong with it. A click on a line chooses that card in
 * the ITL Card Deckbuilder wired into `deck`, which hears of every run from here (node._cardTakeReport). The report comes as
 * `itl_card_report`, one JSON text: { layout, pictures, wired, folder, saved, seconds, notes, cards: [{ index, label, file, stamp, warnings }] }.
 * `layout` and `pictures` are the stamps of what the run was made with, `wired` has the names of the inputs `art` and `frame` that had a
 * picture. A run of fewer cards than the deck has adds `stamps` and `files`, of every card of the deck: the lines of the others stay as
 * long as they still hold (linesAfter in web/js/card_core.js).
 */
import { addMiddleClickPan, addWheelPassthrough, chainCallback } from "./utility.js";
import { supportBar } from "./card_support.js";
import { linesAfter } from "./card_core.js";
import { deckbuilderOf, deckbuildersOf, memory } from "./card_deckbuilder.js";
import { el, injectStyle, isFontMissing, lookForFonts } from "./card_ui.js";
import { flowOf, isRoot } from "./ideogram4_prompt_builder.js";
const { app } = window.comfyAPI.app;

const NODE_ID = "ITLCardComposer";
const DEFAULT_WIDTH = 380;
const DEFAULT_HEIGHT = 320;         // about eight lines of the deck text
const BAR_HEIGHT = 30;
const LIST_HEIGHT = 170;            // of the lines of the report, at most: a longer list scrolls
const LINE_HEIGHT = 27;             // of the report before the first run
const LEAST_WIDTH = 100;            // a node that was just built has none yet, and a line of one letter a row is very high
export const EDGE = 14;             // what the old node design leaves free around a part of the page
const MOST_LINES = 300;             // that are built at once
const PREVIEW = "$$canvas-image-preview";       // ComfyUI's own widget with the made pictures

const FONT = `-apple-system,"Segoe UI",Roboto,sans-serif`;
injectStyle("itl-card-composer-style", `
  .itl-card-report{width:100%;box-sizing:border-box;font:12px/1.4 ${FONT};color:#999}
  .itl-card-report-in{display:flex;flex-direction:column;gap:4px;padding:4px 0 6px}
  .itl-card-report-list{max-height:${LIST_HEIGHT}px;overflow:auto;overscroll-behavior:contain;outline:none}
  .itl-card-report-line{display:block;box-sizing:border-box;width:100%;margin:0;padding:2px 6px;background:none;border:0;border-radius:4px;
    color:#8fd18f;font:12px/1.4 ${FONT};text-align:left;overflow-wrap:anywhere;cursor:default}
  .itl-card-report-line.warn{color:#f0c674}
  .linked .itl-card-report-line{cursor:pointer}
  .linked .itl-card-report-line:hover{background:#3a3a3a}
  .itl-card-report-line:focus-visible{outline:1px solid #e0a030;outline-offset:-1px}
  .itl-card-report-note{padding:2px 6px;color:#e0a030;overflow-wrap:anywhere}
  .itl-card-report-list .itl-card-btn{margin:4px 6px}
  .itl-card-report-end{padding:0 6px;overflow-wrap:anywhere}
`);

// ---------- what a part of the page needs that stands under the pictures of a run (also used by web/js/card_print.js) ----------
/** A list that scrolls, for the lines of a report. */
export function scrollingList() {
  const list = el("div", "itl-card-report-list");
  // ComfyUI's new node design leaves the wheel to an element with this mark that holds the focus. In the old one the list scrolls
  // first, and the canvas zooms where the list is at its end.
  list.dataset.captureWheel = "true";
  list.tabIndex = -1;
  list.addEventListener("pointerdown", (e) => { if (!e.target.closest("button,a")) list.focus({ preventScroll: true }); });
  list.addEventListener("wheel", (e) => {
    const { scrollTop, clientHeight, scrollHeight } = list;
    if (!e.ctrlKey && (e.deltaY < 0 ? scrollTop > 0 : e.deltaY > 0 && scrollTop + clientHeight < scrollHeight - 1)) e.stopPropagation();
  }, { passive: true });
  return list;
}

/** The support bar as the first thing on a node. */
export function addSupportBar(node) {
  const { el: barEl } = supportBar(node);
  addWheelPassthrough(barEl);
  addMiddleClickPan(barEl);
  const bar = node.addDOMWidget("card_support", "bar", barEl, {
    serialize: false, getMinHeight: () => BAR_HEIGHT, getMaxHeight: () => BAR_HEIGHT,
  });
  node.widgets.splice(node.widgets.indexOf(bar), 1);
  node.widgets.unshift(bar);
}

/** Put a part of the page on a node, as its last widget and as high as `inner`, the one thing in `root`. `height` is that of the start. */
export function addFittingWidget(node, name, root, inner, height) {
  addWheelPassthrough(root);
  addMiddleClickPan(root);
  const widget = node.addDOMWidget(name, "report", root, {          // the height is never 0: the widget would then take all the room there is
    serialize: false, getMinHeight: () => height + EDGE, getMaxHeight: () => height + EDGE,
  });
  widget.serialize = false;                     // a workflow keeps no empty value for it, which an input added later would get
  const watch = new ResizeObserver(() => {
    const { offsetWidth: width, offsetHeight: now } = inner;
    if (width < LEAST_WIDTH || !now || now === height) return;
    height = now;
    node.setDirtyCanvas?.(true, true);          // a node without the room for it grows when it is drawn
  });
  watch.observe(inner);
  chainCallback(node, "onRemoved", () => watch.disconnect());
  return widget;
}

/**
 * Hear of every run of a node. ComfyUI does not always call node.onExecuted for a run that was over at once, but the message is
 * there. The ids of a subgraph are others, so there it is left to onExecuted.
 */
export function onRunOf(node, take) {
  const onRun = ({ detail }) => {
    const isMine = isRoot(node.graph) && String(detail?.node) === String(node.id) && (detail.workflow_id ?? flowOf(node)) === flowOf(node);
    if (isMine) take(detail.output);
  };
  app.api.addEventListener("executed", onRun);
  chainCallback(node, "onRemoved", () => app.api.removeEventListener("executed", onRun));
}

/**
 * ComfyUI puts its preview behind the last widget when the first pictures are there; `mine` goes under it. In the new node design the
 * preview is no widget and has its place under all of them.
 */
export function keepUnderPreview(node, mine) {
  const { widgets } = node, at = widgets?.indexOf(mine) ?? -1;
  if (at < 0 || widgets.findIndex((w) => w.name === PREVIEW) < at) return;
  widgets.push(...widgets.splice(at, 1));
  node.setDirtyCanvas?.(true, true);
}

const reports = memory();

/** The report of a run as an object, or null for anything else. */
function readReport(output) {
  try {
    const report = JSON.parse(output.itl_card_report[0]);
    return Array.isArray(report.cards) && Array.isArray(report.notes) ? report : null;
  } catch { return null; }
}

class ReportList {
  constructor(node) {
    Object.assign(this, { node, last: null, lines: [], isWhole: false });
    this.root = el("div", "itl-card-report");
    this.inner = el("div", "itl-card-report-in");
    this.list = scrollingList();
    this.gone = el("div", "itl-card-report-note");          // what a click on a line has to say
    this.end = el("div", "itl-card-report-end");
    this.inner.append(this.list, this.gone, this.end);
    this.root.append(this.inner);
    this.draw();
  }

  /** A run is over. The Deckbuilder hears of it too. */
  takeRun(output) {
    const report = readReport(output);
    if (!report) return;
    this.isWhole = false;
    this.lines = linesAfter(this.last && { folder: this.last.folder, cards: this.lines }, report);
    this.last = report;
    reports.keep(this.node, { last: this.last, lines: this.lines });
    this.draw();
    for (const deckNode of deckbuildersOf(this.node)) deckNode._cardTakeReport?.(report, this.node);
    if (report.notes.length || isFontMissing()) lookForFonts();                 // a font may have been put into its folder by hand, or taken out
  }

  /** The node was built anew by an undo: the report of its last run is still the one that counts. */
  recall() {
    Object.assign(this, reports.of(this.node));
    this.draw();
  }

  line({ index, label, file, stamp, warnings }) {
    const reasons = warnings.map((w) => w.message).join(", "), name = this.last.folder ? file : label;
    const b = el("button", `itl-card-report-line${reasons ? " warn" : ""}`, reasons ? `\u26a0 ${name}: ${reasons}` : `\u2713 ${name}`, `Card ${index + 1}: ${label}`);
    b.addEventListener("click", () => this.sayGone(deckbuilderOf(this.node)?._cardShow?.(index, stamp) === false));
    return b;
  }

  sayGone(isGone) {
    this.gone.textContent = isGone ? "That card is not in the deck any more." : "";
    this.gone.style.display = isGone ? "" : "none";
  }

  draw() {
    const { last, list, lines } = this, scroll = list.scrollTop;
    this.showLink();
    this.sayGone(false);
    list.style.display = last ? "" : "none";
    if (!last) { this.end.textContent = "Run to make the cards."; return; }
    const shown = this.isWhole ? lines : lines.slice(0, MOST_LINES), more = el("button", "itl-card-btn", `Show all ${lines.length}`);
    more.addEventListener("click", () => { this.isWhole = true; this.draw(); });
    list.replaceChildren(...shown.map((card) => this.line(card)), ...(shown.length < lines.length ? [more] : []),
      ...last.notes.map((note) => el("div", "itl-card-report-note", note)));
    list.scrollTop = scroll;
    this.end.textContent = last.saved ? `Saved ${last.saved} card${last.saved === 1 ? "" : "s"} to output/${last.folder}`
      : "Nothing was saved: save_to is empty.";
  }

  /** Whether a click on a line has a Deckbuilder to go to. */
  showLink() { this.root.classList.toggle("linked", deckbuilderOf(this.node) !== null); }
}

app.registerExtension({
  name: "ITL.CardComposer",

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData?.name !== NODE_ID) return;

    chainCallback(nodeType.prototype, "onNodeCreated", function () {
      const node = this;
      addSupportBar(node);
      const report = node._cardReport = new ReportList(node);
      node._cardReportWidget = addFittingWidget(node, "card_report", report.root, report.inner, LINE_HEIGHT);
      onRunOf(node, (output) => report.takeRun(output));

      // Only a new node: a loaded or pasted one keeps its saved size.
      requestAnimationFrame(() => {
        if (!node._itlCardConfigured) node.setSize([DEFAULT_WIDTH, Math.max(node.size[1], DEFAULT_HEIGHT)]);
      });
    });

    chainCallback(nodeType.prototype, "onConfigure", function () {
      this._itlCardConfigured = true;
      this._cardReport?.recall();
    });

    chainCallback(nodeType.prototype, "onExecuted", function (message) { this._cardReport?.takeRun(message); });

    chainCallback(nodeType.prototype, "onConnectionsChange", function () {
      this._cardReport?.showLink();
      deckbuilderOf(this)?._cardRedraw?.();         // a picture wired into art or frame is one that no card has to have
    });

    chainCallback(nodeType.prototype, "onDrawBackground", function () { keepUnderPreview(this, this._cardReportWidget); });
  },
});
