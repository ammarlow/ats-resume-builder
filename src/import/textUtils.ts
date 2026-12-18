import { BULLET_RE, COMPANY_RE, SCHOOL_RE, TITLE_RE, isLocation, stripBullet } from './patterns';
import type { Line } from './types';

export function isBulletLine(line: Line): boolean {
  return line.listItem || BULLET_RE.test(line.text);
}

/** The most common font size (by characters) — the size of body text. */
export function bodySize(lines: Line[]): number {
  const counts = new Map<number, number>();
  for (const l of lines) {
    if (!l.size) continue;
    const k = Math.round(l.size * 2) / 2;
    counts.set(k, (counts.get(k) ?? 0) + l.text.length);
  }
  let best = 0;
  let bestCount = -1;
  for (const [k, c] of counts) if (c > bestCount) [best, bestCount] = [k, c];
  return best;
}

/**
 * Re-join visually wrapped lines into paragraphs / bullet points.
 * A new item starts at a bullet, at a known paragraph start (DOCX), or
 * after a line that ended well short of the right margin.
 */
export function mergeWrapped(lines: Line[]): string[] {
  const out: string[] = [];
  if (lines.length === 0) return out;
  const pdfLines = lines.filter((l) => l.right > 0);
  const colRight = pdfLines.length ? Math.max(...pdfLines.map((l) => l.right)) : 0;
  const colLeft = pdfLines.length ? Math.min(...pdfLines.map((l) => l.x)) : 0;
  const slack = Math.max(24, (colRight - colLeft) * 0.14);

  let prev: Line | null = null;
  for (const line of lines) {
    const text = line.text.replace(/\t/g, ' ');
    const bullet = isBulletLine(line);
    const clean = bullet ? stripBullet(text) : text.trim();
    if (!clean) {
      prev = line;
      continue;
    }
    let startNew = !prev || out.length === 0 || bullet || line.paragraphStart || line.page !== prev.page;
    if (!startNew && prev) {
      const prevText = out[out.length - 1];
      const endedShort = colRight > 0 && prev.right < colRight - slack;
      const startsLower = /^[a-z(]/.test(clean);
      if (endedShort && !startsLower) startNew = true;
      if (prev.size && line.size && Math.abs(prev.size - line.size) > 0.6) startNew = true;
      if (/[:]$/.test(prevText) && !startsLower) startNew = true;
    }
    if (startNew) {
      out.push(clean);
    } else {
      const last = out[out.length - 1];
      out[out.length - 1] = /[-/]$/.test(last) ? last + clean : `${last} ${clean}`;
    }
    prev = line;
  }
  return out.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Split a header line into parts at tabs, pipes, bullets and dashes used as separators. */
export function splitParts(text: string): string[] {
  return text
    .split(/\t+|\s+[|•·◦▪♦●]\s+|\s*\|\s*|\s+[–—]\s+|\s+-\s+(?=\S)|\s{3,}/)
    .map((s) => s.replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').trim())
    .filter(Boolean);
}

/**
 * If a part ends in a location ("Acme Corp, Austin, TX"), split it off.
 * Only splits when we're fairly sure, to keep "San Francisco, California, USA" whole.
 */
export function splitLocationTail(part: string): { head: string; location: string } | null {
  const re = /,\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(part))) {
    const head = part.slice(0, m.index).trim();
    const tail = part.slice(m.index + m[0].length).trim();
    if (!head || !tail) continue;
    if (!isLocation(tail) || isLocation(head)) continue;
    const usStyle = /,\s*[A-Z]{2}(?:\s+\d{5})?$/.test(tail) && tail.includes(',');
    if (usStyle || COMPANY_RE.test(head) || TITLE_RE.test(head) || SCHOOL_RE.test(head)) {
      return { head, location: tail };
    }
  }
  return null;
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
