import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ToExtensionMessage } from "../../shared/messages";
import { bootSettings, changeSettings, loadSettings, saveSettings, settingsMessages } from "../src/settings";

let file: string;
beforeEach(() => { file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bf-")), "settings.json"); });
afterEach(() => fs.rmSync(path.dirname(file), { recursive: true, force: true }));

/** What a page opened after `message` is told, at boot and by message. */
function toldAfter(message: ToExtensionMessage): string {
    const changed = changeSettings(loadSettings(file), message);
    expect(changed, `${message.type} is dropped`).not.toBeNull();
    saveSettings(file, changed!);
    const next = loadSettings(file);
    return JSON.stringify([bootSettings(next), settingsMessages(next)]);
}

describe("the editor's menus", () => {
    it.each<[ToExtensionMessage, string]>([
        [{ type: "setFontPreset", preset: "serif" }, '"preset":"serif"'],
        [{ type: "setFontSize", size: 120 }, '"size":120'],
        [{ type: "setContentWidth", mode: "full" }, '"mode":"full"'],
        [{ type: "setToolbarVisible", visible: false }, '"visible":false'],
        [{ type: "setToolbarLayout", item: { id: "table", placement: "hidden" }, order: ["link", "bold"] }, '"placements":{"table":"hidden"},"order":["link","bold"]'],
        [{ type: "tocVisibility", visibility: "hidden" }, '"tocVisibility":"hidden"'],
        [{ type: "tocWidth", width: 321 }, '"width":321'],
        [{ type: "setTocPosition", position: "right" }, '"position":"right"'],
        [{ type: "setCalcAutoInsert", enabled: true }, '"calcAutoInsert":true'],
        [{ type: "setChecklistSink", enabled: true }, '"checklistSinkChecked":true'],
        [{ type: "setNoteHighlight", enabled: false }, '"highlightMarkers":false'],
        [{ type: "reviewGroupByType", grouped: false }, '"groupByType":false'],
        [{ type: "setProofreadOption", key: "passive", value: false }, '"proofreadOptions":{"passive":false}'],
        [{ type: "styleAddException", phrase: "in order to" }, '"styleExceptions":["in order to"]'],
    ])("$0.type is remembered by the next document", (message, told) => {
        const before = JSON.stringify([bootSettings(loadSettings(file)), settingsMessages(loadSettings(file))]);
        expect(before).not.toContain(told);
        expect(toldAfter(message)).toContain(told);
    });

    it("opens on the defaults when the file is damaged", () => {
        for (const text of ["not json", "null", '{"toolbar":5,"tocWidth":"x","styleExceptions":1,"fontPreset":"comic"}']) {
            fs.writeFileSync(file, text);
            expect(loadSettings(file)).toMatchObject({ fontPreset: "sans", toolbar: { placements: {}, order: [], visible: true }, styleExceptions: [] });
        }
    });
});
