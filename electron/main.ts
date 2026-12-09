import { BrowserWindow, app, dialog, ipcMain, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import {
  deleteAsset,
  deleteTransaction,
  exportData,
  getAssets,
  getSetting,
  getTransactions,
  getYears,
  importData,
  saveAsset,
  saveTransaction,
  setDatabasePath,
  setSetting,
  type BackupData,
} from "./database";

function registerIpcHandlers() {
  ipcMain.handle("db:getTransactions", (_event, fiscal_year: number) =>
    getTransactions(fiscal_year),
  );
  ipcMain.handle("db:getYears", () => getYears());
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
  ipcMain.handle("db:getAssets", () => getAssets());
  ipcMain.handle("db:saveAsset", (_event, asset: unknown) =>
    saveAsset(asset as never),
  );
  ipcMain.handle("db:deleteAsset", (_event, id: string) => deleteAsset(id));

  // バックアップを書き出す
  ipcMain.handle("db:exportBackup", async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const stamp = new Date().toISOString().slice(0, 10);
    const result = await dialog.showSaveDialog(window!, {
      defaultPath: `kakuteishinkoku-backup-${stamp}.json`,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePath) return null;
    fs.writeFileSync(result.filePath, JSON.stringify(exportData(), null, 2), "utf8");
    return result.filePath;
  });

  // バックアップから戻す
  ipcMain.handle("db:importBackup", async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(window!, {
      properties: ["openFile"],
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const data = JSON.parse(
      fs.readFileSync(result.filePaths[0], "utf8"),
    ) as BackupData;
    return importData(data);
  });

  // CSVなどのテキストを保存する
  ipcMain.handle(
    "file:saveText",
    async (event, defaultName: string, content: string) => {
      const window = BrowserWindow.fromWebContents(event.sender);
      const result = await dialog.showSaveDialog(window!, {
        defaultPath: defaultName,
      });
      if (result.canceled || !result.filePath) return null;
      fs.writeFileSync(result.filePath, content, "utf8");
      return result.filePath;
    },
  );

  // 今の画面をPDFで保存する（印刷用のCSSが効いた状態で出力）
  ipcMain.handle("file:printToPdf", async (event, defaultName: string) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showSaveDialog(window!, {
      defaultPath: defaultName,
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (result.canceled || !result.filePath) return null;
    const pdf = await event.sender.printToPDF({
      pageSize: "A4",
      printBackground: true,
      margins: { marginType: "default" },
    });
    fs.writeFileSync(result.filePath, pdf);
    return result.filePath;
  });
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  // 国税庁などの外部リンクは、アプリの中ではなく普段のブラウザで開く
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });

  if (app.isPackaged) {
    await window.loadFile(path.join(__dirname, "../out/index.html"));
    return;
  }

  await window.loadURL("http://localhost:3000");
}

registerIpcHandlers();

app.whenReady().then(async () => {
  setDatabasePath(path.join(app.getPath("userData"), "kakuteishinkoku.sqlite3"));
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
