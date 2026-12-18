// Copies pdf.js's standard font data into public/ so the preview can draw
// Helvetica and Times exactly, without loading anything from a CDN.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules/pdfjs-dist/standard_fonts');
const to = join(root, 'public/pdfjs/standard_fonts');
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log('Copied pdf.js standard fonts to public/pdfjs/standard_fonts');
