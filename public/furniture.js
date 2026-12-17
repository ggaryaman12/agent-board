'use strict';
// Isometric furniture and the static office background, painted once into offscreen canvases.
// Tiles are 64x32 px, z is pixels up. Local sprite coordinates have the item's (0,0) corner at pixel (0,0).
const Furniture = (function () {
  const TW = 64, TH = 32, WALL_H = 128, PAD = 6;
  const P = (x, y, z = 0) => [(x - y) * TW / 2, (x + y) * TH / 2 - z];
  const shade = Sprites.darken, tint = Sprites.lighten;

  function poly(g, pts, fill, stroke) {
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
  }
  const mat = top => ({ top, left: shade(top, 0.14), right: shade(top, 0.26), edge: 'rgba(0,0,0,.22)' });
  function box(g, x, y, z, w, d, h, c) {
    poly(g, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], c.left, c.edge);
    poly(g, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], c.right, c.edge);
    poly(g, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], c.top, c.edge);
  }
  const frontPt = (b, u, v) => P(b[0] + u * b[3], b[1] + b[4], b[2] + v * b[5]);     // point on the front (left-facing) face of a box
  const frontQuad = (b, u0, v0, u1, v1) => [frontPt(b, u0, v0), frontPt(b, u1, v0), frontPt(b, u1, v1), frontPt(b, u0, v1)];
  function disc(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); }
  function ell(g, x, y, rx, ry, fill) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); }
  function rrect(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); }

  // Make a sprite for an item of footprint w x d tiles and height h px. fn paints in local iso coordinates.
  function makeSprite(w, d, h, res, fn) {
    const minX = -d * TW / 2 - PAD, minY = -h - PAD, maxX = w * TW / 2 + PAD, maxY = (w + d) * TH / 2 + PAD;
    const c = document.createElement('canvas'); c.width = Math.ceil((maxX - minX) * res); c.height = Math.ceil((maxY - minY) * res);
    const g = c.getContext('2d'); g.scale(res, res); g.translate(-minX, -minY);
    ell(g, (w - d) * TW / 4, (w + d) * TH / 4, (w + d) * TW / 4 + 4, (w + d) * TH / 4 + 2, 'rgba(0,0,0,.14)');   // soft floor shadow
    fn(g);
    return { c, ox: minX, oy: minY, w: c.width / res, h: c.height / res };
  }

  const WOOD = '#c9a77c', WHITE = '#eef0f2', DARK = '#2b2f36';

  const builders = {
    // desk with a monitor; `accent` colours the front panel
    desk: (accent, res) => makeSprite(2, 1, 66, res, g => {
      box(g, 0.1, 0.1, 0, 0.12, 0.8, 27, mat('#7b8794')); box(g, 1.78, 0.1, 0, 0.12, 0.8, 27, mat('#7b8794'));            // legs
      box(g, 0, 0, 27, 2, 1, 3, { top: WOOD, left: shade(WOOD, 0.1), right: shade(WOOD, 0.22), edge: 'rgba(0,0,0,.25)' });
      box(g, 0.05, 0.92, 8, 1.9, 0.05, 19, { top: accent, left: shade(accent, 0.1), right: shade(accent, 0.2), edge: 'rgba(0,0,0,.2)' });   // modesty panel
      box(g, 0.95, 0.32, 30, 0.1, 0.1, 4, mat(DARK));                                                                    // monitor stand
      box(g, 0.45, 0.28, 33, 1.1, 0.07, 24, mat('#1a1d22'));                                                             // monitor
      poly(g, frontQuad([0.45, 0.28, 33, 1.1, 0.07, 24], 0.06, 0.92, 0.94, 0.08), '#0e141b');                            // dark screen
      box(g, 0.55, 0.62, 30, 0.8, 0.22, 1.5, mat('#3a3f47'));                                                            // keyboard
      box(g, 1.6, 0.55, 30, 0.14, 0.14, 4, mat('#f4f5f7'));                                                              // mug
    }),
    chair: res => makeSprite(0.8, 0.8, 30, res, g => {
      const b = P(0.4, 0.4, 0); ell(g, b[0], b[1], 11, 5.5, 'rgba(0,0,0,.28)');
      g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0], b[1] - 12); g.stroke();
      box(g, 0.1, 0.1, 12, 0.6, 0.6, 4, mat('#2d3139'));
      box(g, 0.1, 0.02, 14, 0.6, 0.08, 22, { top: '#3a3f47', left: '#262a31', right: '#1d2026', edge: 'rgba(0,0,0,.3)' });
    }),
    sofa: (color, res) => makeSprite(3, 1, 34, res, g => {
      box(g, 0, 0, 0, 3, 1, 12, mat(shade(color, 0.12)));
      box(g, 0, 0, 12, 3, 0.3, 20, mat(color));
      box(g, 0, 0.3, 12, 0.3, 0.7, 10, mat(shade(color, 0.05))); box(g, 2.7, 0.3, 12, 0.3, 0.7, 10, mat(shade(color, 0.05)));
      for (let i = 0; i < 3; i++) { box(g, 0.32 + i * 0.78, 0.3, 12, 0.74, 0.7, 4, mat(tint(color, 0.12))); }
    }),
    coffee: res => makeSprite(2, 1, 70, res, g => {
      box(g, 0, 0, 0, 2, 1, 28, mat('#8a6a4a')); box(g, 0, 0, 28, 2, 1, 2, mat('#e7e1d8'));
      box(g, 0.2, 0.2, 30, 0.7, 0.6, 22, mat('#cfd5da')); poly(g, frontQuad([0.2, 0.2, 30, 0.7, 0.6, 22], 0.2, 0.6, 0.8, 0.3), '#222');
      box(g, 1.2, 0.3, 30, 0.2, 0.2, 5, mat('#ffffff')); box(g, 1.5, 0.5, 30, 0.2, 0.2, 5, mat('#f59e0b'));
    }),
    shelf: res => makeSprite(3, 1, 86, res, g => {
      const B = [0, 0, 0, 3, 1, 84]; box(g, ...B, mat('#5c5450'));
      for (let r = 0; r < 3; r++) { for (let c = 0; c < 4; c++) { const u = 0.05 + c * 0.235, v = 0.05 + r * 0.3; poly(g, frontQuad(B, u, v + 0.25, u + 0.2, v), '#38322e'); } }
    }),
    cabinet: res => makeSprite(1.4, 1, 70, res, g => {
      const B = [0, 0, 0, 1.4, 1, 66]; box(g, ...B, mat('#9aa3ab'));
      for (let i = 0; i < 3; i++) { const v = 0.08 + i * 0.3; poly(g, frontQuad(B, 0.1, v + 0.25, 0.9, v), '#b6bec5', 'rgba(0,0,0,.2)'); const h = frontPt(B, 0.5, v + 0.13); rrect(g, h[0] - 5, h[1] - 1, 10, 2.5, 1, '#6b7280'); }
    }),
    rack: res => makeSprite(1.1, 1, 80, res, g => {
      const B = [0.05, 0.05, 0, 1, 0.9, 76]; box(g, ...B, mat('#1d2126'));
      for (let s = 0; s < 8; s++) { const v = 0.08 + s * 0.105, a = frontPt(B, 0.38, v), b = frontPt(B, 0.88, v); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    }),
    plant: res => makeSprite(0.8, 0.8, 60, res, g => {
      box(g, 0.2, 0.2, 0, 0.4, 0.4, 13, mat('#d6c3a6'));
      const p = P(0.4, 0.4, 13);
      for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + (i - 3.5) * 0.4, l = 22 + (i % 3) * 6; g.save(); g.translate(p[0], p[1]); g.rotate(a); ell(g, l / 2, 0, l / 2, 4.5, i % 2 ? '#3f8f4a' : '#58a85f'); g.restore(); }
    }),
  };

  // ---- background: floor + two walls + windows + posters ----
  const SKY = { day: ['#8ccaf2', '#e6f5ff'], night: ['#0f1a3a', '#2b3f73'] };
  function buildBackground(layout, mode, maxPixels) {
    const W = layout.width, H = layout.height;
    const minX = -H * TW / 2 - 8, maxX = W * TW / 2 + 8, minY = -WALL_H - 8, maxY = (W + H) * TH / 2 + 8;
    const res = Math.min(2, Math.sqrt(maxPixels / ((maxX - minX) * (maxY - minY))));
    const c = document.createElement('canvas'); c.width = Math.ceil((maxX - minX) * res); c.height = Math.ceil((maxY - minY) * res);
    const g = c.getContext('2d'); g.scale(res, res); g.translate(-minX, -minY);
    const night = mode === 'night';

    // floor: carpet checker in the desk zone, planks in the lounge
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) {
        const lounge = y + 1 > layout.loungeTop - 0.2;
        const base = lounge ? ((x + y) % 2 ? '#b99b78' : '#c4a681') : ((x + y) % 2 ? '#aab4c0' : '#b8c1cc');
        poly(g, [P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)], base, 'rgba(255,255,255,.08)');
      }
    }
    // corridor stripe + a rug under the lounge
    poly(g, [P(0.45, 0.3), P(1.6, 0.3), P(1.6, layout.height - 0.5), P(0.45, layout.height - 0.5)], 'rgba(255,255,255,.1)');
    // walls
    const wallTop = [P(0, 0, WALL_H), P(W, 0, WALL_H), P(W, 0, 0), P(0, 0, 0)], wallLeft = [P(0, 0, WALL_H), P(0, H, WALL_H), P(0, H, 0), P(0, 0, 0)];
    poly(g, wallTop, '#eef0f2', 'rgba(0,0,0,.1)'); poly(g, wallLeft, '#dfe3e7', 'rgba(0,0,0,.1)');
    poly(g, [P(0, 0, WALL_H), P(W, 0, WALL_H), P(W, 0, WALL_H - 7), P(0, 0, WALL_H - 7)], '#fafbfc'); poly(g, [P(0, 0, WALL_H), P(0, H, WALL_H), P(0, H, WALL_H - 7), P(0, 0, WALL_H - 7)], '#f1f3f5');
    poly(g, [P(0, 0, 8), P(W, 0, 8), P(W, 0, 0), P(0, 0, 0)], '#97a0a8'); poly(g, [P(0, 0, 8), P(0, H, 8), P(0, H, 0), P(0, 0, 0)], '#8c959d');
    // windows on the back wall, every 5 tiles
    for (let x = 1.2; x + 2.6 < W; x += 5) {
      const a = P(x, 0, 104), b = P(x, 0, 42), sky = g.createLinearGradient(a[0], a[1], b[0], b[1]); sky.addColorStop(0, SKY[mode][0]); sky.addColorStop(1, SKY[mode][1]);
      poly(g, [P(x, 0, 42), P(x + 2.6, 0, 42), P(x + 2.6, 0, 104), P(x, 0, 104)], sky, '#c3c9ce');
      for (let m = 1; m < 3; m++) { const a2 = P(x + m * 0.867, 0, 42), b2 = P(x + m * 0.867, 0, 104); g.strokeStyle = '#c3c9ce'; g.lineWidth = 2; g.beginPath(); g.moveTo(a2[0], a2[1]); g.lineTo(b2[0], b2[1]); g.stroke(); }
      if (night) { for (let s = 0; s < 6; s++) { const p = P(x + 0.3 + ((s * 37) % 20) / 10 * 1.05, 0, 55 + (s * 53) % 44); disc(g, p[0], p[1], 0.9, '#f8fafc'); } }
      else { const p = P(x + 0.9, 0, 78); ell(g, p[0], p[1], 15, 5, 'rgba(255,255,255,.9)'); ell(g, p[0] + 8, p[1] - 3, 9, 4, 'rgba(255,255,255,.9)'); }
    }
    // posters on the left wall
    for (let y = 2.5; y + 1.8 < H; y += 6) {
      poly(g, [P(0, y, 100), P(0, y + 1.8, 100), P(0, y + 1.8, 56), P(0, y, 56)], '#1f2937', '#374151');
      const hue = Math.round((y * 47) % 360);
      poly(g, [P(0, y + 0.15, 92), P(0, y + 1.65, 92), P(0, y + 1.65, 64), P(0, y + 0.15, 64)], `hsl(${hue},55%,${night ? 28 : 55}%)`);
    }
    return { c, ox: minX, oy: minY, w: c.width / res, h: c.height / res, res };
  }

  return { P, TW, TH, WALL_H, builders, buildBackground, frontQuad, frontPt };
}());
