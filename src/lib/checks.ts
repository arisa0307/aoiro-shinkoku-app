import type {
  ProfileSettings,
  Statements,
  TaxSummary,
  TransactionWithEntries,
  YearSettings,
} from "@/lib/accounting";
import type { FixedAsset } from "@/lib/depreciation";

export type CheckLevel = "error" | "warning" | "info";

export type CheckItem = {
  id: string;
  level: CheckLevel;
  title: string;
  detail: string;
  tab?: "entry" | "ledger" | "assets" | "statements" | "tax" | "settings" | "filing";
};

// 申告の前に見直すべき点を洗い出す
export function preFilingChecks({
  year,
  today = new Date(),
  transactions,
  assets,
  statements,
  tax,
  profile,
  yearSettings,
}: {
  year: number;
  today?: Date;
  transactions: TransactionWithEntries[];
  assets: FixedAsset[];
  statements: Statements;
  tax: TaxSummary;
  profile: ProfileSettings;
  yearSettings: YearSettings;
}): CheckItem[] {
  const items: CheckItem[] = [];
  const afterYearEnd = today.getFullYear() > year;

  if (transactions.length === 0) {
    items.push({
      id: "no-transactions",
      level: "error",
      title: "取引が1件も入力されていません",
      detail: "入金があった分を「売上」で入力してください。",
      tab: "entry",
    });
  }

  if (!statements.balanced) {
    items.push({
      id: "unbalanced",
      level: "error",
      title: "貸借対照表の左右が一致していません",
      detail: "期首残高の入れ間違いが考えられます。設定タブの期首残高を見直してください。",
      tab: "settings",
    });
  }

  const negatives = Object.entries(statements.assetClosing).filter(([, value]) => value < 0);
  for (const [name, value] of negatives) {
    items.push({
      id: `negative-${name}`,
      level: "error",
      title: `${name}の期末残高がマイナスです（${value.toLocaleString("ja-JP")}円）`,
      detail:
        name === "普通預金" || name === "現金"
          ? `1月1日時点の${name}の残高を設定タブの期首残高に入れていないか、私用のお金で払った経費の支払元を「${name}」にしている可能性があります。私用のお金で払ったなら支払元は「個人のお金」です。`
          : "入力の間違いがないか、仕訳帳と総勘定元帳で確認してください。",
      tab: name === "普通預金" || name === "現金" ? "settings" : "ledger",
    });
  }

  const usesBank = statements.allTransactions.some((transaction) =>
    transaction.journal_entries.some((entry) => entry.account_name === "普通預金"),
  );
  if (usesBank && !yearSettings.openingBalances["普通預金"]) {
    items.push({
      id: "bank-opening",
      level: "warning",
      title: "普通預金の期首残高（1月1日の残高）が空欄です",
      detail:
        "入金先を「事業用の口座」にしている場合、1月1日時点の口座の残高を入れてください。本当に0円なら、このままで大丈夫です。",
      tab: "settings",
    });
  }

  const legacy = transactions.some((transaction) =>
    (transaction.meta ?? "").includes("legacyDepreciation"),
  );
  if (legacy && assets.length > 0) {
    items.push({
      id: "legacy-depreciation",
      level: "error",
      title: "減価償却費が二重になっている可能性があります",
      detail:
        "旧バージョンで手入力した減価償却費と、固定資産台帳からの減価償却費の両方があります。仕訳帳から旧い方を削除してください。",
      tab: "entry",
    });
  }

  const missingCounterparty = transactions.filter(
    (transaction) =>
      transaction.preset_type === "income" &&
      (transaction.withholding ?? 0) > 0 &&
      !transaction.counterparty,
  );
  if (missingCounterparty.length > 0) {
    items.push({
      id: "withholding-counterparty",
      level: "warning",
      title: `源泉徴収された売上のうち${missingCounterparty.length}件に取引先名がありません`,
      detail:
        "申告書の「所得の内訳」には、支払った会社ごとに金額と源泉徴収税額を書きます。どの会社からの入金か分かるようにしておいてください。",
      tab: "entry",
    });
  }

  if (afterYearEnd && tax.salary.source === "months") {
    items.push({
      id: "salary-slip",
      level: "warning",
      title: "給与は見込みのままです",
      detail:
        "年が明けたら、バイト先からもらう源泉徴収票の「支払金額」と「源泉徴収税額」を設定タブに入れてください。申告書にはこの数字を書きます。",
      tab: "settings",
    });
  }

  if (tax.salary.annual > 0 && yearSettings.salaryWithholding === 0) {
    items.push({
      id: "salary-withholding",
      level: "info",
      title: "給与の源泉徴収税額が0円になっています",
      detail:
        "源泉徴収票の「源泉徴収税額」が0円なら、このままで大丈夫です。数字が書いてあれば入れてください。戻ってくる税金が増えます。",
      tab: "settings",
    });
  }

  if (profile.isStudent && tax.studentDeduction === 0) {
    items.push({
      id: "student-limit",
      level: "info",
      title: "合計所得が勤労学生控除の上限を超えたため、この年は使えません",
      detail: `勤労学生控除は、合計所得が${year >= 2026 ? "89" : year === 2025 ? "85" : "75"}万円以下の年だけ使えます。`,
      tab: "tax",
    });
  }

  if (profile.blueDeductionType === 55) {
    items.push({
      id: "paper",
      level: "info",
      title: "紙で提出する設定になっています",
      detail:
        year >= 2027
          ? "2027年分からは、紙で提出すると青色申告特別控除が10万円になります。e-Taxなら65万円です。"
          : "e-Taxで提出すれば、青色申告特別控除が55万円から65万円に増えます。",
      tab: "settings",
    });
  }

  if (profile.showDependentBars) {
    const { lines } = tax;
    const dependentLine = tax.age.is19to22 ? lines.specificEnd : lines.dependent;
    if (tax.totalIncome > dependentLine.limit) {
      items.push({
        id: "over-dependent",
        level: "warning",
        title: "親の扶養（税金）のラインを超えています",
        detail:
          "親が年末調整や確定申告で扶養控除などを受けていると、親の税金が増えます。親に合計所得の額を伝えてください。",
        tab: "tax",
      });
    }
    if (lines.socialInsurance.remainingSales < 0) {
      items.push({
        id: "over-social",
        level: "warning",
        title: "社会保険の扶養のラインを超える見込みです",
        detail:
          "親の勤務先や健康保険に確認が必要です。扶養から外れると、自分で国民健康保険などに入ることになります。",
        tab: "tax",
      });
    }
  }

  return items;
}

// 申告書の「所得の内訳」に書く、支払者ごとの収入金額と源泉徴収税額
export function withholdingByPayer(transactions: TransactionWithEntries[]) {
  const map = new Map<string, { gross: number; withholding: number }>();
  for (const transaction of transactions) {
    const withholding = transaction.withholding ?? 0;
    if (withholding <= 0) continue;
    const gross = transaction.journal_entries
      .filter(
        (entry) =>
          entry.side === "credit" &&
          (entry.account_name === "売上高" || entry.account_name === "雑収入"),
      )
      .reduce((sum, entry) => sum + entry.amount, 0);
    const name = transaction.counterparty || "（取引先名なし）";
    const current = map.get(name) ?? { gross: 0, withholding: 0 };
    map.set(name, {
      gross: current.gross + gross,
      withholding: current.withholding + withholding,
    });
  }
  return Array.from(map.entries()).map(([name, value]) => ({ name, ...value }));
}
