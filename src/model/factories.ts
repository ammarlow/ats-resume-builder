import {
  BUILTIN_SECTIONS,
  SCHEMA_VERSION,
  type Certification,
  type CustomEntry,
  type CustomSection,
  type Education,
  type Experience,
  type Language,
  type Project,
  type Resume,
  type SectionId,
  type SkillGroup,
} from './resume';

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function emptyResume(): Resume {
  return {
    version: SCHEMA_VERSION,
    templateId: 'classic',
    settings: {
      fontScale: 'M',
      margins: 'normal',
      dateFormat: 'Mon YYYY',
      paperSize: 'LETTER',
      sectionOrder: [...BUILTIN_SECTIONS],
      hiddenSections: [],
    },
    contact: { fullName: '', headline: '', email: '', phone: '', location: '', linkedin: '', website: '' },
    summary: '',
    experience: [],
    education: [],
    skills: [],
    certifications: [],
    projects: [],
    languages: [],
    custom: [],
    importFlags: {},
  };
}

export const newExperience = (p: Partial<Experience> = {}): Experience => ({
  id: uid(), title: '', company: '', location: '', start: '', end: '', current: false, bullets: [], ...p,
});

export const newEducation = (p: Partial<Education> = {}): Education => ({
  id: uid(), school: '', degree: '', field: '', location: '', start: '', end: '', gpa: '', details: [], ...p,
});

export const newSkillGroup = (p: Partial<SkillGroup> = {}): SkillGroup => ({
  id: uid(), category: '', items: [], ...p,
});

export const newCertification = (p: Partial<Certification> = {}): Certification => ({
  id: uid(), name: '', issuer: '', date: '', ...p,
});

export const newProject = (p: Partial<Project> = {}): Project => ({
  id: uid(), name: '', link: '', start: '', end: '', bullets: [], ...p,
});

export const newLanguage = (p: Partial<Language> = {}): Language => ({
  id: uid(), name: '', proficiency: '', ...p,
});

export const newCustomEntry = (p: Partial<CustomEntry> = {}): CustomEntry => ({
  id: uid(), heading: '', subheading: '', dates: '', bullets: [], ...p,
});

export const newCustomSection = (p: Partial<CustomSection> = {}): CustomSection => ({
  id: uid(), title: '', entries: [], ...p,
});

/** True when the resume has no user content (settings don't count). */
export function isResumeEmpty(r: Resume): boolean {
  const c = r.contact;
  return (
    !c.fullName && !c.headline && !c.email && !c.phone && !c.location && !c.linkedin && !c.website &&
    !r.summary.trim() &&
    r.experience.length === 0 && r.education.length === 0 && r.skills.length === 0 &&
    r.certifications.length === 0 && r.projects.length === 0 && r.languages.length === 0 &&
    r.custom.length === 0
  );
}

/**
 * Fill in anything missing from a stored or restored resume, so older or
 * hand-edited backups never crash the app.
 */
export function normalizeResume(input: unknown): Resume {
  const base = emptyResume();
  if (!input || typeof input !== 'object') return base;
  const r = input as Partial<Resume>;
  const arr = <T,>(v: unknown, make: (p: Partial<T>) => T): T[] =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map((x) => make(x as Partial<T>)) : [];
  const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

  const custom = arr<CustomSection>(r.custom, (p) =>
    newCustomSection({ ...p, entries: arr<CustomEntry>(p.entries, (e) => newCustomEntry({ ...e, bullets: strArr(e.bullets) })) }),
  );
  const validIds = new Set<string>([...BUILTIN_SECTIONS, ...custom.map((c) => `custom:${c.id}`)]);
  const order = strArr(r.settings?.sectionOrder).filter((id) => validIds.has(id)) as SectionId[];
  for (const id of validIds) if (!order.includes(id as SectionId)) order.push(id as SectionId);

  return {
    ...base,
    templateId: r.templateId === 'modern' || r.templateId === 'compact' ? r.templateId : 'classic',
    settings: {
      fontScale: r.settings?.fontScale === 'S' || r.settings?.fontScale === 'L' ? r.settings.fontScale : 'M',
      margins: r.settings?.margins === 'narrow' ? 'narrow' : 'normal',
      dateFormat: r.settings?.dateFormat === 'MM/YYYY' ? 'MM/YYYY' : 'Mon YYYY',
      paperSize: r.settings?.paperSize === 'A4' ? 'A4' : 'LETTER',
      sectionOrder: order,
      hiddenSections: strArr(r.settings?.hiddenSections).filter((id) => validIds.has(id)) as SectionId[],
    },
    contact: { ...base.contact, ...(r.contact ?? {}) },
    summary: typeof r.summary === 'string' ? r.summary : '',
    experience: arr(r.experience, (p: Partial<Experience>) => newExperience({ ...p, bullets: strArr(p.bullets) })),
    education: arr(r.education, (p: Partial<Education>) => newEducation({ ...p, details: strArr(p.details) })),
    skills: arr(r.skills, (p: Partial<SkillGroup>) => newSkillGroup({ ...p, items: strArr(p.items) })),
    certifications: arr(r.certifications, newCertification),
    projects: arr(r.projects, (p: Partial<Project>) => newProject({ ...p, bullets: strArr(p.bullets) })),
    languages: arr(r.languages, newLanguage),
    custom,
    importFlags: r.importFlags && typeof r.importFlags === 'object' ? r.importFlags : {},
  };
}
