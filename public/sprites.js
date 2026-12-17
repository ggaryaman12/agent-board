'use strict';
// Pixel-art character sprites, drawn once into small offscreen canvases and reused every frame.
const Sprites = (function () {
  const GW = 14, GH = 24, SCALE = 3;                 // logical pixel grid and upscale factor
  const SKIN = ['#f1c9a0', '#e0ac82', '#c68a62', '#8d5a3b'], HAIR = ['#2b1d16', '#6b4423', '#c9a24a', '#a33b2a', '#1f2937'];

  const hex = h => { if (h[0] === 'r') { return h.match(/\d+/g).slice(0, 3).map(Number); } const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const mix = (h, t, a) => { const c = hex(h), d = hex(t); return `rgb(${c.map((v, i) => Math.round(v + (d[i] - v) * a)).join(',')})`; };
  const lighten = (h, a) => mix(h, '#ffffff', a), darken = (h, a) => mix(h, '#000000', a);
  const seedOf = s => { let h = 3; for (let i = 0; i < s.length; i++) { h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; } return Math.abs(h); };

  // ---- one pose of one character on the 14x24 grid; g is the 2D context ----
  function paint(g, kind, color, pose, frame, look) {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const seated = pose === 'sit', asleep = pose === 'sleep';
    const dy = seated ? 3 : asleep ? 4 : 0;           // seated / slumped characters are lower
    const bob = pose === 'walk' && (frame === 1 || frame === 3) ? -1 : 0;
    const shirt = color, shirtDark = darken(color, 0.25), shade = 'rgba(0,0,0,0.18)';

    if (kind === 'ghost') {
      const body = lighten(color, 0.55), edge = color, y0 = 3 + dy + bob;
      px(4, y0, 6, 1, body); px(3, y0 + 1, 8, 1, body); px(2, y0 + 2, 10, 12, body);
      px(2, y0 + 2, 1, 12, edge); px(11, y0 + 2, 1, 12, edge); px(4, y0, 6, 1, edge); px(3, y0 + 1, 1, 1, edge); px(10, y0 + 1, 1, 1, edge);
      for (let i = 0; i < 5; i++) { const up = (i + (pose === 'walk' ? frame : 0)) % 2; px(2 + i * 2, y0 + 14, 2, up ? 1 : 2, body); px(2 + i * 2, y0 + 14, 1, up ? 1 : 2, edge); }
      if (seated) { px(2, y0 + 5, 10, 3, body); return; }                      // back of the head, no face
      const ex = look.dir > 0 ? 1 : 0;
      if (asleep) { px(4 + ex, y0 + 5, 2, 1, '#1f2937'); px(8 + ex, y0 + 5, 2, 1, '#1f2937'); px(6 + ex, y0 + 8, 2, 1, '#1f2937'); }
      else { px(4 + ex, y0 + 4, 2, 3, '#1f2937'); px(8 + ex, y0 + 4, 2, 3, '#1f2937'); px(4 + ex, y0 + 4, 1, 1, '#fff'); px(8 + ex, y0 + 4, 1, 1, '#fff'); px(6 + ex, y0 + 8, 2, 1, '#1f2937'); }
      px(2, y0 + 12, 10, 2, shade);
      return;
    }

    if (kind === 'robot') {
      const metal = '#cbd5e1', metalDark = '#94a3b8', top = 2 + dy + bob;
      px(6, top - 2, 2, 2, metalDark); px(6, top - 3, 2, 1, color);                                  // antenna
      px(3, top, 8, 7, metal); px(3, top + 6, 8, 1, metalDark);                                      // head
      if (seated) { px(4, top + 1, 6, 4, metalDark); }
      else { px(4, top + 2, 6, 3, '#111827'); const eye = asleep ? '#475569' : lighten(color, 0.4);
        px(look.dir > 0 ? 6 : 5, top + 3, 1, 1, eye); px(look.dir > 0 ? 8 : 7, top + 3, 1, 1, eye); }
      px(3, top + 7, 8, 7, shirt); px(3, top + 7, 8, 1, lighten(color, 0.3)); px(5, top + 9, 4, 3, shirtDark); px(6, top + 10, 2, 1, lighten(color, 0.5));
      px(1, top + 7, 2, 6, metalDark); px(11, top + 7, 2, 6, metalDark);
      if (!seated && !asleep) { legs(px, top + 14, frame, pose, '#475569'); }
      else { px(3, top + 14, 8, 2, '#475569'); }
      return;
    }

    // human
    const sk = SKIN[look.skin], hr = HAIR[look.hair], top = 2 + dy + bob;
    px(4, top, 6, 7, sk);
    px(3, top - 1, 8, 3, hr); px(3, top + 1, 1, 3, hr); px(10, top + 1, 1, 3, hr);
    if (seated) { px(3, top, 8, 7, hr); px(4, top + 6, 6, 1, sk); }
    else {
      const fx = look.dir > 0 ? 1 : 0;
      if (asleep) { px(5 + fx, top + 4, 2, 1, '#3b2f2a'); px(8 + fx, top + 4, 1, 1, '#3b2f2a'); }
      else { px(5 + fx, top + 4, 1, 2, '#1f2937'); px(8 + fx, top + 4, 1, 2, '#1f2937'); }
    }
    px(3, top + 7, 8, 7, shirt); px(3, top + 7, 8, 1, lighten(color, 0.25)); px(3, top + 13, 8, 1, shirtDark);
    const armUp = seated && frame === 1;
    px(1, top + 7 + (armUp ? 1 : 0), 2, 6 - (seated ? 2 : 0), shirtDark); px(11, top + 7 + (armUp ? 0 : 1), 2, 6 - (seated ? 2 : 0), shirtDark);
    px(1, top + 12 - (seated ? 2 : 0), 2, 1, sk); px(11, top + 12 - (seated ? 2 : 0), 2, 1, sk);
    if (!seated && !asleep) { legs(px, top + 14, frame, pose, '#2b3340'); } else { px(4, top + 14, 6, 2, '#2b3340'); px(4, top + 16, 2, 1, '#111'); px(8, top + 16, 2, 1, '#111'); }
  }

  function legs(px, y, frame, pose, c) {
    const a = pose === 'walk' ? [0, -1, 0, 1][frame] : 0;
    px(4, y, 2, 6 + (a < 0 ? -1 : 0), c); px(8, y, 2, 6 + (a > 0 ? -1 : 0), c);
    px(4 + (a > 0 ? -1 : 0), y + 6 + (a < 0 ? -1 : 0), 3, 1, '#111'); px(8 + (a < 0 ? 1 : 0), y + 6 + (a > 0 ? -1 : 0), 3, 1, '#111');
  }

  function render(kind, color, pose, frame, look) {
    const c = document.createElement('canvas'); c.width = GW * SCALE; c.height = GH * SCALE;
    const small = document.createElement('canvas'); small.width = GW; small.height = GH;
    const g = small.getContext('2d'); paint(g, kind, color, pose, frame, look);
    const t = c.getContext('2d'); t.imageSmoothingEnabled = false; t.drawImage(small, 0, 0, c.width, c.height);
    return c;
  }

  // All frames of one character. `face` is +1 (looking right) or -1 (looking left).
  function buildSet(agent) {
    const s = seedOf(agent.id), set = { stand: [], walk: [], sit: [], sleep: [], w: GW * SCALE, h: GH * SCALE };
    [1, -1].forEach((dir, di) => {
      const look = { dir, skin: s % 4, hair: (s >> 3) % 5 };
      set.stand[di] = render(agent.kind, agent.color, 'stand', 0, look);
      set.sleep[di] = render(agent.kind, agent.color, 'sleep', 0, look);
      set.walk[di] = [0, 1, 2, 3].map(f => render(agent.kind, agent.color, 'walk', f, look));
    });
    const back = { dir: 1, skin: s % 4, hair: (s >> 3) % 5 };
    set.sit = [render(agent.kind, agent.color, 'sit', 0, back), render(agent.kind, agent.color, 'sit', 1, back)];
    return set;
  }

  // ---- cached text sprites: labels and speech bubbles ----
  const textCache = new Map(), TEXT_CACHE_MAX = 400;
  function textSprite(text, fg, bg, bold) {
    const key = `${fg}|${bg}|${bold ? 1 : 0}|${text}`;
    let c = textCache.get(key);
    if (c) { return c; }
    const font = `${bold ? 650 : 500} 11px ui-sans-serif, -apple-system, "Segoe UI", sans-serif`;
    const m = document.createElement('canvas').getContext('2d'); m.font = font;
    const pad = 6, w = Math.ceil(m.measureText(text).width) + pad * 2, h = 17, r = 2;
    c = document.createElement('canvas'); c.width = w * r; c.height = h * r;
    const g = c.getContext('2d'); g.scale(r, r);
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 8); g.fill();
    g.font = font; g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(text, pad, h / 2 + 0.5);
    c.logicalW = w; c.logicalH = h;
    if (textCache.size >= TEXT_CACHE_MAX) { textCache.delete(textCache.keys().next().value); }
    textCache.set(key, c);
    return c;
  }

  const ICONS = { folder: (g, c) => { g.fillStyle = darken(c, 0.2); g.fillRect(0, 2, 12, 9); g.fillStyle = c; g.fillRect(0, 0, 6, 3); g.fillRect(0, 3, 12, 8); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(1, 4, 10, 1); } };
  const iconCache = new Map();
  function icon(name, color) {
    const key = name + color; let c = iconCache.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = 12; c.height = 11; ICONS[name](c.getContext('2d'), color); iconCache.set(key, c); }
    return c;
  }

  return { buildSet, textSprite, icon, lighten, darken, mix, GW, GH, SCALE };
}());
