/**
 * The messages the editor can post that a pane does nothing about, each with
 * why nobody is left waiting on it. `Pane.receive` hands every message it has
 * no case for to a table with exactly these keys, so a new message type does
 * not compile until somebody handles it or says why not here.
 */
import type { ToExtensionMessage } from "../../shared/messages";

const AGENT = "no `agent` capability: Ask Agent is not offered";
const FILES = "no `projectFiles` or `folderIndex` capability: the file explorer, the path bar and the folder overview are not drawn";
const NETWORK = "the pane makes no requests, and an unanswered link or embed stays the link it was";
const REPORT = "a report with no control behind it, for chrome a pane does not have";
const SETTINGS = "no `hostSettings` or `appPreferences` capability: the row is not in the menu";

export const DECLINED = {
    askAgent: AGENT, askAgentAdvanced: AGENT, agentCancel: AGENT, agentMergeResult: AGENT, agentAttachment: AGENT,
    requestAgentCapabilities: AGENT,
    fileExplorerEdge: FILES, fileExplorerExpanded: FILES, fileExplorerVisibility: FILES, fileExplorerWidth: FILES,
    setFileExplorerShowHidden: FILES, listDirectory: FILES, openProjectFile: FILES, projectFileMenu: FILES, pathBarMenu: FILES,
    revealPath: FILES, openRecentFile: FILES, requestRecentFiles: FILES, requestFolderIndex: FILES, requestFolderRecents: FILES,
    requestSubjectNames: FILES, startAction: FILES,
    unfurlUrl: NETWORK, resolveEmbedMeta: NETWORK, resolveLinkCard: NETWORK, resolveEmbedCard: NETWORK, connectService: NETWORK,
    setNetworkEnabled: "the offer to turn the network on is off with `pasteUnfurl` (settings.ts)",
    setPasteUnfurlAutoApply: "the offer it belongs to is off with `pasteUnfurl` (settings.ts)",
    firstScreen: REPORT, focusState: REPORT, wordCount: REPORT, stripTooltip: REPORT, topbarControlsChanged: REPORT, viewState: REPORT,
    whatsNewSeen: REPORT,
    openSettings: SETTINGS, openKeybindings: SETTINGS, openHostPreferences: SETTINGS,
    setFormattingRowExpanded: "posted only where the host arranges a second formatting row",
    showDatePicker: "posted only where the host arranges its own date picker; the editor draws one here",
    paletteCommands: "posted only to a host that asked for the list",
    exportHtml: "offered only by a host's own command palette",
    switchToTextEditor: "no `textEditor` capability: the pane is the only view",
    resolveSyncConflict: "the pane never posts `syncConflict`; its bar asks instead (pane.ts)",
    getProjectImages: "no `projectImages` capability: the insert panel has no Project tab",
    uploadImage: "no `imageUpload` capability: the insert panel takes a path",
    resolveImagePath: "asked only of a host that gives no `documentBase`",
    getPathSuggestions: "completion inside a path being typed appears only once answered",
    requestFmSuggestions: "the metadata menu shows its own values, and adds others only once answered",
    lintBlocks: "grammar checking is off until a host turns it on",
    spellAddWord: "offered only on a grammar checker's finding",
    __perfMarks: "timings for a measuring harness",
    requestHostDiagnostics: "asked only after the prompts of `/help`, which the pane says it cannot draw",
} satisfies Partial<Record<ToExtensionMessage["type"], string>>;
