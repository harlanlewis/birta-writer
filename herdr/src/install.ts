/**
 * The renderer a pane draws with, installed on first use and never bundled:
 * an npm package and the browser engine it drives. Both come at the versions
 * committed in herdr/runtime, checked against hashes committed there too.
 */
import { spawn } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import type { AddressInfo } from "net";
import * as path from "path";
import { promises as readline } from "readline";

const FILES = ["package.json", "package-lock.json", "SHASUMS256.txt"] as const;
const PIXEL = path.join("node_modules", "@zenbu-labs", "pixel");

/** Said before anything is fetched: from where, and roughly how much. */
const CONSENT = [
    "Birta Writer draws in this pane with a small browser engine, which is not installed yet.",
    "",
    "It will download from registry.npmjs.org and github.com, and take a few hundred megabytes of disk.",
    "Nothing about you or your documents is sent. It happens once.",
    "",
    "Download it now? [y/N] ",
].join("\n");

export class NotInstalled extends Error {}

/** The folder this version of the renderer lives in: a new lockfile is a new folder. */
export function runtimeFolder(dataDir: string, pinned: string): string {
    const hash = crypto.createHash("sha256");
    for (const name of FILES) { hash.update(fs.readFileSync(path.join(pinned, name))); }
    return path.join(dataDir, `runtime-${hash.digest("hex").slice(0, 12)}`);
}

/** Resolve to the installed runtime, asking first when there is none. */
export async function ensureRuntime(dataDir: string, pinned: string): Promise<string> {
    const folder = runtimeFolder(dataDir, pinned);
    if (fs.existsSync(folder)) { return folder; }
    if (!process.stdin.isTTY) { throw new NotInstalled("Open a document in a Herdr pane once to install the browser engine."); }

    const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question(CONSENT).finally(() => prompt.close());
    if (!/^y(es)?$/i.test(answer.trim())) { throw new NotInstalled("Nothing was downloaded."); }

    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    // Built beside its final name and moved there whole, so a folder that
    // exists is one that finished.
    const building = fs.mkdtempSync(path.join(dataDir, "installing-"));
    try {
        for (const name of FILES) { fs.copyFileSync(path.join(pinned, name), path.join(building, name)); }
        await run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], building);
        await installEngine(building);
        fs.renameSync(building, folder);
    } catch (err) {
        fs.rmSync(building, { recursive: true, force: true });
        // Another pane may have finished first.
        if (!fs.existsSync(folder)) { throw err; }
    }
    return folder;
}

/**
 * Run the renderer's own engine installer against the committed hashes. It
 * checks its download with a list served from the same place as the download;
 * given this mirror, the list is ours and only the archive is theirs.
 */
export async function installEngine(folder: string): Promise<void> {
    const pixel = path.join(folder, PIXEL);
    const { config } = JSON.parse(fs.readFileSync(path.join(pixel, "package.json"), "utf8")) as { config: { electron: string } };
    const release = `https://github.com/zenbu-labs/terminal-browser/releases/download/electron-v${config.electron}`;
    const mirror = http.createServer((req, res) => {
        const name = path.basename(req.url ?? "");
        if (name === "SHASUMS256.txt") { res.end(fs.readFileSync(path.join(folder, name))); }
        else { res.writeHead(302, { location: `${release}/${name}` }).end(); }
    });
    await new Promise<void>((resolve) => { mirror.listen(0, "127.0.0.1", resolve); });
    try {
        await run(process.execPath, [path.join(pixel, "scripts", "download-engine.mjs"), `${process.platform}-${process.arch}`], folder, {
            PIXEL_ELECTRON_MIRROR: `http://127.0.0.1:${(mirror.address() as AddressInfo).port}`,
        });
    } finally {
        mirror.close();
        mirror.closeAllConnections();
    }
}

function run(program: string, args: string[], cwd: string, env: Record<string, string> = {}): Promise<void> {
    return new Promise((resolve, reject) => {
        const child = spawn(program, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
        child.on("error", (err: NodeJS.ErrnoException) => reject(err.code === "ENOENT" ? new NotInstalled(`${program} is needed to install the browser engine, and was not found.`) : err));
        child.on("exit", (code) => { if (code === 0) { resolve(); } else { reject(new NotInstalled("The browser engine could not be installed.")); } });
    });
}
