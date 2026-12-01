// Checks for web/js/image_batch_core.js (the ITL Image Batch front-end logic, mirror of nodes/image_batch_core.py).
// Run: node tests/js/image_batch.check.mjs
// (not wired into pytest on purpose: spawning a process from a published .py is something the registry scanner
// can flag - see test_no_python_file_trips_the_registry_env_or_network_rules).
// The cases are the ones of tests/test_image_batch_core.py, so the JS gives the same result as the Python.
import assert from "node:assert/strict";
import * as C from "../../web/js/image_batch_core.js";

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };
const rows = (names, positive = "", negative = "") =>
  names.map((name) => ({ name, subfolder: "itl_image_batch", type: "input", positive, negative }));
const pos = (r) => r.map((x) => x.positive);

t("parseRows fills defaults, keeps source, empty is no rows", () => {
  const r = C.parseRows(JSON.stringify([{ name: "01.png", subfolder: "itl_image_batch", positive: "a fox", negative: "blur" }, { name: "02.png" }]));
  assert.deepEqual(r.rows, [
    { name: "01.png", subfolder: "itl_image_batch", type: "input", positive: "a fox", negative: "blur" },
    { name: "02.png", subfolder: "", type: "input", positive: "", negative: "" },
  ]);
  for (const raw of ["", "  ", "[]", null]) assert.deepEqual(C.parseRows(raw), { ok: true, rows: [] });
  assert.equal(C.parseRows(JSON.stringify([{ name: "07 (1).png", source: "07.png" }])).rows[0].source, "07.png");
});

t("parseRows: malformed gives a readable sentence", () => {
  assert.match(C.parseRows("{not json").error, /not valid JSON/);
  assert.match(C.parseRows(JSON.stringify({ name: "a.png" })).error, /must be a JSON list/);
  assert.match(C.parseRows(JSON.stringify(["a.png"])).error, /Row 1: each row must be an object/);
  assert.match(C.parseRows(JSON.stringify([{ name: "a.png" }, { name: "" }])).error, /Row 2: 'name' must be a non-empty string/);
  assert.match(C.parseRows(JSON.stringify([{ name: "a.png", positive: 5 }])).error, /Row 1: 'positive' must be a string/);
});

t("serializeRows keeps only the saved keys and round-trips", () => {
  const r = [{ name: "07 (1).png", source: "07.png", subfolder: "itl_image_batch", type: "input", positive: "p", negative: "", _missing: true }];
  assert.deepEqual(JSON.parse(C.serializeRows(r)), [{ name: "07 (1).png", subfolder: "itl_image_batch", type: "input", positive: "p", negative: "", source: "07.png" }]);
  assert.deepEqual(C.parseRows(C.serializeRows(r)).rows[0].source, "07.png");
});

t("stem drops the ending and the folder", () => {
  const cases = { "07.png": "07", "a.b.png": "a.b", "photo.JPEG": "photo", noext: "noext", ".png": ".png", "sub/07.png": "07", "sub\\07.webp": "07" };
  for (const [name, want] of Object.entries(cases)) assert.equal(C.stem(name), want, name);
});

t("order: 3 rows 3 prompts; 3 rows 2 prompts keeps row 3; 2 rows 3 prompts reports one left over", () => {
  let r = C.applyPrompts(rows(["1.png", "2.png", "3.png"]), JSON.stringify([{ positive: "p1", negative: "n1" }, { positive: "p2" }, { positive: "p3" }]));
  assert.deepEqual(r.rows.map((x) => [x.positive, x.negative]), [["p1", "n1"], ["p2", ""], ["p3", ""]]);
  assert.deepEqual(r.report, { mode: "order", filled: 3, unmatched: [], extra_prompts: 0, extra_rows: 0 });
  r = C.applyPrompts(rows(["1.png", "2.png", "3.png"], "old", "old n"), JSON.stringify(["p1", "p2"]));
  assert.deepEqual(pos(r.rows), ["p1", "p2", "old"]);
  assert.equal(r.rows[2].negative, "old n");
  assert.equal(r.report.extra_rows, 1);
  assert.equal(C.describeReport(r.report), "Filled 2 rows in order. 1 row kept its text.");
  r = C.applyPrompts(rows(["1.png", "2.png"]), JSON.stringify(["p1", "p2", "p3"]));
  assert.deepEqual(pos(r.rows), ["p1", "p2"]);
  assert.equal(r.report.extra_prompts, 1);
  assert.equal(C.describeReport(r.report), "Filled 2 rows in order. 1 prompt left over.");
});

t("one entry fills every row", () => {
  const r = C.applyPrompts(rows(["1.png", "2.png", "3.png"], "old"), JSON.stringify([{ positive: "same", negative: "n" }]));
  assert.ok(r.rows.every((x) => x.positive === "same" && x.negative === "n"));
  assert.equal(r.report.mode, "all");
  assert.equal(C.describeReport(r.report), "One prompt for all 3 rows.");
});

t("by name: with and without the ending, any case; unnamed rows keep their text", () => {
  const r = C.applyPrompts(rows(["01.png", "02.png", "03.png", "04.png"], "old"), JSON.stringify([
    { image: "03.png", positive: "helmet" }, { image: "01", positive: "fisherman", negative: "blur" }, { image: "04.PNG", positive: "fox" },
  ]));
  assert.deepEqual(pos(r.rows), ["fisherman", "old", "helmet", "fox"]);
  assert.equal(r.rows[0].negative, "blur");
  assert.deepEqual([r.report.mode, r.report.filled, r.report.unmatched], ["name", 3, []]);
});

t("by name: entries without a row are reported; by name wins over one entry; source name matches", () => {
  let r = C.applyPrompts(rows(["01.png", "02.png"]), JSON.stringify([{ image: "02.png", positive: "x" }, { image: "99.png", positive: "y" }, { positive: "z" }]));
  assert.deepEqual(pos(r.rows), ["", "x"]);
  assert.deepEqual(r.report.unmatched, ["99.png", "#3"]);
  assert.equal(C.describeReport(r.report), "Filled 1 row by picture name. 2 entries matched no row: 99.png, #3.");
  r = C.applyPrompts(rows(["01.png", "02.png"]), JSON.stringify([{ image: "02.png", positive: "only two" }]));
  assert.deepEqual(pos(r.rows), ["", "only two"]);
  r = C.applyPrompts([{ name: "07 (1).png", source: "07.png", subfolder: "", positive: "", negative: "" }], JSON.stringify([{ image: "07.png", positive: "seven" }]));
  assert.equal(r.rows[0].positive, "seven");
  assert.match(C.applyPrompts(rows(["1.png"]), JSON.stringify([{ image: 3, positive: "x" }])).error, /'image' must be a string/);
});

t("Prompt Batch lists are accepted unchanged; errors and no rows", () => {
  for (const raw of [
    JSON.stringify([{ positive: "a", negative: "na" }, { positive: "b" }]),
    JSON.stringify(["a", "b"]),
    JSON.stringify({ prompts: [{ positive: "a", negative: "na" }, "b"] }),
    JSON.stringify([{ prompt: "a", negative: "na" }, { positive: "b" }]),
  ]) {
    const r = C.applyPrompts(rows(["1.png", "2.png"]), raw);
    assert.deepEqual(pos(r.rows), ["a", "b"]);
    assert.equal(r.report.mode, "order");
  }
  assert.match(C.applyPrompts(rows(["1.png"]), "{nope").error, /Malformed JSON/);
  assert.match(C.applyPrompts(rows(["1.png"]), JSON.stringify([{ positive: " " }])).error, /'positive' is empty/);
  assert.match(C.applyPrompts([], JSON.stringify(["a"])).error, /add pictures first/);
});

t("the input rows are not changed in place", () => {
  const r0 = rows(["1.png"]);
  C.applyPrompts(r0, JSON.stringify(["x"]));
  assert.equal(r0[0].positive, "");
});

t("Add Folder: pictures directly in the folder, natural order, subfolders and other files left out", () => {
  const f = (p) => ({ name: p.split("/").pop(), webkitRelativePath: p });
  const got = C.folderPictures([f("set/10.png"), f("set/2.PNG"), f("set/1.jpg"), f("set/notes.txt"), f("set/sub/3.png"), f("set/b.webp"), f("set/a.jpeg")]);
  assert.deepEqual(got.map((x) => x.name), ["1.jpg", "2.PNG", "10.png", "a.jpeg", "b.webp"]);
});

t("Check for images: counts, empty prompts, missing pictures", () => {
  const r = rows(["1.png", "2.png", "3.png"], "p");
  assert.deepEqual(C.checkSummary(r), { ok: true, text: "3 images, 3 prompts. Set ComfyUI runs to 3." });
  r[1].positive = " ";
  assert.equal(C.checkSummary(r).text, "3 images, 2 prompts. 1 row without a positive prompt (row 2). Set ComfyUI runs to 3.");
  assert.equal(C.checkSummary(r, [3]).ok, false);
  assert.match(C.checkSummary(r, [3]).text, /1 picture missing from the input folder \(row 3\) - add it again/);
  assert.equal(C.checkSummary([]).ok, false);
  const fifty = rows(Array.from({ length: 50 }, (_, i) => `${i + 1}.png`), "p");
  assert.equal(C.checkSummary(fifty).text, "50 images, 50 prompts. Set ComfyUI runs to 50.");
});

console.log(`\n${n} checks passed`);
