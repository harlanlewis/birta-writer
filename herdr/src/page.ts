/**
 * The page's own script, run before the editor's bundle: the boot settings,
 * the message bridge, the terminal's light or dark, and the bar under the
 * document. `docs/HOSTING.md` is the contract it fills.
 */
import { HOST_PROFILES, type HostProfile } from "../../shared/hostProfile";
import type { BarState, Boot, FromPage, PaneTheme, ToPage } from "./bridge";

interface PageWindow {
    birtaPane: { post(json: string): void };
    acquireVsCodeApi?: unknown;
}

const page = window as unknown as PageWindow;
const boot = JSON.parse(new URLSearchParams(location.hash.slice(1)).get("boot") ?? "{}") as Boot;

(window as unknown as { __i18n: unknown }).__i18n = {
    ...boot.settings,
    translations: {},
    isMac: boot.isMac,
    readOnly: boot.readOnly,
    host: { capabilities: HOST_PROFILES.herdr, arrangements: [], shortcuts: boot.shortcuts } satisfies HostProfile,
};

let state: unknown;
page.acquireVsCodeApi = () => ({
    postMessage: (message: unknown) => page.birtaPane.post(JSON.stringify(message)),
    getState: () => state,
    setState: (next: unknown) => { state = next; },
});

/** Follow the terminal, whose background the pane reads. */
function setTheme({ dark, background }: PaneTheme): void {
    document.body.classList.toggle("vscode-light", !dark);
    document.body.classList.toggle("vscode-dark", dark);
    // Redeclared over the palette's, so the document has no edge against the pane around it.
    const root = document.documentElement.style;
    if (background) { root.setProperty("--vscode-editor-background", background); } else { root.removeProperty("--vscode-editor-background"); }
}

function showBar(bar: BarState | null): void {
    const element = document.getElementById("pane-bar")!;
    element.hidden = bar === null;
    element.replaceChildren();
    if (!bar) { return; }
    const text = document.createElement("span");
    text.textContent = bar.text;
    element.append(text);
    for (const action of bar.actions) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = action.label;
        button.addEventListener("click", () => {
            page.birtaPane.post(JSON.stringify({ type: "paneAction", id: action.id } satisfies FromPage));
        });
        element.append(button);
    }
}

window.addEventListener("message", (event: MessageEvent<ToPage | { type: string }>) => {
    const message = event.data as ToPage;
    if (message?.type === "paneBar") { showBar(message.bar); }
    if (message?.type === "paneTheme") { setTheme(message.theme); }
});

setTheme(boot.theme);
