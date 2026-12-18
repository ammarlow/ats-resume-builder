import type { DateFormat } from './resume';

/** Dates are stored as "YYYY-MM", "YYYY" or "". */

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MONTH_LOOKUP: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const SEASON_LOOKUP: Record<string, number> = { spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12 };

const MONTH_NAME = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const SEASON = String.raw`(?:spring|summer|fall|autumn|winter)`;
const YEAR = String.raw`(?:19|20)\d{2}`;
/** One date: "Jan 2020", "January, 2020", "01/2020", "2020-01", "2020". */
export const DATE_TOKEN = String.raw`(?:(?:${MONTH_NAME}|${SEASON}),?\s+${YEAR}|(?:0?[1-9]|1[0-2])[/.](?:${YEAR})|${YEAR}[/.-](?:0[1-9]|1[0-2])(?!\d)|${YEAR})(?!\d)`;
export const PRESENT_TOKEN = String.raw`(?:present|current(?:ly)?|now|today|ongoing|to\s+date|till\s+date)`;
const RANGE_SEP = String.raw`\s*(?:-|–|—|−|~|to|until|till|through|thru)\s*`;

const RANGE_RE = new RegExp(
  String.raw`(?<![\w/])(${DATE_TOKEN})${RANGE_SEP}(${DATE_TOKEN}|${PRESENT_TOKEN})(?![\w])`,
  'i',
);
const SINGLE_RE = new RegExp(String.raw`(?<![\w/])(?:(?:expected|anticipated|graduated|graduating|since)\s+)?(${DATE_TOKEN})(?![\w])`, 'i');
const PRESENT_RE = new RegExp(`^${PRESENT_TOKEN}$`, 'i');

/** Parse one date token into "YYYY-MM" or "YYYY". Returns "" if not a date. */
export function parseDate(token: string): string {
  const t = token.trim().replace(/\.$/, '').replace(/,/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  let m = t.match(/^([a-z]+)\.?\s+(\d{4})$/);
  if (m) {
    const month = MONTH_LOOKUP[m[1]] ?? SEASON_LOOKUP[m[1]];
    return month ? `${m[2]}-${String(month).padStart(2, '0')}` : '';
  }
  m = t.match(/^(\d{1,2})[/.](\d{4})$/);
  if (m) {
    const month = Number(m[1]);
    return month >= 1 && month <= 12 ? `${m[2]}-${String(month).padStart(2, '0')}` : '';
  }
  m = t.match(/^(\d{4})[/.-](\d{2})$/);
  if (m) {
    const month = Number(m[2]);
    return month >= 1 && month <= 12 ? `${m[1]}-${m[2]}` : '';
  }
  m = t.match(/^(\d{4})$/);
  if (m) return m[1];
  return '';
}

export interface FoundRange {
  start: string;
  end: string;
  current: boolean;
  /** The exact text that matched, and where. */
  match: string;
  index: number;
}

/** Find the first date range like "Jan 2020 – Present" inside a line of text. */
export function findDateRange(text: string): FoundRange | null {
  const m = RANGE_RE.exec(text);
  if (!m) return null;
  const start = parseDate(m[1]);
  const current = PRESENT_RE.test(m[2].trim());
  const end = current ? '' : parseDate(m[2]);
  if (!start || (!current && !end)) return null;
  return { start, end, current, match: m[0], index: m.index };
}

export interface FoundDate {
  date: string;
  match: string;
  index: number;
}

/** Find a single date ("May 2021", "Expected 2025") inside a line of text. */
export function findSingleDate(text: string): FoundDate | null {
  const m = SINGLE_RE.exec(text);
  if (!m) return null;
  const date = parseDate(m[1]);
  if (!date) return null;
  return { date, match: m[0], index: m.index };
}

/** "2020-01" → "Jan 2020" or "01/2020"; "2020" → "2020". */
export function formatDate(ym: string, fmt: DateFormat = 'Mon YYYY'): string {
  if (!ym) return '';
  const [year, month] = ym.split('-');
  if (!month) return year;
  const mi = Number(month);
  if (fmt === 'MM/YYYY') return `${month}/${year}`;
  return `${MONTHS_SHORT[mi - 1] ?? ''} ${year}`.trim();
}

/** "Jan 2020 – Present", "2018 – 2020", or a single date. */
export function formatRange(start: string, end: string, current: boolean, fmt: DateFormat = 'Mon YYYY'): string {
  const s = formatDate(start, fmt);
  const e = current ? 'Present' : formatDate(end, fmt);
  if (s && e) return `${s} – ${e}`;
  return s || e;
}

/** Compare two stored dates; "" sorts as unknown (0). Year-only dates count as January. */
export function dateValue(ym: string): number {
  if (!ym) return 0;
  const [y, m] = ym.split('-');
  return Number(y) * 12 + (m ? Number(m) - 1 : 0);
}
