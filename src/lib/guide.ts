// 申告ガイドの日付計算

function shiftToWeekday(date: Date) {
  const result = new Date(date);
  while (result.getDay() === 0 || result.getDay() === 6) {
    result.setDate(result.getDate() + 1);
  }
  return result;
}

function format(date: Date) {
  const week = ["日", "月", "火", "水", "木", "金", "土"][date.getDay()];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日（${week}）`;
}

// その年分の確定申告の期間（2月16日〜3月15日。土日なら翌平日）
// 祝日の振替までは見ていないので、正確な日付は国税庁の確定申告特集で確認する
export function filingPeriod(year: number) {
  const start = shiftToWeekday(new Date(year + 1, 1, 16));
  const end = shiftToWeekday(new Date(year + 1, 2, 15));
  return { start: format(start), end: format(end), endDate: end };
}

export const LINKS = {
  tokushu: "https://www.nta.go.jp/taxes/shiraberu/shinkoku/tokushu/",
  sakusei: "https://www.keisan.nta.go.jp/",
  smartphone: "https://www.nta.go.jp/taxes/shiraberu/shinkoku/tokushu/smartphone-mynaportal-etax/",
} as const;
