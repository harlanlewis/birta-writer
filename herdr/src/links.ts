/** Where a link in a document leads, and what the pane does about it. */
import { execFile } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { isDocumentPath } from "../../shared/documentExtensions";
import { isLocalPathQuery, rankLinkTargets } from "../../shared/linkTargetSuggest";
import type { LinkTargetSuggestionItem } from "../../shared/messages";
import { SAFE_URL_SCHEMES } from "../../shared/safeUrl";
import { type ResolveContext, type ResolverIo, resolveLinkPath, resolveWikiTarget } from "../../src/utils/linkResolver";
import { buildLinkTargetItems } from "../../src/utils/linkTargetSuggestions";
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
            // A repository can name a program for git to run as it lists files.
            execFile("git", ["-c", "core.fsmonitor=false", "-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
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

/** The files a link field offers for what has been typed. */
export async function linkTargets(query: string, document: string, root: string): Promise<LinkTargetSuggestionItem[]> {
    if (query.trim() !== "" && !isLocalPathQuery(query)) { return []; }
    return rankLinkTargets(buildLinkTargetItems(await resolverFor(root).getFileIndex(), document, root), query);
}

/** Hand a web address to the browser. Any other scheme could start a program, so it is refused. */
export function openWeb(url: string): boolean {
    let scheme: string;
    try { scheme = new URL(url).protocol; } catch { return false; }
    if (!SAFE_URL_SCHEMES.has(scheme)) { return false; }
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
