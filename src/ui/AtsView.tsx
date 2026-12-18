import { useEffect, useState, type ReactNode } from 'react';
import type { ReadBackResult, ReadField } from '../ats/readBack';
import { isResumeEmpty } from '../model/factories';
import { useResumeStore, useUiStore } from '../state/store';
import { AlertTriangle, Check, ChevronDown, Copy, Scan, Spinner } from './Icons';

type State =
  | { status: 'reading'; result: ReadBackResult | null }
  | { status: 'ready'; result: ReadBackResult }
  | { status: 'error'; message: string };

/**
 * "What the ATS sees": the downloadable PDF, read back as text and sorted into
 * fields, next to what the person wrote. Updates a moment after each edit.
 */
export function AtsView() {
  const resume = useResumeStore((s) => s.resume);
  const empty = isResumeEmpty(resume);
  const [state, setState] = useState<State>({ status: 'reading', result: null });

  useEffect(() => {
    if (empty) return;
    let cancelled = false;
    setState((s) => ({ status: 'reading', result: s.status === 'error' ? null : s.result }));
    const timer = window.setTimeout(async () => {
      try {
        const [{ renderResumeBlob }, { readBackPdf }] = await Promise.all([import('../pdf/renderPdf'), import('../ats/readBack')]);
        const bytes = new Uint8Array(await (await renderResumeBlob(resume)).arrayBuffer());
        const result = await readBackPdf(resume, bytes);
        if (!cancelled) setState({ status: 'ready', result });
      } catch (e) {
        if (cancelled) return;
        const { ImportError } = await import('../import/types');
        if (!(e instanceof ImportError)) console.error(e);
        setState({
          status: 'error',
          message: e instanceof ImportError
            ? 'There isn’t enough text on the page yet. Add more to your resume and this will fill in.'
            : 'Your PDF couldn’t be read back just now. Keep editing to try again.',
        });
      }
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [resume, empty]);

  if (empty) {
    return (
      <Panel>
        <Intro />
        <p className="mt-3 text-sm text-stone-600">Fill in your resume, and you’ll see here what an ATS reads from it.</p>
      </Panel>
    );
  }

  const result = state.status === 'error' ? null : state.result;

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-auto pb-24 lg:pb-4" aria-busy={state.status === 'reading'}>
      <section className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
        <Intro />
        {state.status === 'error' ? (
          <p className="mt-3 flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"><AlertTriangle className="mt-0.5 shrink-0 text-amber-600" /> {state.message}</p>
        ) : result ? (
          <Verdict result={result} />
        ) : null}
        <div aria-live="polite">
          {state.status === 'reading' ? <p className="mt-3 flex items-center gap-1.5 text-sm text-stone-500"><Spinner /> Reading your PDF…</p> : null}
        </div>
      </section>

      {result ? (
        <>
          {result.groups.map((g) => (
            <section key={g.title} className="rounded-[20px] border border-stone-200/60 bg-card px-5 py-3 shadow-soft">
              <h3 className="py-1 text-sm font-semibold tracking-wide text-stone-500 uppercase">{g.title}</h3>
              <ul className="divide-y divide-stone-100">
                {g.fields.map((f, i) => <FieldRow key={`${f.label}-${i}`} field={f} />)}
              </ul>
            </section>
          ))}
          {result.unmatched.length ? (
            <section className="rounded-[20px] border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
              <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="text-amber-600" /> Lines it couldn’t place</p>
              <p className="mt-1 text-sm text-amber-900">An ATS may drop these or put them in the wrong field. Check how they’re written in your resume.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {result.unmatched.map((l, i) => <li key={i} className="break-words">{l}</li>)}
              </ul>
            </section>
          ) : null}
          <PlainText text={result.text} />
          <p className="px-1 text-sm leading-relaxed text-stone-500">
            Every ATS reads a little differently. This uses Kertas’s own reader, which follows the same steps: take the text out of the PDF,
            then sort it into fields. A clean read here is a good sign.
          </p>
        </>
      ) : null}
    </div>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-auto pb-24 lg:pb-4">
      <section className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">{children}</section>
    </div>
  );
}

function Intro() {
  return (
    <>
      <h2 className="flex items-center gap-2 font-semibold text-stone-900"><Scan className="text-stone-900" /> What an ATS sees</h2>
      <p className="mt-1 text-sm text-stone-600">
        Your PDF, read back the way applicant tracking systems read it: text only, top to bottom, sorted into fields.
      </p>
    </>
  );
}

function Verdict({ result }: { result: ReadBackResult }) {
  const off = result.total - result.ok;
  const allGood = off === 0 && !result.unmatched.length;
  return (
    <div className={`mt-4 flex items-start gap-3 rounded-2xl px-4 py-3 ${allGood ? 'bg-sage-50' : 'bg-amber-50'}`}>
      {allGood ? <Check className="mt-0.5 shrink-0 text-lg text-sage-600" /> : <AlertTriangle className="mt-0.5 shrink-0 text-lg text-amber-600" />}
      <div>
        <p className={`text-sm font-semibold ${allGood ? 'text-sage-900' : 'text-amber-950'}`}>
          {allGood
            ? 'Everything came through as you wrote it.'
            : off
              ? `${off} ${off === 1 ? 'detail was' : 'details were'} read differently.`
              : 'Everything came through, with a few lines left over.'}
        </p>
        <p className={`text-sm ${allGood ? 'text-sage-800' : 'text-amber-900'}`}>
          {result.ok} of {result.total} details read correctly{allGood ? '.' : '. Check the ones marked below.'}
        </p>
      </div>
    </div>
  );
}

function FieldRow({ field }: { field: ReadField }) {
  const requestFocus = useUiStore((s) => s.requestFocus);
  const ok = field.status === 'ok';
  return (
    <li className="flex items-start gap-3 py-2.5">
      {ok ? <Check className="mt-0.5 shrink-0 text-sage-600" /> : <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-stone-500"><span className="sr-only">{ok ? 'Read correctly: ' : 'Read differently: '}</span>{field.label}</p>
        <p className={`text-sm break-words ${field.found ? 'text-stone-900' : 'text-stone-500 italic'} ${field.label === 'Summary' ? 'line-clamp-3' : ''}`}>
          {field.found || 'Not found'}
        </p>
        {!ok ? <p className="mt-0.5 text-sm break-words text-amber-800">Your resume says: {field.expected}</p> : null}
        {field.note ? <p className={`mt-0.5 text-sm break-words ${ok ? 'text-stone-500' : 'text-amber-800'}`}>{field.note}</p> : null}
      </div>
      {!ok && field.target ? (
        <button
          type="button"
          onClick={() => requestFocus(field.target!.section, field.target!.path)}
          className="shrink-0 rounded-full border border-stone-300 bg-card px-3 py-1 text-sm font-medium text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-50"
        >
          Go to
        </button>
      ) : null}
    </li>
  );
}

function PlainText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard not available */
    }
  };
  return (
    <section className="rounded-[20px] border border-stone-200/60 bg-card shadow-soft">
      <div className="flex items-center gap-2 px-5 py-3.5">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="ats-plain-text" className="group flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown className={`shrink-0 text-stone-400 transition-transform group-hover:text-stone-700 ${open ? '' : '-rotate-90'}`} />
          <span className="text-sm font-semibold text-stone-900">The plain text it read</span>
        </button>
        <button type="button" onClick={() => void copy()} className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-900">
          <Copy /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {open ? (
        <pre id="ats-plain-text" className="mx-5 mb-5 max-h-96 overflow-auto rounded-xl bg-stone-100/70 p-3 font-mono text-sm leading-relaxed whitespace-pre-wrap text-stone-700">
          {text}
        </pre>
      ) : null}
    </section>
  );
}
