"use client";

import { useState } from "react";
import { FIXED_ASSET_ACCOUNTS, PAYMENT_ACCOUNTS } from "@/lib/accounts";
import { createId, toInt, yen } from "@/lib/accounting";
import {
  depreciationForYear,
  METHOD_LABELS,
  rateLabel,
  STRAIGHT_LINE_RATES,
  suggestedMethod,
  type DepreciationMethod,
  type FixedAsset,
} from "@/lib/depreciation";
import { deleteAsset, saveAsset } from "@/lib/storage";
import { Field, inputClass, MoneyInput, Note, PrimaryButton } from "./ui";

const emptyForm = {
  id: "",
  name: "",
  account: "工具器具備品",
  acquired_on: "",
  cost: "",
  useful_life: "4",
  method: "straight_line" as DepreciationMethod,
  business_ratio: "100",
  payment_account: "事業主借",
  memo: "",
};

export default function AssetsPanel({
  year,
  assets,
  onChange,
  hasLegacyDepreciation,
  setStatus,
}: {
  year: number;
  assets: FixedAsset[];
  onChange: (assets: FixedAsset[]) => void;
  hasLegacyDepreciation: boolean;
  setStatus: (message: string) => void;
}) {
  const [form, setForm] = useState(emptyForm);
  const update = (patch: Partial<typeof emptyForm>) => setForm((f) => ({ ...f, ...patch }));
  const cost = toInt(form.cost);

  const smallFullTotal = assets
    .filter((asset) => asset.method === "small_full" && asset.acquired_on.startsWith(String(year)))
    .reduce((sum, asset) => sum + asset.cost, 0);

  async function handleSave() {
    if (!form.name.trim() || !form.acquired_on || cost <= 0) {
      setStatus("資産名・使い始めた日・取得価額を入力してください。");
      return;
    }
    if (form.method === "small_full" && cost >= 300_000) {
      setStatus("少額減価償却資産の特例は30万円未満の資産だけが対象です。");
      return;
    }
    if (form.method === "lump_sum" && cost >= 200_000) {
      setStatus("一括償却資産は20万円未満の資産だけが対象です。");
      return;
    }
    if (cost < 100_000) {
      setStatus("10万円未満のものは固定資産ではなく、経費（消耗品費）として入力してください。");
      return;
    }

    const asset: FixedAsset = {
      id: form.id || createId(),
      name: form.name.trim(),
      account: form.account,
      acquired_on: form.acquired_on,
      cost,
      useful_life: toInt(form.useful_life) || 4,
      method: form.method,
      business_ratio: Math.min(100, Math.max(0, toInt(form.business_ratio))),
      payment_account: form.payment_account,
      memo: form.memo || null,
    };

    try {
      await saveAsset(asset);
      onChange([...assets.filter((item) => item.id !== asset.id), asset]);
      setForm(emptyForm);
      setStatus("固定資産を保存しました。");
    } catch (error) {
      setStatus(`保存に失敗しました: ${error instanceof Error ? error.message : ""}`);
    }
  }

  async function handleDelete(asset: FixedAsset) {
    if (!window.confirm(`「${asset.name}」を固定資産台帳から削除しますか？`)) return;
    await deleteAsset(asset.id);
    onChange(assets.filter((item) => item.id !== asset.id));
    setStatus("削除しました。");
  }

  function handleEdit(asset: FixedAsset) {
    setForm({
      id: asset.id,
      name: asset.name,
      account: asset.account,
      acquired_on: asset.acquired_on,
      cost: String(asset.cost),
      useful_life: String(asset.useful_life),
      method: asset.method,
      business_ratio: String(asset.business_ratio),
      payment_account: asset.payment_account,
      memo: asset.memo ?? "",
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
      <div className="space-y-4">
        <h3 className="text-lg font-bold">{form.id ? "固定資産を編集" : "固定資産を登録"}</h3>
        <Field label="資産名">
          <input
            className={inputClass}
            value={form.name}
            onChange={(event) => update({ name: event.target.value })}
            placeholder="例：ノートパソコン"
          />
        </Field>
        <Field label="事業に使い始めた日">
          <input
            className={inputClass}
            type="date"
            value={form.acquired_on}
            onChange={(event) => update({ acquired_on: event.target.value })}
          />
        </Field>
        <Field label="取得価額（税込）">
          <MoneyInput
            value={form.cost}
            onChange={(value) =>
              update({
                cost: value,
                method: form.id ? form.method : suggestedMethod(toInt(value)),
              })
            }
            placeholder="例：198000"
          />
        </Field>
        <Field
          label="償却方法"
          hint="10万円以上30万円未満なら、青色申告では取得した年に全額を経費にできます（年300万円まで）。扶養の範囲に収めたい場合は、3年に分ける一括償却や定額法の方が調整しやすいこともあります。"
        >
          <select
            className={inputClass}
            value={form.method}
            onChange={(event) => update({ method: event.target.value as DepreciationMethod })}
          >
            {(Object.keys(METHOD_LABELS) as DepreciationMethod[]).map((method) => (
              <option key={method} value={method}>
                {METHOD_LABELS[method]}
              </option>
            ))}
          </select>
        </Field>
        {form.method === "straight_line" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="科目">
              <select
                className={inputClass}
                value={form.account}
                onChange={(event) => update({ account: event.target.value })}
              >
                {FIXED_ASSET_ACCOUNTS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </Field>
            <Field label="耐用年数" hint="パソコン4年、スマホ・カメラ5年など">
              <select
                className={inputClass}
                value={form.useful_life}
                onChange={(event) => update({ useful_life: event.target.value })}
              >
                {Object.keys(STRAIGHT_LINE_RATES).map((life) => (
                  <option key={life} value={life}>
                    {life}年
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        <Field label="事業で使う割合（%）">
          <MoneyInput
            value={form.business_ratio}
            onChange={(value) => update({ business_ratio: value })}
          />
        </Field>
        <Field
          label="購入代金の支払元"
          hint="使い始めた年の帳簿に、購入の仕訳を自動で入れます。"
        >
          <select
            className={inputClass}
            value={form.payment_account}
            onChange={(event) => update({ payment_account: event.target.value })}
          >
            {PAYMENT_ACCOUNTS.map((account) => (
              <option key={account.name} value={account.name}>
                {account.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex gap-3">
          <PrimaryButton onClick={handleSave}>保存</PrimaryButton>
          {form.id && (
            <PrimaryButton tone="white" onClick={() => setForm(emptyForm)}>
              やめる
            </PrimaryButton>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {hasLegacyDepreciation && (
          <Note tone="amber">
            {year}年分に、旧バージョンで手入力した減価償却費があります。
            資産を固定資産台帳に登録したら、仕訳帳から旧い減価償却費の行を削除してください（二重に計上されます）。
          </Note>
        )}
        {smallFullTotal > 3_000_000 && (
          <Note tone="red">
            少額減価償却資産の特例は年300万円までです。{year}年の合計が{yen(smallFullTotal)}になっています。
          </Note>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                {["資産名", "使用開始", "取得価額", "方法", `${year}年の償却費`, "経費になる額", "期末の残高", ""].map(
                  (label) => (
                    <th key={label} className="border-b border-slate-200 px-3 py-3">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {assets.map((asset) => {
                const row = depreciationForYear(asset, year);
                return (
                  <tr key={asset.id}>
                    <td className="min-w-[8rem] border-b border-slate-100 px-3 py-3">{asset.name}</td>
                    <td className="whitespace-nowrap border-b border-slate-100 px-3 py-3">{asset.acquired_on}</td>
                    <td className="border-b border-slate-100 px-3 py-3">{yen(asset.cost)}</td>
                    <td className="border-b border-slate-100 px-3 py-3">
                      {asset.method === "straight_line"
                        ? `定額法 ${asset.useful_life}年（${rateLabel(asset)}）`
                        : METHOD_LABELS[asset.method].split("（")[0]}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3">
                      {row ? yen(row.depreciation) : "-"}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3">
                      {row ? `${yen(row.deductible)}（${asset.business_ratio}%）` : "-"}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3">
                      {row ? yen(row.closingBookValue) : "-"}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        className="mr-3 text-xs underline"
                        onClick={() => handleEdit(asset)}
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        className="text-xs text-red-600 underline"
                        onClick={() => handleDelete(asset)}
                      >
                        削除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {assets.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">
              10万円以上のパソコンなどを買ったら、ここに登録します。
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
