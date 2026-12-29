/**
 * shared/hostProfile.ts
 *
 * What the SURFACE is, as one declaration. The single place a host says
 * anything about itself, and the single place the editor asks (MAR-373,
 * MAR-370).
 *
 * The problem this exists to prevent: the boot blob carries about forty
 * fields, and almost all of them are the USER'S settings (`birta.*`). A fact
 * about the host is a different kind of thing, and when host facts are added
 * as bare fields alongside settings there is no type saying which is which and
 * no one place to guard. Three had already accumulated in three shapes. They
 * are one shape now, and a fourth goes here rather than becoming a fourth.
 *
 * A profile holds three kinds of fact, and the distinction is the whole
 * design:
 *
 *   capabilities  something the host PROVIDES that chrome can name. Always
 *                 host-side (a text editor to switch to, a settings window, an
 *                 agent, an image store), never an editor feature; an editor
 *                 feature is gated by its own `birta.*` setting, not here.
 *   arrangements  a LAYOUT choice where two surfaces want the same controls in
 *                 different places. Not a capability: both arrangements offer
 *                 the same thing and run the same commands, so gating one on a
 *                 capability would claim a host cannot do something it can.
 *                 Where the controls sit, and whether the user may move them,
 *                 are both layout facts and both live here.
 *   shortcuts     keys the host itself binds, for the cheatsheet to print.
 *
 * Consumers ask `hostHas`, `hostArranges`, `hostHasCommand` or `hostShortcuts`
 * and never read the declaration, so the absent-means-VS-Code rule below has
 * exactly one home and no call site re-derives it.
 *
 * The contract: the editor never differs by surface. Every surface runs the
 * same editor from the same bundle, and what differs between them is only the
 * chrome that names something the HOST provides. A capability is therefore
 * always a host-side thing (a text editor to switch to, a settings UI, a
 * spelling and grammar engine, an owner for read-only mode, a TOC sidebar, an
 * image store), never an editor feature. An editor feature is gated by its own
 * `birta.*` setting, not here.
 *
 * The host declares one object, `window.__i18n.host`. ABSENT MEANS THE VS CODE
 * PROFILE rather than the literal union: VS Code is the base surface, the one
 * every other host is described as a DIFFERENCE from, so a page that says
 * nothing gets it and never inherits a capability naming a standalone app's
 * window. Every shipped page declares the field regardless; the default is
 * what keeps the webview's own tests, which mount the editor with no host
 * blob at all, on the surface they are written against. An explicit empty
 * profile is a host with nothing, which is a different claim from silence.
 *
 * TWO declarers restate this by hand, because neither Swift nor an HTML
 * bootstrap can import TypeScript: the Mac app's Swift, split across `Prefs.bootConfig`
 * and `Bridge.i18nObject`, and the e2e mac page. They are not free to drift;
 * `hostProfile.test.ts` reads both and fails when they disagree. One key is
 * what makes that guard possible to write once instead of once per field.
 *
 * `src/webviewHtml.ts` is not one of them: it imports `HOST_PROFILES.vscode`,
 * so its capabilities cannot drift at all. Its `arrangements` and `shortcuts`
 * are bare empty literals rather than an import, and that pair is what the
 * guard checks there.
 *
 * Dependency-free (no vscode, no DOM types) so both the extension and the
 * webview import it; the read goes through `globalThis`, which is `window` in
 * every webview.
 */
import { EDITOR_COMMANDS, type EditorCommandId } from "./editorCommands";

export type HostCapability =
    /** A raw text editor to switch to (Edit Raw Markdown). */
    | "textEditor"
    /** A settings UI, a keybindings UI, and a release-notes page to open. */
    | "hostSettings"
    /**
     * A spelling and grammar engine the host runs over the document's text.
     *
     * The narrow half of proofreading, and the split is load-bearing. Spelling
     * and grammar are lints the page ASKS for: it posts the blocks out and
     * draws whatever comes back, so a host with no engine answers nothing and
     * those two rows are choices with no effect. Style check is not that. It is
     * computed in the page, synchronously, from a table the bundle carries
     * (`plugins/proofread.ts`), and so is the note-marker highlight beside it,
     * which is why neither is gated on this and both work on every surface.
     *
     * Conflating them is the mistake this name records: one gate over all four
     * rows withdrew the whole Checks menu from a host with no lint engine, so
     * a surface that could run the style check perfectly well was offered no
     * control over it.
     *
     * The rename that split them left a second copy of the old name behind, in
     * Swift, where nothing compares a string to this union: the shell went on
     * testing its capabilities for `proofreading` and getting false forever
     * after. That held the master gate off, so on that surface the style check
     * drew nothing at all and the Checks menu opened with its body missing.
     * `initialConfig` in webview/plugins/proofread.ts owns the decision now,
     * because `hostHas` is the one reader, and `hostProfile.test.ts` fails on a
     * capability name spelled in Swift that is not in this union.
     */
    | "spellAndGrammar"
    /** An owner for read-only mode (the `birta.readOnly` seed and its toggle). */
    | "readOnlyMode"
    /** The table-of-contents / review sidebar. */
    | "toc"
    /**
     * An image store the Insert Image panel can upload to. Uploading only:
     * somewhere to PUT an image is not somewhere to look for one, and the Mac app is
     * exactly that host (`AttachmentStore` writes beside the note). Browsing
     * is `projectImages`.
     */
    | "imageUpload"
    /**
     * A project the Insert Image panel can enumerate existing images from,
     * which means a workspace of files rather than a single note.
     *
     * Split from `imageUpload` because they are two host facts, and
     * conflating them made the panel ASK a question its host could not
     * answer: on the Mac app the Project tab was the default, opened, posted
     * `getProjectImages`, and drew an empty grid ten seconds later when the
     * unanswered promise timed out to null (MAR-401). A host that declines
     * this gets no Project tab, which is the panel's existing branch.
     */
    | "projectImages"
    /** A coding agent to hand a prompt to (Ask Agent). */
    | "agent"
    /**
     * The host can enumerate the agent skills on this machine (MAR-483): the
     * `SKILL.md` folders under the workspace and the home directory, which
     * is what the composer's skill picker lists (`agentSkills` in
     * shared/messages.ts, sent with `agentCapabilities`).
     *
     * Separate from `agent` because they are two host facts: a host can run
     * an agent and scan no skill folder, and then it declares the first and
     * not this, and the page draws no picker there rather than one that
     * opens onto nothing. A skill picked here is a prefix on the composed
     * line, so the capability names the enumeration only.
     */
    | "agentSkills"
    /**
     * A notification surface of the host's own, which the page can leave a
     * failure to rather than saying it in the corner itself.
     *
     * VS Code raises a real notification for a failed `/ai` run, carrying a
     * Show Output action the page cannot offer; a message in the editor's
     * corner beside it would be the same event reported twice. The Mac shell has
     * no such surface for the page's own failures, so there the corner IS the
     * notification.
     *
     * What this names is the HOST's ability to speak, never whether a given
     * message is worth speaking. A page-level message that no host duplicates
     * (the content guard's veto) is not gated on this.
     */
    | "notifications"
    /**
     * An editor font of the host's own for the content to inherit, which is
     * what the "Editor font" preset names. A host with no editor behind the
     * page (the Mac app is a window with a document in it) has no such font, so the
     * preset would resolve to nothing and the row would be a dead choice.
     */
    | "editorFont"
    /**
     * An editor area the reader can make wider than a comfortable reading
     * measure, so capping the text at one is a choice worth offering. VS Code
     * gives the editor whatever the window has, which on a wide display is far
     * past comfortable, and a resizable application window is the same
     * question asked by a different frame.
     *
     * What it rules out is a surface with ONE width: a control offering full
     * against fixed there is offering a choice between a width and the same
     * width.
     */
    | "contentMeasure"
    /**
     * The host is an application with a preferences window of its own, which
     * the gear menu can offer to open. Distinct from `hostSettings`, which is
     * VS Code's bundle of settings, keybindings and release notes: an app that
     * has a Settings window has no keybindings editor behind it, and offering
     * one row of three is not the same capability.
     */
    | "appPreferences"
    /**
     * A directory the host has opened a window on, which the page can list
     * and open files out of: the file explorer sidebar (MAR-460).
     *
     * A host fact and not an editor feature, by the usual test: the page
     * cannot read a directory, so every listing and every open is the
     * host's to answer (`listDirectory`, `openProjectFile` in
     * shared/messages.ts). The Mac app declares it per WINDOW, only for a
     * window rooted at a folder (`Prefs.bootConfig` filters it out for a
     * window on a loose file, the way it filters `agent`), because the
     * declaration is what puts the explorer's toolbar button on the bar and
     * a single-file window must show none of it. Which folder is the
     * `projectRoot` message, sent after `init`; a window that declared the
     * capability and then loses its root sends it with a null root.
     *
     * App-only, like `appPreferences`: VS Code has an explorer of its own
     * beside every editor, and drawing a second one inside the page would be
     * the same list twice. So VS Code never declares it, and the three
     * commands it gates are inert there.
     */
    | "projectFiles"
    /**
     * An index of the notes in the document's folder and the references
     * between them (shared/folderIndex.ts), which the host builds and the
     * page asks for with `requestFolderIndex`: what the Backlinks tab reads.
     *
     * The host's because the page cannot read another file, and a folder of
     * them is the host's to walk and to watch. VS Code answers for the
     * document's workspace folder; the Mac app for a window's root, and
     * only for a window that has one, as with `projectFiles` (MAR-480). A
     * host that declares it and has no folder for a document answers with a
     * null index.
     */
    | "folderIndex"
    /**
     * A tooltip the host can draw over the strip it paints on the bar
     * (`--host-strip-under-topbar`, the Mac app's tab bar).
     *
     * The page's own chip cannot be seen there, so without this it is placed
     * under the strip, a row away from the control it names. A host that
     * declares this is handed the chip instead (`stripTooltip` in
     * shared/messages.ts) and draws it against the control, over its own
     * tabs. App-only for the reason the strip is: VS Code paints nothing over
     * the page.
     */
    | "stripTooltip"
    /**
     * The host's own ways to a document: make a new note, show its Open
     * panel, list the reader's recent files and open one, and pop its Open
     * Recent menu (`startAction`, `requestRecentFiles`, `openRecentFile` in
     * shared/messages.ts). What the start view's buttons and its recent files
     * section run (components/graph/folderOverview.ts).
     *
     * App-only: VS Code has its own New, Open and Open Recent beside every
     * editor, and its recent files are its own, so a second set drawn in the
     * page would be a copy of the window around it.
     */
    | "fileLauncher"
    /**
     * A model the host can ask, on the machine, to name a folder's subjects
     * (`requestSubjectNames`, `subjectNames` in shared/messages.ts): what the
     * folder overview's Subjects list is titled with when it answers, over
     * the names the notes' own words give (components/graph/folderSignals.ts).
     *
     * The host's because the model is: the Mac app asks Apple's on-device
     * model, and sends nothing off the machine. Declared by a host that can
     * ask one, not only by one that can ask one NOW: the model can be
     * switched off, still downloading, or absent on this Mac, and such a host
     * answers with no names, which leaves the page's own. App-only: the
     * extension has no model of its own, and asking one would be sending the
     * reader's note names somewhere (docs/NETWORK_POSTURE.md, rung 3).
     */
    | "subjectNames";

export const ALL_HOST_CAPABILITIES: readonly HostCapability[] = [
    "textEditor",
    "hostSettings",
    "spellAndGrammar",
    "readOnlyMode",
    "toc",
    "imageUpload",
    "projectImages",
    "agent",
    "agentSkills",
    "notifications",
    "editorFont",
    "contentMeasure",
    "appPreferences",
    "projectFiles",
    "folderIndex",
    "stripTooltip",
    "fileLauncher",
    "subjectNames",
];

/**
 * The named profiles, one per surface. VS Code declares everything; the Mac
 * app declares what its own shell provides, and grows an entry here the day
 * it provides another.
 */
/**
 * Capabilities NO VS Code host has, because they name something only a
 * standalone application provides.
 *
 * Almost every capability runs the other way: VS Code has the thing and a
 * lesser host does not, so `vscode` declares it and the gap is the other
 * surface's. This list is the exception the rule needed once the Mac app grew a
 * window of its own, and keeping it explicit is what stops "vscode declares
 * everything" from quietly meaning "every new capability is a VS Code
 * feature". A member here MUST be declared by some other profile, or it
 * names nothing at all; `hostProfile.test.ts` checks both directions.
 */
export const APP_ONLY_CAPABILITIES: readonly HostCapability[] = ["appPreferences", "projectFiles", "stripTooltip", "fileLauncher", "subjectNames"];

/**
 * The capabilities a host may withdraw or offer while the page is UP, handed
 * over as `hostCapabilitiesChanged` (shared/messages.ts) rather than by
 * reloading the page to boot it again.
 *
 * Almost none can. A profile is what the surface IS, so it is settled before
 * the page exists and the page is free to bake decisions on it. `agent` is the
 * exception, and it is one because a user can move it: a host whose agent is
 * behind a switch of its own provides one or does not according to it, and
 * the alternative to this message is a reload, which tears the editor down
 * and rebuilds it under whoever is looking at it in order to move two menu
 * rows. No shipped host sends it today (docs/HOSTING.md has the contract).
 *
 * The constraint on membership, and the reason this is a list rather than a
 * sentence in a comment: a toolbar ITEM gated on a capability is built once,
 * at panel construction (`hostAvailableItems` in
 * webview/components/toolbar/registry.ts), so a capability that arrives later
 * would find no item to place and the bar would be quietly missing a control
 * for the rest of the session. A member here must therefore gate no toolbar
 * item; `toolbarRegistry.test.ts` is what refuses the pair.
 */
export const LIVE_HOST_CAPABILITIES: readonly HostCapability[] = ["agent"];

export const HOST_PROFILES = {
    vscode: ALL_HOST_CAPABILITIES.filter(
        (c) => !APP_ONLY_CAPABILITIES.includes(c),
    ) as readonly HostCapability[],
    // The Mac shell (`Prefs.bootConfig` in mac/Sources/BirtaWriter/Preferences.swift)
    // and the e2e mac page restate this list as a literal, because neither
    // Swift nor an HTML bootstrap can import it. They are not free to drift:
    // shared/__tests__/hostProfile.test.ts parses both and fails.
    mac: ["spellAndGrammar", "imageUpload", "toc", "contentMeasure", "appPreferences", "projectFiles", "folderIndex", "stripTooltip", "fileLauncher", "subjectNames"] as readonly HostCapability[],
    // A pane in the Herdr desktop app (herdr/src/page.ts, which imports
    // this list, so there is no copy to drift).
    herdr: ["toc", "contentMeasure"] as readonly HostCapability[],
} as const satisfies Record<string, readonly HostCapability[]>;

/**
 * A layout choice a surface makes, where both answers offer the same controls
 * and run the same commands.
 *
 * NOT a capability, and the difference is worth holding onto: a capability
 * says the host cannot do a thing, so the chrome for it is never built. An
 * arrangement says the host would rather have the thing somewhere else. Gating
 * a layout on a capability would claim VS Code cannot show a font menu.
 */
export type HostArrangement =
    /**
     * The typography rows (width, size, font) live inside the gear menu rather
     * than in a toolbar item of their own. For a surface whose toolbar is
     * short, which is the Mac app's.
     */
    | "typographyInGearMenu"
    /**
     * Every control that edits the document lives on a second row of the top
     * bar, not in the bar's left zone. The bar's own row keeps the controls
     * that read rather than write, and the button that opens the second row
     * sits among them, beside Find.
     *
     * The left zone staying empty is the point on a surface with traffic
     * lights: it leaves the window's own titlebar row to the window.
     *
     * The partition is DERIVED, never listed: an item takes the second row
     * exactly when `ITEM_MUTATES` says it changes the document, so a new
     * toolbar item lands on the right surface by answering a question it
     * already had to answer. `toolbarRegistry.test.ts` holds both halves.
     */
    | "formattingInSecondRow"
    /**
     * The bar's contents and its visibility belong to the surface, not to the
     * user: no per-item placement, no Customize Toolbar, no Hide Toolbar.
     *
     * A layout fact rather than a capability, because it names nothing the
     * host provides. It is a separate fact from `formattingInSecondRow` and
     * has to be, even though one surface currently declares both: that one
     * decides WHERE a control sits, and this decides WHOSE the arrangement is.
     * Deriving the second from the first at a call site is what this file
     * exists to stop.
     */
    | "fixedToolbarLayout"
    /**
     * The bar's dropdowns open on CLICK rather than on hover.
     *
     * A layout fact, not a capability: both surfaces can do either, and the
     * same commands run from the same menus whichever way they are opened.
     *
     * What this does NOT govern is the disclosure chevron. It used to be
     * argued that the chevron was the hover affordance and could go where the
     * click was the affordance instead, and that reading was wrong in two
     * ways. A chevron says a control opens SOMETHING, which a click surface
     * needs told as much as a hover surface does; and the rule was only ever
     * applied to the gear, so what it actually produced was one trigger in a
     * bar of chevroned ones that looked like a plain button. Every trigger
     * draws one now, on every surface, and nothing here decides it.
     *
     * The tooltip is the half that genuinely does turn on the gesture, and it
     * still does (`createMenuTrigger`): where a menu opens on hover, a tooltip
     * would appear in the spot the menu is about to cover.
     */
    | "barMenusOnClick"
    /**
     * The find bar is drawn the way the platform draws one: a capsule field
     * with the magnifier and the count inside it, Done rather than an ✕, the
     * search OPTIONS (match case, whole word, regular expression, find in
     * selection) in a dropdown rather than as a strip of toggles beside the
     * field, and the replace row disclosed by a labelled toggle on the bar's
     * own row rather than by a chevron spanning both rows.
     *
     * A layout fact and not a capability, which is the distinction that
     * decides where this belongs: every option and every action is still
     * there and still runs the same code, and a surface that declared this
     * would be claiming nothing about what it can do. What it claims is that
     * a window whose every other control is a native one should not carry an
     * editor's toolbelt across the top of its search field.
     *
     * What stays put is the count and the two chevrons: they are read or
     * pressed on every search, where an option is a mode you set once and
     * forget and the replace row is a second half you ask for.
     */
    | "nativeFindBar"
    /**
     * `/date` opens the host's own date picker instead of the editor's
     * calendar. For a surface that is an application and has a system one to
     * show (Birta Writer presents an `NSDatePicker`).
     *
     * An arrangement and not a capability, which is worth stating because the
     * opposite reading is the tempting one. A capability means the host
     * provides something without which the chrome is never built: no agent, no
     * command. Here the date picker exists in full on every surface, the same
     * `/date` opens it, and the day it returns is inserted by the same code
     * spelling it the same way. Only the drawing of the grid differs, which is
     * the definition of an arrangement.
     *
     * The guard settles it independently of the argument: every capability
     * must gate at least one command (`hostProfile.test.ts`), and this one
     * gates none, because VS Code must keep `/date`. A capability that
     * withdraws nothing names nothing.
     */
    | "nativeDatePicker"
    /**
     * The sidebar docks on one edge and the reader may not move it.
     *
     * Which edge is the host's, not this flag's: the page reads the side off
     * `body.toc-right`, which the host template writes, so a surface declaring
     * this is saying only that the answer is settled. On macOS a sidebar is on
     * the trailing edge, and a control offering to move it is offering to make
     * the window less like every other window.
     *
     * An arrangement rather than a capability, by the usual test: both surfaces
     * can dock either way and the same `swapTocSide` runs the same code on
     * both. What differs is whose choice it is.
     */
    | "fixedTocSide"
    /**
     * Showing and hiding the sidebar is the BAR's control alone. The panel
     * carries no hide button of its own, and no reveal tab when it is shut;
     * the bar's button is what the hover flyout hangs off instead.
     *
     * Separate from `fixedTocSide`, and the pair is worth keeping apart for
     * the reason `formattingInSecondRow` and `fixedToolbarLayout` are: that
     * one settles WHERE the panel goes, this settles WHO shows it. A surface
     * could reasonably want either alone.
     *
     * Not a capability: every host can draw a hide button on the panel, and on
     * the surface that declines it the same `toggleToc` still runs from the
     * bar, the palette and the slash menu.
     */
    | "tocToggleInBar"
    /**
     * Showing and hiding the file explorer is the HOST's own chrome, so the
     * bar carries no button for it.
     *
     * A sibling of `tocToggleInBar` rather than its opposite: both settle
     * WHO shows a drawer, and they answer differently because the drawers
     * are in different places. That one keeps the control on the bar rather
     * than on the panel, at the corner the panel's own would sit in; this one
     * takes it off the bar entirely, because a host with a window frame has
     * somewhere better for it, beside the file's name, where every other
     * application on the platform puts a sidebar toggle.
     *
     * Not a capability: `toggleFileExplorer` still runs, from the palette,
     * the slash menu and the host's own key, and it is what the host's
     * control runs too. What the page gives up is the button, and with it the
     * hover preview that hangs off one (`setFlyoutTrigger`), which a host
     * outside the page cannot arm.
     */
    | "filesToggleInHostChrome"
    /**
     * The docked file explorer runs the full height of the window, through
     * the titlebar band, and the host lays its own chrome in that band out
     * against the explorer's edge: its window buttons and file actions inside
     * the explorer's ground, the window's title past it.
     *
     * The page's half is the drawer's box and one report. The drawer is drawn
     * flush to the frame from the top of the window, its rows starting where
     * the content area starts (so nothing under it moves), the band's first
     * row gives up the explorer's column so the drawer's ground shows through
     * it, and the page reports the drawer's trailing edge to the host on every
     * change (`fileExplorerEdge`) and takes a floor on its width back
     * (`fileExplorerFloor`), which is how wide the host's chrome in the band
     * needs the drawer to be.
     *
     * An arrangement: the explorer and its controls exist either way, and a
     * host with no titlebar band has nowhere for this to happen.
     */
    | "filesUnderTitlebar";

export const ALL_HOST_ARRANGEMENTS: readonly HostArrangement[] = [
    "typographyInGearMenu",
    "formattingInSecondRow",
    "fixedToolbarLayout",
    "barMenusOnClick",
    "nativeFindBar",
    "nativeDatePicker",
    "fixedTocSide",
    "tocToggleInBar",
    "filesToggleInHostChrome",
    "filesUnderTitlebar",
];

/** One key the host binds itself, for the keyboard cheatsheet to print. */
export interface HostShortcut {
    /** ProseMirror keymap notation (`Mod-Shift-d`), which `kbd()` parses. */
    readonly keys: string;
    /** What it does, in the words the host's own menu uses. */
    readonly label: string;
    /**
     * The editor command the key runs, where it runs one.
     *
     * Absent on a key that is the HOST's own gesture and reaches no command
     * (Save, New Note, the Settings window). Present, it is what lets chrome
     * print the key beside the control that runs the same thing:
     * `webview/commandChords.ts` resolves a command to a chord through this
     * field, so a host that binds ⌘K to Insert Link puts ⌘K in the link
     * button's tooltip without the button knowing which host it is on.
     */
    readonly command?: EditorCommandId;
    /**
     * The host menu the key lives in, which the cheatsheet prints as a section
     * heading above it.
     *
     * Optional because a host with a handful of keys has nothing to group; the
     * panel falls back to one generic heading, so a host that declares less is
     * not a host whose keys disappear.
     */
    readonly section?: string;
}

/** Everything a host says about itself, in one object. */
export interface HostProfile {
    readonly capabilities: readonly HostCapability[];
    readonly arrangements: readonly HostArrangement[];
    readonly shortcuts: readonly HostShortcut[];
}

interface HostDeclaration {
    __i18n?: { host?: Partial<HostProfile> };
}

/**
 * The declared profile, or the VS Code one when nothing is declared.
 *
 * Read on every call rather than cached: the declaration is injected before
 * the bundle evaluates, but a test can replace it between cases, and a cached
 * first read would make the second case answer for the first.
 */
export function hostProfile(): HostProfile {
    const declared = (globalThis as HostDeclaration).__i18n?.host;
    if (declared === undefined) {
        return { capabilities: HOST_PROFILES.vscode, arrangements: [], shortcuts: [] };
    }
    return {
        capabilities: declared.capabilities ?? [],
        arrangements: declared.arrangements ?? [],
        shortcuts: declared.shortcuts ?? [],
    };
}

/**
 * Replace the capabilities the page is running under, for a host that has
 * moved one (`LIVE_HOST_CAPABILITIES`).
 *
 * Here rather than at the message handler because this file is the one reader
 * of the declaration and has to stay its one writer: a handler reaching into
 * `window.__i18n.host` itself would be a second place that knows the shape,
 * which is what gathering the facts under one key exists to stop.
 *
 * The rest of the profile is carried over from what the page is running
 * under, which is `hostProfile()`'s answer rather than the raw field: a page
 * that declared nothing is running under the VS Code profile, and writing
 * only the capabilities onto a blob with no `host` would leave it declaring
 * an empty profile instead, which is a different claim from silence.
 */
export function setHostCapabilities(capabilities: readonly HostCapability[]): void {
    const blob = (globalThis as HostDeclaration).__i18n;
    if (blob === undefined) { return; }
    blob.host = { ...hostProfile(), capabilities: [...capabilities] };
}

/** Whether the host wants layout `arrangement`. */
export function hostArranges(arrangement: HostArrangement): boolean {
    return hostProfile().arrangements.includes(arrangement);
}

/** The host's own fixed keys, for the cheatsheet. Empty where it binds none. */
export function hostShortcuts(): readonly HostShortcut[] {
    return hostProfile().shortcuts;
}

/**
 * Whether the host declares `cap`.
 *
 * An absent declaration gets the VS Code profile rather than the literal
 * union: every capability except the app-only ones. Getting this wrong puts a
 * standalone app's row on a page that has no such window to put it in.
 */
export function hostHas(cap: HostCapability): boolean {
    return hostProfile().capabilities.includes(cap);
}

const COMMAND_CAPABILITY: ReadonlyMap<string, HostCapability> = new Map(
    EDITOR_COMMANDS.flatMap((meta) =>
        "hostCapability" in meta && meta.hostCapability
            ? [[meta.id, meta.hostCapability] as const]
            : []),
);

/**
 * Commands an ARRANGEMENT withdraws, as opposed to a missing capability.
 *
 * The two reasons a command can be absent are different in kind and the same
 * in effect. A capability is missing because the host provides no such thing;
 * an arrangement withdraws a command because the surface has settled the
 * question the command exists to reopen (Customize Toolbar under
 * `fixedToolbarLayout`). They meet here rather than at each call site so
 * `hostHasCommand` stays the ONE predicate, and every surface that already
 * filters on it gains the second reason without a line changing.
 */
const COMMAND_WITHDRAWN_BY: ReadonlyMap<string, HostArrangement> = new Map(
    EDITOR_COMMANDS.flatMap((meta) =>
        "absentUnder" in meta && meta.absentUnder
            ? [[meta.id, meta.absentUnder as HostArrangement] as const]
            : []),
);

/**
 * Whether the host can honour editor command `id`: true for every command
 * that requires no capability and that no declared arrangement withdraws.
 * The one predicate every surface that offers or runs a command (toolbar,
 * gear menu, slash menu, `runEditorCommand`) reads, so a chord, a palette
 * pick and a menu row can never disagree.
 */
export function hostHasCommand(id: string): boolean {
    const cap = COMMAND_CAPABILITY.get(id);
    if (cap !== undefined && !hostHas(cap)) { return false; }
    const withdrawn = COMMAND_WITHDRAWN_BY.get(id);
    return withdrawn === undefined || !hostArranges(withdrawn);
}
