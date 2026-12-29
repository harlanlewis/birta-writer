/**
 * birta-pane: Birta Writer's editor in a Herdr pane.
 *
 *   birta-pane <file>[:line]           edit here, in this pane
 *   birta-pane --open [--place beside|tab|overlay] <file>[:line]
 *                                      open it in a pane of its own
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { promises } from "readline";
import { parseArgs } from "util";
import { HOLDER_ENV, holdTerminal } from "./holder";
import { ensureRuntime } from "./install";
import { type EditorKey, PaneKeys, takenChords } from "./keys";
import { open, type Place, PLACES } from "./opener";
import { CannotOpen, focusElsewhere, Pane } from "./pane";
import { loadRenderer } from "./renderer";
import { parseTarget } from "./target";

const home = os.homedir();
const stateDir = path.join(process.env.XDG_STATE_HOME ?? path.join(home, ".local", "state"), "birta-writer-herdr");
const dataDir = path.join(process.env.XDG_DATA_HOME ?? path.join(home, ".local", "share"), "birta-writer-herdr");
/**
 * The Herdr this copy of the mod is installed in: `<home>/mods/<name>`. A pane
 * is not told, and `herdr-app` asks the default window unless it is, so a
 * second Herdr's panes would otherwise open things in the first one. Set in
 * the environment because every program started from here has to agree.
 */
const mods = path.dirname(__dirname);
const herdrHome = process.env.HERDR_APP_HOME ??= path.basename(mods) === "mods"
    ? path.dirname(mods) : path.join(home, ".config", "herdr-app");

function readJson(file: string): unknown {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

/** Where the renderer is installed. Set by hand to run against another copy. */
const RUNTIME_ENV = "BIRTA_PANE_RUNTIME";

const logFile = path.join(stateDir, "pane.log");

function log(line: string): void {
    fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`, { mode: 0o600 });
}

/** Say something where the person is: the editor's own process has no terminal of its own, only the name of one. */
function tell(text: string): void {
    const terminal = process.env.PIXEL_TTY;
    if (terminal) { fs.writeFileSync(terminal, `${text}\r\n`); } else { process.stderr.write(`${text}\n`); }
}

/** The oldest Node this is built for (`target` in esbuild.mjs). */
const NODE_MAJOR = 22;

async function main(): Promise<void> {
    if (Number(process.versions.node.split(".")[0]) < NODE_MAJOR) {
        throw new CannotOpen(`Birta Writer needs Node ${NODE_MAJOR} or later, and this is ${process.versions.node}.`);
    }
    const { values, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            open: { type: "boolean" }, place: { type: "string", default: "beside" },
            pane: { type: "string" }, tab: { type: "string" }, line: { type: "string" }, heading: { type: "string" },
            stay: { type: "boolean" },
        },
    });
    if (positionals.length !== 1) { throw new CannotOpen("Usage: birta-pane [--open] [--place beside|tab|overlay] <file>[:line]"); }
    const request = parseTarget(positionals[0], process.cwd());
    if (values.line && /^\d+$/.test(values.line)) { request.line = Number(values.line); }
    if (values.heading) { request.heading = values.heading; }
    if (!fs.existsSync(request.file)) { throw new CannotOpen(`${request.file} does not exist.`); }

    if (values.open) {
        const place = values.place as Place;
        if (!PLACES.includes(place)) { throw new CannotOpen(`--place is one of ${PLACES.join(", ")}.`); }
        await open(stateDir, __filename, request, { place, pane: values.pane, tab: values.tab });
        return;
    }

    fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const holder = Number(process.env[HOLDER_ENV]);
    if (!holder) {
        // Asked here, where the terminal still reads and prints as one.
        process.env[RUNTIME_ENV] ??= await ensureRuntime(dataDir, path.join(__dirname, "runtime"));
        const code = await holdTerminal(__filename, process.argv.slice(2), fs.openSync(logFile, "a", 0o600));
        if (code !== 0) { await stayForReader(); }
        process.exit(code);
    }

    const isMac = process.platform === "darwin";
    const editorKeys = (readJson(path.join(__dirname, "editorKeys.json")) ?? { mac: [], other: [] }) as Record<"mac" | "other", EditorKey[]>;
    const started = await Pane.start({
        renderer: loadRenderer(process.env[RUNTIME_ENV]!),
        launcher: { pid: holder, command: [process.execPath, __filename], cwd: process.cwd() },
        modDir: __dirname, stateDir, tab: values.tab, log,
        keys: new PaneKeys(editorKeys[isMac ? "mac" : "other"], takenChords(readJson(path.join(herdrHome, "keys.json"))), isMac),
    }, request);
    if ("elsewhere" in started) {
        tell(`${path.basename(request.file)} is already open in another pane.`);
        await focusElsewhere(started.elsewhere);
        process.exit(0);
    }
}

/** A pane Herdr opened closes with its program, and would take the reason with it. */
async function stayForReader(): Promise<void> {
    if (!process.argv.includes("--stay") || process.env[HOLDER_ENV] || !process.stdin.isTTY) { return; }
    const prompt = promises.createInterface({ input: process.stdin, output: process.stdout });
    await prompt.question("Press Return to close this pane. ");
    prompt.close();
}

main().catch(async (err: unknown) => {
    if (!(err instanceof CannotOpen)) { log(String((err as Error)?.stack ?? err)); }
    tell(err instanceof Error ? err.message : String(err));
    await stayForReader();
    process.exit(1);
});
