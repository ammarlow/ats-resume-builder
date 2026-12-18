import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { standardFontDataUrl } from '../import/pdfjsEnv';
import { isResumeEmpty } from '../model/factories';
import type { CoverLetter } from '../model/letter';
import type { Resume } from '../model/resume';
import { useResumeStore, useUiStore } from '../state/store';

const buildResume = async (resume: Resume) => (await import('../pdf/renderPdf')).renderResumeBlob(resume);
const buildLetter = async ({ resume, letter }: { resume: Resume; letter: CoverLetter }) =>
  (await import('../pdf/renderPdf')).renderLetterBlob(resume, letter);

/** Live preview of the resume. Its page count feeds the ATS checklist. */
export function PreviewPane() {
  const resume = useResumeStore((s) => s.resume);
  const setPageCount = useUiStore((s) => s.setPageCount);
  return (
    <PdfPreview
      source={resume}
      build={buildResume}
      onPages={setPageCount}
      empty={isResumeEmpty(resume)}
      emptyText="Start typing and your resume will take shape here."
      what="Resume"
    />
  );
}

/** Live preview of the cover letter, with the resume's letterhead and template. */
export function LetterPreview() {
  const resume = useResumeStore((s) => s.resume);
  const letter = useResumeStore((s) => s.letter);
  const source = useMemo(() => ({ resume, letter }), [resume, letter]);
  return (
    <PdfPreview
      source={source}
      build={buildLetter}
      empty={!letter.body.trim()}
      emptyText="Write your letter, or let AI draft it, and it will take shape here."
      what="Cover letter"
      note={(pages) =>
        pages > 1 ? <span className="font-medium text-amber-800">Cover letters read best on one page. Try trimming it.</span> : null
      }
    />
  );
}

/**
 * Renders the real PDF (the same file you download) and draws each page onto
 * a canvas with pdf.js, so it looks the same in every browser.
 */
function PdfPreview<T>({ source, build, onPages, empty, emptyText, what, note }: {
  source: T;
  build: (source: T) => Promise<Blob>;
  onPages?: (n: number) => void;
  empty: boolean;
  emptyText: string;
  what: string;
  note?: (pages: number) => ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [width, setWidth] = useState(0);
  const [status, setStatus] = useState<'rendering' | 'ready' | 'error'>('rendering');
  const [pages, setPages] = useState(0);

  // 1. Build the PDF a moment after the last edit.
  useEffect(() => {
    let cancelled = false;
    setStatus('rendering');
    const timer = window.setTimeout(async () => {
      try {
        const blob = await build(source);
        const data = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setBytes(data);
      } catch (e) {
        console.error(e);
        if (!cancelled) setStatus('error');
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [source, build]);

  // Track the available width.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 2. Draw the pages (and count them, for the ATS checklist).
  useEffect(() => {
    if (!bytes) return;
    let cancelled = false;
    const task = getDocument({ data: bytes.slice(), standardFontDataUrl: standardFontDataUrl() });
    (async () => {
      try {
        const doc = await task.promise;
        if (cancelled) return;
        onPages?.(doc.numPages);
        setPages(doc.numPages);
        const target = pagesRef.current;
        if (!target || width < 50) {
          setStatus('ready');
          return;
        }
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const canvases: HTMLCanvasElement[] = [];
        for (let p = 1; p <= doc.numPages; p++) {
          const page = await doc.getPage(p);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: (width / base.width) * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = `${width}px`;
          canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
          canvas.className = 'block rounded-sm bg-white shadow-soft-lg ring-1 ring-stone-900/5';
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `${what} page ${p} of ${doc.numPages}`);
          await page.render({ canvas, viewport }).promise;
          if (cancelled) return;
          canvases.push(canvas);
        }
        target.replaceChildren(...canvases);
        setStatus('ready');
      } catch (e) {
        if (!cancelled) {
          console.error(e);
          setStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [bytes, width, onPages, what]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-1 pb-2 text-sm text-stone-500">
        <span aria-live="polite">
          {status === 'rendering' ? 'Updating preview…' : status === 'error' ? 'Preview failed. Keep editing to retry.' : `${pages} page${pages === 1 ? '' : 's'}`}
        </span>
        {note?.(pages) ?? <span>What you see here is exactly what you’ll download.</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-[20px] bg-white/45 p-3 ring-1 ring-stone-900/5 sm:p-5">
        <div ref={containerRef} className="mx-auto w-full max-w-[720px]">
          {empty ? (
            <p className="py-16 text-center text-sm text-stone-500">{emptyText}</p>
          ) : null}
          <div ref={pagesRef} className={`flex flex-col gap-4 ${empty ? 'hidden' : ''} ${status === 'rendering' ? 'opacity-80' : ''}`} />
        </div>
      </div>
    </div>
  );
}
