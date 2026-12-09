import { app } from "electron";
import type Database from "better-sqlite3";
import path from "node:path";

type TransactionRecord = {
  id: string;
  date: string;
  preset_type:
    | "revenue"
    | "revenue_no_withholding"
    | "transport"
    | "depreciation";
  description: string | null;
  input_amount: number;
  fiscal_year: number;
  created_at?: string;
};

type JournalEntryRecord = {
  id: string;
  transaction_id: string;
  side: "debit" | "credit";
  account_name: string;
  amount: number;
};

type DepreciationAssetRecord = {
  id: string;
  fiscal_year: number;
  asset_name: string;
  annual_amount: number;
};

let db: Database.Database | null = null;

function getDb() {
  if (db) return db;

  // Load the native module only after Electron has finished booting.
  // Packaged macOS builds can crash if native addons are loaded during ElectronMain startup.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const BetterSqlite3 = require("better-sqlite3") as typeof Database;
  const dbPath = path.join(app.getPath("userData"), "kakuteishinkoku.sqlite3");
  db = new BetterSqlite3(dbPath);
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      preset_type TEXT NOT NULL,
      description TEXT,
      input_amount INTEGER NOT NULL,
      fiscal_year INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      side TEXT NOT NULL,
      account_name TEXT NOT NULL,
      amount INTEGER NOT NULL,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS depreciation_assets (
      id TEXT PRIMARY KEY,
      fiscal_year INTEGER NOT NULL,
      asset_name TEXT NOT NULL,
      annual_amount INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS transactions_fiscal_year_date_idx
      ON transactions (fiscal_year, date DESC);

    CREATE INDEX IF NOT EXISTS journal_entries_transaction_id_idx
      ON journal_entries (transaction_id);

    CREATE INDEX IF NOT EXISTS depreciation_assets_fiscal_year_idx
      ON depreciation_assets (fiscal_year);
  `);

  return db;
}

export function getTransactions(fiscal_year: number) {
  const database = getDb();
  const transactions = database
    .prepare(
      `
        SELECT *
        FROM transactions
        WHERE fiscal_year = ?
        ORDER BY date DESC, created_at DESC
      `,
    )
    .all(fiscal_year) as TransactionRecord[];

  const getEntries = database.prepare(
    `
      SELECT *
      FROM journal_entries
      WHERE transaction_id = ?
      ORDER BY rowid ASC
    `,
  );

  return transactions.map((transaction) => ({
    ...transaction,
    journal_entries: getEntries.all(transaction.id) as JournalEntryRecord[],
  }));
}

export function saveTransaction(
  transaction: TransactionRecord,
  entries: JournalEntryRecord[],
) {
  const database = getDb();
  const write = database.transaction(() => {
    database.prepare(
      `
        INSERT OR REPLACE INTO transactions (
          id,
          date,
          preset_type,
          description,
          input_amount,
          fiscal_year,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
    ).run(
      transaction.id,
      transaction.date,
      transaction.preset_type,
      transaction.description,
      transaction.input_amount,
      transaction.fiscal_year,
      transaction.created_at ?? new Date().toISOString(),
    );

    database.prepare("DELETE FROM journal_entries WHERE transaction_id = ?").run(
      transaction.id,
    );

    const insertEntry = database.prepare(
      `
        INSERT INTO journal_entries (
          id,
          transaction_id,
          side,
          account_name,
          amount
        )
        VALUES (?, ?, ?, ?, ?)
      `,
    );

    entries.forEach((entry) => {
      insertEntry.run(
        entry.id,
        entry.transaction_id,
        entry.side,
        entry.account_name,
        entry.amount,
      );
    });
  });

  write();

  return {
    ...transaction,
    journal_entries: entries,
  };
}

export function deleteTransaction(id: string) {
  getDb().prepare("DELETE FROM transactions WHERE id = ?").run(id);
  return { id };
}

export function getSetting(key: string) {
  const row = getDb()
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(key) as { value: string } | undefined;

  return row?.value ?? null;
}

export function setSetting(key: string, value: string) {
  getDb().prepare(
    `
      INSERT INTO settings (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
  ).run(key, value);

  return { key, value };
}

export function getAssets(fiscal_year: number) {
  return getDb()
    .prepare(
      `
        SELECT *
        FROM depreciation_assets
        WHERE fiscal_year = ?
        ORDER BY asset_name ASC
      `,
    )
    .all(fiscal_year) as DepreciationAssetRecord[];
}

export function saveAsset(asset: DepreciationAssetRecord) {
  getDb().prepare(
    `
      INSERT OR REPLACE INTO depreciation_assets (
        id,
        fiscal_year,
        asset_name,
        annual_amount
      )
      VALUES (?, ?, ?, ?)
    `,
  ).run(asset.id, asset.fiscal_year, asset.asset_name, asset.annual_amount);

  return asset;
}
