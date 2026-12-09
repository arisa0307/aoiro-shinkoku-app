import { categoryOf, OPENING_BALANCE_ACCOUNTS } from "@/lib/accounts";
import {
  assetAccountFor,
  depreciationForYear,
  depreciationSchedule,
  type FixedAsset,
} from "@/lib/depreciation";
import {
  ageAtYearEnd,
  basicDeduction,
  blueDeductionAmount,
  dependentIncomeLimit,
  grossFromNet,
  incomeTax,
  salaryIncome,
  socialInsuranceIncomeLimit,
  specificRelativeDeduction,
  withholdingFromGross,
  WORKING_STUDENT_DEDUCTION,
  workingStudentIncomeLimit,
  type BlueDeductionType,
} from "@/lib/tax";

// ---------- 型 ----------

export type TransactionKind = "income" | "expense" | "journal";
export type EntrySide = "debit" | "credit";

export type JournalEntry = {
  id?: string;
  transaction_id?: string;
  side: EntrySide;
  account_name: string;
  amount: number;
};

export type Transaction = {
  id: string;
  date: string;
  preset_type: TransactionKind | string; // 旧バージョンの値が残っていても読めるよう string も許す
  description: string | null;
  input_amount: number;
  fiscal_year: number;
  counterparty?: string | null;
  withholding?: number | null;
  meta?: string | null;
  created_at?: string;
};

export type TransactionWithEntries = Transaction & {
  journal_entries: JournalEntry[];
  virtual?: boolean; // 固定資産台帳から自動で作った仕訳（保存しない）
};

export type ProfileSettings = {
  currentYear: number;
  blueDeductionType: BlueDeductionType;
  showDependentBars: boolean;
  birthDate: string; // 生年月日（YYYY-MM-DD）。年齢の基準を自動で判定する
  age19to22: boolean; // 生年月日が未入力のときだけ使う（旧設定）
  isStudent: boolean;
  socialInsuranceBasis: "revenue" | "income";
  residentPerCapitaLimit: number; // 住民税の均等割がかからない合計所得の上限（市区町村で45万・41.5万・38万）
};

export type YearSettings = {
  openingBalances: Record<string, number>;
  salary: number; // 給与収入（源泉徴収票の支払金額。確定したら入れる）
  salaryWithholding: number; // 給与の源泉徴収税額
  salaryMonths: (number | null)[]; // 月ごとの給与の支給額（課税される分。null は未入力）
  salaryMonthlyEstimate: number; // まだ入力していない月の見込み額
  commuteMonthly: number; // 通勤手当（月額。税金はかからないが社会保険の扶養では収入に入る）
  socialInsuranceDeduction: number; // 社会保険料控除（国民年金・国保など）
  lifeInsuranceDeduction: number; // 生命保険料控除
  otherDeductions: number; // その他の所得控除
};

export const DEFAULT_PROFILE: ProfileSettings = {
  currentYear: new Date().getFullYear(),
  blueDeductionType: 65,
  showDependentBars: false,
  birthDate: "",
  age19to22: false,
  isStudent: false,
  socialInsuranceBasis: "income",
  residentPerCapitaLimit: 450_000,
};

export const DEFAULT_YEAR_SETTINGS: YearSettings = {
  openingBalances: {},
  salary: 0,
  salaryWithholding: 0,
  salaryMonths: Array(12).fill(null),
  salaryMonthlyEstimate: 0,
  commuteMonthly: 0,
  socialInsuranceDeduction: 0,
  lifeInsuranceDeduction: 0,
  otherDeductions: 0,
};

export const KIND_LABELS: Record<string, string> = {
  income: "売上",
  expense: "経費",
  journal: "振替",
  // 旧バージョンの記録
  revenue: "報酬入金（源泉あり）",
  revenue_no_withholding: "報酬入金（源泉なし）",
  transport: "交通費",
  depreciation: "減価償却費",
};

// ---------- 共通 ----------

export function yen(value: number) {
  return new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY",
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function manYen(value: number) {
  const man = Math.floor(Math.max(value, 0) / 10_000);
  return `${man.toLocaleString("ja-JP")}万円`;
}

export function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function toInt(value: string | number | null | undefined) {
  const number = Number(String(value ?? "").replace(/[,，円\s]/g, ""));
  return Number.isFinite(number) ? Math.floor(number) : 0;
}

// ---------- 入力から仕訳を作る ----------

export type IncomeForm = {
  date: string;
  counterparty: string;
  account: "売上高" | "雑収入";
  amountMode: "net" | "gross"; // 振込額で入力 / 請求額で入力
  amount: number;
  withholdingEnabled: boolean;
  withholdingOverride: number | null; // 源泉税額を手で直した場合
  depositAccount: string;
  description: string;
};

export type ExpenseForm = {
  date: string;
  account: string;
  amount: number;
  paymentAccount: string;
  businessRatio: number;
  description: string;
};

export type JournalForm = {
  date: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  description: string;
};

export function calculateIncome(form: IncomeForm) {
  const amount = Math.max(0, Math.floor(form.amount));

  if (!form.withholdingEnabled) {
    return { gross: amount, withholding: 0, net: amount };
  }

  if (form.amountMode === "gross") {
    const withholding = form.withholdingOverride ?? withholdingFromGross(amount);
    return { gross: amount, withholding, net: amount - withholding };
  }

  if (form.withholdingOverride !== null) {
    return {
      gross: amount + form.withholdingOverride,
      withholding: form.withholdingOverride,
      net: amount,
    };
  }

  const gross = grossFromNet(amount);
  return { gross, withholding: gross - amount, net: amount };
}

function mergeEntries(entries: JournalEntry[]) {
  const merged = new Map<string, JournalEntry>();
  for (const entry of entries) {
    if (entry.amount <= 0) continue;
    const key = `${entry.side}:${entry.account_name}`;
    const existing = merged.get(key);
    if (existing) existing.amount += entry.amount;
    else merged.set(key, { ...entry });
  }
  return Array.from(merged.values());
}

export function buildIncomeEntries(form: IncomeForm): JournalEntry[] {
  const { gross, withholding, net } = calculateIncome(form);

  return mergeEntries([
    { side: "debit", account_name: form.depositAccount, amount: net },
    // 源泉徴収された所得税は事業主貸（確定申告で精算する個人の税金）
    { side: "debit", account_name: "事業主貸", amount: withholding },
    { side: "credit", account_name: form.account, amount: gross },
  ]);
}

export function splitByRatio(amount: number, ratio: number) {
  const business = Math.floor((amount * Math.min(100, Math.max(0, ratio))) / 100);
  return { business, private: amount - business };
}

export function buildExpenseEntries(form: ExpenseForm): JournalEntry[] {
  const amount = Math.max(0, Math.floor(form.amount));
  const { business, private: privatePart } = splitByRatio(
    amount,
    form.businessRatio,
  );

  if (form.paymentAccount === "事業主借") {
    // 個人のお金で払った場合は、事業分だけを記帳する
    return mergeEntries([
      { side: "debit", account_name: form.account, amount: business },
      { side: "credit", account_name: "事業主借", amount: business },
    ]);
  }

  return mergeEntries([
    { side: "debit", account_name: form.account, amount: business },
    { side: "debit", account_name: "事業主貸", amount: privatePart },
    { side: "credit", account_name: form.paymentAccount, amount },
  ]);
}

export function buildJournalFormEntries(form: JournalForm): JournalEntry[] {
  const amount = Math.max(0, Math.floor(form.amount));
  if (form.debitAccount === form.creditAccount) return [];
  return mergeEntries([
    { side: "debit", account_name: form.debitAccount, amount },
    { side: "credit", account_name: form.creditAccount, amount },
  ]);
}

export function isBalanced(entries: JournalEntry[]) {
  const debit = entries
    .filter((entry) => entry.side === "debit")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const credit = entries
    .filter((entry) => entry.side === "credit")
    .reduce((sum, entry) => sum + entry.amount, 0);
  return debit > 0 && debit === credit;
}

// ---------- 固定資産から自動で作る仕訳 ----------

export function assetTransactions(
  assets: FixedAsset[],
  year: number,
): TransactionWithEntries[] {
  const result: TransactionWithEntries[] = [];

  for (const asset of assets) {
    const startYear = Number(asset.acquired_on.slice(0, 4));
    const account = assetAccountFor(asset);

    if (startYear === year && asset.payment_account) {
      result.push({
        id: `asset-purchase-${asset.id}`,
        date: asset.acquired_on,
        preset_type: "journal",
        description: `${asset.name} 購入（固定資産台帳）`,
        input_amount: asset.cost,
        fiscal_year: year,
        virtual: true,
        journal_entries: [
          { side: "debit", account_name: account, amount: asset.cost },
          {
            side: "credit",
            account_name: asset.payment_account,
            amount: asset.cost,
          },
        ],
      });
    }

    const row = depreciationForYear(asset, year);
    if (row && row.depreciation > 0) {
      result.push({
        id: `asset-depreciation-${asset.id}`,
        date: `${year}-12-31`,
        preset_type: "journal",
        description: `${asset.name} 減価償却（固定資産台帳）`,
        input_amount: row.depreciation,
        fiscal_year: year,
        virtual: true,
        journal_entries: mergeEntries([
          { side: "debit", account_name: "減価償却費", amount: row.deductible },
          {
            side: "debit",
            account_name: "事業主貸",
            amount: row.privatePortion,
          },
          { side: "credit", account_name: account, amount: row.depreciation },
        ]),
      });
    }
  }

  return result;
}

// ---------- 決算書 ----------

export type Statements = ReturnType<typeof calculateStatements>;

export function openingFixedAssets(assets: FixedAsset[], year: number) {
  const balances: Record<string, number> = {};
  for (const asset of assets) {
    const startYear = Number(asset.acquired_on.slice(0, 4));
    if (startYear >= year) continue;
    const schedule = depreciationSchedule(asset, year - 1);
    const last = schedule[schedule.length - 1];
    const account = assetAccountFor(asset);
    balances[account] = (balances[account] ?? 0) + (last?.closingBookValue ?? 0);
  }
  return balances;
}

export function calculateStatements({
  transactions,
  assets,
  year,
  openingBalances,
}: {
  transactions: TransactionWithEntries[];
  assets: FixedAsset[];
  year: number;
  openingBalances: Record<string, number>;
}) {
  const all = [...transactions, ...assetTransactions(assets, year)];

  // 期首残高（固定資産は台帳から計算）
  const opening: Record<string, number> = {};
  for (const name of OPENING_BALANCE_ACCOUNTS) {
    const value = openingBalances[name] ?? 0;
    if (value) opening[name] = value;
  }
  for (const [name, value] of Object.entries(openingFixedAssets(assets, year))) {
    opening[name] = (opening[name] ?? 0) + value;
  }

  // 借方 − 貸方 の動き
  const movement: Record<string, number> = {};
  for (const transaction of all) {
    for (const entry of transaction.journal_entries) {
      const sign = entry.side === "debit" ? 1 : -1;
      movement[entry.account_name] =
        (movement[entry.account_name] ?? 0) + sign * entry.amount;
    }
  }

  const accountNames = new Set([...Object.keys(opening), ...Object.keys(movement)]);

  const revenueLines: Record<string, number> = {};
  const expenseLines: Record<string, number> = {};
  const assetOpening: Record<string, number> = {};
  const assetClosing: Record<string, number> = {};
  const liabilityOpening: Record<string, number> = {};
  const liabilityClosing: Record<string, number> = {};

  for (const name of accountNames) {
    const category = categoryOf(name);
    const move = movement[name] ?? 0;
    const open = opening[name] ?? 0;

    if (category === "revenue") revenueLines[name] = -move;
    else if (category === "expense") expenseLines[name] = move;
    else if (category === "asset") {
      assetOpening[name] = open;
      assetClosing[name] = open + move;
    } else if (category === "liability") {
      liabilityOpening[name] = open;
      liabilityClosing[name] = open - move;
    }
  }

  const sum = (record: Record<string, number>) =>
    Object.values(record).reduce((total, value) => total + value, 0);

  const revenueTotal = sum(revenueLines);
  const expenseTotal = sum(expenseLines);
  const incomeBeforeBlue = revenueTotal - expenseTotal;

  const openingAssetsTotal = sum(assetOpening);
  const openingLiabilitiesTotal = sum(liabilityOpening);
  const capital = openingAssetsTotal - openingLiabilitiesTotal; // 元入金

  const closingAssetsTotal = sum(assetClosing);
  const closingLiabilitiesTotal = sum(liabilityClosing);
  const balanced =
    closingAssetsTotal === closingLiabilitiesTotal + capital + incomeBeforeBlue;

  const withholdingTotal = transactions.reduce(
    (total, transaction) => total + (transaction.withholding ?? 0),
    0,
  );

  return {
    revenueLines,
    expenseLines,
    revenueTotal,
    expenseTotal,
    incomeBeforeBlue,
    assetOpening,
    assetClosing,
    liabilityOpening,
    liabilityClosing,
    openingAssetsTotal,
    openingLiabilitiesTotal,
    capital,
    closingAssetsTotal,
    closingLiabilitiesTotal,
    balanced,
    withholdingTotal,
    allTransactions: all,
  };
}

// 前年の期末残高を、翌年の期首残高として引き継ぐ
export function carryForwardBalances(statements: Statements) {
  const result: Record<string, number> = {};
  for (const name of OPENING_BALANCE_ACCOUNTS) {
    const value =
      categoryOf(name) === "asset"
        ? statements.assetClosing[name]
        : statements.liabilityClosing[name];
    if (value) result[name] = value;
  }
  return result;
}

// ---------- 給与の見込み ----------

export type SalaryProjection = {
  source: "slip" | "months" | "none";
  annual: number; // 税金の計算に使う年間の給与収入
  entered: number; // 入力済みの月の合計
  enteredMonths: number;
  estimatedMonths: number;
  commuteAnnual: number; // 通勤手当の年額（社会保険の扶養の判定だけに使う）
};

export function projectSalary(settings: YearSettings): SalaryProjection {
  const months = Array.from({ length: 12 }, (_, i) => settings.salaryMonths?.[i] ?? null);
  const enteredValues = months.filter((value): value is number => value !== null);
  const entered = enteredValues.reduce((sum, value) => sum + value, 0);
  const estimatedMonths = settings.salaryMonthlyEstimate > 0 ? 12 - enteredValues.length : 0;
  const commuteAnnual = (settings.commuteMonthly ?? 0) * 12;

  if (settings.salary > 0) {
    return {
      source: "slip",
      annual: settings.salary,
      entered,
      enteredMonths: enteredValues.length,
      estimatedMonths: 0,
      commuteAnnual,
    };
  }

  const annual = entered + estimatedMonths * (settings.salaryMonthlyEstimate ?? 0);
  return {
    source: annual > 0 ? "months" : "none",
    annual,
    entered,
    enteredMonths: enteredValues.length,
    estimatedMonths,
    commuteAnnual,
  };
}

// 合計所得を limit 以下に保ったまま、あといくら給与を増やせるか
// 給与だけで limit を超えないようにできない（事業所得だけで超えている）ときは null
export function remainingSalaryForIncomeLimit({
  year,
  salary,
  businessIncome,
  limit,
}: {
  year: number;
  salary: number;
  businessIncome: number;
  limit: number;
}) {
  const fits = (extra: number) =>
    Math.max(0, businessIncome + salaryIncome(year, salary + extra)) <= limit;
  if (!fits(-salary)) return null;
  let low = -salary;
  let high = 50_000_000;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return low;
}

// ---------- 年齢による基準 ----------

export type AgeStatus = {
  age: number | null; // 12月31日時点の年齢（生年月日が未入力なら null）
  is19to22: boolean; // 特定扶養・特定親族、社会保険の150万円の対象
  under16: boolean; // 親の扶養控除の対象外（年少扶養親族）
};

export function ageStatus(profile: ProfileSettings, year: number): AgeStatus {
  const age = profile.birthDate ? ageAtYearEnd(profile.birthDate, year) : null;
  if (age === null) return { age: null, is19to22: profile.age19to22, under16: false };
  return { age, is19to22: age >= 19 && age < 23, under16: age < 16 };
}

// ---------- 所得税と扶養 ----------

// 事業所得（青色申告特別控除後）
function businessIncomeAfter(incomeBeforeBlue: number, blue: number) {
  if (incomeBeforeBlue <= 0) return incomeBeforeBlue;
  return incomeBeforeBlue - Math.min(blue, incomeBeforeBlue);
}

// 合計所得を limit 以下に保ったまま、あといくら売上を増やせるか
export function remainingSalesForIncomeLimit({
  incomeBeforeBlue,
  blue,
  otherIncome,
  limit,
}: {
  incomeBeforeBlue: number;
  blue: number;
  otherIncome: number;
  limit: number;
}) {
  const target = limit - otherIncome; // 事業所得の上限
  const maxBeforeBlue = target >= 0 ? target + blue : target;
  return maxBeforeBlue - incomeBeforeBlue;
}

export type TaxSummary = ReturnType<typeof calculateTax>;

export function calculateTax({
  year,
  statements,
  profile,
  yearSettings,
}: {
  year: number;
  statements: Statements;
  profile: ProfileSettings;
  yearSettings: YearSettings;
}) {
  const age = ageStatus(profile, year);
  const blueMax = blueDeductionAmount(profile.blueDeductionType, year);
  const incomeBeforeBlue = statements.incomeBeforeBlue;
  const blueApplied = incomeBeforeBlue > 0 ? Math.min(blueMax, incomeBeforeBlue) : 0;
  const businessIncome = businessIncomeAfter(incomeBeforeBlue, blueMax);
  const salary = projectSalary(yearSettings);
  const salaryInc = salaryIncome(year, salary.annual);
  const totalIncome = Math.max(0, businessIncome + salaryInc);

  const studentLimit = workingStudentIncomeLimit(year);
  const deductionsAt = (income: number) => {
    const student =
      profile.isStudent && income <= studentLimit ? WORKING_STUDENT_DEDUCTION : 0;
    return (
      basicDeduction(year, income) +
      student +
      yearSettings.socialInsuranceDeduction +
      yearSettings.lifeInsuranceDeduction +
      yearSettings.otherDeductions
    );
  };

  const basic = basicDeduction(year, totalIncome);
  const studentDeduction =
    profile.isStudent && totalIncome <= studentLimit ? WORKING_STUDENT_DEDUCTION : 0;
  const deductionTotal = deductionsAt(totalIncome);
  const tax = incomeTax(totalIncome - deductionTotal);
  const prepaid = statements.withholdingTotal + yearSettings.salaryWithholding;
  const difference = tax.total - prepaid;
  // 納める税金は100円未満切捨て、還付は1円単位
  const payable = difference > 0 ? Math.floor(difference / 100) * 100 : 0;
  const refund = difference < 0 ? -difference : 0;

  // 所得税がかからない合計所得の上限（課税所得が1,000円未満）
  let low = 0;
  let high = 30_000_000;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (mid - deductionsAt(mid) < 1_000) low = mid;
    else high = mid - 1;
  }
  const incomeTaxZeroLimit = low;

  const remaining = (limit: number) =>
    remainingSalesForIncomeLimit({
      incomeBeforeBlue,
      blue: blueMax,
      otherIncome: salaryInc,
      limit,
    });
  const remainingSalary = (limit: number) =>
    remainingSalaryForIncomeLimit({ year, salary: salary.annual, businessIncome, limit });

  const dependentLimit = dependentIncomeLimit(year);
  const specificFullLimit = 850_000; // 特定親族特別控除が63万円のままの上限
  const specificEndLimit = 1_230_000;

  const socialLimit = socialInsuranceIncomeLimit(year, age.is19to22);
  const socialBase =
    profile.socialInsuranceBasis === "revenue"
      ? statements.revenueTotal + salary.annual + salary.commuteAnnual
      : statements.revenueTotal -
        statements.expenseTotal +
        salary.annual +
        salary.commuteAnnual;

  return {
    age,
    blueMax,
    blueApplied,
    businessIncome,
    salary,
    salaryIncome: salaryInc,
    totalIncome,
    basicDeduction: basic,
    studentDeduction,
    deductionTotal,
    tax,
    prepaid,
    payable,
    refund,
    lines: {
      dependent: {
        limit: dependentLimit,
        remainingSales: remaining(dependentLimit),
        remainingSalary: remainingSalary(dependentLimit),
      },
      specificFull: {
        limit: specificFullLimit,
        remainingSales: remaining(specificFullLimit),
        remainingSalary: remainingSalary(specificFullLimit),
      },
      specificEnd: {
        limit: specificEndLimit,
        remainingSales: remaining(specificEndLimit),
        remainingSalary: remainingSalary(specificEndLimit),
        parentDeduction: specificRelativeDeduction(year, totalIncome),
      },
      incomeTaxZero: {
        limit: incomeTaxZeroLimit,
        remainingSales: remaining(incomeTaxZeroLimit),
        remainingSalary: remainingSalary(incomeTaxZeroLimit),
      },
      // 住民税（翌年度の分）。所得割は全国共通で45万円、均等割は市区町村で違う。
      // 18歳未満（未成年者）は合計所得135万円以下なら住民税がかからない
      residentIncomeSplit: {
        limit: (age.age !== null && age.age < 18) ? 1_350_000 : 450_000,
        remainingSales: remaining((age.age !== null && age.age < 18) ? 1_350_000 : 450_000),
        remainingSalary: remainingSalary((age.age !== null && age.age < 18) ? 1_350_000 : 450_000),
      },
      residentPerCapita: {
        limit: (age.age !== null && age.age < 18) ? 1_350_000 : profile.residentPerCapitaLimit ?? 450_000,
        remainingSales: remaining(
          (age.age !== null && age.age < 18) ? 1_350_000 : profile.residentPerCapitaLimit ?? 450_000,
        ),
        remainingSalary: remainingSalary(
          (age.age !== null && age.age < 18) ? 1_350_000 : profile.residentPerCapitaLimit ?? 450_000,
        ),
      },
      workingStudent: {
        limit: studentLimit,
        remainingSales: remaining(studentLimit),
        remainingSalary: remainingSalary(studentLimit),
      },
      socialInsurance: {
        limit: socialLimit,
        base: socialBase,
        // 「未満」なので上限ちょうどは含まない。社会保険では売上もバイト代も1円は1円
        remainingSales: socialLimit - 1 - socialBase,
        remainingSalary: socialLimit - 1 - socialBase as number | null,
      },
    },
  };
}
