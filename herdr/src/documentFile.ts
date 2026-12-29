/**
 * The file half of a pane: what is on disk, and how it is replaced.
 *
 * `docs/PERSISTENCE.md` is the contract. The write is the Mac app's
 * `AtomicFile.write` for the same reasons: a temp file beside the target,
 * renamed over it, with the target's mode kept, a symlink followed rather than
 * replaced, and identical bytes not written at all.
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";

const BOM = "\uFEFF";

/** Past this the editor is the wrong tool, and the read would stall the pane. */
export const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;

export type DiskRead =
    | { kind: "text"; text: string }
    /** No file at the path. Never a reason to create one. */
    | { kind: "missing" }
    /** There is a file and it cannot be edited as text; `reason` is for people. */
    | { kind: "unreadable"; reason: string };

/** Where a pane reads and writes, injected so a session is testable without a disk. */
export interface DocumentFile {
    read(): DiskRead;
    /** Replace the file's text. Throws when it cannot. */
    write(text: string): void;
    /** Whether a write would be allowed now. */
    writable(): boolean;
}

/** The file's one name: links followed, and spelled as the disk has it, which is how change events spell it. */
export const canonical = (file: string): string => fs.realpathSync.native(file);

export function documentFile(file: string): DocumentFile {
    return {
        read: () => readDocument(file),
        write: (text) => writeDocument(file, text),
        writable: () => isWritable(file),
    };
}

/** The text at `file`. The byte order mark is dropped here and put back by the write. */
export function readDocument(file: string): DiskRead {
    let bytes: Buffer;
    try {
        const stat = fs.statSync(file);
        if (!stat.isFile()) { return { kind: "unreadable", reason: "This is not a file." }; }
        if (stat.size > MAX_DOCUMENT_BYTES) { return { kind: "unreadable", reason: "This file is too large to edit here." }; }
        bytes = fs.readFileSync(file);
    } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") { return { kind: "missing" }; }
        return { kind: "unreadable", reason: "This file cannot be read." };
    }
    try {
        // Fatal: a lossy decode would write replacement characters over bytes
        // nobody edited.
        return { kind: "text", text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
    } catch {
        return { kind: "unreadable", reason: "This file is not UTF-8 text." };
    }
}

export function writeDocument(file: string, text: string): void {
    const target = fs.realpathSync(file);
    const before = fs.readFileSync(target);
    const mark = before.subarray(0, 3).equals(Buffer.from(BOM, "utf8")) ? BOM : "";
    const bytes = Buffer.from(mark + text, "utf8");
    if (bytes.equals(before)) { return; }

    const stat = fs.statSync(target);
    const temp = path.join(path.dirname(target), `.${path.basename(target)}.${crypto.randomUUID()}.tmp`);
    const fd = fs.openSync(temp, "wx", 0o600);
    try {
        try {
            fs.writeFileSync(fd, bytes);
            fs.fchmodSync(fd, stat.mode & 0o7777);
            try { fs.fchownSync(fd, stat.uid, stat.gid); } catch { /* giving a file away needs privilege; the mode still holds */ }
            fs.fsyncSync(fd);
        } finally {
            fs.closeSync(fd);
        }
        fs.renameSync(temp, target);
    } catch (err) {
        fs.rmSync(temp, { force: true });
        throw err;
    }
}

function isWritable(file: string): boolean {
    try {
        fs.accessSync(file, fs.constants.W_OK);
        // The write is a rename, which the folder has to allow as well.
        fs.accessSync(path.dirname(fs.realpathSync(file)), fs.constants.W_OK);
        return true;
    } catch {
        return false;
    }
}
