/** The two files the build derives rather than restates (scripts/build-herdr-mod.mjs). */
import { DOCUMENT_EXTENSIONS } from "../../shared/documentExtensions";
import { editorKeys } from "./keys";

/** mod.json: what Herdr offers the link handler, and the palette entry. */
export const modJson = {
    place: "none",
    title: "Birta Writer",
    overlay: { width: 1, height: 1 },
    link_handlers: [{ kind: "file", pattern: `(?i)\\.(${DOCUMENT_EXTENSIONS.join("|")})$` }],
    palette: [{
        title: "Open in Birta Writer", command: "mod.open", args: { name: "birta-writer" }, words: "markdown edit document file",
    }],
};

export const keysFor = (keybindings: Parameters<typeof editorKeys>[0]): Record<"mac" | "other", ReturnType<typeof editorKeys>> => ({
    mac: editorKeys(keybindings, true),
    other: editorKeys(keybindings, false),
});
