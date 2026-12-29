/** What the pane program and its page say to each other, beside the editor's own messages. */
import type { HostShortcut } from "../../shared/hostProfile";

/** What the page needs before the editor mounts, carried in its address. */
export interface Boot { isMac: boolean; readOnly: boolean; shortcuts: HostShortcut[] }

export interface BarAction { id: string; label: string }

/** The strip above the document: a state the reader has to know about, and what they can do. */
export interface BarState { text: string; actions: BarAction[] }

export type ToPage = { type: "paneBar"; bar: BarState | null };

export type FromPage = { type: "paneAction"; id: string };
