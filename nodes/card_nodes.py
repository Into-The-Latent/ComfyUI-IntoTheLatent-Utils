# Card Maker nodes — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# The ComfyUI side of the card nodes; specifications in docs/issues/2026-12-22-card-maker-1-composer.md,
# 2026-12-22-card-maker-2-layout-editor.md, 2026-12-22-card-maker-4-deck.md,
# 2026-12-22-card-maker-5-picture-folders.md, 2026-12-22-card-maker-6-check-and-report.md,
# 2026-12-22-card-maker-7-print-sheet.md and 2026-12-22-card-maker-8-frame-from-layout.md. The editors themselves are
# web/js/card_layout.js and web/js/card_deckbuilder.js; web/js/card_composer.js shows the report of a run,
# web/js/card_print.js a sketch of the pages and the files of a run.
# The file formats, the text fitting and the places on a page are in nodes/card_core.py, the drawing in nodes/card_draw.py,
# the pages and their files in nodes/card_print.py, the panels of a frame in nodes/card_frame.py.
"""ITL Card Layout: a card layout, drawn on the node, and its panels for a model that draws the frame.
ITL Card Deckbuilder: the cards of a deck, typed as a table.
ITL Card Composer: finished cards from a layout and card data. ITL Card Print Sheet: the cards on pages, as a PDF or as pictures."""
import hashlib
import itertools
import json
import os
import random
import time

import numpy as np
import torch
from PIL import Image

import comfy.model_management
import comfy.utils
import folder_paths
from comfy_api.latest import io, ui

from .card_core import (CUSTOM_PAPER, DEFAULT_FILE_NAME, MAKE, MARK_KINDS, MOST_PATTERN, PAPERS, PRINT_NUMBERS, card_file_names,
                        card_label, card_px, card_stamp, clean_name, folder_name, grid_note, marks_note, page_count, paper_size,
                        parse_colour, pictures_stamp, print_grid, print_number, read_deck, read_layout, select_cards, sheet_order,
                        slug, write_deck)
from .card_draw import CARDS_DIR, PACK_FONT_DIR, Fonts, Pictures, folders_of, font_files, render_card, render_sketch, report_lines
from .card_frame import frame_boxes
from .card_print import PdfWriter, back_name, build_pages, card_kind, page_px, save_picture, save_single_cards

DEFAULT_STARTER = "creature-duel"
DPI_OF_LAYOUT = "as in the layout"
SQUARE, ROUND = "square", "round, see-through"
CUT, BLEED = "cut size", "with bleed"
DEFAULT_SAVE_TO = "cards/[deck]"
NO_BACKS, WITH_BACKS = "no back pages", "a back page after each page"
PREVIEW_HEIGHT = 800                # px of a page of the print sheet, in the preview on the node
# ComfyUI then sends what a node gave to the page again when nothing has changed since the last run: after a reload of the
# page, json_in would not reach it otherwise. An older ComfyUI does not know the word.
RESENT = {"has_intermediate_output": True} if "has_intermediate_output" in io.Schema.__dataclass_fields__ else {}
MAX_GB = 4                          # of the picture batch; more would fill the memory before a card is seen
# What the page gets of a card in the report of a run: a deck has up to 5,000 of them.
MOST_LABEL, MOST_MESSAGE, MOST_WARNINGS = 200, 300, 20


def _read_file(folder, name):
    with open(os.path.join(CARDS_DIR, folder, f"{name}.json"), encoding="utf-8") as f:
        return f.read()


def _shipped(folder):
    """The names of the JSON files the pack ships in ``web/cards/<folder>``."""
    return sorted(os.path.splitext(f)[0] for f in os.listdir(os.path.join(CARDS_DIR, folder)) if f.endswith(".json"))


def _sample_deck(starter):
    """The sample deck of a starter layout: the shipped deck that names it."""
    for name in _shipped("decks"):
        deck = read_deck(_read_file("decks", name))
        if deck["layout"] == starter:
            return deck
    raise ValueError(f'There is no sample deck for the starter layout "{starter}" - type a card into deck.')


def _read_inputs(starter, layout, deck):
    """The text of the layout of a run, the layout, and the deck."""
    wired = bool((layout or "").strip())
    text = layout if wired else _read_file("layouts", starter)
    lay = read_layout(text)
    if (deck or "").strip():
        found = read_deck(deck)
        if not found["cards"]:
            raise ValueError("The deck has no cards - add one, or leave deck empty for the sample cards.")
    else:
        found = read_deck([{}]) if wired else _sample_deck(starter)
    return text, lay, found


def _pictures_on_disk(deck):
    """The state of every picture the text of a deck lists: its size and modification time, or ``missing``.

    It belongs into the fingerprint of the node that holds the deck: a replaced file then makes the cards again. A deck
    that cannot be read adds nothing; the run says what is wrong with it.
    """
    try:
        folders = folders_of(read_deck(deck), folder_paths.get_input_directory())
    except ValueError:
        return []
    state = []
    for folder in folders.values():
        for file in folder["files"]:
            try:
                st = os.stat(os.path.join(folder["dir"], file["name"]))
                state.append(f"{st.st_size}:{st.st_mtime_ns}")
            except (OSError, ValueError):
                state.append("missing")
    return state


def user_font_dir():
    """The folder of the user's own fonts. The Fonts panel of ITL Card Layout puts them there."""
    return os.path.join(folder_paths.get_user_directory(), "default", "itl", "cards", "fonts")


def _fonts_on_disk():
    """The state of every font file of the user: its name, size and modification time.

    It belongs into the fingerprint of the Composer: a font that came or was replaced then makes the cards again. The layout
    is not known yet when ComfyUI asks, so nor is which of them it names.
    """
    state = []
    for file in font_files(user_font_dir()):
        try:
            st = file.stat()
            state.append(f"{file.name!a}:{st.st_size}:{st.st_mtime_ns}")
        except OSError:                                     # it went just now
            pass
    return state


def _check_memory(count, width, height):
    size = count * width * height * 12 / 1e9
    if size > MAX_GB:
        raise ValueError(f"{count} cards of {width} x {height} pixels need {size:.1f} GB of memory, more than the "
                         f"{MAX_GB} GB one run may use - make them at 300 dpi or less, or fewer cards at a time.")


def _wired_pictures(name, images, count):
    """One Pillow picture per card from a wired IMAGE: the same for all, or card by card."""
    if images is None:
        return [None] * count
    if len(images) not in (1, count):
        raise ValueError(f"{len(images)} pictures are wired into {name}, but the deck has {count} "
                         f"card{'' if count == 1 else 's'} - wire one picture for all cards, or one per card.")
    pictures = []
    for image in images:
        pixels = image.float().cpu().numpy()            # float: NumPy has no bfloat16
        if pixels.shape[-1] == 1:                       # greyscale
            pixels = np.repeat(pixels, 3, axis=-1)
        pictures.append(Image.fromarray(np.clip(np.rint(pixels * 255.0), 0, 255).astype(np.uint8)))
    return pictures * count if len(pictures) == 1 else pictures


def _preview_saver(width, height):
    """A function that saves one picture after the other into ComfyUI's temp folder, for the node to show."""
    prefix = "ITL_card_" + "".join(random.choice("abcdefghijklmnopqrstuvwxyz") for _ in range(5))
    folder, filename, counter, subfolder, _ = folder_paths.get_save_image_path(
        prefix, folder_paths.get_temp_directory(), width, height)
    numbers = itertools.count(counter)

    def save(picture):
        file = f"{filename}_{next(numbers):05}_.png"
        picture.save(os.path.join(folder, file), compress_level=1)
        return ui.SavedResult(filename=file, subfolder=subfolder, type=io.FolderType.temp)

    return save


def _save_previews(pictures):
    """Save the made cards for the node to show, see-through corners included."""
    return list(map(_preview_saver(*pictures[0].size), pictures))


def _output_path(folder):
    """The path of a folder of ``folder_name`` in ComfyUI's output folder. It is looked at once more, as a whole."""
    base = os.path.abspath(folder_paths.get_output_directory())
    path = os.path.abspath(os.path.join(base, folder))
    try:
        is_inside = os.path.commonpath([base, path]) == base and path != base
    except ValueError:                                      # on another drive
        is_inside = False
    if not is_inside:
        raise ValueError(f"The folder must lie inside ComfyUI's output folder: {folder}")
    return path


def _make_folder(path, folder):
    try:
        os.makedirs(path, exist_ok=True)
    except (OSError, ValueError) as e:
        raise ValueError(f"The folder output/{folder} could not be made: {getattr(e, 'strerror', None) or e}") from e


def _save_card(picture, path, folder, file):
    """Write one card, over a file of the same name. Only the picture is in the file, no workflow: it goes to a print shop."""
    try:
        picture.save(os.path.join(path, file), format="PNG", compress_level=4)
    except (OSError, ValueError) as e:
        raise ValueError(f"The card could not be saved as output/{folder}/{file}: {getattr(e, 'strerror', None) or e}") from e


def _report_for_page(layout, deck, wired, files, folder, seconds, notes, made):
    """The report of a run as JSON text. ``files`` has the file name of every card of the deck, ``made`` has ``(place in the
    deck, card, warnings)`` of every made card.

    The stamps of the text of the layout and of the picture lists say what the run was made with, and ``wired`` names those of
    the inputs ``art`` and ``frame`` that had a picture: all this can be different on the page by the time the report comes
    there. When the run made only some of the cards, the page also gets the stamp and the file name of all of them: by these
    it knows which lines of the report before still hold.
    """
    report = {"layout": card_stamp({"layout": layout}), "pictures": pictures_stamp(deck["pictures"]), "wired": wired,
              "folder": folder, "saved": len(made) if folder else 0, "seconds": round(seconds, 2), "notes": notes, "cards": [
                  {"index": place, "label": card_label(card, place)[:MOST_LABEL], "file": files[place], "stamp": card_stamp(card),
                   "warnings": [{"kind": w["kind"], "message": w["message"][:MOST_MESSAGE]} for w in found[:MOST_WARNINGS]]}
                  for place, card, found in made]}
    if len(made) < len(deck["cards"]):
        report |= {"stamps": [card_stamp(card) for card in deck["cards"]], "files": files}
    return json.dumps(report)


class ITLCardLayout(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ITLCardLayout",
            display_name="ITL Card Layout",
            category="Into The Latent/cards",
            search_aliases=["card", "cards", "layout", "card layout", "template", "trading card", "tcg"],
            description="""
Draws a card layout: fields in boxes on a live draft of the card, each fed from a column of the deck.
Open a starter, move its boxes, add fields, and save the layout as a JSON file. Wire layout into the
ITL Card Composer, which makes the finished cards. sketch and frame_boxes are for an image model that draws
a frame whose panels sit where the layout puts the text.""",
            inputs=[
                io.String.Input(
                    "layout_json", default=_read_file("layouts", DEFAULT_STARTER), socketless=True, advanced=True,
                    tooltip="The layout as JSON. Hidden in the UI and kept in sync by the editor.",
                ),
            ],
            outputs=[
                io.String.Output(display_name="layout", tooltip="The layout as JSON, for the ITL Card Composer."),
                io.Image.Output(display_name="sketch", tooltip="The frame's panels as flat areas without text, for an edit model."),
                io.String.Output(display_name="frame_boxes",
                                 tooltip="The frame's panels as boxes, for import_json of the ITL Ideogram 4 Prompt Builder; set its width "
                                         "and height to the sketch's size."),
            ],
        )

    @classmethod
    def execute(cls, layout_json) -> io.NodeOutput:
        layout = read_layout(layout_json)   # a layout that cannot be used stops the run here, with its sentence
        sketch = torch.from_numpy(np.array(render_sketch(layout), dtype=np.float32) / 255.0)[None]
        return io.NodeOutput(layout_json, sketch, frame_boxes(layout))      # the text as it came: the stamps of a run are made of it


class ITLCardDeckbuilder(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ITLCardDeckbuilder",
            display_name="ITL Card Deckbuilder",
            category="Into The Latent/cards",
            **RESENT,
            search_aliases=["card", "cards", "deck", "deckbuilder", "deck builder", "card table", "csv", "trading card", "tcg"],
            description="""
The cards of a deck, typed as cards or as a table. The columns come from the ITL Card Layout wired into
layout. Save the deck as a JSON file, bring cards in from a CSV sheet or from JSON, and wire deck into the
ITL Card Composer, which makes the whole deck in one run or one card on "Make this card".""",
            inputs=[
                io.String.Input(
                    "layout", optional=True, force_input=True,
                    tooltip="From ITL Card Layout. Its fields say which columns the cards have.",
                ),
                io.String.Input(
                    "json_in", optional=True, force_input=True,
                    tooltip="Cards as JSON from another node, e.g. a text node or a language model. They are taken only "
                            "when \"Read from JSON\" is pressed.",
                ),
                io.String.Input(
                    "deck_json", default="", socketless=True, advanced=True,
                    tooltip="The deck as JSON. Hidden in the UI and kept in sync by the editor.",
                ),
            ],
            outputs=[
                io.String.Output(display_name="deck", tooltip="The deck as JSON, for the ITL Card Composer."),
                io.Int.Output(display_name="count", tooltip="The number of cards."),
            ],
        )

    @classmethod
    def execute(cls, layout=None, json_in=None, deck_json="") -> io.NodeOutput:
        # layout and json_in are for the page only (web/js/card_deckbuilder.js); here they make the sockets exist. The page
        # gets back what arrived on json_in: "Read from JSON" takes it when the wired node writes its text only in a run.
        deck = read_deck(deck_json)         # a deck that cannot be used stops the run here, with its sentence
        return io.NodeOutput(write_deck(deck), len(deck["cards"]), ui={"itl_card_json_in": [json_in or ""]})

    @classmethod
    def fingerprint_inputs(cls, layout=None, json_in=None, deck_json=""):
        # ComfyUI makes everything behind this node again when this changes, the Composer too: that one is not told what
        # arrives through its wires.
        return "\0".join([deck_json or "", *_pictures_on_disk(deck_json)])


class ITLCardComposer(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="ITLCardComposer",
            display_name="ITL Card Composer",
            category="Into The Latent/cards",
            is_output_node=True,
            search_aliases=["card", "cards", "trading card", "deck", "layout", "compose", "tcg"],
            description="""
Makes finished cards from a layout and card data: pictures are placed, every word is set in a font.
Pick a starter layout and press Run to see its sample cards, then type your own card into deck.
In a text, **bold**, *italic*, {ember} for an icon and {3} for a number work. No AI is used here.
Cards are made by a run and by nothing else. Each is saved as a PNG under its own name, in the folder save_to of
ComfyUI's output folder. A file of the same name is overwritten: a card made again takes the place of its old picture.""",
            inputs=[
                io.Combo.Input(
                    "starter", options=_shipped("layouts"), default=DEFAULT_STARTER,
                    tooltip="One of the layouts that come with the pack. Used while nothing is wired into layout.",
                ),
                io.String.Input(
                    "layout", optional=True, force_input=True,
                    tooltip="A layout as JSON. Wins over starter.",
                ),
                io.String.Input(
                    "deck", multiline=True, default="",
                    tooltip="One card, a list of cards, or a deck file, as JSON. Empty: the sample deck of the starter.",
                ),
                io.Image.Input(
                    "art", optional=True,
                    tooltip="Fills the column art. One picture goes to every card, a batch of as many pictures as "
                            "cards goes card by card.",
                ),
                io.Image.Input(
                    "frame", optional=True,
                    tooltip="Fills the column frame. One picture goes to every card, a batch of as many pictures as "
                            "cards goes card by card.",
                ),
                io.Combo.Input(
                    "dpi", options=[DPI_OF_LAYOUT, "150", "300", "600"], default=DPI_OF_LAYOUT,
                    tooltip="How many pixels an inch of the card gets. 300 is right for printing.",
                ),
                io.Combo.Input(
                    "corners", options=[SQUARE, ROUND], default=SQUARE,
                    tooltip="Square, or cut round with the corner radius of the layout (see mask).",
                ),
                io.Combo.Input(
                    "edge", options=[CUT, BLEED], default=CUT,
                    tooltip="With bleed, the card is bigger by the bleed of the layout on every side: the same card, with "
                            "its own edge mirrored outwards. For a print shop that cuts the cards.",
                ),
                io.Combo.Input(
                    "make", options=list(MAKE), default=MAKE[0],
                    tooltip="Every card of the deck, or only the one of card_number.",
                ),
                io.Int.Input(
                    "card_number", default=1, min=1, max=100000,
                    tooltip="Which card is made when make is \"only the chosen card\". The first card is 1.",
                ),
                io.String.Input(
                    "save_to", default=DEFAULT_SAVE_TO,
                    tooltip="The folder the cards are saved to, inside ComfyUI's output folder. [deck] is the name of the deck. "
                            "A file of the same name is overwritten. Empty: nothing is saved.",
                ),
                io.String.Input(
                    "file_name", default=DEFAULT_FILE_NAME,
                    tooltip="The name of each card's file: a column of the deck in square brackets becomes the card's text, "
                            "in lower case with hyphens. Without .png: it is added. Two cards with one name: the second gets -2.",
                ),
            ],
            outputs=[
                io.Image.Output(display_name="cards", tooltip="All cards as one batch."),
                io.Mask.Output(display_name="mask", tooltip="The card shape with its round corners; all white for "
                                                            "square."),
                io.String.Output(display_name="report", tooltip="One line per card: a tick and the card's name, or "
                                                                "what is wrong with it. Then where they were saved."),
                io.String.Output(display_name="filenames", tooltip="The file names of the made cards, one per line, in the "
                                                                   "order of the deck."),
            ],
        )

    @classmethod
    def execute(cls, starter=DEFAULT_STARTER, layout=None, deck="", art=None, frame=None, dpi=DPI_OF_LAYOUT,
                corners=SQUARE, edge=CUT, make=MAKE[0], card_number=1, save_to=DEFAULT_SAVE_TO,
                file_name=DEFAULT_FILE_NAME) -> io.NodeOutput:
        layout, lay, deck = _read_inputs(starter, layout, deck)
        deck_cards = deck["cards"]
        places, cards = zip(*select_cards(deck_cards, make, card_number))
        dpi = None if dpi == DPI_OF_LAYOUT else int(dpi)
        width, height = card_px(lay, dpi, bleed=edge == BLEED)
        _check_memory(len(cards), width, height)
        arts = _wired_pictures("art", art, len(deck_cards))             # card by card is by the place in the deck
        frames = _wired_pictures("frame", frame, len(deck_cards))
        # The names are those of the whole deck, so a card keeps its name when it is made alone.
        all_files, notes = card_file_names(file_name, deck_cards, "_bleed" if edge == BLEED else "")
        files, folder = [all_files[place] for place in places], folder_name(save_to, deck["name"])
        if folder:
            path = _output_path(folder)
            _make_folder(path, folder)
        else:
            notes = []                      # they say what a card is saved as

        pictures = Pictures(folders=folders_of(deck, folder_paths.get_input_directory()),
                            samples_dir=os.path.join(CARDS_DIR, "samples"))
        fonts = Fonts(lay, [PACK_FONT_DIR, user_font_dir()])        # one for the run: it lists the folders and reads the files once
        batch = torch.empty((len(cards), height, width, 3), dtype=torch.float32)
        mask = torch.empty((len(cards), height, width), dtype=torch.float32)
        made, warnings = [], []
        progress, started = comfy.utils.ProgressBar(len(cards)), time.perf_counter()
        for i, card in enumerate(cards):
            comfy.model_management.throw_exception_if_processing_interrupted()
            pictures.wired = {"art": arts[places[i]], "frame": frames[places[i]]}
            picture, found = render_card(lay, card, pictures, dpi=dpi, corners="round" if corners == ROUND else "square",
                                         edge="bleed" if edge == BLEED else "cut", fonts=fonts)
            pixels = torch.from_numpy(np.array(picture, dtype=np.float32) / 255.0)
            batch[i], mask[i] = pixels[..., :3], pixels[..., 3]
            if folder:                      # at once: what is made stays when the run is stopped
                _save_card(picture if corners == ROUND else picture.convert("RGB"), path, folder, files[i])
            made.append(picture)
            warnings.append(found)
            progress.update(1)
        seconds, saved = time.perf_counter() - started, len(cards) if folder else 0
        # A font that is not there is a thing of the layout: it is said once and first, not on every card.
        lines = [f"\u26A0 {note}" for note in fonts.notes] + report_lines(cards, warnings, places) + notes
        notes = fonts.notes + notes
        if folder:
            lines.append(f"Saved {saved} card{'' if saved == 1 else 's'} to output/{folder}")
        wired = [name for name, images in (("art", art), ("frame", frame)) if images is not None]
        told = _report_for_page(layout, deck, wired, all_files, folder, seconds, notes, list(zip(places, cards, warnings)))
        return io.NodeOutput(batch, mask, "\n".join(lines), "\n".join(files),
                             ui={"images": _save_previews(made), "itl_card_report": [told]})

    @classmethod
    def fingerprint_inputs(cls, starter=DEFAULT_STARTER, layout=None, deck="", art=None, frame=None,
                           dpi=DPI_OF_LAYOUT, corners=SQUARE, edge=CUT, make=MAKE[0], card_number=1,
                           save_to=DEFAULT_SAVE_TO, file_name=DEFAULT_FILE_NAME):
        # Wired inputs are not known yet when ComfyUI asks (they are None then); it re-runs the node by
        # itself when what is behind the wire changes.
        parts = [starter, layout or "", deck or "", dpi, corners, edge, card_number if make == MAKE[1] else "all",
                 save_to or "", file_name or ""]
        parts += ["" if p is None else f"{tuple(p.shape)}:{float(p.sum())}" for p in (art, frame)]
        parts += _pictures_on_disk(deck or "") + _fonts_on_disk()
        return hashlib.sha256("\0".join(map(str, parts)).encode("utf-8")).hexdigest()


def _file_place(file_name, deck_name):
    """``(folder, stem)`` of the files of a print sheet, from a pattern such as ``cards/[deck]/print``. "" is the output folder itself."""
    text = (file_name or "").strip(" \t").replace("\\", "/")
    if len(text) > MOST_PATTERN:
        raise ValueError(f"file_name can have at most {MOST_PATTERN} characters.")
    folder, slash, stem = text.rpartition("/")
    if stem.lower().endswith((".pdf", ".png")):
        stem = stem[:-len(".pdf")]
    stem = clean_name(stem.replace("[deck]", slug(deck_name) or "untitled"))
    if not stem:
        raise ValueError('file_name needs a name behind the last "/", as in cards/[deck]/print.')
    return folder_name(folder or slash, deck_name, what="The folder in file_name"), stem


def _read_wired(read, text, name, what):
    try:
        return read(text)
    except ValueError as e:
        raise ValueError(f"The text wired into {name} is no {what}: {e}") from e


def _single_names(pattern, count, deck, has_bleed, has_back):
    """The file names of the single cards, and notes: named by the deck as ITL Card Composer does it, or numbered."""
    if deck and len(deck["cards"]) == count:
        names, notes = card_file_names(pattern, deck["cards"], "_bleed" if has_bleed else "", what="card_file_name")
    else:
        names, notes = [f"card-{i + 1:03}.png" for i in range(count)], []
    if has_back and back_name(names) != "back.png":
        notes = [*notes, f"A card is saved as back.png, so the back of the cards is saved as {back_name(names)}."]
    return names, notes


class ITLCardPrintSheet(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        def number(name, step, tooltip):
            standard, low, high = PRINT_NUMBERS[name]
            return io.Float.Input(name, default=float(standard), min=float(low), max=float(high), step=step, round=0.01, tooltip=tooltip)

        return io.Schema(
            node_id="ITLCardPrintSheet",
            display_name="ITL Card Print Sheet",
            category="Into The Latent/cards",
            is_output_node=True,
            search_aliases=["card", "cards", "print", "print sheet", "pdf", "cut marks", "proxy", "trading card", "tcg"],
            description="""
Lays finished cards out on pages for a printer, with cut marks and backs, and saves them as a PDF, as a picture per page
or as a picture per card. It needs nothing after it: a run writes the files into ComfyUI's output folder, over files of
the same name.
Print at 100 %, not "fit to page", or the cards come out too small. Backs lie mirrored left to right: turn the paper over
its long side when the page stands upright, and over its short side when it lies across. A home printer can be off by a
millimetre between front and back; cards with bleed forgive that.""",
            inputs=[
                io.Image.Input("cards", tooltip="The cards from ITL Card Composer, at cut size or with bleed."),
                io.String.Input(
                    "layout", force_input=True,
                    tooltip="From ITL Card Layout, the same as the Composer has. It says how large a card is in millimetres.",
                ),
                io.String.Input(
                    "deck", optional=True, force_input=True,
                    tooltip="From ITL Card Deckbuilder. A card is then printed as often as its column copies says (empty: once, "
                            "0: not at all), and single cards are saved under their names.",
                ),
                io.Image.Input(
                    "back", optional=True,
                    tooltip="The picture for the back of all cards, e.g. from Load Image or from a second ITL Card Composer. It is "
                            "scaled to cover the card and cut around its middle.",
                ),
                io.Combo.Input("paper", options=[*PAPERS, CUSTOM_PAPER], default=next(iter(PAPERS)),
                               tooltip="The page is turned when it holds more cards that way."),
                number("paper_width_mm", 1.0, "Used with the paper Custom."),
                number("paper_height_mm", 1.0, "Used with the paper Custom."),
                number("margin_mm", 0.5, "The edge of the paper the printer cannot print."),
                number("gap_mm", 0.5, "The space between two cards. 0 puts them edge to edge. Cards with bleed need at least twice the bleed."),
                io.Combo.Input("cut_marks", options=list(MARK_KINDS), default=MARK_KINDS[0], tooltip="No mark is ever drawn on a card."),
                number("mark_length_mm", 0.5, "How long the short marks are, and each arm of a cross."),
                number("mark_width_mm", 0.05, "How thick the marks are."),
                io.String.Input("mark_colour", default="#000000", tooltip="The colour of the marks, as #rrggbb."),
                io.Combo.Input("backs", options=[NO_BACKS, WITH_BACKS], default=NO_BACKS,
                               tooltip="A page of backs behind every page of cards, for printing on both sides. It needs a picture in back."),
                io.Boolean.Input("save_pdf", default=True, tooltip="One PDF with all pages, in their true size."),
                io.Boolean.Input("save_pages", default=False, tooltip="A PNG for every page."),
                io.Boolean.Input("save_cards", default=False,
                                 tooltip="A PNG for every card, each once, and the back once: what a print shop or a game simulator asks for."),
                io.String.Input(
                    "file_name", default="cards/[deck]/print",
                    tooltip="Folder and name of the files, inside ComfyUI's output folder. [deck] is the name of the deck. Files of the "
                            "same name are overwritten.",
                ),
                io.String.Input(
                    "card_file_name", default=DEFAULT_FILE_NAME,
                    tooltip="The name of a single card with save_cards, from columns of the deck, as in ITL Card Composer. Without a deck "
                            "the cards are numbered.",
                ),
            ],
            outputs=[
                io.Image.Output(display_name="pages", tooltip="The pages as pictures, at the DPI of the cards. Nothing has to be wired here."),
            ],
        )

    @classmethod
    def validate_inputs(cls, paper_width_mm=None, paper_height_mm=None, margin_mm=None, gap_mm=None, mark_length_mm=None, mark_width_mm=None):
        return True             # ComfyUI then refuses no number of a workflow for its range: a run holds it to the range

    @classmethod
    def execute(cls, cards, layout, deck=None, back=None, paper=next(iter(PAPERS)), paper_width_mm=210.0, paper_height_mm=297.0,
                margin_mm=5.0, gap_mm=3.0, cut_marks=MARK_KINDS[0], mark_length_mm=3.0, mark_width_mm=0.25, mark_colour="#000000",
                backs=NO_BACKS, save_pdf=True, save_pages=False, save_cards=False, file_name="cards/[deck]/print",
                card_file_name=DEFAULT_FILE_NAME) -> io.NodeOutput:
        # All that can be wrong is looked at before a file is written.
        lay = _read_wired(read_layout, layout, "layout", "layout")
        deck = _read_wired(read_deck, deck, "deck", "deck") if (deck or "").strip() else None
        back = back if back is not None and len(back) else None
        count, has_backs = len(cards), backs == WITH_BACKS
        if not count:
            raise ValueError("There are no cards to print.")
        if has_backs and back is None:
            raise ValueError(f'Back pages need a picture: wire one into "back", or choose "{NO_BACKS}".')
        try:
            parse_colour(mark_colour)
        except ValueError as e:
            raise ValueError("mark_colour is no colour: write it as #rrggbb, for example #000000.") from e
        card_size = cards.shape[2], cards.shape[1]
        dpi, has_bleed = card_kind(card_size, lay)
        order, notes = sheet_order(count, deck["cards"] if deck else None)
        margin, length = print_number("margin_mm", margin_mm), print_number("mark_length_mm", mark_length_mm)
        gap, gap_note = grid_note(lay, has_bleed, print_number("gap_mm", gap_mm))
        page_size = paper_size(paper, paper_width_mm, paper_height_mm)
        size = lay["size"]
        grid = print_grid(*page_size, size["width_mm"], size["height_mm"], gap, margin)
        per_page, (width, height) = len(grid["places"]), page_px(grid["paper"], dpi)
        fronts = page_count(order, per_page)
        page_total = 2 * fronts if has_backs else fronts
        page_gb = width * height * 12 / 1e9
        if page_gb > MAX_GB:
            raise ValueError(f"A page of {width} x {height} pixels needs {page_gb:.1f} GB of memory, more than the {MAX_GB} GB one run "
                             "may use - choose a smaller paper, or make the cards at a lower dpi.")
        notes += [note for note in (gap_note, marks_note(grid, cut_marks, length, margin, size["bleed_mm"] if has_bleed else 0)) if note]
        if back is not None and not has_backs and not save_cards:       # with save_cards the back is saved once: it is used
            notes.append(f'A picture is wired into "back", but "backs" says "{NO_BACKS}": no back page is made.')

        folder, start, names, files = "", "", [], []
        if save_pdf or save_pages or save_cards:
            folder, stem = _file_place(file_name, deck["name"] if deck else "")
            start = f"{folder}/{stem}" if folder else stem
            if save_cards:
                names, name_notes = _single_names(card_file_name, count, deck, has_bleed, back is not None)
                notes += name_notes
            for one in [folder] * (save_pdf or save_pages) + [f"{start}-cards"] * save_cards:
                _make_folder(_output_path(one) if one else folder_paths.get_output_directory(), one)
        in_output = lambda name: os.path.join(folder_paths.get_output_directory(), *name.split("/"))

        pictures = _wired_pictures("cards", cards, count)
        back = _wired_pictures("back", back[:1], 1)[0] if back is not None else None
        holds_all = page_total * page_gb <= MAX_GB
        if not holds_all:
            notes.append('The pages are too large to hand on together; "pages" holds the first page only.'
                         + (" All files were written." if save_pdf or save_pages or save_cards else ""))
        batch = torch.empty((page_total if holds_all else 1, height, width, 3), dtype=torch.float32)
        pdf = PdfWriter(in_output(f"{start}.pdf"), dpi, f"output/{start}.pdf") if save_pdf else None
        if pdf:
            files.append(f"{start}.pdf")
        save_preview, previews = _preview_saver(width, height), []
        progress = comfy.utils.ProgressBar(page_total + (count if save_cards else 0))
        pages = build_pages(pictures, lay, paper=page_size, gap=gap, margin=margin, marks=cut_marks, mark_length=length,
                            mark_width=print_number("mark_width_mm", mark_width_mm), mark_colour=mark_colour,
                            back=back if has_backs else None, order=order)
        try:
            for i, (page, _) in enumerate(pages):
                comfy.model_management.throw_exception_if_processing_interrupted()
                if i < len(batch):
                    batch[i] = torch.from_numpy(np.array(page, dtype=np.float32) / 255.0)
                if pdf:
                    pdf.add(page)
                if save_pages:
                    files.append(f"{start}-{i + 1:02}.png")
                    save_picture(page, in_output(files[-1]), dpi, f"output/{files[-1]}")
                page.thumbnail((page.width, PREVIEW_HEIGHT))
                previews.append(save_preview(page))
                progress.update(1)
        finally:
            if pdf:
                pdf.close()                     # also when the run was stopped: the file then holds the pages made so far

        def before_card():
            comfy.model_management.throw_exception_if_processing_interrupted()
            progress.update(1)

        if save_cards:
            single = f"{start}-cards"
            written = save_single_cards(pictures, names, in_output(single), dpi, back=back, shown=f"output/{single}", before_card=before_card)
            files += [f"{single}/{name}" for name in written]
        report = {"folder": folder, "files": files, "per_page": per_page, "pages": page_total, "back_pages": page_total - fronts,
                  "landscape": width > height, "cards": count, "deck_cards": len(deck["cards"]) if deck else None,
                  "on_sheets": len(order), "notes": notes}
        return io.NodeOutput(batch, ui={"images": previews, "itl_card_print": [json.dumps(report)]})
