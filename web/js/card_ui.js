/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * What the card nodes share on the page: elements and styles, pop-overs and small questions, the status line, inputs for
 * typed numbers, the files under ComfyUI's user folder (its userdata API), the files the pack ships under web/cards/, the fonts of a
 * layout (the pack's and the user's own), and the file bar (New, Open, Save, Save as, Import, Export, JSON), used for layouts and for decks.
 */
import * as C from "./card_core.js";
const { app } = window.comfyAPI.app;

// ---------- elements and styles ----------
/** Anything that comes from a file as text for the page. An object is none: it may not even let itself be turned into one. */
export const textOf = (value) => (["string", "number", "boolean"].includes(typeof value) ? String(value) : "");

export function el(tag, cls, text, title) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = textOf(text);
  if (title) e.title = textOf(title);
  if (tag === "button") e.type = "button";
  return e;
}

export function injectStyle(id, css) {
  if (document.getElementById(id)) return;
  const s = document.createElement("style");
  s.id = id;
  s.textContent = css;
  document.head.append(s);
}

const FONT = `-apple-system,"Segoe UI",Roboto,sans-serif`;
injectStyle("itl-card-ui-style", `
  .itl-card-btn{background:#222;border:1px solid #555;color:#ddd;border-radius:6px;padding:4px 7px;cursor:pointer;
    font:11.5px/1.4 ${FONT};white-space:nowrap}
  .itl-card-btn:hover{background:#2c2c2c;border-color:#777}
  .itl-card-btn:disabled{opacity:.4;cursor:default}
  input.itl-card-number.bad{border-color:#ff6060!important;background:#3a2020!important}
  .itl-card-hint{color:#999;font-size:11.5px;line-height:1.4}
  .itl-card-hint code{background:#333;padding:1px 4px;border-radius:3px;font:11px Consolas,monospace}
  .itl-card-status{min-height:18px;font:12px/1.5 ${FONT};color:#8a8a8a;overflow-wrap:anywhere}
  .itl-card-status[data-kind=ok]{color:#8fd18f}.itl-card-status[data-kind=warn]{color:#e0a030}
  .itl-card-status[data-kind=error]{color:#ff8080}
  .itl-card-pop{position:fixed;z-index:10000;box-sizing:border-box;max-height:min(560px,80vh);overflow:auto;padding:10px;
    background:#2b2b2b;border:1px solid #666;border-radius:9px;box-shadow:0 8px 28px #000a;color:#ddd;font:12.5px/1.4 ${FONT}}
  .itl-card-pop-head{font-weight:600;color:#eee;margin:8px 0 4px}
  .itl-card-pop-head:first-child{margin-top:0}
  .itl-card-pop-foot{margin-top:8px;padding-top:7px;border-top:1px solid #444}
  .itl-card-pop-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;justify-content:flex-end}
  .itl-card-pop input{width:100%;box-sizing:border-box;margin-top:7px;background:#1e1e1e;color:#e6e6e6;
    border:1px solid #4b4b4b;border-radius:5px;padding:5px 7px;font:13px ${FONT}}
  .itl-card-pop input:focus{outline:none;border-color:#e0a030}
  .itl-card-item{display:flex;gap:9px;align-items:center;padding:5px 6px;border-radius:6px;cursor:pointer}
  .itl-card-item:hover,.itl-card-item:focus-visible{background:#3a3a3a;outline:none}
  .itl-card-item.on{outline:1px solid #e0a030}
  .itl-card-item-pic{position:relative;flex:none;width:40px;min-height:40px;display:flex;align-items:center;justify-content:center}
  .itl-card-item-text{flex:1;min-width:0}
  .itl-card-item-text b{display:block;font:12.5px/1.4 Consolas,monospace;color:#eee;overflow-wrap:anywhere}
  .itl-card-item-text span{color:#999;font-size:11.5px}
  .itl-card-bin{flex:none;background:none;border:0;color:#999;cursor:pointer;font:12px ${FONT};padding:3px 5px}
  .itl-card-bin:hover,.itl-card-bin.sure{color:#ff8080}
  .itl-card-files{display:flex;flex:1;min-width:0;flex-wrap:wrap;align-items:center;gap:4px 5px}
  .itl-card-file{flex:1 1 200px;min-width:0;display:flex;align-items:baseline;gap:7px;font:12.5px/1.4 Consolas,monospace;color:#eee}
  .itl-card-file span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .itl-card-file i{flex:none;font:11px ${FONT};color:#e0a030}
  .itl-card-file-btns{display:flex;flex-wrap:wrap;gap:4px}
  .itl-card-modal{position:fixed;inset:0;z-index:10001;background:#000a;display:flex;align-items:center;justify-content:center;
    font:13px/1.4 ${FONT};color:#ddd}
  .itl-card-modal>div{background:#252525;border:1px solid #666;border-radius:10px;width:min(780px,92vw);max-height:86vh;
    display:flex;flex-direction:column}
  .itl-card-modal-head{display:flex;gap:10px;align-items:center;padding:10px 12px;border-bottom:1px solid #3a3a3a}
  .itl-card-modal-head .itl-card-hint{margin-right:auto;overflow-wrap:anywhere}
  .itl-card-modal pre{margin:0;padding:12px;overflow:auto;font:12px/1.45 Consolas,monospace;color:#cfe3cf;user-select:text}
`);

// ---------- what the pack ships ----------
/** The URL of a file under web/cards/. */
export const assetUrl = (rel) => new URL("../cards/" + rel.split("/").map(encodeURIComponent).join("/"), import.meta.url).href;

// The files of a folder there as [{ name, text }], read once. What fails throws an Error, and the next call tries again.
function shipped(folder, names) {
  let kept = null;
  const read = () => Promise.all(names.map(async (name) => {
    const answer = await fetch(assetUrl(`${folder}/${name}.json`));
    if (!answer.ok) throw new Error(`${name}.json of the pack could not be read (${answer.status}).`);
    return { name, text: await answer.text() };
  }));
  return () => (kept ??= read().catch((e) => { kept = null; throw e; }));
}
export const starterLayouts = shipped("layouts", C.STARTERS);
export const starterDecks = shipped("decks", C.STARTER_DECKS);

// ---------- fonts ----------
const FONTS_DIR = "itl/cards/fonts";     // of the user's own ones, in ComfyUI's user folder
const LIST_REST = 5000;                 // ms until the page looks again for a font that a layout names and that was not there
let ownFonts = new Map();               // the user's font files in code point order -> the size and the date of each
let listedAt = -Infinity, listing = null, lookAgain = 0;        // when their folder was read last, the reading that is under way, and the next one
// Font file -> { stamp, family, axes, chars, face, ready, lostAt }. axes are its fontAxes, null for a file that cannot be used, and
// chars its fontChars, null when they are not known; both are undefined until the file is loaded. A file that was replaced is loaded under another family, so nothing measured with the old one counts for it.
const loaded = new Map();
let ownLoads = 0;
let looks = new Map();                  // the files of a role in a layout -> the ones it draws with now
let fontTurn = 0;                       // counts every change of what the roles draw with
const notFound = new Set();             // the font files that a layout named and loadFonts did not find, until it finds them
const followers = new Set();

/** A number that is another one after every change of the fonts: what was measured before counts no more. */
export const fontsNow = () => fontTurn;

/** Call `run` when a font file of the user came, went or was replaced: every card has to be drawn again. Gives a function that ends it. */
export function onFontsChanged(run) {
  followers.add(run);
  return () => followers.delete(run);
}

function forgetLooks() { looks = new Map(); fontTurn++; }

function tellFollowers() {
  for (const run of [...followers]) try { run(); } catch (e) { console.error("[ITL Card Maker]", e); }
}

const presentFonts = () => [...C.PACK_FONTS, ...ownFonts.keys()];

// Reads the folder of the user's fonts and gives whether it has changed since the last time.
function listFonts() {
  listing ??= (async () => {
    const isFirst = listedAt === -Infinity;
    try {
      const found = (await app.api.listUserDataFullInfo(FONTS_DIR)).map((f) => [f.path.replace(/\\/g, "/"), `${f.size} ${f.modified}`]);
      // One with the name of a pack font is left out, as in a run: both draw with the pack's.
      const now = new Map(found.filter(([name]) => C.fontFileOk(name) && !C.sameFont(C.PACK_FONTS, name)).sort(([a], [b]) => C.compareText(a, b)));
      const isOther = now.size !== ownFonts.size || [...now].some(([name, stamp]) => ownFonts.get(name) !== stamp);
      ownFonts = now;
      if (isOther) forgetLooks();
      if (isOther && !isFirst) setTimeout(tellFollowers, 0);
      return isOther && !isFirst;
    } catch (e) { throw new Error(`The folder ${FONTS_DIR} could not be read (${e.message}).`); } finally {
      listedAt = performance.now();
      listing = null;
    }
  })();
  return listing;
}

/** Look into the folder of the user's fonts now, for one that came, went or was replaced there by hand. */
export const lookForFonts = () => listFonts().catch((e) => console.warn("[ITL Card Maker]", e.message));

/** Whether a font that a layout on this page named was not there when it was loaded last. */
export const isFontMissing = () => notFound.size > 0;

/** Try the fonts again that could not be fetched, without waiting: the server may be back. */
export function retryFonts() {
  const lost = [...loaded].filter(([, font]) => font.lostAt).map(([file]) => file);
  for (const file of lost) loaded.delete(file);
  if (!lost.length) return;
  forgetLooks();
  tellFollowers();
}

/** The names of the user's font files, read anew. It throws an Error with a sentence when that fails. */
export async function userFonts() {
  await listFonts();
  return [...ownFonts.keys()];
}

async function fontBytes(file, isPack) {
  const answer = isPack ? await fetch(assetUrl("fonts/" + file)) : await app.api.getUserData(`${FONTS_DIR}/${file}`, { cache: "no-store" });
  if (!answer.ok) throw new Error(`${answer.status}`);
  return answer.arrayBuffer();
}

function loadFont(file) {
  const isPack = C.PACK_FONTS.includes(file), stamp = isPack ? "" : ownFonts.get(file), known = loaded.get(file);
  const isToTry = known?.lostAt && performance.now() - known.lostAt > LIST_REST;                // it could not be fetched; the server may be back
  if (known && known.stamp === stamp && !isToTry) return known.ready;
  const font = { stamp, family: `itl-card-${isPack ? file.replace(/\.[^.]*$/, "") : `own-${++ownLoads}`}`, axes: undefined };
  loaded.set(file, font);
  font.ready = (async () => {
    let axes = null, chars = null;
    try {
      const bytes = await fontBytes(file, isPack).catch((e) => { font.lostAt = performance.now(); throw e; }), data = new Uint8Array(bytes);
      axes = C.fontAxes(data);
      chars = C.fontChars(data);
      // One family per file, for every weight: a variable font then gets the weight that is asked for.
      if (axes) font.face = await new FontFace(font.family, bytes, { weight: "1 1000" }).load();
    } catch { axes = chars = null; }
    if (loaded.get(file) !== font) return;                  // replaced again meanwhile
    Object.assign(font, { axes, chars });
    if (known?.face) document.fonts.delete(known.face);
    if (font.face) document.fonts.add(font.face);
    forgetLooks();
  })();
  return font.ready;
}

/**
 * What a role of a layout names and what of it is there: [{ slot, file, name, lack }] for every one of FONT_SLOTS. `file` is what the
 * layout says, `name` the same as its folder spells it; `lack` is "missing", "cannot be read", or "".
 */
export function roleSlots(files) {
  const found = C.roleFiles(files, presentFonts()), missing = new Map(found.missing);
  return C.FONT_SLOTS.map((slot) => {
    const file = files[slot] ?? "", name = file && !missing.has(slot) ? found[slot] : file;
    return { slot, file, name, lack: missing.has(slot) ? "missing" : file && loaded.get(name)?.axes === null ? "cannot be read" : "" };
  });
}

/**
 * Load the font files of a layout, the pack's and the user's. Resolves when all are there or known to be missing, with the missing ones:
 * { missing: [{ role, slot, file, lack }] }. Their roles are drawn with the files that roleFiles of web/js/card_core.js gives.
 */
export async function loadFonts(layout) {
  if (C.missingFonts(layout, presentFonts()).length) {
    const rest = listedAt + LIST_REST - performance.now();
    if (rest <= 0) await lookForFonts();
    else lookAgain ||= setTimeout(() => { lookAgain = 0; lookForFonts(); }, rest);                     // what is new there then is told to the followers
  }
  const roles = Object.entries(layout.fonts), present = presentFonts();
  const files = roles.flatMap(([, named]) => { const found = C.roleFiles(named, present); return C.FONT_SLOTS.map((slot) => found[slot]); });
  await Promise.all([...new Set(files)].filter(Boolean).map(loadFont));
  const slots = roles.flatMap(([role, named]) => roleSlots(named).map(({ slot, file, lack }) => ({ role, slot, file, lack }))), missing = slots.filter(({ lack }) => lack);
  for (const { file, lack } of slots) if (lack) notFound.add(file); else notFound.delete(file);
  if (missing.some(({ slot }) => slot === "regular")) await loadFont(C.FALLBACK_FONT);
  return { missing };
}

// The files a role draws with now, by slot, "" for none; null for a role that is not among the fonts of the layout.
function lookOf(layout, role) {
  if (!Object.hasOwn(layout.fonts, role)) return null;
  const files = layout.fonts[role], key = JSON.stringify(C.FONT_SLOTS.map((slot) => files[slot] ?? ""));
  if (!looks.has(key)) {
    if (looks.size > 500) looks = new Map();
    const { missing, ...found } = C.roleFiles(files, presentFonts());
    for (const slot of C.FONT_SLOTS) if (loaded.get(found[slot])?.axes === null) found[slot] = slot === "regular" ? C.FALLBACK_FONT : "";
    looks.set(key, found);
  }
  return looks.get(key);
}

/**
 * What draws a run of a role (its kind as parseRuns gives it): { slot, family, weight }, the file by its slot, its CSS font family, and the
 * weight that is set: bold words have at least 700. It is the one place that chooses the file, as Fonts.run_file of nodes/card_draw.py.
 */
export function runFile(layout, role, kind, weight = null) {
  const look = lookOf(layout, role), slot = C.runSlot(kind, weight, Boolean(look?.italic), Boolean(look?.bold)), font = look && loaded.get(look[slot]);
  const least = kind === "bold" || kind === "both" ? C.BOLD_WEIGHT : 0;
  return { slot, family: font ? `"${font.family}", serif` : "serif", weight: Math.max(least, weight || C.REGULAR_WEIGHT) };
}

/** The CSS font family of a role. Without an italic or bold file it is the one of the regular file. */
export const fontFamily = (layout, role, italic = false, weight = 400) => runFile(layout, role, italic ? "italic" : "text", weight).family;

/**
 * The axes of the files a role draws with, by slot, for fontLacks: null where it has none. Of a file that is not loaded yet nothing bad is
 * said. null for a role that is not among the fonts of the layout.
 */
export function roleAxes(layout, role) {
  const look = lookOf(layout, role);
  return look && Object.fromEntries(C.FONT_SLOTS.map((slot) => [slot, look[slot] ? loaded.get(look[slot])?.axes ?? [C.WEIGHT_AXIS] : null]));
}

/**
 * The characters of the files a role draws with, by slot, for charsLacking: null where it has no file, and for one that is not loaded yet or
 * whose characters are not known. null for a role that is not among the fonts of the layout.
 */
export function roleChars(layout, role) {
  const look = lookOf(layout, role);
  return look && Object.fromEntries(C.FONT_SLOTS.map((slot) => [slot, loaded.get(look[slot])?.chars ?? null]));
}

/** The sentence for a role that is not among the fonts of the layout (the one of nodes/card_draw.py), or "". */
export const missingRole = (layout, role) => (Object.hasOwn(layout.fonts, role) ? "" : `The font role "${role}" is not among the "fonts" of the card layout.`);

/** Whether ComfyUI runs with several users and this page is not the one whose fonts a run reads. */
export const isOtherUser = () => Boolean(app.api.user) && app.api.user !== "default";

/**
 * Keep a font file (a File) in the user's folder: { ok, name, error }. `mayOverwrite` is asked with the name of the file that is there
 * already, else in another case of the letters: Windows takes both for one. Without its yes nothing is written, and error is "".
 */
export async function storeFont(file, mayOverwrite = async () => true) {
  const shown = `"${C.quoted(file.name)}"`, refused = (error) => ({ ok: false, name: file.name, error }), refusal = C.fontRefusal(file.name, file.size);
  if (refusal) return refused(refusal);
  try {
    const bytes = await file.arrayBuffer();
    if (!C.fontAxes(new Uint8Array(bytes))) return refused(`${shown} is no TrueType or OpenType font (collections and web fonts are not taken).`);
    await new FontFace("itl-card-try", bytes).load();
  } catch { return refused(`${shown} cannot be read as a font.`); }
  try {
    const same = C.fontInPlace(await userFonts(), file.name), name = same || file.name;
    if (same && !await mayOverwrite(same)) return refused("");
    await app.api.storeUserData(`${FONTS_DIR}/${name}`, file, { overwrite: true, stringify: false, throwOnError: true });
    if (loaded.has(name)) loaded.get(name).stamp = null;    // also when the new file has the size and the date of the old one
    await listing?.catch(() => {});                         // one that began before the file was written
    if (!await listFonts().catch(() => false)) { forgetLooks(); tellFollowers(); }              // it is written, whatever becomes of the list
    return { ok: true, name, error: "" };
  } catch (e) { return refused(`${shown} could not be saved (${e.message}).`); }
}

// ---------- pop-over, questions, window, status line ----------
const GAP = 6, MARGIN = 8;              // between anchor and pop-over, and between pop-over and the edge of the window
let closeOpen = null;                   // closes the pop-over that is open: there is never a second one
const isShown = (anchor) => anchor.isConnected && anchor.getBoundingClientRect().width > 0;       // false: its node is gone

/**
 * A panel under `anchor` that holds `content`. It hangs on the page, not in the node, so the canvas zoom neither cuts
 * nor shrinks it, and it follows its anchor. A click outside or Escape closes it; `onClose` is called once.
 */
export function popover(anchor, content, width = 300, onClose = null) {
  closeOpen?.();
  const panel = el("div", "itl-card-pop");
  panel.style.width = width + "px";
  panel.append(content);
  panel.addEventListener("keydown", (e) => e.stopPropagation());      // ComfyUI's shortcuts are not meant for it
  document.body.append(panel);
  let frame = 0, closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("keydown", onKey, true);
    panel.remove();
    if (closeOpen === close) closeOpen = null;
    onClose?.();
  };
  const onDown = (e) => { if (!panel.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === "Escape") { claimKey(e); close(); } };
  const follow = () => {
    if (!isShown(anchor)) { close(); return; }
    const r = anchor.getBoundingClientRect();
    panel.style.left = Math.max(MARGIN, Math.min(r.left, window.innerWidth - width - MARGIN)) + "px";
    const height = panel.offsetHeight;
    const below = r.bottom + GAP + height <= window.innerHeight - MARGIN || r.top - GAP - height < MARGIN;
    const top = below ? Math.min(r.bottom + GAP, window.innerHeight - MARGIN - height) : r.top - GAP - height;
    panel.style.top = Math.max(MARGIN, top) + "px";
    frame = requestAnimationFrame(follow);
  };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("keydown", onKey, true);
  closeOpen = close;
  follow();
  return { close };
}

let questions = 0;                      // how many wait for an answer: there is one pop-over, so none or one
/** Whether a question is open. The keys of an editor rest until it is answered. */
export const isAsking = () => questions > 0;

/** A question with a button per answer. Gives the answer, or "" when it was closed without one. */
export function ask(anchor, question, answers) {
  return new Promise((resolve) => {
    const box = el("div"), row = el("div", "itl-card-pop-row");
    let given = "";
    const buttons = answers.map((answer) => {
      const b = el("button", "itl-card-btn", answer);
      b.addEventListener("click", () => { given = answer; pop.close(); });
      return b;
    });
    row.append(...buttons);
    box.append(el("div", "", question), row);
    const pop = popover(anchor, box, 300, () => { questions--; resolve(given); });
    questions++;
    buttons.at(-1)?.focus({ preventScroll: true });         // the harmless one: an Enter still held down does nothing
  });
}

/** Ask for a name. Gives what was typed, or null when it was closed or left empty. */
export function askName(anchor, question, proposal, yes = "Save") {
  return new Promise((resolve) => {
    const box = el("div"), input = el("input"), row = el("div", "itl-card-pop-row");
    let given = null;
    input.value = proposal;
    const done = () => { given = input.value.trim() || null; pop.close(); };
    const ok = el("button", "itl-card-btn", yes), cancel = el("button", "itl-card-btn", "Cancel");
    ok.addEventListener("click", done);
    cancel.addEventListener("click", () => pop.close());
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); done(); } });
    row.append(ok, cancel);
    box.append(el("div", "", question), input, row);
    const pop = popover(anchor, box, 300, () => { questions--; resolve(given); });
    questions++;
    input.focus({ preventScroll: true });
    input.select();
  });
}

async function copyText(text, pre) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* a page that is not on localhost or https */ }
  getSelection().selectAllChildren(pre);
  return document.execCommand("copy");
}

// A window over the page with a file as text. It goes when the node of its anchor goes.
function showText(anchor, title, path, text) {
  const back = el("div", "itl-card-modal"), box = el("div"), head = el("div", "itl-card-modal-head"), pre = el("pre", "", text);
  const copy = el("button", "itl-card-btn", "Copy"), shut = el("button", "itl-card-btn", "Close");
  let frame = 0;
  const close = () => { cancelAnimationFrame(frame); window.removeEventListener("keydown", onKey, true); back.remove(); };
  const watch = () => { if (isShown(anchor)) frame = requestAnimationFrame(watch); else close(); };
  const onKey = (e) => { if (e.key === "Escape") { claimKey(e); close(); } };
  copy.addEventListener("click", async () => { copy.textContent = (await copyText(text, pre)) ? "Copied" : "Press Ctrl+C"; });
  shut.addEventListener("click", close);
  back.addEventListener("pointerdown", (e) => { if (e.target === back) close(); });
  back.addEventListener("keydown", (e) => e.stopPropagation());
  window.addEventListener("keydown", onKey, true);
  head.append(el("b", "", title), el("span", "itl-card-hint", path), copy, shut);
  box.append(head, pre);
  back.append(box);
  document.body.append(back);
  shut.focus({ preventScroll: true });
  watch();
}

/** One line for what just happened. Kinds: "ok", "warn", "error", "". */
export function statusLine(parent) {
  const line = el("div", "itl-card-status");
  parent.append(line);
  return { say(text, kind = "") { line.textContent = text; line.dataset.kind = kind; } };
}

// ---------- typed numbers ----------
/**
 * An input for a number that takes effect while it is typed. A text that is no number, or none that is allowed, turns it
 * red and puts back what was there when it got the focus: "500" goes through "50", which is allowed. When it is left, a
 * refused text gives way to the number that counts.
 *
 *   read()          the number that counts now
 *   take(number)    uses one that is allowed
 *   parse(text)     -> the number, or null
 *   allowed(number) -> whether it can be taken
 *   format(number)  -> its text
 *   held()          what `take` changes: a value, or an object that `take` replaces (it is compared, not looked into)
 *   putBack(held)   sets that again
 *   done()          the input was left: one edit is over, and an editor keeps its step of undo
 *
 * Gives { el, show() }; show() writes the number that counts into it.
 */
export function numberField({ read, take, parse, allowed, format, held, putBack, done }) {
  const input = el("input", "itl-card-number");
  let before, last;                     // what is put back, and what this input left behind last
  input.inputMode = "decimal";
  const show = () => { input.value = format(read()); input.classList.remove("bad"); };
  input.addEventListener("focus", () => { before = last = held(); });
  input.addEventListener("input", () => {
    const value = parse(input.value), isGood = value !== null && allowed(value);
    input.classList.toggle("bad", !isGood);
    const now = held();
    if (now !== last) before = now;                         // something else has changed it meanwhile
    if (isGood) take(value);
    else if (now !== before) putBack(before);
    last = held();
  });
  input.addEventListener("blur", () => {
    if (input.classList.contains("bad")) show();
    done();
  });
  return { el: input, show };
}

// ---------- keys ----------
/** Whether an element takes typed text: every key pressed there belongs to it. */
export const isTextField = (e) => e instanceof HTMLElement
  && ((e.tagName === "INPUT" && e.type !== "checkbox") || e.tagName === "TEXTAREA" || e.isContentEditable);

const claimed = new WeakSet();

/**
 * Keep a key press for a card node: the browser and ComfyUI's shortcuts do not get it. ComfyUI's own undo listens
 * before any extension can, but acts one frame later; it is told then to leave this press alone. Where this ComfyUI does
 * not let itself be told, the press still reaches the editor.
 */
export function claimKey(e) {
  e.preventDefault();
  e.stopImmediatePropagation();
  claimed.add(e);
  try {
    const tracker = window.comfyAPI?.changeTracker?.ChangeTracker?.prototype, original = tracker?.undoRedo;
    if (typeof original !== "function" || original._itlCard) return;
    const undoRedo = async function (event, ...rest) {
      return claimed.has(event) ? true : original.call(this, event, ...rest);
    };
    undoRedo._itlCard = true;
    tracker.undoRedo = undoRedo;
  } catch { /* a ComfyUI whose undoRedo cannot be replaced */ }
}

// ---------- files in ComfyUI's user folder ----------
const withoutEnding = (name) => name.replace(/\.json$/i, "");

/** Files under ComfyUI/user/<user>/, through the userdata API. What fails throws an Error with a sentence. */
export const files = {
  /** The names of the .json files directly in a folder, without their ending, sorted; [] when there is no such folder. */
  async list(dir) {
    let found;
    try { found = await app.api.listUserDataFullInfo(dir); } catch (e) {
      throw new Error(`The folder ${dir} could not be read (${e.message}).`);
    }
    return found.map((f) => f.path.replace(/\\/g, "/")).filter((path) => !path.includes("/") && /\.json$/i.test(path))
      .map(withoutEnding).sort((a, b) => a.localeCompare(b));
  },
  /** The text of a file, or null when it is not there. */
  async read(path) {
    try {
      const answer = await app.api.getUserData(path, { cache: "no-store" });
      if (answer.status === 404) return null;
      if (answer.status !== 200) throw new Error(`${answer.status} ${answer.statusText}`.trim());
      return await answer.text();
    } catch (e) { throw new Error(`${path} could not be read (${e.message}).`); }
  },
  async write(path, text) {
    try {
      await app.api.storeUserData(path, text, { overwrite: true, stringify: false, throwOnError: true });
    } catch (e) { throw new Error(`${path} could not be saved (${e.message}).`); }
    return true;
  },
  async remove(path) {
    let why = "";
    try {
      const answer = await app.api.deleteUserData(path);
      if (!answer.ok && answer.status !== 404) why = `${answer.status} ${answer.statusText}`;
    } catch (e) { why = e.message; }
    if (why) throw new Error(`${path} could not be removed (${why}).`);
    return true;
  },
};

/** The files that are chosen in the file dialog of the browser; [] when it is closed. */
export function pickFiles(accept, isMultiple = true) {
  return new Promise((resolve) => {
    const input = el("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = isMultiple;
    input.addEventListener("change", () => resolve([...input.files]));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

function download(name, text) {
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- the file bar ----------
const ORIGINS = ["starter", "mine", "import", "new"];

// What a workflow says about the file of its node, as { name, origin, isNamed }. It can come from anyone: a name that is
// none for a file and an origin that is not known make it an import that has no name yet, so Save asks for one.
function recalled(state) {
  if (state == null) return { name: "untitled", origin: "new", isNamed: true };
  const { name, origin } = state;
  if (C.isSafeName(name) && ORIGINS.includes(origin)) return { name, origin, isNamed: true };
  const isText = typeof name === "string" || typeof name === "number";
  return { name: isText ? C.safeName(String(name)) : "untitled", origin: "import", isNamed: false };
}

/**
 * The file bar of a card node: the name of the open file with the mark "not saved", and New, Open, Save, Save as,
 * Import, Export, JSON. It knows files and names; what is in a file is the business of `opts`:
 *
 *   label          "layout" or "deck", used in the texts
 *   dir            the folder of the files, "itl/cards/layouts"
 *   starters       async () => [{ name, text }], shown first and read-only; () => [] for none. It may throw
 *   starterNames   their names, which no file of one's own can take; known also when the starters cannot be read
 *   current        () => the JSON text in the node now
 *   open           (text, name, origin) => void; origin: "starter" | "mine" | "import" | "new"
 *   blank          () => the JSON text New makes
 *   describe       (text) => the small second line in the Open list; throws an Error with a sentence for a text that is no
 *                  such file, and the list then says that it cannot be read
 *   preview        (text, element) => void, draws the small picture of an entry; optional
 *   importers      [{ label, hint, accept, read: (text, fileName) => ({ ok, text, name, error, said }) }]. The first one reads
 *                  the files the bar saves: nothing it refuses is opened or saved. said, optional, is () => a sentence that
 *                  the status line adds after the import.
 *   exporters      [{ label, hint, fileName: () => string, text: () => string, said: () => string }]; said, optional, is what
 *                  the status line says after it
 *   remember       (state) => void and
 *   recall         () => state: keeps { name, origin } with the node (node.properties)
 *   say            (text, kind) => void, the node's status line
 *   named          (text, name) => the text as the node holds it when its file has this name; only for a kind of file that
 *                  has its own name in it. It is what Save writes, and what the node's text is compared with
 *   saved          (name, before) => void, after Save or Save as has written the file: its name, and the one the bar showed
 *                  before; optional
 *   opened         () => void, after Open, New or an import has put another text into the node and the state is
 *                  remembered; optional
 *   mayImport      async (anchor) => false when the node's text should not be replaced by an import; optional
 *
 * Gives { el, name(), setName(name, origin), refresh(), reload(), importText(importer, text, fileName, anchor) }. Call
 * refresh() after every change of the text, and reload() after a workflow has put another text and another state into the
 * node. importText does what Import does with a file, for a text that comes from elsewhere; it gives true when it was taken.
 */
export function fileBar(opts) {
  const { label, dir, say, starterNames = [], named = (text) => text } = opts;
  const shownPath = (name) => `${dir}/${name}.json`;                  // for texts only
  // The path of a file. Everything that is read, written or removed goes through here, and nothing leaves the folder. A
  // file is written under a safe name only; one that is in the list is read and removed under the name it has.
  function path(name, isAllowed = C.isSafeName) {
    if (!isAllowed(name)) throw new Error(`"${name}" cannot be the name of a ${label} file.`);
    return shownPath(name);
  }
  let name = "untitled", origin = "new";
  let isNamed = true;           // false: nothing is written under this name (it came with a workflow or is an odd one of the
                                // list), so Save asks for one
  let saved = null;             // the text of the open file, as last opened or saved (see opts.named); null: there is no such file
  let known = false;            // false until `saved` has been looked up
  let mineOnDisk = null;        // the text of the open file as this node last read it into itself or wrote it; null: not
                                // since the workflow was loaded
  let turn = 0;                 // counts what was opened, so an answer that comes late does not count

  const bar = el("div", "itl-card-files"), file = el("div", "itl-card-file"), buttons = el("div", "itl-card-file-btns");
  const title = el("span"), mark = el("i", "", "\u25cf not saved");
  file.append(title, mark);
  bar.append(file, buttons);

  const isDirty = () => known && (saved === null || !C.sameJson(opts.current(), saved));
  function refresh() {
    title.textContent = `${name}.json`;
    title.title = origin === "starter" ? `A starter ${label} that comes with the pack. Save keeps a copy of your own.`
      : `ComfyUI's user folder: ${shownPath(name)}`;
    mark.hidden = !isDirty();
    mark.style.display = mark.hidden ? "none" : "";
  }
  function setState(newName, newOrigin, text) {
    turn++;
    [name, origin, isNamed, known, mineOnDisk] = [newName, newOrigin, C.isSafeName(newName), true, text];
    saved = text === null ? null : named(text, name);
    opts.remember({ name, origin });
    refresh();
  }
  const setName = (newName, newOrigin) => setState(C.safeName(newName), newOrigin, newOrigin === "import" ? null : opts.current());

  async function reload() {
    const mine = ++turn, inNode = opts.current();
    ({ name, origin, isNamed } = recalled(opts.recall()));
    [known, mineOnDisk] = [false, null];
    refresh();
    let text = null;
    try {
      if (origin === "starter") text = (await opts.starters()).find((s) => s.name === name)?.text ?? null;
      else if (origin === "mine") text = await files.read(path(name));
      else if (origin === "new") text = opts.blank();
    } catch { /* the file cannot be read now, so nothing says that the node's text is saved */ }
    if (mine !== turn) return;
    // A workflow brings its own text: a file that holds another one was never read into this node, so Save asks first.
    saved = text === null ? null : named(text, name);
    [known, mineOnDisk] = [true, text !== null && C.sameJson(inNode, saved) ? text : null];
    refresh();
  }

  // Asks before what is not saved would be lost. False: stay with it.
  async function mayLeave(anchor) {
    if (!isDirty()) return true;
    const answer = await ask(anchor, `${name}.json is not saved.`, ["Save", "Discard", "Cancel"]);
    return answer === "Save" ? save(anchor) : answer === "Discard";
  }
  function open(text, newName, newOrigin) {
    opts.open(text, newName, newOrigin);
    setState(newName, newOrigin, newOrigin === "import" ? null : text);
    opts.opened?.();
  }

  // ----- save -----
  // A job is one save: { anchor, text, turn }, the text in the node when it began. What it finds out or has written counts
  // only while its turn lasts: once something else has been opened, it writes nothing more and leaves the bar alone.
  const isOver = (job) => job.turn !== turn;
  async function write(job, newName) {
    if (isOver(job)) return false;
    const text = named(job.text, newName), before = name;
    await files.write(path(newName), text);
    if (isOver(job)) return false;
    setState(newName, "mine", text);
    say(`Saved: ${shownPath(newName)}`, "ok");
    opts.saved?.(newName, before);
    return true;
  }
  const mayOverwrite = async (job, question) => !isOver(job)
    && await ask(job.anchor, `${question} Overwrite it?`, ["Overwrite", "Cancel"]) === "Overwrite";
  const isStarter = (wanted) => starterNames.some((n) => n.toLowerCase() === wanted.toLowerCase());
  // Writes under a name, but asks when a file has it already (Windows takes "Duel" and "duel" for one name).
  async function writeAsNew(job, wanted) {
    const same = (await files.list(dir)).find((n) => n.toLowerCase() === wanted.toLowerCase());
    if (same && !await mayOverwrite(job, `${same}.json exists already.`)) return false;
    return write(job, same ?? wanted);
  }
  // Writes the open file, but asks when it is neither the one this node knows nor what is written: another node or program
  // has changed it, or the workflow brought a text of its own.
  async function writeAgain(job) {
    const own = name, there = await files.read(path(own));
    const isKnown = there === null || there === mineOnDisk || there === job.text;
    const why = mineOnDisk === null ? `holds another ${label} than this workflow.` : "was changed since you opened it.";
    if (!isKnown && !await mayOverwrite(job, `${own}.json ${why}`)) return false;
    return write(job, own);
  }
  async function writeUnderNewName(job) {
    const proposal = origin === "starter" ? `${name}-2` : origin === "new" ? `my-${label}` : C.safeName(name);
    const typed = await askName(job.anchor, `Name of the ${label} file`, proposal);
    if (typed === null) return false;
    const wanted = C.safeName(typed);
    if (isStarter(wanted)) throw new Error(`${wanted} is the name of a starter ${label}. Take another name.`);
    return writeAsNew(job, wanted);
  }
  function writeSomehow(job) {
    if (origin === "mine" && isNamed) return writeAgain(job);
    if (origin === "import" && isNamed && !isStarter(name)) return writeAsNew(job, name);
    return writeUnderNewName(job);
  }

  // Does a job. Whatever goes wrong is said, and the node stays as it is.
  async function attempt(run, job) {
    try {
      const checked = opts.importers[0].read(job.text, shownPath(name));
      if (!checked.ok) throw new Error(checked.error);
      return await run(job);
    } catch (e) {
      say(`Not saved. ${e.message}`, "error");
      return false;
    }
  }
  let running = null;           // the save that is under way: { turn, done }
  const saving = (run) => async (anchor) => {
    closeOpen?.();                                          // the question of a save that waits for its answer
    while (running?.turn === turn) await running.done;      // the same file again: one after the other
    const job = { anchor, text: opts.current(), turn }, mine = { turn, done: attempt(run, job) };
    running = mine;
    const isSaved = await mine.done;
    if (running === mine) running = null;
    return isSaved;
  };
  const save = saving(writeSomehow), saveAs = saving(writeUnderNewName);

  // ----- open -----
  function entry(item, itemOrigin, pop) {
    const row = el("div", "itl-card-item" + (item.name === name && itemOrigin === origin ? " on" : ""));
    const words = el("div", "itl-card-item-text");
    row.tabIndex = 0;
    let about = item.advice ?? "cannot be read", problem = item.text === null ? item.error : "";
    if (!problem) try { about = opts.describe(item.text); } catch (e) { problem = e.message; }
    if (opts.preview) {
      const pic = el("div", "itl-card-item-pic");
      row.append(pic);
      if (!problem) Promise.resolve().then(() => opts.preview(item.text, pic)).catch(() => {});
    }
    words.append(el("b", "", `${item.name}.json`), el("span", "", about, problem));
    row.append(words);
    const choose = async () => {
      pop().close();
      try {
        if (item.text === null) throw new Error(item.error);
        const checked = opts.importers[0].read(item.text, shownPath(item.name));
        if (!checked.ok) throw new Error(checked.error);
        if (!await mayLeave(openButton)) return;
        open(item.text, item.name, itemOrigin);
        say(`Opened ${item.name}.json.`);
      } catch (e) { say(e.message, "error"); }
    };
    row.addEventListener("click", choose);
    row.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === row) choose(); });
    return row;
  }
  function bin(item, row) {
    const b = el("button", "itl-card-bin", "\u{1F5D1}", "Remove this file");
    let timer = 0;
    const disarm = () => { clearTimeout(timer); timer = 0; b.textContent = "\u{1F5D1}"; b.classList.remove("sure"); };
    b.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!timer) {
        b.textContent = "Remove?";
        b.classList.add("sure");
        timer = setTimeout(disarm, 4000);
        return;
      }
      disarm();
      try { await files.remove(path(item.name, C.isListedName)); } catch (err) { say(err.message, "error"); return; }
      row.remove();
      say(`Removed ${shownPath(item.name)}`);
      if (origin === "mine" && item.name === name) { saved = null; refresh(); }
    });
    row.append(b);
  }
  let list = null;              // the pop-over of the Open button while it is open
  async function openList() {
    if (list) { list.close(); return; }
    const box = el("div"), own = el("div"), foot = el("div", "itl-card-hint itl-card-pop-foot");
    foot.append("Every .json in ", el("code", "", dir), " of ComfyUI's user folder shows up here. Import brings in a file from anywhere.");
    const pop = popover(openButton, box, 350, () => { list = null; });
    list = pop;
    try {
      const rows = (await opts.starters()).map((s) => entry(s, "starter", () => pop));
      if (rows.length) box.append(el("div", "itl-card-pop-head", `Starter ${label}s`), ...rows);
    } catch (e) { box.append(el("div", "itl-card-hint", `The starter ${label}s cannot be shown: ${e.message}`)); }
    box.append(el("div", "itl-card-pop-head", `My ${label}s`), own, foot);
    let names;
    try { names = await files.list(dir); } catch (e) { own.append(el("div", "itl-card-hint", e.message)); return; }
    if (!names.length) { own.append(el("div", "itl-card-hint", "None yet. Save keeps one here.")); return; }
    const items = await Promise.all(names.map(async (n) => {
      if (!C.isListedName(n)) {
        return { name: n, text: null, advice: "rename this file to open it",
          error: `${n}.json cannot be opened under this name. Rename this file to open it.` };
      }
      try {
        const text = await files.read(path(n, C.isListedName));
        return { name: n, text, error: `${n}.json cannot be read.` };
      } catch (e) { return { name: n, text: null, error: e.message }; }
    }));
    for (const item of items) {
      const row = entry(item, "mine", () => pop);
      if (C.isListedName(item.name)) bin(item, row);
      own.append(row);
    }
  }

  // ----- import, export -----
  // One choice runs at once, several are offered in a small menu.
  function choose(anchor, choices, run) {
    if (choices.length === 1) { run(choices[0]); return; }
    const box = el("div");
    const pop = popover(anchor, box, 330);
    for (const choice of choices) {
      const row = el("div", "itl-card-item"), words = el("div", "itl-card-item-text");
      words.append(el("b", "", choice.label), el("span", "", choice.hint));
      row.append(words);
      row.addEventListener("click", () => { pop.close(); run(choice); });
      box.append(row);
    }
  }
  async function importText(importer, text, fileName, anchor) {
    let read;
    try { read = importer.read(text, fileName); } catch (e) { read = { ok: false, error: e.message }; }
    if (!read.ok) { say(`${fileName}: ${read.error}`, "error"); return false; }
    if ((opts.mayImport && !await opts.mayImport(anchor)) || !await mayLeave(anchor)) return false;
    open(read.text, C.safeName(read.name || fileName.replace(/\.[^.]*$/, "")), "import");
    say([`Imported ${fileName}. Save keeps it in ${dir}.`, read.said?.()].filter(Boolean).join(" "), "ok");
    return true;
  }
  async function importWith(importer) {
    const [picked] = await pickFiles(importer.accept, false);
    if (picked) await importText(importer, await picked.text(), picked.name, importButton);
  }
  function exportWith(exporter) {
    download(exporter.fileName(), exporter.text());
    say(exporter.said?.() ?? `Exported ${exporter.fileName()}.`, "ok");
  }

  function button(text, hint, run) {
    const b = el("button", "itl-card-btn", text, hint);
    b.addEventListener("click", async () => { try { await run(b); } catch (e) { say(e.message, "error"); } });
    buttons.append(b);
    return b;
  }
  const many = (choices) => (choices.length > 1 ? " \u25be" : "");
  button("New", `Start an empty ${label}`, async (b) => { if (await mayLeave(b)) { open(opts.blank(), "untitled", "new"); say(""); } });
  const openButton = button("Open \u25be", `The starters and your own ${label}s`, openList);
  button("Save", `Write the file into ${dir}`, save);
  button("Save as\u2026", "Write it under another name", saveAs);
  const importButton = button("Import" + many(opts.importers), "Read a file from anywhere on this computer", (b) => choose(b, opts.importers, importWith));
  button("Export" + many(opts.exporters), "Download it as a file", (b) => choose(b, opts.exporters, exportWith));
  button("{ } JSON", "Show the file as text", (b) => showText(b, `The ${label} file`, origin === "mine" ? shownPath(name) : `${name}.json`, opts.current()));
  refresh();

  return { el: bar, name: () => name, setName, refresh, reload, importText };
}
