import { dateValue } from '../model/dates';
import { normalizeResume } from '../model/factories';
import { BUILTIN_SECTIONS, type Resume, type SectionId } from '../model/resume';

export type MergeMode = 'replace' | 'add';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Combine an imported resume with the current one.
 * - replace: imported content wins; template and layout settings are kept.
 * - add: empty contact fields are filled, entries are appended (duplicates skipped).
 */
export function mergeResumes(current: Resume, incoming: Resume, mode: MergeMode): Resume {
  if (mode === 'replace') {
    const builtins = current.settings.sectionOrder.filter((id) => !id.startsWith('custom:'));
    const customIds = incoming.custom.map((c) => `custom:${c.id}` as SectionId);
    return normalizeResume({
      ...incoming,
      templateId: current.templateId,
      settings: {
        ...current.settings,
        sectionOrder: [...builtins, ...customIds],
        hiddenSections: current.settings.hiddenSections.filter((id) => !id.startsWith('custom:')),
      },
    });
  }

  const out: Resume = structuredClone(current);
  for (const key of Object.keys(out.contact) as (keyof Resume['contact'])[]) {
    if (!out.contact[key] && incoming.contact[key]) out.contact[key] = incoming.contact[key];
  }
  if (!out.summary.trim()) out.summary = incoming.summary;

  const addUnique = <T,>(list: T[], items: T[], key: (t: T) => string) => {
    const seen = new Set(list.map(key));
    for (const it of items) {
      const k = key(it);
      if (!k || !seen.has(k)) {
        list.push(it);
        seen.add(k);
      }
    }
  };
  addUnique(out.experience, incoming.experience, (e) => norm(e.title + e.company + e.start));
  addUnique(out.education, incoming.education, (e) => norm(e.school + e.degree));
  addUnique(out.certifications, incoming.certifications, (c) => norm(c.name));
  addUnique(out.projects, incoming.projects, (p) => norm(p.name));
  addUnique(out.languages, incoming.languages, (l) => norm(l.name));

  for (const g of incoming.skills) {
    const target = out.skills.find((s) => norm(s.category) === norm(g.category));
    if (target) addUnique(target.items, g.items, norm);
    else out.skills.push(g);
  }
  for (const c of incoming.custom) {
    const target = out.custom.find((s) => norm(s.title) === norm(c.title));
    if (target) target.entries.push(...c.entries);
    else {
      out.custom.push(c);
      out.settings.sectionOrder.push(`custom:${c.id}`);
    }
  }
  // Keep the combined history newest-first, as ATS and recruiters expect.
  const newest = (current: boolean, end: string, start: string) =>
    current ? Number.MAX_SAFE_INTEGER : dateValue(end) || dateValue(start);
  out.experience.sort(
    (a, b) => newest(b.current, b.end, b.start) - newest(a.current, a.end, a.start) || dateValue(b.start) - dateValue(a.start),
  );
  out.education.sort((a, b) => newest(false, b.end, b.start) - newest(false, a.end, a.start));
  out.importFlags = { ...out.importFlags, ...incoming.importFlags };
  for (const id of BUILTIN_SECTIONS) if (!out.settings.sectionOrder.includes(id)) out.settings.sectionOrder.push(id);
  return normalizeResume(out);
}

/** Short human summary, e.g. "4 jobs, 2 schools, 18 skills". */
export function describeResume(r: Resume): string[] {
  const n = (count: number, one: string, many: string) => (count ? `${count} ${count === 1 ? one : many}` : '');
  const skills = r.skills.reduce((a, g) => a + g.items.length, 0);
  return [
    r.contact.fullName ? 'name' : '',
    [r.contact.email, r.contact.phone, r.contact.linkedin, r.contact.website].some(Boolean) ? 'contact details' : '',
    r.summary ? 'summary' : '',
    n(r.experience.length, 'job', 'jobs'),
    n(r.education.length, 'school', 'schools'),
    n(skills, 'skill', 'skills'),
    n(r.projects.length, 'project', 'projects'),
    n(r.certifications.length, 'certification', 'certifications'),
    n(r.languages.length, 'language', 'languages'),
    n(r.custom.length, 'other section', 'other sections'),
  ].filter(Boolean);
}
