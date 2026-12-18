/**
 * Placeholder numbers: when AI adds a number the person didn't give, it wraps
 * the guess in double quotes, e.g. Cut report time by "30%". These helpers find
 * them so the app can remind the person to swap in their real figures.
 */

/**
 * Every quoted segment that contains a digit, e.g. ["30%", "$1.2M"].
 * Quotes pair up in order and never span lines, so text between two separate
 * quotations (a "Project" ... a "Team") is never mistaken for a placeholder.
 */
export function findPlaceholders(text: string): string[] {
  const out: string[] = [];
  let open = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') {
      open = -1;
      continue;
    }
    if (ch !== '"' && ch !== '“' && ch !== '”') continue;
    if (open < 0) {
      if (ch !== '”') open = i;
      continue;
    }
    if (ch === '“') {
      open = i;
      continue;
    }
    const inner = text.slice(open + 1, i).trim();
    open = -1;
    if (/\d/.test(inner) && inner.length <= 40) out.push(inner);
  }
  return out;
}

export const hasPlaceholders = (text: string) => findPlaceholders(text).length > 0;
