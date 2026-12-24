# A font role cannot be named with digits only

Issue 15 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issues 2 and 10.
A defect, so its branch is `bugfix/card-role-digit-names`. It is small enough to be built from this file; it has no plan of its own.

## Problem
A layout's font roles are the keys of its `fonts` object, and their order counts: the first role draws what names no role, such as the number in a cost disc, and it is the role a field falls back to when the layout has none of the roles the field would like.

A browser does not keep such keys in the order they were written. A key that is a whole number (`"1"`, `"20"`) is moved before all other keys, the smaller number first. Python keeps the order of the file. So with a role named `1` the page takes `1` for the first role and the run takes the role that stands first in the file. The draft then shows the number of a cost disc in one font and the finished card in another, and the warnings about missing characters (issue 14) can differ too.

Such a name is easy to reach: "+ Add a role" in "Fonts…" took any name. Found by the review of issue 14, older than it.

The owner on 2026-12-24, asked whether to fix it by refusing such a name: "fix the role name bug".

## What to build
- A layout with a font role whose name is made of the digits `0` to `9` only is refused when it is read, in the page and in the run, with the same sentence:
  `The font role "1" of the card layout is named with digits only. Add a letter to its name: a browser puts such a name before the other roles, so the draft would not match the cards.`
- "+ Add a role" shows that sentence and adds nothing. It needs no code of its own: it reads the layout it made and shows what the reader says, as it does for a 51st role.
- The README says it where it describes "+ Add a role" and where it describes `fonts` of a layout file.

## Decisions
1. **Refused, not repaired.** Keeping the roles in a list of their own would change the file format and every place that reads `fonts`. No layout with such a name exists outside this branch: the card nodes are not released.
2. **Every name of digits only, not only the ones a browser moves.** A browser moves `1` and `4294967294`, and leaves `007` and `4294967295` where they are. A rule that follows that line cannot be said in a sentence, so all of them are refused. Only `0` to `9` count: `１２` (wide digits), `١` and `²` are no keys a browser moves, and they are read.
3. **The check runs before the other checks of the roles, and of several such names the first as a text is named** (`"20"` before `"3"`). The two languages walk the roles in different orders exactly when such a name is there, so a check inside that walk would name different roles. Sorted as texts, both name the same one.
4. **Twins:** `_read_fonts` in `nodes/card_core.py` and `readFonts` in `web/js/card_core.js`.

## What the review settled
A fresh review on 2026-12-24 found the change fit to merge and compared the two readers on 12,000 `fonts` objects: no difference on this branch, 2,248 on the milestone branch before it. Fixed after it:
- **The sentence shows a long name cut**, as every other sentence does (`_quoted`, `quoted`: 60 characters and `...`). The check stands before the check for a name of more than 200 characters, so a pasted number of 5,000 digits stood whole in the status line.
- **Three edges got a case:** a name of 61 and one of 201 digits, 51 roles with such a name among them (the sentence about the number of roles comes first), and names with a line break (`"1\n"`), which are read.

## Tests
- `tests/card_cases.json`, read by both languages: eight layouts in `layout_errors_top` that are refused with the role and "digits only" (`1`, `0` behind another role, `007`, `4294967295`, a name of 23 digits, three roles of which two are such names, and two where another role is wrong as well); a new list `role_names` of names that are read and keep their place (`1a`, `1.5`, `-1`, ` 1`, `1e3`, wide digits and others).
- `tests/test_card_core.py` and `tests/js/card_core.check.mjs`: the whole sentence; every name of `role_names` is read and stands where it was written, alone and together; in JavaScript also that the layout "+ Add a role" makes for `7` is refused and for `7a` is read.

## Out of scope
The order of other objects of a layout or a deck. The columns of a deck are a list of their own for this reason (see "Differences between Python and JavaScript" in the shared file); the maps of `colorBy` and `fillBy` are looked up by key, so their order does not change a card. Where two colours of such a map are wrong, the two languages can name different ones; both refuse the layout (a known difference, see the shared file).
