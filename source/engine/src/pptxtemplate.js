// Loaded only when someone downloads the PowerPoint template.
// One tall slide covers the whole room, unfolded: ceiling at the top, wall in the middle, floor at the bottom.
// The slide's proportions come from the room size in Setup, so it lines up with the real surfaces.
// The look follows the engine: near-black, fine grid lines, small uppercase labels, one blue accent.
import PptxGenJS from 'pptxgenjs';

const C = { bg: '0E0E0E', panel: '1A1A1A', line: '2C2C2C', grid: '1C1C1C', text: 'E4E4E4', body: 'BDBDBD', dim: '7D7D7D', accent: '4D7FA8', gold: 'E0B84A' };
const FONT = 'Segoe UI', FONT_B = 'Segoe UI Semibold';
// type sizes are designed for a main screen about 2.8 in (half-cube wall) or 4.2 in (row) tall on the slide,
// and scale with the real one so text keeps its size relative to the screen
let FS = 1;
const fs = (n) => Math.max(5, Math.round(n * FS * 10) / 10);
// PowerPoint slides can be 1 to 56 inches each way
function slideSize(aspect, want) {
  let width = want, height = width / aspect;
  if (height > 56) { height = 56; width = height * aspect; }
  if (height < 1) { height = 1; width = Math.min(56, height * aspect); }
  if (width > 56) { width = 56; height = Math.max(1, width / aspect); }
  return [+width.toFixed(4), +height.toFixed(4)];
}

export async function makeTemplate(room, row) {
  if (row) return makeRowTemplate(row);
  const { W, H, D } = room;
  const T = 2 * D + H;
  const [SW, SH] = slideSize(W / T, 10);                   // inches
  const hC = SW * D / W, yW = hC, hW = SW * H / W, yF = yW + hW, hF = hC;
  const m = 0.35;                                           // keep things away from edges and corners
  FS = Math.min(hW / 2.8125, SW / 10);
  const p = new PptxGenJS();
  p.defineLayout({ name: 'ROOM', width: SW, height: SH });
  p.layout = 'ROOM';
  p.title = 'Room slides template';
  p.author = 'Engine³';
  const bg = { color: C.bg };
  const label = (text, x, y, w, opts = {}) => ({ text, options: { x, y, w, h: 0.3, fontFace: FONT_B, fontSize: fs(10), color: C.dim, charSpacing: 3, ...opts } });

  // the wall's text always sits in the middle strip of the slide
  p.defineSlideMaster({ title: 'Room - Title', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: m, y: yW + hW * 0.3, w: SW - 2 * m, h: hW * 0.34, fontFace: FONT_B, fontSize: fs(38), color: C.text, align: 'left', valign: 'middle' }, text: 'Title' } },
    { placeholder: { options: { name: 'body', type: 'body', x: m, y: yW + hW * 0.66, w: SW - 2 * m, h: hW * 0.2, fontFace: FONT, fontSize: fs(16), color: C.dim, align: 'left', valign: 'top' }, text: 'Subtitle' } },
  ] });
  p.defineSlideMaster({ title: 'Room - Wall content', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: m + 0.2, y: yW + hW * 0.14, w: SW - 2 * m - 0.2, h: hW * 0.2, fontFace: FONT_B, fontSize: fs(26), color: C.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'body', type: 'body', x: m + 0.2, y: yW + hW * 0.38, w: SW - 2 * m - 0.2, h: hW * 0.5, fontFace: FONT, fontSize: fs(17), color: C.body, align: 'left', valign: 'top' }, text: 'Points' } },
  ] });
  p.defineSlideMaster({ title: 'Room - Wall and floor', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: m, y: yW + hW * 0.28, w: SW - 2 * m, h: hW * 0.3, fontFace: FONT_B, fontSize: fs(30), color: C.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'pic', type: 'pic', x: m, y: yF + m, w: SW - 2 * m, h: hF - 2 * m }, text: 'Floor picture or diagram' } },
  ] });
  p.defineSlideMaster({ title: 'Room - Ceiling and wall', background: bg, objects: [
    { placeholder: { options: { name: 'pic', type: 'pic', x: m, y: m, w: SW - 2 * m, h: hC - 2 * m }, text: 'Ceiling picture or diagram' } },
    { placeholder: { options: { name: 'title', type: 'title', x: m, y: yW + hW * 0.28, w: SW - 2 * m, h: hW * 0.3, fontFace: FONT_B, fontSize: fs(30), color: C.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
  ] });
  p.defineSlideMaster({ title: 'Room - All three surfaces', background: bg, objects: [
    { placeholder: { options: { name: 'ceiling', type: 'pic', x: m, y: m, w: SW - 2 * m, h: hC - 2 * m }, text: 'Ceiling' } },
    { placeholder: { options: { name: 'title', type: 'title', x: m, y: yW + hW * 0.28, w: SW - 2 * m, h: hW * 0.3, fontFace: FONT_B, fontSize: fs(30), color: C.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'floor', type: 'pic', x: m, y: yF + m, w: SW - 2 * m, h: hF - 2 * m }, text: 'Floor' } },
  ] });
  p.defineSlideMaster({ title: 'Room - Whole room picture', background: bg, objects: [
    { placeholder: { options: { name: 'pic', type: 'pic', x: 0, y: 0, w: SW, h: SH }, text: 'Picture across the whole room' } },
  ] });
  p.defineSlideMaster({ title: 'Room - Blank', background: bg, objects: [] });

  const notes = 'The slide is the whole room unfolded. Top part = ceiling (its bottom edge meets the wall). Middle strip = wall. Bottom part = floor (its top edge meets the wall). Keep text on the wall at a readable size. Use the ceiling and floor for pictures, tone and simple diagrams. Keep important things a little away from the corners.';
  // fine grid like the engine's preview, faint enough to give the ceiling and floor some depth without distracting
  const grid = (s, y, h, step = 0.5) => {
    for (let x = step; x < SW; x += step) s.addShape(p.ShapeType.line, { x, y, w: 0, h, line: { color: C.grid, width: 0.75 } });
    for (let yy = y + step; yy < y + h - 0.01; yy += step) s.addShape(p.ShapeType.line, { x: 0, y: yy, w: SW, h: 0, line: { color: C.grid, width: 0.75 } });
  };
  const rule = (s, x, y, w = 1.1, color = C.accent) => s.addShape(p.ShapeType.rect, { x, y, w, h: 0.04, fill: { color }, line: { type: 'none' } });
  // concentric rings, like an opening in the ceiling (or a target on the floor)
  const rings = (s, cx, cy, radii, accentAt = 1) => radii.forEach((r, i) => s.addShape(p.ShapeType.ellipse, {
    x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, fill: { type: 'none' }, line: { color: i === accentAt ? C.accent : C.line, width: i === accentAt ? 2 : 1 } }));
  // lines that get closer together towards the wall, which reads as depth overhead
  const depth = (s, yTop, yEdge) => {
    for (let k = 1; k <= 9; k++) { const t = 1 - Math.pow(k / 10, 1.8); s.addShape(p.ShapeType.line, { x: 0, y: yTop + (yEdge - yTop) * (1 - t), w: SW, h: 0, line: { color: C.line, width: 0.75 } }); }
    s.addShape(p.ShapeType.line, { x: 0, y: yEdge - 0.02, w: SW, h: 0, line: { color: C.accent, width: 2 } });
  };
  // a row of numbered tiles, used on the ceiling and the floor
  const tiles = (s, y, h, names, start = 1, sub = 'A short line about this.') => {
    const n = names.length, gap = 0.3, tw = (SW - 2 * m - gap * (n - 1)) / n, ty = y + m + 0.3, th = h - 2 * m - 0.6;
    names.forEach((t, i) => {
      const x = m + i * (tw + gap);
      s.addShape(p.ShapeType.rect, { x, y: ty, w: tw, h: th, fill: { color: C.panel }, line: { color: C.line, width: 1 } });
      rule(s, x + 0.3, ty + 0.35, 0.6);
      s.addText(String(start + i).padStart(2, '0'), { x: x + 0.3, y: ty + 0.5, w: tw - 0.6, h: 0.9, fontFace: FONT_B, fontSize: fs(40), color: C.text });
      s.addText(t, { x: x + 0.3, y: ty + 1.4, w: tw - 0.6, h: 0.5, fontFace: FONT_B, fontSize: fs(18), color: C.body });
      s.addText(sub, { x: x + 0.3, y: ty + 1.9, w: tw - 0.6, h: 0.8, fontFace: FONT, fontSize: fs(13), color: C.dim, valign: 'top' });
    });
  };
  const edge = (s, y) => s.addShape(p.ShapeType.line, { x: 0, y, w: SW, h: 0, line: { color: C.line, width: 1 } });

  // 1. guide (hidden, so it never shows on the screens)
  let s = p.addSlide({ masterName: 'Room - Blank' });
  s.hidden = true;
  [[0, hC, 'CEILING', 'Above the audience. Its bottom edge touches the wall.'], [yW, hW, 'WALL', 'The main screen. Text goes here.'], [yF, hF, 'FLOOR', 'Under the audience. Its top edge touches the wall.']]
    .forEach(([y, h, name, sub]) => {
      s.addShape(p.ShapeType.rect, { x: 0, y, w: SW, h, fill: { color: C.panel }, line: { color: C.line, width: 1 } });
      s.addText(name, { x: m, y: y + h / 2 - 0.4, w: SW - 2 * m, h: 0.45, fontFace: FONT_B, fontSize: fs(22), color: C.text, charSpacing: 6, align: 'center' });
      s.addText(sub, { x: m, y: y + h / 2 + 0.08, w: SW - 2 * m, h: 0.4, fontFace: FONT, fontSize: fs(12), color: C.dim, align: 'center' });
    });
  s.addText('GUIDE · HIDDEN SLIDE, NOT SHOWN ON THE SCREENS', { x: m, y: SH - 0.55, w: SW - 2 * m, h: 0.3, fontFace: FONT_B, fontSize: fs(9), color: C.dim, charSpacing: 3, align: 'center' });
  s.addNotes(notes);

  // 2. title
  s = p.addSlide({ masterName: 'Room - Title' });
  grid(s, 0, hC); grid(s, yF, hF);
  rings(s, SW / 2, hC * 0.5, [hC * 0.42, hC * 0.3, hC * 0.18, 0.12], 1);
  rings(s, SW / 2, yF + hF * 0.5, [hF * 0.36, hF * 0.22], 9);
  edge(s, yW); edge(s, yF);
  s.addText(...Object.values(label('ENGINE³', m, yW + hW * 0.16, 4)));
  rule(s, m, yW + hW * 0.27);
  s.addText('Presentation title', { placeholder: 'title' });
  s.addText('Subtitle, speaker or date', { placeholder: 'body' });
  s.addNotes(notes);

  // 3. section divider
  s = p.addSlide({ masterName: 'Room - Blank' });
  grid(s, 0, hC); grid(s, yF, hF);
  edge(s, yW); edge(s, yF);
  depth(s, 0, yW);
  s.addText('01', { x: m, y: hC * 0.12, w: SW - 2 * m, h: hC * 0.5, fontFace: FONT_B, fontSize: fs(200), color: '1F1F1F', align: 'center', valign: 'middle' });
  s.addText('01', { x: m, y: yW + hW * 0.2, w: 2.2, h: hW * 0.6, fontFace: FONT_B, fontSize: fs(64), color: C.accent, valign: 'middle' });
  s.addShape(p.ShapeType.line, { x: m + 2.2, y: yW + hW * 0.28, w: 0, h: hW * 0.44, line: { color: C.line, width: 1 } });
  s.addText([{ text: 'SECTION', options: { fontFace: FONT_B, fontSize: fs(10), color: C.dim, charSpacing: 3, breakLine: true } },
    { text: 'Section title', options: { fontFace: FONT_B, fontSize: fs(28), color: C.text } }],
  { x: m + 2.5, y: yW + hW * 0.25, w: SW - 2 * m - 2.5, h: hW * 0.5, valign: 'middle' });
  s.addNotes(notes);

  // 4. wall content
  s = p.addSlide({ masterName: 'Room - Wall content' });
  depth(s, 0, yW);
  s.addShape(p.ShapeType.rect, { x: m, y: yW + hW * 0.16, w: 0.05, h: hW * 0.68, fill: { color: C.accent }, line: { type: 'none' } });
  s.addText('Heading for this slide', { placeholder: 'title' });
  s.addText([
    { text: 'The wall is the strip across the middle of the slide', options: { bullet: { indent: 14 }, breakLine: true } },
    { text: 'Text reads best here, at eye level', options: { bullet: { indent: 14 }, breakLine: true } },
    { text: 'The ceiling adds depth overhead, the floor stays dark', options: { bullet: { indent: 14 } } },
  ], { placeholder: 'body' });
  s.addNotes(notes);

  // 5. wall + floor
  s = p.addSlide({ masterName: 'Room - Wall and floor' });
  depth(s, 0, yW);
  edge(s, yF);
  s.addText(...Object.values(label('LOOK DOWN', m, yW + hW * 0.16, 4, { color: C.accent })));
  s.addText('Three steps, laid out on the floor', { placeholder: 'title' });
  tiles(s, yF, hF, ['Arrive', 'Explore', 'Reflect']);
  s.addNotes(notes + ' Floor content reads the right way up for someone facing the wall and looking down.');

  // 6. ceiling + wall
  s = p.addSlide({ masterName: 'Room - Ceiling and wall' });
  edge(s, yW);
  tiles(s, 0, hC, ['Idea', 'Build', 'Share']);
  s.addText(...Object.values(label('LOOK UP', m, yW + hW * 0.16, 4, { color: C.accent })));
  s.addText('Three ideas, laid out overhead', { placeholder: 'title' });
  s.addNotes(notes + ' Ceiling content reads the right way up for someone facing the wall and looking up.');

  // 7. all three surfaces: a timeline from overhead, through the wall, to the floor
  s = p.addSlide({ masterName: 'Room - All three surfaces' });
  edge(s, yW); edge(s, yF);
  s.addText(...Object.values(label('BEFORE', m, m, 4)));
  tiles(s, 0, hC, ['Where we started', 'What we learned'], 1, 'Look up for the background.');
  s.addText(...Object.values(label('NOW', m, yW + hW * 0.16, 4, { color: C.accent })));
  s.addText('Where we are today', { placeholder: 'title' });
  s.addText(...Object.values(label('NEXT', m, yF + 0.12, 4)));
  tiles(s, yF, hF, ['Next step', 'After that'], 3, 'Look down for what comes next.');
  s.addNotes(notes + ' This layout uses every surface: background overhead, the main point on the wall, next steps underfoot.');

  // 8. whole room
  s = p.addSlide({ masterName: 'Room - Whole room picture' });
  s.addShape(p.ShapeType.rect, { x: 0, y: 0, w: SW, h: yW + hW / 2, fill: { color: '151A20' }, line: { type: 'none' } });
  s.addShape(p.ShapeType.rect, { x: 0, y: yW + hW / 2, w: SW, h: SH - yW - hW / 2, fill: { color: '15130F' }, line: { type: 'none' } });
  grid(s, 0, hC, 0.5); grid(s, yF, hF, 0.5);
  s.addShape(p.ShapeType.line, { x: 0, y: yW + hW / 2, w: SW, h: 0, line: { color: C.gold, width: 1.5 } });
  s.addText(...Object.values(label('WHOLE ROOM', m, yW + hW * 0.14, 4)));
  s.addText('Replace this slide with a picture that fills it', { x: m, y: yW + hW * 0.24, w: SW - 2 * m, h: hW * 0.22, fontFace: FONT_B, fontSize: fs(22), color: C.text });
  s.addNotes(notes + ' A picture that fills the whole slide wraps around the audience. It does not get true perspective. For that, add a 360 picture to the engine instead of a slide.');

  return p.write({ outputType: 'blob' });
}

// A row of screens: one wide slide across all of them, each screen where it sits on the canvas.
async function makeRowTemplate(row) {
  const [SW, SH] = slideSize(row.W / row.T, 30);
  const p = new PptxGenJS();
  p.defineLayout({ name: 'ROW', width: SW, height: SH });
  p.layout = 'ROW';
  p.title = 'Screens slides template';
  p.author = 'Engine³';
  const bg = { color: C.bg };
  const box = (sc) => ({ x: sc.canvas[0] * SW, y: sc.canvas[1] * SH, w: sc.canvas[2] * SW, h: sc.canvas[3] * SH });
  const main = row.screens.find((x) => x.name === row.master) || row.screens[0];
  const M = box(main), m = Math.min(0.4, M.h * 0.08, M.w * 0.04);
  FS = Math.min(M.h / 4.2, M.w / 7.5);
  const sides = row.screens.filter((x) => x !== main);
  const notes = 'The slide covers every screen, laid out flat the way the canvas is. The main screen carries the main text. Use the other screens for pictures, numbers and supporting points. Text that crosses from one screen onto the next will bend round the corner, so keep text inside one screen.';
  const grid = (s, b, step = 0.5) => {
    for (let x = b.x + step; x < b.x + b.w; x += step) s.addShape(p.ShapeType.line, { x, y: b.y, w: 0, h: b.h, line: { color: C.grid, width: 0.75 } });
    for (let y = b.y + step; y < b.y + b.h; y += step) s.addShape(p.ShapeType.line, { x: b.x, y, w: b.w, h: 0, line: { color: C.grid, width: 0.75 } });
  };
  const rule = (s, x, y, w = 1.1) => s.addShape(p.ShapeType.rect, { x, y, w, h: 0.04, fill: { color: C.accent }, line: { type: 'none' } });
  p.defineSlideMaster({ title: 'Screens - Title', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: M.x + m, y: M.y + M.h * 0.3, w: M.w - 2 * m, h: M.h * 0.32, fontFace: FONT_B, fontSize: fs(40), color: C.text, align: 'left', valign: 'middle' }, text: 'Title' } },
    { placeholder: { options: { name: 'body', type: 'body', x: M.x + m, y: M.y + M.h * 0.64, w: M.w - 2 * m, h: M.h * 0.2, fontFace: FONT, fontSize: fs(18), color: C.dim, align: 'left', valign: 'top' }, text: 'Subtitle' } },
  ] });
  p.defineSlideMaster({ title: 'Screens - Main content', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: M.x + m + 0.2, y: M.y + M.h * 0.12, w: M.w - 2 * m - 0.2, h: M.h * 0.2, fontFace: FONT_B, fontSize: fs(28), color: C.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'body', type: 'body', x: M.x + m + 0.2, y: M.y + M.h * 0.36, w: M.w - 2 * m - 0.2, h: M.h * 0.52, fontFace: FONT, fontSize: fs(18), color: C.body, align: 'left', valign: 'top' }, text: 'Points' } },
  ] });
  p.defineSlideMaster({ title: 'Screens - Full picture', background: bg, objects: [
    { placeholder: { options: { name: 'pic', type: 'pic', x: 0, y: 0, w: SW, h: SH }, text: 'Picture across every screen' } },
  ] });
  p.defineSlideMaster({ title: 'Screens - Blank', background: bg, objects: [] });

  // guide (hidden)
  let s = p.addSlide({ masterName: 'Screens - Blank' });
  s.hidden = true;
  for (const sc of row.screens) {
    const b = box(sc);
    s.addShape(p.ShapeType.rect, { ...b, fill: { color: C.panel }, line: { color: C.line, width: 1 } });
    s.addText(sc.label.toUpperCase(), { x: b.x, y: b.y + b.h / 2 - 0.35, w: b.w, h: 0.5, fontFace: FONT_B, fontSize: fs(22), color: C.text, charSpacing: 6, align: 'center' });
    s.addText(sc === main ? 'Main screen. Put the text here.' : 'Supporting screen',  { x: b.x, y: b.y + b.h / 2 + 0.15, w: b.w, h: 0.4, fontFace: FONT, fontSize: fs(12), color: C.dim, align: 'center' });
  }
  s.addNotes(notes);

  // title
  s = p.addSlide({ masterName: 'Screens - Title' });
  for (const sc of sides) grid(s, box(sc));
  s.addText('ENGINE³', { x: M.x + m, y: M.y + M.h * 0.18, w: 4, h: 0.3, fontFace: FONT_B, fontSize: fs(10), color: C.dim, charSpacing: 3 });
  rule(s, M.x + m, M.y + M.h * 0.27);
  s.addText('Presentation title', { placeholder: 'title' });
  s.addText('Subtitle, speaker or date', { placeholder: 'body' });
  s.addNotes(notes);

  // main content with supporting points on the side screens
  s = p.addSlide({ masterName: 'Screens - Main content' });
  s.addShape(p.ShapeType.rect, { x: M.x + m, y: M.y + M.h * 0.14, w: 0.05, h: M.h * 0.72, fill: { color: C.accent }, line: { type: 'none' } });
  s.addText('Heading for this slide', { placeholder: 'title' });
  s.addText([
    ...(sides.length ? [
      { text: 'The main points go on the main screen', options: { bullet: { indent: 14 }, breakLine: true } },
      { text: 'The other screens back them up', options: { bullet: { indent: 14 }, breakLine: true } },
      { text: 'Keep text inside one screen', options: { bullet: { indent: 14 } } },
    ] : [
      { text: 'Your main points', options: { bullet: { indent: 14 }, breakLine: true } },
      { text: 'A few words each', options: { bullet: { indent: 14 }, breakLine: true } },
      { text: 'Large enough to read from the back', options: { bullet: { indent: 14 } } },
    ]),
  ], { placeholder: 'body' });
  sides.forEach((sc, i) => {
    const b = box(sc), pm = Math.min(0.4, b.h * 0.1, b.w * 0.06);
    const keep = FS; FS = Math.min(b.h / 4.2, b.w / 3.4);
    s.addShape(p.ShapeType.rect, { x: b.x + pm, y: b.y + pm, w: b.w - 2 * pm, h: b.h - 2 * pm, fill: { color: C.panel }, line: { color: C.line, width: 1 } });
    rule(s, b.x + pm + 0.3, b.y + pm + 0.3, 0.6);
    s.addText(String(i + 1).padStart(2, '0'), { x: b.x + pm + 0.3, y: b.y + pm + 0.45, w: b.w - 2 * pm - 0.6, h: b.h * 0.3, fontFace: FONT_B, fontSize: fs(40), color: C.text });
    s.addText('A supporting point or a picture', { x: b.x + pm + 0.3, y: b.y + pm + 0.45 + b.h * 0.3, w: b.w - 2 * pm - 0.6, h: b.h * 0.3, fontFace: FONT, fontSize: fs(16), color: C.dim, valign: 'top' });
    FS = keep;
  });
  s.addNotes(notes);

  // full picture
  s = p.addSlide({ masterName: 'Screens - Full picture' });
  s.addShape(p.ShapeType.rect, { x: 0, y: 0, w: SW, h: SH * 0.55, fill: { color: '151A20' }, line: { type: 'none' } });
  s.addShape(p.ShapeType.rect, { x: 0, y: SH * 0.55, w: SW, h: SH * 0.45, fill: { color: '15130F' }, line: { type: 'none' } });
  s.addShape(p.ShapeType.line, { x: 0, y: SH * 0.55, w: SW, h: 0, line: { color: C.gold, width: 1.5 } });
  s.addText('Replace this slide with a picture that fills it', { x: M.x + m, y: M.y + M.h * 0.2, w: M.w - 2 * m, h: M.h * 0.25, fontFace: FONT_B, fontSize: fs(22), color: C.text });
  s.addNotes(notes + ' A wide picture across every screen. Panoramas work well.');
  return p.write({ outputType: 'blob' });
}
