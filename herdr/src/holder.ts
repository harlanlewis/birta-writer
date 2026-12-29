/**
 * The process a pane's terminal runs. It holds the terminal and does nothing
 * else: the editor and its browser engine run in a session of their own.
 *
 * Closing a pane hangs up on every process in the terminal's session at once,
 * the browser included, and the last words typed may still be inside it. In
 * a separate session they outlive the terminal for the moment it takes to
 * collect and save them. That process ends itself: this one's end reaches it
 * as a signal here, or as the terminal failing under it.
 */
import { execFileSync, spawn } from "child_process";

/** Set for the editor's process: the launcher Herdr restarts the pane with. */
export const HOLDER_ENV = "BIRTA_PANE_HOLDER";

export function holdTerminal(script: string, args: string[], logDescriptor: number): Promise<number> {
    const tty = execFileSync("tty", { stdio: ["inherit", "pipe", "ignore"], encoding: "utf8" }).trim();
    const editor = spawn(process.execPath, [script, ...args], {
        detached: true,
        // The engine prints to standard error, which would land on the document.
        stdio: ["ignore", "ignore", logDescriptor],
        env: { ...process.env, PIXEL_TTY: tty, [HOLDER_ENV]: String(process.pid) },
    });
    process.on("SIGWINCH", () => editor.kill("SIGWINCH"));
    for (const signal of ["SIGHUP", "SIGTERM", "SIGINT"] as const) {
        process.on(signal, () => editor.kill("SIGTERM"));
    }
    return new Promise((resolve, reject) => {
        editor.on("error", reject);
        editor.on("exit", (code) => resolve(code ?? 1));
    });
}
