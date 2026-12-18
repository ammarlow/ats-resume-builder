import { describe, expect, it } from 'vitest';
import { runChecks } from '../src/ats/rules';
import { mergeResumes } from '../src/import/merge';
import { emptyResume, newExperience } from '../src/model/factories';
import { sanitizeText, unsupportedChars } from '../src/pdf/sanitize';
import { findPlaceholders } from '../src/model/placeholders';
import { sampleResume } from './fixtures/sampleResume';

const failed = (r: ReturnType<typeof sampleResume>, pages = 1) =>
  runChecks(r, pages).filter((c) => !c.passed).map((c) => c.id);

describe('ATS checklist', () => {
  it('passes a complete resume (except the custom-heading tip)', () => {
    expect(failed(sampleResume())).toEqual([]);
  });

  it('flags the basics on an empty resume', () => {
    const ids = failed(emptyResume());
    expect(ids).toEqual(expect.arrayContaining(['name', 'email', 'phone', 'has-history', 'skills']));
  });

  it('catches order, missing fields, length and odd characters', () => {
    const r = sampleResume();
    r.experience.reverse();
    r.experience.push(newExperience({ title: 'Intern', bullets: ['I fixed bugs 🚀'] }));
    r.summary = 'word '.repeat(90);
    const ids = failed(r, 3);
    expect(ids).toEqual(expect.arrayContaining(['reverse-chrono', 'job-fields', 'first-person', 'summary-length', 'pages', 'characters']));
  });

  it('points each failed check at a field', () => {
    const r = sampleResume();
    r.contact.email = 'not-an-email';
    const email = runChecks(r, 1).find((c) => c.id === 'email')!;
    expect(email.passed).toBe(false);
    expect(email.target).toEqual({ section: 'contact', path: 'contact.email' });
  });
});

describe('sanitizing text for the PDF fonts', () => {
  it('keeps Western European text and maps the rest', () => {
    expect(sanitizeText('José Müller – “Café” • résumé')).toBe('José Müller – “Café” • résumé');
    expect(sanitizeText('Łukasz Dąbrowski → Kraków ✓')).toBe('Lukasz Dabrowski -> Kraków ');
    expect(unsupportedChars('Great job 🚀 ✓ Łukasz → next • ok')).toEqual(['🚀', '✓', 'Ł']);
  });
});

describe('merging an import', () => {
  it('replace keeps the template; add fills gaps and skips duplicates', () => {
    const current = sampleResume();
    current.templateId = 'modern';
    const incoming = sampleResume();
    incoming.contact.website = 'new.example.com';
    incoming.experience.push(newExperience({ title: 'Barista', company: 'Fourth Coffee', start: '2015-01' }));

    const replaced = mergeResumes(current, incoming, 'replace');
    expect(replaced.templateId).toBe('modern');
    expect(replaced.experience).toHaveLength(3);

    const added = mergeResumes(current, incoming, 'add');
    expect(added.contact.website).toBe(current.contact.website);
    expect(added.experience.map((e) => e.title)).toEqual(['Senior Software Engineer', 'Software Engineer', 'Barista']);
    expect(added.custom).toHaveLength(1);
  });
});

describe('merging keeps jobs newest first', () => {
  it('sorts added jobs by date', () => {
    const current = sampleResume();
    const incoming = sampleResume();
    incoming.experience = [newExperience({ title: 'Staff Engineer', company: 'Fabrikam', start: '2024-01', current: true }), newExperience({ title: 'Intern', company: 'Initech', start: '2016-06', end: '2016-08' })];
    const added = mergeResumes(current, incoming, 'add');
    expect(added.experience.map((e) => e.title)).toEqual(['Staff Engineer', 'Senior Software Engineer', 'Software Engineer', 'Intern']);
  });
});

describe('placeholder numbers in quotes', () => {
  it('finds quoted guesses that contain a number', () => {
    expect(findPlaceholders('Cut report time by "30%" and trained “12” new hires')).toEqual(['30%', '12']);
    expect(findPlaceholders('Grew revenue by "$1.2M" in "6 months"')).toEqual(['$1.2M', '6 months']);
  });

  it('ignores quoted names and never pairs quotes across separate quotations', () => {
    expect(findPlaceholders('Led "Project Atlas" for 30 clients and the "Blue" team')).toEqual([]);
    expect(findPlaceholders('Won "Best Paper"\nRaised 20% more "funds')).toEqual([]);
  });

  it('flags leftover guesses in the ATS check and points to the field', () => {
    const r = sampleResume();
    const ok = runChecks(r, 1).find((c) => c.id === 'placeholders')!;
    expect(ok.passed).toBe(true);
    r.experience[1].bullets.push('Cut onboarding time by "40%"');
    const bad = runChecks(r, 1).find((c) => c.id === 'placeholders')!;
    expect(bad.passed).toBe(false);
    expect(bad.severity).toBe('error');
    expect(bad.detail).toContain('“40%”');
    expect(bad.target).toEqual({ section: 'experience', path: `experience.${r.experience[1].id}.bullets` });
  });
});
