import mammoth from 'mammoth';
import type { Line } from './types';

/** Convert a .docx file to lines, keeping headings, bold and list structure. */
export async function extractDocxLines(data: ArrayBuffer | Uint8Array): Promise<Line[]> {
  const input =
    data instanceof Uint8Array
      ? typeof window === 'undefined'
        ? { buffer: data }
        : { arrayBuffer: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer }
      : typeof window === 'undefined'
        ? { buffer: new Uint8Array(data) }
        : { arrayBuffer: data };
  const { value } = await mammoth.convertToHtml(input);
  return htmlToLines(value);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

interface Block {
  text: string;
  boldChars: number;
  heading: number;
  listItem: boolean;
}

/**
 * A small, dependency-free walker over mammoth's simple HTML output
 * (h1-h6, p, ul/ol/li, table/tr/td, strong/b, br). Works in the browser and in Node.
 */
export function htmlToLines(html: string): Line[] {
  const lines: Line[] = [];
  const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g;

  let block: Block | null = null;
  let boldDepth = 0;
  let liDepth = 0;
  let headingLevel = 0;
  // Table handling: cells of the current row, each a list of paragraphs.
  let row: string[][] | null = null;
  let cell: string[] | null = null;
  let tableDepth = 0;

  const emit = (text: string, b: Block, paragraphStart: boolean) => {
    const t = text.replace(/[ \u00a0]+/g, ' ').replace(/ *\t+ */g, '\t').trim();
    if (!t) return;
    lines.push({
      text: t,
      page: 1,
      size: 0,
      bold: b.boldChars >= t.replace(/\s/g, '').length * 0.6,
      x: 0,
      right: 0,
      heading: b.heading,
      listItem: b.listItem,
      paragraphStart,
    });
  };

  const flush = () => {
    if (!block) return;
    const b = block;
    block = null;
    if (cell) {
      if (b.text.trim()) cell.push(b.text.trim());
      return;
    }
    const parts = b.text.split('\n');
    parts.forEach((p, i) => emit(p, b, i === 0));
  };

  const open = () => {
    flush();
    block = { text: '', boldChars: 0, heading: headingLevel, listItem: liDepth > 0 };
  };

  const addText = (raw: string) => {
    const text = decode(raw.replace(/\s*\n\s*/g, ' '));
    if (!text) return;
    if (!block) block = { text: '', boldChars: 0, heading: headingLevel, listItem: liDepth > 0 };
    block.text += text;
    if (boldDepth > 0) block.boldChars += text.replace(/\s/g, '').length;
  };

  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_RE.exec(html))) {
    addText(html.slice(last, m.index));
    last = TAG_RE.lastIndex;
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    switch (tag) {
      case 'p':
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
        if (tag[0] === 'h') headingLevel = closing ? 0 : Number(tag[1]);
        if (closing) flush();
        else open();
        break;
      case 'li':
        if (closing) {
          flush();
          liDepth--;
        } else {
          liDepth++;
          open();
        }
        break;
      case 'ul':
      case 'ol':
        flush();
        break;
      case 'br':
        if (block) (block as Block).text += '\n';
        break;
      case 'strong':
      case 'b':
        boldDepth += closing ? -1 : 1;
        break;
      case 'table':
        flush();
        tableDepth += closing ? -1 : 1;
        break;
      case 'tr':
        if (tableDepth !== 1) break;
        if (!closing) {
          row = [];
        } else if (row) {
          flush();
          emitRow(row);
          row = null;
        }
        break;
      case 'td':
      case 'th':
        if (tableDepth !== 1 || !row) break;
        if (!closing) {
          cell = [];
        } else {
          flush();
          if (cell) row.push(cell);
          cell = null;
        }
        break;
      default:
        break;
    }
  }
  addText(html.slice(last));
  flush();

  function emitRow(cells: string[][]) {
    const nonEmpty = cells.filter((c) => c.length > 0);
    if (nonEmpty.length === 0) return;
    const height = Math.max(...nonEmpty.map((c) => c.length));
    for (let i = 0; i < height; i++) {
      const text = nonEmpty.map((c) => c[i] ?? '').filter(Boolean).join('\t');
      emit(text, { text, boldChars: 0, heading: 0, listItem: false }, true);
    }
  }

  return lines;
}

/** Plain-text resumes: one line per line. */
export function textToLines(text: string): Line[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((t) => t.replace(/[ \u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .map((t) => ({ text: t, page: 1, size: 0, bold: false, x: 0, right: 0, heading: 0, listItem: false, paragraphStart: true }));
}
