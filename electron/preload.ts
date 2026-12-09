import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("db", {
  getTransactions: (fiscal_year: number) =>
    ipcRenderer.invoke("db:getTransactions", fiscal_year),
  getYears: () => ipcRenderer.invoke("db:getYears"),
  saveTransaction: (transaction: unknown, entries: unknown[]) =>
    ipcRenderer.invoke("db:saveTransaction", transaction, entries),
  deleteTransaction: (id: string) =>
    ipcRenderer.invoke("db:deleteTransaction", id),
  getSetting: (key: string) => ipcRenderer.invoke("db:getSetting", key),
  setSetting: (key: string, value: string) =>
    ipcRenderer.invoke("db:setSetting", key, value),
  getAssets: () => ipcRenderer.invoke("db:getAssets"),
  saveAsset: (asset: unknown) => ipcRenderer.invoke("db:saveAsset", asset),
  deleteAsset: (id: string) => ipcRenderer.invoke("db:deleteAsset", id),
  exportBackup: () => ipcRenderer.invoke("db:exportBackup"),
  importBackup: () => ipcRenderer.invoke("db:importBackup"),
});

contextBridge.exposeInMainWorld("files", {
  saveText: (defaultName: string, content: string) =>
    ipcRenderer.invoke("file:saveText", defaultName, content),
  printToPdf: (defaultName: string) =>
    ipcRenderer.invoke("file:printToPdf", defaultName),
});
