"use client";

import { useEffect, useState } from "react";
import { OPENING_BALANCE_ACCOUNTS } from "@/lib/accounts";
import { ageStatus, toInt, type ProfileSettings, type YearSettings } from "@/lib/accounting";
import { exportBackup, importBackup } from "@/lib/storage";
import type { BlueDeductionType } from "@/lib/tax";
import { Card, Field, inputClass, MoneyInput, Note, PrimaryButton, Toggle } from "./ui";

export function ProfileFields({
  profile,
  onChange,
  year = profile.currentYear,
}: {
  profile: ProfileSettings;
  onChange: (profile: ProfileSettings) => void;
  year?: number;
}) {
  const update = (patch: Partial<ProfileSettings>) => onChange({ ...profile, ...patch });
  const age = ageStatus(profile, year);

  return (
    <div className="space-y-4">
      <Field
        label="青色申告特別控除"
        hint="2027年分から区分が変わります。75万円は優良な電子帳簿（訂正・削除の履歴が残る会計ソフト）などの条件が加わり、このアプリだけでは満たせません。紙で提出すると、2026年分までは55万円、2027年分からは10万円になります。"
      >
        <select
          className={inputClass}
          value={profile.blueDeductionType}
          onChange={(event) =>
            update({ blueDeductionType: Number(event.target.value) as BlueDeductionType })
          }
        >
          <option value={65}>e-Taxで提出（65万円）</option>
          <option value={55}>紙で提出（2026年分まで55万円、2027年分から10万円）</option>
          <option value={75}>優良な電子帳簿などを使う（2027年分から75万円）</option>
          <option value={10}>簡易な帳簿（10万円）</option>
        </select>
      </Field>
      <Field
        label="生年月日"
        hint={
          age.age === null
            ? "年齢で変わる基準（親の扶養の種類、社会保険の扶養の上限）を自動で判定します。"
            : `${year}年12月31日時点で${age.age}歳。${
                age.is19to22
                  ? "19歳以上23歳未満の基準（特定扶養・特定親族特別控除、社会保険の扶養150万円未満）を使います。"
                  : age.under16
                    ? "16歳未満は親の扶養控除の対象外です。"
                    : "一般の扶養の基準（社会保険の扶養130万円未満）を使います。"
              }`
        }
      >
        <input
          className={inputClass}
          type="date"
          value={profile.birthDate}
          onChange={(event) => update({ birthDate: event.target.value })}
        />
      </Field>
      <Toggle
        checked={profile.isStudent}
        onChange={(isStudent) => update({ isStudent })}
        label="学生（大学・短大・大学院・高専・高校・専修学校など）"
        hint={`勤労学生控除（27万円）を自動で計算します。年齢の制限はなく、その年の12月31日に学生で、合計所得が${
          year >= 2026 ? "89" : year === 2025 ? "85" : "75"
        }万円以下、仕事以外の所得が10万円以下なら使えます。専修学校・各種学校などは学校の証明書が必要です。`}
      />
      <Field
        label="住民税（均等割）がかからない所得の上限"
        hint="住んでいる市区町村で決まっています。東京23区などは45万円です。市区町村のホームページの「住民税が非課税になる人」で確認できます。"
      >
        <select
          className={inputClass}
          value={profile.residentPerCapitaLimit ?? 450_000}
          onChange={(event) => update({ residentPerCapitaLimit: Number(event.target.value) })}
        >
          <option value={450_000}>合計所得45万円以下（多くの市）</option>
          <option value={415_000}>合計所得41万5千円以下</option>
          <option value={380_000}>合計所得38万円以下</option>
        </select>
      </Field>
      <Toggle
        checked={profile.showDependentBars}
        onChange={(showDependentBars) => update({ showDependentBars })}
        label="扶養のラインを表示"
        hint="親などの扶養に入っている場合にオン。あといくら売上を増やせるかを表示します。"
      />
      {profile.showDependentBars && (
        <>
          {!profile.birthDate && (
            <Toggle
              checked={profile.age19to22}
              onChange={(age19to22) => update({ age19to22 })}
              label="その年の12月31日時点で19歳以上23歳未満"
              hint="生年月日を入れると自動で判定します。"
            />
          )}
          <Field
            label="社会保険の扶養の判定方法"
            hint="親の加入先（協会けんぽ・健康保険組合・共済組合など）で違います。わからなければ加入先に確認してください。"
          >
            <select
              className={inputClass}
              value={profile.socialInsuranceBasis}
              onChange={(event) =>
                update({
                  socialInsuranceBasis: event.target.value as ProfileSettings["socialInsuranceBasis"],
                })
              }
            >
              <option value="income">売上 − 経費 で判定</option>
              <option value="revenue">売上（経費を引かない）で判定</option>
            </select>
          </Field>
        </>
      )}
    </div>
  );
}

export default function SettingsPanel({
  year,
  profile,
  yearSettings,
  onProfileSave,
  onYearSettingsSave,
  onCarryForward,
  onImported,
  setStatus,
}: {
  year: number;
  profile: ProfileSettings;
  yearSettings: YearSettings;
  onProfileSave: (profile: ProfileSettings) => Promise<void>;
  onYearSettingsSave: (settings: YearSettings) => Promise<void>;
  onCarryForward: () => Promise<Record<string, number> | null>;
  onImported: () => void;
  setStatus: (message: string) => void;
}) {
  const [draftProfile, setDraftProfile] = useState(profile);
  const toText = (settings: YearSettings) => ({
    salary: String(settings.salary || ""),
    salaryWithholding: String(settings.salaryWithholding || ""),
    salaryMonthlyEstimate: String(settings.salaryMonthlyEstimate || ""),
    commuteMonthly: String(settings.commuteMonthly || ""),
    months: Array.from({ length: 12 }, (_, i) => {
      const value = settings.salaryMonths?.[i];
      return value === null || value === undefined ? "" : String(value);
    }),
    socialInsuranceDeduction: String(settings.socialInsuranceDeduction || ""),
    lifeInsuranceDeduction: String(settings.lifeInsuranceDeduction || ""),
    otherDeductions: String(settings.otherDeductions || ""),
    opening: Object.fromEntries(
      OPENING_BALANCE_ACCOUNTS.map((name) => [
        name,
        String(settings.openingBalances[name] || ""),
      ]),
    ) as Record<string, string>,
  });
  const [draft, setDraft] = useState(toText(yearSettings));

  useEffect(() => setDraftProfile(profile), [profile]);
  useEffect(() => setDraft(toText(yearSettings)), [yearSettings]);

  async function handleSaveYear() {
    await onYearSettingsSave({
      salary: toInt(draft.salary),
      salaryWithholding: toInt(draft.salaryWithholding),
      salaryMonthlyEstimate: toInt(draft.salaryMonthlyEstimate),
      commuteMonthly: toInt(draft.commuteMonthly),
      salaryMonths: draft.months.map((value) => (value === "" ? null : toInt(value))),
      socialInsuranceDeduction: toInt(draft.socialInsuranceDeduction),
      lifeInsuranceDeduction: toInt(draft.lifeInsuranceDeduction),
      otherDeductions: toInt(draft.otherDeductions),
      openingBalances: Object.fromEntries(
        Object.entries(draft.opening)
          .map(([name, value]) => [name, toInt(value)])
          .filter(([, value]) => value !== 0),
      ),
    });
  }

  async function handleCarryForward() {
    const balances = await onCarryForward();
    if (!balances) return;
    setDraft((current) => ({
      ...current,
      opening: Object.fromEntries(
        OPENING_BALANCE_ACCOUNTS.map((name) => [name, String(balances[name] || "")]),
      ) as Record<string, string>,
    }));
    setStatus(`${year - 1}年の期末残高を入れました。確認して「${year}年の設定を保存」を押してください。`);
  }

  async function handleExport() {
    const saved = await exportBackup();
    if (saved) setStatus(`バックアップを保存しました：${saved}`);
  }

  async function handleImport() {
    if (
      !window.confirm(
        "バックアップから戻すと、今のデータはすべて置き換わります（直前の状態は自動で別ファイルに残します）。続けますか？",
      )
    )
      return;
    try {
      const result = await importBackup();
      if (result) {
        setStatus(`バックアップから${result.transactions}件の取引を戻しました。`);
        onImported();
      }
    } catch (error) {
      setStatus(`戻せませんでした: ${error instanceof Error ? error.message : ""}`);
    }
  }

  const textField = (key: Exclude<keyof typeof draft, "opening" | "months">, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <MoneyInput
        value={draft[key]}
        onChange={(value) => setDraft((current) => ({ ...current, [key]: value }))}
      />
    </Field>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="申告の基本設定">
        <ProfileFields profile={draftProfile} onChange={setDraftProfile} year={year} />
        <div className="mt-5">
          <PrimaryButton tone="slate" onClick={() => onProfileSave(draftProfile)}>
            基本設定を保存
          </PrimaryButton>
        </div>
      </Card>

      <Card title={`${year}年の設定`}>
        <div className="space-y-4">
          <p className="text-sm font-semibold text-slate-700">給与（雇用されているバイト・会社員の給料）</p>
          <p className="text-xs leading-5 text-slate-500">
            年の途中は、給与明細の支給額を月ごとに入れ、まだ支給されていない月は「月の見込み額」で補います。
            年明けに源泉徴収票が届いたら、支払金額を入れるとそちらを優先します。
            バイト先が複数ある場合は合計してください。
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {draft.months.map((value, index) => (
              <label key={index} className="block text-xs">
                <span className="text-slate-600">{index + 1}月支給</span>
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                  inputMode="numeric"
                  value={value}
                  placeholder="未入力"
                  onChange={(event) => {
                    const next = [...draft.months];
                    next[index] = event.target.value.replace(/[^\d]/g, "");
                    setDraft((current) => ({ ...current, months: next }));
                  }}
                />
              </label>
            ))}
          </div>
          {textField(
            "salaryMonthlyEstimate",
            "まだ入力していない月の見込み額（月額）",
            "シフトや労働条件通知書から見込む1か月の支給額。交通費は含めない",
          )}
          {textField(
            "commuteMonthly",
            "通勤手当（月額）",
            "所得税はかかりませんが、社会保険の扶養の判定では収入に入ります",
          )}
          {textField(
            "salary",
            "源泉徴収票の支払金額（確定したら）",
            "入れると月ごとの入力より優先します。複数ある場合は合計",
          )}
          {textField("salaryWithholding", "給与の源泉徴収税額", "源泉徴収票の「源泉徴収税額」。年の途中は給与明細の所得税の合計")}
          <p className="pt-2 text-sm font-semibold text-slate-700">所得控除</p>
          {textField(
            "socialInsuranceDeduction",
            "社会保険料控除",
            "自分で払った国民年金・国民健康保険など（給与から引かれた分も含む）",
          )}
          {textField(
            "lifeInsuranceDeduction",
            "生命保険料控除",
            "控除証明書から計算した控除額（一般・介護医療・個人年金それぞれ最大4万円、合計最大12万円）",
          )}
          {textField("otherDeductions", "その他の所得控除", "医療費控除・寄附金控除など")}

          <div className="flex items-center justify-between pt-2">
            <p className="text-sm font-semibold text-slate-700">期首残高（1月1日時点）</p>
            <button type="button" className="text-sm underline" onClick={handleCarryForward}>
              {year - 1}年から引き継ぐ
            </button>
          </div>
          <p className="text-xs leading-5 text-slate-500">
            事業用の口座や現金がない場合は空欄のままで大丈夫です。固定資産は台帳から自動で計算します。
          </p>
          <div className="grid grid-cols-2 gap-3">
            {OPENING_BALANCE_ACCOUNTS.map((name) => (
              <Field key={name} label={name}>
                <MoneyInput
                  value={draft.opening[name] ?? ""}
                  onChange={(value) =>
                    setDraft((current) => ({
                      ...current,
                      opening: { ...current.opening, [name]: value },
                    }))
                  }
                />
              </Field>
            ))}
          </div>
          <PrimaryButton tone="slate" onClick={handleSaveYear}>
            {year}年の設定を保存
          </PrimaryButton>
        </div>
      </Card>

      <Card title="バックアップ" className="lg:col-span-2">
        <Note>
          データはこのパソコンの中だけに保存されます。パソコンの故障に備えて、ときどきバックアップをUSBメモリやクラウドに保存してください。
          帳簿は申告期限から7年間の保存が必要です。
        </Note>
        <div className="mt-4 flex flex-wrap gap-3">
          <PrimaryButton tone="white" onClick={handleExport}>
            バックアップを保存
          </PrimaryButton>
          <PrimaryButton tone="white" onClick={handleImport}>
            バックアップから戻す
          </PrimaryButton>
        </div>
      </Card>
    </div>
  );
}
