import type { ReactNode } from "react";

export const inputClass =
  "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 disabled:bg-slate-100";

export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl bg-white p-5 shadow-sm ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {title && <h2 className="text-xl font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs leading-5 text-slate-500">{hint}</span>}
    </label>
  );
}

export function MoneyInput({
  value,
  onChange,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <input
      className={inputClass}
      inputMode="numeric"
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ""))}
    />
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 p-4">
      <input
        type="checkbox"
        className="mt-1 h-4 w-4"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-1 block text-xs leading-5 text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function SegmentButtons<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`rounded-2xl border px-4 py-2 text-sm font-semibold ${
            value === option.value
              ? "border-slate-950 bg-slate-950 text-white"
              : "border-slate-200 bg-white text-slate-700"
          }`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  tone = "emerald",
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  tone?: "emerald" | "slate" | "white";
  disabled?: boolean;
}) {
  const tones = {
    emerald: "bg-emerald-600 text-white hover:bg-emerald-700",
    slate: "bg-slate-950 text-white hover:bg-slate-800",
    white: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
  };
  return (
    <button
      type="button"
      disabled={disabled}
      className={`rounded-xl px-5 py-3 font-semibold disabled:opacity-40 ${tones[tone]}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Note({
  children,
  tone = "slate",
}: {
  children: ReactNode;
  tone?: "slate" | "amber" | "red" | "emerald";
}) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    amber: "bg-amber-50 text-amber-900",
    red: "bg-red-50 text-red-800",
    emerald: "bg-emerald-50 text-emerald-900",
  };
  return (
    <div className={`rounded-2xl p-4 text-sm leading-6 ${tones[tone]}`}>{children}</div>
  );
}
