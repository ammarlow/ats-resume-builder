/**
 * Resume data model. Dates are stored as "YYYY-MM", "YYYY" or "" and are
 * formatted only when the PDF is rendered (see dates.ts).
 */

export const SCHEMA_VERSION = 1;

export type TemplateId = 'classic' | 'modern' | 'compact';
export type FontScale = 'S' | 'M' | 'L';
export type Margins = 'narrow' | 'normal';
export type DateFormat = 'Mon YYYY' | 'MM/YYYY';
export type PaperSize = 'LETTER' | 'A4';

export type BuiltinSection =
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'languages';

/** Built-in section key, or `custom:<id>` for a user-defined section. */
export type SectionId = BuiltinSection | `custom:${string}`;

export interface Contact {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  website: string;
}

export interface Experience {
  id: string;
  title: string;
  company: string;
  location: string;
  start: string;
  end: string;
  current: boolean;
  bullets: string[];
}

export interface Education {
  id: string;
  school: string;
  degree: string;
  field: string;
  location: string;
  start: string;
  end: string;
  gpa: string;
  details: string[];
}

export interface SkillGroup {
  id: string;
  category: string;
  items: string[];
}

export interface Certification {
  id: string;
  name: string;
  issuer: string;
  date: string;
}

export interface Project {
  id: string;
  name: string;
  link: string;
  start: string;
  end: string;
  bullets: string[];
}

export interface Language {
  id: string;
  name: string;
  proficiency: string;
}

export interface CustomEntry {
  id: string;
  heading: string;
  subheading: string;
  dates: string;
  bullets: string[];
}

export interface CustomSection {
  id: string;
  title: string;
  entries: CustomEntry[];
}

export interface Settings {
  fontScale: FontScale;
  margins: Margins;
  dateFormat: DateFormat;
  paperSize: PaperSize;
  sectionOrder: SectionId[];
  hiddenSections: SectionId[];
}

export interface Resume {
  version: number;
  templateId: TemplateId;
  settings: Settings;
  contact: Contact;
  summary: string;
  experience: Experience[];
  education: Education[];
  skills: SkillGroup[];
  certifications: Certification[];
  projects: Project[];
  languages: Language[];
  custom: CustomSection[];
  /** Field paths (e.g. "experience.<id>.title") the importer was unsure about. */
  importFlags: Record<string, true>;
}

export const BUILTIN_SECTIONS: BuiltinSection[] = [
  'summary',
  'experience',
  'education',
  'skills',
  'projects',
  'certifications',
  'languages',
];

/** Standard, ATS-recognised headings used in the PDF. */
export const SECTION_TITLES: Record<BuiltinSection, string> = {
  summary: 'Summary',
  experience: 'Work Experience',
  education: 'Education',
  skills: 'Skills',
  projects: 'Projects',
  certifications: 'Certifications',
  languages: 'Languages',
};

export function isCustomSection(id: SectionId): id is `custom:${string}` {
  return id.startsWith('custom:');
}

export function customSectionId(id: SectionId): string {
  return id.slice('custom:'.length);
}

export function sectionTitle(resume: Resume, id: SectionId): string {
  if (isCustomSection(id)) {
    return resume.custom.find((c) => c.id === customSectionId(id))?.title || 'Untitled section';
  }
  return SECTION_TITLES[id];
}
