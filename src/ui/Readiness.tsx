import { useMemo } from 'react';
import { runChecks } from '../ats/rules';
import { useResumeStore, useUiStore } from '../state/store';

export function useChecks() {
  const resume = useResumeStore((s) => s.resume);
  const pageCount = useUiStore((s) => s.pageCount);
  return useMemo(() => runChecks(resume, pageCount), [resume, pageCount]);
}

/** How ready the resume is: the share of ATS checks that pass. */
export function useReadiness() {
  const checks = useChecks();
  const passed = checks.filter((c) => c.passed).length;
  const total = checks.length;
  const pct = total ? Math.round((passed / total) * 100) : 0;
  // Tips don't block sending; errors and warnings do.
  const toFix = checks.filter((c) => !c.passed && c.severity !== 'tip').length;
  return { passed, total, pct, toFix };
}

/** A short, encouraging line for where the resume stands. */
export function readinessMessage(pct: number, toFix: number): string {
  if (pct === 100) return 'Everything checks out. Your resume is ready to send!';
  if (toFix === 0) return 'Ready to send. A few nice touches could make it shine even more.';
  if (pct >= 75) return 'Almost there: just a few small things left.';
  if (pct >= 40) return 'Good progress. Every fix makes your resume easier to find.';
  return 'A great start. Take it one item at a time.';
}

/** A small ring that fills as more checks pass: dark gray on the way, sage when done. `onDark` for a black background. */
export function ReadinessRing({ pct, size = 16, stroke = 2.5, onDark = false }: { pct: number; size?: number; stroke?: number; onDark?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const done = pct >= 100;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={onDark ? 'stroke-white/25' : 'stroke-stone-200'} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.min(100, Math.max(0, pct)) / 100)}
        className={`transition-[stroke-dashoffset] duration-500 ease-out ${done ? (onDark ? 'stroke-sage-300' : 'stroke-sage-600') : onDark ? 'stroke-white' : 'stroke-stone-800'}`}
      />
    </svg>
  );
}
