/** What the pane program and its page say to each other, beside the editor's own messages. */
import type { HostShortcut } from "../../shared/hostProfile";

/** The terminal's colours as the page takes them: light or dark, on the terminal's own background. */
export interface PaneTheme { dark: boolean; background: string | null }

/** What the page needs before the editor mounts, carried in its address. */
export interface Boot { isMac: boolean; theme: PaneTheme; readOnly: boolean; shortcuts: HostShortcut[]; settings: Record<string, unknown> }

export interface BarAction { id: string; label: string }

/** The strip above the document: a state the reader has to know about, and what they can do. */
export interface BarState { text: string; actions: BarAction[] }

export type ToPage = { type: "paneBar"; bar: BarState | null } | { type: "paneTheme"; theme: PaneTheme };

/** One message as the preload hands it over, with where it came from. */
export interface Sent { origin: string; json: string }

export type FromPage = { type: "paneAction"; id: string };
