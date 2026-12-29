import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { documentFile, readDocument, writeDocument } from "../src/documentFile";

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "birta-herdr-")); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });
const at = (name: string) => path.join(dir, name);

describe("documentFile", () => {
    it("replaces the text and keeps the mode, leaving nothing beside it", () => {
        fs.writeFileSync(at("a.md"), "a\n");
        fs.chmodSync(at("a.md"), 0o640);
        writeDocument(at("a.md"), "é 漢字 🙂\n");
        expect(fs.readFileSync(at("a.md"), "utf8")).toBe("é 漢字 🙂\n");
        expect(fs.statSync(at("a.md")).mode & 0o777).toBe(0o640);
        expect(fs.readdirSync(dir)).toEqual(["a.md"]);
    });

    it("writes through a symlink", () => {
        fs.writeFileSync(at("real.md"), "a\n");
        fs.symlinkSync(at("real.md"), at("link.md"));
        writeDocument(at("link.md"), "b\n");
        expect(fs.lstatSync(at("link.md")).isSymbolicLink()).toBe(true);
        expect(fs.readFileSync(at("real.md"), "utf8")).toBe("b\n");
    });

    it("leaves a file alone when the bytes are the same", () => {
        fs.writeFileSync(at("a.md"), "a\n");
        const before = fs.statSync(at("a.md"));
        writeDocument(at("a.md"), "a\n");
        expect(fs.statSync(at("a.md")).ino).toBe(before.ino);
    });

    it("keeps a byte order mark without showing it", () => {
        fs.writeFileSync(at("a.md"), "\uFEFFa\n");
        expect(readDocument(at("a.md"))).toEqual({ kind: "text", text: "a\n" });
        writeDocument(at("a.md"), "b\n");
        expect(fs.readFileSync(at("a.md"), "utf8")).toBe("\uFEFFb\n");
    });

    it("never creates a file that is gone", () => {
        expect(readDocument(at("gone.md"))).toEqual({ kind: "missing" });
        expect(() => writeDocument(at("gone.md"), "a\n")).toThrow();
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it("refuses bytes it could not write back", () => {
        fs.writeFileSync(at("a.md"), Buffer.from([0x61, 0xff, 0x0a]));
        expect(readDocument(at("a.md")).kind).toBe("unreadable");
        expect(readDocument(dir).kind).toBe("unreadable");
    });

    it.skipIf(process.getuid?.() === 0)("reports a file it may not replace", () => {
        fs.writeFileSync(at("a.md"), "a\n");
        expect(documentFile(at("a.md")).writable()).toBe(true);
        fs.chmodSync(at("a.md"), 0o444);
        expect(documentFile(at("a.md")).writable()).toBe(false);
    });
});
