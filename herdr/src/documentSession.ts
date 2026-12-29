/**
 * One open document: the editor page on one side, the file on the other.
 *
 * Holds the three promises of `docs/PERSISTENCE.md`. A write follows an edit
 * and never a poll; a file and an editor that have both changed are never
 * merged or overwritten without an answer from the reader; and every write is
 * made against the bytes this session last read or wrote.
 *
 * An agent rewriting the open file is the ordinary case here, so the disk is
 * asked immediately before every write as well as on every change event, and
 * the page is asked for its freshest bytes before a disk change is judged:
 * a keystroke the page has not posted yet is still an edit.
 */
import type { ToExtensionMessage, ToWebviewMessage } from "../../shared/messages";
import { extractFrontmatter } from "../../shared/contentTransform";
import { SaveFlushController } from "../../shared/saveFlushController";
import type { DocumentFile } from "./documentFile";

/** A pause in typing before the file is written. */
export const AUTOSAVE_MS = 500;

/**
 * How long the page may take to hand over its text. Long, because nothing
 * here waits on it but the write itself, and a large document on a busy
 * machine takes seconds; giving up means writing text older than the screen.
 */
const FLUSH_MS = 20_000;
/** Between asks, while the page is still loading the document it has edits to. */
const ASK_AGAIN_MS = 100;
/** A page that keeps answering is getting there, so it gets this many times as long. */
const ANSWERING_PATIENCE = 15;

export type SessionStatus =
    | { kind: "ok" }
    /** The file and the editor have both changed; nothing is written until the reader picks. */
    | { kind: "conflict" }
    /** The file is gone. Edits are kept as a draft, and the path is not recreated. */
    | { kind: "missing" }
    | { kind: "failed"; reason: string };

/** Unsaved text, and the file's text it was typed over (null when that is not known). */
export interface Draft { text: string; base: string | null }

/** Unsaved text kept outside the file, for a pane that closes before it can be written. */
export interface DraftStore {
    load(): Draft | null;
    save(draft: Draft): void;
    clear(): void;
}

type SessionMessage = Extract<ToExtensionMessage, { type: "ready" | "update" | "frontmatterUpdate" | "flushResult" }>;

export interface SessionHost {
    file: DocumentFile;
    draft: DraftStore;
    post(message: ToWebviewMessage): void;
    onStatus(status: SessionStatus): void;
    flushTimeoutMs?: number;
}

const KEY = "document";

export class DocumentSession {
    private readonly flushes: SaveFlushController<string>;
    /** The text last read from the file or written to it: what a write is made against. */
    private base: string;
    /** The document as the editor holds it, frontmatter included. */
    private text: string;
    private frontmatter: string;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private status: SessionStatus = { kind: "ok" };
    /** What the file held when the reader was last told about it. */
    private seen: string | null = null;
    /** The text the file's own last replaced on the page, and the version the page had it under. */
    private replaced: { text: string; version: number } | null = null;
    private pageReady = false;
    /** The page let a flush time out and has said nothing since. */
    private pageSilent = false;
    private readonly flushMs: number;
    /** The page's last answer left out edits it is still holding. */
    private pageOwes = false;
    private draftKept = true;
    private work: Promise<void> = Promise.resolve();
    readonly readOnly: boolean;

    constructor(private readonly host: SessionHost, initial: string) {
        this.flushes = new SaveFlushController(this.flushMs = host.flushTimeoutMs ?? FLUSH_MS);
        this.base = initial;
        this.text = initial;
        this.readOnly = !host.file.writable();
        const draft = this.readOnly ? null : host.draft.load();
        if (draft && draft.text !== initial && draft.text !== draft.base) {
            // Words from a pane that closed before it could write them. Over
            // the text they were typed on they are an edit like any other,
            // saved once the page is up; over anything else, both have changed.
            this.text = draft.text;
            if (draft.base !== initial) {
                // The base stays the draft's own: the file's text is not one the
                // reader has seen these words against, and the next draft says so.
                this.base = draft.base ?? "";
                this.seen = initial;
                this.status = { kind: "conflict" };
            }
        } else if (draft) {
            host.draft.clear();
        }
        this.frontmatter = extractFrontmatter(this.text).frontmatter;
    }

    get current(): SessionStatus { return this.status; }
    /** Whether text that could not be written is safe somewhere else. */
    get hasDraft(): boolean { return this.draftKept; }
    get editorText(): string { return this.text; }
    get diskText(): string { return this.seen ?? this.base; }
    get dirty(): boolean { return this.text !== this.base; }

    /** Take a message from the page. False when it is not this session's to answer. */
    receive(message: ToExtensionMessage, reveal?: { line: number; column?: number }): message is SessionMessage {
        this.pageSilent = false;
        switch (message.type) {
            case "ready": {
                this.flushes.resetWebviewBaseline(KEY);
                this.pageReady = true;
                this.replaced = null;
                const { frontmatter, body } = extractFrontmatter(this.text);
                this.host.post({
                    type: "init", content: body, frontmatter,
                    lineOffset: lineBreaks(frontmatter),
                    syncVersion: this.flushes.currentVersion(KEY),
                    ...(reveal ? { scrollToLine: reveal.line, scrollToColumn: reveal.column } : {}),
                });
                this.host.onStatus(this.status);
                this.saveSoon();
                return true;
            }
            case "update":
                if (!this.flushes.isAdmissibleBase(KEY, message.baseSyncVersion)) {
                    this.typedOverReplaced(message.baseSyncVersion, ({ frontmatter }) => frontmatter + message.content);
                } else if (this.flushes.claimSeq(KEY, message.seq)) {
                    this.adopt(this.frontmatter + message.content);
                }
                return true;
            case "frontmatterUpdate":
                if (this.flushes.isAdmissibleBase(KEY, message.baseSyncVersion)) {
                    const { body } = extractFrontmatter(this.text);
                    this.frontmatter = message.frontmatter;
                    this.adopt(message.frontmatter + body);
                } else {
                    this.typedOverReplaced(message.baseSyncVersion, ({ body }) => message.frontmatter + body);
                }
                return true;
            case "flushResult":
                this.pageOwes = message.owesEdits === true;
                if (!this.flushes.resolveFlush(message.id, message)) {
                    this.host.post({ type: "flushAck", id: message.id, applied: false });
                    // What was put off when it went unanswered.
                    void this.diskChanged();
                }
                return true;
            default:
                return false;
        }
    }

    /** Write now, with whatever the page holds this instant. */
    save(): Promise<void> {
        return this.queue(async () => {
            await this.pullFromPage();
            this.write();
        });
    }

    /** The file may have changed. Safe to call for any reason, including our own write. */
    diskChanged(): Promise<void> {
        return this.queue(async () => {
            const disk = this.host.file.read();
            if (disk.kind === "text" && disk.text === this.base && this.status.kind === "ok") { return; }
            const whole = await this.pullFromPage();
            // Showing the file's new text now would drop whatever the page is
            // holding. It says so when it can, and this is asked again then.
            if (!whole && !this.dirty && this.host.file.read().kind === "text") { return; }
            if (this.reconcile()) { this.saveSoon(); }
        });
    }

    /** The reader's answer to a conflict. */
    resolve(answer: "reload" | "keep"): Promise<void> {
        return this.queue(async () => {
            if (this.status.kind !== "conflict") { return; }
            await this.pullFromPage();
            const disk = this.host.file.read();
            if (disk.kind !== "text") { this.reconcile(); return; }
            if (answer === "reload") {
                this.takeDisk(disk.text);
                return;
            }
            // The answer was given about the text the reader was shown. If the
            // file has moved again since, it is a new question.
            if (this.seen !== null && disk.text !== this.seen) {
                this.seen = disk.text;
                this.host.onStatus(this.status);
                return;
            }
            this.base = disk.text;
            this.seen = null;
            this.setStatus({ kind: "ok" });
            this.write();
        });
    }

    /**
     * Save what can be saved, before the page goes. Whatever stops a write has
     * already kept the text as a draft. False when the page did not hand over
     * all it holds, so what is saved may be older than the screen.
     */
    async close(): Promise<boolean> {
        let whole = false;
        await this.queue(async () => {
            // The last chance, so even a page that has gone quiet is asked.
            this.pageSilent = false;
            whole = await this.pullFromPage();
            this.write();
        });
        clearTimeout(this.timer);
        return whole;
    }

    /** The page is gone, and whatever it held with it: stop waiting for it. */
    pageLost(): void {
        this.pageReady = false;
        this.flushes.failFlushes(KEY);
    }

    // ── internals ──────────────────────────────────────────────────────────

    /** One operation at a time: each reads the disk and then acts on what it read. */
    private queue(run: () => Promise<void>): Promise<void> {
        const next = this.work.then(run);
        this.work = next.catch(() => undefined);
        return next;
    }

    /** Take all the page's text, waiting while it says it holds more. False when it did not hand it over. */
    private async pullFromPage(): Promise<boolean> {
        const giveUp = Date.now() + this.flushMs * ANSWERING_PATIENCE;
        for (;;) {
            if (!this.pageReady || this.readOnly) { return true; }
            if (this.pageSilent) { return false; }
            const answered = await this.askPage();
            if (answered && !this.pageOwes) { return true; }
            if (!answered || Date.now() > giveUp) { return !this.pageReady; }
            await new Promise((resolve) => { setTimeout(resolve, ASK_AGAIN_MS); });
        }
    }

    private async askPage(): Promise<boolean> {
        this.pageOwes = false;
        this.pageSilent = true;
        let answered = false;
        const [content] = await this.flushes.flushPendingEdit(
            KEY,
            (id) => this.host.post({ type: "flushSave", id }),
            (body) => { answered = true; return Promise.resolve([body]); },
            (id, applied) => this.host.post({ type: "flushAck", id, applied }),
        );
        if (content !== undefined) { this.adopt(this.frontmatter + content, false); }
        return answered;
    }

    /**
     * An edit made just before the page heard that the file had changed. The
     * file's new text is already on its way there, so nothing is sent again;
     * but if the edit holds words the replaced text did not, both sides have
     * changed, and the reader is asked with their own text back on screen.
     */
    private typedOverReplaced(version: number, edited: (was: { frontmatter: string; body: string }) => string): void {
        if (this.readOnly || this.replaced?.version !== version) { return; }
        const was = this.replaced.text;
        // The page may have sent several before it heard, one for the body and one for the frontmatter among them.
        const more = this.status.kind === "conflict" && this.base === was;
        const text = edited(extractFrontmatter(more ? this.text : was));
        if (!more) {
            if (text === was || text === this.base || this.dirty || this.status.kind !== "ok") { return; }
            this.seen = this.base;
            this.base = was;
        }
        this.text = text;
        this.frontmatter = extractFrontmatter(text).frontmatter;
        this.keepDraft();
        this.flushes.bumpVersion(KEY);
        this.pushDocument();
        this.setStatus({ kind: "conflict" });
    }

    private adopt(text: string, schedule = true): void {
        if (this.readOnly) { return; }
        this.text = text;
        if (this.status.kind !== "ok") {
            // Nothing may be written, so the draft is the only copy.
            if (this.dirty) { this.keepDraft(); }
            // Taken back: there may be nothing left to settle.
            else if (schedule) { this.settleSoon(); }
            return;
        }
        if (schedule) { this.saveSoon(); }
    }

    private saveSoon(): void {
        if (this.status.kind !== "ok" || this.readOnly || !this.dirty) { return; }
        this.settleSoon();
    }

    private settleSoon(): void {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => { void this.save(); }, AUTOSAVE_MS);
    }

    private keepDraft(): void {
        // The disk that refused the file may refuse this too, and the reader
        // has to hear about the first either way.
        let kept = true;
        try { this.host.draft.save({ text: this.text, base: this.base }); } catch { kept = false; }
        const same = kept === this.draftKept;
        this.draftKept = kept;
        if (!same && this.status.kind !== "ok") { this.host.onStatus(this.status); }
    }

    private write(): void {
        clearTimeout(this.timer);
        // With nothing edited there can still be a failure, and its draft, to clear.
        if (this.readOnly || (!this.dirty && this.status.kind === "ok")) { return; }
        if (!this.reconcile() || !this.dirty) { return; }
        try {
            // Asked every time: the write replaces the file, which a file made
            // read-only since it was opened would not itself refuse.
            if (!this.host.file.writable()) { throw new Error("you do not have permission to change this file"); }
            this.host.file.write(this.text);
        } catch (err) {
            this.keepDraft();
            this.setStatus({ kind: "failed", reason: err instanceof Error ? err.message : String(err) });
            return;
        }
        this.base = this.text;
        this.host.draft.clear();
        this.setStatus({ kind: "ok" });
    }

    /** Judge the file against what we last knew. True when the editor's text may be written. */
    private reconcile(): boolean {
        const disk = this.host.file.read();
        if (disk.kind !== "text") {
            // Unedited text too: with the file gone, this is the only copy.
            if (!this.readOnly) { this.keepDraft(); }
            this.setStatus(disk.kind === "missing" ? { kind: "missing" } : { kind: "failed", reason: disk.reason });
            return false;
        }
        if (disk.text === this.text) {
            this.base = disk.text;
            this.seen = null;
            this.host.draft.clear();
            this.setStatus({ kind: "ok" });
            return true;
        }
        if (this.status.kind !== "conflict" && disk.text === this.base) {
            // The file is as we left it: back after a delete, or writable again.
            this.setStatus({ kind: "ok" });
            return true;
        }
        if (!this.dirty) {
            this.takeDisk(disk.text);
            return true;
        }
        this.seen = disk.text;
        this.keepDraft();
        this.setStatus({ kind: "conflict" });
        return false;
    }

    private takeDisk(text: string): void {
        clearTimeout(this.timer);
        this.replaced = { text: this.text, version: this.flushes.currentVersion(KEY) };
        this.base = text;
        this.text = text;
        this.seen = null;
        this.frontmatter = extractFrontmatter(text).frontmatter;
        this.host.draft.clear();
        // Synchronously, so an update already in flight reads as stale.
        this.flushes.bumpVersion(KEY);
        this.pushDocument();
        this.setStatus({ kind: "ok" });
    }

    private pushDocument(): void {
        const { frontmatter, body } = extractFrontmatter(this.text);
        this.host.post({
            type: "externalUpdate", content: body, frontmatter,
            lineOffset: lineBreaks(frontmatter),
            syncVersion: this.flushes.currentVersion(KEY),
        });
    }

    private setStatus(status: SessionStatus): void {
        const same = JSON.stringify(status) === JSON.stringify(this.status);
        this.status = status;
        if (!same) { this.host.onStatus(status); }
    }
}

function lineBreaks(text: string): number {
    return text.split("\n").length - 1;
}
