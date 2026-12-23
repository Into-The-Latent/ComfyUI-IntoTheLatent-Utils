# Bold and Italic Together Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A word on a card can be bold and italic at once, and B and I are two switches that know nothing of each other, as in Word.

**Architecture:** The reader of card texts gets a fourth kind of run, `both`, in Python and in JavaScript. Both drawings draw it with the italic font file at the weight of bold. The writing helpers of `web/js/card_core.js` treat a style as two flags; their rules were run as a prototype before this plan was written, and the prototype's block of code is what Task 3 puts in.

**Tech Stack:** Python, Pillow, ES modules.

**Spec:** `docs/issues/2026-12-23-card-maker-13-bold-italic.md`, with the milestone file.

**Read first:** `docs/superpowers/plans/2026-12-22-card-maker-00-shared.md`, and in it "What the build and the three reviews of plan 12 settled". Then plan 12 (`2026-12-22-card-maker-12-writing-helpers.md`), Tasks 6 to 8: this plan changes what they settled about "never both", and keeps the rest.

**Branch:** `feature/card-bold-italic`, cut from the milestone branch `feature/card-maker` after plan 06 was merged (`5d22817`).

**Checked against the code after plan 06 (2026-12-23).** The prototype was made from `feature/card-maker` at `055f292`, before plan 06. Plan 06 changed the files of this plan only beside what this plan touches:

- `web/js/card_core.js`: its head comment, and one block of page helpers behind `pictureSources` (`cardStamp` to `runKey`). The reader (`BOLD3_SRC`, `markedParts`, `parseRuns`, `splitParagraphs`) and the block from `lineStyles` to `deletedPair` are as the prototype had them. So `core13.mjs` is NOT the file to copy over the repo's: put in the block and the four changes of the reader, and keep everything else of the repo's file.
- `nodes/card_core.py`: file names, folders and stamps were added; the reader is as it was. The same holds: change the reader as `core13.py` shows it, keep the rest.
- `nodes/card_draw.py` and `web/js/card_draw.js`: the kinds `value` and `layout` for warnings, and in the page the search by halves in `fitBlock` with its kept sizes. `Fonts.get` sets the weight on the italic file too, so `run_font` for `both` works as Task 2 says. The line numbers of Task 2 are a few lines off.
- `tests/js/card_core.check.mjs` has 104 checks now; `check13.mjs` speaks of the 96 that plan 12 had.

**The prototype** is on the owner's machine in `E:\AI\ideas\trading-card-game-with-comfyui\11_milestone\drafts\proto\p13\`:

| File | What it is |
|---|---|
| `block13.js` | The new block of `web/js/card_core.js`, from `lineStyles` to `deletedPair`. Task 3 puts it in. **Changed on 2026-12-23, see Task 3.** |
| `build13.py` | How the prototype was put together: the block, and the four small changes to the reader (the pattern for three stars, `markedParts`, `parseRuns`, flavour). |
| `core13.mjs` | The whole prototype core, to compare the built one with. |
| `core13.py` | `nodes/card_core.py` with the reader changed in the same way. |
| `flows13.mjs` | The typing sequences with four styles, one key at a time, judged by `parseRuns`. |
| `seq13.mjs` | Both keys one after the other, in every order, with typed words, Enter and Backspace, at every place of the cursor: `node seq13.mjs ./core13.mjs plain` and `node seq13.mjs ./core13.mjs`. It also knows, by trying every way to set stars, which rows of glued styles the marks can say at all. |
| `brute.mjs` | Every row of two to four glued letters in every mix of styles: whether the marks can say it, and whether the keys get there. |
| `table13.mjs` | The rows of Task 3's table, through a core. |
| `keys.mjs` | The first builder's script that found the fault of the first prototype. |
| `rand13.mjs` | Random presses with chosen words. |
| `runs13.json`, `cmp13.mjs` | 60,000 random lines with the runs and the flavour that `core13.py` gives; the script that compares a JavaScript reader with them. |
| `check13.mjs` | The 96 checks of plan 12 pointed at the prototype: which of them say the old rule. |

Copy what you need into your scratch folder; do not change the files there. The folder `p13_before_fix` beside it is the prototype as it was before 2026-12-23; nothing is taken from it.

## Global Constraints

All of "Global constraints" in the shared file. For this plan in particular:

- The kinds of a run are `text`, `bold`, `italic`, `both`, `icon`, in these words, in both languages.
- `***x***` is `both`. Marks inside marked words add theirs. The pattern for three stars takes no star between them, but one with a blank on each side (`***Gain 5 * X.***`; Task 6).
- The patterns of the marks stay the same in both languages, character for character.
- No font file is added to the pack. No new key in the layout's `fonts`.
- A card whose text has no three stars and no marks inside marks is drawn exactly as before: every sample card of the pack must come out pixel for pixel the same.
- The sentences a person reads keep their words but one: `REFUSED.inside` goes with the rule it stood for.

## Review Focus

1. Texts that were drawn in one way and are now drawn in another: only those with three stars or with marks inside marks. Any other text that changes is a defect. Tasks 1 and 2.
2. A layout whose font role has no italic file: bold and italic words are drawn as bold ones, the card says so once per field as it does for italic words, and nothing fails. An italic file of one weight (a font of the user's own, plan 10) draws them as italic ones, in both drawings alike and without a word; plan 10 decides whether the card says so. Task 2.
3. The line built to be slow for the patterns (`**a ` a thousand times, `***a ` eight hundred times): no slower than before. Task 1.
4. Presses that are refused: only where the marks cannot say the row of styles that would stand there without a blank (bold right behind italic words, in short), where stars of the text stand in the way, between the braces of an icon, on a line of more than 4,000 characters, and behind the first `|` of a list row. Task 3.
5. Typing after a press or after both keys in any order, with a blank first or last, with Enter and Backspace, inside words that are bold and italic, and with the cursor between the stars of a mark: no star on the card, at every place of the cursor of the texts in `flows13.mjs` and `seq13.mjs`. Task 3.

## File Structure

| File | Does |
|---|---|
| `nodes/card_core.py`, `web/js/card_core.js` | The reader with the kind `both` (modify) |
| `nodes/card_draw.py`, `web/js/card_draw.js` | Drawing `both` (modify) |
| `web/js/card_core.js` | The writing helpers with two flags (modify) |
| `web/js/card_deckbuilder.js` | The sentence that goes, the titles of the buttons (modify) |
| `tests/card_cases.json`, `tests/test_card_core.py`, `tests/test_card_draw.py`, `tests/js/card_core.check.mjs` | Tests (modify) |
| `README.md` | The two sections on writing text (modify) |

---

### Task 1: The reader knows `both`

**Files:**
- Modify: `nodes/card_core.py` (`_BOLD3_SRC`, `_marked_parts`, `parse_runs`, `split_paragraphs`), `web/js/card_core.js` (`BOLD3_SRC`, `markedParts`, `parseRuns`, `splitParagraphs`), `tests/card_cases.json`
- Test: `tests/test_card_core.py`, `tests/js/card_core.check.mjs`

**Interfaces:**
- Produces: `parse_runs(paragraph)` / `parseRuns(paragraph)` with the kinds `text`, `bold`, `italic`, `both`, `icon`; `split_paragraphs` / `splitParagraphs` with `flavour` true when every part is `italic` or `both`.

- [ ] **Step 1: Change the cases in `tests/card_cases.json` (`parse_runs`) to what the new reader gives,** and add the last three:

| Text | Runs | Flavour |
|---|---|---|
| `***a*** and ***b***` | both "a", text " and ", both "b" | no |
| `***Swift***` | both "Swift" | yes |
| `**Pay *one* now**` | bold "Pay ", both "one", bold " now" | no |
| `**Pay *one***` | bold "Pay ", both "one" | no |
| `***Swift* and slow**` | both "Swift", bold " and slow" | no |
| `*Deals **2** damage.*` | italic "Deals ", both "2", italic " damage." | yes |
| `*She said **no***` | italic "She said ", both "no" | yes |
| `***No**, she said.*` | both "No", italic ", she said." | yes |
| `*Deals **2** damage to **each**.*` | italic "Deals ", both "2", italic " damage to ", both "each", italic "." | yes |
| `*"Burn **everything**," she said.*` | italic `"Burn `, both "everything", italic `," she said.` | yes |
| `***a** b **c***` (new) | both "a", italic " b ", both "c" | yes |
| `***a* b *c***` (new) | both "a", bold " b ", both "c" | no |
| `**a** *b* ***c***` (new) | bold "a", text " ", italic "b", text " ", both "c" | no |

- [ ] **Step 2: Run both test files to see these cases fail.**

- [ ] **Step 3: Change the reader in both files,** as `build13.py` and `core13.py` show it:
  - The pattern for three stars: `[^*\n]` in place of `[^\n]` between the stars. Reason: else `***a** b **c***` is one stretch with its inner stars drawn.
  - `_marked_parts` / `markedParts`: three stars give `both` (marks of italic inside them are taken out, as before). For the outer bold and the outer italic, the text is cut at the marks inside it: what stands in them is `both`, the rest has the outer kind.
  - `parse_runs` / `parseRuns`: icons are cut out of every kind but `text` and `icon`.
  - Flavour: every part is `italic` or `both`.
  - The comments that say "a run is bold or italic" are brought in line.

- [ ] **Step 4: Both readers against the prototype.** `runs13.json` holds 60,000 lines with their runs and flavour. Python: read each line with the built `parse_runs` and `split_paragraphs`. JavaScript: `cmp13.mjs` shows how. Expected: 0 differences in each.

- [ ] **Step 5: The slow line.** `parse_runs("**a " * 1000)` and `parse_runs("***a " * 800)` take no longer than before the change (before: about 0.3 s and 0.07 s in Python on this PC). The check "a long run of blanks inside a text takes no time" gets `***a ` repeated.

- [ ] **Step 6: Run all tests, commit.**

```bash
git commit -m "feat(cards): a run can be bold and italic"
```

---

### Task 2: Both drawings draw `both`

**Files:**
- Modify: `nodes/card_draw.py` (`Fonts.run_font`, `_Card.draw_units`, `_Card.cell`, the comment of `measure`), `web/js/card_draw.js` (the method that gives the family and the weight of a run, about line 171, and the warning about a missing italic file, about line 184)
- Test: `tests/test_card_draw.py`

**Interfaces:**
- Consumes: the kind `both` of Task 1.

- [ ] **Step 1: Write the failing tests** in `tests/test_card_draw.py`, with the helpers that are there:
  - With the layout `creature-duel` (its `body` role has an italic file): the width that `Fonts(...).measure("body")("both", "Swift strike", 40)` gives is larger than the one for `italic` and differs from the one for `bold`.
  - A card with the rules `***Swift***` is drawn without a warning, and its picture differs from the same card with `*Swift*` and from the one with `**Swift**`.
  - A layout whose role has no italic file: `***Swift***` gives the one warning of the kind `font` that `*Swift*` gives, and no other.
  - **Nothing else changes:** every card of the five sample decks is drawn pixel for pixel as on `feature/card-maker` (make the pictures on that branch first and keep them in your scratch folder).

- [ ] **Step 2: Python.** `run_font(role, "both", px, weight)` is `self.get(role, px, max(BOLD_WEIGHT, weight or REGULAR_WEIGHT), italic=True)`. Where the code asks `kind == "italic"` to warn about a missing italic file (`check_italic`), it asks for `italic` or `both`.
  - **Added 2026-12-23, after Task 2 was built:** a role without an italic file draws `both` as `bold` (`run_font` asks `has_italic`), so a layout with a bold file of its own uses it; the warning about the missing italic file stays. The page does the same. Reason: as built, such words got the regular file and lost the bold. A test: a role with `regular` and `bold` files and no `italic` one measures `both` as wide as `bold`.

- [ ] **Step 3: The page.** For `both`: the family of the italic file and the weight `max(700, the field's weight)`; the same warning as for `italic` when the role has no italic file.

- [ ] **Step 4: Run the tests; compare the draft and the finished card** of `**Deal *3* damage** and ***more***` at 300 dpi in a headless browser: the same line breaks, and the same warnings.

- [ ] **Step 5: Commit.**

```bash
git commit -m "feat(cards): bold and italic words are drawn, on the card and in the draft"
```

---

### Task 3: B and I are two switches

**Files:**
- Modify: `web/js/card_core.js` (the block from `lineStyles` to `deletedPair`, and `MARKS`)
- Test: `tests/js/card_core.check.mjs`

**Interfaces:**
- Consumes: Task 1.
- Produces: the same exports as before (`lineStyles`, `toggleMarks`, `toggleFlavour`, `typedBlank`, `typedBreak`, `deletedPair`), with `both` among the styles and `why` never `"inside"`.

**Changed on 2026-12-23, after the first builder stopped here.** The first prototype failed at the one thing this plan is for: B and then I with nothing typed between gave `**` in place of `******`, because its rule for "a pair that waits is finished" took two stars of an empty bold pair for an empty pair of italic. Its typing sequences never pressed two different keys in a row. The builder found it with `keys.mjs` and stopped, as it should. The four rules for a press with nothing chosen, and `finishPair`, are replaced by one rule; Enter and Backspace use the same rule. `block13.js` and `core13.mjs` in the prototype folder are the new ones.

What the new prototype was run against:

| Run | Result |
|---|---|
| `seq13.mjs ... plain`: 1,176 sequences of both keys and typed words at every place of the cursor of 14 texts | 161,000 end as meant; 48,040 are refused where the marks cannot say the row of glued styles; 140 are refused although they could be said (four styles in a row inside one word); none ends wrong |
| `seq13.mjs`: the same with Enter and Backspace | 135,328 end as meant; 34,012 refused as they must be; none ends wrong |
| `brute.mjs`: all 336 rows of two to four glued letters | 269 can be said and the keys get there; 66 cannot be said and a press is refused; 1 can be said and is refused (`both bold italic both`) |
| `flows13.mjs` | 5,344 natural sequences right (5,338 before), 11 refused, 0 wrong (6 before) |
| `rand13.mjs`, 50,000 presses | 6 "bad", all in the judge: the chosen part holds a star that is drawn as a star |
| `table13.mjs` | every row of the table below |
| The worst line (`**a ` 990 times): a press | 32 ms, as before |

The rules, as the prototype has them (`block13.js`; its comments say the same):

- A style is two flags, bold 1 and italic 2. `MARKS.both` is `***`.
- **`lineStyles`** gives `both` for what stands in marks inside marks, and lists those stretches too: `[from, to, kind, stars, isInner]`.
- **`remarked(line, wanted, from, to, isNested)`** writes a part of a line anew with marks for the styles its characters shall have. Nested: words that follow each other and share a flag get that mark around all of them and the other mark inside (`**Deal *3* damage**`). Plain: every run of one style has its own marks. Who calls it tries nested first, then plain, and takes the first that the reader draws as wanted.
- **Words chosen (`restyled`):** the key's flag goes on for all chosen words, or off when all of them have it; the other flag stays. An icon has no style to see, so it does not count for "all of them have it" when words are chosen with it; chosen alone, it gets the marks as before.
- **Nothing chosen (`pressedAt`), one rule:** a letter is typed at the cursor in thought. It gets the style it has there with the key's flag switched. The marked words that touch it, and those that touch these with nothing between (`touching`), are written anew with it by `remarked`. Then the letter is taken out again. Where it stood alone in its marks a pair of stars is left with the cursor in it, and that pair waits for the words; where it shares the marks of the words beside it, the cursor only steps over stars, or the words end in front of it and begin again behind it. A pair that an earlier press left is part of what the letter is read with: so the same key again takes it away, and the other key adds its own. What is written must be read as it is meant (the letter in the new style, all else as it is drawn now with the letter typed), else the press is refused.
- **The cursor between the stars of a mark (`settled`):** a letter typed there would put stars on the card. The press takes the cursor to stand at the nearest end of those stars where it does not, and of two ends that are equally near at the one inside the marked words. So B at `**a*|*` ends bold behind the word, and does not write stars into the mark.
- **Why a press is refused** is asked of the line with the letter typed: a pair that waits is read as marks there, so its stars are not taken for stars of the text. `"stars"` only when the text draws stars of its own.
- **`typedBlank`:** the blank stays where it is typed when a letter behind it is drawn as a letter typed there now; else it goes in front of one, two or three of the stars in front of the cursor. Between the stars of a mark, where a typed letter would put stars on the card that are marks now, the blank goes to the nearest place among those stars where all is drawn as it is: in front of stars that open, behind stars that close (Task 6).
- **`typedBreak`:** worked out with the letter typed in thought, as a press: each side of the break is written anew with `remarked` and keeps its styles; a pair that waits goes. What it would write as the browser does, it leaves to the browser (`null`). With the cursor between the stars of a mark it breaks at the place `settled` gives.
- **`deletedPair`:** Backspace or Delete with the cursor between stars that a press has written and nothing was typed into is the press that takes them away again: a pair that waits, or the two marks of words that a press has ended in front of the cursor and begun again behind it (`*T*|*he sky*` becomes `*T|he sky*`). Where both keys could, bold goes first. In `*|**` and other rows of stars that no press takes away as a whole, the key is the browser's. (The second half was added after the build, 2026-12-23: the builder found that I in the middle of an italic word and then Backspace left a star on the card, which plan 12 had taken back.)
- `finishPair` and `MOST_PAIRS` are gone.

**Known and left:** a word that is typed with four styles in a row and no blank (`both bold italic both`) is refused though the marks could say it. Stars of a pasted or hand-typed text that are no marks (`Deal** 3 damage**`) are not put right by a press any more; plan 12 did that by the way, and the draft shows such stars. A blank typed last inside a pair still needs a key after it, as plan 12 left it. A press is refused before a blank is typed that would make it possible: at the end of italic words, type the blank first and then press B.

- [ ] **Step 1: The checks first.** In `tests/js/card_core.check.mjs`:
  - `check13.mjs` names the ten checks that say the old rule. Give each the results of the prototype (run the case through `core13.mjs`, and read the result before you write it down: it must be what this plan says). Cases that named `finishPair`'s doing (Enter and Backspace in a pair that waits) get what `typedBreak` and `deletedPair` give now.
  - The check of the typing sequences gets the model of `flows13.mjs`: four styles; a typed word has the style at the cursor with the key's flag switched; the words after the second press have the style at the cursor; its texts gain `***Both*** words`, `**Deal *3* damage** now` and `*The **old** sky* waits`. Every natural sequence must end as meant, but the six of `*The **old** sky* waits` with a blank typed in the middle of "old".
  - The 50,000 random presses get the judge of `rand13.mjs`, with one change: a chosen part that holds a star which is drawn as a star is not judged (the judge of `rand13.mjs` counts six such cases as "bad"; they are not).
  - **New check, "both keys, in every order":** the model and the judge of `seq13.mjs`, with its table of what the marks can say. At least: the sequences of `seq13.mjs plain` whose first presses are one or two keys, on the texts ``, `Deal 3 damage.`, `**Swift.** When this attacks, draw a card.`, `*The sky remembers.*`, `***Both*** words`, `**Deal *3* damage** now`, `*The **old** sky* waits`, and the sequences with Enter and Backspace on the first four. It must give no wrong end, no refusal with another sentence than the one about the space, and no refusal of a row that can be said but the rows `3123` and `31232`. Keep its time under ten seconds; cut sequences, not texts.
  - **New check, "every row of styles":** `brute.mjs` for rows of two and three letters (80 rows): each is typed as meant, or cannot be said and is refused.
  - New cases for the table of presses:

| Text | Chosen or cursor | Key | Result | After |
|---|---|---|---|---|
| `**Deal 3 damage**` | 7 to 8 | I | `**Deal *3* damage**` | 8 to 9 |
| `*The sky remembers.*` | 5 to 8 | B | `*The **sky** remembers.*` | 7 to 10 |
| `Deal **3** damage` | 7 to 8 | I | `Deal ***3*** damage` | 8 to 9 |
| `Deal ***3*** damage` | 8 to 9 | I | `Deal **3** damage` | 7 to 8 |
| `Deal ***3*** damage` | 8 to 9 | B | `Deal *3* damage` | 6 to 7 |
| `*The sky, they say*` | 8 to 14 | B | `*The sky**, they** say*` | 10 to 16 |
| `**a** b` | 2 to 7 | I | `***a** b*` | 3 to 8 |
| `***a b c***` | 5 to 6 | B | `***a** b **c***` | 7 to 8 |
| `*sky*` | 2 to 4 | B | `*s**ky***` | 4 to 6 |
| `****` | 2 | I | `******` | 3 |
| `******` | 3 | I | `****` | 2 |
| `***x***` | 4 | I | the same text | 5 |
| `***x***` | 4 | B | the same text | 6 |
| `*The sky.*` | 9 | B | `*The sky.*****` | 11 |
| `*The sky.*` | 5 | B | `*The ****sky.*` | 7 |
| `**Deal damage**` | 7 | I | `**Deal **damage**` | 8 |
| `***Deal damage***` | 8 | B | `***Deal** **damage***` | 10 |
| `**Swift. **` | 9 | I | `**Swift. ****` | 10 |
| `***two ***` | 7 | B | `***two** *` | 9 |
| `**a**` | 5 | I | `**a****` | 6 |
| `*Calm*` | 6 | B | refused, `why: "touching"` | |
| (empty) | 0 | B | `****` | 2 |
| `****` | 2 | B | (empty) | 0 |
| `******` | 3 | B | `**` | 1 |
| `*Q*` | 2 | B | `*Q*****` | 4 |
| `*Q*` | 3 | B | refused, `why: "touching"` | |
| `**a**` | 4 (between the stars that close) | B | the same text | 5 |
| `**a**` | 1 (between the stars that open) | B | the same text | 0 |
| `**Q ****` | 5 | B | `**Q** **` | 7 |
| `*The sky**** remembers.*` | 10 | I | refused, `why: "touching"` | |

- [ ] **Step 2: Run the checks to see them fail.**

- [ ] **Step 3: Put the block in.** `block13.js` replaces everything from the comment in front of `lineStyles` to the end of `deletedPair`; `MARKS` gains `both: "***"`. Look for other users of `finishPair` in the repo's file and in the page; there should be none outside the block.

  Rows for Enter and Backspace, for the checks that speak of them:

  | Text | Cursor | Key | Result | After |
  |---|---|---|---|---|
  | `**ab cd**` | 5 | Enter | `**ab** ` + break + `**cd**` | 8 |
  | `****` | 2 | Enter | a break alone | 1 |
  | `**Q ****` | 5 | Enter | `**Q** ` + break | 7 |
  | `**ab**` | 5 (between the stars that close) | Enter | `**ab**` + break | 7 |
  | `**ab**` | 6 and 0 | Enter | the browser's (`null`) | |
  | `* Flying * Haste` | 9 | Enter | the browser's | |
  | `*The **old** sky* waits` | 9 | Enter | `*The **ol***` + break + `***d** sky* waits` | 13 |
  | `**a b** \| x` (a list) | 4 | `\|` | `**a** \|b \| x` | 7 |
  | `****` | 2 | Backspace | (empty) | 0 |
  | `******` | 3 | Backspace | `**` | 1 |
  | `**a****` | 6 | Backspace | `**a**` | 5 |
  | `**Q ****` | 5 | Backspace | `**Q **` | 4 |
  | `*T**he sky*` | 3 | Backspace | `*The sky*` | 2 |
  | `**a****b**` | 5 | Backspace | `**ab**` | 3 |
  | `**a** **b**` | 5 | Backspace | the browser's | |
  | `***` | 1 | Backspace | the browser's | |
  | `**a**` | 4 | Backspace | the browser's | |

- [ ] **Step 4: The built functions against the prototype.** With 100,000 random inputs made as `rand13.mjs`, `flows13.mjs` and `seq13.mjs` make them (states with pairs that wait among them), `toggleMarks`, `toggleFlavour`, `typedBlank`, `typedBreak` and `deletedPair` of the built file give what those of `core13.mjs` give. Report the count of differences; it must be 0.

- [ ] **Step 5: Run the checks; try 25 changes that break a rule,** one at a time in a copy, and name those that no check notices.

- [ ] **Step 6: Commit.**

```bash
git commit -m "feat(cards): B and I are two switches, a word can be both"
```

---

### Task 4: The page and the README

**Files:**
- Modify: `web/js/card_deckbuilder.js`, `README.md`

- [ ] **Step 1: The page.** `REFUSED.inside` goes. The titles of B and I say `Bold (Ctrl+B): for the marked words, or for what you type next until you press it again. Italic stays as it is.` and the same for I with bold. The line of hints above the list (`{ember} icon  {3} number  **bold**  *italic*`) gains `***both***`.
- [ ] **Step 2: README.** In "Bold, italic, icons and costs": B and I are two switches, a word can be both; the paragraph "A word is bold or italic, not both ..." is written anew; bold right behind italic words needs a space. In the table "For those who type the marks" and in "How text is written": `***both***`, and marks inside marked words.
- [ ] **Step 3: Commit.**

---

### Task 5: The check in the browser, the pull request

- [ ] **Step 1: Check without a window,** in both node designs, with typed keys and real clicks, one screenshot per step: the seven steps of the issue. For step 1, 4 and 5 also make the card with a run and look at the picture.
- [ ] **Step 2: Run everything** (`python -m pytest -q`, the eight `node tests/js/*.check.mjs`, the tests inside ComfyUI).
- [ ] **Step 3: Push, open the pull request** against `feature/card-maker`: "Card Maker: bold and italic together, as in Word".

---

### Task 6: Fixes from the review

Added on 2026-12-23, after Tasks 1 to 5 were built and reviewed (pull request 40, head `8559387`). The review confirmed the core: the readers of Python and JavaScript agree on 492,242 texts; no text without three stars or marks inside marks changed its style; 64 finished cards are pixel for pixel as before; 750,000 random sequences of keys against a model of Word gave 4 wrong ends, all of one rare kind (below); 660 random sequences typed in the browser gave what the core gives, and Ctrl+Z took every one back. It found two things that were better before this plan, and five small ones. All are in; they were prototyped first (`block13.js` in the prototype folder is the block of the repo again), then put in by the planning session, with their checks.

- [x] **The flavour button counts icons** (`toggleFlavour` calls `toggleMarks` with `countsIcons`). Reason: with `*The sky remembers.* {ember}` the button took the italic away, because for B and I an icon beside words does not count; but that line is no flavour text on the card while the icon stands outside the marks. Now it becomes `*The sky remembers. {ember}*`, and a second press takes it back.
- [x] **A blank between the stars of a mark** (`typedBlank`, see the rules above). Reason: `Deal *|*3** damage` and a blank gave `Deal * *3** damage`, with stars on the card and the bold lost.
- [x] **Three stars may hold a star with a blank on each side** (`BOLD3_SRC` in both languages: `(?:[^*\n]|(?<=[ \t\u00a0])\*(?=[ \t\u00a0]))*?` in place of `[^*\n]*?`). Reason: `***Gain 5 * X.***` drew its outer stars, though `**Gain 5 * X.**` is bold with its star. `***2*3***` and `***Deal *3* damage***` stay as they are read now: a star that touches a letter is a mark. The pinned stamps of the made-up lines changed for 8 of 20; both languages give the new ones, and they agree on 100,000 more random lines.
- [x] **Chosen words: the marked words glued to them are written anew too** (`restyled` uses `touching`, as a press does). Reason: B on "Swift" in `***Swift****Haste*` was refused with the sentence about the space, though the result, italic beside italic, can be said: `*SwiftHaste*`.
- [x] **And when the glued row cannot be written as a whole, only the words that the choice touches are written anew,** as before (`restyled` tries the wide part, then the narrow one). Added after the second review (2026-12-23): with the wide part alone, B on "d" in `***a*****b***cd*` was refused, which it was not before; of 21,510 presses on a word of five letters 30 were refused only now, and 247 only before.
- [x] **A long row of blanks inside marked words** (`remarked` finds the ink beside every blank in one pass). Reason: `**a`, 3,994 blanks, `b**`: a press took 245 to 440 ms, 24 such lines chosen 7.7 s; now 8 ms and 92 ms.
- [x] **The sentence about a missing italic file** is `the font "<role>" has no italic file, so nothing in it is drawn italic`, in both drawings. Reason: "its regular file is used" was untrue for bold and italic words of a role with a bold file.
- [x] **Backspace takes back a press that ended marked words at the cursor** (`deletedPair`; it was put in before the review, `8559387`).
- [x] Checks: the rows of the review's findings in `tests/js/card_core.check.mjs` (flavour with icons, blanks between stars, glued words, the rows of blanks), two cases in `tests/card_cases.json`. In the browser, without a window, in both node designs: the reviewer's `proof.py`, the seven steps of the issue, the steps of issue 12, `extra.py`, `mine1.py` to `mine3.py`: no bad line.

**The second review (2026-12-23, of this task): fit to merge.** 2,357,959 texts read alike by Python and JavaScript, and none changed its reading but those with a star between blanks inside three stars; `remarked` after its rewrite gives what it gave on 1.5 million calls; 4.7 million blanks lost no letter and no star.

**Known and left, from both reviews:**
- A blank typed between the stars that close `***`, at a place where a letter would be drawn right (`***Both**|*`), still shows stars until a letter follows: it is a blank typed last inside a pair.
- The flavour button on `*one* *two*` takes the italic away, though the blank between them keeps that line from being flavour text on the card.
- Enter right beside a star of the text inside marked words (`**Gain 5 * X.**`, cursor at the star) is the browser's and leaves stars on both lines.
- I, a word, a blank, I, Backspace right behind an icon can leave stars (`{ember}***J*F***x*`): the blank last inside a pair, and the Backspace that takes that blank away. 4 of 750,000 random sequences.
- `***2*3***` and `***Deal *3* damage***`, typed by hand, are read with loose stars; the keys never write them.
- A line that is `***Boss***` alone is flavour text now, with its short line above: it is bold and italic as a whole.
- Of the 45 rules the reviewer broke, the 5 that no test notices and a person would feel are page code (the draft's font for `both`, the I button, Delete in an empty pair).

## Out of scope

A font file of its own for bold and italic in a layout (plan 10 decides on own fonts, and must know that `both` uses the italic file at the weight of bold). Underline. Marks three deep. Changing what a blank typed in the middle of a word does.
