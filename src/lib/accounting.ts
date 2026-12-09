export type PresetType =
  | "revenue"
  | "revenue_no_withholding"
  | "transport"
  | "depreciation";
export type EntrySide = "debit" | "credit";

export type Transaction = {
  id: string;
  date: string;
  preset_type: PresetType;
  description: string | null;
  input_amount: number;
  fiscal_year: number;
  created_at?: string;
};

export type JournalEntry = {
  id?: string;
  transaction_id?: string;
  side: EntrySide;
  account_name: string;
  amount: number;
};

export type TransactionWithEntries = Transaction & {
  journal_entries: JournalEntry[];
};

export type OnboardingSettings = {
  fiscalYear: number;
  assetName: string;
  plannedDepreciationAmount: number;
};

export const PRESET_LABELS: Record<PresetType, string> = {
  revenue: "報酬入金（源泉あり）",
  revenue_no_withholding: "報酬入金（源泉なし）",
  transport: "交通費",
  depreciation: "減価償却費",
};

export const PRESET_HELP: Record<PresetType, string> = {
  revenue: "振込額を入力すると源泉徴収税額と請求総額を自動計算します。",
  revenue_no_withholding: "源泉徴収がない場合はこちら。振込額をそのまま売上として記帳します。",
  transport: "電車・バスなどの移動費を現金払いとして記帳します。",
  depreciation: "年に1回、12月末日付で今年分の償却額を入力します。",
};

export const BLUE_RETURN_DEDUCTION = 650_000;
export const BASIC_DEDUCTION = 480_000;
export const SOCIAL_INSURANCE_INCOME_LIMIT = 1_300_000;

export function yen(value: number) {
  return new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY",
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function manYen(value: number) {
  return `${Math.floor(Math.max(value, 0) / 10_000)}万円`;
}

export function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function calculateRevenue(inputAmount: number) {
  const withholdingTax = Math.round((inputAmount / 0.8979) * 0.1021);
  const grossSales = inputAmount + withholdingTax;

  return { withholdingTax, grossSales };
}

export function buildJournalEntries(
  presetType: PresetType,
  inputAmount: number,
  _description: string,
): JournalEntry[] {
  if (presetType === "revenue") {
    const { withholdingTax, grossSales } = calculateRevenue(inputAmount);

    return [
      { side: "debit", account_name: "普通預金", amount: inputAmount },
      { side: "debit", account_name: "仮払税金", amount: withholdingTax },
      { side: "credit", account_name: "売上高", amount: grossSales },
    ];
  }

  if (presetType === "revenue_no_withholding") {
    return [
      { side: "debit", account_name: "普通預金", amount: inputAmount },
      { side: "credit", account_name: "売上高", amount: inputAmount },
    ];
  }

  if (presetType === "transport") {
    return [
      { side: "debit", account_name: "旅費交通費", amount: inputAmount },
      { side: "credit", account_name: "現金", amount: inputAmount },
    ];
  }

  const depreciationEntries: JournalEntry[] = [
    { side: "debit", account_name: "減価償却費", amount: inputAmount },
    {
      side: "credit",
      account_name: "工具器具備品",
      amount: inputAmount,
    },
  ];

  return depreciationEntries;
}

export function calculateSummary(transactions: TransactionWithEntries[]) {
  const revenueTotal = transactions.reduce((sum, transaction) => {
    if (transaction.preset_type === "revenue") {
      return sum + calculateRevenue(transaction.input_amount).grossSales;
    }

    if (transaction.preset_type === "revenue_no_withholding") {
      return sum + transaction.input_amount;
    }

    return sum;
  }, 0);

  const withholdingTaxTotal = transactions.reduce((sum, transaction) => {
    if (transaction.preset_type !== "revenue") return sum;
    return sum + calculateRevenue(transaction.input_amount).withholdingTax;
  }, 0);

  const transportExpense = transactions.reduce((sum, transaction) => {
    if (transaction.preset_type !== "transport") return sum;
    return sum + transaction.input_amount;
  }, 0);

  const depreciationExpense = transactions.reduce((sum, transaction) => {
    if (transaction.preset_type !== "depreciation") return sum;
    return sum + transaction.input_amount;
  }, 0);

  const expenseTotal = transportExpense + depreciationExpense;
  const businessIncomeBeforeDeduction = revenueTotal - expenseTotal;
  const projectedIncome =
    businessIncomeBeforeDeduction - BLUE_RETURN_DEDUCTION;

  const taxDependentLimit = BASIC_DEDUCTION + BLUE_RETURN_DEDUCTION + expenseTotal;
  const socialInsuranceLimit = SOCIAL_INSURANCE_INCOME_LIMIT + expenseTotal;

  return {
    revenueTotal,
    transportExpense,
    depreciationExpense,
    expenseTotal,
    businessIncomeBeforeDeduction,
    projectedIncome,
    withholdingTaxTotal,
    taxDependentLimit,
    taxDependentRemaining: taxDependentLimit - revenueTotal,
    incomeTaxZeroLimit: taxDependentLimit,
    incomeTaxZeroRemaining: taxDependentLimit - revenueTotal,
    socialInsuranceLimit,
    socialInsuranceRemaining: socialInsuranceLimit - revenueTotal,
  };
}

export function journalRows(transaction: TransactionWithEntries) {
  const debits = transaction.journal_entries.filter(
    (entry) => entry.side === "debit",
  );
  const credits = transaction.journal_entries.filter(
    (entry) => entry.side === "credit",
  );
  const rowCount = Math.max(debits.length, credits.length);

  return Array.from({ length: rowCount }, (_, index) => ({
    debit: debits[index],
    credit: credits[index],
    isFirstRow: index === 0,
  }));
}
