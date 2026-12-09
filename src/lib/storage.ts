import {
  createId,
  DEFAULT_PROFILE,
  DEFAULT_YEAR_SETTINGS,
  type JournalEntry,
  type ProfileSettings,
  type TransactionKind,
  type TransactionWithEntries,
  type YearSettings,
} from "@/lib/accounting";
import type { FixedAsset } from "@/lib/depreciation";

function getDb() {
  if (typeof window === "undefined" || !window.db) {
    throw new Error(
      "保存先に接続できません。ブラウザではなくアプリ（Electron）から開いてください。",
    );
  }

  return window.db;
}

export function isDesktopApp() {
  return typeof window !== "undefined" && Boolean(window.db);
}

async function readJson<T>(key: string): Promise<T | null> {
  const value = await getDb().getSetting(key);
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export async function loadProfile() {
  const stored = await readJson<Partial<ProfileSettings>>("profile");
  return stored ? { ...DEFAULT_PROFILE, ...stored } : null;
}

export async function saveProfile(profile: ProfileSettings) {
  await getDb().setSetting("profile", JSON.stringify(profile));
}

export async function loadYearSettings(year: number): Promise<YearSettings> {
  const stored = await readJson<Partial<YearSettings>>(`year:${year}`);
  return {
    ...DEFAULT_YEAR_SETTINGS,
    ...stored,
    openingBalances: { ...stored?.openingBalances },
    salaryMonths: Array.from({ length: 12 }, (_, i) => stored?.salaryMonths?.[i] ?? null),
  };
}

export async function saveYearSettings(year: number, settings: YearSettings) {
  await getDb().setSetting(`year:${year}`, JSON.stringify(settings));
}

// 取引先ごとに、前回の源泉徴収の有無と入金先を覚えておく
export type CounterpartyMemory = Record<
  string,
  { withholding: boolean; depositAccount: string }
>;

export async function loadCounterparties() {
  return (await readJson<CounterpartyMemory>("counterparties")) ?? {};
}

export async function saveCounterparties(memory: CounterpartyMemory) {
  await getDb().setSetting("counterparties", JSON.stringify(memory));
}

export async function loadTransactions(fiscalYear: number) {
  const transactions = (await getDb().getTransactions(
    fiscalYear,
  )) as TransactionWithEntries[];

  return transactions.sort((a, b) => b.date.localeCompare(a.date));
}

export async function loadYears() {
  return getDb().getYears();
}

export async function saveTransaction(input: {
  date: string;
  kind: TransactionKind;
  description: string;
  inputAmount: number;
  counterparty?: string;
  withholding?: number;
  meta?: Record<string, unknown>;
  entries: JournalEntry[];
}) {
  const transactionId = createId();
  const journalEntries = input.entries.map((entry) => ({
    ...entry,
    id: createId(),
    transaction_id: transactionId,
  }));

  return getDb().saveTransaction(
    {
      id: transactionId,
      date: input.date,
      preset_type: input.kind,
      description: input.description || null,
      input_amount: input.inputAmount,
      fiscal_year: Number(input.date.slice(0, 4)),
      counterparty: input.counterparty || null,
      withholding: input.withholding ?? 0,
      meta: input.meta ? JSON.stringify(input.meta) : null,
      created_at: new Date().toISOString(),
    },
    journalEntries,
  ) as Promise<TransactionWithEntries>;
}

export async function deleteTransaction(id: string) {
  await getDb().deleteTransaction(id);
}

export async function loadAssets() {
  return (await getDb().getAssets()) as FixedAsset[];
}

export async function saveAsset(asset: FixedAsset) {
  await getDb().saveAsset(asset);
}

export async function deleteAsset(id: string) {
  await getDb().deleteAsset(id);
}

export async function exportBackup() {
  return getDb().exportBackup();
}

export async function importBackup() {
  return getDb().importBackup();
}

export async function saveTextFile(name: string, content: string) {
  if (window.files) return window.files.saveText(name, content);

  // ブラウザで開いているときはダウンロードにする
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  return name;
}

export async function printToPdf(name: string) {
  if (window.files) return window.files.printToPdf(name);
  window.print();
  return null;
}

// 申告ガイドのチェック状況（年分ごと）
export async function loadGuideProgress(year: number) {
  return (await readJson<string[]>(`guide:${year}`)) ?? [];
}

export async function saveGuideProgress(year: number, done: string[]) {
  await getDb().setSetting(`guide:${year}`, JSON.stringify(done));
}

export function openExternal(url: string) {
  // Electron側で外部のブラウザに渡す（main.ts の setWindowOpenHandler）
  window.open(url, "_blank", "noopener");
}
