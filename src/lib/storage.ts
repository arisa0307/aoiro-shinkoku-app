import {
  buildJournalEntries,
  createId,
  type OnboardingSettings,
  type PresetType,
  type TransactionWithEntries,
} from "@/lib/accounting";

type SaveTransactionInput = {
  date: string;
  presetType: PresetType;
  description: string;
  inputAmount: number;
  fiscalYear: number;
};

const settingsKey = "onboarding-settings";

function getDb() {
  if (typeof window === "undefined" || !window.db) {
    throw new Error(
      "window.db が見つかりません。Electron preload で SQLite IPC API を公開してください。",
    );
  }

  return window.db;
}

export async function loadSettings() {
  const value = await getDb().getSetting(settingsKey);
  if (!value) return null;

  return JSON.parse(value) as OnboardingSettings;
}

export async function saveSettings(settings: OnboardingSettings) {
  await getDb().setSetting(settingsKey, JSON.stringify(settings));
}

export async function loadTransactions(fiscalYear: number) {
  const transactions = (await getDb().getTransactions(
    fiscalYear,
  )) as TransactionWithEntries[];

  return transactions.sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveTransaction(input: SaveTransactionInput) {
  const transactionId = createId();
  const journalEntries = buildJournalEntries(
    input.presetType,
    input.inputAmount,
    input.description,
  ).map((entry) => ({
    ...entry,
    id: createId(),
    transaction_id: transactionId,
  }));

  return getDb().saveTransaction(
    {
      id: transactionId,
      date: input.date,
      preset_type: input.presetType,
      description: input.description,
      input_amount: input.inputAmount,
      fiscal_year: input.fiscalYear,
      created_at: new Date().toISOString(),
    },
    journalEntries,
  ) as Promise<TransactionWithEntries>;
}

export async function deleteTransaction(id: string) {
  await getDb().deleteTransaction(id);
}
