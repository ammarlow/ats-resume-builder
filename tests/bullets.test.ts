import { describe, expect, it } from 'vitest';
import { checkBullet, checkBullets, leadingVerb, verbFor } from '../src/ats/bullets';
import { runChecks } from '../src/ats/rules';
import { newExperience } from '../src/model/factories';
import { sampleResume } from './fixtures/sampleResume';

const ids = (text: string, opts = { requireVerb: true }) => checkBullet(text, opts).map((i) => i.id);
const fixOf = (text: string, opts: { current?: boolean; requireVerb?: boolean } = { requireVerb: true }) =>
  checkBullet(text, opts).find((i) => i.fix)?.fix;

describe('bullet checks', () => {
  it('knows action verbs in any tense', () => {
    expect(leadingVerb('Led a team of 5')).toBe('lead');
    expect(leadingVerb('Leads a team of 5')).toBe('lead');
    expect(leadingVerb('Shipped the app')).toBe('ship');
    expect(leadingVerb('Spearheaded a redesign')).toBe('spearhead');
    // Past-tense words outside the list still count as verbs.
    expect(leadingVerb('Instrumented the checkout flow')).toBe('instrumented');
    expect(leadingVerb('Open-source route planner')).toBeNull();
    expect(verbFor('plan', false)).toBe('Planned');
    expect(verbFor('oversee', false)).toBe('Oversaw');
    expect(verbFor('manage', true)).toBe('Manage');
  });

  it('passes strong bullets', () => {
    expect(ids('Led a team of 5 engineers to rebuild the billing platform, cutting invoice errors by 40%.')).toEqual([]);
    expect(ids('Spearheaded a redesign that doubled sign-ups')).toEqual([]);
  });

  it('rewrites duty phrases into actions, in the right tense', () => {
    expect(fixOf('Responsible for managing a team of 5 engineers')).toBe('Managed a team of 5 engineers');
    expect(fixOf('Responsible for managing a team of 5 engineers', { current: true, requireVerb: true })).toBe('Manage a team of 5 engineers');
    expect(fixOf('Tasked with planning 12 events a year')).toBe('Planned 12 events a year');
    expect(ids('Helped the team ship faster')).toContain('weak-start');
    expect(fixOf('Helped the team ship faster')).toBeUndefined();
    expect(checkBullet('Worked on the billing system')[0].message).toContain('doesn’t say what you did');
  });

  it('never offers an ungrammatical rewrite', () => {
    // "Answered phones and filing" would be wrong, so there is no one-click fix.
    expect(ids('Duties included answering phones and filing')).toContain('weak-start');
    expect(fixOf('Duties included answering phones and filing')).toBeUndefined();
    // "Training" is a noun here, not a verb.
    expect(fixOf('Training program for 50 new staff members')).toBeUndefined();
    expect(fixOf('Managing a team of 8 analysts')).toBe('Managed a team of 8 analysts');
    // "I am…" can't simply lose the "I".
    expect(fixOf('I am in charge of payroll for 40 staff')).toBeUndefined();
    expect(fixOf('I led the migration to AWS, cutting costs 30%')).toBe('Led the migration to AWS, cutting costs 30%');
  });

  it('flags filler, length and missing numbers', () => {
    expect(fixOf('Successfully launched the app to 2,000 users')).toBe('Launched the app to 2,000 users');
    expect(ids('Handled various customer requests etc. for the store')).toContain('filler');
    expect(ids('Built dashboards')).toEqual(['too-short', 'no-number']);
    expect(ids(`Built ${'a very long sentence '.repeat(12)}with 3 results`)).toContain('too-long');
    expect(ids('Cut costs by a third, saving thousands each month')).not.toContain('no-number');
  });

  it('only asks for a leading verb on jobs, and leaves other languages alone', () => {
    expect(ids('Open-source hiking route planner with 1,200 GitHub stars.', { requireVerb: false })).toEqual([]);
    expect(ids('Open-source hiking route planner with 1,200 GitHub stars.')).toEqual(['no-verb']);
    expect(ids('Mengurus pasukan seramai 5 orang di cawangan utama')).toEqual([]);
  });

  it('spots a verb used to start several bullets', () => {
    const reports = checkBullets(['Managed the roadmap for 3 products', '', 'Managed 4 vendor contracts worth $2M'], { requireVerb: true });
    expect(reports.map((r) => r.index)).toEqual([0, 2]);
    expect(reports[0].strong).toBe(true);
    const repeated = reports[1].issues.find((i) => i.id === 'repeated-verb');
    expect(repeated?.message).toContain('Led, Directed, Oversaw');
    // Quotes the other bullet's own word, and suggests verbs in this bullet's tense.
    const mixed = checkBullets(['Manage a team of 5 engineers', 'Managed 4 vendor contracts worth $2M'], { current: true, requireVerb: true });
    expect(mixed[1].issues[0].message).toBe('Another bullet already starts with “Manage”. Try Led, Directed, Oversaw.');
  });
});

describe('bullet tips in the ATS checklist', () => {
  it('asks for action verbs and numbers in job bullets', () => {
    const r = sampleResume();
    r.experience.push(newExperience({
      title: 'Intern', company: 'Acme', start: '2014-06', end: '2014-08',
      bullets: ['Responsible for answering emails', 'Worked on reports', 'Attended meetings with clients', 'Filed paperwork for the office'],
    }));
    r.experience[0].bullets = ['Led the billing rebuild', 'Designed the data pipeline'];
    const checks = runChecks(r, 1);
    const verbs = checks.find((c) => c.id === 'bullet-verbs')!;
    expect(verbs.passed).toBe(false);
    expect(verbs.detail).toMatch(/^2 bullets could start stronger/);
    expect(verbs.target).toEqual({ section: 'experience', path: `experience.${r.experience[2].id}.bullets` });
    const numbers = checks.find((c) => c.id === 'bullet-numbers')!;
    expect(numbers.passed).toBe(false);
    expect(numbers.detail).toMatch(/^2 of 8 job bullets/);
  });
});
