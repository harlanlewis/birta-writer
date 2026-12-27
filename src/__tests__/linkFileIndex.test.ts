import { realpath } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as vscode from "vscode";
import { SuggestionProviders, type SuggestionHost } from "../suggestionProviders";
import { resolveWikiTarget } from "../utils/linkResolver";

// workspace.fs has no canonical path operation.
vi.mock("node:fs/promises", () => ({ realpath: vi.fn() }));

/**
 * Link discovery includes a workspace-wide fallback and a separate index
 * for the owning folder. Each retains the same cut on every open:
 * `findFiles` with a `maxResults` keeps whichever files
 * the walk met first, in an order that is not stable between runs, so a
 * `[[Foo]]` could resolve on one open and dangle on the next (MAR-492's
 * shape, in the second place it lived).
 */
describe("getLinkFileIndex", () => {
    const findFiles = vscode.workspace.findFiles as unknown as ReturnType<typeof vi.fn>;
    const host: SuggestionHost = {
        workspaceRootFor: () => "/ws",
        imageUriMapFor: () => new Map(),
    };
    // Written here rather than read off the class: a test that takes its size
    // from the code under test enumerates nothing when that code has no such
    // constant, and then agrees with itself. Replayed against the pre-fix
    // provider, this file's first version passed that way.
    const cap = 2000;

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("the cap this file enumerates past should be the one the index keeps", () => {
        expect(SuggestionProviders.LINK_FILE_CAP).toBe(cap);
    });

    function shuffled<T>(items: readonly T[], seed: number): T[] {
        const out = items.slice();
        let s = seed;
        for (let i = out.length - 1; i > 0; i--) {
            s = (s * 1103515245 + 12345) & 0x7fffffff;
            const j = s % (i + 1);
            [out[i], out[j]] = [out[j]!, out[i]!];
        }
        return out;
    }

    it("a workspace past the cap should keep the same files whatever order the walk lists them", async () => {
        const paths = Array.from({ length: cap + 300 }, (_, i) => `/ws/n${String(i).padStart(4, "0")}.md`);
        expect(paths.length).toBeGreaterThan(cap);
        const expected = paths.slice().sort().slice(0, cap);
        expect(expected).toHaveLength(cap);
        const seen: string[][] = [];
        for (const order of [paths, paths.slice().reverse(), shuffled(paths, 7)]) {
            findFiles.mockResolvedValueOnce(order.map((p) => vscode.Uri.file(p)));
            const index = await new SuggestionProviders(host).getLinkFileIndex();
            seen.push([...index]);
        }
        expect(seen).toHaveLength(3);
        expect(seen[0]).toEqual(expected);
        expect(seen[1]).toEqual(expected);
        expect(seen[2]).toEqual(expected);
    });

    it("the walk should be asked for everything, so the cut is the index's and not the walk's", async () => {
        findFiles.mockResolvedValueOnce([vscode.Uri.file("/ws/a.md")]);
        await new SuggestionProviders(host).getLinkFileIndex();
        expect(findFiles).toHaveBeenCalledTimes(1);
        expect(findFiles.mock.calls[0]).toHaveLength(2);
    });

    it("a workspace under the cap should keep every file", async () => {
        findFiles.mockResolvedValueOnce(["/ws/b.md", "/ws/a.md"].map((p) => vscode.Uri.file(p)));
        const index = await new SuggestionProviders(host).getLinkFileIndex();
        expect(index).toEqual(["/ws/a.md", "/ws/b.md"]);
    });
});

describe("folder-scoped link discovery", () => {
    const large = vscode.Uri.file("/a/large");
    const vault = vscode.Uri.file("/z/vault");
    const nested = vscode.Uri.file("/z/vault/nested");
    const doc = { uri: vscode.Uri.joinPath(nested, "source.md") } as vscode.TextDocument;
    const note = vscode.Uri.joinPath(nested, "deep", "Vault.md");
    const across = vscode.Uri.joinPath(large, "Across.md");
    const sibling = vscode.Uri.joinPath(large, "Vault.md");
    const escaped = vscode.Uri.joinPath(nested, "portal", "Outside.md");

    const provider = () => new SuggestionProviders({
        workspaceRootFor: () => nested.fsPath,
        imageUriMapFor: () => new Map(),
    });

    async function suggestions(index: SuggestionProviders, query: string) {
        const postMessage = vi.fn();
        await index.getLinkTargetSuggestions(doc, { webview: { postMessage } } as unknown as vscode.WebviewPanel, "r", query);
        return postMessage.mock.calls[0][0].items;
    }

    async function resolve(index: SuggestionProviders, name: string) {
        return resolveWikiTarget(name, {
            docFsPath: doc.uri.fsPath, workspaceRootFsPath: nested.fsPath, smartLinks: true,
        }, {
            isFile: async () => false,
            getFileIndex: () => index.getLinkFileIndex(),
            ...index.wikiIndexFor(doc.uri),
        });
    }

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(vscode.workspace.getWorkspaceFolder).mockReturnValue({ uri: nested, name: "Nested", index: 2 });
        vi.mocked(realpath).mockImplementation(async (file) => String(file));
        vi.mocked(vscode.workspace.fs.stat).mockResolvedValue({ type: vscode.FileType.File, ctime: 0, mtime: 0, size: 0 });
        const entries = [
            across, sibling, note,
            ...Array.from({ length: 2100 }, (_, n) => vscode.Uri.joinPath(large, `book-${n}.txt`)),
        ];
        vi.mocked(vscode.workspace.findFiles).mockImplementation(async (glob) =>
            typeof glob === "string" ? entries : entries.filter((uri) => uri.path.startsWith(glob.baseUri.path + "/")),
        );
    });

    afterEach(() => {
        vi.mocked(vscode.workspace.getWorkspaceFolder).mockReset();
        vi.mocked(vscode.workspace.findFiles).mockReset();
        vi.mocked(vscode.workspace.fs.stat).mockReset();
    });

    it("an earlier over-cap root should not hide a nested folder's note in completion", async () => {
        expect(await suggestions(provider(), "Vault")).toEqual([{ relative: "deep/Vault.md", rootRelative: "/deep/Vault.md" }]);
    });

    it("a duplicate name should prefer the owning folder, while a missing name should still resolve across roots", async () => {
        const index = provider();
        expect(await resolve(index, "Vault")).toBe(note.fsPath);
        expect(await resolve(index, "Across")).toBe(across.fsPath);
    });

    it("a workspace Markdown target should still outrank an owning-folder image", async () => {
        const image = vscode.Uri.joinPath(nested, "Vault.png");
        vi.mocked(vscode.workspace.findFiles).mockImplementation(async (glob) =>
            typeof glob === "string" ? [sibling, image] : [image],
        );

        expect(await resolve(provider(), "Vault")).toBe(sibling.fsPath);
    });

    it("a candidate escaping through a directory symlink should neither complete nor resolve through the fallback", async () => {
        vi.mocked(vscode.workspace.findFiles).mockResolvedValue([escaped, note]);
        vi.mocked(realpath).mockImplementation(async (file) =>
            file === escaped.fsPath ? `${nested.fsPath}-sibling/Outside.md` : String(file),
        );
        const index = provider();

        expect(await suggestions(index, "Outside")).toEqual([]);
        expect(await resolve(index, "Outside")).toBeNull();
        expect(await resolve(index, "Vault")).toBe(note.fsPath);
    });

    it("invalid higher-ranked candidates should not use up the completion slots", async () => {
        const invalid = Array.from({ length: 20 }, (_, n) => vscode.Uri.joinPath(nested, `a${n}.md`));
        vi.mocked(vscode.workspace.findFiles).mockResolvedValue([...invalid, note]);
        vi.mocked(vscode.workspace.fs.stat).mockImplementation(async (uri) => {
            if (uri.fsPath !== note.fsPath) { throw new Error("ENOENT"); }
            return { type: vscode.FileType.File, ctime: 0, mtime: 0, size: 0 };
        });

        expect(await suggestions(provider(), "")).toEqual([{ relative: "deep/Vault.md", rootRelative: "/deep/Vault.md" }]);
    });

    it("a file creation during the owning-folder search should not resolve the name in another folder", async () => {
        const pending = Promise.withResolvers<vscode.Uri[]>();
        vi.mocked(vscode.workspace.findFiles).mockReturnValueOnce(pending.promise);
        const index = provider();
        const stale = resolve(index, "Vault");

        index.invalidateFor(vscode.Uri.joinPath(nested, "new.txt"));
        pending.resolve([note]);

        expect(await stale).toBe(note.fsPath);
    });

    it("a file created in a sibling root should not discard a pending local search", async () => {
        const pending = Promise.withResolvers<vscode.Uri[]>();
        vi.mocked(vscode.workspace.findFiles).mockReturnValueOnce(pending.promise);
        const index = provider();
        const local = resolve(index, "Vault");

        index.invalidateFor(vscode.Uri.joinPath(large, "new.txt"));
        pending.resolve([note]);

        expect(await local).toBe(note.fsPath);
        expect(vscode.workspace.findFiles).toHaveBeenCalledOnce();
    });

    it("an exact cross-root name should not be replaced by a cleaned-up local name", async () => {
        const name = "Vault a123456789abcdef0123456789abcdef";
        const exact = vscode.Uri.joinPath(large, `${name}.md`);
        vi.mocked(vscode.workspace.findFiles)
            .mockImplementation(async (glob) => typeof glob === "string" ? [exact] : [note]);

        expect(await resolve(provider(), name)).toBe(exact.fsPath);
    });

    it("a cold search shared by completion and resolution should return the same current candidates", async () => {
        const pending = Promise.withResolvers<vscode.Uri[]>();
        vi.mocked(vscode.workspace.findFiles).mockReturnValue(pending.promise);
        const index = provider();
        const completion = suggestions(index, "Vault");
        const target = resolve(index, "Vault");
        pending.resolve([note]);

        expect(await completion).toEqual([{ relative: "deep/Vault.md", rootRelative: "/deep/Vault.md" }]);
        expect(await target).toBe(note.fsPath);
        expect(vscode.workspace.findFiles).toHaveBeenCalledOnce();
    });

    it("an invalidated search should not return results from a removed folder or replace a newer listing", async () => {
        const pending = Promise.withResolvers<vscode.Uri[]>();
        vi.mocked(vscode.workspace.findFiles).mockReturnValueOnce(pending.promise);
        const index = provider();
        const stale = suggestions(index, "Vault");

        index.invalidateLinkFileIndex();
        vi.mocked(vscode.workspace.getWorkspaceFolder).mockReturnValue({ uri: vault, name: "Vault", index: 1 });
        const fresh = [{ relative: "deep/Vault.md", rootRelative: "/nested/deep/Vault.md" }];
        expect(await suggestions(index, "Vault")).toEqual(fresh);
        pending.resolve([note]);
        expect(await stale).toEqual([]);
        expect(await suggestions(index, "Vault")).toEqual(fresh);
    });
});
