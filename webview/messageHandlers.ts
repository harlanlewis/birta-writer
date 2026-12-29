/**
 * messageHandlers.ts
 * 
 * Dispatches Extension -> WebView messages.
 *
 * Maps each message type to its handler function, decoupling the messages and
 * keeping dispatch type-safe. Handlers receive the external capabilities they
 * need via dependency injection, which keeps them testable and maintainable.
 */

import type { Editor } from "@milkdown/core";
import type { EditorView } from "./pm";
import type { ToWebviewMessage, TableWrapMode } from "../shared/messages";
import { clampFontSizePercent } from "../shared/fontPresets";
// The extension always sends `lineMap`, so this only ever runs when it somehow
// did not — and then computing it locally, from the very content the message
// carried, is strictly better than the empty map that used to be substituted.
// An empty map degrades EVERY consumer silently (scroll-to-line, the find bar's
// raw-source fallback, the line-number gutter). The `??` short-circuits in the
// normal case, so this costs the mount path nothing.
import { computeLineMap } from "../shared/lineMap";
import { applyBlockHandles } from "./utils/blockHandles";
import { setMermaidThemeMode, setPlantUmlThemeMode } from "./components/codeBlock";
import { applyFoldingControls } from "./utils/foldingControls";
import { foldPluginKey, type FoldMeta } from "./plugins/foldState";
import { bankOpenHtmlPanel } from "./components/htmlView";
import { bankOpenBlockSourcePanel } from "./components/blockSource";
import { setImageUriMap } from "./components/imageView";
import { setDocumentBase } from "./components/imageView/documentBase";
import { dispatchPathSuggestions } from "./components/pathLink/pathComplete";
import { dispatchLinkTargetSuggestions, dispatchLinkTargetPicked, dispatchLinkTargetResolved } from "./components/pathLink/linkTargetComplete";
import { dispatchImgPathSuggestions, dispatchImagePathResolved } from "./components/imageView/imgPathComplete";
import { setLogTableSel, syncExternalContent, flushOwesEdits, flushPendingEdit, acknowledgeFlush } from "./editor";
import { regateCalcCues, regateNoteMarkers, setProofreadConfig, failAgentRun, markAgentRunning, reportAgentProgress, settleAgentRun } from "./plugins";
import { mergeAgentResult } from "./editor";
import { notifyAgentMergeResult } from "./messaging";
import { t } from "./i18n";
import { mark } from "./perf";
import { setReadOnly } from "./readOnly";
import { applyLintResults } from "./plugins/proofread";
import { withScrollAnchor } from "./utils/scrollAnchor";
import { notifySwitchToTextEditor, getWebviewState, setWebviewState, setBaseSyncVersion, notifyFlushResult, notifyPerfMarks, notifyEditorContextResult } from "./messaging";
import type { EditorSelectionContext } from "../shared/agentContext";
import { renderFrontmatterPanel, refreshFrontmatterEmptyState } from "./components/frontmatter";
import { dispatchFmSuggestions } from "./components/frontmatter/suggestMenu";
import { receiveFolderIndex, receiveFolderRecents, receiveRecentFiles, receiveSubjectNames, setFolderGraphEnabled, syncFolderOverviewAvailability } from "./links/folderIndex";
import { showStartView } from "./links/folderOverviewCommand";
import { runEditorCommand } from "./editorCommands";
import { refreshShortcutsHelpIfLoaded } from "./components/shortcutsHelp/loader";
import { hostHas, setHostCapabilities } from "../shared/hostProfile";
import { answerPaletteCommandsRequest, repostPaletteCommandsIfAsked } from "./paletteCommands";
import { hideTooltip, showTooltipForRect } from "./ui/tooltip";
import {
    handleImageUploaded,
    handleImageUploadError,
    handleProjectImagesList,
} from "./imageUpload";
import { handleUnfurlResult } from "./unfurl";
import { handleEmbedMetaResult } from "./embedMeta";
import { handleLinkCardResult } from "./linkCardMeta";
import { handleEmbedCardResult, setConnectorStates } from "./embedConnector";
import { regateEmbeds } from "./plugins/embed";
import { setWhatsNewUnread } from "./components/toolbar/settingsMenu";
import { setAgentRoute } from "./agentRoute";
import { closeAgentPanel, resolveAgentAttachment, setAgentCapabilities, setAgentSkills } from "./agentPanelController";
import { resolveNativeDatePicker } from "./dateInsert";
import { resolveHostDiagnostics, resolveHostPrompt } from "./hostPrompt";

// ── Global table wrap mode ─────────────────────────────────
let currentTableWrap: TableWrapMode = "normal";

/** Update table cells' overflow-wrap property from the current tableWrap config. */
export function applyTableWrap(wrap: TableWrapMode): void {
    currentTableWrap = wrap;
    const root = document.documentElement;
    switch (wrap) {
        case "aggressive":
            root.style.setProperty("--tbl-ow", "anywhere");
            break;
        case "normal":
            root.style.setProperty("--tbl-ow", "break-word");
            break;
        case "none":
            root.style.setProperty("--tbl-ow", "normal");
            break;
    }
}

// ── Type definitions ───────────────────────────────────────

type ExtractMessage<T extends ToWebviewMessage["type"]> = Extract<ToWebviewMessage, { type: T }>;

/** Message-handler function type. */
export type Handler<T extends ToWebviewMessage["type"] = ToWebviewMessage["type"]> = (
    msg: ExtractMessage<T>,
    container: HTMLElement,
) => void | Promise<void>;

/** Toolbar controller interface. */
export interface ToolbarController {
    onSelectionChange(view: EditorView): void;
    /** Blank the bar while focus is in a nested editable island (a callout title). */
    setDetached(): void;
    setDebugMode(enabled: boolean): void;
    /** Rebuild the toolbar for a changed per-item placement config. */
    applyConfig(config: import("../shared/messages").ToolbarConfig): void;
    /**
     * Re-place the bar's items: the set of them that may be placed has
     * changed under it, because the syntax target moved
     * (shared/syntaxSets.ts) or the host withdrew a capability
     * (shared/hostProfile.ts). Nothing is built here; every item already
     * exists, and what this recomputes is which of them the bar carries.
     */
    refreshOfferedItems(): void;
    /** Update the font picker's active-preset indicator (and, when provided, its per-preset stack previews). */
    setFontPreset(preset: import("../shared/messages").FontPreset, stacks?: import("../shared/messages").FontStacks): void;
    /** Update the font picker's size-stepper display (percent). */
    setFontSize(size: number): void;
    /** Update the typography menu's content-width segmented control (and cache the fixed width). */
    setContentWidth(mode: import("../shared/contentWidth").ContentWidthMode, fixedCss?: string): void;
    /** Update the typography menu's block-handles radio rows. */
    setBlockHandles(mode: import("../shared/blockHandles").BlockHandlesMode): void;
    /** Show/hide the disk-drift badge (file on disk changed vs unsaved edits). */
    setSyncConflict(active: boolean): void;
    /** Show the Logseq badge with the reason's tooltip, or hide it (null). */
    setLogseq(reason: import("../shared/messages").LogseqReason | null): void;
}

/** Editor state-management interface. */
export interface EditorStateAccessor {
    getEditor: () => Editor | null;
    setEditor: (editor: Editor | null) => void;
    setLineMap: (lineMap: number[]) => void;
    getMarkdownSource: () => string;
    setMarkdownSource: (source: string) => void;
}

/** Editor actions interface. */
export interface EditorActions {
    /**
     * Put the caret at a DOCUMENT line (frontmatter included) and, when given, a
     * column. Needs no layout, so it can run before the first paint settles.
     */
    placeCaretAtLine: (line: number, column?: number, anchor?: { line: number; column?: number }) => void;
    /** Scroll the block for a DOCUMENT line to the viewport centre. Needs layout. */
    scrollToDocumentLine: (line: number) => void;
    /**
     * Run a reveal of a DOCUMENT line once the model holds that line: now, or
     * when a progressive open's last chunk lands. Dropped when the reader
     * has moved the caret meanwhile, because the place they chose outranks
     * the one the reveal was asked for.
     */
    whenLineHeld: (line: number, reveal: () => void) => void;
    /** The source position (document line, optional column) a mode switch carries out. */
    getSwitchTarget: () => { line: number; column?: number; anchorLine?: number; anchorColumn?: number } | undefined;
    /** The live selection context for a coding-agent bridge pull, or null when unmappable. */
    getSelectionContext: () => EditorSelectionContext | null;
    /** Record how many source lines the frontmatter occupies (MAR-23). */
    setLineOffset: (offset: number) => void;
    /**
     * (Re)build the editor. `format` selects the document's FormatModule and
     * is carried only by `init`; re-init paths (externalUpdate fallback) omit
     * it and reuse the format the document opened with.
     */
    initEditor: (container: HTMLElement, markdown: string, format?: import("../shared/messages").DocumentFormat) => Promise<void>;
    retryScroll: (fn: () => void) => void;
    /**
     * `init` has been handled, whether or not the editor mounted: the page's
     * first screen is up once its side panels settle (`webview/firstScreen.ts`).
     */
    announceFirstScreen: () => void;
    getEditorView: () => EditorView | null;
    /** Refreshes the table-of-contents panel after an inbound diff sync. */
    refreshToc: () => void;
    /** Flips the table-of-contents panel to the given dock side. */
    setTocPosition: (position: import("../shared/messages").TocPosition) => void;
    /** Applies a birta.tocVisibility change (no re-persist). */
    setTocVisibility: (visibility: import("../shared/messages").TocVisibility) => void;
    /** Applies a birta.tocWidth change (no re-persist). */
    setTocWidth: (width: number) => void;
    /** Applies a birta.notes.customMarkers change to the Notes review tab. */
    setNotesMarkers: (markers: string[]) => void;
    /** Applies a birta.review.groupByType change to both review tabs. */
    setReviewGroupByType: (grouped: boolean) => void;
    /**
     * Applies a birta.lineNumbers change. Turning it ON is what first loads the
     * gutter's module (utils/lineNumbersLoader.ts); turning it off removes the
     * layer from the DOM.
     */
    setLineNumbers: (enabled: boolean) => void;
    /**
     * Applies the host's answer for the formatting row (`setFormattingRowExpanded`):
     * another of the host's pages opened or shut it, and this one follows
     * without posting the flip back.
     */
    setFormattingRowExpanded: (expanded: boolean) => void;
    /**
     * The file explorer's five inbound messages (MAR-460), each straight
     * through to the lazily-loaded panel's gate (utils/fileExplorerLoader.ts),
     * which buffers what arrives before its chunk has landed. `projectRoot`
     * with a non-null root is what loads the chunk in the first place.
     */
    setProjectRoot: (root: import("../shared/messages").ProjectRoot | null, showHidden: boolean, expanded?: readonly string[]) => void;
    applyDirectoryListing: (listing: Extract<ToWebviewMessage, { type: "directoryListing" }>) => void;
    setCurrentProjectFile: (path: string | null) => void;
    directoryChanged: (paths: string[]) => void;
    setFileExplorerShowHidden: (showHidden: boolean) => void;
    setFileExplorerFloor: (width: number) => void;
    /**
     * The host's path bar segments, or null for no bar; straight through to
     * the lazily-loaded bar's gate (utils/pathBarLoader.ts).
     */
    setPathBar: (segments: readonly import("../shared/messages").PathBarSegment[] | null) => void;
}

/** Message-handler dependencies. */
export interface MessageHandlerDeps {
    state: EditorStateAccessor;
    actions: EditorActions;
    topbarTb: ToolbarController | null;
}

/**
 * The same bag with no scroll offset in it.
 *
 * OPENING a file lands at the top; a VIEW coming back lands where it was left.
 * Those are two different questions and one bag was answering both, so a file
 * opened months later opened wherever it was last read (confirmed against the
 * running Mac app: the same note, launched with a remembered offset of 900 and
 * with none, opens at 900 and at 0).
 *
 * The seam is WHICH bag the offset is taken from, which is why this is a
 * filter here rather than a flag the host sets. `msg.viewState` is the host's
 * PER-FILE memory: it outlives the view, so every open would inherit it. The
 * live bag (`getWebviewState`, VS Code's `getState`) belongs to THIS view: it
 * survives a tab hide, a webview revival and a settings reload, and is empty
 * for a file being opened. So the offset rides the live bag alone and the rule
 * needs no host to declare it.
 *
 * Everything else in the bag is document state that SHOULD outlive the view
 * (table widths, folds, list numbering), so this takes one key rather than
 * refusing the bag.
 *
 * A host that wants a remount to keep its place puts the offset in the LIVE
 * bag, which is what the Mac app's `acquireVsCodeApi` shim seeds from
 * `viewStateJSON`; `ViewStateOnOpen` in Swift is the other half of this rule.
 */
function withoutScroll(bag: Record<string, unknown>): Record<string, unknown> {
    if (!("scrollY" in bag)) { return bag; }
    const { scrollY: _dropped, ...rest } = bag;
    return rest;
}

// ── Message-handler factory ────────────────────────────────

/** Create the message handlers. */
export function createMessageHandlers(
    deps: MessageHandlerDeps,
): { [K in ToWebviewMessage["type"]]?: Handler<K> } {
    const { state, actions, topbarTb } = deps;
    const { getEditor, setEditor, setLineMap, getMarkdownSource, setMarkdownSource } = state;
    const { placeCaretAtLine, scrollToDocumentLine, whenLineHeld, getSwitchTarget, getSelectionContext, setLineOffset, initEditor, retryScroll, announceFirstScreen, getEditorView, refreshToc, setTocPosition, setTocVisibility, setTocWidth, setNotesMarkers, setReviewGroupByType } = actions;

    /**
     * Rebuild the embed decorations after a gate flip. A no-op before the editor
     * exists (a gate can change while the panel is still initializing) — the
     * first decoration pass reads the current gates anyway.
     */
    const regateEmbedsIfPossible = (): void => {
        const view = getEditorView();
        if (view) { regateEmbeds(view); }
    };

    return {
        async init(msg, container) {
            mark("init-received");
            // Seed the webview state bag from the extension's per-URI echo
            // BEFORE anything reads it (frontmatter collapse below, fold
            // anchors at editor creation, scroll restore). PER-KEY merge,
            // live bag winning: when VS Code itself restored the webview
            // (tab hide, window reload) the live bag is fresher — but a
            // revived bag that merely LACKS a key (a stale `{scrollY}` from
            // an older session) must not discard everything the extension
            // remembered. The old all-or-nothing skip did exactly that: one
            // stale key silently reverted every table width and fold.
            if (msg.viewState) {
                setWebviewState({ ...withoutScroll(msg.viewState), ...(getWebviewState() ?? {}) });
            }
            setBaseSyncVersion(msg.syncVersion);
            setMarkdownSource(msg.content);
            setLineMap(msg.lineMap ?? computeLineMap(msg.content));
            setLineOffset(msg.lineOffset ?? 0);
            renderFrontmatterPanel(msg.frontmatter);
            if (msg.imageUriMap) {
                setImageUriMap(msg.imageUriMap);
            }
            setDocumentBase(msg.documentBase);
            if (msg.tableWrap) {
                applyTableWrap(msg.tableWrap);
            }
            // In a finally, so a mount that throws still says so: a host
            // holding the page back would otherwise hold back the crash
            // banner too, until its own bound ran out.
            try {
                await initEditor(container, msg.content, msg.format);
                window.focus();
                if (msg.scrollToLine) {
                    const line = msg.scrollToLine;
                    // The caret needs only the document, so it lands as soon as the
                    // model holds the line (at once, unless a progressive open has
                    // it in the streamed tail); the scroll waits for the first
                    // blocks to have a measurable height.
                    whenLineHeld(line, () => {
                        placeCaretAtLine(
                            line,
                            msg.scrollToColumn,
                            msg.scrollToAnchorLine !== undefined
                                ? { line: msg.scrollToAnchorLine, column: msg.scrollToAnchorColumn }
                                : undefined,
                        );
                        retryScroll(() => scrollToDocumentLine(line));
                    });
                } else {
                    const saved = getWebviewState();
                    if (saved?.scrollY) {
                        retryScroll(() =>
                            window.scrollTo({ top: saved.scrollY as number }),
                        );
                    }
                }
            } finally {
                announceFirstScreen();
            }
        },
        async externalUpdate(msg, container) {
            // Bank an open source panel BEFORE the incoming content replaces
            // local state, so the user's uncommitted text is part of what the
            // merge re-bases rather than something it overwrites. The panel
            // lives in a NodeView that any transaction touching its node
            // recreates, and `destroy` does not commit; a focused element
            // removed from the document fires no blur, so without this the
            // typed value is dropped with nothing to undo. Same seam as
            // flushSave and the mode switch.
            const openView = getEditorView();
            if (openView) {
                bankOpenHtmlPanel(openView);
                bankOpenBlockSourcePanel(openView);
            }
            // Record the version we're syncing to so subsequent outbound edits
            // carry it as baseSyncVersion (stale-update rejection on the
            // extension side).
            setBaseSyncVersion(msg.syncVersion);
            setMarkdownSource(msg.content);
            setLineMap(msg.lineMap ?? computeLineMap(msg.content));
            setLineOffset(msg.lineOffset ?? 0);
            renderFrontmatterPanel(msg.frontmatter);
            if (msg.imageUriMap) {
                setImageUriMap(msg.imageUriMap);
            }
            if (msg.tableWrap) {
                applyTableWrap(msg.tableWrap);
            }
            // Cursor-preserving diff apply; on any failure fall back to a full
            // rebuild exactly like revert (which loses the selection but is
            // guaranteed correct).
            if (syncExternalContent(msg.content)) {
                refreshToc();
            } else {
                await initEditor(container, msg.content);
            }
        },
        requestSwitchToTextEditor() {
            notifySwitchToTextEditor(getSwitchTarget());
        },
        datePickerResult(msg) {
            // The host's own picker closed. A dismissal reports a null date
            // and still arrives, so the request is always retired.
            resolveNativeDatePicker(msg.id, msg.date);
        },
        hostPromptResult(msg) {
            // One step of a flow, answered by the host. A cancel arrives as a
            // null value rather than as silence, so the request is always
            // retired; an id the table does not know is dropped.
            resolveHostPrompt(msg.id, {
                value: msg.value,
                ...(msg.unsupported && { unsupported: msg.unsupported }),
            });
        },
        hostDiagnosticsResult(msg) {
            resolveHostDiagnostics(msg.id, msg.diagnostics);
        },
        requestEditorContext(msg) {
            // A coding-agent bridge (src/agentBridge/) asked for the live file
            // selection. Compute it from the current editor state and reply. This
            // is the ONLY driver of the mapping — nothing runs on the editor's own
            // selection-change path — so the editor pays nothing until an agent asks.
            notifyEditorContextResult(msg.id, getSelectionContext());
        },
        scrollToLine(msg) {
            let scrollAttempts = 0;
            const tryScrollNow = () => {
                const view = getEditorView();
                if (view) {
                    // Arriving from the raw editor or a search hit: the caret
                    // moves too, so typing continues where the user landed
                    // rather than at the top of the document (MAR-23).
                    whenLineHeld(msg.line, () => {
                        placeCaretAtLine(
                            msg.line,
                            msg.column,
                            msg.anchorLine !== undefined
                                ? { line: msg.anchorLine, column: msg.anchorColumn }
                                : undefined,
                        );
                        scrollToDocumentLine(msg.line);
                    });
                } else if (scrollAttempts < 8) {
                    scrollAttempts++;
                    setTimeout(tryScrollNow, 250);
                }
            };
            tryScrollNow();
        },
        lineMapUpdate(msg) {
            // A map only when one was sent. A frontmatter-only edit changes how
            // far the body is pushed down and nothing about the body itself, so
            // a host with no map of its own sends the offset alone rather than
            // a map it would have to recompute to keep the one it has.
            if (msg.lineMap) { setLineMap(msg.lineMap); }
            setLineOffset(msg.lineOffset ?? 0);
        },
        flushSave(msg) {
            // A save is imminent: serialize the live document NOW (bypassing the
            // throttle) and reply so the extension writes the freshest content.
            // An open HTML source panel banks its edit first (blur commits
            // synchronously), so the flush cannot persist bytes older than
            // what the panel shows — the same seam the mode switch has.
            const view = getEditorView();
            if (view) {
                bankOpenHtmlPanel(view);
                bankOpenBlockSourcePanel(view);
            }
            notifyFlushResult(msg.id, flushPendingEdit(msg.id), flushOwesEdits());
        },
        flushAck(msg) {
            // The extension's verdict on our flushResult: commit the parked
            // baseline candidate (applied) or abandon it and re-sync (discarded).
            acknowledgeFlush(msg.id, msg.applied);
        },
        __testInsertText(msg) {
            // TEST-ONLY (see the message's declaration): insert text at the caret
            // via a real ProseMirror transaction, so the integration suite can put
            // the editor genuinely ahead of the backing document.
            const view = getEditorView();
            if (!view) { return; }
            // Trip the "user has interacted" gate exactly as a real keystroke does
            // (capture-phase keydown listener in editor.ts); without it the update
            // listener skips the sync and the edit would never reach the document.
            document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: msg.text.slice(0, 1) }));
            view.focus();
            view.dispatch(view.state.tr.insertText(msg.text, view.state.selection.to));
        },
        __getPerfMarks(msg) {
            // TEST-ONLY (see the message's declaration): reply with the `mdw:`
            // marks (prefix stripped) already stamped by webview/perf.ts, so the
            // integration suite can measure real launch time in a live VS Code
            // webview and validate the headless harness against reality (MAR-191).
            const marks: Record<string, number> = {};
            for (const e of performance.getEntriesByType("mark")) {
                if (e.name.startsWith("mdw:")) { marks[e.name.slice(4)] = e.startTime; }
            }
            notifyPerfMarks(msg.id, marks);
        },
        setDebugMode(msg) {
            setLogTableSel(msg.enabled);
            topbarTb?.setDebugMode(msg.enabled);
        },
        imageUploaded(msg) {
            handleImageUploaded(msg.id, msg.url);
        },
        agentRun(msg) {
            // The life of an `/ai` background run (plugins/agentPending): the
            // marker shows on `running`, clears on `done`, and a `done` that
            // carries the file's text is the reload VS Code refused because
            // the user typed meanwhile, merged here around their edits.
            const view = getEditorView();
            if (!view) { return; }
            switch (msg.status) {
                case "running":
                    markAgentRunning(view, msg.requestId, msg.harness);
                    return;
                case "failed":
                    failAgentRun(view, msg.requestId, msg.message ?? "", msg.harness);
                    return;
                case "done": {
                    if (msg.text !== undefined) {
                        // The MERGE is the page's; saying what it did is not.
                        // The host reports a merge that left changes out, and
                        // says something the page cannot: in VS Code, that the
                        // file on disk holds the agent's full version and
                        // Compare on the drift badge shows both
                        // (`reportAgentMerge`). A second account from here
                        // would be the same event twice, in the vaguer of the
                        // two voices.
                        notifyAgentMergeResult(
                            msg.requestId, mergeAgentResult(msg.requestId, msg.text));
                    }
                    settleAgentRun(view, msg.requestId);
                    return;
                }
                case "cancelled":
                case "handedOff":
                    settleAgentRun(view, msg.requestId);
                    return;
            }
        },
        agentProgress(msg) {
            // What a live run is doing, for the corner notice. A line for a
            // run that has already settled is dropped by the plugin, which is
            // the only place that knows which runs are still live.
            const view = getEditorView();
            if (view) { reportAgentProgress(view, msg.requestId, msg.line); }
        },
        imageUploadError(msg) {
            handleImageUploadError(msg.id, msg.error);
        },
        projectImagesList(msg) {
            handleProjectImagesList(msg.id, msg.images);
        },
        pathSuggestions(msg) {
            dispatchPathSuggestions(msg.id, msg.items);
            dispatchImgPathSuggestions(msg.id, msg.items);
        },
        linkTargetSuggestions(msg) {
            dispatchLinkTargetSuggestions(msg.id, msg.items);
        },
        linkTargetResolved(msg) {
            dispatchLinkTargetResolved(msg.id, msg.resolved);
        },
        linkTargetPicked(msg) {
            dispatchLinkTargetPicked(msg.id, msg.path);
        },
        imagePathResolved(msg) {
            dispatchImagePathResolved(msg.id, msg.webviewUri);
        },
        unfurlResult(msg) {
            // Paste-unfurl reply: upgrade the bare `[url](url)` to `[title](url)`
            // in the live doc (or keep the bare link when title is null).
            handleUnfurlResult(getEditorView(), msg.id, msg.title);
        },
        embedMetaResult(msg) {
            // Embed-card metadata reply: settle the store; subscribed card
            // captions fill in. Render-only — never touches the document.
            handleEmbedMetaResult(msg.id, msg.title);
        },
        linkCardResult(msg) {
            // Link-card metadata reply: same shape, keyed by URL. Render-only.
            handleLinkCardResult(msg.id, msg.card);
        },
        embedCardResult(msg) {
            // Connector card reply: settle the store; subscribed cards fill in
            // their status chip and detail line. Render-only, and there is no
            // field here a credential could arrive in.
            handleEmbedCardResult(msg.id, msg.result);
        },
        connectorStateChanged(msg) {
            // Which services are connected. Re-gating repaints every card
            // against the new map, which is how a service connected a moment
            // ago unlocks the cards already on screen without a reload.
            setConnectorStates(msg.connectors);
            regateEmbedsIfPossible();
        },
        setFolderGraph(msg) {
            // The folder overview's command has something to act on only while
            // the setting is on, so a host palette that asked hears it move.
            if (setFolderGraphEnabled(msg.enabled)) {
                topbarTb?.refreshOfferedItems();
                repostPaletteCommandsIfAsked();
            }
        },
        setTableWrap(msg) {
            applyTableWrap(msg.wrap);
        },
        networkStateChanged(msg) {
            // Live update of the in-session master-switch gate (the same one
            // the local opt-in affordance flips): paste-unfurl in THIS webview
            // now matches the persisted setting without a reload.
            if (window.__i18n) {
                window.__i18n.network = msg.enabled;
            }
            // Embeds read the gate from a decoration pass, which only reruns on
            // a transaction — so the flag alone changes nothing on screen.
            regateEmbedsIfPossible();
        },
        copyFormatChanged(msg) {
            // Read at copy time from __i18n — flipping the field is the update.
            if (window.__i18n) {
                window.__i18n.copyFormat = msg.format;
            }
        },
        pasteFormatChanged(msg) {
            // Read at paste time from __i18n — flipping the field is the update.
            if (window.__i18n) {
                window.__i18n.pasteFormat = msg.format;
            }
        },
        featureGateChanged(msg) {
            // Read-at-use-time gates: flipping the __i18n field is the whole
            // update (calc's advisory/auto split, the checklist sink, the
            // unfurl feature key all read it per event, not per composition).
            if (window.__i18n) {
                window.__i18n[msg.gate] = msg.enabled;
            }
            if (msg.gate === "embedsEnabled" || msg.gate === "linkCardsEnabled") {
                regateEmbedsIfPossible();
            }
            if (msg.gate === "calcEnabled") {
                // The advisory/auto calc paths read the flag per event; only
                // the stale-cue decorations need an explicit re-gate (clear
                // cues on off, first scan on on).
                const view = getEditorView();
                if (view) { regateCalcCues(view); }
            }
            if (msg.gate === "frontmatterAddButton") {
                refreshFrontmatterEmptyState();
            }
        },
        embedProvidersChanged(msg) {
            // Same read-at-use-time shape as the gates above: replacing the
            // __i18n map is the whole update, and the re-gate repaints the
            // documents already open.
            if (window.__i18n) {
                window.__i18n.embedProviders = msg.providers;
            }
            regateEmbedsIfPossible();
        },
        setBlockHandles(msg) {
            applyBlockHandles(msg.mode);
            topbarTb?.setBlockHandles(msg.mode);
        },
        setLineNumbers(msg) {
            actions.setLineNumbers(msg.enabled);
        },
        pathBar(msg) {
            actions.setPathBar(msg.segments);
        },
        setFormattingRowExpanded(msg) {
            actions.setFormattingRowExpanded(msg.expanded);
        },
        setReadOnly(msg) {
            // Straight through to the mode's one owner, which announces to
            // every mirroring control (the toolbar toggle, the body class, the
            // ProseMirror `editable` predicate). Nothing else caches it.
            setReadOnly(msg.readOnly);
        },
        setMermaidTheme(msg) {
            setMermaidThemeMode(msg.mode);
        },
        setPlantUmlTheme(msg) {
            setPlantUmlThemeMode(msg.mode);
        },
        setFoldingControls(msg) {
            // Chevron residency is pure CSS (body classes); the enabled flag
            // also reaches the fold plugin so disabling `editor.folding`
            // expands every UI-only fold and stops all fold decoration work.
            applyFoldingControls(msg.controls, msg.enabled);
            const view = getEditorView();
            if (view) {
                view.dispatch(
                    view.state.tr
                        .setMeta(foldPluginKey, { type: "setEnabled", enabled: msg.enabled } satisfies FoldMeta)
                        .setMeta("addToHistory", false),
                );
            }
        },
        fmSuggestions(msg) {
            dispatchFmSuggestions(msg.key, msg.values);
        },
        folderIndex(msg) {
            receiveFolderIndex(msg.index, msg.self);
        },
        folderRecents(msg) {
            receiveFolderRecents(msg.paths);
        },
        recentFiles(msg) {
            receiveRecentFiles(msg.files);
        },
        subjectNames(msg) {
            receiveSubjectNames(msg.requestId, msg.names);
        },
        showStartView() {
            void showStartView();
        },
        proofreadConfig(msg) {
            const view = getEditorView();
            if (view) {
                // Focus mode masks the master gate in the live config, so an
                // inbound write is the one thing that can un-silence a focused
                // document. The mask keeps the live gate and takes the incoming
                // value as what the exit restores (MAR-72).
                setProofreadConfig(view, msg.config);
            }
        },
        notesConfig(msg) {
            setNotesMarkers(msg.customMarkers);
            // The in-text highlight reads both values at scan time, so write
            // them back to the baked snapshot before re-gating — the re-gate
            // also drops the plugin's scan cache, which is keyed on doc
            // identity and would otherwise return the old marker set's
            // decorations for an unchanged document.
            if (window.__i18n) {
                window.__i18n.notesCustomMarkers = msg.customMarkers;
                window.__i18n.notesHighlightMarkers = msg.highlightMarkers;
            }
            regateNoteMarkers(getEditorView());
        },
        reviewConfig(msg) {
            setReviewGroupByType(msg.groupByType);
        },
        toolbarConfig(msg) {
            topbarTb?.applyConfig(msg.config);
        },
        syntaxSetsChanged(msg) {
            // The gate reads this blob on every call, so writing it back IS the
            // update: the slash menu, the block menu and `runEditorCommand` all
            // pick up the new target with nothing to notify. The bar is the one
            // surface that decided its contents once, so it is the one asked to
            // re-place them.
            if (window.__i18n) {
                window.__i18n.syntaxSets = msg.sets;
            }
            topbarTb?.refreshOfferedItems();
            // The cheatsheet is the other surface that decided its contents
            // once: it is a singleton built on first open, so its own gate
            // would otherwise be read under the target the page loaded with
            // and never again (webview/components/shortcutsHelp/index.ts).
            refreshShortcutsHelpIfLoaded();
            // A host palette is a third such surface, and it lives outside
            // the page: it is told rather than re-read, if it ever asked.
            repostPaletteCommandsIfAsked();
        },
        hostCapabilitiesChanged(msg) {
            // The same shape as the target change above, and for the same
            // reason: `hostHas` reads the boot blob on every call, so writing
            // the list back IS the update, and the surfaces that decided their
            // contents once are the only ones that have to be told.
            //
            // The alternative is a page RELOAD: the capability is read at
            // boot, so without this the only way to hand over a new one is to
            // boot again, which tears the editor down and rebuilds it under
            // whoever is looking at it for a change that moves two menu rows.
            setHostCapabilities(msg.capabilities);
            // The one command whose idle state is decided by a capability as
            // well as by the document: a host menu dims its row by that list.
            syncFolderOverviewAvailability();
            topbarTb?.refreshOfferedItems();
            refreshShortcutsHelpIfLoaded();
            repostPaletteCommandsIfAsked();
            // A surface that is already OPEN is the one thing re-gating does
            // not reach, because every gate above is asked when a surface is
            // drawn. The composer is the only such surface: its Send posts
            // `askAgentAdvanced` itself rather than through
            // `runEditorCommand`, so a panel left standing after the host
            // withdrew its agent is a live control for a thing that is gone.
            // The reload this message replaced took it away by destroying the
            // page, which is why nothing else had to.
            if (!hostHas("agent")) { closeAgentPanel(); }
        },
        requestPaletteCommands() {
            answerPaletteCommandsRequest();
        },
        agentRoute(msg) {
            // Display only: it feeds the `/ai` caret hint and nothing else.
            setAgentRoute(msg.route);
        },
        agentCapabilities(msg) {
            // What the harness's own --help says it accepts. Undefined means
            // the probe found nothing, and the composer then offers no model
            // or effort control rather than guessing at either.
            setAgentCapabilities(msg.capabilities);
        },
        agentSkills(msg) {
            // The skills the host's scan reached, for the composer's picker.
            setAgentSkills(msg.skills);
        },
        agentAttachmentSaved(msg) {
            resolveAgentAttachment(msg.id, msg.path);
        },
        whatsNewUnread(msg) {
            setWhatsNewUnread(msg.unread);
        },
        setFontFamily(msg) {
            // Anchored: swapping the family changes every glyph's metrics, so
            // the whole document rewraps and re-heights. Keep the top visible
            // line stable, exactly as a width flip does. The toolbar applies
            // its own pick optimistically, so this echo usually re-applies the
            // same value; it is still the apply path for a change made
            // anywhere else, such as the host's settings UI.
            withScrollAnchor(getEditorView(), () => {
                const root = document.documentElement;
                if (msg.fontFamily) {
                    root.style.setProperty("--content-font-family", msg.fontFamily);
                } else {
                    // The "editor" preset: unset, so the CSS falls back to the
                    // VS Code editor font (--vscode-editor-font-family).
                    root.style.removeProperty("--content-font-family");
                }
            });
            topbarTb?.setFontPreset(msg.preset, msg.stacks);
        },
        setFontSize(msg) {
            const size = clampFontSizePercent(msg.size);
            // Anchored for the same reason as the family swap; the toolbar's
            // own optimistic apply anchors too, so this echo re-applies an
            // identical value and measures a zero delta.
            withScrollAnchor(getEditorView(), () => {
                document.documentElement.style.setProperty("--content-font-scale", String(size / 100));
            });
            topbarTb?.setFontSize(size);
        },
        setContentWidth(msg) {
            // Anchored: a width flip rewraps the document; keep the top
            // visible line stable. This path is also the only one that runs
            // for a flip made in Settings or another editor — and for the
            // toolbar's own echo it re-applies identical values, so the
            // anchor measures a zero delta.
            withScrollAnchor(getEditorView(), () => {
                document.documentElement.style.setProperty("--editor-max-width", msg.cssValue);
                document.body.classList.toggle("editor-width-auto", msg.isAuto);
            });
            // Pass the resolved css so the toolbar's cached fixed width tracks
            // external `maxContentWidth` changes (no stale-flash on re-toggle).
            topbarTb?.setContentWidth(msg.mode, msg.isAuto ? undefined : msg.cssValue);
        },
        setTocPosition(msg) {
            setTocPosition(msg.position);
        },
        setTocVisibility(msg) {
            // A focused editor records the echo for its exit and leaves the
            // collapsed panel alone.
            setTocVisibility(msg.visibility);
        },
        setTocWidth(msg) {
            setTocWidth(msg.width);
        },
        projectRoot(msg) {
            actions.setProjectRoot(msg.root, msg.showHidden, msg.expanded);
        },
        documentBase(msg) {
            setDocumentBase(msg.base);
        },
        directoryListing(msg) {
            actions.applyDirectoryListing(msg);
        },
        currentProjectFile(msg) {
            actions.setCurrentProjectFile(msg.path);
        },
        directoryChanged(msg) {
            actions.directoryChanged(msg.paths);
        },
        fileExplorerConfig(msg) {
            actions.setFileExplorerShowHidden(msg.showHidden);
        },
        fileExplorerFloor(msg) {
            actions.setFileExplorerFloor(msg.width);
        },
        lintResults(msg) {
            applyLintResults(msg.id, msg.results);
        },
        hostTooltip(msg) {
            // Chrome the shell draws, borrowing this page's tooltip so the two
            // halves of a window's titlebar say things the same way. Below the
            // control, because a control in the window's own chrome has the
            // whole page under it and nothing above it.
            if (msg.text === null || !msg.rect) {
                hideTooltip();
                return;
            }
            const { x, y, width, height } = msg.rect;
            showTooltipForRect(
                { left: x, top: y, right: x + width, bottom: y + height, width, height },
                msg.text,
                "below",
            );
        },
        editorCommand(msg) {
            // Command palette / right-click menu action routed to this editor.
            // `args` carries a right-clicked cell target for table commands.
            // An unknown id is a safe no-op inside runEditorCommand.
            runEditorCommand(msg.command, getEditor, msg.args);
        },
        syncConflict(msg) {
            topbarTb?.setSyncConflict(msg.state === "conflict");
        },
        logseqState(msg) {
            topbarTb?.setLogseq(msg.reason);
        },
    };
}
