/**
 * src/utils/linkResolver.ts
 *
 * Pure link-target resolution for the openFile flow: turns the path a
 * document links to into the absolute file it means, without requiring the
 * author to write editor-specific paths. Markdown written for a site
 * generator keeps working in the editor: `/write/uber` inside a Hugo
 * `content/` tree resolves to `content/write/uber/index.md`.
 *
 * The chain (first hit wins, resolution is click-time only):
 *   (a) document-relative — today's exact behavior, always first
 *   (b) leading `/` — the workspace root (VS Code's own convention for
 *       rooted markdown links)
 *   (c) ancestor walk — every ancestor directory of the document up to the
 *       workspace root as a candidate site root (Hugo/Jekyll/Astro content
 *       dirs), nearest first
 *   (d) suffix inference: each base tried as-is, then with each document
 *       suffix (DOCUMENT_EXTENSIONS, plain spellings first), then as an
 *       `index` or `_index` file (trailing-slash links prefer index files)
 *   (e) fallback — suffix match over the cached workspace file index
 *
 * Each of (a)–(e) runs over every FORM of the link path in turn: the raw
 * bytes, the percent-decoded form, and last the form with Notion's 32-hex
 * export ids removed from each segment (shared/notionIds.ts). Ordering is the
 * whole safety argument for that last one: an intact export is fully tried
 * before a cleaned name is considered, so a vault that still carries its ids
 * can never be pulled off them.
 *
 * Steps (c)–(e) run only in smart mode. Non-smart mode is pure path math
 * with no existence checks: relative and `@/` exactly as before, leading `/`
 * as workspace-root-relative (the pre-existing filesystem-root bug stays
 * fixed in both modes).
 *
 * Pure by the linkTargetSuggestions.ts precedent: no `vscode` import; the
 * caller injects stat + file-index IO so everything is unit-testable.
 */
import * as path from "path";
import { stripNotionIds } from "../../shared/notionIds";
import { DOCUMENT_EXTENSIONS } from "../../shared/documentExtensions";

export interface ResolverIo {
    /** true iff absPath exists and is a regular file */
    isFile(absPath: string): Promise<boolean>;
    /** absolute fsPaths of workspace files (the provider's cached findFiles) */
    getFileIndex(): Promise<readonly string[]>;
}

export interface WikiScope {
    /** Owning folder's list for bare wikilinks; null cancels a stale resolution. */
    getPreferredWikiIndex?(): Promise<readonly string[] | null>;
    /** An indexed hit may need a host-side containment check before it can be used. */
    acceptWikiTarget?(absPath: string): boolean | Promise<boolean>;
}

export interface ResolveContext {
    docFsPath: string;
    /** workspace folder containing the doc, or null when there is none */
    workspaceRootFsPath: string | null;
    smartLinks: boolean;
}

/**
 * The plain-Markdown spellings: every format the editor opens EXCEPT MDX.
 * This is the markdown-preference TIER in resolveWikiTarget, and it is a
 * subset on purpose. Folding `.mdx` into it would change which file a bare
 * `[[page]]` opens in a vault holding both spellings, and a link that names
 * neither extension should keep resolving to the plain markdown twin it always
 * did. Derived from the shared list rather than spelled out, so a new plain
 * spelling joins the tier the day it is added.
 */
const MD_SUFFIXES: readonly string[] = DOCUMENT_EXTENSIONS
    .filter((ext) => ext !== "mdx")
    .map((ext) => `.${ext}`);

/**
 * Extensions an extension-less link may be naming, in preference order: every
 * format the editor opens, plain spellings first. The editor opens `.mdx` in
 * MDX mode (MAR-42), so `[text](./page)` must be able to reach `page.mdx`
 * when no `page.md` exists.
 */
const INFERRED_SUFFIXES: readonly string[] = DOCUMENT_EXTENSIONS.map((ext) => `.${ext}`);

function toPosix(p: string): string {
    return p.split(path.sep).join("/");
}

function safeDecode(p: string): string {
    try {
        return decodeURIComponent(p);
    } catch {
        return p;
    }
}

/** Ancestor dirs of `dir` up to and including `root` (nearest first). */
function ancestorsUpTo(dir: string, root: string): string[] {
    const out: string[] = [];
    let cur = dir;
    for (;;) {
        out.push(cur);
        if (cur === root) break;
        const parent = path.dirname(cur);
        if (parent === cur) break; // filesystem root; root wasn't an ancestor
        cur = parent;
    }
    return out;
}

/** Candidate files a link path may mean, in preference order. */
function withSuffixes(base: string, hadTrailingSlash: boolean): string[] {
    if (hadTrailingSlash) {
        // A dir-style link prefers the dir's index document.
        return [path.join(base, "index.md"), path.join(base, "_index.md"), base];
    }
    return [
        base,
        ...INFERRED_SUFFIXES.map((s) => base + s),
        path.join(base, "index.md"),
        path.join(base, "_index.md"),
    ];
}

/**
 * Longest common directory-prefix length between two absolute paths —
 * the "closest to the document" tiebreak.
 */
function commonDirPrefixLen(a: string, b: string): number {
    const as = a.split(path.sep);
    const bs = b.split(path.sep);
    let i = 0;
    while (i < as.length && i < bs.length && as[i] === bs[i]) i++;
    return i;
}

/** Shortest path → closest to the document → stable alpha. */
function compareMatches(a: string, b: string, docFsPath: string): number {
    if (a.length !== b.length) return a.length - b.length;
    const ca = commonDirPrefixLen(a, docFsPath);
    const cb = commonDirPrefixLen(b, docFsPath);
    if (ca !== cb) return cb - ca;
    return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The tail of a link path that is meaningful for index matching: posix
 * separators, leading `/`, `./` and `../` segments dropped.
 */
function matchTail(p: string): string {
    const segs = toPosix(p).split("/").filter((s) => s !== "" && s !== ".");
    while (segs.length > 0 && segs[0] === "..") segs.shift();
    return segs.join("/");
}

/**
 * A file list keyed for the two lookups below, built once per list and kept
 * for as long as the list itself lives. A cached listing pays one pass, not
 * one per link. Every lowercased key holds exactly the files that can match it.
 */
interface FileKeys {
    /** Lowercased last segment: the only files a path tail can end in. */
    bySegment: Map<string, string[]>;
    /** Lowercased file name, and its stem without the extension: a wiki name's matches. */
    byName: Map<string, string[]>;
}

const fileKeysCache = new WeakMap<readonly string[], FileKeys>();

function fileKeys(index: readonly string[]): FileKeys {
    const cached = fileKeysCache.get(index);
    if (cached) return cached;
    const bySegment = new Map<string, string[]>();
    const byName = new Map<string, string[]>();
    const add = (map: Map<string, string[]>, key: string, fsPath: string): void => {
        const bucket = map.get(key);
        if (bucket) bucket.push(fsPath); else map.set(key, [fsPath]);
    };
    for (const fsPath of index) {
        const posix = toPosix(fsPath).toLowerCase();
        add(bySegment, posix.slice(posix.lastIndexOf("/") + 1), fsPath);
        const base = path.basename(fsPath).toLowerCase();
        const ext = path.extname(base);
        const stem = ext ? base.slice(0, -ext.length) : base;
        add(byName, base, fsPath);
        if (stem !== base) add(byName, stem, fsPath);
    }
    const keys = { bySegment, byName };
    fileKeysCache.set(index, keys);
    return keys;
}

/** Suffix match of `linkPath` (+ inferred suffixes) over the file index. */
async function resolveViaIndex(
    linkPath: string,
    ctx: ResolveContext,
    io: ResolverIo,
): Promise<string | null> {
    const tail = matchTail(linkPath).toLowerCase();
    if (!tail) return null;
    const variants = [
        tail,
        ...INFERRED_SUFFIXES.map((s) => tail + s),
        tail + "/index.md",
        tail + "/_index.md",
    ];
    // A file matches a variant only by ending in it, so its last segment is
    // the variant's: those files are the only candidates.
    const { bySegment } = fileKeys(await io.getFileIndex());
    const matches = new Set<string>();
    for (const v of variants) {
        for (const fsPath of bySegment.get(v.slice(v.lastIndexOf("/") + 1)) ?? []) {
            const posix = toPosix(fsPath).toLowerCase();
            if (posix === v || posix.endsWith("/" + v)) matches.add(fsPath);
        }
    }
    if (matches.size === 0) return null;
    return [...matches].sort((a, b) => compareMatches(a, b, ctx.docFsPath))[0];
}

/**
 * Resolves a markdown link's path portion (fragment already split off by the
 * caller) to an absolute file path.
 *
 * Smart mode returns only paths verified to exist, or null (the caller
 * warns). Non-smart mode always returns the single computed path unchecked —
 * today's behavior, where a miss surfaces as VS Code's own open error.
 */
export async function resolveLinkPath(
    linkPath: string,
    ctx: ResolveContext,
    io: ResolverIo,
): Promise<string | null> {
    const docDir = path.dirname(ctx.docFsPath);
    const root = ctx.workspaceRootFsPath;

    if (!ctx.smartLinks) {
        if (linkPath.startsWith("@/")) {
            return root
                ? path.join(root, linkPath.slice(2))
                : path.resolve(docDir, "..", linkPath.slice(2));
        }
        if (linkPath.startsWith("/")) {
            // Workspace-root-relative (never the filesystem root).
            return root ? path.join(root, linkPath) : path.resolve(docDir, "." + linkPath);
        }
        return path.resolve(docDir, linkPath);
    }

    // Smart: try the raw bytes and the percent-decoded form (`foo%20bar.md`
    // usually means "foo bar.md", but a literally-named file still wins),
    // then those two again with Notion's export ids stripped. The stripped
    // forms come LAST and must stay last: they are what makes a link into a
    // renamed vault open, and reaching one before a name the vault literally
    // has would resolve a live link onto a stale twin.
    const literal = [linkPath, safeDecode(linkPath)];
    const forms = [
        ...new Set([
            ...literal,
            ...literal.map(stripNotionIds).filter((f): f is string => f !== null),
        ]),
    ];
    const bases: string[] = [];
    for (const raw of forms) {
        const hadTrailingSlash = raw.length > 1 && raw.endsWith("/");
        const p = hadTrailingSlash ? raw.slice(0, -1) : raw;
        if (p.startsWith("@/")) {
            if (root) bases.push(...withSuffixes(path.join(root, p.slice(2)), hadTrailingSlash));
            else bases.push(...withSuffixes(path.resolve(docDir, "..", p.slice(2)), hadTrailingSlash));
        } else if (p.startsWith("/")) {
            const seen = new Set<string>();
            if (root) {
                // The ancestor walk exists to find site roots BETWEEN the doc
                // and the workspace root; a doc outside the workspace has no
                // such span — walking its real ancestors would escape to the
                // filesystem root (exactly the bug the resolver fixes).
                const docInRoot = docDir === root || docDir.startsWith(root + path.sep);
                const dirs = docInRoot ? [root, ...ancestorsUpTo(docDir, root)] : [root];
                for (const dir of dirs) {
                    const base = path.join(dir, p);
                    if (seen.has(base)) continue;
                    seen.add(base);
                    bases.push(...withSuffixes(base, hadTrailingSlash));
                }
            } else {
                bases.push(...withSuffixes(path.resolve(docDir, "." + p), hadTrailingSlash));
            }
        } else {
            bases.push(...withSuffixes(path.resolve(docDir, p), hadTrailingSlash));
        }
    }

    for (const cand of bases) {
        if (await io.isFile(cand)) return cand;
    }

    for (const raw of forms) {
        const hit = await resolveViaIndex(raw, ctx, io);
        if (hit) return hit;
    }
    return null;
}

/**
 * Resolves a wikilink target (heading already split off). Path-style targets
 * run the smart chain. For a bare name, a markdown match in the owning
 * folder wins when the host supplies that scope; otherwise the workspace
 * lookup prefers markdown, then shorter and closer paths. A Notion export
 * id is stripped only on a miss in both scopes.
 * Smart mode only; non-smart callers route wikilink targets through
 * resolveLinkPath as plain relative paths.
 */
export async function resolveWikiTarget(
    target: string,
    ctx: ResolveContext,
    io: ResolverIo & WikiScope,
): Promise<string | null> {
    const trimmed = target.trim();
    if (!trimmed) return null;

    if (trimmed.includes("/")) {
        // Path-style target: the full smart chain already tries doc-relative,
        // root, ancestors, suffixes, and the index fallback.
        return resolveLinkPath(trimmed, ctx, io);
    }

    // A literal name in another folder must still outrank a cleaned-name guess.
    const names = [trimmed];
    const stripped = stripNotionIds(trimmed);
    if (stripped) names.push(stripped);

    const localFiles = await io.getPreferredWikiIndex?.();
    if (localFiles === null) { return null; }
    const preferred = localFiles ? fileKeys(localFiles) : undefined;
    let workspace: FileKeys | undefined;
    for (const name of names) {
        const lower = name.toLowerCase();
        const local = await matchWikiName(preferred?.byName.get(lower), ctx, io, true);
        if (local !== null) { return local; }
        workspace ??= fileKeys(await io.getFileIndex());
        const fallback = await matchWikiName(workspace.byName.get(lower), ctx, io);
        if (fallback !== null) { return fallback; }
    }
    return null;
}

async function matchWikiName(
    matches: readonly string[] | undefined,
    ctx: ResolveContext,
    scope: WikiScope,
    markdownOnly = false,
): Promise<string | null> {
    if (!matches?.length) { return null; }
    const mdMatches: string[] = [];
    const otherMatches: string[] = [];
    for (const fsPath of matches) {
        const ext = path.extname(path.basename(fsPath).toLowerCase());
        if (MD_SUFFIXES.includes(ext)) mdMatches.push(fsPath);
        else if (!markdownOnly) otherMatches.push(fsPath);
    }
    for (const pool of [mdMatches, otherMatches]) {
        if (pool.length > 1) { pool.sort((a, b) => compareMatches(a, b, ctx.docFsPath)); }
        for (const file of pool) {
            if (!scope.acceptWikiTarget || await scope.acceptWikiTarget(file)) { return file; }
        }
    }
    return null;
}
