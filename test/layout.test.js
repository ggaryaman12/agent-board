'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../public/layout.js');

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;

for (const n of [1, 2, 3, 12, 50, 200]) {
  test(`layout for ${n} agents is consistent`, () => {
    const l = L.buildLayout(n);
    assert.strictEqual(l.desks.length, n);
    const boxes = [...l.desks.map(d => ({ x: d.x, y: d.y, w: d.w, d: d.d })), ...l.items.map(i => ({ x: i.x, y: i.y, w: i.w, d: i.d })), ...l.decor.map(i => ({ x: i.x, y: i.y, w: i.w, d: i.d }))];
    boxes.forEach(b => { assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= l.width && b.y + b.d <= l.height, `inside the room ${JSON.stringify(b)}`); });
    for (let i = 0; i < boxes.length; i++) { for (let j = i + 1; j < boxes.length; j++) { assert.ok(!overlap(boxes[i], boxes[j]), `no overlap ${JSON.stringify(boxes[i])} ${JSON.stringify(boxes[j])}`); } }
    l.desks.forEach(d => { assert.ok(d.seat.aisle > d.seat.y); });
    assert.ok(l.places.shelf && l.places.coffee && l.places.rack.length >= 1);
    [l.places.door, l.places.shelf, ...l.places.roam, ...l.places.sofaSeats, ...l.desks.map(d => d.seat)].forEach(p => { assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.aisle)); });
  });
}

test('routes use aisles and the corridor only', () => {
  const l = L.buildLayout(12), a = l.desks[0].seat, b = l.places.coffee;
  const r = L.route(a, b, l.corridorX);
  assert.deepStrictEqual(r[0], { x: a.x, y: a.aisle });
  assert.deepStrictEqual(r[r.length - 1].y, b.y);
  r.forEach(p => assert.ok(p.x === l.corridorX || p.y === a.aisle || p.y === b.aisle || p.x === b.x || p.x === a.x));
  assert.deepStrictEqual(r[r.length - 1], { x: b.x, y: b.y });
});
