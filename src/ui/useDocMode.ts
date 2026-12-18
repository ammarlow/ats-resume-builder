import { useEffect } from 'react';
import { useAiReady } from '../ai/store';
import { useUiStore, type DocMode } from '../state/store';

/**
 * The open part of the resume. Interview prep needs AI: if AI is turned off
 * while it's open, go back to the resume (the prep stays saved).
 */
export function useDocMode(): DocMode {
  const docMode = useUiStore((s) => s.docMode);
  const setDocMode = useUiStore((s) => s.setDocMode);
  const aiReady = useAiReady();
  const hidden = docMode === 'interview' && !aiReady;
  useEffect(() => {
    if (hidden) setDocMode('resume');
  }, [hidden, setDocMode]);
  return hidden ? 'resume' : docMode;
}
