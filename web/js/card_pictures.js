/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The pictures of a deck: picking a folder on the PC, copying its pictures into ComfyUI's input folder through
 * /upload/image, reading the folder again, and the addresses under which the page shows the copies. The node never reads
 * the picked folder itself, so a deck and a saved workflow keep working when it moves.
 *
 * What a deck remembers of a folder is described in web/js/card_core.js ("pictures from folders"). Where a browser can open
 * a folder for good (Chrome, Edge, ComfyUI's desktop app), it also keeps the way to it, in IndexedDB under the place of the
 * copies: that one stays the same when the deck is saved under another name.
 */
import * as C from "./card_core.js";
import { samplePictures } from "./card_draw.js";
import { el } from "./card_ui.js";
const { app } = window.comfyAPI.app;

// ---------- picking ----------
// The pictures among files that lie directly in one folder, in natural order.
function picturesIn(files) {
  const byName = new Map(files.map((file) => [file.name, file]));
  return C.folderPictures(files.map((file) => `folder/${file.name}`)).map((name) => byName.get(name));
}

async function readFolder(handle) {
  const files = [];
  for await (const entry of handle.values()) {
    if (entry.kind !== "file" || !C.folderPictures([`folder/${entry.name}`]).length) continue;
    try { files.push(await entry.getFile()); } catch (e) {
      if (e.name !== "NotFoundError") throw e;              // it was removed in this moment
    }
  }
  return { folder: handle.name, files: picturesIn(files) };
}

// The system's dialog for files, as [File], or null when it was closed without a choice.
function askForFiles(settings) {
  return new Promise((resolve) => {
    const input = Object.assign(el("input"), { type: "file", multiple: true, ...settings });
    input.addEventListener("change", () => resolve([...input.files]));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

/**
 * The system's folder dialog: { folder, files, handle }, the pictures directly in the folder in natural order, or null when
 * it was closed. `handle` is null in a browser without that dialog. Throws when the folder cannot be read.
 */
export async function pickFolder() {
  if (window.showDirectoryPicker) {
    let handle;
    try { handle = await window.showDirectoryPicker({ id: "itl-cards", mode: "read" }); } catch (e) {
      if (e.name === "AbortError") return null;
      throw e;
    }
    return { ...await readFolder(handle), handle };
  }
  const files = await askForFiles({ webkitdirectory: true });
  if (!files) return null;
  const parts = (file) => file.webkitRelativePath.split("/");
  return { folder: files.length ? parts(files[0])[0] : "", files: picturesIn(files.filter((file) => parts(file).length === 2)), handle: null };
}

/** The system's dialog for single pictures; [] when it was closed. */
export const pickFiles = async () => picturesIn(await askForFiles({ accept: C.PICTURE_EXTS.join(",") }) ?? []);

// ---------- the remembered folder ----------
const DATABASE = "itl-cards", STORE = "folders";

// One request to the store. Rejects when this browser does not let the page keep anything (a private window).
function inStore(mode, request) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const base = opening.result;
      try {
        const work = base.transaction(STORE, mode), asked = request(work.objectStore(STORE));
        work.oncomplete = () => { base.close(); resolve(asked.result); };
        work.onabort = () => { base.close(); reject(work.error); };
      } catch (e) { base.close(); reject(e); }
    };
  });
}

/** Keep the way to a picked folder for rereadFolder. `key` is the place of its copies (the part's `subfolder`). */
export async function rememberFolder(key, handle) {
  if (!handle) return;
  try { await inStore("readwrite", (store) => store.put(handle, key)); } catch { /* then the folder is asked for again */ }
}

/** Read a remembered folder again: { folder, files }, or "ask" when there is none or it cannot be read any more. */
export async function rereadFolder(key) {
  try {
    const handle = await inStore("readonly", (store) => store.get(key)), wanted = { mode: "read" };
    if (!handle) return "ask";
    const isAllowed = await handle.queryPermission(wanted) === "granted" || await handle.requestPermission(wanted) === "granted";
    return isAllowed ? await readFolder(handle) : "ask";
  } catch { return "ask"; }
}

/**
 * Whether a picked folder is the one that is remembered for a place, or null when that cannot be known: none is remembered,
 * or this browser gives no way to a folder.
 */
export async function isSameFolder(key, handle) {
  if (!handle) return null;
  try { return await (await inStore("readonly", (store) => store.get(key)))?.isSameEntry(handle) ?? null; } catch { return null; }
}

// ---------- the copies ----------
const ASKED_AT_ONCE = 8;

// Uploads write over what is there, and code can put any text into a deck: nothing is asked for outside a deck's places.
function checkPlace(subfolder) {
  if (!C.isPictureSubfolder(subfolder)) throw new Error(`"${C.quoted(String(subfolder))}" is no place for the pictures of a deck, so nothing was copied.`);
}

/**
 * The names of the files of a deck's folder whose copy is not in ComfyUI's input folder. Without an answer it counts as there,
 * and nothing is asked for a name that no picture can have.
 */
export async function missingCopies(files, subfolder) {
  checkPlace(subfolder);
  const waiting = files.filter((file) => C.isPictureName(file.name)), missing = [];
  const askForSome = async () => {
    while (waiting.length) {
      const file = waiting.shift();
      try {
        const answer = await app.api.fetchApi(viewRoute(subfolder, file), { method: "HEAD", cache: "no-store" });
        if (answer.status === 404) missing.push(file.name);                    // 400 is a name that ComfyUI does not take
      } catch { /* the uploads will say that ComfyUI does not answer */ }
    }
  };
  await Promise.all(Array.from({ length: ASKED_AT_ONCE }, askForSome));
  return missing;
}

/** What a deck remembers of a file. */
export const entryOf = (file) => ({ name: file.name, size: file.size, modified: Math.max(0, Math.trunc(file.lastModified)) });

// Uploads one picture over the copy that is there, and gives the name ComfyUI has kept it under.
async function upload(file, subfolder) {
  const form = new FormData();
  form.append("image", file, file.name);                    // the bare name, as uploadPicture in web/js/image_batch.js
  form.append("type", "input");
  form.append("subfolder", subfolder);
  form.append("overwrite", "true");
  let answer;
  try { answer = await app.api.fetchApi("/upload/image", { method: "POST", body: form }); } catch (e) {
    throw new Error(`it could not be sent: ${e.message}`);
  }
  if (answer.status === 413) throw new Error("it is larger than ComfyUI takes, 100 MB unless it was started with another --max-upload-size");
  if (answer.status !== 200) throw new Error(`ComfyUI answered with the error ${answer.status}`);
  const { name } = await answer.json();
  if (!C.isPictureName(name)) throw new Error("ComfyUI kept it under a name that cannot be used");
  return name;
}

/**
 * Upload pictures into a folder of ComfyUI's input folder, one after the other: { entries, failed }, what the deck remembers
 * of each, with the name ComfyUI gave it, and [{ name, reason }]. `onProgress(done, total, name)` is called before each one;
 * when it gives false, the rest is left.
 */
export async function uploadPictures(files, subfolder, onProgress) {
  checkPlace(subfolder);
  const entries = [], failed = [];
  for (const [done, file] of files.entries()) {
    if (onProgress(done, files.length, file.name) === false) break;
    try { entries.push({ ...entryOf(file), name: await upload(file, subfolder) }); } catch (e) {
      failed.push({ name: file.name, reason: e.message });
    }
  }
  return { entries, failed };
}

// ---------- showing ----------
/** What a deck remembers of the folder of a column, or of "icons", or null. */
export const partOf = (deck, column) => (deck && Object.hasOwn(deck.pictures, column) ? deck.pictures[column] : null);

// Where ComfyUI gives a file of a deck's folder. It changes with the file, so that the browser does not show the old one.
function viewRoute(subfolder, { name, size, modified }) {
  const plain = (text) => encodeURIComponent(text.replace(/[\ud800-\udfff]/gu, "\ufffd"));      // half an emoji cannot be encoded
  return `/view?filename=${plain(name)}&type=input&subfolder=${plain(subfolder)}&t=${modified}-${size}`;
}

/** The address of a file of a deck's folder, or null for a place where no pictures of a deck can be, or a name none can have. */
export const fileUrl = (part, file) => (C.isPictureSubfolder(part.subfolder) && C.isPictureName(file.name)
  ? app.api.apiURL(viewRoute(part.subfolder, file)) : null);

/** The address of the picture a card's value names in a deck's folder, or null. */
export function pictureUrl(part, name) {
  const file = part ? C.findPicture(part.files, name) : null;
  return file ? fileUrl(part, file) : null;
}

/** The pictures of a deck for drawCard, as nodes/card_draw.py finds them: its folders first, then the pack's samples. */
export const deckPictures = (deck) => ({
  url: (column, name) => pictureUrl(partOf(deck, column), name) ?? samplePictures.url(column, name),
  iconUrl: (name) => pictureUrl(partOf(deck, "icons"), name) ?? samplePictures.iconUrl(name),
});
