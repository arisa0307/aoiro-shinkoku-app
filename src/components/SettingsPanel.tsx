"use client";

import { useEffect, useState } from "react";
import { OPENING_BALANCE_ACCOUNTS } from "@/lib/accounts";
import { toInt, type ProfileSettings, type YearSettings } from "@/lib/accounting";
import { exportBackup, importBackup } from "@/lib/storage";
import type { BlueDeductionType } from "@/lib/tax";
import { Card, Field, inputClass, MoneyInput, Note, PrimaryButton, Toggle } from "./ui";

export function ProfileFields({
  profile,
  onChange,
}: {
  profile: ProfileSettings;
  onChange: (profile: ProfileSettings) => void;
}) {
  const update = (patch: Partial<ProfileSettings>) => onChange({ ...profile, ...patch });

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
      <Toggle
        checked={profile.isStudent}
        onChange={(isStudent) => update({ isStudent })}
        label="学生（勤労学生控除を使う）"
        hint="合計所得85万円以下で、仕事以外の所得が10万円以下なら27万円の控除を受けられます。年末調整されていない場合は確定申告で申請します。"
      />
      <Toggle
        checked={profile.showDependentBars}
        onChange={(showDependentBars) => update({ showDependentBars })}
        label="扶養のラインを表示"
        hint="親などの扶養に入っている場合にオン。あといくら売上を増やせるかを表示します。"
      />
      {profile.showDependentBars && (
        <>
          <Toggle
            checked={profile.age19to22}
            onChange={(age19to22) => update({ age19to22 })}
            label="その年の12月31日時点で19歳以上23歳未満"
            hint="特定親族特別控除（合計所得123万円まで）と、社会保険の扶養150万円未満の基準を使います。"
          />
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

  const textField = (key: Exclude<keyof typeof draft, "opening">, label: string, hint?: string) => (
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
        <ProfileFields profile={draftProfile} onChange={setDraftProfile} />
        <div className="mt-5">
          <PrimaryButton tone="slate" onClick={() => onProfileSave(draftProfile)}>
            基本設定を保存
          </PrimaryButton>
        </div>
      </Card>

      <Card title={`${year}年の設定`}>
        <div className="space-y-4">
          <p className="text-sm font-semibold text-slate-700">給与（アルバイト・会社員の給料）</p>
          {textField("salary", "給与収入", "源泉徴収票の「支払金額」。複数ある場合は合計")}
          {textField("salaryWithholding", "給与の源泉徴収税額", "源泉徴収票の「源泉徴収税額」")}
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
