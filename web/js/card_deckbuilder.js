/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The editor of the ITL Card Deckbuilder node: the cards of a deck as blocks ("Cards") or as a table ("Table"), with the
 * chosen card drawn beside them (web/js/card_draw.js). Which columns there are, and how each is edited, follows the ITL
 * Card Layout wired into `layout`. The bar on top keeps decks as files (fileBar in web/js/card_ui.js), in itl/cards/decks/ of
 * ComfyUI's user folder, and reads and writes them as CSV; "Read from JSON" takes the cards from the node wired into `json_in`.
 * "Make this card" runs the ITL Card Composers behind the node for the chosen card, and nothing else of the workflow.
 * Above the list stand the folders the deck takes its pictures from (web/js/card_pictures.js); a picture column is a picker
 * of the pictures in its folder. "Place" on a card moves and zooms its picture in the box of the layout; the placing is kept in
 * a column of the card that the list does not show (placeColumn in web/js/card_core.js).
 * Buttons over a text box write the marks for bold, italic, icons and numbers into it, a cost has a palette under its field, and
 * an open brace brings a list of the names; what they make of a text is worked out in web/js/card_core.js ("writing marks into
 * a text"). Only a box whose text the card reads for marks has them: `marks` of its column (cellMarks) says where it does.
 * A row of chips says what is still missing in the deck, and every card carries its own mark. Both are made of the warnings of the
 * drawing: every card is drawn once, out of sight, and a run of the Composer has the last word on the cards it made ("the check").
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
 *   node._cardTakeReport(report, composer)   what a run of a Composer behind the node says of the cards: `itl_card_report`, read as JSON
 *   node._cardShow(index, stamp)   choose a card of such a report and bring it into sight; false when it is not in the deck any more
 *
 * A deck has up to 5,000 cards. The list is made of pieces of 40; a piece gets its cards when it comes into sight, and a card
 * that has been built is kept and moved, never built again, as long as the columns stay the same. A cell whose text has a line
 * break when its card is built is a text box, whatever its column is: a browser takes line breaks out of a one-line input.
 */
import { addMiddleClickPan, addWheelPassthrough, chainCallback, hideWidgetForGood } from "./utility.js";
import { supportBar } from "./card_support.js";
import * as C from "./card_core.js";
import { ask, assetUrl, claimKey, el, fileBar, injectStyle, isAsking, isTextField, loadFonts, onFontsChanged, popover, starterDecks, statusLine } from "./card_ui.js";
import { drawCard, placeImage } from "./card_draw.js";
import { deckPictures, entryOf, fileUrl, isSameFolder, missingCopies, partOf, pickFiles, pickFolder, rememberFolder, rereadFolder, uploadPictures } from "./card_pictures.js";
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
const CHECK_REST = 300;                 // ms after a change of the layout or of the pictures until all cards are checked again
const SLICE = 8;                        // ms: the check rests after the card with which it has worked so long, and the page is free
const TYPING_REST = 400;                // ms after a key in a text field of the node until the check works on
const QUIET = 200, TELL = 100;          // ms until a check says how far it is, and between two times it says so
const RUNS_KEPT = 4;                    // whose words on the cards of a deck are remembered, about: of one run or of several Composers
const NO_FILE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";        // a picture of one pixel
const LINE = 20, BOX_EDGE = 12;         // of a text box in px: the height of a line; its padding and border
const LINES = { cards: [5, 12], table: [3, 8] };                // of a text box: at least, and at most before it scrolls
const GUESSED_HEIGHT = { cards: 330, table: 84 };               // of a card that has not been built yet
const MOST_NAMED = 300;                 // characters of a text from a file in a line of the node
const MOST_FOLDERS = 20;                // of a deck, as read_deck has it
const FOLDER_THUMBS = 7;                // pictures shown in the line of a folder
const FRAME = 300;                      // px of the longer side of the frame in which a picture is placed
const NOTCH = 10;                       // percent of zoom for one notch of the wheel
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const SLIDER_KEYS = ["PageUp", "PageDown", "Home", "End"];      // the arrows move the picture
const NO_PICTURE = "This card has no picture the page can show. Choose one first.";
const MOST_TILES = 60;                  // pictures shown at a time to choose from: each is the whole file, there is no small one
const ROW_ICONS = 10;                   // of the buttons over a text box; "more" has the others
const ROW_NUMBERS = ["1", "2", "3", "X"];
const NAME_KEYS = ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"];         // while the list of names is open
// Why a press of the writing helpers changed nothing: the `why` of web/js/card_core.js.
const REFUSED = {
  stars: "The stars in this text would be read as marks, so nothing was changed.",
  touching: "Bold and italic words need a space between them, so nothing was changed.",
  icon: "There is no bold or italic inside the braces of an icon, so nothing was changed.",
  long: "This line has more than 4,000 characters. A card does not show that much, so nothing was changed.",
  list: "A list shows bold, italic and icons only in the first part of a row.",
};
const NO_MARKS = "A cost has no bold or italic.";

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
  .itl-card-deck-check{display:flex;flex-wrap:wrap;gap:6px}
  .itl-card-deck-chip{box-sizing:border-box;max-width:100%;padding:2px 9px;background:none;border:1px solid #4a6a4a;border-radius:99px;color:#8fd18f;
    font:11.5px/1.4 ${FONT};text-align:left;overflow-wrap:anywhere}
  .itl-card-deck-chip.busy{border-color:#555;color:#999}
  .itl-card-deck-chip.warn{border-color:#a8843a;color:#f0c674}
  .itl-card-deck-chip.warn:enabled{cursor:pointer}
  .itl-card-deck-chip.warn:enabled:hover,.itl-card-deck-chip.on{background:#f0c67430}
  .itl-card-deck-chip:focus-visible{outline:1px solid #e0a030}
  .itl-card-deck-mark{font:10.5px/1.25 ${FONT};color:#8fd18f;text-align:center;overflow-wrap:anywhere;max-height:6.4em;overflow:hidden}
  .itl-card-deck-mark.warn{color:#f0c674}
  .itl-card-deck td>.itl-card-deck-mark{margin-top:4px;font-size:13px}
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
  .itl-card-deck-about .itl-card-deck-wire{color:#999}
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
  .itl-card-deck-left{flex:none;width:52px;display:flex;flex-direction:column;align-items:center;gap:7px}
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
  .itl-card-deck-head{display:flex;align-items:center;gap:3px 8px;margin:0 0 3px}
  .itl-card-deck-head .itl-card-deck-name{flex:none;max-width:40%;margin:0}
  .itl-card-deck-write{display:flex;flex-wrap:wrap;align-items:center;gap:2px;min-width:0}
  .itl-card-deck-write .itl-card-btn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:22px;height:22px;padding:0 2px;
    border-radius:5px;font-size:12px;line-height:1}
  .itl-card-deck-write .itl-card-btn:hover{border-color:#e0a030}
  .itl-card-deck-write .line{width:1px;height:16px;margin:0 2px;background:#555}
  :is(.itl-card-deck-write,.itl-card-deck-cost,.itl-card-deck-names) .itl-card-deck-thumb{width:16px;height:16px;background:none}
  .itl-card-deck-disc{flex:none;box-sizing:border-box;min-width:16px;max-width:60px;height:16px;padding:0 3px;border-radius:8px;overflow:hidden;background:#d9ccb0;
    color:#2a1d10;font:700 10.5px/16px ${FONT};text-align:center}
  .itl-card-deck-disc.unknown{background:#c0392b;color:#fff}
  .itl-card-deck-cost{flex:1;min-width:0;display:flex;gap:2px;height:16px;overflow:hidden;color:#999;line-height:16px}
  .itl-card-deck-under{margin:-10px;padding:10px}
  .itl-card-deck-under .icons{max-height:130px;margin-bottom:6px;overflow:auto;overscroll-behavior:contain}
  .itl-card-deck-names{position:relative;max-height:226px;margin-top:5px;overflow:auto;overscroll-behavior:contain}
  .itl-card-deck-names button{display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;padding:4px 6px;background:none;border:1px solid transparent;
    border-radius:5px;color:#eee;font:12.5px/1.4 Consolas,monospace;text-align:left;overflow-wrap:anywhere;cursor:pointer}
  .itl-card-deck-names button:hover{background:#3a3a3a}
  .itl-card-deck-names button.on{border-color:#e0a030}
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
  .itl-card-deck-pics{display:flex;flex-direction:column;gap:4px;padding:6px 8px;background:#262625;border:1px solid #3d3d3b;border-radius:8px}
  .itl-card-deck-folder{display:flex;flex-wrap:wrap;align-items:center;gap:4px 9px}
  .itl-card-deck-folder>b{flex:0 0 52px;max-width:140px;font-weight:600;color:#ddd;overflow-wrap:anywhere}
  .itl-card-deck-folder>b.wide{flex-basis:auto}
  .itl-card-deck-from{min-width:0;overflow-wrap:anywhere;font:12px/1.4 Consolas,monospace;color:#f0c674}
  .itl-card-deck-thumbs{display:flex;gap:2px;margin-left:auto}
  .itl-card-deck-thumbs>*{width:22px;height:22px;border-radius:3px}
  .itl-card-deck-folder>:is(.twice,.missing){flex:1 0 100%;color:#e0a030}
  .itl-card-deck-thumb{flex:none;display:flex;align-items:center;justify-content:center;box-sizing:border-box;overflow:hidden;background:#333;
    color:#888;font-size:10px;line-height:1.2;text-align:center}
  .itl-card-deck-thumb img{width:100%;height:100%;object-fit:cover;display:block}
  .itl-card-deck-thumb.icon img{object-fit:contain}
  .itl-card-deck-left>.itl-card-deck-thumb{width:64px;height:64px;border:1px solid #444;border-radius:5px}
  .itl-card-deck-left.pic{width:64px}
  .itl-card-deck td>.itl-card-deck-thumb{width:30px;height:30px;border-radius:3px;font-size:0}
  .itl-card-deck-picture{display:flex;align-items:center;gap:6px;box-sizing:border-box;width:100%;min-width:0;min-height:30px;padding:2px 7px 2px 3px;
    background:#1e1e1e;color:#e6e6e6;border:1px solid #4b4b4b;border-radius:5px;font:13px/1.3 ${FONT};text-align:left;cursor:pointer}
  .itl-card-deck-picture:hover{border-color:#777}
  .itl-card-deck-picture:focus-visible{outline:none;border-color:#e0a030}
  .itl-card-deck-picture .itl-card-deck-thumb{width:24px;height:24px;border-radius:3px}
  .itl-card-deck-picture .words{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .itl-card-deck-picture i{display:block;font:11px/1.3 ${FONT};color:#e0a030;overflow:hidden;text-overflow:ellipsis}
  .itl-card-deck-picture.none .words{color:#888}
  .itl-card-deck-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;max-height:350px;overflow:auto;overscroll-behavior:contain;margin:8px 0 5px;outline:none}
  .itl-card-deck-tile{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0;padding:4px 2px;background:none;border:1px solid transparent;
    border-radius:6px;color:#ddd;font:11px/1.25 ${FONT};cursor:pointer}
  .itl-card-deck-tile:hover,.itl-card-deck-tile:focus-visible{background:#3a3a3a;outline:none}
  .itl-card-deck-tile.on{border-color:#e0a030}
  .itl-card-deck-tile .itl-card-deck-thumb{width:64px;height:64px;border-radius:4px}
  .itl-card-deck-tile .words{width:100%;max-height:2.5em;overflow:hidden;overflow-wrap:anywhere;text-align:center}
  .itl-card-deck-left .itl-card-deck-place{width:100%;padding:1px 0;font-size:10.5px}
  .itl-card-deck-placing{margin:-10px;padding:10px;outline:none}
  .itl-card-deck-tabs{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}
  .itl-card-deck-tabs .on{border-color:#e0a030;color:#e0a030}
  .itl-card-deck-frame{position:relative;overflow:hidden;margin:8px auto;background:#111;outline:1px solid #ffffffaa;cursor:grab;touch-action:none;user-select:none}
  .itl-card-deck-frame:active{cursor:grabbing}
  .itl-card-deck-frame img{display:block;width:100%;height:100%;max-width:none;object-fit:cover;pointer-events:none}
  .itl-card-deck-placing .line{display:flex;align-items:center;gap:7px;margin-top:7px}
  .itl-card-deck-placing .line .itl-card-hint{flex:1}
  .itl-card-deck-placing .line b{width:46px;text-align:right;font-weight:600}
  .itl-card-deck-placing input[type=range]{flex:1;width:auto;margin:0;padding:0;accent-color:#e0a030}
  .itl-card-deck-wide{display:block;width:100%;margin-top:6px}
  .itl-card-deck td[data-kind=picture]{min-width:160px}
  .itl-card-deck-empty{padding:12px;text-align:center;color:#999;border:1px dashed #4b4b4b;border-radius:7px}
  .itl-card-deck-foot{display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}
  .itl-card-deck-row{display:flex;gap:7px}
  .itl-card-deck-row .itl-card-btn{flex:1;padding:6px 9px}
`);

// ---------- the nodes around a Deckbuilder ----------
/** What is wired into an input: { source, slot }, a node and which of its outputs, or null. */
function wireOf(node, inputName) {
  const link = node.inputs?.find((i) => i.name === inputName)?.link;
  if (link == null) return null;
  const { graph } = node, { links } = graph ?? {}, found = links?.get ? links.get(link) : links?.[link];
  const source = found && graph.getNodeById(found.origin_id);
  return source ? { source, slot: Number(found.origin_slot) } : null;
}

/** The node wired into an input, or null. */
const sourceOf = (node, inputName) => wireOf(node, inputName)?.source ?? null;

const isOfType = (node, id) => node?.type === id || node?.comfyClass === id;

// Only the first output of an ITL Card Layout is a layout: `frame_boxes` is a text too, and can be wired in by mistake.
const isLayoutWire = (wire) => isOfType(wire?.source, LAYOUT_ID) && wire.slot === 0;

/** The ITL Card Layout node whose layout is wired into `layout`, or null. */
export function upstreamLayoutNode(node) {
  const wire = wireOf(node, "layout");
  return isLayoutWire(wire) ? wire.source : null;
}

/** The layout object of the ITL Card Layout wired into "layout", or null: none is wired, or it cannot be read now. */
export const upstreamLayout = (node) => upstreamLayoutNode(node)?._cardLayout ?? null;

// What is wired into an input, as wireOf gives it. Reroutes are passed by: it is what comes from behind them.
function wireBehind(node, inputName) {
  let wire = wireOf(node, inputName);
  const seen = new Set();
  while (wire && /reroute/i.test(wire.source.type) && wire.source.inputs?.length === 1) {
    if (seen.has(wire.source)) return null;
    seen.add(wire.source);
    wire = wireOf(wire.source, wire.source.inputs[0].name);
  }
  return wire;
}

/** The node wired into an input, or null. Reroutes are passed by: it is the one behind them. */
export const sourceBehind = (node, inputName) => wireBehind(node, inputName)?.source ?? null;

/** The name of the output of an ITL Card Layout that is wired into `layout` and is none, also through reroutes; "" when all is well. */
export function wrongLayoutWire(node) {
  const wire = wireBehind(node, "layout");
  return isOfType(wire?.source, LAYOUT_ID) && !isLayoutWire(wire) ? wire.source.outputs?.[wire.slot]?.name ?? "another one" : "";
}

/** What the page says of such a wire. */
export const saidOfWrongWire = (output) => `"layout" is wired to the output ${output}: take the output layout`;

/** The node of a type that is wired into an input, also through reroutes, or null. */
function sourceOfType(node, inputName, id) {
  const source = sourceBehind(node, inputName);
  return isOfType(source, id) ? source : null;
}

/** The Deckbuilder wired into "deck" of an ITL Card Composer or an ITL Card Print Sheet, also through reroutes, or null. */
export const deckbuilderOf = (node) => sourceOfType(node, "deck", NODE_ID);

/** The Layout and the Composer wired into an ITL Card Print Sheet, also through reroutes: { layoutNode, composer }, each of them or null. */
export const sheetSources = (node) => ({ layoutNode: wrongLayoutWire(node) ? null : sourceOfType(node, "layout", LAYOUT_ID), composer: sourceOfType(node, "cards", COMPOSER_ID) });

/**
 * The Deckbuilders that count an ITL Card Composer among those that make their deck (composersBehind): the deck may come through other
 * nodes than reroutes. They judge their cards by the wires of that Composer, so they hear of its runs.
 */
export const deckbuildersOf = (composer) => (composer.graph?.nodes ?? []).filter((n) => isOfType(n, NODE_ID) && composersBehind(n).includes(composer));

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

/** The wires into `art` and `frame` of a Composer as a text: the link of each, and whether the node at its other end runs. */
const wiresOf = (composer) => C.WIRED_COLUMNS.map((name) => {
  const link = composer.inputs?.find((i) => i.name === name)?.link ?? null;
  return link === null ? "" : `${link}:${sourceOf(composer, name)?.mode ?? ""}`;
}).join(" ");

/**
 * The picture columns that a Composer gets through a wire. The page can only guess: a wire counts when the node at its other end is
 * neither muted nor bypassed. The node that does not run may stand further away, behind a reroute or in a subgraph, so a run of the
 * Composer has the last word (wires, kept by takeReport), for as long as the wires are the ones it was told of.
 */
function wiredInto(composer) {
  const said = wires.of(composer), isLinked = (name) => Boolean(composer.inputs?.some((i) => i.name === name && i.link != null));
  if (said?.links === wiresOf(composer)) return said.wired.filter(isLinked);
  return C.WIRED_COLUMNS.filter((name) => isLinked(name) && ![NEVER, BYPASS].includes(sourceOf(composer, name)?.mode));
}

/** The picture columns that a wire into the Composer fills, in every run of the deck of this node. */
const wiredColumns = (node) => C.wiredByAll(composersBehind(node).map(wiredInto));

/** Whether a wire says which cards a Composer makes: what its widgets hold, or give in their place, does not count then. */
const isMadeByWire = (composer) => Boolean(composer.inputs?.some((i) => ["make", "card_number"].includes(i.name) && i.link != null));

/**
 * The names the server has for a node: its id, and in a subgraph the ids of the subgraph nodes that lead to it in front of
 * it, as in "6:3". There is one for every place where the subgraph is used and runs; `resting` counts the places whose
 * subgraph node is muted or bypassed too. None when the node cannot be found.
 */
export function serverNames(node, { resting = false } = {}) {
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

/** Whether a node sits only in subgraphs that are muted or bypassed: it is there, but no run reaches it. */
export const isAsleep = (node) => !serverNames(node).length && serverNames(node, { resting: true }).length > 0;

let making = Promise.resolve();         // one such run after the other: each sets widgets and puts them back

/**
 * Queue one run of some nodes and of what they need, for the other buttons of the card nodes than ComfyUI's Run. For that run the
 * widgets named in `wanted` give the values there to ComfyUI, not the ones they hold ("Make this card" sets `make` and `card_number` of
 * the Composers): the workflow itself does not change, so there is nothing in it to undo or to save. There must be one such widget, or
 * "busy" cannot be told from "refused"; it may be given the value it has. Gives "made", or why it was not: "refused" by the server, or
 * "busy", when ComfyUI was still sending another run. Then this one waits in ComfyUI's line and cannot be taken out of it; the values are
 * put back before its turn, or the other run would get them too, so it makes what the nodes' own widgets say.
 */
export function runAlone(nodes, wanted) {
  const run = async () => {
    const set = nodes.flatMap((n) => n.widgets.filter((w) => Object.hasOwn(wanted, w.name)))
      .map((widget) => ({ widget, serializeValue: widget.serializeValue, afterQueued: widget.afterQueued }));
    let isAsked = false;                                    // whether ComfyUI has read a value for this run
    const putBack = () => { for (const { widget, ...before } of set.splice(0)) Object.assign(widget, before); };
    for (const { widget, afterQueued } of set) {
      widget.serializeValue = () => { isAsked = true; return wanted[widget.name]; };
      // ComfyUI calls it as soon as the run has been sent, before it works on the next one.
      widget.afterQueued = function (...args) { putBack(); return afterQueued?.apply(this, args); };
    }
    // By name, ComfyUI runs only what these nodes need; without a name for each of them the whole workflow runs.
    const names = nodes.map((n) => serverNames(n));
    try {
      const answer = await app.queuePrompt(0, 1, names.every((some) => some.length) ? names.flat() : undefined);
      if (answer !== false) return "made";
      return isAsked ? "refused" : "busy";
    } finally { putBack(); }
  };
  making = making.then(run, run);
  return making;
}

const MOST_KEPT = 10;                   // nodes whose state is remembered

/**
 * A place for what a node knows from its last run. ComfyUI's undo builds every node anew, and the pictures of the last run stay: so does
 * what is kept here, by the workflow and the id of the node. `of(node)` gives it or null; a node that is not in a workflow has none.
 */
export function memory() {
  const kept = new Map(), keyOf = (node) => (node.graph && node.id !== -1 ? `${flowOf(node)}|${node.id}` : null);
  return {
    of: (node) => kept.get(keyOf(node)) ?? null,
    keep(node, state) {
      const key = keyOf(node);
      if (key === null) return;
      kept.delete(key);
      kept.set(key, state);
      if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value);
    },
  };
}
const checks = memory();
const wires = memory();                 // of a Composer: { links, wired }, what its last run said was wired, and the wires it had then

/** Tell ComfyUI that one change is complete: it keeps a step of undo now. One that cannot be told does so when it likes. */
export function keepStep() {
  const { canvas } = app;
  if (typeof canvas?.emitBeforeChange !== "function" || typeof canvas.emitAfterChange !== "function") return;
  canvas.emitBeforeChange();
  canvas.emitAfterChange();
}

const shortened = (text) => { const [start, isCut] = C.cutText(text, MOST_NAMED); return isCut ? `${start}...` : start; };
const counted = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const sixLetters = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => String.fromCharCode(97 + n % 26)).join("");

// ---------- pictures ----------
const COLUMN_LABELS = { art: "Art", frame: "Frames", icons: "Icons" };
const labelOf = (column) => (Object.hasOwn(COLUMN_LABELS, column) ? COLUMN_LABELS[column] : C.quoted(column.charAt(0).toUpperCase() + column.slice(1)));
const folderWord = (column) => (column === "frame" ? "frames" : "art");       // as in the sentence of drawCard
const keptFolder = (name) => C.cutText(name, C.MOST_FOLDER_NAME)[0] || "folder";       // its name in a deck; "" is for single pictures

/** The pictures of a deck for drawCard. A column that a wire into the Composer fills has one for every card; the page cannot show it. */
function drawnPictures(deck, wired) {
  const { url, iconUrl } = deckPictures(deck);
  return { url: (column, name) => (wired.includes(column) ? NO_FILE : url(column, name)), iconUrl };
}

const saidOfWires = (columns) => (columns.length > 1 ? `${columns.join(" and ")} come through wires into the ITL Card Composer. A run shows them.`
  : `${columns[0]} comes through a wire into the ITL Card Composer. A run shows it.`);

/** A small picture, loaded when it comes into sight; without an address the words instead. */
function setThumb(box, url, words = "") {
  const shows = url ?? `: ${words}`;
  if (box.itlShows === shows) return;
  box.itlShows = shows;
  const img = url ? Object.assign(el("img"), { alt: "", loading: "lazy", decoding: "async", draggable: false }) : null;
  if (img) img.src = url;
  box.replaceChildren(...(img ? [img] : words ? [words] : []));
}

function thumb(url, title = "", cls = "") {
  const box = el("span", `itl-card-deck-thumb ${cls}`, null, title);
  setThumb(box, url);
  return box;
}

// ---------- writing into a text box ----------
/**
 * Write the result of a text function into the text box that has the focus, as if it had been typed: its `input` event goes out, and
 * its own undo takes the change back. Only document.execCommand does that; a value that is set is not in that undo.
 */
function applyToBox(box, { text, start, end }) {
  if (box.value !== text) {
    const { from, to, text: piece } = C.changedPart(box.value, text);
    box.setSelectionRange(from, to);
    try { document.execCommand(piece ? "insertText" : "delete", false, piece); } catch { /* a browser that has it no more */ }
    if (box.value !== text) {
      box.setRangeText?.(text, 0, box.value.length, "end");
      if (box.value !== text) box.value = text;
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  box.setSelectionRange(start, end);
}

/** The mark that Ctrl+B or Ctrl+I stands for, or undefined for any other key. */
const markOfKey = (e) => ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? { b: "**", i: "*" }[e.key?.toLowerCase()] : undefined);

/** `{name}` in a tooltip or a list. */
const inBraces = (name) => `{${C.quoted(name)}}`;
const disc = (words) => el("span", "itl-card-deck-disc", words);

// "a.png, b.png, c.png and 4 more"
const firstThree = (texts) => texts.slice(0, 3).join(", ") + (texts.length > 3 ? ` and ${texts.length - 3} more` : "");

const inLowerCase = (files) => files.map((file) => ({ ...file, name: file.name.toLowerCase() }));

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
    Object.assign(this, { node, widget, blocks: new Map(), rest: 0, soon: 0, dragged: null, look: "", jsonIn: "", jsonLink: null,
      foldersLook: "", isReading: false, isGone: false, panel: null, copies: new Map(), areFoldersKept: false,
      known: null, lastBox: null, helper: null, spent: "", isPressed: false, touched: null,
      // Of the check. `turn` counts its starts: a pass that is not the last one ends. `judged` has what is known of a card, `counts` of all.
      // `progress` is the number of cards a pass has judged, once it tells how far it is, else null. `isLookNew` says that no pass is over yet
      // since the layout, the lists of pictures or the wires changed: then every card is in doubt, and a pass is on its way.
      checking: 0, turn: 0, lookAt: 0, typedAt: -Infinity, isOpened: false, judged: new WeakMap(), counts: null, progress: null, isLookNew: false,
      filter: "", chips: new Map(), fontLoads: 0, lostFonts: [],          // the font files that the wired layout names and that are not there
      // What the wired layout and the lists of pictures are now, as texts, with the stamps of both, and the columns that a wire into the
      // Composer fills: what a run says counts only by the same three.
      drawnWith: { layout: undefined, lists: "", wired: [], stamps: null },
      // What stays when the node is built anew: `look` is what all cards are judged by, as text, `drawn` holds what the drawing said of
      // a card by it, and `run` what the runs said, by the key of the layout, the pictures, the wires and the card (runKey).
      // `isOutrun` says that a font has changed since the last run began: what that one says of the cards is no longer true.
      check: { look: null, drawn: new Map(), run: new Map(), secondsPerCard: undefined, isOutrun: false } });
    node._cardDeck = null;
    node._cardChosen = 0;
    node._cardDeckChanged = (reason) => this.changed(reason);
    node._cardRedraw = () => this.redrawSoon();
    node._cardLayoutSaved = (name, before) => this.layoutSaved(name, before);
    node._cardTakeReport = (report, composer) => this.takeReport(report, composer);
    node._cardShow = (index, stamp) => this.showCard(index, stamp);
    this.root = el("div", "itl-card-deck");
    this.inner = el("div", "itl-card-deck-in");
    this.root.append(this.inner);
    this.root.addEventListener("error", (e) => this.noteMissing(e.target), true);          // of a picture; it does not bubble
    this.root.addEventListener("pointerdown", () => { this.isPressed = true; }, true);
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
    const onRelease = () => { this.isPressed = false; this.refilterSoon(); };
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, onRelease, true);
    const onStart = () => { this.check.isOutrun = false; };                     // this run reads the fonts anew: its word counts
    app.api.addEventListener("execution_start", onStart);
    const unfollow = onFontsChanged(() => this.fontsChanged());
    chainCallback(node, "onRemoved", () => {
      this.isGone = true;
      unfollow();
      app.api.removeEventListener("executed", onRun);
      app.api.removeEventListener("execution_start", onStart);
      window.removeEventListener("keydown", onKey, true);
      for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, onRelease, true);
      clearTimeout(this.rest);
      clearTimeout(this.soon);
      clearTimeout(this.checking);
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
      if (!found.ok) return found;
      return { ok: true, text: C.writeDeck({ ...found.deck, layout: found.deck.layout || this.layoutFile() }),
        said: () => (this.areFoldersKept ? "The folders for the pictures were kept." : "") };
    };
    this.importers = [
      { label: "A deck file (.json)", hint: "saved or exported by this node, or a plain list of cards", accept: ".json", read: reader(C.readDeck) },
      { label: "A sheet (.csv)", hint: "the first line holds the column names, one line per card", accept: ".csv", read: reader(readSheet) },
    ];
    const sheet = () => {
      const { cards } = C.readDeck(widget.value).deck ?? { cards: [] };
      const layout = upstreamLayout(node);
      return { cards, columns: [...C.allColumns(layout, cards).flat(), ...C.placeColumns(layout, cards)] };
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
      open: (text, name, origin) => {
        widget.value = namedDeck(origin === "import" ? this.withFolders(text) : text, name);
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

  /**
   * The text of a deck that takes the place of the open one by an import. One that brings no folders for the pictures gets the
   * ones of the open deck: the ones it has now, which can be others than when Import was pressed.
   */
  withFolders(text) {
    const read = C.readDeck(text), hasFolders = (deck) => Object.keys(deck?.pictures ?? {}).length > 0;
    this.areFoldersKept = read.ok && !hasFolders(read.deck) && hasFolders(this.deck);
    return this.areFoldersKept ? C.writeDeck({ ...read.deck, pictures: this.deck.pictures }) : text;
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
      this.status.say([`Read ${counted(this.cards.length, "card")} from json_in. Save keeps them in ${DECKS_DIR}.`, read.said()].filter(Boolean).join(" "), "ok");
    }
  }

  // ----- the parts that stay -----
  build() {
    this.folders = el("div", "itl-card-deck-pics");
    this.strip = el("div", "itl-card-deck-check");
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
    this.tools.append(views, this.search, this.fromJson, el("span", "itl-card-hint itl-card-deck-help", "{ember} icon   {3} number   **bold**   *italic*   ***both***"));

    this.shared = el("div", "itl-card-deck-tools");         // in table view: one row of buttons for all text boxes
    this.sharedRow = this.writingRow(() => (this.lastBox && this.list.contains(this.lastBox) ? this.lastBox : null));
    this.shared.append(this.sharedRow, el("span", "itl-card-hint", "acts on the text box you clicked last"));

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
    this.list.addEventListener("scroll", () => this.leaveUnseen(), { passive: true });
    this.list.addEventListener("focusout", () => this.refilterSoon());
    // ComfyUI's new node design leaves the wheel to an element with this mark that holds the focus, as its own text boxes do.
    this.list.dataset.captureWheel = "true";
    this.list.tabIndex = -1;
    this.list.addEventListener("pointerdown", (e) => {
      if (e.target.closest("input,select,textarea,button")) return;
      this.list.focus({ preventScroll: true });
      this.touched = e.target;                              // the card under it is the one that is worked on, see workedCard
    });
    this.main.append(this.side, this.list);
    this.foot = el("div", "itl-card-hint itl-card-deck-foot");
    this.actions = el("div", "itl-card-deck-row");
    this.add = this.button("+ Add card", "An empty card at the end of the deck", () => this.addCard());
    this.add.style.flex = "2";
    this.make = this.button("\u25b6 Make this card", "Runs only the ITL Card Composer, for the chosen card", () => this.makeChosen());
    this.actions.append(this.add, this.make);
    this.inner.append(this.folders, this.strip, this.tools, this.shared, this.main, this.foot, this.actions);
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

  // The keys of the writing helpers come first. Delete and Backspace: a text field keeps them. Anywhere else in the node ComfyUI would remove it, with all its cards.
  key(e) {
    const at = document.activeElement;
    if (isTextField(at) && (this.root.contains(at) || this.panel)) this.typedAt = performance.now();
    // Ctrl+B in any text field is a slip of someone who writes: ComfyUI would bypass the node.
    if (this.writingKey(e, at) || (markOfKey(e) && isTextField(at) && this.root.contains(at))) { claimKey(e); return; }
    if (!["Delete", "Backspace"].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || isTextField(at)) return;
    if (!isAsking() && !this.panel && !this.root.contains(at) && !this.root.matches(":hover")) return;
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
    this.copies.clear();
    this.look = "";
    this.search.value = "";
    this.filter = "";
    this.isOpened = true;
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
      this.keepFocus(() => {
        this.settle();
        this.showCells();
        this.redraw();
      });
    }
    this.node.setDirtyCanvas?.(true, true);
  }

  /** Do what puts the list together anew. That takes the focus away: a cell that is still there gets it back, with its cursor. */
  keepFocus(work) {
    const at = document.activeElement, held = at !== this.list && this.list.contains(at) ? at : null;
    const marked = held && "selectionStart" in held ? [held.selectionStart, held.selectionEnd] : null;      // a dropdown has none
    work();
    if (!held?.isConnected || document.activeElement === held) return;
    held.focus({ preventScroll: true });
    if (marked) try { held.setSelectionRange(...marked); } catch { /* a kind of input without a selection */ }
  }

  /** What depends on all cards. */
  settle() {
    clearTimeout(this.rest);
    this.files.refresh();
    this.drawMadeWith();
    this.drawFolders();
    this.drawFoot();
    this.showSample();
    this.recheck();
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
    this.search.value = this.filter = "";                   // an empty card would not be found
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
      const outcome = await runAlone(composers, { make: C.MAKE[1], card_number: number });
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
      const at = cards.indexOf(card) + 1, copy = { ...card };
      if (this.judged.has(card)) this.judged.set(copy, this.judged.get(card));
      cards.splice(at, 0, copy);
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

  /** Another layout, a change in it, or a wire that came or went: many changes in a row are one drawing. The cursor stays where it is. */
  redrawSoon() {
    clearTimeout(this.soon);
    this.soon = setTimeout(() => this.keepFocus(() => this.redraw()), 0);
  }

  redraw() {
    const layout = upstreamLayout(this.node), [columns] = this.columnsOf(this.cards);
    this.takeStamps();
    this.columns = columns.map((name) => ({ name, kind: C.cellKind(layout, name), marks: C.cellMarks(layout, name), choices: C.choices(layout, name) }));
    this.artColumn = C.artColumns(layout)[0] ?? null;       // the one a card shows at the start of its line
    this.canPlace = C.placeFields(layout).length > 0;       // whether a card has a picture that can be placed
    const look = JSON.stringify([this.view, this.columns, this.artColumn, this.canPlace]);
    if (look !== this.look) this.blocks.clear();            // the cards have to be built anew
    this.look = look;
    for (const [view, button] of Object.entries(this.viewButtons)) button.classList.toggle("on", view === this.view);
    this.main.classList.toggle("table", this.view === "table");
    this.shared.style.display = this.view === "table" && this.cards.length ? "" : "none";
    this.sharedRow.itlShow();
    this.drawMadeWith();
    const jsonLink = this.node.inputs?.find((i) => i.name === "json_in")?.link ?? null;
    if (jsonLink !== this.jsonLink) [this.jsonLink, this.jsonIn] = [jsonLink, ""];             // what came through another wire
    this.fromJson.style.display = jsonLink === null ? "none" : "";
    this.drawFolders();
    this.drawList();
    this.drawFoot();
    this.drawDraft();
    this.readFonts();
    this.recheck();
  }

  /** Load the fonts of the wired layout, draw the chosen card with them, and name the ones that are not there. */
  async readFonts() {
    const load = ++this.fontLoads, layout = upstreamLayout(this.node), { missing } = layout ? await loadFonts(layout) : { missing: [] };
    if (this.isGone || load !== this.fontLoads || upstreamLayout(this.node) !== layout) return;
    if (layout) this.drawDraft();
    this.lostFonts = [...new Set(missing.map(({ file }) => file))];
    this.drawCheck();
  }

  /**
   * A font file of the user came, went or was replaced: the letters of the cards are others. What the check drew and what the runs said
   * is forgotten, as with a copy that was made again (showAgain), and a run that is under way has drawn with the old file: it has no word.
   * No card of the list is built anew: someone may be typing in one.
   */
  fontsChanged() {
    this.check.run.clear();
    this.check.isOutrun = true;
    this.check.look = null;
    checks.keep(this.node, this.check);
    this.readFonts();
    this.recheck();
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
      else if (wrongLayoutWire(this.node)) this.noLayout.replaceChildren(saidOfWrongWire(wrongLayoutWire(this.node)));
      else this.noLayout.replaceChildren("Wire an ITL Card Layout into ", el("code", "", "layout"), " to see the card.");
      return;
    }
    const { wired } = this.drawnWith, drawn = drawCard(this.pic, layout, card, DRAFT_WIDTH, drawnPictures(this.deck, wired));
    const wrong = (this.runOf(C.cardStamp(card)) ?? drawn).map((w) => w.message);
    const sources = wired.length ? C.pictureSources(layout, []) : [], empty = wired.filter((name) => sources.includes(name));         // what the draft cannot show
    this.about.replaceChildren(el("b", "", shortened(C.cardLabel(card, this.node._cardChosen))),
      `Card ${this.node._cardChosen + 1} of ${this.cards.length}`, ...(empty.length ? [el("div", "itl-card-deck-wire", saidOfWires(empty))] : []),
      ...(wrong.length ? [el("div", "", shortened(`\u26a0 ${wrong[0]}${wrong.length > 1 ? ` (and ${wrong.length - 1} more)` : ""}`), wrong.join("\n"))] : []));
  }

  /** The wired Layout node shows the chosen card as its sample. Of several decks behind it, the first one counts. */
  showSample() {
    const layoutNode = upstreamLayoutNode(this.node);
    if (layoutNode && deckbuildersBehind(layoutNode)[0] === this.node) layoutNode._cardLayoutEditor?.takeSample();
  }

  // ----- the check -----
  /**
   * Judge every card by the warnings of its drawing. A card whose text has not changed is not drawn again, so after a change of one card
   * this is one drawing. All of them are drawn after a change of the layout, of the lists of pictures or of the wires into the Composer;
   * that one waits until the changes rest. A new start ends the one before.
   */
  recheck() {
    this.takeStamps();
    const { check, drawnWith: { lists, wired } } = this, layout = upstreamLayout(this.node), look = `${JSON.stringify(layout)} ${lists} ${wired.join("+")}`, turn = ++this.turn;
    if (look !== check.look) {
      check.look = look;
      check.drawn.clear();
      this.lookAt = performance.now();
      this.isLookNew = true;
    }
    const wait = this.isOpened ? 0 : this.lookAt + CHECK_REST - performance.now();
    clearTimeout(this.checking);
    this.checking = setTimeout(async () => {
      if (layout) await loadFonts(layout);
      if (turn === this.turn && !this.isGone) this.judge(layout, turn);
    }, Math.max(0, wait));
  }

  /** One pass over all cards, in slices. A card cannot be stopped half way, so none begins while someone types: the letters come first. */
  judge(layout, turn) {
    const { cards, check: { drawn } } = this, root = el("div"), shown = drawnPictures(this.deck, this.drawnWith.wired), began = performance.now(), isNew = this.isOpened || !this.counts;
    // The drawing only has to know that there is a picture: with its address the browser would load the pictures of the whole deck.
    const pictures = { url: (...of) => shown.url(...of) && NO_FILE, iconUrl: (name) => shown.iconUrl(name) && NO_FILE };
    let at = 0, told = 0;
    const tell = () => {
      this.counts = null;
      this.progress = at;
      this.drawCheck();
      this.drawFoot();
    };
    this.isOpened = false;
    const slice = () => {
      if (turn !== this.turn || this.isGone) return;
      const start = performance.now(), wait = this.typedAt + TYPING_REST - start;
      if (wait > 0) {                                       // what the chips say of the look before must not stay until the typing is over
        if (this.isLookNew && (this.counts || this.progress !== at)) tell();
        this.checking = setTimeout(slice, wait);
        return;
      }
      do {
        const card = cards[at];
        if (!card) break;
        const text = JSON.stringify(card);
        if (!drawn.has(text)) {
          drawn.set(text, { stamp: C.cardStamp(card), warnings: layout ? drawCard(root, layout, card, DRAFT_WIDTH, pictures) : null });
        }
        this.judged.set(card, drawn.get(text));
        at++;
      } while (performance.now() - start < SLICE);
      if (at >= cards.length) { this.judgedAll(); return; }
      const now = performance.now();
      if ((isNew || now - began > QUIET) && now - told > TELL) {
        told = now;
        tell();
        this.mark();
      }
      this.checking = setTimeout(slice, 0);
    };
    slice();
  }

  judgedAll() {
    const reasons = this.cards.map((card) => this.reasonsOf(card));
    this.counts = reasons.every(Boolean) ? C.checkCounts(reasons) : null;
    this.progress = null;
    this.isLookNew = false;
    const { drawn } = this.check;
    if (drawn.size > 2 * this.cards.length + PIECE) {       // the texts a card had while it was typed
      const used = new Set(this.cards.map((card) => this.judged.get(card)));
      for (const [text, one] of drawn) if (!used.has(one)) drawn.delete(text);
    }
    checks.keep(this.node, this.check);
    this.mark();
    this.drawCheck();
    this.refilter();
    this.drawFoot();
  }

  /** Whether a chip or the search leaves cards out of the list. */
  get isNarrowed() { return Boolean(this.filter || this.search.value.trim()); }

  refilterSoon() { if (this.isNarrowed) setTimeout(() => this.refilter(), 0); }

  /**
   * With a chip or a search on, a card that does not belong in the list any more leaves it, but not while someone works on it. The list
   * never moves while the pointer is pressed or drags a card: the click would land on another card. Nor while a panel or a question is
   * open: it hangs on a button of the list, and has the focus.
   */
  refilter() {
    if (!this.isNarrowed || this.isPressed || this.dragged || this.isGone || this.panel || isAsking()) return;
    if (this.findCards().join() === this.found.join()) return;
    this.keepFocus(() => this.drawList());
    if (this.workedCard()) this.showChosen();
    this.drawFoot();
  }

  /**
   * The card of the list that someone works on, or null: the panel that is open hangs on one of its buttons, or it has the focus, in a
   * text, on a button or on a dropdown. A panel changes the card while the focus is in the panel.
   */
  workedCard() {
    const cardOf = (at) => (at && this.list.contains(at) ? [...this.blocks].find(([, block]) => block.contains(at))?.[0] ?? null : null);
    const at = document.activeElement;                      // the list itself has it after a click on a card beside its boxes and buttons
    return cardOf(this.panel?.anchor) ?? cardOf(at === this.list ? this.touched : at);
  }

  /**
   * Note the stamps of the wired layout and of the lists of pictures, as the report of a run has them, and the columns that a wire into the
   * Composer fills. Without a wired layout there are no stamps. Gives whether the wires are others than before.
   */
  takeStamps() {
    const layout = upstreamLayoutNode(this.node)?.widgets?.find((w) => w.name === "layout_json")?.value, lists = JSON.stringify(this.deck?.pictures ?? {});
    const wired = wiredColumns(this.node), before = this.drawnWith, isRewired = wired.join() !== before.wired.join();
    if (layout === before.layout && lists === before.lists && !isRewired) return false;
    const stamps = typeof layout === "string" ? [C.cardStamp({ layout }), C.picturesStamp(this.deck?.pictures ?? {})] : null;
    this.drawnWith = { layout, lists, wired, stamps };
    if (isRewired) this.showWires();
    return isRewired;
  }

  /** A wire into the Composer came or went: the picture cells and the draft name it. No card is built anew: someone may be typing in one. */
  showWires() {
    for (const block of this.blocks.values()) {
      block.itlThumb?.itlShow();
      for (const cell of block.itlCells) if (cell.kind === "picture") cell.input.itlShow?.();
    }
    this.drawDraft();
  }

  /** The warnings a run had for a card with this stamp, or null: none made it as it is now, with the layout, the pictures and the wires there are now. */
  runOf(stamp) {
    const { stamps, wired } = this.drawnWith;
    return (stamps && this.check.run.get(C.runKey(...stamps, wired, stamp))) ?? null;
  }

  /** The warnings of a card: those of the last run, where it speaks of this card, else those of the draft; null while there are none. */
  warningsOf(card) {
    const drawn = this.judged.get(card);
    return drawn ? this.runOf(drawn.stamp) ?? drawn.warnings : null;
  }

  reasonsOf(card) {
    const warnings = this.warningsOf(card);
    return warnings && C.cardReasons(warnings);
  }

  /**
   * Keep what a run says of the cards it made: { layout, pictures, wired, seconds, cards: [{ stamp, warnings }] }. It is kept by what the run
   * had, not by what there is now: with another job in line, the layout can have been changed long before the run began. So a
   * Composer with a layout of its own has no word here, a card may stand at another place, and a run of one card leaves the others.
   */
  takeReport(report, composer = null) {
    if (this.check.isOutrun) return;
    const { check } = this, { run } = check, most = RUNS_KEPT * Math.max(this.cards.length, report.cards.length) + PIECE;
    for (const { stamp, warnings } of report.cards) {
      const key = C.runKey(report.layout, report.pictures, report.wired, stamp);
      run.delete(key);                                      // the newest stand last
      run.set(key, warnings);
    }
    for (const key of run.keys()) {
      if (run.size <= most) break;
      run.delete(key);
    }
    // One card alone says too little of the time a deck takes: with it the estimate jumped after every "Make this card".
    if (report.cards.length > 1 && report.seconds > 0) check.secondsPerCard = report.seconds / report.cards.length;
    checks.keep(this.node, check);
    // The run knows what was wired: a node in front of the Composer can be muted, also far away, without a word to this node. Where
    // that is another thing than the page took it for, all cards are judged again.
    if (composer && Array.isArray(report.wired)) {
      wires.keep(composer, { links: wiresOf(composer), wired: C.WIRED_COLUMNS.filter((name) => report.wired.includes(name)) });
    }
    if (this.takeStamps()) { this.recheck(); return; }
    this.drawDraft();
    this.countAgain();
  }

  /** What the runs said is another now. A pass that tells how far it is, or one that is still to come for a new look, takes it in at its end. */
  countAgain() { if (this.progress === null && !this.isLookNew) this.judgedAll(); }

  /** The chips over the list. One stays the same element as long as it is there: it may be pressed while the check goes on. */
  drawCheck() {
    const { counts, cards } = this, layout = upstreamLayout(this.node), chips = [];
    const add = (id, words, look, title = "") => chips.push({ id, words, look, title });
    const number = layout?.fields.length, wrongWire = wrongLayoutWire(this.node);
    if (number) add("layout", `\u2713 Layout: ${shortened(this.layoutFile() || "not saved yet")}, ${counted(number, "field")}`, "good");
    else add("layout", `\u26a0 ${layout ? "The layout has no fields yet" : upstreamLayoutNode(this.node) ? "The wired layout cannot be read" : wrongWire ? saidOfWrongWire(wrongWire) : "No layout is wired in"}`, "warn");
    // A font is a thing of the layout: it is said here once, and no card is marked for it.
    if (number && this.lostFonts.length) add("fonts", `\u26a0 ${counted(this.lostFonts.length, "font")} missing`, "warn", this.lostFonts.join("\n"));
    // While a check runs: what it has found so far. That all is well can only be said at its end.
    const { progress } = this, isBusy = progress !== null, seen = isBusy ? C.checkCounts(cards.slice(0, progress).map((card) => this.reasonsOf(card) ?? [])) : counts;
    const say = (id, good, bad, end = "") => {
      if (seen[id]) add(id, `\u26a0 ${counted(seen[id], "card")} ${bad}${end}`, "warn", "Click to show only these cards");
      else if (good && !isBusy) add(id, `\u2713 ${good}${end}`, "good");
    };
    if (seen?.cards || (isBusy && cards.length)) {
      const hasPicture = layout?.fields.some((field) => field.kind === "picture");
      const isFromRun = !isBusy && cards.every((card) => this.runOf(this.judged.get(card)?.stamp));
      if (hasPicture || seen.pictures) say("pictures", "every card has its pictures", "without a picture");
      if (seen.icons || (!isBusy && C.pictureSources(layout, cards).includes("icons"))) say("icons", "all icons found", "with an unknown icon");
      if (isBusy) add("text", `checking \u2026 ${progress} of ${cards.length}`, "busy");
      else say("text", "all texts fit", "with text that does not fit", isFromRun ? ", checked by the last run" : "");
      say("other", "", "with another warning");
    }
    if (this.filter) add("", "Show all cards", "warn");
    this.strip.style.display = this.deck ? "" : "none";
    const boxes = chips.map(({ id, words, look, title }) => {
      let box = this.chips.get(id);
      if (!box) this.chips.set(id, box = this.button("", "", () => this.setFilter(this.filter === id ? "" : id)));
      if (box.textContent !== words) box.textContent = words;
      box.className = `itl-card-deck-chip ${look}${id && id === this.filter ? " on" : ""}`;
      box.title = title;
      box.disabled = look !== "warn" || id === "layout" || id === "fonts";
      return box;
    });
    if (boxes.length !== this.strip.children.length || boxes.some((box, i) => box !== this.strip.children[i])) this.strip.replaceChildren(...boxes);
  }

  /** Show only the cards that a chip counts, or all with "". */
  setFilter(filter) {
    this.filter = filter;
    this.drawCheck();
    this.drawList();
    this.list.scrollTop = 0;
    this.drawFoot();
  }

  /** The mark at the start of a card. One that has not been judged yet keeps the mark it had. */
  showMark(block, card) {
    const warnings = this.warningsOf(card), box = block.itlMark;
    if (!warnings || box.itlOf === warnings) return;
    box.itlOf = warnings;
    const reasons = C.cardReasons(warnings);
    box.textContent = !reasons.length ? "\u2713" : this.view === "table" ? "\u26a0" : `\u26a0 ${reasons.join(", ")}`;
    box.title = reasons.length ? [reasons.join(", "), ...warnings.map((w) => w.message)].join("\n") : "This card is ready.";
    box.classList.toggle("warn", reasons.length > 0);
  }

  /** Choose a card that a report speaks of, and bring it into sight. It may have been moved since; changed or removed, it is not that card any more. */
  showCard(index, stamp) {
    const { cards } = this, isIt = (card) => C.cardStamp(card) === stamp, at = cards[index] && isIt(cards[index]) ? index : cards.findIndex(isIt);
    if (at < 0) return false;
    if (!this.found.includes(at)) {
      this.search.value = this.filter = "";
      this.drawCheck();
      this.drawList();
      this.drawFoot();
    }
    this.choose(at);
    this.showChosen();
    return true;
  }

  // ----- the folders with the pictures -----
  drawFolders() {
    const layout = upstreamLayout(this.node), columns = this.deck ? C.pictureSources(layout, this.cards) : [];
    const lines = columns.map((column) => ({ column, part: partOf(this.deck, column) }));
    const look = JSON.stringify([Boolean(layout), Boolean(this.deck), this.isReading, C.artColumns(layout),
      lines.map(({ column, part }) => [column, this.lackOf(part), part && { ...part, files: [part.files.length, C.namesTwice(part.files), part.files.slice(0, FOLDER_THUMBS)] }])]);
    if (look === this.foldersLook) return;
    this.foldersLook = look;
    this.folders.style.display = this.deck ? "" : "none";
    if (!columns.length) {
      const words = layout ? "This layout uses no pictures and no icons." : "The folders for the pictures show up here when a layout is wired in.";
      this.folders.replaceChildren(el("div", "itl-card-hint", words));
      return;
    }
    this.folders.replaceChildren(...lines.map(({ column, part }) => this.folderLine(column, part)));
    if (C.artColumns(layout).length) {
      const row = el("div", "itl-card-deck-folder"), match = this.button("Match pictures to cards by name", "", () => this.matchPictures());
      match.disabled = this.isReading;
      row.append(match, el("span", "itl-card-hint", "A picture named like a card's id, name or title is set for that card."));
      this.folders.append(row);
    }
  }

  folderLine(column, part) {
    const line = el("div", "itl-card-deck-folder"), files = part?.files ?? [], thumbs = el("span", "itl-card-deck-thumbs"), twice = C.namesTwice(files);
    thumbs.append(...files.slice(0, FOLDER_THUMBS).map((file) => thumb(fileUrl(part, file), C.quoted(file.name), column === "icons" ? "icon" : "")));
    const choose = this.button("Choose folder\u2026", "", () => this.openPlace(column, choose));
    const again = this.button("\u27f3", "Read the folder again: new and changed pictures only", () => this.readAgain(column));
    choose.disabled = again.disabled = this.isReading;
    line.append(el("b", Object.hasOwn(COLUMN_LABELS, column) ? "" : "wide", labelOf(column)),
      part?.folder ? el("span", "itl-card-deck-from", `\u{1F4C1} ${C.quoted(part.folder)}`)
        : el("span", "itl-card-hint", part ? "single pictures" : "no folder chosen"),
      ...(part ? [el("span", "itl-card-hint", counted(files.length, "picture"))] : []), thumbs, choose, again);
    const { isMissing, gone } = this.lackOf(part);
    if (isMissing) {                      // single pictures have no folder that could be read again
      line.append(el("div", "itl-card-hint missing", "Some copies are missing in ComfyUI's input folder. "
        + (part.folder ? "\u27f3 brings them back." : "\"Add single pictures\u2026\" brings them back: add those pictures again.")));
    }
    if (gone.length) {
      line.append(el("div", "itl-card-hint missing", `${counted(gone.length, "picture")} ${gone.length === 1 ? "is" : "are"} in neither the folder nor `
        + `ComfyUI's input folder any more: ${firstThree(gone.map(C.quoted))}.`));
    }
    if (twice) line.append(el("div", "itl-card-hint twice", `${twice === 1 ? "1 name occurs" : `${twice} names occur`} twice; the first in order is used.`));
    return line;
  }

  /**
   * What the copies of a folder lack: { isMissing, gone }, whether reading the folder again can bring some back, and the names
   * of the pictures that a read has found neither in the folder nor in ComfyUI's input folder. `copies` holds what is known of
   * a file as "<subfolder>/<name>" => "asked", "there", "missing" or "gone", until the next read.
   */
  lackOf(part) {
    const files = part && this.copies.size ? part.files : [], are = (state) => (file) => this.copyOf(part, file) === state;
    return { isMissing: files.some(are("missing")), gone: files.filter(are("gone")).map((file) => file.name) };
  }

  copyOf(part, file) { return this.copies.get(`${part.subfolder}/${file.name}`); }

  /** A picture did not load. When it is a listed file whose copy is not there, and not one that is no picture, its folder says so. */
  async noteMissing(img) {
    if (img.tagName !== "IMG" || !img.src || !this.deck) return;
    const about = new URL(img.src).searchParams, subfolder = about.get("subfolder"), name = about.get("filename"), key = `${subfolder}/${name}`;
    const file = Object.values(this.deck.pictures).filter((part) => part.subfolder === subfolder).flatMap((part) => part.files).find((f) => f.name === name);
    if (!file || this.copies.has(key)) return;
    this.copies.set(key, "asked");
    const isMissing = (await missingCopies([file], subfolder)).length > 0;
    if (this.copies.get(key) !== "asked") return;           // a read, or another deck, came in between
    this.copies.set(key, isMissing ? "missing" : "there");
    if (isMissing) this.drawFolders();
  }

  /**
   * Copies are there again: their addresses are the same, so the pictures that show them are loaded anew. The lists are the same too, so
   * what a run said while the copies were gone would still count: it is forgotten.
   */
  showAgain() {
    this.check.run.clear();
    checks.keep(this.node, this.check);
    for (const block of this.blocks.values()) for (const box of block.querySelectorAll(".itl-card-deck-thumb,.itl-card-deck-cost")) box.itlShows = null;
    this.foldersLook = "";
    this.known = null;                                      // the icons in the buttons too
    this.sharedRow.itlShow();
    this.showCells();
    this.drawDraft();
    this.showSample();
    this.countAgain();
  }

  /**
   * A pop-over that its own button closes again. `onClose` is called once, however it closes. The focus that was in it goes to its button,
   * so with a chip on the card of that button stays in the list until it is left. Not to a text box: that one closes its panel by being left.
   */
  openPanel(anchor, content, width, onClose = null) {
    if (this.panel?.anchor === anchor) { this.panel.close(); return null; }
    const mine = { anchor };
    mine.close = popover(anchor, content, width, () => {
      if (this.panel === mine) this.panel = null;
      onClose?.();
      this.backTo(anchor);
    }).close;
    this.panel = mine;
    return mine;
  }

  /** A panel or a question of this button is closed. The focus it had goes to the button; the list has waited and is filtered again. */
  backTo(anchor) {
    const at = document.activeElement;
    if (anchor.tagName === "BUTTON" && anchor.isConnected && (!at || at === document.body)) anchor.focus({ preventScroll: true });
    this.refilterSoon();
  }

  openPlace(column, anchor) {
    const box = el("div"), part = partOf(this.deck, column), word = labelOf(column).toLowerCase();
    const choice = (text, run) => {
      const b = this.button(text, "", () => { this.panel?.close(); run(); });
      b.classList.add("itl-card-deck-wide");
      return b;
    };
    const about = el("div", "itl-card-hint itl-card-pop-foot"), more = el("div", "itl-card-hint itl-card-pop-foot");
    about.append("Every .png, .jpg, .jpeg and .webp directly in the folder is read, in name order. The pictures are copied into ",
      el("code", "", `ComfyUI/input/${part?.subfolder ?? "itl_cards"}`),
      ", so the deck file and a saved workflow keep working when the folder moves. \u27f3 reads the folder again.");
    more.append("Pictures made in ComfyUI: pick the folder your Save Image node writes to, for example ",
      el("code", "", `output/cards/${column === "frame" ? "frames" : column === "icons" ? "icons" : "art"}`), ".");
    box.append(el("div", "itl-card-pop-head", `Where ${["frame", "icons"].includes(column) ? "do" : "does"} the ${word} come from?`),
      choice("\u{1F4C1} Pick a folder on this PC\u2026", () => this.chooseFolder(column)),
      choice("Add single pictures\u2026", () => this.addPictures(column)), about, more);
    this.openPanel(anchor, box, 360);
  }

  /** The first name of the place where the copies of this deck go. One that has no name yet gets one of its own. */
  placeName() {
    const { name, pictures } = this.deck;
    if (name && name !== "untitled") return name;
    const known = Object.values(pictures).map((part) => part.subfolder.split("/")[1]).find((place) => /^untitled-[a-z]{6}$/.test(place));
    return known ?? `untitled-${sixLetters()}`;
  }

  /** Open the folder dialog: what was picked, or null. */
  async askFolder() {
    try { return await pickFolder(); } catch (e) {
      this.status.say(`The folder could not be read (${e.message}). Try it again.`, "error");
      return null;
    }
  }

  /** Pictures are chosen, read and copied by one at a time: until `run` is done, no other can start. What it throws is said. */
  async reading(run) {
    if (this.isReading) return;
    const show = (isReading) => {
      this.isReading = isReading;
      this.drawFolders();
      for (const block of this.blocks.values()) for (const button of block.querySelectorAll(".itl-card-deck-place")) button.disabled = isReading;
    };
    show(true);
    try { await run(); } catch (e) { this.status.say(e.message, "error"); } finally { show(false); }
  }

  /** Take the pictures of a folder that has been picked, by the rules of takeFolder. */
  chooseFolder(column) {
    return this.reading(async () => {
      const { deck } = this, picked = await this.askFolder();
      if (picked && deck === this.deck) await this.takeFolder(deck, column, picked);
    });
  }

  /**
   * The folder of a column when it was picked in the dialog. The first one joins the single pictures that are there. The same one
   * as before is read again. Another one takes its place, and the list starts anew.
   */
  async takeFolder(deck, column, { folder, files, handle }) {
    const old = partOf(deck, column), isFirst = !old?.folder;
    const isSame = !isFirst && (await isSameFolder(old.subfolder, handle) ?? keptFolder(folder) === old.folder), isOther = !isFirst && !isSame;
    // Another folder never gets the place of the one before it, also when it has the same name: its pictures would be
    // written over the old copies, and an undo would then show the new pictures in the old list.
    const subfolder = old && !isOther ? old.subfolder : C.pictureSubfolder(this.placeName(), column, folder, isOther ? sixLetters() : "");
    await this.bringIn(deck, column, files, { folder: keptFolder(folder), subfolder, handle }, { isOther });
  }

  /**
   * Read the folder of a column again. Its pictures stay where they are, whatever the deck or the folder is called now. One that
   * is not remembered, or cannot be read any more, is asked for.
   */
  readAgain(column) {
    const { deck } = this, part = partOf(deck, column);
    if (!part) return this.chooseFolder(column);
    return this.reading(async () => {
      const found = await rereadFolder(part.subfolder), picked = found === "ask" ? await this.askFolder() : null;
      if (deck !== this.deck) return;
      if (picked) await this.takeFolder(deck, column, picked);
      else if (found !== "ask") await this.bringIn(deck, column, found.files, { folder: keptFolder(found.folder), subfolder: part.subfolder });
    });
  }

  /** Add pictures that are picked one by one. A list that is made of them alone has no folder: its name is empty. */
  addPictures(column) {
    return this.reading(async () => {
      const { deck } = this, picked = await pickFiles();
      if (!picked.length || deck !== this.deck) return;
      const place = partOf(deck, column) ?? { folder: "", subfolder: C.pictureSubfolder(this.placeName(), column, "") };
      await this.bringIn(deck, column, picked, place, { isWhole: false });
    });
  }

  /**
   * Copy the pictures of a folder into ComfyUI and let a column take its pictures from there. Of a folder only new and
   * changed ones are copied, and the ones whose copy is missing; single pictures (`isWhole` false) all are. The pictures of
   * another folder than before (`isOther`) are the whole list. A picture that fails is named and the rest goes on.
   */
  async bringIn(deck, column, picked, { folder, subfolder, handle = null }, { isWhole = true, isOther = false } = {}) {
    const old = partOf(deck, column), known = old && !isOther ? old.files : [], notes = [];
    const good = picked.filter((file) => C.isPictureName(file.name)), odd = picked.filter((file) => !C.isPictureName(file.name));
    if (odd.length) notes.push(`${counted(odd.length, "picture")} left out, because the name cannot be used: ${firstThree(odd.map((f) => C.quoted(f.name)))}.`);
    // What is added to single pictures leaves them in the list: there is only room beside them.
    const plain = (name) => (isWhole ? name : name.toLowerCase()), names = new Set((isWhole && old?.folder ? [] : known).map((file) => plain(file.name)));
    let room = C.MOST_PICTURES - names.size;
    const taken = good.filter((file) => names.has(plain(file.name)) || room-- > 0), tooMany = good.length - taken.length;
    if (tooMany) notes.push(`${counted(tooMany, "picture")} left out: a folder can have at most ${C.MOST_PICTURES} here.`);
    if (!taken.length && !notes.length) notes.push("There is no .png, .jpg, .jpeg or .webp directly in this folder.");
    if (!taken.length && !(isWhole && old?.folder && known.length)) { this.status.say(notes.join(" "), "warn"); return; }
    if (!old && Object.keys(deck.pictures).length >= MOST_FOLDERS) {
      this.status.say(`A deck can have at most ${MOST_FOLDERS} folders with pictures.`, "warn");
      return;
    }
    // Every listed file is asked about, also one that is gone from the folder: what is missing there cannot be made again.
    const plan = C.reread(known, taken.map(entryOf)), missing = isWhole ? await missingCopies(known, subfolder) : [];
    const read = C.withMissing(plan, missing), skipped = new Set(isWhole ? read.unchanged.map((file) => file.name) : []);
    const isOver = () => this.isGone || deck !== this.deck;
    const { entries, failed } = await uploadPictures(taken.filter((file) => !skipped.has(file.name)), subfolder, (count, total) => {
      if (!isOver()) this.status.say(`Uploading ${count + 1} of ${total}\u2026`);
      return !isOver();
    });
    if (isOver()) {
      if (!this.isGone) this.status.say("Another deck was opened, so the pictures were not taken into it.", "warn");
      return;
    }
    const lost = new Set(missing), copied = new Set(entries.map((file) => file.name)), inFolder = new Set(picked.map((file) => file.name));
    let isBack = false;
    for (const { name } of isWhole ? [...known, ...entries] : entries) {
      const key = `${subfolder}/${name}`, isThere = copied.has(name) || !lost.has(name);
      isBack ||= isThere && (lost.has(name) || ["missing", "gone"].includes(this.copies.get(key)));
      this.copies.set(key, isThere ? "there" : inFolder.has(name) ? "missing" : "gone");
    }
    // The deck may have changed while the pictures were copied: what is in the list of this place now stays in it.
    const now = partOf(deck, column), before = new Set(isOther ? old.files.map((file) => file.name) : []);
    const there = now?.subfolder === subfolder ? now.files.filter((file) => !before.has(file.name)) : [];
    const after = isWhole ? C.afterUploads(there, read, entries, failed)
      : { files: C.addSingles(there, entries), text: C.reread(inLowerCase(known), inLowerCase(entries)).text };
    const remade = plan.unchanged.filter(({ name }) => lost.has(name) && copied.has(name)).length;
    if (failed.length) notes.push(`${counted(failed.length, "picture")} could not be uploaded: ${firstThree(failed.map((f) => `${C.quoted(f.name)} (${f.reason})`))}.`);
    const files = after.files.slice(0, C.MOST_PICTURES), tooLong = after.files.length - files.length, news = taken.length ? [`${after.text}.`] : [];
    if (tooLong) notes.push(`${counted(tooLong, "picture")} that ${tooLong === 1 ? "is" : "are"} gone from the folder left the list.`);
    if (remade) news.push(remade === 1 ? "1 copy was missing and was made again." : `${remade} copies were missing and were made again.`);
    if (files.length && old?.files.length && isOther) {
      news.push(`The ${counted(old.files.length, "picture")} of the folder chosen before ${old.files.length === 1 ? "is" : "are"} no longer listed.`);
    }
    const part = { ...(isOther ? {} : now), folder, subfolder, files };
    if (files.length && JSON.stringify(part) !== JSON.stringify(now)) {
      this.edit(() => {
        deck.pictures = { ...deck.pictures };
        C.setCell(deck.pictures, column, part);
      });
    }
    if (isBack) this.showAgain();
    else this.showCells();                                  // a picture that is gone is marked on its cards
    this.status.say([...news, ...notes].join(" "), notes.length ? "warn" : "ok");
    if (files.length) await rememberFolder(subfolder, handle);
  }

  /** Give every card without a picture the one that is named like it (matchByName). All columns are one change. */
  matchPictures() {
    const layout = upstreamLayout(this.node), columns = C.artColumns(layout).filter((column) => partOf(this.deck, column)?.files.length);
    if (!columns.length) {
      this.status.say("There are no pictures to match yet. Choose a folder first.", "warn");
      return;
    }
    const found = columns.map((column) => [column, ...C.matchByName(this.cards, column, partOf(this.deck, column).files, C.nameColumn(layout))]);
    if (found.some(([, , report]) => report.matched)) {
      this.edit((cards) => {
        for (const [column, matched] of found) matched.forEach((card, i) => { if (card !== cards[i]) C.setCell(cards[i], column, card[column]); });
      });
    }
    this.status.say(found.map(([column, , { text }]) => (found.length > 1 ? `${labelOf(column)}: ${text}.` : `${text}.`)).join(" "), "ok");
  }

  // ----- choosing a picture -----
  /** Whether a card can take a value in a column. A card has only so many columns, and one more would make the deck unreadable. */
  hasRoomFor(card, name) {
    if (C.cutText(name, C.MOST_COLUMN_NAME)[1]) {           // "_place" can make the name of a column too long
      this.status.say(`The name of a column can have at most ${C.MOST_COLUMN_NAME} characters, and "${C.quoted(name)}" has more.`, "warn");
      return false;
    }
    const hasRoom = Object.hasOwn(card, name) || Object.keys(card).length < C.MOST_COLUMNS;
    if (!hasRoom) this.status.say(`A card can have at most ${C.MOST_COLUMNS} columns, and this one has them already.`, "warn");
    return hasRoom;
  }

  /** The address of the picture a card has in a column, or null: there is none, or it is gone from its folder and the copies. */
  pictureOf(card, name) {
    const wanted = C.strip(C.cellText(card, name)), part = partOf(this.deck, name), file = part ? C.findPicture(part.files, wanted) : null;
    return wanted && !(file && this.copyOf(part, file) === "gone") ? deckPictures(this.deck).url(name, wanted) : null;
  }

  /** The cell of a picture column: a button with the picture and its name. `itlShow` shows what the deck holds now. */
  pictureCell(card, name) {
    const button = this.button(null, name, () => this.openPicker(card, name, button)), small = thumb(null), words = el("span", "words");
    button.className = "itl-card-deck-picture";
    button.append(small, words);
    button.itlShow = () => {
      const value = C.cellText(card, name), wanted = C.strip(value), url = this.pictureOf(card, name);
      const isWired = this.drawnWith.wired.includes(name);  // then a run takes the picture of the wire, whatever the card names
      button.value = value;
      setThumb(small, url);
      button.classList.toggle("none", !wanted);
      words.replaceChildren(wanted ? C.quoted(value) : isWired ? "(through the wire)" : "(no picture)",
        ...(wanted && isWired ? [el("i", "", "the wire comes first")] : wanted && !url ? [el("i", "", `not in the ${folderWord(name)} folder`)] : []));
    };
    button.itlShow();
    return button;
  }

  /** The picture at the start of a card, of the first column that is no frame. */
  cardThumb(card) {
    const box = thumb(null);
    box.itlShow = () => setThumb(box, this.pictureOf(card, this.artColumn), this.drawnWith.wired.includes(this.artColumn) ? "wire" : "no picture");
    box.itlShow();
    return box;
  }

  // The pictures a column can take, as [{ value, url }]. Of two files with one name only the first can be named by a card.
  choicesOf(name) {
    const part = partOf(this.deck, name), kind = folderWord(name);
    if (!part) return C.SAMPLE_NAMES[kind].map((value) => ({ value, url: assetUrl(`samples/${kind}/${value}.jpg`) }));
    return part.files.filter((file) => C.findPicture(part.files, C.stem(file.name)) === file)
      .map((file) => ({ value: C.stem(file.name), url: fileUrl(part, file) }));
  }

  openPicker(card, name, anchor) {
    const now = deckPictures(this.deck).url(name, C.strip(C.cellText(card, name)));
    this.openTiles(anchor, this.choicesOf(name), {
      placeholder: "Search the pictures", noMatch: "No picture has these words in its name.", empty: "There are no pictures yet. Choose a folder above.",
      none: "(no picture)", isOn: (value, url) => (value ? url === now : !C.strip(C.cellText(card, name))),
      take: (value) => {
        if (value !== C.cellText(card, name) && this.cards.includes(card) && this.hasRoomFor(card, name)) this.edit(() => C.setCell(card, name, value));
        if (anchor.isConnected) anchor.focus({ preventScroll: true });
      },
    });
  }

  /**
   * A pop-over with pictures to choose from, [{ value, url }], and a search over their names. With `none` the first tile stands for no
   * picture and has these words. `take(value)` is called when the pop-over is closed.
   */
  openTiles(anchor, all, { placeholder, noMatch, empty = "", none = null, isOn = () => false, cls = "", take }) {
    const box = el("div"), search = el("input"), tiles = el("div", "itl-card-deck-tiles"), count = el("div", "itl-card-hint");
    const tile = (value, url, words) => {
      const b = el("button", "itl-card-deck-tile", null, value);
      b.classList.toggle("on", isOn(value, url));
      b.append(thumb(url, "", cls), el("span", "words", words));
      b.addEventListener("click", () => { this.panel?.close(); take(value); });
      return b;
    };
    const first = none === null ? [] : [tile("", null, none)];
    const show = () => {
      const wanted = C.strip(search.value).toLowerCase(), found = all.filter(({ value }) => value.toLowerCase().includes(wanted));
      const shown = found.slice(0, MOST_TILES);
      tiles.replaceChildren(...first, ...shown.map(({ value, url }) => tile(value, url, C.quoted(value))));
      tiles.scrollTop = 0;
      count.textContent = found.length > shown.length ? `${shown.length} of ${found.length} shown. Type to find the others.`
        : found.length ? "" : all.length ? noMatch : empty;
    };
    search.placeholder = placeholder;
    search.style.marginTop = 0;
    search.addEventListener("input", show);
    search.addEventListener("keydown", (e) => {             // the first picture that is shown; with none, nothing happens
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();                                   // the cell gets the focus, and the same key would press it
      if (e.repeat) return;                                 // the key that opened the picker is still held
      tiles.children[first.length]?.click();                // never "(no picture)": a typing mistake must not empty the cell
    });
    box.dataset.captureWheel = "true";  // see the list of the cards
    tiles.tabIndex = -1;
    box.append(search, tiles, count);
    box.addEventListener("error", (e) => this.noteMissing(e.target), true);
    show();
    if (this.openPanel(anchor, box, 340)) search.focus({ preventScroll: true });
  }

  // ----- placing a picture in its box -----
  /** The address of a picture that can be placed: the one the page can show, so none whose copy is known to be missing. */
  seenPicture(card, name) {
    const part = partOf(this.deck, name), file = part ? C.findPicture(part.files, C.cellText(card, name)) : null;
    return file && this.copyOf(part, file) === "missing" ? null : this.pictureOf(card, name);
  }

  placeButton(card, text) {
    const button = this.button(text, "Move and zoom the picture inside its box", () => this.openPlacing(card, button));
    button.classList.add("itl-card-deck-place");
    button.disabled = this.isReading;
    return button;
  }

  /**
   * The panel in which the picture of a card is moved and zoomed. With several picture columns it has a tab for each; the one of the
   * column `wanted` is open, else the first that has a picture.
   */
  openPlacing(card, anchor, wanted = null) {
    if (this.isReading) return;
    const layout = upstreamLayout(this.node), fields = C.placeFields(layout), seen = fields.map((field) => this.seenPicture(card, field.takes));
    this.choose(this.cards.indexOf(card));                  // its draft follows
    const first = Math.max(fields.findIndex(({ takes }, i) => takes === wanted && seen[i]), seen.findIndex(Boolean));
    if (first < 0) { this.status.say(NO_PICTURE, "warn"); return; }
    const box = el("div", "itl-card-deck-placing"), tabs = el("div", "itl-card-deck-tabs"), frame = el("div", "itl-card-deck-frame");
    const zoom = Object.assign(el("input", "", null, "Arrow keys move the picture. Page Up and Page Down change the zoom."), { type: "range", min: 100, max: C.MOST_ZOOM, step: 1 });
    const zoomText = el("b"), where = el("span", "itl-card-hint"), about = el("div", "itl-card-hint itl-card-pop-foot");
    let field, column, img, size;                           // of the tab that is open; size: the width and height of the frame
    // A gesture is a drag, a turn of the wheel, a held key or a pull of the slider: { before, text, layout }, what the card had in
    // its column, and the deck, when it began to change something. A drag that is not over holds the end of the others back.
    let gesture = null, drag = null, wheel = {}, rest = 0, isHeld = false;

    const placing = () => C.placeOf(field, card, layout);
    const show = () => {
      const place = placing(), [across, down, percent] = place.map(C.halfUp);
      placeImage(img, place);
      zoom.value = percent;
      zoomText.textContent = `${percent} %`;
      where.textContent = `across ${across} %, down ${down} %`;
    };
    /** A gesture is over: a step of undo, or nothing at all when the picture is where it was. */
    const finish = () => {
      clearTimeout(rest);
      const began = gesture;
      gesture = null;
      if (!began || !this.cards.includes(card)) return;
      const now = C.cellText(card, column), left = C.placeAfter(began.before, now, C.placeOf(field, {}, layout)), isAsBefore = left === began.before;
      if (isAsBefore || left !== now) {
        this.edit(() => { if (left === null) delete card[column]; else C.setCell(card, column, left); }, "typing");
        show();
      }
      if (isAsBefore) [this.deck.layout, this.widget.value] = [began.layout, began.text];         // a first change writes the layout's name into the deck
      else keepStep();
    };
    const rested = () => { if (!drag) finish(); };
    // What is shown is what the card holds, in whole percent, so the finished card shows the same. No change writes nothing.
    const take = (place) => {
      const text = C.writePlace(place);
      if (text !== C.writePlace(placing()) && this.cards.includes(card) && this.hasRoomFor(card, column)) {
        gesture ??= { before: Object.hasOwn(card, column) ? C.cellText(card, column) : null, text: this.widget.value, layout: this.deck.layout };
        this.node._cardChosen = this.cards.indexOf(card);
        this.edit(() => C.setCell(card, column, text), "typing");
      }
      show();
    };
    const sizes = () => [img.naturalWidth, img.naturalHeight, ...size];        // of a picture that has not loaded: 0
    const open = (at) => {
      finish();
      field = fields[at];
      column = C.placeColumn(field, layout);
      [...tabs.children].forEach((tab, i) => tab.classList.toggle("on", i === at));
      const mm = C.boxToMm(field.box, layout).slice(2), longest = Math.max(...mm, 0.01);
      size = mm.map((side) => Math.max(1, side / longest * FRAME));
      [frame.style.width, frame.style.height] = size.map((side) => `${side}px`);
      img = Object.assign(el("img"), { alt: "", draggable: false, src: seen[at] });
      frame.replaceChildren(img);
      about.replaceChildren(`Drag the picture. The box has the shape of the "${C.quoted(field.name || field.takes)}" field (${mm.map((side) => C.halfUp(side * 10) / 10).join(" x ")} mm), `
        + "so a wide picture moves sideways and a tall one up and down; zoom in to move both ways. Kept per card in the deck, in the column ",
      el("code", "", C.quoted(column)), ".");
      show();
    };

    frame.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.isPrimary || drag || !img.naturalWidth) return;               // a second finger is no second drag
      e.preventDefault();
      box.focus({ preventScroll: true });
      finish();
      const id = e.pointerId, around = new AbortController(), written = () => C.writePlace(placing());
      const on = (type, run) => frame.addEventListener(type, (ev) => { if (ev.pointerId === id) run(ev); }, { signal: around.signal });
      const end = () => { around.abort(); drag = null; finish(); };
      const beginAt = ({ clientX, clientY }) => { drag = { from: placing(), start: { clientX, clientY }, at: { clientX, clientY }, left: written() }; };
      beginAt(e);
      frame.setPointerCapture(id);
      on("pointermove", (ev) => {
        if (written() !== drag.left) beginAt(drag.at);      // the wheel, a key or the slider came in between: the drag goes on from there
        const { from, start } = drag;
        if (img.naturalWidth) take(C.dragPlace(from, ev.clientX - start.clientX, ev.clientY - start.clientY, ...sizes()));
        Object.assign(drag, { at: { clientX: ev.clientX, clientY: ev.clientY }, left: written() });
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) on(type, end);
    });
    frame.addEventListener("wheel", (e) => {                // not passive, or the page would scroll
      e.preventDefault();
      e.stopPropagation();
      if (!e.deltaY) return;
      wheel = C.turnWheel(wheel, e, e.timeStamp);
      const [across, down, percent] = placing();
      if (wheel.notches) take([across, down, Math.min(C.MOST_ZOOM, Math.max(100, percent - wheel.notches * NOTCH))]);
      clearTimeout(rest);
      rest = setTimeout(rested, C.WHEEL_REST);
    }, { passive: false });
    zoom.addEventListener("input", () => { const [across, down] = placing(); take([across, down, Number(zoom.value)]); });
    // A slider that was pulled away and back gives no "change", and a held key gives one for every time it repeats.
    zoom.addEventListener("change", () => { if (!isHeld) rested(); });
    zoom.addEventListener("pointerdown", (e) => zoom.setPointerCapture(e.pointerId));         // it can be let go beside the slider
    for (const type of ["pointerup", "pointercancel"]) zoom.addEventListener(type, rested);
    const isMoving = (e) => Object.hasOwn(ARROWS, e.key) || SLIDER_KEYS.includes(e.key);
    box.addEventListener("keydown", (e) => {
      if (!isMoving(e) || e.ctrlKey || e.altKey || e.metaKey) return;
      isHeld = true;
      if (!Object.hasOwn(ARROWS, e.key)) return;            // the slider takes the others
      e.preventDefault();                                   // also on the slider: the arrows move the picture
      const step = e.shiftKey ? 10 : 1, [dx, dy] = ARROWS[e.key];
      if (img.naturalWidth) take(C.nudgePlace(placing(), dx * step, dy * step, ...sizes()));
    });
    box.addEventListener("keyup", (e) => {
      if (!isMoving(e)) return;
      isHeld = false;
      rested();
    });

    const reset = this.button("Reset", "Back to the placing of the layout", () => {
      finish();
      if (this.cards.includes(card) && Object.hasOwn(card, column)) this.edit(() => { delete card[column]; });
      show();
    });
    const same = this.button("Same for all cards", "Every card of the deck gets this placing", () => { finish(); this.placeAll(card, field, layout, anchor); });
    same.disabled = this.cards.length < 2;
    if (fields.length > 1) {
      tabs.append(...fields.map(({ takes }, i) => {
        const tab = this.button(labelOf(takes), seen[i] ? "" : NO_PICTURE, () => open(i));
        tab.disabled = !seen[i];
        return tab;
      }));
    }
    const zoomLine = el("div", "line"), last = el("div", "line");
    zoomLine.append("Zoom", zoom, zoomText);
    last.append(where, reset, same);
    box.append(el("div", "itl-card-pop-head", "Place the picture in its box"),
      el("div", "itl-card-hint", C.quoted(C.cardLabel(card, this.cards.indexOf(card)))), ...(fields.length > 1 ? [tabs] : []), frame, zoomLine, last, about);
    box.tabIndex = -1;
    box.dataset.captureWheel = "true";  // see the list of the cards
    box.addEventListener("error", (e) => this.noteMissing(e.target), true);
    open(first);
    if (this.openPanel(anchor, box, FRAME + 40, finish)) box.focus({ preventScroll: true });
  }

  /** Give every card the placing that one has. The question takes the place of the panel, and "Cancel" opens it again. */
  async placeAll(card, field, layout, anchor) {
    const { deck } = this, text = C.writePlace(C.placeOf(field, card, layout)), column = C.placeColumn(field, layout);
    const answer = await ask(anchor, `Give all ${this.cards.length} cards this placing?`, ["Give it to all", "Cancel"]);
    this.backTo(anchor);                                    // the list has waited for the answer
    if (deck !== this.deck) return;
    if (answer === "Cancel" && this.cards.includes(card)) this.openPlacing(card, anchor, field.takes);
    if (answer !== "Give it to all") return;
    const taking = this.cards.filter((one) => this.hasRoomFor(one, column)), left = this.cards.length - taking.length;
    if (!taking.length) return;                             // hasRoomFor has said why
    this.edit(() => { for (const one of taking) C.setCell(one, column, text); });
    if (left) this.status.say(`${counted(left, "card")} did not get the placing: a card can have at most ${C.MOST_COLUMNS} columns.`, "warn");
    else this.status.say(`All ${taking.length} cards now place their picture like this one.`, "ok");
  }

  // ----- writing helpers -----
  /** The icons a text can name, [{ name, url }]. It is the same list until the deck's folder has changed. */
  get icons() {
    const files = partOf(this.deck, "icons")?.files ?? null;
    if (this.known?.files !== files) {
      const { iconUrl } = deckPictures(this.deck);
      this.known = { files, icons: C.iconNames(files).map((name) => ({ name, url: iconUrl(name) })) };
    }
    return this.known.icons;
  }

  /** A button that writes. It is for the mouse alone: the Tab key goes from text box to text box, and there are keys for the same. */
  writeButton(content, title, run) {
    const b = el("button", "itl-card-btn", null, title);
    b.tabIndex = -1;
    b.append(content);
    b.itlRun = run;
    return b;
  }

  markButton(content, title, mark) {
    return this.writeButton(content, title, (box) => this.writeMark(box, (text, start, end) => C.toggleMarks(text, start, end, mark)));
  }

  tokenButton(name, content) {
    return this.writeButton(content, inBraces(name), (box) => this.write(box, (text, start, end) => C.insertToken(text, start, end, name)));
  }

  iconButton({ name, url }) { return this.tokenButton(name, thumb(url, "", "icon")); }

  /** Let the buttons in `root` act on the text box that `boxNow` gives. They never take the focus from it, so they act when they are pressed. */
  runButtons(root, boxNow) {
    root.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const b = e.button === 0 ? e.target.closest("button") : null;
      if (!b) return;
      const box = boxNow();
      if (box) b.itlRun(box, b);
      else this.status.say("Click into a text box first; the buttons act on that one.", "warn");
    });
  }

  /** The buttons over a text box. `itlShow` puts other icons into them when the deck has others. */
  writingRow(boxNow) {
    const row = el("div", "itl-card-deck-write"), line = () => el("span", "line");
    let shown = null;
    row.itlShow = () => {
      const { icons } = this;
      if (icons === shown) return;
      shown = icons;
      row.replaceChildren(
        this.markButton(el("b", "", "B"), "Bold (Ctrl+B): for the marked words, or for what you type next until you press it again. Italic stays as it is.", "**"),
        this.markButton(el("i", "", "I"), "Italic (Ctrl+I): for the marked words, or for what you type next until you press it again. Bold stays as it is.", "*"), line(),
        ...icons.slice(0, ROW_ICONS).map((icon) => this.iconButton(icon)),
        ...(icons.length > ROW_ICONS ? [this.writeButton("more", `All ${icons.length} icons`, (box, b) => this.openIcons(box, b))] : []),
        ...ROW_NUMBERS.map((name) => this.tokenButton(name, disc(name))), line(),
        this.writeButton(el("i", "", "\"\u2026\""), "Flavour text: the whole line in italic", (box) => this.writeMark(box, C.toggleFlavour)));
    };
    row.itlShow();
    this.runButtons(row, boxNow);
    return row;
  }

  /** All icons, with a search. The search has the focus while it is open; the text box gets it back with its cursor. */
  openIcons(box, anchor) {
    const chosen = document.activeElement === box ? [box.selectionStart, box.selectionEnd] : null;
    this.openTiles(anchor, this.icons.map(({ name, url }) => ({ value: name, url })), {
      placeholder: "Search the icons", noMatch: "No icon has these words in its name.", cls: "icon",
      take: (name) => {
        if (!this.list.contains(box)) return;
        if (chosen) {
          box.focus({ preventScroll: true });
          box.setSelectionRange(...chosen);
        }
        this.write(box, (text, start, end) => C.insertToken(text, start, end, name));
      },
    });
  }

  /**
   * Change the text of a box by a text function, `change(text, start, end)`, as typing does it. A box that does not have the focus gets
   * it first, with the cursor at the end of its text: the box before is left then, and what was typed there is a step of undo of its own.
   */
  write(box, change) {
    const { card, name, marks } = box.itlCell, { value } = box;
    if (document.activeElement !== box) {
      box.focus({ preventScroll: true });
      box.setSelectionRange(value.length, value.length);
    }
    const chosen = [box.selectionStart, box.selectionEnd];
    const result = marks === "list" ? C.changeFirstPart(change, value, ...chosen) : change(value, ...chosen);
    if (result.refused) { this.status.say(REFUSED[result.why], "warn"); return; }
    if (result.text.length > C.MOST_VALUE) { this.status.say(`A text can have at most ${C.MOST_VALUE} characters.`, "warn"); return; }
    if (result.text !== value && !this.hasRoomFor(card, name)) return;
    this.status.say("");
    applyToBox(box, result);
    this.help(box);
  }

  /**
   * The keys that would break a mark while they are typed, in a box whose text is read for marks: a blank right behind opening stars
   * (it goes in front of them), Enter inside marked words (they end in front of the break and begin again behind it), in a list
   * a `|` (the same, for the first part of a row), and Backspace or Delete in a pair of stars that is still empty (the pair goes).
   * The core says what to write in place of the key; all other typing is the browser's.
   */
  typing(e, box) {
    if (this.isTyping || e.isComposing) return;
    const { inputType: type, data } = e, isList = box.itlCell.marks === "list";
    const change = type === "insertLineBreak" || type === "insertParagraph" ? C.typedBreak
      : type === "insertText" && data === "|" && isList ? (text, start, end) => C.typedBreak(text, start, end, data)
        : type === "insertText" && typeof data === "string" ? (text, start, end) => C.typedBlank(text, start, end, data)
          : ["deleteContentBackward", "deleteContentForward", "deleteWordBackward", "deleteWordForward"].includes(type) ? C.deletedPair : null;
    if (!change) return;
    const orNot = (text, start, end) => change(text, start, end) ?? { text, start, end, refused: true };
    const chosen = [box.selectionStart, box.selectionEnd], result = isList ? C.changeFirstPart(orNot, box.value, ...chosen) : orNot(box.value, ...chosen);
    if (result.refused || result.text.length > C.MOST_VALUE) return;
    e.preventDefault();
    this.isTyping = true;                                   // what applyToBox writes is typing too, and is not looked at again
    try { applyToBox(box, result); } finally { this.isTyping = false; }
  }

  /** The same for bold, italic and flavour text, which a cost does not have: it is a row of icons. */
  writeMark(box, change) {
    if (box.itlCell.marks === "icons") this.status.say(NO_MARKS, "warn");
    else this.write(box, change);
  }

  /** The icons and numbers of a cost, small, beside the name of its column. */
  costRow(card, name) {
    const row = el("span", "itl-card-deck-cost");
    let of = null, among = null;
    row.itlShow = () => {
      const { icons } = this, text = C.cellText(card, name);
      if (text === of && icons === among) return;           // asked of every card after every change
      [of, among] = [text, icons];
      const { iconUrl } = deckPictures(this.deck);
      const parts = C.costParts(text, (icon) => (iconUrl(icon) === null ? null : icon)).map((part) => ({ ...part, url: part.kind === "icon" ? iconUrl(part.name) : null }));
      const shows = JSON.stringify(parts);
      if (row.itlShows === shows) return;
      row.itlShows = shows;
      row.replaceChildren(...parts.slice(0, MOST_TILES).map(({ kind, name: part, url }) => {
        if (kind === "icon") return thumb(url, inBraces(part), "icon");
        const small = disc(kind === "number" ? part : "?");
        small.title = kind === "number" ? inBraces(part) : `no icon named "${C.quoted(part)}"`;
        small.classList.toggle("unknown", kind === "unknown");
        return small;
      }), ...(parts.length > MOST_TILES ? ["\u2026"] : []));
    };
    row.itlShow();
    return row;
  }

  /** What the palette of a cost holds: every icon, the numbers, and a key that takes the last one away. */
  palette() {
    const icons = el("div", "itl-card-deck-write icons"), row = el("div", "itl-card-deck-write"), all = this.icons;
    icons.append(...all.slice(0, MOST_TILES).map((icon) => this.iconButton(icon)));
    row.append(...C.OFFERED_NUMBERS.map((name) => this.tokenButton(name, disc(name))), el("span", "line"),
      this.writeButton("\u232b", "Take the last one away", (box) => this.write(box, (text) => {
        const left = C.removeLastToken(text);
        return { text: left, start: left.length, end: left.length };
      })));
    const more = `${MOST_TILES} of ${all.length} icons shown. Type { and a part of the name to find the others.`;
    return [icons, row, ...(all.length > MOST_TILES ? [el("div", "itl-card-hint", more)] : [])];
  }

  /** The list of names that fit what was typed after an open brace, with the first one marked. */
  nameList(names) {
    const box = el("div", "itl-card-deck-names"), urls = new Map(this.icons.map(({ name, url }) => [name, url])), shown = names.slice(0, MOST_TILES);
    box.append(...shown.map((name) => {
      const b = this.writeButton(urls.has(name) ? thumb(urls.get(name), "", "icon") : disc(name), "", (at) => this.takeName(at, name));
      b.className = "";
      b.append(inBraces(name));
      return b;
    }));
    return [el("div", "itl-card-hint", shown.length < names.length ? `${shown.length} of ${names.length} shown. Type on to find the others.`
      : "Enter or Tab takes the marked one."), box];
  }

  /** Mark a name of the open list, and scroll the list until it is in sight. */
  markName(at) {
    const [, box] = this.helper.content.children, count = box.children.length, b = box.children[this.helper.marked = (at + count) % count];
    for (const other of box.children) other.classList.toggle("on", other === b);
    if (b.offsetTop < box.scrollTop) box.scrollTop = b.offsetTop;
    else if (b.offsetTop + b.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = b.offsetTop + b.offsetHeight - box.clientHeight;
  }

  takeName(box, name) { this.write(box, (text, start) => C.applySuggestion(text, start, name)); }

  /**
   * Show what hangs under the text box that has the focus: the list of names while an icon is typed, else the palette of a cost.
   * A list opens when the text has changed (`isTyped`); when only the cursor has moved, one that is open follows or closes. A palette
   * that Escape has closed stays away while typing goes on, until the next click.
   */
  help(box, isTyped = false) {
    if (document.activeElement !== box || !this.list.contains(box)) return;
    const isMine = this.helper?.box === box, { value: text, selectionStart: at, selectionEnd: end } = box;
    const isListed = isMine && this.helper.names !== null;
    if (isListed && this.helper.text === text && this.helper.at === at && at === end) return;
    const names = (isTyped || isListed) && at === end ? C.suggestTokens(text, at, this.icons.map(({ name }) => name))?.names ?? null : null;
    if (!names && (box.itlCell.marks !== "icons" || (isTyped && !isMine))) {
      if (isMine) this.panel?.close();
      return;
    }
    if (!isMine) this.openUnder(box);
    const { helper } = this, isPalette = !names && helper.icons === this.icons;
    Object.assign(helper, { names, text, at, icons: names ? null : this.icons });
    if (isPalette) return;                                  // it is there already
    helper.content.replaceChildren(...(names ? this.nameList(names) : this.palette()));
    if (names) this.markName(0);
  }

  /** The pop-over under a text box: `helper` holds what is in it until it closes. It never takes the focus from the box. */
  openUnder(box) {
    const content = el("div", "itl-card-deck-under"), helper = { box, content, names: null, icons: null, marked: 0 };
    content.dataset.captureWheel = "true";                  // see the list of the cards
    content.addEventListener("error", (e) => this.noteMissing(e.target), true);
    this.runButtons(content, () => box);
    this.panel?.close();
    this.openPanel(box, content, 300, () => { if (this.helper === helper) this.helper = null; });
    this.helper = helper;
  }

  /** What hangs under a text box closes when the box is scrolled out of sight. In a table the line with the names covers the cells under it. */
  leaveUnseen() {
    if (!this.helper) return;
    const box = this.helper.box.getBoundingClientRect(), area = this.list.getBoundingClientRect();
    const top = this.list.querySelector("th")?.getBoundingClientRect().bottom ?? area.top;
    if (box.bottom <= top || box.top >= area.bottom || box.right <= area.left || box.left >= area.right) this.panel?.close();
  }

  /**
   * Whether a key press is one of the writing helpers: the keys of the list of names while it is open, Ctrl+B and Ctrl+I in a text
   * box. A held key is taken too and does nothing, also when the press before has closed the list.
   */
  writingKey(e, box) {
    if (!box?.itlCell || !this.list.contains(box) || e.isComposing) return false;
    if (e.repeat && e.key === this.spent) return true;
    this.spent = "";
    if (this.helper?.names) this.help(box);                 // the cursor can have been moved since the list was made
    const { helper } = this, hasModifier = e.ctrlKey || e.metaKey || e.altKey || e.shiftKey;
    if (helper?.box === box && helper.names && !hasModifier && NAME_KEYS.includes(e.key)) {
      if (e.repeat) return true;
      if (e.key.startsWith("Arrow")) { this.markName(helper.marked + (e.key === "ArrowDown" ? 1 : -1)); return true; }
      this.spent = e.key;
      if (e.key !== "Escape") this.takeName(box, helper.names[helper.marked]);
      else {
        this.panel?.close();
        this.help(box);                                     // the palette of a cost comes back
      }
      return true;
    }
    const mark = markOfKey(e);
    if (!mark) return false;
    if (!e.repeat) this.writeMark(box, (text, start, end) => C.toggleMarks(text, start, end, mark));
    return true;
  }

  // ----- the list -----
  drawFoot() {
    const [, unused, noRoom] = this.columnsOf(this.cards), lines = [], count = this.cards.length;
    if (this.search.value.trim()) lines.push(`${this.found.length} of ${counted(count, "card")} match the search${this.filter ? " and have this warning" : ""}.`);
    else if (this.filter) lines.push(`${this.found.length} of ${counted(count, "card")} ${this.found.length === 1 ? "is" : "are"} shown.`);
    // While a check runs, or when there is nothing to check by, the cards are counted and no more.
    if (this.deck) lines.push(this.counts?.cards === count || !count ? C.checkStatus(count ? this.counts : { cards: 0 }, this.check.secondsPerCard) : `${counted(count, "card")}.`);
    if (unused.length) {
      lines.push(shortened(`${counted(unused.length, "column")} ${unused.length === 1 ? "is" : "are"} not used by this layout: ${unused.join(", ")}`) + ".");
    }
    if (noRoom) {
      lines.push(`${counted(noRoom, "column")} of the layout cannot be typed: a card has at most ${C.MOST_COLUMNS} columns, with names of at most ${C.MOST_COLUMN_NAME} characters.`);
    }
    this.foot.replaceChildren(...lines.map((line) => el("div", "", line)));
  }

  /** The places of the cards that the search and the chip that is on leave in the list. */
  findCards() {
    const { cards, filter } = this, found = C.filterCards(cards, this.search.value, C.placeColumns(upstreamLayout(this.node), cards));     // a placing cannot be seen in the list
    const shown = filter ? found.filter((i) => C.hasReason(this.reasonsOf(cards[i]) ?? [], filter)) : found;
    // The card that someone works on stays in the list until it is left, also when it has been put right or the search finds it no more.
    const worked = cards.indexOf(this.workedCard());
    return worked < 0 || shown.includes(worked) || !this.found?.includes(worked) ? shown : [...shown, worked].sort((a, b) => a - b);
  }

  drawList() {
    const { cards, list, view } = this, scroll = [list.scrollLeft, list.scrollTop];
    this.found = this.findCards();
    this.sight?.disconnect();
    this.sight = new IntersectionObserver((seen) => this.fill(seen.filter((s) => s.isIntersecting).map((s) => s.target)),
      { root: list, rootMargin: "400px 0px" });
    const kept = new Set(cards);
    for (const card of this.blocks.keys()) if (!kept.has(card)) this.blocks.delete(card);
    let hint = "";
    if (!this.deck) hint = "This deck cannot be read. Start with New, or open another deck.";
    else if (!cards.length) hint = "No cards yet. \"+ Add card\" makes the first one.";
    else if (!this.found.length && this.filter && !this.search.value.trim()) hint = "No card has this warning. Show all cards.";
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
      row.append(el("th"), ...(this.artColumn === null ? [] : [el("th")]), ...this.columns.map(({ name }) => { const th = el("th"); th.append(el("div", "itl-card-deck-name", name, name)); return th; }), el("th"));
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
    this.holdLines();
  }

  /** The numbers of the cards, which one is chosen, and what the check says of them. */
  mark() {
    const chosen = this.cards[this.node._cardChosen];
    this.cards.forEach((card, i) => {
      const block = this.blocks.get(card);
      if (!block) return;
      block.classList.toggle("on", card === chosen);
      block.querySelector(".itl-card-deck-no").textContent = i + 1;
      this.showMark(block, card);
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

  growAll() {
    this.grow([...this.list.querySelectorAll("textarea")]);
    this.holdLines();
  }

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
      block.itlThumb?.itlShow();
      for (const cell of block.itlCells) cell.input.itlShow?.();                // its folder can have other pictures now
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
  cellInput(card, { name, kind, marks, choices }) {
    if (kind === "picture") return this.pictureCell(card, name);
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
      if (!this.hasRoomFor(card, name)) { input.value = ""; return; }
      if (kind === "long") this.grow([input]);
      this.node._cardChosen = this.cards.indexOf(card);
      this.edit(() => C.setCell(card, name, input.value), "typing");
      if (!input.itlCell) return;
      if (marks === "icons") input.itlShow?.();
      this.help(input, true);
    });
    // The cell is left after a change: a step of undo of its own, or ComfyUI puts it into one with what is clicked next.
    input.addEventListener("change", keepStep);
    if (marks) {                          // a text box that is one only for its line break has none, and no helpers
      input.itlCell = { card, name, marks };
      if (marks !== "icons") input.addEventListener("beforeinput", (e) => this.typing(e, input));
      input.addEventListener("focus", () => { this.lastBox = input; this.help(input); });
      input.addEventListener("click", () => this.help(input));
      input.addEventListener("keyup", () => { if (this.helper?.names) this.help(input); });
      input.addEventListener("blur", () => { if (this.helper?.box === input) this.panel?.close(); });
    }
    return input;
  }

  /**
   * What stands over a cell of a card: the name of its column, with the buttons that write into a text box, or a cost in small icons.
   * The buttons come later (buildRows); the line has their height from the start.
   */
  cellHead(block, card, { name, marks }, input) {
    const words = el("div", "itl-card-deck-name", name, name), head = el("div", "itl-card-deck-head");
    if (!marks) return words;
    head.append(words);
    if (marks === "icons") {
      const cost = this.costRow(card, name);
      input.itlShow = cost.itlShow;
      head.append(cost);
    } else {
      head.style.minHeight = `var(--itl-card-deck-line-${block.itlHeads.length}, 22px)`;
      block.itlHeads.push({ head, input, row: null });
    }
    return head;
  }

  /**
   * The buttons over the text boxes of a card. They are made when the pointer or the focus first comes to the card, not with it: some 18
   * of them over every text box of 2,000 cards would make each change of the deck slow.
   */
  buildRows(block) {
    for (const line of block.itlHeads) {
      if (line.row) continue;
      line.row = this.writingRow(() => line.input);
      line.input.itlShow = line.row.itlShow;
      line.head.append(line.row);
    }
  }

  /**
   * The lines over the text boxes are as high without their buttons as with them, or the list would jump when they come: in a narrow node
   * they take two lines. The first card has them always, and all others take the heights of its lines.
   */
  holdLines() {
    const first = this.list.querySelector(".itl-card-deck-card");
    if (!first) return;
    this.buildRows(first);
    first.itlHeads.forEach(({ row }, i) => {
      const height = `${row.offsetHeight}px`, line = `--itl-card-deck-line-${i}`;
      if (row.offsetHeight && this.list.style.getPropertyValue(line) !== height) this.list.style.setProperty(line, height);
    });
  }

  acts(card) {
    const box = el("div", "itl-card-deck-acts");
    if (this.canPlace) box.append(this.placeButton(card, "\u2725"));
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
    first.append(el("div", "itl-card-deck-no"), row.itlMark = el("div", "itl-card-deck-mark"));
    last.append(this.acts(card));
    const small = el("td");
    if (this.artColumn !== null) small.append(row.itlThumb = this.cardThumb(card));
    row.append(first, ...(row.itlThumb ? [small] : []), ...this.columns.map((c) => {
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
    left.append(el("div", "itl-card-deck-no"));
    if (this.artColumn !== null) {
      left.classList.add("pic");
      left.append(block.itlThumb = this.cardThumb(card), ...(this.canPlace ? [this.placeButton(card, "\u2725 Place")] : []));
    }
    left.append(block.itlMark = el("div", "itl-card-deck-mark"), grip);
    Object.assign(block, { itlCells: [], itlHeads: [] });
    for (const type of ["pointerenter", "focusin"]) block.addEventListener(type, () => this.buildRows(block));
    cells.append(...this.columns.map((c) => {
      const cell = el("div", "itl-card-deck-cell"), column = this.cellColumn(card, c);
      cell.dataset.kind = column.kind;
      const input = this.cellInput(card, column);
      cell.append(this.cellHead(block, card, column, input), input);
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
      this.refilterSoon();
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
      if (this._cardDeckEditor) this._cardDeckEditor.check = checks.of(this) ?? this._cardDeckEditor.check;
      requestAnimationFrame(() => {
        this._cardDeckEditor?.rebuild();
        this._cardDeckEditor?.files.reload();
      });
    });

    chainCallback(nodeType.prototype, "onExecuted", function (message) { this._cardDeckEditor?.takeRun(message); });

    chainCallback(nodeType.prototype, "onConnectionsChange", function () { this._cardRedraw?.(); });
  },
});
