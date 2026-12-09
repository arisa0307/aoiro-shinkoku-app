"use client";

import { useMemo, useState } from "react";
import { ACCOUNTS, categoryOf } from "@/lib/accounts";
import { yen, type Statements, type TransactionWithEntries } from "@/lib/accounting";
import { printToPdf } from "@/lib/storage";
import { PrimaryButton } from "./ui";

type LedgerRow = {
  date: string;
  counterAccount: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
};

function describe(transaction: TransactionWithEntries) {
  return [transaction.counterparty, transaction.description].filter(Boolean).join(" ");
}

// 総勘定元帳：科目ごとに仕訳を並べ、相手科目と残高をつける
export function buildLedger(
  account: string,
  transactions: TransactionWithEntries[],
  opening: number,
) {
  const debitNormal = ["asset", "expense"].includes(categoryOf(account));
  const sorted = [...transactions].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );

  let balance = opening;
  const rows: LedgerRow[] = [];
  for (const transaction of sorted) {
    for (const entry of transaction.journal_entries) {
      if (entry.account_name !== account) continue;
      const others = transaction.journal_entries.filter(
        (other) => other.side !== entry.side,
      );
      const counterAccount = others.length === 1 ? others[0].account_name : "諸口";
      const debit = entry.side === "debit" ? entry.amount : 0;
      const credit = entry.side === "credit" ? entry.amount : 0;
      balance += debitNormal ? debit - credit : credit - debit;
      rows.push({
        date: transaction.date,
        counterAccount,
        description: describe(transaction),
        debit,
        credit,
        balance,
      });
    }
  }
  return rows;
}

// 決算書2ページ目：月別の売上（収入）金額と雑収入
export function monthlyRevenue(transactions: TransactionWithEntries[]) {
  const months = Array.from({ length: 12 }, () => ({ sales: 0, misc: 0 }));
  for (const transaction of transactions) {
    const month = Number(transaction.date.slice(5, 7)) - 1;
    for (const entry of transaction.journal_entries) {
      const sign = entry.side === "credit" ? 1 : -1;
      if (entry.account_name === "売上高") months[month].sales += sign * entry.amount;
      if (entry.account_name === "雑収入") months[month].misc += sign * entry.amount;
    }
  }
  return months;
}

export default function LedgerPanel({
  year,
  statements,
  setStatus,
}: {
  year: number;
  statements: Statements;
  setStatus: (message: string) => void;
}) {
  const used = useMemo(() => {
    const names = new Set<string>();
    for (const transaction of statements.allTransactions) {
      for (const entry of transaction.journal_entries) names.add(entry.account_name);
    }
    for (const [name, value] of Object.entries(statements.assetOpening)) if (value) names.add(name);
    for (const [name, value] of Object.entries(statements.liabilityOpening)) if (value) names.add(name);
    const order = ACCOUNTS.map((account) => account.name);
    return Array.from(names).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }, [statements]);

  const [selected, setSelected] = useState<string>("all");
  const months = monthlyRevenue(statements.allTransactions);
  const salesTotal = months.reduce((sum, month) => sum + month.sales, 0);
  const miscTotal = months.reduce((sum, month) => sum + month.misc, 0);

  const openingOf = (account: string) =>
    statements.assetOpening[account] ?? statements.liabilityOpening[account] ?? 0;

  const accountsToShow = selected === "all" ? used : [selected];

  async function handlePdf() {
    const saved = await printToPdf(`総勘定元帳-${year}.pdf`);
    if (saved) setStatus(`PDFを保存しました：${saved}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <select
          className="rounded-xl border border-slate-300 px-4 py-2"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="all">すべての科目</option>
          {used.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <PrimaryButton tone="slate" onClick={handlePdf}>
          PDFで保存
        </PrimaryButton>
      </div>

      {selected === "all" && (
        <section className="rounded-3xl border border-slate-200 p-5 print:break-inside-avoid">
          <h3 className="text-lg font-bold">月別の売上（収入）金額（決算書2ページ目）</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="border-b border-slate-200 px-3 py-2">月</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-right">売上（収入）金額</th>
                </tr>
              </thead>
              <tbody>
                {months.map((month, index) => (
                  <tr key={index}>
                    <td className="border-b border-slate-100 px-3 py-2">{index + 1}月</td>
                    <td className="border-b border-slate-100 px-3 py-2 text-right">
                      {month.sales ? yen(month.sales) : ""}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="border-b border-slate-100 px-3 py-2">雑収入</td>
                  <td className="border-b border-slate-100 px-3 py-2 text-right">
                    {miscTotal ? yen(miscTotal) : ""}
                  </td>
                </tr>
                <tr className="font-bold">
                  <td className="px-3 py-2">計</td>
                  <td className="px-3 py-2 text-right">{yen(salesTotal + miscTotal)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {accountsToShow.map((account) => {
        const opening = openingOf(account);
        const rows = buildLedger(account, statements.allTransactions, opening);
        const isBalanceSheet = ["asset", "liability", "equity"].includes(categoryOf(account));
        return (
          <section
            key={account}
            className="rounded-3xl border border-slate-200 p-5 print:break-inside-avoid"
          >
            <h3 className="text-lg font-bold">{account}</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="text-left text-slate-500">
                    {["日付", "相手科目", "摘要", "借方", "貸方", "残高"].map((label) => (
                      <th
                        key={label}
                        className={`border-b border-slate-200 px-3 py-2 ${
                          ["借方", "貸方", "残高"].includes(label) ? "text-right" : ""
                        }`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {isBalanceSheet && (
                    <tr className="text-slate-500">
                      <td className="whitespace-nowrap border-b border-slate-100 px-3 py-2">
                        {year}-01-01
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2">前期繰越</td>
                      <td className="border-b border-slate-100 px-3 py-2" />
                      <td className="border-b border-slate-100 px-3 py-2" />
                      <td className="border-b border-slate-100 px-3 py-2" />
                      <td className="border-b border-slate-100 px-3 py-2 text-right">
                        {yen(opening)}
                      </td>
                    </tr>
                  )}
                  {rows.map((row, index) => (
                    <tr key={index}>
                      <td className="whitespace-nowrap border-b border-slate-100 px-3 py-2">
                        {row.date}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2">{row.counterAccount}</td>
                      <td className="border-b border-slate-100 px-3 py-2">{row.description}</td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right">
                        {row.debit ? yen(row.debit) : ""}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right">
                        {row.credit ? yen(row.credit) : ""}
                      </td>
                      <td className="border-b border-slate-100 px-3 py-2 text-right">
                        {yen(row.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {used.length === 0 && (
        <p className="py-10 text-center text-sm text-slate-500">まだ仕訳がありません。</p>
      )}
    </div>
  );
}
