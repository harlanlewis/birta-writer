/** The two pieces of Electron the preload script uses. Electron comes with the renderer, not this repository. */
declare module "electron" {
    export const contextBridge: { exposeInMainWorld(name: string, api: Record<string, unknown>): void };
    export const ipcRenderer: { send(channel: string, ...args: unknown[]): void };
}
