// tests/js/card_support.check.mjs
// Run: node tests/js/card_support.check.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SUPPORT_LINKS, SUPPORT_TEXT } from "../../web/js/card_support.js";

const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
assert.deepEqual(SUPPORT_LINKS.map((l) => l.label), ["Patreon", "YouTube", "Newsletter"]);
for (const l of SUPPORT_LINKS) {
  assert.ok(l.href.startsWith("https://"), l.href);
  assert.ok(readme.includes(l.href), "not in the README's contact list: " + l.href);
  assert.ok(l.hint.length > 0);
}
assert.equal(SUPPORT_TEXT.button, "\u2665 How to support me");
assert.equal(SUPPORT_TEXT.lead, "The card nodes are free. If they save you time, this is how you can support the work:");
console.log("3 links, texts as in the issue");
