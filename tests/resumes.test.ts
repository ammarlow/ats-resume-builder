import { beforeEach, describe, expect, it } from 'vitest';
import { emptyLetter } from '../src/model/letter';
import { loadStored, newSavedResume, normalizeSaved, useResumeStore } from '../src/state/store';
import { resumesInBackup } from '../src/ui/actions';
import { sampleResume } from './fixtures/sampleResume';

describe('stored resumes', () => {
  it('turns a version 1 save (one resume) into a list of one, keeping the job posting', () => {
    const resume = sampleResume();
    const { docs, activeId } = loadStored({ resume }, 'Senior PM at Acme');
    expect(docs).toHaveLength(1);
    expect(activeId).toBe(docs[0].id);
    expect(docs[0].resume.contact.fullName).toBe('Jordan Rivera');
    expect(docs[0].job).toBe('Senior PM at Acme');
    expect(docs[0].letter).toEqual(emptyLetter());
    expect(docs[0].name).toBe('My resume');
  });

  it('keeps several resumes and the active one', () => {
    const a = newSavedResume({ name: 'PM – Fintech' });
    const b = newSavedResume({ name: 'PM – Health', job: 'Health job' });
    const { docs, activeId } = loadStored({ docs: [a, b], activeId: b.id });
    expect(docs.map((d) => d.name)).toEqual(['PM – Fintech', 'PM – Health']);
    expect(activeId).toBe(b.id);
  });

  it('repairs broken data instead of crashing', () => {
    const a = newSavedResume();
    const { docs, activeId } = loadStored({ docs: [a, { ...a }, null, 'nonsense'], activeId: 'gone' });
    expect(docs).toHaveLength(2);
    expect(new Set(docs.map((d) => d.id)).size).toBe(2);
    expect(activeId).toBe(docs[0].id);
    expect(loadStored(undefined).docs).toHaveLength(1);
    expect(normalizeSaved({ name: '  ', letter: { body: 7 } })).toMatchObject({ name: 'My resume', letter: { body: '' }, job: '' });
  });
});

describe('switching between resumes', () => {
  beforeEach(() => useResumeStore.getState().clearAll());

  it('keeps edits with the resume they were made in', () => {
    const s = () => useResumeStore.getState();
    s().update((d) => void (d.contact.fullName = 'Jordan Rivera'));
    s().setJob('Job A');
    const first = s().activeId;

    const copy = s().create('PM – Health', 'copy');
    // A copy keeps the resume, but starts with its own job posting and cover letter.
    expect(s().resume.contact.fullName).toBe('Jordan Rivera');
    expect(s().job).toBe('');
    s().update((d) => void (d.contact.headline = 'Health PM'));
    s().updateLetter((d) => void (d.body = 'Dear team'));

    s().switchTo(first);
    expect(s().resume.contact.headline).toBe('');
    expect(s().job).toBe('Job A');
    expect(s().letter.body).toBe('');

    s().switchTo(copy);
    expect(s().resume.contact.headline).toBe('Health PM');
    expect(s().letter.body).toBe('Dear team');
    expect(s().docs.find((d) => d.id === copy)?.resume).toBe(s().resume);
  });

  it('starts a blank resume and renames it', () => {
    const s = () => useResumeStore.getState();
    s().update((d) => void (d.summary = 'Something'));
    const id = s().create('  ', 'blank');
    expect(s().resume.summary).toBe('');
    expect(s().docs.find((d) => d.id === id)?.name).toBe('My resume');
    s().rename(id, 'Data analyst');
    expect(s().docs.find((d) => d.id === id)?.name).toBe('Data analyst');
  });

  it('deletes with undo, and never deletes the last resume', () => {
    const s = () => useResumeStore.getState();
    const only = s().activeId;
    expect(s().remove(only)).toBeNull();

    const second = s().create('Second', 'blank');
    const removed = s().remove(second);
    expect(removed?.index).toBe(1);
    expect(s().docs).toHaveLength(1);
    expect(s().activeId).toBe(only);

    s().restore(removed!.doc, removed!.index);
    expect(s().docs.map((d) => d.id)).toEqual([only, second]);
    expect(s().activeId).toBe(second);
  });

  it('adds resumes from a backup without replacing any', () => {
    const s = () => useResumeStore.getState();
    const existing = s().activeId;
    const backup = [newSavedResume({ id: existing, name: 'Same id' }), newSavedResume({ name: 'Other' })];
    expect(s().addDocs(backup)).toBe(2);
    expect(s().docs).toHaveLength(3);
    expect(new Set(s().docs.map((d) => d.id)).size).toBe(3);
    expect(s().resume).toEqual(s().docs[1].resume);
  });
});

describe('backup files', () => {
  it('reads today’s backups, older single-resume backups and bare resumes', () => {
    const doc = newSavedResume({ name: 'PM' });
    expect(resumesInBackup({ app: 'ats-resume-builder', version: 2, resumes: [doc] })).toEqual([doc]);

    const old = resumesInBackup({ app: 'ats-resume-builder', resume: sampleResume() });
    expect(old).toHaveLength(1);
    expect(old[0]).toMatchObject({ name: 'Senior Software Engineer' });

    expect(resumesInBackup(sampleResume())).toHaveLength(1);
    expect(resumesInBackup({ hello: 'world' })).toEqual([]);
  });
});
