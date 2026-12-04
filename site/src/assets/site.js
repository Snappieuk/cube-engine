// engine3.snappie.uk: the wireframe drawings, the scroll effects, the screenshot tour, the menu button and the
// live download details. No libraries and nothing from other sites except GitHub's public release information.
(() => {
  'use strict';
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(document.documentElement);
  const C = (n) => css.getPropertyValue('--' + n).trim() || '#999';
  const HI = C('hi');
  const TAU = Math.PI * 2;
  const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  document.documentElement.classList.add('js');
  // On large screens with motion on, the home page is a run of scenes: each section holds still while you read it,
  // and the scroll plays a different transition into the next one (the scene engine at the end of this file).
  const SCENES = !STILL && innerWidth >= 1000 && innerHeight >= 640 && !!document.querySelector('[data-stop]');
  if (SCENES) document.documentElement.classList.add('scenes');
  let sceneWalk = 0; // the scene engine's walk into the cube, used by the hero drawing

  // how far a section has scrolled through the window: 0 as its top reaches the bottom of the window, 1 as its bottom leaves the top
  const through = (el) => { const r = el.getBoundingClientRect(); return clamp((innerHeight - r.top) / (innerHeight + r.height), 0, 1); };

  // how far the pinned hero has been scrolled through, 0 to 1. The hero only pins on large screens with motion on.
  const heroWalk = () => {
    if (SCENES) return sceneWalk;
    const box = document.querySelector('.hero-scroll');
    if (!box || STILL) return 0;
    const span = box.offsetHeight - innerHeight;
    return span > 20 ? clamp(-box.getBoundingClientRect().top / (span * 0.85), 0, 1) : 0;
  };

  // ---- a canvas that sizes itself, only animates while on screen, and holds still for reduced motion ----
  function live(cv, frame) {
    const ctx = cv.getContext('2d');
    const st = { w: 0, h: 0, px: 0, py: 0, over: false, hot: 0, el: cv };
    let dpr = 1, raf = 0, vis = false, last = 0, t = 0;
    const size = () => {
      // the layout size, not the size on screen, so a canvas inside the warped wall panel stays sharp
      const r = { width: cv.clientWidth, height: cv.clientHeight };
      dpr = Math.min(2, devicePixelRatio || 1); st.w = r.width; st.h = r.height;
      cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
    };
    const draw = () => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, st.w, st.h); frame(ctx, st, t); };
    const loop = (now) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      st.hot += ((st.over ? 1 : 0) - st.hot) * Math.min(1, dt * 6);
      t += dt; draw();
      raf = vis && !STILL ? requestAnimationFrame(loop) : 0;
    };
    const host = cv.closest('[data-hover]') || cv.parentElement;
    host.addEventListener('pointermove', () => { st.over = true; }); // the drawings never follow the cursor
    host.addEventListener('pointerleave', () => { st.over = false; st.px = st.py = 0; });
    new ResizeObserver(() => { size(); draw(); }).observe(cv);
    new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis && !raf && !STILL) { last = 0; raf = requestAnimationFrame(loop); } }, { rootMargin: '60px' }).observe(cv);
    if (STILL) { t = 2.4; addEventListener('scroll', () => requestAnimationFrame(draw), { passive: true }); }
  }

  // ---- the section on the cube's back wall ----
  // Each frame the back wall's corners are worked out on screen, and the panel is warped to fit them. Towards the end
  // of the walk the corners move out to the corners of the window, so the section ends up flat and filling it.
  const wallPanel = document.querySelector('[data-wall-panel]');
  function placeWallPanel(st, P, walk) {
    if (!wallPanel || getComputedStyle(wallPanel).position !== 'absolute') return;
    const wall = [[-W / 2, H, 0], [W / 2, H, 0], [W / 2, 0, 0], [-W / 2, 0, 0]].map(P);
    if (wall.some((q) => q[2] < 0.05)) { wallPanel.style.visibility = 'hidden'; return; }
    const flat = ease(clamp((walk - 0.5) / 0.5, 0, 1));
    const screen = [[0, 0], [st.w, 0], [st.w, st.h], [0, st.h]];
    const corners = wall.map((q, i) => [q[0] + (screen[i][0] - q[0]) * flat, q[1] + (screen[i][1] - q[1]) * flat]);
    wallPanel.style.visibility = '';
    wallPanel.style.transform = quadMatrix(wallPanel.offsetWidth, wallPanel.offsetHeight, corners);
    wallPanel.classList.toggle('live', flat > 0.98);
  }
  /** The CSS matrix3d that maps a w by h box onto four screen corners (top left, top right, bottom right, bottom left). */
  function quadMatrix(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (dx3 * dy2 - dx2 * dy3) / det, k = (dx1 * dy3 - dx3 * dy1) / det;
    const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
    const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
    return `matrix3d(${m.map((v) => +v.toFixed(8)).join(',')})`;
  }

  // ---- a tiny wireframe 3D projector ----
  function cam(st, yaw, pitch, dist, target, zoom, cy0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const f = Math.min(st.w, st.h * 1.6) * (zoom || 0.9);
    const [tx, ty, tz] = target;
    return (p) => {
      const x = p[0] - tx, y = p[1] - ty, z = p[2] - tz;
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const d = dist - z2;
      return [st.w / 2 + x1 * f / d, st.h * (cy0 || 0.5) - y2 * f / d, d];
    };
  }
  function seg(ctx, P, a, b) { const A = P(a), B = P(b); if (A[2] < 0.05 || B[2] < 0.05) return; ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
  function path(ctx, P, pts, close) {
    let first = true;
    for (const p of pts) { const q = P(p); if (q[2] < 0.05) { first = true; continue; } if (first) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); first = false; }
    if (close && pts.length) { const q = P(pts[0]); ctx.lineTo(q[0], q[1]); }
  }
  const stroke = (ctx, col, w, a) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.globalAlpha = a == null ? 1 : a; ctx.stroke(); ctx.globalAlpha = 1; };
  const label = (ctx, txt, q, dx = 6, dy = -6) => { ctx.fillStyle = '#7a7a7a'; ctx.font = '600 10px ' + C('mono'); ctx.fillText(txt, q[0] + dx, q[1] + dy); };

  // ---- the cube: walls on the left, back and right, a floor and a ceiling, open at the front ----
  // The back wall is W wide and H high at z=0. The side walls, floor and ceiling are D deep. fold 0 lays them flat
  // round the back wall like the app's flat view, and 1 folds them into the room.
  const W = 2, H = 1.2, D = 1.1;
  const SW = D + W + D;   // the wall strip: left, back, right
  const SV = D + H + D;   // ceiling, back, floor
  const FACE = {
    back: (x, y) => [x, y, 0],
    left: (d, y, a) => [-W / 2 - d * Math.cos(a), y, d * Math.sin(a)],
    right: (d, y, a) => [W / 2 + d * Math.cos(a), y, d * Math.sin(a)],
    ceiling: (x, d, a) => [x, H + d * Math.cos(a), d * Math.sin(a)],
    floor: (x, d, a) => [x, -d * Math.cos(a), d * Math.sin(a)],
  };
  // a point on the wall strip: s runs from the open edge of the left wall round to the open edge of the right wall
  function onWalls(s, y, fold) {
    const a = fold * Math.PI / 2; s = clamp(s, 0, SW);
    if (s < D) return FACE.left(D - s, y, a);
    if (s < D + W) return FACE.back(-W / 2 + (s - D), y);
    return FACE.right(s - D - W, y, a);
  }
  // a point down the middle: t runs from the open edge of the ceiling, down the back wall, to the open edge of the floor
  function onMiddle(x, t, fold) {
    const a = fold * Math.PI / 2; t = clamp(t, 0, SV);
    if (t < D) return FACE.ceiling(x, D - t, a);
    if (t < D + H) return FACE.back(x, H - (t - D));
    return FACE.floor(x, t - D - H, a);
  }
  const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  function drawCube(ctx, P, fold, t, opt) {
    const o = opt || {};
    // the grid on every surface
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) path(ctx, P, range(24, (k) => onWalls(SW * i / 14, H * k, fold)));
    for (let j = 0; j <= 6; j++) path(ctx, P, range(30, (k) => onWalls(SW * k, H * j / 6, fold)));
    for (let i = 0; i <= 8; i++) { path(ctx, P, range(12, (k) => onMiddle(-W / 2 + W * i / 8, D * k, fold))); path(ctx, P, range(12, (k) => onMiddle(-W / 2 + W * i / 8, D + H + D * k, fold))); }
    for (let j = 1; j <= 4; j++) for (const t0 of [D * j / 5, D + H + D * j / 5]) path(ctx, P, range(8, (k) => onMiddle(-W / 2 + W * k, t0, fold)));
    stroke(ctx, '#ebebeb', 1, 0.08);
    // the edges of each surface
    ctx.beginPath();
    const a = fold * Math.PI / 2;
    path(ctx, P, [FACE.back(-W / 2, 0), FACE.back(W / 2, 0), FACE.back(W / 2, H), FACE.back(-W / 2, H)], true);
    for (const side of ['left', 'right']) path(ctx, P, [FACE[side](0, 0, a), FACE[side](D, 0, a), FACE[side](D, H, a), FACE[side](0, H, a)]);
    for (const f of ['ceiling', 'floor']) path(ctx, P, [FACE[f](-W / 2, 0, a), FACE[f](-W / 2, D, a), FACE[f](W / 2, D, a), FACE[f](W / 2, 0, a)]);
    stroke(ctx, '#ebebeb', 1.4, 0.55);
    // content: waves that run round the walls, and waves that run from the ceiling down the back wall onto the floor
    const n = o.lines || 6;
    for (let k = 0; k < n; k++) {
      const y = ((k / n) * H + t * 0.07) % H;
      ctx.beginPath(); path(ctx, P, range(64, (u) => onWalls(SW * u, clamp(y + 0.05 * Math.sin(u * 9 + t * 1.3 + k * 1.7), 0, H), fold)));
      stroke(ctx, k % 3 === 0 ? HI : '#ebebeb', 1.2, k % 3 === 0 ? 0.85 : 0.3);
    }
    for (let k = 0; k < 3; k++) {
      const x = -W / 2 + W * (0.2 + 0.3 * k);
      ctx.beginPath(); path(ctx, P, range(48, (u) => onMiddle(clamp(x + 0.06 * Math.sin(u * 10 + t * 1.6 + k), -W / 2, W / 2), SV * u, fold)));
      stroke(ctx, '#ebebeb', 1, 0.22);
    }
    // a box on the canvas sliding round the walls, over the corners
    if (o.box) {
      const s0 = (t * 0.28) % (SW - 0.5), bw = 0.5, y0 = H * 0.32, bh = H * 0.38;
      const box = [...range(10, (k) => onWalls(s0 + bw * k, y0, fold)), ...range(10, (k) => onWalls(s0 + bw * (1 - k), y0 + bh, fold))];
      ctx.beginPath(); path(ctx, P, box, true);
      ctx.fillStyle = HI; ctx.globalAlpha = 0.1; ctx.fill(); ctx.globalAlpha = 1;
      stroke(ctx, HI, 1.6, 0.95);
    }
  }


  const scenes = {
    // a field of white and gold lines running back into the distance, rolling slowly. The scroll tips it and moves it on.
    waves(ctx, st, t) {
      const sc = through(st.el.parentElement);
      const P = cam(st, 0.18 * Math.sin(t * 0.07), 0.3 + sc * 0.25, 4.2, [0, 0, 1.2], 0.95, 0.5);
      const rows = 16;
      for (let r = 0; r < rows; r++) {
        const z = 3.4 - r * 0.42, gold = r % 4 === 1, fade = 1 - r / rows;
        ctx.beginPath();
        path(ctx, P, range(80, (u) => {
          const x = -6 + 12 * u;
          return [x, 0.22 * Math.sin(x * 1.1 + t * 0.55 + r * 0.55 + sc * 5) + 0.1 * Math.sin(x * 2.7 - t * 0.4 + r), z];
        }));
        stroke(ctx, gold ? HI : '#ebebeb', gold ? 1.3 : 1, (gold ? 0.75 : 0.22) * fade);
      }
    },
    hero(ctx, st, t) {
      // Scrolling through the pinned hero walks the camera into the cube. The next section is shown on the back
      // wall, and grows with it until it fills the window. walk is 0 outside and 1 inside.
      const narrow = st.w < 760;
      const walk = ease(heroWalk());
      const yaw = (0.4 - walk * 0.3) * Math.sin(t * 0.16), pitch = 0.16 * (1 - walk);
      const target = [narrow ? 0 : -0.8 * (1 - walk), H / 2, (D / 2) * (1 - walk)];
      const P = cam(st, yaw, pitch, 3.6 - walk * 2.75, target, (narrow ? 0.5 : 0.66) - walk * (narrow ? 0.22 : 0.38), narrow ? 0.7 - walk * 0.2 : 0.5);
      drawCube(ctx, P, 1, t, { lines: 7, box: true });
      placeWallPanel(st, P, walk);
      const ro = document.querySelector('.hero .readout');
      if (ro && ((t * 10) | 0) % 3 === 0) ro.textContent = `YAW ${(yaw * 57.3).toFixed(1).padStart(6)}°\nPITCH ${(pitch * 57.3).toFixed(1).padStart(5)}°\nSURFACES 5`;
    },
    fold(ctx, st, t) {
      // the scroll folds the canvas into the room: flat as the section arrives, folded by the middle of the window
      const box = st.el.closest('.split') || st.el;
      const fold = ease(clamp((through(box) - 0.2) / 0.4, 0, 1));
      const P = cam(st, 0.5 + st.px * 0.4 + fold * 0.15, 0.2 + st.py * 0.2 + fold * 0.1, 6.2 - fold * 1.2, [0, H / 2, D / 2 * fold], 0.48 + 0.14 * fold);
      drawCube(ctx, P, fold, t, { lines: 5, box: true });
      const a = fold * Math.PI / 2;
      if (st.w < 520) return;
      label(ctx, 'CEILING', P(FACE.ceiling(W / 2, D * 0.9, a)));
      label(ctx, 'BACK', P(FACE.back(W / 2 - 0.02, H - 0.02)), -40, 14);
      label(ctx, 'LEFT', P(FACE.left(D * 0.9, H, a)), -10);
      label(ctx, 'RIGHT', P(FACE.right(D * 0.95, H, a)), -24);
      label(ctx, 'FLOOR', P(FACE.floor(W / 2, D * 0.9, a)), 6, 14);
      const ro = st.el.parentElement.querySelector('.label.r');
      if (ro) ro.textContent = `FOLD ${(fold * 90).toFixed(0).padStart(2, '0')}°`;
    },
    cube(ctx, st, t) {
      const P = cam(st, 0.6 * Math.sin(t * 0.25) + st.px * 0.6, 0.25, 5, [0, H / 2, D / 2], 0.6 + st.hot * 0.06);
      drawCube(ctx, P, 1, t, { lines: 4 });
    },
    curved(ctx, st, t) {
      const P = cam(st, 0.5 * Math.sin(t * 0.22) + st.px * 0.6, 0.3, 4.4, [0, 0.55, 0.5], 0.74 + st.hot * 0.06);
      const R = 1.5, span = 2.4, h = 1.1, n = 28;
      const at = (i, y) => { const a = -span / 2 + span * i / n; return [Math.sin(a) * R, y, 1.1 - Math.cos(a) * R]; };
      ctx.beginPath();
      for (let i = 0; i <= n; i++) seg(ctx, P, at(i, 0), at(i, h));
      for (let i = 0; i <= n; i += 2) { seg(ctx, P, at(i, 0), [0, 0, 1.1]); seg(ctx, P, at(i, h), [0, h, 1.1]); }
      stroke(ctx, '#ebebeb', 1, 0.12);
      ctx.beginPath();
      for (const y of [0, h]) path(ctx, P, Array.from({ length: n + 1 }, (_, i) => at(i, y)));
      seg(ctx, P, at(0, 0), at(0, h)); seg(ctx, P, at(n, 0), at(n, h));
      stroke(ctx, '#ebebeb', 1.4, 0.55);
      ctx.beginPath(); seg(ctx, P, at(n / 2, -0.05), at(n / 2, h + 0.05)); stroke(ctx, HI, 1.6, 0.9);
      for (let k = 0; k < 4; k++) {
        const y = ((k / 4) * h + t * 0.12) % h;
        ctx.beginPath(); path(ctx, P, Array.from({ length: n + 1 }, (_, i) => at(i, clamp(y + 0.05 * Math.sin(i * 0.5 + t * 1.4 + k), 0, h))));
        stroke(ctx, '#ebebeb', 1.1, 0.35);
      }
      label(ctx, 'WALL L', P(at(n * 0.25, h + 0.12)), -20, 0); label(ctx, 'WALL R', P(at(n * 0.75, h + 0.12)), -20, 0);
    },
    desk(ctx, st, t) {
      const P = cam(st, 0.45 * Math.sin(t * 0.24) + st.px * 0.6, 0.18, 4.2, [0, 0.4, 0], 0.8 + st.hot * 0.06);
      const scr = (cx, cz, ang, w, hh) => {
        const c = Math.cos(ang), s = Math.sin(ang);
        const pt = (u, v) => [cx + (u - 0.5) * w * c, 0.15 + v * hh, cz + (u - 0.5) * w * s];
        ctx.beginPath(); path(ctx, P, [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)], true); stroke(ctx, '#ebebeb', 1.4, 0.6);
        ctx.beginPath(); for (let k = 0; k < 3; k++) { const v = ((k / 3) + t * 0.15) % 1; path(ctx, P, range(20, (u) => pt(u, clamp(v + 0.04 * Math.sin(u * 14 + t * 2 + k), 0, 1)))); }
        stroke(ctx, '#ebebeb', 1, 0.3);
        ctx.beginPath(); seg(ctx, P, pt(0.5, 0), [cx, 0, cz]); stroke(ctx, '#ebebeb', 1, 0.3);
      };
      scr(0, 0, 0, 1.6, 0.45); scr(-1.15, 0.28, -0.5, 0.78, 0.44); scr(1.15, 0.28, 0.5, 0.78, 0.44);
      ctx.beginPath(); path(ctx, P, [[-1.7, 0, -0.3], [1.7, 0, -0.3], [1.7, 0, 0.8], [-1.7, 0, 0.8]], true); stroke(ctx, '#ebebeb', 1, 0.15);
      ctx.beginPath(); path(ctx, P, [[-0.8, 0.148, 0.001], [-0.8 + 1.6 * ((t * 0.2) % 1), 0.148, 0.001]]); stroke(ctx, HI, 2, 0.9);
    },
    nodes(ctx, st, t) {
      const w = st.w, h = st.h, s = Math.min(1, w / 620);
      const box = (x, y, title, col) => ({ x: x * w, y: y * h, w: 128 * s, h: 58 * s, title, col });
      const B = [box(0.06, 0.18, 'NOISE', C('t-visual')), box(0.06, 0.6, 'TIME', '#4a7fc1'), box(0.34, 0.38, 'WARP', C('t-pano')), box(0.6, 0.38, 'COLOUR', C('t-model'))];
      const out = { x: w * 0.78, y: h * 0.16, w: w * 0.19, h: h * 0.68 };
      const port = (b, side) => side ? [b.x + b.w, b.y + b.h / 2] : [b.x, b.y + b.h / 2];
      const ends = (a, b) => [port(B[a], 1), b === 4 ? [out.x, out.y + out.h / 2] : port(B[b], 0)];
      const bez = (p, q, k) => { const m = (q[0] - p[0]) * 0.5, u = 1 - k; return [u * u * u * p[0] + 3 * u * u * k * (p[0] + m) + 3 * u * k * k * (q[0] - m) + k * k * k * q[0], u * u * u * p[1] + 3 * u * u * k * p[1] + 3 * u * k * k * q[1] + k * k * k * q[1]]; };
      for (const [a, b] of [[0, 2], [1, 2], [2, 3], [3, 4]]) {
        const [p, q] = ends(a, b);
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.bezierCurveTo(p[0] + (q[0] - p[0]) * 0.5, p[1], q[0] - (q[0] - p[0]) * 0.5, q[1], q[0], q[1]); stroke(ctx, '#ebebeb', 1.2, 0.35);
        for (let k = 0; k < 3; k++) { const c = bez(p, q, ((t * 0.5 + k / 3 + a * 0.13) % 1)); ctx.fillStyle = HI; ctx.fillRect(c[0] - 2, c[1] - 2, 4, 4); }
      }
      for (const b of B) {
        ctx.fillStyle = '#131313'; ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.fillStyle = b.col; ctx.fillRect(b.x, b.y, b.w, 3);
        ctx.strokeStyle = '#333'; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
        ctx.fillStyle = '#d2d2d2'; ctx.font = '600 ' + Math.round(10 * Math.max(0.8, s)) + 'px ' + C('mono'); ctx.fillText(b.title, b.x + 10, b.y + 22 * s);
        ctx.beginPath(); for (let i = 0; i <= 20; i++) { const x = b.x + 10 + (b.w - 20) * i / 20, y = b.y + b.h - 14 * s + 5 * s * Math.sin(i * 0.8 + t * 2 + b.x); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } stroke(ctx, b.col, 1, 0.8);
      }
      ctx.save(); ctx.beginPath(); ctx.rect(out.x, out.y, out.w, out.h); ctx.clip();
      ctx.fillStyle = '#0c0c0c'; ctx.fillRect(out.x, out.y, out.w, out.h);
      for (let k = 0; k < 14; k++) {
        ctx.beginPath();
        for (let i = 0; i <= 30; i++) { const x = out.x + out.w * i / 30, y = out.y + out.h * (k / 13) + 10 * Math.sin(i * 0.4 + t * 1.6 + k * 0.6) + 6 * Math.sin(i * 0.17 - t + k); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        stroke(ctx, k % 4 === 0 ? HI : C('t-model'), 1.2, k % 4 === 0 ? 0.8 : 0.3);
      }
      ctx.restore(); ctx.strokeStyle = '#555'; ctx.strokeRect(out.x + 0.5, out.y + 0.5, out.w - 1, out.h - 1);
      label(ctx, 'OUT', [out.x, out.y], 0, -8);
    },
    strip(ctx, st, t) {
      const P = cam(st, 0, 1.05, 6, [0, 0, 0], 2.2);
      ctx.beginPath();
      for (let k = 0; k < 9; k++) { const z = -2 + k * 0.5 - ((t * 0.25) % 0.5); path(ctx, P, range(40, (u) => { const x = -6 + u * 12; return [x, 0.12 * Math.sin(x * 1.3 + t * 0.8 + z * 2), z]; })); }
      for (let i = 0; i <= 40; i++) { const x = -6 + i * 0.3; seg(ctx, P, [x, 0, -2], [x, 0, 2.5]); }
      stroke(ctx, '#ebebeb', 1, 0.14);
      ctx.beginPath(); path(ctx, P, range(40, (u) => { const x = -6 + u * 12; return [x, 0.12 * Math.sin(x * 1.3 + t * 0.8 + 1), 0]; })); stroke(ctx, HI, 1.4, 0.8);
    },
    remote(ctx, st, t) {
      const w = st.w, h = st.h;
      const tab = { x: w * 0.1, y: h * 0.3, w: w * 0.2, h: h * 0.4 };
      const P = cam(st, -0.5 + st.px * 0.3, 0.25, 5, [0, H / 2, D / 2], 0.42);
      ctx.save(); ctx.translate(w * 0.2, 0); drawCube(ctx, P, 1, t, { lines: 3 }); ctx.restore();
      ctx.strokeStyle = '#ebebeb'; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4; ctx.strokeRect(tab.x, tab.y, tab.w, tab.h); ctx.globalAlpha = 1;
      for (let i = 0; i < 4; i++) { ctx.fillStyle = i === ((t * 0.8) | 0) % 4 ? HI : '#2a2a2a'; ctx.fillRect(tab.x + 10, tab.y + 14 + i * (tab.h - 28) / 4, tab.w - 20, (tab.h - 28) / 4 - 6); }
      const a = [tab.x + tab.w + 6, tab.y + tab.h / 2], b = [w * 0.6, h * 0.5];
      ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); stroke(ctx, '#ebebeb', 1, 0.3); ctx.setLineDash([]);
      for (let k = 0; k < 3; k++) { const f = (t * 0.6 + k / 3) % 1; ctx.fillStyle = HI; ctx.fillRect(a[0] + (b[0] - a[0]) * f - 2, a[1] + (b[1] - a[1]) * f - 2, 4, 4); }
    },
  };

  // ---- the small drawings for each kind of content ----
  const icons = {
    pano(ctx, st, t, col) {
      const P = cam(st, t * 0.6, 0.35, 3.2, [0, 0, 0], 0.55);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI; path(ctx, P, range(24, (k) => { const b = k * TAU; return [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)]; })); }
      for (const y of [-0.5, 0, 0.5]) { const r = Math.sqrt(1 - y * y); path(ctx, P, range(24, (k) => [Math.cos(k * TAU) * r, y, Math.sin(k * TAU) * r])); }
      stroke(ctx, col, 1, 0.8);
    },
    flat(ctx, st, t, col) {
      const { w, h } = st, bw = Math.min(w * 0.6, h * 1.5), bh = bw / 1.78, x = (w - bw) / 2, y = (h - bh) / 2 - 4;
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.strokeRect(x, y, bw, bh);
      ctx.beginPath(); ctx.moveTo(w / 2 - 6, h / 2 - 12); ctx.lineTo(w / 2 + 9, h / 2 - 4); ctx.lineTo(w / 2 - 6, h / 2 + 4); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      ctx.fillStyle = '#333'; ctx.fillRect(x, y + bh + 6, bw, 2); ctx.fillStyle = col; ctx.fillRect(x, y + bh + 6, bw * ((t * 0.2) % 1), 2);
    },
    slides(ctx, st, t, col) {
      const { w, h } = st, bw = Math.min(w * 0.5, h * 1.2), bh = bw * 0.62, x = (w - bw) / 2, y = (h - bh) / 2;
      const c = (t * 0.5) % 1, k = c > 0.7 ? ease((c - 0.7) / 0.3) : 0, ox = x - k * w * 0.6;
      ctx.strokeStyle = col; ctx.globalAlpha = 0.4; ctx.strokeRect(x + 8, y - 6, bw, bh); ctx.globalAlpha = 1;
      ctx.fillStyle = '#090909'; ctx.fillRect(ox, y, bw, bh); ctx.strokeRect(ox, y, bw, bh);
      ctx.fillStyle = col; ctx.fillRect(ox + 8, y + 8, bw * 0.5, 3); ctx.globalAlpha = 0.5; ctx.fillRect(ox + 8, y + 18, bw * 0.7, 2); ctx.fillRect(ox + 8, y + 25, bw * 0.6, 2); ctx.globalAlpha = 1;
    },
    web(ctx, st, t, col) {
      const { w, h } = st, bw = Math.min(w * 0.6, h * 1.6), bh = h - 14, x = (w - bw) / 2, y = 7;
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.strokeRect(x, y, bw, bh); ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x + bw, y + 12); ctx.stroke();
      for (let i = 0; i < 3; i++) { ctx.fillStyle = col; ctx.fillRect(x + 5 + i * 6, y + 5, 3, 3); }
      ctx.save(); ctx.beginPath(); ctx.rect(x + 1, y + 13, bw - 2, bh - 14); ctx.clip();
      for (let i = 0; i < 12; i++) { const yy = y + 18 + i * 9 - ((t * 14) % 9); ctx.globalAlpha = i % 4 === 0 ? 0.9 : 0.4; ctx.fillStyle = col; ctx.fillRect(x + 8, yy, (bw - 16) * (i % 4 === 0 ? 0.5 : 0.6 + 0.3 * Math.sin(i * 3.1)), 2); }
      ctx.restore(); ctx.globalAlpha = 1;
    },
    cube(ctx, st, t, col) {
      const P = cam(st, 0.6 * Math.sin(t * 0.8) + 0.4, 0.3, 5, [0, H / 2, D / 2], 0.62);
      const a = Math.PI / 2;
      ctx.beginPath();
      path(ctx, P, [FACE.back(-W / 2, 0), FACE.back(W / 2, 0), FACE.back(W / 2, H), FACE.back(-W / 2, H)], true);
      for (const side of ['left', 'right']) path(ctx, P, [FACE[side](0, 0, a), FACE[side](D, 0, a), FACE[side](D, H, a), FACE[side](0, H, a)]);
      for (const f of ['ceiling', 'floor']) path(ctx, P, [FACE[f](-W / 2, 0, a), FACE[f](-W / 2, D, a), FACE[f](W / 2, D, a), FACE[f](W / 2, 0, a)]);
      stroke(ctx, col, 1.2, 0.9);
      ctx.beginPath(); path(ctx, P, range(30, (u) => onWalls(SW * u, H * 0.5 + 0.12 * Math.sin(u * 10 + t * 2), 1))); stroke(ctx, '#ebebeb', 1, 0.5);
    },
    model(ctx, st, t, col) {
      const P = cam(st, t * 0.7, 0.5 + 0.2 * Math.sin(t * 0.5), 4, [0, 0, 0], 0.95);
      const v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      ctx.beginPath();
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) if (Math.abs(v[i][0] + v[j][0]) + Math.abs(v[i][1] + v[j][1]) + Math.abs(v[i][2] + v[j][2]) > 0.5) seg(ctx, P, v[i], v[j]);
      stroke(ctx, col, 1.2, 0.9);
    },
    visual(ctx, st, t, col) {
      const { w, h } = st;
      for (let k = 0; k < 6; k++) { ctx.beginPath(); for (let i = 0; i <= 40; i++) { const x = w * 0.1 + w * 0.8 * i / 40, y = h / 2 + (k - 2.5) * 8 + 9 * Math.sin(i * 0.3 + t * 2 + k * 0.7) * Math.sin(t * 0.5 + k); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } stroke(ctx, k === 2 ? HI : col, 1.2, 0.8); }
    },
    text(ctx, st, t, col) {
      const word = 'WELCOME', n = Math.min(word.length, ((t * 4) % (word.length + 6)) | 0);
      ctx.font = '700 22px ' + C('mono'); ctx.fillStyle = '#ebebeb';
      const tw = ctx.measureText(word).width, x = (st.w - tw) / 2, y = st.h / 2 + 8;
      ctx.fillText(word.slice(0, n), x, y);
      if (((t * 2) | 0) % 2 === 0) { ctx.fillStyle = col; ctx.fillRect(x + ctx.measureText(word.slice(0, n)).width + 2, y - 18, 2, 22); }
    },
    colour(ctx, st, t) {
      const { w, h } = st, x = w * 0.15, bw = w * 0.7, y = h * 0.25, bh = h * 0.5;
      const g = ctx.createLinearGradient(x, 0, x + bw, 0), hue = (t * 30) % 360;
      g.addColorStop(0, `hsl(${hue},55%,45%)`); g.addColorStop(1, `hsl(${(hue + 120) % 360},55%,40%)`);
      ctx.fillStyle = g; ctx.fillRect(x, y, bw, bh); ctx.strokeStyle = '#ebebeb'; ctx.globalAlpha = 0.3; ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1); ctx.globalAlpha = 1;
    },
    camera(ctx, st, t, col) {
      const cx = st.w / 2, cy = st.h / 2, r = Math.min(st.w, st.h) * 0.36;
      ctx.strokeStyle = col; ctx.lineWidth = 1.2;
      for (const k of [1, 0.72]) { ctx.beginPath(); ctx.arc(cx, cy, r * k, 0, TAU); ctx.stroke(); }
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + t * 0.6; ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72); ctx.lineTo(cx + Math.cos(a + 1.2) * r * 0.3, cy + Math.sin(a + 1.2) * r * 0.3); } ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1;
      if (((t * 1.2) | 0) % 2 === 0) { ctx.fillStyle = C('t-colour'); ctx.beginPath(); ctx.arc(cx + r + 8, cy - r + 4, 3, 0, TAU); ctx.fill(); }
    },
    screen(ctx, st, t, col) {
      const { w, h } = st, bw = Math.min(w * 0.62, h * 1.7), bh = h - 18, x = (w - bw) / 2, y = 6;
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.strokeRect(x, y, bw, bh);
      ctx.globalAlpha = 0.35; ctx.strokeRect(x + 8, y + 8, bw * 0.45, bh * 0.5); ctx.strokeRect(x + bw * 0.55, y + 14, bw * 0.38, bh * 0.6); ctx.globalAlpha = 1;
      const mx = x + bw * (0.5 + 0.35 * Math.sin(t * 0.9)), my = y + bh * (0.5 + 0.3 * Math.sin(t * 1.3));
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, my + 11); ctx.lineTo(mx + 3, my + 8); ctx.lineTo(mx + 7, my + 9); ctx.closePath(); ctx.fillStyle = '#ebebeb'; ctx.fill();
      ctx.fillStyle = col; ctx.fillRect(w / 2 - 10, y + bh + 4, 20, 2);
    },
  };

  for (const cv of document.querySelectorAll('canvas[data-scene]')) { const f = scenes[cv.dataset.scene]; if (f) live(cv, f); }
  for (const cv of document.querySelectorAll('canvas[data-icon]')) { const f = icons[cv.dataset.icon], col = C('t-' + cv.dataset.icon); if (f) live(cv, (ctx, st, t) => f(ctx, st, t, col)); } // one steady speed, hovered or not

  // ---- headings wipe in behind a scan line, blocks rise in as they come into view ----
  // a clipped heading counts as hidden to the observer, so its parent is watched and the heading revealed with it
  const seenOnce = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); for (const h of e.target.querySelectorAll(':scope > h2')) h.classList.add('in'); seenOnce.unobserve(e.target); }
  }, { threshold: 0.2 });
  for (const el of new Set([...document.querySelectorAll('.rev'), ...[...document.querySelectorAll('h2')].map((h) => h.parentElement)])) seenOnce.observe(el);

  // ---- counters that run up to their number when they come into view ----
  const counts = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      counts.unobserve(e.target);
      const el = e.target, end = +el.dataset.count, t0 = performance.now(), len = STILL ? 0 : 1100;
      const step = (now) => { const k = len ? clamp((now - t0) / len, 0, 1) : 1; el.textContent = String(Math.round(end * ease(k))).padStart(2, '0'); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
  }, { threshold: 0.6 });
  for (const el of document.querySelectorAll('[data-count]')) counts.observe(el);

  // ---- everything that follows the scroll position ----
  const chapters = [...document.querySelectorAll('[data-chapter]')];
  const chapNum = document.querySelector('.chap .cn'), chapName = document.querySelector('.chap .ct');
  const tickers = [...document.querySelectorAll('.ticker .row')];
  const lit = document.querySelector('.lit');
  const litWords = lit ? [...lit.querySelectorAll('span')] : [];
  const tour = document.querySelector('.tour');
  const track = tour && tour.querySelector('.track');
  const slides = tour ? [...tour.querySelectorAll('.slide')] : [];
  const pips = tour ? [...tour.querySelectorAll('.rail i')] : [];
  const tourNum = tour && tour.querySelector('.rail b');
  const heroText = document.querySelector('.hero > .wrap');
  let lastChap = -1, ticking = false;
  const pinned = () => tour && getComputedStyle(tour).getPropertyValue('--pin').trim() === '1';
  function onScroll() {
    ticking = false;
    if (SCENES) return; // the scene engine runs the page instead
    // the chapter readout in the top bar
    if (chapNum) {
      let k = -1;
      chapters.forEach((el, i) => { if (el.getBoundingClientRect().top < innerHeight * 0.45) k = i; });
      if (k !== lastChap) {
        lastChap = k;
        const el = chapters[k];
        chapNum.textContent = k < 0 ? '00' : String(k + 1).padStart(2, '0');
        chapName.textContent = k < 0 ? 'Start' : el.dataset.chapter;
        if (!STILL) { chapNum.classList.remove('flip'); void chapNum.offsetWidth; chapNum.classList.add('flip'); }
      }
    }
    // the word bands slide against each other
    for (const row of tickers) { const p = through(row.parentElement); row.style.transform = `translate3d(${(row.dataset.dir === 'r' ? -1 : 1) * (p - 0.5) * 30 - 10}%,0,0)`; }
    // the statement lights up word by word
    if (lit) { const p = clamp((innerHeight * 0.85 - lit.getBoundingClientRect().top) / (lit.offsetHeight + innerHeight * 0.35), 0, 1); const n = Math.round(p * litWords.length); litWords.forEach((w, i) => w.classList.toggle('on', i < n)); }
    // the screenshot tour runs sideways while its section is pinned
    if (tour && pinned()) {
      const r = tour.getBoundingClientRect(), span = tour.offsetHeight - innerHeight;
      const p = clamp(-r.top / Math.max(1, span), 0, 1);
      const max = track.scrollWidth - innerWidth;
      track.style.transform = `translate3d(${-p * max}px,0,0)`;
      const k = clamp(Math.round(p * (slides.length - 1)), 0, slides.length - 1);
      pips.forEach((pp, i) => pp.classList.toggle('on', i <= k));
      if (tourNum) tourNum.textContent = `${String(k + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
    } else if (track) track.style.transform = '';
    placeFx();
    // the hero's text fades as the camera walks into the cube
    if (heroText) { const v = clamp(1 - heroWalk() * 3.5, 0, 1); heroText.style.opacity = v.toFixed(3); heroText.style.visibility = v === 0 ? 'hidden' : ''; }
  }
  // ---- blocks of boxes that come into place as they scroll in, each kind its own way ----
  // tilt: tips up out of the distance. swing: swings in from the sides. stair: rises up one step after another.
  // settle: comes forward a little and settles, one after another.
  const FX = {
    tilt: (q, i) => `translate3d(0, ${q * 60}px, ${-q * 380}px) rotateX(${q * 58}deg)`,
    swing: (q, i) => `translate3d(${(i % 2 ? 1 : -1) * q * 120}px, 0, ${-q * 260}px) rotateY(${(i % 2 ? -1 : 1) * q * 62}deg)`,
    settle: (q) => `translate3d(0, ${q * 26}px, ${-q * 180}px)`,
    stair: (q, i) => `translate3d(0, ${q * (90 + i * 50)}px, ${-q * (160 + i * 160)}px)`,
  };
  const fxBlocks = STILL ? [] : [...document.querySelectorAll('[data-fx]')].map((el) => ({ el, kind: el.dataset.fx, items: [...el.children] }));
  for (const b of fxBlocks) for (const it of b.items) it.classList.remove('rev');
  function placeFx() {
    for (const { el, kind, items } of fxBlocks) {
      const top = el.getBoundingClientRect().top;
      const p = clamp((innerHeight - top) / (innerHeight * 0.75), 0, 1.6);
      items.forEach((it, i) => {
        const q = 1 - ease(clamp(p * 1.3 - (i % 8) * 0.07, 0, 1));
        it.style.transform = q > 0.001 ? FX[kind](q, i) : '';
        it.style.opacity = (1 - q * 0.9).toFixed(3);
      });
    }
  }

  // the tour's section is as tall as the sideways run is wide, so scrolling down moves it across
  function sizeTour() { if (!tour || SCENES) return; tour.style.height = pinned() ? `${track.scrollWidth - innerWidth + innerHeight}px` : ''; onScroll(); }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', sizeTour);
  addEventListener('load', sizeTour);
  sizeTour();

  // ---- the cue list steps through on its own ----
  const cues = document.querySelector('.cues');
  if (cues) {
    const items = [...cues.children];
    let i = 0;
    const show = () => {
      items.forEach((li, k) => { li.classList.toggle('on', k === i); const bar = li.querySelector('.bar'); if (bar) { bar.style.transition = 'none'; bar.style.width = '0'; } });
      const bar = items[i].querySelector('.bar');
      if (bar && !STILL) requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width 2.8s linear'; bar.style.width = '100%'; }));
    };
    show();
    if (!STILL) setInterval(() => { if (document.hidden) return; i = (i + 1) % items.length; show(); }, 3000);
  }

  // ---- the menu button on small screens ----
  const menu = document.querySelector('.menu'), tabs = document.querySelector('.tabs');
  if (menu && tabs) menu.addEventListener('click', () => { const o = tabs.classList.toggle('open'); menu.setAttribute('aria-expanded', String(o)); });

  // ---- the latest release, straight from GitHub, so the page is right even between rebuilds ----
  const REPO = document.documentElement.dataset.repo;
  const mb = (n) => (n / 1e6).toFixed(0) + ' MB';
  const day = (s) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (REPO && document.querySelector('[data-dl]')) {
    fetch(`https://api.github.com/repos/${REPO}/releases?per_page=12`, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => r.ok ? r.json() : Promise.reject(r.status))
      .then((list) => {
        const rels = list.filter((r) => !r.draft && !r.prerelease && r.assets.some((a) => /Windows\.zip$/.test(a.name)));
        if (!rels.length) return;
        const zip = (r) => r.assets.find((a) => /Windows\.zip$/.test(a.name));
        const top = rels[0], a = zip(top), ver = top.tag_name.replace(/^v/, '');
        for (const el of document.querySelectorAll('[data-dl]')) el.href = a.browser_download_url;
        for (const el of document.querySelectorAll('[data-ver]')) el.textContent = ver;
        for (const el of document.querySelectorAll('[data-size]')) el.textContent = mb(a.size);
        for (const el of document.querySelectorAll('[data-date]')) el.textContent = day(top.published_at);
        for (const el of document.querySelectorAll('[data-file]')) el.textContent = a.name;
        const body = document.querySelector('[data-older]');
        if (body) {
          body.replaceChildren(...rels.slice(1, 10).map((r) => {
            const tr = document.createElement('tr'), z = zip(r);
            const td = (txt, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = txt; return c; };
            const link = document.createElement('a'); link.href = z.browser_download_url; link.textContent = z.name;
            const lt = document.createElement('td'); lt.append(link);
            tr.append(td(r.tag_name.replace(/^v/, ''), 'mono'), td(day(r.published_at)), td(mb(z.size), 'mono'), lt);
            return tr;
          }));
        }
      })
      .catch(() => { /* keep the details the page was built with */ });
  }
  // ======== the scene engine ========
  // On large screens the home page is one 3D scene: a cube in a field of gold and white lines. Each section sits on
  // a surface of the cube, five inside and four outside, and scrolling moves one camera round it from section to
  // section. When the camera arrives at a surface, that section is laid flat on the window so it can be read and
  // used. Nothing fades or slides: the sections stay where they are in the scene and the camera moves.
  if (SCENES) {
    const view = document.querySelector('[data-scene-art]');
    const track = document.querySelector('[data-scene-track]');
    const heroText = document.querySelector('.hero > .wrap');
    const chapNumEl = document.querySelector('.chap .cn'), chapNameEl = document.querySelector('.chap .ct');
    const vctx = view.getContext('2d');

    // each section's content sits in an inner box that shrinks to fit the window if it has to
    for (const el of document.querySelectorAll('[data-stop]:not([data-nofit]), [data-wall-panel]')) {
      const inner = document.createElement('div');
      inner.className = 'stop-in';
      inner.append(...el.childNodes);
      el.append(inner);
    }
    function fitAll() {
      for (const inner of document.querySelectorAll('.stop-in')) {
        inner.style.transform = '';
        const host = inner.parentElement, was = host.style.display;
        host.style.display = 'flex';
        const scale = clamp((innerHeight - 90) / Math.max(1, inner.scrollHeight), 0.55, 1);
        host.style.display = was;
        inner.style.transform = scale < 1 ? `scale(${scale})` : '';
      }
    }

    // the cube: x across, y up, z towards the open front. Floor and ceiling are square, so their sections use a strip.
    const CW = 2, CH = 1.25, CD = 2;
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
    const lerp3 = (a, b, k) => add(a, mul(sub(b, a), k));
    const deg = Math.PI / 180;
    const CENTRE = [0, CH / 2, CD / 2];

    // Where the camera looks: yaw 0 faces the back wall (-z), 90 faces left (-x); pitch 90 looks straight up.
    const forwardOf = (yaw, pitch) => [-Math.sin(yaw * deg) * Math.cos(pitch * deg), Math.sin(pitch * deg), -Math.cos(yaw * deg) * Math.cos(pitch * deg)];
    const upOf = (yaw, pitch) => [-Math.sin(yaw * deg) * -Math.sin(pitch * deg), Math.cos(pitch * deg), -Math.cos(yaw * deg) * -Math.sin(pitch * deg)];

    // A surface for a section: its middle, which way it faces the camera that reads it, and its size.
    // The camera reading it sits back along the facing direction, looking the opposite way.
    const surface = (selector, centre, yaw, pitch, w, h) => ({ el: document.querySelector(selector), centre, yaw, pitch, w, h });
    const outside = (face) => Object.assign(face, { outer: true });
    const FACES = [
      surface('[data-wall-panel]', [0, CH / 2, 0], 0, 0, CW, CH), // back wall, inside
      surface('.tour', [-CW / 2, CH / 2, CD / 2], 90, 0, CD, CH), // left wall, inside
      surface('.deck', [CW / 2, CH / 2, CD / 2], -90, 0, CD, CH), // right wall, inside
      surface('[data-chapter="Content"]', [0, 0, CD / 2], 0, -90, CW, CD), // floor, inside
      surface('[data-chapter="Layouts"]', [0, CH, CD / 2], 0, 90, CW, CD), // ceiling, inside
      outside(surface('[data-chapter="Visuals"]', [CW / 2, CH / 2, CD / 2], 90, 0, CD, CH)), // right wall, outside
      outside(surface('[data-chapter="Shows"]', [0, CH / 2, 0], 180, 0, CW, CH)), // back wall, outside
      outside(surface('.statement', [-CW / 2, CH / 2, CD / 2], 270, 0, CD, CH)), // left wall, outside
      outside(surface('[data-chapter="Download"]', [0, CH, CD / 2], 360, -90, CW, CD)), // top, outside
    ].filter((f) => f.el);
    for (const face of FACES) if (face.outer) face.el.classList.add('outer');
    const FOV = 56;
    let vw = innerWidth, vh = innerHeight, aspect = vw / vh;

    // the rectangle a section takes on its surface: as big as fits, the same shape as the window
    function rectOf(face) {
      const halfW = Math.min(face.w / 2, (face.h / 2) * aspect), halfH = halfW / aspect;
      const f = forwardOf(face.yaw, face.pitch), up = upOf(face.yaw, face.pitch), right = cross(f, up);
      const c = face.centre;
      return [add(add(c, mul(right, -halfW)), mul(up, halfH)), add(add(c, mul(right, halfW)), mul(up, halfH)), add(add(c, mul(right, halfW)), mul(up, -halfH)), add(add(c, mul(right, -halfW)), mul(up, -halfH))].map((q) => ({ q, halfH }));
    }
    // the camera that reads a section: far enough back for its rectangle to fill the window
    function cameraFor(face) {
      const halfH = rectOf(face)[0].halfH;
      const back = halfH / Math.tan((FOV / 2) * deg);
      return { eye: sub(face.centre, mul(forwardOf(face.yaw, face.pitch), back)), yaw: face.yaw, pitch: face.pitch };
    }
    // the opening view, outside the front, and the view after stepping out of the cube
    const OPEN = { eye: [0.2, 1.55, 6.2], yaw: 19, pitch: -9 };
    const OUTSIDE = { eye: [3.3, 2.4, 5.6], yaw: 36, pitch: -18 };

    // ---- the camera along the timeline: every move between two surfaces is a different camera move ----
    const bezier = (a, c, b, e) => add(add(mul(a, (1 - e) * (1 - e)), mul(c, 2 * e * (1 - e))), mul(b, e * e));
    const turnTo = (a, b, e) => ({ yaw: a.yaw + (b.yaw - a.yaw) * e, pitch: a.pitch + (b.pitch - a.pitch) * e });
    // a point on a circle round the cube's middle: angle round it, distance out from it and height
    const around = (angle, radius, y) => [CENTRE[0] + Math.sin(angle) * radius, y, CENTRE[2] + Math.cos(angle) * radius];
    const angleOf = (p) => Math.atan2(p[0] - CENTRE[0], p[2] - CENTRE[2]);
    const radiusOf = (p) => Math.hypot(p[0] - CENTRE[0], p[2] - CENTRE[2]);
    const MOVES = {
      // straight in, curving gently: the zoom into the back wall
      zoom(a, b, k) {
        const e = ease(k), mid = lerp3(a.eye, b.eye, 0.5);
        return { eye: bezier(a.eye, add(mid, mul(norm(sub(mid, CENTRE)), 0.4)), b.eye, e), ...turnTo(a, b, e) };
      },
      // a fast whip pan: the turn happens all at once in the middle, blurred, with a slight lean
      whip(a, b, k) {
        const snap = 1 / (1 + Math.exp(-16 * (k - 0.5)));
        return { eye: lerp3(a.eye, b.eye, ease(k)), ...turnTo(a, b, snap), roll: Math.sin(Math.PI * k) * 7, blur: Math.sin(Math.PI * k) ** 4 * 7 };
      },
      // back out of the open front to see the whole room, then in to the other wall
      pullout(a, b, k) {
        const front = { eye: [0, CH * 0.55, CD + 1.5], yaw: 0, pitch: -6 };
        if (k < 0.5) { const e = ease(k * 2); return { eye: lerp3(a.eye, front.eye, e), ...turnTo(a, front, e) }; }
        const e = ease(k * 2 - 1);
        return { eye: lerp3(front.eye, b.eye, e), ...turnTo(front, b, e) };
      },
      // drop to the floor and skim along it, then rise and look down
      skim(a, b, k) {
        const e = ease(k), low = [0.2, 0.06, 1.5];
        const look = k < 0.55 ? turnTo(a, { yaw: 0, pitch: 4 }, ease(k / 0.55)) : turnTo({ yaw: 0, pitch: 4 }, b, ease((k - 0.55) / 0.45));
        return { eye: bezier(a.eye, low, b.eye, e), ...look };
      },
      // a barrel roll from looking down at the floor to looking up at the ceiling
      roll(a, b, k) {
        const e = ease(k);
        return { eye: lerp3(a.eye, b.eye, e), ...turnTo(a, b, e), roll: e * 360 };
      },
      // back out of the cube through the open front while the view widens and narrows again
      vertigo(a, b, k) {
        const e = ease(k);
        return { eye: bezier(a.eye, [0.4, CH * 0.6, CD + 0.8], b.eye, e), ...turnTo(a, b, e), fov: FOV + Math.sin(Math.PI * k) * 38 };
      },
      // a long orbit round the outside, coming down as it goes
      orbit(a, b, k) {
        const e = ease(k), a0 = angleOf(a.eye), a1 = angleOf(b.eye);
        const angle = a0 + (a1 - a0) * e, radius = radiusOf(a.eye) + (radiusOf(b.eye) - radiusOf(a.eye)) * e + Math.sin(Math.PI * k) * 1.4;
        return { eye: around(angle, radius, a.eye[1] + (b.eye[1] - a.eye[1]) * e + Math.sin(Math.PI * k) * 0.8), ...turnTo(a, b, e), roll: -Math.sin(Math.PI * k) * 6 };
      },
      // straight through the cube: in through one wall and out of the back
      through(a, b, k) {
        const inside = [0, CH * 0.5, CD * 0.5];
        const e = ease(k);
        const eye = k < 0.5 ? lerp3(a.eye, inside, ease(k * 2)) : lerp3(inside, b.eye, ease(k * 2 - 1));
        return { eye, ...turnTo(a, b, e) };
      },
      // up and over the top in a high arc, leaning into the turn
      arc(a, b, k) {
        const e = ease(k);
        return { eye: bezier(a.eye, [0, CH + 3.2, CD * 0.4], b.eye, e), ...turnTo(a, b, e), roll: Math.sin(Math.PI * k) * -18 };
      },
      // a spiral up and round to look straight down on the top
      helix(a, b, k) {
        const e = ease(k), a0 = angleOf(a.eye), radius = radiusOf(a.eye) * (1 - e);
        const eye = around(a0 + e * Math.PI * 1.5, radius + 0.001, a.eye[1] + (b.eye[1] - a.eye[1]) * e);
        return { eye: lerp3(eye, b.eye, e * e), ...turnTo(a, b, e) };
      },
    };
    const MOVE_ORDER = ['zoom', 'whip', 'pullout', 'skim', 'roll', 'vertigo', 'orbit', 'through', 'arc', 'helix'];
    const travelCam = (t, k) => MOVES[t.move](t.from.cam, t.to.cam, k);
    // ---- the timeline: rest on the opening view, then travel and rest for each surface ----
    const REST = 0.7, TRAVEL = 1.25;
    const keys = [{ cam: OPEN, face: null }];
    FACES.forEach((face, i) => { if (i === 5) keys.push({ cam: OUTSIDE, face: null, pass: true }); keys.push({ cam: cameraFor(face), face }); });
    const restOf = (k) => (k.pass ? 0 : k.face && k.face.el.classList.contains('tour') ? 2.6 : k.face && k.face.el.classList.contains('statement') ? 1 : REST);
    const timeline = [];
    keys.forEach((k, i) => {
      if (i > 0) timeline.push({ kind: 'travel', from: keys[i - 1], to: k, move: MOVE_ORDER[(i - 1) % MOVE_ORDER.length], len: k.pass || keys[i - 1].pass ? TRAVEL * 0.8 : TRAVEL });
      const r = restOf(k);
      if (r) timeline.push({ kind: 'rest', key: k, len: r });
    });
    const total = timeline.reduce((sum, t) => sum + t.len, 0);

    function at(position) {
      let start = 0;
      for (const t of timeline) {
        if (position < start + t.len || t === timeline[timeline.length - 1]) return { t, p: clamp((position - start) / t.len, 0, 1) };
        start += t.len;
      }
      return null;
    }

    // ---- projecting points of the scene onto the window ----
    function projector(c) {
      const f = forwardOf(c.yaw, c.pitch), up0 = upOf(c.yaw, c.pitch), right0 = cross(f, up0);
      const r = (c.roll || 0) * deg;
      const up = add(mul(up0, Math.cos(r)), mul(right0, Math.sin(r))), right = sub(mul(right0, Math.cos(r)), mul(up0, Math.sin(r)));
      const focal = vh / 2 / Math.tan(((c.fov || FOV) / 2) * deg);
      return (p) => {
        const d = sub(p, c.eye), z = dot(d, f);
        return [vw / 2 + (dot(d, right) * focal) / z, vh / 2 - (dot(d, up) * focal) / z, z];
      };
    }

    // ---- each section warped onto its rectangle ----
    // flat lays a section onto the whole window instead, for reading: 1 at rest, easing off as the camera leaves
    // The cube's walls are solid from outside. Sections on the inside show only while the camera is inside the cube or
    // in front of its open side, and sections on the outside only while it is outside.
    const inCube = (e) => Math.abs(e[0]) < CW / 2 && e[1] > 0 && e[1] < CH && e[2] > 0 && e[2] < CD;
    const canSee = (face, eye) => (face.outer ? !inCube(eye) : inCube(eye) || eye[2] > CD);
    function placeFace(face, P, flat, eye) {
      const el = face.el;
      if (flat < 0.001 && !canSee(face, eye)) { el.classList.remove('shown'); return; }
      const corners = rectOf(face).map(({ q }) => P(q));
      const screen = [[0, 0], [vw, 0], [vw, vh], [0, vh]];
      const ahead = corners.every((c) => c[2] > 0.04);
      // seen from behind, the corners run the other way round
      const area = ahead ? (corners[1][0] - corners[0][0]) * (corners[3][1] - corners[0][1]) - (corners[3][0] - corners[0][0]) * (corners[1][1] - corners[0][1]) : -1;
      const flatOnly = flat >= 0.999 || (!ahead && flat >= 0.5);
      if (!flatOnly && (!ahead || area <= 0)) { el.classList.remove('shown'); return; }
      el.classList.add('shown');
      const pts = corners.map((c, i) => (flatOnly ? screen[i] : [c[0] + (screen[i][0] - c[0]) * flat, c[1] + (screen[i][1] - c[1]) * flat]));
      el.style.transform = flatOnly ? 'none' : quadMatrix(vw, vh, pts);
      el.style.zIndex = String(1000 + Math.round(flat * 1000) - Math.round(Math.min(...corners.map((c) => c[2])) * 50));
      el.classList.toggle('live', flat >= 0.999);
    }

    // ---- the lines: the cube's edges and surfaces, and a field of waves underneath ----
    let time = 0;
    function drawScene(P) {
      vctx.clearRect(0, 0, vw, vh);
      // the field of waves below the cube, running out to the horizon
      for (let r = 0; r < 26; r++) {
        const z = 9 - r * 0.7, gold = r % 4 === 1;
        vctx.beginPath();
        path(vctx, P, range(80, (u) => { const x = -12 + 24 * u; return [x, -1.1 + 0.16 * Math.sin(x * 0.9 + time * 0.45 + r * 0.6) + 0.06 * Math.sin(x * 2.3 - time * 0.3 + r), z]; }));
        stroke(vctx, gold ? HI : '#ebebeb', gold ? 1.2 : 1, gold ? 0.4 : 0.12);
      }
      // the cube's edges
      const C = [[-CW / 2, 0, 0], [CW / 2, 0, 0], [CW / 2, CH, 0], [-CW / 2, CH, 0], [-CW / 2, 0, CD], [CW / 2, 0, CD], [CW / 2, CH, CD], [-CW / 2, CH, CD]];
      vctx.beginPath();
      for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 5], [2, 6], [3, 7], [4, 5], [5, 6], [6, 7], [7, 4]]) path(vctx, P, range(16, (u) => lerp3(C[i], C[j], u)));
      stroke(vctx, '#ebebeb', 1.3, 0.6);
      // a faint grid on every surface
      vctx.beginPath();
      for (let i = 1; i < 10; i++) {
        const x = -CW / 2 + (CW * i) / 10, z = (CD * i) / 10, y = (CH * i) / 10;
        for (const yy of [0, CH]) path(vctx, P, range(12, (u) => [x, yy, CD * u]));
        path(vctx, P, range(12, (u) => [x, CH * u, 0]));
        for (const xx of [-CW / 2, CW / 2]) { path(vctx, P, range(12, (u) => [xx, CH * u, z])); path(vctx, P, range(12, (u) => [xx, y, CD * u])); }
        path(vctx, P, range(12, (u) => [-CW / 2 + CW * u, y, 0]));
        for (const yy of [0, CH]) path(vctx, P, range(12, (u) => [-CW / 2 + CW * u, yy, z]));
      }
      stroke(vctx, '#ebebeb', 1, 0.07);
      // waves running round the walls, gold and white
      for (let k = 0; k < 6; k++) {
        const y0 = ((k / 6) * CH + time * 0.06) % CH, walls = 2 * CD + CW;
        vctx.beginPath();
        path(vctx, P, range(90, (u) => {
          const sAlong = walls * u, y = clamp(y0 + 0.05 * Math.sin(u * 14 + time * 1.2 + k * 1.7), 0, CH);
          if (sAlong < CD) return [-CW / 2, y, CD - sAlong];
          if (sAlong < CD + CW) return [-CW / 2 + (sAlong - CD), y, 0];
          return [CW / 2, y, sAlong - CD - CW];
        }));
        stroke(vctx, k % 3 === 0 ? HI : '#ebebeb', 1.1, k % 3 === 0 ? 0.7 : 0.25);
      }
    }

    // ---- the frame: the camera follows the scrollbar with easing, so every move glides ----
    const tourStop = document.querySelector('.tour'), tourTrack = tourStop && tourStop.querySelector('.track');
    const tourSlides = tourStop ? [...tourStop.querySelectorAll('.slide')] : [], tourPips = tourStop ? [...tourStop.querySelectorAll('.rail i')] : [];
    const tourCount = tourStop && tourStop.querySelector('.rail b');
    const litSpans = [...document.querySelectorAll('.lit span')];
    const chapters = [...document.querySelectorAll('[data-chapter]')];
    function whileResting(face, p) {
      if (!face) return;
      if (face.el === tourStop && tourTrack) {
        tourTrack.style.transform = `translate3d(${-p * (tourTrack.scrollWidth - vw)}px,0,0)`;
        const k = clamp(Math.round(p * (tourSlides.length - 1)), 0, tourSlides.length - 1);
        tourPips.forEach((pp, i) => pp.classList.toggle('on', i <= k));
        if (tourCount) tourCount.textContent = `${String(k + 1).padStart(2, '0')} / ${String(tourSlides.length).padStart(2, '0')}`;
      }
      if (face.el.classList.contains('statement')) {
        const n = Math.round(clamp(p * 1.3, 0, 1) * litSpans.length);
        litSpans.forEach((w, i) => w.classList.toggle('on', i < n));
      }
    }
    function showChapter(face) {
      if (!chapNumEl) return;
      const ch = face && (face.el.dataset.chapter ? face.el : face.el.querySelector('[data-chapter]'));
      const i = ch ? chapters.indexOf(ch) : -1;
      chapNumEl.textContent = i < 0 ? '00' : String(i + 1).padStart(2, '0');
      chapNameEl.textContent = i < 0 ? 'Start' : ch.dataset.chapter;
    }

    let position = 0, last = 0;
    function frame(now) {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      time += dt;
      const target = clamp(scrollY / innerHeight, 0, total);
      position = dt ? position + (target - position) * (1 - Math.exp(-dt * 7)) : target;
      if (Math.abs(target - position) < 0.0005) position = target;

      const { t, p } = at(position);
      let c, flats = new Map(), current = null;
      if (t.kind === 'rest') {
        c = t.key.cam; current = t.key.face;
        if (current) flats.set(current, 1);
        whileResting(current, p);
      } else {
        c = travelCam(t, p);
        // the section being left lifts off the window and settles onto its surface; the next one does the reverse
        if (t.from.face) flats.set(t.from.face, 1 - ease(clamp(p / 0.4, 0, 1)));
        if (t.to.face) flats.set(t.to.face, ease(clamp((p - 0.6) / 0.4, 0, 1)));
        current = p < 0.5 ? t.from.face : t.to.face;
      }
      const P = projector(c);
      drawScene(P);
      for (const face of FACES) placeFace(face, P, flats.get(face) || 0, c.eye);
      const blur = c.blur > 0.2 ? `blur(${c.blur.toFixed(1)}px)` : '';
      for (const face of FACES) if (face.el.style.filter !== blur) face.el.style.filter = blur;
      // the opening heading belongs to the opening view and goes as soon as the camera moves off it
      const opening = t.kind === 'rest' && t.key === keys[0] ? 1 : t.kind === 'travel' && t.from === keys[0] ? 1 - clamp(p * 3, 0, 1) : 0;
      if (heroText) { heroText.style.opacity = opening.toFixed(3); heroText.style.visibility = opening === 0 ? 'hidden' : ''; }
      showChapter(current);
      requestAnimationFrame(frame);
    }

    function onResize() {
      vw = innerWidth; vh = innerHeight; aspect = vw / vh;
      const dpr = Math.min(2, devicePixelRatio || 1);
      view.width = Math.round(vw * dpr); view.height = Math.round(vh * dpr);
      vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      track.style.height = `${Math.round((total + 1) * innerHeight)}px`;
      FACES.forEach((face) => { const k = keys.find((key) => key.face === face); if (k) k.cam = cameraFor(face); });
      fitAll();
    }
    addEventListener('resize', onResize);
    onResize();
    position = clamp(scrollY / innerHeight, 0, total);
    requestAnimationFrame(frame);
  }
})();
