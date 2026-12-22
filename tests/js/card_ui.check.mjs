// Checks for the typed numbers of web/js/card_ui.js (numberField). Run: node tests/js/card_ui.check.mjs
import assert from "node:assert/strict";

// ---------- a page small enough for one input ----------
class Element {
  listeners = {};
  value = "";
  #classes = new Set();
  classList = { contains: (c) => this.#classes.has(c), remove: (c) => this.#classes.delete(c), toggle: (c, on) => this.#classes[on ? "add" : "delete"](c) };
  addEventListener(type, run) { (this.listeners[type] ??= []).push(run); }
  fire(type) { for (const run of this.listeners[type] ?? []) run({ type, target: this }); }
}
globalThis.document = { createElement: () => new Element(), getElementById: () => null, head: { append() {} } };
globalThis.window = { comfyAPI: { app: { app: {} } } };
const { numberField } = await import("../../web/js/card_ui.js");

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

// A width from 1 to 100, held in an object that every taken number replaces, as the size of a layout is.
function makeField(width) {
  const it = { size: { width }, done: 0 };
  const field = numberField({
    read: () => it.size.width, take: (value) => { it.size = { width: value }; }, parse: (text) => (/^[0-9]+$/.test(text) ? Number(text) : null),
    allowed: (value) => value >= 1 && value <= 100, format: (value) => `${value}`,
    held: () => it.size, putBack: (size) => { it.size = size; }, done: () => { it.done++; },
  });
  field.show();
  return { it, input: field.el, isRed: () => field.el.classList.contains("bad") };
}
// Key by key, as a person types: every text on the way counts.
function type(input, text) {
  input.fire("focus");
  for (let i = 1; i <= text.length; i++) { input.value = text.slice(0, i); input.fire("input"); }
}

t("a number counts while it is typed, and one edit is done once", () => {
  const { it, input, isRed } = makeField(60);
  assert.equal(input.value, "60");
  type(input, "45");
  assert.deepEqual([it.size.width, isRed(), it.done], [45, false, 0]);
  input.fire("blur");
  assert.deepEqual([it.size.width, input.value, it.done], [45, "45", 1]);
});

t("a refused text puts back what was held, and the field shows it again when it is left", () => {
  const { it, input } = makeField(60);
  type(input, "50");
  assert.equal(it.size.width, 50);                          // on the way to 500
  for (const text of ["500", "4x", "0"]) {
    const { it, input, isRed } = makeField(60), held = it.size;
    type(input, text);
    assert.equal(it.size, held, `${text}: the same object is back`);
    assert.deepEqual([isRed(), input.value, it.done], [true, text, 0]);
    input.fire("blur");
    assert.deepEqual([isRed(), input.value, it.size.width, it.done], [false, "60", 60, 1]);
  }
});

t("after a refused text an allowed one counts, and the next edit goes back to that", () => {
  const { it, input, isRed } = makeField(60);
  type(input, "500");
  input.value = "70";
  input.fire("input");
  assert.deepEqual([it.size.width, isRed()], [70, false]);
  input.fire("blur");
  type(input, "999");
  assert.equal(it.size.width, 70);
  input.fire("blur");
  assert.deepEqual([input.value, it.done], ["70", 2]);
});

t("a value that something else has set meanwhile is not lost", () => {
  const { it, input } = makeField(60);
  type(input, "50");
  it.size = { width: 33 };
  input.value = "500";
  input.fire("input");
  assert.equal(it.size.width, 33);
});

console.log(`${n} checks passed`);
