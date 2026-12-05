// Loaded only when a PDF or presentation is added: turns each page into a picture.
import * as pdfjs from 'pdfjs-dist/build/pdf.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = '/engine/pdf.worker.min.mjs';

// calls onPage(blob, index, count) for each page, rendered `width` pixels across
export async function renderPdf(data, width, onPage) {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const first = await doc.getPage(1);
  const v1 = first.getViewport({ scale: 1 });
  const aspect = v1.width / v1.height;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = i === 1 ? first : await doc.getPage(i);
    const v0 = page.getViewport({ scale: 1 });
    // keep inside what a browser canvas can hold: 16000 pixels each way and about 120 million in all
    let scale = Math.min(width / v0.width, 16000 / v0.height);
    scale = Math.min(scale, Math.sqrt(1.2e8 / (v0.width * v0.height)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#000'; context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport: vp, background: 'rgba(0,0,0,0)' }).promise;
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    await onPage(blob, i - 1, doc.numPages);
    page.cleanup();
    canvas.width = canvas.height = 0;
  }
  await doc.destroy();
  return { aspect, pages: doc.numPages };
}
