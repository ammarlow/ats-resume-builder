import { useState } from 'react';
import type { Check, Severity } from '../ats/rules';
import { useUiStore, type CheckView } from '../state/store';
import { AtsView } from './AtsView';
import { AlertCircle, AlertTriangle, Check as CheckIcon, ChevronDown, Lightbulb, Shield } from './Icons';
import { readinessMessage, useChecks, useReadiness } from './Readiness';
import { Segmented } from './Toolbar';

const GROUPS: { severity: Severity; title: string; icon: typeof AlertCircle; color: string }[] = [
  { severity: 'error', title: 'Fix these first', icon: AlertCircle, color: 'text-red-600' },
  { severity: 'warning', title: 'Worth a look', icon: AlertTriangle, color: 'text-amber-600' },
  { severity: 'tip', title: 'Nice touches', icon: Lightbulb, color: 'text-stone-500' },
];

/** The ATS check tab: the rule checklist, or the PDF read back the way an ATS reads it. */
export function ChecklistPanel() {
  const view = useUiStore((s) => s.checkView);
  const setView = useUiStore((s) => s.setCheckView);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-3 flex justify-center lg:justify-start">
        <Segmented<CheckView>
          label="ATS check"
          value={view}
          options={[{ value: 'checks', label: 'Checklist' }, { value: 'ats', label: 'What the ATS sees' }]}
          onChange={setView}
        />
      </div>
      {view === 'ats' ? <AtsView /> : <Checklist />}
    </div>
  );
}

function Checklist() {
  const checks = useChecks();
  const requestFocus = useUiStore((s) => s.requestFocus);
  const [showPassed, setShowPassed] = useState(false);
  const { pct, toFix } = useReadiness();
  const passed = checks.filter((c) => c.passed);
  const failed = checks.filter((c) => !c.passed);

  const go = (c: Check) => {
    if (c.target) requestFocus(c.target.section, c.target.path);
  };

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-auto pb-24 lg:pb-4">
      <div className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-display text-[15px] font-bold text-stone-900">
            {passed.length} of {checks.length} checks passed
          </p>
          <p className={`text-sm font-medium tabular-nums ${pct === 100 ? 'text-sage-700' : 'text-stone-500'}`}>{pct}% ready</p>
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Checks passed">
          <div className={`h-full rounded-full transition-all duration-500 ${pct === 100 ? 'bg-sage-600' : 'bg-stone-800'}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-3 text-sm text-stone-700">{readinessMessage(pct, toFix)}</p>
        <p className="mt-1 text-sm text-stone-500">These are simple, rule-based checks. Tap any item to jump straight to that field.</p>
      </div>

      {GROUPS.map((g) => {
        const items = failed.filter((c) => c.severity === g.severity);
        if (!items.length) return null;
        const Icon = g.icon;
        return (
          <div key={g.severity}>
            <h3 className="mb-2 flex items-center gap-1.5 px-1 text-sm font-semibold tracking-wide text-stone-500 uppercase">
              <Icon className={g.color} /> {g.title}
            </h3>
            <ul className="space-y-2">
              {items.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => go(c)}
                    disabled={!c.target}
                    className="w-full rounded-2xl border border-stone-200/70 bg-card p-3.5 text-left shadow-soft transition-colors enabled:hover:border-stone-300 enabled:hover:bg-stone-50"
                  >
                    <p className="text-sm font-medium text-stone-900">{c.title}</p>
                    {c.detail ? <p className="mt-0.5 text-sm leading-relaxed text-stone-600">{c.detail}</p> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {passed.length ? (
        <div>
          <button
            type="button"
            onClick={() => setShowPassed((v) => !v)}
            aria-expanded={showPassed}
            className="flex w-full items-center gap-1.5 px-1 text-sm font-semibold tracking-wide text-stone-500 uppercase hover:text-stone-800"
          >
            <CheckIcon className="text-sage-600" /> Passed ({passed.length})
            <ChevronDown className={`ml-auto transition-transform ${showPassed ? '' : '-rotate-90'}`} />
          </button>
          {showPassed ? (
            <ul className="mt-2 space-y-1 rounded-2xl border border-stone-200/70 bg-card p-3.5">
              {passed.map((c) => (
                <li key={c.id} className="flex items-start gap-2 text-sm text-stone-600">
                  <CheckIcon className="mt-0.5 shrink-0 text-sage-600" /> {c.title}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="rounded-[20px] border border-stone-200/60 bg-card p-5 text-sm text-stone-800 shadow-soft">
        <p className="flex items-center gap-2 font-semibold"><Shield className="text-stone-900" /> Built into every template</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-600">
          <li>One column, read top to bottom, with no tables, text boxes, images or icons</li>
          <li>Standard fonts (Helvetica or Times) and real, selectable text</li>
          <li>Standard section headings such as “Work Experience”, “Education” and “Skills”</li>
          <li>Contact details in the page body, not in a header or footer</li>
          <li>No hyphenated line breaks, so keywords stay whole</li>
        </ul>
      </div>
    </div>
  );
}
