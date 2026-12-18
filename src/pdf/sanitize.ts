/**
 * The PDF uses the standard Helvetica / Times fonts (no embedding, which is
 * the most reliable choice for ATS). They cover the Windows-1252 character
 * set: English and Western European text. Anything else is mapped to a close
 * equivalent or removed, and the ATS checklist tells the user about it.
 */

const CP1252_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

const REPLACEMENTS: Record<string, string> = {
  '→': '->', '←': '<-', '⇒': '=>', '↔': '<->', '≥': '>=', '≤': '<=', '≠': '!=', '≈': '~',
  '−': '-', '‐': '-', '‑': '-', '‒': '–', '―': '—', '′': "'", '″': '"',
  '▪': '•', '■': '•', '●': '•', '◦': '•', '○': '•', '◆': '•', '♦': '•', '➢': '•', '➤': '•', '►': '•',
  '▶': '•', '∙': '•', '⁃': '-', '★': '*', '☆': '*', '✓': '', '✔': '', '✗': '', '✘': '',
  'ı': 'i', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ŉ': "'n",
  '\u00a0': ' ', '\u2002': ' ', '\u2003': ' ', '\u2009': ' ', '\u200a': ' ', '\u202f': ' ', '\u2007': ' ', '\t': ' ',
};

const HARMLESS = new Set(
  Object.entries(REPLACEMENTS)
    .filter(([from, to]) => to.trim() !== '' && !/\p{L}/u.test(from))
    .map(([from]) => from)
    .filter((ch) => !'★☆'.includes(ch)),
);

export function isSupportedChar(ch: string): boolean {
  const c = ch.codePointAt(0)!;
  return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.has(ch) || ch === '\n';
}

function convertChar(ch: string): string {
  if (isSupportedChar(ch)) return ch;
  if (ch in REPLACEMENTS) return REPLACEMENTS[ch];
  // Strip accents the font can't show: "ő" → "o", "ș" → "s".
  const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (base && Array.from(base).every(isSupportedChar)) return base;
  return '';
}

export function sanitizeText(s: string): string {
  if (!s) return '';
  let out = '';
  for (const ch of s.replace(/[\u200b-\u200d\u2060\ufeff]/g, '')) out += convertChar(ch);
  return out.replace(/ {2,}/g, ' ');
}

/** Characters that will be removed or changed in the PDF (for the ATS checklist). */
export function unsupportedChars(s: string): string[] {
  const found = new Set<string>();
  for (const ch of s) {
    if (isSupportedChar(ch) || /\s/.test(ch) || /[\u200b-\u200d\u2060\ufeff]/.test(ch)) continue;
    // Bullets, dashes, arrows and spaces have good stand-ins. Report the rest:
    // emoji and symbols vanish, and letters lose their accents.
    if (!HARMLESS.has(ch)) found.add(ch);
  }
  return [...found];
}
