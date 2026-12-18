import { useState } from 'react';
import { useAiReady } from '../../ai/store';
import { newSkillGroup } from '../../model/factories';
import { useResumeStore, useUiStore } from '../../state/store';
import { AiSkillsButton } from '../ai/AiButtons';
import { addSkills } from '../ai/skills';
import { AddButton, IconButton, SectionCard } from '../Cards';
import { fieldId, TextField, flaggedInput, softInput } from '../fields/Fields';
import { Plus, Trash } from '../Icons';

const tidy = (list: string[]) => list.map((s) => s.trim()).filter(Boolean).join(', ');

/**
 * Comma-separated skills. Keeps its own text while you type (so "Python, " stays
 * as typed) and shows changes made elsewhere, such as AI or Undo, as "A, B, C".
 */
function SkillsInput({ id, items, flagged, onChange }: { id: string; items: string[]; flagged: boolean; onChange: (items: string[]) => void }) {
  const outside = tidy(items);
  const [text, setText] = useState(outside);
  const [seen, setSeen] = useState(outside);
  if (outside !== seen) {
    setSeen(outside);
    if (outside !== tidy(text.split(','))) setText(outside);
  }
  const rows = Math.min(8, Math.max(2, Math.ceil(text.length / 60) + 1));
  return (
    <textarea
      id={id}
      rows={rows}
      value={text}
      onChange={(e) => {
        const next = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
        setText(e.target.value);
        setSeen(tidy(next));
        onChange(next);
      }}
      placeholder="Python, SQL, Tableau, Project management"
      className={`resize-y leading-relaxed ${flagged ? flaggedInput : softInput}`}
    />
  );
}

export function SkillsSection() {
  const groups = useResumeStore((s) => s.resume.skills);
  const update = useResumeStore((s) => s.update);
  const flags = useResumeStore((s) => s.resume.importFlags);
  const ready = useAiReady();
  const job = useResumeStore((s) => s.job.trim());
  const hints = useUiStore((s) => s.skillHints);
  const total = groups.reduce((n, g) => n + g.items.filter((x) => x.trim()).length, 0);
  const have = new Set(groups.flatMap((g) => g.items).map((s) => s.trim().toLowerCase()));
  const waiting = hints && hints.job === job ? hints.items.filter((s) => !have.has(s.toLowerCase())) : [];

  return (
    <SectionCard
      id="skills"
      title="Skills"
      count={total}
      description="Separate skills with commas. Borrow the exact words job postings use (say “Microsoft Excel”, not “spreadsheets”) so they’re easy to match. Groups are optional."
    >
      {ready ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-stone-100/70 px-3.5 py-2.5">
          <p className="min-w-[12rem] flex-1 text-sm leading-relaxed text-stone-700">
            {job
              ? 'Match your skills to the job posting saved in “Tailor to a job”, using only what your resume shows.'
              : 'Pull skills from your experience. Save a job posting in “Tailor to a job” to match its exact words.'}
          </p>
          <AiSkillsButton hasSkills={total > 0} forJob={!!job} />
        </div>
      ) : null}

      {groups.map((g, i) => {
        const p = `skills.${g.id}`;
        const edit = (field: string, fn: (x: typeof g) => void) =>
          update((d) => {
            const x = d.skills.find((y) => y.id === g.id);
            if (x) fn(x);
          }, `${p}.${field}`);
        return (
          <div key={g.id} className="flex items-start gap-2">
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-[10rem_1fr]">
              <TextField label="Group (optional)" path={`${p}.category`} value={g.category} onChange={(v) => edit('category', (x) => (x.category = v))} placeholder="Tools" />
              <div>
                <label htmlFor={fieldId(`${p}.items`)} className="mb-1 block text-sm font-medium text-stone-700">Skills</label>
                <SkillsInput id={fieldId(`${p}.items`)} items={g.items} flagged={!!flags[`${p}.items`]} onChange={(items) => edit('items', (x) => (x.items = items))} />
              </div>
            </div>
            <div className="pt-5">
              <IconButton label="Remove skill group" tone="danger" onClick={() => update((d) => void d.skills.splice(i, 1))}>
                <Trash />
              </IconButton>
            </div>
          </div>
        );
      })}

      {waiting.length ? (
        <div className="rounded-2xl border border-dashed border-stone-300 px-3.5 py-3">
          <p className="text-sm leading-relaxed text-stone-600">
            The job posting also asks for these, but your resume doesn’t show them yet. Add the ones you really have:
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {waiting.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => addSkills([s])}
                  aria-label={`Add ${s} to Skills`}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-card px-2.5 py-1 text-sm font-medium text-stone-700 transition-colors hover:border-stone-400 hover:bg-stone-50 hover:text-stone-900"
                >
                  <Plus /> {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <AddButton onClick={() => update((d) => void d.skills.push(newSkillGroup()))}>
        {groups.length ? 'Add skill group' : 'Add skills'}
      </AddButton>
    </SectionCard>
  );
}
