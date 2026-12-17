'use strict';
// The office simulation: where every agent walks, sits, sleeps. No drawing here.
// update() runs once per frame and does not allocate; objects are created only when a decision is made.
const Sim = (function () {
  const WALK_SPEED = { human: 1.9, ghost: 2.2, robot: 1.7 };       // tiles per second
  const SEAT_RADIUS = 0.06;
  const MAX_PARTICLES = 80, MAX_BEAMS = 12, MAX_FLYERS = 24;
  const GLYPHS = ['{ }', '</>', '=>', ';', 'git', '( )', 'fn', '✓', '++', '#'];
  const IDLE_SAYS = ['coffee? ☕', 'anyone need help?', 'free for work!', 'stretching…', 'what’s next?', 'nice weather'];
  const WORK_SAYS = ['almost there…', 'tests green ✓', 'refactoring…', 'reading the docs', 'one more fix'];

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function create(layout, agents, hooks) {
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const L = layout, places = L.places;
    const sim = { T: 0, chars: [], particles: [], beams: [], flyers: [], first: true, layout: L, reduced };
    const seenEvents = new Set(), taskStatus = new Map();
    let lastEventId = -1, restingCount = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) { sim.particles.push({ on: false, x: 0, y: 0, z: 0, vz: 0, t0: 0, life: 1, glyph: '', color: '#fff', drift: 0 }); }
    for (let i = 0; i < MAX_BEAMS; i++) { sim.beams.push({ on: false, x: 0, y: 0, t0: 0, color: '#fff' }); }
    for (let i = 0; i < MAX_FLYERS; i++) { sim.flyers.push({ on: false, ax: 0, ay: 0, bx: 0, by: 0, t0: 0, dur: 1.6, color: '#fff', icon: null }); }

    agents.forEach((a, i) => {
      const desk = L.desks[i];
      sim.chars.push({
        id: a.id, agent: a, index: i, desk, set: null, nameSprite: null, labelSprite: null, labelText: '',
        x: places.door.x, y: places.door.y, at: places.door, face: 1, pose: 'stand', typing: false, bias: 0,
        path: [], pi: 0, q: [], state: 'idle', task: '', limits: null, carry: null,
        carryIcon: null, bubble: null, bubbleUntil: 0, bubbleSprite: null, speed: WALK_SPEED[a.kind] * rnd(0.92, 1.08), key: 0, moving: false, waitUntil: 0, started: -1,
      });
    });
    const byId = new Map(sim.chars.map(c => [c.id, c])); sim.byId = byId;

    // ---- small plan language: a queue of go / wait / do steps ----
    const go = (c, place) => c.q.push({ t: 'go', place });
    const wait = (c, s, pose, text, bias = 0) => c.q.push({ t: 'wait', s, pose, text, bias });
    const act = (c, fn) => c.q.push({ t: 'do', fn });
    const setCarry = (c, color) => { c.carry = color; c.carryIcon = color ? Sprites.icon('folder', color) : null; };
    const seatPlace = c => c.desk.seat;
    const say = (c, text, s = 3.2) => { c.bubble = text; c.bubbleUntil = sim.T + s; c.bubbleSprite = hooks.bubble(text); };

    function spawn(list, x, y, z, vz, life, glyph, color, drift) {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p.on) { p.on = true; p.x = x; p.y = y; p.z = z; p.vz = vz; p.t0 = sim.T; p.life = life; p.glyph = glyph; p.color = color; p.drift = drift; return; }
      }
    }
    function beam(x, y, color) { for (let i = 0; i < sim.beams.length; i++) { const b = sim.beams[i]; if (!b.on) { b.on = true; b.x = x; b.y = y; b.t0 = sim.T; b.color = color; return; } } }
    function fly(a, b, color) {
      for (let i = 0; i < sim.flyers.length; i++) { const f = sim.flyers[i]; if (!f.on) { f.on = true; f.ax = a.x; f.ay = a.y; f.bx = b.x; f.by = b.y; f.t0 = sim.T; f.color = color; f.icon = Sprites.icon('folder', color); return; } }
    }

    function sitDown(c, seconds) { go(c, seatPlace(c)); wait(c, seconds, 'sit'); }

    function think(c) {
      if (c.state === 'working') {
        if (c.pose === 'sit' && Math.hypot(c.x - c.desk.seat.x, c.y - c.desk.seat.y) < SEAT_RADIUS) { wait(c, rnd(20, 40), 'sit', Math.random() < 0.3 ? pick(WORK_SAYS) : ''); } else { sitDown(c, rnd(20, 40)); }
        return;
      }
      if (c.state === 'resting') { sleepPlan(c); return; }
      // idle: wander the floor
      for (let i = 0, n = 1 + Math.floor(Math.random() * 2); i < n; i++) {
        const p = pick(places.roam);
        go(c, p); wait(c, rnd(2, 5), 'stand', Math.random() < 0.35 ? pick(IDLE_SAYS) : '');
      }
    }

    function sleepSpot(c) { return c.sleepSpot || seatPlace(c); }
    function sleepPlan(c) { const sp = sleepSpot(c); go(c, sp); wait(c, 60, 'sleep', '', sp.sofa ? 0.7 : 0); }

    // a task changed: fetch the folder from the shelf and bring it to the desk
    function shelfTrip(c, title) {
      act(c, () => say(c, 'new task: ' + title.slice(0, 22), 2.6));
      go(c, places.shelf);
      act(c, () => { setCarry(c, c.agent.color); });
      sitDown(c, 1);
      act(c, () => { setCarry(c, null); });
    }

    // a commit or push: carry the folder to a server rack, beam it up, walk back
    function pushTrip(c, ev) {
      const rack = places.rack[c.index % places.rack.length];
      act(c, () => { setCarry(c, c.agent.color); say(c, ev.type === 'commit' ? 'committed ✓' : 'pushing…', 2.4); });
      go(c, rack);
      act(c, () => { beam(rack.rackX, rack.rackY, c.agent.color); setCarry(c, null); say(c, 'git push 🚀', 2.2); hooks.toast(c.agent, ev); });
      wait(c, 1.4, 'stand');
      if (c.state === 'working') { sitDown(c, 1); }
    }

    function step(c, dt, T) {
      if (c.bubble && T > c.bubbleUntil) { c.bubble = null; c.bubbleSprite = null; }
      if (c.pi < c.path.length) {
        const p = c.path[c.pi], dx = p.x - c.x, dy = p.y - c.y, dist = Math.hypot(dx, dy), v = c.speed * dt;
        c.moving = true; c.pose = 'walk'; c.typing = false; c.bias = 0;
        if (dist > 0.02) { c.face = dx - dy >= 0 ? 1 : -1; }          // screen direction: +x - +y points right
        if (dist <= v) { c.x = p.x; c.y = p.y; c.pi++; } else { c.x += dx / dist * v; c.y += dy / dist * v; }
        return;
      }
      c.moving = false;
      const a = c.q[0];
      if (!a) { if (c.pose === 'walk') { c.pose = 'stand'; } think(c); return; }
      if (a.t === 'go') {
        if (Math.hypot(c.x - a.place.x, c.y - a.place.y) > 0.05) { c.path = OfficeLayout.route(c.at, a.place, L.corridorX); c.pi = 0; }
        c.at = a.place; c.q.shift(); return;
      }
      if (a.t === 'do') { c.q.shift(); a.fn(); return; }
      if (a.started === undefined) {                               // first frame of a wait
        a.started = T; c.pose = a.pose; c.bias = a.bias; c.typing = a.pose === 'sit';
        if (a.pose === 'sit') { c.face = -1; }
        if (a.text) { say(c, a.text, Math.min(a.s, 3.5)); }
      }
      if (!reduced) {
        if (c.typing && Math.random() < dt * 2.2) { spawn(sim.particles, c.desk.x + 1 + rnd(-0.3, 0.3), c.desk.y + 0.3, 62, rnd(14, 26), 1.7, pick(GLYPHS), c.agent.color, 0); }
        if (c.pose === 'sleep' && Math.random() < dt * 0.8) { spawn(sim.particles, c.x, c.y, 40, 12, 2.4, 'z', '#64748b', 0.25); }
      }
      const stale = (a.pose === 'sit' && c.state !== 'working') || (a.pose === 'sleep' && c.state !== 'resting');
      if (T - a.started >= a.s || stale) { c.q.shift(); }
    }

    sim.update = function (dt) {
      sim.T += dt;
      const T = sim.T;
      for (let i = 0; i < sim.chars.length; i++) { const c = sim.chars[i]; step(c, dt, T); c.key = c.x + c.y + c.bias; }
      for (let i = 0; i < sim.particles.length; i++) { const p = sim.particles[i]; if (p.on) { if (T - p.t0 > p.life) { p.on = false; } else { p.z += p.vz * dt; p.x += p.drift * dt; } } }
      for (let i = 0; i < sim.beams.length; i++) { const b = sim.beams[i]; if (b.on && T - b.t0 > 1.6) { b.on = false; } }
      for (let i = 0; i < sim.flyers.length; i++) { const f = sim.flyers[i]; if (f.on && T - f.t0 > f.dur) { f.on = false; } }
    };

    // ---- new data from the server ----
    function teleport(c, place, pose, bias) { c.x = place.x; c.y = place.y; c.at = place; c.path = []; c.pi = 0; c.q = []; c.pose = pose; c.bias = bias || 0; }

    sim.apply = function (state) {
      const resting = [];
      state.agents.forEach(s => {
        const c = byId.get(s.id); if (!c) { return; }
        const prevState = c.state, prevTask = c.task;
        c.limits = s.limits; c.task = s.task; c.state = s.state;
        if (s.state === 'resting') { resting.push(c); }
        if (sim.first) { return; }
        if (prevState !== s.state) {
          c.q = []; hooks.feed(c.agent, s.state === 'working' ? 'started working' : s.state === 'resting' ? 'is out of usage: sleeping' : 'is free');
        } else if (s.state === 'working' && s.task && s.task !== prevTask && c.pose === 'sit') {
          c.q = []; shelfTrip(c, s.task);
        }
      });
      // sofa seats for sleepers; the rest sleep at their desk
      restingCount = 0;
      sim.chars.forEach(c => { c.sleepSpot = null; });
      resting.forEach((c, i) => { c.sleepSpot = places.sofaSeats[i] || null; restingCount++; });

      if (sim.first) {
        sim.chars.forEach(c => {
          if (c.state === 'working') { teleport(c, seatPlace(c), 'sit', 0); c.typing = true; c.face = -1; }
          else if (c.state === 'resting') { const sp = sleepSpot(c); teleport(c, sp, 'sleep', sp.sofa ? 0.7 : 0); }
          else { teleport(c, pick(places.roam), 'stand', 0); }
        });
      }
      (state.events || []).forEach(ev => {
        if (ev.id <= lastEventId || seenEvents.has(ev.id)) { return; }
        seenEvents.add(ev.id);
        const c = byId.get(ev.agent);
        if (c && !sim.first) { c.q = []; pushTrip(c, ev); hooks.feed(c.agent, `${ev.type === 'commit' ? 'committed' : 'pushed'}: ${ev.text}`); }
      });
      (state.events || []).forEach(ev => { if (ev.id > lastEventId) { lastEventId = ev.id; } });

      (state.tasks || []).forEach(t => {
        const was = taskStatus.get(t.id), c = byId.get(t.agent);
        if (was && was !== t.status && c) {
          fly(taskSpot(was, c), taskSpot(t.status, c), c.agent.color);
          hooks.feed(c.agent, `moved “${t.title.slice(0, 36)}” to ${t.status}`);
        }
        taskStatus.set(t.id, t.status);
      });
      sim.first = false;
    };

    function taskSpot(status, c) {
      if (status === 'todo') { return { x: places.shelf.x, y: places.shelf.y - 0.6 }; }
      if (status === 'doing') { return { x: c.desk.x + 1, y: c.desk.y + 0.4 }; }
      if (status === 'review') { const r = places.rack[0]; return { x: r.rackX, y: r.rackY + 0.5 }; }
      const cab = L.items.find(i => i.type === 'cabinet'); return { x: cab.x + 0.7, y: cab.y + 0.5 };
    }
    sim.taskSpot = taskSpot;
    sim.restingCount = () => restingCount;
    return sim;
  }
  return { create };
}());
