// Opens a document the way the link handler and the palette entry both do.
import { appHome, exec, notify } from "herdr";

let node = "node";

// Herdr started from the Dock or a launcher has a bare PATH, so a node put
// there by a shell's startup file (nvm, fnm, mise) isn't on it. The login
// shell is asked where node is, as a terminal would find it.
async function runNode(args) {
  try {
    return await exec(node, args);
  } catch (missing) {
    const { stdout } = await exec("/bin/sh", ["-c", 'exec "${SHELL:-/bin/sh}" -ilc "command -v node"']);
    // A startup file can print too. The answer is the last line.
    const found = stdout.trim().split("\n").pop().trim();
    if (!found.startsWith("/")) throw new Error(`Node 22 or later is needed, and your shell has no node. (${missing?.message ?? missing})`);
    node = found;
    return exec(node, args);
  }
}

export async function openDocument(file, from, line) {
  const args = [`${appHome()}/mods/birta-writer/birta-pane.js`, "--open"];
  if (from?.pane) args.push("--pane", from.pane);
  if (from?.tab) args.push("--tab", from.tab);
  if (line) args.push("--line", String(line));
  try {
    const result = await runNode([...args, "--", file]);
    if (result.code !== 0) throw new Error(result.stderr.trim());
  } catch (err) {
    notify({ title: "Could not open in Birta Writer", body: String(err?.message ?? err), level: "error" });
  }
}
