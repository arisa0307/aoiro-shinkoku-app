"use client";

import { manYen, yen, type ProfileSettings, type TaxSummary } from "@/lib/accounting";
import { salaryDeductionMinimum } from "@/lib/tax";
import { Note } from "./ui";

function amountText(remaining: number | null) {
  if (remaining === null) return { text: "給与を0円にしても超える", danger: true };
  if (remaining < 0) return { text: `${manYen(-remaining)}超過`, danger: true };
  return { text: `あと${manYen(remaining)}`, danger: remaining < 100_000 };
}

function LineCard({
  title,
  limitLabel,
  remainingSales,
  remainingSalary,
  description,
}: {
  title: string;
  limitLabel: string;
  remainingSales: number;
  remainingSalary: number | null;
  description: string;
}) {
  const sales = amountText(remainingSales);
  const salary = amountText(remainingSalary);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-950">{title}</h3>
        <span className="whitespace-nowrap text-xs text-slate-500">{limitLabel}</span>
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

      {profile.showDependentBars ? (
        <section className="space-y-4">
          <h3 className="text-lg font-bold">扶養・税金のライン</h3>
          <div className="grid gap-4 lg:grid-cols-3">
            {tax.age.under16 ? (
              <LineCard
                title="親の扶養控除"
                limitLabel="16歳未満"
                remainingSales={lines.dependent.remainingSales}
                remainingSalary={lines.dependent.remainingSalary}
                description="16歳未満は親の所得税の扶養控除の対象外です（住民税の判定には関わります）。表示は合計所得の上限までの目安です。"
              />
            ) : tax.age.is19to22 ? (
              <LineCard
                title="親の所得税の控除が減らないライン"
                limitLabel="合計所得85万円以下"
                remainingSales={lines.specificFull.remainingSales}
                remainingSalary={lines.specificFull.remainingSalary}
                description={`${manYen(lines.dependent.limit)}までは扶養控除、85万円までは特定親族特別控除で、親は63万円の控除を受けられます。85万円を超えると段階的に減り、123万円を超えるとゼロになります。今の見込みでは${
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
                remainingSalary={lines.dependent.remainingSalary}
                description="超えると親の扶養控除（所得税・住民税）が受けられなくなります。"
              />
            )}
            <LineCard
              title="自分の所得税がかからないライン"
              limitLabel={`合計所得${yen(lines.incomeTaxZero.limit)}まで`}
              remainingSales={lines.incomeTaxZero.remainingSales}
              remainingSalary={lines.incomeTaxZero.remainingSalary}
              description="基礎控除と、設定した所得控除（勤労学生控除・社会保険料控除など）の範囲内なら所得税はかかりません。"
            />
            <LineCard
              title="社会保険の扶養のライン"
              limitLabel={`年間収入${manYen(socialLimit)}未満`}
              remainingSales={lines.socialInsurance.remainingSales}
              remainingSalary={lines.socialInsurance.remainingSalary}
              description={`${
                profile.socialInsuranceBasis === "revenue" ? "売上" : "売上 − 経費"
              }・給与・通勤手当の合計（${yen(lines.socialInsurance.base)}）で見ています。判定のしかたは下の説明を読んでください。`}
            />
          </div>
          <p className="text-xs leading-5 text-slate-500">
            税金のラインでは、給与に給与所得控除（最低{manYen(salaryDeductionMinimum(year))}）があるため、同じ額を稼いでも業務委託の売上とバイト代で「あといくら」が変わります。
            業務委託の売上は、青色申告特別控除を使い切るまでは所得が増えません。
          </p>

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
      ) : (
        <Note>
          親などの扶養に入っている場合は、設定タブで「扶養のラインを表示」をオンにすると、あといくら稼げるかを表示します。
        </Note>
      )}
    </div>
  );
}
