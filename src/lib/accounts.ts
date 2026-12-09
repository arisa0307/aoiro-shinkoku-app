// 勘定科目マスタ
// 並び順と分類は青色申告決算書（一般用）の損益計算書・貸借対照表に合わせている。

export type AccountCategory =
  | "asset"
  | "liability"
  | "equity"
  | "revenue"
  | "expense";

export type Account = {
  name: string;
  category: AccountCategory;
  // 入力画面で説明として出す一言
  hint?: string;
  // 決算書の既定の欄にない科目（空欄に手書きする科目）
  extraLine?: boolean;
};

export const ACCOUNTS: Account[] = [
  // 資産
  { name: "現金", category: "asset" },
  { name: "普通預金", category: "asset", hint: "事業用の口座" },
  { name: "売掛金", category: "asset", hint: "請求済みでまだ入金されていない売上" },
  { name: "前払金", category: "asset" },
  { name: "工具器具備品", category: "asset", hint: "パソコン・カメラなど" },
  { name: "車両運搬具", category: "asset" },
  { name: "ソフトウエア", category: "asset" },
  { name: "一括償却資産", category: "asset" },
  {
    name: "事業主貸",
    category: "asset",
    hint: "事業のお金を私用に使った・個人の口座に入った・源泉徴収された税金",
  },
  // 負債
  { name: "未払金", category: "liability", hint: "クレジットカード払いで未引落しの分" },
  { name: "買掛金", category: "liability" },
  { name: "預り金", category: "liability" },
  {
    name: "事業主借",
    category: "liability",
    hint: "個人のお金（財布・個人の口座）で事業の支払いをした",
  },
  // 資本
  { name: "元入金", category: "equity" },
  // 収益
  { name: "売上高", category: "revenue" },
  { name: "雑収入", category: "revenue" },
  // 経費（決算書の並び順）
  { name: "租税公課", category: "expense", hint: "印紙代、事業税など（所得税・住民税は不可）" },
  { name: "荷造運賃", category: "expense" },
  { name: "水道光熱費", category: "expense" },
  { name: "旅費交通費", category: "expense", hint: "電車・バス・タクシー・出張の宿泊" },
  { name: "通信費", category: "expense", hint: "スマホ・インターネット・郵送" },
  { name: "広告宣伝費", category: "expense" },
  { name: "接待交際費", category: "expense" },
  { name: "損害保険料", category: "expense" },
  { name: "修繕費", category: "expense" },
  { name: "消耗品費", category: "expense", hint: "10万円未満の備品・文具など" },
  { name: "減価償却費", category: "expense" },
  { name: "福利厚生費", category: "expense" },
  { name: "給料賃金", category: "expense" },
  { name: "外注工賃", category: "expense" },
  { name: "利子割引料", category: "expense" },
  { name: "地代家賃", category: "expense", hint: "自宅兼事務所なら事業割合を設定" },
  { name: "貸倒金", category: "expense" },
  { name: "新聞図書費", category: "expense", extraLine: true, hint: "書籍・有料記事" },
  { name: "支払手数料", category: "expense", extraLine: true, hint: "振込手数料・サービス手数料" },
  { name: "研修費", category: "expense", extraLine: true, hint: "セミナー・講座" },
  { name: "会議費", category: "expense", extraLine: true },
  { name: "雑費", category: "expense", hint: "どれにも当てはまらないもの" },
];

const accountMap = new Map(ACCOUNTS.map((account) => [account.name, account]));

export function getAccount(name: string): Account | undefined {
  return accountMap.get(name);
}

export function categoryOf(name: string): AccountCategory {
  return accountMap.get(name)?.category ?? "expense";
}

export const EXPENSE_ACCOUNTS = ACCOUNTS.filter(
  (account) => account.category === "expense" && account.name !== "減価償却費",
);

export const REVENUE_ACCOUNTS = ACCOUNTS.filter(
  (account) => account.category === "revenue",
);

// 売上の入金先
export const DEPOSIT_ACCOUNTS = [
  { name: "普通預金", label: "事業用の口座" },
  { name: "事業主貸", label: "個人の口座・財布" },
  { name: "現金", label: "現金（事業用）" },
  { name: "売掛金", label: "まだ入金されていない" },
] as const;

// 経費の支払元
export const PAYMENT_ACCOUNTS = [
  { name: "事業主借", label: "個人のお金（財布・個人の口座）" },
  { name: "普通預金", label: "事業用の口座" },
  { name: "現金", label: "現金（事業用）" },
  { name: "未払金", label: "クレジットカード（未引落し）" },
] as const;

// 期首残高を入力する科目
export const OPENING_BALANCE_ACCOUNTS = [
  "現金",
  "普通預金",
  "売掛金",
  "前払金",
  "未払金",
  "買掛金",
  "預り金",
] as const;

// 固定資産として登録できる科目
export const FIXED_ASSET_ACCOUNTS = [
  "工具器具備品",
  "車両運搬具",
  "ソフトウエア",
] as const;
