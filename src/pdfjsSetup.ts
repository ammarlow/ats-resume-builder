import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

// pdf.js parses PDFs in a web worker, bundled locally (no CDN).
GlobalWorkerOptions.workerSrc = workerUrl;
