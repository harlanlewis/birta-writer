import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToPage } from "../src/bridge";
import { ask } from "../src/claims";
import { AUTOSAVE_MS } from "../src/documentSession";
import { PaneKeys } from "../src/keys";
import { documentClaim } from "../src/opener";
import { Pane } from "../src/pane";
import type { PageHandlers, Renderer, RendererKey } from "../src/renderer";

interface Posted { type: string; [key: string]: unknown }

let dir: string;
let exit: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "bf-")));
    exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
});
afterEach(() => {
    exit.mockRestore();
    for (const signal of ["SIGHUP", "SIGTERM", "SIGINT"]) { process.removeAllListeners(signal); }
    fs.rmSync(dir, { recursive: true, force: true });
});
const put = (name: string, text: string): string => { fs.writeFileSync(path.join(dir, name), text); return path.join(dir, name); };

/** A page that holds text and answers a flush, over the calls a pane makes of the renderer. */
async function openPane(file: string, beforeReady = (): void => undefined, flushTimeoutMs?: number) {
    const posted: Posted[] = [];
    const loaded: string[] = [];
    let body = "", version = 0, seq = 0, title = "";
    let handlers!: PageHandlers;
    let onColors!: (colors: { background: number[] }) => void;
    let onFocus!: (focused: boolean) => void;
    let onKey!: (event: RendererKey) => boolean | void;
    let elsewhere: string | null = null;
    let origin = "", clipboard = "", pages = 0;
    let slow = 0;
    const closed: number[] = [];
    const cdpKeys: Record<string, unknown>[] = [];
    const say = (to: PageHandlers, from: string, message: unknown): void => to.onMessage("birta", { origin: from, json: JSON.stringify(message) });
    const send = (message: unknown): void => say(handlers, origin, message);
    const renderer: Renderer = {
        createRoot: (options) => {
            onKey = options.onKey;
            onColors = options.onColors;
            onFocus = options.onFocus;
            return { info: { colors: { background: [16, 16, 16] } }, render: () => undefined, setTitle: (t) => { title = t; }, setClipboard: (t) => { clipboard = t; }, setResume: () => undefined, stop: () => undefined };
        },
        createPage: (options) => {
            const own = options, id = ++pages;
            handlers = options;
            origin = new URL(options.src).origin;
            seq = 0;
            loaded.push(options.src);
            // The first page's "ready" is sent by hand, once the pane is up.
            if (id > 1) { setTimeout(() => say(own, origin, { type: "ready" }), 0); }
            return {
                cdp: (method, params) => {
                    if (method !== "Runtime.evaluate") { cdpKeys.push(params ?? {}); return Promise.resolve({}); }
                    const window = { postMessage: (message: Posted) => {
                        posted.push(message);
                        if (message.type === "init" || message.type === "externalUpdate") { body = String(message.content); version = Number(message.syncVersion); }
                        if (message.type === "flushSave") {
                            const answer = { type: "flushResult", id: message.id, content: body, baseSyncVersion: version, seq: ++seq };
                            if (slow) { setTimeout(() => say(own, origin, answer), slow); } else { say(own, origin, answer); }
                        }
                    } };
                    new Function("window", "location", String(params?.expression))(window, { origin: elsewhere ?? origin });
                    return Promise.resolve({});
                },
                close: () => { closed.push(id); },
            };
        },
        show: () => undefined,
    };
    const started = await Pane.start({ flushTimeoutMs,
        renderer, modDir: dir, stateDir: path.join(dir, "s"), keys: new PaneKeys([], new Set(["cmd+b", "cmd+c"]), true),
        launcher: { pid: 1, command: [], cwd: dir }, log: () => undefined,
    }, { file });
    if (!("pane" in started)) { throw new Error("already open"); }
    beforeReady();
    send({ type: "ready" });
    return {
        pane: started.pane, posted, loaded, send, closed, cdpKeys,
        handlers: () => handlers,
        /** The page has gone to another site. */
        navigate: (to: string | null) => { elsewhere = to; },
        /** The page takes this long to hand its text over. */
        slowDown: (ms: number) => { slow = ms; },
        clipboard: () => clipboard,
        blur: () => onFocus(false),
        title: () => title,
        colors: (background: number[]) => onColors({ background }),
        key: (key: string, mods: Partial<RendererKey["mods"]>) =>
            onKey({ key, kind: "press", mods: { shift: false, alt: false, ctrl: false, super: false, ...mods } }),
        type: (text: string) => { body = text; send({ type: "update", content: text, baseSyncVersion: version, seq: ++seq }); },
        typeUnposted: (text: string) => { body = text; },
        bar: () => (posted.filter((m) => m.type === "paneBar").at(-1) as unknown as Extract<ToPage, { type: "paneBar" }>).bar,
    };
}

describe("a pane", () => {
    it("asks in the bar when both sides changed, and does what is picked", async () => {
        const file = put("a.md", "a\n");
        const p = await openPane(file);
        expect(p.bar()).toBeNull();
        fs.writeFileSync(file, "agent\n");
        p.type("mine\n");
        await vi.waitFor(() => expect(p.bar()?.actions.map((a) => a.id)).toEqual(["reload", "keep", "compare"]));
        expect(p.title()).toBe("a.md (changed on disk)");
        p.send({ type: "paneAction", id: "keep" });
        await vi.waitFor(() => expect(fs.readFileSync(file, "utf8")).toBe("mine\n"));
        expect(p.bar()).toBeNull();
        await p.pane.close();
    });

    it("follows a link to a document in place, and saves the one it leaves", async () => {
        const file = put("a.md", "a\n"); const next = put("b.md", "# B\n");
        const p = await openPane(file);
        p.typeUnposted("typed\n");
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(p.title()).toBe("b.md"));
        expect(p.loaded).toHaveLength(2);
        expect(fs.readFileSync(file, "utf8")).toBe("typed\n");
        expect(await ask(path.join(dir, "s"), documentClaim(file), { file })).toBeNull();
        expect(await ask(path.join(dir, "s"), documentClaim(next), { file: next })).not.toBeNull();
        await p.pane.close();
    });

    it("says why a link went nowhere, and stays where it is", async () => {
        const p = await openPane(put("a.md", "a\n"));
        p.send({ type: "openFile", path: "gone.md" });
        await vi.waitFor(() => expect(p.bar()?.text).toContain("gone.md"));
        p.send({ type: "openUrl", url: "file:///etc/hosts" });
        expect(p.bar()?.text).toContain("not a web address");
        p.send({ type: "paneAction", id: "dismiss" });
        expect(p.bar()).toBeNull();
        expect(p.title()).toBe("a.md");
        await p.pane.close();
    });

    it("saves what the page still holds before it exits", async () => {
        const file = put("a.md", "a\n");
        const p = await openPane(file);
        p.typeUnposted("last words\n");
        process.emit("SIGTERM");
        await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
        expect(fs.readFileSync(file, "utf8")).toBe("last words\n");
    });

    it("opens in the terminal's light or dark, and follows a change", async () => {
        const p = await openPane(put("a.md", "a\n"));
        const boot = JSON.parse(new URLSearchParams(new URL(p.loaded[0]).hash.slice(1)).get("boot")!) as { theme: unknown };
        expect(boot.theme).toEqual({ dark: true, background: "rgb(16 16 16)" });
        p.colors([250, 250, 250]);
        expect(p.posted.at(-1)).toEqual({ type: "paneTheme", theme: { dark: false, background: "rgb(250 250 250)" } });
        await p.pane.close();
    });

    it("saves at once on Cmd+S and on Ctrl+S", async () => {
        const file = put("a.md", "a\n");
        const p = await openPane(file);
        for (const mod of ["super", "ctrl"] as const) {
            p.typeUnposted(`${mod}\n`);
            expect(p.key("s", { [mod]: true })).toBe(true);
            await vi.waitFor(() => expect(fs.readFileSync(file, "utf8")).toBe(`${mod}\n`));
        }
        await p.pane.close();
    });

    it("never lets the page of one document reach the file of another", async () => {
        const file = put("a.md", "a\n"); const next = put("b.md", "b\n");
        const p = await openPane(file);
        const first = p.handlers();
        const origin = new URL(p.loaded[0]).origin;
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(p.title()).toBe("b.md"));
        first.onMessage("birta", { origin, json: JSON.stringify({ type: "update", content: "a typed\n", baseSyncVersion: 0, seq: 1 }) });
        // Past the pause that would have saved it.
        await new Promise((resolve) => { setTimeout(resolve, AUTOSAVE_MS + 100); });
        await p.pane.close();
        expect([file, next].map((f) => fs.readFileSync(f, "utf8"))).toEqual(["a\n", "b\n"]);
        expect(p.closed[0]).toBe(1);
    });

    it("answers two opens at once in order, and lets go of the one in between", async () => {
        const p = await openPane(put("a.md", "a\n"));
        const b = put("b.md", "b\n"), c = put("c.md", "c\n");
        p.pane.requested({ file: b });
        p.pane.requested({ file: c });
        await vi.waitFor(() => expect(p.title()).toBe("c.md"));
        expect(await ask(path.join(dir, "s"), documentClaim(b), { file: b })).toBeNull();
        p.type("c typed\n");
        await p.pane.close();
        expect([b, c].map((f) => fs.readFileSync(f, "utf8"))).toEqual(["b\n", "c typed\n"]);
    });

    it("keeps a document open while its words are saved nowhere else", async () => {
        const file = put("a.md", "a\n"); put("b.md", "b\n");
        const p = await openPane(file);
        fs.chmodSync(file, 0o444);
        const drafts = path.join(dir, "s", "drafts");
        fs.rmSync(drafts, { recursive: true, force: true });
        fs.writeFileSync(drafts, "in the way");
        p.typeUnposted("only here\n");
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(p.bar()?.text).toContain("could not be kept as a draft"));
        await new Promise((resolve) => { setTimeout(resolve, 100); });
        expect(p.posted.filter((m) => m.type === "init")).toHaveLength(1);
        fs.chmodSync(file, 0o644);
        await p.pane.close();
        expect(fs.readFileSync(file, "utf8")).toBe("only here\n");
    });

    it("can be left, by asking again once told, when its page has stopped answering", async () => {
        const file = put("a.md", "a\n"); put("b.md", "b\n");
        const p = await openPane(file, undefined, 100);
        const shown = (): unknown[] => p.posted.filter((m) => m.type === "init").map((m) => m.content);
        p.slowDown(60_000);
        // Twice before anything could be said: neither is an answer to it.
        p.send({ type: "openFile", path: "b.md" });
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(p.bar()?.text).toContain("not answering"));
        expect(p.title()).toBe("a.md (not answering)");
        await new Promise((resolve) => { setTimeout(resolve, 300); });
        expect(shown()).toEqual(["a\n"]);
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(shown()).toEqual(["a\n", "b\n"]));
        p.slowDown(0);
        await p.pane.close();
    });

    it("shows the next document however long the last one took to save", async () => {
        const file = put("a.md", "a\n"); put("b.md", "b\n");
        const p = await openPane(file);
        p.typeUnposted("slow words\n");
        p.slowDown(300);
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(p.posted.filter((m) => m.type === "init").map((m) => m.content)).toEqual(["a\n", "b\n"]), 3000);
        expect(fs.readFileSync(file, "utf8")).toBe("slow words\n");
        p.slowDown(0);
        await p.pane.close();
    });

    it("keeps what another pane set when a menu here changes something else", async () => {
        const p = await openPane(put("a.md", "a\n"));
        const settings = path.join(dir, "s", "settings.json");
        fs.writeFileSync(settings, JSON.stringify({ fontPreset: "serif" }));
        p.send({ type: "setToolbarVisible", visible: false });
        expect(JSON.parse(fs.readFileSync(settings, "utf8"))).toMatchObject({ fontPreset: "serif", toolbar: { visible: false } });
        await p.pane.close();
    });

    it("tells a page from anywhere else nothing, and takes nothing from it", async () => {
        const file = put("a.md", "secret\n");
        const p = await openPane(file);
        p.navigate("https://example.com");
        const before = p.posted.length;
        for (const origin of ["https://example.com", "null", undefined]) {
            p.handlers().onMessage("birta", { origin, json: JSON.stringify({ type: "ready" }) });
            p.handlers().onMessage("birta", { origin, json: JSON.stringify({ type: "update", content: "x\n", baseSyncVersion: 0, seq: 99 }) });
        }
        p.colors([0, 0, 0]);
        expect(p.posted).toHaveLength(before);
        p.navigate(null);
        await p.pane.close();
        expect(fs.readFileSync(file, "utf8")).toBe("secret\n");
    }, 10_000);

    it("follows a change made by another program", async () => {
        const file = put("a.md", "a\n");
        const p = await openPane(file);
        // Written again until it is seen: the system starts a watch in its own time.
        let written = 0;
        await vi.waitFor(() => {
            fs.writeFileSync(file, `agent ${++written}\n`);
            expect(p.posted.some((m) => m.type === "externalUpdate" && String(m.content).startsWith("agent"))).toBe(true);
        }, { timeout: 8000, interval: 200 });
        await p.pane.close();
    }, 10_000);

    it("notices a change made while the document was being opened", async () => {
        const file = put("a.md", "a\n");
        const p = await openPane(file, () => fs.writeFileSync(file, "agent\n"));
        await vi.waitFor(() => expect(p.posted.at(-1)).toMatchObject({ type: "externalUpdate", content: "agent\n" }));
        await p.pane.close();
    });

    it("saves when it loses focus", async () => {
        const file = put("a.md", "a\n");
        const p = await openPane(file);
        p.typeUnposted("left\n");
        p.blur();
        await vi.waitFor(() => expect(fs.readFileSync(file, "utf8")).toBe("left\n"), 400);
        await p.pane.close();
    });

    it("gives back words that could not be saved, and saves them when nothing else has changed", async () => {
        const file = put("a.md", "a\n");
        const first = await openPane(file);
        fs.chmodSync(file, 0o444);
        first.type("mine\n");
        await vi.waitFor(() => expect(first.bar()?.text).toContain("do not have permission"));
        await first.pane.close();
        expect(fs.readFileSync(file, "utf8")).toBe("a\n");
        fs.chmodSync(file, 0o644);
        const again = await openPane(file);
        expect(again.posted.find((m) => m.type === "init")).toMatchObject({ content: "mine\n" });
        expect(again.bar()).toBeNull();
        await vi.waitFor(() => expect(fs.readFileSync(file, "utf8")).toBe("mine\n"), 3000);
        await again.pane.close();
        expect(fs.readdirSync(path.join(dir, "s", "drafts"))).toEqual([]);
    });

    it("copies text, a reference with its lines, and says it cannot draw a prompt", async () => {
        const file = put("a.md", "one\ntwo\n");
        const p = await openPane(file);
        p.send({ type: "clipboardWrite", data: "words" });
        expect(p.clipboard()).toBe("words");
        p.send({ type: "copyAgentReference" });
        const { id } = p.posted.find((m) => m.type === "requestEditorContext")!;
        const at = { line: 2, column: 0 };
        p.send({ type: "editorContextResult", id, context: { selections: [{ anchor: at, active: { line: 2, column: 3 }, text: "two" }], primary: 0, isEmpty: false } });
        await vi.waitFor(() => expect(p.clipboard()).toBe(`${file}#L2\n\n\`\`\`markdown\ntwo\n\`\`\``));
        expect(p.bar()?.text).toContain("a.md#L2");
        p.send({ type: "hostPrompt", id: "h", step: { kind: "input", title: "", prompt: "" } });
        expect(p.posted.at(-1)).toEqual({ type: "hostPromptResult", id: "h", value: null, unsupported: true });
        await p.pane.close();
    });

    it("gives the page its images' address, and a Ctrl press as the Cmd one Herdr keeps", async () => {
        const p = await openPane(put("a.md", "a\n"));
        expect(p.posted.find((m) => m.type === "init")).toHaveProperty("documentBase.url");
        expect(p.key("b", { ctrl: true })).toBe(true);
        await vi.waitFor(() => expect(p.cdpKeys.map((k) => [k.type, k.key, k.modifiers])).toEqual([["rawKeyDown", "b", 4], ["keyUp", "b", 4]]));
        p.key("c", { ctrl: true });
        await vi.waitFor(() => expect(p.cdpKeys).toHaveLength(4));
        expect(p.cdpKeys[2]).toMatchObject({ key: "c", commands: ["Copy"] });
        await p.pane.close();
    });

    it("remembers a menu setting for the next document", async () => {
        const p = await openPane(put("a.md", "a\n"));
        p.send({ type: "setToolbarVisible", visible: false });
        put("b.md", "b\n");
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(p.loaded).toHaveLength(2));
        const boot = JSON.parse(new URLSearchParams(new URL(p.loaded[1]).hash.slice(1)).get("boot")!) as { settings: { toolbar: unknown } };
        expect(boot.settings.toolbar).toMatchObject({ visible: false });
        await p.pane.close();
    });

    it("says a file it may not write is read-only", async () => {
        const file = put("a.md", "a\n");
        fs.chmodSync(file, 0o444);
        const p = await openPane(file);
        expect(p.bar()?.text).toContain("Read-only");
        await p.pane.close();
    });

    it("offers the repository's files to a link field", async () => {
        execFileSync("git", ["init", "-q", dir]);
        const p = await openPane(put("a.md", "a\n"));
        put("notes.md", "n\n");
        p.send({ type: "getLinkTargetSuggestions", id: "q", query: "note" });
        await vi.waitFor(() => expect(p.posted.at(-1)).toEqual({ type: "linkTargetSuggestions", id: "q", items: [{ relative: "notes.md", rootRelative: "/notes.md" }] }));
        await p.pane.close();
    });

    it("asks every time until a conflict is settled, however often the pane is closed", async () => {
        const file = put("a.md", "a\n");
        let p = await openPane(file);
        p.type("mine\n");
        fs.writeFileSync(file, "agent\n");
        p.blur();
        await vi.waitFor(() => expect(p.bar()?.actions).toHaveLength(3));
        for (let i = 0; i < 3; i++) {
            await p.pane.close();
            p = await openPane(file);
            expect(p.bar()?.actions).toHaveLength(3);
            p.blur();
            await new Promise((resolve) => { setTimeout(resolve, AUTOSAVE_MS + 100); });
            expect(fs.readFileSync(file, "utf8")).toBe("agent\n");
        }
        put("b.md", "b\n");
        p.send({ type: "openFile", path: "b.md" });
        await vi.waitFor(() => expect(p.title()).toBe("b.md"));
        await vi.waitFor(() => expect(p.bar()?.text).toContain("a.md has changes"));
        await p.pane.close();
        expect(fs.readFileSync(file, "utf8")).toBe("agent\n");
    }, 10_000);

    it("lists files without running what a repository's config names", async () => {
        execFileSync("git", ["init", "-q", dir]);
        execFileSync("git", ["-C", dir, "config", "core.fsmonitor", `touch ${path.join(dir, "ran")}; false`]);
        const p = await openPane(put("a.md", "a\n"));
        p.send({ type: "getLinkTargetSuggestions", id: "q", query: "a" });
        await vi.waitFor(() => expect(p.posted.at(-1)?.type).toBe("linkTargetSuggestions"));
        expect(fs.existsSync(path.join(dir, "ran"))).toBe(false);
        await p.pane.close();
    });
});
