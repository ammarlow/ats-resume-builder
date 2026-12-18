import { newCertification, newCustomEntry, newLanguage, newProject } from '../../model/factories';
import { useResumeStore } from '../../state/store';
import { AddButton, confirmRemove, EntryCard, Grid, IconButton, moveItem, SectionCard } from '../Cards';
import { AiBulletsButton, AiSummaryButton } from '../ai/AiButtons';
import { BulletCheck } from '../fields/BulletCheck';
import { BulletsField, MonthYearInput, TextArea, TextField } from '../fields/Fields';
import { Trash } from '../Icons';

export function SummarySection() {
  const summary = useResumeStore((s) => s.resume.summary);
  const update = useResumeStore((s) => s.update);
  const words = summary.trim() ? summary.trim().split(/\s+/).length : 0;
  return (
    <SectionCard id="summary" title="Summary">
      <TextArea
        label="Professional summary"
        path="summary"
        value={summary}
        onChange={(v) => update((d) => void (d.summary = v), 'summary')}
        placeholder="2–4 sentences about who you are, what you do best, and the role you’re going for. A few honest lines go a long way."
        hint={`${words} word${words === 1 ? '' : 's'}`}
        minRows={4}
        action={<AiSummaryButton hasSummary={words > 0} />}
      />
    </SectionCard>
  );
}

export function ProjectsSection() {
  const items = useResumeStore((s) => s.resume.projects);
  const update = useResumeStore((s) => s.update);
  return (
    <SectionCard id="projects" title="Projects" count={items.length}>
      {items.map((e, i) => {
        const p = `projects.${e.id}`;
        const edit = (field: string, fn: (x: typeof e) => void) =>
          update((d) => {
            const x = d.projects.find((y) => y.id === e.id);
            if (x) fn(x);
          }, `${p}.${field}`);
        return (
          <EntryCard
            key={e.id}
            label={e.name || 'New project'}
            index={i}
            total={items.length}
            onMove={(dir) => update((d) => moveItem(d.projects, i, dir))}
            onRemove={() => {
              if (confirmRemove('project', !!(e.name || e.bullets.join('').trim()))) update((d) => void d.projects.splice(i, 1));
            }}
          >
            <Grid>
              <TextField label="Project name" path={`${p}.name`} value={e.name} onChange={(v) => edit('name', (x) => (x.name = v))} placeholder="OpenTrail" />
              <TextField label="Link" path={`${p}.link`} value={e.link} onChange={(v) => edit('link', (x) => (x.link = v))} placeholder="github.com/you/project" hint="optional" />
              <MonthYearInput label="Start date" path={`${p}.start`} value={e.start} onChange={(v) => edit('start', (x) => (x.start = v))} />
              <MonthYearInput label="End date" path={`${p}.end`} value={e.end} onChange={(v) => edit('end', (x) => (x.end = v))} />
            </Grid>
            <BulletsField path={`${p}.bullets`} value={e.bullets} onChange={(v) => edit('bullets', (x) => (x.bullets = v))} placeholder={'What you built and the result, e.g.\nBuilt a route planner used by 2,000 hikers a month'}
              action={<AiBulletsButton section="projects" id={e.id} hasBullets={e.bullets.some((b) => b.trim())} />}
            />
            <BulletCheck
              bullets={e.bullets}
              options={{ current: false, requireVerb: false }}
              onReplace={(index, text) => edit('bullets', (x) => void (x.bullets[index] = text))}
            />
          </EntryCard>
        );
      })}
      <AddButton onClick={() => update((d) => void d.projects.push(newProject()))}>Add project</AddButton>
    </SectionCard>
  );
}

export function CertificationsSection() {
  const items = useResumeStore((s) => s.resume.certifications);
  const update = useResumeStore((s) => s.update);
  return (
    <SectionCard id="certifications" title="Certifications" count={items.length}>
      {items.map((e, i) => {
        const p = `certifications.${e.id}`;
        const edit = (field: string, fn: (x: typeof e) => void) =>
          update((d) => {
            const x = d.certifications.find((y) => y.id === e.id);
            if (x) fn(x);
          }, `${p}.${field}`);
        return (
          <EntryCard
            key={e.id}
            label={e.name || 'New certification'}
            index={i}
            total={items.length}
            onMove={(dir) => update((d) => moveItem(d.certifications, i, dir))}
            onRemove={() => update((d) => void d.certifications.splice(i, 1))}
          >
            <Grid>
              <TextField label="Certification" path={`${p}.name`} value={e.name} onChange={(v) => edit('name', (x) => (x.name = v))} placeholder="AWS Certified Solutions Architect" className="sm:col-span-2" />
              <TextField label="Issued by" path={`${p}.issuer`} value={e.issuer} onChange={(v) => edit('issuer', (x) => (x.issuer = v))} placeholder="Amazon Web Services" />
              <MonthYearInput label="Date" path={`${p}.date`} value={e.date} onChange={(v) => edit('date', (x) => (x.date = v))} />
            </Grid>
          </EntryCard>
        );
      })}
      <AddButton onClick={() => update((d) => void d.certifications.push(newCertification()))}>Add certification</AddButton>
    </SectionCard>
  );
}

const PROFICIENCY = ['Native', 'Fluent', 'Professional', 'Conversational', 'Basic'];

export function LanguagesSection() {
  const items = useResumeStore((s) => s.resume.languages);
  const update = useResumeStore((s) => s.update);
  return (
    <SectionCard id="languages" title="Languages" count={items.length}>
      {items.map((e, i) => {
        const p = `languages.${e.id}`;
        const edit = (field: string, fn: (x: typeof e) => void) =>
          update((d) => {
            const x = d.languages.find((y) => y.id === e.id);
            if (x) fn(x);
          }, `${p}.${field}`);
        return (
          <div key={e.id} className="flex items-end gap-2">
            <div className="grid flex-1 grid-cols-2 gap-2">
              <TextField label="Language" path={`${p}.name`} value={e.name} onChange={(v) => edit('name', (x) => (x.name = v))} placeholder="Spanish" />
              <TextField label="Level" path={`${p}.proficiency`} value={e.proficiency} onChange={(v) => edit('proficiency', (x) => (x.proficiency = v))} placeholder="Professional" list="proficiency-options" />
            </div>
            <IconButton label="Remove language" tone="danger" onClick={() => update((d) => void d.languages.splice(i, 1))}>
              <Trash />
            </IconButton>
          </div>
        );
      })}
      <datalist id="proficiency-options">
        {PROFICIENCY.map((x) => <option key={x} value={x} />)}
      </datalist>
      <AddButton onClick={() => update((d) => void d.languages.push(newLanguage()))}>Add language</AddButton>
    </SectionCard>
  );
}

export function CustomSectionEditor({ sectionId }: { sectionId: string }) {
  const section = useResumeStore((s) => s.resume.custom.find((c) => c.id === sectionId));
  const update = useResumeStore((s) => s.update);
  if (!section) return null;
  const id = `custom:${section.id}` as const;
  type Section = NonNullable<typeof section>;
  const editSection = (fn: (x: Section) => void, path?: string) =>
    update((d) => {
      const x = d.custom.find((y) => y.id === section.id);
      if (x) fn(x);
    }, path);

  return (
    <SectionCard
      id={id}
      title={section.title || 'Untitled section'}
      count={section.entries.length}
      onDelete={() => {
        if (confirmRemove('section', section.entries.length > 0))
          update((d) => {
            d.custom = d.custom.filter((c) => c.id !== section.id);
            d.settings.sectionOrder = d.settings.sectionOrder.filter((s) => s !== id);
            d.settings.hiddenSections = d.settings.hiddenSections.filter((s) => s !== id);
          });
      }}
      titleEditor={
        <TextField
          label="Section heading"
          path={`custom.${section.id}.title`}
          value={section.title}
          onChange={(v) => editSection((x) => (x.title = v), `custom.${section.id}.title`)}
          placeholder="Volunteer Experience, Awards, Publications…"
          list="custom-heading-options"
        />
      }
    >
      {section.entries.map((e, i) => {
        const p = `custom.${section.id}.${e.id}`;
        const edit = (field: string, fn: (x: typeof e) => void) =>
          editSection((s) => {
            const x = s.entries.find((y) => y.id === e.id);
            if (x) fn(x);
          }, `${p}.${field}`);
        return (
          <EntryCard
            key={e.id}
            label={e.heading || e.bullets.find((b) => b.trim()) || 'New item'}
            index={i}
            total={section.entries.length}
            onMove={(dir) => editSection((s) => moveItem(s.entries, i, dir))}
            onRemove={() => editSection((s) => void s.entries.splice(i, 1))}
          >
            <Grid>
              <TextField label="Title" path={`${p}.heading`} value={e.heading} onChange={(v) => edit('heading', (x) => (x.heading = v))} placeholder="Code Mentor" hint="optional" />
              <TextField label="Organization / subtitle" path={`${p}.subheading`} value={e.subheading} onChange={(v) => edit('subheading', (x) => (x.subheading = v))} placeholder="Girls Who Code" hint="optional" />
              <TextField label="Dates" path={`${p}.dates`} value={e.dates} onChange={(v) => edit('dates', (x) => (x.dates = v))} placeholder="2019 – 2021" hint="optional" className="sm:col-span-2" />
            </Grid>
            <BulletsField label="Details" path={`${p}.bullets`} value={e.bullets} onChange={(v) => edit('bullets', (x) => (x.bullets = v))} placeholder="One point per line" />
          </EntryCard>
        );
      })}
      <AddButton onClick={() => editSection((s) => void s.entries.push(newCustomEntry()))}>Add item</AddButton>
    </SectionCard>
  );
}
