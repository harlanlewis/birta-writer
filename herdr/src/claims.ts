/**
 * Which pane has a document, and how to reach it.
 *
 * A pane claims a name by listening on a socket for it: one name for the
 * document it shows, so a file is never edited by two panes that would read
 * each other's saves as outside changes, and one for its tab, so a later open
 * from there reuses it. The socket is the record. A pane that dies leaves
 * nobody listening, which the next claim sees and clears.
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as net from "net";
import * as path from "path";

export interface PaneRequest { file: string; line?: number; heading?: string }

/** Where the pane that answered is, so the caller can focus it. */
export interface PaneReply { terminal: string | null }

export interface Claim { release(): void }

const REPLY_MS = 2000;

/** Short on purpose: a socket path has about a hundred bytes to live in. */
function socketPath(stateDir: string, name: string): string {
    const key = crypto.createHash("sha256").update(name).digest("hex").slice(0, 16);
    return path.join(stateDir, `${key}.sock`);
}

/** Take `name`, or return null because a live pane has it. */
export async function claim(
    stateDir: string, name: string, answer: (request: PaneRequest) => PaneReply,
): Promise<Claim | null> {
    fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const socket = socketPath(stateDir, name);
    const listening = await listen(socket, answer);
    if (listening) { return listening; }
    if (await reachable(socket)) { return null; }
    fs.rmSync(socket, { force: true });
    return listen(socket, answer);
}

/** Hand `request` to whoever has `name`; null when nobody does. */
export function ask(stateDir: string, name: string, request: PaneRequest): Promise<PaneReply | null> {
    return new Promise((resolve) => {
        const connection = net.connect(socketPath(stateDir, name));
        let text = "";
        const done = (reply: PaneReply | null): void => { connection.destroy(); resolve(reply); };
        connection.setTimeout(REPLY_MS, () => done(null));
        connection.on("connect", () => connection.end(JSON.stringify(request)));
        connection.on("data", (chunk) => { text += chunk.toString("utf8"); });
        connection.on("error", () => done(null));
        connection.on("end", () => {
            try { done(JSON.parse(text) as PaneReply); } catch { done(null); }
        });
    });
}

function listen(socket: string, answer: (request: PaneRequest) => PaneReply): Promise<Claim | null> {
    return new Promise((resolve, reject) => {
        const server = net.createServer({ allowHalfOpen: true }, (connection) => {
            const chunks: Buffer[] = [];
            connection.on("data", (chunk: Buffer) => chunks.push(chunk));
            connection.on("error", () => connection.destroy());
            connection.on("end", () => {
                const text = Buffer.concat(chunks).toString("utf8");
                // An empty connection is another pane asking whether this one is alive.
                if (text === "") { connection.end(); return; }
                try {
                    connection.end(JSON.stringify(answer(JSON.parse(text) as PaneRequest)));
                } catch {
                    connection.destroy();
                }
            });
        });
        server.once("error", (err: NodeJS.ErrnoException) => {
            if (err.code === "EADDRINUSE") { resolve(null); } else { reject(err); }
        });
        server.listen(socket, () => {
            server.unref();
            resolve({ release: () => { server.close(); } });
        });
    });
}

function reachable(socket: string): Promise<boolean> {
    return new Promise((resolve) => {
        const connection = net.connect(socket);
        connection.on("connect", () => { connection.end(); resolve(true); });
        connection.on("error", () => resolve(false));
    });
}
