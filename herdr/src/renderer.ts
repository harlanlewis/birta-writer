/**
 * The part of `@zenbu-labs/pixel` a pane uses. It is installed beside the mod
 * on first use rather than being a dependency of this repository, so its
 * types are stated here.
 */
import { createRequire } from "module";
import * as path from "path";

export interface RendererKey {
    key: string;
    kind: "press" | "repeat" | "release";
    mods: { shift: boolean; alt: boolean; ctrl: boolean; super: boolean };
}

/** A page of the browser engine, which goes on running when the terminal that showed it is gone. */
export interface RendererPage {
    cdp(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
    close(): void;
}

export interface PageHandlers {
    onMessage(channel: string, data: unknown): void;
    onOpenWindow(): "deny";
}

/** The colours the terminal reports, null where it did not answer. */
export interface TerminalColors { background: readonly number[] | null }

export interface RendererRoot {
    readonly info: { colors: TerminalColors };
    render(element: unknown): void;
    setTitle(text: string): void;
    setClipboard(text: string): void;
    setResume(args: string[] | null): unknown;
    stop(code?: number): void;
}

interface Pixel {
    WebView: unknown;
    createPage(options: PageHandlers & {
        src: string; preload: string; partition: string; persist: boolean; size: { width: number; height: number };
        browserWindowOptions: { webPreferences: { spellcheck: boolean } };
    }): RendererPage;
    createRoot(options: {
        name: string;
        devtools: boolean;
        /** What the terminal application restarts after losing the terminal. */
        launcher: { pid: number; command: string[]; cwd: string };
        onKey(event: RendererKey): boolean | void;
        onFocus(focused: boolean): void;
        onColors(colors: TerminalColors): void;
        onExit(code: number): void;
    }): RendererRoot;
}

export interface Renderer extends Pick<Pixel, "createPage" | "createRoot"> {
    /** Fill `root` with `page`, in place of any page it showed. */
    show(root: RendererRoot, page: RendererPage, src: string, handlers: PageHandlers): void;
}

export function loadRenderer(runtimeDir: string): Renderer {
    // Herdr can answer the renderer's graphics query after the reply that is
    // meant to end the wait, and the renderer then falls back to drawing in
    // characters. Herdr always has the graphics, so it is told rather than asked.
    process.env.PIXEL_SKIP_GRAPHICS_CHECK = "1";
    process.env.PIXEL_RENDERER = "kitty";
    process.env.PIXEL_BROWSER_SANDBOX = "1";
    const load = createRequire(path.join(runtimeDir, "package.json"));
    const { createPage, createRoot, WebView } = load("@zenbu-labs/pixel") as Pixel;
    const { createElement } = load("react") as { createElement(type: unknown, props: Record<string, unknown>): unknown };
    let shown = 0;
    return {
        createPage, createRoot,
        show: (root, page, src, handlers) => root.render(createElement(WebView, {
            // A view keeps the page it was made with, so each page gets its own.
            key: ++shown,
            // The renderer's own menu is a browser's: back, reload, open link.
            onContextMenu: () => undefined,
            devtools: false,
            ...handlers, page, src, autoFocus: true, style: { width: "100%", height: "100%" },
        })),
    };
}
