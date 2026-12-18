import { describe, expect, it } from 'vitest';
import { importBytes } from '../src/import';
import { linkedInMockPdf } from './fixtures/linkedinMock';

describe('LinkedIn "Save to PDF" import', () => {
  it('detects the layout and reads every section', async () => {
    const result = await importBytes('Profile.pdf', await linkedInMockPdf(), 'linkedin');
    const r = result.resume;
    expect(result.source).toBe('linkedin');
    expect(r.contact).toMatchObject({
      fullName: 'Maya Chen',
      headline: 'Senior Product Manager at Fabrikam | Payments and Fintech',
      location: 'Seattle, Washington, United States',
      email: 'maya.chen@example.com',
      phone: '+1 555 010 4477',
      linkedin: 'www.linkedin.com/in/maya-chen-example',
      website: 'mayachen.dev',
    });
    expect(r.summary).toContain('Product manager with 9 years of experience in payments.');
    expect(r.skills[0].items).toEqual(['Product Management', 'SQL', 'User Research']);
    expect(r.languages.map((l) => [l.name, l.proficiency])).toEqual([
      ['English', 'Native or Bilingual'],
      ['Mandarin', 'Full Professional Proficiency'],
    ]);
    expect(r.certifications.map((c) => c.name)).toEqual(['Certified Scrum Product Owner']);

    expect(r.experience.map((e) => [e.title, e.company, e.start, e.end, e.current, e.location])).toEqual([
      ['Senior Product Manager', 'Fabrikam', '2022-01', '', true, 'Seattle, Washington, United States'],
      ['Product Manager', 'Fabrikam', '2019-09', '2021-12', false, ''],
      ['Associate Product Manager', 'Tailspin Toys', '2016-06', '2019-08', false, 'Greater Seattle Area'],
    ]);
    expect(r.experience[0].bullets).toEqual([
      'Launched instant payouts used by 40,000 merchants.',
      'Grew payment volume 35% year over year.',
    ]);
    expect(r.experience[1].bullets).toEqual(['Owned the merchant onboarding funnel.']);

    expect(r.education).toHaveLength(1);
    expect(r.education[0]).toMatchObject({
      school: 'University of Washington',
      degree: 'Bachelor of Science (BS)',
      field: 'Informatics',
      start: '2012',
      end: '2016',
    });
    expect(r.custom.map((c) => c.title)).toEqual(['Honors & Awards']);
  });
});
