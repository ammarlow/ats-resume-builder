import { describe, expect, it } from 'vitest';
import { findPhone, findUrl, isLocation, matchHeading } from '../src/import/patterns';
import { splitLocationTail } from '../src/import/textUtils';

describe('patterns', () => {
  it('recognizes headings and their synonyms', () => {
    expect(matchHeading('WORK EXPERIENCE')?.kind).toBe('experience');
    expect(matchHeading('Employment History:')?.kind).toBe('experience');
    expect(matchHeading('Core Competencies')?.kind).toBe('skills');
    expect(matchHeading('Honors & Awards')?.kind).toBe('awards');
    expect(matchHeading('Licenses & Certifications')?.kind).toBe('certifications');
    expect(matchHeading('Leadership')).toMatchObject({ kind: 'activities', strong: false });
    expect(matchHeading('Managed a team of five engineers')).toBeNull();
  });

  it('detects locations but not companies or titles', () => {
    expect(isLocation('Austin, TX')).toBe(true);
    expect(isLocation('London, United Kingdom')).toBe(true);
    expect(isLocation('Remote')).toBe(true);
    expect(isLocation('Greater Seattle Area')).toBe(true);
    expect(isLocation('Acme, Inc')).toBe(false);
    expect(isLocation('Software Engineer, Google')).toBe(false);
  });

  it('splits a trailing location off a company', () => {
    expect(splitLocationTail('Acme Corp, Austin, TX')).toEqual({ head: 'Acme Corp', location: 'Austin, TX' });
    expect(splitLocationTail('San Francisco, California, United States')).toBeNull();
  });

  it('finds phones and urls but not years or tech names', () => {
    expect(findPhone('Call (555) 010-2030 today')).toBe('(555) 010-2030');
    expect(findPhone('+44 20 7946 0958')).toBe('+44 20 7946 0958');
    expect(findPhone('2019 - 2021')).toBeNull();
    expect(findUrl('github.com/someone')).toBe('github.com/someone');
    expect(findUrl('https://example.org/portfolio')).toBe('https://example.org/portfolio');
    expect(findUrl('Node.js and ASP.NET')).toBeNull();
    expect(findUrl('jane@example.com')).toBeNull();
  });
});
