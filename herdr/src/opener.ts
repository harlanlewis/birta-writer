/**
 * The one way a document gets opened from outside a pane. The link handler,
 * the palette entry, other mods and a person at a prompt all come through
 * here, so where a document lands is decided once.
 */
import { execFile } from "child_process";
import { ask, type PaneRequest } from "./claims";
import { canonical } from "./documentFile";

export type Place = "beside" | "tab";
export const PLACES: readonly Place[] = ["beside", "tab"];

/** `pane` and `tab` are Herdr's ids for where the request came from. */
export interface OpenFrom { place: Place; pane?: string; tab?: string }

export const documentClaim = (file: string): string => `document:${file}`;
export const tabClaim = (tab: string): string => `tab:${tab}`;

/** Why a command said no: Herdr answers on standard output, as JSON, even then. */
function refusal(stdout: string): string | undefined {
    try { return (JSON.parse(stdout) as { error?: string }).error; } catch { return undefined; }
}

/** Run one of the application's commands. Rejects with what it said when it refuses. */
export const herdr = (command: string, args: Record<string, string>): Promise<string> =>
    new Promise((resolve, reject) => {
        execFile("herdr-app", ["do", command, ...Object.entries(args).flatMap(([name, value]) => [`--${name}`, value])], (err, stdout, stderr) => {
            if (err) { reject(new Error(refusal(stdout) ?? (stderr.trim() || err.message))); } else { resolve(stdout); }
        });
    });

/** Arguments that make a pane show `request`. The pane is all there is to read an error in, so it stays for one. */
export function paneArguments(request: PaneRequest, tab?: string): string[] {
    return [
        "--stay",
        ...(tab ? ["--tab", tab] : []),
        ...(request.line !== undefined ? ["--line", String(request.line)] : []),
        ...(request.heading !== undefined ? [`--heading=${request.heading}`] : []),
        "--", request.file,
    ];
}

export async function open(stateDir: string, script: string, request: PaneRequest, from: OpenFrom): Promise<void> {
    const file = canonical(request.file);
    const wanted = { ...request, file };
    const there = await ask(stateDir, documentClaim(file), wanted)
        ?? (from.place === "beside" && from.tab ? await ask(stateDir, tabClaim(from.tab), wanted) : null);
    if (there) {
        if (there.terminal) { await herdr("pane.focus", { terminal: there.terminal }); }
        return;
    }
    const program = [process.execPath, script];
    const argv = JSON.stringify([...program, ...paneArguments(wanted, from.place === "beside" ? from.tab : undefined)]);
    if (from.place === "tab") {
        await herdr("terminal.open", { place: "tab", argv });
    } else {
        await herdr("pane.split", { direction: "right", argv, ...(from.pane ? { pane: from.pane } : {}) });
    }
}
