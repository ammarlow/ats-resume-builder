import { Document, Page, Text, View } from '@react-pdf/renderer';
import { greetingFor, hasGreeting, isSignOff, letterDate, letterParagraphs, type CoverLetter } from '../model/letter';
import type { Resume } from '../model/resume';
import { Letterhead, pageStyle } from './ResumeDocument';
import { sanitizeText } from './sanitize';
import { FONT_SCALE, TEMPLATES } from './templates';

const clean = (s: string) => sanitizeText(s ?? '').trim();

/**
 * The cover letter: the resume's letterhead and template, then the date,
 * who it is for, the greeting, the letter and the sign-off. Plain text in one
 * column, like the resume.
 */
export function LetterDocument({ resume, letter, date = new Date() }: { resume: Resume; letter: CoverLetter; date?: Date }) {
  const t = TEMPLATES[resume.templateId] ?? TEMPLATES.classic;
  const k = FONT_SCALE[resume.settings.fontScale] ?? 1;
  const name = clean(resume.contact.fullName);
  const recipient = clean(letter.recipient);
  const company = clean(letter.company);
  const paragraphs = letterParagraphs(letter.body).map(clean).filter(Boolean);
  // Someone who pastes a whole letter may include the greeting or sign-off: don't add a second one.
  const ownGreeting = paragraphs.length > 0 && hasGreeting(paragraphs[0]);
  const ownSignOff = paragraphs.length > 1 && isSignOff(paragraphs[paragraphs.length - 1]);
  const gap = t.base * k * 0.95;

  return (
    <Document
      title={name ? `${name} - Cover Letter` : 'Cover Letter'}
      author={name || undefined}
      subject="Cover letter"
      creator="Kertas"
      producer="Kertas"
      language="en"
    >
      <Page size={resume.settings.paperSize ?? 'LETTER'} style={{ ...pageStyle(resume), lineHeight: Math.max(t.lineHeight, 1.4) }}>
        <Letterhead resume={resume} />
        <View style={{ marginTop: t.sectionGap * 1.2 }}>
          <Text>{letterDate(date)}</Text>
          {recipient || company ? (
            <View style={{ marginTop: gap }}>
              {recipient ? <Text>{recipient}</Text> : null}
              {company ? <Text>{company}</Text> : null}
            </View>
          ) : null}
          {ownGreeting ? null : <Text style={{ marginTop: gap }}>{greetingFor({ ...letter, recipient })}</Text>}
          {paragraphs.map((p, i) => (
            <Text key={i} style={{ marginTop: gap }}>{p}</Text>
          ))}
          {ownSignOff ? null : (
            <View wrap={false} style={{ marginTop: gap }}>
              <Text>{clean(letter.closing) || 'Sincerely,'}</Text>
              {name ? <Text style={{ marginTop: gap * 1.6 }}>{name}</Text> : null}
            </View>
          )}
        </View>
      </Page>
    </Document>
  );
}
