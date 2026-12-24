/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * Card Maker core for the browser: reading and writing layout and deck files, the columns and the font files a layout uses, decks as CSV,
 * the cards a run makes, the pictures of a deck's folders and how they sit in their boxes, the check of a deck, where cards and cut marks
 * lie on a printed page, units and the file of own sizes, colours and fills, text runs, and fitting text into a box. Mirror of nodes/card_core.py, function by function (camelCase names, tuples are arrays) -
 * keep the two in sync. Where Python raises a ValueError, a reader here gives
 * { ok: false, error } with the same sentence.
 *
 * What a font file can do is read from its bytes: fontAxes, fontChars. charsLacking, charName and lackingSentence say which characters
 * of a text it does not have, runSlot which file of a role draws a run.
 *
 * No DOM and no ComfyUI import, so the functions can be checked outside the browser
 * (tests/js/card_core.check.mjs, which shares tests/card_cases.json with tests/test_card_core.py).
 */
const LAYOUT_FORMAT = "itl-card-layout";
const DECK_FORMAT = "itl-card-deck";
const SIZES_FORMAT = "itl-card-sizes";
const FORMAT_VERSION = 1;

export const KINDS = ["text", "textblock", "picture", "icons", "statbar", "list", "shape"];
export const ICON_ADVANCE = 1.07;       // an icon in a text is this many em wide, the space around it included

export const LINE_HEIGHT = 1.2;         // of a text block, in em
export const PARAGRAPH_GAP = 0.45;      // between two paragraphs, in em
export const FLAVOUR_GAP = 0.8;         // on top of that before a flavour paragraph, in em: room for the rule above it
export const SMALLEST_LINE_PX = 4;      // a single line is never set smaller
const JUMP_TO_PX = 64;                  // fitLine skips no size below this one

// The keys of a field the drawing reads, by the type it needs. Keys that are missing or null use their default.
const NUMBER_KEYS = ["weight", "scale", "max", "min", "lineW", "borderW", "radius", "rotate"];
const TEXT_KEYS = ["name", "takes", "showIf", "font", "align", "color", "label", "fit", "line", "fill", "border", "place"];
const BY_KEYS = ["colorBy", "fillBy"];
const COLOUR_KEYS = ["color", "line", "border", "colorBy"];     // read by parseColour
const FILL_KEYS = ["fill", "fillBy"];                           // read by parseFill
export const MOST_TEXT_PX = 500;        // the largest `max` and `min` of a text block
const TEXT_SIZE = [`above 0 and at most ${MOST_TEXT_PX}`, (v) => v > 0 && v <= MOST_TEXT_PX];
const LINE_SIZE = ["from 0 to 200", (v) => v >= 0 && v <= 200];
const RANGES = {
  scale: ["above 0 and at most 2 - it is the text size as a part of the box height", (v) => v > 0 && v <= 2],
  weight: ["from 1 to 1000", (v) => v >= 1 && v <= 1000],
  max: TEXT_SIZE, min: TEXT_SIZE, lineW: LINE_SIZE, borderW: LINE_SIZE,
  radius: ["from 0 to 100", (v) => v >= 0 && v <= 100],
};

const MOST_MM = 2000;                   // the longest side of a card
const MOST_DPI = 2400;
const MOST_BOX = 4;                     // how far the numbers of a box go, up and down: they are parts of the card
export const MOST_FIELDS = 200;
const MOST_FONT_ROLES = 50;             // of one layout
const ONLY_DIGITS = /^[0-9]+$/;         // a name that a browser puts before the other keys of an object, or looks like one
const MOST_FONT_NAME = 200;             // characters of a font role's name and of the name of one of its files
export const FONT_SLOTS = ["regular", "italic", "bold"];        // the files a font role can have
export const WEIGHT_AXIS = "wght";      // the axis of a variable font that makes it bolder
// The font files in web/cards/fonts/: a page cannot list that folder.
export const PACK_FONTS = ["BebasNeue-Regular.ttf", "Cinzel[wght].ttf", "EBGaramond-Italic[wght].ttf", "EBGaramond[wght].ttf", "Inter[opsz,wght].ttf"];
export const FALLBACK_FONT = "EBGaramond[wght].ttf";            // draws a role whose own font is not there
const FONT_HEADS = ["\0\x01\0\0", "OTTO", "true"];             // how a file with one font begins
const MOST_FONT_TABLES = 512, MOST_FONT_AXES = 64;
// The tables of characters for Unicode a font can have, in the order FreeType (which draws the finished cards) takes them: the two for
// all of Unicode, then the others from the last in a font's list to the first.
const CHAR_TABLES = [[3, 10], [0, 4], [3, 1], [0, 6], [0, 3], [0, 2], [0, 1], [0, 0]], MOST_CODE = 0x10ffff;
const SYMBOL_TABLE = "3,0";             // a TrueType font with this one and none for Unicode draws no text
export const MOST_CHARS_NAMED = 8;      // characters a sentence names; the rest is counted
// Code points that a sentence names as U+XXXX: a reader would not see them, or they would join their neighbours.
const UNSEEN = [[0x00, 0x20], [0x7f, 0xa0], [0xad, 0xad], [0x300, 0x36f], [0x2000, 0x200f], [0x2028, 0x202f], [0x205f, 0x206f],
  [0x20d0, 0x20ff], [0x3000, 0x3000], [0xd800, 0xf8ff], [0xfe00, 0xfe0f], [0xfeff, 0xfeff], [0xfff0, 0xffff], [0xe0000, 0x10ffff]];
export const REGULAR_WEIGHT = 400, BOLD_WEIGHT = 700;
export const BOLD_FROM = 600;           // the weight from which on the bold file of a role draws
export const MOST_FONT_MB = 10;         // of a font file that the page stores; one that is put into the folder by hand can be larger
const LONG_KEYS = ["takes", "showIf", "label", "name"];
export const MOST_CHARS = 2000;         // of the texts above; more is no name and no pattern, and takes long to read
export const MOST_SHOWN = 4000;         // characters of a card that a field shows; the drawing leaves out the rest and says so

export const MOST_CARDS = 5000;         // of a deck
export const MOST_COLUMNS = 200;        // of one card
export const MOST_COLUMN_NAME = 200;    // characters
export const MOST_VALUE = 100000;       // characters of one text of a card

export const MAKE = ["all cards", "only the chosen card"];      // what a run of the Composer makes

export const PICTURE_EXTS = [".png", ".jpg", ".jpeg", ".webp"];  // in any case
export const MOST_PICTURES = 2000;      // of one folder of a deck
const MOST_FOLDERS = 20;                // of a deck: one per picture column, and the icons
export const MOST_FOLDER_NAME = 200;    // characters
const MOST_PICTURE_NAME = 200;

export const DEFAULT_PLACE = [50, 45, 100];     // of a picture in its box: across, down and zoom in percent. A little above the middle
export const MOST_ZOOM = 300;
const PLACE_END = "_place";             // the column with the placing of a card's picture is the picture's column with this at its end

export const SIZE_LIMITS_MM = [20, 300];        // each side of a size a person types or keeps; a layout file may hold others
export const MOST_SIZES = 100;          // of the file of own sizes
export const MOST_SIZE_NAME = 60;       // characters of the name of one
const HAIR_MM = 0.01;                   // boxes are rounded parts of the card: 3 mm in a file may read as 2.9997
const SAFE_KINDS = ["text", "textblock", "list", "icons"];      // what must not be cut into
const MOST_BLEED_PX = 100000;           // a wider bleed is a mistake in the file; far too large to make, but still a whole number

export const PAPERS = { "A4, 210 x 297 mm": [210, 297], "US Letter, 8.5 x 11 in": [215.9, 279.4], "A3, 297 x 420 mm": [297, 420] };
export const CUSTOM_PAPER = "Custom";
export const MARK_KINDS = ["short marks at the page edge", "a cross at every card corner", "lines across the page", "none"];
// The lengths of the print sheet: the standard value, the smallest and the largest. A value outside is held to them.
const PRINT_NUMBERS = { paper_width_mm: [210, 20, 2000], paper_height_mm: [297, 20, 2000], margin_mm: [5, 0, 50], gap_mm: [3, 0, 50],
  mark_length_mm: [3, 0.5, 20], mark_width_mm: [0.25, 0.05, 2] };
const MOST_ON_SHEETS = 20000;           // cards on the pages of one run, with their copies
const MARK_AWAY = 0.5;                  // mm from the cards to a mark at the page edge
const LEAST_MARK = 0.5;                 // mm: a shorter rest of such a mark is dropped
const SAID_MARK = 1;                    // mm: a mark at the page edge that is shorter than this is worth a word
const COPIES = /^[0-9]{1,3}$/;
const MOST_COPY_NOTES = 20;             // about cards whose copies are no number; the rest is counted

// What "\s" and a bare strip() mean in Python. JavaScript's own "\s" and trim() differ in a few characters.
const SPACES = "\t\n\v\f\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000";
const SPACE = `[${SPACES}]`;

const COLUMN = /\[([^\[\]]+)\]/g;
const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const GRADIENT = /^linear-gradient\(([\s\S]*)\)$/;
const NUMBER = String.raw`-?\p{Nd}+(?:\.\p{Nd}+)?`;             // Python's "\d" is every decimal digit there is
const ANGLE = new RegExp(`^(${NUMBER})deg$`, "u");
const STOP = new RegExp(`^(#[0-9a-fA-F]+)(?:${SPACE}+(${NUMBER})%)?$`, "u");

// The marks. These patterns are the ones of card_core.py, character for character; the reasons are given there.
const EDGE = String.raw`[^ \t\u00a0*]`;
const BOLD3_SRC = String.raw`\*\*\*(${EDGE}(?:(?:[^*\n]|(?<=[ \t\u00a0])\*(?=[ \t\u00a0]))*?${EDGE})??)\*\*\*`;
const BOLD_SRC = String.raw`\*\*(${EDGE}(?:[^\n]*?${EDGE})??)\*\*`;
const ITALIC_SRC = String.raw`\*(${EDGE}(?:(?:\*\*|[^*\n])*?${EDGE})??)\*(?!\*)`;
const ICON_SRC = String.raw`\{([^{}]*[^{} \t\u00a0][^{}]*)\}`;
const OUTER_BOLD_SRC = String.raw`\*\*((?:\*(?=[^*\n]*${EDGE}\*(?!\*)))?${EDGE}`
  + String.raw`(?:(?:\*(?!\*)|[^*\n])*?(?:\*${EDGE}(?:[^*\n]*?${EDGE})??\*|${EDGE}))??)\*\*`;
const OUTER_ITALIC_SRC = String.raw`\*((?:\*\*(?=[^*\n]*${EDGE}\*\*))?${EDGE}`
  + String.raw`(?:(?:\*\*|[^*\n])*?(?:\*\*${EDGE}(?:[^*\n]*?${EDGE})??\*\*|${EDGE}))??)\*(?!\*)`;
const MARK = new RegExp([BOLD3_SRC, OUTER_ITALIC_SRC, OUTER_BOLD_SRC, ICON_SRC].join("|"), "g");
const ICON = new RegExp(ICON_SRC, "g");
const BOLD_IN = new RegExp(BOLD3_SRC + "|" + BOLD_SRC, "g");
const ITALIC_IN = new RegExp(ITALIC_SRC, "g");
const NAME_EDGE = " \t\u00a0";           // what is stripped from an icon's name
const BLANK = " \t";                     // a line can be broken at these two only
const WORD = /[^ \t]+[ \t]*|[ \t]+/g;
const STAT = /^[ \t]*(-?[0-9]+(?:[.,][0-9]+)?)[ \t]*$/;

// The placing of a picture, as in card_core.py: a run of blanks can be read in one way only.
const PLACE_NUMBER = String.raw`(-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+))`;
const PLACE_GAP = String.raw`(?:[ \t\u00a0]+(?:[,;][ \t\u00a0]*)?|[,;][ \t\u00a0]*)`;
const PLACE = new RegExp(String.raw`^[ \t\u00a0]*${PLACE_NUMBER}${PLACE_GAP}${PLACE_NUMBER}(?:${PLACE_GAP}${PLACE_NUMBER})?[ \t\u00a0]*$`);
const WHOLE_NAME = /^(?:0|[1-9][0-9]*)$/;
const CSV_NAME_EDGE = " \t\r\n\u00a0";                          // what is stripped from the name of a column in a sheet
export const MOST_QUOTED = 60;          // characters of a cell or a name that a sentence shows
const CSV_SEPARATORS = [",", ";", "\t"];                        // the first one wins a tie
const DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;    // no folder can have such a name on Windows
const SUBFOLDER = /^itl_cards\/[A-Za-z0-9_-]{1,80}\/[A-Za-z0-9_-]{1,80}$/;
const PIECE = /[0-9]+|[^0-9]/gu;        // of a name that is sorted
const BRACES = /\{([^{}]*)\}/g;         // finds the icons of a long text in one pass
const NO_ICON = /^(?:[0-9]+|X|)$/;      // what stands in braces and is drawn by code, or is nothing
// A percent sign is none for a font: ComfyUI decodes a file name that holds one a second time, and "%41" would become an "A".
const FONT_FILE = /^[^.\/\\:*?"<>|%\x00-\x1f][^\/\\:*?"<>|%\x00-\x1f]*\.(?:[tT][tT][fF]|[oO][tT][fF])$/;
const TYPED = /^[ \t\u00a0]*(-?(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+))[ \t\u00a0]*$/;

// ---------- small helpers ----------
/** The nearest whole number, exact halves up (half_up in Python). */
export const halfUp = (x) => Math.round(x);

// What stands at the ends of a text is taken off by walking in from there. A pattern such as / +$/ tries every place of a long run
// inside the text as well: 100,000 blanks between two words of a card would stop the page for many seconds.
/** The text without the characters of `chars` at its end, as `rstrip(chars)` does it in Python. */
export function stripEnd(text, chars) {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1])) end--;
  return text.slice(0, end);
}

/** The text without the characters of `chars` at both ends, as `strip(chars)` does it in Python. */
export function stripChars(text, chars) {
  const inner = stripEnd(text, chars);
  let start = 0;
  while (start < inner.length && chars.includes(inner[start])) start++;
  return inner.slice(start);
}

/** `strip()` as Python does it. */
export const strip = (text) => stripChars(text, SPACES);

class Refused extends Error {}          // carries the sentence out to the reader that was called

/** [text, false], or [its first `most` characters, true] when it has more. Characters as Python counts them: an emoji is one. */
export function cutText(text, most) {
  if (text.length <= most) return [text, false];
  let end = 0;
  for (let count = 0; count < most && end < text.length; count++) end += text.codePointAt(end) > 0xffff ? 2 : 1;
  return [text.slice(0, end), end < text.length];
}

/** A text from a file as a sentence shows it. */
export function quoted(text) {
  const [start, isCut] = cutText(text, MOST_QUOTED);
  return isCut ? `${start}...` : start;
}

// Runs a reader: its result, or { ok: false, error } where Python would raise. A RangeError comes from lists
// that are nested too deeply: Python stops at those as well.
function guarded(read, what = "The text") {
  try { return read(); } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    if (e instanceof RangeError) return { ok: false, error: `${what} is not valid JSON: it is nested too deeply.` };
    throw e;
  }
}

const isDict = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
// A key of the object itself: a plain lookup would also find "constructor" and the like.
const own = (object, key) => (object != null && Object.hasOwn(object, key) ? object[key] : undefined);
// Whether Python takes a value for true: an empty list or object is not.
export const isSet = (v) => (Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : Boolean(v));

// A value as Python writes it into a sentence; a text inside a list or an object stands in quotes there.
function shownValue(v, inside = false) {
  if (v == null) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (Array.isArray(v)) return "[" + v.map((x) => shownValue(x, true)).join(", ") + "]";
  if (isDict(v)) return "{" + Object.entries(v).map(([k, x]) => `'${k}': ${shownValue(x, true)}`).join(", ") + "}";
  return inside && typeof v === "string" ? `'${v}'` : String(v);
}

// json.dumps(value, ensure_ascii=False): with a space behind each comma and colon.
function dumps(v) {
  if (Array.isArray(v)) return "[" + v.map(dumps).join(", ") + "]";
  if (isDict(v)) return "{" + Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${dumps(x)}`).join(", ") + "}";
  return JSON.stringify(v ?? null);
}

// A card's value as text: null is empty, 5 and 5.0 are "5".
function asText(value) {
  if (value == null) return "";
  return typeof value === "object" ? dumps(value) : String(value);
}

function loadJson(raw, what) {
  try { return JSON.parse(raw.replace(/^\ufeff+/, "")); } catch (e) {
    throw new Refused(`${what} is not valid JSON: ${e.message}.`);
  }
}

function checkVersion(data, what) {
  const version = own(data, "version");
  if (isNumber(version) && version > FORMAT_VERSION) {
    throw new Refused(`${what} is of version ${version}, newer than this pack can read `
      + `(version ${FORMAT_VERSION}) - update ComfyUI-IntoTheLatent-Utils.`);
  }
}

// ---------- layout ----------
function readSize(raw) {
  const size = isDict(raw) ? raw : {};
  const out = { ...size };
  for (const key of ["width_mm", "height_mm"]) {
    if (!isNumber(own(size, key)) || size[key] <= 0 || size[key] > MOST_MM) {
      throw new Refused(`The size of the card layout needs "${key}", a number above 0 and at most ${MOST_MM}.`);
    }
  }
  for (const [key, standard] of [["dpi", 300], ["corner_mm", 3], ["bleed_mm", 3], ["safe_mm", 3]]) {
    const value = own(size, key) ?? standard;
    if (!isNumber(value) || value < 0) {
      throw new Refused(`The size of the card layout has a "${key}" that is not a usable number.`);
    }
    if (key === "dpi" && (value === 0 || value > MOST_DPI)) {
      throw new Refused(`The "dpi" in the size of the card layout must be above 0 and at most ${MOST_DPI}.`);
    }
    out[key] = value;
  }
  const name = own(size, "name");
  if (name != null && typeof name !== "string") {
    throw new Refused('The card layout has a problem in its size: "name" must be a text.');
  }
  return out;
}

function readFonts(fonts) {
  if (fonts == null) return {};
  if (!isDict(fonts)) throw new Refused('"fonts" of the card layout must be an object of font roles.');
  const roles = Object.entries(fonts), isLong = (text) => cutText(text, MOST_FONT_NAME)[1];
  if (roles.length > MOST_FONT_ROLES) throw new Refused(`The card layout has ${roles.length} font roles; it can have at most ${MOST_FONT_ROLES}.`);
  // The first role of a layout draws what names no role, such as the number of a cost disc. A browser moves a name that is
  // a whole number to the front of an object and Python does not, so the two would draw with different fonts.
  const numbered = roles.map(([role]) => role).filter((role) => ONLY_DIGITS.test(role)).sort();
  if (numbered.length) {
    throw new Refused(`The font role "${quoted(numbered[0])}" of the card layout is named with digits only. Add a letter to its name: `
      + "a browser puts such a name before the other roles, so the draft would not match the cards.");
  }
  for (const [role, files] of roles) {
    if (isLong(role)) throw new Refused(`A font role of the card layout has a name of more than ${MOST_FONT_NAME} characters.`);
    if (!isDict(files) || !Object.values(files).every((f) => typeof f === "string")) {
      throw new Refused(`The font role "${role}" of the card layout must name its files, `
        + 'e.g. {"regular": "Cinzel[wght].ttf"}.');
    }
    if (Object.values(files).some(isLong)) {
      throw new Refused(`The font role "${role}" of the card layout names a file of more than ${MOST_FONT_NAME} characters.`);
    }
  }
  return fonts;
}

// Parse colours or fills while the layout is read, so a wrong one stops with its place. An empty one is not set.
function checkColours(where, key, texts) {
  const parse = FILL_KEYS.includes(key) || key === "background" ? fillOf : colourOf;
  for (const text of texts) {
    try {
      if (text) parse(text);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      throw new Refused(`The card layout has a problem in ${where}"${key}": ${e.message}`);
    }
  }
}

function checkField(field, index) {
  let where = `field ${index + 1}`;
  const refuse = (words) => { throw new Refused(`The card layout has a problem in ${where}: ${words}`); };
  if (!isDict(field)) refuse("a field must be an object.");
  const kind = own(field, "kind");
  if (!KINDS.includes(kind)) refuse(`the kind "${shownValue(kind)}" is not known (known: ${KINDS.join(", ")}).`);
  const [named, isCut] = cutText([own(field, "name"), own(field, "takes")].find((v) => v && typeof v === "string") ?? kind, 60);
  where = `${where} (${named}${isCut ? "..." : ""})`;
  const box = own(field, "box");
  if (!Array.isArray(box) || box.length !== 4 || !box.every(isNumber)) {
    refuse('"box" must be four numbers, x, y, width and height as parts of the card.');
  }
  if (!box.every((v) => v >= -MOST_BOX && v <= MOST_BOX)) {
    refuse(`every number of "box" must be from -${MOST_BOX} to ${MOST_BOX} - they are parts of the card, 0 to 1.`);
  }
  for (const key of NUMBER_KEYS) {
    if (own(field, key) != null && !isNumber(field[key])) refuse(`"${key}" must be a number.`);
  }
  for (const [key, [allowed, isAllowed]] of Object.entries(RANGES)) {
    if (own(field, key) != null && !isAllowed(field[key])) refuse(`"${key}" must be ${allowed}.`);
  }
  for (const key of TEXT_KEYS) {
    if (own(field, key) != null && typeof field[key] !== "string") refuse(`"${key}" must be a text.`);
  }
  for (const key of LONG_KEYS) {
    if (cutText(own(field, key) ?? "", MOST_CHARS)[1]) refuse(`"${key}" must have at most ${MOST_CHARS} characters.`);
  }
  for (const key of BY_KEYS) {
    const by = own(field, key);
    if (by != null && !(isDict(by) && typeof own(by, "col") === "string" && isDict(own(by, "map"))
        && Object.values(by.map).every((v) => typeof v === "string"))) {
      refuse(`"${key}" must be {"col": a column, "map": {value: colour}}.`);
    }
  }
  if (own(field, "place") && !parsePlace(field.place)) refuse('"place" must be two or three numbers, like "50 45 100".');
  const cols = own(field, "cols");
  if (cols != null && !(Array.isArray(cols) && cols.every(isNumber))) refuse('"cols" must be a list of numbers.');
  if (cols?.some((v) => v < 0)) refuse('every number of "cols" must be 0 or more.');
  for (const key of [...COLOUR_KEYS, ...FILL_KEYS]) {
    const value = own(field, key);
    checkColours(`${where}: `, key, isDict(value) ? Object.values(value.map) : [value]);
  }
  return field;
}

/**
 * A layout file (JSON text or its parsed object), checked and with its defaults filled in: { ok: true, layout }.
 * Keys keep their order and unknown keys stay.
 */
export function readLayout(raw) {
  return guarded(() => {
    const data = typeof raw === "string" ? loadJson(raw, "The card layout") : structuredClone(raw);
    if (!isDict(data) || own(data, "format") !== LAYOUT_FORMAT) {
      if (isDict(data) && Object.hasOwn(data, "compositional_deconstruction")) {
        throw new Refused('This is not a card layout but the boxes of a frame (the output "frame_boxes" of ITL Card Layout): '
          + 'a card layout comes from its output "layout".');
      }
      throw new Refused(`This is not a card layout: a layout file says "format": "${LAYOUT_FORMAT}".`);
    }
    checkVersion(data, "The card layout");
    const fields = own(data, "fields");
    if (!Array.isArray(fields)) throw new Refused('The card layout needs "fields", a list of fields.');
    if (fields.length > MOST_FIELDS) throw new Refused(`The card layout has ${fields.length} fields; it can have at most ${MOST_FIELDS}.`);
    const background = own(data, "background");
    if (background != null && typeof background !== "string") {
      throw new Refused('"background" of the card layout must be a colour, e.g. "#ffffff".');
    }
    checkColours("", "background", [background]);
    const layout = {
      ...data,
      name: asText(own(data, "name")),
      size: readSize(own(data, "size")),
      background: background || "#ffffff",
      fonts: readFonts(own(data, "fonts")),
      fields: fields.map(checkField),
    };
    return { ok: true, layout };
  }, "The card layout");
}

/** The text of a layout file: readable JSON with every list of plain numbers on one line. */
export function writeLayout(layout) {
  return JSON.stringify(layout, null, 2)
    .replace(/\[\n\s+([^\[\]{}"]*?)\n\s+\]/g, (_, items) => `[${items.split(/,\n\s+/).join(", ")}]`) + "\n";
}

function takesColumns(field) {
  const takes = own(field, "takes") || "";
  if (takes.includes("[")) return [...takes.matchAll(COLUMN)].map((m) => m[1]);
  return takes ? [takes] : [];
}

/** The deck columns a layout reads, in the order of their first use. */
export function layoutColumns(layout) {
  const columns = new Set();
  for (const field of layout.fields) {
    const found = [...takesColumns(field), own(field, "showIf"), ...BY_KEYS.map((key) => own(own(field, key), "col"))];
    for (const column of found) if (column) columns.add(column);
  }
  return [...columns];
}

/** What a field shows for a card: the column named by `takes`, or a pattern such as `[power] / [guard]`. */
export function fieldText(field, card) {
  const takes = own(field, "takes") || "";
  if (takes.includes("[")) return takes.replace(COLUMN, (_, column) => asText(own(card, column)));
  return takes ? asText(own(card, takes)) : "";
}

/** Whether a card has something for a field: a column the field takes holds more than spaces. */
export function fieldFilled(field, card) {
  return takesColumns(field).some((column) => strip(asText(own(card, column))) !== "");
}

/** Whether a field is drawn for a card: not hidden, and its `showIf` column has a value. */
export function fieldShown(field, card) {
  if (isSet(own(field, "hide"))) return false;
  const column = own(field, "showIf");
  return !column || strip(asText(own(card, column))) !== "";
}

/** The colour `by.map` gives for the card's value in the column `by.col`, else `standard`. */
export function pick(by, card, standard) {
  if (!isSet(by)) return standard;
  return own(own(by, "map"), asText(own(card, own(by, "col")))) || standard;
}

/** A stat as a part of its bar, 0 to 1 (a decimal comma counts), or null when it is not a number. */
export function statPart(text) {
  const m = STAT.exec(text);
  return m ? Math.min(100, Math.max(0, Number(m[1].replace(",", ".")))) / 100 : null;
}

/** The width of the bleed in whole pixels, so that the card inside it is the card without bleed. */
export const bleedPx = ({ size }, dpi = null) => halfUp(Math.min(MOST_BLEED_PX, size.bleed_mm / 25.4 * (dpi || size.dpi)));

/** [width, height] of a card in pixels, at the layout's DPI or the one given; with `bleed` on every side. */
export function cardPx(layout, dpi = null, { bleed = false } = {}) {
  const { size } = layout;
  const at = dpi || size.dpi, more = bleed ? 2 * bleedPx(layout, dpi) : 0;
  return [size.width_mm, size.height_mm].map((mm) => Math.max(1, halfUp(mm / 25.4 * at)) + more);
}

// ---------- the fonts of a layout ----------
/** Whether a value can be the name of a font file: a plain name that ends in `.ttf` or `.otf`, no path. */
export const fontFileOk = (name) => typeof name === "string" && !cutText(name, MOST_FONT_NAME)[1] && FONT_FILE.test(name);

/** Every font file a layout names, each once, in the order of its roles and of FONT_SLOTS. */
export const layoutFonts = (layout) => [...new Set(Object.values(layout.fonts).flatMap((files) => FONT_SLOTS.map((slot) => own(files, slot))).filter(Boolean))];

/** A text with the letters A to Z in lower case and all others as they are: the same in Python and in every browser. */
export const asciiLower = (text) => text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());

/**
 * Which files a role draws with: { regular, italic, bold, missing }. `files` is the role in the layout, `present` a list of the names
 * that are there, the pack's first. A name is looked up as it stands, else without regard to the case of the letters A to Z; it
 * comes back as `present` has it. One that is not there, or is no name for a font file, counts as not named: it is in `missing` as
 * [slot, name], `italic` and `bold` are "" then, and `regular` is the pack's body font.
 */
export function roleFiles(files, present) {
  const out = { regular: "", italic: "", bold: "", missing: [] };
  for (const slot of FONT_SLOTS) {
    const name = own(files, slot);
    if (!name) continue;
    if (fontFileOk(name)) {
      const wanted = asciiLower(name);
      out[slot] = present.includes(name) ? name : present.find((p) => asciiLower(p) === wanted) ?? "";
    }
    if (!out[slot]) out.missing.push([slot, name]);
  }
  out.regular ||= FALLBACK_FONT;
  return out;
}

/** The font files a layout names that are not among `present`, each once. */
export const missingFonts = (layout, present) =>
  [...new Set(Object.values(layout.fonts).flatMap((files) => roleFiles(files, present).missing.map(([, name]) => name)))];

const u16 = (b, at) => b[at] * 256 + b[at + 1];
const u32 = (b, at) => ((b[at] * 256 + b[at + 1]) * 256 + b[at + 2]) * 256 + b[at + 3];
const tagAt = (b, at) => String.fromCharCode(...b.subarray(at, at + 4));

// The table list of a font file, a Map of tag -> [start, length] as it says it, or null for bytes that are no single font.
function fontTables(b) {
  if (b.length < 12 || !FONT_HEADS.includes(tagAt(b, 0))) return null;
  const count = u16(b, 4), tables = new Map();
  if (count > MOST_FONT_TABLES || 12 + 16 * count > b.length) return null;
  for (let i = 0; i < count; i++) {
    const at = 12 + 16 * i, tag = tagAt(b, at);
    if (!tables.has(tag)) tables.set(tag, [u32(b, at + 8), u32(b, at + 12)]);
  }
  return tables;
}

// [start, length] of a table of a font file, or null when it is not there or reaches beyond the file.
function fontTable(b, tag) {
  const found = fontTables(b)?.get(tag);
  return found && found[0] + found[1] <= b.length ? found : null;
}

/**
 * The tags of the variation axes of a font file from its bytes (a Uint8Array), in the file's order: ["opsz", "wght"]. [] for a
 * font of one weight, null for bytes that are no single TrueType or OpenType font. It never throws.
 */
export function fontAxes(bytes) {
  const tables = fontTables(bytes);
  if (!tables) return null;
  if (!tables.has("fvar")) return [];
  const [start, length] = tables.get("fvar");
  if (length < 16 || start + 16 > bytes.length) return null;
  const first = u16(bytes, start + 4), axes = u16(bytes, start + 8), size = u16(bytes, start + 10);
  if (axes > MOST_FONT_AXES || size < 4 || start + first + axes * size > bytes.length) return null;
  return Array.from({ length: axes }, (_, k) => tagAt(bytes, start + first + k * size));
}

/**
 * What the fonts of a role cannot do for marked words of a kind (parseRuns), as sentences for the card. `axes` has for each of
 * FONT_SLOTS the fontAxes of the file the role draws with, or null without such a file.
 */
export function fontLacks(role, kind, axes) {
  const said = [], { italic } = axes;
  if ((kind === "italic" || kind === "both") && !italic) said.push(`the font "${role}" has no italic file, so nothing in it is drawn italic`);
  if (kind === "both" && italic) {
    if (!italic.includes(WEIGHT_AXIS)) said.push(`the italic file of the font "${role}" has no weight to raise, so bold italic words are drawn italic`);
  } else if ((kind === "bold" || kind === "both") && !axes.bold && !axes.regular.includes(WEIGHT_AXIS)) {
    said.push(`the font "${role}" has no bold file and no weight to raise, so nothing in it is drawn bold`);
  }
  return said;
}

// Rising ranges with those that touch made one.
function fontMerged(ranges) {
  const out = [];
  for (const [start, end] of ranges) {
    const last = out.at(-1);
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

// Format 4: runs of codes, each with a number to add or with a list of glyphs.
function fontFormat4(b, at, end) {
  if (at + 16 > end) return null;
  const count = u16(b, at + 6) >> 1;
  const ends = at + 14, starts = ends + 2 * count + 2, deltas = ends + 4 * count + 2, offsets = ends + 6 * count + 2;
  if (count === 0 || offsets + 2 * count > end) return null;
  const ranges = [];
  let before = -1;
  for (let i = 0; i < count; i++) {
    const last = u16(b, ends + 2 * i), first = u16(b, starts + 2 * i), delta = u16(b, deltas + 2 * i), offset = u16(b, offsets + 2 * i);
    if (first > last || first <= before) return null;
    before = last;
    if (offset === 0) {
      const gap = (65536 - delta) & 0xffff;
      if (first <= gap && gap <= last) { if (first <= gap - 1) ranges.push([first, gap - 1]); if (gap + 1 <= last) ranges.push([gap + 1, last]); }
      else ranges.push([first, last]);
      continue;
    }
    let run = null;
    for (let code = first; code <= last; code++) {
      const place = offsets + 2 * i + offset + 2 * (code - first), glyph = place + 2 <= end ? u16(b, place) : 0;
      if (glyph && ((glyph + delta) & 0xffff)) { if (!run) ranges.push(run = [code, code]); run[1] = code; }
      else run = null;
    }
  }
  return ranges;
}

// Formats 12 and 13: groups of [first code, last code, glyph].
function fontGroups(b, at, end, sameGlyph) {
  if (at + 16 > end) return null;
  const count = u32(b, at + 12);
  if (at + 16 + 12 * count > end) return null;
  const ranges = [];
  let before = -1;
  for (let i = 0; i < count; i++) {
    const g = at + 16 + 12 * i, first = u32(b, g), last = u32(b, g + 4), glyph = u32(b, g + 8);
    if (first > last || last > MOST_CODE || first <= before) return null;
    before = last;
    if (glyph) ranges.push([first, last]);
    else if (!sameGlyph && first < last) ranges.push([first + 1, last]);
  }
  return ranges;
}

// Formats 6 and 10: one glyph per code from a first code on.
function fontList(b, at, end, wide) {
  const head = wide ? 20 : 10;
  if (at + head > end) return null;
  const first = wide ? u32(b, at + 12) : u16(b, at + 6), count = wide ? u32(b, at + 16) : u16(b, at + 8);
  if (at + head + 2 * count > end || first + count - 1 > MOST_CODE) return null;
  const ranges = [];
  let run = null;
  for (let k = 0; k < count; k++) {
    if (u16(b, at + head + 2 * k)) { if (!run) ranges.push(run = [first + k, first + k]); run[1] = first + k; }
    else run = null;
  }
  return ranges;
}

/**
 * The code points a font file (a Uint8Array) has a glyph for, as rising ranges [[first, last], ...] that do not touch. [] for a
 * TrueType font that has a table for symbols and none for Unicode. null when it cannot be told: bytes that are no single font, any other
 * font without a table for Unicode, a table in a form that is not known, cut or not in order. It never throws.
 */
export function fontChars(b) {
  const found = fontTable(b, "cmap");
  if (!found) return null;
  const [start, length] = found, end = start + length;
  if (length < 4) return null;
  const count = u16(b, start + 2);
  if (start + 4 + 8 * count > end) return null;
  const tables = new Map();
  for (let i = 0; i < count; i++) {
    const r = start + 4 + 8 * i, key = `${u16(b, r)},${u16(b, r + 2)}`;
    tables.set(key, start + u32(b, r + 4));                 // of two of one kind the last counts, as FreeType has it
  }
  const kind = CHAR_TABLES.find(([p, e]) => tables.has(`${p},${e}`));
  if (!kind) return tables.has(SYMBOL_TABLE) && tagAt(b, 0) !== "OTTO" ? [] : null;     // an OpenType font can draw by the names of its glyphs
  const at = tables.get(`${kind[0]},${kind[1]}`);
  if (at + 2 > end) return null;
  const form = u16(b, at);
  const ranges = form === 4 ? fontFormat4(b, at, end) : form === 12 || form === 13 ? fontGroups(b, at, end, form === 13) : form === 6 || form === 10 ? fontList(b, at, end, form === 10) : null;
  return ranges && fontMerged(ranges);
}

function hasChar(chars, code) {
  let low = 0, high = chars.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (code < chars[mid][0]) high = mid - 1; else if (code > chars[mid][1]) low = mid + 1; else return true;
  }
  return false;
}

/**
 * The characters of a text that a font has no glyph for, each once, in the order of the text. `chars` are its fontChars; with null (not
 * known) nothing is said to lack.
 */
export const charsLacking = (text, chars) => (chars === null ? [] : [...new Set([...text].filter((char) => !hasChar(chars, char.codePointAt(0))))]);

/** How a sentence names a character: in quotes, or as U+FE0F when a reader would not see it there. */
export function charName(char) {
  const code = char.codePointAt(0);
  return UNSEEN.some(([first, last]) => first <= code && code <= last) ? `U+${code.toString(16).toUpperCase().padStart(4, "0")}` : `"${char}"`;
}

/** The sentence for the characters a file of a role has no glyph for. */
export function lackingSentence(role, slot, lacking) {
  const named = lacking.slice(0, MOST_CHARS_NAMED).map(charName).join(", "), more = lacking.length > MOST_CHARS_NAMED ? ` and ${lacking.length - MOST_CHARS_NAMED} more` : "";
  const font = slot === "regular" ? `the font "${role}"` : `the ${slot} file of the font "${role}"`;
  return `${font} has no ${named}${more}, so the card shows a box or a gap in ${lacking.length === 1 ? "its" : "their"} place`;
}

/** Which file of a role draws a run: "regular", "italic" or "bold". */
export function runSlot(kind, weight, hasItalic, hasBold) {
  if (kind === "both" && !hasItalic) kind = "bold";
  let w = weight || REGULAR_WEIGHT;
  if (kind === "bold" || kind === "both") w = Math.max(BOLD_WEIGHT, w);
  if (kind === "italic" || kind === "both") return hasItalic ? "italic" : "regular";
  return w >= BOLD_FROM && hasBold ? "bold" : "regular";
}

// ---------- the edges of the card ----------
/** Whether a field is turned by a quarter: its box then lies across, around the same middle. */
export const liesAcross = (field) => Math.abs((own(field, "rotate") ?? 0) % 180) === 90;

// Where a field ends up, as [left, top, right, bottom] in mm. Between quarter turns it is the box before the turn.
function boxOnCard(field, { size }) {
  const [x, y, w, h] = field.box;
  const [left, top, right, bottom] = [x * size.width_mm, y * size.height_mm, (x + w) * size.width_mm, (y + h) * size.height_mm];
  if (!liesAcross(field)) return [left, top, right, bottom];
  const midX = (left + right) / 2, midY = (top + bottom) / 2, halfW = (bottom - top) / 2, halfH = (right - left) / 2;
  return [midX - halfW, midY - halfH, midX + halfW, midY + halfH];
}

/** Whether the box of a text, text block, list or icons field is closer to the cut than the safe edge. */
export function crossesSafeEdge(field, layout) {
  if (!SAFE_KINDS.includes(own(field, "kind"))) return false;
  const { width_mm, height_mm, safe_mm } = layout.size, [left, top, right, bottom] = boxOnCard(field, layout);
  return Math.min(left, top, width_mm - right, height_mm - bottom) < safe_mm - HAIR_MM;
}

// ---------- units and own sizes ----------
/** A typed number, with a decimal point or a decimal comma, or null. Spaces around it do not count. */
export function parseNumber(text) {
  const m = typeof text === "string" ? TYPED.exec(text) : null;
  const value = m ? Number(m[1].replace(",", ".")) : NaN;
  return Number.isFinite(value) ? value : null;
}

/** A length in "in" or "px" (at `dpi`) in millimetres. Any other unit is millimetres already. */
export const toMm = (value, unit, dpi) => (unit === "in" ? value * 25.4 : unit === "px" ? value / dpi * 25.4 : value);

/** Millimetres in a unit: whole pixels, inches and millimetres as they come. */
export const fromMm = (mm, unit, dpi) => (unit === "in" ? mm / 25.4 : unit === "px" ? halfUp(mm / 25.4 * dpi) : mm);

/** Whether both sides are numbers inside the limits of a size that is typed or kept. */
export function sizeOk(widthMm, heightMm) {
  const [low, high] = SIZE_LIMITS_MM;
  return [widthMm, heightMm].every((side) => isNumber(side) && low <= side && side <= high);
}

function isSize(entry) {
  const name = isDict(entry) ? own(entry, "name") : null;
  return typeof name === "string" && strip(name) !== "" && !cutText(name, MOST_SIZE_NAME)[1] && !isSizeNameTaken(name)
    && sizeOk(own(entry, "width_mm"), own(entry, "height_mm"));
}

/**
 * The file of own sizes: { sizes: [{ name, width_mm, height_mm }, ...], problem }. What cannot be used is left out, and
 * `problem` is a sentence that says so, else "". An empty text or null (there is no such file yet) holds no sizes.
 */
export function readSizes(raw) {
  const refuse = (why) => ({ sizes: [], problem: `sizes.json cannot be read: ${why}.` });
  if (typeof raw !== "string" || !strip(raw)) return { sizes: [], problem: "" };
  let data;
  try { data = loadJson(raw, "sizes.json"); } catch { return refuse("it is not valid JSON"); }
  if (!isDict(data) || own(data, "format") !== SIZES_FORMAT || !Array.isArray(own(data, "sizes"))) {
    return refuse("it is no list of card sizes");
  }
  if (isNumber(own(data, "version")) && data.version > FORMAT_VERSION) return refuse("it comes from a newer version of this pack");
  const sizes = new Map();
  let unusable = 0, twice = false;
  for (const entry of data.sizes) {
    if (!isSize(entry) || (!sizes.has(entry.name) && sizes.size >= MOST_SIZES)) { unusable++; continue; }
    twice = twice || sizes.has(entry.name);
    const { name, width_mm, height_mm } = entry;
    sizes.set(name, { name, width_mm, height_mm });
  }
  const words = [];
  if (unusable) words.push(`${unusable} ${unusable === 1 ? "entry" : "entries"} cannot be used and ${unusable === 1 ? "was" : "were"} left out`);
  if (twice) words.push("of two sizes with one name the last one counts");
  return { sizes: [...sizes.values()], problem: words.length ? `sizes.json: ${words.join(", and ")}.` : "" };
}

/** The text of the file of own sizes, in the order given. */
export function writeSizes(sizes) {
  const entries = sizes.map(({ name, width_mm, height_mm }) => ({ name, width_mm, height_mm }));
  return JSON.stringify({ format: SIZES_FORMAT, version: FORMAT_VERSION, sizes: entries }, null, 2) + "\n";
}

// ---------- colours ----------
function colourOf(text) {
  const value = strip(text || "");
  if (!HEX.test(value)) {
    throw new Refused(`"${shownValue(text)}" is not a colour - write it as "#rrggbb" or "#rrggbbaa".`);
  }
  let digits = value.slice(1);
  if (digits.length < 6) digits = [...digits].map((c) => c + c).join("");
  if (digits.length === 6) digits += "ff";
  return [0, 2, 4, 6].map((i) => parseInt(digits.slice(i, i + 2), 16));
}

/** `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` as [r, g, b, a], each 0 to 255; { ok: false, error } when it is none. */
export const parseColour = (text) => guarded(() => colourOf(text));

// Fill in the missing places of gradient stops, as CSS does.
function spreadStops(stops) {
  const places = stops.map(([, place]) => place);
  places[0] ??= 0;
  places[places.length - 1] ??= 1;
  let known = 0;
  for (let i = 1; i < places.length; i++) {
    if (places[i] === null) continue;
    places[i] = Math.max(places[i], places[known]);         // a stop never lies before the one in front of it
    for (let k = known + 1; k < i; k++) {
      places[k] = places[known] + (places[i] - places[known]) * (k - known) / (i - known);
    }
    known = i;
  }
  return stops.map(([colour], i) => [colour, places[i]]);
}

// A number in the digits of any script, as Python's float() reads them. Such digits come in runs of ten.
function numberOf(text) {
  const isDigit = (code) => /^\p{Nd}$/u.test(String.fromCodePoint(code));
  return Number(text.replace(/\p{Nd}/gu, (digit) => {
    let before = 0;
    while (isDigit(digit.codePointAt(0) - before - 1)) before++;
    return String(before % 10);
  }));
}

function fillOf(fill) {
  const text = strip(fill || "");
  if (!text.startsWith("linear-gradient")) return { kind: "solid", colour: colourOf(text) };
  const m = GRADIENT.exec(text);
  const parts = m ? m[1].split(",").map(strip) : [];
  const turned = parts.length ? ANGLE.exec(parts[0]) : null;
  if (turned) parts.shift();
  const angle = turned ? numberOf(turned[1]) : 180, found = parts.map((p) => STOP.exec(p));
  if (found.length < 2 || !found.every(Boolean) || !Number.isFinite(angle)) {
    throw new Refused(`"${shownValue(fill)}" is not a gradient this pack reads - write it as `
      + '"linear-gradient(160deg, #f3b26a, #a8341c 80%)" with two or more colours.');
  }
  const stops = found.map((s) => [colourOf(s[1]), s[2] === undefined ? null : numberOf(s[2]) / 100]);
  return { kind: "gradient", angle, stops: spreadStops(stops) };
}

/**
 * A fill: a colour, or `linear-gradient([<angle>deg,] <colour> [<percent>%], ...)`. Gives { kind: "solid", colour } or
 * { kind: "gradient", angle, stops: [[colour, 0..1], ...] }; { ok: false, error } when it is neither.
 */
export const parseFill = (fill) => guarded(() => fillOf(fill));

// ---------- deck ----------
/** What a card has in a column, as text: "" when it does not have it. */
export const cellText = (card, column) => asText(own(card, column));

/** Set a text of a card. A plain `card[column] = ...` would lose a column named "__proto__". */
export function setCell(card, column, value) {
  Object.defineProperty(card, column, { value, writable: true, enumerable: true, configurable: true });
}

function checkCount(count) {
  if (count > MOST_CARDS) throw new Refused(`The deck has ${count} cards; it can have at most ${MOST_CARDS}.`);
}

// The card, an object of texts, when it keeps the limits.
function checkCard(card, index) {
  const where = `The deck has a problem in card ${index + 1}:`, entries = Object.entries(card);
  if (entries.length > MOST_COLUMNS) {
    throw new Refused(`${where} it has ${entries.length} columns; a card can have at most ${MOST_COLUMNS}.`);
  }
  for (const [column, value] of entries) {
    if (cutText(column, MOST_COLUMN_NAME)[1]) {
      throw new Refused(`${where} the name of a column can have at most ${MOST_COLUMN_NAME} characters.`);
    }
    if (cutText(value, MOST_VALUE)[1]) throw new Refused(`${where} the text in "${column}" has more than ${MOST_VALUE} characters.`);
  }
  return card;
}

// The folders of a deck, when they can be used; a deck without any has {}.
function checkPictures(pictures) {
  if (pictures == null) return {};
  if (!isDict(pictures) || Object.keys(pictures).length > MOST_FOLDERS) {
    throw new Refused(`The deck has a problem in its pictures: "pictures" must be an object with at most ${MOST_FOLDERS} parts.`);
  }
  for (const [column, part] of Object.entries(pictures)) {
    const refuse = (words) => { throw new Refused(`The deck has a problem in the pictures of "${quoted(column)}": ${words}.`); };
    const [folder, subfolder, files] = ["folder", "subfolder", "files"].map((key) => own(isDict(part) ? part : null, key));
    if (typeof folder !== "string" || cutText(folder, MOST_FOLDER_NAME)[1] || typeof subfolder !== "string" || !Array.isArray(files)) {
      refuse('it needs "folder", "subfolder" and "files"');
    }
    if (!isPictureSubfolder(subfolder)) refuse("its place in ComfyUI's input folder must be itl_cards/<deck>/<folder>");
    if (files.length > MOST_PICTURES) refuse(`it lists more than ${MOST_PICTURES} pictures`);
    for (const file of files) {
      const name = isDict(file) ? own(file, "name") : null, shown = typeof name === "string" ? quoted(name) : "";
      if (!isPictureName(name)) refuse(`"${shown}" is no picture file name`);
      if (![own(file, "size"), own(file, "modified")].every((n) => Number.isSafeInteger(n) && n >= 0)) {
        refuse(`the size and the date of "${shown}" must be whole numbers`);
      }
    }
  }
  return pictures;
}

/**
 * A deck: a deck file, a list of cards, or one card, as { ok: true, deck }. Every value of a card becomes text. The
 * deck is { name, layout, pictures, cards } plus the unknown keys of a deck file; an empty text has no cards.
 */
export function readDeck(raw) {
  return guarded(() => {
    const given = raw == null || (typeof raw === "string" && !strip(raw)) ? [] : raw;
    let data = typeof given === "string" ? loadJson(given, "The deck") : given;
    if (Array.isArray(data)) data = { cards: data };
    else if (!isDict(data)) {
      throw new Refused("This is not a deck: write one card as an object, a list of cards, or a deck file.");
    } else if (Array.isArray(own(data, "cards"))) checkVersion(data, "The deck");
    else if (own(data, "format") === DECK_FORMAT) throw new Refused('The deck needs "cards", a list of cards.');
    else if ([LAYOUT_FORMAT, SIZES_FORMAT].includes(own(data, "format"))) {
      throw new Refused(`This is not a deck: the file says "format": "${data.format}".`);
    } else data = { cards: [data] };
    checkCount(data.cards.length);
    const cards = data.cards.map((card, i) => {
      if (!isDict(card)) {
        throw new Refused(`The deck has a problem in card ${i + 1}: a card must be an object of `
          + 'columns, e.g. {"name": "Drake"}.');
      }
      return checkCard(Object.fromEntries(Object.entries(card).map(([column, value]) => [column, asText(value)])), i);
    });
    const deck = { ...data, name: asText(own(data, "name")), layout: asText(own(data, "layout")),
      pictures: checkPictures(own(data, "pictures")), cards };
    return { ok: true, deck };
  }, "The deck");
}

/** The text of a deck file. Unknown keys of the deck are kept, and `pictures` is left out while it is empty. */
export function writeDeck(deck) {
  const known = { format: DECK_FORMAT, version: FORMAT_VERSION, name: deck.name, layout: deck.layout };
  if (isSet(own(deck, "pictures"))) known.pictures = deck.pictures;
  const more = Object.entries(deck).filter(([key]) => !Object.hasOwn(known, key) && !["pictures", "cards"].includes(key));
  return JSON.stringify(Object.fromEntries([...Object.entries(known), ...more, ["cards", deck.cards]]), null, 2) + "\n";
}

/**
 * [shown, unused]: the columns the layout reads, and the others the cards have. Without a layout all are shown. The others
 * come in the order of their first use, names that are whole numbers first (an object lists such keys first). The placings
 * of pictures are in neither list: placeColumns gives them.
 */
export function allColumns(layout, cards) {
  const shown = layout ? layoutColumns(layout) : [];
  const found = new Set(cards.flatMap((card) => Object.keys(card)));
  for (const column of [...shown, ...placeNames(layout)]) found.delete(column);
  const numbers = [...found].filter((name) => WHOLE_NAME.test(name)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  const others = [...numbers, ...[...found].filter((name) => !WHOLE_NAME.test(name))];
  return layout ? [shown, others] : [others, []];
}

/** The columns of the cards that hold the placing of a picture, in the order of the picture columns of the layout. */
export const placeColumns = (layout, cards) => placeNames(layout).filter((name) => cards.some((card) => Object.hasOwn(card, name)));

/** The cards a run makes, as [[index, card], ...]; { ok: false, error } when there is none. `cardNumber` counts from 1. */
export function selectCards(cards, make, cardNumber) {
  return guarded(() => {
    if (!cards.length) throw new Refused("The deck has no cards - add one first.");
    if (make !== MAKE[1]) return cards.map((card, i) => [i, card]);
    if (!(cardNumber >= 1 && cardNumber <= cards.length)) {
      throw new Refused(`There is no card ${cardNumber}: the deck has ${cards.length} card${cards.length === 1 ? "" : "s"}.`);
    }
    return [[cardNumber - 1, cards[cardNumber - 1]]];
  });
}

// ---------- a deck as a sheet (CSV) ----------
// One cell that starts at `at`, as [its text, where it ends]; `ends` are the separators a cell can end at. Quotes count at the
// start of a cell only, as in RFC 4180; what follows the closing quote belongs to the cell.
function csvCell(text, at, ends) {
  let cell = "";
  if (text[at] === '"') {
    const start = at;
    for (;;) {
      const close = text.indexOf('"', at + 1);
      if (close < 0) {
        const line = (text.slice(0, start).match(/\r\n|\r|\n/g) ?? []).length + 1;
        throw new Refused(`The sheet has a quoted cell that does not end. It starts in line ${line}.`);
      }
      cell += text.slice(at + 1, close);
      at = close + 1;
      if (text[at] !== '"') break;
      cell += '"';
    }
  }
  let stop = at;
  while (stop < text.length && text[stop] !== "\r" && text[stop] !== "\n" && !ends.includes(text[stop])) stop++;
  return [cell + text.slice(at, stop), stop];
}

// The one of comma, semicolon and tab that the first line holds most often outside quotes.
function csvSeparator(text) {
  const counts = CSV_SEPARATORS.map(() => 0);
  for (let at = 0; ; at++) {
    at = csvCell(text, at, CSV_SEPARATORS)[1];
    const which = CSV_SEPARATORS.indexOf(text[at]);
    if (which < 0) return CSV_SEPARATORS[counts.indexOf(Math.max(...counts))];
    counts[which]++;
  }
}

function* csvRows(text, separator) {
  let at = 0, row = [], cell;
  while (at < text.length || row.length) {
    [cell, at] = csvCell(text, at, separator);
    row.push(cell);
    if (text[at] === separator) { at++; continue; }
    yield row;
    row = [];
    at += text.startsWith("\r\n", at) ? 2 : 1;
  }
}

// [[place in the row, name of the column], ...] of the first line. A cell without a name is no column.
function csvNames(header) {
  const names = header.map((cell, i) => [i, stripChars(cell, CSV_NAME_EDGE)]).filter(([, name]) => name);
  if (names.length > MOST_COLUMNS) {
    throw new Refused(`The sheet has ${names.length} columns; a card can have at most ${MOST_COLUMNS}.`);
  }
  const given = new Set(names.map(([, name]) => name)), used = new Set();
  return names.map(([i, name]) => {
    let mine = name;
    for (let count = 2; used.has(mine) || (count > 2 && given.has(mine)); count++) mine = `${name}_${count}`;
    used.add(mine);
    return [i, mine];
  });
}

// Refuses a text that no column would take. A cell with nothing but blanks is none: Excel writes empty ones.
function checkCsvRow(row, number, header, places) {
  row.forEach((cell, i) => {
    if (places.has(i) || !stripChars(cell, CSV_NAME_EDGE)) return;
    const shown = quoted(cell);
    throw new Refused(i >= header
      ? `Row ${number} of the sheet has a text beyond its last column: "${shown}". A text that holds the separator needs quotes around it.`
      : `Row ${number} of the sheet has a text in column ${i + 1}, which has no name in the first line: "${shown}". Give the column a name, or empty it.`);
  });
}

/**
 * The cards of a sheet, or { ok: false, error }: the first line holds the names of the columns, every other line is a
 * card. The separator is found in the first line. A line without any text is no card, and a short line has empty texts at
 * its end. A text that stands in no column with a name is refused. The sentence counts the rows as a spreadsheet does:
 * empty ones too, and a text of several lines is in one row.
 */
export function readCsv(raw) {
  return guarded(() => {
    const text = raw.replace(/^\ufeff+/, ""), cards = [];
    let names = null, header = 0, places, count = 0, number = 0;
    for (const row of csvRows(text, csvSeparator(text.replace(/^[\r\n]+/, "")))) {
      number++;
      if (!names) {
        if (row.length > 1 || row[0]) {
          [names, header] = [csvNames(row), row.length];
          places = new Set(names.map(([i]) => i));
        }
        continue;
      }
      checkCsvRow(row, number, header, places);
      const card = Object.fromEntries(names.map(([i, name]) => [name, row[i] ?? ""]));
      if (Object.values(card).some(Boolean) && ++count <= MOST_CARDS) cards.push(checkCard(card, count - 1));
    }
    checkCount(count);
    return cards;
  });
}

/** Whether a column can stand in a sheet: one whose name is empty there could not be read back. */
export const isSheetColumn = (column) => stripChars(column, CSV_NAME_EDGE) !== "";

/**
 * A sheet for a spreadsheet and for readCsv: "\r\n", and a byte order mark, so that Excel reads umlauts. `separator` is a
 * comma or a semicolon. A column without a name is not written.
 */
export function writeCsv(columns, cards, separator = ",") {
  // Any separator is put in quotes: which one a sheet has is found in its first line.
  const inQuotes = (text) => (/[,;\t"\r\n]|^ | $/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
  const written = columns.filter(isSheetColumn);
  const lines = [written.map(inQuotes), ...cards.map((card) => written.map((column) => inQuotes(cellText(card, column))))];
  return "\ufeff" + lines.map((line) => line.join(separator) + "\r\n").join("");
}

/** The name a report uses for a card, on one line: its name, title or id, else its number in the deck. */
export function cardLabel(card, index) {
  for (const column of ["name", "title", "id"]) {
    const text = stripChars(asText(own(card, column)).replace(/[ \t\r\n]+/g, " "), " ");
    if (text) return text;
  }
  return `card ${index + 1}`;
}

// ---------- pictures from folders ----------
// A deck remembers the pictures of its folders: deck.pictures[<column or "icons">] is { folder: <its name on the PC>,
// subfolder: <where the copies are in ComfyUI's input folder>, files: [{ name, size, modified }] }.
const isPictureEnding = (name) => PICTURE_EXTS.some((ending) => name.toLowerCase().endsWith(ending));

/**
 * Whether a value can be the name of a picture in a folder: a plain file name with the ending of a picture. ComfyUI shows no
 * file with two dots in a row in its name, so that is none.
 */
export const isPictureName = (name) => typeof name === "string" && name !== "" && !cutText(name, MOST_PICTURE_NAME)[1]
  && isPictureEnding(name) && !name.startsWith(".") && !name.includes("..") && !/[\/\\\x00-\x1f]/.test(name);

/** Whether a value is a place where a deck keeps the copies of a folder: `itl_cards/<deck>/<folder>`, and nothing else. */
export const isPictureSubfolder = (text) => typeof text === "string" && SUBFOLDER.test(text);

/** A file name without the ending of a picture. Another ending is a part of the name. */
export function stem(name) {
  const ending = PICTURE_EXTS.find((e) => name.toLowerCase().endsWith(e)) ?? "";
  return name.slice(0, name.length - ending.length);
}

// By code point, as Python compares texts. "<" goes by UTF-16 units, which puts an emoji before U+FFFF.
export function compareText(a, b) {
  for (let i = 0; ;) {
    const x = a.codePointAt(i), y = b.codePointAt(i);
    if (x !== y) return (x ?? -1) - (y ?? -1);
    if (x === undefined) return 0;
    i += x > 0xffff ? 2 : 1;
  }
}

// A piece of a name: [the code point it is compared by, the digits of a run without leading zeros].
const pieceKey = (piece) => (/^[0-9]/.test(piece) ? [0x30, piece.replace(/^0+/, "")] : [piece.codePointAt(0), ""]);

/**
 * The order of names with `a.png` before `a1.png` and `2.png` before `10.png`, in any case (natural_key in Python). Names are
 * compared piece by piece, a run of digits or one other character: two runs by their value, everything else by code point,
 * where a run counts as the digit 0. Equal names go in the end by the names as they are.
 */
export function naturalCompare(a, b) {
  const [left, right] = [a, b].map((name) => name.toLowerCase().match(PIECE) ?? []);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const [x, digits] = pieceKey(left[i]), [y, others] = pieceKey(right[i]);
    const order = x - y || digits.length - others.length || compareText(digits, others);
    if (order) return order;
  }
  return left.length - right.length || compareText(a, b);
}

/** The names of the pictures directly in a picked folder, in natural order. The paths start with that folder's name. */
export function folderPictures(paths) {
  return paths.map((path) => path.split("/")).filter((parts) => parts.length === 2).map(([, name]) => name)
    .filter((name) => isPictureEnding(name) && !name.startsWith(".")).sort(naturalCompare);
}

/**
 * What reading a folder again brings: the files that are `new`, `changed` (another size or date) and `unchanged`. `files`
 * is the list to keep, the found ones in natural order and then the known ones that are gone from the folder: nothing is
 * dropped. `text` says the three numbers.
 */
export function reread(known, found) {
  const before = new Map(known.map((file) => [file.name, file])), out = { new: [], changed: [], unchanged: [] };
  for (const file of found) {
    const old = before.get(file.name);
    before.delete(file.name);
    out[!old ? "new" : old.size === file.size && old.modified === file.modified ? "unchanged" : "changed"].push(file);
  }
  const files = [...[...found].sort((a, b) => naturalCompare(a.name, b.name)), ...before.values()];
  return { ...out, files, text: textOfRead(out) };
}

const textOfRead = (read) => ["new", "changed", "unchanged"].map((part) => `${read[part].length} ${part}`).join(", ");

// The next three are for the page only: what the list of a folder becomes while its pictures are copied.
/** What `reread` gave, after a look at the copies: unchanged files whose copy is missing (names) count as changed. */
export function withMissing(read, missing) {
  const names = new Set(missing), isMissing = (file) => names.has(file.name);
  const now = { ...read, changed: [...read.changed, ...read.unchanged.filter(isMissing)], unchanged: read.unchanged.filter((file) => !isMissing(file)) };
  return { ...now, text: textOfRead(now) };
}

/**
 * The list when the new and changed files of a read have been copied: { files, text }. `files` is the list as it is now, so
 * what came into it meanwhile stays; `entries` are the files that were copied, `failed` has the names of the others. A
 * changed file that failed keeps the entry it had, a new one is not listed, and `text` counts neither.
 */
export function afterUploads(files, read, entries, failed) {
  const listed = new Map(files.map((file) => [file.name, file])), names = new Set(failed.map((file) => file.name));
  const isCopied = (file) => !names.has(file.name);
  const kept = [...read.unchanged.map((file) => listed.get(file.name) ?? file), ...files.filter((file) => !isCopied(file))];
  return { files: reread(files, [...kept, ...entries]).files,
    text: textOfRead({ new: read.new.filter(isCopied), changed: read.changed.filter(isCopied), unchanged: read.unchanged }) };
}

/**
 * A list with single pictures added: one whose name is in it takes that place, a new one goes to the end, and nothing else
 * moves. Case does not count, because on Windows `a.png` and `A.png` are one file; the new name is the one that is kept.
 */
export function addSingles(files, entries) {
  const out = [...files], names = new Map(files.map(({ name }, at) => [name, at])), places = new Map();
  files.forEach(({ name }, at) => { if (!places.has(name.toLowerCase())) places.set(name.toLowerCase(), at); });
  for (const entry of entries) {
    const key = entry.name.toLowerCase(), at = names.get(entry.name) ?? places.get(key) ?? out.length;       // the very same name first
    out[at] = entry;
    if (!places.has(key)) places.set(key, at);
  }
  return out;
}

/** The name of a picture as it is looked for: case and blanks around it do not count. */
const plainName = (text) => stripChars(text, CSV_NAME_EDGE).toLowerCase();

// A list of files -> its files by plain name, the first of each. Every cell and every drawing asks; a changed list is a new one.
const indexes = new WeakMap();
function indexOf(files) {
  if (!indexes.has(files)) {
    const index = new Map();
    for (const file of files) {
      const name = plainName(stem(file.name));
      if (!index.has(name)) index.set(name, file);
    }
    indexes.set(files, index);
  }
  return indexes.get(files);
}

/**
 * The file a card's value names, or null: case, blanks around it and the ending do not count, the first one wins. The list
 * is remembered, so change it by making a new one.
 */
export function findPicture(files, value) {
  const text = asText(value), index = indexOf(files);
  for (const wanted of [plainName(text), plainName(stem(text))]) {              // "a.png" is first the file "a.png.jpg", then "a.jpg"
    if (wanted && index.has(wanted)) return index.get(wanted);
  }
  return null;
}

/**
 * A text in lower case with hyphens between its words: the letters, digits and marks of any script, and no others. The accents
 * of Latin, Greek and Cyrillic letters go, and so do the marks that only say how a sign looks (the ones in an emoji such as a
 * heart, or around a keycap digit): they cannot be seen, and a name would not be found for them. The marks of other scripts
 * stay: without them two Japanese names can become one, and a Hindi word loses its vowels.
 */
export const slug = (text) => asText(text).normalize("NFKD").replace(/[\u0300-\u036f\u20d0-\u20ff\ufe00-\ufe0f\u{e0100}-\u{e01ef}]+/gu, "")
  .toLowerCase().replaceAll("\u00df", "ss")
  .normalize("NFC").replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-|-$/g, "");

/**
 * What a file can be named after, as slugs: [the card's id, [its name, its title]]. A card with neither name nor title has
 * `nameColumn` in their place. What is empty or there already is left out.
 */
function matchKeys(card, nameColumn) {
  const [idKey, ...given] = ["id", "name", "title"].map((key) => slug(own(card, key)));
  const names = !given.some(Boolean) && nameColumn ? [slug(own(card, nameColumn))] : given;
  return [idKey, [...new Set(names)].filter((key) => key && key !== idKey)];
}

/** A slug of nothing but digits without its leading zeros, or null: "1" and "001" are the same number. */
const numberIn = (text) => (/^[0-9]+$/.test(text) ? text.replace(/^0+(?=[0-9])/, "") : null);

const hasLength = (text, least) => cutText(text, least - 1)[1];                 // counted as cutText counts, by code point

/**
 * The files of a folder by the parts of their names (a slug cut at "-"), so that no card looks at every file. A file is its
 * place in the list. `owned` are the keys of all cards: a file with exactly such a name belongs to that card, and no other gets
 * it for less than an equal name.
 */
class FileNames {
  first = new Map(); numbers = new Map(); byPart = new Map(); byName = new Map();
  holding = new Map(); heldBy = new Map(); best = new Map();                   // what has been looked up

  constructor(files, owned) {
    this.names = files.map((file) => slug(stem(file.name)));
    this.parts = this.names.map((name) => name.split("-"));
    const add = (map, key, i) => { if (map.has(key)) map.get(key).push(i); else map.set(key, [i]); };
    this.names.forEach((name, i) => {
      if (!name) return;
      const number = numberIn(name);
      if (!this.first.has(name)) this.first.set(name, i);
      if (number !== null && !this.numbers.has(number)) this.numbers.set(number, i);
      if (owned.has(name)) return;
      for (const part of new Set(this.parts[i])) add(this.byPart, part, i);
      if (hasLength(name, 4)) add(this.byName, name, i);
    });
    this.counts = new Set([...this.byName.values()].flat().map((i) => this.parts[i].length));         // of the parts of a name
  }

  /** Map(file => the places of the parts of its name that the key covers) for the files whose name holds the key as whole parts. */
  whichHold(key) {
    if (!this.holding.has(key)) {
      const found = new Map(), parts = key.split("-"), lists = hasLength(key, 2) ? parts.map((part) => this.byPart.get(part) ?? []) : [[]];
      for (const i of lists.reduce((a, b) => (b.length < a.length ? b : a))) {
        const at = `-${this.names[i]}-`.indexOf(`-${key}-`);
        const start = this.names[i].slice(0, Math.max(at, 0)).split("-").length - 1;
        if (at >= 0) found.set(i, parts.map((_, k) => start + k));
      }
      this.holding.set(key, found);
    }
    return this.holding.get(key);
  }

  /** The files whose name the key holds as whole parts, when both have 4 or more characters. */
  whichAreHeld(key) {
    if (!this.heldBy.has(key)) {
      const parts = hasLength(key, 4) ? key.split("-") : [], found = new Set();
      for (const count of this.counts) {
        for (let at = 0; at + count <= parts.length; at++) {
          for (const i of this.byName.get(parts.slice(at, at + count).join("-")) ?? []) found.add(i);
        }
      }
      this.heldBy.set(key, found);
    }
    return this.heldBy.get(key);
  }

  /** The files that fit a card best, the best one first. Of these a card gets the first that no other card has. */
  choices(idKey, nameKeys) {
    const named = nameKeys.map((key) => this.first.get(key)).filter((i) => i !== undefined).sort((a, b) => a - b)[0];
    const equal = this.first.get(idKey) ?? named ?? this.numbers.get(numberIn(idKey));
    if (equal !== undefined) return [equal];
    const hits = [idKey, ...nameKeys].map((key) => (this.whichHold(key).size ? key : "")), asked = hits.join(" ");
    if (hits.some(Boolean)) {           // many cards of one name ask for the same
      if (!this.best.has(asked)) this.best.set(asked, this.bestHolding(hits));
      return this.best.get(asked);
    }
    return [...new Set(nameKeys.flatMap((key) => [...this.whichAreHeld(key)]))]
      .sort((a, b) => this.parts[b].length - this.parts[a].length || a - b);
  }

  /** Of the files that hold a key: the ones that hold the most of them, better a name than the id (the first of `hits`). */
  bestHolding(hits) {
    const [byId, ...byName] = hits.map((key) => (key ? this.whichHold(key) : new Map())), held = [byId, ...byName].filter((files) => files.size);
    const fewest = held.reduce((a, b) => (b.size < a.size ? b : a)), inAll = [...fewest.keys()].filter((i) => held.every((files) => files.has(i)));
    const found = inAll.length ? inAll : [...new Set(held.flatMap((files) => [...files.keys()]))];
    const rank = (i) => 2 * held.filter((files) => files.has(i)).length + (byName.some((files) => files.has(i)) ? 1 : 0);
    const others = (i) => this.parts[i].length - new Set(held.flatMap((files) => files.get(i) ?? [])).size;
    const ranks = new Map(found.map((i) => [i, rank(i)])), most = found.reduce((best, i) => Math.max(best, ranks.get(i)), 0);
    return found.filter((i) => ranks.get(i) === most).map((i) => [others(i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
  }
}

/**
 * Give every card without a picture in `column` the file that is named like its id, its name or its title: [cards,
 * { matched, open, text }], with copies of the cards that got one. A file whose name equals one of these keys comes first, the
 * id before the others, and "001" is the number "1". Then comes a file whose name holds keys as whole words: the more of them
 * the better, better a name than the id alone, better a picture that no card has yet, better with fewer other words. Then one
 * whose name is held by the card's name or title. Of several equally good files the first one wins. A file that is named
 * exactly like another card is left to that card.
 */
export function matchByName(cards, column, files, nameColumn) {
  const keys = cards.map((card) => matchKeys(card, nameColumn)), names = new FileNames(files, new Set(keys.flat(2)));
  const used = new Set(cards.map((card) => slug(own(card, column))));
  let matched = 0, open = 0;
  const out = cards.map((card, at) => {
    if (stripChars(cellText(card, column), CSV_NAME_EDGE)) return card;
    const hasRoom = Object.hasOwn(card, column) || Object.keys(card).length < MOST_COLUMNS, choices = hasRoom ? names.choices(...keys[at]) : [];
    if (!choices.length) { open++; return card; }
    const i = choices.find((c) => !used.has(names.names[c])) ?? choices[0], filled = { ...card };
    used.add(names.names[i]);
    matched++;
    setCell(filled, column, stem(files[i].name));
    return filled;
  });
  return [out, { matched, open, text: `${matched} card${matched === 1 ? "" : "s"} got a picture by name, ${open} still without` }];
}

/** The folders a deck needs: the picture columns of the layout, then "icons" when a cost or a text can show some. */
export function pictureSources(layout, cards) {
  if (!layout) return [];
  const isIcon = ([, name]) => !NO_ICON.test(stripChars(name, NAME_EDGE));
  const hasIcon = (text) => text.includes("{") && [...text.matchAll(BRACES)].some(isIcon);
  const sources = pictureFields(layout).map((field) => field.takes);
  if (layout.fields.some((field) => own(field, "kind") === "icons")
      || cards.some((card) => Object.values(card).some((value) => hasIcon(asText(value))))) sources.push("icons");
  return [...new Set(sources)];
}

// The picture fields that take one column. A pattern puts a name together, and there is no folder for that.
const pictureFields = (layout) => (layout?.fields ?? []).filter((field) => own(field, "kind") === "picture"
  && own(field, "takes") && !field.takes.includes("["));

// ---------- the check of a deck ----------
/**
 * Eight hex digits that change when a card changes: FNV-1a over its columns in the order of their names, of each name and each
 * value first the length, then the UTF-16 units. The report of a run has the stamp of each card it made (card_stamp in Python).
 */
export function cardStamp(card) {
  let h = 0x811c9dc5;
  const step = (byte) => { h = Math.imul(h ^ byte, 0x01000193) >>> 0; };
  const add = (unit) => { step(unit & 0xff); step(unit >> 8 & 0xff); step(unit >> 16); };
  for (const key of Object.keys(card).sort()) {
    for (const text of [key, cellText(card, key)]) {
      add(text.length);
      for (let i = 0; i < text.length; i++) add(text.charCodeAt(i));
    }
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * The stamp of the picture lists of a deck, `deck.pictures`: it changes with each file a card could show. It is the stamp of a card
 * that has, in the column of each list, the place of the copies and a line for every file (pictures_stamp in Python).
 */
export function picturesStamp(pictures) {
  const card = {};
  for (const [column, { subfolder, files }] of Object.entries(pictures)) {
    setCell(card, column, [subfolder, ...files.map(({ name, size, modified }) => `${name} ${size} ${modified}`)].join("\n"));
  }
  return cardStamp(card);
}

/**
 * The lines of the report list after a run, [{ index, label, file, stamp, warnings }] in the order of the deck. `before` is what the list
 * showed until now, { folder, cards }, or null. A run of all cards replaces them. One of fewer cards tells the stamp and the file name of
 * every card of the deck, and a line of before stays for the card that is still the same and still has this file in this folder.
 */
export function linesAfter(before, { folder, cards, stamps, files }) {
  if (!stamps) return cards;
  const made = new Map(cards.map((line) => [line.index, line]));
  const old = new Map((before?.folder === folder ? before.cards : []).map((line) => [line.file, line]));
  return stamps.flatMap((stamp, index) => {
    const kept = old.get(files[index]), line = made.get(index) ?? (kept?.stamp === stamp ? kept : null);
    return line ? [{ ...line, index }] : [];
  });
}

export const WIRED_COLUMNS = ["art", "frame"];          // the columns that a wire into the ITL Card Composer can fill

/** The columns that every Composer behind a deck gets through a wire; `ofEach` has the wired inputs of each. Without a Composer, none. */
export const wiredByAll = (ofEach) => WIRED_COLUMNS.filter((name) => ofEach.length > 0 && ofEach.every((wired) => wired.includes(name)));

/** The key of what a run said of a card. It counts only for the same layout, lists of pictures, wires into the Composer and card. */
export const runKey = (layout, pictures, wired, card) =>
  `${layout} ${pictures} ${WIRED_COLUMNS.filter((name) => Array.isArray(wired) && wired.includes(name)).join("+")} ${card}`;

// The check is made of the warnings of the drawing (drawCard, or the report of a run), and is for the page alone. By the name of
// its count: the kind of a warning and the word a card carries for it, in the order the words stand in. A warning of another
// kind says its own message.
const REASONS = { pictures: ["picture", "no picture"], icons: ["icon", "icon missing"], text: ["text", "text too long"] };
const MOST_REASON = 80;                 // characters of such a message

/** Why a card needs a look: the words for its warnings, [{ kind, message }], each once; [] for a card that is ready. */
export function cardReasons(warnings) {
  const known = Object.values(REASONS), others = warnings.filter((w) => !known.some(([kind]) => kind === w.kind));
  return [...new Set([...known.filter(([kind]) => warnings.some((w) => w.kind === kind)).map(([, word]) => word),
    ...others.map((w) => cutText(w.message, MOST_REASON)[0])])];
}

/** Whether the reasons of a card count for "pictures", "icons" or "text", or for "other": one that is none of the three words. */
export const hasReason = (reasons, count) => (Object.hasOwn(REASONS, count) ? reasons.includes(REASONS[count][1])
  : reasons.some((reason) => !Object.values(REASONS).some(([, word]) => word === reason)));

/** How many cards are ready, and how many have each reason: a card with two reasons counts for both. */
export function checkCounts(reasonsOfCards) {
  const having = (count) => reasonsOfCards.filter((reasons) => hasReason(reasons, count)).length;
  return { cards: reasonsOfCards.length, ready: reasonsOfCards.filter((reasons) => !reasons.length).length,
    pictures: having("pictures"), icons: having("icons"), text: having("text"), other: having("other") };
}

/** The sentence under the list of the cards: what is ready, and how long a run of all cards takes. */
export function checkStatus({ cards, ready }, secondsPerCard = 2) {
  if (!cards) return "No cards yet.";
  const open = cards - ready, seconds = Math.max(1, halfUp(cards * secondsPerCard)), minutes = halfUp(seconds / 60);
  const time = seconds < 60 ? `${seconds} s` : `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `${cards} card${cards === 1 ? "" : "s"}, ${ready} ready${open ? `, ${open} need${open === 1 ? "s" : ""} a look` : ""}. `
    + `One run makes ${cards === 1 ? "it" : "them all"}, about ${time}.`;
}

// ---------- the print sheet ----------
// Where the cards and the cut marks lie on a page. All lengths are in mm, from the top left corner of the page.
// A length as Python's ":g" writes it, and a count with a comma behind the thousands.
const inMm = (value) => String(Number(value.toPrecision(6)));
const inThousands = (count) => String(count).replace(/\B(?=(?:[0-9]{3})+$)/g, ",");

/** [width, height] of a paper of PAPERS; of any other name the two numbers, which are the custom ones. */
export const paperSize = (paper, width, height) => own(PAPERS, paper) ?? [printNumber("paper_width_mm", width), printNumber("paper_height_mm", height)];

/** A length of the print sheet, held to its range; the standard one when it is no number. */
export function printNumber(name, value) {
  const [standard, low, high] = PRINT_NUMBERS[name];
  return heldIn(isNumber(value) ? value : standard, low, high);
}

/** [gap, note]: the gap between the cards, and a note when it had to be raised: cards with bleed need twice the bleed. */
export const gridNote = (layout, hasBleed, gap) => guarded(() => {
  const needed = hasBleed ? 2 * layout.size.bleed_mm : 0, most = PRINT_NUMBERS.gap_mm[2];
  if (needed > most) throw new Refused(`The bleed of this layout is ${inMm(needed / 2)} mm; a print sheet can take at most ${inMm(most / 2)} mm.`);
  return gap >= needed ? [gap, ""] : [needed, `The gap is ${inMm(needed)} mm: cards with bleed need twice the bleed between them.`];
});

/**
 * As many cards as fit inside the margins, in the middle of the page. The page is turned when it then holds more. Gives
 * { cols, rows, landscape, paper, places, xs, ys }: `places` are the top left corners of the cards, row by row; `xs` are the left and
 * right edges of every column, `ys` the top and bottom ones of every row; `paper` is the page as it is used, `landscape` says that it was turned.
 */
export const printGrid = (paperW, paperH, cardW, cardH, gapMm, marginMm) => guarded(() => {
  const gap = printNumber("gap_mm", gapMm), margin = printNumber("margin_mm", marginMm);
  const count = (w, h) => {     // the hair: three cards of 70 mm fill 210 mm, whatever the last digit of a float says
    const fit = (room, size) => Math.max(0, Math.floor(Math.min(MOST_ON_SHEETS + 1, (room - 2 * margin + gap) / (size + gap) + 1e-9)));
    return [fit(w, cardW), fit(h, cardH)];
  };
  const given = count(paperW, paperH), turned = count(paperH, paperW), landscape = turned[0] * turned[1] > given[0] * given[1];
  const [cols, rows] = landscape ? turned : given, paper = landscape ? [paperH, paperW] : [paperW, paperH];
  const what = `A card of ${inMm(cardW)} x ${inMm(cardH)} mm`, page = `page of ${paper.map(inMm).join(" x ")} mm`;
  if (cols * rows === 0) throw new Refused(`${what} does not fit the ${page} with a margin of ${inMm(margin)} mm.`);
  if (cols * rows > MOST_ON_SHEETS) {
    throw new Refused(`${what} is too small for a ${page}: it would hold more than ${inThousands(MOST_ON_SHEETS)} of them.`);
  }
  const left = (paper[0] - cols * cardW - (cols - 1) * gap) / 2, top = (paper[1] - rows * cardH - (rows - 1) * gap) / 2;
  const columns = Array.from({ length: cols }, (_, c) => left + c * (cardW + gap)), lines = Array.from({ length: rows }, (_, r) => top + r * (cardH + gap));
  return { cols, rows, landscape, paper, places: lines.flatMap((y) => columns.map((x) => [x, y])),
    xs: columns.flatMap((x) => [x, x + cardW]), ys: lines.flatMap((y) => [y, y + cardH]) };
});

// For the marks at the page edge [from, to] above, below, left and right: where the printer prints and no card lies.
function edgeRooms({ xs, ys, paper: [paperW, paperH] }, marginMm, bleed) {
  const margin = printNumber("margin_mm", marginMm), away = MARK_AWAY + bleed;
  return [[margin, ys[0] - away], [ys.at(-1) + away, paperH - margin], [margin, xs[0] - away], [xs.at(-1) + away, paperW - margin]];
}

/**
 * The cut marks of a page as rectangles [x, y, width, height]. The cards are drawn over them. A mark at the page edge stands 0.5 mm
 * from the cards, outside their `bleed`, and ends where the printer cannot print any more; a rest shorter than 0.5 mm is dropped.
 */
export function cutMarks(grid, cardW, cardH, kind, lengthMm, widthMm, margin, bleed = 0) {
  const length = printNumber("mark_length_mm", lengthMm), width = printNumber("mark_width_mm", widthMm);
  const { xs, ys, paper: [paperW, paperH] } = grid;
  if (kind === MARK_KINDS[0]) {
    const [above, below, left, right] = edgeRooms(grid, margin, bleed);
    const near = ([from, to]) => [Math.max(from, to - length), to], far = ([from, to]) => [from, Math.min(to, from + length)];     // the part next to the cards
    const parts = (...rooms) => rooms.filter(([from, to]) => to - from >= LEAST_MARK - 1e-9).map(([from, to]) => [from, to - from]);
    const besideColumns = parts(near(above), far(below)), besideRows = parts(near(left), far(right));
    return [...xs.flatMap((x) => besideColumns.map(([from, size]) => [x - width / 2, from, width, size])),
      ...ys.flatMap((y) => besideRows.map(([from, size]) => [from, y - width / 2, size, width]))];
  }
  if (kind === MARK_KINDS[1]) {
    return xs.flatMap((x) => ys.flatMap((y) => {
      const from = Math.max(0, x - length), to = Math.min(paperW, x + length), top = Math.max(0, y - length), bottom = Math.min(paperH, y + length);
      return [[from, y - width / 2, to - from, width], [x - width / 2, top, width, bottom - top]];
    }));
  }
  if (kind === MARK_KINDS[2]) return [...xs.map((x) => [x - width / 2, 0, width, paperH]), ...ys.map((y) => [0, y - width / 2, paperW, width])];
  return [];
}

/** Whether a mark at the page edge has less room than its length, on any side. */
export function shortMarks(grid, lengthMm, margin, bleed = 0) {
  const length = printNumber("mark_length_mm", lengthMm);
  return edgeRooms(grid, margin, bleed).some(([from, to]) => to - from < length - 1e-9);
}

/** What a person should know about the cut marks of a page, or "". */
export function marksNote(grid, kind, lengthMm, margin, bleed = 0) {
  const length = printNumber("mark_length_mm", lengthMm);
  // Shorter than asked is the usual case and can be seen (poker cards on A4 leave 1.25 mm at the sides): a word only when a mark is
  // shorter than a millimetre, or left out.
  const least = Math.min(length, SAID_MARK);
  if (kind === MARK_KINDS[0] && edgeRooms(grid, margin, bleed).some(([from, to]) => to - from < least - 1e-9)) {
    return `Cut marks at the page edge are shorter than ${inMm(least)} mm or left out: there is no more room between the cards and `
      + "the edge the printer can print. A smaller gap gives them room.";
  }
  if (kind === MARK_KINDS[1] && bleed >= length) return `The bleed of the cards covers the crosses: only a mark length above ${inMm(bleed)} mm shows.`;
  return "";
}

/**
 * [order, notes]: the place of each card in the deck, as often as its column `copies` says, and what is wrong there. Empty or missing is
 * once, 0 is none, at most 999. Anything else is once, with a note.
 */
export const expandCopies = (cards, column = "copies") => guarded(() => {
  const notes = [];
  let odd = 0, sum = 0;
  const counts = cards.map((card, i) => {
    const text = stripChars(cellText(card, column), NAME_EDGE), isCount = COPIES.test(text), count = isCount ? Number(text) : 1;
    if (text && !isCount && ++odd <= MOST_COPY_NOTES) notes.push(`card ${i + 1}: "${quoted(text)}" is no number of copies, it is printed once`);
    sum += count;
    return count;
  });
  if (odd > MOST_COPY_NOTES) notes.push(`${odd - MOST_COPY_NOTES} more cards have no number of copies there, they are printed once`);
  if (sum > MOST_ON_SHEETS) {
    throw new Refused(`${inThousands(sum)} cards on the sheets are more than the ${inThousands(MOST_ON_SHEETS)} one run can lay out. `
      + "Print fewer copies, or fewer cards at a time.");
  }
  return [counts.flatMap((count, i) => Array(count).fill(i)), notes];
});

/**
 * [order, notes]: which picture of a batch of `count` goes where on the sheets, as places in the batch. `cards` are those of the deck, or
 * null without one. Copies count only when the batch has a picture for every card of it.
 */
export const sheetOrder = (count, cards) => guarded(() => {
  const once = Array.from({ length: count }, (_, i) => i);
  if (cards === null) return [once, []];
  const inDeck = cards.length;
  if (count === inDeck) {
    const copies = expandCopies(cards);
    if (copies.ok === false) throw new Refused(copies.error);
    if (!copies[0].length) throw new Refused("There is nothing to print: the column copies of every card says 0.");
    return copies;
  }
  return [once, [count < inDeck ? `The sheet holds ${count} of ${inDeck} cards.`
    : `There are ${count} pictures in cards, but the deck has ${inDeck} card${inDeck === 1 ? "" : "s"}: each picture is printed once.`]];
});

/** The places of the first `count` backs of a page: in the rows of their cards, with the columns counted from the right. */
export const mirrorPlaces = ({ cols, places }, count) => Array.from({ length: count }, (_, i) => places[i - i % cols + cols - 1 - i % cols]);

/** How many pages of fronts a list of cards takes. */
export const pageCount = (cards, perPage) => (perPage ? Math.ceil(cards.length / perPage) : 0);

// ---------- a picture in its box ----------
// A placing is three numbers in percent, [across, down, zoom]. Across and down are those of `background-position` in CSS: 0
// puts the left (top) edge of the picture on the one of the box, 100 the right (bottom) edge. At zoom 100 the picture just
// covers the box. A card keeps it as the text "50 35 115" in the column of its picture with "_place" at the end, a layout in
// "place" of a field.
const heldIn = (value, low, high) => Math.min(high, Math.max(low, value));

/** The placing a text holds, as [across, down, zoom] and brought into range, or null. A zoom left out is 100. */
export function parsePlace(text) {
  const m = typeof text === "string" ? PLACE.exec(text) : null;
  if (!m) return null;
  const [across, down, zoom] = m.slice(1).map((number) => Number(number ?? 100));
  return [heldIn(across, 0, 100), heldIn(down, 0, 100), heldIn(zoom, 100, MOST_ZOOM)];
}

/** The text of a placing, in whole percent: "50 35 115". */
export const writePlace = (place) => place.map(halfUp).join(" ");

// The place columns of the picture columns of a layout, in their order, also when no card has them.
function placeNames(layout) {
  const read = layout ? layoutColumns(layout) : [];
  return [...new Set(pictureFields(layout).map((field) => field.takes + PLACE_END))].filter((name) => !read.includes(name));
}

/**
 * The column with a card's own placing of the picture of a field, or null. There is none when the field does not take one column,
 * and when the layout reads a column of that name itself: what a card has there is a text or a picture of the card, and no
 * placing may be written over it.
 */
export function placeColumn(field, layout = null) {
  const takes = own(field, "takes") || "", name = takes + PLACE_END;
  return !takes || takes.includes("[") || (layout && layoutColumns(layout).includes(name)) ? null : name;
}

// What a card has in a place column, as text.
const placeText = (card, column) => (column === null ? "" : cellText(card, column));

/** The placing of a field's picture on a card: the card's own, else the field's, else DEFAULT_PLACE. */
export const placeOf = (field, card, layout = null) => parsePlace(placeText(card, placeColumn(field, layout)))
  ?? parsePlace(own(field, "place")) ?? DEFAULT_PLACE;

/** The sentence for a placing of a card that is there and cannot be read, or "". */
export function placeProblem(field, card, layout = null) {
  const column = placeColumn(field, layout), text = placeText(card, column);
  return /[^ \t\r\n\u00a0]/.test(text) && !parsePlace(text)          // more than blanks
    ? `the placing in "${quoted(column)}" cannot be read; the layout's placing is used` : "";
}

/** The part of a picture that its box shows, as [left, top, right, bottom] in pixels of the picture. */
export function coverBox(picW, picH, boxW, boxH, [across, down, zoom]) {
  const scale = Math.max(boxW / picW, boxH / picH) * (zoom / 100);
  const width = Math.min(boxW / scale, picW), height = Math.min(boxH / scale, picH);
  const left = (picW - width) * (across / 100), top = (picH - height) * (down / 100);
  return [left, top, Math.min(left + width, picW), Math.min(top + height, picH)];
}

// How far a picture hangs over its box on both sides together: [across, down], in the units of the box.
function overhang(zoom, picW, picH, boxW, boxH) {
  const scale = Math.max(boxW / picW, boxH / picH) * (zoom / 100);
  return [picW * scale - boxW, picH * scale - boxH];
}

/**
 * The placing after the picture was dragged by `dx` and `dy`, in the units of the box. It never leaves a part of the box
 * empty, and a side on which the picture does not hang over the box stays as it is.
 */
export function dragPlace([across, down, zoom], dx, dy, picW, picH, boxW, boxH) {
  const [overX, overY] = overhang(zoom, picW, picH, boxW, boxH);
  return [overX < 1 ? across : heldIn(across - dx / overX * 100, 0, 100), overY < 1 ? down : heldIn(down - dy / overY * 100, 0, 100), zoom];
}

// ---------- text ----------
// measure(kind, text, px) gives a width in pixels; its kinds are "text", "bold", "italic" and "both".

// The outer parts of a paragraph: [[kind, text], ...] with the kinds text, bold, italic, both, icon.
function markedParts(paragraph) {
  const parts = [];
  let at = 0;
  // Marks inside marked words add theirs: both.
  const inside = (text, outer, pattern) => {
    let from = 0;
    for (const k of text.matchAll(pattern)) {
      if (k.index > from) parts.push([outer, text.slice(from, k.index)]);
      parts.push(["both", k[1] ?? k[2]]);
      from = k.index + k[0].length;
    }
    if (from < text.length) parts.push([outer, text.slice(from)]);
  };
  for (const m of paragraph.matchAll(MARK)) {               // groups: three stars, italic, bold, icon
    if (m.index > at) parts.push(["text", paragraph.slice(at, m.index)]);
    if (m[1] !== undefined) parts.push(["both", m[1].replace(ITALIC_IN, (_, inner) => inner)]);
    else if (m[3] !== undefined) inside(m[3], "bold", ITALIC_IN);
    else if (m[2] !== undefined) inside(m[2], "italic", BOLD_IN);
    else parts.push(["icon", stripChars(m[4], NAME_EDGE)]);
    at = m.index + m[0].length;
  }
  if (at < paragraph.length) parts.push(["text", paragraph.slice(at)]);
  return parts;
}

/**
 * `Deal **2** damage {ember}` -> [["text", "Deal "], ["bold", "2"], ["text", " damage "], ["icon", "ember"]].
 * What is bold and italic has the kind "both": `***two***`, and marks inside marked words, `**Pay *one* now**`.
 * An icon inside marked words is an icon too. Empty braces and a brace without its partner stay text.
 */
export function parseRuns(paragraph) {
  const runs = [];
  for (const [kind, text] of markedParts(paragraph)) {
    if (kind === "text" || kind === "icon") { runs.push([kind, text]); continue; }
    let at = 0;
    for (const m of text.matchAll(ICON)) {
      if (m.index > at) runs.push([kind, text.slice(at, m.index)]);
      runs.push(["icon", stripChars(m[1], NAME_EDGE)]);
      at = m.index + m[0].length;
    }
    if (at < text.length) runs.push([kind, text.slice(at)]);
  }
  return runs;
}

/** [{ runs, flavour }, ...]: one per line that is not empty. One that is italic as a whole, with or without bold words, is flavour text. */
export function splitParagraphs(text) {
  return (text || "").split(/\r\n|\r|\n/).map((line) => stripChars(line, BLANK)).filter(Boolean)
    .map((line) => ({ runs: parseRuns(line), flavour: markedParts(line).every(([kind]) => kind === "italic" || kind === "both") }));
}

/** [px, shrunk a lot]: the size at which one line fits `width`, at most `startPx`. */
export function fitLine(text, width, startPx, measure) {
  let px = startPx;
  if (px > SMALLEST_LINE_PX) {
    const first = measure("text", text, px);
    if (first > width) {
      if (width <= 0) px = SMALLEST_LINE_PX;
      else {
        // Widths grow with the size: go to a quarter above the size that would fit. Not below 64 px, where Python's
        // letters are whole pixels wide and the width no longer follows the size.
        const skip = Math.min(Math.floor((px - px * width / first * 1.25) / 0.5), Math.floor((px - JUMP_TO_PX) / 0.5));
        if (skip > 0) px = Math.max(SMALLEST_LINE_PX, px - skip * 0.5);
      }
    }
  }
  while (px > SMALLEST_LINE_PX && measure("text", text, px) > width) px = Math.max(SMALLEST_LINE_PX, px - 0.5);
  return [px, px < startPx * 0.5];
}

const isSpace = ([kind, text]) => kind !== "icon" && stripChars(text, BLANK) === "";
const endsWithSpace = ([kind, text]) => kind !== "icon" && /[ \t]$/.test(text);

// Runs cut into what a line can be broken between: words with their trailing space, spaces, icons.
function unitsOf(runs) {
  return runs.flatMap(([kind, text]) => (kind === "icon" ? [[kind, text]] : text.match(WORD).map((word) => [kind, word])));
}

/** The width of one unit of a line; with `ink` without its trailing space. */
export function unitWidth([kind, text], px, measure, ink = false) {
  if (kind === "icon") return ICON_ADVANCE * px;
  const shown = ink ? stripEnd(text, BLANK) : text;
  return shown ? measure(kind, shown, px) : 0;
}

// `start` plus the widths of units, added one by one as Python does; with `ink` without the space at the end.
function addWidths(start, units, px, measure, ink = false) {
  let width = start;
  units.forEach((unit, i) => { width += unitWidth(unit, px, measure, ink && i === units.length - 1); });
  return width;
}

/** The width of a line of units, without the space at its end. */
export const lineWidth = (units, px, measure) => addWidths(0, units, px, measure, true);

// Where the words of a line start. Units without a space between them (`**Swift**.`) are one word.
function wordStarts(units) {
  return units.flatMap((unit, i) => (!isSpace(unit) && (i === 0 || endsWithSpace(units[i - 1])) ? [i] : []));
}

/** Runs cut into what stays together in a line: units up to and with the first one that ends with a space. */
export function wordGroups(runs) {
  const groups = [];
  let group = [];
  for (const unit of unitsOf(runs)) {
    group.push(unit);
    if (endsWithSpace(unit)) { groups.push(group); group = []; }
  }
  if (group.length) groups.push(group);
  return groups;
}

// { lines, torn }: `torn` says that a group of several units was too wide and had to be broken.
function breakParagraph(runs, width, px, measure) {
  const pieces = [];
  let torn = false;
  for (const group of wordGroups(runs)) {
    if (lineWidth(group, px, measure) > width) {            // only a group too wide by itself is broken between its parts
      pieces.push(...group.map((unit) => [unit]));
      torn = torn || group.length > 1;
    } else pieces.push(group);
  }
  const lines = [];
  let line = [], used = 0;
  for (const piece of pieces) {
    if (line.length && addWidths(used, piece, px, measure, true) > width) {
      lines.push(line);
      line = [];
      used = 0;
    }
    if (!line.length && piece.every(isSpace)) continue;
    line.push(...piece);
    used = addWidths(used, piece, px, measure);
  }
  if (line.length) lines.push(line);
  // No word alone on the last line: the last word of the line before comes down to it.
  if (lines.length > 1 && wordStarts(lines.at(-1)).length === 1) {
    const before = lines.at(-2), starts = wordStarts(before);
    if (starts.length > 1) {
      const last = [...before.slice(starts.at(-1)), ...lines.at(-1)];
      if (lineWidth(last, px, measure) <= width) lines.splice(-2, 2, before.slice(0, starts.at(-1)), last);
    }
  }
  return { lines, torn };
}

/** The space above a paragraph that is not the first. */
export const paragraphGap = (paragraph, px) => (PARAGRAPH_GAP + (paragraph.flavour ? FLAVOUR_GAP : 0)) * px;

/** The height of broken lines at a size, with the gaps between their paragraphs. */
export function blockHeight(lines, paragraphs, px) {
  let height = lines.length * LINE_HEIGHT * px;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].paragraph !== lines[i - 1].paragraph) height += paragraphGap(paragraphs[lines[i].paragraph], px);
  }
  return height;
}

/**
 * Break paragraphs into lines at the largest size, `maxPx` down to `minPx`, that fits the box; first without breaking
 * what belongs together (`**Swift**.`), then with it. Gives { px, fits, lines: [{ paragraph, units }] }; when nothing
 * fits, the lines at `minPx` with `fits` false.
 */
export function fitBlock(paragraphs, width, height, maxPx, minPx, step, measure) {
  const low = minPx, top = Math.max(maxPx, low);
  if (!paragraphs.length) return { px: top, fits: true, lines: [] };
  // Above height / LINE_HEIGHT one line alone is too high: those sizes are skipped, the others stay the same.
  let tries = Math.max(0, Math.floor((top - height / LINE_HEIGHT) / step) - 1);
  let second = null;                                        // the largest size that fits only with a broken group
  for (;; tries++) {
    const px = Math.max(low, top - tries * step);
    const lines = [];
    let torn = false;
    paragraphs.forEach((paragraph, i) => {
      const broken = breakParagraph(paragraph.runs, width, px, measure);
      lines.push(...broken.lines.map((units) => ({ paragraph: i, units })));
      torn = torn || broken.torn;
    });
    const fits = blockHeight(lines, paragraphs, px) <= height
      && lines.every((line) => lineWidth(line.units, px, measure) <= width);
    if (fits && !torn) return { px, fits: true, lines };
    if (fits) second ??= { px, fits: true, lines };
    if (px <= low) return second ?? { px, fits: false, lines };
  }
}

// ===== only the browser needs what follows: files, sizes, boxes, marks written by buttons, undo =====

// ---------- what the pack ships under web/cards/ (a page cannot list a folder) ----------
export const STARTERS = ["creature-duel", "oracle-deck", "stat-battle", "party-quiz", "monster-battle", "card-back"];
export const STARTER_DECKS = ["latent-realms", "oracle-of-dawn", "beast-battle", "pub-quiz", "wild-drakes", "card-back"];
export const SAMPLE_NAMES = {
  art: ["cinderwing-drake", "dawnblade-paladin", "lantern-of-the-hollow", "mossback-behemoth", "tidecaller-adept"],
  frames: ["frame-dawn", "frame-dusk-nostats", "frame-ember"],
  icons: ["dawn", "dusk", "ember", "grove", "tide"],
};
/** The font roles of a layout that starts empty. */
export const FIRST_FONTS = {
  title: { regular: "Cinzel[wght].ttf" },
  body: { regular: "EBGaramond[wght].ttf", italic: "EBGaramond-Italic[wght].ttf" },
  display: { regular: "BebasNeue-Regular.ttf" },
  sans: { regular: "Inter[opsz,wght].ttf" },
};

// ---------- names and texts ----------
const NAME_LENGTH = 80;                 // a longer text is cut to it, and only its first 1000 characters are looked at
const trimName = (name) => stripChars(name, ". ");

function withoutJson(name) {            // also "x.json.json"
  const inner = stripEnd(name, ". ");
  return /\.json$/i.test(inner) ? withoutJson(inner.slice(0, -".json".length)) : name;
}
const cutName = (name) => trimName(name).slice(0, NAME_LENGTH).replace(/[\ud800-\udbff]$/, "");       // no half of an emoji
const noDevice = (name) => name.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?= *(\.|$))/i, "$1_");  // Windows keeps these

/**
 * A name for a file: never a path, and nothing Windows does not take. Empty becomes "untitled". A percent sign does not
 * stay either: ComfyUI decodes a file name that holds one a second time, and "%2f" would become a slash there.
 */
export function safeName(text) {
  const parts = String(text ?? "").slice(0, 1000).split(/[\/\\]/).filter((part) => trimName(part));
  let name = parts.join("_").replace(/[%:*?"<>|\x00-\x1f]/g, "_"), before;
  do {                                  // a cut can leave a new ending, and a changed start can make it too long again
    before = name;
    name = trimName(withoutJson(cutName(noDevice(trimName(withoutJson(name))))));
  } while (name !== before);
  return name || "untitled";
}

/** Whether a value is a text that can be the name of a file as it stands. */
export const isSafeName = (name) => typeof name === "string" && safeName(name) === name;

/**
 * Whether a file that is in a folder may be read and removed under its name: it cannot lead out of the folder. A name can
 * be good for that and still be none to write under ("x.json" of the file x.json.json, or one of 90 letters).
 */
export const isListedName = (name) => typeof name === "string" && !["", ".", ".."].includes(name)
  && !/[\/\\%:\x00-\x1f\x7f-\x9f]/.test(name);

function sameValue(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  if (!isDict(a) || !isDict(b)) return a === b;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}

/** Whether two JSON texts hold the same value. The order of keys does not count; a text that is no JSON is never the same. */
export function sameJson(a, b) {
  try { return sameValue(JSON.parse(a), JSON.parse(b)); } catch { return false; }
}

// ---------- sizes ----------
export const STANDARD_SIZES = [
  { key: "poker", name: "Poker", width_mm: 63.5, height_mm: 88.9 },
  { key: "bridge", name: "Bridge", width_mm: 57, height_mm: 89 },
  { key: "tarot", name: "Tarot", width_mm: 70, height_mm: 120 },
  { key: "mini", name: "Mini", width_mm: 44, height_mm: 63 },
  { key: "square", name: "Square", width_mm: 70, height_mm: 70 },
  { key: "jumbo", name: "Jumbo", width_mm: 88.9, height_mm: 127 },
];
const round2 = (v) => Math.round(v * 100) / 100;

const CUSTOM = "Custom";                // the name of a size that has none
// The one of `sizes` that a layout has, by its name and its sides, turned or not, or null.
const sizeAmong = (sizes, { size }) => sizes.find((s) => s.name === size.name
  && ((s.width_mm === size.width_mm && s.height_mm === size.height_mm)
    || (s.width_mm === size.height_mm && s.height_mm === size.width_mm))) ?? null;

/** The standard size a layout has, turned or not, or null. */
export const standardSize = (layout) => sizeAmong(STANDARD_SIZES, layout);

/** "Poker 63.5 x 88.9 mm". A standard name on a card of another size reads "Custom". */
export function sizeLabel(layout) {
  const { size } = layout;
  const wrongName = STANDARD_SIZES.some((s) => s.name === size.name) && !standardSize(layout);
  return `${(!wrongName && size.name) || CUSTOM} ${round2(size.width_mm)} x ${round2(size.height_mm)} mm`;
}

/** A copy of the layout in a standard size; a card that lies on its side stays on its side. */
export function setStandardSize(layout, key) {
  const { name, width_mm: short, height_mm: long } = STANDARD_SIZES.find((s) => s.key === key);
  const turned = layout.size.width_mm > layout.size.height_mm;
  return { ...layout, size: { ...layout.size, name, width_mm: turned ? long : short, height_mm: turned ? short : long } };
}

/** A copy of the layout with these sides, as a custom size. */
export const setCustomSize = (layout, width_mm, height_mm) => setOwnSize(layout, { name: CUSTOM, width_mm, height_mm });

/** A copy of the layout in one of "My sizes", with width and height as they were kept. */
export function setOwnSize(layout, { name, width_mm, height_mm }) {
  return { ...layout, size: { ...layout.size, name, width_mm, height_mm } };
}

/** The entry of the size list that a layout has: "p:<key>" of a standard size, "m:<name>" of one of `sizes`, or "custom". */
export function sizeChoice(layout, sizes) {
  const standard = standardSize(layout);
  if (standard) return `p:${standard.key}`;
  const mine = layout.size.name === CUSTOM ? null : sizeAmong(sizes, layout);
  return mine ? `m:${mine.name}` : "custom";
}

/** `sizes` with one more; a size that has the name already is replaced. */
export function addSize(sizes, name, width_mm, height_mm) {
  const size = { name, width_mm, height_mm };
  return sizes.some((s) => s.name === name) ? sizes.map((s) => (s.name === name ? size : s)) : [...sizes, size];
}

/** `sizes` without the one of a name. */
export const removeSize = (sizes, name) => sizes.filter((s) => s.name !== name);

/** Whether a name means a standard size or "Custom", so that no own size can have it. */
export const isSizeNameTaken = (name) => [CUSTOM, ...STANDARD_SIZES.map((s) => s.name)]
  .some((taken) => taken.toLowerCase() === name.toLowerCase());

/** A copy of the layout with width and height swapped. The boxes are parts of the card and stay as they are. */
export function turnCard(layout) {
  const { width_mm, height_mm } = layout.size;
  return { ...layout, size: { ...layout.size, width_mm: height_mm, height_mm: width_mm } };
}

// ---------- boxes ----------
const SMALLEST_BOX = [0.02, 0.015];                         // width and height, as parts of the card
const tidy = (v) => Math.round(v * 1e5) / 1e5;              // under 0.003 mm on the largest card, and short in the file
const sides = ({ size }) => [size.width_mm, size.height_mm, size.width_mm, size.height_mm];

/** A box as x, y, width and height in millimetres. */
export const boxToMm = (box, layout) => box.map((v, i) => round2(v * sides(layout)[i]));

/** Millimetres as a box, whose numbers are parts of the card. */
export const mmToBox = (mm, layout) => mm.map((v, i) => tidy(v / sides(layout)[i]));

/** The box moved, in its own size. It stays on the card; one that is wider or higher than the card keeps covering it. */
export function moveBox([x, y, w, h], dx, dy) {
  const held = (at, size) => tidy(Math.min(Math.max(0, 1 - size), Math.max(Math.min(0, 1 - size), at)));
  return [held(x + dx, w), held(y + dy, h), w, h];
}

/** The box of a resizing by hand: not larger than the card, not smaller than 2 % x 1.5 %, and moved until it lies on it. */
export function holdBox([x, y, w, h]) {
  const size = [w, h].map((v, i) => tidy(Math.min(1, Math.max(SMALLEST_BOX[i], v))));
  return [...[x, y].map((v, i) => tidy(Math.min(1 - size[i], Math.max(0, v)))), ...size];
}

/** The box with its place and its size on whole steps of millimetres. */
export function snapBox(box, layout, stepMm) {
  return mmToBox(box.map((v, i) => Math.round(v * sides(layout)[i] / stepMm) * stepMm), layout);
}

// ---------- fields ----------
/** A new field of a kind in the middle of the card. It takes a column that the layout does not read yet. */
export function newField(kind, layout) {
  const field = { kind, box: [0.25, 0.4, 0.5, kind === "textblock" || kind === "list" ? 0.2 : 0.08] };
  if (kind === "shape") return { ...field, fill: "#ffffff" };
  const columns = layoutColumns(layout);
  let takes = `new_${kind}`;
  for (let i = 2; columns.includes(takes); i++) takes = `new_${kind}_${i}`;
  field.takes = takes;
  if (kind === "statbar") field.label = "New stat";
  const [role] = Object.keys(layout.fonts ?? {});
  if (role && ["text", "textblock", "list"].includes(kind)) field.font = role;
  if (["text", "textblock", "list", "statbar"].includes(kind)) field.color = "#222222";
  return field;
}

// ---------- font files that are stored ----------
/** The entry of `names` that is `name`, else the first that is it without regard to the case of the letters A to Z, else "". */
export const sameFont = (names, name) => (names.includes(name) ? name : names.find((other) => asciiLower(other) === asciiLower(name)) ?? "");

/**
 * The entry of `names` that a file stored as `name` would overwrite: the one sameFont gives, else the first that is `name` in another case of
 * any letter. Windows takes "\u00c4.ttf" and "\u00e4.ttf" for one file, so the question comes before it is written.
 */
export const fontInPlace = (names, name) => sameFont(names, name) || (names.find((other) => other.toLowerCase() === name.toLowerCase()) ?? "");

/** Why a font file of this name and size (in bytes) is not stored, as a sentence, or "". */
export function fontRefusal(name, size) {
  const shown = `"${quoted(name)}"`, mb = size / (1024 * 1024);
  if (!fontFileOk(name)) return `${shown} is no font file name: it must end in .ttf or .otf and be a plain name.`;
  if (sameFont(PACK_FONTS, name)) return `${shown} is a font of the pack. Give your file another name.`;
  return mb > MOST_FONT_MB ? `${shown} has ${Math.ceil(mb * 10) / 10} MB; a font file can have ${MOST_FONT_MB} MB at most.` : "";
}

// ---------- font roles ----------
const withFonts = (layout, fonts) => ({ ...layout, fonts });

/** The layout with another file in a slot of a font role; an empty file takes the slot away. */
export function setRoleFont(layout, role, slot, file) {
  const files = { ...own(layout.fonts, role) };
  if (file) files[slot] = file; else delete files[slot];
  return withFonts(layout, { ...layout.fonts, [role]: files });
}

/**
 * The layout with one more font role. It starts with the regular file of `body`, else of the first role, as a field without
 * a font is drawn. One that is there stays as it is.
 */
export function addRole(layout, name) {
  if (Object.hasOwn(layout.fonts, name)) return layout;
  const { fonts } = layout, regular = own(own(fonts, "body") ?? Object.values(fonts)[0], "regular") || FALLBACK_FONT;
  return withFonts(layout, { ...fonts, [name]: { regular } });
}

/** The font roles that fields name, each once, in the order of the fields. */
export const rolesInUse = (layout) => [...new Set(layout.fields.map((field) => own(field, "font")).filter(Boolean))];

/** Take a font role out of a layout: { ok, layout, error }. One that a field uses stays, and so does the last one: without any no text can be set. */
export function removeRole(layout, name) {
  const by = layout.fields.find((field) => own(field, "font") === name);
  if (by) return { ok: false, layout, error: `The font role "${quoted(name)}" is used by the field ${quoted(by.name || by.label || by.takes || by.kind)}.` };
  if (Object.keys(layout.fonts).length < 2) return { ok: false, layout, error: "A layout keeps one font role at least." };
  const { [name]: _, ...fonts } = layout.fonts;
  return { ok: true, layout: withFonts(layout, fonts), error: "" };
}

// ---------- the cards of a deck ----------
// The value lists that the layout has for a column: the maps of the fields that take their colour or fill from it.
const mapsOf = (layout, column) => (layout?.fields ?? []).flatMap((field) => BY_KEYS.map((key) => own(field, key)))
  .filter((by) => by && own(by, "col") === column).map((by) => by.map);

// The first field that takes a column. A picture whose name is put together by a pattern has no name of its own to choose.
const fieldOf = (layout, column) => layout?.fields.find((f) => takesColumns(f).includes(column) && (f.kind !== "picture" || f.takes === column));

/**
 * How a column is edited: "picture", "icons", "long" (several lines), "choice" (see choices) or "line". It follows the
 * first field that takes the column.
 */
export function cellKind(layout, column) {
  const field = fieldOf(layout, column);
  if (field?.kind === "picture" || field?.kind === "icons") return field.kind;
  if (field?.kind === "textblock" || field?.kind === "list") return "long";
  return mapsOf(layout, column).length ? "choice" : "line";
}

/**
 * Where marks and icons are read in the text of a column: in all of it ("text"), in the first part of each row ("list"), icons alone
 * ("icons", a cost), or nowhere (null). It follows the same field as cellKind. A list that puts its rows together by a pattern,
 * `[attack] | [kind] | [damage]`, reads them only in the columns that stand in the first part.
 */
export function cellMarks(layout, column) {
  const field = fieldOf(layout, column), marks = { textblock: "text", list: "list", icons: "icons" }[field?.kind] ?? null;
  if (marks !== "list") return marks;
  const takes = own(field, "takes") || "", at = takes.indexOf(`[${column}]`);
  return at >= 0 && takes.slice(0, at).split(LINE_BREAK).at(-1).includes("|") ? null : "list";
}

/** The values a column has a colour for in the layout. */
export const choices = (layout, column) => [...new Set(mapsOf(layout, column).flatMap((map) => Object.keys(map)))];

/**
 * The places of the cards that hold the words of a search in any of their texts; all of them for an empty search. The columns
 * in `skip` are not looked at.
 */
export function filterCards(cards, query, skip = []) {
  const wanted = strip(query).toLowerCase();
  const holds = ([column, value]) => !skip.includes(column) && asText(value).toLowerCase().includes(wanted);
  return cards.flatMap((card, i) => (!wanted || Object.entries(card).some(holds) ? [i] : []));
}

/** A copy of the list with one card moved to another place. */
export function moveCard(cards, from, to) {
  const moved = [...cards];
  moved.splice(to, 0, ...moved.splice(from, 1));
  return moved;
}

/** A card with an empty text in every column. */
export const blankCard = (columns) => Object.fromEntries(columns.map((column) => [column, ""]));

// ---------- where the copies of a folder go ----------
// A hash of a text, as six hex digits: FNV-1a, 32 bit, over its UTF-16 units.
function shortHash(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0").slice(-6);
}

/**
 * The place in ComfyUI's input folder for the copies of a deck's folder; `part` is the column it is for, or "icons". Only
 * plain letters, digits, _ and - stay in the names. The deck's name gets a hash of the full name when that changed it, or
 * when Windows keeps it for a device. The folder's part always ends in a hash of the column and the folder's name, so that
 * no two folders of a deck share a place: not two of one name for two columns, and not "a-b" with "c" beside "a" with
 * "b-c". `salt` is given for a folder that takes the place of another one of the same name for the same column.
 */
export function pictureSubfolder(deckName, part, folderName, salt = "") {
  const plain = (name) => stripChars(name.replace(/[^A-Za-z0-9_-]+/g, "-"), "-").slice(0, 60);
  const deck = plain(deckName);
  const first = deck && deck === deckName && !DEVICE_NAME.test(deck) ? deck : `${deck || "x"}-${shortHash(deckName)}`;
  const second = `${plain(`${part}-${folderName}`) || "x"}-${shortHash(`${part}\u0000${folderName}\u0000${salt}`)}`;
  return `itl_cards/${first}/${second}`;
}

/** How many names a list of files has more than once, whatever their endings are: only the first of each can be found. */
export function namesTwice(files) {
  const counts = new Map();
  for (const file of files) counts.set(plainName(stem(file.name)), (counts.get(plainName(stem(file.name))) ?? 0) + 1);
  return [...counts.values()].filter((count) => count > 1).length;
}

/** The picture columns whose picture is not stretched over its box: the art of a card, not its frame. */
export const artColumns = (layout) => [...new Set(pictureFields(layout).filter((field) => own(field, "fit") !== "fill").map((field) => field.takes))];

/** The first field of each of these columns that has a place column: its box gives the shape in which the pictures are placed. */
export const placeFields = (layout) => artColumns(layout)
  .map((column) => pictureFields(layout).find((field) => field.takes === column && own(field, "fit") !== "fill"))
  .filter((field) => placeColumn(field, layout) !== null);

/**
 * The placing after an arrow key: the picture goes `dx` percent to the right and `dy` down. As with the mouse, a side on which
 * it does not hang over its box stays as it is.
 */
export function nudgePlace([across, down, zoom], dx, dy, ...sizes) {
  const [overX, overY] = overhang(zoom, ...sizes);
  return [overX < 1 ? across : heldIn(across - dx, 0, 100), overY < 1 ? down : heldIn(down - dy, 0, 100), zoom];
}

const WHEEL_NOTCH = 100;                // px
// Of one step of `deltaMode`: a pixel, a line, a page. A browser that counts in lines sends three of them for one notch of a
// mouse wheel, so three lines are one notch here.
const WHEEL_PX = [1, WHEEL_NOTCH / 3, WHEEL_NOTCH];
export const WHEEL_REST = 300;          // ms without an event until a turn of the wheel is over

/**
 * The wheel after one more event: { notches, rest, at }, with whole notches of 100 px, below 0 for a turn away from the person. It
 * is counted by its distance, because a touchpad sends many small events. `wheel` is what the event before gave, {} for the first;
 * its `rest` counts on until the wheel has rested or its direction turns. `now` is the time in ms.
 */
export function turnWheel({ rest = 0, at = -Infinity }, { deltaY, deltaMode }, now) {
  const px = deltaY * (WHEEL_PX[deltaMode] ?? 1), sum = now - at < WHEEL_REST && rest * px >= 0 ? rest + px : px;
  const notches = Math.trunc(sum / WHEEL_NOTCH) || 0;       // never -0
  return { notches, rest: sum - notches * WHEEL_NOTCH, at: now };
}

/**
 * What a card keeps in its place column when a gesture is over (a drag, a turn of the wheel, a held key, a pull of the slider), or
 * null for no value. `before` is the text it had there when the gesture began, null when it had none; `now` is the one the gesture
 * wrote last, and `standard` the placing without a value of its own. A picture that is where it was leaves the text it had. One
 * that is where the layout has it leaves none, so the card follows its layout.
 */
export function placeAfter(before, now, standard) {
  if (now === writePlace(parsePlace(before) ?? standard)) return before;
  return parsePlace(now).every((value, i) => value === standard[i]) ? null : now;
}

/**
 * The three number fields of a placing when `number` was typed into field `i`, or null when it was emptied: { numbers, place }.
 * `place` is the text the layout keeps, "" when all three are empty. One number brings the defaults into the others.
 */
export function typedPlace(numbers, i, number) {
  const typed = numbers.with(i, number), filled = typed.map((n, k) => halfUp(n ?? DEFAULT_PLACE[k]));
  return { numbers: number === null ? typed : filled, place: typed.every((n) => n === null) ? "" : writePlace(filled) };
}

/** The column of the first text of a layout, which names a card, or null. */
export const nameColumn = (layout) => (layout?.fields ?? []).filter((field) => own(field, "kind") === "text").flatMap(takesColumns)[0] ?? null;

// ---------- writing marks into a text ----------
// What the buttons and the list of the Deckbuilder do to a text. Those that change one give { text, start, end }: the new text
// and what is selected in it afterwards. One that cannot do what was meant changes nothing and gives `refused: true`,
// and `why`: "stars", "touching" (styles that stand together without a blank, as bold right behind italic), "icon" (in the braces of
// one), "long" or "list".
export const OFFERED_NUMBERS = ["0", "1", "2", "3", "4", "5", "X"];       // any other number can be typed
const MARKS = { plain: "", bold: "**", italic: "*", both: "***" };
const LINE_BREAK = /\r\n|\r|\n/g;
const isBreak = (char) => char === "\r" || char === "\n";
const isBlank = (char) => NAME_EDGE.includes(char);
const isTooLong = (line) => cutText(line, MOST_SHOWN)[1];           // to be read for its marks: a card does not show that much

// The line that a cursor stands in, as [from, to].
function lineAt(text, cursor) {
  let from = cursor, to = cursor;
  while (from > 0 && !isBreak(text[from - 1])) from--;
  while (to < text.length && !isBreak(text[to])) to++;
  return [from, to];
}

/** The icons and numbers of a text, [{ from, to, name }]: what ICON finds in its lines, in one pass also behind an open brace. */
const tokensIn = (text) => (text.includes("{") ? [...text.matchAll(BRACES)] : []).map((m) => ({ from: m.index, to: m.index + m[0].length, name: stripChars(m[1], NAME_EDGE) }))
  .filter(({ name }) => name && !/[\r\n]/.test(name));

const FLAG = { plain: 0, bold: 1, italic: 2, both: 3 }, STYLES = ["plain", "bold", "italic", "both"];
const flagOf = (mark) => (mark === MARKS.bold ? FLAG.bold : FLAG.italic);

/**
 * What the reader makes of one line, with places: { styles, stretches }. `styles` has "plain", "bold", "italic" or "both" for every
 * character, and null for a star that is a mark and is not drawn. An icon has the style of the words around it. `stretches` are
 * the marked parts as [from, to, kind, stars, isInner]: their places with the stars, the kind their own stars give, how many stars
 * stand at each end, and whether they stand inside another one. It reads the patterns of markedParts in the same way.
 */
export function lineStyles(line) {
  const styles = Array(line.length).fill("plain"), stretches = [];
  if (!line.includes("*")) return { styles, stretches };
  // A brace that nothing closes is a letter like any other. As one it does not send ICON through the rest of the line again and again.
  for (const m of line.replace(/\{(?![^{}]*\})/g, "x").matchAll(MARK)) {
    if (m[4] !== undefined) continue;
    const kind = m[1] !== undefined ? "both" : m[2] === undefined ? "bold" : "italic", stars = MARKS[kind].length;
    const from = m.index, to = from + m[0].length, inner = line.slice(from + stars, to - stars);
    styles.fill(null, from, to).fill(kind, from + stars, to - stars);
    stretches.push([from, to, kind, stars, false]);
    for (const k of inner.matchAll(kind === "italic" ? BOLD_IN : ITALIC_IN)) {      // marks inside the outer ones add theirs
      const at = from + stars + k.index, end = at + k[0].length, less = kind !== "italic" ? 1 : k[1] !== undefined ? 3 : 2;
      styles.fill(null, at, at + less).fill("both", at + less, end - less).fill(null, end - less, end);
      if (kind !== "both") stretches.push([at, end, kind === "bold" ? "italic" : "bold", less, true]);
    }
  }
  return { styles, stretches };
}

// The part of a line that a press means: [from, to], whole icons, without marks and blanks at its ends. Empty when there are only those.
function chosenPart(line, styles, start, end) {
  let from = start, to = end;
  for (const icon of tokensIn(line)) if (icon.from < end && icon.to > start) [from, to] = [Math.min(from, icon.from), Math.max(to, icon.to)];
  const isEdge = (i) => styles[i] === null || isBlank(line[i]);
  while (from < to && isEdge(from)) from++;
  while (to > from && isEdge(to - 1)) to--;
  return [from, to];
}

// What is written is read again: the drawn characters of a line with their styles, one text per character. How a blank is marked cannot be seen.
const drawingParts = (line, styles) => styles.map((style, i) => (style === null ? "" : isBlank(line[i]) ? line[i] : line[i] + style));
const drawing = (line, styles) => drawingParts(line, styles).join("");
const read = (line) => drawing(line, lineStyles(line).styles);

const iconsOf = (line) => (line.includes("{") ? JSON.stringify(parseRuns(line).filter(([kind]) => kind === "icon")) : "");
// Why a press is refused: stars that are drawn as stars, or else marks that stand against each other.
const whyNot = (line) => (parseRuns(line).some(([kind, text]) => kind !== "icon" && text.includes("*")) ? "stars" : "touching");
// A line with letters in place of the stars that are drawn as stars. What is refused there too has another reason than these stars.
const withoutLoose = (line, styles) => line.replace(/\*/g, (star, at) => (styles[at] === null ? star : "x"));

// Whether the cursor stands between braces: in an icon, or in what a letter typed there would make one.
function inBraces(line, at) {
  if (openBrace(line, at) < 0) return false;
  for (let i = at; i < line.length; i++) if (line[i] === "{" || line[i] === "}") return line[i] === "}";
  return false;
}

/**
 * The drawn characters of line[from, to) written anew, with marks for the styles in `wanted` (one per character of the line, null for
 * what is not drawn). A mark stands right beside its words, the blanks go outside. `isNested`: words that follow each other and
 * share bold or italic get that mark around all of them and the other one inside, `**Deal *3* damage**`; else each run of one
 * style has its own marks. Gives { text, at } with the new place of every character that was kept.
 */
function remarked(line, wanted, from, to, isNested) {
  const drawn = [], at = new Map(), isInk = (i) => !isBlank(line[i]);
  for (let i = from; i < to; i++) if (wanted[i] !== null) drawn.push(i);
  // The groups: [first, last, what they share]. Words that are bold and italic all through need nothing around them.
  const ink = drawn.filter(isInk), groups = [];
  for (const i of ink) {
    const flags = FLAG[wanted[i]], last = groups.at(-1);
    if (last && (isNested ? last[2] & flags : last[2] === flags)) [last[1], last[2]] = [i, last[2] & flags];
    else groups.push([i, i, flags]);
  }
  // The run a character is written in: its group, and what is left of its style inside the marks of the group. A blank goes with
  // the words on both of its sides when they are of one run, else it has none.
  const runOf = new Map();
  let g = 0;
  for (const i of ink) {
    while (i > groups[g][1]) g++;
    const shared = groups[g][2], around = isNested && shared !== FLAG.both ? shared : 0;
    runOf.set(i, `${g} ${STYLES[FLAG[wanted[i]] & ~around]} ${STYLES[around]}`);
  }
  // The ink in front of every drawn character and behind it, found in one pass each: a long row of blanks must not ask again and again.
  const inFront = [], after = [];
  for (let n = 0, last; n < drawn.length; n++) { inFront[n] = last; if (isInk(drawn[n])) last = drawn[n]; }
  for (let n = drawn.length - 1, next; n >= 0; n--) { after[n] = next; if (isInk(drawn[n])) next = drawn[n]; }
  drawn.forEach((i, n) => {
    if (isInk(i)) return;
    const before = inFront[n], behind = after[n];
    const [one, two] = [runOf.get(before), runOf.get(behind)];
    runOf.set(i, one !== undefined && one === two ? one : one !== undefined && two !== undefined && one.split(" ")[0] === two.split(" ")[0] ? `${one.split(" ")[0]} plain ${one.split(" ")[2]}` : "");
  });
  let text = "";
  for (let n = 0, next; n < drawn.length; n = next) {                               // run by run
    const run = runOf.get(drawn[n]), [g, kind, around] = run.split(" ");
    for (next = n; next < drawn.length && runOf.get(drawn[next]) === run;) next++;
    const chars = drawn.slice(n, next), opens = chars.find(isInk), closes = chars.findLast(isInk);
    for (const i of chars) {
      if (run && i === groups[g][0]) text += MARKS[around];
      if (i === opens) text += MARKS[kind];
      at.set(i, text.length);
      text += line[i];
      if (i === closes) text += MARKS[kind];
      if (run && i === groups[g][1]) text += MARKS[around];
    }
  }
  return { text, at };
}

/**
 * One line with bold or italic switched on or off for its chosen part, or { why } when the reader would draw what is written in
 * another way than it is meant. Every marked stretch that the part touches is written anew with it, and those that touch these with
 * nothing between: glued words of one style then share their marks.
 */
function restyled(line, { styles, stretches }, [start, end], flag, isOn, isAgain = false) {
  const wanted = styles.map((now, i) => (now !== null && i >= start && i < end ? STYLES[isOn ? FLAG[now] | flag : FLAG[now] & ~flag] : now));
  // A row of glued styles that cannot be written as a whole may still be written with only the words the part itself touches.
  const touched = stretches.filter(([begin, stop, , , isInner]) => !isInner && begin <= end && stop >= start);
  const wide = touching(stretches, start, end), narrow = [Math.min(start, ...touched.map(([begin]) => begin)), Math.max(end, ...touched.map(([, stop]) => stop))];
  let isIcon = false;
  for (const [from, to] of String(wide) === String(narrow) ? [wide] : [wide, narrow]) {
    for (const isNested of [true, false]) {
      const written = remarked(line, wanted, from, to, isNested), text = line.slice(0, from) + written.text + line.slice(to);
      if (iconsOf(text) !== iconsOf(line)) { isIcon = true; continue; }             // letters must not become an icon
      if (read(text) === drawing(line, wanted)) return { text, start: from + written.at.get(start), end: from + written.at.get(end - 1) + 1 };
    }
  }
  if (isIcon) return { why: "icon" };
  const why = whyNot(line), plain = why === "stars" && !isAgain ? withoutLoose(line, styles) : null;
  return { why: plain === null ? why : restyled(plain, lineStyles(plain), [start, end], flag, isOn, true).why ?? why };
}

const TYPED_NEXT = "x";                 // stands for a word that is typed next: a letter that no mark and no icon is made of

// The line with a letter typed at a place, as the reader draws it: the letter's style, and all the rest, drawn stars included.
function seen(line, at) {
  const text = line.slice(0, at) + TYPED_NEXT + line.slice(at), styles = lineStyles(text).styles;
  return { style: styles[at], styles, parts: drawingParts(text, styles.with(at, null)), icons: iconsOf(text) };
}

// How many stars of a line are drawn as stars.
const looseStars = (line) => drawingParts(line, lineStyles(line).styles).filter((part) => part[0] === "*").length;

/**
 * Where a press takes the cursor to stand. Between the stars of a mark a typed letter would put stars on the card: there the cursor
 * counts as standing at the nearest end of those stars where it does not, and of two ends that are equally near at the one where
 * the letter gets more of the marks, inside the marked words.
 */
function settled(line, at) {
  if (line[at - 1] !== "*" || line[at] !== "*") return at;
  const had = looseStars(line), typedAt = (place) => line.slice(0, place) + TYPED_NEXT + line.slice(place);
  if (looseStars(typedAt(at)) <= had) return at;
  let left = at, right = at;
  while (line[left - 1] === "*") left--;
  while (line[right] === "*") right++;
  const flags = (place) => FLAG[lineStyles(typedAt(place)).styles[place]] ?? 0, bits = (n) => (n & 1) + (n >> 1);
  const places = Array.from({ length: right - left + 1 }, (_, i) => left + i).filter((place) => looseStars(typedAt(place)) <= had);
  places.sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || bits(flags(b)) - bits(flags(a)));
  return places[0] ?? at;
}

// What is written anew around a part of a line, or around a letter at a place: [from, to] of the part, the marked words that touch
// it, and those that touch these with nothing between.
function touching(stretches, start, end = start + 1) {
  let from = start, to = end;
  for (let before = -1; before !== to - from;) {
    before = to - from;
    for (const [begin, stop, , , isInner] of stretches) if (!isInner && begin <= to && stop >= from) [from, to] = [Math.min(from, begin), Math.max(to, stop)];
  }
  return [from, to];
}

/**
 * One line after a press with nothing chosen, as { text, at } with the new place of the cursor, or { why }. As in Word, the press
 * switches bold or italic for what is typed next, and leaves the other one as it is.
 *
 * One rule: a letter is typed at the cursor in thought, it gets the style it would have with this mark switched, the marked words
 * that touch it are written anew with it (remarked), and the letter is taken out again. Where it stood alone in its marks, a pair
 * of stars is left with the cursor in it, and that pair waits for the words. Where it shares the marks of the words beside it,
 * the cursor only steps over stars, or the words end in front of it and begin again behind it. A pair that an earlier press left
 * is part of what the letter is read with, so a second press of the same key takes it away and the other key adds its own.
 *
 * What is written must be read as it is meant: the letter in the new style, and all else as it is drawn now with the letter typed.
 */
function pressedAt(line, cursor, mark, isAgain = false) {
  if (inBraces(line, cursor)) return { why: "icon" };
  const at = settled(line, cursor), flag = flagOf(mark), probed = line.slice(0, at) + TYPED_NEXT + line.slice(at);
  const { styles, stretches } = lineStyles(probed), wanted = styles.with(at, STYLES[FLAG[styles[at]] ^ flag]);
  const rest = drawingParts(probed, styles.with(at, null)).join(""), icons = iconsOf(probed);
  const [from, to] = touching(stretches, at);
  for (const isNested of [true, false]) {
    const written = remarked(probed, wanted, from, to, isNested), place = written.at.get(at);
    const text = line.slice(0, from) + written.text.slice(0, place) + written.text.slice(place + 1) + probed.slice(to), then = seen(text, from + place);
    if (then.style === wanted[at] && then.parts.join("") === rest && then.icons === icons) return { text, at: from + place };
  }
  // Stars of the text that are drawn as stars can be the reason, or hide it: with letters in their place it shows.
  const why = whyNot(probed);
  if (why !== "stars" || isAgain) return { why };
  const plain = withoutLoose(probed, styles);
  return { why: pressedAt(plain.slice(0, at) + plain.slice(at + 1), at, mark, true).why ?? why };
}

/**
 * Bold ("**") or italic ("*") for the chosen words, or off when all of them have it; the other one stays as it is, as in Word. A mark
 * never reaches over a line break. With nothing chosen the mark is switched for what is typed next (see pressedAt). `countsIcons` is
 * for flavour text: there an icon beside the words must have the mark too, for the line to count as having it.
 */
export function toggleMarks(text, start, end, mark, countsIcons = false) {
  const refused = (why) => ({ text, start, end, refused: true, why }), chosen = [], flag = flagOf(mark);          // the lines with chosen words
  let from = 0;
  for (const to of [...Array.from(text.matchAll(LINE_BREAK), (m) => m.index), text.length]) {
    const isCursor = start === end && from <= start && start <= to, isIn = Math.max(start, from) < Math.min(end, to);
    if (isCursor || isIn) {
      const line = text.slice(from, to);
      if (isTooLong(line)) return refused("long");
      const styled = lineStyles(line), part = chosenPart(line, styled.styles, Math.max(start - from, 0), Math.min(end, to) - from);
      if (part[0] < part[1]) chosen.push({ from, to, line, styled, part });
    }
    from = to + (text.startsWith("\r\n", to) ? 2 : 1);
  }
  if (!chosen.length) {
    const [first, last] = lineAt(text, start), line = text.slice(first, last);
    if (isTooLong(line)) return refused("long");
    const { text: written, at, why } = pressedAt(line, start - first, mark);
    return why ? refused(why) : { text: text.slice(0, first) + written + text.slice(last), start: first + at, end: first + at };
  }
  // Whether all chosen words have it. A blank has no style of its own, and neither has an icon: it does not count beside words.
  const counted = chosen.map(({ line, styled, part: [first, last] }) => {
    const icons = tokensIn(line), isIcon = (i) => icons.some((icon) => i >= icon.from && i < icon.to);
    const ink = Array.from({ length: last - first }, (_, i) => first + i).filter((i) => styled.styles[i] !== null && !isBlank(line[i]));
    return { words: ink.filter((i) => !isIcon(i)).map((i) => styled.styles[i]), all: ink.map((i) => styled.styles[i]) };
  });
  const hasWords = counted.some(({ words }) => words.length) && !countsIcons;
  const isThere = counted.every(({ words, all }) => (hasWords ? words : all).every((style) => FLAG[style] & flag));
  const pieces = [];                    // of the new text
  let at = 0, length = 0, first = null, last = 0;           // up to where the old text is in them, and how long they are together
  const put = (piece) => { pieces.push(piece); length += piece.length; };
  for (const { from: lineStart, to: lineEnd, line, styled, part } of chosen) {
    const written = restyled(line, styled, part, flag, !isThere);
    if (written.why) return refused(written.why);
    put(text.slice(at, lineStart));
    first ??= length + written.start;
    last = length + written.end;
    put(written.text);
    at = lineEnd;
  }
  put(text.slice(at));
  return { text: pieces.join(""), start: first, end: last };
}

/**
 * Flavour text: the line the cursor is in becomes italic as a whole, or loses italic when all of it has it, its icons too: an icon
 * beside italic words is not in their marks, and the line is no flavour text on the card then. On a line without words italic is
 * switched for what is typed next, as with the key.
 */
export function toggleFlavour(text, cursor) {
  const [from, to] = lineAt(text, cursor), hasWords = stripChars(text.slice(from, to), NAME_EDGE + "*") !== "";
  return hasWords ? toggleMarks(text, from, to, MARKS.italic, true) : toggleMarks(text, cursor, cursor, MARKS.italic);
}

// What is typed into a text box that reads marks. Each of these gives { text, start, end } to write in place of what the browser
// would do with the key, or null when the key is the browser's.

/**
 * A blank that is typed right behind the stars that open marked words would stand inside the marks, and the reader takes no mark
 * that a blank follows: it belongs in front of the stars. The cursor stays where it was, behind the stars. The stars are those of
 * words that have a mark, or of a pair that a press has written and that is still empty. Chosen words that the blank is typed over
 * go first.
 */
export function typedBlank(text, start, end, blank = " ") {
  if (start !== end) return typedBlank(text.slice(0, start) + text.slice(end), start, start, blank);
  const [first, last] = lineAt(text, start), line = text.slice(first, last), at = start - first;
  if (blank.length !== 1 || !isBlank(blank) || line[at - 1] !== "*" || isTooLong(line) || openBrace(line, at) >= 0) return null;
  // The letter that is typed behind the blank must be drawn as a letter typed here now, and all else as it is with that letter.
  // With the blank where it is typed, or else in front of one, two or three of the stars that stand in front of the cursor.
  const now = seen(line, at), inked = (parts) => parts.filter((part) => !isBlank(part)).join("");
  // Between the stars of a mark a typed letter would put stars on the card that are marks now, and so would the blank. It goes to
  // the nearest place among those stars where all is drawn as it is: in front of stars that open, behind stars that close.
  const loose = (parts) => parts.filter((part) => part[0] === "*").length, here = drawingParts(line, lineStyles(line).styles);
  if (loose(now.parts) > loose(here)) {
    let left = at, right = at;
    while (line[left - 1] === "*") left--;
    while (line[right] === "*") right++;
    const places = Array.from({ length: right - left + 1 }, (_, i) => left + i).filter((place) => place !== at).sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    for (const place of places) {
      const moved = line.slice(0, place) + blank + line.slice(place);
      if (inked(drawingParts(moved, lineStyles(moved).styles)) !== inked(here) || iconsOf(moved) !== iconsOf(line)) continue;
      return { text: text.slice(0, first) + moved + text.slice(last), start: first + place + 1, end: first + place + 1 };
    }
    return null;
  }
  let stars = 0;
  while (stars < MARKS.both.length && line[at - 1 - stars] === "*") stars++;
  for (let over = 0; over <= stars; over++) {
    const moved = line.slice(0, at - over) + blank + line.slice(at - over), then = seen(moved, at + 1);
    if (then.style !== now.style || inked(then.parts) !== inked(now.parts) || then.icons !== now.icons) continue;
    return over ? { text: text.slice(0, first) + moved + text.slice(last), start: start + 1, end: start + 1 } : null;
  }
  return null;
}

/**
 * A line break typed inside marked words, or in a pair that waits for its words, would leave stars on both lines, for no mark
 * reaches over a line break. The words in front of the break and the words behind it keep their styles, each side with marks of
 * its own, and the blanks beside the break outside them. A pair that waits goes: what is typed behind the break has the style of
 * the place it is typed at. The cursor stands right behind the break, as after any Enter. Chosen words that the break is typed
 * over go first.
 *
 * As a press, it is worked out with a letter typed at the cursor in thought: with it, a pair that waits is read as marks.
 *
 * `typed` is "|" for a list, in the first part of a row. Behind it the card reads no marks, so everything behind it in that part
 * loses its marks: only what is drawn is left of it.
 */
export function typedBreak(text, start, end, typed = "\n") {
  if (start !== end) return typedBreak(text.slice(0, start) + text.slice(end), start, start, typed);
  const [first, last] = lineAt(text, start), line = text.slice(first, last), cursor = start - first;
  if (!line.includes("*") || isTooLong(line) || inBraces(line, cursor)) return null;
  const at = settled(line, cursor), probed = line.slice(0, at) + TYPED_NEXT + line.slice(at), { styles, stretches } = lineStyles(probed);
  const isBreak = typed === "\n", icons = (part) => parseRuns(part).filter(([kind]) => kind === "icon"), [from, to] = touching(stretches, at);
  const kept = (begin) => probed.slice(begin).split("").filter((char, i) => styles[begin + i] !== null).join("");            // without the stars that are marks
  const whole = (head, tail) => (head + typed + tail === line.slice(0, cursor) + typed + line.slice(cursor) ? null          // as the browser types it
    : { text: text.slice(0, first) + head + typed + tail + text.slice(last), start: first + head.length + typed.length, end: first + head.length + typed.length });
  const drawnHead = drawing(probed.slice(0, at), styles.slice(0, at)), drawnTail = drawing(probed.slice(at + 1), styles.slice(at + 1));
  for (const isNested of [true, false]) {
    const head = line.slice(0, from) + remarked(probed, styles, from, at, isNested).text;
    if (read(head) !== drawnHead) continue;
    if (!isBreak) return whole(head, kept(at + 1));
    const tail = remarked(probed, styles, at + 1, to, isNested).text + probed.slice(to);
    if (read(tail) === drawnTail && String([...icons(head), ...icons(tail)]) === String(icons(probed))) return whole(head, tail);
  }
  return null;
}

/**
 * Backspace or Delete with the cursor between stars that a press has written and nothing was typed into: they go as a whole, as
 * they came. That is a pair that waits for its words, or the two marks of words that a press has ended in front of the cursor and
 * begun again behind it. It is the press that takes them away again; where both keys could, bold goes first.
 */
export function deletedPair(text, start, end) {
  const [first, last] = lineAt(text, start), line = text.slice(first, last), at = start - first;
  if (start !== end || line[at - 1] !== "*" || line[at] !== "*" || isTooLong(line) || inBraces(line, at) || settled(line, at) !== at) return null;
  for (const mark of [MARKS.bold, MARKS.italic]) {
    const gone = pressedAt(line, at, mark);
    if (gone.text?.length === line.length - 2 * mark.length) return { text: text.slice(0, first) + gone.text + text.slice(last), start: first + gone.at, end: first + gone.at };
  }
  return null;
}

/** Whether a chosen stretch stays in the first part of each row it touches, up to the row's first `|`: a list reads marks and icons only there. */
export function inFirstPart(text, start, end) {
  const bar = text.indexOf("|", lineAt(text, start)[0]);
  return bar < 0 || bar >= end;
}

/**
 * One of these functions in the text of a list, `change(text, start, end)`. It gets the text up to the first `|` behind the chosen
 * stretch and no more, because the reader does not look further either: a star or a brace in the next part is a letter.
 */
export function changeFirstPart(change, text, start, end) {
  if (!inFirstPart(text, start, end)) return { text, start, end, refused: true, why: "list" };
  const bar = text.indexOf("|", end), to = bar < 0 ? text.length : bar, result = change(text.slice(0, to), start, end);
  return { ...result, text: result.text + text.slice(to) };
}

/**
 * Write an icon or a number, `{name}`, over the selection. An icon that is there is one thing: a selection takes all of it, a cursor goes
 * behind it. A cursor behind an open brace finishes that one, as the list of names does, when what was typed since the brace is a
 * part of the name: no other typed letter is taken away.
 */
export function insertToken(text, start, end, name) {
  const touched = tokensIn(text).filter((icon) => icon.from < end && icon.to > start);
  const open = start === end && !touched.length ? openBrace(text, start) : -1;
  if (open >= 0 && name.toLowerCase().includes(stripChars(text.slice(open + 1, start), NAME_EDGE).toLowerCase())) return applySuggestion(text, start, name);
  let from = start, to = end;
  for (const icon of touched) {
    [from, to] = start === end ? [icon.to, icon.to] : [Math.min(from, icon.from), Math.max(to, icon.to)];
  }
  const token = `{${name}}`, at = from + token.length;
  return { text: text.slice(0, from) + token + text.slice(to), start: at, end: at };
}

/** A text without its last icon or number and the blanks behind it, or without its last character when it ends in something else. */
export function removeLastToken(text) {
  const end = stripEnd(text, NAME_EDGE).length, last = tokensIn(text).at(-1);
  if (last?.to === end) return text.slice(0, last.from);
  return text.slice(0, text.length - (text.codePointAt(text.length - 2) > 0xffff ? 2 : 1));      // an emoji is one character
}

// Whether `{name}` is read as that name.
const canBeWritten = (name) => !/[{}\r\n]/.test(name) && stripChars(name, NAME_EDGE) !== "";

// The place of the brace that is open at the cursor, or -1. No icon reaches over a line break.
function openBrace(text, cursor) {
  let at = cursor - 1;
  while (at >= 0 && !"{}\r\n".includes(text[at])) at--;
  return text[at] === "{" ? at : -1;
}

/**
 * What can follow the open brace the cursor stands behind: { from, names }, the place of the brace and the names and numbers that
 * begin with what was typed since, then the ones that hold it. Null without an open brace, and when nothing fits.
 */
export function suggestTokens(text, cursor, names) {
  const from = openBrace(text, cursor);
  if (from < 0) return null;
  let next = cursor;
  while (next < text.length && !"{}\r\n".includes(text[next])) next++;
  if (text[next] === "}" && next > cursor) return null;     // the cursor stands inside a finished icon
  const typed = text.slice(from + 1, cursor).toLowerCase(), all = [...names.filter(canBeWritten), ...OFFERED_NUMBERS];
  const isStart = (name) => name.toLowerCase().startsWith(typed), holds = (name) => name.toLowerCase().includes(typed);
  const found = [...all.filter(isStart), ...all.filter((name) => !isStart(name) && holds(name))];
  return found.length ? { from, names: found } : null;
}

/** Take a name from that list: `{name}` in place of what was typed. A closing brace right behind the cursor is not doubled. */
export function applySuggestion(text, cursor, name) {
  const from = openBrace(text, cursor);
  if (from < 0) return { text, start: cursor, end: cursor };
  const token = `{${name}}`, at = from + token.length;
  return { text: text.slice(0, from) + token + text.slice(text[cursor] === "}" ? cursor + 1 : cursor), start: at, end: at };
}

/**
 * The icons and numbers of a cost as they are drawn, in order: [{ kind: "icon" | "number" | "unknown", name }]. `find(name)` gives the
 * name under which there is such an icon, or null. What stands outside braces is left out, and so is what a field does not show.
 */
export const costParts = (text, find) => parseRuns(cutText(text, MOST_SHOWN)[0]).filter(([kind]) => kind === "icon").map(([, name]) => {
  if (NO_ICON.test(name)) return { kind: "number", name };
  const known = find(name);
  return known === null ? { kind: "unknown", name } : { kind: "icon", name: known };
});

/**
 * The names of the icons a deck can write: those of its folder (`files`, or null) and the pack's samples, in the order of names. Of two
 * that differ only in case the first is the one that is found. A file named like a number is left out: `{3}` is always the number.
 */
export function iconNames(files) {
  const known = new Set(), isNew = (name) => !known.has(plainName(name)) && known.add(plainName(name));
  return [...(files ?? []).map((file) => stem(file.name)), ...SAMPLE_NAMES.icons]
    .filter((name) => canBeWritten(name) && !NO_ICON.test(stripChars(name, NAME_EDGE)) && isNew(name)).sort(naturalCompare);
}

/** The one part in which two texts differ: { from, to, text }, what stands from `from` to `to` in `before` and `text` in its place. */
export function changedPart(before, after) {
  const most = Math.min(before.length, after.length), isInside = (text, at) => text.codePointAt(at - 1) > 0xffff;       // of an emoji
  let from = 0, same = 0;
  while (from < most && before[from] === after[from]) from++;
  if (isInside(before, from) || isInside(after, from)) from--;
  while (same < most - from && before.at(-1 - same) === after.at(-1 - same)) same++;
  if (isInside(before, before.length - same) || isInside(after, after.length - same)) same--;
  return { from, to: before.length - same, text: after.slice(from, after.length - same) };
}

// ---------- undo ----------
/** Undo over JSON texts: at most `limit` of them are kept, the current one among them. */
export function makeHistory(limit) {
  let states = [], at = -1;
  const go = (to) => (to < 0 || to >= states.length ? null : states[(at = to)]);
  return {
    push(state) {
      if (states[at] === state) return;
      states = [...states.slice(0, at + 1), state].slice(-limit);
      at = states.length - 1;
    },
    undo: () => go(at - 1),
    redo: () => go(at + 1),
    canUndo: () => at > 0,
    canRedo: () => at < states.length - 1,
  };
}
