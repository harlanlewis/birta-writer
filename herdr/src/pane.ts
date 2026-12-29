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
import type { EditorSelectionContext } from "../../shared/agentContext";
import { buildContextBlock, buildReference } from "../../src/agentBridge/format";
import { type AssetServer, documentRoot, startAssetServer } from "./assetServer";
import type { BarState, Boot, FromPage, PaneTheme, Sent, ToPage } from "./bridge";
import { ask, claim, type Claim, type PaneReply, type PaneRequest } from "./claims";
import { DECLINED } from "./declined";
import { canonical, documentFile } from "./documentFile";
import { DocumentSession, type DraftStore, type SessionStatus } from "./documentSession";
import type { PaneKeys } from "./keys";
import { linkTargets, openWeb, resolveLink, revealFile } from "./links";
import { documentClaim, herdr, paneArguments, tabClaim } from "./opener";
import type { PageHandlers, Renderer, RendererKey, RendererPage, RendererRoot, TerminalColors } from "./renderer";
import { bootSettings, changeSettings, loadSettings, type PaneSettings, saveSettings, settingsMessages } from "./settings";
import { requestedLine } from "./target";

/** Writes arrive as bursts of events; one look at the end of a burst is enough. */
const DISK_EVENT_MS = 60;
/** How long a save may hold up the next document before the reader is told why. */
const SAY_SAVING_MS = 800;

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
    /** How long a page may take to answer (documentSession.ts decides when left out). */
    flushTimeoutMs?: number;
}

/** A document and the page that shows it. The two live and die together, so nothing one page says can reach another's file. */
interface OpenDocument {
    /** Null until it is this document's turn: a page says it is ready once, and has to be heard. */
    page: RendererPage | null;
    /** When the reader was first told its page is not answering, until it does. */
    refusedAt?: number;
    file: string;
    root: string;
    session: DocumentSession;
    claim: Claim;
    reveal?: number;
    stopWatching(): void;
}

interface Loaded { open: OpenDocument; src: string; handlers: PageHandlers; createPage(): RendererPage }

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
    private readonly root: RendererRoot;
    private settings: PaneSettings;
    private readonly settingsFile: string;
    private tabClaim: Claim | null = null;
    private closing: Promise<void> | null = null;
    private work: Promise<void> = Promise.resolve();
    private readonly origin: string;
    /** A link or a request that could not be followed, said once in the bar. */
    private notice: string | null = null;

    private constructor(private readonly options: PaneOptions, private readonly server: AssetServer) {
        this.settingsFile = path.join(options.stateDir, "settings.json");
        this.settings = loadSettings(this.settingsFile);
        this.origin = new URL(server.pageUrl).origin;
        this.root = options.renderer.createRoot({
            name: "Birta Writer",
            devtools: false,
            launcher: options.launcher,
            onKey: (event) => this.onKey(event),
            onFocus: (focused) => { if (!focused) { void this.document?.session.save(); } },
            onColors: (colors) => { if (this.document) { this.post(this.document, { type: "paneTheme", theme: themeOf(colors) }); } },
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
        const first = pane;
        await pane.inTurn(async () => first.show(first.load(taken.file, taken.claim, request)));
        if (options.tab) {
            pane.tabClaim = await claim(options.stateDir, tabClaim(options.tab), (next) => pane!.requested(next));
        }
        return { pane };
    }

    /** Another opener asked this pane for something. */
    requested(request: PaneRequest): PaneReply {
        const asked = Date.now();
        void this.inTurn(() => this.goTo(request, asked));
        return { terminal: process.env.HC_TERMINAL_ID ?? null };
    }

    async close(): Promise<void> {
        this.closing ??= this.inTurn(async () => {
            const page = await this.leave();
            this.tabClaim?.release();
            this.server.close();
            this.root.stop(0);
            page?.close();
            process.exit(0);
        }).catch((err: unknown) => { this.options.log(`close failed: ${String(err)}`); process.exit(1); });
        return this.closing;
    }

    // ── documents ──────────────────────────────────────────────────────────

    /** One document change at a time: each leaves what the last one opened. */
    private inTurn(run: () => Promise<void>): Promise<void> {
        const next = this.work.then(run);
        this.work = next.catch(() => undefined);
        return next;
    }

    private async goTo(request: PaneRequest, asked: number): Promise<void> {
        try {
            if (this.document && sameFile(this.document.file, request.file)) {
                const line = requestedLine(request, this.document.session.editorText);
                if (line !== undefined) { this.post(this.document, { type: "scrollToLine", line }); }
                return;
            }
            const taken = await prepare(this.options, request, () => this);
            if ("elsewhere" in taken) {
                await focusElsewhere(taken.elsewhere);
                return;
            }
            const next = this.load(taken.file, taken.claim, request);
            const left = this.document;
            const last = await this.leave(asked).catch((err: unknown) => { letGo(next.open); throw err; });
            this.show(next);
            last?.close();
            if (left?.session.dirty) {
                this.say(`${path.basename(left.file)} has changes that could not be saved. A draft is kept, and opening the file again${left.session.current.kind === "missing" ? ", if it comes back," : ""} restores it.`);
            }
        } catch (err) {
            this.say(err instanceof CannotOpen ? err.message : `Could not open ${path.basename(request.file)}.`);
            this.options.log(`open failed: ${String(err)}`);
        }
    }

    /** Read a document. Throws before anything on screen has changed. */
    private load(file: string, held: Claim, request: PaneRequest): Loaded {
        const disk = documentFile(file);
        const read = disk.read();
        if (read.kind !== "text") { held.release(); throw new CannotOpen("The file changed while it was being opened."); }
        const session: DocumentSession = new DocumentSession({
            file: disk,
            draft: draftStore(this.options.stateDir, file),
            post: (message) => this.post(open, message),
            onStatus: () => this.showStatus(),
            flushTimeoutMs: this.options.flushTimeoutMs,
        }, read.text);
        const boot: Boot = {
            isMac: process.platform === "darwin", theme: themeOf(this.root.info.colors), readOnly: session.readOnly, shortcuts: this.options.keys.shortcuts(),
            settings: bootSettings(this.settings),
        };
        // After the "#", which is not sent, so its length is not the server's to refuse.
        const src = `${this.server.pageUrl}#boot=${encodeURIComponent(JSON.stringify(boot))}`;
        const handlers: PageHandlers = {
            onOpenWindow: () => "deny",
            onMessage: (channel, data) => {
                const { origin, json } = (data ?? {}) as Partial<Sent>;
                if (channel === "birta" && origin === this.origin && json && this.document === open) { this.receive(open, json); }
            },
        };
        const open: OpenDocument = {
            page: null,
            file, root: documentRoot(file), session, claim: held,
            reveal: requestedLine(request, session.editorText),
            stopWatching: watch(file, () => { void session.diskChanged(); }),
        };
        const createPage = (): RendererPage => this.options.renderer.createPage({
            ...handlers, src, preload: path.join(this.options.modDir, "preload.js"),
            persist: false, partition: "birta-writer", size: { width: 800, height: 600 },
            // macOS checks spelling itself. Elsewhere the engine fetches a dictionary.
            browserWindowOptions: { webPreferences: { spellcheck: process.platform === "darwin" } },
        });
        return { open, src, handlers, createPage };
    }

    private show({ open, src, handlers, createPage }: Loaded): void {
        this.notice = null;
        this.document = open;
        open.page = createPage();
        this.options.renderer.show(this.root, open.page, src, handlers);
        this.root.setResume(paneArguments({ file: open.file }, this.options.tab));
        this.showStatus();
    }

    /** Save and let go of the document. Its page is the caller's to close, once something else is on screen. */
    private async leave(asked = 0): Promise<RendererPage | null> {
        const leaving = this.document;
        if (!leaving) { return null; }
        // Said only when it takes long enough to wonder about.
        const waiting = setTimeout(() => { this.say(`Saving ${path.basename(leaving.file)}…`); }, SAY_SAVING_MS);
        const whole = await leaving.session.close().finally(() => { clearTimeout(waiting); });
        if (!whole) {
            this.options.log(`${leaving.file}: the page did not hand over all its text`);
            // A page that has crashed never will, so asking again, having been
            // told, is enough to leave it. A click made while waiting is not.
            if (!this.closing && !(leaving.refusedAt && leaving.refusedAt < asked)) {
                leaving.refusedAt ??= Date.now();
                throw new CannotOpen(`${path.basename(leaving.file)} is not answering, so its latest changes may not be saved. Open the other document again to leave without them.`);
            }
        }
        if (!this.closing && leaving.session.current.kind !== "ok" && !leaving.session.hasDraft) {
            // This page is the only place those words are.
            throw new CannotOpen("Another document was not opened, because this one could not be saved.");
        }
        letGo(leaving);
        this.document = null;
        return leaving.page;
    }

    // ── the page ───────────────────────────────────────────────────────────

    private post(open: OpenDocument, message: ToWebviewMessage | ToPage): void {
        if (message.type === "init") {
            const format = open.file.toLowerCase().endsWith(".mdx") ? "mdx" as const : "markdown" as const;
            message = { ...message, format, documentBase: this.server.serveImages(open.file, open.root) };
        }
        const origin = JSON.stringify(this.origin);
        void open.page?.cdp("Runtime.evaluate", { expression: `location.origin === ${origin} && window.postMessage(${JSON.stringify(message)}, ${origin})` })
            .catch((err: unknown) => {
                this.options.log(`post ${message.type} failed: ${String(err)}`);
                if (message.type === "flushSave") { open.session.pageLost(); }
            });
    }

    private receive(open: OpenDocument, json: string): void {
        const message = JSON.parse(json) as ToExtensionMessage | FromPage;
        if (message.type === "flushResult") { delete open.refusedAt; }
        if (message.type === "paneAction") { void this.act(message.id); return; }
        if (message.type === "ready") {
            open.session.receive(message, open.reveal !== undefined ? { line: open.reveal } : { line: 1 });
            settingsMessages(this.settings).forEach((m) => this.post(open, m));
            this.showStatus();
            // The file was read before the watch on it had begun.
            void open.session.diskChanged();
            return;
        }
        if (open.session.receive(message)) { return; }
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
                    this.post(open, { type: "linkTargetResolved", id: message.id, resolved: file && shown(open.root, file) });
                });
                return;
            case "clipboardWrite":
                this.root.setClipboard(message.data);
                return;
            case "copyAgentReference":
                this.post(open, { type: "requestEditorContext", id: "reference" });
                return;
            case "editorContextResult":
                void this.copyReference(open, message.context);
                return;
            case "hostPrompt":
                // A step this host has no way to draw. Saying so lets the editor tell the reader.
                this.post(open, { type: "hostPromptResult", id: message.id, value: null, unsupported: true });
                return;
            case "crash":
                this.options.log(`page error: ${message.message}\n${message.stack ?? ""}`);
                return;
            case "fatalParse":
                this.options.log(`page could not read the document: ${message.error}`);
                return;
            case "getLinkTargetSuggestions":
                void linkTargets(message.query, open.file, open.root).then((items) => {
                    this.post(open, { type: "linkTargetSuggestions", id: message.id, items });
                });
                return;
            case "pickLinkTarget":
                // Only a Herdr view can open the system's file picker, and a pane is a program.
                this.post(open, { type: "linkTargetPicked", id: message.id, path: null });
                this.say("To link to a file, type part of its name in the link field and pick it from the list.");
                return;
            case "setFontPreset": case "setFontSize": case "setContentWidth": case "setToolbarVisible":
            case "setToolbarLayout": case "tocVisibility": case "tocWidth": case "setTocPosition":
            case "setBlockHandles": case "setCalcAutoInsert": case "setChecklistSink": case "setNoteHighlight":
            case "reviewGroupByType": case "setProofreadOption": case "styleAddException":
                // Read again first: another pane may have changed something else.
                this.settings = changeSettings(loadSettings(this.settingsFile), message);
                saveSettings(this.settingsFile, this.settings);
                settingsMessages(this.settings).forEach((m) => this.post(open, m));
                return;
            default:
                // Compiles only while every other message has its reason there.
                void DECLINED[message.type];
        }
    }

    private async follow(link: string, wiki: boolean): Promise<void> {
        const open = this.document;
        if (!open) { return; }
        const asked = Date.now();
        const target = await resolveLink(link, wiki, open.file, open.root);
        if (target.kind === "document") { await this.inTurn(() => this.goTo(target.request, asked)); }
        else if (target.kind === "file") { revealFile(target.file); }
        else { this.say(`Could not find ${link}.`); }
    }

    /** Where the selection is, for pasting to an agent. The path is whole, because the agent's folder is not known here. */
    private async copyReference(open: OpenDocument, context: EditorSelectionContext | null): Promise<void> {
        // The lines named have to be the file's own.
        await open.session.save();
        if (!context || open.session.dirty) { this.say("Nothing was copied, because this document is not saved."); return; }
        this.root.setClipboard(buildContextBlock(open.file, context, open.session.editorText));
        this.say(`Copied a reference to ${buildReference(path.basename(open.file), context)}.`);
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
        if (this.document) { this.post(this.document, { type: "editorCommand", command }); }
    }

    private pressWithCmd(event: RendererKey): void {
        const upper = event.key.toUpperCase();
        const letter = /^[A-Z0-9]$/.test(upper);
        const press = {
            key: event.key, modifiers: 4 | (event.mods.alt ? 1 : 0) | (event.mods.shift ? 8 : 0),
            ...(EDITING[event.key.toLowerCase()] ? { commands: [EDITING[event.key.toLowerCase()]] } : {}),
            ...(letter ? { code: /\d/.test(upper) ? `Digit${upper}` : `Key${upper}`, windowsVirtualKeyCode: upper.charCodeAt(0) } : {}),
        };
        const page = this.document?.page;
        void page?.cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", ...press })
            .then(() => page.cdp("Input.dispatchKeyEvent", { type: "keyUp", ...press }))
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
        // In the title too, which a page that has stopped answering cannot fail to draw.
        this.root.setTitle(`${path.basename(open.file)}${open.refusedAt ? " (not answering)" : MARKS[status.kind]}`);
        this.post(open, { type: "paneBar", bar: this.bar(status, open.session.readOnly, open.session.hasDraft) });
    }

    private bar(status: SessionStatus, readOnly: boolean, kept: boolean): BarState | null {
        switch (status.kind) {
            case "conflict":
                return {
                    text: `This file changed on disk, and you have changes here that are not in it. Nothing is saved until you choose.${kept ? "" : " A draft could not be kept either, so choose before you close this pane."}`,
                    actions: [
                        { id: "reload", label: "Reload from Disk" },
                        { id: "keep", label: "Keep My Changes" },
                        { id: "compare", label: "Compare" },
                    ],
                };
            case "missing":
                return { text: `This file was moved or deleted. ${kept ? "A draft of your text is kept, and saving" : "Saving"} starts again if the file comes back.`, actions: [] };
            case "failed":
                return { text: `Could not save: ${status.reason}. ${kept ? "A draft of your text is kept." : "Your text could not be kept as a draft either, so copy it before you close this pane."}`, actions: [{ id: "save", label: "Try Again" }] };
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

/** The engine's names for what these keys do. A press sent to it does nothing to the clipboard or the selection without one. */
const EDITING: Readonly<Record<string, string>> = { a: "SelectAll", c: "Copy", v: "Paste", x: "Cut" };

const MARKS: Readonly<Record<SessionStatus["kind"], string>> = {
    ok: "", conflict: " (changed on disk)", missing: " (file is gone)", failed: " (not saved)",
};

function letGo(open: OpenDocument): void {
    open.stopWatching();
    open.claim.release();
}

/** Bring forward the pane that already has the document. */
export async function focusElsewhere({ terminal }: PaneReply): Promise<void> {
    if (terminal) { await herdr("pane.focus", { terminal }); }
}

async function prepare(
    options: PaneOptions, request: PaneRequest, pane: () => Pane,
): Promise<{ file: string; claim: Claim } | { elsewhere: PaneReply }> {
    const name = path.basename(request.file);
    const read = documentFile(request.file).read();
    if (read.kind === "missing") { throw new CannotOpen(`${name} does not exist.`); }
    if (read.kind === "unreadable") { throw new CannotOpen(`${name}: ${read.reason}`); }
    const file = canonical(request.file);
    const held = await claim(options.stateDir, documentClaim(file), (next) => pane().requested(next));
    if (held) { return { file, claim: held }; }
    return { elsewhere: await ask(options.stateDir, documentClaim(file), { ...request, file }) ?? { terminal: null } };
}

function sameFile(a: string, b: string): boolean {
    try { return a === canonical(b); } catch { return false; }
}

function shown(root: string, file: string): string {
    const relative = path.relative(root, file);
    return relative.startsWith("..") ? file : relative;
}

const keyOf = (file: string): string => crypto.createHash("sha256").update(file).digest("hex").slice(0, 16);

function draftStore(stateDir: string, file: string): DraftStore {
    const dir = path.join(stateDir, "drafts");
    const draft = path.join(dir, `${keyOf(file)}.md`);
    const over = path.join(dir, `${keyOf(file)}.base`);
    const read = (from: string): string | null => { try { return fs.readFileSync(from, "utf8"); } catch { return null; } };
    return {
        load: () => { const text = read(draft); return text === null ? null : { text, base: read(over) }; },
        save: ({ text, base }) => {
            fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
            // Removed first and written last, so text is never paired with a base that is not its own.
            fs.rmSync(over, { force: true });
            fs.writeFileSync(draft, text, { mode: 0o600 });
            if (base !== null) { fs.writeFileSync(over, base, { mode: 0o600 }); }
        },
        clear: () => { for (const kept of [draft, over]) { fs.rmSync(kept, { force: true }); } },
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
