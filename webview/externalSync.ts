/**
 * externalSync.ts
 *
 * Cursor-preserving inbound sync. When the extension pushes a new document
 * state (external text-editor edit, undo/redo, git checkout, hot-exit restore),
 * a full editor rebuild would throw away the user's selection and scroll. This
 * module instead parses the new markdown into a ProseMirror doc, computes a
 * minimal diff against the current doc, and applies only the changed ranges —
 * so a caret or selection that isn't inside an edited region survives untouched.
 *
 * All work happens in DISPLAY space (image src = webview URIs), exactly like the
 * editor's own doc; the extension converts webview URIs back to file-relative
 * paths on save, so nothing display-only ever leaks into the file.
 *
 * On ANY failure (parse returns null, computeDocDiff throws on an incompatible
 * structure, or the applied transaction fails its self-check) this returns
 * false WITHOUT dispatching, and the caller falls back to the full-rebuild
 * (revert) path.
 */
import { type Editor, parserCtx } from "@milkdown/core";
import { computeDocDiff } from "@milkdown/plugin-diff";
import { EXTERNAL_SYNC_META } from "./plugins/docChange";
import { seedHeadingIds } from "./plugins/headingIdSync";
import { closeHistory, getView, type Node as ProseNode } from "./pm";

interface ChangedRange { fromA: number; toA: number; fromB: number; toB: number }

/**
 * What differs between two documents, first to last.
 *
 * `computeDocDiff` matches blocks one by one only up to a few hundred of them.
 * Past that it can answer with a single change over the whole document, and a
 * caret inside a replaced range goes to its end. So the blocks both documents
 * start and end with are set aside first, and it is given what is between them:
 * a few blocks, however long the document, unless changes landed far apart.
 */
function changedRanges(oldDoc: ProseNode, newDoc: ProseNode): readonly ChangedRange[] {
    const shorter = Math.min(oldDoc.childCount, newDoc.childCount);
    let start = 0;
    let offset = 0;
    while (start < shorter && oldDoc.child(start).eq(newDoc.child(start))) {
        offset += oldDoc.child(start).nodeSize;
        start++;
    }
    let after = 0;
    let tail = 0;
    while (after < shorter - start && oldDoc.child(oldDoc.childCount - 1 - after).eq(newDoc.child(newDoc.childCount - 1 - after))) {
        tail += oldDoc.child(oldDoc.childCount - 1 - after).nodeSize;
        after++;
    }
    const toA = oldDoc.content.size - tail;
    const toB = newDoc.content.size - tail;
    if (offset === toA && offset === toB) { return []; }
    // Blocks only added, or only removed: there is nothing to match them with.
    if (offset === toA || offset === toB) { return [{ fromA: offset, toA, fromB: offset, toB }]; }
    return computeDocDiff(oldDoc.cut(offset, toA), newDoc.cut(offset, toB)).map((change) => ({
        fromA: change.fromA + offset, toA: change.toA + offset,
        fromB: change.fromB + offset, toB: change.toB + offset,
    }));
}

/**
 * Applies `newMarkdown` to the editor as a minimal ProseMirror diff.
 *
 * @returns true when the diff was computed, verified and dispatched; false when
 * the caller must fall back to a full rebuild. A false return never leaves a
 * partial transaction applied — the self-check runs on the prospective
 * transaction before it is dispatched.
 */
export function applyExternalSync(
    editor: Editor,
    newMarkdown: string,
    options: { intoHistory?: boolean } = {},
): boolean {
    try {
        return editor.action((ctx) => {
            const view = getView(ctx);
            const parser = ctx.get(parserCtx);
            const parsed = parser(newMarkdown);
            if (!parsed) {
                return false;
            }
            // The live document's headings carry ids and a fresh parse's don't,
            // so unseeded every heading reads as changed.
            const newDoc = seedHeadingIds(ctx, parsed, {});

            const changes = changedRanges(view.state.doc, newDoc);
            let tr = view.state.tr;
            // Apply changes from last to first: reverse iteration keeps every
            // earlier offset valid as later ranges are replaced (changeset
            // guarantees the changes are ordered and non-overlapping). This
            // mirrors the diff plugin's own acceptAll path.
            for (let i = changes.length - 1; i >= 0; i--) {
                const change = changes[i];
                tr = tr.replace(
                    change.fromA,
                    change.toA,
                    newDoc.slice(change.fromB, change.toB),
                );
            }

            // Self-check BEFORE dispatch: the assembled transaction must
            // reproduce newDoc exactly. If the diff/apply was lossy (rare
            // structural edge cases), bail so the caller rebuilds instead of
            // dispatching a corrupt intermediate doc.
            if (!tr.doc.eq(newDoc)) {
                return false;
            }

            // Tag the transaction so it is recognizable as inbound sync, and
            // keep it out of the webview's local undo history — these changes
            // originate outside the webview (VS Code's own undo/redo, git, a
            // side-by-side text editor), so they must not create phantom
            // entries in the ProseMirror history stack. The addToHistory tag
            // governs ONLY undo history. The meta answers per-TRANSACTION
            // questions (slashMenu's history gate); suppressing the
            // save-pipeline echo needs a span over this whole dispatch and is
            // the caller's job (`_applyingExternal` in editor.ts — see its
            // declaration for why the meta cannot express that, MAR-152).
            tr.setMeta(EXTERNAL_SYNC_META, true);
            // The one exception (plugins/agentPending): an agent's write in
            // answer to a request made at the caret is the user's own edit,
            // and undoes like a paste.
            if (options.intoHistory) {
                // Its own undo step, never grouped with a neighbouring
                // keystroke or with another sync, so Cmd+Z removes exactly it.
                closeHistory(tr);
            } else {
                tr.setMeta("addToHistory", false);
            }
            view.dispatch(tr);
            return true;
        });
    } catch {
        // parser throw, computeDocDiff RangeError, or any dispatch failure.
        return false;
    }
}
