import * as fs from "fs";
import * as http from "http";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AssetServer, documentRoot, startAssetServer } from "../src/assetServer";
import { ask, claim } from "../src/claims";
import { openWeb, resolveLink } from "../src/links";
import { changeSettings, loadSettings, saveSettings } from "../src/settings";
import { parseTarget, requestedLine } from "../src/target";

let dir: string;
beforeEach(() => { dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "bh-"))); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });
const put = (name: string, text = "x"): string => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return file;
};

describe("the asset server", () => {
    let server: AssetServer;
    // Not fetch: it tidies ".." out of a path before sending it.
    const get = (url: string, target = new URL(url).pathname): Promise<{ status?: number; headers: http.IncomingHttpHeaders }> =>
        new Promise((resolve, reject) => {
            const { hostname, port } = new URL(url);
            http.get({ hostname, port, path: target }, (res) => { res.resume(); resolve({ status: res.statusCode, headers: res.headers }); }).on("error", reject);
        });
    beforeEach(async () => {
        put("mod/page.html"); put("mod/dist/webview.js"); put("secret.md");
        put("repo/.git/HEAD"); put("repo/docs/a.md"); put("repo/docs/in.png"); put("repo/top.png"); put("outside.png");
        fs.symlinkSync(path.join(dir, "outside.png"), path.join(dir, "repo/docs/out.png"));
        server = await startAssetServer(path.join(dir, "mod"));
    });
    afterEach(() => server.close());

    it("serves the page with a policy that names no other origin", async () => {
        const page = await get(server.pageUrl);
        expect(page.status).toBe(200);
        expect(page.headers["content-security-policy"]).toContain("default-src 'none'");
        expect(page.headers["content-security-policy"]).not.toMatch(/https?:|\*/);
    });

    it("answers nothing without the secret prefix, and nothing above its folder", async () => {
        const prefix = new URL(server.pageUrl).pathname.replace("page.html", "");
        for (const target of ["/", "/page.html", `${prefix}../secret.md`, `${prefix}..%2fsecret.md`, `${prefix}dist`]) {
            expect((await get(server.pageUrl, target)).status, target).toBe(404);
        }
    });

    it("serves the repository's images to the document, and nothing else of it", async () => {
        const file = path.join(dir, "repo/docs/a.md");
        const root = documentRoot(file);
        expect(root).toBe(path.join(dir, "repo"));
        const base = server.serveImages(file, root);
        const status = async (name: string) => (await get(new URL(name, base.url).href)).status;
        expect([await status("in.png"), await status("../top.png")]).toEqual([200, 200]);
        expect([await status("a.md"), await status("../.git/HEAD"), await status("out.png")]).toEqual([404, 404, 404]);
        const old = new URL("in.png", base.url).href;
        server.serveImages(file, root);
        expect((await get(old)).status).toBe(404);
    });
});

describe("claims", () => {
    it("gives a name to one pane, and passes requests to it", async () => {
        const got: unknown[] = [];
        const held = await claim(dir, "document:/a", (request) => { got.push(request); return { terminal: "t1" }; });
        expect(held).not.toBeNull();
        expect(await claim(dir, "document:/a", () => ({ terminal: "t2" }))).toBeNull();
        expect(await ask(dir, "document:/a", { file: "/a", line: 3 })).toEqual({ terminal: "t1" });
        expect(got).toEqual([{ file: "/a", line: 3 }]);
        held!.release();
        expect(await ask(dir, "document:/a", { file: "/a" })).toBeNull();
        (await claim(dir, "document:/a", () => ({ terminal: null })))!.release();
    });
});

describe("links", () => {
    it("tells documents from other files, with the place they name", async () => {
        const from = put("docs/a.md"); const to = put("docs/b.md"); const pdf = put("docs/c.pdf");
        expect(await resolveLink("b.md#some-heading", false, from, dir)).toEqual({ kind: "document", request: { file: to, heading: "some-heading" } });
        expect(await resolveLink("./b.md#L12-L20", false, from, dir)).toEqual({ kind: "document", request: { file: to, line: 12 } });
        expect(await resolveLink("#here", false, from, dir)).toEqual({ kind: "document", request: { file: from, heading: "here" } });
        expect(await resolveLink("c.pdf", false, from, dir)).toEqual({ kind: "file", file: pdf });
        expect(await resolveLink("gone.md", false, from, dir)).toEqual({ kind: "none" });
    });

    it("opens no address that could start a program", () => {
        for (const url of ["file:///etc/passwd", "vscode://x", "javascript:1", "not a url"]) { expect(openWeb(url), url).toBe(false); }
    });
});

describe("targets", () => {
    it("reads a line suffix, unless the file is called that", () => {
        put("a.md"); put("b.md:3");
        expect(parseTarget("a.md:12", dir)).toEqual({ file: path.join(dir, "a.md"), line: 12 });
        expect(parseTarget("a.md:12:5", dir)).toEqual({ file: path.join(dir, "a.md"), line: 12 });
        expect(parseTarget("b.md:3", dir)).toEqual({ file: path.join(dir, "b.md:3") });
    });

    it("finds a heading, and no line past the end", () => {
        const text = "# One\n\n## Two words\n";
        expect(requestedLine({ file: "a", heading: "two-words" }, text)).toBe(3);
        expect(requestedLine({ file: "a", line: 99 }, text)).toBeUndefined();
        expect(requestedLine({ file: "a" }, text)).toBeUndefined();
    });
});

describe("settings", () => {
    it("keeps what the menus change, and survives a damaged file", () => {
        const file = path.join(dir, "s/settings.json");
        const changed = changeSettings(loadSettings(file), { type: "setFontSize", size: 120 })!;
        saveSettings(file, changed);
        expect(loadSettings(file)).toEqual(changed);
        fs.writeFileSync(file, '{"fontPreset": 4, "fontSize": "big"}');
        expect(loadSettings(file)).toMatchObject({ fontPreset: "sans", fontSize: 100 });
        expect(changeSettings(changed, { type: "ready" })).toBeNull();
    });
});
