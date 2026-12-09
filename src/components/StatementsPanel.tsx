"use client";

import { ACCOUNTS } from "@/lib/accounts";
import { yen, type Statements, type TaxSummary } from "@/lib/accounting";
import {
  depreciationForYear,
  METHOD_LABELS,
  rateLabel,
  type FixedAsset,
} from "@/lib/depreciation";
import { printToPdf } from "@/lib/storage";
import { Note, PrimaryButton } from "./ui";

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-4 border-b border-slate-100 py-2 ${
        strong ? "font-bold" : ""
      }`}
    >
      <span>{label}</span>
      <span className={value < 0 ? "text-red-600" : ""}>{yen(value)}</span>
    </div>
  );
}

function orderedLines(record: Record<string, number>) {
  const order = ACCOUNTS.map((account) => account.name);
  return Object.entries(record)
    .filter(([, value]) => value !== 0)
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
}

export default function StatementsPanel({
  year,
  statements,
  tax,
  assets,
  setStatus,
}: {
  year: number;
  statements: Statements;
  tax: TaxSummary;
  assets: FixedAsset[];
  setStatus: (message: string) => void;
}) {
  const assetRows = assets
    .map((asset) => ({ asset, row: depreciationForYear(asset, year) }))
    .filter(({ row }) => row !== null);

  const negativeAssets = orderedLines(statements.assetClosing).filter(([, value]) => value < 0);

  async function handlePdf() {
    const saved = await printToPdf(`青色申告-転記メモ-${year}.pdf`);
    if (saved) setStatus(`PDFを保存しました：${saved}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <p className="text-sm text-slate-600">
          青色申告決算書（一般用）の各欄に転記する数字です。e-Taxの確定申告書等作成コーナーで入力するときの控えに使ってください。
        </p>
        <PrimaryButton tone="slate" onClick={handlePdf}>
          転記メモをPDFで保存
        </PrimaryButton>
      </div>

      {!statements.balanced && (
        <Note tone="red">
          貸借対照表の左右が一致していません。期首残高（設定タブ）を見直してください。
        </Note>
      )}
      {negativeAssets.length > 0 && (
        <Note tone="amber">
          期末残高がマイナスの科目があります（{negativeAssets.map(([name]) => name).join("、")}）。
          期首残高の入れ忘れや、支払元の選び間違いがないか確認してください。
        </Note>
      )}

      <div className="grid gap-6 lg:grid-cols-2 print:block">
        <section className="rounded-3xl border border-slate-200 p-5 print:mb-6 print:break-inside-avoid">
          <h3 className="text-lg font-bold">損益計算書（決算書1ページ目）</h3>
          <div className="mt-3 text-sm">
            <Row label="売上（収入）金額（雑収入を含む）" value={statements.revenueTotal} strong />
            <p className="mt-4 text-xs font-semibold text-slate-500">経費</p>
            {orderedLines(statements.expenseLines).map(([name, value]) => (
              <Row key={name} label={name} value={value} />
            ))}
            <Row label="経費 計" value={statements.expenseTotal} strong />
            <Row label="差引金額" value={statements.incomeBeforeBlue} />
            <Row label="青色申告特別控除前の所得金額" value={statements.incomeBeforeBlue} strong />
            <Row label={`青色申告特別控除額（上限${tax.blueMax / 10_000}万円）`} value={tax.blueApplied} />
            <Row label="所得金額" value={tax.businessIncome} strong />
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 p-5 print:mb-6 print:break-inside-avoid">
          <h3 className="text-lg font-bold">確定申告書への転記</h3>
          <div className="mt-3 text-sm">
            <Row label="収入金額等 事業（営業等）" value={statements.revenueTotal} />
            <Row label="所得金額等 事業（営業等）" value={tax.businessIncome} />
            <Row label="源泉徴収税額（事業の報酬分）" value={statements.withholdingTotal} strong />
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            源泉徴収税額は、取引先から届く支払調書や明細の金額と一致しているか確認してください。
            給与がある場合は、源泉徴収票の数字を別に入力します。
          </p>
        </section>
      </div>

      <section className="rounded-3xl border border-slate-200 p-5 print:mb-6 print:break-inside-avoid">
        <h3 className="text-lg font-bold">貸借対照表（決算書4ページ目）</h3>
        <div className="mt-3 grid gap-6 text-sm md:grid-cols-2">
          <div>
            <div className="flex justify-between border-b border-slate-300 py-2 text-xs text-slate-500">
              <span>資産の部</span>
              <span>1月1日（期首） / 12月31日（期末）</span>
            </div>
            {orderedLines({ ...statements.assetOpening, ...statements.assetClosing }).map(
              ([name]) => (
                <div key={name} className="flex justify-between gap-4 border-b border-slate-100 py-2">
                  <span>{name}</span>
                  <span>
                    {name === "事業主貸" ? "" : `${yen(statements.assetOpening[name] ?? 0)} / `}
                    {yen(statements.assetClosing[name] ?? 0)}
                  </span>
                </div>
              ),
            )}
            <div className="flex justify-between py-2 font-bold">
              <span>合計</span>
              <span>
                {yen(statements.openingAssetsTotal)} / {yen(statements.closingAssetsTotal)}
              </span>
            </div>
          </div>
          <div>
            <div className="flex justify-between border-b border-slate-300 py-2 text-xs text-slate-500">
              <span>負債・資本の部</span>
              <span>1月1日（期首） / 12月31日（期末）</span>
            </div>
            {orderedLines({ ...statements.liabilityOpening, ...statements.liabilityClosing }).map(
              ([name]) => (
                <div key={name} className="flex justify-between gap-4 border-b border-slate-100 py-2">
                  <span>{name}</span>
                  <span>
                    {name === "事業主借" ? "" : `${yen(statements.liabilityOpening[name] ?? 0)} / `}
                    {yen(statements.liabilityClosing[name] ?? 0)}
                  </span>
                </div>
              ),
            )}
            <div className="flex justify-between gap-4 border-b border-slate-100 py-2">
              <span>元入金</span>
              <span>
                {yen(statements.capital)} / {yen(statements.capital)}
              </span>
            </div>
            <div className="flex justify-between gap-4 border-b border-slate-100 py-2">
              <span>青色申告特別控除前の所得金額</span>
              <span>{yen(statements.incomeBeforeBlue)}</span>
            </div>
            <div className="flex justify-between py-2 font-bold">
              <span>合計</span>
              <span>
                {yen(statements.openingAssetsTotal)} /{" "}
                {yen(
                  statements.closingLiabilitiesTotal +
                    statements.capital +
                    statements.incomeBeforeBlue,
                )}
              </span>
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          青色申告特別控除65万円（e-Taxで提出する場合）と55万円は、貸借対照表の添付が条件です。
        </p>
      </section>

      {assetRows.length > 0 && (
        <section className="rounded-3xl border border-slate-200 p-5 print:break-inside-avoid">
          <h3 className="text-lg font-bold">減価償却費の計算（決算書3ページ目）</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] text-xs">
              <thead>
                <tr className="text-left text-slate-500">
                  {[
                    "資産の名称",
                    "取得年月",
                    "取得価額",
                    "償却方法",
                    "耐用年数",
                    "償却率",
                    "本年中の償却期間",
                    "本年分の償却費合計",
                    "事業専用割合",
                    "必要経費算入額",
                    "未償却残高（期末）",
                  ].map((label) => (
                    <th key={label} className="border-b border-slate-200 px-2 py-2">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {assetRows.map(({ asset, row }) => (
                  <tr key={asset.id}>
                    <td className="border-b border-slate-100 px-2 py-2">{asset.name}</td>
                    <td className="border-b border-slate-100 px-2 py-2">
                      {asset.acquired_on.slice(0, 7)}
                    </td>
                    <td className="border-b border-slate-100 px-2 py-2">{yen(asset.cost)}</td>
                    <td className="border-b border-slate-100 px-2 py-2">
                      {asset.method === "small_full"
                        ? "措法28の2"
                        : asset.method === "lump_sum"
                          ? "一括償却"
                          : METHOD_LABELS[asset.method]}
                    </td>
                    <td className="border-b border-slate-100 px-2 py-2">
                      {asset.method === "straight_line" ? `${asset.useful_life}年` : "-"}
                    </td>
                    <td className="border-b border-slate-100 px-2 py-2">{rateLabel(asset)}</td>
                    <td className="border-b border-slate-100 px-2 py-2">{row!.months}/12</td>
                    <td className="border-b border-slate-100 px-2 py-2">{yen(row!.depreciation)}</td>
                    <td className="border-b border-slate-100 px-2 py-2">{asset.business_ratio}%</td>
                    <td className="border-b border-slate-100 px-2 py-2">{yen(row!.deductible)}</td>
                    <td className="border-b border-slate-100 px-2 py-2">
                      {yen(row!.closingBookValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="hidden text-xs text-slate-500 print:block">
        出力日時：{new Date().toLocaleString("ja-JP")}
      </p>
    </div>
  );
}
