// A Cmd-click (Ctrl-click off macOS) on a document's path in a terminal.
import { appHome, exec, notify } from "herdr";

export async function handleLink({ link, source }) {
  if (source.machine) {
    notify({ title: "Birta Writer opens files on this computer only", body: link.raw, level: "info" });
    return "handled";
  }
  if (!link.path) return "pass";
  const args = [`${appHome()}/mods/birta-writer/birta-pane.js`, "--open"];
  if (source.pane) args.push("--pane", source.pane);
  if (source.tab) args.push("--tab", source.tab);
  if (link.line) args.push("--line", String(link.line));
  try {
    const result = await exec("node", [...args, "--", link.path]);
    if (result.code !== 0) throw new Error(result.stderr.trim());
  } catch (err) {
    // Node missing lands here too: exec rejects when the program can't start.
    notify({ title: "Could not open in Birta Writer", body: String(err?.message ?? err), level: "error" });
  }
  return "handled";
}
