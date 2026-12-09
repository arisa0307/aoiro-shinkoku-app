"use client";

import { useState, type ReactNode } from "react";
import { ACCOUNTS, getAccount } from "@/lib/accounts";
import {
  yen,
  type ProfileSettings,
  type Statements,
  type TaxSummary,
  type TransactionWithEntries,
  type YearSettings,
} from "@/lib/accounting";
import { preFilingChecks, withholdingByPayer, type CheckItem } from "@/lib/checks";
import {
  depreciationForYear,
  METHOD_LABELS,
  rateLabel,
  type FixedAsset,
} from "@/lib/depreciation";
import { filingPeriod, LINKS } from "@/lib/guide";
import { openExternal } from "@/lib/storage";
import type { GuideTab } from "./GuidePanel";
import { monthlyRevenue } from "./LedgerPanel";

function CopyValue({ value }: { value: number | string }) {
  const [copied, setCopied] = useState(false);
  const text = typeof value === "number" ? String(Math.round(value)) : value;
  return (
    <button
      type="button"
      className="rounded-lg border border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        } catch {
          // コピーできない環境では何もしない
        }
      }}
    >
      {copied ? "コピーした" : "コピー"}
    </button>
  );
}

function Item({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2">
      <div>
        <span>{label}</span>
        {note && <span className="ml-2 text-xs text-slate-500">{note}</span>}
      </div>
      <div className="flex items-center gap-2">
        <span className="font-semibold">{typeof value === "number" ? yen(value) : value}</span>
        <CopyValue value={value} />
      </div>
    </div>
  );
}

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 p-5">
      <h3 className="flex items-center gap-3 text-base font-bold">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-950 text-sm text-white">
          {number}
        </span>
        {title}
      </h3>
      <div className="mt-3 text-sm leading-6 text-slate-700">{children}</div>
    </section>
  );
}

const levelStyle: Record<CheckItem["level"], { label: string; className: string }> = {
  error: { label: "直してください", className: "border-red-200 bg-red-50 text-red-900" },
  warning: { label: "確認してください", className: "border-amber-200 bg-amber-50 text-amber-900" },
  info: { label: "参考", className: "border-slate-200 bg-slate-50 text-slate-700" },
};

export default function FilingPanel({
  year,
  transactions,
  assets,
  statements,
  tax,
  profile,
  yearSettings,
  onOpenTab,
}: {
  year: number;
  transactions: TransactionWithEntries[];
  assets: FixedAsset[];
  statements: Statements;
  tax: TaxSummary;
  profile: ProfileSettings;
  yearSettings: YearSettings;
  onOpenTab: (tab: GuideTab) => void;
}) {
  const checks = preFilingChecks({
    year,
    transactions,
    assets,
    statements,
    tax,
    profile,
    yearSettings,
  });
  const blocking = checks.filter((item) => item.level === "error").length;
  const months = monthlyRevenue(statements.allTransactions);
  const payers = withholdingByPayer(transactions);
  const period = filingPeriod(year);
  const order = ACCOUNTS.map((account) => account.name);
  const expenses = Object.entries(statements.expenseLines)
    .filter(([, value]) => value !== 0)
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  const assetRows = assets
    .map((asset) => ({ asset, row: depreciationForYear(asset, year) }))
    .filter(({ row }) => row !== null);
  const bsAssets = Object.keys({ ...statements.assetOpening, ...statements.assetClosing })
    .filter((name) => (statements.assetOpening[name] ?? 0) !== 0 || (statements.assetClosing[name] ?? 0) !== 0)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const bsLiabilities = Object.keys({ ...statements.liabilityOpening, ...statements.liabilityClosing })
    .filter(
      (name) =>
        (statements.liabilityOpening[name] ?? 0) !== 0 || (statements.liabilityClosing[name] ?? 0) !== 0,
    )
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const hasSalary = tax.salary.annual > 0;
  const usesBalanceSheet = profile.blueDeductionType !== 10;
  let step = 0;

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-lg font-bold">申告前チェック</h3>
        <div className="mt-3 space-y-3">
          {checks.length === 0 && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              見直しが必要なところは見つかりませんでした。下の順番で作成コーナーに入力してください。
            </div>
          )}
          {checks.map((item) => (
            <div key={item.id} className={`rounded-2xl border p-4 text-sm ${levelStyle[item.level].className}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/70 px-2 py-0.5 text-xs font-semibold">
                  {levelStyle[item.level].label}
                </span>
                <span className="font-semibold">{item.title}</span>
              </div>
              <p className="mt-2 leading-6">{item.detail}</p>
              {item.tab && (
                <button
                  type="button"
                  className="mt-2 rounded-xl border border-current px-3 py-1 text-xs font-semibold"
                  onClick={() => onOpenTab(item.tab!)}
                >
                  直しに行く
                </button>
              )}
            </div>
          ))}
          {blocking > 0 && (
            <p className="text-sm font-semibold text-red-700">
              「直してください」が{blocking}件あります。直してから入力すると、作成コーナーでやり直さずに済みます。
            </p>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-lg font-bold">作成コーナーへの入力ナビ</h3>
            <p className="mt-1 text-sm text-slate-600">
              国税庁の確定申告書等作成コーナーで、上から順に入力します。金額の横の「コピー」で数字をコピーして貼り付けられます。
              期間は{period.start}〜{period.end}です。
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-xl border border-sky-300 px-3 py-2 text-sm font-semibold text-sky-800"
            onClick={() => openExternal(LINKS.sakusei)}
          >
            作成コーナーを開く ↗
          </button>
        </div>

        <Step number={++step} title="作成をはじめる">
          作成コーナーで「作成開始」を押し、「決算書・収支内訳書」から「青色申告決算書（一般用）」を選びます。
          提出方法は「e-Tax（マイナンバーカード方式）」を選びます。スマホでカードを読み取る画面が出たら、画面の案内に従います。
          途中でやめるときは「入力データの一時保存」をしておくと、続きから再開できます。
        </Step>

        <Step number={++step} title="月別の売上（収入）金額">
          決算書の2ページ目にあたる欄です。合計の欄だけの画面なら、いちばん下の合計を入れます。
          <div className="mt-2">
            {months.map((month, index) =>
              month.sales ? <Item key={index} label={`${index + 1}月`} value={month.sales} /> : null,
            )}
            {months.some((month) => month.misc) && (
              <Item label="雑収入" value={months.reduce((sum, month) => sum + month.misc, 0)} />
            )}
            <Item label="合計（売上（収入）金額）" value={statements.revenueTotal} />
          </div>
        </Step>

        <Step number={++step} title="経費（損益計算書）">
          科目ごとに金額を入れます。ここにない科目は0円のままにします。
          {expenses.length === 0 && <p className="mt-2 text-slate-500">経費はありません。</p>}
          <div className="mt-2">
            {expenses.map(([name, value]) => (
              <Item
                key={name}
                label={name}
                value={value}
                note={
                  getAccount(name)?.extraLine
                    ? "決算書にない科目なので、空いている欄に科目名を入力して使います"
                    : name === "減価償却費"
                      ? "次の減価償却の欄から自動で入る場合があります。二重にしないよう注意"
                      : undefined
                }
              />
            ))}
          </div>
        </Step>

        {assetRows.length > 0 && (
          <Step number={++step} title="減価償却費の計算（決算書3ページ目）">
            資産ごとに入力します。
            {assetRows.map(({ asset, row }) => (
              <div key={asset.id} className="mt-3 rounded-xl bg-slate-50 p-3">
                <p className="font-semibold">{asset.name}</p>
                <Item label="取得年月" value={asset.acquired_on.slice(0, 7)} />
                <Item label="取得価額" value={asset.cost} />
                <Item
                  label="償却方法"
                  value={
                    asset.method === "small_full"
                      ? "少額減価償却資産（措法28の2）"
                      : asset.method === "lump_sum"
                        ? "一括償却資産"
                        : METHOD_LABELS[asset.method]
                  }
                />
                {asset.method === "straight_line" && (
                  <>
                    <Item label="耐用年数" value={`${asset.useful_life}年`} />
                    <Item label="償却率" value={rateLabel(asset)} />
                    <Item label="本年中の償却期間" value={`${row!.months}月`} />
                  </>
                )}
                <Item label="本年分の償却費合計" value={row!.depreciation} />
                <Item label="事業専用割合" value={`${asset.business_ratio}%`} />
                <Item label="本年分の必要経費算入額" value={row!.deductible} />
                <Item label="未償却残高（期末残高）" value={row!.closingBookValue} />
              </div>
            ))}
          </Step>
        )}

        <Step number={++step} title="青色申告特別控除">
          {profile.blueDeductionType === 10
            ? "10万円の控除を選びます。"
            : `「${tax.blueMax / 10_000}万円」の控除を選びます（e-Taxで提出する場合）。`}
          <Item label="青色申告特別控除前の所得金額" value={statements.incomeBeforeBlue} />
          <Item label="青色申告特別控除額" value={tax.blueApplied} note="所得が控除額より少ないときは所得と同じ額になります" />
          <Item label="所得金額" value={tax.businessIncome} />
        </Step>

        {usesBalanceSheet && (
          <Step number={++step} title="貸借対照表（決算書4ページ目）">
            1月1日（期首）と12月31日（期末）の欄があります。事業主貸・事業主借と青色申告特別控除前の所得金額は期末だけです。元入金は期首と期末が同じ額で、作成コーナーで自動で入る欄はそのままにします。
            <div className="mt-2">
              {bsAssets.map((name) => (
                <div key={name}>
                  {name !== "事業主貸" && (
                    <Item label={`${name}（1月1日）`} value={statements.assetOpening[name] ?? 0} />
                  )}
                  <Item label={`${name}（12月31日）`} value={statements.assetClosing[name] ?? 0} />
                </div>
              ))}
              {bsLiabilities.map((name) => (
                <div key={name}>
                  {name !== "事業主借" && (
                    <Item label={`${name}（1月1日）`} value={statements.liabilityOpening[name] ?? 0} />
                  )}
                  <Item label={`${name}（12月31日）`} value={statements.liabilityClosing[name] ?? 0} />
                </div>
              ))}
              <Item label="元入金（期首・期末とも）" value={statements.capital} />
              <Item label="青色申告特別控除前の所得金額（12月31日）" value={statements.incomeBeforeBlue} />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              入力後に作成コーナーで左右の合計が一致していれば完了です（期末の合計 {yen(statements.closingAssetsTotal)}）。
            </p>
          </Step>
        )}

        <Step number={++step} title="確定申告書：事業の源泉徴収税額（所得の内訳）">
          決算書を作り終えると、事業所得の金額は申告書に引き継がれます。
          源泉徴収された報酬は、支払った会社ごとに「所得の種類：事業（営業等）」「種目：報酬」として、収入金額と源泉徴収税額を入れます。
          {payers.length === 0 ? (
            <p className="mt-2 text-slate-500">源泉徴収された売上はありません。</p>
          ) : (
            payers.map((payer) => (
              <div key={payer.name} className="mt-3 rounded-xl bg-slate-50 p-3">
                <Item label="支払者の名称" value={payer.name} />
                <Item label="収入金額" value={payer.gross} />
                <Item label="源泉徴収税額" value={payer.withholding} />
              </div>
            ))
          )}
          <p className="mt-2 text-xs text-slate-500">
            会社の所在地を聞かれたら、支払調書や契約書、請求書に書いてある住所を入れます。
          </p>
        </Step>

        {hasSalary && (
          <Step number={++step} title="確定申告書：給与（バイト代）">
            「給与所得」を選び、源泉徴収票の内容をそのまま入れます（支払者の名称・住所なども源泉徴収票に書いてあります）。
            バイト先が複数あるときは、源泉徴収票ごとに入れます。
            <Item label="支払金額（合計）" value={tax.salary.annual} note={tax.salary.source === "slip" ? undefined : "まだ見込みの数字です"} />
            <Item label="源泉徴収税額（合計）" value={yearSettings.salaryWithholding} />
          </Step>
        )}

        <Step number={++step} title="確定申告書：所得控除">
          証明書の金額を入れます。0円のものは飛ばします。
          <Item label="社会保険料控除" value={yearSettings.socialInsuranceDeduction} note="国民年金・国民健康保険など。給与から引かれた分は源泉徴収票の金額" />
          <Item label="生命保険料控除" value={yearSettings.lifeInsuranceDeduction} note="作成コーナーでは証明書の「支払保険料」などを入れると控除額が計算されます。この金額と一致するか確認" />
          {tax.studentDeduction > 0 && (
            <p className="mt-2">
              「勤労学生控除」を選び、学校名を入力します（{yen(tax.studentDeduction)}）。
            </p>
          )}
        </Step>

        <Step number={++step} title="住民税・還付口座など">
          {hasSalary && (
            <p>
              住民税の欄の「給与、公的年金等以外の所得に係る住民税の徴収方法」で「自分で納付」を選ぶと、業務委託の分の住民税は自宅に届く納付書で払うことになり、バイト先の給料からまとめて引かれません。
            </p>
          )}
          <p className={hasSalary ? "mt-2" : ""}>
            {tax.refund > 0
              ? `いまの見込みでは ${yen(tax.refund)} が戻ってきます。振込先の口座（本人名義）を入力します。`
              : tax.payable > 0
                ? `いまの見込みでは ${yen(tax.payable)} を納めます。納付方法（振替納税、クレジットカードなど）を選びます。`
                : "納める税金も戻る税金もない見込みです。"}
          </p>
          <p className="mt-2">
            作成コーナーで計算された税額が、このアプリの見込みと大きく違うときは、入力漏れがないか見直してください。
          </p>
        </Step>

        <Step number={++step} title="送信して控えを保存">
          マイナンバーカードを読み取って送信します。送信後に出る「受信通知」と、申告書・決算書のPDFを保存します。
          このアプリの「バックアップを保存」と、決算書・総勘定元帳のPDFも一緒に、年ごとのフォルダに入れて7年間残します。
        </Step>
      </section>
    </div>
  );
}
