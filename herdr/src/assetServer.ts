/**
 * The loopback server a pane's page loads from: the editor's own files, and
 * the images the open document refers to. Read-only.
 *
 * The two sit under separate unguessable prefixes, so a page address says
 * nothing about where the documents are. Document text never passes through
 * here; it crosses the renderer's own bridge.
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import type { AddressInfo } from "net";
import * as path from "path";
import { isImagePath } from "../../shared/imageExtensions";
import type { DocumentBase } from "../../shared/messages";

/**
 * No origin but this server's, and no script but the page's own files. A
 * remote image in a document does not load: opening a file contacts nobody
 * (docs/NETWORK_POSTURE.md, rung 0).
 */
export const PAGE_POLICY = [
    "default-src 'none'",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src blob:",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "base-uri 'none'",
    "form-action 'none'",
].join("; ");

const TYPES: Readonly<Record<string, string>> = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm",
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
    ".avif": "image/avif", ".svg": "image/svg+xml", ".bmp": "image/bmp", ".tiff": "image/tiff", ".ico": "image/x-icon",
};

export interface AssetServer {
    pageUrl: string;
    /** Show images for a document at `file`, from `root` and below. */
    serveImages(file: string, root: string): DocumentBase;
    close(): void;
}

export async function startAssetServer(editorDir: string): Promise<AssetServer> {
    const editorPrefix = `/${crypto.randomBytes(16).toString("hex")}/`;
    let images: { prefix: string; root: string } | null = null;

    const server = http.createServer((req, res) => {
        const file = req.method === "GET" ? locate(req.url ?? "") : null;
        if (!file) { res.writeHead(404).end(); return; }
        fs.readFile(file, (err, bytes) => {
            if (err) { res.writeHead(404).end(); return; }
            res.writeHead(200, {
                "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
                "content-security-policy": PAGE_POLICY,
                "x-content-type-options": "nosniff",
                "referrer-policy": "no-referrer",
                "cache-control": "no-store",
            }).end(bytes);
        });
    });

    function locate(url: string): string | null {
        let pathname: string;
        try { pathname = decodeURIComponent(new URL(url, "http://localhost").pathname); } catch { return null; }
        if (pathname.startsWith(editorPrefix)) { return within(editorDir, pathname.slice(editorPrefix.length)); }
        if (images && pathname.startsWith(images.prefix)) {
            const file = within(images.root, pathname.slice(images.prefix.length));
            return file && isImagePath(file) ? file : null;
        }
        return null;
    }

    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return {
        pageUrl: `${origin}${editorPrefix}page.html`,
        serveImages(file, root) {
            const prefix = `/${crypto.randomBytes(16).toString("hex")}/`;
            images = { prefix, root };
            const dir = path.relative(root, path.dirname(file)).split(path.sep).filter(Boolean).map(encodeURIComponent);
            const scope = `${origin}${prefix}`;
            return { scope, url: scope + dir.map((part) => `${part}/`).join("") };
        },
        close: () => { server.close(); server.closeAllConnections(); },
    };
}

/** The real file at `relative` under `root`, or null when it is not one, symlinks followed. */
function within(root: string, relative: string): string | null {
    try {
        const realRoot = fs.realpathSync(root);
        const real = fs.realpathSync(path.join(realRoot, relative));
        return real.startsWith(realRoot + path.sep) && fs.statSync(real).isFile() ? real : null;
    } catch {
        return null;
    }
}

/** The repository `file` is in, or its folder when it is in none. */
export function documentRoot(file: string): string {
    const folder = path.dirname(file);
    for (let dir = folder; ; dir = path.dirname(dir)) {
        if (fs.existsSync(path.join(dir, ".git"))) { return dir; }
        if (path.dirname(dir) === dir) { return folder; }
    }
}
