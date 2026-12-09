import { test } from "node:test";
import assert from "node:assert/strict";
import {
  basicDeduction,
  grossFromNet,
  incomeTax,
  salaryIncome,
  socialInsuranceIncomeLimit,
  specificRelativeDeduction,
  withholdingFromGross,
} from "../src/lib/tax";
import { depreciationSchedule, type FixedAsset } from "../src/lib/depreciation";
import {
  buildExpenseEntries,
  buildIncomeEntries,
  calculateIncome,
  calculateStatements,
  calculateTax,
  DEFAULT_PROFILE,
  DEFAULT_YEAR_SETTINGS,
  isBalanced,
  remainingSalesForIncomeLimit,
  type TransactionWithEntries,
} from "../src/lib/accounting";

test("源泉徴収税額（10.21%、100万円超は20.42%）", () => {
  assert.equal(withholdingFromGross(100_000), 10_210);
  assert.equal(withholdingFromGross(1_000_000), 102_100);
  assert.equal(withholdingFromGross(1_500_000), 204_200);
  assert.equal(withholdingFromGross(33_333), 3_403);
});

test("振込額から請求額を逆算", () => {
  assert.equal(grossFromNet(89_790), 100_000);
  assert.equal(grossFromNet(897_900), 1_000_000);
  assert.equal(grossFromNet(1_295_800), 1_500_000);
  for (const gross of [1, 999, 33_333, 54_321, 987_654, 1_234_567]) {
    const net = gross - withholdingFromGross(gross);
    const back = grossFromNet(net);
    assert.equal(back - withholdingFromGross(back), net, `gross=${gross}`);
  }
});

test("基礎控除（令和7年・令和8年改正）", () => {
  assert.equal(basicDeduction(2024, 1_000_000), 480_000);
  assert.equal(basicDeduction(2025, 1_320_000), 950_000);
  assert.equal(basicDeduction(2025, 1_320_001), 880_000);
  assert.equal(basicDeduction(2025, 5_000_000), 630_000);
  assert.equal(basicDeduction(2026, 1_000_000), 1_040_000);
  assert.equal(basicDeduction(2026, 4_890_000), 1_040_000);
  assert.equal(basicDeduction(2026, 5_000_000), 670_000);
  assert.equal(basicDeduction(2027, 7_000_000), 620_000);
});

test("給与所得（令和7年：123万円→58万円、令和8年：136万円→62万円、178万円→104万円）", () => {
  assert.equal(salaryIncome(2025, 1_230_000), 580_000);
  assert.equal(salaryIncome(2025, 1_500_000), 850_000);
  assert.equal(salaryIncome(2025, 600_000), 0);
  assert.equal(salaryIncome(2024, 1_030_000), 480_000);
  assert.equal(salaryIncome(2026, 1_360_000), 620_000);
  assert.equal(salaryIncome(2026, 1_780_000), 1_040_000);
  assert.equal(salaryIncome(2026, 2_200_000), 1_460_000);
  assert.equal(salaryIncome(2026, 3_000_000), 2_020_000);
  assert.equal(salaryIncome(2028, 1_000_000), 310_000);
});

test("特定親族特別控除・社保の扶養", () => {
  assert.equal(specificRelativeDeduction(2025, 580_000), 0);
  assert.equal(specificRelativeDeduction(2025, 600_000), 630_000);
  assert.equal(specificRelativeDeduction(2026, 600_000), 0);
  assert.equal(specificRelativeDeduction(2026, 620_001), 630_000);
  assert.equal(specificRelativeDeduction(2026, 850_000), 630_000);
  assert.equal(specificRelativeDeduction(2026, 900_000), 610_000);
  assert.equal(specificRelativeDeduction(2026, 1_230_000), 30_000);
  assert.equal(specificRelativeDeduction(2026, 1_230_001), 0);
  assert.equal(socialInsuranceIncomeLimit(2026, true), 1_500_000);
  assert.equal(socialInsuranceIncomeLimit(2026, false), 1_300_000);
});

test("所得税（復興特別所得税込み）", () => {
  assert.deepEqual(incomeTax(1_000_000), {
    taxable: 1_000_000,
    base: 50_000,
    reconstruction: 1_050,
    total: 51_050,
  });
  assert.equal(incomeTax(999).total, 0);
  assert.equal(incomeTax(3_000_000).base, 202_500);
});

const pc: FixedAsset = {
  id: "pc",
  name: "パソコン",
  account: "工具器具備品",
  acquired_on: "2025-04-10",
  cost: 240_000,
  useful_life: 4,
  method: "straight_line",
  business_ratio: 100,
  payment_account: "事業主借",
};

test("定額法（4年、4月から使用）は残存1円まで", () => {
  const rows = depreciationSchedule(pc, 2030);
  assert.deepEqual(
    rows.map((row) => row.depreciation),
    [45_000, 60_000, 60_000, 60_000, 14_999, 0],
  );
  assert.equal(rows[4].closingBookValue, 1);
  assert.equal(rows[0].months, 9);
});

test("一括償却資産と少額特例、事業割合", () => {
  const lump = depreciationSchedule(
    { ...pc, cost: 150_000, method: "lump_sum" },
    2028,
  );
  assert.deepEqual(lump.map((row) => row.depreciation), [50_000, 50_000, 50_000, 0]);

  const small = depreciationSchedule(
    { ...pc, cost: 250_000, method: "small_full", business_ratio: 70 },
    2025,
  );
  assert.equal(small[0].depreciation, 250_000);
  assert.equal(small[0].deductible, 175_000);
  assert.equal(small[0].privatePortion, 75_000);
});

test("売上と経費の仕訳は貸借が一致する", () => {
  const income = buildIncomeEntries({
    date: "2026-01-31",
    counterparty: "A社",
    account: "売上高",
    amountMode: "net",
    amount: 89_790,
    withholdingEnabled: true,
    withholdingOverride: null,
    depositAccount: "普通預金",
    description: "",
  });
  assert.ok(isBalanced(income));
  assert.deepEqual(
    income.map((entry) => [entry.side, entry.account_name, entry.amount]),
    [
      ["debit", "普通預金", 89_790],
      ["debit", "事業主貸", 10_210],
      ["credit", "売上高", 100_000],
    ],
  );

  const toPersonal = buildIncomeEntries({
    date: "2026-01-31",
    counterparty: "A社",
    account: "売上高",
    amountMode: "gross",
    amount: 100_000,
    withholdingEnabled: true,
    withholdingOverride: null,
    depositAccount: "事業主貸",
    description: "",
  });
  assert.deepEqual(
    toPersonal.map((entry) => [entry.side, entry.account_name, entry.amount]),
    [
      ["debit", "事業主貸", 100_000],
      ["credit", "売上高", 100_000],
    ],
  );

  const phone = buildExpenseEntries({
    date: "2026-02-01",
    account: "通信費",
    amount: 9_999,
    paymentAccount: "普通預金",
    businessRatio: 30,
    description: "",
  });
  assert.ok(isBalanced(phone));
  assert.deepEqual(
    phone.map((entry) => [entry.side, entry.account_name, entry.amount]),
    [
      ["debit", "通信費", 2_999],
      ["debit", "事業主貸", 7_000],
      ["credit", "普通預金", 9_999],
    ],
  );

  const personal = buildExpenseEntries({
    date: "2026-02-01",
    account: "通信費",
    amount: 9_999,
    paymentAccount: "事業主借",
    businessRatio: 30,
    description: "",
  });
  assert.deepEqual(
    personal.map((entry) => [entry.side, entry.account_name, entry.amount]),
    [
      ["debit", "通信費", 2_999],
      ["credit", "事業主借", 2_999],
    ],
  );
});

test("源泉税額を手で直した場合", () => {
  assert.deepEqual(
    calculateIncome({
      date: "",
      counterparty: "",
      account: "売上高",
      amountMode: "net",
      amount: 90_000,
      withholdingEnabled: true,
      withholdingOverride: 9_000,
      depositAccount: "普通預金",
      description: "",
    }),
    { gross: 99_000, withholding: 9_000, net: 90_000 },
  );
});

function tx(
  id: string,
  date: string,
  kind: string,
  entries: TransactionWithEntries["journal_entries"],
  withholding = 0,
): TransactionWithEntries {
  return {
    id,
    date,
    preset_type: kind,
    description: null,
    input_amount: 0,
    fiscal_year: Number(date.slice(0, 4)),
    withholding,
    journal_entries: entries,
  };
}

test("貸借対照表が一致し、税額と扶養ラインが出る", () => {
  const transactions = [
    tx(
      "1",
      "2026-03-31",
      "income",
      buildIncomeEntries({
        date: "2026-03-31",
        counterparty: "A社",
        account: "売上高",
        amountMode: "gross",
        amount: 1_000_000,
        withholdingEnabled: true,
        withholdingOverride: null,
        depositAccount: "普通預金",
        description: "",
      }),
      102_100,
    ),
    tx(
      "2",
      "2026-04-01",
      "expense",
      buildExpenseEntries({
        date: "2026-04-01",
        account: "旅費交通費",
        amount: 40_000,
        paymentAccount: "事業主借",
        businessRatio: 100,
        description: "",
      }),
    ),
    tx(
      "3",
      "2026-05-01",
      "expense",
      buildExpenseEntries({
        date: "2026-05-01",
        account: "通信費",
        amount: 50_000,
        paymentAccount: "普通預金",
        businessRatio: 50,
        description: "",
      }),
    ),
  ];

  const statements = calculateStatements({
    transactions,
    assets: [pc],
    year: 2026,
    openingBalances: { 普通預金: 30_000 },
  });

  assert.equal(statements.revenueTotal, 1_000_000);
  // 交通費40,000 + 通信費25,000 + 減価償却60,000
  assert.equal(statements.expenseTotal, 125_000);
  assert.equal(statements.incomeBeforeBlue, 875_000);
  // 元入金 = 期首の普通預金30,000 + パソコンの期首簿価195,000
  assert.equal(statements.capital, 225_000);
  assert.equal(statements.assetClosing["工具器具備品"], 135_000);
  assert.equal(statements.withholdingTotal, 102_100);
  assert.ok(statements.balanced);

  const tax = calculateTax({
    year: 2026,
    statements,
    profile: { ...DEFAULT_PROFILE, age19to22: true, isStudent: true },
    yearSettings: DEFAULT_YEAR_SETTINGS,
  });
  assert.equal(tax.businessIncome, 225_000);
  assert.equal(tax.totalIncome, 225_000);
  assert.equal(tax.tax.total, 0);
  assert.equal(tax.refund, 102_100);
  // 合計所得62万円まで：事業所得あと395,000円 → 売上もあと395,000円
  assert.equal(tax.lines.dependent.remainingSales, 395_000);
  assert.equal(tax.lines.incomeTaxZero.limit, 1_040_999);
  // 社保（所得で判定）：150万円未満 → 1,499,999 − 875,000
  assert.equal(tax.lines.socialInsurance.remainingSales, 624_999);
});

test("青色控除を使い切っていないときの残り売上", () => {
  assert.equal(
    remainingSalesForIncomeLimit({
      incomeBeforeBlue: 300_000,
      blue: 650_000,
      otherIncome: 0,
      limit: 580_000,
    }),
    930_000,
  );
  assert.equal(
    remainingSalesForIncomeLimit({
      incomeBeforeBlue: 300_000,
      blue: 650_000,
      otherIncome: 700_000,
      limit: 580_000,
    }),
    -300_000 + -120_000,
  );
});

test("青色申告特別控除の区分（令和9年分から再編）", async () => {
  const { blueDeductionAmount } = await import("../src/lib/tax");
  assert.equal(blueDeductionAmount(65, 2026), 650_000);
  assert.equal(blueDeductionAmount(55, 2026), 550_000);
  assert.equal(blueDeductionAmount(75, 2026), 650_000);
  assert.equal(blueDeductionAmount(55, 2027), 100_000);
  assert.equal(blueDeductionAmount(65, 2027), 650_000);
  assert.equal(blueDeductionAmount(75, 2027), 750_000);
});

test("総勘定元帳の残高は貸借対照表の期末残高と一致する", async () => {
  const { buildLedger, monthlyRevenue } = await import("../src/components/LedgerPanel");
  const transactions = [
    tx(
      "a",
      "2026-01-31",
      "income",
      buildIncomeEntries({
        date: "2026-01-31",
        counterparty: "A社",
        account: "売上高",
        amountMode: "net",
        amount: 89_790,
        withholdingEnabled: true,
        withholdingOverride: null,
        depositAccount: "普通預金",
        description: "",
      }),
      10_210,
    ),
    tx(
      "b",
      "2026-02-28",
      "income",
      buildIncomeEntries({
        date: "2026-02-28",
        counterparty: "A社",
        account: "売上高",
        amountMode: "net",
        amount: 179_580,
        withholdingEnabled: true,
        withholdingOverride: null,
        depositAccount: "普通預金",
        description: "",
      }),
      20_420,
    ),
  ];
  const statements = calculateStatements({
    transactions,
    assets: [pc],
    year: 2026,
    openingBalances: { 普通預金: 5_000 },
  });
  const bank = buildLedger("普通預金", statements.allTransactions, 5_000);
  assert.equal(bank.at(-1)!.balance, statements.assetClosing["普通預金"]);
  assert.equal(bank[0].counterAccount, "売上高");
  const sales = buildLedger("売上高", statements.allTransactions, 0);
  assert.equal(sales[0].counterAccount, "諸口");
  const tools = buildLedger("工具器具備品", statements.allTransactions, 195_000);
  assert.equal(tools.at(-1)!.balance, statements.assetClosing["工具器具備品"]);
  const months = monthlyRevenue(statements.allTransactions);
  assert.equal(months[0].sales, 100_000);
  assert.equal(months[1].sales, 200_000);
});

test("給与の見込みと、バイト代で増やせる額", async () => {
  const { projectSalary, remainingSalaryForIncomeLimit } = await import("../src/lib/accounting");
  const months = Array(12).fill(null);
  months[0] = 50_000;
  months[1] = 60_000;
  const projection = projectSalary({
    ...DEFAULT_YEAR_SETTINGS,
    salaryMonths: months,
    salaryMonthlyEstimate: 55_000,
    commuteMonthly: 5_000,
  });
  assert.equal(projection.annual, 110_000 + 55_000 * 10);
  assert.equal(projection.commuteAnnual, 60_000);
  assert.equal(projection.source, "months");
  // 源泉徴収票を入れたらそちらを優先
  assert.equal(
    projectSalary({ ...DEFAULT_YEAR_SETTINGS, salary: 700_000, salaryMonths: months }).annual,
    700_000,
  );
  // 2026年：事業所得0、給与0 → 合計所得62万円まで：給与は136万円まで
  assert.equal(
    remainingSalaryForIncomeLimit({ year: 2026, salary: 0, businessIncome: 0, limit: 620_000 }),
    1_360_000,
  );
  // 事業所得30万円、給与50万円 → 給与所得は32万円まで → 給与106万円 → あと56万円
  assert.equal(
    remainingSalaryForIncomeLimit({ year: 2026, salary: 500_000, businessIncome: 300_000, limit: 620_000 }),
    560_000,
  );
  // 事業所得だけで超えていれば null
  assert.equal(
    remainingSalaryForIncomeLimit({ year: 2026, salary: 0, businessIncome: 700_000, limit: 620_000 }),
    null,
  );
});

test("申告前チェックと支払者ごとの源泉徴収", async () => {
  const { preFilingChecks, withholdingByPayer } = await import("../src/lib/checks");
  const transactions = [
    tx("1", "2026-01-31", "income", [
      { side: "debit", account_name: "普通預金", amount: 89_790 },
      { side: "debit", account_name: "事業主貸", amount: 10_210 },
      { side: "credit", account_name: "売上高", amount: 100_000 },
    ], 10_210),
    tx("2", "2026-02-01", "expense", [
      { side: "debit", account_name: "旅費交通費", amount: 200_000 },
      { side: "credit", account_name: "普通預金", amount: 200_000 },
    ]),
  ];
  transactions[0].counterparty = "A社";
  const statements = calculateStatements({ transactions, assets: [], year: 2026, openingBalances: {} });
  const tax = calculateTax({ year: 2026, statements, profile: DEFAULT_PROFILE, yearSettings: DEFAULT_YEAR_SETTINGS });
  const ids = preFilingChecks({
    year: 2026,
    today: new Date(2027, 1, 20),
    transactions,
    assets: [],
    statements,
    tax,
    profile: DEFAULT_PROFILE,
    yearSettings: DEFAULT_YEAR_SETTINGS,
  }).map((item) => item.id);
  assert.ok(ids.includes("negative-普通預金"));
  assert.ok(ids.includes("bank-opening"));
  assert.ok(!ids.includes("no-transactions"));
  assert.deepEqual(withholdingByPayer(transactions), [
    { name: "A社", gross: 100_000, withholding: 10_210 },
  ]);
});

test("12月31日時点の年齢と、年齢による基準", async () => {
  const { ageAtYearEnd } = await import("../src/lib/tax");
  const { ageStatus } = await import("../src/lib/accounting");
  // 令和8年分の19歳以上23歳未満は、平成16年1月2日〜平成20年1月1日生まれ
  assert.equal(ageAtYearEnd("2004-01-02", 2026), 22);
  assert.equal(ageAtYearEnd("2004-01-01", 2026), 23);
  assert.equal(ageAtYearEnd("2008-01-01", 2026), 19);
  assert.equal(ageAtYearEnd("2008-01-02", 2026), 18);
  assert.equal(ageStatus({ ...DEFAULT_PROFILE, birthDate: "2004-01-02" }, 2026).is19to22, true);
  assert.equal(ageStatus({ ...DEFAULT_PROFILE, birthDate: "2001-06-01" }, 2026).is19to22, false);
  // 生年月日が未入力なら旧設定を使う
  assert.equal(ageStatus({ ...DEFAULT_PROFILE, age19to22: true }, 2026).is19to22, true);
  // 年齢が23歳以上なら社会保険の上限は130万円
  const statements = calculateStatements({ transactions: [], assets: [], year: 2026, openingBalances: {} });
  const tax = calculateTax({
    year: 2026,
    statements,
    profile: { ...DEFAULT_PROFILE, birthDate: "2001-06-01", age19to22: true },
    yearSettings: DEFAULT_YEAR_SETTINGS,
  });
  assert.equal(tax.lines.socialInsurance.limit, 1_300_000);
});

test("勤労学生控除の所得要件（令和8年分は89万円以下、年齢の制限なし）", () => {
  const statements = calculateStatements({ transactions: [], assets: [], year: 2026, openingBalances: {} });
  const student = { ...DEFAULT_PROFILE, isStudent: true, birthDate: "2001-06-01" };
  const at = (salary: number) =>
    calculateTax({ year: 2026, statements, profile: student, yearSettings: { ...DEFAULT_YEAR_SETTINGS, salary } });
  assert.equal(at(1_630_000).studentDeduction, 270_000); // 給与所得89万円
  assert.equal(at(1_640_000).studentDeduction, 0);
});

test("収入の壁と警告", async () => {
  const { buildWalls, projectedExtraSales } = await import("../src/lib/walls");
  const transactions = [
    tx("1", "2026-01-31", "income", [
      { side: "debit", account_name: "普通預金", amount: 600_000 },
      { side: "credit", account_name: "売上高", amount: 600_000 },
    ]),
  ];
  const statements = calculateStatements({ transactions, assets: [], year: 2026, openingBalances: {} });
  const profile = { ...DEFAULT_PROFILE, showDependentBars: true, isStudent: true, birthDate: "2005-04-01" };
  const yearSettings = { ...DEFAULT_YEAR_SETTINGS, salary: 600_000 };
  const tax = calculateTax({ year: 2026, statements, profile, yearSettings });
  // 事業所得0（青色控除65万円の範囲内）、給与所得0 → 合計所得0
  assert.equal(tax.totalIncome, 0);
  const walls = buildWalls({ year: 2026, tax, profile, statements, today: new Date(2027, 1, 1) });
  const byId = Object.fromEntries(walls.map((wall) => [wall.id, wall]));
  // 住民税：合計所得45万円まで。売上なら青色控除の残り5万円＋45万円
  assert.equal(byId["resident-per-capita"].remainingSales, 500_000);
  assert.equal(byId["resident-per-capita"].title, "住民税がかからない");
  // 社会保険：売上60万＋給与60万＝120万 → 150万円未満まで あと299,999円
  assert.equal(byId["social-insurance"].remainingSales, 299_999);
  assert.equal(byId["social-insurance"].status, "ok");
  assert.ok(byId["specific-end"]);
  // 近い順
  assert.equal(walls[0].id, "social-insurance");
  // 6月時点でこのペースなら：売上60万円 ÷ 6か月 × 残り6か月 = 60万円増える → 社会保険は超えそう
  assert.equal(projectedExtraSales(statements, 2026, new Date(2026, 5, 15)), 600_000);
  const midYear = buildWalls({ year: 2026, tax, profile, statements, today: new Date(2026, 5, 15) });
  assert.equal(midYear.find((wall) => wall.id === "social-insurance")!.status, "will-exceed");
});
