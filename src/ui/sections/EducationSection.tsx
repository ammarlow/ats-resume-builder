import { newEducation } from '../../model/factories';
import { useResumeStore } from '../../state/store';
import { AddButton, confirmRemove, EntryCard, Grid, moveItem, SectionCard } from '../Cards';
import { BulletsField, MonthYearInput, TextField } from '../fields/Fields';

export function EducationSection() {
  const items = useResumeStore((s) => s.resume.education);
  const update = useResumeStore((s) => s.update);

  return (
    <SectionCard id="education" title="Education" count={items.length}>
      {items.map((e, i) => {
        const p = `education.${e.id}`;
        const edit = (field: string, fn: (x: typeof e) => void) =>
          update((d) => {
            const x = d.education.find((y) => y.id === e.id);
            if (x) fn(x);
          }, `${p}.${field}`);
        return (
          <EntryCard
            key={e.id}
            label={[e.school, e.degree].filter(Boolean).join(' · ') || 'New school'}
            index={i}
            total={items.length}
            onMove={(dir) => update((d) => moveItem(d.education, i, dir))}
            onRemove={() => {
              if (confirmRemove('school', !!(e.school || e.degree))) update((d) => void d.education.splice(i, 1));
            }}
          >
            <Grid>
              <TextField label="School" path={`${p}.school`} value={e.school} onChange={(v) => edit('school', (x) => (x.school = v))} placeholder="University of Colorado Boulder" className="sm:col-span-2" />
              <TextField label="Degree" path={`${p}.degree`} value={e.degree} onChange={(v) => edit('degree', (x) => (x.degree = v))} placeholder="Bachelor of Science" list="degree-options" />
              <TextField label="Field of study" path={`${p}.field`} value={e.field} onChange={(v) => edit('field', (x) => (x.field = v))} placeholder="Computer Science" />
              <TextField label="Location" path={`${p}.location`} value={e.location} onChange={(v) => edit('location', (x) => (x.location = v))} placeholder="Boulder, CO" hint="optional" />
              <TextField label="GPA" path={`${p}.gpa`} value={e.gpa} onChange={(v) => edit('gpa', (x) => (x.gpa = v))} placeholder="3.7" hint="optional" />
              <MonthYearInput label="Start date" path={`${p}.start`} value={e.start} onChange={(v) => edit('start', (x) => (x.start = v))} />
              <MonthYearInput label="End date (or expected)" path={`${p}.end`} value={e.end} onChange={(v) => edit('end', (x) => (x.end = v))} />
            </Grid>
            <BulletsField label="Details" path={`${p}.details`} value={e.details} onChange={(v) => edit('details', (x) => (x.details = v))} placeholder={'Optional: honors, thesis, relevant coursework\nDean’s List, 6 semesters'} />
          </EntryCard>
        );
      })}
      <datalist id="degree-options">
        {['High School Diploma', 'Associate of Arts', 'Associate of Science', 'Bachelor of Arts', 'Bachelor of Science', 'Bachelor of Engineering', 'Master of Arts', 'Master of Science', 'Master of Business Administration', 'Doctor of Philosophy', 'Diploma', 'Certificate'].map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <AddButton onClick={() => update((d) => void d.education.push(newEducation()))}>Add school</AddButton>
    </SectionCard>
  );
}
