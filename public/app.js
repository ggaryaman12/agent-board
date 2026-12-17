'use strict';
// Rendering, camera, data stream and side panel. One canvas, one requestAnimationFrame loop.
(function () {
  const { P, TW } = Furniture;
  const MAX_BG_PIXELS = 14e6, MAX_DPR = 2, SIDE_W = 340, MIN_NAME_ZOOM = 0.55, MAX_ZOOM = 4;
  const T_DESK = 0, T_CHAIR = 1, T_ITEM = 2, T_CHAR = 3, T_RACK = 4, T_SHELF = 5, T_CAB = 6;
  const SHADOW_W = 30, SHADOW_H = 12;

  const cv = document.getElementById('c'), g = cv.getContext('2d');
  const $ = id => document.getElementById(id);
  const cam = { zoom: 1, fit: 1, x: 0, y: 0, s: 1, tx: 0, ty: 0 };      // s = zoom * dpr; tx, ty = world origin on the canvas
  let dpr = 1, vw = 1, vh = 1;
  let world = null, sim = null, state = null, list = [], bg = null, bgNight = null, themeMode = localStorage.getItem('board-theme') || 'auto', nightMix = 0;
  let hovered = null, pinned = null, cardVersion = 0, cardDrawn = '';

  // ---------- helpers ----------
  const hm = iso => (iso ? new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '?');
  const shadowSprite = (() => { const c = document.createElement('canvas'); c.width = SHADOW_W * 2; c.height = SHADOW_H * 2; const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(SHADOW_W, SHADOW_H, SHADOW_W - 2, SHADOW_H - 2, 0, 0, 7); x.fill(); return c; })();
  const isNight = () => (themeMode === 'night' ? true : themeMode === 'day' ? false : (new Date().getHours() >= 19 || new Date().getHours() < 6));
  const skew = (wx, wy) => g.setTransform(cam.s, cam.s * 0.5, 0, cam.s, cam.tx + wx * cam.s, cam.ty + wy * cam.s);   // front-left face of an iso box
  const flat = () => g.setTransform(cam.s, 0, 0, cam.s, cam.tx, cam.ty);

  // ---------- world construction ----------
  function buildWorld(agents) {
    const layout = OfficeLayout.buildLayout(agents.length), res = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    list = [];
    const B = Furniture.builders, deskSprites = new Map();
    const chairSpr = B.chair(res);
    const add = (type, spr, x, y, key, extra) => { const e = { type, spr, wx: P(x, y)[0] + spr.ox, wy: P(x, y)[1] + spr.oy, key, c: null, x, y, w: spr.w, h: spr.h, ...extra }; list.push(e); return e; };
    const sprs = { sofa: B.sofa('#3d8c95', res), coffee: B.coffee(res), shelf: B.shelf(res), cabinet: B.cabinet(res), rack: B.rack(res), plant: B.plant(res) };

    sim = Sim.create(layout, agents, { bubble: t => Sprites.textSprite(t, '#111827', 'rgba(255,255,255,.96)', false), toast: showPushToast, feed: addFeed });
    sim.chars.forEach((c, i) => {
      c.set = Sprites.buildSet(c.agent);
      c.nameSprite = Sprites.textSprite(c.agent.name, '#f8fafc', 'rgba(15,21,19,.82)', true);
      const d = c.desk;
      let ds = deskSprites.get(c.agent.color); if (!ds) { ds = B.desk(c.agent.color, res); deskSprites.set(c.agent.color, ds); }
      add(T_DESK, ds, d.x, d.y, d.x + 1 + d.y + 1, { char: c, sx: P(d.x, d.y + 0.35)[0], sy: P(d.x, d.y + 0.35)[1] });
      add(T_CHAIR, chairSpr, d.seat.x - 0.4, d.seat.y - 0.4, d.seat.x + d.seat.y - 0.05);
      list.push({ type: T_CHAR, c, key: 0, wx: 0, wy: 0, w: 0, h: 0 });
    });
    layout.items.forEach(it => {
      const key = it.x + it.w / 2 + it.y + it.d;
      if (it.type === 'rack') { const e = add(T_RACK, sprs.rack, it.x, it.y, key, { idx: it.x }); e.leds = []; for (let s = 0; s < 8; s++) { const p = P(it.x + 0.05 + 0.2, it.y + 0.95, (0.08 + s * 0.105) * 76); e.leds.push(p[0], p[1]); } it.entry = e; }
      else if (it.type === 'shelf') { const b = P(it.x, it.y + 1); add(T_SHELF, sprs.shelf, it.x, it.y, key, { bx: b[0], by: b[1], capX: P(it.x + 1.5, it.y + 0.5)[0], capY: P(it.x + 1.5, it.y + 0.5)[1] - 112 }); }
      else if (it.type === 'cabinet') { add(T_CAB, sprs.cabinet, it.x, it.y, key, { capX: P(it.x + 0.7, it.y + 0.5)[0], capY: P(it.x + 0.7, it.y + 0.5)[1] - 96 }); }
      else { add(T_ITEM, sprs[it.type], it.x, it.y, key); }
    });
    layout.decor.forEach(it => add(T_ITEM, sprs.plant, it.x, it.y, it.x + it.w / 2 + it.y + it.d));

    const maxPixels = MAX_BG_PIXELS;
    bg = Furniture.buildBackground(layout, 'day', maxPixels); bgNight = null;
    world = { layout, bounds: { x: bg.ox, y: bg.oy, w: bg.w, h: bg.h } };
    fitCamera();
    hovered = pinned = null;
  }

  function nightBackground() { if (!bgNight && world) { bgNight = Furniture.buildBackground(world.layout, 'night', MAX_BG_PIXELS); } return bgNight; }

  // ---------- camera ----------
  function sideWidth() { return vw > 900 ? SIDE_W : 0; }
  function fitCamera() {
    if (!world) { return; }
    const b = world.bounds, availW = vw - sideWidth() - 20, availH = vh - 20;
    cam.fit = Math.min(availW / b.w, availH / b.h);
    cam.zoom = cam.fit;
    cam.x = b.x + b.w / 2 + sideWidth() / 2 / cam.zoom; cam.y = b.y + b.h / 2 + 10;
    updateMatrix();
  }
  function updateMatrix() {
    cam.s = cam.zoom * dpr; cam.tx = cv.width / 2 - cam.x * cam.s; cam.ty = cv.height / 2 - cam.y * cam.s;
  }
  function clampCam() {
    if (!world) { return; }
    const b = world.bounds;
    cam.x = Math.min(b.x + b.w, Math.max(b.x, cam.x)); cam.y = Math.min(b.y + b.h, Math.max(b.y, cam.y));
    cam.zoom = Math.min(MAX_ZOOM, Math.max(cam.fit * 0.4, cam.zoom));
  }
  function zoomAt(px, py, factor) {              // px, py: CSS pixels
    const wx = (px * dpr - cam.tx) / cam.s, wy = (py * dpr - cam.ty) / cam.s;
    cam.zoom = Math.min(MAX_ZOOM, Math.max(cam.fit * 0.4, cam.zoom * factor)); cam.s = cam.zoom * dpr;
    cam.x = wx - (px * dpr - cv.width / 2) / cam.s; cam.y = wy - (py * dpr - cv.height / 2) / cam.s;
    clampCam(); updateMatrix();
  }

  function resize() {
    dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1); vw = window.innerWidth; vh = window.innerHeight;
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    const wasFit = Math.abs(cam.zoom - cam.fit) < 1e-6;
    if (world) { const b = world.bounds, f = Math.min((vw - sideWidth() - 20) / b.w, (vh - 20) / b.h); cam.fit = f; if (wasFit) { fitCamera(); } }
    updateMatrix();
  }

  // ---------- pointer input: drag, wheel, pinch, hover, tap ----------
  const pointers = new Map(); let dragMoved = 0, pinchDist = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragMoved = 0; if (pointers.size === 2) { pinchDist = pinchSpan(); } cv.classList.add('drag'); });
  cv.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p) { hover(e.clientX, e.clientY); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; dragMoved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 1) { cam.x -= dx * dpr / cam.s; cam.y -= dy * dpr / cam.s; clampCam(); updateMatrix(); }
    else if (pointers.size === 2) { const d = pinchSpan(), mid = pinchMid(); if (pinchDist) { zoomAt(mid.x, mid.y, d / pinchDist); } pinchDist = d; }
  });
  const endPointer = e => {
    const had = pointers.delete(e.pointerId);
    if (!pointers.size) { cv.classList.remove('drag'); }
    if (had && e.type === 'pointerup' && dragMoved < 8 && !pointers.size) { pinned = pick(e.clientX, e.clientY); hovered = pinned; }
  };
  cv.addEventListener('pointerup', endPointer); cv.addEventListener('pointercancel', endPointer);
  cv.addEventListener('pointerleave', () => { if (!pinned) { hovered = null; } });
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  cv.addEventListener('dblclick', fitCamera);
  function pinchSpan() { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
  function pinchMid() { const [a, b] = [...pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

  function pick(cx, cy) {
    if (!sim) { return null; }
    let best = null, bd = 30 * 30;
    for (let i = 0; i < sim.chars.length; i++) {
      const c = sim.chars[i], sx = ((c.x - c.y) * TW / 2 * cam.s + cam.tx) / dpr, sy = (((c.x + c.y) * 16 - 34) * cam.s + cam.ty) / dpr;
      const d = (sx - cx) * (sx - cx) + (sy - cy) * (sy - cy);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function hover(cx, cy) { if (!pinned) { hovered = pick(cx, cy); } }

  // ---------- drawing ----------
  function drawSprite(s, wx, wy, w, h) { g.drawImage(s.c || s, wx, wy, w, h); }

  function drawFrame(T) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    if (!world) { return; }
    flat(); g.imageSmoothingEnabled = true;
    g.drawImage(bg.c, bg.ox, bg.oy, bg.w, bg.h);
    if (nightMix > 0.01) { const n = nightBackground(); g.globalAlpha = nightMix; g.drawImage(n.c, n.ox, n.oy, n.w, n.h); g.globalAlpha = 1; }

    // viewport in world px (for culling)
    const x0 = -cam.tx / cam.s - 60, y0 = -cam.ty / cam.s - 120, x1 = (cv.width - cam.tx) / cam.s + 60, y1 = (cv.height - cam.ty) / cam.s + 60;

    for (let i = 0; i < list.length; i++) { const e = list[i]; if (e.type === T_CHAR) { e.key = e.c.key + 0.001; } }
    for (let i = 1; i < list.length; i++) {                       // insertion sort: the list is nearly sorted every frame
      const e = list[i]; let j = i - 1;
      while (j >= 0 && list[j].key > e.key) { list[j + 1] = list[j]; j--; }
      list[j + 1] = e;
    }
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.type === T_CHAR) { drawChar(e.c, T, x0, y0, x1, y1); continue; }
      if (e.wx > x1 || e.wx + e.w < x0 || e.wy > y1 || e.wy + e.h < y0) { continue; }
      g.drawImage(e.spr.c, e.wx, e.wy, e.w, e.h);
      if (e.type === T_DESK) { drawScreen(e, T); } else if (e.type === T_RACK) { drawLeds(e, T); } else if (e.type === T_SHELF) { drawShelf(e); }
    }
    drawEffects(T);
    drawLabels(T, x0, y0, x1, y1);
    if (nightMix > 0.01) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(110,125,200,${0.42 * nightMix})`; g.fillRect(0, 0, cv.width, cv.height); g.globalCompositeOperation = 'source-over'; }
  }

  const LINE_W = [14, 22, 9, 26, 17, 12, 24, 18, 8, 21, 15, 27, 11, 19, 23, 10];
  function drawScreen(e, T) {
    const c = e.char, working = c.state === 'working' && c.pose === 'sit' && !c.moving;
    skew(e.sx, e.sy);
    const ox = 16.5, oy = -55, w = 31;
    if (!working) { g.fillStyle = 'rgba(148,163,184,.18)'; g.fillRect(ox + 2, oy + 4, 12, 1.5); g.fillRect(ox + 2, oy + 8, 18, 1.5); flat(); return; }
    const off = Math.floor(T * 2.5), glow = c.agent.color;
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(ox, oy, w, 20);
    for (let i = 0; i < 6; i++) {
      const k = (i + off) & 15, indent = (k % 3) * 3;
      g.fillStyle = k % 4 === 0 ? '#e5e7eb' : k % 4 === 1 ? glow : k % 4 === 2 ? '#93c5fd' : '#fca5a5';
      g.fillRect(ox + 2 + indent, oy + 2.5 + i * 3, Math.min(w - 4 - indent, LINE_W[k]), 1.6);
    }
    flat();
  }
  function drawLeds(e, T) {
    for (let s = 0; s < 8; s++) {
      const on = Math.sin(T * (2.5 + (e.idx % 3)) + s * 1.7) > 0.1;
      g.fillStyle = on ? (s % 3 ? '#22c55e' : '#60a5fa') : '#1f3b2c'; g.fillRect(e.leds[s * 2] - 1.5, e.leds[s * 2 + 1] - 1.5, 3, 2);
    }
  }
  function drawShelf(e) {
    const colors = e.todoColors; if (!colors) { return; }
    skew(e.bx, e.by);
    for (let n = 0; n < colors.length; n++) {
      const col = n % 4, row = (n / 4) | 0, u = 0.05 + col * 0.235, v = 0.05 + row * 0.3;
      g.fillStyle = colors[n]; g.fillRect(u * 96 + 2, -(v + 0.25) * 84 + 4, 15, 13);
    }
    flat();
  }

  function drawChar(c, T, x0, y0, x1, y1) {
    const wx = (c.x - c.y) * TW / 2, wy = (c.x + c.y) * 16, set = c.set;
    if (wx < x0 || wx > x1 || wy < y0 || wy > y1 + 40) { return; }
    const di = c.face > 0 ? 0 : 1;
    let spr = set.stand[di], lift = 0;
    if (c.pose === 'walk') { spr = set.walk[di][(T * 9 + c.index) & 3]; }
    else if (c.pose === 'sit') { spr = set.sit[c.typing ? ((T * 4) & 1) : 0]; lift = 9; }
    else if (c.pose === 'sleep') { spr = set.sleep[di]; lift = c.bias > 0 ? 13 : 9; }
    else if (c.agent.kind === 'ghost') { lift = 3 + Math.sin(T * 3 + c.index) * 1.5; }
    if (c.agent.kind === 'ghost' && c.pose === 'walk') { lift = 3 + Math.sin(T * 6 + c.index); }
    if (c.pose !== 'sit' && !(c.pose === 'sleep')) { g.drawImage(shadowSprite, wx - SHADOW_W / 2, wy - SHADOW_H / 2 + 2, SHADOW_W, SHADOW_H); }
    g.imageSmoothingEnabled = false;
    g.drawImage(spr, wx - set.w / 2, wy - set.h + 2 - lift, set.w, set.h);
    g.imageSmoothingEnabled = true;
    if (c.carryIcon) { g.drawImage(c.carryIcon, wx - 6, wy - set.h - 8 - lift, 12, 11); }
  }

  function drawEffects(T) {
    const pts = sim.particles;
    g.font = '700 10px ui-monospace, Menlo, monospace'; g.textAlign = 'center';
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (!p.on) { continue; }
      const age = (T - p.t0) / p.life; g.globalAlpha = age < 0.2 ? age / 0.2 : 1 - (age - 0.2) / 0.8;
      g.fillStyle = p.color; g.fillText(p.glyph, (p.x - p.y) * TW / 2, (p.x + p.y) * 16 - p.z);
    }
    g.globalAlpha = 1; g.textAlign = 'left';
    for (let i = 0; i < sim.beams.length; i++) {
      const b = sim.beams[i]; if (!b.on) { continue; }
      const age = (T - b.t0) / 1.6, x = (b.x - b.y) * TW / 2, y = (b.x + b.y) * 16 - 80;
      g.globalAlpha = (1 - age) * 0.8; g.fillStyle = b.color; g.fillRect(x - 3, y - age * 300, 6, 300 * Math.min(1, age + 0.2));
      g.globalAlpha = (1 - age); g.fillStyle = '#fff'; g.fillRect(x - 1, y - age * 300, 2, 300 * Math.min(1, age + 0.2));
    }
    g.globalAlpha = 1;
    for (let i = 0; i < sim.flyers.length; i++) {
      const f = sim.flyers[i]; if (!f.on) { continue; }
      const t = (T - f.t0) / f.dur, e = t * t * (3 - 2 * t);
      const ax = (f.ax - f.ay) * TW / 2, ay = (f.ax + f.ay) * 16 - 40, bx = (f.bx - f.by) * TW / 2, by = (f.bx + f.by) * 16 - 40;
      g.drawImage(f.icon, ax + (bx - ax) * e - 8, ay + (by - ay) * e - Math.sin(t * Math.PI) * 50 - 8, 16, 15);
    }
  }

  function drawLabels(T, x0, y0, x1, y1) {
    const zoom = cam.zoom, many = sim.chars.length > 14, show = zoom >= MIN_NAME_ZOOM;
    for (let i = 0; i < sim.chars.length; i++) {
      const c = sim.chars[i], wx = (c.x - c.y) * TW / 2, wy = (c.x + c.y) * 16;
      if (wx < x0 || wx > x1 || wy < y0 || wy > y1 + 60) { continue; }
      const top = wy - c.set.h - (c.pose === 'sit' ? 0 : 6);
      const isHot = c === hovered;
      if (show && (isHot || !many || zoom >= 1.1)) { const n = c.nameSprite; g.drawImage(n, wx - n.logicalW / 2, top - 10, n.logicalW, n.logicalH); }
      if (c.bubbleSprite && (show || isHot)) { const b = c.bubbleSprite; g.drawImage(b, wx - b.logicalW / 2, top - 30, b.logicalW, b.logicalH); }
      if (c.state === 'working' && c.pose === 'sit' && c.task && show && (!many || zoom >= 1.1 || isHot)) {
        if (c.labelText !== c.task) { c.labelText = c.task; c.labelSprite = Sprites.textSprite('▶ ' + c.task.slice(0, 36), c.agent.color === '#000000' ? '#fff' : Sprites.lighten(c.agent.color, 0.7), 'rgba(15,21,19,.85)', true); }
        const l = c.labelSprite, dx = c.desk.x + 1, dy = c.desk.y + 0.5;
        g.drawImage(l, (dx - dy) * TW / 2 - l.logicalW / 2, (dx + dy) * 16 - 92, l.logicalW, l.logicalH);
      }
    }
    if (show) {
      for (let i = 0; i < list.length; i++) { const e = list[i]; if (e.caption) { g.drawImage(e.caption, e.capX - e.caption.logicalW / 2, e.capY, e.caption.logicalW, e.caption.logicalH); } }
    }
  }

  // ---------- main loop ----------
  let last = 0, frames = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ts - last) / 1000 || 0); last = ts;
    if (sim) {
      sim.update(dt);
      const target = isNight() ? 1 : 0; nightMix += (target - nightMix) * Math.min(1, dt * 2); if (Math.abs(target - nightMix) < 0.005) { nightMix = target; }
      drawFrame(sim.T);
      if ((frames++ & 7) === 0) { updateCard(); }
    }
  }
  document.addEventListener('visibilitychange', () => { last = performance.now(); if (document.hidden) { closeStream(); stopDemo(); } else { resume(); } });

  // ---------- panel, card, toast, feed ----------
  const rows = new Map();
  function renderPanel(s) {
    $('boardTitle').textContent = s.title; document.title = s.title;
    const host = $('agents');
    if (rows.size !== s.agents.length) {
      host.textContent = ''; rows.clear();
      s.agents.forEach(a => {
        const el = document.createElement('div'); el.className = 'agent';
        const dot = document.createElement('i'), name = document.createElement('b'), pill = document.createElement('span'), small = document.createElement('small');
        dot.style.background = a.color; name.textContent = a.name; pill.className = 'pill'; el.append(dot, name, pill, small); host.append(el);
        rows.set(a.id, { pill, small });
      });
    }
    s.agents.forEach(a => {
      const r = rows.get(a.id); if (!r) { return; }
      if (r.pill.dataset.v !== a.state) { r.pill.dataset.v = a.state; r.pill.className = `pill ${a.state}`; r.pill.textContent = a.state; }
      const t = a.state === 'working' ? a.task || 'working' : a.state === 'resting' ? 'out of usage' : '';
      if (r.small.textContent !== t) { r.small.textContent = t; r.small.hidden = !t; }
    });
    const counts = $('counts'), n = st => s.tasks.filter(t => t.status === st).length;
    if (!counts.children.length) { ['To do', 'Doing', 'Review', 'Done'].forEach(l => { const d = document.createElement('div'), b = document.createElement('strong'), sp = document.createElement('span'); sp.textContent = l; d.append(b, sp); counts.append(d); }); }
    ['todo', 'doing', 'review', 'done'].forEach((st, i) => { counts.children[i].firstChild.textContent = n(st); });
    $('status').textContent = `${mode === 'demo' ? 'demo (simulated)' : 'live'} · ${s.agents.filter(a => a.state === 'working').length} working · ${s.agents.length} agents`;
  }

  function addFeed(agent, text) {
    const ul = $('feed'), li = document.createElement('li'), t = document.createElement('span'), b = document.createElement('b'), em = document.createElement('em');
    t.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); em.textContent = agent.name; em.style.color = Sprites.lighten(agent.color, 0.45);
    b.append(em, ` ${text}`); li.append(t, b); ul.prepend(li); while (ul.children.length > 40) { ul.lastChild.remove(); }
  }
  let toastTimer = 0;
  function showPushToast(agent, ev) {
    const el = $('toast'); el.textContent = ''; const b = document.createElement('b'); b.textContent = agent.name; b.style.color = Sprites.lighten(agent.color, 0.45);
    el.append(b, ` ${ev.type === 'commit' ? 'committed' : 'pushed'}: ${ev.text}`); el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
  }

  const card = $('card'); let cardEls = null;
  function buildCard() {
    const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) { e.className = cls; } return e; };
    const h3 = mk('h3'), name = mk('span'), pill = mk('span', 'pill'), p = mk('p'), bars = [mk('div', 'bar'), mk('div', 'bar')], note = mk('p');
    h3.append(name, pill);
    bars.forEach(b => { const top = mk('span'), l = mk('span'), r = mk('span'), track = mk('div'), fill = mk('i'); top.append(l, r); track.append(fill); b.append(top, track); b.parts = { l, r, fill }; });
    card.append(h3, p, bars[0], bars[1], note); cardEls = { name, pill, p, bars, note };
  }
  function setBar(bar, label, w) {
    bar.hidden = !w; if (!w) { return; }
    const left = Math.max(0, Math.round(100 - w.usedPercent));
    bar.parts.l.textContent = `${label}: ${left}% left`; bar.parts.r.textContent = w.resetsAt ? `resets ${hm(w.resetsAt)}` : '';
    bar.parts.fill.style.width = `${left}%`; bar.className = `bar${left === 0 ? ' out' : left < 20 ? ' low' : ''}`;
  }
  function updateCard() {
    const c = hovered;
    if (!c) { card.classList.remove('show'); cardDrawn = ''; return; }
    if (!cardEls) { buildCard(); }
    const sig = `${c.id}|${c.state}|${c.task}|${cardVersion}`;
    if (sig !== cardDrawn) {
      cardDrawn = sig; cardEls.name.textContent = c.agent.name; cardEls.pill.textContent = c.state; cardEls.pill.className = `pill ${c.state}`;
      cardEls.p.textContent = c.state === 'working' ? c.task || 'working' : c.state === 'resting' ? 'Out of usage: sleeping until the limit resets.' : 'Free: wandering the office.';
      const l = c.limits; setBar(cardEls.bars[0], '5-hour', l && l.fiveHour); setBar(cardEls.bars[1], 'Week', l && l.week);
      cardEls.note.textContent = l ? '' : 'Usage limits are not reported by this tool.'; cardEls.note.hidden = !!l;
    }
    const sx = ((c.x - c.y) * TW / 2 * cam.s + cam.tx) / dpr, sy = (((c.x + c.y) * 16) * cam.s + cam.ty) / dpr;
    const left = Math.max(8, Math.min(vw - 250, sx + 24)), top = Math.max(8, Math.min(vh - card.offsetHeight - 8, sy - 80));
    card.style.left = `${left}px`; card.style.top = `${top}px`; card.classList.add('show');
  }

  // ---------- data: server stream (SSE, polling fallback, backoff) or the in-browser demo ----------
  let mode = 'live', demo = null, demoTimer = 0;
  let es = null, retryMs = 1000, retryTimer = 0, firstState = true;
  function onState(s) {
    const ids = s.agents.map(a => a.id).join(',');
    if (!world || world.ids !== ids) { buildWorld(s.agents); world.ids = ids; rows.clear(); $('agents').textContent = ''; }
    state = s; sim.apply(s); renderPanel(s); refreshStatic(s); cardVersion++;
    if (firstState) { firstState = false; addFeed({ name: 'Office', color: '#94a3b8' }, 'is open'); }
  }
  // captions and shelf folders only change with the data, so they are rebuilt here and not every frame
  function refreshStatic(s) {
    const count = st => s.tasks.filter(t => t.status === st).length, byId = sim.byId;
    const todo = s.tasks.filter(t => t.status === 'todo').slice(0, 12).map(t => { const c = byId.get(t.agent); return c ? c.agent.color : '#94a3b8'; });
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.type === T_SHELF) { e.todoColors = todo; e.caption = Sprites.textSprite(`TO DO · ${count('todo')}`, '#f8fafc', 'rgba(15,21,19,.78)', true); }
      else if (e.type === T_CAB) { e.caption = Sprites.textSprite(`DONE · ${count('done')}`, '#f8fafc', 'rgba(15,21,19,.78)', true); }
    }
  }
  function closeStream() { if (es) { es.close(); es = null; } clearTimeout(retryTimer); }
  function openStream() {
    closeStream(); if (document.hidden || typeof EventSource === 'undefined') { return; }
    es = new EventSource('api/events');
    es.onmessage = e => { retryMs = 1000; try { onState(JSON.parse(e.data)); } catch (err) { /* bad frame: ignore */ } };
    es.onerror = () => {
      closeStream(); $('status').textContent = 'reconnecting…';
      fetch('api/state', { cache: 'no-store' }).then(r => r.json()).then(onState).catch(() => {});      // keep the page fresh while the stream is down
      retryTimer = setTimeout(openStream, retryMs); retryMs = Math.min(30000, retryMs * 2);
    };
  }

  // Browser-only demo: the same simulated agents as the server's demo adapter (public/demo-core.js), no server needed.
  const DEMO_POLL_MS = 1500;
  function startDemo(n, scale) {
    closeStream(); stopDemo(); mode = 'demo'; demo = DemoCore.createDemo(n, { scale });
    $('hint').textContent = 'Simulated agents (no server). Add ?demo=50 to change the count · drag to move · scroll or pinch to zoom';
    demoTick(); demoTimer = setInterval(demoTick, DEMO_POLL_MS);
  }
  function demoTick() { onState(demo.poll(Date.now())); }
  function stopDemo() { clearInterval(demoTimer); demoTimer = 0; }
  function resume() { if (mode === 'demo') { if (!demoTimer) { demoTick(); demoTimer = setInterval(demoTick, DEMO_POLL_MS); } } else { openStream(); } }

  // ?demo=N forces the demo. Otherwise ask the server; if there is none (static hosting such as GitHub Pages) fall back to the demo.
  async function boot() {
    const params = new URLSearchParams(location.search);
    if (params.has('demo')) {
      const speed = Math.min(4, Math.max(0.25, Number(params.get('speed')) || 1));
      startDemo(DemoCore.clampCount(params.get('demo') || DemoCore.DEFAULT_AGENTS), speed); return;
    }
    try {
      const r = await fetch('api/state', { cache: 'no-store' });
      if (r.status === 403) { $('status').textContent = 'access key needed: open the link with ?key=…'; return; }
      const s = r.ok ? await r.json() : null;
      if (!s || !Array.isArray(s.agents) || !s.agents.length) { throw new Error('no board server here'); }
      onState(s); openStream();
    } catch (e) { startDemo(DemoCore.DEFAULT_AGENTS, 1); }
  }

  // ---------- buttons ----------
  const themeBtn = $('theme');
  const themeIcon = () => { themeBtn.textContent = themeMode === 'night' ? '☾' : themeMode === 'day' ? '☀' : '◐'; themeBtn.title = `Theme: ${themeMode} (click to change)`; };
  themeBtn.addEventListener('click', () => { themeMode = themeMode === 'auto' ? 'day' : themeMode === 'day' ? 'night' : 'auto'; localStorage.setItem('board-theme', themeMode); themeIcon(); });
  $('fit').addEventListener('click', fitCamera);
  $('panelBtn').addEventListener('click', () => $('side').classList.toggle('open'));
  window.addEventListener('resize', resize);
  const q = new URLSearchParams(location.search); if (['day', 'night'].includes(q.get('theme'))) { themeMode = q.get('theme'); }
  if (q.get('theme') === 'night') { nightMix = 1; }
  themeIcon(); resize(); requestAnimationFrame(frame); boot();
  window.__board = { get sim() { return sim; }, cam, fit: fitCamera, setView(zoom, x, y) { cam.zoom = zoom; cam.x = x; cam.y = y; updateMatrix(); }, get world() { return world; } };     // handy for debugging and demos
}());
