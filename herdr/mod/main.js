// The command palette's "Open in Birta Writer": the system's file picker, then
// the document beside the pane that was focused. Nothing of its own to show.
import { View, div } from "gpui-kit";
import { appHome, checking, closeOverlay, exec, focused, notify, pickFiles, props } from "herdr";

export default class OpenDocument extends View {
  init(_props, cx) {
    if (checking()) return;
    const from = focused();
    const overlay = props()?.overlay;
    cx.spawn(async () => {
      try {
        const [file] = (await pickFiles({ prompt: "Open" })) ?? [];
        if (!file) return;
        const args = [`${appHome()}/mods/birta-writer/birta-pane.js`, "--open"];
        if (from?.pane) args.push("--pane", from.pane);
        if (from?.tab) args.push("--tab", from.tab);
        const result = await exec("node", [...args, "--", file]);
        if (result.code !== 0) throw new Error(result.stderr.trim());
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
