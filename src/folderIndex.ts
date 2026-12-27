/**
 * src/folderIndex.ts
 *
 * VS Code's producer of the folder edge index (shared/folderIndex.ts): walk a
 * workspace folder's notes, read each one's references (shared/noteLinks.ts),
 * and resolve every reference with the resolver a click on it uses
 * (utils/linkResolver.ts), so a backlink and the file a click opens can never
 * disagree about which note a link means.
 *
 * Pure by the linkResolver precedent: no `vscode` import. The provider lends
 * the IO (the walk, a file's text, the workspace file index) and owns the
 * wiring (who asked, what changed on disk).
 *
 * The work is cached at two grains, because they go stale for different
 * reasons. A note's READING (its references and attributes) changes only when
 * that file does, so a save re-reads one file. A reference's RESOLUTION
 * depends on which files exist and on nothing a save can change, so it is
 * kept until a file is created or deleted; a save then resolves only the
 * references the saved note wrote anew. Resolution is in-memory work over the
 * file list, never a disk read, which is why `isFile` is answered from that
 * list rather than by a stat.
 *
 * The one divergence that choice buys: a target missing from the provider's
 * workspace file index (excluded by `files.exclude`, or past that index's
 * own cap) reads here as unresolved, although a click would stat it and open
 * it. The index errs toward a dangling edge, never toward a wrong one.
 */
import * as path from "path";
import { DOCUMENT_EXTENSIONS } from "../shared/documentExtensions";
import type { FolderEdge, FolderIndex, FolderNode } from "../shared/folderIndex";
import { readNote, type NoteReading } from "../shared/noteLinks";
import { resolveLinkPath, resolveWikiTarget, type ResolverIo, type WikiScope } from "./utils/linkResolver";

/**
 * How many notes one index holds. Enough for a working vault; a folder past
 * it is indexed partially and the index carries `truncated`, so no view
 * reads the cut as an absence of links. WHICH notes survive the cut is
 * decided by path (`smallestPaths`), never by the order the walk met them,
 * so the same folder indexes the same on every open and on both hosts.
 */
export const FOLDER_INDEX_CAP = 2000;

/** What the provider lends: everything that touches the disk or the editor. */
export interface FolderIndexIo {
    /**
     * Every note file (absolute fsPaths) under `root`, in any order. The
     * whole listing, never a capped one: a walk stopped at a count keeps
     * whichever notes it met first, and `findFiles` promises no order, so
     * the cap is applied here, by path. The cost is the folder's own walk,
     * which Quick Open already pays for the workspace.
     */
    listNotes(root: string): Promise<readonly string[]>;
    /** A note's text, or null when it cannot be read. */
    readText(fsPath: string): Promise<string | null>;
    /**
     * When a note was last written, in epoch milliseconds, or null when the
     * file system will not say. Optional: an IO without it indexes every note
     * with no time, which a view reads as unknown.
     */
    modified?(fsPath: string): Promise<number | null>;
    /** Every file in the workspace (absolute fsPaths): what a reference resolves against. */
    fileIndex(): Promise<readonly string[]>;
    /** Owning-folder preference and containment check, shared with click resolution. */
    wikiScopeForBuild?(): (fsPath: string) => WikiScope;
    /** `birta.smartLinks` for documents under `root`. */
    smartLinks(root: string): boolean;
    /** Let the host's event loop run; called between batches of resolutions. */
    yieldToHost?(): Promise<void>;
}

/**
 * How many times one ask rebuilds when files keep changing under the build.
 * Past it the ask is answered with the last build, uncached, so the next ask
 * builds again rather than a burst of writes holding the caller forever.
 */
const MAX_REBUILDS = 3;

/** How many fresh resolutions run between two yields to the host. */
const RESOLVE_BATCH = 200;

const NOTE_EXT = new Set(DOCUMENT_EXTENSIONS.map((e) => `.${e}`));

/** The walk's glob: every file this editor opens is a note. */
export const NOTE_GLOB = `**/*.{${DOCUMENT_EXTENSIONS.join(",")}}`;

/**
 * The walk's exclude, for `findFiles`. An explicit exclude REPLACES
 * `files.exclude` there rather than adding to it, so the user's patterns are
 * folded back in by hand. Dependencies and dot-folders (a vault's `.trash`,
 * `.obsidian`) are never notes of the folder; the Mac walk skips the same two
 * (`FolderIndex.build`), so both hosts index the same notes.
 */
export function noteWalkExclude(filesExclude: Readonly<Record<string, unknown>> | undefined): string {
    const patterns = ["**/node_modules/**", "**/.*/**"];
    for (const [glob, on] of Object.entries(filesExclude ?? {})) {
        // A `{ when: ... }` value depends on a sibling file and cannot be
        // said as a glob; only a plain `true` is carried.
        if (on === true && !glob.includes(",") && !glob.includes("{")) { patterns.push(glob); }
    }
    return `{${patterns.join(",")}}`;
}

/** Is this a file the index reads as a note? */
export function isNotePath(fsPath: string): boolean {
    return NOTE_EXT.has(path.extname(fsPath).toLowerCase());
}

/**
 * The `cap` smallest of `paths` by UTF-16 code unit order, sorted, and
 * whether anything was left out. That order is what `sort` with no
 * comparator and Swift's `utf16.lexicographicallyPrecedes` both compare by
 * (`SmallestByPath` in mac/Sources/BirtaWriterCore/FolderIndex.swift is the
 * same selection), so the two hosts keep the same notes of the same folder
 * although their walks differ. Nothing about the order `paths` arrive in
 * reaches the answer.
 *
 * Bounded: once `cap` paths are held, anything at or past the largest of
 * them cannot be among the smallest, so it is one comparison and no memory,
 * and the kept list is compacted whenever it reaches twice the cap rather
 * than the whole listing being sorted.
 */
export function smallestPaths(paths: Iterable<string>, cap: number): { kept: string[]; truncated: boolean } {
    const kept: string[] = [];
    // The largest path kept since the last compaction: nothing at or past it can survive.
    let bound: string | null = null;
    let seen = 0;
    const compact = () => {
        kept.sort();
        if (kept.length > cap) { kept.length = cap; }
    };
    for (const p of paths) {
        seen++;
        if (bound !== null && p >= bound) { continue; }
        kept.push(p);
        if (kept.length >= 2 * cap) {
            compact();
            bound = kept[cap - 1]!;
        }
    }
    compact();
    return { kept, truncated: seen > cap };
}

function toPosix(p: string): string {
    return p.split(path.sep).join("/");
}

/** `abs` relative to `root` in POSIX form, or null when it is not under `root`. */
function underRoot(root: string, abs: string): string | null {
    const rel = path.relative(root, abs);
    if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) { return null; }
    return toPosix(rel);
}

interface RootState {
    /** The walk's note list, sorted; null until walked, dropped when the file set changes. */
    notes: string[] | null;
    truncated: boolean;
    /** Readings per note fsPath; an entry is dropped when its file changes. */
    readings: Map<string, NoteReading | null>;
    /** Modification times per note fsPath, read with the reading and dropped with it. */
    modified: Map<string, number | null>;
    /** Resolved targets by (kind, naming directory, target, smartLinks); dropped when the file set changes. */
    resolutions: Map<string, string | null>;
    /** The last assembled index; dropped on any change under the root. */
    index: FolderIndex | null;
    /** In-flight assembly, so two asks at once build once. */
    building: Promise<FolderIndex> | null;
    /** The last index assembled, and its content as text: a rebuild that
     *  changed nothing hands back this same object. */
    previous: { index: FolderIndex; text: string } | null;
    /**
     * Bumped by every invalidation. A build awaits the disk and yields to the
     * host, so a change can land in the middle of one; what that build read
     * or resolved before the change is written back only while the generation
     * it started under still holds, or the stale answer would be cached.
     */
    generation: number;
}

export class FolderIndexer {
    private readonly roots = new Map<string, RootState>();

    constructor(private readonly io: FolderIndexIo) {}

    private state(root: string): RootState {
        let s = this.roots.get(root);
        if (!s) {
            s = { notes: null, truncated: false, readings: new Map(), modified: new Map(), resolutions: new Map(), index: null, building: null, previous: null, generation: 0 };
            this.roots.set(root, s);
        }
        return s;
    }

    /** The roots holding `fsPath`, among those indexed so far. */
    private rootsOf(fsPath: string): RootState[] {
        const out: RootState[] = [];
        for (const [root, s] of this.roots) {
            if (underRoot(root, fsPath) !== null) { out.push(s); }
        }
        return out;
    }

    /**
     * A file under an indexed root was written. Only that note's reading is
     * stale: a write changes which references a note makes, never which files
     * exist, so every resolution already made still holds. Returns whether
     * anything indexed changed, so the caller knows to re-send.
     */
    fileChanged(fsPath: string): boolean {
        if (!isNotePath(fsPath)) { return false; }
        let touched = false;
        for (const s of this.rootsOf(fsPath)) {
            s.readings.delete(fsPath);
            s.modified.delete(fsPath);
            s.index = null;
            s.generation++;
            touched = true;
        }
        return touched;
    }

    /**
     * A file was created or deleted (what a rename fires too). A root holding
     * it walks again. Its resolutions go too, for any file: a dangling link can
     * have been waiting for exactly that one. A NOTE created or deleted
     * anywhere clears every root's resolutions, because a wikilink resolves
     * against the whole workspace's files and the nearest match can move to
     * another folder. A folder counts as a note here: renaming or deleting
     * one fires events for the folder alone, never for the notes inside it.
     * A path with no extension is taken for a folder, since the watcher does
     * not say which it is; a dotted folder name is the case that misses.
     */
    fileSetChanged(fsPath: string): boolean {
        let touched = false;
        for (const s of this.rootsOf(fsPath)) {
            s.notes = null;
            s.resolutions.clear();
            s.readings.delete(fsPath);
            s.modified.delete(fsPath);
            s.index = null;
            s.generation++;
            touched = true;
        }
        if (isNotePath(fsPath) || path.extname(fsPath) === "") {
            return this.invalidateResolutions() || touched;
        }
        return touched;
    }

    workspaceFoldersChanged(removedRoots: readonly string[]): void {
        // The watcher no longer covers a removed root. A later re-add must
        // re-list and re-read it instead of reviving the old note snapshot.
        for (const root of removedRoots) {
            const s = this.roots.get(root);
            if (!s) { continue; }
            s.notes = null;
            s.readings.clear();
            s.modified.clear();
        }
        this.invalidateResolutions();
    }

    private invalidateResolutions(): boolean {
        let touched = false;
        for (const s of this.roots.values()) {
            if (!s.building && s.resolutions.size === 0 && s.index === null) { continue; }
            s.resolutions.clear();
            s.index = null;
            s.generation++;
            touched = true;
        }
        return touched;
    }

    /** The index of `root`, assembled from what is cached and reading only what is not. */
    async indexFor(root: string): Promise<FolderIndex> {
        const s = this.state(root);
        if (s.index) { return s.index; }
        if (s.building) { return s.building; }
        const build = this.assemble(root, s).finally(() => { s.building = null; });
        s.building = build;
        return build;
    }

    private async assemble(root: string, s: RootState): Promise<FolderIndex> {
        for (let attempt = 0; ; attempt++) {
            const generation = s.generation;
            const index = await this.assembleOnce(root, s, generation);
            if (s.generation === generation) {
                s.index = index;
                return index;
            }
            if (attempt >= MAX_REBUILDS) { return index; }
        }
    }

    private async assembleOnce(root: string, s: RootState, generation: number): Promise<FolderIndex> {
        const live = () => s.generation === generation;
        let notes = s.notes;
        let truncated = s.truncated;
        if (!notes) {
            const listed = (await this.io.listNotes(root)).filter(isNotePath);
            ({ kept: notes, truncated } = smallestPaths(listed, FOLDER_INDEX_CAP));
            if (live()) { s.notes = notes; s.truncated = truncated; }
        }
        // Readings made by this build, kept apart so one taken before a change
        // can serve this build without being cached past it.
        const readings = new Map<string, NoteReading | null>();
        const times = new Map<string, number | null>();
        await Promise.all(notes.map(async (fsPath) => {
            if (s.readings.has(fsPath)) { return; }
            const [text, modified] = await Promise.all([this.io.readText(fsPath), this.io.modified?.(fsPath) ?? null]);
            const reading = text === null ? null : readNote(text);
            readings.set(fsPath, reading);
            times.set(fsPath, modified);
            if (live()) { s.readings.set(fsPath, reading); s.modified.set(fsPath, modified); }
        }));
        const readingOf = (fsPath: string) => s.readings.get(fsPath) ?? readings.get(fsPath) ?? null;
        const modifiedOf = (fsPath: string) => s.modified.get(fsPath) ?? times.get(fsPath) ?? null;

        // Every note the walk listed exists, whether or not the workspace file
        // index (capped on its own) reached it, so both answer `isFile`.
        const files = [...new Set([...await this.io.fileIndex(), ...notes])];
        const fileSet = new Set(files);
        const resolverIo: ResolverIo = {
            isFile: async (abs) => fileSet.has(abs),
            getFileIndex: async () => files,
        };
        const smartLinks = this.io.smartLinks(root);
        const nodePaths = new Set(notes.map((n) => underRoot(root, n)!));

        // A wikilink resolves by name against the whole folder, so the same
        // name from the same directory always lands on the same note: memoize
        // per directory rather than walking the file list once per link, and
        // keep the answers across assemblies until the file set changes.
        const memo = s.resolutions;
        const wikiScope = smartLinks ? this.io.wikiScopeForBuild?.() : undefined;
        let resolvedFresh = 0;
        const resolve = async (docFsPath: string, target: string, wiki: boolean): Promise<string | null> => {
            const key = `${wiki ? "w" : "l"}\u0000${smartLinks ? 1 : 0}\u0000${path.dirname(docFsPath)}\u0000${target}`;
            if (memo.has(key)) { return memo.get(key)!; }
            // A cold folder can hold thousands of references; hand the host
            // back its thread between batches rather than holding it for the
            // whole folder.
            if (++resolvedFresh % RESOLVE_BATCH === 0) { await this.io.yieldToHost?.(); }
            const ctx = { docFsPath, workspaceRootFsPath: root, smartLinks };
            const abs = wiki && smartLinks
                ? await resolveWikiTarget(target, ctx, { ...resolverIo, ...wikiScope?.(docFsPath) })
                : await resolveLinkPath(target, ctx, resolverIo);
            if (live()) { memo.set(key, abs); }
            return abs;
        };

        const nodes: FolderNode[] = [];
        const edges: FolderEdge[] = [];
        for (const fsPath of notes) {
            const rel = underRoot(root, fsPath)!;
            const reading = readingOf(fsPath);
            const stem = path.basename(fsPath, path.extname(fsPath));
            const meta = reading?.meta;
            nodes.push({
                path: rel,
                name: meta?.title ?? stem,
                type: meta?.type ?? null,
                tags: meta?.tags ?? [],
                status: meta?.status ?? null,
                trust: meta?.trust ?? null,
                staleAfter: meta?.staleAfter ?? null,
                modified: modifiedOf(fsPath),
            });
            for (const link of reading?.links ?? []) {
                if (link.path === "") { continue; }
                const abs = await resolve(fsPath, link.path, link.kind === "wiki");
                const inRoot = abs === null ? null : underRoot(root, abs);
                // A reference that resolves to a file which is not a note (an
                // image, a PDF) is not a relation between notes: it is left out
                // rather than drawn as a dangling note.
                if (inRoot !== null && !isNotePath(abs!)) { continue; }
                edges.push({
                    from: rel,
                    to: inRoot !== null && nodePaths.has(inRoot) ? inRoot : null,
                    target: link.path,
                    kind: link.kind,
                    text: link.text,
                    line: link.line,
                });
            }
        }
        const built: FolderIndex = { rootName: path.basename(root), nodes, edges, truncated };
        // Most rebuilds follow a save that changed no reference at all. Handing
        // back the object already sent lets the caller see that, and skip
        // re-sending a folder's worth of index for nothing.
        const text = JSON.stringify(built);
        const index = s.previous?.text === text ? s.previous.index : built;
        if (live()) { s.previous = { index, text }; }
        return index;
    }

    /** `fsPath` as the index names it under `root`, or null when the index does not hold it. */
    selfIn(root: string, fsPath: string, index: FolderIndex): string | null {
        const rel = underRoot(root, fsPath);
        return rel !== null && index.nodes.some((n) => n.path === rel) ? rel : null;
    }
}
