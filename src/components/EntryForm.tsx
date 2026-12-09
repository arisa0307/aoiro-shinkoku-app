"use client";

import { useMemo, useState } from "react";
import {
  ACCOUNTS,
  DEPOSIT_ACCOUNTS,
  EXPENSE_ACCOUNTS,
  getAccount,
  PAYMENT_ACCOUNTS,
} from "@/lib/accounts";
import {
  buildExpenseEntries,
  buildIncomeEntries,
  buildJournalFormEntries,
  calculateIncome,
  isBalanced,
  toInt,
  yen,
  type TransactionKind,
  type TransactionWithEntries,
} from "@/lib/accounting";
import {
  saveCounterparties,
  saveTransaction,
  type CounterpartyMemory,
} from "@/lib/storage";
import { Field, inputClass, MoneyInput, PrimaryButton, SegmentButtons } from "./ui";

type Props = {
  year: number;
  counterparties: CounterpartyMemory;
  onCounterpartiesChange: (memory: CounterpartyMemory) => void;
  onSaved: (transaction: TransactionWithEntries) => void;
  setStatus: (message: string) => void;
};

function defaultDate(year: number) {
  const today = new Date();
  const local = new Date(today.getTime() - today.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
  return local.startsWith(String(year)) ? local : `${year}-12-31`;
}

export default function EntryForm({
  year,
  counterparties,
  onCounterpartiesChange,
  onSaved,
  setStatus,
}: Props) {
  const [kind, setKind] = useState<TransactionKind>("income");
  const [date, setDate] = useState(defaultDate(year));
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");

  // 売上
  const [counterparty, setCounterparty] = useState("");
  const [incomeAccount, setIncomeAccount] = useState<"売上高" | "雑収入">("売上高");
  const [amountMode, setAmountMode] = useState<"net" | "gross">("net");
  const [withholdingEnabled, setWithholdingEnabled] = useState(true);
  const [withholdingOverride, setWithholdingOverride] = useState("");
  const [depositAccount, setDepositAccount] = useState("普通預金");

  // 経費
  const [expenseAccount, setExpenseAccount] = useState("旅費交通費");
  const [paymentAccount, setPaymentAccount] = useState("事業主借");
  const [businessRatio, setBusinessRatio] = useState("100");

  // 振替
  const [debitAccount, setDebitAccount] = useState("普通預金");
  const [creditAccount, setCreditAccount] = useState("売掛金");

  const numericAmount = toInt(amount);
  const incomeForm = {
    date,
    counterparty,
    account: incomeAccount,
    amountMode,
    amount: numericAmount,
    withholdingEnabled,
    withholdingOverride: withholdingOverride === "" ? null : toInt(withholdingOverride),
    depositAccount,
    description,
  };
  const incomeResult = calculateIncome(incomeForm);

  const entries = useMemo(() => {
    if (kind === "income") return buildIncomeEntries(incomeForm);
    if (kind === "expense")
      return buildExpenseEntries({
        date,
        account: expenseAccount,
        amount: numericAmount,
        paymentAccount,
        businessRatio: toInt(businessRatio),
        description,
      });
    return buildJournalFormEntries({
      date,
      debitAccount,
      creditAccount,
      amount: numericAmount,
      description,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    kind,
    date,
    numericAmount,
    counterparty,
    incomeAccount,
    amountMode,
    withholdingEnabled,
    withholdingOverride,
    depositAccount,
    expenseAccount,
    paymentAccount,
    businessRatio,
    debitAccount,
    creditAccount,
    description,
  ]);

  function chooseCounterparty(name: string) {
    setCounterparty(name);
    const memory = counterparties[name];
    if (memory) {
      setWithholdingEnabled(memory.withholding);
      setDepositAccount(memory.depositAccount);
    }
  }

  async function handleSave() {
    if (!date.startsWith(String(year))) {
      setStatus(`${year}年の日付を入力してください（別の年は上の年分を切り替えてから入力します）。`);
      return;
    }
    if (numericAmount <= 0 || !isBalanced(entries)) {
      setStatus("1円以上の金額を入力してください。振替は借方と貸方に別の科目を選んでください。");
      return;
    }

    setStatus("保存中...");
    try {
      const saved = await saveTransaction({
        date,
        kind,
        description: description.trim(),
        inputAmount: numericAmount,
        counterparty: kind === "income" ? counterparty.trim() : undefined,
        withholding: kind === "income" ? incomeResult.withholding : 0,
        meta:
          kind === "expense"
            ? { businessRatio: toInt(businessRatio) }
            : kind === "income"
              ? { amountMode }
              : undefined,
        entries,
      });

      if (kind === "income" && counterparty.trim()) {
        const next = {
          ...counterparties,
          [counterparty.trim()]: { withholding: withholdingEnabled, depositAccount },
        };
        onCounterpartiesChange(next);
        await saveCounterparties(next);
      }

      onSaved(saved);
      setAmount("");
      setDescription("");
      setWithholdingOverride("");
      setStatus("保存しました。");
    } catch (error) {
      setStatus(
        `保存に失敗しました: ${error instanceof Error ? error.message : "不明なエラー"}`,
      );
    }
  }

  const accountHint = getAccount(expenseAccount)?.hint;

  return (
    <div>
      <SegmentButtons
        options={[
          { value: "income", label: "売上" },
          { value: "expense", label: "経費" },
          { value: "journal", label: "振替（その他）" },
        ]}
        value={kind}
        onChange={setKind}
      />

      <div className="mt-5 space-y-4">
        <Field label="日付">
          <input
            className={inputClass}
            type="date"
            value={date}
            min={`${year}-01-01`}
            max={`${year}-12-31`}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>

        {kind === "income" && (
          <>
            <Field label="取引先" hint="前回と同じ取引先なら、源泉徴収と入金先を自動で入れます。">
              <input
                className={inputClass}
                list="counterparty-list"
                value={counterparty}
                onChange={(event) => chooseCounterparty(event.target.value)}
                placeholder="例：株式会社〇〇"
              />
              <datalist id="counterparty-list">
                {Object.keys(counterparties).map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </Field>
            <Field label="科目">
              <select
                className={inputClass}
                value={incomeAccount}
                onChange={(event) =>
                  setIncomeAccount(event.target.value as "売上高" | "雑収入")
                }
              >
                <option value="売上高">売上高（仕事の報酬）</option>
                <option value="雑収入">雑収入（本業以外の事業の収入）</option>
              </select>
            </Field>
            <label className="flex items-center gap-3 text-sm font-medium">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={withholdingEnabled}
                onChange={(event) => setWithholdingEnabled(event.target.checked)}
              />
              源泉徴収されている（支払調書や明細に源泉徴収税額がある）
            </label>
            {withholdingEnabled && (
              <SegmentButtons
                options={[
                  { value: "net", label: "振込額で入力" },
                  { value: "gross", label: "請求額で入力" },
                ]}
                value={amountMode}
                onChange={setAmountMode}
              />
            )}
          </>
        )}

        {kind === "expense" && (
          <Field label="勘定科目" hint={accountHint}>
            <select
              className={inputClass}
              value={expenseAccount}
              onChange={(event) => setExpenseAccount(event.target.value)}
            >
              {EXPENSE_ACCOUNTS.map((account) => (
                <option key={account.name} value={account.name}>
                  {account.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        {kind === "journal" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="借方（増える資産・経費）">
              <select
                className={inputClass}
                value={debitAccount}
                onChange={(event) => setDebitAccount(event.target.value)}
              >
                {ACCOUNTS.map((account) => (
                  <option key={account.name}>{account.name}</option>
                ))}
              </select>
            </Field>
            <Field label="貸方（減る資産・収益）">
              <select
                className={inputClass}
                value={creditAccount}
                onChange={(event) => setCreditAccount(event.target.value)}
              >
                {ACCOUNTS.map((account) => (
                  <option key={account.name}>{account.name}</option>
                ))}
              </select>
            </Field>
          </div>
        )}

        <Field
          label={
            kind === "income"
              ? !withholdingEnabled
                ? "金額"
                : amountMode === "net"
                  ? "振込額（実際に入金された額）"
                  : "請求額（源泉徴収される前の額）"
              : "金額"
          }
        >
          <MoneyInput value={amount} onChange={setAmount} placeholder="例：100000" />
        </Field>

        {kind === "income" && withholdingEnabled && (
          <Field
            label="源泉徴収税額"
            hint={`自動計算：${yen(incomeResult.withholding)}（100万円以下は10.21%、超える部分は20.42%）。支払調書と違うときだけ入力してください。`}
          >
            <MoneyInput
              value={withholdingOverride}
              onChange={setWithholdingOverride}
              placeholder="自動計算"
            />
          </Field>
        )}

        {kind === "income" && (
          <Field label="入金先">
            <select
              className={inputClass}
              value={depositAccount}
              onChange={(event) => setDepositAccount(event.target.value)}
            >
              {DEPOSIT_ACCOUNTS.map((account) => (
                <option key={account.name} value={account.name}>
                  {account.label}
                </option>
              ))}
            </select>
          </Field>
        )}

        {kind === "expense" && (
          <>
            <Field label="支払元">
              <select
                className={inputClass}
                value={paymentAccount}
                onChange={(event) => setPaymentAccount(event.target.value)}
              >
                {PAYMENT_ACCOUNTS.map((account) => (
                  <option key={account.name} value={account.name}>
                    {account.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="事業で使う割合（%）"
              hint="スマホ代や家賃など私用と共用のものは、仕事で使う割合だけを経費にします（家事按分）。"
            >
              <MoneyInput value={businessRatio} onChange={setBusinessRatio} />
            </Field>
          </>
        )}

        <Field label="摘要">
          <input
            className={inputClass}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={kind === "expense" ? "例：長崎〜諫早 往復" : "例：11月分報酬"}
          />
        </Field>
      </div>

      <div className="mt-6 rounded-2xl bg-slate-50 p-4">
        <h3 className="font-semibold">この仕訳になります</h3>
        <p className="mt-1 text-xs text-slate-500">帳簿の書き方です。アプリが自動で作るので、確認だけで大丈夫です。</p>
        <div className="mt-3 space-y-2 text-sm">
          {entries.length === 0 && <p className="text-slate-500">金額を入力してください。</p>}
          {entries.map((entry, index) => (
            <div
              key={`${entry.side}-${entry.account_name}-${index}`}
              className="flex items-center justify-between gap-3"
            >
              <span>
                {entry.side === "debit" ? "借方" : "貸方"}：{entry.account_name}
              </span>
              <span className="font-semibold">{yen(entry.amount)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <PrimaryButton onClick={handleSave}>保存</PrimaryButton>
      </div>
    </div>
  );
}
