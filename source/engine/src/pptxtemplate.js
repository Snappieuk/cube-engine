// Loaded only when someone downloads the PowerPoint template.
// One tall slide covers the whole room, unfolded: ceiling at the top, wall in the middle, floor at the bottom.
// The slide's proportions come from the room size in Setup, so it lines up with the real surfaces.
// The look follows the engine: near-black, fine grid lines, small uppercase labels, one blue accent.
import PptxGenJS from 'pptxgenjs';

const COLOURS = { bg: '0E0E0E', panel: '1A1A1A', line: '2C2C2C', grid: '1C1C1C', text: 'E4E4E4', body: 'BDBDBD', dim: '7D7D7D', accent: '4D7FA8', gold: 'E0B84A' };
const FONT = 'Segoe UI', FONT_B = 'Segoe UI Semibold';
// type sizes are designed for a main screen about 2.8 in (half-cube wall) or 4.2 in (row) tall on the slide,
// and scale with the real one so text keeps its size relative to the screen
let FS = 1;
const fs = (size) => Math.max(5, Math.round(size * FS * 10) / 10);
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
  const { W: roomWidth, H: roomHeight, D: roomDepth } = room;
  const totalHeight = 2 * roomDepth + roomHeight;
  const [SW, SH] = slideSize(roomWidth / totalHeight, 10);                   // inches
  const hC = SW * roomDepth / roomWidth, yW = hC, hW = SW * roomHeight / roomWidth, yF = yW + hW, hF = hC;
  const margin = 0.35;                                           // keep things away from edges and corners
  FS = Math.min(hW / 2.8125, SW / 10);
  const deck = new PptxGenJS();
  deck.defineLayout({ name: 'ROOM', width: SW, height: SH });
  deck.layout = 'ROOM';
  deck.title = 'Room slides template';
  deck.author = 'Engine³';
  const bg = { color: COLOURS.bg };
  const label = (text, x, y, width, opts = {}) => ({ text, options: { x, y, w: width, h: 0.3, fontFace: FONT_B, fontSize: fs(10), color: COLOURS.dim, charSpacing: 3, ...opts } });

  // the wall's text always sits in the middle strip of the slide
  deck.defineSlideMaster({ title: 'Room - Title', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: margin, y: yW + hW * 0.3, w: SW - 2 * margin, h: hW * 0.34, fontFace: FONT_B, fontSize: fs(38), color: COLOURS.text, align: 'left', valign: 'middle' }, text: 'Title' } },
    { placeholder: { options: { name: 'body', type: 'body', x: margin, y: yW + hW * 0.66, w: SW - 2 * margin, h: hW * 0.2, fontFace: FONT, fontSize: fs(16), color: COLOURS.dim, align: 'left', valign: 'top' }, text: 'Subtitle' } },
  ] });
  deck.defineSlideMaster({ title: 'Room - Wall content', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: margin + 0.2, y: yW + hW * 0.14, w: SW - 2 * margin - 0.2, h: hW * 0.2, fontFace: FONT_B, fontSize: fs(26), color: COLOURS.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'body', type: 'body', x: margin + 0.2, y: yW + hW * 0.38, w: SW - 2 * margin - 0.2, h: hW * 0.5, fontFace: FONT, fontSize: fs(17), color: COLOURS.body, align: 'left', valign: 'top' }, text: 'Points' } },
  ] });
  deck.defineSlideMaster({ title: 'Room - Wall and floor', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: margin, y: yW + hW * 0.28, w: SW - 2 * margin, h: hW * 0.3, fontFace: FONT_B, fontSize: fs(30), color: COLOURS.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'pic', type: 'pic', x: margin, y: yF + margin, w: SW - 2 * margin, h: hF - 2 * margin }, text: 'Floor picture or diagram' } },
  ] });
  deck.defineSlideMaster({ title: 'Room - Ceiling and wall', background: bg, objects: [
    { placeholder: { options: { name: 'pic', type: 'pic', x: margin, y: margin, w: SW - 2 * margin, h: hC - 2 * margin }, text: 'Ceiling picture or diagram' } },
    { placeholder: { options: { name: 'title', type: 'title', x: margin, y: yW + hW * 0.28, w: SW - 2 * margin, h: hW * 0.3, fontFace: FONT_B, fontSize: fs(30), color: COLOURS.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
  ] });
  deck.defineSlideMaster({ title: 'Room - All three surfaces', background: bg, objects: [
    { placeholder: { options: { name: 'ceiling', type: 'pic', x: margin, y: margin, w: SW - 2 * margin, h: hC - 2 * margin }, text: 'Ceiling' } },
    { placeholder: { options: { name: 'title', type: 'title', x: margin, y: yW + hW * 0.28, w: SW - 2 * margin, h: hW * 0.3, fontFace: FONT_B, fontSize: fs(30), color: COLOURS.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'floor', type: 'pic', x: margin, y: yF + margin, w: SW - 2 * margin, h: hF - 2 * margin }, text: 'Floor' } },
  ] });
  deck.defineSlideMaster({ title: 'Room - Whole room picture', background: bg, objects: [
    { placeholder: { options: { name: 'pic', type: 'pic', x: 0, y: 0, w: SW, h: SH }, text: 'Picture across the whole room' } },
  ] });
  deck.defineSlideMaster({ title: 'Room - Blank', background: bg, objects: [] });

  const notes = 'The slide is the whole room unfolded. Top part = ceiling (its bottom edge meets the wall). Middle strip = wall. Bottom part = floor (its top edge meets the wall). Keep text on the wall at a readable size. Use the ceiling and floor for pictures, tone and simple diagrams. Keep important things a little away from the corners.';
  // fine grid like the engine's preview, faint enough to give the ceiling and floor some depth without distracting
  const grid = (onSlide, y, height, step = 0.5) => {
    for (let x = step; x < SW; x += step) onSlide.addShape(deck.ShapeType.line, { x, y, w: 0, h: height, line: { color: COLOURS.grid, width: 0.75 } });
    for (let yy = y + step; yy < y + height - 0.01; yy += step) onSlide.addShape(deck.ShapeType.line, { x: 0, y: yy, w: SW, h: 0, line: { color: COLOURS.grid, width: 0.75 } });
  };
  const rule = (onSlide, x, y, width = 1.1, color = COLOURS.accent) => onSlide.addShape(deck.ShapeType.rect, { x, y, w: width, h: 0.04, fill: { color }, line: { type: 'none' } });
  // concentric rings, like an opening in the ceiling (or a target on the floor)
  const rings = (onSlide, cx, cy, radii, accentAt = 1) => radii.forEach((radius, i) => onSlide.addShape(deck.ShapeType.ellipse, {
    x: cx - radius, y: cy - radius, w: 2 * radius, h: 2 * radius, fill: { type: 'none' }, line: { color: i === accentAt ? COLOURS.accent : COLOURS.line, width: i === accentAt ? 2 : 1 } }));
  // lines that get closer together towards the wall, which reads as depth overhead
  const depth = (onSlide, yTop, yEdge) => {
    for (let k = 1; k <= 9; k++) { const nearness = 1 - Math.pow(k / 10, 1.8); onSlide.addShape(deck.ShapeType.line, { x: 0, y: yTop + (yEdge - yTop) * (1 - nearness), w: SW, h: 0, line: { color: COLOURS.line, width: 0.75 } }); }
    onSlide.addShape(deck.ShapeType.line, { x: 0, y: yEdge - 0.02, w: SW, h: 0, line: { color: COLOURS.accent, width: 2 } });
  };
  // a row of numbered tiles, used on the ceiling and the floor
  const tiles = (onSlide, y, height, names, start = 1, sub = 'A short line about this.') => {
    const count = names.length, gap = 0.3, tw = (SW - 2 * margin - gap * (count - 1)) / count, ty = y + margin + 0.3, th = height - 2 * margin - 0.6;
    names.forEach((title, i) => {
      const x = margin + i * (tw + gap);
      onSlide.addShape(deck.ShapeType.rect, { x, y: ty, w: tw, h: th, fill: { color: COLOURS.panel }, line: { color: COLOURS.line, width: 1 } });
      rule(onSlide, x + 0.3, ty + 0.35, 0.6);
      onSlide.addText(String(start + i).padStart(2, '0'), { x: x + 0.3, y: ty + 0.5, w: tw - 0.6, h: 0.9, fontFace: FONT_B, fontSize: fs(40), color: COLOURS.text });
      onSlide.addText(title, { x: x + 0.3, y: ty + 1.4, w: tw - 0.6, h: 0.5, fontFace: FONT_B, fontSize: fs(18), color: COLOURS.body });
      onSlide.addText(sub, { x: x + 0.3, y: ty + 1.9, w: tw - 0.6, h: 0.8, fontFace: FONT, fontSize: fs(13), color: COLOURS.dim, valign: 'top' });
    });
  };
  const edge = (onSlide, y) => onSlide.addShape(deck.ShapeType.line, { x: 0, y, w: SW, h: 0, line: { color: COLOURS.line, width: 1 } });

  // 1. guide (hidden, so it never shows on the screens)
  let slide = deck.addSlide({ masterName: 'Room - Blank' });
  slide.hidden = true;
  [[0, hC, 'CEILING', 'Above the audience. Its bottom edge touches the wall.'], [yW, hW, 'WALL', 'The main screen. Text goes here.'], [yF, hF, 'FLOOR', 'Under the audience. Its top edge touches the wall.']]
    .forEach(([y, height, name, sub]) => {
      slide.addShape(deck.ShapeType.rect, { x: 0, y, w: SW, h: height, fill: { color: COLOURS.panel }, line: { color: COLOURS.line, width: 1 } });
      slide.addText(name, { x: margin, y: y + height / 2 - 0.4, w: SW - 2 * margin, h: 0.45, fontFace: FONT_B, fontSize: fs(22), color: COLOURS.text, charSpacing: 6, align: 'center' });
      slide.addText(sub, { x: margin, y: y + height / 2 + 0.08, w: SW - 2 * margin, h: 0.4, fontFace: FONT, fontSize: fs(12), color: COLOURS.dim, align: 'center' });
    });
  slide.addText('GUIDE · HIDDEN SLIDE, NOT SHOWN ON THE SCREENS', { x: margin, y: SH - 0.55, w: SW - 2 * margin, h: 0.3, fontFace: FONT_B, fontSize: fs(9), color: COLOURS.dim, charSpacing: 3, align: 'center' });
  slide.addNotes(notes);

  // 2. title
  slide = deck.addSlide({ masterName: 'Room - Title' });
  grid(slide, 0, hC); grid(slide, yF, hF);
  rings(slide, SW / 2, hC * 0.5, [hC * 0.42, hC * 0.3, hC * 0.18, 0.12], 1);
  rings(slide, SW / 2, yF + hF * 0.5, [hF * 0.36, hF * 0.22], 9);
  edge(slide, yW); edge(slide, yF);
  slide.addText(...Object.values(label('ENGINE³', margin, yW + hW * 0.16, 4)));
  rule(slide, margin, yW + hW * 0.27);
  slide.addText('Presentation title', { placeholder: 'title' });
  slide.addText('Subtitle, speaker or date', { placeholder: 'body' });
  slide.addNotes(notes);

  // 3. section divider
  slide = deck.addSlide({ masterName: 'Room - Blank' });
  grid(slide, 0, hC); grid(slide, yF, hF);
  edge(slide, yW); edge(slide, yF);
  depth(slide, 0, yW);
  slide.addText('01', { x: margin, y: hC * 0.12, w: SW - 2 * margin, h: hC * 0.5, fontFace: FONT_B, fontSize: fs(200), color: '1F1F1F', align: 'center', valign: 'middle' });
  slide.addText('01', { x: margin, y: yW + hW * 0.2, w: 2.2, h: hW * 0.6, fontFace: FONT_B, fontSize: fs(64), color: COLOURS.accent, valign: 'middle' });
  slide.addShape(deck.ShapeType.line, { x: margin + 2.2, y: yW + hW * 0.28, w: 0, h: hW * 0.44, line: { color: COLOURS.line, width: 1 } });
  slide.addText([{ text: 'SECTION', options: { fontFace: FONT_B, fontSize: fs(10), color: COLOURS.dim, charSpacing: 3, breakLine: true } },
    { text: 'Section title', options: { fontFace: FONT_B, fontSize: fs(28), color: COLOURS.text } }],
  { x: margin + 2.5, y: yW + hW * 0.25, w: SW - 2 * margin - 2.5, h: hW * 0.5, valign: 'middle' });
  slide.addNotes(notes);

  // 4. wall content
  slide = deck.addSlide({ masterName: 'Room - Wall content' });
  depth(slide, 0, yW);
  slide.addShape(deck.ShapeType.rect, { x: margin, y: yW + hW * 0.16, w: 0.05, h: hW * 0.68, fill: { color: COLOURS.accent }, line: { type: 'none' } });
  slide.addText('Heading for this slide', { placeholder: 'title' });
  slide.addText([
    { text: 'The wall is the strip across the middle of the slide', options: { bullet: { indent: 14 }, breakLine: true } },
    { text: 'Text reads best here, at eye level', options: { bullet: { indent: 14 }, breakLine: true } },
    { text: 'The ceiling adds depth overhead, the floor stays dark', options: { bullet: { indent: 14 } } },
  ], { placeholder: 'body' });
  slide.addNotes(notes);

  // 5. wall + floor
  slide = deck.addSlide({ masterName: 'Room - Wall and floor' });
  depth(slide, 0, yW);
  edge(slide, yF);
  slide.addText(...Object.values(label('LOOK DOWN', margin, yW + hW * 0.16, 4, { color: COLOURS.accent })));
  slide.addText('Three steps, laid out on the floor', { placeholder: 'title' });
  tiles(slide, yF, hF, ['Arrive', 'Explore', 'Reflect']);
  slide.addNotes(notes + ' Floor content reads the right way up for someone facing the wall and looking down.');

  // 6. ceiling + wall
  slide = deck.addSlide({ masterName: 'Room - Ceiling and wall' });
  edge(slide, yW);
  tiles(slide, 0, hC, ['Idea', 'Build', 'Share']);
  slide.addText(...Object.values(label('LOOK UP', margin, yW + hW * 0.16, 4, { color: COLOURS.accent })));
  slide.addText('Three ideas, laid out overhead', { placeholder: 'title' });
  slide.addNotes(notes + ' Ceiling content reads the right way up for someone facing the wall and looking up.');

  // 7. all three surfaces: a timeline from overhead, through the wall, to the floor
  slide = deck.addSlide({ masterName: 'Room - All three surfaces' });
  edge(slide, yW); edge(slide, yF);
  slide.addText(...Object.values(label('BEFORE', margin, margin, 4)));
  tiles(slide, 0, hC, ['Where we started', 'What we learned'], 1, 'Look up for the background.');
  slide.addText(...Object.values(label('NOW', margin, yW + hW * 0.16, 4, { color: COLOURS.accent })));
  slide.addText('Where we are today', { placeholder: 'title' });
  slide.addText(...Object.values(label('NEXT', margin, yF + 0.12, 4)));
  tiles(slide, yF, hF, ['Next step', 'After that'], 3, 'Look down for what comes next.');
  slide.addNotes(notes + ' This layout uses every surface: background overhead, the main point on the wall, next steps underfoot.');

  // 8. whole room
  slide = deck.addSlide({ masterName: 'Room - Whole room picture' });
  slide.addShape(deck.ShapeType.rect, { x: 0, y: 0, w: SW, h: yW + hW / 2, fill: { color: '151A20' }, line: { type: 'none' } });
  slide.addShape(deck.ShapeType.rect, { x: 0, y: yW + hW / 2, w: SW, h: SH - yW - hW / 2, fill: { color: '15130F' }, line: { type: 'none' } });
  grid(slide, 0, hC, 0.5); grid(slide, yF, hF, 0.5);
  slide.addShape(deck.ShapeType.line, { x: 0, y: yW + hW / 2, w: SW, h: 0, line: { color: COLOURS.gold, width: 1.5 } });
  slide.addText(...Object.values(label('WHOLE ROOM', margin, yW + hW * 0.14, 4)));
  slide.addText('Replace this slide with a picture that fills it', { x: margin, y: yW + hW * 0.24, w: SW - 2 * margin, h: hW * 0.22, fontFace: FONT_B, fontSize: fs(22), color: COLOURS.text });
  slide.addNotes(notes + ' A picture that fills the whole slide wraps around the audience. It does not get true perspective. For that, add a 360 picture to the engine instead of a slide.');

  return deck.write({ outputType: 'blob' });
}

// A row of screens: one wide slide across all of them, each screen where it sits on the canvas.
async function makeRowTemplate(row) {
  const [SW, SH] = slideSize(row.W / row.T, 30);
  const deck = new PptxGenJS();
  deck.defineLayout({ name: 'ROW', width: SW, height: SH });
  deck.layout = 'ROW';
  deck.title = 'Screens slides template';
  deck.author = 'Engine³';
  const bg = { color: COLOURS.bg };
  const box = (sc) => ({ x: sc.canvas[0] * SW, y: sc.canvas[1] * SH, w: sc.canvas[2] * SW, h: sc.canvas[3] * SH });
  const main = row.screens.find((x) => x.name === row.master) || row.screens[0];
  const mainBox = box(main), margin = Math.min(0.4, mainBox.h * 0.08, mainBox.w * 0.04);
  FS = Math.min(mainBox.h / 4.2, mainBox.w / 7.5);
  const sides = row.screens.filter((x) => x !== main);
  const notes = 'The slide covers every screen, laid out flat the way the canvas is. The main screen carries the main text. Use the other screens for pictures, numbers and supporting points. Text that crosses from one screen onto the next will bend round the corner, so keep text inside one screen.';
  const grid = (onSlide, b, step = 0.5) => {
    for (let x = b.x + step; x < b.x + b.w; x += step) onSlide.addShape(deck.ShapeType.line, { x, y: b.y, w: 0, h: b.h, line: { color: COLOURS.grid, width: 0.75 } });
    for (let y = b.y + step; y < b.y + b.h; y += step) onSlide.addShape(deck.ShapeType.line, { x: b.x, y, w: b.w, h: 0, line: { color: COLOURS.grid, width: 0.75 } });
  };
  const rule = (onSlide, x, y, width = 1.1) => onSlide.addShape(deck.ShapeType.rect, { x, y, w: width, h: 0.04, fill: { color: COLOURS.accent }, line: { type: 'none' } });
  deck.defineSlideMaster({ title: 'Screens - Title', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: mainBox.x + margin, y: mainBox.y + mainBox.h * 0.3, w: mainBox.w - 2 * margin, h: mainBox.h * 0.32, fontFace: FONT_B, fontSize: fs(40), color: COLOURS.text, align: 'left', valign: 'middle' }, text: 'Title' } },
    { placeholder: { options: { name: 'body', type: 'body', x: mainBox.x + margin, y: mainBox.y + mainBox.h * 0.64, w: mainBox.w - 2 * margin, h: mainBox.h * 0.2, fontFace: FONT, fontSize: fs(18), color: COLOURS.dim, align: 'left', valign: 'top' }, text: 'Subtitle' } },
  ] });
  deck.defineSlideMaster({ title: 'Screens - Main content', background: bg, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: mainBox.x + margin + 0.2, y: mainBox.y + mainBox.h * 0.12, w: mainBox.w - 2 * margin - 0.2, h: mainBox.h * 0.2, fontFace: FONT_B, fontSize: fs(28), color: COLOURS.text, align: 'left', valign: 'middle' }, text: 'Heading' } },
    { placeholder: { options: { name: 'body', type: 'body', x: mainBox.x + margin + 0.2, y: mainBox.y + mainBox.h * 0.36, w: mainBox.w - 2 * margin - 0.2, h: mainBox.h * 0.52, fontFace: FONT, fontSize: fs(18), color: COLOURS.body, align: 'left', valign: 'top' }, text: 'Points' } },
  ] });
  deck.defineSlideMaster({ title: 'Screens - Full picture', background: bg, objects: [
    { placeholder: { options: { name: 'pic', type: 'pic', x: 0, y: 0, w: SW, h: SH }, text: 'Picture across every screen' } },
  ] });
  deck.defineSlideMaster({ title: 'Screens - Blank', background: bg, objects: [] });

  // guide (hidden)
  let slide = deck.addSlide({ masterName: 'Screens - Blank' });
  slide.hidden = true;
  for (const sc of row.screens) {
    const b = box(sc);
    slide.addShape(deck.ShapeType.rect, { ...b, fill: { color: COLOURS.panel }, line: { color: COLOURS.line, width: 1 } });
    slide.addText(sc.label.toUpperCase(), { x: b.x, y: b.y + b.h / 2 - 0.35, w: b.w, h: 0.5, fontFace: FONT_B, fontSize: fs(22), color: COLOURS.text, charSpacing: 6, align: 'center' });
    slide.addText(sc === main ? 'Main screen. Put the text here.' : 'Supporting screen',  { x: b.x, y: b.y + b.h / 2 + 0.15, w: b.w, h: 0.4, fontFace: FONT, fontSize: fs(12), color: COLOURS.dim, align: 'center' });
  }
  slide.addNotes(notes);

  // title
  slide = deck.addSlide({ masterName: 'Screens - Title' });
  for (const sc of sides) grid(slide, box(sc));
  slide.addText('ENGINE³', { x: mainBox.x + margin, y: mainBox.y + mainBox.h * 0.18, w: 4, h: 0.3, fontFace: FONT_B, fontSize: fs(10), color: COLOURS.dim, charSpacing: 3 });
  rule(slide, mainBox.x + margin, mainBox.y + mainBox.h * 0.27);
  slide.addText('Presentation title', { placeholder: 'title' });
  slide.addText('Subtitle, speaker or date', { placeholder: 'body' });
  slide.addNotes(notes);

  // main content with supporting points on the side screens
  slide = deck.addSlide({ masterName: 'Screens - Main content' });
  slide.addShape(deck.ShapeType.rect, { x: mainBox.x + margin, y: mainBox.y + mainBox.h * 0.14, w: 0.05, h: mainBox.h * 0.72, fill: { color: COLOURS.accent }, line: { type: 'none' } });
  slide.addText('Heading for this slide', { placeholder: 'title' });
  slide.addText([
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
    slide.addShape(deck.ShapeType.rect, { x: b.x + pm, y: b.y + pm, w: b.w - 2 * pm, h: b.h - 2 * pm, fill: { color: COLOURS.panel }, line: { color: COLOURS.line, width: 1 } });
    rule(slide, b.x + pm + 0.3, b.y + pm + 0.3, 0.6);
    slide.addText(String(i + 1).padStart(2, '0'), { x: b.x + pm + 0.3, y: b.y + pm + 0.45, w: b.w - 2 * pm - 0.6, h: b.h * 0.3, fontFace: FONT_B, fontSize: fs(40), color: COLOURS.text });
    slide.addText('A supporting point or a picture', { x: b.x + pm + 0.3, y: b.y + pm + 0.45 + b.h * 0.3, w: b.w - 2 * pm - 0.6, h: b.h * 0.3, fontFace: FONT, fontSize: fs(16), color: COLOURS.dim, valign: 'top' });
    FS = keep;
  });
  slide.addNotes(notes);

  // full picture
  slide = deck.addSlide({ masterName: 'Screens - Full picture' });
  slide.addShape(deck.ShapeType.rect, { x: 0, y: 0, w: SW, h: SH * 0.55, fill: { color: '151A20' }, line: { type: 'none' } });
  slide.addShape(deck.ShapeType.rect, { x: 0, y: SH * 0.55, w: SW, h: SH * 0.45, fill: { color: '15130F' }, line: { type: 'none' } });
  slide.addShape(deck.ShapeType.line, { x: 0, y: SH * 0.55, w: SW, h: 0, line: { color: COLOURS.gold, width: 1.5 } });
  slide.addText('Replace this slide with a picture that fills it', { x: mainBox.x + margin, y: mainBox.y + mainBox.h * 0.2, w: mainBox.w - 2 * margin, h: mainBox.h * 0.25, fontFace: FONT_B, fontSize: fs(22), color: COLOURS.text });
  slide.addNotes(notes + ' A wide picture across every screen. Panoramas work well.');
  return deck.write({ outputType: 'blob' });
}
