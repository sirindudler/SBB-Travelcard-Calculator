import { readFileSync } from 'node:fs';

// PDF.js refuses to work with a worker of another version. After updating pdfjs-dist, copy
// node_modules/pdfjs-dist/build/pdf.worker.min.mjs to public/pdf.worker.min.js.
test('public/pdf.worker.min.js should be the worker of the installed pdfjs-dist', () => {
  const copy = readFileSync('public/pdf.worker.min.js');
  const installed = readFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
  expect(copy.equals(installed)).toBe(true);
});
