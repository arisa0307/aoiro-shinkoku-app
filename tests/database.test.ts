import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import {
  closeDatabase,
  exportData,
  getAssets,
  getSetting,
  getTransactions,
  importData,
  saveAsset,
  saveTransaction,
  setDatabasePath,
} from "../electron/database";

// v0.1.2 と同じ作りのデータベースを作る
function createV1Database(file: string) {
  const db = new Database(file);
  db.exec(`
    CREATE TABLE transactions (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, preset_type TEXT NOT NULL,
      description TEXT, input_amount INTEGER NOT NULL, fiscal_year INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE journal_entries (
      id TEXT PRIMARY KEY, transaction_id TEXT NOT NULL, side TEXT NOT NULL,
      account_name TEXT NOT NULL, amount INTEGER NOT NULL,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
    );
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE depreciation_assets (
      id TEXT PRIMARY KEY, fiscal_year INTEGER NOT NULL,
      asset_name TEXT NOT NULL, annual_amount INTEGER NOT NULL
    );
    INSERT INTO transactions VALUES ('r1','2026-01-31','revenue','報酬',89790,2026,'2026-01-31');
    INSERT INTO journal_entries VALUES ('e1','r1','debit','普通預金',89790);
    INSERT INTO journal_entries VALUES ('e2','r1','debit','仮払税金',10210);
    INSERT INTO journal_entries VALUES ('e3','r1','credit','売上高',100000);
    INSERT INTO transactions VALUES ('t1','2026-02-01','transport','電車',1200,2026,'2026-02-01');
    INSERT INTO journal_entries VALUES ('e4','t1','debit','旅費交通費',1200);
    INSERT INTO journal_entries VALUES ('e5','t1','credit','現金',1200);
    INSERT INTO transactions VALUES ('d1','2026-12-31','depreciation','PC',50000,2026,'2026-12-31');
    INSERT INTO journal_entries VALUES ('e6','d1','debit','減価償却費',50000);
    INSERT INTO journal_entries VALUES ('e7','d1','credit','工具器具備品',50000);
    INSERT INTO settings VALUES ('onboarding-settings','{"fiscalYear":2026,"assetName":"PC","plannedDepreciationAmount":50000}');
  `);
  db.close();
}

test("旧版のデータを移行し、元のファイルを残す", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kakutei-"));
  const file = path.join(dir, "kakuteishinkoku.sqlite3");
  createV1Database(file);

  setDatabasePath(file);
  const transactions = getTransactions(2026);
  const byId = Object.fromEntries(transactions.map((t) => [t.id, t]));

  assert.equal(byId.r1.preset_type, "income");
  assert.equal(byId.r1.withholding, 10_210);
  assert.ok(byId.r1.journal_entries.some((e) => e.account_name === "事業主貸"));
  assert.ok(!byId.r1.journal_entries.some((e) => e.account_name === "仮払税金"));
  assert.equal(byId.t1.preset_type, "expense");
  assert.deepEqual(
    byId.t1.journal_entries.map((e) => e.account_name),
    ["旅費交通費", "事業主借"],
  );
  assert.equal(byId.d1.preset_type, "journal");
  assert.equal(JSON.parse(byId.d1.meta!).legacyDepreciation, true);

  const profile = JSON.parse(getSetting("profile")!);
  assert.equal(profile.currentYear, 2026);

  assert.ok(fs.existsSync(path.join(dir, "kakuteishinkoku.before-v2.sqlite3")));
  closeDatabase();

  // 2回開いても移行は1回だけ
  setDatabasePath(file);
  assert.equal(getTransactions(2026).length, 3);
  closeDatabase();
});

test("新規作成・貸借不一致の拒否・バックアップと復元", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kakutei-"));
  const file = path.join(dir, "kakuteishinkoku.sqlite3");
  setDatabasePath(file);

  saveTransaction(
    {
      id: "x",
      date: "2026-03-01",
      preset_type: "expense",
      description: "本",
      input_amount: 2000,
      fiscal_year: 2026,
      withholding: 0,
    },
    [
      { id: "a", transaction_id: "x", side: "debit", account_name: "新聞図書費", amount: 2000 },
      { id: "b", transaction_id: "x", side: "credit", account_name: "事業主借", amount: 2000 },
    ],
  );

  assert.throws(() =>
    saveTransaction(
      {
        id: "y",
        date: "2026-03-01",
        preset_type: "expense",
        description: null,
        input_amount: 1,
        fiscal_year: 2026,
      },
      [
        { id: "c", transaction_id: "y", side: "debit", account_name: "雑費", amount: 2 },
        { id: "d", transaction_id: "y", side: "credit", account_name: "事業主借", amount: 1 },
      ],
    ),
  );

  saveAsset({
    id: "pc",
    name: "パソコン",
    account: "工具器具備品",
    acquired_on: "2026-04-01",
    cost: 240000,
    useful_life: 4,
    method: "straight_line",
    business_ratio: 80,
    payment_account: "事業主借",
  });

  const backup = exportData();
  assert.equal(backup.transactions.length, 1);
  assert.equal(backup.fixedAssets.length, 1);

  saveTransaction(
    {
      id: "z",
      date: "2026-03-02",
      preset_type: "expense",
      description: null,
      input_amount: 500,
      fiscal_year: 2026,
    },
    [
      { id: "e", transaction_id: "z", side: "debit", account_name: "雑費", amount: 500 },
      { id: "f", transaction_id: "z", side: "credit", account_name: "事業主借", amount: 500 },
    ],
  );
  assert.equal(getTransactions(2026).length, 2);

  importData(backup);
  assert.equal(getTransactions(2026).length, 1);
  assert.equal(getAssets()[0].business_ratio, 80);
  assert.ok(
    fs.readdirSync(dir).some((name) => name.includes("before-import")),
  );
  closeDatabase();
});
