// 所得税・扶養の判定に使う数字。年分ごとに変わるものは関数で年を受け取る。
// 根拠：令和7年度税制改正（基礎控除の見直し、給与所得控除の最低保障額65万円、
// 扶養親族の所得要件58万円、特定親族特別控除の創設）、
// 令和8年度税制改正（基礎控除の本則62万円と令和8・9年分の上乗せで最大104万円、
// 給与所得控除の最低保障額69万円と令和8・9年分の特例で74万円、扶養親族の所得要件62万円、
// 勤労学生の所得要件89万円）、
// 19歳以上23歳未満の被扶養者の年間収入要件150万円（令和7年10月1日以降の認定）。

// 青色申告特別控除の選び方
// 75：複式簿記＋e-Tax＋優良な電子帳簿またはデジタルシームレス保存（令和9年分以後）
// 65：複式簿記＋e-Tax（令和8年分までは優良な電子帳簿でも可）
// 55：複式簿記＋書面提出（令和8年分まで。令和9年分以後は10万円）
// 10：簡易な帳簿
export type BlueDeductionType = 75 | 65 | 55 | 10;

export function blueDeductionAmount(type: BlueDeductionType, year: number) {
  if (year >= 2027) {
    if (type === 55) return 100_000;
    return type * 10_000;
  }
  if (type === 75) return 650_000;
  return type * 10_000;
}

// 基礎控除（所得税）
// 令和10年分（2028年）以降の上乗せはまだ決まっていないため、令和8・9年分の表を使う
export function basicDeduction(year: number, totalIncome: number) {
  const tail = (income: number) => {
    if (income <= 24_000_000) return 480_000;
    if (income <= 24_500_000) return 320_000;
    if (income <= 25_000_000) return 160_000;
    return 0;
  };

  if (year <= 2024) return tail(totalIncome);

  if (year === 2025) {
    if (totalIncome <= 1_320_000) return 950_000;
    if (totalIncome <= 3_360_000) return 880_000;
    if (totalIncome <= 4_890_000) return 680_000;
    if (totalIncome <= 6_550_000) return 630_000;
    if (totalIncome <= 23_500_000) return 580_000;
    return tail(totalIncome);
  }

  if (totalIncome <= 4_890_000) return 1_040_000;
  if (totalIncome <= 6_550_000) return 670_000;
  if (totalIncome <= 23_500_000) return 620_000;
  return tail(totalIncome);
}

// 基準がまだ決まっていない年分か
export function isProvisionalYear(year: number) {
  return year >= 2028;
}

// 給与所得控除の最低保障額
export function salaryDeductionMinimum(year: number) {
  if (year <= 2024) return 550_000;
  if (year === 2025) return 650_000;
  if (year <= 2027) return 740_000; // 本則69万円＋令和8・9年分の特例5万円
  return 690_000;
}

// 給与所得控除後の金額（概算。660万円未満の実際の計算は所得税法別表第五の表で行う）
export function salaryIncome(year: number, salary: number) {
  if (salary <= 0) return 0;

  let formula: number;
  if (year <= 2024 && salary <= 1_800_000) formula = salary * 0.4 - 100_000;
  else if (salary <= 3_600_000) formula = salary * 0.3 + 80_000;
  else if (salary <= 6_600_000) formula = salary * 0.2 + 440_000;
  else if (salary <= 8_500_000) formula = salary * 0.1 + 1_100_000;
  else formula = 1_950_000;

  const deduction = Math.min(1_950_000, Math.max(salaryDeductionMinimum(year), formula));
  return Math.max(0, Math.floor(salary - deduction));
}

// 勤労学生控除（所得税）
export const WORKING_STUDENT_DEDUCTION = 270_000;
export function workingStudentIncomeLimit(year: number) {
  if (year >= 2026) return 890_000;
  if (year === 2025) return 850_000;
  return 750_000;
}

// 親の扶養控除の対象になる合計所得の上限
export function dependentIncomeLimit(year: number) {
  if (year >= 2026) return 620_000;
  if (year === 2025) return 580_000;
  return 480_000;
}

// 特定親族特別控除（19歳以上23歳未満、合計所得が扶養の上限超123万円以下）
// 親が受けられる控除額（所得税）
export function specificRelativeDeduction(year: number, totalIncome: number) {
  const table: [number, number][] = [
    [850_000, 630_000],
    [900_000, 610_000],
    [950_000, 510_000],
    [1_000_000, 410_000],
    [1_050_000, 310_000],
    [1_100_000, 210_000],
    [1_150_000, 110_000],
    [1_200_000, 60_000],
    [1_230_000, 30_000],
  ];
  if (year < 2025 || totalIncome <= dependentIncomeLimit(year)) return 0;
  for (const [limit, amount] of table) {
    if (totalIncome <= limit) return amount;
  }
  return 0;
}

// 社会保険の被扶養者になれる年間収入の上限（未満）
export function socialInsuranceIncomeLimit(year: number, age19to22: boolean) {
  if (age19to22 && year >= 2025) return 1_500_000;
  return 1_300_000;
}

// 所得税（復興特別所得税を含む）
export function incomeTax(taxableIncome: number) {
  const taxable = Math.floor(Math.max(0, taxableIncome) / 1_000) * 1_000;
  const brackets: [number, number, number][] = [
    [1_949_000, 0.05, 0],
    [3_299_000, 0.1, 97_500],
    [6_949_000, 0.2, 427_500],
    [8_999_000, 0.23, 636_000],
    [17_999_000, 0.33, 1_536_000],
    [39_999_000, 0.4, 2_796_000],
    [Infinity, 0.45, 4_796_000],
  ];
  const [, rate, subtract] = brackets.find(([limit]) => taxable <= limit)!;
  const base = Math.max(0, Math.floor(taxable * rate - subtract));
  const reconstruction = Math.floor(base * 0.021);

  return { taxable, base, reconstruction, total: base + reconstruction };
}

// 源泉徴収税額（報酬・料金）。100万円以下は10.21%、超える部分は20.42%。1円未満切捨て
export function withholdingFromGross(gross: number) {
  const amount = Math.max(0, Math.floor(gross));
  if (amount <= 1_000_000) return Math.floor((amount * 1021) / 10_000);
  return Math.floor(((amount - 1_000_000) * 2042) / 10_000) + 102_100;
}

// 振込額（源泉徴収後）から請求額を逆算する
export function grossFromNet(net: number) {
  const amount = Math.max(0, Math.floor(net));
  if (amount === 0) return 0;

  const estimate =
    amount <= 897_900
      ? amount / 0.8979
      : (amount - 897_900) / 0.7958 + 1_000_000;

  // 同じ振込額になる請求額が2つある場合（例：99,999円と100,000円）は、
  // 請求書らしい切りのいい金額（末尾の0が多い方）を選ぶ
  const trailingZeros = (value: number) => {
    let count = 0;
    while (value > 0 && value % 10 === 0 && count < 9) {
      value /= 10;
      count++;
    }
    return count;
  };

  let best = Math.round(estimate);
  let bestDiff = Infinity;
  for (let gross = Math.floor(estimate) - 3; gross <= Math.ceil(estimate) + 3; gross++) {
    const diff = Math.abs(gross - withholdingFromGross(gross) - amount);
    if (
      diff < bestDiff ||
      (diff === bestDiff && trailingZeros(gross) > trailingZeros(best))
    ) {
      best = gross;
      bestDiff = diff;
    }
  }

  return best;
}

// その年の12月31日時点の年齢
// 年齢は誕生日の前日に1つ増えるため、翌年1月1日時点のふつうの数え方と同じになる
export function ageAtYearEnd(birthDate: string, year: number) {
  const [birthYear, birthMonth, birthDay] = birthDate.split("-").map(Number);
  if (!birthYear || !birthMonth || !birthDay) return null;
  const bornOnNewYearsDay = birthMonth === 1 && birthDay === 1;
  return year + 1 - birthYear - (bornOnNewYearsDay ? 0 : 1);
}
