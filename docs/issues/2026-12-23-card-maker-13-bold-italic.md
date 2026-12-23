# Bold and italic together, as in Word

Issue 13 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issues 1 and 12.

## Problem
A word on a card is plain, bold or italic, and never bold and italic at once. Issue 1 built the reader that way, and issue 12 built the buttons on it: B on italic words turns them bold, and with the cursor inside italic words B is refused with "A word is bold or italic, never both."

The owner on 2026-12-23: "can it be bold and italic at the same time in a software like word? the user should have the same experience here". In Word, B and I are two switches that know nothing of each other.

## What to build

### On the card
- A word can be plain, bold, italic, or bold and italic.
- `***word***` is bold and italic. It was bold.
- Marks inside marked words add theirs: in `**Deal *3* damage**` the "3" is bold and italic, in `*The **old** sky*` the "old" is. They were drawn as the words around them.
- Bold and italic is drawn with the italic font file of the role at the weight of bold. The pack's own italic file (EB Garamond) has every weight from 400 to 800, so nothing is added to the pack. A role without an italic file falls back as today, and says so.
- A line that is italic or bold-and-italic as a whole is flavour text.
- Both drawings, the finished card (Python) and the draft in the page, show the same.

### The buttons and the keys
- **B and I are two switches.** B changes bold and leaves italic as it is; I changes italic and leaves bold as it is.
- **With words marked:** the key switches its style on for all of them, or off when all of them have it. "3" marked in `**Deal 3 damage**` and I pressed gives `**Deal *3* damage**`. I pressed again gives `**Deal 3 damage**`.
- **With nothing marked:** the key switches its style for what is typed next, as in Word. Inside italic words B gives bold-and-italic words; pressed again, italic ones. Ctrl+B, Ctrl+I and a word give `***word***`.
- The sentence "A word is bold or italic, never both." goes.
- One thing the marks cannot say stays refused, with its sentence: bold words right behind italic words without a space between them (`*Calm***now**`). The other way round works.
- Flavour text ("…") makes the whole line italic and keeps what is bold in it.
- An icon has no style of its own: it does not count when the node decides whether all marked words are bold.

### What stays
The first part of a list, the cost, the list of names after `{`, Enter, `|`, Backspace, the limit of 4,000 characters and every refusal with its sentence, as issue 12 and its plan have them.

## Tests to add
- `tests/card_cases.json`, read by both languages: the reader's cases with three stars and with marks inside marks, each with its runs and whether it is flavour text.
- `tests/test_card_core.py` and `tests/js/card_core.check.mjs`: the same reading in both languages on made-up lines; the pattern for three stars on a line built to be slow.
- `tests/test_card_draw.py`: a run that is bold and italic is drawn with the italic file at the weight of bold (its width differs from italic and from bold); a role without an italic file warns once.
- `tests/js/card_core.check.mjs`: the table of presses with four styles; the typing sequences (a press, words, a press, words; Enter) with four styles at every place of the cursor; the random presses.

## Check in the browser
1. `**Deal 3 damage**`, "3" marked, I: the draft shows "3" bold and italic, the finished card too.
2. Inside `*The sky remembers.*`, Ctrl+B, a word, Ctrl+B, a word: the first word is bold and italic, the second italic.
3. An empty box: Ctrl+B, Ctrl+I, "Swift", Ctrl+I, " strike", Ctrl+B, " now": `***Swift* strike** now` or marks that draw the same: "Swift" bold and italic, "strike" bold, "now" plain.
4. `***word***` typed by hand: bold and italic in the draft and on the card.
5. A flavour line with a bold word in it: the line is set apart as flavour text, the word is bold and italic.
6. Behind `*Calm*` without a space, B: refused with the sentence about a space.
7. The steps of issue 12's "Check in the browser" still pass, with the changed results where a word gets both.

## README
"Bold, italic, icons and costs" and "How text is written": `***both***`; B and I as two switches; the one thing that needs a space.

## Out of scope
Underline, colours and sizes for single words. A file of its own for bold and italic in a layout's fonts (issue 10 decides on own fonts). Marks three deep.
