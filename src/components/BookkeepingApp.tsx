"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  assetTransactions,
  calculateStatements,
  calculateTax,
  carryForwardBalances,
  DEFAULT_PROFILE,
  DEFAULT_YEAR_SETTINGS,
  KIND_LABELS,
  yen,
  type ProfileSettings,
  type TransactionWithEntries,
  type YearSettings,
} from "@/lib/accounting";
import type { FixedAsset } from "@/lib/depreciation";
import { buildWalls, projectedExtraSales, wallWarnings } from "@/lib/walls";
import {
  deleteTransaction,
  isDesktopApp,
  loadAssets,
  loadCounterparties,
  loadProfile,
  loadTransactions,
  loadYearSettings,
  loadYears,
  saveProfile,
  saveYearSettings,
  type CounterpartyMemory,
} from "@/lib/storage";
import AssetsPanel from "./AssetsPanel";
import EntryForm from "./EntryForm";
import FilingPanel from "./FilingPanel";
import GuidePanel from "./GuidePanel";
import JournalTable from "./JournalTable";
import LedgerPanel from "./LedgerPanel";
import SettingsPanel, { ProfileFields } from "./SettingsPanel";
import StatementsPanel from "./StatementsPanel";
import TaxPanel from "./TaxPanel";
import { Card, Note, PrimaryButton } from "./ui";

type Tab =
  | "guide"
  | "entry"
  | "ledger"
  | "assets"
  | "statements"
  | "tax"
  | "filing"
  | "settings";

const TABS: { value: Tab; label: string }[] = [
  { value: "guide", label: "申告ガイド" },
  { value: "entry", label: "入力・仕訳帳" },
  { value: "ledger", label: "総勘定元帳" },
  { value: "assets", label: "固定資産" },
  { value: "statements", label: "決算書" },
  { value: "tax", label: "税金・収入の壁" },
  { value: "filing", label: "e-Tax入力" },
  { value: "settings", label: "設定" },
];

export default function BookkeepingApp() {
  const [profile, setProfile] = useState<ProfileSettings | null>(null);
  const [setupProfile, setSetupProfile] = useState<ProfileSettings>(DEFAULT_PROFILE);
  const [year, setYear] = useState(DEFAULT_PROFILE.currentYear);
  const [years, setYears] = useState<number[]>([]);
  const [yearSettings, setYearSettings] = useState<YearSettings>(DEFAULT_YEAR_SETTINGS);
  const [transactions, setTransactions] = useState<TransactionWithEntries[]>([]);
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [counterparties, setCounterparties] = useState<CounterpartyMemory>({});
  const [tab, setTab] = useState<Tab>("entry");
  const [status, setStatus] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  // 起動時の読み込み
  useEffect(() => {
    if (!isDesktopApp()) {
      setStatus("ブラウザでは保存できません。アプリ（npm run dev:electron）から開いてください。");
      setIsLoading(false);
      return;
    }
    Promise.all([loadProfile(), loadAssets(), loadCounterparties(), loadYears()])
      .then(([storedProfile, storedAssets, storedCounterparties, storedYears]) => {
        if (storedProfile) {
          setProfile(storedProfile);
          setYear(storedProfile.currentYear);
        }
        setAssets(storedAssets);
        setCounterparties(storedCounterparties);
        setYears(storedYears);
      })
      .catch((error: Error) => setStatus(`読み込みに失敗しました: ${error.message}`))
      .finally(() => setIsLoading(false));
  }, [reloadKey]);

  // 年分を切り替えたときの読み込み
  useEffect(() => {
    if (!profile) return;
    Promise.all([loadTransactions(year), loadYearSettings(year)])
      .then(([loadedTransactions, loadedYearSettings]) => {
        setTransactions(loadedTransactions);
        setYearSettings(loadedYearSettings);
      })
      .catch((error: Error) => setStatus(`読み込みに失敗しました: ${error.message}`));
  }, [profile, year, reloadKey]);

  const statements = useMemo(
    () =>
      calculateStatements({
        transactions,
        assets,
        year,
        openingBalances: yearSettings.openingBalances,
      }),
    [transactions, assets, year, yearSettings],
  );

  const tax = useMemo(
    () =>
      calculateTax({
        year,
        statements,
        profile: profile ?? DEFAULT_PROFILE,
        yearSettings,
      }),
    [year, statements, profile, yearSettings],
  );

  const walls = useMemo(
    () => buildWalls({ year, tax, profile: profile ?? DEFAULT_PROFILE, statements }),
    [year, tax, profile, statements],
  );
  const warnings = wallWarnings(walls);
  const extraSales = projectedExtraSales(statements, year);

  const journalWithAssets = useMemo(
    () => [...transactions, ...assetTransactions(assets, year)],
    [transactions, assets, year],
  );

  const hasLegacyDepreciation = transactions.some((transaction) =>
    (transaction.meta ?? "").includes("legacyDepreciation"),
  );

  const yearOptions = useMemo(() => {
    const set = new Set([...years, year, new Date().getFullYear(), year - 1, year + 1]);
    return Array.from(set).sort((a, b) => b - a);
  }, [years, year]);

  async function changeYear(nextYear: number) {
    setYear(nextYear);
    setStatus("");
    if (profile) {
      const next = { ...profile, currentYear: nextYear };
      setProfile(next);
      await saveProfile(next);
    }
  }

  async function handleSetup() {
    await saveProfile(setupProfile);
    setProfile(setupProfile);
    setYear(setupProfile.currentYear);
    setTab("guide");
  }

  async function handleDelete(transaction: TransactionWithEntries) {
    const label =
      transaction.description || transaction.counterparty || KIND_LABELS[transaction.preset_type];
    if (!window.confirm(`${transaction.date} の「${label}」を削除しますか？`)) return;
    try {
      await deleteTransaction(transaction.id);
      setTransactions((current) => current.filter((item) => item.id !== transaction.id));
      setStatus("削除しました。");
    } catch (error) {
      setStatus(`削除に失敗しました: ${error instanceof Error ? error.message : ""}`);
    }
  }

  const handleCarryForward = useCallback(async () => {
    const previous = await loadTransactions(year - 1);
    const previousSettings = await loadYearSettings(year - 1);
    if (previous.length === 0 && Object.keys(previousSettings.openingBalances).length === 0) {
      setStatus(`${year - 1}年の記録がないため、引き継げませんでした。`);
      return null;
    }
    const previousStatements = calculateStatements({
      transactions: previous,
      assets,
      year: year - 1,
      openingBalances: previousSettings.openingBalances,
    });
    return carryForwardBalances(previousStatements);
  }, [assets, year]);

  if (isLoading) {
    return <main className="min-h-screen bg-slate-50 p-6">読み込み中...</main>;
  }

  if (!profile) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950">
        <section className="mx-auto max-w-xl rounded-3xl bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold text-emerald-700">はじめに</p>
          <h1 className="mt-2 text-3xl font-bold">青色申告 記帳アプリ</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            副業や業務委託の収入を、複式簿記の帳簿と青色申告決算書の数字にまとめます。あとから設定タブで変更できます。
          </p>
          {status && <div className="mt-4"><Note tone="amber">{status}</Note></div>}
          <div className="mt-6">
            <ProfileFields profile={setupProfile} onChange={setSetupProfile} />
          </div>
          <div className="mt-6">
            <PrimaryButton tone="slate" onClick={handleSetup} disabled={!isDesktopApp()}>
              はじめる
            </PrimaryButton>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 lg:px-8 print:bg-white print:p-0">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-col gap-4 rounded-3xl bg-slate-950 p-6 text-white shadow-sm sm:flex-row sm:items-end sm:justify-between print:hidden">
          <div>
            <h1 className="text-3xl font-bold">青色申告 記帳アプリ</h1>
            <p className="mt-2 text-sm text-slate-300">
              売上 {yen(statements.revenueTotal)} ／ 経費 {yen(statements.expenseTotal)} ／ 控除前の所得{" "}
              {yen(statements.incomeBeforeBlue)}
            </p>
          </div>
          <label className="text-sm">
            <span className="mr-2 text-slate-300">年分</span>
            <select
              className="rounded-xl bg-white/10 px-4 py-2 text-white"
              value={year}
              onChange={(event) => changeYear(Number(event.target.value))}
            >
              {yearOptions.map((option) => (
                <option key={option} value={option} className="text-slate-950">
                  {option}年分
                </option>
              ))}
            </select>
          </label>
        </header>

        <nav className="mt-4 flex flex-wrap gap-2 print:hidden">
          {TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`rounded-2xl px-4 py-2 text-sm font-semibold ${
                tab === item.value ? "bg-slate-950 text-white" : "bg-white text-slate-700"
              }`}
              onClick={() => setTab(item.value)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {status && (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 print:hidden">
            {status}
          </div>
        )}

        {warnings.length > 0 && tab !== "tax" && (
          <div
            className={`mt-4 rounded-2xl border px-4 py-3 text-sm print:hidden ${
              warnings.some((wall) => wall.status === "over" || wall.status === "will-exceed")
                ? "border-red-200 bg-red-50 text-red-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold">収入の壁に注意</p>
                <ul className="mt-1 space-y-0.5">
                  {warnings.slice(0, 3).map((wall) => (
                    <li key={wall.id}>
                      {wall.who === "親" ? "（親）" : ""}
                      {wall.title}：
                      {wall.status === "over"
                        ? "超えています"
                        : wall.status === "will-exceed"
                          ? `このペースだと超えそう（あと${Math.max(0, Math.floor(wall.remainingSales / 10_000))}万円）`
                          : `あと${Math.max(0, Math.floor(wall.remainingSales / 10_000))}万円`}
                    </li>
                  ))}
                  {warnings.length > 3 && <li>ほか{warnings.length - 3}件</li>}
                </ul>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-xl border border-current px-3 py-1.5 text-xs font-semibold"
                onClick={() => setTab("tax")}
              >
                くわしく見る
              </button>
            </div>
          </div>
        )}

        <div className="mt-6">
          {tab === "guide" && (
            <Card title={`${year}年分 申告ガイド`}>
              <GuidePanel
                year={year}
                profile={profile}
                yearSettings={yearSettings}
                statements={statements}
                tax={tax}
                onOpenTab={setTab}
              />
            </Card>
          )}

          {tab === "entry" && (
            <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
              <Card title="入力">
                <EntryForm
                  key={year}
                  year={year}
                  counterparties={counterparties}
                  onCounterpartiesChange={setCounterparties}
                  onSaved={(saved) => setTransactions((current) => [saved, ...current])}
                  setStatus={setStatus}
                />
              </Card>
              <Card title="仕訳帳">
                <JournalTable
                  year={year}
                  transactions={journalWithAssets}
                  onDelete={handleDelete}
                  setStatus={setStatus}
                />
              </Card>
            </div>
          )}

          {tab === "ledger" && (
            <Card title={`${year}年分 総勘定元帳`} className="print:shadow-none">
              <LedgerPanel year={year} statements={statements} setStatus={setStatus} />
            </Card>
          )}

          {tab === "assets" && (
            <Card title="固定資産台帳">
              <AssetsPanel
                year={year}
                assets={assets}
                onChange={setAssets}
                hasLegacyDepreciation={hasLegacyDepreciation}
                setStatus={setStatus}
              />
            </Card>
          )}

          {tab === "statements" && (
            <Card title={`${year}年分 青色申告決算書の数字`} className="print:shadow-none">
              <StatementsPanel
                year={year}
                statements={statements}
                tax={tax}
                assets={assets}
                setStatus={setStatus}
              />
            </Card>
          )}

          {tab === "tax" && (
            <Card title={`${year}年分 税金と収入の壁`}>
              <TaxPanel year={year} tax={tax} profile={profile} walls={walls} extraSales={extraSales} />
            </Card>
          )}

          {tab === "filing" && (
            <Card title={`${year}年分 申告前チェックと入力ナビ`}>
              <FilingPanel
                year={year}
                transactions={transactions}
                assets={assets}
                statements={statements}
                tax={tax}
                profile={profile}
                yearSettings={yearSettings}
                onOpenTab={setTab}
              />
            </Card>
          )}

          {tab === "settings" && (
            <SettingsPanel
              year={year}
              profile={profile}
              yearSettings={yearSettings}
              onProfileSave={async (next) => {
                await saveProfile({ ...next, currentYear: year });
                setProfile({ ...next, currentYear: year });
                setStatus("基本設定を保存しました。");
              }}
              onYearSettingsSave={async (next) => {
                await saveYearSettings(year, next);
                setYearSettings(next);
                setStatus(`${year}年の設定を保存しました。`);
              }}
              onCarryForward={handleCarryForward}
              onImported={() => setReloadKey((key) => key + 1)}
              setStatus={setStatus}
            />
          )}
        </div>
      </div>
    </main>
  );
}
