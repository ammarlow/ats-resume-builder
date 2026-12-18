import { AiError } from '../../ai/providers';
import { getAiConfig } from '../../ai/store';
import { reviewInput, reviewResume } from '../../ai/tasks';
import { isResumeEmpty } from '../../model/factories';
import type { Resume } from '../../model/resume';
import { useResumeStore, useUiStore } from '../../state/store';
import { beginAiWork } from './aiBusy';

const STEPS = [
  'Reading your resume…',
  'Comparing it with strong resumes from top companies…',
  'Scoring impact, clarity, relevance and presentation…',
  'Picking the changes that will matter most…',
];

/** Identifies what a review was made from, so the panel can tell when it is out of date. */
export function reviewSignature(r: Resume, pageCount: number, job: string): string {
  return `${reviewInput(r, pageCount).text}\n${job.trim()}`;
}

/** The job posting to review against: the saved one, unless the person turned that off. */
export function reviewJob(): string {
  return useUiStore.getState().reviewWithJob ? useResumeStore.getState().job.trim() : '';
}

let running = false;

/** Open the AI review panel and review the resume as it is now. */
export async function startReview() {
  const ui = useUiStore.getState();
  ui.showReview();
  const cfg = getAiConfig();
  if (!cfg) {
    ui.setReviewError('Set up AI first: add your API key and choose a model in AI settings.');
    return;
  }
  const resume = useResumeStore.getState().resume;
  if (isResumeEmpty(resume)) {
    ui.setReviewError('Add some of your experience first, then ask for a review.');
    return;
  }
  if (running) return;
  running = true;
  ui.setReviewError(null);
  const pages = ui.pageCount;
  const job = reviewJob();
  const work = beginAiWork('Reviewing your resume', STEPS);
  let done = false;
  try {
    const result = await reviewResume(cfg, resume, pages, job || undefined, { signal: work.signal });
    useUiStore.getState().setReview({ result, sig: reviewSignature(resume, pages, job) });
    done = true;
  } catch (e) {
    if (!work.signal.aborted) {
      if (!(e instanceof AiError)) console.error(e);
      useUiStore.getState().setReviewError(e instanceof AiError ? e.message : 'Something went wrong. Please try again.');
    }
  } finally {
    running = false;
    work.end(done);
  }
}
