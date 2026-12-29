/**
 * One pane: a renderer drawing the editor page, and the document it shows.
 * The document's rules are DocumentSession's; this wires it to the page, the
 * file system's change events, the keys and the bar.
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { EditorCommandId } from "../../shared/editorCommands";
import type { ToExtensionMessage, ToWebviewMessage } from "../../shared/messages";
import { type AssetServer, documentRoot, startAssetServer } from "./assetServer";
import type { BarState, Boot, FromPage, PaneTheme, ToPage } from "./bridge";
import { ask, claim, type Claim, type PaneReply, type PaneRequest } from "./claims";
import { documentFile } from "./documentFile";
import { DocumentSession, type DraftStore, type SessionStatus } from "./documentSession";
import type { PaneKeys } from "./keys";
import { openWeb, resolveLink, revealFile } from "./links";
import { documentClaim, herdr, paneArguments, tabClaim } from "./opener";
import type { PageHandlers, Renderer, RendererKey, RendererPage, RendererRoot, TerminalColors } from "./renderer";
import { changeSettings, loadSettings, type PaneSettings, saveSettings, settingsMessages } from "./settings";
import { requestedLine } from "./target";

/** Writes arrive as bursts of events; one look at the end of a burst is enough. */
const DISK_EVENT_MS = 60;

export interface PaneOptions {
    renderer: Renderer;
    /** The folder this program ships in: the page, and the editor under `dist/`. */
    modDir: string;
    stateDir: string;
    keys: PaneKeys;
    tab?: string;
    /** The process the terminal runs (holder.ts), and the program it was started as. */
    launcher: { pid: number; command: string[]; cwd: string };
    log(line: string): void;
}

interface OpenDocument {
    file: string;
    root: string;
    session: DocumentSession;
    claim: Claim;
    reveal?: number;
    stopWatching(): void;
}

/** Why a document cannot be shown, in words for the reader. */
export class CannotOpen extends Error {}

/** Dark is where light text reads on the background. A terminal that will not say what it has is taken as light. */
function themeOf({ background }: TerminalColors): PaneTheme {
    if (!background) { return { dark: false, background: null }; }
    const [r = 0, g = 0, b = 0] = background;
    return { dark: 0.299 * r + 0.587 * g + 0.114 * b < 128, background: `rgb(${r} ${g} ${b})` };
}

export class Pane {
    private document: OpenDocument | null = null;
    private page: RendererPage | null = null;
    private readonly root: RendererRoot;
    private settings: PaneSettings;
    private readonly settingsFile: string;
    private tabClaim: Claim | null = null;
    private closing: Promise<void> | null = null;
    /** A link or a request that could not be followed, said once in the bar. */
    private notice: string | null = null;

    private constructor(private readonly options: PaneOptions, private readonly server: AssetServer) {
        this.settingsFile = path.join(options.stateDir, "settings.json");
        this.settings = loadSettings(this.settingsFile);
        this.root = options.renderer.createRoot({
            name: "Birta Writer",
            devtools: false,
            launcher: options.launcher,
            onKey: (event) => this.onKey(event),
            onFocus: (focused) => { if (!focused) { void this.document?.session.save(); } },
            onColors: (colors) => this.post({ type: "paneTheme", theme: themeOf(colors) }),
            onExit: () => { void this.close(); },
        });
        // Closing the pane takes the terminal away with no warning, and the
        // page can hold words it has not posted yet. The page outlives the
        // terminal, so close() can still ask it for them; the renderer's own
        // answer to a hangup would drop it first.
        for (const signal of ["SIGHUP", "SIGTERM", "SIGINT"] as const) {
            process.removeAllListeners(signal);
            process.on(signal, () => { void this.close(); });
        }
    }

    /** Null when another pane has the document; it has been asked to show it, and its place is `elsewhere`. */
    static async start(options: PaneOptions, request: PaneRequest): Promise<{ pane: Pane } | { elsewhere: PaneReply }> {
        let pane: Pane | null = null;
        const taken = await prepare(options, request, () => pane!);
        if ("elsewhere" in taken) { return taken; }
        pane = new Pane(options, await startAssetServer(options.modDir));
        await pane.show(taken.file, taken.claim, request);
        if (options.tab) {
            pane.tabClaim = await claim(options.stateDir, tabClaim(options.tab), (next) => pane!.requested(next));
        }
        return { pane };
    }

    /** Another opener asked this pane for something. */
    requested(request: PaneRequest): PaneReply {
        void this.goTo(request);
        return { terminal: process.env.HC_TERMINAL_ID ?? null };
    }

    async close(): Promise<void> {
        this.closing ??= (async () => {
            await this.leave();
            this.tabClaim?.release();
            this.server.close();
            this.root.stop(0);
            this.page?.close();
            process.exit(0);
        })().catch((err: unknown) => { this.options.log(`close failed: ${String(err)}`); process.exit(1); });
        return this.closing;
    }

    // ── documents ──────────────────────────────────────────────────────────

    private async goTo(request: PaneRequest): Promise<void> {
        try {
            if (this.document && sameFile(this.document.file, request.file)) {
                const line = requestedLine(request, this.document.session.editorText);
                if (line !== undefined) { this.post({ type: "scrollToLine", line }); }
                return;
            }
            const taken = await prepare(this.options, request, () => this);
            if ("elsewhere" in taken) {
                if (taken.elsewhere.terminal) { await herdr("pane.focus", { terminal: taken.elsewhere.terminal }); }
                return;
            }
            await this.leave();
            await this.show(taken.file, taken.claim, request);
        } catch (err) {
            this.say(err instanceof CannotOpen ? err.message : `Could not open ${path.basename(request.file)}.`);
            this.options.log(`open failed: ${String(err)}`);
        }
    }

    private async show(file: string, held: Claim, request: PaneRequest): Promise<void> {
        const disk = documentFile(file);
        const read = disk.read();
        if (read.kind !== "text") { held.release(); throw new CannotOpen("The file changed while it was being opened."); }
        const session = new DocumentSession({
            file: disk,
            draft: draftStore(this.options.stateDir, file),
            post: (message) => this.post(message),
            onStatus: () => this.showStatus(),
        }, read.text);
        this.notice = null;
        this.document = {
            file, root: documentRoot(file), session, claim: held,
            reveal: requestedLine(request, session.editorText),
            stopWatching: watch(file, () => { void session.diskChanged(); }),
        };
        const boot: Boot = {
            isMac: process.platform === "darwin", theme: themeOf(this.root.info.colors), readOnly: session.readOnly, shortcuts: this.options.keys.shortcuts(),
        };
        const url = `${this.server.pageUrl}?boot=${encodeURIComponent(JSON.stringify(boot))}`;
        if (this.page) {
            this.page.loadURL(url);
        } else {
            const handlers: PageHandlers = {
                onOpenWindow: () => "deny",
                onMessage: (channel, data) => { if (channel === "birta") { this.receive(String(data)); } },
            };
            this.page = this.options.renderer.createPage({
                ...handlers, src: url, preload: path.join(this.options.modDir, "preload.js"),
                persist: false, partition: "birta-writer", size: { width: 800, height: 600 },
            });
            this.options.renderer.show(this.root, this.page, url, handlers);
        }
        this.root.setResume(paneArguments({ file }, this.options.tab));
        this.showStatus();
    }

    private async leave(): Promise<void> {
        const leaving = this.document;
        if (!leaving) { return; }
        await leaving.session.close();
        leaving.stopWatching();
        leaving.claim.release();
        this.document = null;
    }

    // ── the page ───────────────────────────────────────────────────────────

    private post(message: ToWebviewMessage | ToPage): void {
        if (message.type === "init" && this.document) {
            const { file, root } = this.document;
            const format = file.toLowerCase().endsWith(".mdx") ? "mdx" as const : "markdown" as const;
            message = { ...message, format, documentBase: this.server.serveImages(file, root) };
        }
        this.page?.cdp("Runtime.evaluate", { expression: `window.postMessage(${JSON.stringify(message)}, location.origin)` })
            .catch((err: unknown) => this.options.log(`post ${message.type} failed: ${String(err)}`));
    }

    private receive(json: string): void {
        const message = JSON.parse(json) as ToExtensionMessage | FromPage;
        if (message.type === "paneAction") { void this.act(message.id); return; }
        const open = this.document;
        if (!open) { return; }
        if (message.type === "ready") {
            open.session.receive(message, open.reveal !== undefined ? { line: open.reveal } : { line: 1 });
            settingsMessages(this.settings).forEach((m) => this.post(m));
            this.showStatus();
            return;
        }
        if (open.session.receive(message)) { return; }
        const settings = changeSettings(this.settings, message);
        if (settings) {
            this.settings = settings;
            saveSettings(this.settingsFile, settings);
            settingsMessages(settings).forEach((m) => this.post(m));
            return;
        }
        switch (message.type) {
            case "openUrl":
                if (!openWeb(message.url)) { this.say("That link is not a web address, so it was not opened."); }
                return;
            case "openFile":
                void this.follow(message.path, message.wiki === true);
                return;
            case "resolveLinkTarget":
                void resolveLink(message.path, message.wiki === true, open.file, open.root).then((target) => {
                    const file = target.kind === "document" ? target.request.file : target.kind === "file" ? target.file : null;
                    this.post({ type: "linkTargetResolved", id: message.id, resolved: file && shown(open.root, file) });
                });
                return;
            case "clipboardWrite":
                this.root.setClipboard(message.data);
                return;
            case "crash":
                this.options.log(`page error: ${message.message}\n${message.stack ?? ""}`);
                return;
            case "fatalParse":
                this.options.log(`page could not read the document: ${message.error}`);
                return;
            default:
                return;
        }
    }

    private async follow(link: string, wiki: boolean): Promise<void> {
        const open = this.document;
        if (!open) { return; }
        const target = await resolveLink(link, wiki, open.file, open.root);
        if (target.kind === "document") { await this.goTo(target.request); }
        else if (target.kind === "file") { revealFile(target.file); }
        else { this.say(`Could not find ${link}.`); }
    }

    private onKey(event: RendererKey): boolean | void {
        if (event.kind === "release") { return; }
        if (event.key === "s" && (event.mods.super || event.mods.ctrl) && !event.mods.alt && !event.mods.shift) {
            void this.document?.session.save();
            return true;
        }
        const answer = this.options.keys.answer(event);
        if (answer.kind === "command") { this.run(answer.command); return true; }
        if (answer.kind === "asCmd") { this.pressWithCmd(event); return true; }
    }

    private run(command: EditorCommandId): void {
        this.post({ type: "editorCommand", command });
    }

    private pressWithCmd(event: RendererKey): void {
        const upper = event.key.toUpperCase();
        const letter = /^[A-Z0-9]$/.test(upper);
        const press = {
            key: event.key, modifiers: 4 | (event.mods.alt ? 1 : 0) | (event.mods.shift ? 8 : 0),
            ...(letter ? { code: /\d/.test(upper) ? `Digit${upper}` : `Key${upper}`, windowsVirtualKeyCode: upper.charCodeAt(0) } : {}),
        };
        void this.page?.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", ...press })
            .then(() => this.page?.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...press }))
            .catch((err: unknown) => this.options.log(`key failed: ${String(err)}`));
    }

    // ── the bar ────────────────────────────────────────────────────────────

    private say(text: string): void {
        this.notice = text;
        this.showStatus();
    }

    private showStatus(): void {
        const open = this.document;
        if (!open) { return; }
        const status = open.session.current;
        this.root.setTitle(`${path.basename(open.file)}${MARKS[status.kind]}`);
        this.post({ type: "paneBar", bar: this.bar(status, open.session.readOnly) });
    }

    private bar(status: SessionStatus, readOnly: boolean): BarState | null {
        switch (status.kind) {
            case "conflict":
                return {
                    text: "This file changed on disk, and you have changes here that are not in it. Nothing is saved until you choose.",
                    actions: [
                        { id: "reload", label: "Reload from Disk" },
                        { id: "keep", label: "Keep My Changes" },
                        { id: "compare", label: "Compare" },
                    ],
                };
            case "missing":
                return { text: "This file was moved or deleted. A draft of your text is kept, and saving starts again if the file comes back.", actions: [] };
            case "failed":
                return { text: `Could not save: ${status.reason}. A draft of your text is kept.`, actions: [{ id: "save", label: "Try Again" }] };
            case "ok":
                if (this.notice) { return { text: this.notice, actions: [{ id: "dismiss", label: "Close" }] }; }
                return readOnly ? { text: "Read-only: you do not have permission to change this file.", actions: [] } : null;
        }
    }

    private async act(id: string): Promise<void> {
        const session = this.document?.session;
        if (!session) { return; }
        switch (id) {
            case "reload": case "keep": await session.resolve(id); return;
            case "save": await session.save(); return;
            case "dismiss": this.notice = null; this.showStatus(); return;
            case "compare": await this.compare(); return;
        }
    }

    /** Git's own diff in a pane below, of copies, so looking changes nothing. */
    private async compare(): Promise<void> {
        const open = this.document;
        if (!open) { return; }
        const dir = path.join(this.options.stateDir, "compare", keyOf(open.file));
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.writeFileSync(path.join(dir, "on-disk.md"), open.session.diskText, { mode: 0o600 });
        fs.writeFileSync(path.join(dir, "yours.md"), open.session.editorText, { mode: 0o600 });
        const script = 'cd "$1" && git diff --no-index --color=always -- on-disk.md yours.md | less -R';
        try {
            await herdr("pane.split", { direction: "down", argv: JSON.stringify(["sh", "-c", script, "sh", dir]) });
        } catch (err) {
            this.options.log(`compare failed: ${String(err)}`);
        }
    }
}

const MARKS: Readonly<Record<SessionStatus["kind"], string>> = {
    ok: "", conflict: " (changed on disk)", missing: " (file is gone)", failed: " (not saved)",
};

async function prepare(
    options: PaneOptions, request: PaneRequest, pane: () => Pane,
): Promise<{ file: string; claim: Claim } | { elsewhere: PaneReply }> {
    const name = path.basename(request.file);
    const read = documentFile(request.file).read();
    if (read.kind === "missing") { throw new CannotOpen(`${name} does not exist.`); }
    if (read.kind === "unreadable") { throw new CannotOpen(`${name}: ${read.reason}`); }
    const file = fs.realpathSync(request.file);
    const held = await claim(options.stateDir, documentClaim(file), (next) => pane().requested(next));
    if (held) { return { file, claim: held }; }
    return { elsewhere: await ask(options.stateDir, documentClaim(file), { ...request, file }) ?? { terminal: null } };
}

function sameFile(a: string, b: string): boolean {
    try { return a === fs.realpathSync(b); } catch { return false; }
}

function shown(root: string, file: string): string {
    const relative = path.relative(root, file);
    return relative.startsWith("..") ? file : relative;
}

const keyOf = (file: string): string => crypto.createHash("sha256").update(file).digest("hex").slice(0, 16);

function draftStore(stateDir: string, file: string): DraftStore {
    const dir = path.join(stateDir, "drafts");
    const draft = path.join(dir, `${keyOf(file)}.md`);
    return {
        load: () => { try { return fs.readFileSync(draft, "utf8"); } catch { return null; } },
        save: (text) => {
            fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
            fs.writeFileSync(draft, text, { mode: 0o600 });
        },
        clear: () => { fs.rmSync(draft, { force: true }); },
    };
}

/**
 * Call `changed` when the file may have. The folder is watched, because a
 * file replaced by a rename is a new file and a watch on the old one goes
 * quiet. A missed event costs only lateness: every write asks the disk first.
 */
function watch(file: string, changed: () => void): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const name = path.basename(file);
    const watcher = fs.watch(path.dirname(file), (_event, which) => {
        if (which !== null && which !== name) { return; }
        clearTimeout(timer);
        timer = setTimeout(changed, DISK_EVENT_MS);
    });
    watcher.on("error", () => watcher.close());
    return () => { clearTimeout(timer); watcher.close(); };
}
