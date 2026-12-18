// The legacy build adds polyfills, so imports work in older browsers and in Node.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { standardFontDataUrl } from './pdfjsEnv';
import type { Line, TextItem } from './types';

interface PdfJsItem {
  str: string;
  transform: number[];
  width: number;
  fontName: string;
}

const BOLD_FONT_RE = /bold|black|heavy|semibold|demi/i;

/** Read every text fragment of a PDF with its position, size and weight. */
export async function extractPdfItems(data: Uint8Array): Promise<TextItem[]> {
  // pdf.js takes ownership of the buffer it's given, so hand it a copy.
  const task = getDocument({
    data: data.slice(),
    disableFontFace: true,
    fontExtraProperties: true, // exposes real font names such as "Times-Bold"
    standardFontDataUrl: standardFontDataUrl(),
  });
  const items: TextItem[] = [];
  try {
    const doc = await task.promise;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      // Loading the operator list resolves font objects, which carry the real
      // font name (e.g. "Helvetica-Bold") that tells us whether text is bold.
      const fontNames = new Map<string, string>();
      try {
        await page.getOperatorList();
        for (const it of content.items as PdfJsItem[]) {
          if (!it.fontName || fontNames.has(it.fontName)) continue;
          try {
            const font = page.commonObjs.get(it.fontName) as { name?: string } | undefined;
            fontNames.set(it.fontName, font?.name ?? '');
          } catch {
            fontNames.set(it.fontName, '');
          }
        }
      } catch {
        /* fall back to the style family below */
      }
      const styles = content.styles as Record<string, { fontFamily?: string }>;
      for (const raw of content.items as PdfJsItem[]) {
        if (typeof raw.str !== 'string' || !raw.str.trim()) continue;
        const t = raw.transform;
        const size = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 10;
        const realName = fontNames.get(raw.fontName) ?? '';
        items.push({
          str: raw.str,
          page: p,
          x: t[4],
          y: t[5],
          width: raw.width,
          size: Math.round(size * 100) / 100,
          bold: BOLD_FONT_RE.test(realName) || BOLD_FONT_RE.test(styles[raw.fontName]?.fontFamily ?? ''),
        });
      }
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return items;
}

/**
 * Plain text in the order the PDF stores it. That is usually reading order,
 * even for two-column layouts, which makes it the better input for the AI reader.
 */
export function itemsToPlainText(items: TextItem[]): string {
  let out = '';
  let prev: TextItem | null = null;
  for (const it of items) {
    if (prev) {
      const sameLine = it.page === prev.page && Math.abs(it.y - prev.y) < Math.max(it.size, prev.size) * 0.5;
      if (!sameLine) out += it.page !== prev.page ? '\n\n' : '\n';
      else {
        const gap = it.x - (prev.x + prev.width);
        if (gap > it.size * 1.2) out += ' | ';
        else if (gap > it.size * 0.12 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' ';
      }
    }
    out += it.str;
    prev = it;
  }
  return out.replace(/[ \t]+\n/g, '\n').trim();
}

/**
 * Group text fragments into visual lines: same page, same baseline,
 * left to right. A wide horizontal gap becomes a tab.
 */
export function buildLines(items: TextItem[]): Line[] {
  const pages = new Map<number, TextItem[]>();
  for (const it of items) {
    if (!pages.has(it.page)) pages.set(it.page, []);
    pages.get(it.page)!.push(it);
  }
  const lines: Line[] = [];
  for (const page of [...pages.keys()].sort((a, b) => a - b)) {
    const sorted = pages.get(page)!.slice().sort((a, b) => b.y - a.y || a.x - b.x);
    const groups: TextItem[][] = [];
    for (const it of sorted) {
      const g = groups[groups.length - 1];
      if (g) {
        const ref = g[0];
        const tol = Math.max(1.5, Math.min(ref.size, it.size) * 0.4);
        if (Math.abs(ref.y - it.y) <= tol) {
          g.push(it);
          continue;
        }
      }
      groups.push([it]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      let text = '';
      for (let i = 0; i < g.length; i++) {
        const cur = g[i];
        if (i > 0) {
          const prev = g[i - 1];
          const gap = cur.x - (prev.x + prev.width);
          const size = Math.max(prev.size, cur.size);
          if (gap > size * 1.2) text += '\t';
          else if (gap > size * 0.12 && !text.endsWith(' ') && !cur.str.startsWith(' ')) text += ' ';
        }
        text += cur.str;
      }
      text = text.replace(/ {2,}/g, ' ').replace(/ *\t+ */g, '\t').trim();
      if (!text) continue;
      const main = g.reduce((a, b) => (b.str.trim().length > a.str.trim().length ? b : a));
      lines.push({
        text,
        page,
        size: Math.max(...g.map((x) => x.size)),
        bold: g[0].bold || main.bold,
        x: g[0].x,
        right: Math.max(...g.map((x) => x.x + x.width)),
        heading: 0,
        listItem: false,
        paragraphStart: false,
      });
    }
  }
  return lines;
}
