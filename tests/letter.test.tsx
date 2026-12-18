import { renderToBuffer } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import type { AiConfig } from '../src/ai/providers';
import { coverLetterPrompt, parseCoverLetter, writeCoverLetter } from '../src/ai/tasks';
import { extractPdfItems, itemsToPlainText } from '../src/import/pdfText';
import { emptyLetter, greetingFor, letterParagraphs, normalizeLetter, wordCount } from '../src/model/letter';
import { LetterDocument } from '../src/pdf/LetterDocument';
import { sampleResume } from './fixtures/sampleResume';

const JOB = 'Senior Software Engineer, Payments Platform at Acme. You will design reliable billing systems in TypeScript and Go on AWS, mentor engineers and work with product managers on the roadmap.';
const cfg: AiConfig = { provider: 'anthropic', apiKey: 'test-key', model: 'claude-sonnet-5-5' };

function fakeFetch(reply: unknown) {
  const prompts: string[] = [];
  const fn = (async (_url: string, init: RequestInit = {}) => {
    const body = JSON.parse(init.body as string);
    prompts.push(body.messages?.[0]?.content ?? '');
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { fn, prompts };
}

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

describe('cover letter model', () => {
  it('splits paragraphs on blank lines and joins wrapped lines', () => {
    expect(letterParagraphs('First line\nstill first.\n\n\nSecond.')).toEqual(['First line still first.', 'Second.']);
    expect(wordCount('  one two\nthree ')).toBe(3);
    expect(greetingFor(emptyLetter())).toBe('Dear Hiring Manager,');
    expect(greetingFor({ ...emptyLetter(), recipient: 'Ms. Shah' })).toBe('Dear Ms. Shah,');
    expect(normalizeLetter({ body: 'Hi', closing: 3 })).toEqual({ company: '', recipient: '', body: 'Hi', closing: 'Sincerely,' });
  });
});

describe('cover letter PDF', () => {
  async function textOf(letter = emptyLetter()) {
    const pdf = new Uint8Array(await renderToBuffer(<LetterDocument resume={sampleResume()} letter={letter} date={new Date(2026, 11, 17)} />));
    return itemsToPlainText(await extractPdfItems(pdf));
  }

  it('has the letterhead, date, recipient, greeting, letter and sign-off, in reading order', async () => {
    const text = await textOf({ company: 'Acme', recipient: 'Priya Shah', body: 'I build billing systems.\n\nLet’s talk.', closing: 'Kind regards,' });
    const order = ['Jordan Rivera', 'jordan.rivera@example.com', 'December 17, 2026', 'Priya Shah', 'Acme', 'Dear Priya Shah,', 'I build billing systems.', 'Let’s talk.', 'Kind regards,'];
    let at = -1;
    for (const part of order) {
      const i = text.indexOf(part, at + 1);
      expect(i, part).toBeGreaterThan(at);
      at = i;
    }
    expect(text.lastIndexOf('Jordan Rivera')).toBeGreaterThan(text.indexOf('Kind regards,'));
  });

  it('doesn’t add a second greeting or sign-off to a pasted letter', async () => {
    const text = await textOf({ ...emptyLetter(), body: 'Dear Ms. Lee,\n\nI build billing systems.\n\nBest regards,\nJordan' });
    expect(text).not.toContain('Dear Hiring Manager');
    expect(text).not.toContain('Sincerely');
    expect(text).toContain('Dear Ms. Lee,');
  });
});

describe('AI cover letter', () => {
  it('sends the resume and job, but not contact details', () => {
    const p = coverLetterPrompt(sampleResume(), JOB, 'Moving to Austin in March');
    expect(p.startsWith('Write a cover letter')).toBe(true);
    expect(p).toContain('Northwind Technologies');
    expect(p).toContain('Payments Platform at Acme');
    expect(p).toContain('What the person wants to mention: "Moving to Austin in March"');
    expect(p).toContain('Leave out the greeting');
    expect(p).not.toContain('jordan.rivera@example.com');
    expect(p).not.toContain('(555) 010-2030');
    expect(coverLetterPrompt(sampleResume(), JOB, '', 'My draft').startsWith('Improve this cover letter')).toBe(true);
  });

  it('drops a greeting or sign-off the AI added anyway', () => {
    const out = parseCoverLetter(JSON.stringify({ company: 'Acme', hiringManager: '', paragraphs: ['Dear Hiring Manager,', words(40), words(40), 'Sincerely, Jordan'] }));
    expect(out.paragraphs).toHaveLength(2);
    expect(out.company).toBe('Acme');
    expect(() => parseCoverLetter(JSON.stringify({ paragraphs: ['Too short.'] }))).toThrow();
  });

  it('writes a letter for the job posting', async () => {
    const { fn, prompts } = fakeFetch({ company: 'Acme', hiringManager: 'Priya Shah', paragraphs: [words(50), words(50)] });
    const out = await writeCoverLetter(cfg, sampleResume(), JOB, { fetchImpl: fn });
    expect(out).toMatchObject({ company: 'Acme', recipient: 'Priya Shah' });
    expect(prompts).toHaveLength(1);
    await expect(writeCoverLetter(cfg, sampleResume(), 'Too short', { fetchImpl: fn })).rejects.toThrow(/job posting/);
  });
});
