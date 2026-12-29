import { contextBridge, ipcRenderer } from "electron";
import type { Sent } from "./bridge";

declare const location: { readonly origin: string };

contextBridge.exposeInMainWorld("birtaPane", {
    // The origin is read here, where a page cannot change what it says: this
    // also runs in frames, and in any page the engine is sent to.
    post: (json: string) => { ipcRenderer.send("birta", { origin: location.origin, json } satisfies Sent); },
});
