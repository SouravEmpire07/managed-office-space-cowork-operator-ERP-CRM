/**
 * Reads the text of a document in the browser so `scanText` can look for building details.
 * The PDF reader (pdfjs-dist) is loaded only when a scan starts; its worker is served from
 * the app's own origin, which the CSP's `worker-src 'self'` already allows.
 *
 * Only PDFs with a text layer can be read. A scanned PDF or a photo has no text to read;
 * reading those needs OCR, which is not part of this build.
 */

export class NotReadable extends Error {}

const MAX_PAGES = 30;

export async function extractText(file: File): Promise<string> {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
    throw new NotReadable('Only PDF files can be scanned. This file is stored but not read.');
  }
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = '';
  for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if ('str' in item) text += item.str + (item.hasEOL ? '\n' : ' ');
    }
    text += '\n';
  }
  if (text.replace(/\s/g, '').length < 60) {
    throw new NotReadable('This PDF is a scanned image with no text to read. It is stored but not read.');
  }
  return text;
}
