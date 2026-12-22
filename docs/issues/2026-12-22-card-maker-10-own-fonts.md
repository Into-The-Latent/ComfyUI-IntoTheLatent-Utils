# Your own fonts in a card layout

Issue 10 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issue 2.
It can be built any time after issue 2; it is last because nothing else waits for it.

## Problem
The idea's reason for setting text in a font: "you can change it anytime and keep the font consistent". The pack
ships five fonts, which is enough to start and not enough for a game with its own look. A layout's `fonts` part can
name any file already (issue 1), but there is no way to bring a file in or to choose it.

## What to build

### "Fonts…" in ITL Card Layout
A button beside the Font setting of a field. It opens a small panel with one line per role of the layout:

```
title    Cinzel               regular ▾   italic ▾   bold ▾
body     EB Garamond          regular ▾   italic ▾   bold ▾
+ Add a role          Add a font file…
```
- **A role** is the name a field's Font setting picks (`title`, `body`, any word). "+ Add a role" asks for a name.
  A role that no field uses can be removed.
- **Each dropdown** lists the font files: first the ones shipped with the pack, then your own. `italic` and `bold` may
  stay empty: without an italic file the regular one is used and the report says so; without a bold file a variable
  font gets its weight raised, and a font that cannot do that is drawn regular with a line in the report.
- **"Add a font file…"** picks `.ttf` or `.otf` files and stores them in
  `ComfyUI/user/default/itl/cards/fonts/` through the userdata API. A file of the same name asks before it overwrites.
- Every line shows a sample word set in that font, so a wrong pick is seen at once.

### Python reads the same files
The Composer looks for a font file first in the pack's `web/cards/fonts/`, then in the user folder
(`folder_paths.get_user_directory()`, `default/itl/cards/fonts`). The name is checked to be a plain file name, without
a path. A font that is found in neither folder does not stop the run: the role is drawn with the pack's `body` font,
and the report names the role, the file and the two folders (see "A layout that travels").

### The draft uses them too
The browser loads your font from the userdata folder as it loads the shipped ones, so the draft and the finished card
show the same letters.

### A layout that travels
A layout file names font files; it does not carry them. Opening or importing a layout whose fonts are not here shows a
line under the file bar: "This layout uses 2 fonts that are not installed: Almendra-Bold.ttf, ..." with the button
"Add a font file…". Until then those roles are drawn with the pack's `body` font, in the draft and in the run, and the
report says so.

A sentence in the panel reminds: give away a font with a layout only when its licence allows it. Fonts under the Open
Font License, such as the ones from Google Fonts, may be passed on; fonts that came with Windows may not.

## Tests to add
`tests/test_card_core.py`:
- The order of the two folders; a name with a path in it is refused; a missing file gives the sentence.
- Regular, italic and bold picked per role; the three cases without a bold file.
- The list of fonts a layout needs and which of them are missing.

`tests/js/card_core.check.mjs`: the same list of needed and missing fonts.

## Check in the browser (BenQ)
1. Add an OFL font, set it for `title`: the draft changes at once, the run shows the same.
2. Add a role `number`, give it to the stats field.
3. Export the layout, remove the font file from the user folder, restart, Import: the line with the missing font, the
   card in the `body` font; add the file again: right once more.
4. A static font without a bold file and a text with `**bold**`: the line in the report.

## README
In "ITL Card Layout": roles, your own fonts and where they are kept, and the sentence about licences.

## Out of scope
Fonts installed in Windows (the browser may not read them, and they may not be passed on). Fetching fonts from the
web. Letter spacing and other fine typography.
