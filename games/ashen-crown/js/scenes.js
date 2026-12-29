'use strict';
/* 잿빛 왕관 — 배경 그림: 시작 화면과 이야기 장면 뒤에 까는 절차적 픽셀 풍경 (외부 이미지 없음) */

const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function noise1(x, s) { const i = Math.floor(x), f = x - i, a = hash1(i, s), b = hash1(i + 1, s), t = f * f * (3 - 2 * f); return a + (b - a) * t; }
function hash1(i, s) { let h = (i * 374761393 + s * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

/* 장면 정의. sky: 위→지평선 색, hz: 지평선 높이(0~1), castle: 성의 생김새, props: 앞쪽 실루엣 */
const SCENES = {
  title:   { seed: 3,  sky: ['#08070d', '#15101c', '#2c1a24', '#5a2a26'], hz: 0.68, moon: { x: 0.53, y: 0.2, r: 0.1, col: '#e6d8b8', crack: true }, cloud: 'rgba(40,24,34,0.55)', ridge: '#191320', hill: '#100d14',
             castle: { x: 0.5, w: 1.05, h: 0.36, towers: 7, style: 'royal', col: '#0b0910', rim: '#3a2630', lit: '#ffb36a' }, fg: '#060508', props: ['dead', 'pikes', 'graves'], part: 'ash' },
  intro:   { seed: 5,  sky: ['#0a0810', '#1a1220', '#3a1c22', '#7a3424'], hz: 0.66, moon: { x: 0.3, y: 0.24, r: 0.09, col: '#e6d8b8', crack: true }, cloud: 'rgba(60,30,30,0.5)', ridge: '#1c1420', hill: '#120e16',
             castle: { x: 0.56, w: 1.0, h: 0.34, towers: 7, style: 'royal', col: '#0c0a10', rim: '#4a2a2c', lit: '#ff9a4a' }, fg: '#070608', props: ['dead', 'pikes'], part: 'ash', bake: 160 },
  village: { seed: 8,  sky: ['#080a10', '#10161e', '#1c2826', '#2e3a30'], hz: 0.64, moon: { x: 0.78, y: 0.2, r: 0.06, col: '#cfd8e0' }, cloud: 'rgba(20,28,30,0.55)', ridge: '#111a18', hill: '#0c1210',
             castle: null, fg: '#070a08', props: ['graves', 'dead', 'fire', 'banner'], part: 'ash', bake: 90 },
  iron:    { seed: 11, sky: ['#120a08', '#24120c', '#4a2010', '#8a4018'], hz: 0.66, moon: { x: 0.2, y: 0.3, r: 0.07, col: '#ffb070' }, cloud: 'rgba(50,22,12,0.55)', ridge: '#20120c', hill: '#140c08',
             castle: { x: 0.52, w: 0.86, h: 0.26, towers: 4, style: 'fort', col: '#0e0806', rim: '#5a2c18', lit: '#ff8a4a' }, fg: '#080504', props: ['pikes', 'dead'], part: 'ember', bake: 110 },
  tower:   { seed: 14, sky: ['#040a0a', '#0a1614', '#143026', '#2a5038'], hz: 0.68, moon: { x: 0.76, y: 0.22, r: 0.07, col: '#b8e8a0' }, cloud: 'rgba(14,34,28,0.6)', ridge: '#0c1a16', hill: '#08120f',
             castle: { x: 0.5, w: 0.5, h: 0.5, towers: 3, style: 'spire', col: '#050908', rim: '#1e3a2c', lit: '#9be36a' }, fg: '#030706', props: ['reeds', 'dead', 'fog'], part: 'firefly', bake: 60 },
  frost:   { seed: 17, sky: ['#080e1c', '#122036', '#2a4666', '#6a90b4'], hz: 0.66, moon: { x: 0.26, y: 0.22, r: 0.08, col: '#eef6ff' }, cloud: 'rgba(30,50,76,0.5)', ridge: '#27405c', hill: '#b8c8d8',
             castle: { x: 0.54, w: 0.9, h: 0.3, towers: 5, style: 'fort', col: '#0e1826', rim: '#5a84a8', lit: '#9fd8ff' }, fg: '#dfe8f0', props: ['pines'], part: 'snow', bake: 260 },
  rose:    { seed: 20, sky: ['#10050c', '#240c18', '#4a1628', '#8a2a44'], hz: 0.66, moon: { x: 0.74, y: 0.24, r: 0.08, col: '#ffc0cc' }, cloud: 'rgba(54,16,32,0.55)', ridge: '#200a16', hill: '#14060e',
             castle: { x: 0.48, w: 0.84, h: 0.32, towers: 5, style: 'spire', col: '#0c0409', rim: '#5a1c30', lit: '#ff6f91' }, fg: '#080306', props: ['thorns', 'dead'], part: 'petal', bake: 120 },
  crown:   { seed: 23, hall: true },
  wear:    { seed: 26, sky: ['#0a0810', '#1c1420', '#40222a', '#9a5a30'], hz: 0.66, moon: { x: 0.5, y: 0.2, r: 0.1, col: '#ffd890' }, cloud: 'rgba(60,34,30,0.5)', ridge: '#1c1420', hill: '#120e16',
             castle: { x: 0.5, w: 1.0, h: 0.36, towers: 7, style: 'royal', col: '#0c0a10', rim: '#6a4a2c', lit: '#ffd24a', flags: '#d9b45a' }, fg: '#070608', props: ['pikes', 'banner'], part: 'ash', bake: 140 },
  break:   { seed: 29, sky: ['#1c2440', '#3a4a70', '#8a7a8a', '#e8b080'], hz: 0.66, moon: { x: 0.5, y: 0.6, r: 0.13, col: '#fff0c8' }, cloud: 'rgba(255,220,190,0.25)', ridge: '#4a4a66', hill: '#2a2c3e',
             castle: { x: 0.5, w: 1.0, h: 0.34, towers: 7, style: 'royal', col: '#1a1c2a', rim: '#c89a78', lit: '#2a2c3e', ruin: true }, fg: '#12131c', props: ['banner', 'graves'], part: null },
  bury:    { seed: 32, sky: ['#0c1018', '#1a2430', '#3a4a4c', '#9a9478'], hz: 0.64, moon: { x: 0.22, y: 0.5, r: 0.07, col: '#f0e8c8' }, cloud: 'rgba(40,52,56,0.45)', ridge: '#1a2624', hill: '#101816',
             castle: null, fg: '#0a100e', props: ['graves', 'banner', 'graves', 'fire'], part: 'ash', bake: 40 }
};

function paintSky(W, H, S) {
  const c = mk(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data, r = rng32(S.seed);
  const cols = S.sky.map(hexRgb), n = cols.length - 1, hz = H * S.hz;
  for (let y = 0; y < H; y++) {
    const t = Math.min(0.999, y / hz) * n, i = t | 0, f = t - i;
    for (let x = 0; x < W; x++) { const k = f > (BAYER[(x & 3) + (y & 3) * 4] + 0.5) / 16 ? cols[i + 1] : cols[i], p = (y * W + x) * 4; d[p] = k[0]; d[p + 1] = k[1]; d[p + 2] = k[2]; d[p + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
  g.fillStyle = 'rgba(200,200,220,0.5)'; for (let i = 0; i < W * H / 1400; i++) g.fillRect(r() * W | 0, r() * hz * 0.7 | 0, 1, 1);
  const m = S.moon;
  if (m) {
    const mx = Math.round(W * m.x), my = Math.round(H * m.y), mr = Math.max(5, Math.round(Math.min(W, H) * m.r));
    g.globalAlpha = 0.1; disc(g, mx, my, Math.round(mr * 2.1), m.col); g.globalAlpha = 0.16; disc(g, mx, my, Math.round(mr * 1.5), m.col); g.globalAlpha = 1;
    disc(g, mx, my, mr, m.col); disc(g, mx - mr * 0.3 | 0, my - mr * 0.2 | 0, mr * 0.22 | 0, shade(m.col, 0.86)); disc(g, mx + mr * 0.35 | 0, my + mr * 0.3 | 0, mr * 0.16 | 0, shade(m.col, 0.86));
    if (m.crack) { g.fillStyle = S.sky[1]; let x = mx - mr * 0.1; for (let y = -mr; y <= mr; y++) { x += (r() - 0.45) * 1.6; g.fillRect(Math.round(x), my + y, 1 + (r() < 0.25 ? 1 : 0), 1); } }
  }
  g.fillStyle = S.cloud;
  for (let i = 0; i < 7; i++) { const cx = r() * W, cy = hz * (0.12 + r() * 0.6), w = W * (0.12 + r() * 0.22); for (let k = 0; k < 4; k++) { const ww = w * (1 - Math.abs(k - 1.5) * 0.28); g.fillRect(Math.round(cx - ww / 2 + (r() - 0.5) * 8), Math.round(cy + k * 2), Math.round(ww), 2); } }
  g.fillStyle = S.ridge;
  for (let x = 0; x < W; x++) { const y = hz - H * 0.07 - noise1(x / 30, S.seed) * H * 0.12 - noise1(x / 8, S.seed + 1) * H * 0.03; g.fillRect(x, Math.round(y), 1, H); }
  return c;
}

/* 언덕 위의 성. 창문 위치를 c.wins 에 남겨 시작 화면에서 불빛을 깜박인다 */
function paintCastle(W, H, S) {
  const c = mk(W, H), g = c.getContext('2d'), C = S.castle, r = rng32(S.seed + 2), hz = H * S.hz;
  c.wins = []; c.flags = [];
  const cx = Math.round(W * (C ? C.x : 0.5)), U = Math.min(W, H * 1.5), hw = U * 0.62, hh = H * 0.1;
  g.fillStyle = S.hill;
  for (let x = 0; x < W; x++) { const k = (x - cx) / hw, y = hz + H * 0.03 - hh * Math.max(0, 1 - k * k) - noise1(x / 22, S.seed + 4) * H * 0.03; g.fillRect(x, Math.round(y), 1, H); }
  if (!C) return c;
  const base = Math.round(hz + H * 0.03 - hh) + 3, w = Math.round(U * C.w * 0.52), h = Math.round(H * C.h);
  const F = (col, x, y, ww, hh2) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(ww)), Math.max(1, Math.round(hh2))); };
  const crenel = (x, y, ww) => { for (let i = 1; i < ww - 1; i += 4) g.clearRect(Math.round(x) + i, Math.round(y), 2, 2); };
  // 성벽
  const wallH = Math.round(h * 0.34); F(C.col, cx - w / 2, base - wallH, w, wallH + 8); crenel(cx - w / 2, base - wallH, w);
  // 탑
  for (let i = 0; i < C.towers; i++) {
    const k = C.towers === 1 ? 0.5 : i / (C.towers - 1), mid = 1 - Math.abs(k - 0.5) * 2;
    const tw = Math.round(8 + mid * 8 + r() * 4), th = Math.round(h * (0.5 + mid * 0.5) * (0.85 + r() * 0.3) * (C.style === 'spire' ? 1.15 : 1));
    const tx = Math.round(cx - w / 2 + k * (w - tw)), ty = base - th;
    if (C.ruin && i % 3 === 1) { F(C.col, tx, ty + th * 0.45, tw, th * 0.55 + 4); for (let q = 0; q < tw; q++) g.clearRect(tx + q, Math.round(ty + th * 0.45), 1, Math.round(r() * 5)); continue; }
    F(C.col, tx, ty, tw, th + 4); F(C.rim, tx, ty, 1, th);
    if (C.style === 'fort' || (C.style === 'royal' && i % 2)) { F(C.col, tx - 1, ty - 2, tw + 2, 3); crenel(tx - 1, ty - 2, tw + 2); }
    else { const rh = Math.round(tw * (C.style === 'spire' ? 1.5 : 0.9)); for (let y = 0; y < rh; y++) { const ww = Math.max(1, Math.round(tw * (y + 1) / rh / 2)); F(C.col, tx + tw / 2 - ww, ty - rh + y, ww * 2, 1); } F(C.rim, tx + tw / 2 - 1, ty - rh, 1, 2); c.flags.push({ x: Math.round(tx + tw / 2), y: ty - rh }); }
    for (let q = 0; q < 1 + mid * 3; q++) { const wx = tx + 2 + (r() * (tw - 5) | 0), wy = ty + 4 + (r() * (th - 10) | 0); c.wins.push({ x: wx, y: wy }); }
  }
  // 성문과 불빛
  F('#000000', cx - 3, base - 8, 6, 9); F(C.col, cx - 3, base - 8, 1, 1); F(C.col, cx + 2, base - 8, 1, 1);
  g.fillStyle = C.lit; for (const q of c.wins) g.fillRect(q.x, q.y, 1, 2);
  g.globalAlpha = 0.5; g.fillRect(cx - 1, base - 4, 2, 4); g.globalAlpha = 1;
  if (C.flags) { g.fillStyle = C.flags; for (const f of c.flags) { g.fillRect(f.x, f.y - 6, 1, 6); g.fillRect(f.x + 1, f.y - 6, 4, 3); } }
  return c;
}

/* 앞쪽 실루엣: 무덤, 죽은 나무, 창과 깃발, 가시, 소나무 */
function paintFore(W, H, S) {
  const c = mk(W, H), g = c.getContext('2d'), r = rng32(S.seed + 6), col = S.fg;
  const gy = x => Math.round(H * 0.86 - noise1(x / 26, S.seed + 7) * H * 0.07 + Math.abs(x - W / 2) / W * H * -0.04);
  g.fillStyle = col; for (let x = 0; x < W; x++) g.fillRect(x, gy(x), 1, H);
  const F = (x, y, w, h, cc) => { g.fillStyle = cc || col; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
  c.fires = []; c.banner = null;
  const each = (n, fn) => { for (let i = 0; i < n; i++) { const x = Math.round((i + 0.2 + r() * 0.6) / n * W); fn(x, gy(x)); } };
  for (const p of S.props) {
    if (p === 'graves') each(Math.round(W / 34), (x, y) => { if (r() < 0.5) { F(x, y - 9, 2, 10); F(x - 2, y - 7, 6, 2); } else { F(x - 2, y - 7, 5, 8); F(x - 1, y - 8, 3, 1); } });
    else if (p === 'dead') each(Math.round(W / 70) + 1, (x, y) => { const h = 22 + r() * 22; F(x, y - h, 2, h + 2); for (let k = 0; k < 4; k++) { const by = y - h * (0.4 + k * 0.17), d = k % 2 ? 1 : -1, bl = 5 + r() * 9; for (let q = 0; q < bl; q++) F(x + d * q, by - q * 0.6, 1, 1); F(x + d * bl, by - bl * 0.6 - 3, 1, 4); } });
    else if (p === 'pikes') each(Math.round(W / 60) + 1, (x, y) => { const h = 16 + r() * 14; F(x, y - h, 1, h + 2); F(x, y - h - 2, 1, 2, '#3a3a44'); if (r() < 0.6) { F(x + 1, y - h + 1, 5, 4, S.castle ? shade(S.castle.rim, 0.9) : '#3a1016'); g.clearRect(x + 4, Math.round(y - h + 4), 2, 1); } });
    else if (p === 'pines') each(Math.round(W / 30), (x, y) => { const h = 18 + r() * 20; for (let k = 0; k < h; k++) { const ww = 1 + (k % 6) * 0.9 + k * 0.12; F(x - ww, y - h + k, ww * 2, 1, '#0e1826'); } F(x - 1, y - 2, 2, 4, '#0e1826'); F(x - 2, y - h, 3, 2, '#dfe8f0'); });
    else if (p === 'thorns') each(Math.round(W / 26), (x, y) => { const h = 6 + r() * 12; for (let k = 0; k < 14; k++) { const a = k / 13 * Math.PI; F(x + Math.cos(a) * 9, y - Math.sin(a) * h, 2, 2); } if (r() < 0.7) F(x + 3, y - h, 2, 2, '#b03a54'); });
    else if (p === 'reeds') each(Math.round(W / 9), (x, y) => { const h = 4 + r() * 9; F(x, y - h, 1, h); if (r() < 0.4) F(x, y - h - 2, 1, 3, '#16241e'); });
    else if (p === 'fog') { g.fillStyle = 'rgba(110,170,140,0.10)'; for (let k = 0; k < 4; k++) g.fillRect(0, Math.round(H * (0.62 + k * 0.06)), W, 3 + k); }
    else if (p === 'fire') { const x = Math.round(W * 0.62), y = gy(x); F(x - 3, y - 2, 7, 2, '#1a1410'); c.fires.push({ x, y: y - 3 }); F(x - 2, y - 6, 4, 4, '#ff8a2a'); F(x - 1, y - 5, 2, 3, '#ffd24a'); }
    else if (p === 'banner') { const x = Math.round(W * (S.bannerX || 0.34)), y = gy(x); F(x, y - 30, 1, 31, '#2a2018'); F(x - 1, y - 32, 3, 2, '#d9b45a'); c.banner = { x: x + 1, y: y - 29 }; if (!S.liveFlag) drawFlag(g, x + 1, y - 29, 0); }
  }
  return c;
}
/* 까마귀 깃발 (바람에 따라 t 로 흔들린다) */
function drawFlag(g, x, y, t) {
  for (let i = 0; i < 11; i++) { const dy = Math.round(Math.sin(t * 3 + i * 0.55) * (i / 8)), h = i > 8 ? 9 - (i - 8) * 2 : 10; g.fillStyle = i % 4 === 3 ? '#b8963e' : '#d9b45a'; g.fillRect(x + i, y + dy, 1, h); if (i > 2 && i < 8) { g.fillStyle = '#0f0d12'; g.fillRect(x + i, y + dy + 3 + (i === 3 || i === 7 ? 1 : 0), 1, i === 5 ? 4 : 2); } }
}

/* 왕좌의 방 (재의 왕과의 대면) */
function paintHall(W, H) {
  const c = mk(W, H), g = c.getContext('2d'), r = rng32(23), cx = W / 2 | 0;
  const F = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
  F('#07060a', 0, 0, W, H); const fl = Math.round(H * 0.7);
  for (let y = fl; y < H; y++) F(y % 6 < 1 ? '#0d0c12' : '#15141b', 0, y, W, 1);
  // 높은 창과 빛줄기
  for (let i = -2; i <= 2; i++) { if (!i) continue; const x = cx + i * W * 0.17; F('#2a2028', x - 4, H * 0.12, 8, H * 0.34); F('#5a3a30', x - 3, H * 0.13, 6, H * 0.32); F('#07060a', x, H * 0.13, 1, H * 0.32);
    g.globalAlpha = 0.07; g.fillStyle = '#ffb36a'; g.beginPath(); g.moveTo(x - 3, H * 0.45); g.lineTo(x + 3, H * 0.45); g.lineTo(x + 3 - i * 18, H); g.lineTo(x - 22 - i * 18, H); g.fill(); g.globalAlpha = 1; }
  // 기둥
  for (let i = 0; i < 4; i++) { const d = 1 - i * 0.18, off = W * (0.47 - i * 0.085), pw = 14 * d, top = H * 0.04 * i; for (const s of [-1, 1]) { const x = cx + s * off - pw / 2; F('#1c1a22', x, top, pw, fl - top + 10 * d); F('#2a2832', x, top, 2, fl - top + 10 * d); F('#121118', x - 2, fl + 6 * d, pw + 4, 4); F('#121118', x - 2, top, pw + 4, 3); } }
  // 융단과 단
  for (let y = fl; y < H; y++) { const k = (y - fl) / (H - fl), w = 10 + k * W * 0.3; F(y % 5 ? '#531920' : '#3c1218', cx - w / 2, y, w, 1); }
  F('#1c1a22', cx - 30, fl - 6, 60, 8); F('#2a2832', cx - 30, fl - 6, 60, 1); F('#15141b', cx - 22, fl - 11, 44, 6);
  // 옥좌와 왕
  F('#121118', cx - 11, fl - 54, 22, 44); F('#2a2832', cx - 11, fl - 54, 22, 2); F('#d9b45a', cx - 11, fl - 56, 2, 4); F('#d9b45a', cx + 9, fl - 56, 2, 4); F('#d9b45a', cx - 1, fl - 59, 2, 6);
  F('#3a3a40', cx - 6, fl - 32, 12, 20); F('#5a1016', cx - 8, fl - 30, 3, 18); F('#5a1016', cx + 5, fl - 30, 3, 18); F('#8a8a8a', cx - 3, fl - 40, 6, 7); F('#ffb36a', cx - 2, fl - 37, 1, 1); F('#ffb36a', cx + 1, fl - 37, 1, 1);
  F('#d9b45a', cx - 4, fl - 43, 8, 2); F('#d9b45a', cx - 4, fl - 45, 1, 2); F('#f0d48a', cx - 1, fl - 46, 2, 3); F('#d9b45a', cx + 3, fl - 45, 1, 2); F('#0b0910', cx, fl - 46, 1, 5);
  // 화로
  for (const s of [-1, 1]) { const x = cx + s * 44; F('#2c2c32', x - 1, fl - 20, 2, 16); F('#55555e', x - 4, fl - 23, 8, 3); F('#ff8a2a', x - 3, fl - 28, 6, 5); F('#ffd24a', x - 2, fl - 26, 4, 3); g.globalAlpha = 0.12; disc(g, x, fl - 26, 20, '#ff8a2a'); g.globalAlpha = 1; }
  g.fillStyle = 'rgba(190,190,198,0.5)'; for (let i = 0; i < W * H / 500; i++) g.fillRect(r() * W | 0, r() * H | 0, 1, 1);
  return c;
}

const PART_COL = { ash: 'rgba(200,200,210,0.5)', ember: 'rgba(255,150,70,0.75)', snow: 'rgba(240,246,252,0.8)', petal: 'rgba(255,120,150,0.7)', firefly: 'rgba(170,240,130,0.85)' };
/* 이야기 장면용 한 장짜리 배경 */
function paintScene(key, W, H) {
  const S = SCENES[key] || SCENES.intro;
  if (S.hall) return paintHall(W, H);
  const c = paintSky(W, H, S), g = c.getContext('2d'), r = rng32(S.seed + 9);
  g.drawImage(paintCastle(W, H, S), 0, 0); g.drawImage(paintFore(W, H, S), 0, 0);
  if (S.part && S.bake) { g.fillStyle = PART_COL[S.part]; for (let i = 0; i < S.bake * W * H / 57600; i++) { const z = r() < 0.25 ? 2 : 1; g.fillRect(r() * W | 0, r() * H | 0, z, S.part === 'petal' ? 1 : z); } }
  return c;
}

/* ───────── 시작 화면: 겹겹이 움직이는 배경 ───────── */
const TitleBg = { w: 0, h: 0, k: 1, sky: null, castle: null, fore: null, cv: null, parts: [], crows: [], t: 0 };
function buildTitleBg(pw, ph) {
  const B = TitleBg, k = Math.max(2, Math.round(Math.min(pw, ph) / 200));
  const w = Math.ceil(pw / k), h = Math.ceil(ph / k); if (B.w === w && B.h === h) return;
  B.w = w; B.h = h; B.k = k; const S = SCENES.title, LW = w + 40;
  B.sky = paintSky(LW, h, S); B.castle = paintCastle(LW, h, S); B.fore = paintFore(LW, h, Object.assign({}, S, { props: ['dead', 'pikes', 'graves', 'banner'], liveFlag: true, bannerX: 0.5 }));
  B.cv = mk(w, h); B.parts = []; for (let i = 0; i < w * h / 420; i++) B.parts.push({ x: Math.random() * w, y: Math.random() * h, v: 6 + Math.random() * 14, d: Math.random() * 6.28, z: Math.random() < 0.2 ? 2 : 1 });
  B.crows = []; for (let i = 0; i < 5; i++) B.crows.push({ x: Math.random() * w, y: h * (0.12 + Math.random() * 0.3), v: 9 + Math.random() * 10, p: Math.random() * 6 });
}
function renderTitleBg(g, pw, ph, dt) {
  buildTitleBg(pw, ph);
  const B = TitleBg, c = B.cv.getContext('2d'), w = B.w, h = B.h; B.t += dt;
  const pan = (Math.sin(B.t / 11) * 0.5 + 0.5) * 40;
  c.drawImage(B.sky, -Math.round(pan * 0.25) - 10, 0);
  const cx = -Math.round(pan * 0.55) - 6; c.drawImage(B.castle, cx, 0);
  const lit = SCENES.title.castle.lit, tk = B.t * 3 | 0;
  B.castle.wins.forEach((q, i) => { if (hash1(i, tk + (i * 7)) < 0.12) { c.fillStyle = '#0b0910'; c.fillRect(q.x + cx, q.y, 1, 2); } else if (hash1(i, tk) < 0.2) { c.fillStyle = '#fff0c0'; c.fillRect(q.x + cx, q.y, 1, 1); } });
  c.fillStyle = lit; c.globalAlpha = 0.06 + Math.sin(B.t * 2) * 0.02; c.fillRect(0, Math.round(h * 0.6), w, Math.round(h * 0.1)); c.globalAlpha = 1;
  // 까마귀
  c.fillStyle = '#060508';
  for (const k of B.crows) { k.x += k.v * dt; if (k.x > w + 6) { k.x = -6; k.y = h * (0.1 + Math.random() * 0.32); } const f = Math.sin(B.t * 7 + k.p) > 0 ? 1 : 0, x = k.x | 0, y = (k.y + Math.sin(B.t + k.p) * 3) | 0; c.fillRect(x, y, 2, 1); c.fillRect(x - 2, y - f, 2, 1); c.fillRect(x + 2, y - f, 2, 1); }
  const fx = -Math.round(pan); c.drawImage(B.fore, fx, 0);
  if (B.fore.banner) drawFlag(c, B.fore.banner.x + fx, B.fore.banner.y, B.t);
  // 재
  c.fillStyle = 'rgba(205,205,215,0.5)';
  for (const a of B.parts) { a.y += a.v * dt; a.x += (Math.sin(a.d + a.y * 0.05) * 5 - 4) * dt; if (a.y > h) { a.y = -2; a.x = Math.random() * w; } if (a.x < -2) a.x = w; c.fillRect(a.x | 0, a.y | 0, a.z, a.z); }
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(B.cv, 0, 0, w * B.k, h * B.k);
}
