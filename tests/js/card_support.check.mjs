// tests/js/card_support.check.mjs
// Run: node tests/js/card_support.check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SUPPORT_LINKS, SUPPORT_TEXT, supportBar } from "../../web/js/card_support.js";

let passed = 0;
function check(name, run) {
  try {
    run();
  } catch (e) {
    console.error("FAILED: " + name);
    throw e;
  }
  passed++;
}

// ---------- the texts ----------
const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
check("three links, all in the README", () => {
  assert.deepEqual(SUPPORT_LINKS.map((l) => l.label), ["Patreon", "YouTube", "Newsletter"]);
  for (const l of SUPPORT_LINKS) {
    assert.ok(l.href.startsWith("https://"), l.href);
    assert.ok(readme.includes(l.href), "not in the README's contact list: " + l.href);
    assert.ok(l.hint.length > 0);
  }
});
check("the wording of the issue", () => {
  assert.equal(SUPPORT_TEXT.button, "\u2665 How to support me");
  assert.equal(SUPPORT_TEXT.lead, "The card nodes are free. If they save you time, this is how you can support the work:");
});

// ---------- a page small enough to open and close the panel in ----------
const PANEL_HEIGHT = 200;
const PANEL = "itl-card-support-panel";

class Target {
  listeners = [];
  addEventListener(type, run) { this.listeners.push({ type, run }); }
  removeEventListener(type, run) { this.listeners = this.listeners.filter((l) => l.type !== type || l.run !== run); }
  fire(type, event = {}) {
    for (const l of [...this.listeners]) if (l.type === type) l.run({ type, target: this, stopPropagation() {}, ...event });
  }
}

class Element extends Target {
  children = [];
  style = {};
  className = "";
  parent = null;
  rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  constructor(tag) { super(); this.tagName = tag; }
  append(...items) { for (const item of items) { item.parent = this; this.children.push(item); } }
  appendChild(item) { this.append(item); return item; }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  contains(other) { for (let e = other; e; e = e.parent) if (e === this) return true; return false; }
  get isConnected() { return html.contains(this); }
  get offsetHeight() { return this.getBoundingClientRect().height; }
  getBoundingClientRect() { return this.className === PANEL ? { ...this.rect, width: 320, height: PANEL_HEIGHT } : this.rect; }
  find(test) { return test(this) ? this : this.children.reduce((found, c) => found ?? c.find(test), null); }
}

const html = new Element("html");
const head = new Element("head");
const body = new Element("body");
html.append(head, body);
globalThis.document = Object.assign(new Target(), {
  head, body, documentElement: html,
  createElement: (tag) => new Element(tag),
  getElementById: (id) => html.find((e) => e.id === id),
});
globalThis.window = Object.assign(new Target(), { innerWidth: 1600, innerHeight: 900 });
let frames = [];
globalThis.requestAnimationFrame = (run) => { frames.push(run); return run; };
globalThis.cancelAnimationFrame = (run) => { frames = frames.filter((f) => f !== run); };
const nextFrame = () => { const due = frames; frames = []; for (const run of due) run(); };

const panels = () => body.children.filter((c) => c.className === PANEL);
const open = () => document.listeners.length + window.listeners.length;       // listeners left on the page
function press(target) {                                                      // what a mouse click does on a page
  window.fire("pointerdown", { target });
  document.fire("pointerdown", { target });
  target.fire("click", { target });
}
function makeBar(bottom, node = {}) {
  const { el, left } = supportBar(node);
  body.append(el);
  const button = el.children.at(-1);
  button.rect = { left: 570, right: 700, width: 130, top: bottom - 24, bottom, height: 24 };
  return { node, el, left, button };
}

// ---------- what the button does ----------
check("a click opens the panel, a second one closes it", () => {
  const { el, left, button } = makeBar(100);
  assert.equal(el.children[0], left);
  assert.equal(panels().length, 0);
  press(button);
  assert.equal(panels().length, 1);
  nextFrame();
  assert.equal(panels().length, 1);
  press(button);
  assert.equal(panels().length, 0);
  assert.equal(open(), 0);
});

check("the panel holds the text and the links", () => {
  const { button } = makeBar(100);
  press(button);
  const [lead, ...links] = panels()[0].children;
  assert.equal(lead.textContent, SUPPORT_TEXT.lead);
  assert.deepEqual(links.map((a) => [a.tagName, a.href, a.target, a.rel]),
    SUPPORT_LINKS.map((l) => ["a", l.href, "_blank", "noopener"]));
  press(links[0]);
  assert.equal(panels().length, 1);          // a click inside leaves it open
  press(button);
});

check("a click outside and Escape close it", () => {
  const { button } = makeBar(100);
  press(button);
  press(body);
  assert.equal(panels().length, 0);
  press(button);
  window.fire("keydown", { key: "a" });
  assert.equal(panels().length, 1);
  window.fire("keydown", { key: "Escape" });
  assert.equal(panels().length, 0);
  assert.equal(open(), 0);
});

check("opening the panel of one node closes that of another", () => {
  const a = makeBar(100), b = makeBar(300);
  press(a.button);
  press(b.button);
  assert.equal(panels().length, 1);
  assert.equal(parseFloat(panels()[0].style.top) > 300, true);
  press(b.button);
  assert.equal(panels().length, 0);
});

check("a button pressed without the mouse closes the other panel too", () => {
  // Enter on a focused button, or el.click(), sends a click but no pointerdown
  const a = makeBar(100), b = makeBar(300);
  a.button.fire("click", { target: a.button });
  b.button.fire("click", { target: b.button });
  assert.equal(panels().length, 1);
  assert.equal(parseFloat(panels()[0].style.top) > 300, true);
  a.button.fire("click", { target: a.button });      // its own panel is gone, so this opens it again
  assert.equal(panels().length, 1);
  assert.equal(parseFloat(panels()[0].style.top) < 300, true);
  a.button.fire("click", { target: a.button });
  assert.equal(panels().length, 0);
  assert.equal(open(), 0);
});

check("the panel goes away with its node", () => {
  let before = 0;
  const { node, button } = makeBar(100, { onRemoved() { before++; } });
  press(button);
  assert.equal(panels().length, 1);
  node.onRemoved();
  assert.equal(panels().length, 0);
  assert.equal(open(), 0);
  assert.equal(before, 1);                   // what the node did on its own is still done
  node.onRemoved();                          // nothing open: nothing to do
  const plain = makeBar(100);
  press(plain.button);
  plain.el.remove();                         // the bar left the page without a word
  nextFrame();
  assert.equal(panels().length, 0);
  assert.equal(open(), 0);
});

check("it opens downwards, and upwards when only there is room", () => {
  const top = (bottom, height = 900) => {
    window.innerHeight = height;
    const { button } = makeBar(bottom);
    press(button);
    const at = parseFloat(panels()[0].style.top);
    press(button);
    window.innerHeight = 900;
    return { at, button: button.rect };
  };
  const high = top(100);
  assert.ok(high.at >= high.button.bottom, `top ${high.at}`);
  const low = top(860);
  assert.ok(low.at + PANEL_HEIGHT <= low.button.top && low.at >= 0, `top ${low.at}`);
  const neither = top(150, 250);             // room on neither side: below, as always
  assert.ok(neither.at >= neither.button.bottom, `top ${neither.at}`);
});

console.log(`card_support: ${passed} checks passed`);
