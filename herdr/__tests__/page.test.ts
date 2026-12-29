// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: unknown[] = [];

beforeEach(async () => {
    vi.resetModules();
    sent.length = 0;
    document.body.innerHTML = '<div id="pane-bar" hidden></div>';
    history.replaceState(null, "", `#boot=${encodeURIComponent(JSON.stringify({ isMac: true, theme: { dark: true, background: "rgb(16 16 16)" }, readOnly: true, shortcuts: [], settings: { tocVisibility: "hidden" } }))}`);
    Object.assign(window, {
        birtaPane: { post: (json: string) => sent.push(JSON.parse(json)) },
    });
    await import("../src/page");
});

const post = (data: unknown): void => { window.dispatchEvent(new MessageEvent("message", { data })); };

describe("the page's own script", () => {
    it("boots the editor with what the pane decided", () => {
        const boot = (window as unknown as { __i18n: { readOnly: boolean; host: { capabilities: string[] } } }).__i18n;
        expect(boot.readOnly).toBe(true);
        expect(boot).toMatchObject({ tocVisibility: "hidden" });
        expect(boot.host.capabilities).toEqual(["toc", "contentMeasure"]);
    });

    it("follows the terminal's light and dark", () => {
        expect(document.body.classList.contains("vscode-dark")).toBe(true);
        post({ type: "paneTheme", theme: { dark: false, background: "rgb(250 250 250)" } });
        expect(document.body.className).toBe("vscode-light");
        expect(document.documentElement.style.getPropertyValue("--vscode-editor-background")).toBe("rgb(250 250 250)");
    });

    it("shows the bar as text, and reports the button pressed", () => {
        post({ type: "paneBar", bar: { text: "<b>Changed</b>", actions: [{ id: "keep", label: "Keep My Changes" }] } });
        const bar = document.getElementById("pane-bar")!;
        expect(bar.hidden).toBe(false);
        expect(bar.querySelector("span")!.textContent).toBe("<b>Changed</b>");
        bar.querySelector("button")!.click();
        expect(sent).toEqual([{ type: "paneAction", id: "keep" }]);
        post({ type: "paneBar", bar: null });
        expect(bar.hidden).toBe(true);
    });
});
