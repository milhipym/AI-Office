'use strict';
/* 잿빛 왕관 — 월드 생성(고정 시드), 충돌, 지형 사전 렌더 */

const World = {
  map: new Uint8Array(MAPW * MAPH),      // 타일 종류
  ground: new Uint8Array(MAPW * MAPH),   // 바닥 종류(장애물 아래)
  gateIdx: new Uint8Array(MAPW * MAPH),  // 성문 타일 → 성 번호+1
  torches: [], spawns: [], decor: [], houses: [], npcSpots: {},
  groundCv: null, overCv: null, miniCv: null
};
const idx = (x, y) => y * MAPW + x;
const inMap = (x, y) => x >= 0 && y >= 0 && x < MAPW && y < MAPH;

function zoneAt(tx, ty) {
  if (Math.hypot(tx - VILLAGE.x, ty - VILLAGE.y) < 21) return 'home';
  const dx = tx - 60, dy = ty - 60;
  if (Math.hypot(dx, dy) < 26) return 'ash';
  if (Math.abs(dy) >= Math.abs(dx)) return dy > 0 ? 'south' : 'north';
  return dx < 0 ? 'west' : 'east';
}
const ZONE_GROUND = { home: T.GRASS, south: T.SCORCH, west: T.SWAMP, north: T.SNOW, east: T.THORNFLOOR, ash: T.ASH };

function hash2(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sm = t => t * t * (3 - 2 * t);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return a + (b - a) * sm(fx) + (c - a) * sm(fy) + (a - b - c + d) * sm(fx) * sm(fy);
}

function genWorld() {
  const r = rng32(1187);
  const { map, ground } = World;
  // 1) 지형 + 장애물
  for (let y = 0; y < MAPH; y++) for (let x = 0; x < MAPW; x++) {
    const z = zoneAt(x, y), gt = ZONE_GROUND[z];
    ground[idx(x, y)] = gt; let t = gt;
    if (x < 2 || y < 2 || x >= MAPW - 2 || y >= MAPH - 2) t = z === 'north' ? T.PINE : (z === 'east' ? T.THORN : T.ROCK);
    else {
      const n = vnoise(x / 5, y / 5, 3), n2 = vnoise(x / 7, y / 7, 9), rv = r();
      if (z === 'home') { if (n > 0.66 && rv < 0.55) t = T.TREE; else if (rv < 0.012) t = T.ROCK; }
      else if (z === 'south') { if (n > 0.7 && rv < 0.5) t = T.DEADTREE; else if (rv < 0.03) t = T.ROCK; }
      else if (z === 'west') { if (n2 > 0.7) t = T.WATER; else if (n > 0.64 && rv < 0.55) t = T.DEADTREE; else if (n > 0.6 && rv < 0.2) t = T.TREE; }
      else if (z === 'north') { if (n > 0.62 && rv < 0.6) t = T.PINE; else if (rv < 0.025) t = T.ROCK; }
      else if (z === 'east') { if (n > 0.6 && rv < 0.55) t = T.THORN; else if (n > 0.55 && rv < 0.25) t = T.TREE; }
      else { if (rv < 0.03) t = T.ROCK; else if (rv < 0.045) t = T.DEADTREE; }
    }
    map[idx(x, y)] = t;
  }
  // 2) 길
  const road = (x0, y0, x1, y1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
      for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
        if (!inMap(x + ox, y + oy)) continue; const k = idx(x + ox, y + oy);
        if (Math.abs(ox) <= 1 && Math.abs(oy) <= 1) { map[k] = T.DIRT; ground[k] = T.DIRT; }
        else if (SOLID.has(map[k])) map[k] = ground[k];
      }
    }
  };
  road(45, 45, 75, 45); road(75, 45, 75, 75); road(75, 75, 45, 75); road(45, 75, 45, 45);
  road(60, 30, 60, 45); road(60, 75, 60, 89); road(30, 60, 45, 60); road(75, 60, 89, 60);
  road(VILLAGE.x, VILLAGE.y - 2, VILLAGE.x, 84); road(VILLAGE.x, 84, 60, 84);
  // 3) 성
  CASTLES.forEach((c, ci) => {
    const h = c.half, [gx, gy] = GATE_DIR[c.gate];
    for (let y = c.cy - h - 3; y <= c.cy + h + 3; y++) for (let x = c.cx - h - 3; x <= c.cx + h + 3; x++) {
      if (!inMap(x, y)) continue; const k = idx(x, y), dx = Math.abs(x - c.cx), dy = Math.abs(y - c.cy);
      if (dx > h || dy > h) { if (SOLID.has(map[k])) map[k] = ground[k]; continue; }
      const wall = dx === h || dy === h || (dx >= h - 1 && dy >= h - 1);
      map[k] = wall ? T.WALL : T.FLOOR; ground[k] = T.FLOOR;
    }
    // 성문(3칸) + 융단
    for (let o = -1; o <= 1; o++) {
      const x = c.cx + gx * h + (gx ? 0 : o), y = c.cy + gy * h + (gy ? 0 : o);
      map[idx(x, y)] = T.FLOOR; World.gateIdx[idx(x, y)] = ci + 1;
    }
    for (let i = -(h - 3); i < h; i++) map[idx(c.cx + gx * i, c.cy + gy * i)] = T.RUG;
    // 바깥 진입로
    for (let i = 1; i <= 3; i++) for (let o = -1; o <= 1; o++) {
      const x = c.cx + gx * (h + i) + (gx ? 0 : o), y = c.cy + gy * (h + i) + (gy ? 0 : o);
      if (inMap(x, y)) { map[idx(x, y)] = T.DIRT; ground[idx(x, y)] = T.DIRT; }
    }
    // 횃불: 안뜰 네 귀퉁이 + 성문 바깥 양옆
    const q = h - 3;
    [[-q, -q], [q, -q], [-q, q], [q, q]].forEach(([a, b]) => addDecor(c.cx + a, c.cy + b, 'brazier', true));
    [-3, 3].forEach(o => addDecor(c.cx + gx * (h + 1) + (gx ? 0 : o), c.cy + gy * (h + 1) + (gy ? 0 : o), 'brazier', true));
    addDecor(c.cx - gx * (h - 2), c.cy - gy * (h - 2), 'throne', false);
    c.gateTile = { x: c.cx + gx * h, y: c.cy + gy * h };
    c.rally = { x: c.cx + gx * (h + 5), y: c.cy + gy * (h + 5) };
    c.dir = [gx, gy];
  });
  // 4) 마을
  for (let y = VILLAGE.y - 9; y <= VILLAGE.y + 8; y++) for (let x = VILLAGE.x - 10; x <= VILLAGE.x + 11; x++) {
    const k = idx(x, y), d = Math.hypot(x - VILLAGE.x, y - VILLAGE.y);
    if (SOLID.has(map[k])) map[k] = ground[k];
    if (d < 4.2) { map[k] = T.DIRT; ground[k] = T.DIRT; }
  }
  const house = (x, y) => { World.houses.push({ x, y }); for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) map[idx(x + i, y + j)] = T.HOUSE; };
  house(16, 92); house(27, 91); house(30, 100);
  addDecor(VILLAGE.x, VILLAGE.y, 'fire', true);
  addDecor(19, 95, 'grave'); addDecor(20, 94, 'grave'); addDecor(22, 94, 'grave'); addDecor(18, 97, 'grave');
  addDecor(30, 94, 'anvil'); addDecor(33, 103, 'crate'); addDecor(33, 102, 'crate');
  World.tents = [{ x: 15, y: 102 }]; map[idx(15, 102)] = T.DECOR; map[idx(16, 102)] = T.DECOR;
  addDecor(20, 100, 'well'); addDecor(26, 104, 'signpost'); addDecor(26, 86, 'signpost'); addDecor(58, 86, 'signpost'); addDecor(47, 77, 'signpost');
  World.npcSpots = { oswin: [21, 96], smith: [28, 94], merchant: [31, 103], captain: [18, 103], spawn: [24, 101], board: [27, 98] };
  // 5) 몬스터 출현 지점
  for (let gy = 4; gy < MAPH - 4; gy += 7) for (let gx = 4; gx < MAPW - 4; gx += 7) {
    const x = gx + (r() * 5 | 0), y = gy + (r() * 5 | 0);
    if (!inMap(x, y) || SOLID.has(map[idx(x, y)])) continue;
    if (Math.hypot(x - VILLAGE.x, y - VILLAGE.y) < 13) continue;
    if (CASTLES.some(c => Math.abs(x - c.cx) < c.half + 5 && Math.abs(y - c.cy) < c.half + 5)) continue;
    if (CASTLES.some(c => Math.hypot(x - c.rally.x, y - c.rally.y) < 8)) continue;       // 성문 앞 집결지는 비워 둔다
    let onRoad = false; for (let oy = -2; oy <= 2 && !onRoad; oy++) for (let ox = -2; ox <= 2; ox++) if (inMap(x + ox, y + oy) && map[idx(x + ox, y + oy)] === T.DIRT) { onRoad = true; break; }
    if (onRoad) continue;                                                                // 길 위는 비교적 안전하다
    const z = zoneAt(x, y), Z = ZONES[z];
    World.spawns.push({ x, y, zone: z, type: Z.mobs[r() * Z.mobs.length | 0], lv: Z.lv[0] + (r() * (Z.lv[1] - Z.lv[0] + 1) | 0), unit: null, timer: 0 });
  }
  // 튜토리얼용: 마을 근처 늑대는 확실히 배치
  [[34, 108], [36, 96], [14, 108], [32, 88], [12, 90], [38, 104]].forEach(([x, y]) => {
    if (!SOLID.has(map[idx(x, y)])) World.spawns.push({ x, y, zone: 'home', type: 'wolf', lv: 1, unit: null, timer: 0 });
  });
  // 6) 지역 지형물: 길·성·마을·출현 지점을 피해 드문드문 세운다 (사방이 트인 칸에만)
  const LAND = { home: ['scarecrow', 'wagon', 'pillar'], south: ['gallows', 'pikes', 'wagon', 'skulls'], west: ['runestone', 'pillar', 'runestone'], north: ['icespike', 'statue', 'icespike'], east: ['trellis', 'statue', 'trellis'], ash: ['pillar', 'statue', 'skulls', 'pikes'] };
  const taken = new Set(World.spawns.map(s => idx(s.x, s.y)));
  for (let gy = 5; gy < MAPH - 5; gy += 8) for (let gx = 5; gx < MAPW - 5; gx += 8) {
    const x = gx + (r() * 6 | 0), y = gy + (r() * 6 | 0), pick = r();
    if (r() > 0.62 || Math.hypot(x - VILLAGE.x, y - VILLAGE.y) < 9) continue;
    if (CASTLES.some(c => Math.abs(x - c.cx) < c.half + 6 && Math.abs(y - c.cy) < c.half + 6)) continue;
    let open = true;
    for (let oy = -2; oy <= 2 && open; oy++) for (let ox = -2; ox <= 2; ox++) { const k = idx(x + ox, y + oy), t = map[k]; if (t === T.DIRT || taken.has(k) || (Math.abs(ox) < 2 && Math.abs(oy) < 2 && SOLID.has(t))) { open = false; break; } }
    if (!open) continue;
    const set = LAND[zoneAt(x, y)]; addDecor(x, y, set[pick * set.length | 0]);
  }
}
/* 막히지 않은 가장 가까운 칸 */
function freeNear(tx, ty) {
  for (let rad = 0; rad < 8; rad++) for (let oy = -rad; oy <= rad; oy++) for (let ox = -rad; ox <= rad; ox++) {
    if (Math.max(Math.abs(ox), Math.abs(oy)) !== rad) continue;
    const x = tx + ox, y = ty + oy; if (inMap(x, y) && !SOLID.has(World.map[idx(x, y)]) && !World.gateIdx[idx(x, y)] && World.map[idx(x, y)] !== T.FLOOR) return [x, y];
  }
  return [tx, ty];
}
function addDecor(x, y, spr, light) {
  World.decor.push({ x, y, spr });
  World.map[idx(x, y)] = T.DECOR;
  if (light) World.torches.push({ x: x * TILE + 8, y: y * TILE + (spr === 'fire' ? 8 : 4), r: spr === 'fire' ? 62 : 46 });
}

/* ───────── 충돌 ───────── */
function tileSolid(tx, ty, unit) {
  if (!inMap(tx, ty)) return true;
  const k = idx(tx, ty);
  if (SOLID.has(World.map[k])) return true;
  const gi = World.gateIdx[k];
  if (gi) { const c = G.castles[gi - 1]; if (c && c.gate && !c.gate.dead && (!unit || unit.team !== c.gate.team)) return true; }
  return false;
}
function boxFree(x, y, u) {
  const x0 = Math.floor((x - 4) / TILE), x1 = Math.floor((x + 4) / TILE), y0 = Math.floor((y - 5) / TILE), y1 = Math.floor((y + 1) / TILE);
  return !(tileSolid(x0, y0, u) || tileSolid(x1, y0, u) || tileSolid(x0, y1, u) || tileSolid(x1, y1, u));
}
/* 축별 이동(벽 미끄러짐). 실제로 움직였으면 true */
function moveUnit(u, dx, dy) {
  let moved = false;
  if (dx && boxFree(u.x + dx, u.y, u)) { u.x += dx; moved = true; }
  if (dy && boxFree(u.x, u.y + dy, u)) { u.y += dy; moved = true; }
  return moved;
}

/* 두 점 사이를 곧장 걸어갈 수 있는가 */
function clearLine(x0, y0, x1, y1, u) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
  for (let i = 1; i <= n; i++) { const k = i / n; if (!boxFree(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, u)) return false; }
  return true;
}
/* 투사체가 막히는 칸인가 (물·바위·소품 위로는 날아간다) */
function shotBlocked(tx, ty, who) {
  if (!tileSolid(tx, ty, who)) return false;
  if (!inMap(tx, ty)) return true;
  const t = World.map[idx(tx, ty)];
  return t !== T.WATER && t !== T.DECOR && t !== T.ROCK;
}
function clearShot(a, b) {
  const x0 = a.x, y0 = a.y - 9, x1 = b.x, y1 = b.y - 8, d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 8);
  for (let i = 1; i < n - 1; i++) { const k = i / n; if (shotBlocked(Math.floor((x0 + (x1 - x0) * k) / TILE), Math.floor((y0 + (y1 - y0) * k + 6) / TILE), a)) return false; }
  return true;
}
/* 너비 우선 탐색 길찾기. 닿을 수 없으면 가장 가까운 칸까지의 길을 준다 */
const PF = { seen: new Int32Array(MAPW * MAPH), prev: new Int32Array(MAPW * MAPH), q: new Int32Array(MAPW * MAPH), gen: 0 };
function findPath(u, tx, ty) {
  const sx = Math.floor(u.x / TILE), sy = Math.floor((u.y - 2) / TILE), R = 30;
  if (!inMap(sx, sy) || (sx === tx && sy === ty)) return [];
  const gen = ++PF.gen, { seen, prev, q } = PF; let head = 0, tail = 0;
  const start = idx(sx, sy); seen[start] = gen; prev[start] = -1; q[tail++] = start;
  let best = start, bestD = Math.hypot(sx - tx, sy - ty), found = -1;
  const free = (x, y) => Math.abs(x - sx) <= R && Math.abs(y - sy) <= R && !tileSolid(x, y, u);
  while (head < tail) {
    const cur = q[head++], cx = cur % MAPW, cy = (cur / MAPW) | 0;
    if (cx === tx && cy === ty) { found = cur; break; }
    const d = Math.hypot(cx - tx, cy - ty); if (d < bestD) { bestD = d; best = cur; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const nx = cx + dx, ny = cy + dy;
      if (!free(nx, ny)) continue;
      if (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;
      const k = idx(nx, ny); if (seen[k] === gen) continue;
      seen[k] = gen; prev[k] = cur; q[tail++] = k;
    }
  }
  const out = []; let cur = found >= 0 ? found : best;
  while (cur !== start && cur >= 0) { out.push({ x: (cur % MAPW) * TILE + 8, y: ((cur / MAPW) | 0) * TILE + 10 }); cur = prev[cur]; }
  return out.reverse();
}

/* ───────── 지형 사전 렌더 ───────── */
const BLEND = { [T.GRASS]: '#2c382b', [T.DIRT]: '#463c31', [T.ASH]: '#38383d', [T.SNOW]: '#8793a3', [T.SWAMP]: '#252f2c', [T.SCORCH]: '#372d28', [T.THORNFLOOR]: '#30272b' };
/* 지역마다 다른 바닥 꾸밈 (밟고 지나갈 수 있다) */
function groundDecal(g, gt, px, py, h, h2) {
  if (h > 0.2) return;
  const F = (c, x, y, w, hh) => { g.fillStyle = c; g.fillRect(px + x, py + y, w, hh); }, a = 2 + (h2 * 9 | 0), b = 3 + ((h2 * 97 % 1) * 8 | 0), k = h * 50 | 0;
  switch (gt) {
    case T.GRASS: if (k < 5) { F('#4a6a44', a, b, 1, 3); F('#3e5a3a', a + 2, b + 1, 1, 2); F('#567a4c', a + 1, b - 1, 1, 3); } else if (k < 7) { F('#3e5a3a', a, b + 1, 1, 2); F(k < 6 ? '#d8d0a0' : '#b8a0c8', a, b, 1, 1); } else { F('#262f25', a, b, 4, 2); F('#232b22', a + 1, b + 2, 2, 1); } break;
    case T.SCORCH: if (k < 4) { F('#b8b0a0', a, b, 4, 1); F('#b8b0a0', a - 1, b - 1, 1, 1); F('#b8b0a0', a + 4, b + 1, 1, 1); } else if (k < 7) { F('#1e1714', a, b, 3, 1); F('#1e1714', a + 2, b + 1, 3, 1); F('#7a3418', a + 3, b, 1, 1); } else { F('#241c18', a, b, 5, 3); F('#2c221e', a + 1, b, 3, 1); } break;
    case T.SWAMP: if (k < 5) { F('#141e26', a, b, 6, 3); F('#141e26', a + 1, b - 1, 4, 1); F('#2c4250', a + 1, b, 2, 1); } else if (k < 7) { F('#6fb04a', a, b, 2, 1); F('#3a5a30', a, b + 1, 1, 2); } else { F('#33463c', a, b, 1, 4); F('#33463c', a + 2, b + 1, 1, 3); } break;
    case T.SNOW: if (k < 5) { F('#a4b0c0', a, b, 6, 2); F('#b4c0d0', a + 1, b - 1, 4, 1); } else if (k < 8) { F('#7c98b4', a, b, 5, 1); F('#9fc0d8', a + 1, b + 1, 3, 1); } else { F('#6a7686', a, b, 1, 1); F('#6a7686', a + 3, b + 2, 1, 1); } break;
    case T.THORNFLOOR: if (k < 5) { F('#7a1c30', a, b, 1, 1); F('#b03a54', a + 3, b + 2, 1, 1); F('#7a1c30', a + 5, b, 1, 1); } else { F('#1e161a', a, b, 5, 1); F('#1e161a', a + 4, b + 1, 1, 3); F('#1e161a', a + 1, b - 2, 1, 2); } break;
    case T.ASH: if (k < 4) { F('#4c4c53', a, b, 5, 2); F('#58585f', a + 1, b - 1, 3, 1); } else if (k < 8) { F('#26262a', a, b, 3, 1); F('#26262a', a + 2, b + 1, 1, 3); F('#26262a', a + 3, b + 3, 3, 1); } else { F('#bdb7a6', a, b, 3, 2); F('#0f0d12', a, b, 1, 1); F('#0f0d12', a + 2, b, 1, 1); } break;
  }
}
function renderWorld() {
  const W = MAPW * TILE, H = MAPH * TILE;
  const gc = World.groundCv = mk(W, H), oc = World.overCv = mk(W, H);
  const g = gc.getContext('2d'), o = oc.getContext('2d');
  const { map, ground } = World, S = GFX.spr;
  for (let y = 0; y < MAPH; y++) for (let x = 0; x < MAPW; x++) {
    const k = idx(x, y), t = map[k], v = (hash2(x, y, 5) * 4) | 0, px = x * TILE, py = y * TILE;
    const gt = (t === T.RUG) ? T.RUG : ground[k];
    if (t === T.WALL) { const below = inMap(x, y + 1) ? map[idx(x, y + 1)] : T.WALL; g.drawImage(GFX.tiles[T.WALL][below === T.WALL ? 0 : 1], px, py); continue; }
    if (t === T.WATER) { g.drawImage(GFX.tiles[T.WATER][v], px, py); continue; }
    g.drawImage(GFX.tiles[gt][v], px, py);
    if (BLEND[gt]) {
      // 이웃 바닥이 다르면 경계에 이웃 색을 흩뿌려 지역과 길의 경계를 부드럽게 한다
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([ox, oy], d) => {
        if (!inMap(x + ox, y + oy)) return; const nt = ground[idx(x + ox, y + oy)]; if (nt === gt || !BLEND[nt]) return;
        g.fillStyle = BLEND[nt];
        for (let i = 0; i < 9; i++) { const a = hash2(x * 16 + i, y * 16 + d, 31) * 16 | 0, b = hash2(x * 16 + i, y * 16 + d, 37) * 4.5 | 0; g.fillRect(px + (ox ? (ox > 0 ? 15 - b : b) : a), py + (oy ? (oy > 0 ? 15 - b : b) : a), b < 2 ? 2 : 1, 1); }
      });
      if (t === gt) groundDecal(g, gt, px, py, hash2(x, y, 41), hash2(x, y, 43));
    }
  }
  // 장애물과 지형물 아래 그림자
  // 장애물(아래→위 순서로 그려 겹침 처리)
  for (let y = 0; y < MAPH; y++) for (let x = 0; x < MAPW; x++) {
    const t = map[idx(x, y)], v = (hash2(x, y, 11) * 2) | 0, px = x * TILE, py = y * TILE;
    if (t === T.ROCK) g.drawImage(S.rock[v], px, py);
    else if (t === T.TREE) { g.drawImage(S.trunk, px, py); const cz = zoneAt(x, y) === 'east' ? S.canopyThorn : S.canopy; o.drawImage(cz[v], px - 6, py - 20); }
    else if (t === T.PINE) { g.drawImage(S.trunkPine, px, py); o.drawImage(S.pine[v], px - 4, py - 24); }
    else if (t === T.DEADTREE) { g.drawImage(S.dead[0], 0, 14, 24, 14, px - 4, py, 24, 14); o.drawImage(S.dead[0], 0, 0, 24, 14, px - 4, py - 14, 24, 14); }
    else if (t === T.THORN) { g.drawImage(S.thorn[v], px, py - 2); }
  }
  // 소품과 지형물: 밑동은 바닥에, 한 칸 위로 솟은 부분은 덮개 층에 그려 캐릭터를 가린다
  for (const d of World.decor) {
    const sp = S[d.spr], dx = d.x * TILE + 8 - (sp.width >> 1), dy = d.y * TILE + 16 - sp.height, top = Math.max(0, sp.height - 18);
    if (sp.height > 16) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(dx + 1, d.y * TILE + 14, sp.width - 2, 2); }
    g.drawImage(sp, 0, top, sp.width, sp.height - top, dx, dy + top, sp.width, sp.height - top);
    if (top) o.drawImage(sp, 0, 0, sp.width, top, dx, dy, sp.width, top);
  }
  for (const h of World.houses) {
    g.drawImage(S.house, 0, 26, 48, 22, h.x * TILE, h.y * TILE + 10, 48, 22);
    o.drawImage(S.house, 0, 0, 48, 26, h.x * TILE, h.y * TILE - 16, 48, 26);
  }
  for (const t of World.tents) g.drawImage(S.tent, t.x * TILE, t.y * TILE - 10);
  // 미니맵 바탕
  const mc = World.miniCv = mk(MAPW, MAPH), m = mc.getContext('2d');
  const col = { [T.GRASS]: '#2f3b2d', [T.DIRT]: '#6a5a48', [T.ASH]: '#44444a', [T.SNOW]: '#8c98a8', [T.SWAMP]: '#27322e', [T.SCORCH]: '#40332c', [T.THORNFLOOR]: '#3a2a30',
    [T.FLOOR]: '#5a5c66', [T.RUG]: '#5a5c66', [T.WALL]: '#a0a2ae', [T.TREE]: '#1c2a1e', [T.ROCK]: '#55565e', [T.WATER]: '#1a2836', [T.THORN]: '#4a1c2a', [T.DEADTREE]: '#2a2420', [T.PINE]: '#1e3330', [T.HOUSE]: '#8a6a4a', [T.DECOR]: '#6a5a48' };
  for (let y = 0; y < MAPH; y++) for (let x = 0; x < MAPW; x++) { m.fillStyle = col[map[idx(x, y)]] || '#000'; m.fillRect(x, y, 1, 1); }
}
