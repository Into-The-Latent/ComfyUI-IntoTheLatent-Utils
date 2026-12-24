// Card Maker frame — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
//
// The panels of a card's frame, taken from its layout, for an image model that draws the frame: which field is a plate,
// a window or a badge, the size and the colours of the flat sketch, and the caption that the ITL Ideogram 4 Prompt Builder
// reads. No DOM and no ComfyUI import; the caption is made by web/js/layout_formats.js, the pack's one home of that format.
// The twin of nodes/card_frame.py - keep the two in sync: every function here has a namesake there.
import { cutText, halfUp, isSet, liesAcross, stripChars } from "./card_core.js";
import * as LF from "./layout_formats.js";

export const PANEL_KINDS = ["plate", "window", "badge", "none"];        // what the key "frame" of a field can say
export const PANEL_WORDS = { plate: "a calm plain panel for text", window: "an empty window, flat black", badge: "a small plain badge" };
export const CARD_WORDS = "a trading card frame";                       // of the whole frame, when the layout says nothing
export const MOST_FRAME_WORDS = 300;                                    // characters; the rest is left out

export const SKETCH_LONG = 1568;        // px of the longer side of the sketch
const SKETCH_STEP = 32;                 // both sides are multiples of this
const SKETCH_LEAST = 64;                // px: no side is shorter
export const SKETCH_GROUND = "#808080";
export const SKETCH_COLOURS = { plate: "#e8e0cc", window: "#000000", badge: "#e8e0cc" };
export const SKETCH_LINE = "#202020";   // around a badge
export const SKETCH_LINE_PX = 4;        // its width, in a badge that has room for it

// What is stripped from the words of a panel: all that strip() in Python or trim() in JavaScript takes off, so that neither finds
// words blank that the other one keeps.
const WORDS_EDGE = "\t\n\v\f\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
  + "\u2028\u2029\u202f\u205f\u3000\ufeff";
const GRID = 1000;                      // of the boxes in a caption

/** Words for the model as a layout holds them. A layout can come from anywhere: what is no text counts as empty. */
const wordsOf = (value, standard) => (typeof value === "string" ? cutText(stripChars(value, WORDS_EDGE), MOST_FRAME_WORDS)[0] : "") || standard;

const rounded = (value, steps) => halfUp(value * steps) / steps;

/** What a field is in the frame: its key `frame`, or the default of its kind when that is none of PANEL_KINDS. */
export function panelKind(field) {
  if (PANEL_KINDS.includes(field.frame)) return field.frame;
  const { kind } = field;
  if (kind === "shape" || (kind === "picture" && field.fit === "fill")) return "none";
  return kind === "picture" ? "window" : kind === "icons" ? "badge" : "plate";
}

// The place of a field held on the card, as [x, y, width, height] in parts of it, or null when nothing of it is there.
// A field turned by a quarter lies across, around the same middle, as the finished card has it.
function heldBox(field, { size }) {
  let [x, y, w, h] = field.box;
  if (liesAcross(field)) {
    const aspect = size.width_mm / size.height_mm;
    [x, y, w, h] = [x + w / 2 - h / aspect / 2, y + h / 2 - w * aspect / 2, h / aspect, w * aspect];
  }
  const [left, top, right, bottom] = [x, y, x + w, y + h].map((v) => Math.max(0, Math.min(1, v)));
  const box = [left, top, right - left, bottom - top].map((v) => rounded(v, 10000));
  return box[2] > 0 && box[3] > 0 ? box : null;
}

/**
 * The panels of the frame in the order of the fields: [{ name, kind, box, words }, ...]. Hidden fields, fields that are not in
 * the frame, and those that lie off the card are left out.
 */
export function framePanels(layout) {
  return layout.fields.flatMap((field) => {
    const kind = panelKind(field), box = isSet(field.hide) || kind === "none" ? null : heldBox(field, layout);
    return box ? [{ name: field.name || field.label || field.takes || field.kind, kind, box, words: wordsOf(field.frameWords, PANEL_WORDS[kind]) }] : [];
  });
}

/** Width and height of the sketch in pixels: the card's proportions as far as multiples of 32 allow. */
export function sketchSize({ size: { width_mm: width, height_mm: height } }) {
  const short = Math.max(SKETCH_LEAST, halfUp(SKETCH_LONG * Math.min(width, height) / Math.max(width, height) / SKETCH_STEP) * SKETCH_STEP);
  return width > height ? [SKETCH_LONG, short] : [short, SKETCH_LONG];
}

/** The width in pixels of the line around a badge of this size in the sketch: never more than there is room for. 0 is no line. */
export const badgeLine = (width, height) => Math.min(SKETCH_LINE_PX, Math.floor(Math.min(width, height) / 2));

// The edges are put on the caption's grid here, exact halves up: buildIdeogram and its twin round those differently.
function captionBox({ box: [x, y, w, h], words }) {
  const [left, top, right, bottom] = [x, y, x + w, y + h].map((v) => rounded(v, GRID));
  return { x: left, y: top, w: right - left, h: bottom - top, type: "obj", text: "", desc: words, palette: [] };
}

/** The caption the ITL Ideogram 4 Prompt Builder reads: one element per panel, and the sentence for the whole frame. */
export function frameCaption(layout) {
  const [width, height] = sketchSize(layout);
  const scene = LF.ideogramScene({ high_level_description: wordsOf(layout.frameWords, CARD_WORDS) });
  return LF.buildIdeogram(framePanels(layout).map(captionBox), scene, { width, height });
}

/** `frameCaption` as JSON text. */
export const frameBoxes = (layout) => JSON.stringify(frameCaption(layout));
