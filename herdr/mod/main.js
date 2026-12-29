// The command palette's "Open in Birta Writer": the system's file picker, then
// the document beside the pane that was focused. Nothing of its own to show.
import { View, div } from "gpui-kit";
import { checking, closeOverlay, focused, notify, pickFiles, props } from "herdr";
import { openDocument } from "./open.js";

export default class OpenDocument extends View {
  init(_props, cx) {
    if (checking()) return;
    const from = focused();
    const overlay = props()?.overlay;
    cx.spawn(async () => {
      try {
        const [file] = (await pickFiles({ prompt: "Open" })) ?? [];
        if (file) await openDocument(file, from);
      } catch (err) {
        notify({ title: "Could not open in Birta Writer", body: String(err?.message ?? err), level: "error" });
      } finally {
        if (overlay) closeOverlay(overlay);
      }
    });
  }

  render() {
    return div();
  }
}
