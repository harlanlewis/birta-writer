import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ensureRuntime, installEngine, NotInstalled, runtimeFolder } from "../src/install";

const pinned = path.join(__dirname, "..", "runtime");
let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "bi-")); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe("the browser engine's install", () => {
    it("downloads nothing when there is nobody to ask", async () => {
        const tty = process.stdin.isTTY;
        process.stdin.isTTY = false;
        try {
            await expect(ensureRuntime(dir, pinned)).rejects.toThrow(NotInstalled);
        } finally { process.stdin.isTTY = tty; }
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it("moves to a new folder when a pinned file changes", () => {
        const other = path.join(dir, "pinned");
        fs.cpSync(pinned, other, { recursive: true });
        expect(runtimeFolder(dir, other)).toBe(runtimeFolder(dir, pinned));
        fs.appendFileSync(path.join(other, "SHASUMS256.txt"), "\n");
        expect(runtimeFolder(dir, other)).not.toBe(runtimeFolder(dir, pinned));
    });

    // The renderer's installer is stood in for: this is what it is handed.
    it("checks the engine against the hashes shipped here, and only sends for the archive", async () => {
        const scripts = path.join(dir, "node_modules", "@zenbu-labs", "pixel", "scripts");
        fs.mkdirSync(scripts, { recursive: true });
        fs.writeFileSync(path.join(scripts, "..", "package.json"), JSON.stringify({ config: { electron: "1.2.3" } }));
        fs.writeFileSync(path.join(dir, "SHASUMS256.txt"), "ours\n");
        fs.writeFileSync(path.join(scripts, "download-engine.mjs"), `
            import { writeFileSync } from "node:fs";
            const from = process.env.PIXEL_ELECTRON_MIRROR;
            const sums = await (await fetch(from + "/v/SHASUMS256.txt")).text();
            const archive = await fetch(from + "/v/engine.zip", { redirect: "manual" });
            writeFileSync("seen.json", JSON.stringify({ sums, archive: archive.headers.get("location") }));
            process.exit(sums === "ours\\n" ? 0 : 1);
        `);
        await installEngine(dir);
        expect(JSON.parse(fs.readFileSync(path.join(dir, "seen.json"), "utf8"))).toEqual({
            sums: "ours\n", archive: "https://github.com/zenbu-labs/terminal-browser/releases/download/electron-v1.2.3/engine.zip",
        });
        fs.writeFileSync(path.join(scripts, "download-engine.mjs"), "process.exit(1);");
        await expect(installEngine(dir)).rejects.toThrow(NotInstalled);
    });
});
