import * as fs from "fs";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { editorKeys, type KeyPress, PaneKeys, takenChords } from "../src/keys";

const { contributes } = JSON.parse(fs.readFileSync(path.join(__dirname, "../../package.json"), "utf8")) as {
    contributes: { keybindings: Parameters<typeof editorKeys>[0] };
};
const press = (key: string, ...mods: (keyof KeyPress["mods"])[]): KeyPress => ({
    key, mods: { shift: false, alt: false, ctrl: false, super: false, ...Object.fromEntries(mods.map((m) => [m, true])) },
});
const HERDR = {
    global: { "cmd-b": "layout.toggle:sidebar", "cmd-d": "pane.split:right", "cmd-=": "app.zoom_in", "cmd--": "app.zoom_out", "cmd-e": "x.y" },
    terminal: { "cmd-f": "terminal.search", "cmd-left": "send:\u0001", "cmd-e": "terminal" },
};
const mac = new PaneKeys(editorKeys(contributes.keybindings, true), takenChords(HERDR), true);

describe("PaneKeys", () => {
    it("runs the chords package.json gives the editor's commands", () => {
        expect(mac.answer(press("k", "super"))).toEqual({ kind: "command", command: "insertLink" });
        expect(mac.answer(press("j", "ctrl"))).toEqual({ kind: "command", command: "joinLines" });
        expect(mac.answer(press("7", "shift", "super"))).toEqual({ kind: "command", command: "toggleOrderedList" });
    });

    it("lets Ctrl stand in for a Cmd chord Herdr keeps, and for no other", () => {
        expect(mac.answer(press("f", "ctrl"))).toEqual({ kind: "command", command: "openFind" });
        expect(mac.answer(press("d", "ctrl"))).toEqual({ kind: "command", command: "findSelection" });
        // The page binds bold itself, so it gets the key.
        expect(mac.answer(press("b", "ctrl"))).toEqual({ kind: "asCmd" });
        for (const free of ["k", "a", "i", "e", "left"]) {
            expect(mac.answer(press(free, "ctrl")), free).toEqual({ kind: "page" });
        }
    });

    it("leaves plain typing to the page", () => {
        expect(mac.answer(press("b"))).toEqual({ kind: "page" });
        expect(mac.answer(press("B", "shift"))).toEqual({ kind: "page" });
    });

    it("prints the chord that works", () => {
        const printed = Object.fromEntries(mac.shortcuts().map((s) => [s.command, s.keys]));
        expect(printed).toMatchObject({ toggleBold: "Ctrl-b", toggleItalic: "Mod-i", toggleInlineCode: "Mod-e", openFind: "Ctrl-f", insertLink: "Mod-k" });
    });

    it("binds the Ctrl chords where there is no Cmd key", () => {
        const other = new PaneKeys(editorKeys(contributes.keybindings, false), takenChords({ global: { "ctrl-shift-t": "tab.new" } }), false);
        expect(other.answer(press("f", "ctrl"))).toEqual({ kind: "command", command: "openFind" });
        expect(other.answer(press("b", "ctrl"))).toEqual({ kind: "page" });
        expect(other.shortcuts().find((s) => s.command === "toggleBold")?.keys).toBe("Ctrl-b");
    });

    it("reads a missing or odd keys.json as nothing taken", () => {
        for (const odd of [null, {}, { global: null }]) { expect(takenChords(odd).size).toBe(0); }
        expect(takenChords(HERDR)).toContain("cmd+-");
    });
});
