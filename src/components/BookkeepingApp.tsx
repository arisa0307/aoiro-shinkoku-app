"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BLUE_RETURN_DEDUCTION,
  PRESET_HELP,
  PRESET_LABELS,
  buildJournalEntries,
  calculateSummary,
  journalRows,
  manYen,
  yen,
  type OnboardingSettings,
  type PresetType,
  type TransactionWithEntries,
} from "@/lib/accounting";
import {
  deleteTransaction,
  loadSettings,
  loadTransactions,
  saveSettings,
  saveTransaction,
} from "@/lib/storage";

const currentYear = new Date().getFullYear();

const presetOptions: PresetType[] = [
  "revenue",
  "revenue_no_withholding",
  "transport",
  "depreciation",
];

function ProgressCard({
  title,
  limit,
  remaining,
  description,
}: {
  title: string;
  limit: number;
  remaining: number;
  description: string;
}) {
  const exceeded = remaining < 0;
  const warning = remaining >= 0 && remaining < 100_000;
  const used = Math.min(100, Math.max(0, ((limit - remaining) / limit) * 100));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-950">{title}</h3>
          <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-slate-500">上限売上</p>
          <p className="font-semibold text-slate-950">{yen(limit)}</p>
        </div>
      </div>
      <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${
            exceeded || warning ? "bg-red-500" : "bg-emerald-500"
          }`}
          style={{ width: `${used}%` }}
        />
      </div>
      <div className="mt-3 flex items-center justify-between text-sm">
        <span className="text-slate-500">残り</span>
        <span
          className={`font-bold ${
            exceeded || warning ? "text-red-600" : "text-emerald-700"
          }`}
        >
          {exceeded ? "超過しています" : `残り${manYen(remaining)}`}
        </span>
      </div>
    </div>
  );
}

export default function BookkeepingApp() {
  const [settings, setSettings] = useState<OnboardingSettings | null>(null);
  const [setupFiscalYear, setSetupFiscalYear] = useState(String(currentYear));
  const [setupAssetName, setSetupAssetName] = useState("MacBook Pro");
  const [setupDepreciation, setSetupDepreciation] = useState("");
  const [transactions, setTransactions] = useState<TransactionWithEntries[]>([]);
  const [presetType, setPresetType] = useState<PresetType>("revenue");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [monthFilter, setMonthFilter] = useState("all");
  const [lifeInsuranceDeduction, setLifeInsuranceDeduction] = useState("");
  const [status, setStatus] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadSettings()
      .then((storedSettings) => {
        if (storedSettings) {
          setSettings(storedSettings);
          setSetupFiscalYear(String(storedSettings.fiscalYear));
          setSetupAssetName(storedSettings.assetName);
          setSetupDepreciation(String(storedSettings.plannedDepreciationAmount));
        }
      })
      .catch((error: Error) => {
        setStatus(`設定の読み込みに失敗しました: ${error.message}`);
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (!settings) return;

    setStatus("読み込み中...");
    loadTransactions(settings.fiscalYear)
      .then((loadedTransactions) => {
        setTransactions(loadedTransactions);
        setStatus("");
      })
      .catch((error: Error) => {
        setStatus(`読み込みに失敗しました: ${error.message}`);
      });
  }, [settings]);

  useEffect(() => {
    if (presetType === "depreciation" && settings) {
      setDescription(settings.assetName);
      setAmount(String(settings.plannedDepreciationAmount || ""));
    }
  }, [presetType, settings]);

  const numericAmount = Number(amount || 0);
  const summary = useMemo(() => calculateSummary(transactions), [transactions]);
  const previewEntries = useMemo(
    () => buildJournalEntries(presetType, numericAmount, description),
    [description, numericAmount, presetType],
  );

  const filteredTransactions = useMemo(() => {
    if (monthFilter === "all") return transactions;
    return transactions.filter((transaction) =>
      transaction.date.startsWith(monthFilter),
    );
  }, [monthFilter, transactions]);

  const monthOptions = useMemo(() => {
    const months = new Set(
      transactions.map((transaction) => transaction.date.slice(0, 7)),
    );
    return Array.from(months).sort().reverse();
  }, [transactions]);

  async function handleSaveSettings() {
    const nextSettings = {
      fiscalYear: Number(setupFiscalYear),
      assetName: setupAssetName.trim() || "減価償却資産",
      plannedDepreciationAmount: Number(setupDepreciation || 0),
    };

    setStatus("設定を保存中...");
    try {
      await saveSettings(nextSettings);
      setSettings(nextSettings);
      setStatus("");
    } catch (error) {
      setStatus(
        `設定の保存に失敗しました: ${
          error instanceof Error ? error.message : "不明なエラー"
        }`,
      );
    }
  }

  async function handleSaveTransaction() {
    if (!settings || !date || numericAmount <= 0) {
      setStatus("日付と1円以上の金額を入力してください。");
      return;
    }

    setStatus("保存中...");
    try {
      const saved = await saveTransaction({
        date,
        presetType,
        description: description.trim(),
        inputAmount: numericAmount,
        fiscalYear: settings.fiscalYear,
      });
      setTransactions((current) =>
        [saved, ...current].sort((a, b) => b.date.localeCompare(a.date)),
      );
      setAmount("");
      setDescription("");
      setStatus("保存しました。");
    } catch (error) {
      setStatus(
        `保存に失敗しました: ${
          error instanceof Error ? error.message : "不明なエラー"
        }`,
      );
    }
  }

  async function handleDeleteTransaction(transaction: TransactionWithEntries) {
    const ok = window.confirm(
      `${transaction.date} の「${transaction.description || PRESET_LABELS[transaction.preset_type]}」を削除しますか？`,
    );
    if (!ok) return;

    setStatus("削除中...");
    try {
      await deleteTransaction(transaction.id);
      setTransactions((current) =>
        current.filter((item) => item.id !== transaction.id),
      );
      setStatus("削除しました。");
    } catch (error) {
      setStatus(
        `削除に失敗しました: ${
          error instanceof Error ? error.message : "不明なエラー"
        }`,
      );
    }
  }

  async function handleDownloadPdf() {
    if (!settings) return;

    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const lines = [
      `確定申告 転記用メモ（${settings.fiscalYear}年分）`,
      "",
      "■ 青色申告決算書（一般用）第1表 への転記",
      `売上金額（収入金額）：${yen(summary.revenueTotal)}`,
      `旅費交通費：${yen(summary.transportExpense)}`,
      `減価償却費：${yen(summary.depreciationExpense)}`,
      `経費合計：${yen(summary.expenseTotal)}`,
      `差引金額（売上 − 経費）：${yen(summary.businessIncomeBeforeDeduction)}`,
      `青色申告特別控除額：${yen(BLUE_RETURN_DEDUCTION)}`,
      `所得金額：${yen(summary.projectedIncome)}`,
      "",
      "■ 確定申告書 への転記",
      `事業所得（営業等）：${yen(summary.projectedIncome)}`,
      `源泉徴収税額：${yen(summary.withholdingTaxTotal)}`,
      `生命保険料控除額：${yen(Number(lifeInsuranceDeduction || 0))}`,
      "※ 一般生命保険・介護医療保険・個人年金それぞれ最大4万円、合計最大12万円",
      "※ 保険会社から10〜11月に届く控除証明書の数字を入力",
      "",
      "■ 備考",
      "e-Tax「確定申告書等作成コーナー」でこの数字をそのまま入力してください",
      "源泉徴収税額は必ず入力すること（還付の根拠になります）",
      "生命保険料控除証明書は申告時に手元に用意してください",
      "",
      `出力日時：${new Date().toLocaleString("ja-JP")}`,
    ];

    doc.setFontSize(14);
    lines.forEach((line, index) => {
      doc.text(line, 15, 18 + index * 7);
    });
    doc.save(`kakuteishinkoku-memo-${settings.fiscalYear}.pdf`);
  }

  if (isLoading) {
    return <main className="min-h-screen bg-slate-50 p-6">読み込み中...</main>;
  }

  if (!settings) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950">
        <section className="mx-auto max-w-xl rounded-3xl bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold text-emerald-700">
            初回セットアップ
          </p>
          <h1 className="mt-2 text-3xl font-bold">青色確定申告用 記帳アプリ</h1>
          {status && (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              {status}
            </div>
          )}
          <div className="mt-6 space-y-4">
            <label className="block">
              <span className="text-sm font-medium">対象年度</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                inputMode="numeric"
                value={setupFiscalYear}
                onChange={(event) => setSetupFiscalYear(event.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">減価償却資産名</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                value={setupAssetName}
                onChange={(event) => setSetupAssetName(event.target.value)}
                placeholder="例：MacBook Pro"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">今年の償却予定額</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                inputMode="numeric"
                value={setupDepreciation}
                onChange={(event) => setSetupDepreciation(event.target.value)}
                placeholder="例：50000"
              />
            </label>
            <p className="rounded-2xl bg-slate-100 p-4 text-sm leading-6 text-slate-600">
              参考：定額法・耐用年数4年の場合、取得価額 × 0.25 が1年分です。
              初年度は使用開始月に応じて月割りします。
            </p>
            <button
              className="w-full rounded-xl bg-slate-950 px-5 py-3 font-semibold text-white"
              onClick={handleSaveSettings}
            >
              はじめる
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 rounded-3xl bg-slate-950 p-6 text-white shadow-sm sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm text-emerald-300">{settings.fiscalYear}年分</p>
            <h1 className="mt-2 text-3xl font-bold">青色確定申告用 記帳アプリ</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
              報酬入金、交通費、減価償却費だけを入力して、仕訳帳と申告用の転記メモを作ります。
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 p-4 text-sm">
            <p>SQLite保存</p>
            <button
              className="mt-2 text-emerald-200 underline"
              onClick={() => setSettings(null)}
            >
              初期設定を変更
            </button>
          </div>
        </header>

        {status && (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            {status}
          </div>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[420px_1fr]">
          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold">入力</h2>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {presetOptions.map((option) => (
                <button
                  key={option}
                  className={`rounded-2xl border px-3 py-3 text-sm font-semibold ${
                    presetType === option
                      ? "border-slate-950 bg-slate-950 text-white"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                  onClick={() => setPresetType(option)}
                >
                  {PRESET_LABELS[option]}
                </button>
              ))}
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {PRESET_HELP[presetType]}
            </p>

            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="text-sm font-medium">日付</span>
                <input
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">
                  {presetType === "revenue" ||
                  presetType === "revenue_no_withholding"
                    ? "振込額"
                    : "金額"}
                </span>
                <input
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                  inputMode="numeric"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="例：100000"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">
                  {presetType === "depreciation" ? "資産名" : "摘要"}
                </span>
                <input
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={
                    presetType === "transport" ? "例：新宿〜渋谷" : "例：案件報酬"
                  }
                />
              </label>
            </div>

            <div className="mt-6 rounded-2xl bg-slate-50 p-4">
              <h3 className="font-semibold">この仕訳になります</h3>
              <div className="mt-3 space-y-2 text-sm">
                {previewEntries.map((entry, index) => (
                  <div
                    key={`${entry.side}-${entry.account_name}-${index}`}
                    className="flex items-center justify-between gap-3"
                  >
                    <span>
                      {entry.side === "debit" ? "借方" : "貸方"}：
                      {entry.account_name}
                    </span>
                    <span className="font-semibold">{yen(entry.amount)}</span>
                  </div>
                ))}
              </div>
            </div>

            <button
              className="mt-5 w-full rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700"
              onClick={handleSaveTransaction}
            >
              保存
            </button>
          </section>

          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-xl font-bold">仕訳帳</h2>
              <select
                className="rounded-xl border border-slate-300 px-4 py-2"
                value={monthFilter}
                onChange={(event) => setMonthFilter(event.target.value)}
              >
                <option value="all">すべての月</option>
                {monthOptions.map((month) => (
                  <option key={month} value={month}>
                    {month}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="border-b border-slate-200 px-3 py-3">日付</th>
                    <th className="border-b border-slate-200 px-3 py-3">
                      借方科目
                    </th>
                    <th className="border-b border-slate-200 px-3 py-3">
                      借方金額
                    </th>
                    <th className="border-b border-slate-200 px-3 py-3">
                      貸方科目
                    </th>
                    <th className="border-b border-slate-200 px-3 py-3">
                      貸方金額
                    </th>
                    <th className="border-b border-slate-200 px-3 py-3">摘要</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((transaction) =>
                    journalRows(transaction).map((row, index) => (
                      <tr
                        key={`${transaction.id}-${index}`}
                        className="cursor-pointer hover:bg-slate-50"
                        onClick={() => handleDeleteTransaction(transaction)}
                      >
                        <td className="border-b border-slate-100 px-3 py-3">
                          {row.isFirstRow ? transaction.date : ""}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-3">
                          {row.debit?.account_name ?? ""}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-3">
                          {row.debit ? yen(row.debit.amount) : ""}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-3">
                          {row.credit?.account_name ?? ""}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-3">
                          {row.credit ? yen(row.credit.amount) : ""}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-3">
                          {row.isFirstRow
                            ? transaction.description ||
                              PRESET_LABELS[transaction.preset_type]
                            : ""}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
              {filteredTransactions.length === 0 && (
                <p className="py-10 text-center text-sm text-slate-500">
                  まだ仕訳がありません。
                </p>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              行をクリックすると削除できます。
            </p>
          </section>
        </div>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1fr_430px]">
          <div className="rounded-3xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold">サマリー</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["売上合計", summary.revenueTotal],
                ["旅費交通費", summary.transportExpense],
                ["減価償却費", summary.depreciationExpense],
                ["源泉徴収税額", summary.withholdingTaxTotal],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-slate-50 p-4">
                  <p className="text-sm text-slate-500">{label}</p>
                  <p className="mt-2 text-xl font-bold">{yen(Number(value))}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-2xl bg-emerald-50 p-5">
              <p className="text-sm text-emerald-800">
                所得見込み = 売上 − 経費 − 青色申告特別控除65万円
              </p>
              <p className="mt-2 text-2xl font-bold text-emerald-950">
                {yen(summary.projectedIncome)}
              </p>
            </div>
          </div>

          <div className="rounded-3xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold">PDF出力</h2>
            <label className="mt-5 block">
              <span className="text-sm font-medium">生命保険料控除額</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                inputMode="numeric"
                value={lifeInsuranceDeduction}
                onChange={(event) =>
                  setLifeInsuranceDeduction(event.target.value)
                }
                placeholder="控除証明書の合計額"
              />
            </label>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              一般生命保険・介護医療保険・個人年金はそれぞれ最大4万円、合計最大12万円です。
            </p>
            <button
              className="mt-5 w-full rounded-xl bg-slate-950 px-5 py-3 font-semibold text-white"
              onClick={handleDownloadPdf}
            >
              確定申告用 転記シートPDFを出力
            </button>
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-xl font-bold">残り稼げる金額</h2>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <ProgressCard
              title="親の税法上の扶養ライン"
              limit={summary.taxDependentLimit}
              remaining={summary.taxDependentRemaining}
              description="上限売上 = 48万円 + 65万円 + 経費合計。超えると親の所得税・住民税に影響します。"
            />
            <ProgressCard
              title="自分の所得税ゼロライン"
              limit={summary.incomeTaxZeroLimit}
              remaining={summary.incomeTaxZeroRemaining}
              description="基礎控除48万円で判定します。生命保険料控除を申告する場合はさらに課税所得が下がります。"
            />
            <ProgressCard
              title="社会保険の扶養ライン"
              limit={summary.socialInsuranceLimit}
              remaining={summary.socialInsuranceRemaining}
              description="売上 − 経費が130万円未満かどうかで見ます。青色申告特別控除65万円は含みません。"
            />
          </div>
          <p className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">
            親が地方公務員共済組合加入の場合、所得（売上−経費）で判定します。
            青色申告特別控除は含みません。詳細は加入の共済組合に確認してください。
          </p>
        </section>
      </div>
    </main>
  );
}
