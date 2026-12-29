'use strict';
/* 잿빛 왕관 — 절차적 픽셀 그래픽: 타일, 캐릭터, 구조물 (외부 이미지 없음) */

function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rng32(seed) {
  let a = seed >>> 0;
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = v => Math.max(0, Math.min(255, Math.round(v * f)));
  return '#' + [c(n >> 16 & 255), c(n >> 8 & 255), c(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
}
function disc(g, cx, cy, r, col) {
  g.fillStyle = col;
  for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y)); g.fillRect(cx - w, cy + y, w * 2 + 1, 1); }
}
/* 불투명 픽셀 주변에 1px 외곽선 */
function outline(c, col) {
  const g = c.getContext('2d'), w = c.width, h = c.height;
  const d = g.getImageData(0, 0, w, h), s = d.data, o = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) o[i] = s[i * 4 + 3] > 40 ? 1 : 0;
  g.fillStyle = col || '#0d0b10';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (o[y * w + x]) continue;
    if ((x > 0 && o[y * w + x - 1]) || (x < w - 1 && o[y * w + x + 1]) || (y > 0 && o[(y - 1) * w + x]) || (y < h - 1 && o[(y + 1) * w + x])) g.fillRect(x, y, 1, 1);
  }
  return c;
}

const GFX = { tiles: {}, spr: {}, banners: {} };

/* ───────── 타일 ───────── */
function genTiles() {
  const r = rng32(7);
  const speck = (base, cols, n) => {
    const out = [];
    for (let v = 0; v < 4; v++) {
      const c = mk(16, 16), g = c.getContext('2d');
      g.fillStyle = base; g.fillRect(0, 0, 16, 16);
      for (let i = 0; i < n; i++) { g.fillStyle = cols[r() * cols.length | 0]; g.fillRect(r() * 16 | 0, r() * 16 | 0, r() < 0.3 ? 2 : 1, 1); }
      out.push(c);
    }
    return out;
  };
  const Tl = GFX.tiles;
  Tl[T.GRASS] = speck('#2c382b', ['#344331', '#263024', '#3b4a37', '#2f3d2e'], 30);
  Tl[T.DIRT] = speck('#463c31', ['#52463a', '#3c332a', '#4c4136'], 26);
  Tl[T.ASH] = speck('#38383d', ['#424248', '#2f2f34', '#4a4a50'], 26);
  Tl[T.SNOW] = speck('#8793a3', ['#9aa6b6', '#7a8696', '#a8b4c4'], 22);
  Tl[T.SWAMP] = speck('#252f2c', ['#1e2827', '#2c3832', '#1a2224'], 30);
  Tl[T.SCORCH] = speck('#372d28', ['#42352e', '#2c2420', '#5a3526'], 26);
  Tl[T.THORNFLOOR] = speck('#30272b', ['#3a2e33', '#261f23', '#40242c'], 28);
  Tl[T.WATER] = speck('#17232f', ['#1d2c3a', '#131d28', '#243646'], 12);
  // 돌바닥
  Tl[T.FLOOR] = [];
  for (let v = 0; v < 4; v++) {
    const c = mk(16, 16), g = c.getContext('2d');
    g.fillStyle = '#494b54'; g.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 14; i++) { g.fillStyle = ['#51535c', '#42444c'][r() * 2 | 0]; g.fillRect(r() * 16 | 0, r() * 16 | 0, 2, 1); }
    g.fillStyle = '#34363d'; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
    if (v % 2) g.fillRect(7, 0, 1, 16); else g.fillRect(0, 7, 16, 1);
    Tl[T.FLOOR].push(c);
  }
  // 붉은 융단
  Tl[T.RUG] = [];
  for (let v = 0; v < 4; v++) {
    const c = mk(16, 16), g = c.getContext('2d');
    g.fillStyle = '#531920'; g.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 16; i++) { g.fillStyle = ['#5e1e26', '#47141a'][r() * 2 | 0]; g.fillRect(r() * 16 | 0, r() * 16 | 0, 1, 1); }
    Tl[T.RUG].push(c);
  }
  // 성벽: [윗면, 앞면]
  const top = mk(16, 16), tg = top.getContext('2d');
  tg.fillStyle = '#5c5e68'; tg.fillRect(0, 0, 16, 16);
  tg.fillStyle = '#6a6c77'; tg.fillRect(0, 0, 16, 2);
  tg.fillStyle = '#4c4e57'; for (let i = 0; i < 10; i++) tg.fillRect(r() * 16 | 0, 2 + r() * 13 | 0, 2, 1);
  tg.fillStyle = '#3f4149'; tg.fillRect(0, 15, 16, 1); tg.fillRect(8, 3, 1, 12);
  const face = mk(16, 16), fg = face.getContext('2d');
  fg.fillStyle = '#5c5e68'; fg.fillRect(0, 0, 16, 5); fg.fillStyle = '#6a6c77'; fg.fillRect(0, 0, 16, 1);
  fg.fillStyle = '#3a3c44'; fg.fillRect(0, 5, 16, 11);
  fg.fillStyle = '#2b2d33';
  for (let row = 0; row < 3; row++) { fg.fillRect(0, 8 + row * 4 - 1, 16, 1); fg.fillRect((row % 2 ? 4 : 12), 5 + row * 4, 1, 3); }
  fg.fillStyle = '#1c1d22'; fg.fillRect(0, 15, 16, 1);
  Tl[T.WALL] = [top, face];
}

/* 지형 위에 얹는 장애물 스프라이트 */
function genObstacles() {
  const S = GFX.spr, r = rng32(21);
  const rock = () => { const c = mk(16, 16), g = c.getContext('2d'); disc(g, 8, 10, 5, '#4f5058'); disc(g, 6, 8, 3, '#63646d'); g.fillStyle = '#35363c'; g.fillRect(4, 14, 9, 1); return outline(c, '#1a1a1e'); };
  S.rock = [rock(), rock()];
  const trunk = col => { const c = mk(16, 16), g = c.getContext('2d'); g.fillStyle = col; g.fillRect(6, 2, 4, 12); g.fillStyle = shade(col, 0.7); g.fillRect(9, 2, 1, 12); g.fillRect(5, 13, 6, 2); return outline(c, '#120f0d'); };
  S.trunk = trunk('#3d2e24'); S.trunkPine = trunk('#33261f');
  const canopy = (cols, snow) => {
    const c = mk(28, 26), g = c.getContext('2d');
    disc(g, 14, 15, 9, cols[0]); disc(g, 9, 13, 6, cols[0]); disc(g, 19, 13, 6, cols[0]); disc(g, 14, 9, 7, cols[1]); disc(g, 11, 8, 4, cols[2]);
    for (let i = 0; i < 26; i++) { g.fillStyle = cols[1 + (r() * 2 | 0)]; const x = 5 + r() * 18 | 0, y = 3 + r() * 18 | 0; if (g.getImageData(x, y, 1, 1).data[3]) g.fillRect(x, y, 1, 1); }
    if (snow) { disc(g, 12, 6, 4, '#c9d3df'); disc(g, 17, 9, 3, '#aab6c6'); }
    return outline(c, '#0c120d');
  };
  S.canopy = [canopy(['#1f2f22', '#284030', '#33503a']), canopy(['#1c2a20', '#24382a', '#2d4634'])];
  S.canopyThorn = [canopy(['#2a1a20', '#3a2028', '#4c2530']), canopy(['#261820', '#341c26', '#462230'])];
  const pine = () => {
    const c = mk(24, 30), g = c.getContext('2d');
    for (let i = 0; i < 4; i++) { const w = 4 + i * 2, y = 2 + i * 6; for (let k = 0; k < 7; k++) { g.fillStyle = k < 2 ? '#aebaca' : (i % 2 ? '#1e3330' : '#243b36'); const ww = Math.max(1, Math.round(w * (k + 1) / 7)); g.fillRect(12 - ww, y + k, ww * 2, 1); } }
    return outline(c, '#0b1112');
  };
  S.pine = [pine(), pine()];
  const dead = () => {
    const c = mk(24, 28), g = c.getContext('2d'); g.fillStyle = '#2e2622';
    g.fillRect(11, 8, 3, 20); g.fillRect(6, 10, 6, 2); g.fillRect(6, 5, 2, 6); g.fillRect(13, 13, 6, 2); g.fillRect(18, 7, 2, 7); g.fillRect(12, 2, 2, 7); g.fillRect(14, 4, 3, 1); g.fillRect(3, 6, 4, 1);
    return outline(c, '#0e0c0b');
  };
  S.dead = [dead()];
  const thorn = () => {
    const c = mk(16, 18), g = c.getContext('2d');
    disc(g, 8, 11, 6, '#2a1c22'); disc(g, 6, 9, 3, '#3a232c');
    g.fillStyle = '#7a1c30'; for (let i = 0; i < 5; i++) g.fillRect(3 + r() * 10 | 0, 6 + r() * 9 | 0, 2, 2);
    g.fillStyle = '#58404a'; for (let i = 0; i < 6; i++) g.fillRect(2 + r() * 12 | 0, 5 + r() * 11 | 0, 1, 1);
    return outline(c, '#0f0a0d');
  };
  S.thorn = [thorn(), thorn()];
  // 집 (48×48, 아래 22px 는 벽, 위는 지붕)
  const house = () => {
    const c = mk(48, 48), g = c.getContext('2d');
    g.fillStyle = '#4a3c30'; g.fillRect(3, 24, 42, 23);
    g.fillStyle = '#3a2f26'; for (let x = 3; x < 45; x += 6) g.fillRect(x, 24, 1, 23);
    g.fillStyle = '#231a14'; g.fillRect(20, 33, 8, 14); g.fillStyle = '#8a6a3a'; g.fillRect(26, 40, 1, 2);
    g.fillStyle = '#c9a04a'; g.fillRect(8, 31, 6, 6); g.fillRect(34, 31, 6, 6); g.fillStyle = '#3a2f26'; g.fillRect(10, 31, 1, 6); g.fillRect(36, 31, 1, 6); g.fillRect(8, 33, 6, 1); g.fillRect(34, 33, 6, 1);
    for (let y = 0; y < 26; y++) { const inset = Math.max(0, 10 - y); g.fillStyle = y % 4 === 3 ? '#231c22' : (y % 4 === 0 ? '#3d333c' : '#322a32'); g.fillRect(inset, y, 48 - inset * 2, 1); }
    g.fillStyle = '#1b161a'; g.fillRect(0, 25, 48, 1);
    return outline(c, '#0e0b0c');
  };
  S.house = house();
  const tent = () => {
    const c = mk(32, 26), g = c.getContext('2d');
    for (let y = 0; y < 22; y++) { const w = Math.round(2 + y * 0.62); g.fillStyle = y % 5 === 4 ? '#4a3a2a' : '#6a543a'; g.fillRect(16 - w, 3 + y, w * 2, 1); }
    g.fillStyle = '#1c1512'; for (let y = 0; y < 12; y++) { const w = Math.round(y * 0.3) + 1; g.fillRect(16 - w, 13 + y, w * 2, 1); }
    g.fillStyle = '#8a1f27'; g.fillRect(15, 0, 1, 4); g.fillRect(16, 0, 4, 2);
    return outline(c, '#0e0b0c');
  };
  S.tent = tent();
  const small = fn => { const c = mk(16, 16); fn(c.getContext('2d')); return outline(c, '#0e0b0c'); };
  S.grave = small(g => { g.fillStyle = '#5a5c64'; g.fillRect(5, 4, 6, 10); g.fillRect(6, 3, 4, 1); g.fillStyle = '#3f4148'; g.fillRect(7, 6, 2, 1); g.fillRect(6, 8, 4, 1); g.fillStyle = '#2a2c30'; g.fillRect(4, 14, 8, 1); });
  S.anvil = small(g => { g.fillStyle = '#2c2c32'; g.fillRect(3, 6, 11, 3); g.fillRect(1, 6, 3, 2); g.fillRect(6, 9, 5, 3); g.fillRect(4, 12, 9, 2); g.fillStyle = '#55555e'; g.fillRect(3, 6, 11, 1); });
  S.crate = small(g => { g.fillStyle = '#5a4630'; g.fillRect(2, 4, 12, 11); g.fillStyle = '#3f3122'; g.fillRect(2, 4, 12, 1); g.fillRect(2, 14, 12, 1); g.fillRect(2, 4, 1, 11); g.fillRect(13, 4, 1, 11); g.fillRect(7, 4, 2, 11); });
  S.fire = small(g => { g.fillStyle = '#3a3a40'; g.fillRect(3, 11, 10, 3); g.fillStyle = '#2a2018'; g.fillRect(4, 9, 8, 2); g.fillStyle = '#5a5a62'; g.fillRect(3, 11, 2, 1); g.fillRect(11, 11, 2, 1); });
  S.brazier = small(g => { g.fillStyle = '#2c2c32'; g.fillRect(7, 8, 2, 7); g.fillRect(5, 14, 6, 1); g.fillStyle = '#55555e'; g.fillRect(4, 6, 8, 2); g.fillRect(5, 8, 6, 1); });
  S.throne = small(g => { g.fillStyle = '#2a2a30'; g.fillRect(3, 1, 10, 14); g.fillStyle = '#6a1a22'; g.fillRect(5, 6, 6, 7); g.fillStyle = '#c9a04a'; g.fillRect(3, 1, 10, 1); g.fillRect(3, 1, 1, 5); g.fillRect(12, 1, 1, 5); });
  // 성문 (가로/세로), 부서진 성문
  const gateH = mk(48, 24), gh = gateH.getContext('2d');
  gh.fillStyle = '#3d2c20'; gh.fillRect(0, 4, 48, 20);
  gh.fillStyle = '#2a1e16'; for (let x = 5; x < 48; x += 6) gh.fillRect(x, 4, 1, 20);
  gh.fillStyle = '#5a5c66'; gh.fillRect(0, 7, 48, 2); gh.fillRect(0, 18, 48, 2); gh.fillRect(23, 4, 2, 20);
  gh.fillStyle = '#8a8c98'; for (let x = 3; x < 48; x += 6) { gh.fillRect(x, 7, 1, 1); gh.fillRect(x, 18, 1, 1); }
  gh.fillStyle = '#6a6c77'; gh.fillRect(0, 0, 48, 4); gh.fillStyle = '#3f4149'; gh.fillRect(0, 3, 48, 1);
  S.gateH = outline(gateH, '#0e0b0c');
  const gateV = mk(16, 60), gv = gateV.getContext('2d');
  gv.fillStyle = '#6a6c77'; gv.fillRect(1, 0, 14, 4);
  gv.fillStyle = '#3d2c20'; gv.fillRect(3, 4, 10, 56);
  gv.fillStyle = '#2a1e16'; for (let y = 9; y < 60; y += 6) gv.fillRect(3, y, 10, 1);
  gv.fillStyle = '#5a5c66'; gv.fillRect(5, 4, 2, 56); gv.fillRect(10, 4, 2, 56);
  S.gateV = outline(gateV, '#0e0b0c');
  const rub = mk(48, 16), rg = rub.getContext('2d');
  for (let i = 0; i < 16; i++) { rg.fillStyle = ['#3d2c20', '#2a1e16', '#5a5c66'][r() * 3 | 0]; rg.fillRect(r() * 44 | 0, 6 + r() * 8 | 0, 2 + r() * 4 | 0, 2); }
  S.rubble = rub;
  // ── 지역 지형물 (바닥 한 칸을 차지하고, 위쪽은 캐릭터를 가린다)
  const prop = (w, h, fn) => { const c = mk(w, h); fn(c.getContext('2d')); return outline(c, '#0e0b0c'); };
  const F = (g, col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  S.statue = prop(16, 30, g => { F(g, '#4a4c55', 2, 24, 12, 6); F(g, '#5c5e68', 2, 24, 12, 1); F(g, '#6a6c77', 5, 8, 6, 16); F(g, '#55575f', 9, 8, 2, 16); F(g, '#6a6c77', 3, 10, 2, 8); F(g, '#6a6c77', 11, 10, 2, 5); F(g, '#7b7d88', 5, 8, 6, 1); F(g, '#3f4149', 6, 5, 3, 3); F(g, '#3a3c44', 7, 14, 1, 6); });
  S.pillar = prop(14, 28, g => { F(g, '#4a4c55', 1, 24, 12, 4); F(g, '#62646e', 3, 6, 8, 18); F(g, '#50525b', 9, 6, 2, 18); F(g, '#42444c', 5, 6, 1, 18); F(g, '#6f717c', 2, 4, 9, 2); g.clearRect(8, 4, 4, 5); g.clearRect(10, 9, 1, 2); });
  S.wagon = prop(28, 18, g => { F(g, '#4a3826', 2, 6, 22, 6); F(g, '#3a2c1e', 2, 11, 22, 1); F(g, '#5a4630', 2, 6, 22, 1); F(g, '#3a2c1e', 8, 6, 1, 6); F(g, '#3a2c1e', 16, 6, 1, 6); F(g, '#2a2018', 23, 3, 4, 2); disc(g, 7, 13, 4, '#2a2018'); disc(g, 7, 13, 2, '#5a4630'); F(g, '#2a2018', 17, 14, 8, 2); F(g, '#6a543a', 4, 2, 9, 4); F(g, '#8a7a5a', 4, 2, 9, 1); });
  S.gallows = prop(20, 30, g => { F(g, '#3a2c1e', 3, 3, 2, 26); F(g, '#3a2c1e', 3, 3, 14, 2); F(g, '#2a2018', 5, 5, 4, 1); F(g, '#2a2018', 6, 6, 2, 1); F(g, '#8a7a5a', 14, 5, 1, 8); F(g, '#8a7a5a', 13, 13, 3, 3); g.clearRect(14, 14, 1, 1); F(g, '#2a2018', 0, 28, 9, 2); });
  S.pikes = prop(18, 28, g => { F(g, '#4a3826', 4, 4, 1, 24); F(g, '#4a3826', 12, 8, 1, 20); F(g, '#c8ccd6', 4, 1, 1, 3); F(g, '#c8ccd6', 12, 5, 1, 3); F(g, '#6a1a22', 5, 5, 5, 5); F(g, '#4a1218', 5, 9, 2, 2); F(g, '#4a1218', 8, 9, 2, 3); F(g, '#cfc9b8', 11, 10, 3, 3); F(g, '#0f0d12', 12, 11, 1, 1); });
  S.runestone = prop(14, 24, g => { F(g, '#3a4440', 3, 4, 8, 20); F(g, '#2c3532', 9, 5, 2, 19); F(g, '#465350', 4, 3, 6, 1); F(g, '#465350', 5, 2, 4, 1); F(g, '#9be36a', 6, 8, 1, 6); F(g, '#9be36a', 5, 9, 3, 1); F(g, '#9be36a', 7, 15, 1, 3); F(g, '#6fb04a', 5, 13, 1, 1); F(g, '#1e2624', 2, 22, 10, 2); });
  S.icespike = prop(16, 26, g => { for (let y = 0; y < 24; y++) { const w = Math.max(1, Math.round(y * 0.25)); F(g, y % 3 ? '#9fc8e6' : '#cfe6f6', 8 - w, 2 + y, w * 2, 1); } F(g, '#ffffff', 7, 4, 1, 10); F(g, '#6f9cc0', 9, 10, 2, 14); for (let y = 0; y < 10; y++) { const w = Math.max(1, Math.round(y * 0.2)); F(g, '#b8d8ee', 13 - w, 15 + y, w * 2, 1); } });
  S.trellis = prop(20, 28, g => { F(g, '#2a1c20', 2, 8, 2, 20); F(g, '#2a1c20', 16, 8, 2, 20); for (let x = 0; x < 16; x++) { const y = Math.round(8 - Math.sin(x / 15 * Math.PI) * 6); F(g, '#2a1c20', 2 + x, y, 1, 2); } for (let i = 0; i < 12; i++) F(g, i % 3 ? '#7a1c30' : '#c23a58', 1 + (r() * 17 | 0), 2 + (r() * 22 | 0), 2, 2); for (let i = 0; i < 8; i++) F(g, '#2f4a34', 1 + (r() * 17 | 0), 3 + (r() * 20 | 0), 2, 1); });
  S.scarecrow = prop(18, 28, g => { F(g, '#3a2c1e', 8, 6, 2, 22); F(g, '#3a2c1e', 1, 11, 16, 2); F(g, '#5a4a36', 5, 10, 8, 9); F(g, '#4a3c2c', 5, 17, 8, 2); F(g, '#8a7a5a', 6, 3, 6, 6); F(g, '#0f0d12', 7, 5, 1, 1); F(g, '#0f0d12', 10, 5, 1, 1); F(g, '#2a2018', 4, 2, 10, 2); F(g, '#2a2018', 6, 0, 6, 2); F(g, '#8a7a5a', 0, 12, 2, 3); F(g, '#8a7a5a', 16, 12, 2, 3); });
  S.skulls = prop(16, 14, g => { disc(g, 5, 9, 3, '#cfc9b8'); disc(g, 11, 10, 3, '#bdb7a6'); disc(g, 8, 5, 3, '#d8d2c2'); F(g, '#0f0d12', 7, 5, 1, 1); F(g, '#0f0d12', 9, 5, 1, 1); F(g, '#0f0d12', 4, 9, 1, 1); F(g, '#0f0d12', 11, 10, 1, 1); F(g, '#2a2c30', 1, 12, 14, 2); });
  S.well = prop(18, 22, g => { F(g, '#3a2c1e', 2, 2, 2, 14); F(g, '#3a2c1e', 14, 2, 2, 14); F(g, '#4a3826', 1, 1, 16, 2); F(g, '#8a7a5a', 8, 3, 1, 6); F(g, '#5a5c66', 2, 12, 14, 9); F(g, '#6a6c77', 2, 12, 14, 2); F(g, '#0d1218', 4, 13, 10, 1); F(g, '#42444c', 6, 15, 1, 6); F(g, '#42444c', 11, 15, 1, 6); F(g, '#42444c', 2, 17, 14, 1); });
  S.signpost = prop(16, 22, g => { F(g, '#3a2c1e', 7, 4, 2, 18); F(g, '#6a543a', 2, 5, 12, 4); F(g, '#4a3826', 2, 8, 12, 1); F(g, '#6a543a', 3, 11, 10, 3); F(g, '#2a2018', 4, 6, 6, 1); F(g, '#2a2018', 5, 12, 5, 1); });
  // 게시판, 일지 쪽지
  S.board = staticSprite(prop(26, 26, g => { F(g, '#3a2c1e', 3, 4, 2, 22); F(g, '#3a2c1e', 21, 4, 2, 22); F(g, '#5a4630', 1, 3, 24, 15); F(g, '#4a3826', 1, 16, 24, 2); F(g, '#2a2018', 0, 1, 26, 3); F(g, '#e0d6b8', 4, 6, 6, 7); F(g, '#cfc5a6', 12, 5, 5, 6); F(g, '#e0d6b8', 18, 7, 5, 8); F(g, '#8a1f27', 6, 6, 2, 2); F(g, '#8a1f27', 14, 5, 1, 1); F(g, '#6a6050', 5, 9, 4, 1); F(g, '#6a6050', 5, 11, 3, 1); F(g, '#6a6050', 19, 10, 3, 1); F(g, '#6a6050', 13, 8, 3, 1); }), 13, 25);
  S.page = staticSprite(prop(12, 12, g => { F(g, '#e8dfc4', 2, 2, 8, 9); F(g, '#cfc5a6', 2, 10, 8, 1); F(g, '#cfc5a6', 9, 2, 1, 9); F(g, '#6a6050', 4, 4, 4, 1); F(g, '#6a6050', 4, 6, 5, 1); F(g, '#6a6050', 4, 8, 3, 1); F(g, '#8a1f27', 7, 8, 2, 2); }), 6, 11);
}

/* 기울인 사본: 맞았을 때 뒤로 젖혀지는 프레임 */
function leanFrame(src, feetY) {
  const c = mk(src.width, src.height), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  g.setTransform(1, 0, 0.17, 1, -0.17 * feetY, 0); g.drawImage(src, 0, 0); return c;
}
/* 한 장짜리 그림을 유닛 스프라이트로 */
function staticSprite(c, ax, ay) { return { frames: [c, c, c, c, c, c, c], ax, ay, w: c.width, h: c.height }; }

/* ───────── 인간형 캐릭터 (24×24, 오른쪽 보기)
   프레임: 0 대기 · 1 걷기A · 2 걷기B · 3 내려치기 · 4 치켜들기 · 5 시전 · 6 피격 ───────── */
function humanoid(o) {
  const frames = [];
  for (let f = 0; f < 6; f++) {
    const c = mk(24, 24), g = c.getContext('2d');
    const R = (x, y, w, h, col) => { if (!col) return; g.fillStyle = col; g.fillRect(x, y, w, h); };
    const b = (f === 1 || f === 5) ? -1 : 0;
    const dk = shade(o.armor, 0.68), lt = shade(o.armor, 1.25);
    const blade = '#d3d9e4', wood = '#6a4a2a';
    if (o.cape) { R(6, 10 + b, 3, 9, o.cape); R(5, 13 + b, 2, 6, shade(o.cape, 0.75)); }
    if (o.shield) { R(5, 11 + b, 4, 7, o.shield); R(6, 12 + b, 2, 5, shade(o.shield, 1.35)); R(5, 11 + b, 4, 1, o.trim); }
    if (o.robe) {
      R(8, 16 + b, 8, 6 - b, o.armor); R(7, 19, 10, 3, o.armor); R(7, 21, 10, 1, dk); R(11, 16 + b, 2, 6 - b, o.trim);
    } else {
      const a = f === 1 ? 1 : 0, d = f === 2 ? 1 : 0;
      R(9, 17, 2, 5 - a, o.legs); R(13, 17, 2, 5 - d, o.legs);
      R(9, 21 - a, 3, 1, '#17151a'); R(13, 21 - d, 3, 1, '#17151a');
    }
    R(8, 10 + b, 8, 7, o.armor); R(8, 10 + b, 8, 1, lt); R(14, 11 + b, 2, 5, dk); R(8, 15 + b, 8, 1, o.trim);
    if (o.tabard) R(10, 11 + b, 3, 4, o.tabard);
    R(7, 11 + b, 1, 4, dk);
    // 머리
    R(9, 4 + b, 6, 6, o.skin); R(9, 9 + b, 6, 1, shade(o.skin, 0.78));
    if (o.helm !== 'helm') { R(13, 6 + b, 1, 2, o.eye || '#18121a'); }
    switch (o.helm) {
      case 'hood': { const hc = o.hood || (o.cape ? o.cape : dk); R(8, 3 + b, 8, 2, hc); R(8, 5 + b, 3, 5, hc); R(9, 2 + b, 5, 1, hc); R(11, 5 + b, 4, 1, shade(hc, 0.7)); break; }
      case 'helm': R(8, 3 + b, 8, 4, o.trim); R(8, 7 + b, 3, 3, o.trim); R(11, 7 + b, 5, 1, shade(o.trim, 0.7)); R(12, 6 + b, 4, 1, '#0f0d12'); R(8, 3 + b, 8, 1, shade(o.trim, 1.25)); if (o.cape) { R(10, 1 + b, 4, 2, o.cape); } break;
      case 'crown': R(9, 3 + b, 6, 2, o.hair); R(8, 4 + b, 2, 5, o.hair); R(9, 2 + b, 6, 1, '#d9b45a'); R(9, 1 + b, 1, 1, '#d9b45a'); R(11, 1 + b, 2, 1, '#f0d48a'); R(14, 1 + b, 1, 1, '#d9b45a'); break;
      case 'horn': R(8, 3 + b, 8, 3, o.trim); R(8, 6 + b, 2, 3, o.trim); R(6, 1 + b, 2, 4, '#d8d0c0'); R(16, 1 + b, 2, 4, '#d8d0c0'); R(6, 1 + b, 1, 1, '#f4eee0'); R(17, 1 + b, 1, 1, '#f4eee0'); break;
      case 'mitre': R(9, 2 + b, 6, 2, '#e4e0d0'); R(10, 0 + b, 4, 2, '#e4e0d0'); R(11, 0 + b, 2, 4, o.trim); R(8, 4 + b, 2, 5, o.hair); break;
      case 'bald': break;
      default: R(9, 3 + b, 6, 2, o.hair); R(8, 4 + b, 2, 4, o.hair); R(13, 3 + b, 2, 1, shade(o.hair, 1.3));
    }
    // 앞팔 + 무기
    if (f === 4) {                       // 치켜들기: 무기를 머리 위로
      R(15, 8, 2, 4, o.armor); R(16, 7, 1, 1, o.skin);
      switch (o.weapon) {
        case 'sword': R(17, 0, 1, 7, blade); R(16, 7, 3, 1, '#8a6a3a'); break;
        case 'axe': R(17, 0, 1, 9, wood); R(18, 0, 3, 4, '#b8bec8'); R(20, 1, 1, 2, '#e0e4ec'); break;
        case 'spear': R(7, 8, 13, 1, wood); R(20, 7, 3, 3, blade); break;
        case 'staff': R(17, 3, 1, 17, '#4a3628'); R(16, 0, 3, 3, o.orb || o.trim); R(17, 1, 1, 1, '#ffffff'); break;
        case 'xbow': R(15, 12, 6, 1, wood); R(20, 9, 1, 7, '#8a8c96'); R(16, 11, 4, 1, '#d9c9a0'); break;
        case 'claw': R(16, 5, 2, 2, '#d8d0c0'); break;
      }
    } else if (f === 5) {                // 시전: 팔을 뻗어 올림
      R(15, 8 + b, 3, 3, o.armor); R(18, 8 + b, 1, 2, o.skin);
      switch (o.weapon) {
        case 'sword': R(19, 0, 1, 9, blade); R(18, 9, 3, 1, '#8a6a3a'); R(19, 0, 1, 2, '#ffffff'); break;
        case 'axe': R(19, 1, 1, 11, wood); R(20, 1, 3, 5, '#b8bec8'); break;
        case 'spear': R(19, 0, 1, 21, wood); R(18, 0, 3, 2, blade); break;
        case 'staff': R(19, 3, 1, 17, '#4a3628'); R(18, 0, 3, 3, '#ffffff'); R(17, 1, 5, 1, o.orb || o.trim); R(19, 0, 1, 4, o.orb || o.trim); break;
        case 'xbow': R(17, 9, 6, 1, wood); R(22, 6, 1, 7, '#8a8c96'); break;
        case 'claw': R(19, 7, 2, 1, '#d8d0c0'); break;
      }
    } else if (f !== 3) {
      R(15, 11 + b, 2, 4, o.armor); R(16, 14 + b, 1, 1, o.skin);
      switch (o.weapon) {
        case 'sword': R(18, 5 + b, 1, 9, blade); R(17, 13 + b, 3, 1, '#8a6a3a'); R(18, 14 + b, 1, 1, wood); break;
        case 'axe': R(18, 4 + b, 1, 12, wood); R(19, 4 + b, 3, 5, '#b8bec8'); R(21, 5 + b, 1, 3, '#e0e4ec'); break;
        case 'spear': R(18, 2 + b, 1, 20, wood); R(18, 0 + b, 1, 3, blade); R(17, 2 + b, 3, 1, blade); break;
        case 'staff': R(18, 4 + b, 1, 18, '#4a3628'); R(17, 1 + b, 3, 3, o.orb || o.trim); R(18, 2 + b, 1, 1, '#ffffff'); break;
        case 'xbow': R(16, 14 + b, 6, 1, wood); R(21, 11 + b, 1, 7, '#8a8c96'); break;
        case 'claw': R(17, 14 + b, 2, 1, '#d8d0c0'); break;
      }
    } else {
      R(15, 11, 5, 2, o.armor); R(20, 11, 1, 2, o.skin);
      switch (o.weapon) {
        case 'sword': R(20, 11, 4, 1, blade); R(20, 9, 1, 5, '#8a6a3a'); R(21, 10, 3, 1, '#f4f6fa'); break;
        case 'axe': R(19, 12, 5, 1, wood); R(21, 8, 3, 5, '#b8bec8'); R(23, 9, 1, 3, '#e0e4ec'); break;
        case 'spear': R(14, 12, 10, 1, wood); R(22, 11, 2, 3, blade); break;
        case 'staff': R(20, 5, 1, 15, '#4a3628'); R(19, 2, 3, 3, '#ffffff'); R(18, 3, 5, 1, o.orb || o.trim); R(20, 1, 1, 5, o.orb || o.trim); break;
        case 'xbow': R(18, 12, 6, 1, wood); R(22, 9, 1, 7, '#8a8c96'); break;
        case 'claw': R(21, 11, 2, 1, '#d8d0c0'); R(21, 13, 2, 1, '#d8d0c0'); break;
      }
    }
    frames.push(outline(c));
  }
  frames.push(leanFrame(frames[0], 22));
  return { frames, ax: 12, ay: 22, w: 24, h: 24 };
}

/* 네발짐승 (24×16) */
function beast(body, belly, eye) {
  const frames = [];
  for (let f = 0; f < 4; f++) {
    const c = mk(24, 16), g = c.getContext('2d');
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const hx = f === 3 ? 1 : 0, a = f === 1 ? 1 : 0, d = f === 2 ? 1 : 0;
    R(1, 5, 4, 2, body); R(0, 4, 2, 2, shade(body, 0.8));
    R(4, 6, 12, 5, body); R(4, 6, 12, 1, shade(body, 1.25)); R(5, 10, 10, 1, belly);
    R(14 + hx, 4, 6, 5, body); R(19 + hx, 6, 3, 2, shade(body, 0.85)); R(21 + hx, 6, 1, 1, '#0d0b10');
    R(14 + hx, 2, 2, 2, body); R(17 + hx, 2, 2, 2, body);
    R(18 + hx, 5, 1, 1, eye);
    if (f === 3) { R(19 + hx, 8, 3, 1, '#e8e4dc'); }
    R(5, 11, 2, 3 - a, shade(body, 0.75)); R(8, 11, 2, 3 - d, shade(body, 0.75)); R(12, 11, 2, 3 - d, shade(body, 0.75)); R(15, 11, 2, 3 - a, shade(body, 0.75));
    frames.push(outline(c));
  }
  // 4·5 웅크리기(덮치기 직전), 6 피격
  const crouch = mk(24, 16), cg = crouch.getContext('2d'); cg.imageSmoothingEnabled = false; cg.drawImage(frames[0], 0, 0, 24, 16, -1, 2, 24, 14);
  frames.push(crouch, crouch, leanFrame(frames[0], 14));
  return { frames, ax: 11, ay: 14, w: 24, h: 16 };
}

function genUnitSprites() {
  const S = GFX.spr;
  for (const k in CLASSES) S['cls_' + k] = humanoid(CLASSES[k].look);
  S.wolf = beast('#5a5a62', '#7a7a82', '#ffcf5a');
  S.frostwolf = beast('#a8b8c8', '#d0dce8', '#6ad0ff');
  S.skel = humanoid({ skin: '#d8d2c2', hair: '#d8d2c2', armor: '#bdb7a6', trim: '#8a8474', legs: '#cfc9b8', helm: 'bald', weapon: 'sword', eye: '#000000' });
  S.deserter = humanoid({ skin: '#c79a78', hair: '#3a2a20', armor: '#5a4636', trim: '#8a6a3a', legs: '#3a3028', helm: 'none', weapon: 'axe', cape: '#3a2a22' });
  S.bowman = humanoid({ skin: '#c79a78', hair: '#2a2420', armor: '#44503c', trim: '#8a6a3a', legs: '#30302a', helm: 'hood', weapon: 'xbow', hood: '#2e3a2a' });
  S.ghoul = humanoid({ skin: '#6f8a66', hair: '#3a4a36', armor: '#3a4038', trim: '#2a302a', legs: '#4a5a44', helm: 'bald', weapon: 'claw', eye: '#ffe36a' });
  S.cultist = humanoid({ skin: '#b8b0a0', hair: '#111111', armor: '#2c3a2a', trim: '#9be36a', legs: '#1c241c', helm: 'hood', weapon: 'staff', robe: true, hood: '#1e2a1e' });
  S.wraith = humanoid({ skin: '#cfe6f6', hair: '#eaf4ff', armor: '#7fa6c6', trim: '#d6eeff', legs: '#7fa6c6', helm: 'hood', weapon: 'staff', robe: true, hood: '#5a84a6', eye: '#ffffff' });
  S.thornkn = humanoid({ skin: '#c0a0a0', hair: '#2a1018', armor: '#4a2a34', trim: '#8a3a4c', legs: '#2a1a20', helm: 'helm', weapon: 'spear', cape: '#6a1028', shield: '#3a1a22' });
  S.rosewitch = humanoid({ skin: '#ecd6d0', hair: '#8a1630', armor: '#5a1228', trim: '#ff6f91', legs: '#3a0a18', helm: 'none', weapon: 'staff', robe: true });
  S.ashguard = humanoid({ skin: '#8a8a8a', hair: '#333333', armor: '#44444c', trim: '#c9a04a', legs: '#2c2c32', helm: 'helm', weapon: 'sword', cape: '#4a1014', shield: '#33333a' });
  S.ashwraith = humanoid({ skin: '#a09890', hair: '#555555', armor: '#3c3430', trim: '#ffb36a', legs: '#3c3430', helm: 'hood', weapon: 'staff', robe: true, hood: '#2a2420', eye: '#ffb36a' });
  for (const c of CASTLES) S['lord_' + c.id] = humanoid(c.lord.look);
  // 마을 사람
  S.oswin = humanoid({ skin: '#c9a88c', hair: '#c8c8c8', armor: '#3a3a40', trim: '#6a6a70', legs: '#2a2a2e', helm: 'hood', weapon: 'none', robe: true, hood: '#2c2c32' });
  S.smith = humanoid({ skin: '#b98a6a', hair: '#2a1a12', armor: '#5a3a2a', trim: '#2a2a2a', legs: '#3a302a', helm: 'bald', weapon: 'none' });
  S.merchant = humanoid({ skin: '#d9b08c', hair: '#6a4a2a', armor: '#6a5a2a', trim: '#c9a04a', legs: '#3a2a20', helm: 'none', weapon: 'none', robe: true });
  S.captain = humanoid({ skin: '#c79a78', hair: '#1a1a1a', armor: '#4a4a52', trim: '#8a1f27', legs: '#2a2a30', helm: 'none', weapon: 'spear', cape: '#8a1f27' });
  S.steward = humanoid({ skin: '#d9b08c', hair: '#4a4a4a', armor: '#2a2a3a', trim: '#d9b45a', legs: '#1a1a2a', helm: 'none', weapon: 'none', robe: true });
}

/* 세력 색을 입힌 병사 (근접/원거리) — 캐시 */
function soldierSprite(color, ranged, elite) {
  const key = 'sol_' + color + (ranged ? 'r' : 'm') + (elite ? 'e' : '');
  if (!GFX.spr[key]) {
    GFX.spr[key] = humanoid(ranged
      ? { skin: '#c79a78', hair: '#2a2420', armor: '#3a3a42', trim: color, legs: '#2a2a30', helm: 'hood', hood: shade(color, 0.6), weapon: 'xbow', tabard: color }
      : { skin: '#c79a78', hair: '#2a2420', armor: elite ? '#3a3a44' : '#555762', trim: elite ? '#d9b45a' : '#8a8c98', legs: '#2a2a30', helm: elite ? 'horn' : 'helm', weapon: elite ? 'axe' : 'sword', cape: color, shield: color, tabard: color });
  }
  return GFX.spr[key];
}
function advSprite(i) {
  const key = 'adv_' + i;
  if (!GFX.spr[key]) {
    const pal = [['#6a7486', '#7a1f27', 'sword', 'helm'], ['#3d4a3a', '#20242c', 'xbow', 'hood'], ['#3a2d4a', null, 'staff', 'hood'], ['#5a4636', '#2a3a5a', 'axe', 'none'], ['#444c5c', '#2a5a3a', 'spear', 'helm']][i % 5];
    GFX.spr[key] = humanoid({ skin: '#d0a888', hair: ['#2a2420', '#6a4a2a', '#c8b070'][i % 3], armor: pal[0], trim: '#aeb7c8', legs: '#2c2c34', cape: pal[1], helm: pal[3], weapon: pal[2], robe: pal[2] === 'staff' });
  }
  return GFX.spr[key];
}

function bannerSprite(color) {
  if (!GFX.banners[color]) {
    const c = mk(20, 34), g = c.getContext('2d');
    g.fillStyle = '#5a4a3a'; g.fillRect(4, 2, 2, 31); g.fillStyle = '#d9b45a'; g.fillRect(3, 0, 4, 3);
    g.fillStyle = color; g.fillRect(6, 4, 11, 13); g.fillStyle = shade(color, 0.7); g.fillRect(6, 15, 11, 2); g.fillRect(14, 4, 3, 13);
    g.clearRect(10, 15, 3, 2); g.clearRect(11, 13, 1, 2);
    g.fillStyle = '#0f0d12'; g.fillRect(9, 8, 4, 3); g.fillRect(8, 7, 2, 2); g.fillRect(12, 9, 3, 1); g.fillRect(10, 11, 1, 2);
    g.fillStyle = '#3a3a40'; g.fillRect(2, 32, 6, 2);
    GFX.banners[color] = outline(c, '#0e0b0c');
  }
  return GFX.banners[color];
}

function initGfx() { genTiles(); genObstacles(); genUnitSprites(); }
