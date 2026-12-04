// engine3.snappie.uk: the wireframe drawings, the cue list, the menu button and the live download details.
// No libraries and nothing from other sites except GitHub's public release information.
(() => {
  'use strict';
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(document.documentElement);
  const C = (n) => css.getPropertyValue('--' + n).trim() || '#999';
  const HI = C('hi');
  const TAU = Math.PI * 2;
  const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---- a canvas that sizes itself, only animates while on screen, and holds still for reduced motion ----
  function live(cv, frame) {
    const ctx = cv.getContext('2d');
    const st = { w: 0, h: 0, px: 0, py: 0, over: false, hot: 0 };
    let dpr = 1, raf = 0, vis = false, last = 0, t = 0;
    const size = () => {
      const r = cv.getBoundingClientRect();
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
    host.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); st.px = (e.clientX - r.left) / r.width - 0.5; st.py = (e.clientY - r.top) / r.height - 0.5; st.over = true; });
    host.addEventListener('pointerleave', () => { st.over = false; st.px = st.py = 0; });
    new ResizeObserver(() => { size(); draw(); }).observe(cv);
    new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis && !raf && !STILL) { last = 0; raf = requestAnimationFrame(loop); } }, { rootMargin: '60px' }).observe(cv);
    if (STILL) t = 2.4;
  }

  // ---- a tiny wireframe 3D projector ----
  function cam(st, yaw, pitch, dist, target, zoom, cy0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const f = Math.min(st.w, st.h * 1.6) * (zoom || 0.9);
    const [tx, ty, tz] = target;
    return (p) => {
      let x = p[0] - tx, y = p[1] - ty, z = p[2] - tz;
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

  // ---- the half-cube room as one folded canvas: ceiling, wall and floor ----
  // wall 2 wide and H high at z=0, floor and ceiling D deep. fold 0 lays the net flat, 1 folds it into the room.
  const H = 1.2, D = 1.15, L = D + H + D;
  function netPoint(u, s, fold) {
    const x = -1 + 2 * u, a = fold * Math.PI / 2;
    if (s < D) { const v = (D - s); return [x, H + v * Math.cos(a), v * Math.sin(a)]; }
    if (s < D + H) return [x, H - (s - D), 0];
    const v = s - D - H; return [x, -v * Math.cos(a), v * Math.sin(a)];
  }
  function drawNet(ctx, P, fold, t, opt) {
    const o = opt || {};
    // the grid on each surface
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) path(ctx, P, lineS(i / 10, 0, L, fold));
    for (const s0 of gridS()) path(ctx, P, [netPoint(0, s0, fold), netPoint(0.5, s0, fold), netPoint(1, s0, fold)]);
    stroke(ctx, '#ebebeb', 1, 0.09);
    // the edges of each surface
    ctx.beginPath();
    for (const [s0, s1] of [[0, D], [D, D + H], [D + H, L]]) path(ctx, P, [netPoint(0, s0, fold), netPoint(1, s0, fold), netPoint(1, s1 - 1e-4, fold), netPoint(0, s1 - 1e-4, fold)], true);
    stroke(ctx, '#ebebeb', 1.4, 0.55);
    // content: lines that run across the whole canvas, over the folds
    const n = o.lines || 7;
    for (let k = 0; k < n; k++) {
      const base = ((k / n) * L + t * 0.18) % L;
      const pts = [];
      for (let i = 0; i <= 48; i++) { const u = i / 48; const s = clamp(base + 0.07 * Math.sin(u * 7 + t * 1.3 + k * 1.7) + 0.04 * Math.sin(u * 17 - t * 2 + k), 0, L - 1e-4); pts.push(netPoint(u, s, fold)); }
      ctx.beginPath(); path(ctx, P, pts);
      stroke(ctx, k % 3 === 0 ? HI : '#ebebeb', 1.2, k % 3 === 0 ? 0.85 : 0.35);
    }
    // a box on the canvas that slides down the wall and over the edge onto the floor
    if (o.box) {
      const s0 = (t * 0.32) % L, u0 = 0.3 + 0.15 * Math.sin(t * 0.4), bw = 0.36, bh = 0.5;
      const box = [];
      for (let i = 0; i <= 12; i++) box.push(netPoint(u0 + bw * i / 12, clamp(s0, 0, L - 1e-4), fold));
      for (let i = 0; i <= 12; i++) box.push(netPoint(u0 + bw, clamp(s0 + bh * i / 12, 0, L - 1e-4), fold));
      for (let i = 12; i >= 0; i--) box.push(netPoint(u0 + bw * i / 12, clamp(s0 + bh, 0, L - 1e-4), fold));
      for (let i = 12; i >= 0; i--) box.push(netPoint(u0, clamp(s0 + bh * i / 12, 0, L - 1e-4), fold));
      ctx.beginPath(); path(ctx, P, box, true);
      ctx.fillStyle = HI; ctx.globalAlpha = 0.1; ctx.fill(); ctx.globalAlpha = 1;
      stroke(ctx, HI, 1.6, 0.95);
    }
  }
  function lineS(u, s0, s1, fold) { const pts = []; for (let i = 0; i <= 30; i++) pts.push(netPoint(u, s0 + (s1 - s0 - 1e-4) * i / 30, fold)); return pts; }
  function gridS() { const out = []; for (let i = 1; i < 6; i++) out.push(D * i / 6); for (let i = 1; i < 6; i++) out.push(D + H * i / 6); for (let i = 1; i < 6; i++) out.push(D + H + D * i / 6); return out; }
  function person(ctx, P, x, z, col, a) {
    const h = 0.42;
    ctx.beginPath();
    seg(ctx, P, [x, 0, z], [x - 0.05, 0.2 * h * 2.2, z]); seg(ctx, P, [x, 0, z], [x + 0.05, 0.2 * h * 2.2, z]);
    path(ctx, P, [[x - 0.05, 0.44 * h * 2, z], [x, 0.44 * h * 2, z], [x + 0.05, 0.44 * h * 2, z]]);
    seg(ctx, P, [x, 0.44 * h * 2, z], [x, 0.8 * h * 2, z]);
    seg(ctx, P, [x, 0.75 * h * 2, z], [x - 0.08, 0.5 * h * 2, z]); seg(ctx, P, [x, 0.75 * h * 2, z], [x + 0.08, 0.5 * h * 2, z]);
    const hc = [x, 0.9 * h * 2, z], pts = [];
    for (let i = 0; i <= 12; i++) { const a2 = i / 12 * TAU; pts.push([hc[0] + Math.cos(a2) * 0.05, hc[1] + Math.sin(a2) * 0.05, z]); }
    path(ctx, P, pts);
    stroke(ctx, col, 1.3, a);
  }

  const scenes = {
    hero(ctx, st, t) {
      const yaw = 0.62 * Math.sin(t * 0.16) + st.px * 0.5, pitch = 0.2 + st.py * 0.25;
      const narrow = st.w < 760;
      const P = cam(st, yaw, pitch, 4.3, [narrow ? 0 : -0.55, H / 2, D / 2], narrow ? 0.62 : 0.78, narrow ? 0.8 : 0.5);
      drawNet(ctx, P, 1, t, { lines: 9, box: true });
      person(ctx, P, 0, D * 0.62, '#ebebeb', 0.6);
      const ro = document.querySelector('.hero .readout');
      if (ro && ((t * 10) | 0) % 3 === 0) ro.textContent = `YAW ${(yaw * 57.3).toFixed(1).padStart(6)}°\nPITCH ${(pitch * 57.3).toFixed(1).padStart(5)}°\nSURFACES 3`;
    },
    fold(ctx, st, t) {
      const c = (t * 0.14) % 1;
      const fold = STILL ? 0.62 : ease(clamp(c < 0.5 ? (c - 0.08) / 0.34 : 1 - (c - 0.58) / 0.34, 0, 1));
      const P = cam(st, 0.55 + st.px * 0.4, 0.22 + st.py * 0.2, 5.2, [0, H / 2 + (1 - fold) * 0, D / 2 * fold], 0.62 + 0.12 * fold);
      drawNet(ctx, P, fold, t, { lines: 6, box: true });
      const lab = (txt, p) => { const q = P(p); ctx.fillStyle = '#7a7a7a'; ctx.font = '600 10px ' + C('mono'); ctx.fillText(txt, q[0] + 6, q[1] - 6); };
      lab('CEILING', netPoint(1, 0.02, fold)); lab('WALL', netPoint(1, D + 0.02, fold)); lab('FLOOR', netPoint(1, D + H + 0.02, fold));
    },
    halfcube(ctx, st, t) {
      const P = cam(st, 0.7 * Math.sin(t * 0.25) + st.px * 0.6, 0.25, 4.6, [0, H / 2, D / 2], 0.72 + st.hot * 0.06);
      drawNet(ctx, P, 1, t, { lines: 5 });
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
      const q1 = P(at(n * 0.25, h + 0.12)), q2 = P(at(n * 0.75, h + 0.12));
      ctx.fillStyle = '#7a7a7a'; ctx.font = '600 10px ' + C('mono'); ctx.fillText('WALL L', q1[0] - 20, q1[1]); ctx.fillText('WALL R', q2[0] - 20, q2[1]);
    },
    desk(ctx, st, t) {
      const P = cam(st, 0.45 * Math.sin(t * 0.24) + st.px * 0.6, 0.18, 4.2, [0, 0.4, 0], 0.8 + st.hot * 0.06);
      const scr = (cx, cz, ang, w, hh) => {
        const c = Math.cos(ang), s = Math.sin(ang);
        const pt = (u, v) => [cx + (u - 0.5) * w * c, 0.15 + v * hh, cz + (u - 0.5) * w * s];
        ctx.beginPath(); path(ctx, P, [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)], true); stroke(ctx, '#ebebeb', 1.4, 0.6);
        ctx.beginPath(); for (let k = 0; k < 3; k++) { const v = ((k / 3) + t * 0.15) % 1; path(ctx, P, Array.from({ length: 21 }, (_, i) => pt(i / 20, clamp(v + 0.04 * Math.sin(i * 0.7 + t * 2 + k), 0, 1)))); }
        stroke(ctx, '#ebebeb', 1, 0.3);
        ctx.beginPath(); seg(ctx, P, pt(0.5, 0), [cx, 0, cz]); stroke(ctx, '#ebebeb', 1, 0.3);
      };
      scr(0, 0, 0, 1.6, 0.45);
      scr(-1.15, 0.28, -0.5, 0.78, 0.44);
      scr(1.15, 0.28, 0.5, 0.78, 0.44);
      ctx.beginPath(); path(ctx, P, [[-1.7, 0, -0.3], [1.7, 0, -0.3], [1.7, 0, 0.8], [-1.7, 0, 0.8]], true); stroke(ctx, '#ebebeb', 1, 0.15);
      ctx.beginPath(); path(ctx, P, [[-0.8, 0.148, 0.001], [-0.8 + 1.6 * ((t * 0.2) % 1), 0.148, 0.001]]); stroke(ctx, HI, 2, 0.9);
    },
    nodes(ctx, st, t) {
      const w = st.w, h = st.h, s = Math.min(1, w / 620);
      const box = (x, y, title, col) => ({ x: x * w, y: y * h, w: 128 * s, h: 58 * s, title, col });
      const B = [box(0.06, 0.18, 'NOISE', C('t-visual')), box(0.06, 0.6, 'TIME', '#4a7fc1'), box(0.34, 0.38, 'WARP', C('t-pano')), box(0.6, 0.38, 'COLOUR', C('t-model'))];
      const out = { x: w * 0.78, y: h * 0.16, w: w * 0.19, h: h * 0.68 };
      const wires = [[0, 2], [1, 2], [2, 3], [3, 4]];
      const port = (b, side) => side ? [b.x + b.w, b.y + b.h / 2] : [b.x, b.y + b.h / 2];
      const ends = (a, b) => [port(B[a], 1), b === 4 ? [out.x, out.y + out.h / 2] : port(B[b], 0)];
      const bez = (p, q, k) => { const m = (q[0] - p[0]) * 0.5, u = 1 - k; return [u * u * u * p[0] + 3 * u * u * k * (p[0] + m) + 3 * u * k * k * (q[0] - m) + k * k * k * q[0], u * u * u * p[1] + 3 * u * u * k * p[1] + 3 * u * k * k * q[1] + k * k * k * q[1]]; };
      for (const [a, b] of wires) {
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
      // the output: what the network draws
      ctx.save(); ctx.beginPath(); ctx.rect(out.x, out.y, out.w, out.h); ctx.clip();
      ctx.fillStyle = '#0c0c0c'; ctx.fillRect(out.x, out.y, out.w, out.h);
      for (let k = 0; k < 14; k++) {
        ctx.beginPath();
        for (let i = 0; i <= 30; i++) { const x = out.x + out.w * i / 30, y = out.y + out.h * (k / 13) + 10 * Math.sin(i * 0.4 + t * 1.6 + k * 0.6) + 6 * Math.sin(i * 0.17 - t + k); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        stroke(ctx, k % 4 === 0 ? HI : C('t-model'), 1.2, 0.3 + 0.5 * ((k % 4) === 0));
      }
      ctx.restore(); ctx.strokeStyle = '#555'; ctx.strokeRect(out.x + 0.5, out.y + 0.5, out.w - 1, out.h - 1);
      ctx.fillStyle = '#7a7a7a'; ctx.font = '600 10px ' + C('mono'); ctx.fillText('OUT', out.x, out.y - 8);
    },
    strip(ctx, st, t) {
      const P = cam(st, 0, 1.05, 6, [0, 0, 0], 2.2);
      ctx.beginPath();
      for (let k = 0; k < 9; k++) { const z = -2 + k * 0.5 - ((t * 0.25) % 0.5); path(ctx, P, Array.from({ length: 41 }, (_, i) => { const x = -6 + i * 0.3; return [x, 0.12 * Math.sin(x * 1.3 + t * 0.8 + z * 2), z]; })); }
      for (let i = 0; i <= 40; i++) { const x = -6 + i * 0.3; seg(ctx, P, [x, 0, -2], [x, 0, 2.5]); }
      stroke(ctx, '#ebebeb', 1, 0.14);
      ctx.beginPath(); path(ctx, P, Array.from({ length: 41 }, (_, i) => { const x = -6 + i * 0.3; return [x, 0.12 * Math.sin(x * 1.3 + t * 0.8 + 1), 0]; })); stroke(ctx, HI, 1.4, 0.8);
    },
    remote(ctx, st, t) {
      const w = st.w, h = st.h;
      const tab = { x: w * 0.12, y: h * 0.3, w: w * 0.22, h: h * 0.4 };
      const P = cam(st, -0.5 + st.px * 0.3, 0.25, 4.6, [0, H / 2, D / 2], 0.5);
      ctx.save(); ctx.translate(w * 0.2, 0); drawNet(ctx, P, 1, t, { lines: 4 }); ctx.restore();
      ctx.strokeStyle = '#ebebeb'; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4; ctx.strokeRect(tab.x, tab.y, tab.w, tab.h); ctx.globalAlpha = 1;
      for (let i = 0; i < 4; i++) { ctx.fillStyle = i === ((t * 0.8) | 0) % 4 ? HI : '#333'; ctx.fillRect(tab.x + 10, tab.y + 14 + i * (tab.h - 28) / 4, tab.w - 20, (tab.h - 28) / 4 - 6); }
      const a = [tab.x + tab.w + 6, tab.y + tab.h / 2], b = [w * 0.62, h * 0.5];
      ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); stroke(ctx, '#ebebeb', 1, 0.3); ctx.setLineDash([]);
      for (let k = 0; k < 3; k++) { const f = (t * 0.6 + k / 3) % 1; ctx.fillStyle = HI; ctx.fillRect(a[0] + (b[0] - a[0]) * f - 2, a[1] + (b[1] - a[1]) * f - 2, 4, 4); }
    },
  };

  // ---- the small drawings for each kind of content ----
  const icons = {
    pano(ctx, st, t, col) {
      const P = cam(st, t * 0.6, 0.35, 3.2, [0, 0, 0], 0.55);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI; path(ctx, P, Array.from({ length: 25 }, (_, k) => { const b = k / 24 * TAU; return [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)]; })); }
      for (const y of [-0.5, 0, 0.5]) { const r = Math.sqrt(1 - y * y); path(ctx, P, Array.from({ length: 25 }, (_, k) => { const b = k / 24 * TAU; return [Math.cos(b) * r, y, Math.sin(b) * r]; })); }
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
      const c = (t * 0.5) % 1, k = c > 0.7 ? ease((c - 0.7) / 0.3) : 0;
      ctx.strokeStyle = col; ctx.globalAlpha = 0.4; ctx.strokeRect(x + 8, y - 6, bw, bh); ctx.globalAlpha = 1;
      ctx.fillStyle = '#090909'; ctx.fillRect(x - k * w * 0.6, y, bw, bh); ctx.strokeRect(x - k * w * 0.6, y, bw, bh);
      ctx.fillStyle = col; ctx.fillRect(x - k * w * 0.6 + 8, y + 8, bw * 0.5, 3); ctx.globalAlpha = 0.5; ctx.fillRect(x - k * w * 0.6 + 8, y + 18, bw * 0.7, 2); ctx.fillRect(x - k * w * 0.6 + 8, y + 25, bw * 0.6, 2); ctx.globalAlpha = 1;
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
      const P = cam(st, 0.6 * Math.sin(t * 0.8) + 0.5, 0.35, 4, [0, H / 2, D / 2], 0.75);
      ctx.beginPath();
      for (const [s0, s1] of [[0, D], [D, D + H], [D + H, L]]) path(ctx, P, [netPoint(0, s0, 1), netPoint(1, s0, 1), netPoint(1, s1 - 1e-4, 1), netPoint(0, s1 - 1e-4, 1)], true);
      stroke(ctx, col, 1.2, 0.9);
      ctx.beginPath(); path(ctx, P, Array.from({ length: 21 }, (_, i) => netPoint(i / 20, (t * 0.4 + 0.1 * Math.sin(i * 0.6 + t * 2)) % L, 1))); stroke(ctx, '#ebebeb', 1, 0.5);
    },
    model(ctx, st, t, col) {
      const P = cam(st, t * 0.7, 0.5 + 0.2 * Math.sin(t * 0.5), 4, [0, 0, 0], 0.95);
      const v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      ctx.beginPath();
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) if (Math.abs(v[i][0] + v[j][0]) + Math.abs(v[i][1] + v[j][1]) + Math.abs(v[i][2] + v[j][2]) > 0.5) seg(ctx, P, v[i], v[j]);
      stroke(ctx, col, 1.2, 0.9);
      ctx.beginPath(); for (const a of [[-0.55, -0.55, -0.55], [0.55, -0.55, -0.55], [0.55, -0.55, 0.55], [-0.55, -0.55, 0.55]]) { seg(ctx, P, a, [a[0], -a[1], a[2]]); } stroke(ctx, '#ebebeb', 1, 0.3);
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
      const g = ctx.createLinearGradient(x, 0, x + bw, 0);
      const hue = (t * 30) % 360;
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
  for (const cv of document.querySelectorAll('canvas[data-icon]')) { const f = icons[cv.dataset.icon], col = C('t-' + cv.dataset.icon); if (f) live(cv, (ctx, st, t) => f(ctx, st, t * (1 + st.hot), col)); }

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
})();
