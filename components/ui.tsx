import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, InputHTMLAttributes } from "react";

export const fieldClass =
  "w-full rounded-xl border border-[#e4dccb] bg-white px-3 py-2.5 text-[15px] text-[#142033] outline-none focus:border-[#0f172a] focus:ring-2 focus:ring-[#d4af37]/40";

const buttonStyles = {
  primary: "bg-[#0f172a] text-white hover:bg-[#1e293b]",
  gold: "bg-[#d4af37] text-[#0f172a] hover:bg-[#e1c15a]",
  ghost: "border border-[#e4dccb] bg-white text-[#142033] hover:bg-[#faf7f2]",
  danger: "bg-[#fff1f2] text-[#9f1239] hover:bg-[#ffe4e6]",
};

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttonStyles }) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${buttonStyles[variant]} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium text-[#142033]">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-[#5c6b7a]">{hint}</span> : null}
    </label>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={fieldClass} {...props} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={fieldClass} {...props} />;
}

export function TextArea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${fieldClass} min-h-28 resize-y ${className}`} {...props} />;
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center">
      <button className="absolute inset-0 bg-[#0f172a]/50" aria-label="Close dialog" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold text-[#0f172a]">{title}</h2>
          <button className="text-sm text-[#5c6b7a]" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const badgeTones = {
  gold: "bg-[#fbf6e6] text-[#8a6a12]",
  green: "bg-[#ecfdf3] text-[#047857]",
  rose: "bg-[#fff1f2] text-[#be123c]",
  slate: "bg-[#f1f5f9] text-[#334155]",
  sky: "bg-[#e0f2fe] text-[#0369a1]",
};

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: keyof typeof badgeTones }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${badgeTones[tone]}`}>{children}</span>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9a7b22]">{eyebrow}</p> : null}
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#0f172a] sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-[#5c6b7a]">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return <p className="text-sm text-[#5c6b7a]">{label}…</p>;
}

export function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <p className="rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-3 py-2 text-sm text-[#9f1239]">{message}</p>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-[#e6dfd2] bg-white p-4 shadow-[0_1px_0_rgba(15,23,42,0.03)] ${className}`}>{children}</section>;
}
