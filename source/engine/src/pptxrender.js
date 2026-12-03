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
    const m = /<p:sldSz[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(xml);
    if (m && +m[1] > 0 && +m[2] > 0) aspect = +m[1] / +m[2];
  } catch (e) { /* keep 16:9 */ }
  const W = Math.round(width), H = Math.round(width / aspect);
  const viewer = new PPTXViewer({ slideSizeMode: 'fit', backgroundColor: '#ffffff' });
  await viewer.loadFile(bytes);
  const count = viewer.getSlideCount();
  if (!count) throw new Error('This presentation has no slides.');
  for (let i = 0; i < count; i++) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    await viewer.renderSlide(i, c, { quality: 'high' });
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
    await onPage(blob, i, count);
    c.width = c.height = 0;
  }
  viewer.destroy();
  return { aspect, pages: count };
}
