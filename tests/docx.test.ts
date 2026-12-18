import { Document, HeadingLevel, Packer, Paragraph, Tab, TabStopType, TextRun } from 'docx';
import { describe, expect, it } from 'vitest';
import { importBytes } from '../src/import';

const right = [{ type: TabStopType.RIGHT, position: 9000 }];
const p = (text: string, opts: { bold?: boolean; size?: number } = {}) =>
  new Paragraph({ children: [new TextRun({ text, bold: opts.bold, size: opts.size })] });
const bullet = (text: string) => new Paragraph({ text, bullet: { level: 0 } });
const tabbed = (left: string, rightText: string, bold = false) =>
  new Paragraph({ tabStops: right, children: [new TextRun({ text: left, bold }), new TextRun({ children: [new Tab(), rightText] })] });

async function docx(children: Paragraph[]): Promise<Uint8Array> {
  const doc = new Document({ sections: [{ children }] });
  return new Uint8Array(await Packer.toBuffer(doc));
}

describe('Word (.docx) import', () => {
  it('reads a typical resume with bold headings, tabbed dates and bullet lists', async () => {
    const bytes = await docx([
      p('JANE DOE', { bold: true, size: 32 }),
      p('Data Analyst'),
      p('jane.doe@example.com | 555-123-4567 | Chicago, IL | linkedin.com/in/janedoe'),
      p('PROFESSIONAL SUMMARY', { bold: true }),
      p('Data analyst with 5 years of experience turning messy data into clear decisions for retail teams.'),
      p('EXPERIENCE', { bold: true }),
      tabbed('Senior Data Analyst', 'March 2021 – Present', true),
      p('Globex Corporation, Chicago, IL'),
      bullet('Built a forecasting model that cut stockouts by 18%.'),
      bullet('Automated weekly reporting, saving 6 hours per week.'),
      tabbed('Data Analyst', '06/2018 – 02/2021', true),
      p('Initech'),
      bullet('Created Tableau dashboards for 12 regional managers.'),
      p('EDUCATION', { bold: true }),
      tabbed('B.S. in Statistics, University of Illinois', 'May 2018'),
      p('GPA: 3.6'),
      p('SKILLS', { bold: true }),
      p('Python, SQL, Tableau, Excel, A/B Testing'),
      p('CERTIFICATIONS', { bold: true }),
      p('Google Data Analytics Certificate, Google, 2020'),
    ]);
    const { resume: r, unmatched } = await importBytes('resume.docx', bytes, 'resume');

    expect(r.contact).toMatchObject({
      fullName: 'Jane Doe', headline: 'Data Analyst', email: 'jane.doe@example.com', phone: '555-123-4567',
      location: 'Chicago, IL', linkedin: 'linkedin.com/in/janedoe',
    });
    expect(r.summary).toMatch(/^Data analyst with 5 years/);
    expect(r.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.current])).toEqual([
      ['Senior Data Analyst', 'Globex Corporation', 'Chicago, IL', '2021-03', '', true],
      ['Data Analyst', 'Initech', '', '2018-06', '2021-02', false],
    ]);
    expect(r.experience[0].bullets).toHaveLength(2);
    expect(r.education[0]).toMatchObject({ school: 'University of Illinois', degree: 'B.S.', field: 'Statistics', end: '2018-05', gpa: '3.6' });
    expect(r.skills[0].items).toEqual(['Python', 'SQL', 'Tableau', 'Excel', 'A/B Testing']);
    expect(r.certifications[0]).toMatchObject({ name: 'Google Data Analytics Certificate', issuer: 'Google', date: '2020' });
    expect(unmatched).toEqual([]);
  });

  it('reads a resume with Word heading styles, company-first entries and skill groups', async () => {
    const bytes = await docx([
      new Paragraph({ text: 'Alex Kim', heading: HeadingLevel.TITLE }),
      p('alex.kim@example.com'),
      p('(555) 222-3333'),
      new Paragraph({ text: 'Work History', heading: HeadingLevel.HEADING_1 }),
      p('Contoso Ltd'),
      p('Marketing Manager'),
      p('Jan 2019 - Dec 2022'),
      p('- Grew organic traffic 150% in two years.'),
      p('- Managed a $2M annual ad budget.'),
      p('Fourth Coffee'),
      p('Marketing Specialist'),
      p('Jun 2016 - Dec 2018'),
      p('- Launched the loyalty email program.'),
      new Paragraph({ text: 'Education', heading: HeadingLevel.HEADING_1 }),
      p('Master of Business Administration'),
      p('Northwestern University'),
      p('2014 - 2016'),
      new Paragraph({ text: 'Skills', heading: HeadingLevel.HEADING_1 }),
      p('Marketing: SEO, SEM, Email campaigns'),
      p('Tools: Google Analytics, HubSpot'),
      new Paragraph({ text: 'Volunteer Work', heading: HeadingLevel.HEADING_1 }),
      p('Food Bank Coordinator'),
      p('2015 - 2020'),
    ]);
    const { resume: r } = await importBytes('alex.docx', bytes, 'resume');

    expect(r.contact).toMatchObject({ fullName: 'Alex Kim', email: 'alex.kim@example.com', phone: '(555) 222-3333' });
    expect(r.experience.map((e) => [e.title, e.company, e.start, e.end])).toEqual([
      ['Marketing Manager', 'Contoso Ltd', '2019-01', '2022-12'],
      ['Marketing Specialist', 'Fourth Coffee', '2016-06', '2018-12'],
    ]);
    expect(r.experience[0].bullets).toEqual(['Grew organic traffic 150% in two years.', 'Managed a $2M annual ad budget.']);
    expect(r.education[0]).toMatchObject({ school: 'Northwestern University', degree: 'Master of Business Administration', start: '2014', end: '2016' });
    expect(r.skills.map((g) => [g.category, g.items])).toEqual([
      ['Marketing', ['SEO', 'SEM', 'Email campaigns']],
      ['Tools', ['Google Analytics', 'HubSpot']],
    ]);
    expect(r.custom[0].title).toBe('Volunteer Work');
    expect(r.custom[0].entries[0]).toMatchObject({ heading: 'Food Bank Coordinator', dates: '2015 – 2020' });
  });

  it('reads a plain-text resume', async () => {
    const text = [
      'Sam Patel',
      'sam.patel@example.com • +1 (555) 444-1212 • Toronto, ON',
      '',
      'Experience',
      'Registered Nurse at Lakeside Hospital — 2019 – Present',
      '• Cared for 6–8 patients per shift in a 30-bed surgical unit.',
      '',
      'Education',
      'Bachelor of Science in Nursing — McMaster University — 2019',
      '',
      'Languages',
      'English (Native), French (Conversational)',
    ].join('\n');
    const { resume: r } = await importBytes('sam.txt', new TextEncoder().encode(text), 'resume');
    expect(r.contact).toMatchObject({ fullName: 'Sam Patel', email: 'sam.patel@example.com', location: 'Toronto, ON' });
    expect(r.experience[0]).toMatchObject({ title: 'Registered Nurse', company: 'Lakeside Hospital', start: '2019', current: true });
    expect(r.education[0]).toMatchObject({ school: 'McMaster University', degree: 'Bachelor of Science', field: 'Nursing', end: '2019' });
    expect(r.languages.map((l) => l.name)).toEqual(['English', 'French']);
  });

  it('explains unsupported files', async () => {
    await expect(importBytes('old.doc', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'resume')).rejects.toThrow(/\.doc/);
    await expect(importBytes('photo.png', new Uint8Array([0x89, 0x50]), 'resume')).rejects.toThrow(/PDF, Word/);
  });
});
