import type { TemplateId } from '../model/resume';

/**
 * Templates differ only in these style tokens. They all share one document
 * structure (ResumeDocument.tsx), so every template has the same simple,
 * single-column reading order that ATS software expects.
 */
export interface TemplateStyle {
  id: TemplateId;
  name: string;
  description: string;
  font: string;
  fontBold: string;
  fontItalic: string;
  base: number;
  nameSize: number;
  headlineSize: number;
  headingSize: number;
  nameAlign: 'left' | 'center';
  headingUpper: boolean;
  headingColor: string;
  headingRule: boolean;
  headingLetterSpacing: number;
  text: string;
  muted: string;
  /** right: dates right-aligned on the title line; inline: "Company | Location | Dates" below the title. */
  dateLayout: 'right' | 'inline';
  sectionGap: number;
  entryGap: number;
  lineHeight: number;
  margins: { normal: number; narrow: number };
}

export const TEMPLATES: Record<TemplateId, TemplateStyle> = {
  classic: {
    id: 'classic',
    name: 'Classic',
    description: 'Times, centered name, ruled headings',
    font: 'Times-Roman',
    fontBold: 'Times-Bold',
    fontItalic: 'Times-Italic',
    base: 10.5,
    nameSize: 21,
    headlineSize: 11.5,
    headingSize: 11.5,
    nameAlign: 'center',
    headingUpper: true,
    headingColor: '#111111',
    headingRule: true,
    headingLetterSpacing: 0.6,
    text: '#111111',
    muted: '#333333',
    dateLayout: 'right',
    sectionGap: 11,
    entryGap: 7,
    lineHeight: 1.3,
    margins: { normal: 54, narrow: 36 },
  },
  modern: {
    id: 'modern',
    name: 'Modern',
    description: 'Helvetica, left-aligned, blue headings',
    font: 'Helvetica',
    fontBold: 'Helvetica-Bold',
    fontItalic: 'Helvetica-Oblique',
    base: 10,
    nameSize: 22,
    headlineSize: 11.5,
    headingSize: 11,
    nameAlign: 'left',
    headingUpper: true,
    headingColor: '#1e3a8a',
    headingRule: false,
    headingLetterSpacing: 0.8,
    text: '#1a1a1a',
    muted: '#444444',
    dateLayout: 'inline',
    sectionGap: 13,
    entryGap: 8,
    lineHeight: 1.35,
    margins: { normal: 50, narrow: 36 },
  },
  compact: {
    id: 'compact',
    name: 'Compact',
    description: 'Helvetica, tight spacing, fits more on a page',
    font: 'Helvetica',
    fontBold: 'Helvetica-Bold',
    fontItalic: 'Helvetica-Oblique',
    base: 9.5,
    nameSize: 17,
    headlineSize: 10.5,
    headingSize: 10.5,
    nameAlign: 'left',
    headingUpper: true,
    headingColor: '#111111',
    headingRule: true,
    headingLetterSpacing: 0.4,
    text: '#111111',
    muted: '#3a3a3a',
    dateLayout: 'right',
    sectionGap: 8,
    entryGap: 5,
    lineHeight: 1.25,
    margins: { normal: 40, narrow: 30 },
  },
};

export const TEMPLATE_LIST = Object.values(TEMPLATES);

export const FONT_SCALE = { S: 0.93, M: 1, L: 1.07 } as const;
