import { Document, Font, Link, Page, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { formatDate, formatRange } from '../model/dates';
import {
  customSectionId, isCustomSection, SECTION_TITLES, type CustomSection, type Resume, type SectionId,
} from '../model/resume';
import { sanitizeText } from './sanitize';
import { FONT_SCALE, TEMPLATES, type TemplateStyle } from './templates';

// Never hyphenate: a split word ("Engi-neer") can break ATS keyword matching.
Font.registerHyphenationCallback((word) => [word]);

const clean = (s: string) => sanitizeText(s ?? '').trim();
const cleanBullet = (s: string) => clean(s).replace(/^[•\-–—*·]\s*/, '');
const nonEmpty = (list: string[]) => list.map(cleanBullet).filter(Boolean);

function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}
function href(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

export function hasContent(r: Resume, id: SectionId): boolean {
  if (isCustomSection(id)) {
    const c = r.custom.find((s) => s.id === customSectionId(id));
    return !!c && c.entries.some((e) => clean(e.heading) || clean(e.subheading) || nonEmpty(e.bullets).length);
  }
  switch (id) {
    case 'summary': return !!clean(r.summary);
    case 'experience': return r.experience.some((e) => clean(e.title) || clean(e.company));
    case 'education': return r.education.some((e) => clean(e.school) || clean(e.degree));
    case 'skills': return r.skills.some((g) => nonEmpty(g.items).length > 0);
    case 'projects': return r.projects.some((p) => clean(p.name));
    case 'certifications': return r.certifications.some((c) => clean(c.name));
    case 'languages': return r.languages.some((l) => clean(l.name));
  }
}

export function ResumeDocument({ resume }: { resume: Resume }) {
  const t = TEMPLATES[resume.templateId] ?? TEMPLATES.classic;
  const k = FONT_SCALE[resume.settings.fontScale] ?? 1;
  const fmt = resume.settings.dateFormat;
  const name = clean(resume.contact.fullName);

  const ctx: Ctx = { t, k, fmt };
  const visible = resume.settings.sectionOrder.filter(
    (id) => !resume.settings.hiddenSections.includes(id) && hasContent(resume, id),
  );

  return (
    <Document
      title={name ? `${name} - Resume` : 'Resume'}
      author={name || undefined}
      subject="Resume"
      creator="Kertas"
      producer="Kertas"
      language="en"
    >
      <Page size={resume.settings.paperSize ?? 'LETTER'} style={pageStyle(resume)}>
        <Letterhead resume={resume} />

        {visible.map((id) => {
          const blocks = sectionBlocks(id, resume, ctx);
          return (
            <View key={id} style={{ marginTop: t.sectionGap }}>
              {/* A heading never sits alone at the bottom of a page: it stays with the first item. */}
              <View wrap={false}>
                <Heading ctx={ctx}>
                  {isCustomSection(id)
                    ? clean(resume.custom.find((s) => s.id === customSectionId(id))?.title ?? '') || 'Additional Information'
                    : SECTION_TITLES[id]}
                </Heading>
                {blocks[0]}
              </View>
              {blocks.slice(1)}
            </View>
          );
        })}
      </Page>
    </Document>
  );
}

/** The template's page: paper size, margins, font and text size. Shared with the cover letter. */
export function pageStyle(resume: Resume) {
  const t = TEMPLATES[resume.templateId] ?? TEMPLATES.classic;
  const k = FONT_SCALE[resume.settings.fontScale] ?? 1;
  const margin = t.margins[resume.settings.margins] ?? t.margins.normal;
  return {
    paddingVertical: margin * 0.85,
    paddingHorizontal: margin,
    fontFamily: t.font,
    fontSize: t.base * k,
    lineHeight: t.lineHeight,
    color: t.text,
  };
}

/** Name, headline and contact details at the top of the page. The cover letter uses it too, so the two match. */
export function Letterhead({ resume }: { resume: Resume }) {
  const t = TEMPLATES[resume.templateId] ?? TEMPLATES.classic;
  const k = FONT_SCALE[resume.settings.fontScale] ?? 1;
  const c = resume.contact;
  const name = clean(c.fullName);
  const contactItems: ReactNode[] = [];
  const pushContact = (text: string, link?: string) => {
    const v = clean(text);
    if (!v) return;
    if (contactItems.length) contactItems.push(' | ');
    contactItems.push(
      link ? (
        <Link key={v} src={link} style={{ color: t.text, textDecoration: 'none' }}>{v}</Link>
      ) : (
        v
      ),
    );
  };
  pushContact(c.email, c.email ? `mailto:${clean(c.email)}` : undefined);
  pushContact(c.phone);
  pushContact(c.location);
  pushContact(displayUrl(c.linkedin), c.linkedin ? href(clean(c.linkedin)) : undefined);
  pushContact(displayUrl(c.website), c.website ? href(clean(c.website)) : undefined);

  return (
    <View style={{ marginBottom: t.sectionGap * 0.6, textAlign: t.nameAlign }}>
      {name ? (
        <Text style={{ fontFamily: t.fontBold, fontSize: t.nameSize * k, lineHeight: 1.15, color: t.text }}>{name}</Text>
      ) : null}
      {clean(c.headline) ? (
        <Text style={{ fontSize: t.headlineSize * k, marginTop: 2, color: t.muted }}>{clean(c.headline)}</Text>
      ) : null}
      {contactItems.length ? (
        <Text style={{ marginTop: 3, fontSize: t.base * k * 0.97 }}>{contactItems}</Text>
      ) : null}
    </View>
  );
}

interface Ctx {
  t: TemplateStyle;
  k: number;
  fmt: Resume['settings']['dateFormat'];
}

function Heading({ ctx, children }: { ctx: Ctx; children: string }) {
  const { t, k } = ctx;
  return (
    <View
      style={{
        marginBottom: t.entryGap * 0.7,
        paddingBottom: t.headingRule ? 2 : 0,
        borderBottomWidth: t.headingRule ? 0.75 : 0,
        borderBottomColor: t.headingColor,
      }}
    >
      <Text
        style={{
          fontFamily: t.fontBold,
          fontSize: t.headingSize * k,
          color: t.headingColor,
          letterSpacing: t.headingLetterSpacing,
          textTransform: t.headingUpper ? 'uppercase' : 'none',
        }}
      >
        {children}
      </Text>
    </View>
  );
}

/** A section's content as separate blocks (entries, lines, paragraphs), so pages can break between them. */
function sectionBlocks(id: SectionId, resume: Resume, ctx: Ctx): ReactNode[] {
  const { t, fmt } = ctx;
  if (isCustomSection(id)) {
    const section = resume.custom.find((s) => s.id === customSectionId(id));
    return section ? customBlocks(section, ctx) : [];
  }
  switch (id) {
    case 'summary':
      return clean(resume.summary)
        .split(/\n+/)
        .map((p, i) => (
          <Text key={i} style={{ marginTop: i ? 3 : 0 }}>{p.trim()}</Text>
        ));
    case 'experience':
      return resume.experience
        .filter((e) => clean(e.title) || clean(e.company))
        .map((e, i) => (
          <Entry
            key={e.id}
            ctx={ctx}
            first={i === 0}
            title={clean(e.title) || clean(e.company)}
            subtitle={clean(e.title) ? clean(e.company) : ''}
            location={clean(e.location)}
            dates={formatRange(e.start, e.end, e.current, fmt)}
            bullets={nonEmpty(e.bullets)}
          />
        ));
    case 'education':
      return resume.education
        .filter((e) => clean(e.school) || clean(e.degree))
        .map((e, i) => {
          const degree = [clean(e.degree), clean(e.field)].filter(Boolean).join(' in ');
          const sub = [degree, clean(e.gpa) ? `GPA: ${clean(e.gpa)}` : ''].filter(Boolean).join(' | ');
          return (
            <Entry
              key={e.id}
              ctx={ctx}
              first={i === 0}
              title={clean(e.school) || degree}
              subtitle={clean(e.school) ? sub : clean(e.gpa) ? `GPA: ${clean(e.gpa)}` : ''}
              location={clean(e.location)}
              dates={formatRange(e.start, e.end, false, fmt)}
              bullets={nonEmpty(e.details)}
            />
          );
        });
    case 'skills':
      return resume.skills
        .filter((g) => nonEmpty(g.items).length)
        .map((g) => (
          <Text key={g.id} style={{ marginBottom: 1.5 }}>
            {clean(g.category) ? <Text style={{ fontFamily: t.fontBold }}>{clean(g.category)}: </Text> : null}
            {nonEmpty(g.items).join(', ')}
          </Text>
        ));
    case 'projects':
      return resume.projects
        .filter((p) => clean(p.name))
        .map((p, i) => (
          <Entry
            key={p.id}
            ctx={ctx}
            first={i === 0}
            title={clean(p.name)}
            titleExtra={clean(p.link) ? displayUrl(clean(p.link)) : ''}
            subtitle=""
            location=""
            dates={formatRange(p.start, p.end, false, fmt)}
            bullets={nonEmpty(p.bullets)}
          />
        ));
    case 'certifications':
      return resume.certifications
        .filter((c) => clean(c.name))
        .map((c) => {
          const rest = [clean(c.issuer), formatDate(c.date, fmt)].filter(Boolean).join(', ');
          return (
            <Text key={c.id} style={{ marginBottom: 1.5 }}>
              <Text style={{ fontFamily: t.fontBold }}>{clean(c.name)}</Text>
              {rest ? ` — ${rest}` : ''}
            </Text>
          );
        });
    case 'languages':
      return [
        <Text key="languages">
          {resume.languages
            .filter((l) => clean(l.name))
            .map((l) => (clean(l.proficiency) ? `${clean(l.name)} (${clean(l.proficiency)})` : clean(l.name)))
            .join(', ')}
        </Text>,
      ];
  }
}

function customBlocks(section: CustomSection, ctx: Ctx): ReactNode[] {
  const entries = section.entries.filter((e) => clean(e.heading) || clean(e.subheading) || nonEmpty(e.bullets).length);
  return entries.map((e, i) =>
    clean(e.heading) || clean(e.subheading) ? (
      <Entry
        key={e.id}
        ctx={ctx}
        first={i === 0}
        title={clean(e.heading) || clean(e.subheading)}
        subtitle={clean(e.heading) ? clean(e.subheading) : ''}
        location=""
        dates={clean(e.dates)}
        bullets={nonEmpty(e.bullets)}
      />
    ) : (
      <View key={e.id} style={{ marginTop: i ? ctx.t.entryGap : 0 }}>
        {nonEmpty(e.bullets).map((b, j) => <Bullet key={j} text={b} first={j === 0} ctx={ctx} />)}
      </View>
    ),
  );
}

interface EntryProps {
  ctx: Ctx;
  first: boolean;
  title: string;
  titleExtra?: string;
  subtitle: string;
  location: string;
  dates: string;
  bullets: string[];
}

function Entry({ ctx, first, title, titleExtra, subtitle, location, dates, bullets }: EntryProps) {
  const { t } = ctx;
  const titleText = (
    <Text style={{ fontFamily: t.fontBold }}>
      {title}
      {titleExtra ? <Text style={{ fontFamily: t.font }}>{` | ${titleExtra}`}</Text> : null}
    </Text>
  );
  return (
    <View style={{ marginTop: first ? 0 : t.entryGap }}>
      {/* The title lines stay with the first bullet. */}
      <View wrap={false}>
        {t.dateLayout === 'right' ? (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, paddingRight: 8 }}>{titleText}</View>
              {dates ? <Text>{dates}</Text> : null}
            </View>
            {subtitle || location ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ flex: 1, paddingRight: 8, fontFamily: t.fontItalic }}>{subtitle}</Text>
                {location ? <Text>{location}</Text> : null}
              </View>
            ) : null}
          </>
        ) : (
          <>
            {titleText}
            {subtitle || location || dates ? (
              <Text style={{ color: t.muted }}>{[subtitle, location, dates].filter(Boolean).join(' | ')}</Text>
            ) : null}
          </>
        )}
        {bullets.length ? <Bullet text={bullets[0]} first ctx={ctx} /> : null}
      </View>
      {bullets.slice(1).map((b, i) => (
        <Bullet key={i} text={b} first={false} ctx={ctx} />
      ))}
    </View>
  );
}

function Bullet({ text, first, ctx }: { text: string; first: boolean; ctx: Ctx }) {
  return (
    <View style={{ flexDirection: 'row', marginTop: first ? 2 : 1 }}>
      <Text style={{ width: 9 * ctx.k }}>•</Text>
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}
