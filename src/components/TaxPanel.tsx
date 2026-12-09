"use client";

import { manYen, yen, type ProfileSettings, type TaxSummary } from "@/lib/accounting";
import { salaryDeductionMinimum } from "@/lib/tax";
import type { Wall, WallStatus } from "@/lib/walls";
import { Note } from "./ui";

function amountText(remaining: number | null) {
  if (remaining === null) return { text: "給与を0円にしても超える", danger: true };
  if (remaining < 0) return { text: `${manYen(-remaining)}超過`, danger: true };
  return { text: `あと${manYen(remaining)}`, danger: remaining < 100_000 };
}

const statusStyle: Record<WallStatus, { label: string; className: string }> = {
  over: { label: "超えています", className: "border-red-300 bg-red-50" },
  "will-exceed": { label: "このペースだと超えそう", className: "border-amber-300 bg-amber-50" },
  near: { label: "あと少し", className: "border-amber-200 bg-amber-50" },
  ok: { label: "余裕あり", className: "border-slate-200 bg-white" },
};

function WallCard({ wall }: { wall: Wall }) {
  const sales = amountText(wall.remainingSales);
  const salary = amountText(wall.remainingSalary);
  const style = statusStyle[wall.status];
  return (
    <div className={`rounded-2xl border p-5 ${style.className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">
            {wall.who}
          </span>
          <h4 className="text-base font-semibold text-slate-950">{wall.title}</h4>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">{wall.limitLabel}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              wall.status === "over"
                ? "bg-red-600 text-white"
                : wall.status === "ok"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-500 text-white"
            }`}
          >
            {style.label}
          </span>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-slate-500">業務委託の売上で増やすなら</p>
          <p className={`mt-1 text-xl font-bold ${sales.danger ? "text-red-600" : "text-emerald-700"}`}>
            {sales.text}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">バイト代（給与）で増やすなら</p>
          <p className={`mt-1 text-xl font-bold ${salary.danger ? "text-red-600" : "text-emerald-700"}`}>
            {salary.text}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{wall.description}</p>
      {wall.status !== "ok" && (
        <p className="mt-2 text-sm font-semibold leading-6 text-red-700">超えると：{wall.consequence}</p>
      )}
    </div>
  );
}

export default function TaxPanel({
  year,
  tax,
  profile,
  walls,
  extraSales,
}: {
  year: number;
  tax: TaxSummary;
  profile: ProfileSettings;
  walls: Wall[];
  extraSales: number;
}) {
  const { lines, salary } = tax;
  const socialLimit = lines.socialInsurance.limit;

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-lg font-bold">所得税の見込み</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["事業所得（青色控除後）", tax.businessIncome],
            ["給与所得", tax.salaryIncome],
            ["合計所得金額", tax.totalIncome],
            ["所得控除の合計", tax.deductionTotal],
            ["所得税＋復興特別所得税", tax.tax.total],
            ["源泉徴収済みの税額", tax.prepaid],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-slate-50 p-4">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-2 text-xl font-bold">{yen(Number(value))}</p>
            </div>
          ))}
          <div
            className={`rounded-2xl p-4 sm:col-span-2 ${
              tax.refund > 0 ? "bg-emerald-50" : "bg-amber-50"
            }`}
          >
            <p className="text-sm text-slate-600">
              {tax.refund > 0 ? "戻ってくる見込み（還付）" : "納める見込み"}
            </p>
            <p className="mt-2 text-2xl font-bold">
              {yen(tax.refund > 0 ? tax.refund : tax.payable)}
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          給与収入は
          {salary.source === "slip"
            ? `源泉徴収票の ${yen(salary.annual)} で計算しています。`
            : salary.source === "months"
              ? `入力済みの${salary.enteredMonths}か月分 ${yen(salary.entered)}${
                  salary.estimatedMonths > 0 ? `と、残り${salary.estimatedMonths}か月の見込み` : ""
                }を合わせた ${yen(salary.annual)} で計算しています。`
              : "入力されていません（設定タブで入力できます）。"}
          基礎控除 {yen(tax.basicDeduction)}
          {tax.studentDeduction > 0 && `、勤労学生控除 ${yen(tax.studentDeduction)}`}
          、ほかは設定タブで入力した控除で計算しています。給与所得は概算です。
          住民税と、医療費控除・ふるさと納税などは含みません。最終的な金額はe-Taxの計算で確認してください。
        </p>
      </section>

      <section className="space-y-4">
        <h3 className="text-lg font-bold">収入の壁</h3>
        <p className="text-sm text-slate-600">
          あといくら稼ぐと超えるかを、近い順に並べています。
          {extraSales > 0 &&
            `今のペースだと、12月までに売上があと約${manYen(extraSales)}増える見込みで、それも含めて「超えそう」を判定しています。`}
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {walls.map((wall) => (
            <WallCard key={wall.id} wall={wall} />
          ))}
        </div>
        {!profile.showDependentBars && (
          <Note>
            親などの扶養に入っている場合は、設定タブで「扶養のラインを表示」をオンにすると、親の扶養と社会保険の扶養の壁も表示します。
          </Note>
        )}
          <p className="text-xs leading-5 text-slate-500">
            税金のラインでは、給与に給与所得控除（最低{manYen(salaryDeductionMinimum(year))}）があるため、同じ額を稼いでも業務委託の売上とバイト代で「あといくら」が変わります。
            業務委託の売上は、青色申告特別控除を使い切るまでは所得が増えません。
          </p>

          {profile.showDependentBars && (
          <section className="rounded-2xl border border-slate-200 p-5 text-sm leading-7 text-slate-700">
            <h4 className="text-base font-bold text-slate-950">社会保険の扶養は何で判定されるか</h4>
            <p className="mt-2">
              判定するのは、親が加入している健康保険（協会けんぽ・健康保険組合・共済組合など）です。
              税金とちがって1月〜12月の合計ではなく、扶養に入るときや毎年の確認のときに「これから1年間の収入の見込み」で判定します。
              基準は年間{manYen(socialLimit)}未満で、月額にすると約{yen(Math.floor(socialLimit / 12))}以下が目安です
              {tax.age.is19to22 ? "（19歳以上23歳未満の基準）" : ""}。
            </p>
            <p className="mt-3 font-semibold text-slate-950">給与（バイト代）だけの人</p>
            <p>
              2026年4月からは、労働条件通知書や雇用契約書に書かれた賃金から見込む年間収入で判定できるようになりました。
              契約にない残業代などの臨時の収入は含みません。勤務先が複数ある場合は、それぞれの契約の見込みを合計します。
              親の勤務先には、労働条件通知書などのコピーと「給与収入のみである」旨の申立書を出します。
              シフト制で労働時間が書かれていない、契約期間が1年未満などで計算できない場合は、これまでどおり給与明細や課税（非課税）証明書で判定します。
            </p>
            <p className="mt-3 font-semibold text-slate-950">業務委託など、給与以外の収入もある人</p>
            <p>
              契約書で判定する方法は「ほかの収入が見込まれない」ことが条件なので、使えません。
              給与は給与明細・源泉徴収票・課税（非課税）証明書、業務委託の収入は確定申告書の控え（第一表・第二表）と青色申告決算書などで、
              給与と事業の収入を合わせた見込みで判定されます。
              事業の収入から経費をどこまで引けるかは加入先ごとに決まっていて、売上から「事業のための直接的な必要経費」だけを引く扱いが一般的です。
              自宅と兼用の家賃や通信費は認められない、または一部だけのことがあります。青色申告特別控除は引けません。
              正確な扱いは、親の勤務先か加入先の健康保険に確認してください。
            </p>
          </section>
          )}

          <Note tone="amber">
            {year}年分の基準で計算しています
            {year >= 2026
              ? "（令和8年度税制改正：基礎控除は合計所得489万円以下で104万円、給与所得控除の最低74万円、扶養の所得要件62万円、勤労学生の所得要件89万円）"
              : year === 2025
                ? "（令和7年度税制改正：扶養の所得要件58万円、基礎控除の引上げ、特定親族特別控除の創設）"
                : ""}
            。年齢は{year}年12月31日時点で判定します
            {tax.age.age !== null ? `（${tax.age.age}歳）` : "（生年月日を設定タブで入れると自動で判定します）"}。
            {year >= 2028 && "2028年分以降の基準はまだ決まっていないため、2026・2027年分の基準で仮に計算しています。"}
          </Note>
        </section>
    </div>
  );
}
