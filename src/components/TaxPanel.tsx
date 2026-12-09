"use client";

import { manYen, yen, type ProfileSettings, type TaxSummary } from "@/lib/accounting";
import { Note } from "./ui";

function LineCard({
  title,
  limitLabel,
  remainingSales,
  description,
}: {
  title: string;
  limitLabel: string;
  remainingSales: number;
  description: string;
}) {
  const exceeded = remainingSales < 0;
  const warning = !exceeded && remainingSales < 100_000;
  const color = exceeded || warning ? "text-red-600" : "text-emerald-700";

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-950">{title}</h3>
        <span className="whitespace-nowrap text-xs text-slate-500">{limitLabel}</span>
      </div>
      <p className={`mt-3 text-2xl font-bold ${color}`}>
        {exceeded ? `${manYen(-remainingSales)}超過` : `あと${manYen(remainingSales)}`}
      </p>
      <p className="text-xs text-slate-500">
        {exceeded ? "超えている売上の額" : "このまま経費が増えなければ、増やせる売上の額"}
      </p>
      <p className="mt-3 text-sm leading-6 text-slate-600">{description}</p>
    </div>
  );
}

export default function TaxPanel({
  year,
  tax,
  profile,
}: {
  year: number;
  tax: TaxSummary;
  profile: ProfileSettings;
}) {
  const { lines } = tax;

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
          基礎控除 {yen(tax.basicDeduction)}
          {tax.studentDeduction > 0 && `、勤労学生控除 ${yen(tax.studentDeduction)}`}
          、ほかは設定タブで入力した控除で計算しています。給与所得は概算です。
          住民税と、医療費控除・ふるさと納税などは含みません。最終的な金額はe-Taxの計算で確認してください。
        </p>
      </section>

      {profile.showDependentBars ? (
        <section>
          <h3 className="text-lg font-bold">扶養・税金のライン</h3>
          <div className="mt-3 grid gap-4 lg:grid-cols-3">
            {profile.age19to22 ? (
              <LineCard
                title="親の所得税の控除が減らないライン"
                limitLabel="合計所得85万円以下"
                remainingSales={lines.specificFull.remainingSales}
                description={`58万円までは扶養控除、85万円までは特定親族特別控除で、親は63万円の控除を受けられます。85万円を超えると段階的に減り、123万円を超えるとゼロになります。今の見込みでは${
                  tax.totalIncome <= lines.dependent.limit
                    ? "扶養控除の対象です"
                    : tax.totalIncome <= lines.specificEnd.limit
                      ? `特定親族特別控除の対象で、親の控除は${yen(lines.specificEnd.parentDeduction)}です`
                      : "親の控除はありません"
                }。`}
              />
            ) : (
              <LineCard
                title="親の扶養控除のライン"
                limitLabel={`合計所得${manYen(lines.dependent.limit)}以下`}
                remainingSales={lines.dependent.remainingSales}
                description="超えると親の扶養控除（所得税・住民税）が受けられなくなります。給与がある場合は給与所得も合算します。"
              />
            )}
            <LineCard
              title="自分の所得税がかからないライン"
              limitLabel={`合計所得${yen(lines.incomeTaxZero.limit)}まで`}
              remainingSales={lines.incomeTaxZero.remainingSales}
              description="基礎控除と、設定した所得控除（勤労学生控除・社会保険料控除など）の範囲内なら所得税はかかりません。"
            />
            <LineCard
              title="社会保険の扶養のライン"
              limitLabel={`年間収入${manYen(lines.socialInsurance.limit)}未満`}
              remainingSales={lines.socialInsurance.remainingSales}
              description={`${
                profile.socialInsuranceBasis === "revenue" ? "売上" : "売上 − 経費"
              }と給与収入の合計（${yen(lines.socialInsurance.base)}）で見ています。青色申告特別控除は差し引きません。判定方法は親の加入している健康保険によって違うため、加入先に確認してください。`}
            />
          </div>
          {year >= 2025 && (
            <div className="mt-4">
              <Note tone="amber">
                {year}年分は令和7年度税制改正後の基準です（扶養控除の所得要件58万円、基礎控除の引上げ
                {profile.age19to22 && "、特定親族特別控除、19歳以上23歳未満の社会保険の扶養150万円未満"}
                ）。年齢は{year}年12月31日時点で判定します。
              </Note>
            </div>
          )}
        </section>
      ) : (
        <Note>
          親などの扶養に入っている場合は、設定タブで「扶養のラインを表示」をオンにすると、あといくら売上を増やせるかを表示します。
        </Note>
      )}
    </div>
  );
}
