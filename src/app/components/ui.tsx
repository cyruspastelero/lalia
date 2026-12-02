import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-paper hover:opacity-85",
  secondary: "border border-line bg-paper text-ink hover:bg-wash",
  ghost: "text-muted hover:bg-wash hover:text-ink",
  danger: "border border-line text-danger hover:bg-wash",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md";
}

export function Button({ variant = "secondary", size = "md", className = "", ...props }: ButtonProps) {
  const sizing = size === "sm" ? "h-7 px-2.5 text-[12.5px]" : "h-8 px-3.5 text-[13px]";
  return (
    <button
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium transition-[background-color,opacity] disabled:pointer-events-none disabled:opacity-40 ${sizing} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors disabled:opacity-40 ${checked ? "bg-ink" : "bg-line"}`}
    >
      <span
        className={`absolute top-[3px] left-[3px] size-4 rounded-full bg-paper shadow-sm transition-transform ${checked ? "translate-x-4" : ""}`}
      />
    </button>
  );
}

export function TextInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`h-8 rounded-md border border-line bg-paper px-2.5 text-[13px] text-ink placeholder:text-faint focus:border-ink focus:outline-none ${className}`}
      spellCheck={false}
      autoComplete="off"
      {...props}
    />
  );
}

export function Select({ className = "", children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`h-8 rounded-md border border-line bg-paper pr-7 pl-2.5 text-[13px] text-ink focus:border-ink focus:outline-none ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

interface SectionProps {
  id?: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}

/** A titled group of settings rows separated by hairlines. */
export function Section({ id, title, description, children }: SectionProps) {
  return (
    <section id={id} className="scroll-mt-6 pb-10">
      <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
      {description && <p className="mt-1 max-w-[56ch] text-[13px] text-muted">{description}</p>}
      <div className="mt-3 divide-y divide-line border-y border-line">{children}</div>
    </section>
  );
}

interface RowProps {
  label: string;
  hint?: ReactNode;
  children?: ReactNode;
  stacked?: boolean;
}

export function Row({ label, hint, children, stacked }: RowProps) {
  return (
    <div className={`py-3.5 ${stacked ? "space-y-2.5" : "flex items-center justify-between gap-6"}`}>
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 max-w-[52ch] text-[12.5px] text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Keycap({ children, pressed = false, size = "md" }: { children: ReactNode; pressed?: boolean; size?: "md" | "xl" }) {
  const sizing = size === "xl" ? "h-[88px] min-w-[88px] rounded-[18px] px-5 text-[26px]" : "h-6 min-w-6 rounded-[5px] px-1.5 text-[11.5px]";
  const lift = size === "xl" ? 5 : 2;
  return (
    <kbd
      className={`inline-flex items-center justify-center border border-line bg-paper font-mono font-medium text-ink transition-[transform,box-shadow] duration-100 ${sizing}`}
      style={{
        transform: pressed ? `translateY(${lift}px)` : "none",
        boxShadow: pressed ? "0 0 0 var(--color-line)" : `0 ${lift}px 0 var(--color-line)`,
      }}
    >
      {children}
    </kbd>
  );
}

export function Mark({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g stroke="currentColor" strokeWidth="11" strokeLinecap="round" fill="none">
        <path d="M31 20 L70 80" />
        <path d="M50 51 L42.5 62.5" />
      </g>
      <circle cx="32.8" cy="77.3" r="5.5" fill="currentColor" />
    </svg>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "danger"; children: ReactNode }) {
  return (
    <div className={`rounded-md border px-3 py-2.5 text-[13px] ${tone === "danger" ? "border-danger/40 text-danger" : "border-line text-muted"}`}>
      {children}
    </div>
  );
}

export function formatBytes(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

export const HOLD_KEY_NAMES = { fn: "fn", RightOption: "right ⌥", RightCommand: "right ⌘", RightControl: "right ⌃" } as const;
