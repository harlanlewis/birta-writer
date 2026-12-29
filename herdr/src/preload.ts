import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("birtaPane", {
    post: (json: string) => { ipcRenderer.send("birta", json); },
});
