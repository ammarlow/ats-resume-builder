import { readImportWithAi } from '../ai/importWithAi';
import { AiError } from '../ai/providers';
import { getAiConfig, useAiStore } from '../ai/store';
import { beginAiWork } from './ai/aiBusy';
import { isResumeEmpty, normalizeResume } from '../model/factories';
import type { ImportResult, ImportSource } from '../import/types';
import { useResumeStore, useUiStore } from '../state/store';

const ACCEPT = {
  linkedin: '.pdf,application/pdf',
  resume: '.pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain',
};

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

/** Read a file and open the import review. The parsers load on demand. */
export async function importFromFile(file: File, expected: ImportSource) {
  const ui = useUiStore.getState();
  ui.setBusy(true);
  try {
    const { importFile } = await import('../import');
    const result = await importFile(file, expected);
    ui.setPendingImport(await maybeReadWithAi(result));
  } catch (e) {
    const { ImportError } = await import('../import/types');
    ui.showToast('error', e instanceof ImportError ? e.message : 'Something went wrong while reading that file. Please try another file.');
    console.error(e);
  } finally {
    ui.setBusy(false);
  }
}

export const READ_STEPS = [
  'Sending the text of your file…',
  'Finding your contact details and summary…',
  'Reading your jobs and education…',
  'Collecting your skills and other sections…',
  'Almost done. Long resumes can take up to a minute…',
];

/** When AI is set up for imports, let it fill the fields; fall back to the built-in reading. */
async function maybeReadWithAi(result: ImportResult): Promise<ImportResult> {
  const cfg = getAiConfig();
  if (!cfg || !useAiStore.getState().useForImport || !result.text.trim()) return result;
  const work = beginAiWork(`Reading ${result.fileName}`, READ_STEPS);
  let done = false;
  try {
    const read = await readImportWithAi(result, cfg, { signal: work.signal });
    done = true;
    return read;
  } catch (e) {
    if (work.signal.aborted) {
      return { ...result, aiError: 'AI reading was stopped, so the built-in reader filled in the fields.' };
    }
    if (!(e instanceof AiError)) console.error(e);
    const why = e instanceof AiError ? e.message : 'Something went wrong.';
    return { ...result, aiError: `AI couldn't read this file: ${why} The built-in reader filled in the fields instead.` };
  } finally {
    work.end(done);
  }
}

export async function chooseAndImport(expected: ImportSource) {
  const file = await pickFile(ACCEPT[expected]);
  if (file) await importFromFile(file, expected);
}

/** Download the resume, or the cover letter when that is open. */
export async function downloadPdf() {
  const ui = useUiStore.getState();
  const { resume, letter } = useResumeStore.getState();
  ui.setBusy(true);
  try {
    const { renderResumeBlob, resumeFileName, renderLetterBlob, letterFileName } = await import('../pdf/renderPdf');
    if (ui.docMode === 'letter') saveBlob(await renderLetterBlob(resume, letter), letterFileName(resume));
    else saveBlob(await renderResumeBlob(resume), resumeFileName(resume));
  } catch (e) {
    console.error(e);
    ui.showToast('error', "The PDF couldn't be created. Please try again.");
  } finally {
    ui.setBusy(false);
  }
}

/* ------------------------------------------------------------------ */
/* Several resumes                                                     */
/* ------------------------------------------------------------------ */

export function switchResume(id: string) {
  const store = useResumeStore.getState();
  if (id === store.activeId) return;
  useUiStore.getState().clearForSwitch();
  store.switchTo(id);
  window.scrollTo({ top: 0 });
}

export function createResume(name: string, from: 'blank' | 'copy') {
  useUiStore.getState().clearForSwitch();
  useResumeStore.getState().create(name, from);
  const ui = useUiStore.getState();
  ui.setStarted(true);
  ui.setDocMode('resume');
  window.scrollTo({ top: 0 });
  ui.showToast('success', from === 'copy' ? 'Copy made. Tailor it to the next job.' : 'New resume started.');
}

/** Delete a resume, with Undo. The last one can't be deleted (use Start over). */
export function deleteResume(id: string) {
  const store = useResumeStore.getState();
  const wasActive = id === store.activeId;
  if (wasActive) useUiStore.getState().clearForSwitch();
  const removed = store.remove(id);
  if (!removed) return;
  useUiStore.getState().showToast('success', `Deleted “${removed.doc.name}”.`, {
    label: 'Undo',
    run: () => {
      useUiStore.getState().clearForSwitch();
      useResumeStore.getState().restore(removed.doc, removed.index);
    },
  });
}

/* ------------------------------------------------------------------ */
/* Backups                                                             */
/* ------------------------------------------------------------------ */

export const BACKUP_APP = 'ats-resume-builder';

/** All resumes, each with its job posting and cover letter. */
export function saveBackup() {
  const { docs } = useResumeStore.getState();
  const blob = new Blob([JSON.stringify({ app: BACKUP_APP, version: 2, resumes: docs }, null, 2)], { type: 'application/json' });
  const date = new Date().toISOString().slice(0, 10);
  saveBlob(blob, `resume-backup-${date}.json`);
}

/** The saved resumes in a backup file: today's (several resumes) or an older one (a single resume). */
export function resumesInBackup(data: unknown): unknown[] {
  const d = (data && typeof data === 'object' ? data : {}) as { resumes?: unknown; resume?: unknown };
  if (Array.isArray(d.resumes)) return d.resumes;
  const resume = normalizeResume(d.resume ?? data);
  return isResumeEmpty(resume) ? [] : [{ name: resume.contact.headline || 'Restored resume', resume }];
}

/** Add the resumes in a backup file. Nothing is replaced, so nothing is lost. */
export async function restoreBackup() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const ui = useUiStore.getState();
  try {
    const found = resumesInBackup(JSON.parse(await file.text()));
    if (!found.length) throw new Error('empty');
    ui.clearForSwitch();
    const added = useResumeStore.getState().addDocs(found);
    ui.setStarted(true);
    ui.setDocMode('resume');
    ui.showToast('success', added === 1 ? 'Backup restored as a new resume.' : `Backup restored: ${added} resumes added.`);
  } catch {
    ui.showToast('error', "That file isn't a resume backup from this app.");
  }
}

export function startOver() {
  if (!window.confirm('Delete all your resumes and cover letters on this device and start over? Save a backup first if you might need them.')) return;
  useResumeStore.getState().clearAll();
  const ui = useUiStore.getState();
  ui.clearForSwitch();
  ui.setStarted(false);
  ui.setDocMode('resume');
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
