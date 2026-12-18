import { emptyResume, newCertification, newEducation, newExperience, newLanguage, newProject, newSkillGroup, newCustomSection, newCustomEntry } from '../../src/model/factories';
import type { Resume } from '../../src/model/resume';

/** A fictional, fully filled-in resume used by the tests. */
export function sampleResume(): Resume {
  const r = emptyResume();
  r.contact = {
    fullName: 'Jordan Rivera',
    headline: 'Senior Software Engineer',
    email: 'jordan.rivera@example.com',
    phone: '(555) 010-2030',
    location: 'Austin, TX',
    linkedin: 'linkedin.com/in/jordan-rivera-example',
    website: 'github.com/jrivera-example',
  };
  r.summary =
    'Software engineer with 8 years of experience building reliable web platforms and data pipelines. Known for shipping accessible products, mentoring engineers and cutting infrastructure costs.';
  r.experience = [
    newExperience({
      title: 'Senior Software Engineer',
      company: 'Northwind Technologies',
      location: 'Austin, TX',
      start: '2021-03',
      current: true,
      bullets: [
        'Led a team of 5 engineers to rebuild the billing platform in TypeScript and Go, reducing invoice errors by 40%.',
        'Designed an event-driven data pipeline on AWS processing 2 million events per day with 99.95% uptime.',
        'Mentored 4 junior engineers through structured code reviews and pairing sessions.',
      ],
    }),
    newExperience({
      title: 'Software Engineer',
      company: 'Contoso Labs',
      location: 'Denver, CO',
      start: '2017-06',
      end: '2021-02',
      bullets: [
        'Built React dashboards used by 300+ enterprise customers.',
        'Cut page load time by 55% by introducing server-side rendering and image optimization.',
      ],
    }),
  ];
  r.education = [
    newEducation({
      school: 'University of Colorado Boulder',
      degree: 'Bachelor of Science',
      field: 'Computer Science',
      location: 'Boulder, CO',
      start: '2013-08',
      end: '2017-05',
      gpa: '3.7',
      details: ['Dean’s List, 6 semesters'],
    }),
  ];
  r.skills = [
    newSkillGroup({ category: 'Languages', items: ['TypeScript', 'Go', 'Python', 'SQL'] }),
    newSkillGroup({ category: 'Tools', items: ['AWS', 'Docker', 'Kubernetes', 'PostgreSQL', 'React'] }),
  ];
  r.projects = [
    newProject({
      name: 'OpenTrail',
      link: 'github.com/jrivera-example/opentrail',
      start: '2022-01',
      end: '2022-09',
      bullets: ['Open-source hiking route planner with 1,200 GitHub stars.'],
    }),
  ];
  r.certifications = [
    newCertification({ name: 'AWS Certified Solutions Architect', issuer: 'Amazon Web Services', date: '2023-03' }),
  ];
  r.languages = [newLanguage({ name: 'English', proficiency: 'Native' }), newLanguage({ name: 'Spanish', proficiency: 'Professional' })];
  const vol = newCustomSection({
    title: 'Volunteer Experience',
    entries: [newCustomEntry({ heading: 'Code Mentor', subheading: 'Girls Who Code', dates: '2019 – 2021', bullets: ['Taught weekly web development classes to high school students.'] })],
  });
  r.custom = [vol];
  r.settings.sectionOrder.push(`custom:${vol.id}`);
  return r;
}
