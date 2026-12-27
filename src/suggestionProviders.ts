/**
 * src/suggestionProviders.ts
 *
 * The extension-side answers to the webview's three "what could this be"
 * questions, extracted from the provider (MAR-172): front-matter list values
 * used elsewhere in the workspace (the metadata panel's "+" menu), path
 * completions for a link or image URL under the caret, and workspace file
 * targets for a link input or a wikilink completer. Plus the one index two of
 * them share with smart link resolution: the workspace file list.
 *
 * Nothing here touches the document or the save boundary; the provider
 * routes each message to the method of the same shape and owns the two
 * things this module has to be told about: which folder is a document's
 * workspace root, and the per-document map that a save uses to turn a
 * webview image URI back into the path the file spells (`imageUriMapFor`),
 * which the path completer has to feed for the previews it offers.
 *
 * File creates and deletes clear the workspace link list and any containing
 * folder lists (MAR-208). Workspace membership changes clear all link lists.
 * The watcher clears front-matter suggestions on create or delete of a file
 * it reads (`isFrontMatterScanned`); the TTL alone covers edits, because a scan
 * is a 500-file read and a keystroke must not cost it, any more than a photo
 * landing in the workspace may.
 */
import { realpath } from "node:fs/promises";
import * as path from "path";
import * as vscode from "vscode";
import { DOCUMENT_EXTENSIONS } from "../shared/documentExtensions";
import { extractListValuesByKey, rankListValues } from "../shared/frontmatterSuggestions";
import { IMAGE_EXTENSIONS } from "../shared/imageExtensions";
import { isLocalPathQuery, LINK_TARGET_LIMIT, rankLinkTargets } from "../shared/linkTargetSuggest";
import { smallestPaths } from "./folderIndex";
import type { WikiScope } from "./utils/linkResolver";
import { buildLinkTargetItems } from "./utils/linkTargetSuggestions";
import { postToWebview } from "./webviewMessaging";

/**
 * The extensions the front-matter suggestion scan reads, as ONE fact, and the
 * same fact the editor uses to decide what it opens: a file this editor opens
 * can carry front matter, and there is no third answer.
 *
 * The glob below and the watcher predicate have to agree: the scan is cached
 * for a TTL window and only a create or delete of a file it reads can change
 * its answer, so a file type the glob collects but the watcher ignores goes
 * stale for the whole window. `.mdx` walked into exactly that, because it does
 * not end with `.md` (MAR-350). Both derive from the list below, so widening
 * it can never reach one half without the other.
 */
const FM_SCAN_EXTENSIONS = DOCUMENT_EXTENSIONS;
const FM_SCAN_GLOB = `**/*.{${FM_SCAN_EXTENSIONS.join(",")}}`;

/** Does the front-matter scan read this path? */
export function isFrontMatterScanned(fsPath: string): boolean {
    const dot = fsPath.lastIndexOf(".");
    return dot !== -1
        && (FM_SCAN_EXTENSIONS as readonly string[]).includes(fsPath.slice(dot + 1).toLowerCase());
}

/** What the provider lends this module: two facts only it can answer. */
export interface SuggestionHost {
    /** The workspace folder a document belongs to (VS Code's own answer,
     * with the provider's multi-root fallback), or undefined outside one. */
    workspaceRootFor(document: vscode.TextDocument): string | undefined;
    /** The per-document webview-URI to relative-path map a save reads back
     * (`restoreContentForSave`); the path completer registers the previews
     * it hands out so a picked image saves as the path, not the URI. */
    imageUriMapFor(uriKey: string): Map<string, string>;
}

const IGNORED_ENTRIES = new Set(["node_modules", ".git", "dist", ".DS_Store", "out", ".vscode-test"]);

// Leave authority-bearing file URIs (including UNC shares) on the existing
// VS Code search path rather than adding direct Node I/O against them.
function isLocalFile(uri: vscode.Uri): boolean {
    return uri.scheme === "file" && uri.authority === "";
}

function isUnder(root: string, file: string): boolean {
    const relative = path.relative(root, file);
    return relative !== "" && relative !== ".."
        && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export class SuggestionProviders {
    // Workspace-wide frontmatter list-value scan, cached for a short TTL so
    // repeated "+" menu opens stay snappy (fsPath → key → list values).
    private _fmScanCache: { perFile: Map<string, ReadonlyMap<string, string[]>>; expires: number } | undefined;
    private static readonly _FM_SCAN_TTL_MS = 30_000;

    // Separate lazy searches for a folder's own candidates and the legacy
    // workspace-wide fallback. A promise in the cache also coalesces cold requests.
    private readonly _linkFileCache = new Map<string, {
        root: vscode.Uri | undefined;
        files: Promise<readonly string[]>;
        expires: number;
    }>();
    private static readonly _LINK_FILE_TTL_MS = 10_000;
    /** Maximum files retained per folder or in the workspace fallback. */
    static readonly LINK_FILE_CAP = 2000;

    constructor(private readonly host: SuggestionHost) {}

    /**
     * A file was created or deleted (which is also what a rename fires): the
     * workspace and containing-folder link lists are stale, as is the
     * front-matter scan when it reads that file. Rebuild only on demand.
     */
    invalidateFor(uri: vscode.Uri): void {
        this._linkFileCache.delete("");
        if (isLocalFile(uri)) {
            const file = uri.fsPath;
            for (const [key, entry] of this._linkFileCache) {
                const root = entry.root!.fsPath;
                if (file === root || isUnder(root, file)) { this._linkFileCache.delete(key); }
            }
        }
        if (isFrontMatterScanned(uri.fsPath)) {
            this._fmScanCache = undefined;
        }
    }

    invalidateLinkFileIndex(): void {
        this._linkFileCache.clear();
    }

    /**
     * Answers a requestFmSuggestions message: scans the workspace's markdown
     * files (once per TTL window, indexing every list-valued key), then replies
     * with the values used for `key` in files OTHER than the current document,
     * ranked by frequency (descending) then alphabetically.
     */
    async requestFmSuggestions(
        document: vscode.TextDocument,
        panel: vscode.WebviewPanel,
        key: string,
    ): Promise<void> {
        const now = Date.now();
        if (!this._fmScanCache || now >= this._fmScanCache.expires) {
            // `.mdx` is in FM_SCAN_EXTENSIONS because the MDX format module is
            // built from markdown's presets, so an MDX file's `---` block is
            // front matter exactly as a `.md` file's is, and Astro and
            // Starlight pages routinely carry one. Scanning only `.md` meant a
            // workspace of MDX docs offered no suggestions at all, and its own
            // values never appeared in a `.md` file's either (MAR-350).
            const uris = await vscode.workspace.findFiles(FM_SCAN_GLOB, "**/node_modules/**", 500);
            const perFile = new Map<string, ReadonlyMap<string, string[]>>();
            await Promise.all(uris.map(async (uri) => {
                try {
                    const bytes = await vscode.workspace.fs.readFile(uri);
                    perFile.set(uri.fsPath, extractListValuesByKey(Buffer.from(bytes).toString("utf8")));
                } catch { /* unreadable file: skip it */ }
            }));
            this._fmScanCache = { perFile, expires: now + SuggestionProviders._FM_SCAN_TTL_MS };
        }
        // Suggestions come from OTHER files only; the current document's own
        // values are already visible as chips (and excluded WebView-side too).
        const docFsPath = document.uri.fsPath;
        const otherFiles = [...this._fmScanCache.perFile.entries()]
            .filter(([fsPath]) => fsPath !== docFsPath)
            .map(([, keyValues]) => keyValues);
        const values = rankListValues(otherFiles, key);
        postToWebview(panel.webview, { type: "fmSuggestions", key, values });
    }

    /**
     * Path completions for the query under the caret in a link or image URL:
     * the direct children of the directory the query names, directories
     * first, capped, with an image's webview URI carried along for a preview.
     */
    async getPathSuggestions(
        document: vscode.TextDocument,
        panel: vscode.WebviewPanel,
        id: string,
        query: string,
    ): Promise<void> {
        const q = query.trim();
        if (!q) {
            postToWebview(panel.webview, { type: "pathSuggestions", id, items: [] });
            return;
        }

        const docFsPath = document.uri.fsPath;
        const docDir = path.dirname(docFsPath);
        const workspaceRoot = this.host.workspaceRootFor(document);

        // Split at the last "/" into a directory part and a name prefix
        const lastSlash = q.lastIndexOf("/");
        const dirPart = lastSlash >= 0 ? q.slice(0, lastSlash + 1) : "";
        const namePart = lastSlash >= 0 ? q.slice(lastSlash + 1) : q;

        // Resolve dirPart to an absolute path
        let absDir: string;
        if (dirPart.startsWith("@/")) {
            absDir = workspaceRoot
                ? path.join(workspaceRoot, dirPart.slice(2))
                : docDir;
        } else if (dirPart === "" || dirPart.startsWith("./") || dirPart.startsWith("../")) {
            absDir = path.resolve(docDir, dirPart || ".");
        } else {
            absDir = path.resolve(docDir, dirPart);
        }

        // readDirectory lists the direct children (with file types)
        let entries: [string, vscode.FileType][];
        try {
            entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(absDir));
        } catch {
            postToWebview(panel.webview, { type: "pathSuggestions", id, items: [] });
            return;
        }

        const uriMap = this.host.imageUriMapFor(document.uri.toString());
        const items = entries
            .filter(([name, type]) =>
                !IGNORED_ENTRIES.has(name) &&
                name.toLowerCase().startsWith(namePart.toLowerCase()) &&
                (type === vscode.FileType.File || type === vscode.FileType.Directory) &&
                // Exclude files that exactly match namePart (the path is already complete, no need to suggest)
                !(type === vscode.FileType.File && name.toLowerCase() === namePart.toLowerCase()),
            )
            // Directories come before files; within the same type, sort alphabetically
            .sort(([an, at], [bn, bt]) => {
                if (at !== bt) { return bt === vscode.FileType.Directory ? 1 : -1; }
                return an.localeCompare(bn);
            })
            .slice(0, 15)
            .map(([name, type]) => {
                const fullPath = dirPart + name + (type === vscode.FileType.Directory ? "/" : "");
                let webviewUri: string | undefined;
                if (type === vscode.FileType.File) {
                    const ext = path.extname(name).toLowerCase();
                    if (IMAGE_EXTENSIONS.has(ext)) {
                        const absFilePath = path.join(absDir, name);
                        webviewUri = panel.webview.asWebviewUri(vscode.Uri.file(absFilePath)).toString();
                        // Register the mapping so the save can convert it back to a relative path
                        uriMap.set(webviewUri, fullPath);
                    }
                }
                return { path: fullPath, isDir: type === vscode.FileType.Directory, webviewUri };
            });

        postToWebview(panel.webview, { type: "pathSuggestions", id, items });
    }

    /**
     * Folder-local file suggestions for link URL inputs (link popup /
     * insert-link prompt): case-insensitive substring match on the path,
     * markdown files first. Each match is replied in BOTH document-relative
     * and root-relative form; the WebView picks the form matching what the
     * user typed. External queries (http/https/mailto/#) get no suggestions.
     */
    async getLinkTargetSuggestions(
        document: vscode.TextDocument,
        panel: vscode.WebviewPanel,
        id: string,
        query: string,
    ): Promise<void> {
        const post = (items: ReturnType<typeof rankLinkTargets>) =>
            postToWebview(panel.webview, { type: "linkTargetSuggestions", id, items });

        // An EMPTY query is allowed (the wikilink completer's bare `[[` —
        // ranking returns everything, markdown first, capped); a non-empty
        // query must still be a local path, never a URL/#anchor.
        if ((query.trim() !== "" && !isLocalPathQuery(query)) || document.uri.scheme !== "file") {
            post([]);
            return;
        }
        const root = this.owningLinkRoot(document.uri);
        if (!root) {
            // A loose file's path base is not an owning folder or a new search scope.
            const base = this.host.workspaceRootFor(document);
            post(base ? rankLinkTargets(buildLinkTargetItems(
                await this.getLinkFileIndex(), document.uri.fsPath, base,
            ), query) : []);
            return;
        }

        const files = await this.cachedLinkIndex(root);
        if (files === null) { post([]); return; }
        const ranked = rankLinkTargets(buildLinkTargetItems(files, document.uri.fsPath, root.fsPath), query, Infinity);
        const allowed = this.localTargetGuard(root);
        const visible: typeof ranked = [];
        for (let offset = 0; offset < ranked.length && visible.length < LINK_TARGET_LIMIT;) {
            const batch = ranked.slice(offset, offset + LINK_TARGET_LIMIT - visible.length);
            const accepted = await Promise.all(batch.map((item) => allowed(path.join(root.fsPath, item.rootRelative))));
            for (let i = 0; i < batch.length; i++) {
                if (accepted[i]) { visible.push(batch[i]!); }
            }
            offset += batch.length;
        }
        post(this.owningLinkRoot(document.uri)?.toString() === root.toString() ? visible : []);
    }

    private owningLinkRoot(uri: vscode.Uri): vscode.Uri | undefined {
        if (!isLocalFile(uri)) { return undefined; }
        const root = vscode.workspace.getWorkspaceFolder(uri)?.uri;
        return root && isLocalFile(root) ? root : undefined;
    }

    /**
     * Check only candidates about to be used, not the entire walk. Checking
     * the real path catches symlinked parent directories as well as file links.
     * An explicitly opened symlink root is valid: resolve it once per request.
     */
    private localTargetGuard(root: vscode.Uri): (file: string) => Promise<boolean> {
        let realRoot: Promise<string> | undefined;
        return async (file) => {
            try {
                const [base, target] = await Promise.all([realRoot ??= realpath(root.fsPath), realpath(file)]);
                return isUnder(base, target)
                    && (await vscode.workspace.fs.stat(vscode.Uri.file(target))).type === vscode.FileType.File;
            } catch {
                return false;
            }
        };
    }

    /** Reuse canonical checks for repeated targets within one graph build. */
    wikiScopeForGraph(): (fsPath: string) => WikiScope {
        const roots = new Map<string, (file: string) => Promise<boolean>>();
        return (fsPath) => this.wikiIndexFor(vscode.Uri.file(fsPath), roots);
    }

    wikiIndexFor(document: vscode.Uri, buildGuards?: Map<string, (file: string) => Promise<boolean>>): WikiScope {
        const root = this.owningLinkRoot(document);
        if (!root) { return {}; }
        const key = root.toString();
        let allowed = buildGuards?.get(key);
        if (!allowed) {
            const check = this.localTargetGuard(root);
            if (buildGuards) {
                const checked = new Map<string, Promise<boolean>>();
                allowed = (file) => {
                    let answer = checked.get(file);
                    if (!answer) { checked.set(file, answer = check(file)); }
                    return answer;
                };
                buildGuards.set(key, allowed);
            } else {
                allowed = check;
            }
        }
        const stillOwnsDocument = () => this.owningLinkRoot(document)?.toString() === key;
        return {
            getPreferredWikiIndex: async () => {
                let files = await this.cachedLinkIndex(root);
                if (files === null && stillOwnsDocument()) { files = await this.cachedLinkIndex(root); }
                // If still stale, cancel rather than interpreting it as a miss
                // and opening a same-name file in a different folder.
                return stillOwnsDocument() ? files : null;
            },
            // The workspace-wide fallback must not re-admit a rejected local path.
            acceptWikiTarget: async (file) =>
                (!isUnder(root.fsPath, file) || await allowed(file)) && stillOwnsDocument(),
        };
    }

    /** Retain the original workspace-wide fallback and its cap. */
    async getLinkFileIndex(): Promise<readonly string[]> {
        return await this.cachedLinkIndex() ?? [];
    }

    private async cachedLinkIndex(root?: vscode.Uri): Promise<readonly string[] | null> {
        const key = root?.toString() ?? "";
        let entry = this._linkFileCache.get(key);
        if (!entry || Date.now() >= entry.expires) {
            // Cap after the walk: findFiles does not promise a stable traversal order.
            entry = { root, files: this.listLinkFiles(root), expires: Infinity };
            this._linkFileCache.set(key, entry);
        }
        try {
            const files = await entry.files;
            // A workspace edit during the search must not publish the old listing.
            if (this._linkFileCache.get(key) !== entry) { return null; }
            if (entry.expires === Infinity) { entry.expires = Date.now() + SuggestionProviders._LINK_FILE_TTL_MS; }
            return files;
        } catch (error) {
            if (this._linkFileCache.get(key) === entry) { this._linkFileCache.delete(key); }
            throw error;
        }
    }

    private async listLinkFiles(root?: vscode.Uri): Promise<readonly string[]> {
        const listed = await vscode.workspace.findFiles(
            root ? new vscode.RelativePattern(root, "**/*") : "**/*",
            "{**/node_modules/**,**/.git/**,**/dist/**,**/releases/**}",
        );
        const paths = new Set<string>();
        for (const uri of listed) {
            if (root && (!isLocalFile(uri) || !isUnder(root.fsPath, uri.fsPath))) { continue; }
            paths.add(uri.fsPath);
        }
        return smallestPaths(paths, SuggestionProviders.LINK_FILE_CAP).kept;
    }
}
