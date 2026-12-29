/**
 * shortcutsHelp component tests: lazy one-time DOM build, section content,
 * platform-correct kbd rendering, escape-layer hygiene on every close path,
 * the Edit Keyboard Shortcuts messaging call, focus handoff, the lazy chunk
 * and injected stylesheet (the module must stay off the eager graph), and the
 * canary tying every printed chord to a live keymap binding.
 *
 * The module keeps singleton state (panel element, visibility, layer
 * handle) and i18n caches `isMac` at module load, so every test imports a
 * FRESH module graph via vi.resetModules() + dynamic import, with
 * window.__i18n set first.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { FIXED_COMMAND_CHORDS } from "../../shared/fixedChords";
import { mockVscodeApi } from "./setup";
import type { HostShortcut } from "../../shared/hostProfile";

type ShortcutsHelpModule = typeof import("../components/shortcutsHelp");
type EscapeLayersModule = typeof import("../ui/escapeLayers");

interface Harness {
    openShortcutsHelp: ShortcutsHelpModule["openShortcutsHelp"];
    closeTopmostLayer: EscapeLayersModule["closeTopmostLayer"];
    editorDom: HTMLElement;
}

/**
 * Fresh module graph + a focusable fake .ProseMirror host. `isMac: undefined`
 * ships an `__i18n` with no platform hint at all.
 */
async function loadHarness(
    isMac: boolean | undefined,
    shortcuts?: readonly HostShortcut[],
): Promise<Harness> {
    vi.resetModules();
    document.body.innerHTML = "";
    document.getElementById(STYLE_ID)?.remove();
    (window as unknown as {
        __i18n: {
            translations: Record<string, string>;
            isMac?: boolean;
            host?: { capabilities: never[]; arrangements: never[]; shortcuts: readonly HostShortcut[] };
        };
    }).__i18n = {
        translations: {},
        ...(isMac === undefined ? {} : { isMac }),
        ...(shortcuts === undefined
            ? {}
            : { host: { capabilities: [], arrangements: [], shortcuts } }),
    };
    const editorDom = document.createElement("div");
    editorDom.className = "ProseMirror";
    editorDom.tabIndex = -1; // focusable in jsdom
    document.body.appendChild(editorDom);
    const { openShortcutsHelp } = await import("../components/shortcutsHelp");
    const { closeTopmostLayer } = await import("../ui/escapeLayers");
    return { openShortcutsHelp, closeTopmostLayer, editorDom };
}

/** The injected stylesheet's id (components/shortcutsHelp/styles.ts). */
const STYLE_ID = "shortcuts-help-styles";
const styleTags = () => document.querySelectorAll(`style#${STYLE_ID}`);

const panels = () => document.querySelectorAll<HTMLElement>(".shortcuts-help");
const panel = () => document.querySelector<HTMLElement>(".shortcuts-help");
const isOpen = () => panel()?.classList.contains("shortcuts-help--visible") ?? false;

function pressEscape(target: HTMLElement): void {
    target.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
}

/** createButton acts on mousedown (real mouse) — mirror that in tests. */
function clickButton(btn: HTMLElement): void {
    btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
}

describe("shortcutsHelp — lazy build and toggling", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("importing the module should build no DOM until the first open", async () => {
        const h = await loadHarness(true);
        expect(panels().length).toBe(0);
        h.openShortcutsHelp();
        expect(panels().length).toBe(1);
        expect(isOpen()).toBe(true);
    });

    it("reopening after a close should reuse the panel, not duplicate it", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        h.openShortcutsHelp(); // toggle closed
        expect(isOpen()).toBe(false);
        h.openShortcutsHelp(); // reopen
        expect(panels().length).toBe(1);
        expect(isOpen()).toBe(true);
    });

    it("invoking the command while open should close (toggle) without a dead layer", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        h.openShortcutsHelp();
        expect(isOpen()).toBe(false);
        // No stale escape-layer entry left behind
        expect(h.closeTopmostLayer()).toBe(false);
    });
});

/**
 * The host's own keys, printed under the menu each one comes from.
 *
 * Every other test in this file loads a harness with no `host` key at all, so
 * `hostShortcuts()` answers `[]` and the whole of this loop was dead in jsdom:
 * the section-change detection, the fallback heading, and whether a declared
 * key prints at all. The one thing exercising it was `e2e/macHost`, which is
 * advisory, paths filtered, and cannot block a pull request.
 *
 * The contract these hold, as the panel states it: one heading per section, in
 * the order the host declares them, every declared key under its own, and a
 * key that names no section still printed rather than dropped.
 */
describe("shortcutsHelp — the host's own keys", () => {
    /** The heading a row sits under, by walking back up the panel. */
    function rowsBySection(): Record<string, string[]> {
        const out: Record<string, string[]> = {};
        let current = "";
        for (const el of panel()!.querySelectorAll<HTMLElement>(
            ".shortcuts-help__section-title, .shortcuts-help__row")) {
            if (el.classList.contains("shortcuts-help__section-title")) {
                current = el.textContent ?? "";
                out[current] ??= [];
                continue;
            }
            const chip = el.querySelector("kbd");
            if (chip) { (out[current] ??= []).push(chip.textContent ?? ""); }
        }
        return out;
    }

    const DECLARED: readonly HostShortcut[] = [
        { keys: "Mod-,", label: "Settings…", section: "Application" },
        { keys: "Mod-n", label: "New Note", section: "File" },
        { keys: "Mod-s", label: "Save", section: "File" },
        { keys: "Mod-Alt-[", label: "Fold", command: "fold", section: "View" },
        // No section: a host with a handful of keys has nothing to group by,
        // and the panel must still print it rather than drop it.
        { keys: "Mod-j", label: "Ungrouped" },
    ];

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("every declared key should print under the section it declares", async () => {
        const h = await loadHarness(true, DECLARED);
        h.openShortcutsHelp();
        const bySection = rowsBySection();

        // The instrument first: a panel that rendered no host rows at all would
        // satisfy a per-section loop over nothing.
        const printed = Object.values(bySection).flat();
        expect(printed.length, "the panel printed no rows").toBeGreaterThan(DECLARED.length);

        expect(bySection["Application"]).toEqual(["⌘,"]);
        expect(bySection["File"]).toEqual(["⌘N", "⌘S"]);
        expect(bySection["View"]).toEqual(["⌥⌘["]);
        // The fallback heading, which is what stops a host that declares less
        // from being a host whose keys disappear.
        expect(bySection["This app"]).toEqual(["⌘J"]);
    });

    it("a section should be opened once, after the editor's own", async () => {
        const h = await loadHarness(true, DECLARED);
        h.openShortcutsHelp();
        const headings = [...panel()!.querySelectorAll(".shortcuts-help__section-title")]
            .map((s) => s.textContent);
        // The editor's fixed grammar comes first and is unchanged by a host
        // declaring anything: these are appended, not interleaved.
        expect(headings.slice(0, 3)).toEqual(["Selection", "Blocks", "Formatting & history"]);
        expect(headings.slice(3)).toEqual(["Application", "File", "View", "This app"]);
        // And each exactly once. A heading drawn twice is what a section-change
        // check produces when the same section arrives in two runs, and it
        // reads as a rendering glitch rather than as a wrong panel.
        expect(new Set(headings).size).toBe(headings.length);
    });

    it("a formatting key the host files under its own menu should print there, and one it does not should not repeat", async () => {
        const h = await loadHarness(true, [
            { keys: "Mod-b", label: "Bold", command: "toggleBold", section: "Format" },
            { keys: "Ctrl-e", label: "Inline Code", command: "toggleInlineCode" },
        ]);
        h.openShortcutsHelp();
        const bySection = rowsBySection();
        expect(bySection["Format"]).toEqual(["⌘B"]);
        expect(bySection["This app"]).toBeUndefined();
        expect(bySection["Formatting & history"]).toContain("⌃E");
    });

    it("a host that declares nothing should add no section at all", async () => {
        // The discriminating half: without it every assertion above could be
        // describing a panel that always prints those headings.
        const h = await loadHarness(true, []);
        h.openShortcutsHelp();
        const headings = [...panel()!.querySelectorAll(".shortcuts-help__section-title")]
            .map((s) => s.textContent);
        expect(headings).toEqual(["Selection", "Blocks", "Formatting & history"]);
    });

    it("a declared chord should render through the shared helper, not as its notation", async () => {
        const h = await loadHarness(false, DECLARED);
        h.openShortcutsHelp();
        const printed = Object.values(rowsBySection()).flat();
        // Windows spelling, so this is asking whether the label went through
        // `kbd()` at all rather than whether one glyph came out.
        expect(printed).toContain("Ctrl+N");
        expect(printed.some((k) => /Mod-/.test(k)), "raw notation reached the panel").toBe(false);
    });
});

describe("shortcutsHelp — content", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("open should render the fixed-grammar sections and NO rebindable inventory", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        const text = panel()!.textContent!;
        const sections = [...panel()!.querySelectorAll(".shortcuts-help__section-title")].map(
            (s) => s.textContent,
        );
        expect(sections).toEqual([
            "Selection",
            "Blocks",
            "Formatting & history",
        ]);
        // Section titles compose the shared chrome heading grade.
        for (const el of panel()!.querySelectorAll(".shortcuts-help__section-title")) {
            expect(el.classList.contains("ui-heading")).toBe(true);
        }
        // Fixed grammar highlights
        expect(text).toContain("Select more: block text → block → document");
        expect(text).toContain("A heading moves alone");
        expect(text).toContain("Duplicate copies the block alone");
        expect(text).toContain("Inside a code block or table: exits it instead.");
        expect(text).toContain("Esc first closes the open menu, popup, or find bar.");
        expect(text).toContain("Collapse / expand the selected foldable block");
        // The panel is an inventory of what the shortcuts ARE — the old
        // names-only "customizable commands" listing (keys unknowable from
        // here) is deliberately gone; the footer routes to VS Code's
        // accurate Keyboard Shortcuts UI instead.
        expect(text).not.toContain("Customizable commands");
        expect(panel()!.querySelectorAll(".shortcuts-help__group").length).toBe(0);
        expect(panel()!.querySelector(".shortcuts-help__footer .shortcuts-help__customize")).not.toBeNull();
    });


    it("every row should use the two-column key/description grid structure", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        const rows = [...panel()!.querySelectorAll(".shortcuts-help__row")];
        expect(rows.length).toBeGreaterThanOrEqual(12);
        for (const row of rows) {
            // Exactly one description cell then one key cell — the shared
            // grid template (1fr | --shortcuts-keycol) keeps every
            // description's left edge at the same x and the chips
            // right-aligned at the trailing edge.
            expect(row.children.length).toBe(2);
            const [descCell, keysCell] = row.children;
            expect(descCell.className).toBe("shortcuts-help__desc");
            expect(keysCell.className).toBe("shortcuts-help__keys");
            // The key cell holds only pair sub-spans (one per gesture
            // alternative), and every chip lives inside a pair — that
            // atomicity is what keeps wraps between alternatives only.
            expect(keysCell.children.length).toBeGreaterThanOrEqual(1);
            for (const pair of keysCell.children) {
                expect(pair.className).toBe("shortcuts-help__pair");
                expect(pair.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(1);
                for (const chip of pair.children) {
                    expect(chip.tagName).toBe("KBD");
                }
            }
            // Chips live only in the key cell; the description cell holds
            // the label and (optionally) the quieter note line beneath it.
            expect(keysCell.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(1);
            expect(descCell.querySelector("kbd")).toBeNull();
            expect(descCell.querySelector(".shortcuts-help__label")).not.toBeNull();
        }
        // The move row lists the single Alt+arrow gesture as one intact pair
        // (Mod-Shift-Arrow is the platform's native selection chord, not listed).
        const moveRow = rows.find((r) => r.textContent!.includes("Move block up / down"))!;
        const movePairs = [...moveRow.querySelectorAll(".shortcuts-help__pair")];
        expect(movePairs.map((p) => p.querySelectorAll("kbd").length)).toEqual([2]);
        // Notes render inside the description cell, never as loose
        // full-width lines under the key column.
        const rowNotes = panel()!.querySelectorAll(".shortcuts-help__row .shortcuts-help__note");
        expect(rowNotes.length).toBeGreaterThanOrEqual(4);
        for (const note of rowNotes) {
            expect(note.parentElement!.className).toBe("shortcuts-help__desc");
        }
        // The platform column-width modifier is applied (mac harness).
        expect(panel()!.classList.contains("shortcuts-help--mac")).toBe(true);
    });

    it("macOS should render symbol chords (⌘B, ⌃⇧⌘→, ⌥⇧↓)", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        const chips = [...panel()!.querySelectorAll("kbd")].map((k) => k.textContent);
        expect(chips).toContain("⌘B");
        expect(chips).toContain("⌃⇧⌘→");
        expect(chips).toContain("⌥⇧↓");
        expect(chips).toContain("⌘Enter");
        expect(chips).toContain("⇧Tab");
        expect(chips).toContain("Esc");
    });

    it("Windows/Linux should render Ctrl+ chords and the Alt+Shift smart-select pair", async () => {
        const h = await loadHarness(false);
        h.openShortcutsHelp();
        const chips = [...panel()!.querySelectorAll("kbd")].map((k) => k.textContent);
        expect(chips).toContain("Ctrl+B");
        expect(chips).toContain("Alt+Shift+→");
        expect(chips).toContain("Alt+↑");
        // Ctrl+Shift+↑ is the platform's native selection chord, no longer
        // a listed block-move alternative.
        expect(chips).not.toContain("Ctrl+Shift+↑");
        expect(chips).toContain("Ctrl+Enter");
        expect(chips).toContain("Shift+Tab");
        // No mac-only chord leaks onto the other platform
        expect(chips.some((c) => c!.includes("⌘"))).toBe(false);
        // And the mac column-width modifier must be absent — win/linux use
        // the wider word-chain key column.
        expect(panel()!.classList.contains("shortcuts-help--mac")).toBe(false);
    });
});

describe("shortcutsHelp — escape layering and close paths", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("open should register exactly one escape layer that closes the panel", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        expect(h.closeTopmostLayer()).toBe(true); // pops + closes the overlay
        expect(isOpen()).toBe(false);
        expect(h.closeTopmostLayer()).toBe(false); // nothing left on the stack
    });

    it("Escape inside the panel should close and unregister the layer", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        pressEscape(panel()!);
        expect(isOpen()).toBe(false);
        expect(h.closeTopmostLayer()).toBe(false);
    });

    it("the close button should close and unregister the layer", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        clickButton(panel()!.querySelector<HTMLElement>(".shortcuts-help__close")!);
        expect(isOpen()).toBe(false);
        expect(h.closeTopmostLayer()).toBe(false);
    });

    it("an outside mousedown should close and unregister the layer", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        h.editorDom.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        expect(isOpen()).toBe(false);
        expect(h.closeTopmostLayer()).toBe(false);
    });

    it("a mousedown inside the panel should NOT close it", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        panel()!.querySelector<HTMLElement>(".shortcuts-help__title")!.dispatchEvent(
            new MouseEvent("mousedown", { bubbles: true }),
        );
        expect(isOpen()).toBe(true);
    });

    it("reopen after each close path should register a fresh layer, never two", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        pressEscape(panel()!);
        h.openShortcutsHelp();
        expect(h.closeTopmostLayer()).toBe(true);
        expect(h.closeTopmostLayer()).toBe(false); // exactly one entry existed
    });
});

describe("shortcutsHelp — focus and the customize action", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("open should move focus into the panel; close should return it to the editor", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        expect(document.activeElement).toBe(panel());
        pressEscape(panel()!);
        expect(document.activeElement).toBe(h.editorDom);
    });

    it("the Edit Keyboard Shortcuts button should post openKeybindings and close", async () => {
        const h = await loadHarness(true);
        h.openShortcutsHelp();
        clickButton(panel()!.querySelector<HTMLElement>(".shortcuts-help__customize")!);
        expect(mockVscodeApi.postMessage).toHaveBeenCalledWith({ type: "openKeybindings" });
        expect(isOpen()).toBe(false);
        expect(h.closeTopmostLayer()).toBe(false);
    });
});

describe("shortcutsHelp — lazy chunk and injected styles", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("importing the module should inject no stylesheet; the first open should inject exactly one, and reopening never a second", async () => {
        const h = await loadHarness(true);
        expect(styleTags().length).toBe(0);
        h.openShortcutsHelp();
        expect(styleTags().length).toBe(1);
        expect(styleTags()[0]!.textContent).toContain(".shortcuts-help");
        h.openShortcutsHelp(); // toggle closed
        h.openShortcutsHelp(); // reopen
        expect(styleTags().length).toBe(1);
    });

    it("the overlay and its styles should stay off the webview entry's eager import graph, reached only through the loader", async () => {
        const { eagerModulesOf } = await import("./helpers/eagerGraph");
        const eager = new Set(eagerModulesOf());
        // The walk reached the neighbourhood: the seam is eager, the overlay is not.
        expect(eager.has("components/shortcutsHelp/loader.ts")).toBe(true);
        expect(eager.has("components/shortcutsHelp/index.ts")).toBe(false);
        expect(eager.has("components/shortcutsHelp/styles.ts")).toBe(false);
    });

    it("the loader should toggle the same singleton overlay the direct entry does", async () => {
        await loadHarness(true);
        const { openShortcutsHelpLazy } = await import("../components/shortcutsHelp/loader");
        await openShortcutsHelpLazy();
        expect(isOpen()).toBe(true);
        expect(panels().length).toBe(1);
        await openShortcutsHelpLazy(); // the toggle closes it
        expect(isOpen()).toBe(false);
        expect(panels().length).toBe(1);
    });
});

describe("shortcutsHelp — every printed chord is a live keymap binding", () => {
    it("each chord the cheatsheet prints should be bound by some typing-level keymap file", async () => {
        // The chord-literal scan (noHardcodedKeybindings.test.ts) pins WHICH
        // literals this file may contain; it cannot say whether each one is
        // still bound anywhere. A binding removed from its plugin with the
        // row left in place would print a key that no longer does anything,
        // and this is the only place the two tables are compared.
        const { KEYMAP_CHORDS, LABEL_CHORDS } = await import("../../shared/__tests__/keymapChords");
        const printed = [...LABEL_CHORDS["webview/components/shortcutsHelp/index.ts"]!, ...Object.values(FIXED_COMMAND_CHORDS)];
        const bound = new Set(Object.values(KEYMAP_CHORDS).flatMap((chords) => Object.keys(chords)));
        expect(printed.length).toBeGreaterThan(0);
        const orphans = printed.filter((chord) => !bound.has(chord));
        expect(orphans, "printed chords with no keymap binding").toEqual([]);
    });

    it("the rendered panel should print exactly the chords the fixture records for it (no row added or dropped without the table following)", async () => {
        // The set of chords rendered on BOTH platforms, mapped back to their
        // ProseMirror spelling, must equal the fixture's list: a row added
        // here without listing its chord, or a chord listed here with its
        // row gone, fails. The formatting rows name a command rather than a
        // chord, so theirs come from the table that command's chord is in.
        const { LABEL_CHORDS } = await import("../../shared/__tests__/keymapChords");
        const printed = [...LABEL_CHORDS["webview/components/shortcutsHelp/index.ts"]!, ...Object.values(FIXED_COMMAND_CHORDS)]
            .map(sameChord).sort();
        const rendered = new Set<string>();
        for (const isMac of [true, false]) {
            const h = await loadHarness(isMac);
            h.openShortcutsHelp();
            for (const k of panel()!.querySelectorAll("kbd")) {
                const chord = chordOf(k.textContent!, isMac);
                if (chord) rendered.add(sameChord(chord));
            }
        }
        expect([...rendered].sort()).toEqual(printed);
    });
});

/**
 * A chord's identity, independent of the order its modifiers were written in.
 *
 * Both sides of the comparison above need this because they spell the same
 * chord differently on purpose: the fixture records the keymap's own spelling
 * (`Mod-Alt-[`), while `chordOf` reads the modifiers back off the RENDERED
 * panel, which prints them in the platform's order (`⌥⌘[`, so `Alt-Mod-[`).
 * Keymap notation carries no ordering semantics, so those are one chord and the
 * test's subject is which chords appear, never how they were declared.
 */
function sameChord(chord: string): string {
    const parts = chord.split(/-(?!$)/);
    const key = parts[parts.length - 1] ?? "";
    return [...parts.slice(0, -1).sort(), key].join("-");
}

/**
 * Invert the panel's display form back to the ProseMirror chord spelling
 * (the KEY_DISPLAY glyph pass plus kbd()'s own rendering); null for the
 * plain-key rows (Esc, Tab, arrows) that are not chords.
 */
function chordOf(display: string, isMac: boolean): string | null {
    const glyphs: [string, string][] = [["↑", "ArrowUp"], ["↓", "ArrowDown"], ["←", "ArrowLeft"], ["→", "ArrowRight"]];
    let parts: string[];
    if (isMac) {
        // Symbol runs: ⌃ ⇧ ⌘ ⌥ prefixes, then the key.
        const mods: [string, string][] = [["⌃", "Ctrl"], ["⇧", "Shift"], ["⌘", "Mod"], ["⌥", "Alt"]];
        parts = [];
        let rest = display;
        for (;;) {
            const m = mods.find(([g]) => rest.startsWith(g));
            if (!m) break;
            parts.push(m[1]);
            rest = rest.slice(m[0].length);
        }
        if (parts.length === 0) return null;
        // The macOS smart-select chord spells Ctrl…Cmd, not Ctrl…Mod.
        if (parts[0] === "Ctrl") parts = parts.map((p) => (p === "Mod" ? "Cmd" : p));
        parts.push(rest);
    } else {
        parts = display.split("+");
        if (parts.length < 2) return null;
        parts = parts.map((p) => (p === "Ctrl" ? "Mod" : p));
    }
    const key = parts.pop()!;
    const named = glyphs.find(([g]) => g === key)?.[1] ?? (key.length === 1 ? key.toLowerCase() : key);
    return [...parts, named].join("-");
}

describe("shortcutsHelp — one platform source", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("with no platform hint in __i18n, the panel should follow kbd()'s dialect rather than navigator.platform", async () => {
        // Arrange: a Mac-looking navigator, but an __i18n that carries no
        // isMac, which is the case kbd() renders as Windows/Linux.
        const platform = Object.getOwnPropertyDescriptor(Navigator.prototype, "platform");
        Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
        try {
            const h = await loadHarness(undefined);
            h.openShortcutsHelp();

            // Assert: no macOS column, no macOS chord anywhere; the printed
            // smart-select row is the Alt+Shift one kbd() can spell.
            expect(panel()!.classList.contains("shortcuts-help--mac")).toBe(false);
            const chips = [...panel()!.querySelectorAll("kbd")].map((k) => k.textContent!);
            expect(chips.some((c) => c.includes("⌘") || c.includes("⌃"))).toBe(false);
            expect(chips).toContain("Alt+Shift+→");
        } finally {
            if (platform) {
                Object.defineProperty(navigator, "platform", platform);
            } else {
                delete (navigator as unknown as Record<string, unknown>)["platform"];
            }
        }
    });
});

describe("shortcutsHelp — where focus lands after an outside click", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("an outside mousedown into a text-entry surface should NOT pull focus back to the editor", async () => {
        const h = await loadHarness(true);
        const input = document.createElement("input");
        document.body.appendChild(input);
        h.openShortcutsHelp();
        expect(document.activeElement).toBe(panel());

        // Act: the browser's default action will focus the input; the
        // overlay must not route focus through the editor first.
        input.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

        expect(isOpen()).toBe(false);
        expect(document.activeElement).not.toBe(h.editorDom);
    });

    it("an outside mousedown on a chrome button should still hand focus to the editor", async () => {
        // Chrome buttons preventDefault their mousedown to keep the editor
        // focused (ui/dom.ts), so the editor is where focus has to go.
        const h = await loadHarness(true);
        const btn = document.createElement("button");
        btn.className = "ui-btn";
        document.body.appendChild(btn);
        h.openShortcutsHelp();

        btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

        expect(isOpen()).toBe(false);
        expect(document.activeElement).toBe(h.editorDom);
    });
});
