import { useEffect, useId, useState, type ReactNode } from 'react';
import { MONTHS_SHORT } from '../../model/dates';
import { useResumeStore } from '../../state/store';

export const fieldId = (path: string) => `field-${path}`;

function useFlag(path: string): boolean {
  return useResumeStore((s) => !!s.resume.importFlags[path]);
}

/** Soft gray fill, 12px corners, no hard border: a dark edge and a faint glow appear on focus. */
const inputBase =
  'w-full rounded-xl border px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 transition-colors ' +
  'focus:outline-none focus:bg-card focus:ring-4 focus:ring-stone-900/10 focus:border-stone-900 disabled:text-stone-400';

/** The same soft input look, for text boxes outside this file. */
export const softInput = `${inputBase} border-transparent bg-stone-100 hover:bg-stone-200/60`;
/** How an input looks when an import flagged it for checking. */
export const flaggedInput = `${inputBase} border-amber-300 bg-amber-50 ring-2 ring-amber-200/70`;

function inputClass(flagged: boolean) {
  return flagged ? flaggedInput : softInput;
}

function Label({ htmlFor, children, flagged, hint, action }: { htmlFor: string; children: ReactNode; flagged?: boolean; hint?: string; action?: ReactNode }) {
  return (
    <div className={`mb-1 flex justify-between gap-2 text-sm ${action ? 'items-center' : 'items-baseline'}`}>
      <label htmlFor={htmlFor} className={`font-medium text-stone-700 ${action ? 'whitespace-nowrap' : ''}`}>{children}</label>
      <span className="flex min-w-0 items-center gap-2">
        {flagged ? (
          <span id={`${htmlFor}-flag`} className="font-semibold text-amber-700">Please check</span>
        ) : hint ? (
          // With a button beside it, the hint only fits on wider screens.
          <span className={`truncate text-stone-400 ${action ? 'hidden sm:inline' : ''}`} aria-hidden="true">{hint}</span>
        ) : null}
        {action}
      </span>
    </div>
  );
}

interface TextFieldProps {
  label: string;
  path: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  autoComplete?: string;
  hint?: string;
  className?: string;
  list?: string;
}

export function TextField({ label, path, value, onChange, placeholder, type = 'text', autoComplete = 'off', hint, className, list }: TextFieldProps) {
  const flagged = useFlag(path);
  const id = fieldId(path);
  return (
    <div className={className}>
      <Label htmlFor={id} flagged={flagged} hint={hint}>{label}</Label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        list={list}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={flagged ? `${id}-flag` : undefined}
        className={inputClass(flagged)}
      />
    </div>
  );
}

interface TextAreaProps {
  label: string;
  path: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  minRows?: number;
  help?: ReactNode;
  /** A small button shown at the right of the label row, e.g. "Write with AI". */
  action?: ReactNode;
}

export function TextArea({ label, path, value, onChange, placeholder, hint, minRows = 3, help, action }: TextAreaProps) {
  const flagged = useFlag(path);
  const id = fieldId(path);
  const rows = Math.min(14, Math.max(minRows, value.split('\n').length + 1, Math.ceil(value.length / 70) + 1));
  return (
    <div>
      <Label htmlFor={id} flagged={flagged} hint={hint} action={action}>{label}</Label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={flagged ? `${id}-flag` : undefined}
        className={`${inputClass(flagged)} resize-y leading-relaxed`}
      />
      {help ? <p className="mt-1 text-sm text-stone-500">{help}</p> : null}
    </div>
  );
}

/** One bullet per line. */
export function BulletsField({ label = 'Bullet points', path, value, onChange, placeholder, action }: {
  label?: string;
  path: string;
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  action?: ReactNode;
}) {
  return (
    <TextArea
      label={label}
      path={path}
      value={value.join('\n')}
      onChange={(v) => onChange(v.split('\n'))}
      placeholder={placeholder ?? 'One win per line, e.g.\nCut report generation time by 60% by automating data exports'}
      hint="one per line"
      minRows={3}
      action={action}
    />
  );
}

/** Month + year picker storing "YYYY-MM", "YYYY" or "". */
export function MonthYearInput({ label, path, value, onChange, disabled }: {
  label: string;
  path: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const flagged = useFlag(path);
  const id = fieldId(path);
  const [year, setYear] = useState(value.slice(0, 4));
  const [month, setMonth] = useState(value.slice(5, 7));

  useEffect(() => {
    setYear(value.slice(0, 4));
    setMonth(value.slice(5, 7));
  }, [value]);

  const commit = (y: string, m: string) => {
    if (/^\d{4}$/.test(y)) onChange(m ? `${y}-${m}` : y);
    else if (!y) onChange('');
  };

  return (
    <div>
      <Label htmlFor={id} flagged={flagged}>{label}</Label>
      {/* A fixed-width month column and a flexible year column; both stay inside the field. */}
      <div className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] gap-2">
        <select
          aria-label={`${label} month`}
          value={month}
          disabled={disabled}
          onChange={(e) => {
            setMonth(e.target.value);
            commit(year, e.target.value);
          }}
          className={`${inputClass(flagged)} min-w-0 px-2`}
        >
          <option value="">Month</option>
          {MONTHS_SHORT.map((m, i) => (
            <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>
          ))}
        </select>
        <input
          id={id}
          aria-label={`${label} year`}
          inputMode="numeric"
          maxLength={4}
          placeholder="Year"
          value={disabled ? '' : year}
          disabled={disabled}
          onChange={(e) => {
            const y = e.target.value.replace(/\D/g, '').slice(0, 4);
            setYear(y);
            commit(y, month);
          }}
          className={`${inputClass(flagged)} min-w-0`}
        />
      </div>
    </div>
  );
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 text-sm text-stone-700">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 rounded border-stone-300 accent-primary focus:ring-stone-900/30"
      />
      {label}
    </label>
  );
}
