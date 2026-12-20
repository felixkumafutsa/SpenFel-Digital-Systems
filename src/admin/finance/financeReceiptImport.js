import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import Tesseract from 'tesseract.js';
import { isImageReceipt, isPdfReceipt, isSupportedReceipt, suggestFinanceFields } from './financeReceiptUtils';

let workerConfigured = false;

function ensurePdfWorker() {
  if (workerConfigured) return;
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  workerConfigured = true;
}

async function extractPdfText(file, { onProgress } = {}) {
  ensurePdfWorker();
  const buffer = await file.arrayBuffer();
  const pdf = await getDocument({ data: buffer }).promise;
  let text = '';

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    onProgress?.({ stage: 'pdf', page: pageNum, total: pdf.numPages });
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = (content.items || [])
      .map((item) => String(item.str || ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageText) text += `${pageText}\n`;
  }

  return { text: text.trim(), pageCount: pdf.numPages, method: 'pdf-text' };
}

async function ocrImage(file, { onProgress } = {}) {
  const result = await Tesseract.recognize(file, 'eng', {
    logger: (message) => {
      if (message?.status) {
        onProgress?.({
          stage: 'ocr',
          status: message.status,
          progress: Math.round((Number(message.progress) || 0) * 100),
        });
      }
    },
  });
  const text = String(result?.data?.text || '').trim();
  return { text, method: 'ocr' };
}

async function ocrPdfPages(file, { onProgress } = {}) {
  ensurePdfWorker();
  const buffer = await file.arrayBuffer();
  const pdf = await getDocument({ data: buffer }).promise;
  let text = '';

  for (let pageNum = 1; pageNum <= Math.min(pdf.numPages, 5); pageNum += 1) {
    onProgress?.({ stage: 'pdf-render', page: pageNum, total: pdf.numPages });
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    await page.render({ canvasContext: context, viewport }).promise;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) continue;
    const imageFile = new File([blob], `page-${pageNum}.png`, { type: 'image/png' });
    const ocr = await ocrImage(imageFile, {
      onProgress: (p) => onProgress?.({ ...p, stage: 'ocr', page: pageNum, total: Math.min(pdf.numPages, 5) }),
    });
    if (ocr.text) text += `${ocr.text}\n`;
  }

  return { text: text.trim(), pageCount: pdf.numPages, method: 'pdf-ocr' };
}

export async function extractReceipt({ file, onProgress } = {}) {
  if (!file) throw new Error('Select a receipt or invoice file first.');
  if (!isSupportedReceipt(file)) throw new Error('Unsupported file type. Use a PDF or an image (PNG/JPG/WebP).');

  let result = { text: '', method: 'unknown', pageCount: null };

  if (isPdfReceipt(file)) {
    result = await extractPdfText(file, { onProgress });
    // Scanned/image-only PDF: fall back to OCR.
    if (result.text.length < 40) {
      onProgress?.({ stage: 'ocr-fallback' });
      const ocr = await ocrPdfPages(file, { onProgress });
      if (ocr.text.length > result.text.length) result = { ...result, ...ocr };
    }
  } else if (isImageReceipt(file)) {
    result = await ocrImage(file, { onProgress });
  } else {
    throw new Error('Unsupported file type. Use a PDF or an image (PNG/JPG/WebP).');
  }

  const suggestion = suggestFinanceFields(result.text, { fileName: file.name });
  return {
    ...result,
    suggestion,
    fileName: file.name,
    fileType: file.type || '',
  };
}
