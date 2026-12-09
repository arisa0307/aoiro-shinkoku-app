import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("db", {
  getTransactions: (fiscal_year: number) =>
    ipcRenderer.invoke("db:getTransactions", fiscal_year),
  saveTransaction: (transaction: unknown, entries: unknown[]) =>
    ipcRenderer.invoke("db:saveTransaction", transaction, entries),
  deleteTransaction: (id: string) =>
    ipcRenderer.invoke("db:deleteTransaction", id),
  getSetting: (key: string) => ipcRenderer.invoke("db:getSetting", key),
  setSetting: (key: string, value: string) =>
    ipcRenderer.invoke("db:setSetting", key, value),
  getAssets: (fiscal_year: number) =>
    ipcRenderer.invoke("db:getAssets", fiscal_year),
  saveAsset: (asset: unknown) => ipcRenderer.invoke("db:saveAsset", asset),
});
