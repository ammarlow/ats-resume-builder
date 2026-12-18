import { useAiStore } from '../ai/store';

/**
 * A soft two-note chime for when AI work finishes. It is synthesized with the
 * Web Audio API, so there is no sound file to download.
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx ??= new AC();
  } catch {
    return null;
  }
  return ctx;
}

/**
 * Call while handling a click: browsers only let a page play sound after the
 * person has interacted with it, and Safari wants the audio started then.
 */
export function unlockSound() {
  if (!useAiStore.getState().sound) return;
  const c = audio();
  if (c?.state === 'suspended') void c.resume().catch(() => {});
}

export function playDoneSound() {
  if (!useAiStore.getState().sound) return;
  const c = audio();
  if (!c) return;
  if (c.state === 'suspended') void c.resume().catch(() => {});
  const start = c.currentTime + 0.02;
  const out = c.createGain();
  out.gain.value = 0.16;
  out.connect(c.destination);
  // G5 then C6, each with a quiet octave above for a bell-like tone.
  for (const [freq, at] of [[783.99, 0], [1046.5, 0.12]] as const) {
    for (const [mult, level] of [[1, 1], [2, 0.18]] as const) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      const t = start + at;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.8);
    }
  }
}
