/** Where a link in a document leads, and what the pane does about it. */
import { execFile } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { isDocumentPath } from "../../shared/documentExtensions";
import { type ResolveContext, type ResolverIo, resolveLinkPath, resolveWikiTarget } from "../../src/utils/linkResolver";
import type { PaneRequest } from "./claims";

export type LinkTarget =
    | { kind: "document"; request: PaneRequest }
    | { kind: "file"; file: string }
    | { kind: "none" };

const INDEX_BYTES = 32 * 1024 * 1024;

function resolverFor(root: string): ResolverIo {
    let index: Promise<readonly string[]> | null = null;
    return {
        isFile: (file) => fs.promises.stat(file).then((stat) => stat.isFile(), () => false),
        // Git's own answer to what is in the project. A folder that is not a
        // repository has no index, and its links resolve by path alone.
        getFileIndex: () => index ??= new Promise((resolve) => {
            execFile("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                { maxBuffer: INDEX_BYTES },
                (err, stdout) => resolve(err ? [] : stdout.split("\0").filter(Boolean).map((name) => path.join(root, name))));
        }),
    };
}

/** Resolve a link the way the editor's other hosts do (src/utils/linkResolver.ts). */
export async function resolveLink(link: string, wiki: boolean, document: string, root: string): Promise<LinkTarget> {
    const hash = link.indexOf("#");
    const target = hash < 0 ? link : link.slice(0, hash);
    const fragment = hash < 0 ? "" : link.slice(hash + 1);
    const context: ResolveContext = { docFsPath: document, workspaceRootFsPath: root, smartLinks: true };
    const file = target === "" ? document : await (wiki ? resolveWikiTarget : resolveLinkPath)(target, context, resolverFor(root));
    if (!file) { return { kind: "none" }; }
    if (!isDocumentPath(file)) { return { kind: "file", file }; }
    const line = wiki ? null : /^L?(\d+)(-L?\d+)?$/.exec(fragment);
    return {
        kind: "document",
        request: { file, ...(line ? { line: Number(line[1]) } : fragment ? { heading: fragment } : {}) },
    };
}

const WEB_SCHEMES: ReadonlySet<string> = new Set(["http:", "https:", "mailto:"]);

/** Hand a web address to the browser. Any other scheme could start a program, so it is refused. */
export function openWeb(url: string): boolean {
    let scheme: string;
    try { scheme = new URL(url).protocol; } catch { return false; }
    if (!WEB_SCHEMES.has(scheme)) { return false; }
    execFile(process.platform === "darwin" ? "open" : "xdg-open", [url], () => undefined);
    return true;
}

/**
 * Show a file that is not a document in its folder. Never opened: a document
 * is often something an agent wrote, and opening a file can run it.
 */
export function revealFile(file: string): void {
    if (process.platform === "darwin") {
        execFile("open", ["-R", file], () => undefined);
    } else {
        execFile("xdg-open", [path.dirname(file)], () => undefined);
    }
}
