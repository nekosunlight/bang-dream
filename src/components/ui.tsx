"use client";

import { Info, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANT: Record<Variant, string> = {
  primary: "bg-violet text-on-violet font-semibold hover:bg-violet-deep hover:text-white",
  secondary: "border border-line bg-raised hover:border-soft",
  ghost: "text-soft hover:bg-raised hover:text-ink",
  danger: "border border-line text-danger hover:border-danger",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; icon?: LucideIcon }

export function Button({ variant = "secondary", icon: Icon, className = "", children, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} className={`inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-control px-3.5 py-1.5 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11 ${VARIANT[variant]} ${className}`}>
      {Icon && <Icon size={18} aria-hidden />}{children}
    </button>
  );
}

export function IconButton({ label, icon: Icon, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={`grid size-9 shrink-0 place-items-center rounded-control text-soft hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 pointer-coarse:size-11 ${className}`}>
      <Icon size={18} aria-hidden />
    </button>
  );
}

export function Panel({ title, tip, actions, children, className = "" }: { title?: string; tip?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={title ? id : undefined} className={`panel min-w-0 p-4 sm:p-5 ${className}`}>
      {title && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-1.5">
            <h2 id={id} className="text-lg font-semibold">{title}</h2>
            {tip && <Tip text={tip} />}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Explanation that opens on hover, focus or tap. */
export function Tip({ text }: { text: string }) {
  const id = useId();
  return (
    <span className="group relative inline-flex">
      <button type="button" aria-label="More information" aria-describedby={id} className="grid size-7 place-items-center rounded-control text-soft hover:text-ink"><Info size={16} aria-hidden /></button>
      <span id={id} role="tooltip" className="pointer-events-none invisible absolute left-1/2 top-full z-30 w-64 -translate-x-1/3 rounded-control max-sm:fixed max-sm:inset-x-4 max-sm:bottom-4 max-sm:top-auto max-sm:w-auto max-sm:translate-x-0 border border-line bg-raised p-3 text-sm font-normal opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">{text}</span>
    </span>
  );
}

interface ControlProps { id: string; "aria-describedby": string | undefined; "aria-invalid": true | undefined }

/** The hint and error describe the control; they are not part of its name. */
function Field({ label, hint, error, children }: { label: string; hint?: string | undefined; error?: string | undefined; children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm text-soft">{label}</label>
      {children({ id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && <p id={`${id}-note`} className={`mt-1 text-sm ${error ? "text-danger" : "text-soft"}`}>{note}</p>}
    </div>
  );
}

export function TextField({ label, hint, error, value, onText, ...rest }: { label: string; hint?: string; error?: string | undefined; value: string; onText: (text: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => <input autoComplete="off" {...rest} {...control} className="control" value={value} onChange={(event) => onText(event.target.value)} />}
    </Field>
  );
}

/** After a failed submit, moves to the first field that needs fixing once errors are on screen. */
export function focusFirstError(form: HTMLFormElement): void {
  setTimeout(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
}

export type Option = string | { value: string; label: string };

export function Select({ label, value, options, blank, error, disabled, onValue }: { label: string; value: string; options: readonly Option[]; blank?: string; error?: string | undefined; disabled?: boolean; onValue: (value: string) => void }) {
  return (
    <Field label={label} error={error}>
      {(control) => (
        <select {...control} className="control" disabled={disabled} value={value} onChange={(event) => onValue(event.target.value)}>
          {blank !== undefined && <option value="">{blank}</option>}
          {options.map((option) => {
            const item = typeof option === "string" ? { value: option, label: option } : option;
            return <option key={item.value} value={item.value}>{item.label}</option>;
          })}
        </select>
      )}
    </Field>
  );
}

export function Segmented<T extends string>({ label, value, options, onValue }: { label: string; value: T; options: readonly { value: T; label: string; icon?: LucideIcon }[]; onValue: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-control border border-line bg-bg p-0.5">
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <button key={option} type="button" aria-pressed={option === value} aria-label={Icon ? text : undefined} title={Icon ? text : undefined} onClick={() => onValue(option)}
          className={`grid min-h-9 min-w-9 place-items-center rounded-md px-3 text-sm pointer-coarse:min-h-10 ${option === value ? "bg-raised font-semibold text-ink shadow-sm" : "text-soft hover:text-ink"}`}>
          {Icon ? <Icon size={18} aria-hidden /> : text}
        </button>
      ))}
    </div>
  );
}

export function StagePicker({ label, value, hint, onValue }: { label: string; value: number; hint: string; onValue: (value: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-soft">{label}</legend>
      <div className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((stage) => (
          <button key={stage} type="button" aria-pressed={value === stage} onClick={() => onValue(stage)} className={`min-h-10 rounded-control border tabular-nums ${value === stage ? "border-violet bg-violet font-semibold text-on-violet" : "border-line bg-bg hover:border-soft"}`}>{stage}</button>
        ))}
      </div>
      <p className="mt-1 text-sm text-soft">{hint}</p>
    </fieldset>
  );
}

export function Toggle({ label, checked, onChecked }: { label: string; checked: boolean; onChecked: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-3">
      <input type="checkbox" className="size-5 accent-violet" checked={checked} onChange={(event) => onChecked(event.target.checked)} />{label}
    </label>
  );
}

export function EmptyState({ icon: Icon, title, children, actions }: { icon: LucideIcon; title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <Icon size={28} className="text-violet" aria-hidden />
      <p className="font-semibold">{title}</p>
      <p className="max-w-md text-soft">{children}</p>
      {actions && <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} className="max-h-[92dvh] w-[min(46rem,calc(100vw-1.5rem))] overflow-y-auto rounded-panel border border-line bg-card">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-card px-5 py-3">
        <h2 id={id} className="text-lg font-semibold">{title}</h2>
        <IconButton label="Close" icon={X} onClick={() => ref.current?.close()} />
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

export const number = (value: number) => value.toLocaleString("en-US");
