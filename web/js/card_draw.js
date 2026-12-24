/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The draft of a card in the browser: the same fields, font files, rules and warnings as nodes/card_draw.py, set as
 * DOM elements. The finished card is made by Python; where the two disagree, Python is right. So that a line that fits
 * here also fits there, every text gets a box that is 2 % narrower than it is.
 *
 * Everything is worked out in the pixels of a card at 300 dpi, the ones the numbers of a layout are given in, and
 * scaled to the wanted width when it is written into a style. Texts are measured on a stage of their own beside the
 * page: a node on the canvas is scaled by its zoom, and may not be on the page yet.
 */
import * as C from "./card_core.js";
import { assetUrl, el, fontsNow, injectStyle, missingRole, roleAxes, roleChars, runFile } from "./card_ui.js";

// These are the constants of nodes/card_draw.py.
const BLOCK_PAD = 0.022;                // the space around a text block, as a part of the card width
const LINE_PAD = 0.22;                  // the space beside a single line, as a part of its box height ...
const LINE_PAD_MOST = 0.12;             // ... and at most this part of its box width
const LIST_COLS = [0.3, 0.5, 0.2];
const WORD_KINDS = ["text", "textblock", "icons", "statbar", "list"];
const NUMBER = { rim: "#2a1d10", face: "#d9ccb0", ink: "#2a1d10" };      // the disc of a number: DISC_DARK and DISC_LIGHT there
const UNKNOWN = { rim: "#c0392b", face: "#c0392b", ink: "#ffffff" };    // the mark for an icon that is not there; the finished card leaves a gap
const MAX_FIELD_AREA = 16;
const BLOCK_STEP = 0.25;                // between two sizes of a text block that are tried

const NARROWER = 0.01;                  // of the box width, on each side of a text: the draft's reserve

injectStyle("itl-card-draw-style", `
  .itl-card-draft{position:relative;overflow:hidden;font-optical-sizing:none;font-synthesis:none;font-kerning:auto;
    text-rendering:geometricPrecision;letter-spacing:0;word-spacing:0;text-transform:none;text-indent:0;font-style:normal}
  .itl-card-draft *{box-sizing:border-box}
  .itl-card-draft .itl-card-field{position:absolute;overflow:hidden}
  .itl-card-draft .itl-card-field>*{position:absolute}
  .itl-card-draft img{display:block;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0}
  .itl-card-draft .itl-card-line{white-space:pre}
  .itl-card-draft .itl-card-block{white-space:pre-wrap;line-height:${C.LINE_HEIGHT};overflow-wrap:normal;word-break:normal;hyphens:manual}
  .itl-card-draft .itl-card-block>div{position:relative}
  .itl-card-draft .itl-card-together,.itl-card-draft .itl-card-together *{white-space:pre}
  .itl-card-draft .itl-card-torn{white-space:pre-wrap}
  .itl-card-draft .itl-card-bare span{line-height:0}
  .itl-card-draft .itl-card-icon{display:inline-block;width:.95em;height:.95em;margin:0 ${(C.ICON_ADVANCE - 0.95) / 2}em;
    vertical-align:-.133em;object-fit:contain}
  .itl-card-draft .itl-card-bare .itl-card-icon{height:0;vertical-align:baseline}
  .itl-card-draft .itl-card-nopic{inset:0;background:#3c3a38;color:#aaa;font-family:sans-serif;padding:.4em}
  .itl-card-stage{position:fixed;left:-20000px;top:0;visibility:hidden;pointer-events:none;contain:layout style}
`);

/** The pictures the pack ships, for drawCard: { url(column, name), iconUrl(name) }, each a URL or null. */
export const samplePictures = {
  url(column, name) {
    const folder = column === "frame" ? "frames" : "art";
    return C.SAMPLE_NAMES[folder].includes(name) ? assetUrl(`samples/${folder}/${name}.jpg`) : null;
  },
  iconUrl: (name) => (C.SAMPLE_NAMES.icons.includes(name) ? assetUrl(`samples/icons/${name}.png`) : null),
};

/**
 * Let a picture that covers its box (`object-fit: cover`) show the part that coverBox of web/js/card_core.js gives for a
 * placing. The element around it has to hide what a zoom pushes out.
 */
export function placeImage(img, [across, down, zoom]) {
  const point = `${across}% ${down}%`;
  Object.assign(img.style, { objectPosition: point, transformOrigin: point, transform: zoom === 100 ? "" : `scale(${zoom / 100})` });
}

// ---------- measuring ----------
let stage = null, ruler = null, pen = null;
let widths = new Map();                 // text in a font -> its width at 1 px
let sizes = new Map();                  // a text block and its box -> what fitBlock gave, so a drag fits one block only
let measuredWith = 0;                   // the fontsNow of both
document.fonts.addEventListener("loadingdone", () => { widths = new Map(); sizes = new Map(); });

function makeStage() {
  if (stage?.isConnected) return;
  stage = el("div", "itl-card-stage");
  const rule = el("div", "itl-card-draft");
  ruler = el("span");
  ruler.style.cssText = "font-size:100px;white-space:pre;position:absolute";
  rule.append(ruler);
  stage.append(rule);
  document.body.append(stage);
}

function widthAt1(family, weight, text) {
  const key = `${family}|${weight}|${text}`;
  if (!widths.has(key)) {
    if (widths.size > 5000) widths = new Map();
    ruler.style.fontFamily = family;
    ruler.style.fontWeight = weight;
    ruler.textContent = text;
    widths.set(key, ruler.getBoundingClientRect().width / 100);
  }
  return widths.get(key);
}

// ---------- small helpers ----------
const css = ([r, g, b, a]) => `rgba(${r},${g},${b},${+(a / 255).toFixed(4)})`;

function cssFill(fill) {
  const parsed = C.parseFill(fill);
  if (parsed.kind === "solid") return css(parsed.colour);
  return `linear-gradient(${parsed.angle}deg,${parsed.stops.map(([c, at]) => `${css(c)} ${at * 100}%`).join(",")})`;
}

// splitlines(), split() and strip() as Python does them.
const splitLines = (text) => text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
const splitWords = (text) => C.strip(text).split(/[\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/).filter(Boolean);

// The widths of the three columns of a list as parts of its box: missing ones share the rest of 1.
function listCols(field) {
  if (field.cols == null) return LIST_COLS;
  const cols = field.cols.slice(0, 3), missing = 3 - cols.length;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  if (missing) cols.push(...Array(missing).fill(Math.max(0, 1 - sum(cols)) / missing));
  const total = sum(cols);
  return total > 1 ? cols.map((c) => c / total) : cols;
}

// ---------- one card ----------
class Draft {
  constructor(layout, card, width, pictures, isQuick) {
    Object.assign(this, { layout, card, pictures });
    this.size = C.cardPx(layout, 300);
    this.scale = width / this.size[0];
    this.isQuick = isQuick;
    this.warnings = [];
    this.lacks = new Map();             // of the field: role + "\0" + slot -> { role, slot, chars }, what its words use and that file does not have
  }

  px(v) { return v * this.scale + "px"; }

  place(node, x, y, w, h) {
    Object.assign(node.style, { left: this.px(x), top: this.px(y), width: this.px(w), height: this.px(h) });
    return node;
  }

  warn(kind, message) {
    const f = this.field, field = f.name || f.label || f.takes || f.kind;
    if (!this.warnings.some((w) => w.field === field && w.kind === kind && w.message === message)) {
      this.warnings.push({ field, kind, message });
    }
  }

  warnText(words, kind = "text") {
    if (this.isQuick) return;           // nothing is measured there
    const f = this.field;
    this.warn(kind, `"${f.name || f.label || f.takes || "None"}" ${words}`);
  }

  // What the field says for this card, without what lies behind the most characters a field shows.
  shownText() {
    const [text, isCut] = C.cutText(C.fieldText(this.field, this.card), C.MOST_SHOWN);
    if (isCut) this.warnText(`is longer than ${C.MOST_SHOWN} characters - the rest is left out`);
    return text;
  }

  // For a field that is nowhere on the card: what the card says there is missing on it.
  warnMissing(words, kind = "text") {
    if (WORD_KINDS.includes(this.field.kind) && C.fieldFilled(this.field, this.card)) this.warnText(words, kind);
  }

  // ----- fonts and colours -----
  role(...wanted) {
    const { fonts } = this.layout, named = this.field.font, roles = Object.keys(fonts);
    if (named || !roles.length) return named || "body";
    return wanted.find((r) => Object.hasOwn(fonts, r)) ?? roles[0];
  }

  colour(standard = "#222222") {
    return C.parseColour(C.pick(this.field.colorBy, this.card, this.field.color || standard));
  }

  // The file, the family and the weight of a run, see runFile: bold words have at least 700, italic ones their own file, and words that
  // are both have both. A role without an italic file draws these as bold ones: it can have a bold file.
  face(role, kind, weight) {
    const problem = missingRole(this.layout, role);
    if (problem) this.warn("font", problem);
    return runFile(this.layout, role, kind, weight);
  }

  // Sets the font of an element. `text` is the text of the run it shows, as the finished card draws it; nothing for one that only holds others.
  setFace(node, role, kind, weight, text = "") {
    const { slot, family, weight: w } = this.face(role, kind, weight);
    node.style.fontFamily = family;
    node.style.fontWeight = w;
    const axes = kind === "text" ? null : roleAxes(this.layout, role);
    if (axes) for (const problem of C.fontLacks(role, kind, axes)) this.warn("font", problem);
    this.noteChars(role, slot, text);
    return node;
  }

  // Keep which characters of a text the file that draws it does not have, for sayLacking. The page itself borrows them from another font.
  noteChars(role, slot, text) {
    const lacking = C.charsLacking(text, roleChars(this.layout, role)?.[slot] ?? null), key = role + "\0" + slot;
    if (!lacking.length) return;
    if (!this.lacks.has(key)) this.lacks.set(key, { role, slot, chars: new Set() });
    for (const char of lacking) this.lacks.get(key).chars.add(char);
  }

  // One sentence per file for the characters the words of the field use and it does not have.
  sayLacking() {
    for (const { role, slot, chars } of this.lacks.values()) this.warn("font", C.lackingSentence(role, slot, [...chars]));
  }

  // A tab is as wide as the blank that is drawn for it.
  measure(role, weight) {
    return (kind, text, px) => {
      const { family, weight: w } = this.face(role, kind, weight);
      return widthAt1(family, w, text.replace(/\t/g, " ")) * px;
    };
  }

  // ----- icons -----
  // A number or X of a cost. The letters stand in the middle by what is seen of them, not by their line.
  disc(label, look = NUMBER) {
    const { rim, face, ink: letters } = look, role = Object.keys(this.layout.fonts)[0] ?? "body", { slot, family } = this.face(role, "text", 800);
    if (look === NUMBER) this.noteChars(role, slot, label);             // the mark for a missing icon is not on the finished card
    pen ??= document.createElement("canvas").getContext("2d");
    pen.font = `800 100px ${family}`;
    const ink = pen.measureText(label), size = Math.min(62, 76 / (widthAt1(family, 800, label) || 1)) / 100;
    const x = 50 - (ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) / 2 * size;
    const y = 50 + (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2 * size;
    const make = (tag, attributes) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      return node;
    };
    const svg = make("svg", { viewBox: "0 0 100 100" }), text = make("text", { x, y, fill: letters, "font-size": size * 100 });
    text.style.fontFamily = family;
    text.style.fontWeight = 800;
    text.textContent = label;
    svg.append(make("circle", { cx: 50, cy: 50, r: 50, fill: rim }), make("circle", { cx: 50, cy: 50, r: 42, fill: face }), text);
    return svg;
  }

  // An icon or a number disc, or a red mark (reported) when there is no such icon.
  icon(name) {
    if (/^([0-9]+|X)$/.test(name)) return this.disc(name);
    const url = this.pictures.iconUrl(name);
    if (!url) { this.warn("icon", `no icon named "${name}"`); return this.disc("?", UNKNOWN); }
    return this.image(url, "contain");
  }

  image(url, fit) {
    const img = el("img");
    img.alt = "";
    img.decoding = "sync";              // a draft is drawn anew at every change and must not flicker
    img.draggable = false;
    img.src = url;
    img.style.objectFit = fit;
    return img;
  }

  // ----- text -----
  unit([kind, text], role, weight) {
    if (kind === "icon") {
      const icon = this.icon(text);
      icon.classList.add("itl-card-icon");
      return icon;
    }
    const shown = text.replace(/\t/g, " ");
    return this.setFace(el("span", "", shown), role, kind, weight, shown);
  }

  // One line of plain text in a part of a field.
  cell(root, text, x, w, h, top, start, role, colour, { kind = "text", weight = null, align = "left" } = {}) {
    const words = splitWords(text).join(" ");
    if (!words) return;
    if (w <= 0) { this.warnText("is too long for its box"); return; }
    const room = w * (1 - 2 * NARROWER), measure = this.measure(role, weight);
    const [px, shrunk] = this.isQuick ? [start] : C.fitLine(words, room, start, (_, t, p) => measure(kind, t, p));
    if (!this.isQuick && measure(kind, words, px) > room) this.warnText("is too long for its box");
    else if (shrunk) this.warnText("had to shrink a lot");
    const line = this.place(this.setFace(el("div", "itl-card-line", words), role, kind, weight, words), x + w * NARROWER, top, room, h);
    Object.assign(line.style, { fontSize: this.px(px), lineHeight: this.px(h), textAlign: align, color: css(colour) });
    root.append(line);
  }

  text(root, w, h) {
    const f = this.field, align = f.align || "left";
    const pad = align === "center" ? 0 : Math.min(h * LINE_PAD, w * LINE_PAD_MOST);
    this.cell(root, this.shownText(), pad, w - 2 * pad, h, 0, h * (f.scale ?? 0.62), this.role("body"), this.colour(),
      { kind: f.italic ? "italic" : "text", weight: f.weight, align });
  }

  textblock(root, w, h) {
    const f = this.field, text = this.shownText(), paragraphs = C.splitParagraphs(text);
    if (!paragraphs.length || !C.strip(text)) return;
    const role = this.role("body"), pad = BLOCK_PAD * this.size[0], side = pad + w * NARROWER;
    const room = w - 2 * side, high = h - 2 * pad;
    if (room <= 0 || high <= 0) { this.warnText("is too long for its box"); return; }
    const block = this.place(el("div", "itl-card-block"), side, pad, room, high);
    block.style.height = "auto";
    block.style.textAlign = ["center", "right"].includes(f.align) ? f.align : "left";
    block.style.color = css(this.colour());
    this.setFace(block, role, "text", f.weight);
    const before = this.warnings.length;
    // What stands together is one element that does not wrap; the spaces between are the only places to break a line.
    const groups = paragraphs.map((paragraph, i) => {
      const p = el("div");
      if (i) {
        p.style.marginTop = C.paragraphGap(paragraph, 1) + "em";
        if (paragraph.flavour) {
          const rule = el("div");
          Object.assign(rule.style, { position: "absolute", opacity: 0.4, borderTop: `${Math.max(1, 2 * this.scale)}px solid`,
            left: this.px(w * 0.3 - side), width: this.px(w * 0.4), top: -C.paragraphGap(paragraph, 1) / 2 + "em" });
          p.append(rule);
        }
      }
      block.append(p);
      return C.wordGroups(paragraph.runs).map((group) => {
        const [kind, last] = group.at(-1), space = kind === "icon" ? "" : last.slice(C.stripEnd(last, " \t").length);
        const box = el("span", "itl-card-together");
        const inked = space ? [...group.slice(0, -1), [kind, last.slice(0, last.length - space.length)]] : group;
        box.append(...inked.filter(([, t]) => t).map((unit) => this.unit(unit, role, f.weight)));
        const gap = space ? this.unit([kind, space], role, f.weight) : null;
        p.append(box, ...(gap ? [gap] : []));
        return { box, gap };
      });
    });
    root.append(block);
    if (this.isQuick) {                 // at the smallest size, from the top; the box hides what is too much
      block.style.fontSize = this.px(f.min ?? Math.min(14, f.max ?? 30));
      return;
    }
    const known = JSON.stringify([text, block.style.fontFamily, block.style.fontWeight, room, high, this.scale, f.max, f.min]);
    const fitted = this.fitBlock(block, groups, room, high, sizes.get(known));
    if (sizes.size > 1000) sizes = new Map();
    sizes.set(known, fitted);
    if (fitted.px === null) {                                   // it comes first, as in Python: what the units miss is found later there
      const found = this.warnings.splice(before);
      this.warnText("is too long for its box");
      this.warnings.push(...found);
    }
    groups.forEach((group) => this.noLoneWord(group, room));
    const height = block.getBoundingClientRect().height / this.scale;
    block.style.top = this.px(pad + Math.max(0, (high - height) / 2));
  }

  // Sets the block to the largest size at which it fits, as fit_block of card_core.py: first with every group whole, then with the
  // ones that are too wide broken between their parts. Gives { px, isTorn }: the size, or null when nothing fits (the block is at
  // its smallest then), and whether it is the second case. With `kept`, what it gave for the same text before, nothing is searched.
  fitBlock(block, groups, room, high, kept = null) {
    const f = this.field, most = f.max ?? 30, low = f.min ?? Math.min(14, most), top = Math.max(most, low);
    const all = groups.flat().map((g) => g.box), width = (node) => node.getBoundingClientRect().width / this.scale;
    const setSize = (px) => { block.style.fontSize = this.px(px); };
    if (kept && !kept.isTorn) { setSize(kept.px ?? low); return kept; }
    // The sizes by their number, from the top down. The first is just above the size at which one line alone fills the box, and never
    // above the box height; the last is the smallest.
    const sizeAt = (n) => Math.max(low, top - n * BLOCK_STEP);
    const first = Math.max(0, Math.floor((top - high / C.LINE_HEIGHT) / BLOCK_STEP) - 1, Math.ceil((top - high) / BLOCK_STEP));
    let last = Math.max(first, Math.ceil((top - low) / BLOCK_STEP));
    while (sizeAt(last) > low) last++;
    // The largest size that fits, of the ones from `from` to `to`, or null. It is searched by halves, because every size that is tried
    // makes the browser lay out the page. That needs heights that only grow with the size, and those of lines with icons do not: a
    // browser rounds where a letter ends, so an icon can reach out of its line at 3.1 px and not at 3.4 px. So the halves are searched
    // with "bare" lines, as high as their letters alone. The real lines are never lower: from the size found there on, the first at
    // which they fit is the one.
    const search = (from, to, widest) => {
      const isFit = (n) => {
        if (widest * sizeAt(n) > room) return false;
        setSize(sizeAt(n));
        return block.getBoundingClientRect().height <= high * this.scale + 0.25;
      };
      block.classList.add("itl-card-bare");
      const isTop = isFit(from);                            // a short text, as most are
      let above = isTop ? from - 1 : from, best = isTop ? from : isFit(to) ? to : to + 1;
      while (best <= to && best - above > 1) {
        const n = Math.floor((above + best) / 2);
        if (isFit(n)) best = n; else above = n;
      }
      block.classList.remove("itl-card-bare");
      while (best <= to && !isFit(best)) best++;
      return best <= to ? sizeAt(best) : null;
    };
    setSize(100);                       // widths grow with the size, so one look at them is enough
    const wide = all.map((box) => width(box) / 100), widest = Math.max(...wide);
    if (widest * low <= room) {         // no group has to be broken, whatever the height says
      const px = search(first, last, widest);
      if (px === null) setSize(low);
      return { px, isTorn: false };
    }

    const parts = all.map((box) => [...box.childNodes]);
    const widestPart = Math.max(...parts.flat().map((part) => (part.classList.contains("itl-card-icon") ? C.ICON_ADVANCE : width(part) / 100)));
    const isTornAt = (i, px) => wide[i] * px > room && parts[i].length > 1, tornAt = (n) => all.filter((_, i) => isTornAt(i, sizeAt(n))).length;
    const tear = (px) => all.forEach((box, i) => {
      const isTorn = isTornAt(i, px);
      box.classList.toggle("itl-card-torn", isTorn);
      box.replaceChildren(...parts[i].flatMap((part, k) => (isTorn && k ? [el("wbr"), part] : [part])));
    });
    if (kept) { tear(kept.px ?? low); setSize(kept.px ?? low); return kept; }
    // A smaller size breaks fewer groups, and a whole group can need a line more than a broken one: here a text can fit at one size
    // and not at a smaller one. So the sizes that break the same groups are searched by themselves, the largest ones first.
    for (let from = first; from <= last;) {
      let to = from, end = last;
      const torn = tornAt(from);
      while (to < end) {
        const n = Math.ceil((to + end) / 2);
        if (tornAt(n) === torn) to = n; else end = n - 1;
      }
      tear(sizeAt(to));
      const px = search(from, to, widestPart);
      if (px !== null) return { px, isTorn: true };
      from = to + 1;
    }
    tear(low);
    setSize(low);
    return { px: null, isTorn: true };
  }

  // No word alone on the last line: the last word of the line before comes down to it.
  noLoneWord(group, room) {
    if (group.length < 3 || group.some((g) => g.box.classList.contains("itl-card-torn"))) return;
    const [before, previous, last] = group.slice(-3), topOf = (g) => g.box.getBoundingClientRect().top;
    if (topOf(last) - topOf(previous) < 1 || topOf(previous) - topOf(before) >= 1) return;
    const both = el("span", "itl-card-together");
    previous.box.before(both);
    both.append(previous.box, previous.gap, last.box);
    if (both.getBoundingClientRect().width > room * this.scale) both.replaceWith(...both.childNodes);
  }

  // ----- the other kinds -----
  picture(root, w, h) {
    const f = this.field, column = f.takes || "", name = C.strip(C.fieldText(f, this.card)), fill = f.fit === "fill";
    const url = this.pictures.url(column, name);
    if (!url) {
      if (name) this.warn("picture", `"${name}" is not in the ${column === "frame" ? "frames" : "art"} folder`);
      else if (!fill) this.warn("picture", `no picture for "${column || "picture"}"`);
      if (fill) return;
      const none = el("div", "itl-card-nopic", "no picture yet");
      none.style.fontSize = this.px(Math.min(24, h * 0.3));
      root.append(none);
    } else {
      const img = this.place(this.image(url, fill ? "fill" : "cover"), 0, 0, w, h), problem = fill ? "" : C.placeProblem(f, this.card, this.layout);
      if (problem) this.warn("place", problem);           // it has its picture: no "picture" is missing
      if (!fill) placeImage(img, C.placeOf(f, this.card, this.layout));
      root.append(img);
    }
    const line = f.lineW ?? 1.5;
    if (f.line && line) root.style.boxShadow = `0 0 0 ${this.px(Math.max(1, Math.round(line)))} ${css(C.parseColour(f.line))}`;
  }

  icons(root, w, h) {
    const runs = C.parseRuns(this.shownText());
    const names = runs.filter(([kind]) => kind === "icon").map(([, name]) => name);
    const loose = splitWords(runs.filter(([kind]) => kind !== "icon")
      .map(([, text]) => text.replace(/\{[ \t\u00a0]*\}/g, " ").replace(/[{}]/g, " ")).join(" ")).join(" ");
    if (loose) this.warn("icon", `"${loose}" is not in braces - write an icon as {ember}, a number as {3}`);
    if (!names.length) return;
    let d = h * 0.92, gap = d * 0.08, total = names.length * d + (names.length - 1) * gap;
    if (total > w) [d, gap, total] = [d * w / total, gap * w / total, w];
    let x = { right: w - total, center: (w - total) / 2 }[this.field.align] ?? 0;
    for (const name of names) {
      root.append(this.place(this.icon(name), x, (h - d) / 2, d, d));
      x += d + gap;
    }
  }

  statbar(root, w, h) {
    const f = this.field, grey = [51, 51, 51, 255], value = C.strip(this.shownText()), part = C.statPart(value);
    if (part === null && value) this.warnText("is not a number from 0 to 100", "value");
    const role = this.role("sans", "body"), labelW = w * 0.34, numberW = w * 0.14, gap = w * 0.03;
    this.cell(root, f.label || "", 0, labelW, h, 0, h * 0.5, role, grey, { weight: C.BOLD_WEIGHT });
    this.cell(root, value, w - numberW, numberW, h, 0, h * 0.5, role, grey, { weight: C.BOLD_WEIGHT, align: "right" });
    const trackW = Math.round(w - labelW - numberW - 2 * gap), trackH = Math.max(1, Math.round(h * 0.46));
    if (trackW <= 0) return;
    const track = this.place(el("div"), Math.round(labelW + gap), Math.floor((h - trackH) / 2), trackW, trackH);
    const bar = this.place(el("div"), 0, 0, Math.round(trackW * (part ?? 0)), trackH);
    Object.assign(track.style, { background: "#00000022", borderRadius: this.px(trackH / 2), overflow: "hidden" });
    Object.assign(bar.style, { background: css(this.colour("#777777")), borderRadius: this.px(trackH / 2) });
    track.append(bar);
    root.append(track);
  }

  list(root, w, h) {
    const f = this.field, rows = splitLines(this.shownText()).filter((row) => C.strip(row));
    if (!rows.length) return;
    const colour = this.colour(), role = this.role("body"), cols = listCols(f), measure = this.measure(role, f.weight);
    const rowH = h / rows.length, px = h / Math.max(2, rows.length) * 0.3;
    rows.forEach((row, i) => {
      const top = i * rowH, cells = row.split("|").map(C.strip);
      if (cells.slice(3).some(Boolean)) this.warnText("has a row with more than three cells", "value");
      const units = C.wordGroups(C.parseRuns(cells[0])).flat(), room = cols[0] * w * (1 - 2 * NARROWER);
      const [size, shrunk] = this.isQuick ? [px] : C.fitLine(cells[0], room, px, (_, t, p) => C.lineWidth(units, p, measure));
      if (!this.isQuick && C.lineWidth(units, size, measure) > room) this.warnText("is too long for its box");
      else if (shrunk) this.warnText("had to shrink a lot");
      const line = this.place(this.setFace(el("div", "itl-card-line"), role, "text", f.weight), 0, top, w, rowH);
      Object.assign(line.style, { fontSize: this.px(size), lineHeight: this.px(rowH), color: css(colour) });
      line.append(...units.map((unit) => this.unit(unit, role, f.weight)));
      root.append(line);
      this.cell(root, cells[1] ?? "", cols[0] * w, cols[1] * w, rowH, top, px, role, colour, { weight: C.BOLD_WEIGHT });
      this.cell(root, cells[2] ?? "", (cols[0] + cols[1]) * w, cols[2] * w, rowH, top, px * 1.3, role, colour, { weight: 800, align: "right" });
      if (i) {
        const rule = this.place(el("div"), 0, top, w, 1);
        rule.style.background = "#00000033";
        root.append(rule);
      }
    });
  }

  shape(root) {
    const f = this.field, fill = C.pick(f.fillBy, this.card, f.fill || (f.fillBy ? "#555555" : ""));
    if (fill) root.style.background = cssFill(fill);
    root.style.backgroundOrigin = "border-box";
    const line = f.borderW ?? 2;
    if (f.border && line) root.style.border = `${this.px(Math.max(1, Math.round(line)))} solid ${css(C.parseColour(f.border))}`;
    root.style.borderRadius = this.px((f.radius ?? 0) / 100 * this.size[0]);
  }

  // ----- the whole card -----
  drawField(root, field) {
    this.field = field;
    this.lacks = new Map();
    const [cardW, cardH] = this.size, [x, y, w, h] = field.box;
    if (w <= 0 || h <= 0) { this.warnMissing("is too long for its box"); return; }
    if (w * h > MAX_FIELD_AREA || Math.max(...field.box.map(Math.abs)) > 100) {
      this.warn("layout", `The box of the field "${field.name || field.takes || field.kind}" is far `
        + "bigger than the card - its numbers are parts of the card, 0 to 1.");
      return;
    }
    const left = Math.round(x * cardW), top = Math.round(y * cardH);
    const width = Math.round((x + w) * cardW) - left, height = Math.round((y + h) * cardH) - top;
    if (width <= 0 || height <= 0) { this.warnMissing("is too long for its box"); return; }
    const box = this.place(el("div", "itl-card-field"), left, top, width, height);
    root.append(box);
    this[field.kind](box, width, height);
    this.sayLacking();
    const turn = (field.rotate ?? 0) % 360;
    let reachX = 0, reachY = 0;                             // how far the turned box reaches out of the straight one
    if (turn) {
      box.style.transform = `rotate(${turn}deg)`;
      const [sin, cos] = [Math.abs(Math.sin(turn * Math.PI / 180)), Math.abs(Math.cos(turn * Math.PI / 180))];
      reachX = (width * cos + height * sin - width) / 2;
      reachY = (width * sin + height * cos - height) / 2;
    }
    if (left - reachX >= cardW || top - reachY >= cardH || left + width + reachX <= 0 || top + height + reachY <= 0) {
      this.warnMissing("lies outside the card", "layout");
      box.remove();
    }
  }
}

/**
 * Draw the draft of a card into `root`, `width` pixels wide, and give what is wrong with it: [{ field, kind, message }]
 * as render_card of nodes/card_draw.py. `layout` comes from readLayout. `pictures` is { url(column, name), iconUrl(name) }.
 * The fonts should be loaded before (loadFonts), or the letters are those of the browser until the next drawing.
 * `quick` is for the small pictures of a list, where no text can be read: no text size is searched for and no text is
 * checked. A text block is set at its smallest size, a line at its first one, and what does not fit is hidden.
 */
export function drawCard(root, layout, card, width, pictures, { quick = false } = {}) {
  makeStage();
  if (measuredWith !== fontsNow()) [widths, sizes, measuredWith] = [new Map(), new Map(), fontsNow()];
  const job = new Draft(layout, card, width, pictures, quick);
  const sheet = el("div", "itl-card-draft");
  const look = { width: width + "px", height: job.px(job.size[1]), background: cssFill(layout.background),
    borderRadius: job.px(layout.size.corner_mm / 25.4 * 300) };
  Object.assign(sheet.style, look);
  stage.append(sheet);
  try {
    for (const field of layout.fields) if (C.fieldShown(field, card)) job.drawField(sheet, field);
    root.classList.add("itl-card-draft");
    Object.assign(root.style, look);
    root.replaceChildren(...sheet.childNodes);
  } finally { sheet.remove(); }
  return job.warnings;
}
