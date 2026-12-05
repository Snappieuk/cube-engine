// Loaded only when a presentation is added and neither PowerPoint nor LibreOffice is on this PC: draws each slide of
// a .pptx itself and turns it into a picture. Fonts, charts and effects can come out a little different from
// PowerPoint, so PowerPoint is still used first when it is there.
import { PPTXViewer } from 'pptxviewjs';
import JSZip from 'jszip';

// calls onPage(blob, index, count) for each slide, rendered `width` pixels across (the same as renderPdf)
export async function renderPptx(data, width, onPage) {
  const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
  // the slide size is in ppt/presentation.xml (in EMUs)
  let aspect = 16 / 9;
  try {
    const xml = await (await JSZip.loadAsync(bytes)).file('ppt/presentation.xml').async('string');
    const match = /<p:sldSz[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(xml);
    if (match && +match[1] > 0 && +match[2] > 0) aspect = +match[1] / +match[2];
  } catch (error) { /* keep 16:9 */ }
  const pixelWidth = Math.round(width), pixelHeight = Math.round(width / aspect);
  const viewer = new PPTXViewer({ slideSizeMode: 'fit', backgroundColor: '#ffffff' });
  await viewer.loadFile(bytes);
  const count = viewer.getSlideCount();
  if (!count) throw new Error('This presentation has no slides.');
  for (let i = 0; i < count; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = pixelWidth; canvas.height = pixelHeight;
    await viewer.renderSlide(i, canvas, { quality: 'high' });
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    await onPage(blob, i, count);
    canvas.width = canvas.height = 0;
  }
  viewer.destroy();
  return { aspect, pages: count };
}
