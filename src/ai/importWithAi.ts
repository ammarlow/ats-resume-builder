import type { ImportResult } from '../import/types';
import type { AiConfig } from './providers';
import { readResume, type TaskOptions } from './tasks';

/** Read an already-imported file again, this time with the user's AI provider. */
export async function readImportWithAi(result: ImportResult, cfg: AiConfig, opts: TaskOptions = {}): Promise<ImportResult> {
  // Always start from the built-in reading, which carries the file's text.
  const from = result.readBy === 'rules' ? result : result.alternative ?? result;
  const base: ImportResult = { ...from, alternative: undefined, aiError: undefined };
  const { resume, unplaced, truncated } = await readResume(cfg, base.text, base.source === 'linkedin', opts);
  const notices = [...base.notices];
  if (truncated) notices.unshift('This file is very long, so only its first part was sent to the AI.');
  return {
    ...base,
    resume,
    unmatched: unplaced,
    notices,
    readBy: 'ai',
    alternative: base,
  };
}

/** Switch the import review between the AI reading and the built-in one. */
export function swapReading(result: ImportResult): ImportResult | null {
  if (!result.alternative) return null;
  return { ...result.alternative, alternative: { ...result, alternative: undefined } };
}
