import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToPage } from "../src/bridge";
import { ask } from "../src/claims";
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
async function openPane(file: string) {
    const posted: Posted[] = [];
    const loaded: string[] = [];
    let body = "", version = 0, seq = 0, title = "";
    let handlers!: PageHandlers;
    let onColors!: (colors: { background: number[] }) => void;
    let onKey!: (event: RendererKey) => boolean | void;
    const send = (message: unknown): void => handlers.onMessage("birta", JSON.stringify(message));
    const renderer: Renderer = {
        createRoot: (options) => {
            onKey = options.onKey;
            onColors = options.onColors;
            return { info: { colors: { background: [16, 16, 16] } }, render: () => undefined, setTitle: (t) => { title = t; }, setClipboard: () => undefined, setResume: () => undefined, stop: () => undefined };
        },
        createPage: (options) => {
            handlers = options;
            loaded.push(options.src);
            return {
                cdp: (_method, params) => {
                    const source = String(params?.expression ?? "");
                    const message = JSON.parse(source.slice("window.postMessage(".length, source.lastIndexOf(", location.origin)"))) as Posted;
                    posted.push(message);
                    if (message.type === "init" || message.type === "externalUpdate") { body = String(message.content); version = Number(message.syncVersion); }
                    if (message.type === "flushSave") { send({ type: "flushResult", id: message.id, content: body, baseSyncVersion: version, seq: ++seq }); }
                    return Promise.resolve({});
                },
                loadURL: (url) => { loaded.push(url); setTimeout(() => send({ type: "ready" }), 0); },
                close: () => undefined,
            };
        },
        show: () => undefined,
    };
    const started = await Pane.start({
        renderer, modDir: dir, stateDir: path.join(dir, "s"), keys: new PaneKeys([], new Set(), true),
        launcher: { pid: 1, command: [], cwd: dir }, log: () => undefined,
    }, { file });
    if (!("pane" in started)) { throw new Error("already open"); }
    send({ type: "ready" });
    return {
        pane: started.pane, posted, loaded, send,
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
        const boot = JSON.parse(new URL(p.loaded[0]).searchParams.get("boot")!) as { theme: unknown };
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
});
