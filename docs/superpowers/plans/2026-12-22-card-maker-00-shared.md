# Card Maker: what all thirteen plans share

This file is not a plan to execute. It holds what every plan of the milestone "Card Maker" needs: the working rules,
where the reference material is, which file does what, the names and signatures the plans share, and how to test.
Each plan names this file in its header. Read it before the plan.

**The design:** `docs/issues/2026-12-22-card-maker-milestone.md` and the thirteen issue files beside it. The owner
approved it on 2026-12-22 ("design approved, write the plan for everything"). Issue 13 came on 2026-12-23, from the
owner's answer on bold and italic: "can it be bold and italic at the same time in a software like word? the user
should have the same experience here".

## The plans, in build order

| Step | Plan | Issue | Branch |
|---|---|---|---|
| 1 | `2026-12-22-card-maker-01-composer.md` | 1 | `feature/card-composer` (exists, holds the docs) |
| 2 | `2026-12-22-card-maker-02-layout-editor.md` | 2 | `feature/card-layout-editor` |
| 3 | `2026-12-22-card-maker-03-card-size.md` | 3 | `feature/card-size` |
| 4 | `2026-12-22-card-maker-04-deckbuilder.md` | 4 | `feature/card-deckbuilder` |
| 5 | `2026-12-22-card-maker-05-picture-folders.md` | 5 | `feature/card-picture-folders` |
| 6 | `2026-12-22-card-maker-11-place-picture.md` | 11 | `feature/card-place-picture` |
| 7 | `2026-12-22-card-maker-12-writing-helpers.md` | 12 | `feature/card-writing-helpers` |
| 8 | `2026-12-22-card-maker-06-check-and-report.md` | 6 | `feature/card-check-report` |
| 9 | `2026-12-23-card-maker-13-bold-italic.md` | 13 | `feature/card-bold-italic` |
| 10 | `2026-12-22-card-maker-07-print-sheet.md` | 7 | `feature/card-print-sheet` |
| 11 | `2026-12-22-card-maker-08-frame-from-layout.md` | 8 | `feature/card-frame-from-layout` |
| 12 | `2026-12-22-card-maker-09-example-and-readme.md` | 9 | `feature/card-example-readme` |
| 13 | `2026-12-22-card-maker-10-own-fonts.md` | 10 | `feature/card-own-fonts` |
| 14 | `2026-12-24-card-maker-14-missing-characters.md` | 14 | `feature/card-missing-characters` |
| 15 | none: built from its issue, `docs/issues/2026-12-24-card-maker-15-role-names.md` | 15 | `bugfix/card-role-digit-names` |

A plan is one issue and ends in one pull request.

**The milestone branch is `feature/card-maker`.** The owner said on 2026-12-22: "make it a milestone branch dont merge
to main yet". Every plan's branch is cut from `feature/card-maker`, and every pull request has it as its base. Nothing
of this milestone goes to `main` before the owner says so. (The name starts with `feature/` because the owner allows
only the prefixes `feature/`, `bugfix/` and `hotfix/`.)

A plan may only start when the pull requests of the plans it names under "Needs" are merged into `feature/card-maker`;
its branch is cut from that state. Plans written before their forerunners were built name the interfaces they expect
(the section "Shared interfaces" below). If the code on `feature/card-maker` differs from what a plan expects, **stop
and report** (see the working rules).

## Working rules

These come from the owner's standing instructions. They hold for every task.

1. **Branch.** One branch per plan, named as in the table, cut from the milestone branch `feature/card-maker`. Never
   commit to `main`, and never commit a plan's work straight to `feature/card-maker`. Never delete a branch, on GitHub
   or here. Never merge a pull request yourself, into any branch: the builder of a plan opens it and reports.
2. **GitHub account.** This repo belongs to `Into-The-Latent`. Run `gh auth switch --user Into-The-Latent` before every
   push and every `gh` call. A 403 on push means the other account is active: switch, do not work around it. The git
   identity is the repo-local one (`Into The Latent`); never pass `--global`.
3. **Commit and push after every task.** End each commit message with the `Co-Authored-By:` line your session gives.
4. **Pull request.** At the end of the plan: `gh pr create --base feature/card-maker` with a body that says what was
   built, what was checked and how, and what is open. Never `--base main`. No `--delete-branch` anywhere.
5. **No version bump.** `pyproject.toml` is not touched. A merged version change publishes the pack; that is the
   owner's decision.
6. **Green before done.** After every task: `python -m pytest -q` and every `node tests/js/*.check.mjs` pass. Never
   report a task as done with a red test.
7. **Checks on screen run on the BenQ monitor, never on the LG** (recipe below).
8. **When the plan does not fit, stop and report.** Do not improvise around a step that cannot work as written. Say
   what you found; the owner's planning session decides and updates the plan.
9. **Tool hygiene on this PC.** A script over 6,000 characters, or with a double backslash, goes into a file that Bash
   then runs. Read a file before Edit or Write. Never Read a file in the same step that makes it.
10. **Report back** at the end: the changes per file, the test and build output, what you checked on screen and how,
    and every open point.

## Global constraints

Every task's requirements include these.

1. **Dependencies:** only Pillow and NumPy, as now. Nothing is added to `requirements.txt` or `pyproject.toml`
   (`tests/test_requirements.py` checks that both name exactly `pillow` and `numpy`).
2. **No AI in the card nodes:** no model code, no downloads at run time.
3. **Registry rules.** `tests/test_requirements.py::test_no_published_file_trips_the_registry_env_or_network_rules`
   greps every shipped `.py`, `.js` and `.mjs`, comments included. Never write, in code or in a comment:
   an environment read or write through the `os` module; the process-spawning module or `os` spawn calls; an import of
   `requests`, `httpx`, `aiohttp`, `urllib3`, `socket`, `websocket(s)`, `ftplib`, `smtplib`, `telnetlib`; the stdlib
   URL opener; `http.client` or `http.server`; and a plain `.connect(` on any object (write `.connect?.(`).
   `fetch(...)` and `app.api.fetchApi(...)` are fine; the pack uses them.
4. **No server route.** Never touch `PromptServer.instance.routes`. Files go through ComfyUI's userdata API
   (`app.api.listUserDataFullInfo`, `getUserData`, `storeUserData`, `deleteUserData`), pictures through
   `/upload/image` and `/view`.
5. **Links** are `<a href="..." target="_blank" rel="noopener">`. No `window.open`.
6. **Nodes** are schema nodes (`from comfy_api.latest import io`, class `io.ComfyNode`, `define_schema`, `execute`),
   category `Into The Latent/cards`, registered in `__init__.py` in both `NODE_CLASS_MAPPINGS` and
   `NODE_DISPLAY_NAME_MAPPINGS`. Follow `nodes/image_batch.py`.
7. **A workflow carries its own copy:** a node's layout or deck lives in a hidden STRING widget (`layout_json`,
   `deck_json`), as `rows_json` in ITL Image Batch. The file on disk is the library copy.
8. **Mirror rule.** `nodes/card_core.py` imports only the standard library. Every function there that the browser also
   needs has a twin of the same behaviour in `web/js/card_core.js` (camelCase name). Both file headers say so. Cases
   that both must agree on live in `tests/card_cases.json`, read by `tests/test_card_core.py` and by
   `tests/js/card_core.check.mjs`.
9. **Errors are sentences.** A broken layout, deck or file raises `ValueError` with one readable sentence that names
   the thing and the reason (as `parse_rows` in `nodes/image_batch_core.py`). The JS twins return
   `{ ok: false, error }` instead of throwing.
10. **Words in the interface:** layout, field, deck, card, picture, folder, Deckbuilder. Plain English. The exact
    button and label texts are in the issue files and in mock-up 3; use them unchanged.
11. **JavaScript style:** ES modules; `const { app } = window.comfyAPI.app;`; hooks through `chainCallback` from
    `web/js/utility.js`; one `<style>` per file, injected once by id (as `itl-ib-style` in `web/js/image_batch.js`);
    class names start with `itl-card-`.
12. **The support bar** (`supportBar` from `web/js/card_support.js`) is the first thing in every card node.
13. **Nothing copied from a published card game:** no frame, symbol, name or wording.

## Reference material on the owner's machine

Work folder: `E:\AI\ideas\trading-card-game-with-comfyui`. Read from it, write nothing into it.

| What | Where | Use |
|---|---|---|
| Mock-up 3 | `09_mockup\mockup-3.html` | A working page of the whole tool. Open it in a browser; `#selftest` runs its own check. Its script is the reference for behaviour the plans say to "port": `renderCard`, `checkRow`, `layoutFile`, `fromLayoutFile`, `deckFile`, `toCSV`, `fromCSV`, `columns`, `fileBar`, `fileAct`, `sizeUI`, `editor`, `settings`, `drag`, `picsBar`, `pickPics`, `matchPics`, `openPlace`, `rows`, `cellHTML`, `act`, `suggest`, `take`, `grow`, `checkStrip`, `composer`, `report`, `printSheet`. It is a mock-up: one page, no ComfyUI, sample data in the page. Port the behaviour, not the page. |
| Screenshots | `09_mockup\shots\*.png` | The look in ten states. |
| Starter files | `11_milestone\starter-files\layouts\*.json`, `...\decks\*.json` | Six layouts and six decks in the final file formats. Plan 01 copies five of each, plan 09 the sixth (`card-back`). |
| Prototype | `06_node\comfyui-card-composer\card_composer.py` | Pillow drawing that works inside ComfyUI: fonts with a weight axis, text runs, number discs, rounded corners. It has fixed spots, not fields. |
| Fonts | `fonts\` | `Cinzel[wght].ttf`, `EBGaramond[wght].ttf`, `EBGaramond-Italic[wght].ttf`, `BebasNeue-Regular.ttf`, `OFL.txt`. |
| Pictures | `04_art\tries\<name>_s7.png`, `03_icons\final\<name>.png`, `09_mockup\img\frame-*.jpg` | Sources of the sample pictures (plan 01). |

## Which file does what

| File | Responsibility | Made in |
|---|---|---|
| `nodes/card_core.py` | Standard library only. File formats, columns, text runs, fitting, sizes, CSV, names, picture matching, placing, the deck check, the print grid, what a font file can do; which characters of a text a font does not have (`font_chars`, `chars_lacking`, `char_name`, `lacking_sentence`) and which file of a role draws a run (`run_slot`). | 01, grows in 03, 04, 05, 11, 06, 07, 08, 10, 14 |
| `nodes/card_draw.py` | Pillow. Fonts, drawing a card from a layout and a card with what is wrong on it, the flat sketch. | 01, grows in 03, 05, 11, 08, 10, 14 |
| `nodes/card_print.py` | Pillow. Pages, PDF, PNG pages, single cards with one back. | 07 |
| `nodes/card_frame.py`, `web/js/card_frame.js` | The frame's panels and its boxes for the Prompt Builder. They use `card_core` and the pack's `layout_formats`. | 08 |
| `nodes/card_nodes.py` | The four ComfyUI nodes. The only card file that imports ComfyUI. | 01, grows in 02, 03, 04, 05, 06, 07, 08 |
| `web/cards/layouts/`, `web/cards/decks/` | Starter layouts and their sample decks. | 01, 09 |
| `web/cards/fonts/` | Shipped fonts with their licence texts. | 01 |
| `web/cards/samples/art|frames|icons/` | Sample pictures. | 01 |
| `web/js/card_core.js` | Twin of `card_core.py`, plus pure helpers only the browser needs. No DOM, no ComfyUI import. | 02, grows as `card_core.py` does, and in 12 |
| `web/js/card_support.js` | The support bar and its panel. | 01 |
| `web/js/card_ui.js` | Browser helpers the card nodes share: elements, styles, pop-over, status line, file bar, userdata files, asset URLs, font loading, which file draws a run (`runFile`) and which characters it has (`roleChars`). | 02, grows in 10, 14 |
| `web/js/card_draw.js` | The draft of a card in the browser (DOM), and what is wrong on it. | 02, grows in 14 |
| `web/js/card_composer.js` | The Composer's part of the page. | 01, grows in 06 |
| `web/js/card_layout.js` | The Layout node's editor. | 02, grows in 03, 08, 10 |
| `web/js/card_deckbuilder.js` | The Deckbuilder's editor. | 04, grows in 05, 11, 12, 06 |
| `web/js/card_print.js` | The Print Sheet's part of the page. | 07 |
| `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/test_card_print.py` | Run with the system Python. | 01, 01, 07 |
| `tests/test_card_nodes.py` | Runs only inside a ComfyUI environment (`pytest.importorskip("comfy_api")`). | 01 |
| `tests/card_cases.json` | Cases both languages must agree on. | 01 |
| `tests/js/card_core.check.mjs` | `node tests/js/card_core.check.mjs`. | 02 |

The milestone's rule 7 says formats, fitting and drawing go into `nodes/card_core.py`. The plans split that into
`card_core.py` (no Pillow, mirrored in JavaScript) and `card_draw.py` (Pillow), so the mirrored part stays small and
testable in both languages. Nothing else changes about that rule.

## Shared interfaces

The names later plans rely on. Each plan's tasks give the tests that pin them. JavaScript twins have the same
parameters and the camelCase name; where a Python function raises, the twin returns `{ ok: false, error }`.

### Plan 01
```python
# nodes/card_core.py
KINDS = ("text", "textblock", "picture", "icons", "statbar", "list", "shape")
ICON_ADVANCE = 1.07                       # an icon in a text is this many em wide
def read_layout(raw: str | dict) -> dict                    # validated, defaults filled, unknown keys kept
def layout_columns(layout: dict) -> list[str]               # in order of first use
def field_text(field: dict, card: dict) -> str              # "takes": a column, or a pattern with [columns]
def field_shown(field: dict, card: dict) -> bool            # hide, showIf
def pick(by: dict | None, card: dict, default: str) -> str  # colorBy / fillBy
def parse_colour(text: str) -> tuple[int, int, int, int]    # "#rgb", "#rrggbb", "#rrggbbaa"
def parse_fill(fill: str) -> dict       # {"kind": "solid", "colour": rgba} or {"kind": "gradient", "angle": float, "stops": [(rgba, 0..1)]}
def read_deck(raw: str | dict | list) -> dict               # {"name", "layout", "pictures", "cards": [dict[str, str]]}
def parse_runs(paragraph: str) -> list[tuple[str, str]]     # kinds: "text", "bold", "italic", "icon"
def split_paragraphs(text: str) -> list[dict]               # [{"runs": [...], "flavour": bool}]
def fit_line(text: str, width: float, start_px: float, measure) -> tuple[float, bool]        # (px, shrunk a lot)
def fit_block(paragraphs: list[dict], width: float, height: float, max_px: float, min_px: float, step: float, measure) -> dict
        # {"px": float, "fits": bool, "lines": [{"paragraph": int, "units": [(kind, text)]}]}
def block_height(lines: list[dict], paragraphs: list[dict], px: float) -> float
def card_px(layout: dict, dpi: int | None = None) -> tuple[int, int]
def card_label(card: dict, index: int) -> str               # the name shown in reports
# measure(kind: str, text: str, px: float) -> float         # width in px; kinds "text", "bold", "italic"
def half_up(x: float) -> int                                # floor(x + 0.5); JS: Math.round. Every rounding in card_core uses it
def stat_part(text: str) -> float | None                    # a stat as a part of its bar, 0..1; None when it is no number
def field_filled(field: dict, card: dict) -> bool           # a column the field takes holds more than spaces
LINE_HEIGHT = 1.2; PARAGRAPH_GAP = 0.45; FLAVOUR_GAP = 0.8  # of a text block, in em
SMALLEST_LINE_PX = 4                                        # a single line is never set smaller
def unit_width(unit: tuple[str, str], px: float, measure, ink: bool = False) -> float   # ink: without the trailing space
def line_width(units: list[tuple[str, str]], px: float, measure) -> float                # without the space at its end
def paragraph_gap(paragraph: dict, px: float) -> float      # the space above a paragraph that is not the first

# nodes/card_draw.py
CARDS_DIR: str                                              # <pack>/web/cards
class Fonts:
    def __init__(self, layout: dict, font_dirs: list[str]): ...
    def get(self, role: str, px: float, weight: int | None = None, italic: bool = False): ...   # PIL font
    def measure(self, role: str, weight: int | None = None): ...                                 # a measure function
    def has_italic(self, role: str) -> bool: ...
    def run_font(self, role: str, kind: str, px: float, weight: int | None = None): ...          # the font of a text run
class Pictures:                                             # where a card's pictures come from
    def __init__(self, wired: dict | None = None, folders: dict | None = None, samples_dir: str | None = None): ...
    def get(self, column: str, name: str): ...              # PIL image or None
    def icon(self, name: str): ...                          # PIL image or None
def render_card(layout: dict, card: dict, pictures: Pictures, *, dpi: int | None = None, corners: str = "square",
                font_dirs: list[str] | None = None) -> tuple["Image.Image", list[dict]]
        # RGBA picture and warnings: {"field": str, "kind": "text" | "picture" | "icon" | "font", "message": str}
def report_lines(cards: list[dict], warnings: list[list[dict]]) -> list[str]
```
```js
// web/js/card_support.js
export function supportBar(node)   // -> { el, left }   el: the bar; left: the empty left part for file controls
export const SUPPORT_LINKS         // [{ label, hint, href }], Patreon first
```

**What the build and the review of plan 01 settled** (2026-12-22), for every later plan. Task 8 of plan 01 (the
fixes from the review) brings the code for the points that Tasks 1 to 7 did not build:

- **Where a line may break.** Only at a space or a tab. What stands together without one stays together: `**Swift**.`,
  `{3}:`, `{ember}{ember}`, and two words joined by a non-breaking space. Only a group that is wider than the box by
  itself is broken between its parts. A text block takes the largest size at which no group had to be broken; only
  when no size down to `min` allows that, the largest size that fits with a broken group (`fit_block`).
- **A text block shrinks for its width too.** A size fits when the height fits and no line is wider than the box, so
  one long word makes the text smaller before it is cut.
- **Text marks.** `**bold**` and `*italic*` count only when a character that is neither a space nor a star stands
  right inside them: `2 * 3 * 4` stays as written. `***x***` is bold. Bold words have the larger of 700 and the
  field's weight. A mark ends at the first place it can, so `**2** damage to **each**` is two bold words. A mark
  inside the other kind is dropped and the outer one wins: `*Deals **2** damage.*` is italic as a whole, and flavour
  text; the inner mark may touch the outer one's edge (`*She said **no***`). Bold words do not run over another
  pair of stars. The patterns in `card_core.py` name their characters (no `\s`, no `.`) and work unchanged in JavaScript;
  the list `parse_runs` in `tests/card_cases.json` pins them, and the JavaScript check reads that list too.
- **A wrong value in a layout stops when the layout is read,** with a sentence that names the field and the key:
  colours and fills, `scale` (above 0, at most 2), `weight` (1 to 1000), `max` and `min` (above 0), `lineW`,
  `borderW`, `radius` and `cols` (0 or more). A default is used only for a missing key, never for a 0.
- **List columns.** Missing numbers in `cols` share what is left of 1; a sum above 1 is brought down to 1.
- **Nothing vanishes without a word.** A text or cell that is not empty and has no room, a stat that is no number
  (`stat_part`), what stands outside braces in an `icons` field (`3 ember` for `{3}{ember}`), a fourth cell in a
  list row, and words in a box that lies wholly outside the card each give a warning. Empty braces are no mistake:
  a layout may write `{[cost]}` and the column may be empty.
- **Differences between Python and JavaScript the twin must respect.** Add floats with a plain loop (Python's `sum()`
  corrects rounding errors, a JavaScript loop does not). Look up a map with an own-key test (`constructor` and
  `__proto__` are found in a plain JavaScript object). Never take the order of columns from the keys of a card:
  JavaScript puts names that are whole numbers first. For the same reason a font role cannot be named with digits only
  (issue 15): the first role of a layout draws the number of a cost disc, and the two languages would not agree which it is. A number as a card value gives the same text in both only for
  ordinary numbers (not below 0.0001, not above 1e15); card values are texts in every file the nodes write.
  The breaker adds widths unit by unit onto the running width of the line, in the order `line_width` uses; the twin
  adds in the same order, or the two differ where a line fits exactly. `\s`, `.` and a bare `strip()` do not mean
  quite the same in both languages (`\ufeff`, `\x1c` to `\x1f`, `\x85`, `\u2028`): where `card_core.py` still uses
  them (the marks pattern, icon names, `field_shown`, colours), the twin names the same characters explicitly.
  `stat_part` reads the digits 0 to 9 only. When a map of `colorBy` holds two wrong colours, Python names the first
  in the order of the file; a test of the twin must not pin which of two it names.
- **What the browser draft must copy from `card_draw.py`,** because it is not in `card_core.py`: the widths of list
  columns (`_list_cols`: no `cols` gives 0.3, 0.5, 0.2; an empty list three equal columns; missing numbers share
  the rest of 1; a sum above 1 is brought down to 1) and the space beside a single line (22 % of the box height, at
  most 12 % of its width, none when centred). An empty colour text counts as not set, also in the maps of `colorBy`
  and `fillBy`.
- **Rounding.** `card_core.py` rounds with `half_up` (exact halves go up), because Python's `round` takes them to the
  even number and JavaScript's `Math.round` does not. The twin uses `Math.round`. `card_draw.py` has no twin and may
  round as it likes.
- **Inter has an optical-size axis.** Python leaves it at the font's default. A browser sets it from the text size
  unless told otherwise, and the widths then differ. Every card drawn in the browser gets `font-optical-sizing: none`.
- **Font weight is set by the axis name** `wght`, not by the position of the axis.
- **A text block shrinks in steps of** `0.25 * dpi / 300` px, so line breaks stay about the same at every DPI.
- **An icon inside bold or italic words is an icon.** A paragraph is flavour text when it is italic as a whole.
- **`mask` is white where the card is.** ComfyUI's Load Image gives the opposite.
- **`Pictures.folders` is kept but not read** until plan 05.

### Plan 02
As built (merged 2026-12-22). Read the files for the details; these are the names later plans use.
```js
// web/js/card_core.js: twins of plan 01's card_core.py (same names in camelCase, readers give { ok, layout | deck } or { ok: false, error }), and
export function writeLayout(layout)            // -> pretty JSON text, number lists on one line
export function safeName(text)                 // a name a file may be written under: no / \ : * ? " < > | %, no ".json", at most 80 characters
export const isSafeName                        // (name) -> true for a text that safeName leaves as it is: the only names a file is WRITTEN under
export const isListedName                      // (name) -> true for a file of the folder that may be read and removed (no / \ % : and no control character)
export function sameJson(a, b)                 // true when two JSON texts hold the same value
export const STANDARD_SIZES                    // [{ key, name, width_mm, height_mm }] the six of issue 2
export function standardSize({ size }) / sizeLabel(layout) / setStandardSize(layout, key) / turnCard(layout)
export const boxToMm, mmToBox                  // (box, layout) -> [x, y, w, h] in mm, and back
export function moveBox(box, dx, dy)           // moving keeps the size; a box smaller than the card stays on it, a larger one keeps covering it
export function holdBox(box)                   // for the resize handle: on the card, not smaller than 2 % x 1.5 %
export function snapBox(box, layout, stepMm) / newField(kind, layout) / makeHistory(limit)
export function wordGroups(runs)               // what stands together without a space
export function cutText(text, most)            // a shown text is cut at MOST_SHOWN characters, with a warning
export const MOST_TEXT_PX = 500, MOST_FIELDS = 200, MOST_CHARS = 2000, MOST_SHOWN = 4000     // the limits read_layout has too
export const STARTERS, STARTER_DECKS, SAMPLE_NAMES, PACK_FONTS      // what the pack ships under web/cards/
// web/js/card_ui.js
export function el(tag, cls, text, title)      // text from a file goes through textOf; never innerHTML
export function injectStyle(id, css)
export const assetUrl                          // (rel) -> URL of a file under web/cards/
export async function loadFonts(layout)        // registers the layout's font files with document.fonts; call it before drawCard
export function fontFamily(layout, role, italic, weight) / missingFont(layout, role, italic, weight)
export function popover(anchor, content, width, onClose)   // -> { close }, closes on a click outside and on Escape
export function ask(anchor, question, answers) / askName(anchor, question, proposal)   // -> Promise
export const isAsking                          // () -> true while a question is open: an editor's keys must rest then
export function statusLine(parent)             // -> { say(text, kind) }
export function claimKey(e)                    // keeps a key from ComfyUI (its undo is wrapped once, inside a try)
export const files                             // { list(dir), read(path), write(path, text), remove(path) } over userdata; read gives null for a missing file and throws for any other failure
export function fileBar(opts)                  // -> { el, name(), setName(name, origin), refresh(), reload() }
        // opts as in plan 02 task 3, plus starterNames (names no file of one's own may take). Call refresh() after every change of
        // the text and reload() after a workflow has loaded. importers[0].read also checks every file the bar opens or saves.
        // describe(text) throws an Error with a sentence for a file it cannot read; the list then says "cannot be read".
// web/js/card_draw.js
export function drawCard(root, layout, card, width, pictures)  // -> warnings; pictures: { url(column, name), iconUrl(name) }
export const samplePictures
// web/js/card_layout.js keeps on the node: node._cardLayout (the layout object, null while the text cannot be read),
// node._cardSample = { cards, index } (reset whenever a layout is opened or loaded), node._cardLayoutEditor.drawCard()
```

**What the build and the two reviews of plan 02 settled** (2026-12-22):

- **A file is written only under a name that passes `isSafeName`,** and one function builds every path. What comes
  with a workflow (`node.properties.cardFile`) is not trusted: a name or origin that does not pass makes Save ask for a
  name. A percent sign cannot stay in a name, because ComfyUI decodes such a name a second time. Every later file bar
  (decks, plan 04) goes through the same `fileBar`; do not build paths anywhere else.
- **Before a Save over one's own file the bar reads it** and asks when it holds another text than this node last read
  or wrote.
- **Limits in a layout, the same in Python and JavaScript:** `max` and `min` at most 500, `lineW` and `borderW` at most
  200, `radius` at most 100, every number of a box from -4 to 4, at most 200 fields, `takes`, `showIf`, `label` and a
  field's `name` at most 2,000 characters, a card side at most 2000 mm, at most 2400 dpi. A whole number too large
  for a float is no number. `NaN` and `Infinity` are no JSON.
- **A shown text is cut at 4,000 characters** with a warning (not a picture's file name).
- **`fit_line` jumps near the size that fits, but never below 64 px,** and then steps as before. Below 64 px a font's
  widths grow in whole-pixel steps, and a jump there gave other results than the plain loop.
- **Known and left:** a text block at the limits (a whole card, `max` 500, thousands of characters) takes seconds to
  fit, in both languages. A small picture of a card (a preview in a list) should not search for text sizes at all;
  plan 04 does that when it builds the deck list.
- **In the editor:** moving a box keeps its size (`moveBox`); the resize handle uses `holdBox`; a typed width or height
  may be up to 2. Plan 03 decides how far a box may leave the card for the bleed.
- **An empty `deck` on the Composer** with a wired layout makes one empty card, until the Deckbuilder exists.
```python
# nodes/card_nodes.py
class ITLCardLayout(io.ComfyNode)        # input layout_json (hidden STRING); output "layout" STRING
```

### Plan 03
```python
SIZE_LIMITS_MM = (20.0, 300.0)
def to_mm(value: float, unit: str, dpi: int) -> float       # unit: "mm", "in", "px"
def from_mm(mm: float, unit: str, dpi: int) -> float
def parse_number(text: str) -> float | None                 # accepts a decimal comma
def read_sizes(raw: str) -> tuple[list[dict], str]          # (sizes, problem sentence or "")
def write_sizes(sizes: list[dict]) -> str
def size_ok(width_mm: float, height_mm: float) -> bool      # both sides inside SIZE_LIMITS_MM
def bleed_px(layout: dict, dpi: int | None = None) -> int   # the bleed on one side, in whole pixels
def card_px(layout, dpi=None, bleed=False) -> tuple[int, int]      # with bleed: the cut size plus bleed_px on every side
def crosses_safe_edge(field: dict, layout: dict) -> bool    # a text, text block, list or icons field closer to the cut than safe_mm
# render_card gains: edge: str = "cut"   ("cut" or "bleed")
# web/js/card_core.js also has: setCustomSize, setOwnSize, addSize, removeSize, sizeChoice, isSizeNameTaken,
#                               readSizes -> { sizes, problem }, cardPx(layout, dpi, { bleed: true })
```
- **How a card with bleed is made (decided 2026-12-22, after the first build):** the card is drawn exactly as at cut
  size, then its own edge is mirrored outwards by `bleed_px` on every side. The cut-size card lies unchanged in the
  middle, at exactly (`bleed_px`, `bleed_px`). No field is widened and there is no warning about the bleed. A first
  rule that stretched edge fields into the bleed made frame pictures grow away from their texts; `edge_sides` went
  with it. Plan 07 takes the bleed in pixels from `bleed_px`, never by rounding the whole size.
- The Composer's inputs end with `edge` (`cut size`, `with bleed`).

**What the build and the review of plan 03 settled** (merged 2026-12-22):

- **A typed number that is refused changes nothing.** A field remembers the value it had when it got the focus. While
  typing, a text that is allowed is taken at once; a text that is not allowed turns the field red and puts the
  remembered value back; a field left with a refused text shows the value again. One edit of a field is one step of
  undo, made when the field is left (`blur`; `change` does not fire when the text ends as it began). The size fields
  of the Layout editor work this way (`buildSizeInputs` in `web/js/card_layout.js`).
  **Still open:** the number fields in a field's settings of the Layout editor (the box in mm, largest and smallest
  text size) do not: typing `500` takes `50` on the way. Plan 04 builds one helper for typed numbers in
  `web/js/card_ui.js`, uses it for the Deckbuilder and moves these fields to it.
- **Check typed fields with typed keys.** A test browser's `fill()` sets the whole value at once and hides what
  happens on the way to it. Use `press_sequentially` or `keyboard.type`.
- **Before a shared file is written, it is read again,** and a problem the person was not asked about stops the write
  with a sentence (`sizes.json`; the file bar does the same for layouts).
- **`sizes.json`:** at most 100 sizes, names of at most 60 characters, sides from 20 to 300 mm; `Custom` and the names
  of the standard sizes are left out when the file is read. Its path is a fixed text in the code.
- **Units and limits:** a layout file always holds millimetres; `node.properties.cardUnit` is only how numbers are
  shown, and only `mm`, `in`, `px` are taken from a workflow.
- **Known differences between Python and JavaScript, left:** a `sizes.json` with a whole number of 5,000 digits or a
  value nested 3,000 deep (Python calls the file no JSON, the browser leaves out the entry; only the browser reads the
  file); `to_mm` and `from_mm` with a dpi of 0 or numbers near the limit of a float.
- **A text turned by another angle than a quarter turn** is not checked against the safe edge.

### Plan 04
```python
MOST_CARDS = 5000; MOST_COLUMNS = 200; MOST_COLUMN_NAME = 200; MOST_VALUE = 100_000   # of a deck; the same in card_core.js
MAKE = ("all cards", "only the chosen card")
def read_csv(text: str) -> list[dict[str, str]]             # raises ValueError with a sentence
def write_csv(columns: list[str], cards: list[dict], separator: str = ",") -> str   # "," or ";"
def all_columns(layout: dict, cards: list[dict]) -> tuple[list[str], list[str]]   # (shown, not used by the layout)
def select_cards(cards: list[dict], make: str, card_number: int) -> list[tuple[int, dict]]   # (place in the deck from 0, card)
def read_deck(raw) -> dict                                  # {"name", "layout", "pictures", "cards"} and the unknown keys; pictures is {} when there is none
def write_deck(deck: dict) -> str                           # JS: writeDeck; "pictures" is left out while it is empty
# nodes/card_draw.py: report_lines(cards, warnings, places=None)   # places: of the cards in their deck, when not all are made
class ITLCardDeckbuilder(io.ComfyNode)   # inputs layout, json_in, deck_json (hidden); outputs "deck", "count"
# ITLCardComposer: its inputs end with make, card_number (after edge)
```
```js
// web/js/card_core.js: readCsv and selectCards give the plain list, or { ok: false, error }; allColumns gives [shown, unused].
// Only in JavaScript: cellKind(layout, column) -> "line" | "long" | "choice" | "picture" | "icons", choices(layout, column),
//   filterCards(cards, query), moveCard(cards, from, to), blankCard(columns), cellText(card, name), setCell(card, name, value),
//   isSheetColumn(name)
// web/js/card_deckbuilder.js keeps on the node:
//   node._cardDeck (the deck object, or null), node._cardChosen (index), node._cardDeckEditor (class DeckEditor),
//   node._cardDeckChanged(reason), node._cardRedraw(), node._cardLayoutSaved(name, before)
export function upstreamLayoutNode(node)       // the ITL Card Layout node wired into "layout", or null
export function upstreamLayout(node)           // its layout object, or null
export function deckbuildersBehind(layoutNode) // the Deckbuilders that take their layout from it, nearest first
export function composersBehind(node, { resting = false } = {})   // the Composers that make this node's deck; resting: the muted and bypassed ones
// web/js/card_ui.js: numberField({ read, take, parse, allowed, format, held, putBack, done }), isTextField(el), claimKey(e);
//   fileBar has the settings named(text, name), saved(name, before), opened(), mayImport(anchor); an exporter may have said();
//   the bar gives importText(importer, text, fileName, anchor)
// web/js/card_draw.js: drawCard(root, layout, card, width, pictures, { quick = false } = {})   // quick: only for the Open lists
```

**What the build and the two reviews of plan 04 settled** (merged 2026-12-22):

- **A deck has limits, the same in both languages:** 5,000 cards, 200 columns, column names of 200 characters, texts of
  100,000 characters, an import of 20 MB. Each is refused with a sentence.
- **A cell is read with `cellText` and set with `setCell`,** never by plain assignment: a column may be called
  `__proto__`.
- **A text with a line break gets a text box,** whatever its column is (`cellColumn`). A browser takes line breaks out
  of a one-line input, and the next key would write the text back without them.
- **Changing the deck from code:** `editor.edit(change, reason)` or `node._cardDeckChanged(reason)`. With any reason
  but `"typing"`, every built card shows what the deck holds afterwards (`showCells`), a cell that is being typed in
  keeps the focus, and the list is put together anew.
- **Steps of ComfyUI's undo.** ComfyUI looks at the graph before a click does its work. So a card node tells it when a
  change is complete (`keepStep`: the canvas's `emitBeforeChange()` and `emitAfterChange()`, guarded): after every
  change made by a button, when a typed cell is left (`change`), and after Open, New and Import (the file bar's
  `opened`). Without it a change lands in the step of whatever is clicked next.
- **Delete and Backspace never remove a card node from inside its editor.** A `keydown` listener on `window` in the
  capture phase, taken away in `onRemoved`; a text field keeps its keys (`isTextField`); otherwise `claimKey(e)`.
- **The wheel in ComfyUI's new node design** goes to an element only when it carries `data-capture-wheel="true"` and
  holds the focus or the element that has it. A list that scrolls gets the mark, `tabIndex = -1`, and the focus on a
  `pointerdown` that lands on nothing else.
- **One card through the Composer:** the values go to ComfyUI through the widgets' `serializeValue` for one run and
  are never written into the widgets. A node inside a subgraph is named for the server by the ids that lead to it
  (`6:3`). `app.queuePrompt` gives `false` without an error both for a refused run and when it was still sending
  another one; the node says which it was.
- **CSV:** the separator (comma, semicolon or tab) is found in the first line that has text. Export writes `;` or `,`,
  a byte order mark and `\r\n`, and quotes a cell with any separator, a quote, `\r` or `\n`. A text that stands in no
  column with a name is refused with its row. What counts as blank is the pack's own list (space, tab, `\r`, `\n`,
  U+00A0), never `strip()` or `trim()`.
- **What Excel changes in a sheet cannot be brought back** (`001` to `1`, `1/2` to a date). The README says how to
  import a sheet so it does not happen. No mark is put in front of texts that start with `=`, `+` or `-`.
- **A small card picture is drawn quickly only where that is asked for** (`quick: true`, the Open lists), never by a
  guess from its width.
- **The layout a deck names is a hint.** The deck follows its layout to a new name when the layout is saved under
  one, and the line that names another layout has a button that ends it.
- **"Read from JSON" after a run that found nothing changed** works through `has_intermediate_output`, set only where
  this ComfyUI knows the word.
- **Known and left:** an import into a deck that is not saved asks two questions. A Composer inside a subgraph is not
  found from a Deckbuilder outside it. A column name with a blank at its start or end comes back from a sheet without
  it. Typing in a very long text gets slow, because the draft looks for the text size at every key (about 0.07 s per
  key at 600 characters, 0.18 s at 1,000).

### Plan 05
```python
PICTURE_EXTS = (".png", ".jpg", ".jpeg", ".webp")
def natural_key(name: str)
def folder_pictures(paths: list[str]) -> list[str]          # directly in the folder, natural order
def reread(known: list[dict], found: list[dict]) -> dict    # {"new": [...], "changed": [...], "unchanged": [...]}
def find_picture(files: list[dict], value: str) -> dict | None
def match_by_name(cards, column: str, files: list[dict], name_column: str) -> tuple[list[dict], dict]
def picture_sources(layout: dict, cards: list[dict]) -> list[str]  # the picture columns, then "icons" when needed
def safe_subpath(base: str, subfolder: str, name: str = "") -> str # raises when it leaves base or the place has another form
MOST_PICTURES = 2000                                               # of one folder of a deck
def is_picture_subfolder(text) -> bool                             # exactly itl_cards/<a>/<b>, each of A-Z a-z 0-9 _ -
def is_picture_name(name) -> bool                                  # a file name the pack copies and shows
def stem(name: str) -> str                                         # without its ending
def slug(text) -> str                                              # public; see "what plan 05 settled" for its rule
# read_deck checks deck["pictures"] (plan 05, "Brought in line", decision 1); a part's "folder" may be "" (single pictures)
# nodes/card_draw.py: folders_of(deck, input_dir) -> dict for Pictures(folders=...); class PictureProblem(ValueError):
#   Pictures.get and Pictures.icon raise it for a listed file that is missing or cannot be read. Every caller catches it.
# nodes/card_nodes.py: _pictures_on_disk(deck), used by the fingerprints of the Deckbuilder and the Composer
```
```js
// web/js/card_core.js, beside the twins: naturalCompare(a, b) (the order as a compare function), quoted(text),
//   pictureSubfolder(deckName, part, folderName, salt = ""), artColumns(layout), nameColumn(layout), namesTwice(files),
//   addSingles(files, entries), withMissing(read, missing), afterUploads(files, read, entries, failed)
// web/js/card_pictures.js: pickFolder() -> { folder, files, handle } | null, pickFiles(), rememberFolder(key, handle),
//   rereadFolder(key) -> { folder, files } | "ask", isSameFolder(key, handle), missingCopies(files, subfolder),
//   uploadPictures(files, subfolder, onProgress), partOf(deck, column), fileUrl(part, file) -> address | null,
//   pictureUrl(part, name), deckPictures(deck) -> { url(column, name), iconUrl(name) }
// DeckEditor (web/js/card_deckbuilder.js): isReading and reading(run) (one read at a time), chooseFolder, readAgain, addPictures,
//   pictureOf(card, column) -> address | null, copyOf(part, file) -> "asked" | "there" | "missing" | "gone", pictureCell, cardThumb,
//   openPicker(card, name, anchor), openPanel(anchor, content, width), noteMissing(img), showAgain(); a cell that shows more
//   than its value sets input.itlShow
// web/js/card_ui.js: an importer's and an exporter's said is a function, called after the import or export
```

**What the build and the two reviews of plan 05 settled** (merged 2026-12-23):

- **Where the copies go.** A picked folder is copied into `input/itl_cards/<a>/<b>`, each part 1 to 80 of `A-Z a-z 0-9 _ -`.
  `<a>` is the deck's name, cleaned; `<b>` is the column and the folder's name, cleaned, and always ends in a hash of
  both, so no two folders of a deck share a place. Another folder that takes the place of one before gets a salt, so it
  never writes over the old copies. Every place and every file name is checked before a request is sent or a file is
  opened, in the page and in Python. Two reviews could not get a file read or written anywhere else.
- **A deck's `pictures` is checked by `read_deck`** in both languages: at most 20 parts, 2,000 files a part, file names
  without `/`, `\`, `..` or control characters. A deck that fails is refused with a sentence.
- **The order of names is the one a file manager shows,** the same in both languages: lower case, runs of digits by their
  value, everything else by code point, a digit run counting as `0`. Never `localeCompare`.
- **`slug`:** NFKD; the accents U+0300 to U+036F go, and so do the marks of symbols and the variation selectors
  (U+20D0 to U+20FF, U+FE00 to U+FE0F, U+E0100 to U+E01EF); lower case; `ß` becomes `ss`; NFC; every run of characters
  that are not letters, digits or marks becomes `-`. The marks of other scripts stay. Plan 06 uses it for file names.
- **Match by name** gives each card a rank for each file and takes the highest: the same name first (the id before the
  name), then a file that holds the card's keys as whole words (more keys, a name key, a picture not used yet, fewer
  other words), then a name that holds the file's name. A file that is another card's exact name is left to that card.
  The rule was run as a prototype against 38 cases before it was built; the cases are the shared list `match`.
  **A rule that decides between candidates is written as a prototype with hostile cases before it goes into a plan.**
- **A re-read never deletes a file.** A list keeps a picture that is gone from the folder; another folder starts the list
  anew and leaves the old copies on disk.
- **Missing copies** (a deck opened on another PC) are found by a `HEAD` question to `/view`, one per file and read, and
  made again by ⟳ or "Choose folder…". What is in neither the folder nor `input` is named.
- **An import that brings only cards keeps the folders** (a sheet, a plain list, "Read from JSON").
- **No file of a deck's folder stops a run.** Any error while it is opened is a warning in the report, and the card is
  made without it. A sample of the pack that cannot be read still raises.
- **A changed picture file makes its cards again:** both nodes add the state on disk of the deck's files to their
  fingerprint, because ComfyUI does not hand a wired deck to the Composer's.
- **The picker:** at most 60 pictures at a time, lazy `<img>` elements, Enter takes the first picture shown and nothing
  when none is, a held key does nothing.
- **Known and left:** two decks of one name in two nodes share a place. Without the browser's folder dialog another
  folder of the same name cannot be told from the same folder. `x.png` and `X.png` become one file on Windows. A card
  whose title equals another card's name gets that card's picture. No automated test covers the page code that reads,
  copies and asks (`chooseFolder`, `bringIn`, `missingCopies`, `isSameFolder`, `noteMissing`); it is checked in the
  browser. ⟳ with 2,000 listed files takes about 6 s. The system's real folder dialog, a real Firefox and the ComfyUI
  desktop app were never driven.

### Plan 11
```python
DEFAULT_PLACE = (50.0, 45.0, 100.0)
def parse_place(text) -> tuple[float, float, float] | None  # (across %, down %, zoom %)
def write_place(place) -> str                               # "50 35 115"
def cover_box(pic_w, pic_h, box_w, box_h, place) -> tuple[float, float, float, float]   # the part of the picture shown
def place_of(field: dict, card: dict, layout: dict | None = None) -> tuple[float, float, float]   # the card's value, else the field's
def place_problem(field: dict, card: dict, layout: dict | None = None) -> str   # the warning for a placing that cannot be read, or ""
def place_column(field: dict, layout: dict | None = None) -> str | None        # "<column>_place", or None when the layout reads that column itself
def drag_place(place, dx, dy, pic_w, pic_h, box_w, box_h) -> tuple[float, float, float]
def place_columns(layout: dict, cards: list[dict]) -> list[str]    # the "<picture column>_place" columns the cards have
# zoom is 100 to 300; a field may have "place", read by read_layout; all_columns leaves the place columns out.
# Hand the layout to place_of, place_problem and place_column: without it a column the layout reads itself is taken for a placing.
```
```js
// web/js/card_core.js: stripChars(text, chars) and stripEnd(text, chars) take characters off the ends of a text by walking in;
//   strip(text) is Python's strip(). NAME_EDGE, BLANK and CSV_NAME_EDGE are lists of characters now, not patterns.
//   Also: placeFields(layout), nudgePlace, turnWheel(wheel, event, now), placeAfter(before, now, standard), typedPlace,
//   filterCards(cards, query, skip = []), MOST_ZOOM
// web/js/card_draw.js: placeImage(img, place) sets the CSS of a placed picture, for the draft and the panel
// DeckEditor: canPlace, openPlacing(card, anchor, wanted), placeAll(card, field, layout, anchor), seenPicture(card, column),
//   openPanel(anchor, content, width, onClose)
```

**What the build and the review of plan 11 settled** (merged 2026-12-23):

- **No pattern with `X+$` or `^X+|X+$` on a text that comes from a file.** A browser tries such a pattern at every place of
  a long run, so the time grows with its square: a deck with one text of 100,000 blanks froze the page for 18 s, in code of
  plans 02 to 05. Ends are trimmed with `stripChars` and `stripEnd` in JavaScript and with `str.strip(chars)` in Python. The
  check "a long run of blanks inside a text takes no time" in both test files is where a new reader is added. A pattern with
  blanks on both sides of something has the same fault (`[ \t]*,[ \t]*`); the reader of a placing shows how to avoid it.
- **Everything a layout names has a length:** a font role and the name of a font file at most 200 characters, at most 50
  roles.
- **A placing** is three numbers as text, across and down from 0 to 100 and zoom from 100 to 300, kept in the card's column
  `<picture column>_place` and as `place` of a field. With none, a card is drawn exactly as before (50 45 100).
- **A column the layout reads itself is never taken for a placing,** whatever it is called.
- **The finished card and the page show the same part:** `cover_box` in Python, and in the page `object-position` with a
  `scale` about the same point. They were within 1.3 px of each other for the panel and 3.9 px for the small draft.
- **A gesture is one step of undo, and one that changes nothing leaves nothing:** a drag, a turn of the wheel, a held key or
  a pull of the slider writes with the reason `"typing"` and tells ComfyUI once at its end; when it ends where it began, the
  text of before is put back and nothing is told.
- **The wheel is counted by distance** (100 px a notch, three lines a notch), because a touchpad sends many small events.
- **Only the first pointer drags.**
- **The search does not look into hidden columns.**
- **Known and left:** Python takes up to about one second per card for a text built to be slow (4,000 characters of `**a `
  repeated): the pattern for marks of plan 01 is at fault, and a run can be stopped between two cards. The Layout node's
  sample card follows a drag after a rest of 150 ms. With `art` and `art_place` both as picture columns, the small picture
  above "Place" is `art` while the panel places `art_place`. The panel's page code has no automated test beyond
  `turnWheel`, `placeAfter` and `typedPlace`. A real touchpad, a touchscreen and a real Firefox were not tried.

### Plan 12
```js
// web/js/card_core.js. Those that change a text give { text, start, end }. One that cannot do what was meant changes nothing and
// gives refused: true with why: "stars" | "touching" | "icon" | "long" | "list" ("inside" went with plan 13).
export function toggleMarks(text, start, end, mark)   // "**" or "*"; with nothing chosen: on or off for what is typed next
export function toggleFlavour(text, cursor)
export function insertToken(text, start, end, name)
export function removeLastToken(text)                 // -> text
export function suggestTokens(text, cursor, names)    // -> { from, names } or null
export function applySuggestion(text, cursor, name)
export function costParts(text, find)                 // -> [{ kind: "icon" | "number" | "unknown", name }]; find(name) -> the name as kept, or null
export function lineStyles(line)                      // -> { styles, stretches }: the reader with places
export function cellMarks(layout, column)             // -> "text" | "list" | "icons" | null: where the card reads marks in a column
export function inFirstPart(text, start, end)         // of a list
export function changeFirstPart(change, text, start, end)   // one of these functions, held to the first part of a row
// While typing. Each gives { text, start, end } to write in place of the key, or null when the key is the browser's:
export function typedBlank(text, start, end, blank = " ")
export function typedBreak(text, start, end, typed = "\n")  // "\n", or "|" in a list
export function deletedPair(text, start, end)
// DeckEditor (web/js/card_deckbuilder.js): an entry of this.columns has `marks` beside `kind`; a text box whose text is read for
//   marks has box.itlCell = { card, name, marks }; write(box, change) writes into a box as typing does and gives it the focus;
//   writeMark(box, change) is the same for bold, italic and flavour text; typing(e, box) is the `beforeinput` listener;
//   cellHead(block, card, column, input); block.itlHeads = [{ head, input, row }], with row null until buildRows(block);
//   fill() and growAll() end in holdLines().
```

**What the build and the three reviews of plan 12 settled** (merged 2026-12-23):

- **The helpers act only where the card reads marks.** `cellMarks` says where: a text block everywhere, a list in the first part of
  a row (and, with a pattern, only for the columns in front of its first `|`), a cost for icons alone, every other box nowhere.
- **Everything a helper writes is read again by the card's reader** (`lineStyles`, which reads as `parseRuns` does). A press that
  would be drawn in another way than it is meant changes nothing and says why. (Plan 13: a word can be bold and italic.)
- **With nothing chosen, B and I are on and off for what is typed next,** judged with a letter typed at the cursor. (Plan 13 replaced
  the rules that follow by one; see there.) The rules were in plan 12, Tasks 6 to 8: a pair that waits for its words is finished (`finishPair`); at an end of marked words the cursor steps over
  their stars; inside them they end and begin again; the other key ends them and begins its own.
- **Blanks stay outside the marks,** because the reader takes no mark with a blank on its inner side. That is why the page asks the
  core before the browser types a blank, a line break, a `|` in a list, or deletes in an empty pair (`beforeinput`).
- **No mark reaches over a line break, or behind the first `|` of a row of a list.**
- **One way to write into a text box:** `applyToBox` with `document.execCommand`, so that the box's own undo takes the change back; a
  box without the focus gets it first. One press is one step of undo.
- **Ctrl+B and Ctrl+I never leave a text field of the node.**
- **A line of more than 4,000 characters is not touched** by a helper: the pattern for marks is slow there.
- **What is built for every card costs time at every change.** The rows of buttons are built when the pointer or the focus first
  comes to a card. With 2,000 built cards a change that is not typing took 1.8 s before the helpers and takes 2.1 s with them.
- **A rule about what is typed is run before it is built:** as sequences of keys (a press, words, a press, words, with a blank
  first and last, with Enter), at every place of the cursor of realistic texts, judged by `parseRuns`. The rule of this plan was
  wrong three times in ways that only such a run showed. The check "a press, typed words, a press, typed words" in
  `tests/js/card_core.check.mjs` is that run; a new key that is typed goes into its `type`.
- **Known and left:** the lists at the ends of Tasks 6, 7 and 8 of plan 12. In short: a pair that nothing is typed into stays as
  stars until the key is pressed again; a blank typed last inside a pair needs a key after it; a keyboard that composes and a
  pasted text are the browser's; texts with three stars or with marks inside marks, which the buttons never write, are served
  less well; no check in the repo runs the page code; a real Firefox was not driven.

### Plan 13
```python
# nodes/card_core.py (twin: web/js/card_core.js)
def parse_runs(paragraph: str) -> list[tuple[str, str]]     # kinds: "text", "bold", "italic", "both", "icon"
# split_paragraphs: flavour is true when every part is italic or both
# nodes/card_draw.py: Fonts.run_font(role, "both", px, weight): the italic file at the weight of bold; without an italic file as "bold"
```
```js
// web/js/card_core.js, for the page alone. A style is two flags, bold 1 and italic 2; MARKS.both is "***".
export function lineStyles(line)                      // styles: "plain" | "bold" | "italic" | "both" | null; stretches: [from, to, kind, stars, isInner]
export function toggleMarks(text, start, end, mark, countsIcons = false)
// toggleFlavour, typedBlank, typedBreak, deletedPair as in plan 12; why is "stars" | "touching" | "icon" | "long" | "list"
// inside the block: remarked(line, wanted, from, to, isNested), restyled, settled(line, at), touching(stretches, start, end), pressedAt(line, cursor, mark)
```

**What the build and the two reviews of plan 13 settled** (merged 2026-12-23):

- **A word can be plain, bold, italic, or both.** `***x***` is both, and marks inside marked words add theirs. Three stars take no star
  between them but one with a blank on each side. A card without three stars and without marks inside marks is drawn pixel for
  pixel as before. A line that is italic or both as a whole is flavour text.
- **Both is drawn with the italic file at the weight of bold;** a role without an italic file draws it as bold and says `the font
  "<role>" has no italic file, so nothing in it is drawn italic`. No font file was added. Plan 10 must know this, and that an
  italic file of one weight draws both as italic without a word.
- **B and I are two switches.** With words chosen the key's flag goes on for all of them, or off when all have it; an icon beside
  words does not count, but for the flavour button it does. With nothing chosen there is ONE rule: a letter is typed at the
  cursor in thought, gets the style with the key's flag switched, the marked words that touch it are written anew (`remarked`),
  and the letter is taken out again. Enter and Backspace use the same rule. What is written is read again and must be read as
  meant, else the press is refused.
- **What the marks cannot say is refused, with the sentence about the space.** By trying every way to set stars: of the 336 rows
  of two to four glued letters in every mix of styles, 66 cannot be said (bold right behind italic words, in short).
- **A rule about keys is tested with every key in every order.** The first prototype of this plan failed at B and then I, because
  its sequences pressed one key at a time; the builder found it and stopped. The checks "both keys, in every order" and "every row
  of styles" in `tests/js/card_core.check.mjs` are that test now; a new key goes into both.
- **One general rule with "read it again" in place of a row of special ones:** it replaced four rules and `finishPair`, took 22,000
  needless refusals away, and made the places between the stars of a mark work by themselves.
- **A refusal is judged against what can be written at all,** found by trying the notation out, not against an idea of it.
- **Known and left:** the lists in Tasks 3 and 6 of plan 13. In short: bold right behind italic words needs a space typed first; a
  word of four styles in a row without a space is refused when it is typed; a blank typed last inside a pair shows stars until
  the next key; stars of pasted text that are no marks are not put right by a press; the flavour button on `*one* *two*`; no
  check in the repo runs the page code.

### Plan 06
```python
# nodes/card_core.py; the names have no twins, the page shows a file name only from the report of a run
def clean_name(text: str) -> str                            # a text as the name of a file or a folder: at most 120 characters and 200 bytes
def card_file_names(pattern: str, cards: list[dict], suffix: str = "") -> tuple[list[str], list[str]]   # (names with ".png", notes); a ".png" at the end of the pattern is taken off
def folder_name(pattern: str, deck_name: str) -> str        # under ComfyUI's output, "/" between its parts; raises when it would leave it
def card_stamp(card: dict) -> str                           # eight hex digits; twin: cardStamp
def pictures_stamp(pictures: dict) -> str                   # of the deck's lists of pictures; twin: picturesStamp
# nodes/card_nodes.py: _output_path(folder), _make_folder(path, folder), _save_card(picture, path, folder, file)
# ITLCardComposer gains the inputs save_to and file_name and the output "filenames".
# Its ui result gains "itl_card_report": [<JSON text>] with
#   layout, pictures   the stamps of the layout text and of the lists of pictures that the run read
#   wired              the names among art and frame that had a picture through a wire in that run
#   folder, saved, seconds, notes
#   cards              [{index, label, file, stamp, warnings: [{kind, message}]}], of the made cards
#   stamps, files      of every card of the deck; only when the run made fewer cards than the deck has
```
```js
// web/js/card_core.js; for the page alone
export function cardStamp(card)                             // -> "a0e9d0e2"
export function picturesStamp(pictures)
export function cardReasons(warnings)                       // -> ["no picture", "icon missing", "text too long", <another message>]
export function hasReason(reasons, count)
export function checkCounts(reasonsOfCards)                 // -> { cards, ready, pictures, icons, text, other }
export function checkStatus(counts, secondsPerCard = 2)     // -> the sentence under the list
export function linesAfter(before, report)                  // the lines of the Composer's list after a run
export const WIRED_COLUMNS                                  // ["art", "frame"]: what a wire into the Composer can fill
export const wiredByAll = (ofEach) => ...                   // the columns that every Composer behind a deck gets through a wire
export const runKey = (layout, pictures, wired, card) => ...  // under which the word of a run on a card is kept
// A drawing's warnings have the kinds picture, icon, text, font and (new) place, value, layout.
// web/js/card_deckbuilder.js exports deckbuilderOf(composer) (through reroutes; where a click on a report line goes),
//   deckbuildersOf(composer) (all that count the Composer among their own; they hear of its runs), composersBehind(node), memory().
//   A Deckbuilder node has _cardTakeReport(report, composer) and _cardShow(index, stamp).
```

**What the build and the four reviews of plan 06 settled** (merged 2026-12-23):

- **The check is made of the warnings of the drawing,** not of a second reading of the deck. Two readings would give two truths.
- **File names and folders are Python's alone.** A name is cut to 120 characters and to 200 bytes, a lone half of an emoji becomes
  `-`, and `.png` at the end of the pattern is taken off.
- **What a run says of a card counts while four things are as the run had them:** the card, the text of the layout, the lists of
  pictures, and the wires into `art` and `frame` of the Composer (`runKey`). So a Composer with a layout of its own says nothing
  about the cards of a Deckbuilder with another one, and a run that waited in line counts for the layout it was queued with.
- **A column that a wire into the Composer fills needs no picture in the deck.** With several Composers behind a deck only a wire
  that all of them have counts. Whether a wire brings a picture the page can only guess (the node at its other end is neither
  muted nor bypassed). The run says it (`wired` in the report), and the page keeps that for the Composer while its wires stay the
  same.
- **What the page guesses about the graph, a run must be able to correct.** A state that no run corrects was the worst finding of
  this plan, twice.
- **The pass over all cards is cut into slices and rests while someone types.** A slice ends after the card with which it has passed
  8 ms; none starts within 400 ms after a key. After a change of the layout, of a folder or of a wire the chips say "checking …" at
  once when the pass has to wait. `fitBlock` searches by halves and keeps a text that fits at no size.
- **Nothing builds the cards of the list anew on an event the user did not cause in the list:** the end of a run, a wire that comes
  or goes. Only what names it is shown again, and the cards are judged again. Building them anew throws the text boxes away, and
  with them the cursor, an open panel and the next keys.
- **"The card that someone works on" is one rule** (`workedCard`): the open panel hangs on one of its buttons, or the focus is in it,
  or the list has the focus after a click on the card beside its boxes. That card stays in the list whatever the chip and the search
  say, until it is left. A panel or a question that closes gives the focus back to its button (`backTo`). The list never moves
  under a pressed pointer, an open panel or an open question.
- **The Composer's list after a run of one card** keeps a line of before only for a card that is the same, in the same folder, under
  the same file name (`linesAfter`). A click on a line chooses the card by its stamp, never by its place alone.
- **ComfyUI's own preview stays;** the report stands under it (the owner's choice of 2026-12-23).
- **Small fixes made without a review cost a review round.** Three leftovers fixed by hand after the build of Task 7 held two of
  the three serious findings of the review after it. The page code has no test in the repo: every change of it is run in the
  browser, in both node designs, with the scripts of the reviews.
- **Known and left:** the lists in Task 7 of plan 06. In short: a node muted further up, or a muted Composer, is noticed at the next
  run; a wire changed while a run is under way can be judged wrongly until the next run; a Composer in a subgraph is not seen; what
  the Layout node shows as its sample does not know the wires; the pass with ordinary cards is only 3 to 25 % faster than before
  the search by halves; no check in the repo runs the page code; a real Firefox and the file systems of macOS and Linux were not
  driven; the draft says "too long" of a few odd texts that Python just fits.

### Plan 07
```python
# nodes/card_core.py (twins in web/js/card_core.js, shared cases in tests/card_cases.json). All lengths in mm.
PAPERS = {"A4, 210 x 297 mm": (210.0, 297.0), "US Letter, 8.5 x 11 in": (215.9, 279.4), "A3, 297 x 420 mm": (297.0, 420.0)}
MARK_KINDS = ("short marks at the page edge", "a cross at every card corner", "lines across the page", "none")
def paper_size(paper, width, height)                        # the two sides of a paper by its name, or of "Custom"
def print_number(name, value)                               # a number of the sheet, held to its range
def print_grid(paper_w, paper_h, card_w, card_h, gap, margin) -> dict
        # {"cols", "rows", "landscape", "paper": (w, h), "places": [(x, y)], "xs": [...], "ys": [...]}; raises when no card fits
def cut_marks(grid, card_w, card_h, kind, length, width, margin, bleed=0) -> list[tuple[float, float, float, float]]
def short_marks(grid, length, margin, bleed=0) -> bool      # a mark at the page edge is shorter than asked
def marks_note(grid, kind, length, margin, bleed=0) -> str  # said only when a mark is under a millimetre or left out
def grid_note(layout, has_bleed, gap) -> tuple[float, str]  # the gap used (twice the bleed at least), and a note
def expand_copies(cards, column="copies") -> tuple[list[int], list[str]]
def sheet_order(count, cards) -> tuple[list[int], list[str]]    # which picture goes where; copies count only when the batch is the deck
def mirror_places(grid, count) -> list[tuple[float, float]]
def page_count(cards, per_page) -> int
# nodes/card_print.py: card_kind, fit_back, page_px, build_pages (a generator of (page, "front" | "back")),
#   PdfWriter(path, dpi, shown) with add(page) and close(), save_picture, back_name, save_single_cards
# class ITLCardPrintSheet(io.ComfyNode): an output node; output "pages"; ui["itl_card_print"] = [<JSON text>] with
#   folder, files, per_page, pages, back_pages, landscape, cards, deck_cards, on_sheets, notes
```
```js
// web/js/card_deckbuilder.js exports runAlone(nodes, wanted) (queue some nodes alone; it was makeCard), sheetSources(composer),
//   sourceBehind(node, input) (the node behind the reroutes), serverNames(node), isAsleep, keepStep.
// web/js/card_composer.js exports what the Composer and the Print Sheet share for their part of the page:
//   scrollingList, addSupportBar, addFittingWidget, onRunOf, keepUnderPreview, EDGE.
```

**What the build and the three reviews of plan 07 settled** (merged 2026-12-24):

- **The PDF is written by the pack itself** (`PdfWriter`): one JPEG picture (quality 92, full colour detail) per page in its true
  size, the objects one after the other, the list of pages and the table at the end; `close()` also after a run that was stopped.
  Pillow's own writer reads the whole file again for every page it appends (200 pages 42 s, near 1,000 it gives up).
- **A PDF is checked with a reader that is not ours:** Windows' own (`Windows.Data.Pdf` from PowerShell 5.1; `readpdf.ps1` in the
  drafts folder of the idea). The tests read the file as a reader does and look at what each page draws.
- **What grows with the deck is timed at the largest size the limits allow before it is decided.** The first decision for the PDF
  was made on six pages.
- **Marks at the page edge end at the edge the printer can print and stand 0.5 mm from the cards, outside their bleed;** a rest
  under 0.5 mm is dropped; the node speaks of it only when a mark is under a millimetre or left out. With the settings of a new
  node (poker cards on A4, gap 3, margin 5) the marks at the sides are 1.25 mm long.
- **Which side to turn the paper over** depends on how the page lies: an upright page over its long side, a page that lies across
  over its short side.
- **The sketch before a run is boxes, not cards.** It is laid out by the functions the run uses (`sheet_order`, `print_grid`,
  `cut_marks`): where the page had a short rule of its own for "which cards", it differed from the run.
- **The sketch counts cards only along the plain way** (the Composer straight at `cards`, its Deckbuilder straight at its `deck`,
  nothing muted or bypassed, `make`, `card_number` and `edge` not through a wire). Anything else it says in one line with the
  reason, and shows the page with empty boxes. An input of its own that comes through a wire it names.
- **A line that says a run is under way is counted, not switched:** one more per press, one less at the node's report or at a
  failure of this node or one in front of it, none when ComfyUI's queue is empty.
- **Numbers that a workflow can hold are held, not refused** (`validate_inputs`).
- **Known and left:** the lists at the ends of Tasks 6 and 7 of plan 07. In short: nobody printed a page; Adobe's and the browsers'
  PDF viewers were not tried; a wide mark at the page edge can lie in the margin by half its width; the line about a run can go
  early when another run with the sheet or the Composer in it ends first; the timer of a sheet in a background tab goes on; the
  small picture of the wired back is left out; a `copies` column comes into a deck only with a sheet or a JSON file; no check in
  the repo runs the page code.

### Plan 08
```python
# nodes/card_frame.py (twin: web/js/card_frame.js; shared cases "frame_boxes", "frame_words", "frame_defaults" in tests/card_cases.json)
PANEL_KINDS = ("plate", "window", "badge", "none")
PANEL_WORDS, CARD_WORDS, MOST_FRAME_WORDS = 300             # the default words of a panel and of the frame; the rest of longer ones is left out
SKETCH_LONG = 1568, SKETCH_GROUND, SKETCH_COLOURS, SKETCH_LINE, SKETCH_LINE_PX = 4
def panel_kind(field: dict) -> str                          # the field's "frame" key, or the default of its kind
def frame_panels(layout: dict) -> list[dict]                # [{"name", "kind", "box", "words"}]; hidden fields, "none" and what is off the card left out
def sketch_size(layout: dict) -> tuple[int, int]            # longer side 1568, both multiples of 32, none under 64
def badge_line(width: int, height: int) -> int              # px of the line around a badge of this size; 0 is no line
def frame_caption(layout: dict) -> dict                     # the caption the ITL Ideogram 4 Prompt Builder reads
def frame_boxes(layout: dict) -> str                        # frame_caption as JSON text
# nodes/card_draw.py: def render_sketch(layout: dict) -> "Image.Image"     (RGB, no text)
# ITLCardLayout has the outputs "layout" (its text as it came), "sketch" (IMAGE) and "frame_boxes" (STRING)
# A field can hold "frame" (one of PANEL_KINDS) and "frameWords"; a layout can hold "frameWords". read_layout keeps them.
```
```js
// web/js/ideogram4_prompt_builder.js: every builder node has node._itlScene() (its scene as it is) and
//   node._itlLoadCaption({ obj, format }, kept) (kept: a scene that is applied in place of the caption's own). Nothing else of that file is used.
// web/js/card_deckbuilder.js exports wrongLayoutWire(node) (the name of an output of ITL Card Layout that is wired into `layout` and is
//   no layout, or "") and saidOfWrongWire(output); upstreamLayoutNode counts only output 0.
// web/js/card_core.js exports isSet (what counts as set in a hand-made file: `hide`).
```

**What the build and the two reviews of plan 08 settled** (merged 2026-12-24):

- **The layout owns the boxes and the description, the Prompt Builder owns the rest.** "Send boxes to the Prompt Builder" replaces
  the boxes and the description and keeps the builder's background, style, aesthetics, lighting, medium and colours. The first build
  sent a whole caption, and a second send emptied what had been typed in the builder. The question before it names what goes.
- **What comes into the other node through a wire is not the button's to set, and it says so:** `width`, `height`, and the
  description.
- **A button that fills another node names everything it replaces there,** and is tried twice in a row with the other node edited
  in between: the first check sent once.
- **A second output of a type that an input of our own nodes takes can be wired in by mistake.** Only output 0 of ITL Card Layout
  is a layout: the Deckbuilder's and the Print Sheet's page say `"layout" is wired to the output frame_boxes: take the output layout`,
  and `read_layout` has its own sentence for the boxes of a frame.
- **The Layout node hands its text on unchanged** as its first output, so the stamps of a run stay those of the text. The frame
  settings are part of that text: a change of them makes the cards again (known and left).
- **What both languages strip from the edges of words is one list of 30 characters:** all that Python's `strip()` or JavaScript's
  `trim()` takes off. Each language's own blank test differs from the other's (U+FEFF, U+0085, U+001C to U+001F).
- **What counts as set in a hand-made file is one rule** (`isSet`; Python's truth of the value): `"hide": []` is not hidden.
- **The defaults of a twin are pinned in the shared cases,** not compared with the module's own constants: a default changed in
  one language only went unnoticed.
- **The sketch for an image model has no text and no line outside a panel's box;** a badge thinner than twice its line gets a
  thinner one.
- **Not run:** a frame from Ideogram 4.6 with the boxes, and the sketch through a Qwen edit (steps 3 and 5 of the issue). They
  are for the owner; no model was downloaded.
- **Known and left:** the list at the end of Task 5 of plan 08.

### Plan 09
No new interface. `STARTERS` and `STARTER_DECKS` have six names: `card-back` is a layout with one text and no picture, and its deck
has one card. The example is `example_workflows/Card Maker by Into The Latent.json` (moved there from `Examples/` on 2026-12-24, on the owner's word:
ComfyUI's Templates window lists a pack's workflows from that folder name); `tests/test_card_example.py` guards its nodes, wires and
values.

**What the build and the review of plan 09 settled** (merged 2026-12-24):

- **A README for people who use the nodes is reviewed by following it as a newcomer,** in a running ComfyUI, step by step. The
  names were all right; ten sentences led to something else than they said.
- **A starter and its sample deck belong together** and the README names the pair. A layout with a deck that does not fit gives
  empty cards under green chips (known and left).
- **An input that is wired and then not used is said by the node,** before a run and by it: a picture in `back` with `backs` on
  `no back pages`.
- **A workflow that ships is the text the front-end itself writes,** holds both copies of the values in the same order, and nothing
  of the machine it was made on. It is loaded again in a fresh page, in both node designs, after every change of its text.
- **Whatever lists the starters works with one sample card and without a picture field.**

### Plan 10
```python
# nodes/card_core.py (twins in web/js/card_core.js; shared cases "font_names", "role_files", "font_axes", "font_lacks" in tests/card_cases.json)
FONT_SLOTS = ("regular", "italic", "bold")                  # the files a font role can have
PACK_FONTS, FALLBACK_FONT = "EBGaramond[wght].ttf"          # the five files of web/cards/fonts/, and the one that draws a role whose own is not there
def font_file_ok(name) -> bool                              # a plain name ending in .ttf or .otf: no path, no percent sign, at most 200 characters
def layout_fonts(layout: dict) -> list[str]                 # every font file the layout names, each once
def role_files(files: dict, present) -> dict                # {"regular", "italic", "bold", "missing": [[slot, name]]}: the name as it stands, else without regard to the case of A to Z
def missing_fonts(layout: dict, present) -> list[str]
def font_axes(data: bytes) -> list[str] | None              # the axis tags of the fvar table; [] for one weight; None for what is no single TrueType or OpenType font
def font_lacks(role: str, kind: str, axes: dict) -> list[str]       # the sentences for marked words a role cannot draw
# nodes/card_draw.py
PACK_FONT_DIR, FONT_BUDGET = 128 MB, LEAST_FONTS = 4
def font_files(folder) -> list[os.DirEntry]                 # the .ttf and .otf directly in a folder, by name; [] when it is not there
class Fonts(layout, font_dirs, budget=FONT_BUDGET)          # .notes, .files(role), .lacks(role, kind), .get(role, px, weight, italic), .run_font(...)
def render_card(..., fonts=None)                            # the Fonts of a run; without one the card makes its own and its notes are warnings of the card
# nodes/card_nodes.py: def user_font_dir() -> str  (ComfyUI/user/default/itl/cards/fonts); _fonts_on_disk() is part of the Composer's fingerprint
```
```js
// web/js/card_core.js, JavaScript only: setRoleFont, addRole, removeRole, rolesInUse, fontRefusal(name, size), sameFont(names, name), fontInPlace(names, name), FIRST_FONTS (the roles of an empty layout)
// web/js/card_ui.js: loadFonts(layout) -> { missing: [{ role, slot, file, lack }] }; userFonts(); storeFont(file, mayOverwrite); onFontsChanged(run); fontsNow();
//   lookForFonts(); isFontMissing(); retryFonts(); roleSlots(files); roleAxes(layout, role); missingRole(layout, role); isOtherUser(); pickFiles(accept, isMultiple)
```

**What the build and the two reviews of plan 10 settled** (merged 2026-12-24):

- **No name out of a layout is ever a path, a request or a font family.** Both languages look a name up among the names the folders
  themselves have; a font of the user is loaded under a family the page makes up. A percent sign is refused: ComfyUI decodes such a file
  name a second time.
- **What a font file can do is read from its bytes by a twin** (`font_axes`), not asked of Pillow in one language and of the browser in the
  other: the weight goes to the axis with the tag `wght`, wherever it stands.
- **A font that opens is not yet a font that draws.** One of 325 font files of the owner's PC (`monbaiti.ttf`) opens in Pillow and fails at
  the first letter. A file is tried with a few letters once per run, and an `OSError` out of the drawing of a field of words is a warning
  that names the field, not the end of the run.
- **A missing font is a thing of the layout, said once:** first in the report of a run, as a line on the Layout node and as a chip in
  the Deckbuilder; no card is marked for it. What a role cannot do for marked words is a thing of the card, said once per field.
- **One `Fonts` serves a run** and fonts are opened from their path: Pillow copies the bytes of a font for every size it is opened in
  from memory.
- **The page looks at the user's folder when it has a reason,** not at every load: when a layout names a font that is not the pack's,
  when "Fonts…" is opened, and at the end of a run that had a note or when a font counts as missing.
- **A change of the fonts takes the word from the runs before it,** also from one that was under way.
- **A file of the user with the name of a pack font is not listed,** in either language.
- **What decides in a page function is pulled into `card_core.js` where a check can reach it** (`fontRefusal`, `sameFont`,
  `fontInPlace`).
- **Two rules for "the same name":** what a role draws with goes by the letters A to Z, the same in Python and in every browser;
  what a stored file would overwrite goes by every letter, because Windows takes `Ä.ttf` and `ä.ttf` for one file.
- **A sentence about what the page shows is checked for every way the thing can change:** added, taken away, and replaced under
  its own name. The first wording was true of two of the three.
- **Known and left:** the two lists at the end of Task 5 of plan 10. In short: a letter the font does not have is an empty box on the card
  while the draft borrows it from another font, and neither says so; a font replaced during a run can mix both; a font deleted during a
  run stops it; a run reads the fonts of the user `default`; a file replaced by hand under its own name is seen by the page only when "Fonts…" is opened;
  no check in the repo runs the page's loading, storing and panel.

### Plan 14
```python
# nodes/card_core.py (twins in web/js/card_core.js; shared cases "font_chars", "chars_lacking", "char_names", "lacking_sentences", "run_slot")
MOST_CHARS_NAMED = 8; REGULAR_WEIGHT = 400; BOLD_WEIGHT = 700
def font_chars(data: bytes) -> list[list[int]] | None       # the code points a font has a glyph for, as rising ranges; [] for a TrueType symbol font; None: not known
def chars_lacking(text: str, chars) -> list[str]            # the characters of a text the font lacks, each once, in the text's order; [] for chars that are not known
def char_name(char: str) -> str                             # "ß" in quotes, or U+FE0F for what a reader would not see
def lacking_sentence(role: str, slot: str, lacking: list[str]) -> str
def run_slot(kind: str, weight, has_italic: bool, has_bold: bool) -> str      # "regular", "italic" or "bold": the file of a role that draws a run
# nodes/card_draw.py: Fonts.run_file(role, kind, weight) -> (slot, name); Fonts.lacking(role, kind, text, weight) -> (slot, [chars]);
#   _Card.note_run, note_chars, say_lacking
```
```js
// web/js/card_ui.js: runFile(layout, role, kind, weight) -> { slot, family, weight }; roleChars(layout, role) -> { regular, italic, bold } | null
```

**What the build and the two reviews of plan 14 settled** (merged 2026-12-24):

- **A warning about the finished card is judged by what the finished card shows,** not by what a table says should be there. The rule
  was compared with what Pillow draws, character by character, on every font of the owner's PC before the plan was written, and by the
  reviewer again through the whole drawing.
- **Where the rule cannot know, it says nothing.** The first rule took "no table for Unicode" for "draws no text"; an OpenType font
  without one draws every letter by the names of its glyphs. Only a TrueType font with a table for symbols is known to draw none.
- **Which of several tables counts was measured, not read up:** fonts were made that have one half of the alphabet in each table.
- **What a font file can do is read from its bytes by a twin** (as `font_axes`): the page then says what the run will say, although its
  own drawing borrows the character from another font.
- **The file that draws a run is chosen in one place per language, through one twin rule** (`run_slot`): the check cannot name another
  file than the one that draws.
- **A thing of a field is collected while the field is drawn and said once at its end,** in both languages in the same order.
- **Characters are named so that a reader sees them:** in quotes, or by number where they are unseen or would join their neighbours.
  The list is fixed in both files; neither language's table of Unicode is asked.
- **A tab in a text block is a blank,** in the run as in the page. Before, the run handed it to Pillow, which drew a box.
- **A statement about data in an issue is checked against the data before it is written:** the issue said none of the pack's fonts has
  `♥ ★ ✓`; Inter has them, and the builder found it.
- **Known and left:** the two lists at the end of plan 14. In short: Pillow with its shaping library (Linux, macOS) hides some unseen
  characters the warning names; the draft does not show the box; text drawn outside its box is looked at; a role named like a number
  stood first in the page (older than this plan; issue 15 refuses such a name since); no check in the repo runs the page's part.

## How to run the tests

- **Everything without ComfyUI:** `python -m pytest -q` from the repo root (the system Python has Pillow; `conftest.py`
  puts the repo on the path). Tests that need ComfyUI skip here.
- **JavaScript:** `node tests/js/card_core.check.mjs` (and the other `tests/js/*.check.mjs`). They are not wired into
  pytest on purpose: spawning a process from a shipped `.py` is something the registry scanner can flag.
- **Tests inside ComfyUI** (`tests/test_card_nodes.py`): the live install is `E:\AI\ComfyUI`, its Python
  `E:\AI\ComfyUI\venv\Scripts\python.exe` (3.12, torch, no pytest). Do not change that venv.
  1. Once: `E:\AI\ComfyUI\venv\Scripts\python.exe -m pip install --target <scratch>/pytest_site pytest`
  2. Write `<scratch>/run_card_tests.py` (in the scratchpad, never in the repo):
     ```python
     import os, sys
     REPO = "E:/Repos/ComfyUI-IntoTheLatent-Utils"
     sys.path.insert(0, "E:/AI/ComfyUI")
     sys.path.insert(0, REPO)                    # the repo first: ComfyUI's own nodes.py would shadow our nodes/ package
     sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "pytest_site"))
     os.chdir(REPO)
     import pytest
     raise SystemExit(pytest.main(["-q", "tests/test_card_nodes.py", *sys.argv[1:]]))
     ```
  3. Run it with the venv's Python. Write paths with forward slashes.

## How to check on screen (BenQ)

1. **A ComfyUI of its own, with only this pack.** Make `<scratch>/comfy-card-test/custom_nodes/` and put a directory
   junction to the repo into it (PowerShell: `New-Item -ItemType Junction -Path <...>\custom_nodes\ComfyUI-IntoTheLatent-Utils -Target E:\Repos\ComfyUI-IntoTheLatent-Utils`).
   Start `E:\AI\ComfyUI\venv\Scripts\python.exe E:\AI\ComfyUI\main.py --port 8189 --cpu --base-directory <scratch>\comfy-card-test`
   in the background. Check the flags with `--help` first; if this ComfyUI has no `--base-directory`, use
   `--input-directory`, `--output-directory`, `--temp-directory`, `--user-directory` and an
   `--extra-model-paths-config` file with a `custom_nodes:` entry, as `comfy-test\paths.yaml` in the work folder does.
   The live install and its folders stay untouched.
2. **Take the junction away with `cmd /c rmdir <junction>`.** Never with a recursive delete: that would empty the repo.
3. A change in a `.py` needs the test ComfyUI restarted. Stop only the process you started, by its id.
4. **The browser:** Playwright, headed, on the BenQ. Install into the scratchpad
   (`pip install --target <scratch>/pw playwright`) and use the Chromium already on the machine
   (`executable_path` = `%LOCALAPPDATA%\ms-playwright\chromium-1234\chrome-win64\chrome.exe`). Find the BenQ first:
   it is the screen that is not primary, 16:9, left of 0 (`[System.Windows.Forms.Screen]::AllScreens`), and
   `Get-CimInstance -Namespace root\wmi WmiMonitorID` must list `BNQ7F05`. Place the window there
   (`--window-position=<its X>,0`). If the BenQ is not connected, stop and ask.
5. In the page: wait for `window.LiteGraph.registered_node_types["ITLCard..."]`; press Escape to close the template
   gallery of a first start; click buttons through `el.click()`; replace `window.prompt` and `navigator.clipboard`
   when a step needs them; a queued graph needs an output node.
6. Say in the pull request which steps of the issue's "Check in the browser" you did and what you saw. A step you
   could not do (a real folder dialog, a printed page) is named as not done, for the owner to do.
7. **When the BenQ is the only screen that is on** (it is then the primary one, at X = 0, and the owner works on it):
   open no window. Run the same Playwright script with `headless=True` and say in the report that it ran without a
   window. Seen on 2026-12-22, in the middle of a review: the LG went off and every later check ran this way.
