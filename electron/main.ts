import { BrowserWindow, app, ipcMain } from "electron";
import path from "node:path";
import {
  deleteTransaction,
  getAssets,
  getSetting,
  getTransactions,
  saveAsset,
  saveTransaction,
  setSetting,
} from "./database";

function registerIpcHandlers() {
  ipcMain.handle("db:getTransactions", (_event, fiscal_year: number) =>
    getTransactions(fiscal_year),
  );
  ipcMain.handle(
    "db:saveTransaction",
    (_event, transaction: unknown, entries: unknown[]) =>
      saveTransaction(transaction as never, entries as never),
  );
  ipcMain.handle("db:deleteTransaction", (_event, id: string) =>
    deleteTransaction(id),
  );
  ipcMain.handle("db:getSetting", (_event, key: string) => getSetting(key));
  ipcMain.handle("db:setSetting", (_event, key: string, value: string) =>
    setSetting(key, value),
  );
  ipcMain.handle("db:getAssets", (_event, fiscal_year: number) =>
    getAssets(fiscal_year),
  );
  ipcMain.handle("db:saveAsset", (_event, asset: unknown) =>
    saveAsset(asset as never),
  );
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  if (app.isPackaged) {
    await window.loadFile(path.join(__dirname, "../out/index.html"));
    return;
  }

  await window.loadURL("http://localhost:3000");
}

registerIpcHandlers();

app.whenReady().then(async () => {
  await createWindow();

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
