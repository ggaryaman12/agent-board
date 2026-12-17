'use strict';
// Procedural office layout. Pure function of the agent count, shared by the browser and the tests.
// World units are tiles; x grows to the right-down, y to the left-down (isometric).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); } else { root.OfficeLayout = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  const DESK_W = 2, DESK_D = 1, COL_STRIDE = 3, ROW_STRIDE = 3.5;
  const X0 = 2.5, Y0 = 1.3;          // first desk
  const CORRIDOR_X = 1.0;            // the vertical walkway on the left
  const SEAT_DY = 1.45, AISLE_DY = 2.5;

  const colsFor = n => Math.min(10, Math.max(2, Math.ceil(Math.sqrt(n * 1.5))));

  // Furniture of the lounge zone, in the order they are placed.
  function loungeItems(n) {
    const racks = Math.min(4, 1 + Math.floor(n / 8)), sofas = Math.min(6, Math.max(1, Math.ceil(n / 3)));
    // low furniture first (nearest the desks), tall furniture last so it never hides a desk
    const items = [{ type: 'coffee', w: 2 }];
    for (let i = 0; i < sofas; i++) { items.push({ type: 'sofa', w: 3 }); }
    items.push({ type: 'plant', w: 0.8 }, { type: 'plant', w: 0.8 }, { type: 'shelf', w: 3 }, { type: 'cabinet', w: 1.4 });
    for (let i = 0; i < racks; i++) { items.push({ type: 'rack', w: 1.1 }); }
    return items;
  }

  function buildLayout(n) {
    const count = Math.max(1, Math.floor(n));
    const cols = colsFor(count), rows = Math.ceil(count / cols);
    const width = Math.ceil(X0 + cols * COL_STRIDE + 1.2);
    const desks = [], decor = [];

    for (let i = 0; i < count; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const x = X0 + col * COL_STRIDE, y = Y0 + row * ROW_STRIDE;
      desks.push({ index: i, x, y, w: DESK_W, d: DESK_D, seat: { x: x + 1, y: y + SEAT_DY, aisle: y + AISLE_DY }, aisleY: y + AISLE_DY });
    }
    // a plant at the end of each desk row
    for (let r = 0; r < rows; r++) { decor.push({ type: 'plant', x: X0 + cols * COL_STRIDE + 0.1, y: Y0 + r * ROW_STRIDE + 0.2, w: 0.8, d: 0.8 }); }

    // lounge: furniture rows with an aisle in front of every row
    const loungeTop = Y0 + rows * ROW_STRIDE + 0.2;
    const items = [], aisles = [];
    let cx = X0, rowY = loungeTop, rowIdx = 0;
    const maxX = width - 0.3;
    loungeItems(count).forEach(it => {
      if (cx + it.w > maxX && cx > X0) { cx = X0; rowY += ROW_STRIDE; rowIdx++; }
      items.push({ ...it, x: cx, y: rowY, d: 1, aisleY: rowY + AISLE_DY, row: rowIdx });
      cx += it.w + 0.3;
    });
    const lastRowY = rowY;
    const height = Math.ceil(lastRowY + AISLE_DY + 1.4);
    items.forEach(it => { if (!aisles.includes(it.aisleY)) { aisles.push(it.aisleY); } });

    // places agents can walk to; all of them hang off one aisle (aisle = y of the walkway)
    const places = { coffee: null, shelf: null, rack: [], sofaSeats: [], roam: [] };
    items.forEach(it => {
      const front = (dx = 0.5) => ({ x: it.x + it.w * dx, y: it.aisleY - 0.45, aisle: it.aisleY });
      if (it.type === 'coffee') { places.coffee = front(0.5); places.roam.push(places.coffee); }
      if (it.type === 'shelf') { places.shelf = front(0.5); places.roam.push(places.shelf); }
      if (it.type === 'rack') { places.rack.push({ ...front(0.5), rackX: it.x + it.w / 2, rackY: it.y }); }
      if (it.type === 'sofa') { [0.2, 0.5, 0.8].forEach(dx => places.sofaSeats.push({ x: it.x + it.w * dx, y: it.y + 0.55, aisle: it.aisleY, sofa: it })); }
      if (it.type === 'plant' || it.type === 'cabinet') { places.roam.push(front(0.5)); }
    });
    // a few spots along the aisles of the desk rows, for visiting colleagues
    for (let r = 0; r < rows; r++) { for (let c = 0; c < cols; c += 2) { places.roam.push({ x: X0 + c * COL_STRIDE + 1.9, y: Y0 + r * ROW_STRIDE + AISLE_DY - 0.35, aisle: Y0 + r * ROW_STRIDE + AISLE_DY }); } }
    places.door = { x: CORRIDOR_X, y: lastRowY + AISLE_DY - 0.4, aisle: lastRowY + AISLE_DY };

    return { count, cols, rows, width, height, desks, decor, items, aisles, places, corridorX: CORRIDOR_X, loungeTop };
  }

  // Waypoints from place a to place b (both carry .aisle). Walks along aisles and the left corridor only.
  // Called when a walk starts, never per frame.
  function route(a, b, corridorX) {
    const out = [];
    if (a.y !== a.aisle) { out.push({ x: a.x, y: a.aisle }); }
    if (a.aisle !== b.aisle) { out.push({ x: corridorX, y: a.aisle }, { x: corridorX, y: b.aisle }); }
    out.push({ x: b.x, y: b.aisle });
    if (b.y !== b.aisle) { out.push({ x: b.x, y: b.y }); }
    return out;
  }

  return { buildLayout, route, colsFor, X0, Y0, CORRIDOR_X };
}));
