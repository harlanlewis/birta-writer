/**
 * Which chords reach the editor, worked out from the two registries that
 * decide it: the editor's keybindings in package.json, and the terminal
 * application's own keys.json.
 *
 * The page binds only the chords that collide with typing; every other one is
 * the host's to deliver as an `editorCommand` (webview/keyboardShortcuts.ts).
 * And on macOS the application takes some Cmd chords before a program in a
 * pane can see them. For those, and only those, the same chord with Ctrl held
 * stands in, so a person whose keys.json leaves a chord alone keeps it as is.
 */
import { EDITOR_COMMANDS, type EditorCommandId } from "../../shared/editorCommands";
import { FIXED_COMMAND_CHORDS } from "../../shared/fixedChords";
import type { HostShortcut } from "../../shared/hostProfile";

export interface EditorKey { command: EditorCommandId; key: string }

export interface KeyPress {
    key: string;
    mods: { shift: boolean; alt: boolean; ctrl: boolean; super: boolean };
}

/** What to do with a key press. */
export type KeyAnswer =
    | { kind: "command"; command: EditorCommandId }
    /** Give the page the same key with Cmd held instead of Ctrl. */
    | { kind: "asCmd" }
    | { kind: "page" };

interface Contribution { command: string; key?: string; mac?: string }

const PREFIX = "birta.editor.";

/** The editor commands package.json binds, for one platform. Run at build time. */
export function editorKeys(keybindings: readonly Contribution[], isMac: boolean): EditorKey[] {
    const known = new Set<string>(EDITOR_COMMANDS.map((c) => c.id));
    return keybindings.flatMap((binding) => {
        const id = binding.command.startsWith(PREFIX) ? binding.command.slice(PREFIX.length) : "";
        const key = isMac ? binding.mac ?? binding.key : binding.key;
        return key && known.has(id) ? [{ command: id as EditorCommandId, key: chord(key.split("+")) }] : [];
    });
}

/** One spelling for a chord, whatever order or name its modifiers were written in. */
function chord(parts: readonly string[]): string {
    const names = parts.map((part) => part.toLowerCase()).map((part) =>
        part === "super" || part === "meta" ? "cmd" : part === "option" || part === "opt" ? "alt" : part);
    const key = names[names.length - 1];
    const held = new Set(names.slice(0, -1));
    return [...["cmd", "ctrl", "alt", "shift"].filter((mod) => held.has(mod)), key].join("+");
}

function chordOf(press: KeyPress): string {
    const { mods, key } = press;
    return chord([
        ...(mods.super ? ["cmd"] : []), ...(mods.ctrl ? ["ctrl"] : []),
        ...(mods.alt ? ["alt"] : []), ...(mods.shift ? ["shift"] : []), key,
    ]);
}

/**
 * The chords the application answers itself while a terminal has the
 * keyboard. A `terminal` action hands the key to the program and a `send:`
 * action types into it, so neither is taken; and the terminal section outranks
 * the global one.
 */
export function takenChords(keysJson: unknown): Set<string> {
    const sections = (keysJson ?? {}) as Record<string, Record<string, unknown> | undefined>;
    const bound = { ...sections.global, ...sections.terminal };
    return new Set(Object.entries(bound)
        .filter(([, action]) => action !== "terminal" && !(typeof action === "string" && action.startsWith("send:")))
        // A trailing "-" is the key itself: cmd-- is Cmd and minus.
        .map(([keys]) => chord(keys.endsWith("-") ? [...keys.slice(0, -2).split("-"), "-"] : keys.split("-"))));
}

export class PaneKeys {
    private readonly byChord: Map<string, EditorCommandId>;

    constructor(keys: readonly EditorKey[], private readonly taken: ReadonlySet<string>, private readonly isMac: boolean) {
        this.byChord = new Map(keys.map(({ key, command }) => [key, command]));
    }

    answer(press: KeyPress): KeyAnswer {
        const pressed = chordOf(press);
        const asCmd = this.standsInFor(pressed);
        const command = this.byChord.get(asCmd ?? pressed);
        if (command) { return { kind: "command", command }; }
        return asCmd ? { kind: "asCmd" } : { kind: "page" };
    }

    /** The chords that fire a command here, for the editor's own tooltips and sheet. */
    shortcuts(): HostShortcut[] {
        const fixed: EditorKey[] = Object.entries(FIXED_COMMAND_CHORDS).map(([command, keys]) => ({
            command: command as EditorCommandId,
            key: chord(keys.split("-").map((part) => part === "Mod" ? (this.isMac ? "cmd" : "ctrl") : part)),
        }));
        const contributed = [...this.byChord].map(([key, command]) => ({ command, key }));
        const seen = new Set<string>();
        return [...fixed, ...contributed].flatMap(({ command, key }) => {
            const reachable = !this.taken.has(key) ? key : this.isMac && key.startsWith("cmd+") ? key.replace("cmd+", "ctrl+") : null;
            if (!reachable || seen.has(command)) { return []; }
            seen.add(command);
            const title = EDITOR_COMMANDS.find((c) => c.id === command)?.title ?? command;
            return [{ keys: printable(reachable), label: title, command }];
        });
    }

    /** The Cmd chord a Ctrl press stands in for, when the application has taken that one. */
    private standsInFor(pressed: string): string | null {
        if (!this.isMac || !pressed.startsWith("ctrl+")) { return null; }
        const cmd = pressed.replace("ctrl+", "cmd+");
        return this.taken.has(cmd) ? cmd : null;
    }
}

/** ProseMirror notation, which the editor's key printer reads. */
function printable(keys: string): string {
    const names: Record<string, string> = { cmd: "Mod", ctrl: "Ctrl", alt: "Alt", shift: "Shift" };
    return keys.split("+").map((part) => names[part] ?? part).join("-");
}
