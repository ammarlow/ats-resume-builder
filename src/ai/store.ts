import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { PROVIDERS, type AiConfig, type ProviderId } from './providers';

/**
 * AI settings. Optional: the app works fully without them.
 * Keys are kept in localStorage only when the user ticks "Remember".
 */
interface AiStore {
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
  baseUrl: string;
  remember: boolean;
  /** Read imported files with AI instead of the built-in rules. */
  useForImport: boolean;
  /** Play a chime when AI work finishes. */
  sound: boolean;
  setProvider: (p: ProviderId) => void;
  setKey: (p: ProviderId, key: string) => void;
  setModel: (p: ProviderId, model: string) => void;
  setBaseUrl: (url: string) => void;
  setRemember: (v: boolean) => void;
  setUseForImport: (v: boolean) => void;
  setSound: (v: boolean) => void;
  forgetKey: (p: ProviderId) => void;
}

export const AI_STORAGE_KEY = 'ats-resume:ai';

export const useAiStore = create<AiStore>()(
  persist(
    (set) => ({
      provider: 'anthropic',
      keys: {},
      models: {},
      baseUrl: '',
      remember: true,
      useForImport: true,
      sound: true,
      setProvider: (provider) => set({ provider }),
      setKey: (p, key) => set((s) => ({ keys: { ...s.keys, [p]: key.trim() } })),
      setModel: (p, model) => set((s) => ({ models: { ...s.models, [p]: model.trim() } })),
      setBaseUrl: (baseUrl) => set({ baseUrl: baseUrl.trim() }),
      setRemember: (remember) => set({ remember }),
      setUseForImport: (useForImport) => set({ useForImport }),
      setSound: (sound) => set({ sound }),
      forgetKey: (p) => set((s) => {
        const keys = { ...s.keys };
        delete keys[p];
        return { keys };
      }),
    }),
    {
      name: AI_STORAGE_KEY,
      version: 1,
      partialize: (s) => ({
        provider: s.provider,
        keys: s.remember ? s.keys : {},
        models: s.models,
        baseUrl: s.baseUrl,
        remember: s.remember,
        useForImport: s.useForImport,
        sound: s.sound,
      }),
    },
  ),
);

type AiSettings = Pick<AiStore, 'provider' | 'keys' | 'models' | 'baseUrl'>;

export function modelFor(s: AiSettings, p: ProviderId = s.provider): string {
  return s.models[p] ?? PROVIDERS[p].defaultModel;
}

/** The settings the AI features need, or null when AI isn't set up. */
export function aiConfigFrom(s: AiSettings): AiConfig | null {
  const info = PROVIDERS[s.provider];
  const apiKey = s.keys[s.provider] ?? '';
  const model = modelFor(s);
  if (info.keyRequired && !apiKey) return null;
  if (!model) return null;
  if (s.provider === 'custom' && !/^https?:\/\//i.test(s.baseUrl)) return null;
  return { provider: s.provider, apiKey, model, baseUrl: s.baseUrl };
}

export const getAiConfig = () => aiConfigFrom(useAiStore.getState());

/** True when an AI provider, key and model are set. */
export function useAiReady(): boolean {
  return useAiStore((s) => aiConfigFrom(s) !== null);
}

