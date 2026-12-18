import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { produce } from 'immer';
import { emptyResume, normalizeResume, uid } from '../model/factories';
import { emptyInterview, normalizeInterview, type InterviewPrep } from '../model/interview';
import { emptyLetter, normalizeLetter, type CoverLetter } from '../model/letter';
import type { Resume, SectionId } from '../model/resume';
import type { ImportResult } from '../import/types';
import type { ResumeReview, TailorResult } from '../ai/tasks';

/* ------------------------------------------------------------------ */
/* Resume data: persisted to localStorage                              */
/* ------------------------------------------------------------------ */

/** One saved resume, with its own job posting, cover letter and interview prep. */
export interface SavedResume {
  id: string;
  /** Only the person sees this name, e.g. "PM – Fintech". */
  name: string;
  updatedAt: number;
  resume: Resume;
  letter: CoverLetter;
  /** The job posting this resume is aimed at: used by Tailor, the AI writing, the cover letter and interview prep. */
  job: string;
  interview: InterviewPrep;
}

export const DEFAULT_NAME = 'My resume';

export function newSavedResume(p: Partial<SavedResume> = {}): SavedResume {
  return { id: uid(), name: DEFAULT_NAME, updatedAt: Date.now(), resume: emptyResume(), letter: emptyLetter(), job: '', interview: emptyInterview(), ...p };
}

/** A saved resume from storage or a backup file, with anything missing filled in. */
export function normalizeSaved(input: unknown): SavedResume | null {
  if (!input || typeof input !== 'object') return null;
  const d = input as Partial<Record<keyof SavedResume, unknown>>;
  return {
    id: typeof d.id === 'string' && d.id ? d.id : uid(),
    name: typeof d.name === 'string' && d.name.trim() ? d.name.trim() : DEFAULT_NAME,
    updatedAt: typeof d.updatedAt === 'number' && Number.isFinite(d.updatedAt) ? d.updatedAt : Date.now(),
    resume: normalizeResume(d.resume),
    letter: normalizeLetter(d.letter),
    job: typeof d.job === 'string' ? d.job : '',
    interview: normalizeInterview(d.interview),
  };
}

/** Give any resume whose id is already taken a new one. */
function uniqueIds(docs: SavedResume[], taken = new Set<string>()): SavedResume[] {
  return docs.map((d) => {
    const doc = taken.has(d.id) ? { ...d, id: uid() } : d;
    taken.add(doc.id);
    return doc;
  });
}

/**
 * Stored data from any version, in the current shape. Version 1 held a single
 * resume, and its job posting lived with the AI settings (`legacyJob`).
 */
export function loadStored(persisted: unknown, legacyJob = ''): { docs: SavedResume[]; activeId: string } {
  const p = (persisted && typeof persisted === 'object' ? persisted : {}) as { docs?: unknown; activeId?: unknown; resume?: unknown };
  let docs: SavedResume[] = [];
  if (Array.isArray(p.docs)) docs = p.docs.map(normalizeSaved).filter((d): d is SavedResume => !!d);
  else if (p.resume) docs = [newSavedResume({ resume: normalizeResume(p.resume), job: legacyJob })];
  docs = uniqueIds(docs);
  if (!docs.length) docs = [newSavedResume({ job: legacyJob })];
  const activeId = typeof p.activeId === 'string' && docs.some((d) => d.id === p.activeId) ? p.activeId : docs[0].id;
  return { docs, activeId };
}

/** Version 1 kept the job posting with the AI settings. */
function legacyJobPosting(): string {
  try {
    const raw = globalThis.localStorage?.getItem('ats-resume:ai');
    const job: unknown = raw ? JSON.parse(raw)?.state?.jobDescription : '';
    return typeof job === 'string' ? job : '';
  } catch {
    return '';
  }
}

type ActiveParts = Pick<SavedResume, 'resume' | 'letter' | 'job' | 'interview'>;

interface ResumeStore extends ActiveParts {
  /** Every saved resume, the active one included. */
  docs: SavedResume[];
  activeId: string;
  /*
   * `resume`, `letter`, `job` and `interview` mirror the active saved resume, so the rest of
   * the app can read and edit "the resume" without knowing there are several.
   */
  /** Apply a mutation. If `path` is given, the importer's review flag for that field is cleared. */
  update: (recipe: (draft: Resume) => void, path?: string) => void;
  replace: (resume: Resume) => void;
  updateLetter: (recipe: (draft: CoverLetter) => void) => void;
  setJob: (job: string) => void;
  updateInterview: (recipe: (draft: InterviewPrep) => void) => void;
  switchTo: (id: string) => void;
  /** Add a resume, blank or a copy of the active one, and switch to it. Returns its id. */
  create: (name: string, from: 'blank' | 'copy') => string;
  rename: (id: string, name: string) => void;
  /** Delete a resume (never the last one). Returns what is needed to undo it. */
  remove: (id: string) => { doc: SavedResume; index: number } | null;
  /** Put back a deleted resume and switch to it. */
  restore: (doc: SavedResume, index: number) => void;
  /** Add resumes from a backup and switch to the first. Returns how many were added. */
  addDocs: (docs: unknown[]) => number;
  /** Delete every resume and start again with one empty one. */
  clearAll: () => void;
}

export const STORAGE_KEY = 'ats-resume:v1';

const activate = (doc: SavedResume) => ({ activeId: doc.id, resume: doc.resume, letter: doc.letter, job: doc.job, interview: doc.interview });

/** Change the active resume and keep its saved copy in step. */
function patchActive(s: ResumeStore, patch: Partial<ActiveParts>) {
  return { ...patch, docs: s.docs.map((d) => (d.id === s.activeId ? { ...d, ...patch, updatedAt: Date.now() } : d)) };
}

const first = newSavedResume();

export const useResumeStore = create<ResumeStore>()(
  persist(
    (set, get) => ({
      docs: [first],
      ...activate(first),
      update: (recipe, path) =>
        set((s) => {
          const resume = produce(s.resume, (d) => {
            recipe(d);
            if (path && d.importFlags[path]) delete d.importFlags[path];
          });
          return resume === s.resume ? s : patchActive(s, { resume });
        }),
      replace: (resume) => set((s) => patchActive(s, { resume: normalizeResume(resume) })),
      updateLetter: (recipe) =>
        set((s) => {
          const letter = produce(s.letter, recipe);
          return letter === s.letter ? s : patchActive(s, { letter });
        }),
      setJob: (job) => set((s) => (job === s.job ? s : patchActive(s, { job }))),
      updateInterview: (recipe) =>
        set((s) => {
          const interview = produce(s.interview, recipe);
          return interview === s.interview ? s : patchActive(s, { interview });
        }),
      switchTo: (id) =>
        set((s) => {
          const doc = s.docs.find((d) => d.id === id);
          return doc && id !== s.activeId ? activate(doc) : s;
        }),
      create: (name, from) => {
        // A copy keeps the resume; its job posting, cover letter and interview prep start fresh, for the next job.
        const doc = newSavedResume({ name: name.trim() || DEFAULT_NAME, ...(from === 'copy' ? { resume: get().resume } : {}) });
        set((s) => ({ docs: [...s.docs, doc], ...activate(doc) }));
        return doc.id;
      },
      rename: (id, name) =>
        set((s) => ({ docs: s.docs.map((d) => (d.id === id ? { ...d, name: name.trim() || DEFAULT_NAME } : d)) })),
      remove: (id) => {
        const s = get();
        const index = s.docs.findIndex((d) => d.id === id);
        if (index < 0 || s.docs.length <= 1) return null;
        const doc = s.docs[index];
        const docs = s.docs.filter((d) => d.id !== id);
        set({ docs, ...(id === s.activeId ? activate(docs[Math.min(index, docs.length - 1)]) : {}) });
        return { doc, index };
      },
      restore: (doc, index) =>
        set((s) => {
          if (s.docs.some((d) => d.id === doc.id)) return s;
          const docs = [...s.docs];
          docs.splice(Math.max(0, Math.min(index, docs.length)), 0, doc);
          return { docs, ...activate(doc) };
        }),
      addDocs: (input) => {
        const s = get();
        const added = uniqueIds(
          input.map(normalizeSaved).filter((d): d is SavedResume => !!d),
          new Set(s.docs.map((d) => d.id)),
        );
        if (added.length) set({ docs: [...s.docs, ...added], ...activate(added[0]) });
        return added.length;
      },
      clearAll: () => {
        const doc = newSavedResume();
        set({ docs: [doc], ...activate(doc) });
      },
    }),
    {
      name: STORAGE_KEY,
      version: 2,
      partialize: (s) => ({ docs: s.docs, activeId: s.activeId }),
      migrate: (persisted, version) => (version < 2 ? loadStored(persisted, legacyJobPosting()) : persisted) as ResumeStore,
      merge: (persisted, current) => {
        const { docs, activeId } = loadStored(persisted);
        return { ...current, docs, ...activate(docs.find((d) => d.id === activeId)!) };
      },
    },
  ),
);

/* ------------------------------------------------------------------ */
/* UI state: not persisted                                             */
/* ------------------------------------------------------------------ */

export type MobileTab = 'edit' | 'preview' | 'check' | 'review' | 'tailor' | 'practice';
export type RightTab = 'preview' | 'check' | 'review' | 'tailor';
/** Which part of the active resume is open. Interview prep only shows when AI is set up. */
export type DocMode = 'resume' | 'letter' | 'interview';
/** The ATS check tab: the rule checklist, or the PDF read back the way an ATS reads it. */
export type CheckView = 'checks' | 'ats';

export interface AiBusy {
  /** What is happening, e.g. "Writing your bullet points". */
  title: string;
  /** Status lines shown one after another while waiting. */
  steps: string[];
  startedAt: number;
  cancel: () => void;
}

/** A button in a toast, such as Undo. */
export interface ToastAction {
  label: string;
  run: () => void;
}

/** Which AI dialog is open. */
export type AiDialog =
  | { kind: 'settings' }
  | { kind: 'bullets'; section: 'experience' | 'projects'; id: string }
  | { kind: 'summary' };

export interface FocusRequest {
  section: SectionId | 'contact';
  path?: string;
  nonce: number;
}

interface UiStore {
  started: boolean;
  docMode: DocMode;
  checkView: CheckView;
  mobileTab: MobileTab;
  rightTab: RightTab;
  collapsed: Record<string, boolean>;
  focus: FocusRequest | null;
  pendingImport: ImportResult | null;
  /** Lines from the last import that could not be placed anywhere. */
  leftovers: { fileName: string; lines: string[] } | null;
  pageCount: number;
  busy: boolean;
  toast: { tone: 'error' | 'info' | 'success'; text: string; nonce: number; action?: ToastAction } | null;
  aiDialog: AiDialog | null;
  /** AI work in progress: shown as a full-screen overlay that blocks the page. */
  aiBusy: AiBusy | null;
  /** Last "Tailor to a job" result, the posting it was made for, and the skills it added. */
  tailor: { result: TailorResult; job: string; added: string[] } | null;
  /** Last AI review, with a signature of the resume it was made for. */
  review: { result: ResumeReview; sig: string } | null;
  reviewError: string | null;
  /** Review against the job posting saved in "Tailor to a job", when there is one. */
  reviewWithJob: boolean;
  /** Skills the saved job posting asks for that the resume doesn't show, offered as one-click adds. */
  skillHints: { job: string; items: string[] } | null;
  /** The interview question being practiced. */
  practiceId: string | null;
  setStarted: (v: boolean) => void;
  setDocMode: (m: DocMode) => void;
  setCheckView: (v: CheckView) => void;
  /** Forget everything that belonged to the previous resume (AI results, import notes, toasts). */
  clearForSwitch: () => void;
  setMobileTab: (t: MobileTab) => void;
  setRightTab: (t: RightTab) => void;
  toggleCollapsed: (key: string, value?: boolean) => void;
  requestFocus: (section: SectionId | 'contact', path?: string) => void;
  setPendingImport: (r: ImportResult | null) => void;
  setLeftovers: (l: UiStore['leftovers']) => void;
  setPageCount: (n: number) => void;
  setBusy: (b: boolean) => void;
  showToast: (tone: 'error' | 'info' | 'success', text: string, action?: ToastAction) => void;
  clearToast: () => void;
  openAiDialog: (d: AiDialog) => void;
  closeAiDialog: () => void;
  setAiBusy: (b: UiStore['aiBusy']) => void;
  setTailor: (t: UiStore['tailor']) => void;
  /** Show the "Tailor to a job" panel on desktop and mobile. */
  showTailor: () => void;
  setReview: (r: UiStore['review']) => void;
  setReviewError: (e: string | null) => void;
  setReviewWithJob: (v: boolean) => void;
  setSkillHints: (h: UiStore['skillHints']) => void;
  /** Practice one interview question: opens it in the practice panel (the Practice tab on phones). */
  openPractice: (id: string | null) => void;
  /** Show the AI review panel on desktop and mobile. */
  showReview: () => void;
}

/** The phone tabs each part has: the cover letter has Edit and Preview, interview prep has Questions and Practice. */
export function mobileTabFor(mode: DocMode, tab: MobileTab): MobileTab {
  if (mode === 'letter') return tab === 'preview' ? tab : 'edit';
  if (mode === 'interview') return tab === 'practice' ? tab : 'edit';
  return tab === 'practice' ? 'edit' : tab;
}

export const useUiStore = create<UiStore>()((set) => ({
  started: false,
  docMode: 'resume',
  checkView: 'checks',
  mobileTab: 'edit',
  rightTab: 'preview',
  collapsed: {},
  focus: null,
  pendingImport: null,
  leftovers: null,
  pageCount: 0,
  busy: false,
  toast: null,
  aiDialog: null,
  aiBusy: null,
  tailor: null,
  review: null,
  reviewError: null,
  reviewWithJob: true,
  skillHints: null,
  practiceId: null,
  setStarted: (started) => set({ started }),
  setDocMode: (docMode) => set((s) => ({ docMode, mobileTab: mobileTabFor(docMode, s.mobileTab) })),
  setCheckView: (checkView) => set({ checkView }),
  clearForSwitch: () =>
    set({ tailor: null, review: null, reviewError: null, skillHints: null, leftovers: null, toast: null, focus: null, pageCount: 0, practiceId: null }),
  setMobileTab: (mobileTab) => set({ mobileTab }),
  setRightTab: (rightTab) => set({ rightTab }),
  toggleCollapsed: (key, value) =>
    set((s) => ({ collapsed: { ...s.collapsed, [key]: value ?? !s.collapsed[key] } })),
  requestFocus: (section, path) =>
    set((s) => ({
      focus: { section, path, nonce: (s.focus?.nonce ?? 0) + 1 },
      collapsed: { ...s.collapsed, [section]: false },
      mobileTab: 'edit',
    })),
  setPendingImport: (pendingImport) => set({ pendingImport }),
  setLeftovers: (leftovers) => set({ leftovers }),
  setPageCount: (pageCount) => set({ pageCount }),
  setBusy: (busy) => set({ busy }),
  showToast: (tone, text, action) => set((s) => ({ toast: { tone, text, action, nonce: (s.toast?.nonce ?? 0) + 1 } })),
  clearToast: () => set({ toast: null }),
  openAiDialog: (aiDialog) => set({ aiDialog }),
  closeAiDialog: () => set({ aiDialog: null }),
  setAiBusy: (aiBusy) => set({ aiBusy }),
  setTailor: (tailor) => set({ tailor }),
  showTailor: () => set({ rightTab: 'tailor', mobileTab: 'tailor', docMode: 'resume' }),
  setReview: (review) => set({ review }),
  setReviewError: (reviewError) => set({ reviewError }),
  setReviewWithJob: (reviewWithJob) => set({ reviewWithJob }),
  setSkillHints: (skillHints) => set({ skillHints }),
  openPractice: (practiceId) => set({ practiceId, docMode: 'interview', mobileTab: 'practice' }),
  showReview: () => set({ rightTab: 'review', mobileTab: 'review', docMode: 'resume' }),
}));
