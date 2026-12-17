import { createWorker } from 'tesseract.js';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import tesseractWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import tesseractCoreUrl from 'tesseract.js-core/tesseract-core-simd.wasm.js?url';
import { MAX_PDF_PAGES, validateDocumentFile } from './fileValidation.js';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function canvasForViewport(viewport) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  return canvas;
}

async function getPdfPages(file) {
  const data = await file.arrayBuffer();
  const pdf = await getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;
  if (pdf.numPages > MAX_PDF_PAGES) {
    await pdf.destroy();
    throw new Error(`The local checker supports up to ${MAX_PDF_PAGES} pages per PDF.`);
  }

  try {
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const embeddedText = textContent.items
        .map((item) => item.str)
        .filter(Boolean)
        .join('\n')
        .trim();
      if (embeddedText) {
        pages.push({ pageNumber, text: embeddedText, source: 'pdf-text', confidence: 100 });
        continue;
      }

      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = canvasForViewport(viewport);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      pages.push({ pageNumber, image: canvas });
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

export async function extractDocumentText(file, { onProgress = () => {} } = {}) {
  validateDocumentFile(file);

  const pages = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    ? await getPdfPages(file)
    : [{ pageNumber: 1, image: file }];
  const imagePages = pages.filter((page) => page.image);
  if (imagePages.length === 0) return pages;

  const worker = await createWorker('eng', 1, {
    workerPath: tesseractWorkerUrl,
    corePath: tesseractCoreUrl,
    langPath: `${import.meta.env.BASE_URL}tessdata`,
    logger: (status) => {
      if (status.status === 'recognizing text') {
        onProgress(`Reading sample document locally: ${Math.round((status.progress ?? 0) * 100)}%`);
      }
    },
  });
  try {
    for (const page of imagePages) {
      const { data } = await worker.recognize(page.image);
      page.text = data.text ?? '';
      page.source = 'ocr';
      page.confidence = typeof data.confidence === 'number' ? data.confidence : null;
      page.lines = Array.isArray(data.lines)
        ? data.lines.map((line) => ({
          text: String(line.text ?? '').trim(),
          confidence: typeof line.confidence === 'number' ? line.confidence : page.confidence,
        }))
        : [];
      delete page.image;
    }
  } finally {
    await worker.terminate();
  }
  return pages;
}
