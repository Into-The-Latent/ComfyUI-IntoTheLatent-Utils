# Example workflow and README chapter: the whole way in numbered steps

Issue 9 of the milestone [Card Maker](2026-12-22-card-maker-milestone.md). Its rules apply here. Needs issues 1 to 7.

## Problem
Four nodes, a file folder and three picture folders are a lot to meet at once. The idea began with exactly this: "I
would like you to start out and tell the user that they need to do a number of X steps", layout first, then icons,
then the art, then the text, then the placement. The nodes do each step; nothing yet shows the order.

## What to build

### `Examples/Card Maker by Into The Latent.json`
(Since 2026-12-24 it lies in `example_workflows/`, the folder ComfyUI's Templates window reads, with a preview picture of the same name.)

One workflow, laid out left to right in numbered groups, each with a note of two or three sentences:

| Group | Holds | The note says |
|---|---|---|
| 1 Layout | ITL Card Layout with `creature-duel` open | Where things sit. Drag a box, or open another starter. |
| 2 Pictures | A note only | Your art, icons and frames come from your own picture workflows. Save them into three folders and pick those in step 3. Until then the cards use the sample pictures of the pack. |
| 3 Cards | ITL Card Deckbuilder with the sample deck | One row per card. Type, or read a CSV. "Make this card" redoes one card. |
| 4 Compose | ITL Card Composer and a preview | One run makes all cards and saves them under their names. |
| 5 Print | ITL Card Print Sheet, and a second ITL Card Composer with the starter layout `card-back` wired into `back` | Nine cards a page with cut marks, as a PDF or as pictures. The back is any picture you wire in; here a second Composer makes it. |

- It runs as it is on a fresh install of the pack: no model, no other custom node, no file to fetch, and no Load Image
  (that node needs a file in ComfyUI's `input` folder, which a fresh install does not have). The first run ends in a
  few seconds with three cards, one page of fronts and one page of backs.
- **A sixth starter layout, `card-back`,** comes with this issue: two borders on a dark gradient and one line of text
  that takes the column `game`. The layout file and its one-card deck exist already with the other starter files
  (`11_milestone/starter-files`). It also shows that a back can be made by the card nodes themselves.
- The groups carry the numbers in their titles and one colour each.
- The workflow is saved from a running ComfyUI, not written by hand, and loaded once more before it is committed.

### The README chapter "Card Maker"
After the chapter of ITL Image Batch. The sections written in issues 1 to 8 are put in order under one start:
- **What it is for**, in four sentences, with one picture of five different cards made by the same nodes.
- **The five steps**, the table above in words, with a picture of the example workflow.
- Then the node sections: Layout, Deckbuilder, Composer, Print Sheet, and "A frame that fits" when issue 8 is in.
- **Files and folders:** the tree under `ComfyUI/user/default/itl/cards/` and under `ComfyUI/input/itl_cards/`, and
  what Export and Import are for.
- **Why the text is not drawn by AI:** three sentences from the test. A text model spelled plain words right, but it
  wrote costs as words, garbled icons inside text, changed the frame from seed to seed, and a typo meant a new card.
- **Rights:** one sentence. Rules of a game are free to use; the look, symbols and names of a published game are not.

Pictures go to `assets/`, in the size the other README pictures have.

## Check (BenQ)
1. A ComfyUI with only this pack installed: load the example, queue once: three cards in `output/cards/`, one PDF.
2. Every group's note fits its group and is readable at the zoom the workflow opens with.
3. Change a word in step 3, "Make this card": one card is new.
4. Read the chapter top to bottom next to the open workflow: every button and name it mentions exists with that
   spelling.

## Out of scope
- The workflow that also makes the art, the icons and the frame with a picture model, and the branded version for
  Patreon: they belong to the video's project, as the example of ITL Image Batch did.
- The video's script and storyboard.

## Notes
This issue changes no node. If a check here finds a fault in one, it is fixed in this pull request and named in it.
