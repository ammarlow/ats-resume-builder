import { useCallback, useEffect, useRef, useState } from 'react';
import { AiError, type AiConfig } from '../../ai/providers';
import { getAiConfig } from '../../ai/store';
import { useUiStore } from '../../state/store';
import { playDoneSound, unlockSound } from '../sound';

const DEFAULT_STEPS = ['Sending your request…', 'Waiting for the answer…', 'Still working. Longer answers can take up to a minute…'];

/**
 * Show the full-screen "AI is working" overlay until `end()` is called.
 * The overlay's Stop button aborts `signal`. `end(true)` also plays the
 * "done" chime. Call this while handling a click, so the chime is allowed.
 */
export function beginAiWork(title: string, steps: string[] = DEFAULT_STEPS) {
  const ctrl = new AbortController();
  unlockSound();
  useUiStore.getState().setAiBusy({
    title,
    steps,
    startedAt: Date.now(),
    cancel: () => ctrl.abort(),
  });
  return {
    signal: ctrl.signal,
    end: (done = false) => {
      useUiStore.getState().setAiBusy(null);
      if (done && !ctrl.signal.aborted) playDoneSound();
    },
  };
}

/**
 * Run AI requests behind the blocking overlay. Errors become a message for the
 * component to show; pressing Stop resolves to `undefined` with no error.
 */
export function useAiCall() {
  const [error, setError] = useState<string | null>(null);
  const live = useRef<AbortController | null>(null);

  const call = useCallback(async <T,>(
    overlay: { title: string; steps?: string[] },
    fn: (cfg: AiConfig, signal: AbortSignal) => Promise<T>,
  ): Promise<T | undefined> => {
    const cfg = getAiConfig();
    if (!cfg) {
      setError('Set up AI first: add your API key and choose a model in AI settings.');
      return undefined;
    }
    setError(null);
    const work = beginAiWork(overlay.title, overlay.steps);
    const ctrl = new AbortController();
    live.current = ctrl;
    work.signal.addEventListener('abort', () => ctrl.abort());
    let done = false;
    try {
      const out = await fn(cfg, ctrl.signal);
      done = true;
      return out;
    } catch (e) {
      if (ctrl.signal.aborted) return undefined;
      if (!(e instanceof AiError)) console.error(e);
      setError(e instanceof AiError ? e.message : 'Something went wrong. Please try again.');
      return undefined;
    } finally {
      if (live.current === ctrl) live.current = null;
      work.end(done);
    }
  }, []);

  // Stop any request still running if the component goes away.
  useEffect(() => () => live.current?.abort(), []);

  return { call, error, setError };
}
