// 固定資産台帳と減価償却費の計算

export type DepreciationMethod =
  | "straight_line" // 定額法
  | "small_full" // 少額減価償却資産の特例（青色申告・30万円未満、取得年に全額）
  | "lump_sum"; // 一括償却資産（20万円未満、3年で均等）

export type FixedAsset = {
  id: string;
  name: string;
  account: string; // 工具器具備品など
  acquired_on: string; // 事業に使い始めた日 YYYY-MM-DD
  cost: number; // 取得価額
  useful_life: number; // 耐用年数（定額法のみ使う）
  method: DepreciationMethod;
  business_ratio: number; // 事業専用割合（%）
  payment_account: string; // 購入時の支払元（取得した年の仕訳に使う）
  memo?: string | null;
};

export const METHOD_LABELS: Record<DepreciationMethod, string> = {
  straight_line: "定額法",
  small_full: "少額減価償却資産の特例（取得年に全額）",
  lump_sum: "一括償却資産（3年で均等）",
};

// 平成19年4月1日以後に取得した資産の定額法の償却率
export const STRAIGHT_LINE_RATES: Record<number, number> = {
  2: 0.5,
  3: 0.334,
  4: 0.25,
  5: 0.2,
  6: 0.167,
  7: 0.143,
  8: 0.125,
  9: 0.112,
  10: 0.1,
  11: 0.091,
  12: 0.084,
  13: 0.077,
  14: 0.072,
  15: 0.067,
  16: 0.063,
  17: 0.059,
  18: 0.056,
  19: 0.053,
  20: 0.05,
};

export type DepreciationYear = {
  year: number;
  months: number; // 本年中の償却期間
  openingBookValue: number; // 期首の未償却残高
  depreciation: number; // 本年分の償却費（事業割合をかける前）
  deductible: number; // 必要経費に算入する額
  privatePortion: number; // 家事分（事業主貸）
  closingBookValue: number; // 期末の未償却残高
};

function parseStart(asset: FixedAsset) {
  const [year, month] = asset.acquired_on.split("-").map(Number);
  return { year, month };
}

export function assetAccountFor(asset: FixedAsset) {
  return asset.method === "lump_sum" ? "一括償却資産" : asset.account;
}

// 取得年から指定年までの償却スケジュール
export function depreciationSchedule(
  asset: FixedAsset,
  untilYear: number,
): DepreciationYear[] {
  const start = parseStart(asset);
  const rows: DepreciationYear[] = [];
  let bookValue = Math.max(0, Math.floor(asset.cost));
  const ratio = Math.min(100, Math.max(0, asset.business_ratio)) / 100;

  for (let year = start.year; year <= untilYear; year++) {
    const months = year === start.year ? 12 - start.month + 1 : 12;
    let depreciation = 0;

    if (asset.method === "small_full") {
      depreciation = year === start.year ? bookValue : 0;
    } else if (asset.method === "lump_sum") {
      const index = year - start.year;
      if (index < 2) depreciation = Math.floor(asset.cost / 3);
      else if (index === 2) depreciation = bookValue;
    } else {
      const rate = STRAIGHT_LINE_RATES[asset.useful_life] ?? 1 / asset.useful_life;
      const full = Math.ceil((asset.cost * rate * months) / 12);
      // 未償却残高が1円になるまで償却する
      depreciation = Math.min(full, Math.max(0, bookValue - 1));
    }

    depreciation = Math.min(depreciation, bookValue);
    const deductible = Math.floor(depreciation * ratio);

    rows.push({
      year,
      months,
      openingBookValue: bookValue,
      depreciation,
      deductible,
      privatePortion: depreciation - deductible,
      closingBookValue: bookValue - depreciation,
    });

    bookValue -= depreciation;
  }

  return rows;
}

export function depreciationForYear(asset: FixedAsset, year: number) {
  const start = parseStart(asset);
  if (year < start.year) return null;
  const schedule = depreciationSchedule(asset, year);
  return schedule[schedule.length - 1] ?? null;
}

export function rateLabel(asset: FixedAsset) {
  if (asset.method === "straight_line") {
    const rate = STRAIGHT_LINE_RATES[asset.useful_life];
    return rate ? rate.toFixed(3) : "-";
  }
  if (asset.method === "lump_sum") return "1/3";
  return "-";
}

// 取得価額から選べる償却方法の目安
export function suggestedMethod(cost: number): DepreciationMethod {
  if (cost < 300_000) return "small_full";
  return "straight_line";
}
