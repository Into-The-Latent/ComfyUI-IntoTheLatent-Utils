/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The editor of the ITL Card Deckbuilder node: the cards of a deck as blocks ("Cards") or as a table ("Table"), with the
 * chosen card drawn beside them (web/js/card_draw.js). Which columns there are, and how each is edited, follows the ITL
 * Card Layout wired into `layout`. The bar on top keeps decks as files (fileBar in web/js/card_ui.js), in itl/cards/decks/ of
 * ComfyUI's user folder, and reads and writes them as CSV; "Read from JSON" takes the cards from the node wired into `json_in`.
 * "Make this card" runs the ITL Card Composers behind the node for the chosen card, and nothing else of the workflow.
 *
 * The deck lives as JSON text in the hidden widget `deck_json`, which is what Python reads and what a workflow saves; every
 * change is written there at once. On the page, for the other card nodes:
 *   node._cardDeck                 the deck as an object, or null while the text in the widget cannot be read
 *   node._cardChosen               the place of the chosen card, from 0
 *   node._cardDeckChanged(reason)  call it after a change of that object: writes the widget and draws. With the reason
 *                                  "typing" the list is left alone, and what depends on all cards follows after a rest.
 *                                  With any other, or none, every card that is shown shows what the object holds now
 *   node._cardRedraw()             the wired layout has changed
 *   node._cardLayoutSaved(name, before)   its file has been saved as `name`; until then it was `before`
 *
 * A deck has up to 5,000 cards. The list is made of pieces of 40; a piece gets its cards when it comes into sight, and a card
 * that has been built is kept and moved, never built again, as long as the columns stay the same. A cell whose text has a line
 * break when its card is built is a text box, whatever its column is: a browser takes line breaks out of a one-line input.
 */
import { addMiddleClickPan, addWheelPassthrough, chainCallback, hideWidgetForGood } from "./utility.js";
import { supportBar } from "./card_support.js";
import * as C from "./card_core.js";
import { ask, claimKey, el, fileBar, injectStyle, isAsking, isTextField, loadFonts, starterDecks, statusLine } from "./card_ui.js";
import { drawCard, samplePictures } from "./card_draw.js";
import { downstreamNodes, flowOf, isRoot, rootGraph } from "./ideogram4_prompt_builder.js";
const { app } = window.comfyAPI.app;

const NODE_ID = "ITLCardDeckbuilder", LAYOUT_ID = "ITLCardLayout", COMPOSER_ID = "ITLCardComposer";
const NEVER = 2, BYPASS = 4;            // the modes of a node that does not run
const DECKS_DIR = "itl/cards/decks";
const MOST_MB = 20;                     // of a file with cards
const DEFAULT_WIDTH = 760, MIN_WIDTH = 620;
const DRAFT_WIDTH = 150;
const PIECE = 40;                       // cards that are built at a time
const REST = 150;                       // ms without a key until what depends on all cards follows
const LINE = 20, BOX_EDGE = 12;         // of a text box in px: the height of a line; its padding and border
const LINES = { cards: [5, 12], table: [3, 8] };                // of a text box: at least, and at most before it scrolls
const GUESSED_HEIGHT = { cards: 330, table: 84 };               // of a card that has not been built yet
const MOST_NAMED = 300;                 // characters of a text from a file in a line of the node

const FONT = `-apple-system,"Segoe UI",Roboto,sans-serif`;
injectStyle("itl-card-deck-style", `
  .itl-card-deck{width:100%;box-sizing:border-box;font:12px/1.4 ${FONT};color:#ddd}
  .itl-card-deck-in{display:flex;flex-direction:column;gap:7px;padding-bottom:6px}
  .itl-card-deck input,.itl-card-deck select,.itl-card-deck textarea{box-sizing:border-box;width:100%;min-width:0;background:#1e1e1e;
    color:#e6e6e6;border:1px solid #4b4b4b;border-radius:5px;font:13px/${LINE}px ${FONT};padding:4px 7px}
  .itl-card-deck input,.itl-card-deck select{height:30px}
  .itl-card-deck textarea{display:block;padding:5px 7px;resize:none;overflow-y:hidden}
  .itl-card-deck :is(input,select,textarea):focus{outline:none;border-color:#e0a030}
  .itl-card-deck-made{overflow-wrap:anywhere}
  .itl-card-deck-made .itl-card-btn{margin-left:7px;padding:1px 7px;white-space:normal;text-align:left;overflow-wrap:anywhere}
  .itl-card-deck-tools{display:flex;flex-wrap:wrap;align-items:center;gap:6px 9px}
  .itl-card-deck-tools input{flex:1 1 180px;width:auto}
  .itl-card-deck-views{display:flex}
  .itl-card-deck-views .itl-card-btn:first-child{border-radius:6px 0 0 6px}
  .itl-card-deck-views .itl-card-btn:last-child{border-radius:0 6px 6px 0;margin-left:-1px}
  .itl-card-deck .itl-card-btn.on{border-color:#e0a030;color:#e0a030;position:relative}
  .itl-card-deck-help{white-space:pre}
  .itl-card-deck-main{display:flex;flex-direction:column;gap:8px}
  .itl-card-deck-side{display:flex;gap:12px;align-items:flex-start}
  .itl-card-deck-pic{flex:none;width:${DRAFT_WIDTH}px}
  .itl-card-deck-about{min-width:0;overflow-wrap:anywhere}
  .itl-card-deck-about b{display:block;font-weight:600;color:#eee}
  .itl-card-deck-about div{color:#e0a030;font-size:11.5px;margin-top:4px}
  .itl-card-deck-main.table{flex-direction:row}
  .itl-card-deck-main.table .itl-card-deck-side{flex:none;width:${DRAFT_WIDTH}px;flex-direction:column;gap:6px}
  .itl-card-deck-main.table .itl-card-deck-side.none{width:110px}
  .itl-card-deck-list{position:relative;min-width:0;max-height:620px;overflow:auto;overscroll-behavior:contain;outline:none}
  .itl-card-deck-main.table .itl-card-deck-list{flex:1}
  .itl-card-deck-piece{display:flex;flex-direction:column;gap:8px;margin-bottom:8px}
  .itl-card-deck-card{position:relative;display:flex;gap:9px;padding:9px;background:#262625;border:1px solid #3d3d3b;border-radius:8px}
  .itl-card-deck-card.on{border-color:#e0a030;box-shadow:0 0 0 1px #e0a030 inset}
  .itl-card-deck-card.drag{opacity:.45}
  .itl-card-deck-card.over{border-color:#46b4e6;box-shadow:0 0 0 1px #46b4e6 inset}
  .itl-card-deck-left{flex:none;width:30px;display:flex;flex-direction:column;align-items:center;gap:7px}
  .itl-card-deck-no{min-width:22px;height:22px;box-sizing:border-box;padding:0 5px;border-radius:11px;background:#3a3a38;color:#aaa;
    font:600 11px/22px Consolas,monospace;text-align:center}
  .on>*>.itl-card-deck-no{background:#e0a030;color:#1a1a19}
  .itl-card-deck-grip{color:#777;font-size:16px;line-height:1;cursor:grab;user-select:none;padding:3px 6px}
  .itl-card-deck-grip:hover{color:#ccc}
  .itl-card-deck-cells{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:8px}
  .itl-card-deck-cell{flex:1 1 130px;min-width:100px}
  .itl-card-deck-cell[data-kind=icons]{flex:2 1 200px}
  .itl-card-deck-cell[data-kind=long]{flex:1 1 100%}
  .itl-card-deck-name{font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:#9a9;margin:0 0 3px;overflow:hidden;
    text-overflow:ellipsis;white-space:nowrap}
  .itl-card-deck-acts{flex:none;display:flex;gap:4px;align-items:flex-start}
  .itl-card-deck-acts .itl-card-btn{padding:3px 6px}
  .itl-card-deck table{border-collapse:separate;border-spacing:0;min-width:100%}
  .itl-card-deck th{position:sticky;top:0;z-index:1;background:#1f1f1e;text-align:left;padding:6px 5px 5px;border-bottom:1px solid #4b4b4b;max-width:320px}
  .itl-card-deck th .itl-card-deck-name{margin:0}
  .itl-card-deck td{padding:5px;vertical-align:top;border-bottom:1px solid #333}
  .itl-card-deck tr.on>td{background:#4a3b20;border-bottom-color:#e0a030;box-shadow:0 -1px 0 #e0a030}
  .itl-card-deck tr.on>td:first-child{box-shadow:0 -1px 0 #e0a030,2px 0 0 #e0a030 inset}
  .itl-card-deck td[data-kind]{min-width:120px}
  .itl-card-deck td[data-kind=icons]{min-width:150px}
  .itl-card-deck td[data-kind=long]{min-width:334px}
  .itl-card-deck-empty{padding:12px;text-align:center;color:#999;border:1px dashed #4b4b4b;border-radius:7px}
  .itl-card-deck-foot{display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}
  .itl-card-deck-row{display:flex;gap:7px}
  .itl-card-deck-row .itl-card-btn{flex:1;padding:6px 9px}
`);

// ---------- the nodes around a Deckbuilder ----------
/** The node wired into an input, or null. */
function sourceOf(node, inputName) {
  const link = node.inputs?.find((i) => i.name === inputName)?.link;
  if (link == null) return null;
  const { graph } = node, { links } = graph ?? {}, found = links?.get ? links.get(link) : links?.[link];
  return (found && graph.getNodeById(found.origin_id)) ?? null;
}

const isOfType = (node, id) => node?.type === id || node?.comfyClass === id;

/** The ITL Card Layout node wired into `layout`, or null. */
export function upstreamLayoutNode(node) {
  const source = sourceOf(node, "layout");
  return isOfType(source, LAYOUT_ID) ? source : null;
}

/** The layout object of the ITL Card Layout wired into "layout", or null: none is wired, or it cannot be read now. */
export const upstreamLayout = (node) => upstreamLayoutNode(node)?._cardLayout ?? null;

/** The Deckbuilders that take their layout from an ITL Card Layout node, nearest first. */
export const deckbuildersBehind = (layoutNode) => downstreamNodes(layoutNode)
  .filter((n) => isOfType(n, NODE_ID) && upstreamLayoutNode(n) === layoutNode);

/**
 * The ITL Card Composer nodes that make the cards of this node's "deck" output, without the muted and bypassed ones;
 * `resting` gives those instead. The deck may go through other nodes on its way; a Composer that hangs behind this node with
 * another deck is none of them.
 */
export function composersBehind(node, { resting = false } = {}) {
  const behind = downstreamNodes(node), isComposer = (n) => isOfType(n, COMPOSER_ID);
  return behind.filter((n) => {
    const source = isComposer(n) && [NEVER, BYPASS].includes(n.mode) === resting ? sourceOf(n, "deck") : null;
    return source === node || (behind.includes(source) && !isComposer(source));
  });
}

/** Whether a wire says which cards a Composer makes: what its widgets hold, or give in their place, does not count then. */
const isMadeByWire = (composer) => Boolean(composer.inputs?.some((i) => ["make", "card_number"].includes(i.name) && i.link != null));

/**
 * The names the server has for a node: its id, and in a subgraph the ids of the subgraph nodes that lead to it in front of
 * it, as in "6:3". There is one for every place where the subgraph is used and runs; `resting` counts the places whose
 * subgraph node is muted or bypassed too. None when the node cannot be found.
 */
function serverNames(node, { resting = false } = {}) {
  if (isRoot(node.graph)) return [String(node.id)];
  const names = [];
  const look = (graph, ids, within) => {
    for (const n of graph?.nodes ?? []) {
      const inner = n.isSubgraphNode?.() ? n.subgraph : null, path = [...ids, n.id];
      if (!inner || within.includes(inner) || (!resting && [NEVER, BYPASS].includes(n.mode))) continue;
      if (inner === node.graph) names.push([...path, node.id].join(":"));
      else look(inner, path, [...within, inner]);
    }
  };
  look(node.graph.rootGraph ?? rootGraph(), [], []);
  return names;
}

/** Whether a Composer sits only in subgraphs that are muted or bypassed: it is there, but no run reaches it. */
const isAsleep = (composer) => !serverNames(composer).length && serverNames(composer, { resting: true }).length > 0;

let making = Promise.resolve();         // one "Make this card" after the other: each sets widgets and puts them back

/**
 * Queue one run of some Composers for one card of their deck. For that run their widgets `make` and `card_number` give other
 * values to ComfyUI than they hold: the workflow itself does not change, so there is nothing in it to undo or to save, and
 * the next Run makes all cards again. Gives "made", or why it was not: "refused" by the server, or "busy", when ComfyUI was
 * still sending another run. Then this one waits in ComfyUI's line and cannot be taken out of it; the values are put back
 * before its turn, or the other run would get them too, so it makes what the Composer's own widgets say.
 */
function makeCard(composers, cardNumber) {
  const run = async () => {
    const wanted = { make: C.MAKE[1], card_number: cardNumber };
    const set = composers.flatMap((n) => n.widgets.filter((w) => Object.hasOwn(wanted, w.name)))
      .map((widget) => ({ widget, serializeValue: widget.serializeValue, afterQueued: widget.afterQueued }));
    let isAsked = false;                                    // whether ComfyUI has read a value for this run
    const putBack = () => { for (const { widget, ...before } of set.splice(0)) Object.assign(widget, before); };
    for (const { widget, afterQueued } of set) {
      widget.serializeValue = () => { isAsked = true; return wanted[widget.name]; };
      // ComfyUI calls it as soon as the run has been sent, before it works on the next one.
      widget.afterQueued = function (...args) { putBack(); return afterQueued?.apply(this, args); };
    }
    // By name, ComfyUI runs only what these nodes need; without a name for each of them the whole workflow runs.
    const names = composers.map(serverNames);
    try {
      const answer = await app.queuePrompt(0, 1, names.every((some) => some.length) ? names.flat() : undefined);
      if (answer !== false) return "made";
      return isAsked ? "refused" : "busy";
    } finally { putBack(); }
  };
  making = making.then(run, run);
  return making;
}

/** Tell ComfyUI that one change is complete: it keeps a step of undo now. One that cannot be told does so when it likes. */
function keepStep() {
  const { canvas } = app;
  if (typeof canvas?.emitBeforeChange !== "function" || typeof canvas.emitAfterChange !== "function") return;
  canvas.emitBeforeChange();
  canvas.emitAfterChange();
}

const shortened = (text) => { const [start, isCut] = C.cutText(text, MOST_NAMED); return isCut ? `${start}...` : start; };
const counted = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

// ---------- deck files ----------
// The text of a deck as a node holds it when its file has a name: with that name in it, and every value as text.
function namedDeck(text, name) {
  const read = C.readDeck(text);
  return read.ok ? C.writeDeck({ ...read.deck, name }) : text;
}

function describeDeck(text) {
  const read = C.readDeck(text);
  if (!read.ok) throw new Error(read.error);
  const { cards, layout } = read.deck;
  return counted(cards.length, "card") + (layout ? ` \u00b7 layout ${shortened(layout)}` : "");
}

const tooLarge = (text) => (text.length > MOST_MB * 1024 * 1024 ? { ok: false, error: `This is more than ${MOST_MB} MB, too much for a deck.` } : null);

function readSheet(text) {
  if (text.includes("\ufffd")) {        // what a browser makes of letters that are not UTF-8
    return { ok: false, error: "Some letters of this sheet are not written as UTF-8. In Excel, save it as \"CSV UTF-8\", then import it again." };
  }
  const cards = C.readCsv(text);
  if (!Array.isArray(cards)) return cards;
  return cards.length ? { ok: true, deck: { name: "", layout: "", cards } }
    : { ok: false, error: "There are no cards in this sheet. Its first line holds the column names, every other line is a card." };
}

// ---------- the editor of one node ----------
class DeckEditor {
  constructor(node, widget) {
    Object.assign(this, { node, widget, blocks: new Map(), rest: 0, soon: 0, dragged: null, look: "", jsonIn: "", jsonLink: null });
    node._cardDeck = null;
    node._cardChosen = 0;
    node._cardDeckChanged = (reason) => this.changed(reason);
    node._cardRedraw = () => this.redrawSoon();
    node._cardLayoutSaved = (name, before) => this.layoutSaved(name, before);
    this.root = el("div", "itl-card-deck");
    this.inner = el("div", "itl-card-deck-in");
    this.root.append(this.inner);
    this.bar = supportBar(node);
    this.madeWith = el("div", "itl-card-hint itl-card-deck-made");
    this.madeWithText = el("span");
    this.useWired = this.button("", "Only changes the layout the deck remembers. No card is changed.",
      () => this.edit(() => { this.deck.layout = this.layoutFile(); }));
    this.madeWith.append(this.madeWithText, this.useWired);
    this.inner.append(this.bar.el, this.madeWith);
    this.status = statusLine(this.inner);
    this.files = this.makeFileBar();
    this.bar.left.append(this.files.el);
    this.build();
    // ComfyUI does not always call node.onExecuted for a run that was over at once, but the message is there. The ids of a
    // subgraph are others, so there it is left to onExecuted.
    const onRun = ({ detail }) => {
      const isMine = isRoot(node.graph) && String(detail?.node) === String(node.id) && (detail.workflow_id ?? flowOf(node)) === flowOf(node);
      if (isMine) this.takeRun(detail.output);
    };
    app.api.addEventListener("executed", onRun);
    const onKey = (e) => this.key(e);
    window.addEventListener("keydown", onKey, true);
    chainCallback(node, "onRemoved", () => {
      app.api.removeEventListener("executed", onRun);
      window.removeEventListener("keydown", onKey, true);
      clearTimeout(this.rest);
      clearTimeout(this.soon);
      this.sight?.disconnect();
    });
  }

  get deck() { return this.node._cardDeck; }
  get cards() { return this.deck?.cards ?? []; }
  get view() { return this.node.properties.cardView === "table" ? "table" : "cards"; }

  makeFileBar() {
    const { node, widget } = this;
    // A reader gives { ok, deck } or { ok: false, error }; the bar wants the text. Cards without a deck around them are taken
    // for the layout that is wired now.
    const reader = (read) => (text) => {
      const found = tooLarge(text) ?? read(text);
      return found.ok ? { ok: true, text: C.writeDeck({ ...found.deck, layout: found.deck.layout || this.layoutFile() }) } : found;
    };
    this.importers = [
      { label: "A deck file (.json)", hint: "saved or exported by this node, or a plain list of cards", accept: ".json", read: reader(C.readDeck) },
      { label: "A sheet (.csv)", hint: "the first line holds the column names, one line per card", accept: ".csv", read: reader(readSheet) },
    ];
    const sheet = () => {
      const { cards } = C.readDeck(widget.value).deck ?? { cards: [] };
      return { cards, columns: C.allColumns(upstreamLayout(node), cards).flat() };
    };
    // Excel splits a sheet at the separator of its own language: the one of this browser's numbers is offered first.
    const asSheet = (label, hint, separator) => ({
      label, hint, fileName: () => `${this.files.name()}.csv`,
      text: () => { const { cards, columns } = sheet(); return C.writeCsv(columns, cards, separator); },
      said: () => {
        const { cards, columns } = sheet(), nameless = columns.filter((name) => !C.isSheetColumn(name)).length;
        return `Exported ${counted(cards.length, "card")} as ${this.files.name()}.csv. Opened by double-click, Excel changes texts like `
          + `001 or 1/2: see "CSV and Excel" in the README.`
          + (nameless ? ` ${counted(nameless, "column")} without a name ${nameless === 1 ? "is" : "are"} not in the sheet.` : "");
      },
    });
    const sheets = [asSheet("Deck as CSV, semicolons", "for Excel where numbers are written 1,5 (German, French, Spanish ...)", ";"),
      asSheet("Deck as CSV, commas", "for Excel where numbers are written 1.5, and for Google Sheets", ",")];
    if (!new Intl.NumberFormat().format(1.5).includes(",")) sheets.reverse();
    return fileBar({
      label: "deck", dir: DECKS_DIR, starters: starterDecks, starterNames: C.STARTER_DECKS,
      current: () => widget.value,
      open: (text, name) => {
        widget.value = namedDeck(text, name);
        node.properties.cardChosen = 0;
        this.rebuild();
      },
      blank: () => this.blankDeck(),
      describe: describeDeck, named: namedDeck,
      importers: this.importers,
      mayImport: (anchor) => this.mayReplace(anchor),
      opened: keepStep,                 // another deck is a step of undo of its own, not a part of what was typed before it
      exporters: [
        { label: "Deck as JSON", hint: "the file this node saves", fileName: () => `${this.files.name()}.json`, text: () => widget.value },
        ...sheets,
      ],
      remember: (state) => {
        node.properties.cardFile = state;
        if (!this.deck || this.deck.name === state.name) return;
        this.deck.name = state.name;                        // saved under another name
        widget.value = C.writeDeck(this.deck);
      },
      recall: () => node.properties.cardFile,
      say: this.status.say,
    });
  }

  /** Whether an import may take the place of the cards. Cards without a word in them are none. */
  async mayReplace(anchor) {
    if (!this.cards.some((card) => Object.values(card).some(Boolean))) return true;
    return await ask(anchor, `Replace the ${counted(this.cards.length, "card")} of this deck?`, ["Replace", "Cancel"]) === "Replace";
  }

  /** Keep the text that arrived on `json_in` in the last run. */
  takeRun(output) {
    const text = output?.itl_card_json_in?.[0];
    if (typeof text === "string") this.jsonIn = text;
  }

  /**
   * Take the cards of the node wired into `json_in`: the text it holds, or what it wrote in the last run. A language model
   * holds a text too, its prompt, so a text that is no deck gives way to the one of the run.
   */
  async readJson() {
    const held = sourceOf(this.node, "json_in")?.widgets?.map((w) => w.value).find((v) => typeof v === "string" && v.trim());
    const texts = [held, this.jsonIn].filter(Boolean), [importer] = this.importers;
    if (!texts.length) {
      this.status.say("The node wired into json_in has no text yet. Run the workflow once, then press this again.", "warn");
      return;
    }
    const text = texts.find((t) => importer.read(t).ok) ?? texts.at(-1), read = importer.read(text);
    if (!read.ok) {
      const advice = this.jsonIn ? "" : " If that node writes its text only in a run, run the workflow once, then press this again.";
      this.status.say(`json_in: ${read.error}${advice}`, "error");
      return;
    }
    const name = C.readDeck(read.text).deck.name || "cards-from-json";
    if (await this.files.importText({ read: () => ({ ...read, name }) }, text, "json_in", this.fromJson)) {
      this.status.say(`Read ${counted(this.cards.length, "card")} from json_in. Save keeps them in ${DECKS_DIR}.`, "ok");
    }
  }

  // ----- the parts that stay -----
  build() {
    this.tools = el("div", "itl-card-deck-tools");
    const views = el("div", "itl-card-deck-views");
    this.viewButtons = { cards: this.button("Cards", "One block per card, with room for long texts", () => this.setView("cards")),
      table: this.button("Table", "One line per card", () => this.setView("table")) };
    views.append(this.viewButtons.cards, this.viewButtons.table);
    this.search = el("input", "", null, "Shows only the cards that hold these words in any text");
    this.search.placeholder = "Search the cards";
    let typing = 0;
    this.search.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(() => { this.drawList(); this.drawFoot(); }, REST); });
    this.fromJson = this.button("Read from JSON", "Take the cards of the node wired into json_in", () => this.readJson());
    this.tools.append(views, this.search, this.fromJson, el("span", "itl-card-hint itl-card-deck-help", "{ember} icon   {3} number   **bold**   *italic*"));

    this.main = el("div", "itl-card-deck-main");
    this.side = el("div", "itl-card-deck-side");
    this.pic = el("div");
    this.about = el("div", "itl-card-deck-about");
    this.noLayout = el("div", "itl-card-hint");
    const frame = el("div", "itl-card-deck-pic");
    frame.append(this.pic);
    this.frame = frame;
    this.side.append(frame, this.about, this.noLayout);
    this.list = el("div", "itl-card-deck-list");
    this.list.addEventListener("wheel", (e) => this.wheel(e), { passive: true });
    // ComfyUI's new node design leaves the wheel to an element with this mark that holds the focus, as its own text boxes do.
    this.list.dataset.captureWheel = "true";
    this.list.tabIndex = -1;
    this.list.addEventListener("pointerdown", (e) => {
      if (!e.target.closest("input,select,textarea,button")) this.list.focus({ preventScroll: true });
    });
    this.main.append(this.side, this.list);
    this.foot = el("div", "itl-card-hint itl-card-deck-foot");
    this.actions = el("div", "itl-card-deck-row");
    this.add = this.button("+ Add card", "An empty card at the end of the deck", () => this.addCard());
    this.add.style.flex = "2";
    this.make = this.button("\u25b6 Make this card", "Runs only the ITL Card Composer, for the chosen card", () => this.makeChosen());
    this.actions.append(this.add, this.make);
    this.inner.append(this.tools, this.main, this.foot, this.actions);
  }

  button(text, title, run) {
    const b = el("button", "itl-card-btn", text, title);
    b.addEventListener("click", run);
    return b;
  }

  // The list, and a text box in it, scroll first; where they are at their end the canvas zooms.
  wheel(e) {
    if (e.ctrlKey) return;
    const canScroll = (box) => {
      if (e.deltaY < 0 ? box.scrollTop > 0 : e.deltaY > 0 && box.scrollTop + box.clientHeight < box.scrollHeight - 1) return true;
      return e.deltaX < 0 ? box.scrollLeft > 0 : e.deltaX > 0 && box.scrollLeft + box.clientWidth < box.scrollWidth - 1;
    };
    const box = e.target.closest("textarea");
    if ((box && box.style.overflowY === "auto" && canScroll(box)) || canScroll(this.list)) e.stopPropagation();
  }

  // Delete and Backspace: a text field keeps them. Anywhere else in the node ComfyUI would remove it, with all its cards.
  key(e) {
    const at = document.activeElement;
    if (!["Delete", "Backspace"].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || isTextField(at)) return;
    if (!isAsking() && !this.root.contains(at) && !this.root.matches(":hover")) return;
    claimKey(e);
    if (isAsking()) return;                                 // what the question is about must not change behind it
    if (at?.tagName === "SELECT" && this.list.contains(at)) {
      if (!at.value) return;
      at.value = "";                                        // "(none)"
      at.dispatchEvent(new Event("change"));
      return;
    }
    this.status.say("Delete does not remove the node while its cards have the focus or the pointer is over them. Click the "
      + "node's title first, or use the node's menu.", "warn");
  }

  // ----- the deck -----
  /** Read the deck from the hidden widget: for a new node, after a workflow has loaded, and for an opened file. */
  rebuild() {
    if (!this.widget.value) this.widget.value = this.blankDeck();
    const read = C.readDeck(this.widget.value);
    this.node._cardDeck = read.ok ? read.deck : null;       // a text that cannot be read is left as it is
    this.status.say(read.ok ? "" : read.error, read.ok ? "" : "error");
    const { cardChosen } = this.node.properties;            // it comes with a workflow, so it can be anything
    this.node._cardChosen = Number.isInteger(cardChosen) && cardChosen >= 0 && cardChosen < this.cards.length ? cardChosen : 0;
    this.blocks.clear();
    this.look = "";
    this.search.value = "";
    this.redraw();
    this.showChosen();
    this.showSample();
  }

  /** The text of a deck with one empty card. */
  blankDeck() {
    return C.writeDeck({ name: "untitled", layout: this.layoutFile(), cards: [C.blankCard(this.columnsOf([])[0])] });
  }

  /** The name of the file that the wired layout has, or "". A layout that was never saved has none. */
  layoutFile() {
    const { name, origin } = upstreamLayoutNode(this.node)?.properties?.cardFile ?? {};
    return typeof name === "string" && origin !== "new" ? name : "";
  }

  changed(reason = "") {
    if (!this.deck) return;
    this.deck.layout ||= this.layoutFile();
    this.node._cardChosen = Math.max(0, Math.min(this.node._cardChosen, this.cards.length - 1));
    this.node.properties.cardChosen = this.node._cardChosen;
    this.widget.value = C.writeDeck(this.deck);
    this.drawDraft();
    if (reason === "typing") {
      clearTimeout(this.rest);
      this.rest = setTimeout(() => this.settle(), REST);
    } else {
      const at = document.activeElement, held = at !== this.list && this.list.contains(at) ? at : null;
      const marked = held && "selectionStart" in held ? [held.selectionStart, held.selectionEnd] : null;      // a dropdown has none
      this.settle();
      this.showCells();
      this.redraw();
      // The list has been put together anew, which takes the focus away: a cell that is still there gets it back, with its cursor.
      if (held?.isConnected && document.activeElement !== held) {
        held.focus({ preventScroll: true });
        if (marked) try { held.setSelectionRange(...marked); } catch { /* a kind of input without a selection */ }
      }
    }
    this.node.setDirtyCanvas?.(true, true);
  }

  /** What depends on all cards. */
  settle() {
    clearTimeout(this.rest);
    this.files.refresh();
    this.drawMadeWith();
    this.drawFoot();
    this.showSample();
  }

  /** Run a change of the deck, unless there is none that can be changed. */
  edit(change, reason) {
    if (!this.deck) {
      this.status.say(`${C.readDeck(this.widget.value).error} Start with New, or open another deck.`, "error");
      return;
    }
    change(this.cards);
    this.changed(reason);
    if (reason !== "typing") keepStep();                    // ComfyUI looks at the graph before a click does its work, not after it
  }

  choose(index) {
    if (index === this.node._cardChosen) return;
    this.node._cardChosen = index;
    this.node.properties.cardChosen = index;
    this.mark();
    this.drawDraft();
    clearTimeout(this.rest);
    this.rest = setTimeout(() => this.settle(), REST);
  }

  hasRoom() {
    const isFull = this.cards.length >= C.MOST_CARDS;
    if (isFull) this.status.say(`A deck can have at most ${C.MOST_CARDS} cards.`, "warn");
    return !isFull;
  }

  addCard() {
    if (!this.hasRoom()) return;
    this.search.value = "";                                 // an empty card would not be found
    this.edit((cards) => {
      cards.push(C.blankCard(this.columnsOf(cards)[0]));
      this.node._cardChosen = cards.length - 1;
    });
    this.showChosen();
    this.blocks.get(this.cards.at(-1))?.querySelector("input,textarea,select")?.focus({ preventScroll: true });
  }

  async makeChosen() {
    const found = composersBehind(this.node), behind = found.filter((n) => !isAsleep(n));
    const composers = behind.filter((n) => !isMadeByWire(n)), number = this.node._cardChosen + 1;
    if (!this.cards.length) { this.status.say("There is no card to make. Add one first.", "warn"); return; }
    if (!composers.length) {
      const isResting = found.length > 0 || composersBehind(this.node, { resting: true }).length > 0;
      this.status.say(behind.length ? "The ITL Card Composer behind this deck takes make or card_number through a wire, so the card cannot be chosen here. Use Run."
        : isResting ? "Every ITL Card Composer behind this deck is muted or bypassed, or its subgraph is."
          : "No ITL Card Composer was found behind this deck. One inside a subgraph is not seen from outside it: use Run there.", "warn");
      return;
    }
    const leftOut = composers.length < behind.length ? " A Composer that takes make or card_number through a wire was left out." : "";
    this.status.say(`Card ${number} is being made.${leftOut}`);
    try {
      const outcome = await makeCard(composers, number);
      if (outcome === "busy") {
        this.status.say("ComfyUI was still sending another run, so this press was put in line behind it and makes what the Composer "
          + `itself is set to: all cards, unless you changed that. Press again for card ${number} alone.${leftOut}`, "warn");
      } else if (outcome === "refused") {
        this.status.say(`ComfyUI did not take the run for card ${number}. Its message says why.${leftOut}`, "error");
      }
    } catch (e) { this.status.say(`Card ${number} could not be queued: ${e.message}`, "error"); }
  }

  copyCard(card) {
    if (!this.hasRoom()) return;
    this.edit((cards) => {
      const at = cards.indexOf(card) + 1;
      cards.splice(at, 0, { ...card });
      this.node._cardChosen = at;
    });
    this.showChosen();
  }

  removeCard(card) {
    this.edit((cards) => {
      const at = cards.indexOf(card), chosen = this.node._cardChosen;
      cards.splice(at, 1);
      if (at < chosen) this.node._cardChosen = chosen - 1;
    });
  }

  moveCard(card, target) {
    this.edit((cards) => {
      const to = cards.indexOf(target);
      this.deck.cards = C.moveCard(cards, cards.indexOf(card), to);
      this.node._cardChosen = to;
    });
  }

  // ----- the layout and the columns -----
  /** [shown, not used by the layout, how many of the layout there is no room for]. */
  columnsOf(cards) {
    const layout = upstreamLayout(this.node), [all, unused] = C.allColumns(layout, cards);
    const shown = all.filter((name) => !C.cutText(name, C.MOST_COLUMN_NAME)[1]).slice(0, C.MOST_COLUMNS);
    return [shown, unused, all.length - shown.length];
  }

  /** Another layout, or a change in it: many changes in a row are one drawing. */
  redrawSoon() {
    clearTimeout(this.soon);
    this.soon = setTimeout(() => this.redraw(), 0);
  }

  redraw() {
    const layout = upstreamLayout(this.node), [columns] = this.columnsOf(this.cards);
    this.columns = columns.map((name) => ({ name, kind: C.cellKind(layout, name), choices: C.choices(layout, name) }));
    const look = JSON.stringify([this.view, this.columns]);
    if (look !== this.look) this.blocks.clear();            // the cards have to be built anew
    this.look = look;
    for (const [view, button] of Object.entries(this.viewButtons)) button.classList.toggle("on", view === this.view);
    this.main.classList.toggle("table", this.view === "table");
    this.drawMadeWith();
    const jsonLink = this.node.inputs?.find((i) => i.name === "json_in")?.link ?? null;
    if (jsonLink !== this.jsonLink) [this.jsonLink, this.jsonIn] = [jsonLink, ""];             // what came through another wire
    this.fromJson.style.display = jsonLink === null ? "none" : "";
    this.drawList();
    this.drawFoot();
    this.drawDraft();
    if (layout) loadFonts(layout).then(() => { if (upstreamLayout(this.node) === layout) this.drawDraft(); });
  }

  setView(view) {
    if (view === this.view) return;
    this.node.properties.cardView = view;
    this.redraw();
    this.showChosen();
  }

  /** The wired layout has a new name. A deck that was made with it goes along. */
  layoutSaved(name, before) {
    if (this.deck && this.deck.layout !== name && (!this.deck.layout || this.deck.layout === before)) {
      this.edit(() => { this.deck.layout = name; });
    }
  }

  /** The layout the deck names, when it is not the one that is wired, and a button that ends it. */
  drawMadeWith() {
    const wired = this.layoutFile(), named = this.deck?.layout, isOther = Boolean(wired && named && wired !== named);
    this.madeWithText.textContent = isOther ? `This deck was made with the layout ${shortened(named)}.` : "";
    this.useWired.textContent = `Use it with ${shortened(wired)} from now on`;
    this.madeWith.style.display = isOther ? "" : "none";
  }

  // ----- the chosen card -----
  drawDraft() {
    const layout = upstreamLayout(this.node), card = this.cards[this.node._cardChosen];
    const isShown = Boolean(layout && card);
    this.frame.style.display = this.about.style.display = isShown ? "" : "none";
    this.noLayout.style.display = isShown ? "none" : "";
    this.side.classList.toggle("none", !isShown);
    if (!isShown) {
      if (layout) this.noLayout.replaceChildren("There is no card to show.");
      else if (upstreamLayoutNode(this.node)) this.noLayout.replaceChildren("The wired layout cannot be read now.");
      else this.noLayout.replaceChildren("Wire an ITL Card Layout into ", el("code", "", "layout"), " to see the card.");
      return;
    }
    const wrong = drawCard(this.pic, layout, card, DRAFT_WIDTH, samplePictures).map((w) => w.message);
    this.about.replaceChildren(el("b", "", shortened(C.cardLabel(card, this.node._cardChosen))),
      `Card ${this.node._cardChosen + 1} of ${this.cards.length}`,
      ...(wrong.length ? [el("div", "", shortened(`\u26a0 ${wrong[0]}${wrong.length > 1 ? ` (and ${wrong.length - 1} more)` : ""}`), wrong.join("\n"))] : []));
  }

  /** The wired Layout node shows the chosen card as its sample. Of several decks behind it, the first one counts. */
  showSample() {
    const layoutNode = upstreamLayoutNode(this.node);
    if (layoutNode && deckbuildersBehind(layoutNode)[0] === this.node) layoutNode._cardLayoutEditor?.takeSample();
  }

  // ----- the list -----
  drawFoot() {
    const [, unused, noRoom] = this.columnsOf(this.cards), lines = [];
    if (this.search.value.trim()) lines.push(`${this.found.length} of ${counted(this.cards.length, "card")} match the search.`);
    else if (this.deck) lines.push(`${counted(this.cards.length, "card")}.`);
    if (unused.length) {
      lines.push(shortened(`${counted(unused.length, "column")} ${unused.length === 1 ? "is" : "are"} not used by this layout: ${unused.join(", ")}`) + ".");
    }
    if (noRoom) {
      lines.push(`${counted(noRoom, "column")} of the layout cannot be typed: a card has at most ${C.MOST_COLUMNS} columns, with names of at most ${C.MOST_COLUMN_NAME} characters.`);
    }
    this.foot.replaceChildren(...lines.map((line) => el("div", "", line)));
  }

  drawList() {
    const { cards, list, view } = this, scroll = [list.scrollLeft, list.scrollTop];
    this.found = C.filterCards(cards, this.search.value);
    this.sight?.disconnect();
    this.sight = new IntersectionObserver((seen) => this.fill(seen.filter((s) => s.isIntersecting).map((s) => s.target)),
      { root: list, rootMargin: "400px 0px" });
    const kept = new Set(cards);
    for (const card of this.blocks.keys()) if (!kept.has(card)) this.blocks.delete(card);
    let hint = "";
    if (!this.deck) hint = "This deck cannot be read. Start with New, or open another deck.";
    else if (!cards.length) hint = "No cards yet. \"+ Add card\" makes the first one.";
    else if (!this.found.length) hint = "No card matches. Clear the search to see all cards.";
    else if (!this.columns.length) hint = "The cards have no columns yet. They come from the fields of the layout.";
    if (hint) {
      list.replaceChildren(el("div", "itl-card-deck-empty", hint));
      this.pieces = [];
      return;
    }
    const isTable = view === "table";
    this.pieces = [];
    for (let at = 0; at < this.found.length; at += PIECE) {
      const piece = el(isTable ? "tbody" : "div", isTable ? "" : "itl-card-deck-piece");
      piece.itlCards = this.found.slice(at, at + PIECE).map((i) => cards[i]);
      this.pieces.push(piece);
    }
    // A piece whose cards are mostly there is filled at once, so nothing jumps after a change; the others wait to be seen.
    const isBuilt = (piece) => piece.itlCards.filter((card) => this.blocks.has(card)).length * 2 > piece.itlCards.length;
    const now = this.pieces.filter((piece, i) => i === 0 || isBuilt(piece));
    const guess = this.guessedHeight();
    for (const piece of this.pieces) if (!now.includes(piece)) this.makeRoom(piece, guess * piece.itlCards.length);
    if (isTable) {
      const table = el("table"), head = el("thead"), row = el("tr");
      row.append(el("th"), ...this.columns.map(({ name }) => { const th = el("th"); th.append(el("div", "itl-card-deck-name", name, name)); return th; }), el("th"));
      head.append(row);
      table.append(head, ...this.pieces);
      list.replaceChildren(table);
    } else list.replaceChildren(...this.pieces);
    this.fill(now);
    [list.scrollLeft, list.scrollTop] = scroll;
    for (const piece of this.pieces) if (!now.includes(piece)) this.sight.observe(piece);
  }

  // The height of a card that has not been built: like the ones that have.
  guessedHeight() {
    const heights = [...this.blocks.values()].slice(0, PIECE).map((block) => block.offsetHeight).filter(Boolean);
    const gap = this.view === "table" ? 0 : 8;
    return heights.length ? heights.reduce((a, b) => a + b, 0) / heights.length + gap : GUESSED_HEIGHT[this.view];
  }

  makeRoom(piece, height) {
    const room = el(piece.tagName === "TBODY" ? "tr" : "div");
    room.style.height = height + "px";
    piece.replaceChildren(room);
  }

  /** Put the cards into pieces of the list. */
  fill(pieces) {
    const boxes = [];
    for (const piece of pieces) {
      this.sight.unobserve(piece);
      piece.replaceChildren(...piece.itlCards.map((card) => {
        if (!this.blocks.has(card)) {
          const block = this.view === "table" ? this.tableRow(card) : this.cardBlock(card);
          this.blocks.set(card, block);
          boxes.push(...block.querySelectorAll("textarea"));
        }
        return this.blocks.get(card);
      }));
    }
    this.grow(boxes);
    this.mark();
  }

  /** The numbers of the cards, and which one is chosen. */
  mark() {
    const chosen = this.cards[this.node._cardChosen];
    this.cards.forEach((card, i) => {
      const block = this.blocks.get(card);
      if (!block) return;
      block.classList.toggle("on", card === chosen);
      block.querySelector(".itl-card-deck-no").textContent = i + 1;
    });
  }

  /** Scroll the list, and never the page, until the chosen card is in sight. */
  showChosen() {
    const card = this.cards[this.node._cardChosen], { list } = this;
    const piece = this.pieces.find((p) => p.itlCards.includes(card));
    if (!piece || !list.clientHeight) return;
    if (!this.blocks.get(card)?.isConnected) this.fill([piece]);
    const block = this.blocks.get(card), area = list.getBoundingClientRect(), scale = area.height / list.offsetHeight || 1;
    const head = list.querySelector("thead")?.offsetHeight ?? 0;
    const top = (block.getBoundingClientRect().top - area.top) / scale + list.scrollTop;
    if (top - head < list.scrollTop || block.offsetHeight > list.clientHeight - head) list.scrollTop = top - head;
    else if (top + block.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + block.offsetHeight - list.clientHeight;
  }

  // Text boxes grow with their text. All are measured before one is changed, or every box would lay the page out again.
  grow(boxes) {
    const [least, most] = LINES[this.view].map((lines) => lines * LINE + BOX_EDGE);
    const seen = boxes.filter((box) => box.isConnected && box.clientWidth);
    for (const box of boxes) box.style.height = least + "px";
    const wanted = seen.map((box) => box.scrollHeight + 2);                    // it has the padding, not the border
    seen.forEach((box, i) => {
      box.style.height = Math.min(Math.max(wanted[i], least), most) + "px";
      box.style.overflowY = wanted[i] > most ? "auto" : "hidden";
    });
  }

  growAll() { this.grow([...this.list.querySelectorAll("textarea")]); }

  // ----- one card -----
  /** How a cell of a card is built: as its column says, but a text with a line break needs a text box to keep it. */
  cellColumn(card, column) {
    const needsLines = column.kind !== "choice" && /[\r\n]/.test(C.cellText(card, column.name));
    return needsLines ? { ...column, kind: "long" } : column;
  }

  /** Every card that has been built shows what the deck holds. One that needs another kind of input for it is built anew. */
  showCells() {
    const grown = [];
    const shownText = (card, { column, kind }) => {
      const text = C.cellText(card, column.name);
      return kind === "choice" ? text : text.replace(/\r\n?/g, "\n");         // as a text box gives it
    };
    for (const [card, block] of this.blocks) {
      const old = block.itlCells.filter((cell) => cell.input.value !== shownText(card, cell));
      const isFit = (cell) => (cell.kind === "choice" ? [...cell.input.options].some((o) => o.value === shownText(card, cell))
        : cell.kind === "long" || this.cellColumn(card, cell.column).kind === cell.kind);
      if (old.length && (!block.isConnected || !old.every(isFit))) { this.blocks.delete(card); continue; }          // out of sight no text box can grow
      for (const cell of old) {
        cell.input.value = shownText(card, cell);
        if (cell.kind === "long") grown.push(cell.input);
      }
    }
    if (grown.length) this.grow(grown);
  }

  /** The input of a cell. Typing in it changes this card and the draft, and nothing else of the list. */
  cellInput(card, { name, kind, choices }) {
    const value = C.cellText(card, name), input = el({ long: "textarea", choice: "select" }[kind] ?? "input");
    if (kind === "choice") {
      const known = new Set(["", ...choices]);
      input.append(new Option("(none)", ""), ...choices.filter(Boolean).map((v) => new Option(v, v)));
      if (!known.has(value)) input.append(new Option(value, value));            // kept, though the layout has no colour for it
    } else input.maxLength = C.MOST_VALUE;
    input.value = value;
    input.title = name;
    input.spellcheck = false;
    const type = kind === "choice" ? "change" : "input";
    input.addEventListener(type, () => {
      if (!Object.hasOwn(card, name) && Object.keys(card).length >= C.MOST_COLUMNS) {
        input.value = "";
        this.status.say(`A card can have at most ${C.MOST_COLUMNS} columns, and this one has them already.`, "warn");
        return;
      }
      if (kind === "long") this.grow([input]);
      this.node._cardChosen = this.cards.indexOf(card);
      this.edit(() => C.setCell(card, name, input.value), "typing");
    });
    // The cell is left after a change: a step of undo of its own, or ComfyUI puts it into one with what is clicked next.
    input.addEventListener("change", keepStep);
    return input;
  }

  acts(card) {
    const box = el("div", "itl-card-deck-acts");
    box.append(this.button("\u29c9", "Duplicate this card", () => this.copyCard(card)),
      this.button("\u{1F5D1}", "Remove this card", () => this.removeCard(card)));
    return box;
  }

  // A click anywhere in a card chooses it, and so does the Tab key; its buttons do what they say.
  makeChoosable(block, card) {
    const choose = (e) => { if (!e.target.closest(".itl-card-deck-acts")) this.choose(this.cards.indexOf(card)); };
    block.addEventListener("pointerdown", choose);
    block.addEventListener("focusin", choose);
  }

  tableRow(card) {
    const row = el("tr"), first = el("td"), last = el("td");
    row.itlCells = [];
    first.append(el("div", "itl-card-deck-no"));
    last.append(this.acts(card));
    row.append(first, ...this.columns.map((c) => {
      const cell = el("td"), column = this.cellColumn(card, c);
      cell.dataset.kind = column.kind;
      const input = this.cellInput(card, column);
      cell.append(input);
      row.itlCells.push({ column: c, kind: column.kind, input });
      return cell;
    }), last);
    this.makeChoosable(row, card);
    return row;
  }

  cardBlock(card) {
    const block = el("div", "itl-card-deck-card"), left = el("div", "itl-card-deck-left"), cells = el("div", "itl-card-deck-cells");
    const grip = el("div", "itl-card-deck-grip", "\u283f", "Drag this card to another place");
    left.append(el("div", "itl-card-deck-no"), grip);
    block.itlCells = [];
    cells.append(...this.columns.map((c) => {
      const cell = el("div", "itl-card-deck-cell"), column = this.cellColumn(card, c);
      cell.dataset.kind = column.kind;
      const input = this.cellInput(card, column);
      cell.append(el("div", "itl-card-deck-name", column.name, column.name), input);
      block.itlCells.push({ column: c, kind: column.kind, input });
      return cell;
    }));
    block.append(left, cells, this.acts(card));
    this.makeChoosable(block, card);

    // Only the grip starts a drag: a card that can always be dragged could not have its texts marked.
    const noDrag = () => { block.draggable = false; };
    grip.addEventListener("pointerdown", () => { block.draggable = true; });
    block.addEventListener("pointerup", noDrag);
    block.addEventListener("dragstart", (e) => {
      this.dragged = card;
      e.dataTransfer.effectAllowed = "move";
      e.stopPropagation();
      block.classList.add("drag");
    });
    block.addEventListener("dragend", () => {
      noDrag();
      this.dragged = null;
      block.classList.remove("drag");
      for (const over of this.list.querySelectorAll(".over")) over.classList.remove("over");
    });
    block.addEventListener("dragover", (e) => {
      if (!this.dragged) return;
      e.preventDefault();
      e.stopPropagation();
      block.classList.toggle("over", this.dragged !== card);
    });
    block.addEventListener("dragleave", (e) => { if (!block.contains(e.relatedTarget)) block.classList.remove("over"); });
    block.addEventListener("drop", (e) => {
      if (!this.dragged) return;
      e.preventDefault();
      e.stopPropagation();
      const moved = this.dragged;
      this.dragged = null;
      block.classList.remove("over");
      if (moved !== card) this.moveCard(moved, card);
    });
    return block;
  }
}

app.registerExtension({
  name: "ITL.CardDeckbuilder",

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData?.name !== NODE_ID) return;

    chainCallback(nodeType.prototype, "onNodeCreated", function () {
      const node = this, widget = node.widgets.find((w) => w.name === "deck_json");
      hideWidgetForGood(node, widget);
      widget.hidden = true;
      const editor = new DeckEditor(node, widget);
      node._cardDeckEditor = editor;
      addWheelPassthrough(editor.root);
      addMiddleClickPan(editor.root);
      const dom = node.addDOMWidget("card_deck", "editor", editor.root, { serialize: false });

      // The node is as high as its content; the list scrolls inside it. A wider node gives the text boxes fewer lines.
      let height = 0, width = 0;
      const fit = () => {
        const h = Math.max(editor.inner.scrollHeight, 8);
        dom.computeSize = () => [MIN_WIDTH, h + 8];
        const want = node.computeSize?.();
        if (want) node.setSize([Math.max(node.size[0], MIN_WIDTH), want[1]]);
        node.setDirtyCanvas?.(true, true);
      };
      const watch = new ResizeObserver(() => {
        const w = editor.list.clientWidth, h = editor.inner.scrollHeight;
        if (w && w !== width) {
          const isFirst = !width;
          width = w;
          editor.growAll();
          if (isFirst) editor.showChosen();
        }
        if (h && h !== height) { height = h; fit(); }
      });
      watch.observe(editor.inner);
      chainCallback(node, "onRemoved", () => watch.disconnect());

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
        this._cardDeckEditor?.rebuild();
        this._cardDeckEditor?.files.reload();
      });
    });

    chainCallback(nodeType.prototype, "onExecuted", function (message) { this._cardDeckEditor?.takeRun(message); });

    chainCallback(nodeType.prototype, "onConnectionsChange", function () { this._cardRedraw?.(); });
  },
});
