/**
 * Plain, deterministic text patterns used by the importers. No AI: every
 * decision the parsers make is traceable to one of these lists or regexes.
 */

export type SectionKind =
  | 'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'certifications' | 'languages'
  | 'awards' | 'volunteer' | 'publications' | 'activities' | 'courses' | 'interests' | 'references';

/** Heading synonyms. "weak" ones only count when the line is styled like a heading. */
const SYNONYMS: [SectionKind, string[], string[]][] = [
  ['summary',
    ['summary', 'professional summary', 'career summary', 'executive summary', 'profile', 'professional profile',
      'career profile', 'personal profile', 'about me', 'objective', 'career objective', 'professional objective',
      'personal statement', 'summary of qualifications', 'qualifications summary'],
    ['about', 'overview', 'introduction', 'highlights', 'career highlights']],
  ['experience',
    ['experience', 'work experience', 'professional experience', 'employment', 'employment history', 'work history',
      'career history', 'professional history', 'relevant experience', 'related experience', 'industry experience',
      'internship experience', 'internships', 'experience and internships', 'professional background', 'positions held'],
    ['work', 'career']],
  ['education',
    ['education', 'academic background', 'academic history', 'education and training', 'educational background',
      'academic qualifications', 'education history'],
    ['academics']],
  ['skills',
    ['skills', 'technical skills', 'key skills', 'core skills', 'core competencies', 'skills and abilities',
      'technical proficiencies', 'tools and technologies', 'top skills', 'skill set', 'skillset', 'hard skills',
      'professional skills', 'skills summary', 'technical expertise', 'areas of expertise', 'skills and tools',
      'skills and expertise', 'technologies and tools'],
    ['competencies', 'expertise', 'technologies', 'tools', 'tech stack', 'strengths', 'soft skills']],
  ['projects',
    ['projects', 'personal projects', 'academic projects', 'key projects', 'selected projects', 'side projects',
      'project experience', 'notable projects', 'technical projects'],
    ['portfolio']],
  ['certifications',
    ['certifications', 'certificates', 'certification', 'licenses', 'licenses and certifications',
      'certifications and licenses', 'professional certifications', 'credentials', 'accreditations',
      'training and certifications', 'certifications and training', 'licences', 'licences and certifications'],
    []],
  ['languages', ['languages', 'language skills', 'language proficiency', 'spoken languages'], []],
  ['awards',
    ['awards', 'honors', 'honours', 'awards and honors', 'honors and awards', 'honours and awards', 'honors awards',
      'achievements', 'awards and achievements', 'accomplishments', 'recognition', 'scholarships'],
    []],
  ['volunteer',
    ['volunteer', 'volunteering', 'volunteer experience', 'volunteer work', 'community service',
      'community involvement', 'volunteering experience'],
    []],
  ['publications', ['publications', 'papers', 'publications and presentations', 'research publications', 'patents'], ['research', 'presentations']],
  ['activities',
    ['extracurricular activities', 'extracurriculars', 'leadership experience', 'leadership and activities',
      'professional affiliations', 'affiliations', 'memberships', 'professional memberships', 'activities'],
    ['leadership', 'organizations']],
  ['courses', ['courses', 'coursework', 'relevant coursework', 'professional development', 'courses and training'], ['training']],
  ['interests', ['interests', 'hobbies', 'hobbies and interests', 'personal interests'], []],
  ['references', ['references', 'referees'], []],
];

export function normalizeHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STRONG = new Map<string, SectionKind>();
const WEAK = new Map<string, SectionKind>();
for (const [kind, strong, weak] of SYNONYMS) {
  strong.forEach((s) => STRONG.set(normalizeHeading(s), kind));
  weak.forEach((s) => WEAK.set(normalizeHeading(s), kind));
}

export interface HeadingMatch {
  kind: SectionKind;
  strong: boolean;
}

export function matchHeading(text: string): HeadingMatch | null {
  const n = normalizeHeading(text);
  if (!n || n.split(' ').length > 6) return null;
  const s = STRONG.get(n);
  if (s) return { kind: s, strong: true };
  const w = WEAK.get(n);
  if (w) return { kind: w, strong: false };
  return null;
}

/** Standard titles for sections we store as custom sections. */
export const CUSTOM_KIND_TITLES: Partial<Record<SectionKind, string>> = {
  awards: 'Awards',
  volunteer: 'Volunteer Experience',
  publications: 'Publications',
  activities: 'Activities',
  courses: 'Courses',
  interests: 'Interests',
  references: 'References',
};

/* ------------------------------------------------------------------ */

export const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
export const LINKEDIN_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9\-_%]+\/?/i;
const KNOWN_HOSTS = /(?:github\.com|gitlab\.com|bitbucket\.org|behance\.net|dribbble\.com|medium\.com|stackoverflow\.com|kaggle\.com|x\.com|twitter\.com|substack\.com|vercel\.app|netlify\.app|github\.io)/i;
export const URL_RE = /(?:https?:\/\/[^\s|,;]+|www\.[^\s|,;]+|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|dev|me|co|ai|app|xyz|info|tech|site|page|blog|design|portfolio|us|uk|ca|de|in|my|sg|au|eu|edu)(?:\/[^\s|,;]*)?)/;

export function findUrl(text: string): string | null {
  if (EMAIL_RE.test(text)) {
    text = text.replace(new RegExp(EMAIL_RE.source, 'g'), ' ');
  }
  const m = URL_RE.exec(text);
  if (!m) return null;
  const url = m[0].replace(/[).]+$/, '');
  // Avoid tech names like "Node.js" or "ASP.NET": need a scheme, www, a path or a known host.
  if (!/^https?:|^www\./i.test(url) && !url.includes('/') && !KNOWN_HOSTS.test(url) && !/^[a-z0-9-]+\.(com|org|net|io|dev|me)$/.test(url)) return null;
  return url;
}

/** Phone numbers: 9+ digits, or 7+ with a + or parentheses. Never a date range. */
export function findPhone(text: string): string | null {
  const re = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d[\d\s.-]{5,}\d/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m[0].trim();
    const digits = s.replace(/\D/g, '').length;
    if (/^(19|20)\d{2}\s*[-–]\s*(19|20)\d{2}$/.test(s)) continue;
    if (digits >= 9 && digits <= 15) return s;
    if (digits >= 7 && /[+()]/.test(s) && digits <= 15) return s;
  }
  return null;
}

const US_STATES =
  'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY';
const PLACE = String.raw`[A-Z][\p{L}.'’ -]{1,40}`;
const LOCATION_RES = [
  /^(?:remote|hybrid|on-?site|onsite|work from home)(?:\s*[-–,(].*)?$/i,
  new RegExp(String.raw`^${PLACE},\s*(?:${US_STATES})(?:\s+\d{5})?(?:,\s*(?:USA|US|United States))?$`, 'u'),
  new RegExp(String.raw`^${PLACE},\s*${PLACE}(?:,\s*${PLACE})?$`, 'u'),
  /^(?:greater\s+)?[A-Z][\p{L} .'-]+\s(?:area|metropolitan area|bay area|metro)$/iu,
];

export const TITLE_RE = /\b(?:engineer(?:ing)?|developer|programmer|manager|management|analyst|intern|internship|director|designer|consultant|specialist|coordinator|lead|leader|officer|assistant|associate|administrator|architect|scientist|researcher|technician|representative|executive|president|founder|co-?founder|head|vp|vice president|accountant|auditor|teacher|lecturer|professor|tutor|nurse|physician|therapist|pharmacist|editor|writer|copywriter|journalist|marketer|marketing|sales|recruiter|product owner|scrum master|strategist|advisor|adviser|supervisor|instructor|fellow|chef|cook|cashier|clerk|agent|partner|principal|staff|senior|junior|sr\.?|jr\.?|trainee|apprentice|volunteer|ambassador|operator|planner|controller|producer|photographer|artist|counsel|attorney|lawyer|paralegal|secretary|receptionist|chairman|ceo|cto|cfo|coo|cmo|cio|owner|freelancer?|contractor|mentor|coach|evangelist|devops|sre|qa|tester|ux|ui)\b/i;
export const COMPANY_RE = /\b(?:inc|llc|ltd|l\.l\.c|corp|corporation|company|gmbh|plc|group|technologies|technology|solutions|systems|labs|bank|agency|partners|studios?|limited|pvt|pte|sdn\.?\s*bhd|bhd|ag|bv|holdings|consulting|enterprises|international|industries|foundation|associates|ventures|capital|media|networks|software|services|hospital|clinic|university|college|institute|school|ministry|department|government|council)\b\.?/i;
export const DEGREE_RE = /\b(?:bachelor(?:'?s)?|master(?:'?s)?|associate(?:'?s)? (?:degree|of)|doctor(?:ate)?|ph\.?\s?d\.?|m\.?b\.?a\.?|b\.?\s?sc\.?|m\.?\s?sc\.?|b\.\s?s\.?|m\.\s?s\.?|b\.\s?a\.?|m\.\s?a\.?|b\.?\s?eng\.?|m\.?\s?eng\.?|b\.?\s?tech\.?|m\.?\s?tech\.?|b\.?\s?com\.?|bba|llb|llm|j\.?d\.?|m\.?d\.?|bs|ms|ba|ma|diploma|certificate|high school|secondary school|ged|degree|hnd|a-levels?|o-levels?|gcse|spm|stpm|foundation in|baccalaureate|licen[cs]iate)\b/i;
export const SCHOOL_RE = /\b(?:university|universit[yéä]|universidad|universiti|college|institute|institut|school|academy|polytechnic|politecnico|conservatory|hochschule|seminary|lyceum|gymnasium|iit|mit)\b/i;
export const GPA_RE = /\b(?:c?gpa|grade point average)\s*[:\-–]?\s*(\d(?:[.,]\d{1,2})?(?:\s*\/\s*\d(?:[.,]\d{1,2})?)?)/i;

export function isLocation(text: string): boolean {
  const t = text.trim().replace(/[.;]$/, '');
  if (!t || t.length > 60 || /\d{3,}/.test(t.replace(/\b\d{5}\b/, ''))) return false;
  if (t.split(/\s+/).length > 7) return false;
  if (COMPANY_RE.test(t) || TITLE_RE.test(t) || DEGREE_RE.test(t)) {
    // "Washington, DC" is fine; "Acme, Inc" is not.
    if (!/^(?:remote|hybrid)/i.test(t)) return false;
  }
  return LOCATION_RES.some((re) => re.test(t));
}

export const BULLET_RE = /^\s*(?:[•●▪■◦○◆♦➢➤►▶✓✔∙·*]|[-–—](?=\s)|o(?=\s{1,3}[A-Z]))\s*/;

export function stripBullet(text: string): string {
  return text.replace(BULLET_RE, '').trim();
}

export function isAllCaps(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, '');
  return letters.length >= 3 && letters === letters.toUpperCase();
}

export function toTitleCase(text: string): string {
  if (!isAllCaps(text)) return text;
  const small = new Set(['and', 'or', 'of', 'the', 'in', 'for', 'to', 'a', 'an', 'on', 'at', 'with']);
  return text
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('');
}
