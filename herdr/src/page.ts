/**
 * The page's own script, run before the editor's bundle: the boot settings,
 * the message bridge, the terminal's light or dark, and the bar above the
 * document. `docs/HOSTING.md` is the contract it fills.
 */
import { HOST_PROFILES, type HostProfile } from "../../shared/hostProfile";
import type { BarState, Boot, FromPage, ToPage } from "./bridge";

interface TerminalTheme { background: string | [number, number, number] }
interface PageWindow {
    birtaPane: { post(json: string): void };
    pixel?: { theme(): TerminalTheme; onTheme(cb: () => void): void };
    acquireVsCodeApi?: unknown;
}

const page = window as unknown as PageWindow;
const boot = JSON.parse(new URLSearchParams(location.search).get("boot") ?? "{}") as Boot;

(window as unknown as { __i18n: unknown }).__i18n = {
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

function channels(color: TerminalTheme["background"]): number[] {
    if (Array.isArray(color)) { return color; }
    return (color.match(/[0-9a-f]{2}/gi) ?? []).map((pair) => parseInt(pair, 16));
}

/** Follow the terminal: its background says whether the page is light or dark. */
function followTheme(): void {
    const background = page.pixel?.theme().background;
    if (!background) { return; }
    const [r = 255, g = 255, b = 255] = channels(background);
    const light = 0.299 * r + 0.587 * g + 0.114 * b > 128;
    document.body.classList.toggle("vscode-light", light);
    document.body.classList.toggle("vscode-dark", !light);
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
    if (event.data?.type === "paneBar") { showBar((event.data as ToPage).bar); }
});

followTheme();
page.pixel?.onTheme(followTheme);
