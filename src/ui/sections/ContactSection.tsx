import type { Contact } from '../../model/resume';
import { useResumeStore } from '../../state/store';
import { SectionCard } from '../Cards';
import { TextField } from '../fields/Fields';

export function ContactSection() {
  const contact = useResumeStore((s) => s.resume.contact);
  const update = useResumeStore((s) => s.update);
  const set = (key: keyof Contact) => (v: string) => update((d) => void (d.contact[key] = v), `contact.${key}`);

  return (
    <SectionCard id="contact" title="Contact details" movable={false}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField label="Full name" path="contact.fullName" value={contact.fullName} onChange={set('fullName')} placeholder="Jordan Rivera" autoComplete="name" />
        <TextField label="Headline" path="contact.headline" value={contact.headline} onChange={set('headline')} placeholder="Senior Software Engineer" hint="optional" />
        <TextField label="Email" type="email" path="contact.email" value={contact.email} onChange={set('email')} placeholder="you@example.com" autoComplete="email" />
        <TextField label="Phone" type="tel" path="contact.phone" value={contact.phone} onChange={set('phone')} placeholder="(555) 010-2030" autoComplete="tel" />
        <TextField label="Location" path="contact.location" value={contact.location} onChange={set('location')} placeholder="Austin, TX" hint="city, state/country" />
        <TextField label="LinkedIn URL" path="contact.linkedin" value={contact.linkedin} onChange={set('linkedin')} placeholder="linkedin.com/in/your-name" />
        <TextField label="Website or portfolio" path="contact.website" value={contact.website} onChange={set('website')} placeholder="github.com/your-name" hint="optional" className="sm:col-span-2" />
      </div>
    </SectionCard>
  );
}
