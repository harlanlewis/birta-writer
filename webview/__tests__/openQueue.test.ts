import { describe, expect, it } from "vitest";
import { createOpenQueue } from "../openQueue";

function gate(): { wait: Promise<void>; open: () => void } {
    let open = (): void => {};
    const wait = new Promise<void>((resolve) => { open = resolve; });
    return { wait, open };
}

describe("createOpenQueue", () => {
    it("starts an open only once the one before it has finished", async () => {
        const queue = createOpenQueue();
        const first = gate();
        const log: string[] = [];
        const a = queue(async (superseded) => { log.push("a starts"); await first.wait; log.push(`a overtaken: ${superseded()}`); });
        await Promise.resolve();
        const b = queue(async () => { log.push("b starts"); });
        await Promise.resolve();
        expect(log).toEqual(["a starts"]);
        first.open();
        await Promise.all([a, b]);
        expect(log).toEqual(["a starts", "a overtaken: true", "b starts"]);
    });

    it("skips an open that was overtaken before it began", async () => {
        const queue = createOpenQueue();
        const first = gate();
        const log: string[] = [];
        const a = queue(() => first.wait);
        await Promise.resolve();
        const b = queue(async () => { log.push("b"); });
        const c = queue(async () => { log.push("c"); });
        first.open();
        await Promise.all([a, b, c]);
        expect(log).toEqual(["c"]);
    });

    it("runs the next open after one that failed, and tells only the caller that failed", async () => {
        const queue = createOpenQueue();
        const log: string[] = [];
        await expect(queue(async () => { throw new Error("no"); })).rejects.toThrow("no");
        await queue(async () => { log.push("next"); });
        expect(log).toEqual(["next"]);
    });
});
