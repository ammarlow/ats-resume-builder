import { newExperience } from '../../model/factories';
import { useResumeStore } from '../../state/store';
import { AddButton, confirmRemove, EntryCard, Grid, moveItem, SectionCard } from '../Cards';
import { AiBulletsButton } from '../ai/AiButtons';
import { BulletCheck } from '../fields/BulletCheck';
import { BulletsField, Checkbox, MonthYearInput, TextField } from '../fields/Fields';

export function ExperienceSection() {
  const items = useResumeStore((s) => s.resume.experience);
  const update = useResumeStore((s) => s.update);

  return (
    <SectionCard
      id="experience"
      title="Work experience"
      count={items.length}
      description="Start with your most recent role. Begin each bullet with an action verb, and add numbers where you can: they make your wins easy to spot."
    >
      {items.map((e, i) => {
        const p = `experience.${e.id}`;
        const edit = (field: string, fn: (x: typeof e) => void) =>
          update((d) => {
            const x = d.experience.find((y) => y.id === e.id);
            if (x) fn(x);
          }, `${p}.${field}`);
        return (
          <EntryCard
            key={e.id}
            label={[e.title, e.company].filter(Boolean).join(' · ') || 'New position'}
            index={i}
            total={items.length}
            onMove={(dir) => update((d) => moveItem(d.experience, i, dir))}
            onRemove={() => {
              if (confirmRemove('position', !!(e.title || e.company || e.bullets.join('').trim())))
                update((d) => void d.experience.splice(i, 1));
            }}
          >
            <Grid>
              <TextField label="Job title" path={`${p}.title`} value={e.title} onChange={(v) => edit('title', (x) => (x.title = v))} placeholder="Software Engineer" />
              <TextField label="Company" path={`${p}.company`} value={e.company} onChange={(v) => edit('company', (x) => (x.company = v))} placeholder="Northwind Technologies" />
              <TextField label="Location" path={`${p}.location`} value={e.location} onChange={(v) => edit('location', (x) => (x.location = v))} placeholder="Austin, TX or Remote" hint="optional" className="sm:col-span-2" />
              <MonthYearInput label="Start date" path={`${p}.start`} value={e.start} onChange={(v) => edit('start', (x) => (x.start = v))} />
              <div className="space-y-2">
                <MonthYearInput label="End date" path={`${p}.end`} value={e.current ? '' : e.end} disabled={e.current} onChange={(v) => edit('end', (x) => (x.end = v))} />
                <Checkbox label="I currently work here" checked={e.current} onChange={(v) => edit('end', (x) => { x.current = v; if (v) x.end = ''; })} />
              </div>
            </Grid>
            <BulletsField
              path={`${p}.bullets`}
              value={e.bullets}
              onChange={(v) => edit('bullets', (x) => (x.bullets = v))}
              action={<AiBulletsButton section="experience" id={e.id} hasBullets={e.bullets.some((b) => b.trim())} />}
            />
            <BulletCheck
              bullets={e.bullets}
              options={{ current: e.current, requireVerb: true }}
              onReplace={(index, text) => edit('bullets', (x) => void (x.bullets[index] = text))}
            />
          </EntryCard>
        );
      })}
      <AddButton onClick={() => update((d) => void d.experience.push(newExperience()))}>Add position</AddButton>
    </SectionCard>
  );
}
