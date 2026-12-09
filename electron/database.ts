import type Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

// ---------- 型 ----------

type TransactionRecord = {
  id: string;
  date: string;
  preset_type: string;
  description: string | null;
  input_amount: number;
  fiscal_year: number;
  counterparty?: string | null;
  withholding?: number | null;
  meta?: string | null;
  created_at?: string;
};

type JournalEntryRecord = {
  id: string;
  transaction_id: string;
  side: "debit" | "credit";
  account_name: string;
  amount: number;
};

type FixedAssetRecord = {
  id: string;
  name: string;
  account: string;
  acquired_on: string;
  cost: number;
  useful_life: number;
  method: string;
  business_ratio: number;
  payment_account: string;
  memo?: string | null;
};

export type BackupData = {
  app: "kakuteishinkoku-app";
  schemaVersion: number;
  exportedAt: string;
  transactions: (TransactionRecord & { journal_entries: JournalEntryRecord[] })[];
  fixedAssets: FixedAssetRecord[];
  settings: { key: string; value: string }[];
};

const SCHEMA_VERSION = 2;

let db: Database.Database | null = null;
let dbPath = "";

export function setDatabasePath(filePath: string) {
  dbPath = filePath;
}

export function getDatabasePath() {
  return dbPath;
}

// ---------- 初期化と移行 ----------

function columnNames(database: Database.Database, table: string) {
  return (
    database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  ).map((column) => column.name);
}

function createTables(database: Database.Database) {
  database.exec(`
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

    CREATE TABLE IF NOT EXISTS fixed_assets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      account TEXT NOT NULL,
      acquired_on TEXT NOT NULL,
      cost INTEGER NOT NULL,
      useful_life INTEGER NOT NULL,
      method TEXT NOT NULL,
      business_ratio INTEGER NOT NULL DEFAULT 100,
      payment_account TEXT NOT NULL DEFAULT '',
      memo TEXT
    );

    CREATE INDEX IF NOT EXISTS transactions_fiscal_year_date_idx
      ON transactions (fiscal_year, date DESC);

    CREATE INDEX IF NOT EXISTS journal_entries_transaction_id_idx
      ON journal_entries (transaction_id);
  `);

  const columns = columnNames(database, "transactions");
  if (!columns.includes("counterparty")) {
    database.exec("ALTER TABLE transactions ADD COLUMN counterparty TEXT");
  }
  if (!columns.includes("withholding")) {
    database.exec(
      "ALTER TABLE transactions ADD COLUMN withholding INTEGER NOT NULL DEFAULT 0",
    );
  }
  if (!columns.includes("meta")) {
    database.exec("ALTER TABLE transactions ADD COLUMN meta TEXT");
  }
}

// v0.1.x（報酬・交通費・減価償却の3種類だけの版）の記録を新しい形に直す
function migrateFromV1(database: Database.Database) {
  database.exec(`
    UPDATE transactions
    SET withholding = COALESCE((
      SELECT SUM(amount) FROM journal_entries
      WHERE journal_entries.transaction_id = transactions.id
        AND journal_entries.side = 'debit'
        AND journal_entries.account_name = '仮払税金'
    ), 0)
    WHERE preset_type = 'revenue';

    -- 源泉徴収税は事業主貸で記帳する
    UPDATE journal_entries SET account_name = '事業主貸'
    WHERE account_name = '仮払税金';

    -- 交通費は個人のお金で払った扱い（旧版は現金で記帳していたため、現金がマイナスになっていた）
    UPDATE journal_entries SET account_name = '事業主借'
    WHERE account_name = '現金' AND side = 'credit'
      AND transaction_id IN (SELECT id FROM transactions WHERE preset_type = 'transport');

    UPDATE transactions SET preset_type = 'income'
    WHERE preset_type IN ('revenue', 'revenue_no_withholding');

    UPDATE transactions SET preset_type = 'expense'
    WHERE preset_type = 'transport';

    -- 旧版の減価償却は手入力の振替として残す
    UPDATE transactions SET preset_type = 'journal', meta = '{"legacyDepreciation":true}'
    WHERE preset_type = 'depreciation';
  `);

  const onboarding = database
    .prepare("SELECT value FROM settings WHERE key = 'onboarding-settings'")
    .get() as { value: string } | undefined;
  const hasProfile = database
    .prepare("SELECT 1 FROM settings WHERE key = 'profile'")
    .get();

  if (onboarding && !hasProfile) {
    try {
      const old = JSON.parse(onboarding.value) as { fiscalYear?: number };
      database
        .prepare("INSERT INTO settings (key, value) VALUES ('profile', ?)")
        .run(
          JSON.stringify({
            currentYear: old.fiscalYear ?? new Date().getFullYear(),
            blueDeductionType: 65,
            showDependentBars: true,
            age19to22: false,
            isStudent: false,
            socialInsuranceBasis: "income",
          }),
        );
    } catch {
      // 読めない設定は無視して初期設定画面から始める
    }
  }
}

export function openDatabase(filePath = dbPath) {
  const existed = fs.existsSync(filePath);

  // Packaged macOS builds can crash if native addons are loaded during ElectronMain startup,
  // so the native module is loaded here, after Electron has finished booting.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const BetterSqlite3 = require("better-sqlite3") as typeof Database;
  const database = new BetterSqlite3(filePath);
  database.pragma("foreign_keys = ON");

  const version = database.pragma("user_version", { simple: true }) as number;

  if (existed && version < SCHEMA_VERSION) {
    // 移行の前に元のファイルを残しておく
    const backupPath = filePath.replace(
      /\.sqlite3$/,
      `.before-v${SCHEMA_VERSION}.sqlite3`,
    );
    if (!fs.existsSync(backupPath)) fs.copyFileSync(filePath, backupPath);
  }

  const migrate = database.transaction(() => {
    createTables(database);
    if (existed && version < 2) migrateFromV1(database);
    database.pragma(`user_version = ${SCHEMA_VERSION}`);
  });
  migrate();

  return database;
}

function getDb() {
  if (db) return db;
  if (!dbPath) throw new Error("データベースの保存先が設定されていません。");
  db = openDatabase(dbPath);
  return db;
}

export function closeDatabase() {
  db?.close();
  db = null;
}

// ---------- 取引 ----------

function withEntries(
  database: Database.Database,
  transactions: TransactionRecord[],
) {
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

  return withEntries(database, transactions);
}

export function getYears() {
  return (
    getDb()
      .prepare("SELECT DISTINCT fiscal_year FROM transactions ORDER BY fiscal_year")
      .all() as { fiscal_year: number }[]
  ).map((row) => row.fiscal_year);
}

function insertTransaction(
  database: Database.Database,
  transaction: TransactionRecord,
  entries: JournalEntryRecord[],
) {
  database
    .prepare(
      `
        INSERT OR REPLACE INTO transactions (
          id, date, preset_type, description, input_amount, fiscal_year,
          counterparty, withholding, meta, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      transaction.id,
      transaction.date,
      transaction.preset_type,
      transaction.description,
      transaction.input_amount,
      transaction.fiscal_year,
      transaction.counterparty ?? null,
      transaction.withholding ?? 0,
      transaction.meta ?? null,
      transaction.created_at ?? new Date().toISOString(),
    );

  database
    .prepare("DELETE FROM journal_entries WHERE transaction_id = ?")
    .run(transaction.id);

  const insertEntry = database.prepare(
    `
      INSERT INTO journal_entries (id, transaction_id, side, account_name, amount)
      VALUES (?, ?, ?, ?, ?)
    `,
  );

  for (const entry of entries) {
    insertEntry.run(
      entry.id,
      transaction.id,
      entry.side,
      entry.account_name,
      entry.amount,
    );
  }
}

export function saveTransaction(
  transaction: TransactionRecord,
  entries: JournalEntryRecord[],
) {
  const debit = entries
    .filter((entry) => entry.side === "debit")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const credit = entries
    .filter((entry) => entry.side === "credit")
    .reduce((sum, entry) => sum + entry.amount, 0);
  if (debit <= 0 || debit !== credit) {
    throw new Error("借方と貸方の合計が一致しないため保存できません。");
  }

  const database = getDb();
  database.transaction(() => insertTransaction(database, transaction, entries))();

  return { ...transaction, journal_entries: entries };
}

export function deleteTransaction(id: string) {
  getDb().prepare("DELETE FROM transactions WHERE id = ?").run(id);
  return { id };
}

// ---------- 設定 ----------

export function getSetting(key: string) {
  const row = getDb()
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(key) as { value: string } | undefined;

  return row?.value ?? null;
}

export function setSetting(key: string, value: string) {
  getDb()
    .prepare(
      `
        INSERT INTO settings (key, value)
        VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `,
    )
    .run(key, value);

  return { key, value };
}

// ---------- 固定資産 ----------

export function getAssets() {
  return getDb()
    .prepare("SELECT * FROM fixed_assets ORDER BY acquired_on ASC, name ASC")
    .all() as FixedAssetRecord[];
}

export function saveAsset(asset: FixedAssetRecord) {
  getDb()
    .prepare(
      `
        INSERT OR REPLACE INTO fixed_assets (
          id, name, account, acquired_on, cost, useful_life, method,
          business_ratio, payment_account, memo
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
    )
    .run(
      asset.id,
      asset.name,
      asset.account,
      asset.acquired_on,
      asset.cost,
      asset.useful_life,
      asset.method,
      asset.business_ratio,
      asset.payment_account,
      asset.memo ?? null,
    );

  return asset;
}

export function deleteAsset(id: string) {
  getDb().prepare("DELETE FROM fixed_assets WHERE id = ?").run(id);
  return { id };
}

// ---------- バックアップ ----------

export function exportData(): BackupData {
  const database = getDb();
  const transactions = database
    .prepare("SELECT * FROM transactions ORDER BY date ASC, created_at ASC")
    .all() as TransactionRecord[];

  return {
    app: "kakuteishinkoku-app",
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    transactions: withEntries(database, transactions),
    fixedAssets: getAssets(),
    settings: database.prepare("SELECT key, value FROM settings").all() as {
      key: string;
      value: string;
    }[],
  };
}

export function importData(data: BackupData) {
  if (data?.app !== "kakuteishinkoku-app" || !Array.isArray(data.transactions)) {
    throw new Error("このアプリのバックアップファイルではありません。");
  }
  if (data.schemaVersion > SCHEMA_VERSION) {
    throw new Error("新しいバージョンのアプリで作られたバックアップです。");
  }

  const database = getDb();

  // 読み込みの前に今のデータを残しておく
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  fs.copyFileSync(
    dbPath,
    path.join(path.dirname(dbPath), `kakuteishinkoku.before-import-${stamp}.sqlite3`),
  );

  database.transaction(() => {
    database.exec(
      "DELETE FROM journal_entries; DELETE FROM transactions; DELETE FROM fixed_assets; DELETE FROM settings;",
    );
    for (const transaction of data.transactions) {
      const { journal_entries: entries, ...record } = transaction;
      insertTransaction(database, record, entries);
    }
    for (const asset of data.fixedAssets ?? []) saveAsset(asset);
    for (const setting of data.settings ?? []) setSetting(setting.key, setting.value);
  })();

  return { transactions: data.transactions.length };
}
