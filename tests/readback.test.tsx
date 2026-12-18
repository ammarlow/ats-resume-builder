import { renderToBuffer } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import { compareReadBack, readBackPdf } from '../src/ats/readBack';
import type { Resume } from '../src/model/resume';
import { ResumeDocument } from '../src/pdf/ResumeDocument';
import { sampleResume } from './fixtures/sampleResume';

const pdfOf = async (r: Resume) => new Uint8Array(await renderToBuffer(<ResumeDocument resume={r} />));

describe('What the ATS sees', () => {
  it('reads every detail of a clean resume back correctly', async () => {
    const r = sampleResume();
    const result = await readBackPdf(r, await pdfOf(r));
    expect(result.total).toBeGreaterThan(10);
    expect(result.ok).toBe(result.total);
    expect(result.unmatched).toEqual([]);
    expect(result.groups.map((g) => g.title)).toEqual(expect.arrayContaining(['Contact details', 'Summary', 'Work experience', 'Education', 'Skills']));
    expect(result.text).toContain('Jordan Rivera');
  });

  it('flags details that were read differently or not at all', () => {
    const original = sampleResume();
    const parsed = sampleResume();
    parsed.contact.email = '';
    parsed.experience[0] = { ...parsed.experience[0], title: 'Northwind Technologies', company: 'Senior Software Engineer' };
    parsed.experience[0].bullets = parsed.experience[0].bullets.slice(1);
    parsed.skills[0].items = parsed.skills[0].items.slice(1);
    const groups = compareReadBack(original, parsed);
    const field = (group: string, label: string) => groups.find((g) => g.title === group)?.fields.find((f) => f.label === label);

    expect(field('Contact details', 'Email')?.status).toBe('missing');
    const job = field('Work experience', 'Senior Software Engineer');
    expect(job?.status).toBe('different');
    expect(job?.found).toContain('Northwind Technologies · Senior Software Engineer');
    expect(job?.note).toMatch(/^2 of 3 bullet points/);
    expect(job?.target).toEqual({ section: 'experience', path: `experience.${original.experience[0].id}.title` });
    expect(field('Skills', 'Skills')?.note).toContain(original.skills[0].items[0]);
    expect(field('Contact details', 'Name')?.status).toBe('ok');
  });

  it('leaves out hidden sections and matches phone numbers and links loosely', () => {
    const original = sampleResume();
    original.settings.hiddenSections = ['projects'];
    const parsed = sampleResume();
    parsed.projects = [];
    parsed.contact.phone = '555.010.2030';
    parsed.contact.linkedin = 'https://www.linkedin.com/in/jordan-rivera-example/';
    const groups = compareReadBack(original, parsed);
    expect(groups.some((g) => g.title === 'Projects')).toBe(false);
    const contact = groups.find((g) => g.title === 'Contact details')!.fields;
    expect(contact.find((f) => f.label === 'Phone')?.status).toBe('ok');
    expect(contact.find((f) => f.label === 'LinkedIn')?.status).toBe('ok');
  });
});

describe('What the ATS sees: free-text sections', () => {
  it('accepts a custom entry whose words all came through, however they were split', () => {
    const original = sampleResume();
    original.custom = [{ id: 'aw', title: 'Honors & Awards', entries: [{ id: 'e1', heading: "President's Award 2022", subheading: '', dates: '', bullets: [] }] }];
    original.settings.sectionOrder.push('custom:aw');
    const parsed = sampleResume();
    parsed.custom = [{ id: 'x', title: 'Honors & Awards', entries: [{ id: 'y', heading: "President's Award", subheading: '', dates: '2022', bullets: [] }] }];
    const field = compareReadBack(original, parsed).find((g) => g.title === 'Honors & Awards')?.fields[0];
    expect(field?.status).toBe('ok');
    expect(field?.found).toBe("President's Award 2022");

    parsed.custom[0].entries[0].heading = 'Award';
    expect(compareReadBack(original, parsed).find((g) => g.title === 'Honors & Awards')?.fields[0].status).toBe('different');
  });
});
