import { AiError } from '../../ai/providers';
import { getAiConfig } from '../../ai/store';
import { suggestSkills } from '../../ai/tasks';
import { newSkillGroup } from '../../model/factories';
import type { SkillGroup } from '../../model/resume';
import { useResumeStore, useUiStore } from '../../state/store';
import { beginAiWork } from './aiBusy';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function restoreSkills(before: SkillGroup[]) {
  useResumeStore.getState().update((d) => void (d.skills = before));
}

/**
 * Add skills to the first skill group, skipping ones already listed.
 * Returns the skills that were added.
 */
export function addSkills(list: string[]): string[] {
  const have = new Set(useResumeStore.getState().resume.skills.flatMap((g) => g.items).map((s) => s.trim().toLowerCase()).filter(Boolean));
  const add: string[] = [];
  for (const s of list.map((x) => x.trim()).filter(Boolean)) {
    if (have.has(s.toLowerCase())) continue;
    have.add(s.toLowerCase());
    add.push(s);
  }
  if (!add.length) return [];
  useResumeStore.getState().update((d) => {
    if (!d.skills.length) d.skills.push(newSkillGroup());
    const g = d.skills[0];
    g.items = [...g.items.map((s) => s.trim()).filter(Boolean), ...add];
  });
  return add;
}

/** Add skills and say so, with Undo. */
export function addSkillsWithToast(list: string[], from: string): string[] {
  const before = useResumeStore.getState().resume.skills;
  const added = addSkills(list);
  if (added.length) {
    useUiStore.getState().showToast(
      'success',
      `Added ${plural(added.length, 'skill')} ${from}: ${added.slice(0, 4).join(', ')}${added.length > 4 ? '…' : ''}`,
      { label: 'Undo', run: () => restoreSkills(before) },
    );
  }
  return added;
}

let running = false;

/**
 * Write the whole Skills section with AI, matched to the saved job posting when
 * there is one. It replaces the current skills straight away, with Undo.
 */
export async function generateSkills() {
  const ui = useUiStore.getState();
  const cfg = getAiConfig();
  if (!cfg) {
    ui.openAiDialog({ kind: 'settings' });
    return;
  }
  if (running) return;
  running = true;
  const job = useResumeStore.getState().job.trim();
  const work = beginAiWork(
    job ? 'Matching your skills to the job' : 'Writing your skills',
    job
      ? ['Reading the job posting…', 'Finding the skills your experience shows…', 'Using the posting’s exact words…', 'Grouping your skills…']
      : ['Reading your experience…', 'Finding the skills your work shows…', 'Grouping your skills…'],
  );
  let done = false;
  try {
    const out = await suggestSkills(cfg, useResumeStore.getState().resume, job || undefined, { signal: work.signal });
    const before = useResumeStore.getState().resume.skills;
    const had = before.some((g) => g.items.some((s) => s.trim()));
    useResumeStore.getState().update((d) => {
      d.skills = out.groups.map((g) => newSkillGroup({ category: g.category, items: g.items }));
      // The old groups are gone, so their import review flags go too.
      for (const k of Object.keys(d.importFlags)) if (k.startsWith('skills.')) delete d.importFlags[k];
    });
    done = true;
    ui.setSkillHints(job && out.notInResume.length ? { job, items: out.notInResume } : null);
    ui.requestFocus('skills');
    const count = out.groups.reduce((n, g) => n + g.items.length, 0);
    const more = job && out.notInResume.length
      ? ` ${plural(out.notInResume.length, 'more skill')} from the posting ${out.notInResume.length === 1 ? 'is' : 'are'} waiting under Skills: add ${out.notInResume.length === 1 ? 'it if it’s' : 'the ones that are'} true for you.`
      : '';
    ui.showToast('success', `${had ? 'Skills updated' : 'Skills added'}${job ? ' for the job' : ''}: ${plural(count, 'skill')}.${more}`, {
      label: 'Undo',
      run: () => restoreSkills(before),
    });
  } catch (e) {
    if (!work.signal.aborted) {
      if (!(e instanceof AiError)) console.error(e);
      ui.showToast('error', e instanceof AiError ? e.message : 'Something went wrong. Please try again.');
    }
  } finally {
    running = false;
    work.end(done);
  }
}
