// Writes sample files to tests/fixtures/files for manual testing in the browser.
// Run: npx vite-node scripts/make-fixtures.tsx
import { renderToBuffer } from '@react-pdf/renderer';
import { Document, Packer, Paragraph, Tab, TabStopType, TextRun } from 'docx';
import { writeFileSync } from 'node:fs';
import { ResumeDocument } from '../src/pdf/ResumeDocument';
import { linkedInMockPdf } from '../tests/fixtures/linkedinMock';
import { sampleResume } from '../tests/fixtures/sampleResume';

const dir = new URL('../tests/fixtures/files/', import.meta.url);

writeFileSync(new URL('linkedin-profile-mock.pdf', dir), await linkedInMockPdf());

const r = sampleResume();
r.templateId = 'modern';
writeFileSync(new URL('sample-resume.pdf', dir), await renderToBuffer(<ResumeDocument resume={r} />));

const right = [{ type: TabStopType.RIGHT, position: 9000 }];
const p = (text: string, bold = false) => new Paragraph({ children: [new TextRun({ text, bold })] });
const tabbed = (l: string, rt: string) => new Paragraph({ tabStops: right, children: [new TextRun({ text: l, bold: true }), new TextRun({ children: [new Tab(), rt] })] });
const b = (t: string) => new Paragraph({ text: t, bullet: { level: 0 } });
const doc = new Document({
  sections: [{
    children: [
      p('JANE DOE', true), p('Data Analyst'),
      p('jane.doe@example.com | 555-123-4567 | Chicago, IL | linkedin.com/in/janedoe'),
      p('PROFESSIONAL SUMMARY', true),
      p('Data analyst with 5 years of experience turning messy data into clear decisions for retail teams.'),
      p('EXPERIENCE', true),
      tabbed('Senior Data Analyst', 'March 2021 – Present'), p('Globex Corporation, Chicago, IL'),
      b('Built a forecasting model that cut stockouts by 18%.'), b('Automated weekly reporting, saving 6 hours per week.'),
      tabbed('Data Analyst', '06/2018 – 02/2021'), p('Initech'), b('Created Tableau dashboards for 12 regional managers.'),
      p('EDUCATION', true), tabbed('B.S. in Statistics, University of Illinois', 'May 2018'),
      p('SKILLS', true), p('Python, SQL, Tableau, Excel, A/B Testing'),
      p('INTERESTS', true), p('Chess, trail running ✓'),
    ],
  }],
});
writeFileSync(new URL('jane-doe.docx', dir), new Uint8Array(await Packer.toBuffer(doc)));
console.log('fixtures written');
