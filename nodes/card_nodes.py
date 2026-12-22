# Card Maker nodes — part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
#
# The ComfyUI side of the card nodes; specifications in docs/issues/2026-12-22-card-maker-1-composer.md,
# 2026-12-22-card-maker-2-layout-editor.md, 2026-12-22-card-maker-4-deck.md and
# 2026-12-22-card-maker-5-picture-folders.md. The editors themselves are web/js/card_layout.js and
# web/js/card_deckbuilder.js.
# The file formats and the text fitting are in nodes/card_core.py, the drawing in nodes/card_draw.py.
"""ITL Card Layout: a card layout, drawn on the node. ITL Card Deckbuilder: the cards of a deck, typed as a table.
ITL Card Composer: finished cards from a layout and card data."""
import hashlib
import os
import random

import numpy as np
import torch
from PIL import Image

import comfy.model_management
import comfy.utils
import folder_paths
from comfy_api.latest import io, ui

from .card_core import MAKE, card_px, read_deck, read_layout, select_cards, write_deck
from .card_draw import CARDS_DIR, Pictures, folders_of, render_card, report_lines

DEFAULT_STARTER = "creature-duel"
DPI_OF_LAYOUT = "as in the layout"
SQUARE, ROUND = "square", "round, see-through"
CUT, BLEED = "cut size", "with bleed"
# ComfyUI then sends what a node gave to the page again when nothing has changed since the last run: after a reload of the
# page, json_in would not reach it otherwise. An older ComfyUI does not know the word.
RESENT = {"has_intermediate_output": True} if "has_intermediate_output" in io.Schema.__dataclass_fields__ else {}
MAX_GB = 4                          # of the picture batch; more would fill the memory before a card is seen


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
    """The layout and the deck of a run."""
    wired = bool((layout or "").strip())
    lay = read_layout(layout if wired else _read_file("layouts", starter))
    if (deck or "").strip():
        found = read_deck(deck)
        if not found["cards"]:
            raise ValueError("The deck has no cards - add one, or leave deck empty for the sample cards.")
    else:
        found = read_deck([{}]) if wired else _sample_deck(starter)
    return lay, found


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


def _save_previews(pictures):
    """Save the made cards into ComfyUI's temp folder, see-through corners included, for the node to show."""
    prefix = "ITL_card_" + "".join(random.choice("abcdefghijklmnopqrstuvwxyz") for _ in range(5))
    width, height = pictures[0].size
    folder, filename, counter, subfolder, _ = folder_paths.get_save_image_path(
        prefix, folder_paths.get_temp_directory(), width, height)
    results = []
    for i, picture in enumerate(pictures):
        file = f"{filename}_{counter + i:05}_.png"
        picture.save(os.path.join(folder, file), compress_level=1)
        results.append(ui.SavedResult(filename=file, subfolder=subfolder, type=io.FolderType.temp))
    return results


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
ITL Card Composer, which makes the finished cards.""",
            inputs=[
                io.String.Input(
                    "layout_json", default=_read_file("layouts", DEFAULT_STARTER), socketless=True, advanced=True,
                    tooltip="The layout as JSON. Hidden in the UI and kept in sync by the editor.",
                ),
            ],
            outputs=[
                io.String.Output(display_name="layout", tooltip="The layout as JSON, for the ITL Card Composer."),
            ],
        )

    @classmethod
    def execute(cls, layout_json) -> io.NodeOutput:
        read_layout(layout_json)            # a layout that cannot be used stops the run here, with its sentence
        return io.NodeOutput(layout_json)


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
Cards are made by a run and by nothing else.""",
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
            ],
            outputs=[
                io.Image.Output(display_name="cards", tooltip="All cards as one batch."),
                io.Mask.Output(display_name="mask", tooltip="The card shape with its round corners; all white for "
                                                            "square."),
                io.String.Output(display_name="report", tooltip="One line per card: a tick and the card's name, or "
                                                                "what is wrong with it."),
            ],
        )

    @classmethod
    def execute(cls, starter=DEFAULT_STARTER, layout=None, deck="", art=None, frame=None, dpi=DPI_OF_LAYOUT,
                corners=SQUARE, edge=CUT, make=MAKE[0], card_number=1) -> io.NodeOutput:
        lay, deck = _read_inputs(starter, layout, deck)
        deck_cards = deck["cards"]
        places, cards = zip(*select_cards(deck_cards, make, card_number))
        dpi = None if dpi == DPI_OF_LAYOUT else int(dpi)
        width, height = card_px(lay, dpi, bleed=edge == BLEED)
        _check_memory(len(cards), width, height)
        arts = _wired_pictures("art", art, len(deck_cards))             # card by card is by the place in the deck
        frames = _wired_pictures("frame", frame, len(deck_cards))

        pictures = Pictures(folders=folders_of(deck, folder_paths.get_input_directory()),
                            samples_dir=os.path.join(CARDS_DIR, "samples"))
        batch = torch.empty((len(cards), height, width, 3), dtype=torch.float32)
        mask = torch.empty((len(cards), height, width), dtype=torch.float32)
        made, warnings = [], []
        progress = comfy.utils.ProgressBar(len(cards))
        for i, card in enumerate(cards):
            comfy.model_management.throw_exception_if_processing_interrupted()
            pictures.wired = {"art": arts[places[i]], "frame": frames[places[i]]}
            picture, found = render_card(lay, card, pictures, dpi=dpi, corners="round" if corners == ROUND else "square",
                                         edge="bleed" if edge == BLEED else "cut")
            pixels = torch.from_numpy(np.array(picture, dtype=np.float32) / 255.0)
            batch[i], mask[i] = pixels[..., :3], pixels[..., 3]
            made.append(picture)
            warnings.append(found)
            progress.update(1)
        report = "\n".join(report_lines(cards, warnings, places))
        return io.NodeOutput(batch, mask, report, ui={"images": _save_previews(made)})

    @classmethod
    def fingerprint_inputs(cls, starter=DEFAULT_STARTER, layout=None, deck="", art=None, frame=None,
                           dpi=DPI_OF_LAYOUT, corners=SQUARE, edge=CUT, make=MAKE[0], card_number=1):
        # Wired inputs are not known yet when ComfyUI asks (they are None then); it re-runs the node by
        # itself when what is behind the wire changes.
        parts = [starter, layout or "", deck or "", dpi, corners, edge, card_number if make == MAKE[1] else "all"]
        parts += ["" if p is None else f"{tuple(p.shape)}:{float(p.sum())}" for p in (art, frame)]
        parts += _pictures_on_disk(deck or "")
        return hashlib.sha256("\0".join(map(str, parts)).encode("utf-8")).hexdigest()
