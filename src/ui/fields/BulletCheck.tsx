import { useEffect, useMemo, useState } from 'react';
import { checkBullets, type BulletIssue, type BulletOptions } from '../../ats/bullets';
import { useUiStore } from '../../state/store';
import { AlertTriangle, Check, ChevronDown, Lightbulb } from '../Icons';

/**
 * Under a job's or project's bullet points: rule-based tips for each bullet,
 * with a one-click rewrite where it is safe. It waits for a pause in typing,
 * so a half-written line isn't flagged.
 */
export function BulletCheck({ bullets, options, onReplace }: {
  bullets: string[];
  options: BulletOptions;
  /** Replace one bullet (by its position in `bullets`). */
  onReplace: (index: number, text: string) => void;
}) {
  const showToast = useUiStore((s) => s.showToast);
  const [settled, setSettled] = useState(bullets);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const t = window.setTimeout(() => setSettled(bullets), 700);
    return () => window.clearTimeout(t);
  }, [bullets]);

  const { current, requireVerb } = options;
  const reports = useMemo(() => checkBullets(settled, { current, requireVerb }), [settled, current, requireVerb]);
  if (!reports.length) return null;

  const strong = reports.filter((r) => r.strong).length;
  const noNumber = reports.filter((r) => !r.hasNumber).length;
  const flagged = reports.filter((r) => r.issues.length);
  const allGood = strong === reports.length && noNumber === 0;

  const apply = (index: number, before: string, fix: string) => {
    // Only if the line hasn't changed since it was checked.
    if ((bullets[index] ?? '').trim().replace(/^[•\-–—*·▪◦●]\s*/, '') !== before) return;
    const original = bullets[index];
    onReplace(index, fix);
    showToast('success', 'Bullet rewritten.', { label: 'Undo', run: () => onReplace(index, original) });
  };

  if (allGood) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-sage-50 px-3 py-2 text-sm text-sage-800">
        <Check className="shrink-0 text-sage-600" />
        Bullet check: {reports.length === 1 ? 'this bullet starts strong and shows a number' : `all ${reports.length} bullets start strong and show numbers`}.
      </p>
    );
  }

  const summary = [
    `${strong} of ${reports.length} start strong`,
    noNumber ? `${noNumber} without a number` : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className="rounded-xl border border-stone-200/70 bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
      >
        {strong < reports.length ? <AlertTriangle className="shrink-0 text-amber-600" /> : <Lightbulb className="shrink-0 text-stone-500" />}
        <span className="font-semibold text-stone-800">Bullet check</span>
        <span className="min-w-0 flex-1 truncate text-stone-500">{summary}</span>
        <ChevronDown className={`shrink-0 text-stone-400 transition-transform ${open ? '' : '-rotate-90'}`} />
      </button>
      {open ? (
        <ul className="space-y-2.5 border-t border-stone-100 px-3 pt-2.5 pb-3">
          {flagged.map((r) => (
            <li key={`${r.index}:${r.text}`}>
              <p className="truncate text-sm font-medium text-stone-700" title={r.text}>“{r.text}”</p>
              <ul className="mt-1 space-y-1">
                {r.issues.map((issue) => (
                  <IssueLine key={issue.id} issue={issue} onFix={(fix) => apply(r.index, r.text, fix)} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function IssueLine({ issue, onFix }: { issue: BulletIssue; onFix: (fix: string) => void }) {
  const minor = issue.id === 'no-number';
  return (
    <li className="flex items-start gap-2 text-sm leading-relaxed">
      <span aria-hidden="true" className={`mt-1.5 size-1.5 shrink-0 rounded-full ${minor ? 'bg-stone-300' : 'bg-amber-500'}`} />
      <div className="min-w-0 flex-1">
        <p className={minor ? 'text-stone-500' : 'text-stone-700'}>{issue.message}</p>
        {issue.fix ? (
          <button
            type="button"
            onClick={() => onFix(issue.fix!)}
            className="mt-1.5 max-w-full rounded-xl border border-stone-300 bg-card px-2.5 py-1 text-left text-sm font-medium leading-snug text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-50"
          >
            Use “{issue.fix}”
          </button>
        ) : null}
      </div>
    </li>
  );
}
