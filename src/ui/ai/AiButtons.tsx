import { useAiReady } from '../../ai/store';
import { useUiStore } from '../../state/store';
import { Sparkles } from '../Icons';
import { generateSkills } from './skills';

export const smallBtn =
  'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-stone-300 bg-card px-2.5 text-sm font-medium text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-50';

/** "Write with AI" in a job's or project's bullet-points header. Hidden when AI isn't set up. */
export function AiBulletsButton({ section, id, hasBullets }: { section: 'experience' | 'projects'; id: string; hasBullets: boolean }) {
  const ready = useAiReady();
  const open = useUiStore((s) => s.openAiDialog);
  if (!ready) return null;
  return (
    <button type="button" className={smallBtn} onClick={() => open({ kind: 'bullets', section, id })}>
      <Sparkles /> {hasBullets ? 'Improve with AI' : 'Write with AI'}
    </button>
  );
}

/** "Write with AI" in the summary header. Hidden when AI isn't set up. */
export function AiSummaryButton({ hasSummary }: { hasSummary: boolean }) {
  const ready = useAiReady();
  const open = useUiStore((s) => s.openAiDialog);
  if (!ready) return null;
  return (
    <button type="button" className={smallBtn} onClick={() => open({ kind: 'summary' })}>
      <Sparkles /> {hasSummary ? 'Improve with AI' : 'Write with AI'}
    </button>
  );
}

/** Write or regenerate the Skills section, matched to the saved job posting. Hidden when AI isn't set up. */
export function AiSkillsButton({ hasSkills, forJob }: { hasSkills: boolean; forJob: boolean }) {
  const ready = useAiReady();
  if (!ready) return null;
  return (
    <button type="button" className={smallBtn} onClick={() => void generateSkills()}>
      <Sparkles /> {hasSkills ? (forJob ? 'Regenerate for the job' : 'Regenerate with AI') : forJob ? 'Add skills for the job' : 'Write with AI'}
    </button>
  );
}
