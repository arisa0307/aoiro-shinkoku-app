"use client";

import { useMemo, useState } from "react";
import { KIND_LABELS, yen, type TransactionWithEntries } from "@/lib/accounting";
import { saveTextFile } from "@/lib/storage";
import { PrimaryButton } from "./ui";

function rowsOf(transaction: TransactionWithEntries) {
  const debits = transaction.journal_entries.filter((entry) => entry.side === "debit");
  const credits = transaction.journal_entries.filter((entry) => entry.side === "credit");
  const count = Math.max(debits.length, credits.length);
  return Array.from({ length: count }, (_, index) => ({
    debit: debits[index],
    credit: credits[index],
    first: index === 0,
  }));
}

function labelOf(transaction: TransactionWithEntries) {
  const parts = [transaction.counterparty, transaction.description].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : KIND_LABELS[transaction.preset_type] ?? "";
}

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function JournalTable({
  year,
  transactions,
  onDelete,
  setStatus,
}: {
  year: number;
  transactions: TransactionWithEntries[];
  onDelete: (transaction: TransactionWithEntries) => void;
  setStatus: (message: string) => void;
}) {
  const [monthFilter, setMonthFilter] = useState("all");

  const sorted = useMemo(
    () => [...transactions].sort((a, b) => b.date.localeCompare(a.date)),
    [transactions],
  );
  const filtered =
    monthFilter === "all"
      ? sorted
      : sorted.filter((transaction) => transaction.date.startsWith(monthFilter));
  const months = Array.from(new Set(sorted.map((t) => t.date.slice(0, 7)))).sort().reverse();

  async function handleExportCsv() {
    const header = ["日付", "借方科目", "借方金額", "貸方科目", "貸方金額", "摘要"];
    const lines = [header.join(",")];
    for (const transaction of [...sorted].reverse()) {
      for (const row of rowsOf(transaction)) {
        lines.push(
          [
            transaction.date,
            row.debit?.account_name ?? "",
            row.debit?.amount ?? "",
            row.credit?.account_name ?? "",
            row.credit?.amount ?? "",
            row.first ? labelOf(transaction) : "",
          ]
            .map(csvCell)
            .join(","),
        );
      }
    }
    // Excelで文字化けしないようにBOM付きのUTF-8にする
    const saved = await saveTextFile(`仕訳帳-${year}.csv`, `﻿${lines.join("\r\n")}\r\n`);
    if (saved) setStatus(`仕訳帳を書き出しました：${saved}`);
  }

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <select
          className="rounded-xl border border-slate-300 px-4 py-2"
          value={monthFilter}
          onChange={(event) => setMonthFilter(event.target.value)}
        >
          <option value="all">すべての月</option>
          {months.map((month) => (
            <option key={month} value={month}>
              {month}
            </option>
          ))}
        </select>
        <PrimaryButton tone="white" onClick={handleExportCsv}>
          CSVで書き出す
        </PrimaryButton>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-slate-500">
              {["日付", "借方科目", "借方金額", "貸方科目", "貸方金額", "摘要", ""].map(
                (label) => (
                  <th key={label} className="border-b border-slate-200 px-3 py-3">
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.map((transaction) =>
              rowsOf(transaction).map((row, index) => (
                <tr
                  key={`${transaction.id}-${index}`}
                  className={transaction.virtual ? "bg-slate-50 text-slate-500" : ""}
                >
                  <td className="whitespace-nowrap border-b border-slate-100 px-3 py-3">
                    {row.first ? transaction.date : ""}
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
                    {row.first ? labelOf(transaction) : ""}
                  </td>
                  <td className="whitespace-nowrap border-b border-slate-100 px-3 py-3 text-right">
                    {row.first && !transaction.virtual && (
                      <button
                        type="button"
                        className="text-xs text-red-600 underline"
                        onClick={() => onDelete(transaction)}
                      >
                        削除
                      </button>
                    )}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-500">まだ仕訳がありません。</p>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        灰色の行は固定資産台帳から自動で作った仕訳です。直すときは固定資産タブで編集してください。
      </p>
    </div>
  );
}
