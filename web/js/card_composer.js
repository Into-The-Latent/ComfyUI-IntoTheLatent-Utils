/*
 * Part of ComfyUI-IntoTheLatent-Utils. GPL-3.0, like the rest of the pack.
 *
 * The ITL Card Composer's part of the page: the support bar as the first thing on the node, and a size that gives
 * the deck text room. The cards themselves are made by a run (nodes/card_nodes.py) and shown by ComfyUI's own
 * picture preview.
 */
import { addMiddleClickPan, addWheelPassthrough, chainCallback } from "./utility.js";
import { supportBar } from "./card_support.js";
const { app } = window.comfyAPI.app;

const NODE_ID = "ITLCardComposer";
const DEFAULT_WIDTH = 380;
const DEFAULT_HEIGHT = 320;         // about eight lines of the deck text
const BAR_HEIGHT = 30;

app.registerExtension({
  name: "ITL.CardComposer",

  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData?.name !== NODE_ID) return;

    chainCallback(nodeType.prototype, "onNodeCreated", function () {
      const node = this;
      const { el } = supportBar(node);
      addWheelPassthrough(el);
      addMiddleClickPan(el);
      const bar = node.addDOMWidget("card_support", "bar", el, {
        serialize: false, getMinHeight: () => BAR_HEIGHT, getMaxHeight: () => BAR_HEIGHT,
      });
      node.widgets.splice(node.widgets.indexOf(bar), 1);
      node.widgets.unshift(bar);

      // Only a new node: a loaded or pasted one keeps its saved size.
      requestAnimationFrame(() => {
        if (!node._itlCardConfigured) node.setSize([DEFAULT_WIDTH, Math.max(node.size[1], DEFAULT_HEIGHT)]);
      });
    });

    chainCallback(nodeType.prototype, "onConfigure", function () {
      this._itlCardConfigured = true;
    });
  },
});
