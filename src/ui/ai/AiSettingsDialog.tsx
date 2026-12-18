import { useEffect, useState } from 'react';
import { AiError, complete, listModels, PROVIDER_LIST, PROVIDERS, type ProviderId } from '../../ai/providers';
import { aiConfigFrom, modelFor, useAiStore } from '../../ai/store';
import { useUiStore } from '../../state/store';
import { Checkbox, softInput } from '../fields/Fields';
import { Check, Eye, EyeOff, Shield, Sparkles, Spinner } from '../Icons';
import { btnGhost, btnPrimary, btnSecondary, Modal, ModalHeader } from '../Modal';
import { beginAiWork } from './aiBusy';
import { playDoneSound, unlockSound } from '../sound';

export function AiSettingsDialog() {
  const open = useUiStore((s) => s.aiDialog?.kind === 'settings');
  const close = useUiStore((s) => s.closeAiDialog);
  return (
    <Modal open={open} onClose={close} labelledBy="ai-settings-title" size="lg">
      <SettingsBody onDone={close} />
    </Modal>
  );
}

const OTHER = '__other__';
const inputCls = `h-10 ${softInput}`;

function SettingsBody({ onDone }: { onDone: () => void }) {
  const ai = useAiStore();
  const info = PROVIDERS[ai.provider];
  const key = ai.keys[ai.provider] ?? '';
  const model = modelFor(ai);
  const [showKey, setShowKey] = useState(false);
  const [loaded, setLoaded] = useState<Partial<Record<ProviderId, string[]>>>({});
  const [typing, setTyping] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    setStatus(null);
    setTyping(false);
  }, [ai.provider]);

  const options = [...new Set([...info.suggestedModels, ...(loaded[ai.provider] ?? [])])];
  if (model && !options.includes(model)) options.unshift(model);
  const useSelect = options.length > 0 && !typing;
  const ready = aiConfigFrom(ai) !== null;

  const loadModels = async () => {
    setLoadingModels(true);
    setStatus(null);
    const work = beginAiWork(`Loading models from ${info.short}`, ['Asking for the list of models your key can use…']);
    try {
      const list = await listModels({ provider: ai.provider, apiKey: key, model, baseUrl: ai.baseUrl }, undefined, work.signal);
      setLoaded((l) => ({ ...l, [ai.provider]: list }));
      setTyping(false);
      setStatus(
        list.length
          ? { tone: 'info', text: `Found ${list.length} model${list.length === 1 ? '' : 's'}.${model ? '' : ' Choose one from the list.'}` }
          : { tone: 'error', text: 'No models were found for this key. Type a model id instead.' },
      );
    } catch (e) {
      if (!work.signal.aborted) setStatus({ tone: 'error', text: e instanceof AiError ? e.message : 'Couldn’t load the model list.' });
    } finally {
      work.end();
      setLoadingModels(false);
    }
  };

  const test = async () => {
    const cfg = aiConfigFrom(ai);
    if (!cfg) {
      setStatus({ tone: 'error', text: `Add ${info.keyRequired ? 'your API key and ' : ''}a model${ai.provider === 'custom' ? ' and the server address' : ''} first.` });
      return;
    }
    setTesting(true);
    setStatus(null);
    const work = beginAiWork(`Testing the connection to ${info.short}`, ['Sending a short test message…', 'Waiting for the reply…']);
    const t0 = performance.now();
    try {
      await complete(cfg, { system: 'This is a connection test. Reply with the single word OK.', prompt: 'Reply with OK.', maxTokens: 20, signal: work.signal });
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      setStatus({ tone: 'ok', text: `Connected. ${info.short} (${cfg.model}) replied in ${secs} s.` });
    } catch (e) {
      if (!work.signal.aborted) setStatus({ tone: 'error', text: e instanceof AiError ? e.message : 'The test failed. Please try again.' });
    } finally {
      work.end();
      setTesting(false);
    }
  };

  const keyHost = info.keyUrl ? new URL(info.keyUrl).host : '';

  return (
    <div className="p-6">
      <ModalHeader
        id="ai-settings-title"
        icon={<Sparkles />}
        title="AI assistant"
        sub="Optional. Use your own AI account to read imported files, polish bullet points, write your summary and tailor your resume to a job."
      />

      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-medium text-stone-800">Provider</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PROVIDER_LIST.map((p) => (
            <label
              key={p.id}
              className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-stone-900/30 ${
                ai.provider === p.id ? 'border-primary bg-stone-50 font-medium text-stone-900 ring-1 ring-primary' : 'border-stone-200 text-stone-700 hover:bg-stone-50'
              }`}
            >
              <input type="radio" name="ai-provider" value={p.id} checked={ai.provider === p.id} onChange={() => ai.setProvider(p.id)} className="sr-only" />
              <span className={`size-2 shrink-0 rounded-full ${ai.keys[p.id] || (p.id === 'custom' && ai.baseUrl) ? 'bg-sage-500' : 'bg-stone-300'}`} aria-hidden="true" />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>

      {ai.provider === 'custom' ? (
        <div className="mt-5">
          <label htmlFor="ai-base-url" className="mb-1 block text-sm font-medium text-stone-800">Server address</label>
          <input
            id="ai-base-url"
            className={inputCls}
            value={ai.baseUrl}
            onChange={(e) => ai.setBaseUrl(e.target.value)}
            placeholder="http://localhost:11434/v1"
            spellCheck={false}
            autoComplete="off"
          />
          <p className="mt-1 text-sm text-stone-500">
            Any server with an OpenAI-style <code>/chat/completions</code> endpoint, such as Ollama or LM Studio running on your computer.
            It must allow requests from this page (CORS).
          </p>
        </div>
      ) : null}

      <div className="mt-5">
        <label htmlFor="ai-key" className="mb-1 block text-sm font-medium text-stone-800">
          API key{info.keyRequired ? '' : <span className="font-normal text-stone-500"> (optional)</span>}
        </label>
        <div className="flex gap-2">
          <input
            id="ai-key"
            type={showKey ? 'text' : 'password'}
            className={`${inputCls} font-mono`}
            value={key}
            onChange={(e) => ai.setKey(ai.provider, e.target.value)}
            placeholder={info.keyPlaceholder}
            spellCheck={false}
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
          />
          <button type="button" onClick={() => setShowKey((v) => !v)} className={`${btnSecondary} w-24 shrink-0 px-2`} aria-pressed={showKey}>
            {showKey ? <EyeOff /> : <Eye />} {showKey ? 'Hide' : 'Show'}
          </button>
        </div>
        {info.keyUrl ? (
          <p className="mt-1 text-sm text-stone-500">
            Create a key at{' '}
            <a href={info.keyUrl} target="_blank" rel="noreferrer noopener" className="font-medium text-stone-900 underline">{keyHost}</a>.
            {' '}{info.short} bills your account for what you use.
          </p>
        ) : null}
      </div>

      <div className="mt-5">
        <label htmlFor="ai-model" className="mb-1 block text-sm font-medium text-stone-800">Model</label>
        <div className="flex gap-2">
          {useSelect ? (
            <select
              id="ai-model"
              className={inputCls}
              value={model || ''}
              onChange={(e) => {
                if (e.target.value === OTHER) {
                  setTyping(true);
                  return;
                }
                ai.setModel(ai.provider, e.target.value);
              }}
            >
              {!model ? <option value="" disabled>Choose a model…</option> : null}
              {options.map((m) => <option key={m} value={m}>{m}</option>)}
              <option value={OTHER}>Type another model id…</option>
            </select>
          ) : (
            <input
              id="ai-model"
              className={`${inputCls} font-mono`}
              value={model}
              onChange={(e) => ai.setModel(ai.provider, e.target.value)}
              placeholder={ai.provider === 'openrouter' ? 'provider/model-name' : 'model id'}
              spellCheck={false}
              autoComplete="off"
            />
          )}
          <button type="button" onClick={() => void loadModels()} disabled={loadingModels} className={`${btnSecondary} w-24 shrink-0 px-2`}>
            {loadingModels ? <Spinner /> : null} Load list
          </button>
        </div>
        <p className="mt-1 text-sm text-stone-500">
          {options.length ? '' : 'Click “Load list” to see the models your key can use, or type a model id. '}
          Fast, low-cost models (names with “mini”, “flash” or “haiku”, for example) work well for everything here.
        </p>
      </div>

      <div className="mt-5 space-y-3 rounded-2xl border border-stone-200 p-4">
        <div>
          <Checkbox label="Remember my key on this device" checked={ai.remember} onChange={ai.setRemember} />
          <p className="mt-0.5 pl-6 text-sm text-stone-500">
            Saved in this browser only. On a shared computer, untick this: you’ll enter the key again after reloading the page.
          </p>
        </div>
        <div>
          <Checkbox
            label="Play a sound when AI finishes"
            checked={ai.sound}
            onChange={(v) => {
              ai.setSound(v);
              if (v) {
                unlockSound();
                playDoneSound();
              }
            }}
          />
          <p className="mt-0.5 pl-6 text-sm text-stone-500">A soft chime, so you can look away while it works.</p>
        </div>
        <div>
          <Checkbox label="Read imported files with AI" checked={ai.useForImport} onChange={ai.setUseForImport} />
          <p className="mt-0.5 pl-6 text-sm text-stone-500">
            When you import a resume or LinkedIn PDF, its text is sent to {info.mid} to fill in the fields.
            Untick to use the built-in reader, which keeps the file on your device.
          </p>
        </div>
      </div>

      <p className="mt-4 flex gap-2 rounded-xl bg-stone-100/70 px-3 py-2.5 text-sm leading-relaxed text-stone-600">
        <Shield className="mt-0.5 shrink-0 text-base text-stone-700" />
        <span>
          Requests go straight from this browser to {ai.provider === 'custom' ? info.mid : info.name}, never to any other server. The writing tools send your
          experience, education and skills, but not your name or contact details. Every suggestion is shown to you first;
          nothing changes until you apply it.
        </span>
      </p>

      {status ? (
        <p
          role={status.tone === 'error' ? 'alert' : 'status'}
          className={`mt-4 flex gap-2 rounded-xl px-3 py-2 text-sm [overflow-wrap:anywhere] ${
            status.tone === 'ok' ? 'bg-sage-50 text-sage-900' : status.tone === 'error' ? 'bg-red-50 text-red-800' : 'bg-stone-100 text-stone-700'
          }`}
        >
          {status.tone === 'ok' ? <Check className="mt-0.5 shrink-0" /> : null}
          {status.text}
        </p>
      ) : null}

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        {key ? (
          <button
            type="button"
            className={`${btnGhost} text-red-700 hover:bg-red-50 sm:mr-auto`}
            onClick={() => {
              ai.forgetKey(ai.provider);
              setStatus({ tone: 'info', text: 'Key removed from this device.' });
            }}
          >
            Remove key
          </button>
        ) : <span className="sm:mr-auto" />}
        <button type="button" onClick={() => void test()} disabled={testing} className={btnSecondary}>
          {testing ? <Spinner /> : null} Test connection
        </button>
        <button type="button" onClick={onDone} className={btnPrimary}>
          {ready ? 'Done' : 'Close'}
        </button>
      </div>
    </div>
  );
}
