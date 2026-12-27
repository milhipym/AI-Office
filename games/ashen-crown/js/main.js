'use strict';
/* 잿빛 왕관 — 렌더링, 루프, 저장, 시작 화면 */

const View = { cv: null, ctx: null, dpr: 1, s: 3, vw: 0, vh: 0, camX: 0, camY: 0, light: null, lctx: null, ash: [], cssW: 0, cssH: 0 };
const SAVE_KEY = 'ashen-crown-save-v1';
const FONT = 'Galmuri11, "Noto Sans KR", sans-serif';

function resize() {
  const box = $('game').getBoundingClientRect(), V = View;
  V.cssW = Math.max(200, box.width); V.cssH = Math.max(200, box.height);
  V.dpr = Math.min(window.devicePixelRatio || 1, 3);
  const z = Math.max(2, Math.min(4, Math.round(Math.sqrt(V.cssW * V.cssH) / 330)));
  V.s = Math.max(2, Math.round(z * V.dpr));
  V.cv.width = Math.round(V.cssW * V.dpr); V.cv.height = Math.round(V.cssH * V.dpr);
  V.vw = V.cv.width / V.s; V.vh = V.cv.height / V.s;
  V.light = mk(Math.ceil(V.vw) + 2, Math.ceil(V.vh) + 2); V.lctx = V.light.getContext('2d');
  V.ash = []; for (let i = 0; i < 70; i++) V.ash.push({ x: Math.random() * V.cssW, y: Math.random() * V.cssH, v: 14 + Math.random() * 26, d: Math.random() * 6.28, z: 1 + (Math.random() * 2 | 0) });
}

function drawUnit(g, u) {
  const x = Math.round(u.x), y = Math.round(u.y);
  if (u.kind === 'gate') {
    if (u.dead) return;
    if (u.horiz) g.drawImage(GFX.spr.gateH, x - 24, y - 16); else g.drawImage(GFX.spr.gateV, x - 8, y - 36);
    if (u.flash > 0) { g.globalAlpha = 0.35; g.fillStyle = '#fff'; if (u.horiz) g.fillRect(x - 24, y - 12, 48, 20); else g.fillRect(x - 5, y - 32, 10, 56); g.globalAlpha = 1; }
    return;
  }
  if (u.kind === 'banner') {
    const sp = bannerSprite(u.color || '#888888');
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x - 6, y - 1, 10, 2);
    g.drawImage(sp, x - 5, y - 33); if (u.flash > 0) { g.globalCompositeOperation = 'lighter'; g.drawImage(sp, x - 5, y - 33); g.globalCompositeOperation = 'source-over'; }
    return;
  }
  const sp = u.spr; if (!sp) return;
  const sc = Math.round((u.scale || 1) * View.s) / View.s;   // 확대해도 픽셀이 고르게
  const f = u.atkAnim > 0 ? 3 : (u.moving ? 1 + ((u.anim * 7 | 0) % 2) : 0);
  g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(Math.round(x - 6 * sc), y - 1, Math.round(12 * sc), 2); g.fillRect(Math.round(x - 4 * sc), y + 1, Math.round(8 * sc), 1);
  g.save(); g.translate(x, y - (!u.moving && !u.immobile && Math.sin(u.anim * 2.6) > 0.7 ? 1 : 0)); g.scale(u.dir * sc, sc); g.globalAlpha = u.alpha * (u.stun > 0 ? 0.75 : 1);
  g.drawImage(sp.frames[f], -sp.ax, -sp.ay);
  if (u.flash > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.8; g.drawImage(sp.frames[f], -sp.ax, -sp.ay); }
  g.restore();
  if (u.slow > 0) { g.fillStyle = 'rgba(159,216,255,0.5)'; g.fillRect(x - 5, y - 2, 10, 2); }
}

function render(dt) {
  const V = View, g = V.ctx, s = V.s, p = G.player, W = MAPW * TILE, H = MAPH * TILE;
  let cx, cy;
  if (p && UI.started) { cx = p.x; cy = p.y - 8; }
  else { const a = performance.now() / 9000; cx = px(60) + Math.cos(a) * 150; cy = px(72) + Math.sin(a) * 60; }
  let camX = Math.max(0, Math.min(W - V.vw, cx - V.vw / 2)), camY = Math.max(0, Math.min(H - V.vh, cy - V.vh / 2));
  if (G.shake > 0) { camX += (Math.random() - 0.5) * 4 * Math.min(1, G.shake * 3); camY += (Math.random() - 0.5) * 4 * Math.min(1, G.shake * 3); }
  V.camX = camX; V.camY = camY;
  const ox = Math.round(camX * s), oy = Math.round(camY * s);
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
  g.fillStyle = '#07070a'; g.fillRect(0, 0, V.cv.width, V.cv.height);
  g.setTransform(s, 0, 0, s, -ox, -oy);
  const sx = Math.max(0, Math.floor(camX)), sy = Math.max(0, Math.floor(camY)), sw = Math.min(W - sx, Math.ceil(V.vw) + 2), sh = Math.min(H - sy, Math.ceil(V.vh) + 2);
  g.drawImage(World.groundCv, sx, sy, sw, sh, sx, sy, sw, sh);
  const vis = u => u.x > camX - 40 && u.x < camX + V.vw + 40 && u.y > camY - 30 && u.y < camY + V.vh + 60;
  // 부서진 성문 잔해
  for (const c of G.castles) if (c.gate && c.gate.dead) { const gt = c.gate; if (gt.horiz) g.drawImage(GFX.spr.rubble, gt.x - 24, gt.y - 8); else { g.save(); g.translate(gt.x, gt.y); g.rotate(Math.PI / 2); g.drawImage(GFX.spr.rubble, -24, -8); g.restore(); } }
  // 장판 예고
  for (const z of G.zones) {
    const k = Math.min(1, z.t / z.delay);
    g.globalAlpha = 0.16 + 0.2 * k; g.fillStyle = z.color; g.beginPath(); g.arc(z.x, z.y, z.r, 0, 6.283); g.fill();
    g.globalAlpha = 0.5; g.beginPath(); g.arc(z.x, z.y, z.r * k, 0, 6.283); g.fill();
    g.globalAlpha = 0.9; g.strokeStyle = z.color; g.lineWidth = 1; g.beginPath(); g.arc(z.x, z.y, z.r, 0, 6.283); g.stroke(); g.globalAlpha = 1;
  }
  // 선택 표시
  if (p && p.atkTarget && !p.atkTarget.dead) { const t = p.atkTarget, r = (t.rad || 5) + 5; g.strokeStyle = '#ff5a4a'; g.lineWidth = 1; g.globalAlpha = 0.9; g.beginPath(); g.ellipse(t.x, t.y, r, r * 0.45, 0, 0, 6.283); g.stroke(); g.globalAlpha = 1; }
  // 유닛
  const list = []; for (const u of G.units) if (!u.dead && vis(u)) list.push(u);
  list.sort((a, b) => a.y - b.y);
  for (const u of list) drawUnit(g, u);
  // 체력 막대
  for (const u of list) {
    if (u === p || u.kind === 'npc' || u.hp >= u.maxhp && !u.boss) continue;
    const sc = u.scale || 1, w = u.kind === 'gate' ? 30 : Math.round(14 * sc), top = u.kind === 'gate' ? (u.horiz ? 22 : 42) : u.kind === 'banner' ? 38 : (u.spr ? u.spr.ay * sc + 4 : 20);
    const bx = Math.round(u.x - w / 2), by = Math.round(u.y - top);
    g.fillStyle = '#0b0a0e'; g.fillRect(bx - 1, by - 1, w + 2, 4);
    g.fillStyle = u.team === 'player' ? '#5ad07a' : (u.team === 'neutral' ? '#c9c9d2' : '#d0463a'); g.fillRect(bx, by, Math.max(0, Math.round(w * u.hp / u.maxhp)), 2);
  }
  // 투사체
  for (const b of G.projs) {
    const a = Math.atan2(b.vy, b.vx), L = b.big ? 9 : 5;
    g.strokeStyle = b.color; g.lineWidth = b.big ? 2 : 1.4; g.beginPath(); g.moveTo(b.x - Math.cos(a) * L, b.y - Math.sin(a) * L); g.lineTo(b.x, b.y); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 2, 2);
  }
  // 효과
  for (const f of G.fx) {
    const k = f.max ? f.life / f.max : 1;
    if (f.k === 'p') { g.fillStyle = f.color; g.fillRect(Math.round(f.x), Math.round(f.y), 2, 2); }
    else if (f.k === 'r') { g.globalAlpha = k; g.strokeStyle = f.color; g.lineWidth = 1.5; g.beginPath(); g.arc(f.x, f.y, f.r0 + (f.r1 - f.r0) * (1 - k), 0, 6.283); g.stroke(); g.globalAlpha = 1; }
    else if (f.k === 'b') { g.globalAlpha = k; g.strokeStyle = f.color; g.lineWidth = 2; g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x2, f.y2); g.stroke(); g.globalAlpha = 1; }
    else if (f.k === 's') { g.globalAlpha = k; g.strokeStyle = f.color; g.lineWidth = 2; g.beginPath(); g.arc(f.x - f.dir * 8, f.y, 13, f.dir > 0 ? -1.1 : Math.PI - 1.1, f.dir > 0 ? 1.1 : Math.PI + 1.1); g.stroke(); g.globalAlpha = 1; }
  }
  g.drawImage(World.overCv, sx, sy, sw, sh, sx, sy, sw, sh);
  // 불꽃
  const fl = performance.now() / 90 | 0;
  for (const t of World.torches) {
    if (t.x < camX - 20 || t.x > camX + V.vw + 20 || t.y < camY - 20 || t.y > camY + V.vh + 20) continue;
    const j = (fl + t.x) % 3;
    g.fillStyle = '#ff8a2a'; g.fillRect(t.x - 3, t.y - 4 - j, 6, 5 + j); g.fillStyle = '#ffd24a'; g.fillRect(t.x - 2, t.y - 2 - j, 4, 3 + j); g.fillStyle = '#fff4c0'; g.fillRect(t.x - 1, t.y - 1, 2, 2);
  }
  // 어둠과 불빛
  const L = V.lctx; L.globalCompositeOperation = 'source-over'; L.clearRect(0, 0, V.light.width, V.light.height);
  L.fillStyle = 'rgba(5,6,14,0.58)'; L.fillRect(0, 0, V.light.width, V.light.height);
  L.globalCompositeOperation = 'destination-out';
  const glow = (x, y, r, a) => { const lx = x - sx, ly = y - sy; if (lx < -r || ly < -r || lx > V.light.width + r || ly > V.light.height + r) return; const gr = L.createRadialGradient(lx, ly, r * 0.15, lx, ly, r); gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); L.fillStyle = gr; L.fillRect(lx - r, ly - r, r * 2, r * 2); };
  if (p && UI.started) glow(p.x, p.y - 8, 128, 0.96); else glow(cx, cy, 230, 0.92);
  for (const t of World.torches) glow(t.x, t.y, t.r + ((fl + t.x) % 3) * 2, 0.85);
  for (const b of G.projs) glow(b.x, b.y, 16, 0.7);
  for (const z of G.zones) glow(z.x, z.y, z.r + 8, 0.5);
  for (const u of list) if (u.boss) glow(u.x, u.y - 10, 46, 0.6); else if (u.kind === 'ally' || u.kind === 'adv') glow(u.x, u.y - 8, 34, 0.5);
  g.drawImage(V.light, sx, sy);
  // ── 화면 좌표: 재, 이름표, 숫자
  g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  const SX = x => (x * s - ox) / V.dpr, SY = y => (y * s - oy) / V.dpr;
  g.fillStyle = 'rgba(205,205,215,0.42)';
  for (const a of V.ash) {
    a.y += a.v * dt; a.x += Math.sin(a.d + a.y * 0.02) * 8 * dt - 6 * dt;
    if (a.y > V.cssH) { a.y = -4; a.x = Math.random() * V.cssW; } if (a.x < -4) a.x = V.cssW;
    g.fillRect(a.x, a.y, a.z, a.z);
  }
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const label = (text, x, y, color, size) => { g.font = `${size || 11}px ${FONT}`; g.fillStyle = '#08070a'; g.fillText(text, x + 1, y + 1); g.fillText(text, x - 1, y); g.fillStyle = color; g.fillText(text, x, y); };
  if (UI.started) for (const u of list) {
    if (isStructDraw(u)) continue;
    const sc = u.scale || 1, x = SX(u.x), y = SY(u.y - (u.spr ? u.spr.ay * sc : 20) - (u.hp < u.maxhp || u.boss ? 7 : 3));
    if (u === p) label(`${PLAYER_GUILD.name}`, x, y, '#d9b45a', 10);
    else if (u.kind === 'npc') label(u.name, x, y, '#f0d48a');
    else if (u.kind === 'adv') { label(u.name, x, y, '#e8e8f0'); if (u.tag) label('<' + u.tag + '>', x, y - 12, u.tagColor, 10); }
    else if (u.boss) label(u.name, x, y, '#ff8a70', 12);
    else if (u.kind === 'ally') label(u.name, x, y, '#9fd0a8', 10);
    else if (u.kind === 'raider' || u.kind === 'guard') label(u.name, x, y, u.team === 'player' ? '#9fd0a8' : '#e0a090', 10);
    else label(`${u.name} ${u.level}`, x, y, u.level > (p ? p.lv : 1) + 3 ? '#ff7a6a' : '#cfc9bd', 10);
  }
  for (const t of G.texts) {
    const k = t.life / t.max; g.globalAlpha = Math.min(1, k * 2.2);
    label(t.text, SX(t.x), SY(t.y), t.color, t.big ? 16 : 12);
  }
  g.globalAlpha = 1;
}
const isStructDraw = u => u.kind === 'gate' || u.kind === 'banner';

/* ───────── 저장 ───────── */
function saveGame() {
  const p = G.player; if (!p || !UI.started) return;
  const d = { v: 1, cls: p.cls, lv: p.lv, exp: p.exp, gold: p.gold, wLv: p.wLv, aLv: p.aLv, potHP: p.potHP, potMP: p.potMP, x: p.x, y: p.y, hp: p.dead ? p.maxhp : p.hp,
    quest: G.quest, flags: G.flags, castles: G.castles.map(c => ({ owner: c.owner, garrison: c.garrison, lordDead: c.lordDead, introShown: c.introShown })),
    gp: G.guildPower, war: { started: G.war.started, timer: G.war.timer }, allies: allyCount(), auto: G.auto, playtime: G.playtime };
  G.snap = d;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch (e) { /* 저장소를 못 쓰는 환경 */ }
}
function loadSave() { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return d && d.v === 1 && CLASSES[d.cls] ? d : null; } catch (e) { return null; } }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } G.snap = null; }

function populate(save) {
  G.units = []; G.projs = []; G.zones = []; G.fx = []; G.texts = []; G.advDead = []; G.player = null;
  for (const sp of World.spawns) { sp.unit = null; sp.timer = 0; spawnMob(sp); }
  spawnNpcs(); spawnAdventurers();
  if (save !== undefined) {
    const p = newPlayer(save ? save.cls : UI.pick);
    if (save) {
      Object.assign(p, { lv: save.lv, exp: save.exp, gold: save.gold, wLv: save.wLv, aLv: save.aLv, potHP: save.potHP, potMP: save.potMP });
      recalc(p); p.hp = Math.max(1, Math.min(p.maxhp, save.hp || p.maxhp)); p.mp = p.maxmp;
      G.quest = save.quest || G.quest; G.flags = save.flags || {}; G.guildPower = save.gp || {}; G.auto = !!save.auto; G.playtime = save.playtime || 0;
      G.war.started = !!(save.war && save.war.started); G.war.timer = save.war ? Math.max(40, save.war.timer) : 120; G.war.siege = null;
      p.x = save.x; p.y = save.y;
    }
    initCastles(save ? save.castles : null);
    if (save) {
      const hostileCastle = G.castles.some(c => c.owner !== 'player' && inCastle(c, p, 4));
      if (hostileCastle || !boxFree(p.x, p.y, p)) { const sp = World.npcSpots.spawn; p.x = px(sp[0]); p.y = px(sp[1]); }
      for (let i = 0; i < Math.min(save.allies || 0, maxAllies()); i++) hireAlly(true);
    }
  } else initCastles(null);
}

function startGame(save) {
  initAudio(); populate(save || null);
  UI.started = true; G.paused = false;
  $('title').hidden = true; $('hud').hidden = false;
  const p = G.player, sk = CLASSES[p.cls].skills;
  for (let i = 0; i < 3; i++) $('sk' + i).querySelector('.nm').textContent = sk[i].short;
  $('chat').textContent = '';
  UI.refresh();
  if (!save) UI.story(STORY.intro, () => { UI.log('까마귀 둥지에 도착했다. 모닥불 옆의 오스윈에게 말을 걸자.', 'lore'); UI.toast('까마귀 둥지', '묘지기 오스윈을 찾아라'); saveGame(); });
  else UI.log('깃발단의 기록을 이어 간다.', 'lore');
}

/* ───────── 시작 화면 ───────── */
function buildTitle(save) {
  const wrap = $('classes'); wrap.textContent = '';
  Object.keys(CLASSES).forEach((k, i) => {
    const C = CLASSES[k], card = el('button', 'cls');
    const cv = mk(72, 72); cv.className = 'face'; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(GFX.spr['cls_' + k].frames[0], 0, 0, 24, 24, 0, 0, 72, 72);
    card.appendChild(cv); const m = el('div');
    m.appendChild(el('b', null, C.name)); m.appendChild(el('i', null, C.tag)); m.appendChild(el('span', null, C.desc)); card.appendChild(m);
    card.onclick = () => { UI.pick = k; if (save) { clearSave(); } startGame(null); };
    wrap.appendChild(card);
  });
  const cont = $('btnContinue');
  if (save) { cont.hidden = false; cont.textContent = `이어하기 — ${CLASSES[save.cls].name} Lv.${save.lv} · 성 ${save.castles.filter(c => c.owner === 'player').length}개`; cont.onclick = () => startGame(save); $('newHint').textContent = '새로 시작하면 이전 기록은 지워집니다'; }
  else cont.hidden = true;
}

/* ───────── 부팅 ───────── */
let lastT = 0, saveT = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t;
  if (UI.started) {
    if (!G.paused) update(dt);
    UI.update(dt);
    saveT += dt; if (saveT > 20) { saveT = 0; saveGame(); }
  }
  render(dt);
  requestAnimationFrame(frame);
}
function boot(hot) {
  View.cv = $('cv'); View.ctx = View.cv.getContext('2d');
  initGfx(); genWorld(); renderWorld(); resize();
  addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('game'));
  bindInput();
  const hotSave = hot && hot.v === 1 && CLASSES[hot.cls] ? hot : null;
  const save = hotSave || loadSave();
  populate(undefined);
  buildTitle(save);
  if (document.fonts && document.fonts.load) { document.fonts.load('11px Galmuri11'); document.fonts.load('bold 11px Galmuri11'); }
  if (hotSave) startGame(hotSave);          // 새 버전이 올라와 다시 불러온 경우: 하던 곳에서 계속
  requestAnimationFrame(frame);
  const h = window.claude && window.claude.hot;
  if (h && h.snapshot) h.snapshot(() => (UI.started ? (saveGame(), G.snap) : {}));
  addEventListener('pagehide', saveGame);
}
(function () {
  const h = window.claude && window.claude.hot;
  const go = d => { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => boot(d)); else boot(d); };
  if (h && h.ready) h.ready(go); else go(h && h.data ? h.data : {});
})();
