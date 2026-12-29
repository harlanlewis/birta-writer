// A Cmd-click (Ctrl-click off macOS) on a document's path in a terminal.
import { notify } from "herdr";
import { openDocument } from "./open.js";

export async function handleLink({ link, source }) {
  if (source.machine) {
    notify({ title: "Birta Writer opens files on this computer only", body: link.raw, level: "info" });
    return "handled";
  }
  if (!link.path) return "pass";
  await openDocument(link.path, source, link.line);
  return "handled";
}
