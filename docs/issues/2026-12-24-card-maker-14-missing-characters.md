# A character the font does not have is said

Issue 14 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issues 1, 6 and 10.

## Problem
A font holds a limited set of characters. When a card's text uses one the font does not have, the finished card shows the font's sign for "not there" in its place: an empty box, or a gap. Pillow draws that sign and says nothing. The draft in the page looks right all the same, because a browser borrows the character from another font. So the user sees a good draft, runs the deck, and finds boxes on the finished cards.

Own fonts (issue 10) make this common: a decorative font often lacks `ß`, an umlaut, `€` or a dash. The pack's own fonts lack things too: of `♥`, `★` and `✓` only Inter has them, and Cinzel and Bebas Neue have no Cyrillic. An emoji typed on a phone keyboard brings an unseen character with it (U+FE0F) that no text font has.

The owner on 2026-12-24, asked whether this should be built as a part 14: "okay".

## What to build

### What is said
- A card whose text uses a character its font does not have gets a warning of the kind `font`, in the draft and in the report of a run, with the same words:
  `the font "title" has no "ß", so the card shows a box or a gap in its place`
- Several characters stand in one sentence, in the order of the text, each once: `the font "title" has no "ö", "ß", "♥", so the card shows a box or a gap in their place`. A sentence names eight at most and counts the rest: `… "h" and 12 more, so …`.
- A character a reader would not see in a sentence (a blank, a control character, a joiner, a variation selector, a combining mark) is named by its number: `U+FE0F`.
- A role has up to three files. The sentence names the file that draws the words: `the italic file of the font "body" has no "ß", …`, `the bold file of the font "body" has no …`. Italic words can lack a character the upright file has.
- It is said once per field, role and file, however often the character stands there.
- It counts as the other font warnings do: the card is marked in the Deckbuilder, the chips count it, the report of the Composer names it. A run is not stopped.

### What counts as "the font does not have it"
- What the finished card shows decides. The run draws with Pillow, and Pillow draws the "not there" sign for every character the font's table of characters does not hold, also for unseen ones.
- Both languages read that table from the bytes of the font file, by the same rule. The page then says what the run will say, although its own drawing borrows the character.
- A TrueType symbol font (Wingdings, Webdings, Symbol: a table for symbols and none for Unicode) draws no character of a text at all: every character of the text is named. Any other font without a table for Unicode can still draw, by the names of its glyphs; of such a font nothing is said.
- Where the table cannot be read (a form that is not known, a file that is cut), nothing is said. A warning that is wrong would be worse than none.
- Only text that is handed to the drawing is looked at: what lies behind the 4,000 characters a field shows, and the name of an icon in braces, is not. Lines that are drawn below or beside their box are looked at: such a card says "too long for its box" anyway, and the character shows as soon as the text fits.
- The number in a cost disc is text too, in the first role of the layout.

### What stays
- The draft still draws a borrowed character; it does not draw a box. The sentence says what the card will show.
- Which file draws which words, the sentences of issues 10 and 13 about bold and italic, and every card drawn from fonts that have their characters: unchanged, pixel for pixel.

## Tests to add
- `tests/card_cases.json`, read by both languages: character tables made by hand in each of their forms, with what they hold; tables that reach too far, stand out of order or are cut, with "not known"; texts with what they lack; the sentences; which file draws a run.
- `tests/test_card_core.py` and `tests/js/card_core.check.mjs`: the five fonts of the pack with the number of their characters, and single characters they have and have not; cut and random bytes never raise an error; both languages on the same made-up bytes.
- `tests/test_card_draw.py`: what the reading says of the pack's fonts is what Pillow draws (a character said to be there looks different from the "not there" sign); a card with `♥` in EB Garamond has the sentence once and is drawn; italic words name the italic file; a font without a Unicode table names the characters and does not stop; the number of a cost disc; the file that the rule names is the file that is opened, for every kind of words and weight.
- Every starter with its sample deck has no such warning.

## Check in the browser
1. The starter `creature-duel`, a card with `♥` in its rules: the draft shows a heart and the warning; the finished card shows a box and the report has the same sentence. The chip of the Deckbuilder counts the card.
2. The heart inside `*italic words*`: the sentence names the italic file.
3. An own font without `ß` (a pack font cut down, or Wingdings from this PC) set for `title`, a card named "Größe": the sentence names what is missing; with Wingdings eight characters and the count of the rest.
4. A card with an emoji typed with its variation selector: `U+FE0F` is named.
5. Take the heart out again: the warning goes, in the draft at once and in the next run.
6. A deck of 400 cards: the check of the Deckbuilder takes as long as before.

## README
"Your own fonts": the two sentences about a letter a font does not have say that the draft and the report name it. "Bold, italic, icons and costs" or "How text is written": one sentence that a sign such as `♥` needs a font that has it, or an icon.

## Out of scope
Drawing the missing character with another font, in the run or as a box in the draft. A list of what a font holds in the "Fonts…" panel. Telling at the time a font is added what it lacks. Ligatures, kerning and other shaping, and the difference between Pillow with and without its shaping library.
