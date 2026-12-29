import { beforeEach, describe, expect, it, vi } from "vitest";

const exec = vi.fn(), notify = vi.fn();
vi.mock("herdr", () => ({ appHome: () => "/h", exec, notify }));
const script = "/h/mods/birta-writer/birta-pane.js";
const done = { code: 0, stdout: "", stderr: "" };
const noNode = new Error("cannot run node");

const load = async () => (await import("../mod/open.js" as string)) as { openDocument(file: string, from?: object, line?: number): Promise<void> };

describe("opening from Herdr", () => {
    beforeEach(() => { vi.resetModules(); exec.mockReset(); notify.mockReset(); });

    it("runs the node on Herdr's PATH, from the pane it was asked in", async () => {
        exec.mockResolvedValue(done);
        await (await load()).openDocument("/d/a.md", { pane: "p1", tab: "t1" }, 40);
        expect(exec.mock.calls).toEqual([["node", [script, "--open", "--pane", "p1", "--tab", "t1", "--line", "40", "--", "/d/a.md"]]]);
    });

    it("asks the login shell for a node that is not there, once", async () => {
        exec.mockImplementation((program: string) => program === "node" ? Promise.reject(noNode)
            : Promise.resolve(program === "/bin/sh" ? { ...done, stdout: "Welcome back\n/home/me/.nvm/bin/node\n" } : done));
        const { openDocument } = await load();
        await openDocument("/d/a.md");
        await openDocument("/d/b.md");
        expect(exec.mock.calls.map(([program]) => program)).toEqual(["node", "/bin/sh", "/home/me/.nvm/bin/node", "/home/me/.nvm/bin/node"]);
        expect(notify).not.toHaveBeenCalled();
    });

    it("says that Node is needed when there is none", async () => {
        exec.mockImplementation((program: string) => program === "node" ? Promise.reject(noNode) : Promise.resolve({ ...done, code: 1 }));
        await (await load()).openDocument("/d/a.md");
        expect(notify.mock.calls[0][0].body).toContain("Node 22 or later is needed");
    });

    it("shows why a document was refused", async () => {
        exec.mockResolvedValue({ code: 1, stdout: "", stderr: "No such file: /d/a.md\n" });
        await (await load()).openDocument("/d/a.md");
        expect(notify.mock.calls[0][0].body).toBe("No such file: /d/a.md");
    });
});
