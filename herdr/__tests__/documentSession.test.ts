import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToWebviewMessage } from "../../shared/messages";
import type { DiskRead } from "../src/documentFile";
import { AUTOSAVE_MS, DocumentSession, type Draft, type SessionStatus } from "../src/documentSession";

/** A page that answers a flush with what it holds, as the real editor does. */
function setup(initial: string, options: { draft?: Draft; writable?: boolean; answersFlush?: boolean; patience?: number } = {}) {
    let disk: DiskRead = { kind: "text", text: initial };
    let draft: Draft | null = options.draft ?? null;
    let seq = 0;
    let version = 0;
    let body = "";
    const writes: string[] = [];
    const posted: ToWebviewMessage[] = [];
    const statuses: SessionStatus[] = [];
    let failWrite = false;
    let failDraft = false;
    let owes = 0;
    let writable = options.writable ?? true;
    const session: DocumentSession = new DocumentSession({
        file: {
            read: () => disk,
            write: (text) => {
                if (failWrite) { throw new Error("disk full"); }
                writes.push(text);
                disk = { kind: "text", text };
            },
            writable: () => writable,
        },
        draft: { load: () => draft, save: (t) => { if (failDraft) { throw new Error("disk full"); } draft = t; }, clear: () => { draft = null; } },
        flushTimeoutMs: options.patience ?? 50,
        onStatus: (s) => statuses.push(s),
        post: (m) => {
            posted.push(m);
            if (m.type === "init" || m.type === "externalUpdate") { body = m.content; version = m.syncVersion; }
            if (m.type === "flushSave" && options.answersFlush !== false) {
                const late = owes > 0;
                if (late) { owes--; }
                session.receive({ type: "flushResult", id: m.id, content: late ? initial : body, baseSyncVersion: version, seq: ++seq, ...(late ? { owesEdits: true } : {}) });
            }
        },
    }, initial);
    session.receive({ type: "ready" });
    return {
        session, writes, posted, statuses,
        body: () => body,
        draft: () => draft && draft.text,
        /** Typed and posted. */
        type: (text: string) => {
            body = text;
            session.receive({ type: "update", content: text, baseSyncVersion: version, seq: ++seq });
        },
        /** Typed, and still inside the page's own throttle. */
        typeUnposted: (text: string) => { body = text; },
        staleUpdate: (text: string, base: number) => session.receive({ type: "update", content: text, baseSyncVersion: base, seq: ++seq }),
        setDisk: (d: DiskRead | string) => { disk = typeof d === "string" ? { kind: "text", text: d } : d; },
        setWritable: (v: boolean) => { writable = v; },
        failDrafts: () => { failDraft = true; },
        /** The next `n` answers leave out what was typed: the document is still loading. */
        owe: (n: number) => { owes = n; },
        failWrites: (v: boolean) => { failWrite = v; },
    };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("DocumentSession", () => {
    it("writes nothing when nothing was edited", async () => {
        const t = setup("# A\n");
        await t.session.save();
        await t.session.diskChanged();
        await t.session.close();
        expect(t.writes).toEqual([]);
    });

    it("saves after a pause in typing and keeps the frontmatter", async () => {
        const t = setup("---\ntitle: A\n---\n\nold\n");
        t.type(t.body().replace("old", "new"));
        expect(t.writes).toEqual([]);
        await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
        expect(t.writes).toEqual(["---\ntitle: A\n---\n\nnew\n"]);
    });

    it("saves a keystroke the page had not posted when the pane closes", async () => {
        const t = setup("a\n");
        t.typeUnposted("ab\n");
        await t.session.close();
        expect(t.writes).toEqual(["ab\n"]);
        expect(t.draft()).toBeNull();
    });

    it("saves what it holds when the page never answers a flush", async () => {
        const t = setup("---\ntitle: A\n---\n\na\n", { answersFlush: false });
        t.type(t.body().replace("a", "ab"));
        const closing = t.session.close();
        await vi.advanceTimersByTimeAsync(100);
        await closing;
        expect(t.writes).toEqual(["---\ntitle: A\n---\n\nab\n"]);
    });

    it("shows an outside change when there is nothing to lose", async () => {
        const t = setup("a\n");
        t.setDisk("agent\n");
        await t.session.diskChanged();
        expect(t.body()).toBe("agent\n");
        expect(t.writes).toEqual([]);
    });

    it("asks about words typed just before the page heard of an outside change", async () => {
        const t = setup("a\n");
        t.setDisk("agent\n");
        await t.session.diskChanged();
        t.staleUpdate("a t\n", 0);
        t.staleUpdate("a ty\n", 0);
        expect(t.session.current.kind).toBe("conflict");
        expect(t.body()).toBe("a ty\n");
        expect(t.draft()).toBe("a ty\n");
        await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
        expect(t.writes).toEqual([]);
        await t.session.resolve("keep");
        expect(t.writes).toEqual(["a ty\n"]);
    });

    it("keeps both when the body and the frontmatter were edited just before it heard", async () => {
        const t = setup("---\ntitle: x\n---\na\n");
        t.setDisk("agent\n");
        await t.session.diskChanged();
        t.staleUpdate("a typed\n", 0);
        t.session.receive({ type: "frontmatterUpdate", frontmatter: "---\ntitle: y\n---\n", baseSyncVersion: 0 });
        expect(t.session.editorText).toBe("---\ntitle: y\n---\na typed\n");
    });

    it("sends nothing again for a late update that holds no new words", async () => {
        const t = setup("a\n");
        t.setDisk("agent\n");
        await t.session.diskChanged();
        const sent = t.posted.length;
        t.staleUpdate("a\n", 0);
        expect(t.posted).toHaveLength(sent);
        expect(t.session.editorText).toBe("agent\n");
        expect(t.session.current.kind).toBe("ok");
    });

    it("forgets a failed save, and its draft, once the words are taken back", async () => {
        const t = setup("a\n");
        t.failWrites(true);
        t.type("a oops\n");
        await t.session.save();
        expect(t.draft()).toBe("a oops\n");
        t.type("a\n");
        await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
        expect(t.session.current.kind).toBe("ok");
        expect(t.draft()).toBeNull();
        expect(t.writes).toEqual([]);
    });

    it("counts an unposted keystroke as an edit when the file changes", async () => {
        const t = setup("a\n");
        t.typeUnposted("ab\n");
        t.setDisk("agent\n");
        await t.session.diskChanged();
        expect(t.session.current.kind).toBe("conflict");
        expect(t.body()).toBe("ab\n");
        expect(t.draft()).toBe("ab\n");
    });

    it("finds an outside change at save time, with no change event", async () => {
        const t = setup("a\n");
        t.type("ab\n");
        t.setDisk("agent\n");
        await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
        expect(t.writes).toEqual([]);
        expect(t.session.current.kind).toBe("conflict");
    });

    it("writes nothing during a conflict, and either answer ends it", async () => {
        for (const answer of ["keep", "reload"] as const) {
            const t = setup("a\n");
            t.type("ab\n");
            t.setDisk("agent\n");
            await t.session.diskChanged();
            t.type("abc\n");
            await t.session.save();
            expect(t.writes).toEqual([]);
            await t.session.resolve(answer);
            expect(t.session.current.kind).toBe("ok");
            expect(t.writes).toEqual(answer === "keep" ? ["abc\n"] : []);
            expect(t.body()).toBe(answer === "keep" ? "abc\n" : "agent\n");
            expect(t.draft()).toBeNull();
        }
    });

    it("asks again when the file moved after the reader was shown the conflict", async () => {
        const t = setup("a\n");
        t.type("ab\n");
        t.setDisk("agent 1\n");
        await t.session.diskChanged();
        t.setDisk("agent 2\n");
        await t.session.resolve("keep");
        expect(t.writes).toEqual([]);
        expect(t.session.current.kind).toBe("conflict");
        expect(t.session.diskText).toBe("agent 2\n");
    });

    it("does not recreate a deleted file, and saves once it is back", async () => {
        const t = setup("a\n");
        t.type("ab\n");
        t.setDisk({ kind: "missing" });
        await t.session.save();
        expect(t.writes).toEqual([]);
        expect(t.session.current.kind).toBe("missing");
        expect(t.draft()).toBe("ab\n");
        t.setDisk("a\n");
        await t.session.diskChanged();
        await t.session.save();
        expect(t.writes).toEqual(["ab\n"]);
        expect(t.session.current.kind).toBe("ok");
    });

    it("keeps a draft when a write fails, and retries on the next save", async () => {
        const t = setup("a\n");
        t.failWrites(true);
        t.type("ab\n");
        await t.session.save();
        expect(t.session.current).toEqual({ kind: "failed", reason: "disk full" });
        expect(t.draft()).toBe("ab\n");
        t.failWrites(false);
        await t.session.save();
        expect(t.writes).toEqual(["ab\n"]);
        expect(t.draft()).toBeNull();
    });

    it("asks about a leftover draft when the file has changed since", async () => {
        const t = setup("a\n", { draft: { text: "a draft\n", base: "older\n" } });
        expect(t.body()).toBe("a draft\n");
        expect(t.session.current.kind).toBe("conflict");
        await t.session.save();
        expect(t.writes).toEqual([]);
        await t.session.resolve("keep");
        expect(t.writes).toEqual(["a draft\n"]);
    });

    it("never writes a read-only document", async () => {
        const t = setup("a\n", { writable: false });
        t.type("ab\n");
        await t.session.close();
        expect(t.writes).toEqual([]);
        expect(t.draft()).toBeNull();
    });

    it("saves a leftover draft over the text it was typed on", async () => {
        const t = setup("a\n", { draft: { text: "ab\n", base: "a\n" } });
        expect(t.body()).toBe("ab\n");
        expect(t.session.current.kind).toBe("ok");
        await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
        expect(t.writes).toEqual(["ab\n"]);
        expect(t.draft()).toBeNull();
    });

    it("does not offer the old text of a file nobody edited here", async () => {
        const t = setup("a\n");
        t.setDisk({ kind: "missing" });
        await t.session.diskChanged();
        await t.session.close();
        const again = setup("new\n", { draft: { text: "a\n", base: "a\n" } });
        expect(again.session.current.kind).toBe("ok");
        expect(again.body()).toBe("new\n");
        expect(again.draft()).toBeNull();
    });

    it("saves what was typed while the file was gone, once it is back", async () => {
        const t = setup("a\n");
        t.setDisk({ kind: "missing" });
        await t.session.diskChanged();
        t.type("ab\n");
        t.setDisk("a\n");
        await t.session.diskChanged();
        await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10);
        expect(t.writes).toEqual(["ab\n"]);
    });

    it("does not write a file made read-only since it was opened", async () => {
        const t = setup("a\n");
        t.setWritable(false);
        t.type("ab\n");
        await t.session.save();
        expect(t.writes).toEqual([]);
        expect(t.session.current.kind).toBe("failed");
        expect(t.draft()).toBe("ab\n");
    });

    it("keeps a draft of words typed during a conflict", async () => {
        const t = setup("a\n");
        t.type("ab\n");
        t.setDisk("agent\n");
        await t.session.diskChanged();
        t.type("abc\n");
        expect(t.draft()).toBe("abc\n");
    });

    it("takes the newest of two updates that arrive out of order, and a frontmatter edit", async () => {
        const t = setup("---\nt: 1\n---\n\na\n");
        t.session.receive({ type: "update", content: "new\n", baseSyncVersion: 0, seq: 5 });
        t.session.receive({ type: "update", content: "old\n", baseSyncVersion: 0, seq: 4 });
        expect(t.session.editorText).toContain("new");
        t.session.receive({ type: "frontmatterUpdate", frontmatter: "---\nt: 2\n---\n\n", baseSyncVersion: 0 });
        expect(t.session.editorText).toBe("---\nt: 2\n---\n\nnew\n");
    });

    it("waits, on close, for words the page is still holding", async () => {
        const t = setup("a\n", { patience: 2000 });
        t.typeUnposted("ab\n");
        t.owe(3);
        const closing = t.session.close();
        await vi.advanceTimersByTimeAsync(1000);
        expect(await closing).toBe(true);
        expect(t.writes).toEqual(["ab\n"]);
    });

    it("says so when the page never hands its text over", async () => {
        const t = setup("a\n", { answersFlush: false });
        const closing = t.session.close();
        await vi.advanceTimersByTimeAsync(100);
        expect(await closing).toBe(false);
    });

    it("says a save failed when the draft cannot be kept either", async () => {
        const t = setup("a\n");
        t.failWrites(true);
        t.failDrafts();
        t.type("ab\n");
        await t.session.save();
        expect(t.session.current.kind).toBe("failed");
        expect(t.session.hasDraft).toBe(false);
    });

    it("does not show the file's new text over words a silent page may be holding", async () => {
        const t = setup("a\n", { answersFlush: false });
        t.setDisk("agent\n");
        const asked = t.session.diskChanged();
        await vi.advanceTimersByTimeAsync(100);
        await asked;
        expect(t.posted.some((m) => m.type === "externalUpdate")).toBe(false);
        // It answers at last, and it had been typed in.
        t.type("mine\n");
        await vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 200);
        expect(t.session.current.kind).toBe("conflict");
        expect(t.writes).toEqual([]);
    });

    it("stops waiting for a page that has gone", async () => {
        const t = setup("a\n", { answersFlush: false, patience: 60_000 });
        const closing = t.session.close();
        await vi.advanceTimersByTimeAsync(0);
        t.session.pageLost();
        expect(await closing).toBe(true);
    });

    it("tells the reader when a draft that was kept no longer can be", async () => {
        const t = setup("a\n");
        t.failWrites(true);
        t.type("ab\n");
        await t.session.save();
        const told = t.statuses.length;
        t.failDrafts();
        t.type("abc\n");
        expect(t.statuses.length).toBe(told + 1);
        expect(t.session.hasDraft).toBe(false);
    });
});
