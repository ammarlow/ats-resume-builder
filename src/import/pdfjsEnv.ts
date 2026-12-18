/**
 * Where pdf.js finds the standard font data (Helvetica, Times…). In the
 * browser it's copied to /pdfjs/standard_fonts/ by scripts/copy-pdfjs-assets.mjs;
 * in Node (tests) it's read straight from node_modules.
 */
export function standardFontDataUrl(): string {
  if (typeof window !== 'undefined') return `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`;
  const rel = '../../node_modules/pdfjs-dist/standard_fonts/';
  return decodeURIComponent(new URL(/* @vite-ignore */ rel, import.meta.url).pathname);
}
