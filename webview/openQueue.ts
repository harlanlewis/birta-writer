/**
 * One document open at a time, and the newest wins.
 *
 * Opening is asynchronous (the format may be a chunk still loading, and
 * creating the editor awaits), and a host can send a newer document meanwhile:
 * a file rewritten as it opens arrives as `init` and then `externalUpdate`.
 * Two opens running at once mount two editors into one container, and the
 * older one's text can answer a save under the newer one's version.
 */
export type OpenQueue = (open: (superseded: () => boolean) => Promise<void>) => Promise<void>;

export function createOpenQueue(): OpenQueue {
    let latest = 0;
    let tail: Promise<void> = Promise.resolve();
    return (open) => {
        const turn = ++latest;
        const superseded = (): boolean => turn !== latest;
        const run = tail.then(() => (superseded() ? undefined : open(superseded)));
        // A failed open is its own caller's to report; the next still runs.
        tail = run.catch(() => undefined);
        // Whoever asked for an open that was overtaken goes on (to place the
        // caret, say) once the document that overtook it is up.
        return run.then(() => (superseded() ? tail : undefined));
    };
}
