import { renderToBuffer } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import { importBytes } from '../src/import';
import type { Resume, TemplateId } from '../src/model/resume';
import { ResumeDocument } from '../src/pdf/ResumeDocument';
import { sampleResume } from './fixtures/sampleResume';

/** Strip ids so two resumes can be compared by content. */
function content(r: Resume) {
  return {
    contact: r.contact,
    summary: r.summary,
    experience: r.experience.map(({ id: _, ...e }) => e),
    education: r.education.map(({ id: _, ...e }) => e),
    skills: r.skills.map(({ id: _, ...g }) => g),
    projects: r.projects.map(({ id: _, ...p }) => p),
    certifications: r.certifications.map(({ id: _, ...c }) => c),
    languages: r.languages.map(({ id: _, ...l }) => l),
    custom: r.custom.map((s) => ({ title: s.title, entries: s.entries.map(({ id: _, ...e }) => e) })),
  };
}

describe('ATS round trip: every template reads back into the same data', () => {
  it.each<TemplateId>(['classic', 'modern', 'compact'])('%s template', async (templateId) => {
    const original = sampleResume();
    original.templateId = templateId;
    const pdf = new Uint8Array(await renderToBuffer(<ResumeDocument resume={original} />));
    const result = await importBytes('resume.pdf', pdf, 'resume');

    expect(result.source).toBe('resume');
    expect(result.unmatched).toEqual([]);
    expect(result.resume.importFlags).toEqual({});
    expect(content(result.resume)).toEqual(content(original));
  });

  it('works with narrow margins, A4 paper and MM/YYYY dates', async () => {
    const original = sampleResume();
    original.templateId = 'compact';
    original.settings = { ...original.settings, margins: 'narrow', paperSize: 'A4', dateFormat: 'MM/YYYY', fontScale: 'S' };
    const pdf = new Uint8Array(await renderToBuffer(<ResumeDocument resume={original} />));
    const result = await importBytes('resume.pdf', pdf, 'resume');
    expect(content(result.resume)).toEqual(content(original));
  });

  it('leaves hidden sections out of the PDF', async () => {
    const original = sampleResume();
    original.settings.hiddenSections = ['projects'];
    const pdf = new Uint8Array(await renderToBuffer(<ResumeDocument resume={original} />));
    const result = await importBytes('resume.pdf', pdf, 'resume');
    expect(result.resume.projects).toEqual([]);
    expect(result.resume.experience).toHaveLength(2);
  });
});
