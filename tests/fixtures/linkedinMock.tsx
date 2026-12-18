import { Document, Page, Text, View, renderToBuffer } from '@react-pdf/renderer';

/**
 * A stand-in for LinkedIn's "Save to PDF" export, laid out the same way:
 * a left sidebar (Contact, Top Skills, Languages, Certifications, Honors-Awards)
 * and a main column (name, headline, location, Summary, Experience, Education),
 * with a "Page N of M" footer. Sizes follow the real export's hierarchy.
 */
const grey = '#666666';
const T = (p: { s: number; c?: string; b?: boolean; children: string; mt?: number }) => (
  <Text style={{ fontSize: p.s, color: p.c ?? '#181818', fontFamily: p.b ? 'Helvetica-Bold' : 'Helvetica', marginTop: p.mt ?? 0 }}>{p.children}</Text>
);

export function LinkedInMock() {
  return (
    <Document>
      <Page size="LETTER" style={{ flexDirection: 'row', fontFamily: 'Helvetica' }}>
        <View style={{ width: 190, backgroundColor: '#e8eef4', padding: 28 }}>
          <T s={13} b>Contact</T>
          <T s={10.5} mt={6}>maya.chen@example.com</T>
          <T s={10.5} mt={4}>+1 555 010 4477 (Mobile)</T>
          <T s={10.5} mt={4}>www.linkedin.com/in/maya-chen-</T>
          <T s={10.5}>example (LinkedIn)</T>
          <T s={10.5} mt={4}>mayachen.dev (Personal)</T>
          <T s={13} b mt={14}>Top Skills</T>
          <T s={10.5} mt={6}>Product Management</T>
          <T s={10.5}>SQL</T>
          <T s={10.5}>User Research</T>
          <T s={13} b mt={14}>Languages</T>
          <T s={10.5} mt={6}>English (Native or Bilingual)</T>
          <T s={10.5}>Mandarin (Full Professional</T>
          <T s={10.5}>Proficiency)</T>
          <T s={13} b mt={14}>Certifications</T>
          <T s={10.5} mt={6}>Certified Scrum Product Owner</T>
          <T s={13} b mt={14}>Honors-Awards</T>
          <T s={10.5} mt={6}>President's Award 2022</T>
        </View>
        <View style={{ flex: 1, padding: 28, paddingLeft: 30 }}>
          <T s={26}>Maya Chen</T>
          <T s={12} mt={4}>Senior Product Manager at Fabrikam | Payments and Fintech</T>
          <T s={10.5} c={grey} mt={4}>Seattle, Washington, United States</T>
          <T s={15.75} mt={16}>Summary</T>
          <T s={10.5} mt={6}>Product manager with 9 years of experience in payments.</T>
          <T s={10.5}>I lead cross-functional teams to ship secure, simple products.</T>
          <T s={15.75} mt={16}>Experience</T>
          <T s={12} mt={8}>Fabrikam</T>
          <T s={10.5} c={grey}>5 years 4 months</T>
          <T s={11.5} mt={6}>Senior Product Manager</T>
          <T s={10.5} c={grey}>January 2022 - Present (3 years)</T>
          <T s={10.5} c={grey}>Seattle, Washington, United States</T>
          <T s={10.5} mt={4}>- Launched instant payouts used by 40,000 merchants.</T>
          <T s={10.5}>- Grew payment volume 35% year over year.</T>
          <T s={11.5} mt={8}>Product Manager</T>
          <T s={10.5} c={grey}>September 2019 - December 2021 (2 years 4 months)</T>
          <T s={10.5} mt={4}>Owned the merchant onboarding funnel.</T>
          <T s={12} mt={12}>Tailspin Toys</T>
          <T s={11.5} mt={4}>Associate Product Manager</T>
          <T s={10.5} c={grey}>June 2016 - August 2019 (3 years 3 months)</T>
          <T s={10.5} c={grey}>Greater Seattle Area</T>
          <T s={10.5} mt={4}>Ran weekly customer interviews and usability tests.</T>
          <T s={15.75} mt={16}>Education</T>
          <T s={12} mt={8}>University of Washington</T>
          <T s={10.5} mt={2}>Bachelor of Science - BS, Informatics · (2012 - 2016)</T>
        </View>
        <Text fixed style={{ position: 'absolute', bottom: 18, left: 0, right: 0, textAlign: 'center', fontSize: 9, color: grey }} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </Page>
    </Document>
  );
}

export async function linkedInMockPdf(): Promise<Uint8Array> {
  return new Uint8Array(await renderToBuffer(<LinkedInMock />));
}
