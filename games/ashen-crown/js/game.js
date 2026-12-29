'use strict';
/* 잿빛 왕관 — 유닛, 전투, AI, 성, 공성전, 퀘스트 */

const G = {
  t: 0, uid: 1, units: [], active: [], projs: [], zones: [], fx: [], texts: [],
  player: null, castles: [], guildPower: {}, quest: { step: 0, count: 0 }, flags: {},
  war: { started: false, timer: 120, siege: null }, paused: false, auto: false,
  taxT: 30, chatT: 6, spawnT: 0, travelCd: 0, shake: 0, hintT: 0, playtime: 0, advDead: [], hitstop: 0, ms: null
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const reach = (a, b) => Math.max(0, dist(a, b) - (b.rad || 0));
const px = t => t * TILE + 8;
const guildById = id => GUILDS.find(g => g.id === id);
/* 한국어 조사: 받침 유무에 따라 이/가, 을/를, 으로/로 */
function josa(w, pair) {
  const c = w.charCodeAt(w.length - 1), jong = c >= 0xAC00 && c <= 0xD7A3 ? (c - 0xAC00) % 28 : 0, [a, b] = pair.split('/');
  if (a === '으로') return w + (jong && jong !== 8 ? a : b);
  return w + (jong ? a : b);
}

function mkUnit(o) {
  const u = Object.assign({
    id: G.uid++, kind: 'mob', name: '', team: 'wild', x: 0, y: 0, dir: 1, hp: 10, maxhp: 10, atk: 1, def: 0, spd: 40, range: 14, cd: 1.2,
    atkT: Math.random(), aggro: 72, leash: 150, ranged: false, proj: '#ffffff', spr: null, scale: 1, target: null, home: null,
    anim: Math.random() * 10, moving: false, atkAnim: 0, flash: 0, dead: false, stun: 0, slow: 0, rad: 5, level: 1,
    think: Math.random() * 0.3, immobile: false, alpha: 1, stuck: 0, wind: 0, hurt: 0, kbx: 0, kby: 0, roll: 0, lunge: 0
  }, o);
  if (!u.home) u.home = { x: u.x, y: u.y };
  u.maxhp = u.hp;
  G.units.push(u); return u;
}
function mobStats(lv) { return { hp: 22 + 12 * lv + 0.9 * lv * lv, atk: 5 + 2.1 * lv, def: 1 + 0.9 * lv, exp: 10 + 6 * lv, gold: 3 + 2 * lv }; }
function expNeed(lv) { return 40 + 25 * lv + 8 * lv * lv; }

/* ───────── 플레이어 ───────── */
function newPlayer(cls) {
  const C = CLASSES[cls], sp = World.npcSpots.spawn;
  const p = mkUnit({
    kind: 'player', name: '까마귀', team: 'player', cls, x: px(sp[0]), y: px(sp[1]), spr: GFX.spr['cls_' + cls],
    range: C.range, cd: C.atkCd, ranged: C.ranged, proj: C.projColor, spd: C.spd,
    lv: 1, exp: 0, gold: 40, wLv: 0, aLv: 0, potHP: 3, potMP: 2, mp: C.mp, maxmp: C.mp, skillCd: [0, 0, 0, 0], potCd: 0,
    buffDef: 0, buffSpd: 0, spdMul: 1, defMul: 1, lastHit: -99, moveTo: null, atkTarget: null,
    rollCd: 0, rdx: 1, rdy: 0, combo: 0, comboT: 0, castAnim: 0, lmx: 1, lmy: 0, dustT: 0
  });
  G.player = p; recalc(p); p.hp = p.maxhp; p.mp = p.maxmp; return p;
}
function recalc(p) {
  const C = CLASSES[p.cls], L = p.lv - 1;
  p.maxhp = Math.round((C.hp + C.hpLv * L) * (1 + 0.05 * p.aLv));
  p.maxmp = Math.round(C.mp + C.mpLv * L);
  p.atk = (C.atk + C.atkLv * L) * (1 + 0.12 * p.wLv) + 2 * p.wLv;
  p.def = (C.def + C.defLv * L) * (1 + 0.1 * p.aLv) + 2.5 * p.aLv;
  p.level = p.lv;
}
function gainExp(n) {
  const p = G.player; p.exp += Math.round(n);
  while (p.exp >= expNeed(p.lv)) {
    p.exp -= expNeed(p.lv); p.lv++; recalc(p); p.hp = p.maxhp; p.mp = p.maxmp;
    addText(p.x, p.y - 30, 'LEVEL UP', '#ffd24a', true); ring(p.x, p.y - 6, 4, 46, '#ffd24a', 0.6); sfx('level');
    UI.log(`레벨 ${p.lv} 달성. 체력과 마나가 모두 회복되었다.`, 'good');
    const s = CLASSES[p.cls].skills.find(k => k.lv === p.lv); if (s) UI.toast('새 기술: ' + s.name, s.desc);
    for (const a of G.units) if (a.kind === 'ally') scaleAlly(a);
  }
}
function reward(u) {
  const p = G.player; if (!u.exp) return;
  const lvDiff = u.level - p.lv, mul = lvDiff < -5 ? 0.3 : 1;
  gainExp(u.exp * mul);
  const g = Math.round((u.gold || 0) * (0.7 + Math.random() * 0.6)); if (g) { p.gold += g; addText(u.x, u.y - 14, '+' + g + 'G', '#e8c35a'); }
  if (u.kind === 'mob' && Math.random() < 0.07) { if (Math.random() < 0.6) p.potHP++; else p.potMP++; addText(u.x, u.y - 24, '물약 획득', '#8fe08a'); }
}

/* ───────── 세력 관계 ───────── */
function hostile(a, b) {
  const A = a.team, B = b.team;
  if (A === B || A === 'npc' || B === 'npc') return false;
  if (A === 'wild') return B === 'player' || B === 'neutral';
  if (B === 'wild') return A === 'player' || A === 'neutral';
  if (A === 'neutral' || B === 'neutral') return false;
  return true;
}
const castleOf = u => (u.castle != null ? G.castles[u.castle] : null);
function invulnerable(t) {
  if (t.kind === 'npc') return true;
  if (t.kind === 'banner') { const c = castleOf(t); return !!(c.lordUnit && !c.lordUnit.dead); }
  if (t.kind === 'gate') { const c = castleOf(t); return !!c.def.royal && !G.flags.royalOpen; }
  return false;
}
const isStruct = u => u.kind === 'gate' || u.kind === 'banner';
function inCastle(c, u, pad) { const h = (c.def.half + (pad || 0)) * TILE; return Math.abs(u.x - c.px) <= h && Math.abs(u.y - c.py) <= h; }
function nearestHostile(u, range, structs, skip) {
  let best = null, bd = range;
  for (const o of G.active) {
    if (o === u || o.dead || !hostile(u, o) || invulnerable(o) || (skip && skip(o))) continue;
    if (isStruct(o) && !structs) continue;
    let d = reach(u, o); if (isStruct(o)) d += 22;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

/* ───────── 피해 ───────── */
function damage(src, tgt, amt, o) {
  if (tgt.dead) return 0;
  if (invulnerable(tgt)) { if (src === G.player && G.hintT <= 0) { G.hintT = 2; addText(tgt.x, tgt.y - 34, tgt.kind === 'banner' ? '성주가 살아 있는 한 꺾이지 않는다' : '봉인된 문이다', '#c9c9d2'); } return 0; }
  if (tgt.roll > 0) {                                  // 구르는 동안은 무적
    if (!(tgt.dodgeMark > G.t)) { tgt.dodgeMark = G.t + 0.35; addText(tgt.x, tgt.y - 30, '회피', '#9fd8ff'); Missions.stat('dodges', 1); }
    return 0;
  }
  o = o || {};
  let v = amt * (0.88 + Math.random() * 0.24);
  const crit = src && src.kind === 'player' && Math.random() < 0.12; if (crit) v *= 1.7;
  v *= 100 / (100 + tgt.def * 3);
  if (tgt.kind === 'player' && tgt.buffDef > 0) v *= tgt.defMul;
  v = Math.max(1, Math.round(v));
  tgt.hp -= v; tgt.flash = 0.12; tgt.hurt = 0.16;
  if (crit) G.hitstop = Math.max(G.hitstop, 0.045);
  if (o.kb && src && !tgt.immobile && !tgt.boss) { const l = Math.hypot(tgt.x - src.x, tgt.y - src.y) || 1; tgt.kbx = (tgt.x - src.x) / l * o.kb; tgt.kby = (tgt.y - src.y) / l * o.kb; }
  if (tgt.kind === 'player') { tgt.lastHit = G.t; G.shake = Math.max(G.shake, 0.12); }
  if (o.stun && !tgt.boss && !tgt.immobile) tgt.stun = Math.max(tgt.stun, o.stun);
  if (o.slow && !tgt.immobile) tgt.slow = Math.max(tgt.slow, tgt.boss ? o.slow * 0.4 : o.slow);
  const mine = src && src.team === 'player', toMe = tgt.team === 'player';
  if (mine || toMe) addText(tgt.x + (Math.random() * 8 - 4), tgt.y - 18 * (tgt.scale || 1) - 6, crit ? v + '!' : '' + v, toMe ? '#ff6a5a' : (crit ? '#ffd24a' : '#f2f2f6'), crit);
  spark(tgt.x, tgt.y - 8, toMe ? '#c0392b' : '#d8d8e0', 3);
  if (src && !tgt.immobile && tgt.kind !== 'player' && hostile(tgt, src) && (!tgt.target || tgt.target.dead || isStruct(tgt.target))) { tgt.target = src; tgt.returning = false; }
  if (tgt.hp <= 0) kill(tgt, src);
  return v;
}
function kill(u, by) {
  if (u.dead) return; u.dead = true; u.hp = 0;
  const byPlayer = !!by && by.team === 'player';
  spark(u.x, u.y - 8, '#a8a8b2', 9);
  if (u.spr) G.fx.push({ k: 'c', spr: u.spr, x: u.x, y: u.y, dir: u.dir, sc: u.scale || 1, a: u.alpha, vx: by ? Math.sign(u.x - by.x || 1) * 26 : 0, life: 0.75, max: 0.75 });
  if (u.boss || u.elite) G.hitstop = Math.max(G.hitstop, 0.12);
  Missions.onKill(u, byPlayer);
  switch (u.kind) {
    case 'mob':
      if (u.spawn) { u.spawn.unit = null; u.spawn.timer = 22; }
      if (byPlayer) { reward(u); questKill(u); }
      break;
    case 'guard': case 'raider': if (byPlayer) reward(u); break;
    case 'lord': {
      const c = castleOf(u); c.lordDead = true;
      if (byPlayer) reward(u);
      sfx('boss'); G.shake = 0.5;
      onLordSlain(c, byPlayer);
      break;
    }
    case 'gate': if (byPlayer) Missions.stat('gates', 1); sfx('gate'); G.shake = 0.4; addText(u.x, u.y - 24, '성문 파괴', '#ffd24a', true); spark(u.x, u.y, '#6a4a2a', 24); break;
    case 'banner': captureCastle(castleOf(u), by ? by.team : 'player'); break;
    case 'ally': UI.log('용병 한 명이 쓰러졌다.', 'warn'); break;
    case 'adv': G.advDead.push({ u, t: 25 }); break;
    case 'player': onPlayerDeath(); break;
  }
}
function onPlayerDeath() {
  const p = G.player; sfx('death');
  const lost = Math.round(p.gold * 0.1); p.gold -= lost; p.atkTarget = null; p.moveTo = null;
  UI.log(`쓰러졌다. ${lost}G를 잃고 가장 가까운 거점에서 깨어난다.`, 'bad');
  UI.death(4, () => {
    const spot = respawnPoint();
    p.x = spot.x; p.y = spot.y; p.dead = false; p.hp = p.maxhp; p.mp = p.maxmp; p.stun = 0; p.slow = 0;
    if (!G.units.includes(p)) G.units.push(p);
    for (const a of G.units) if (a.kind === 'ally') { a.x = p.x + 10; a.y = p.y + 6; a.target = null; }
  });
}
function respawnPoint() {
  const p = G.player; let best = { x: px(World.npcSpots.spawn[0]), y: px(World.npcSpots.spawn[1]) }, bd = dist(p, best);
  for (const c of G.castles) if (c.owner === 'player') { const s = castleSpot(c); const d = dist(p, s); if (d < bd) { bd = d; best = s; } }
  return best;
}
function castleSpot(c) { const [gx, gy] = c.def.dir; return { x: px(c.def.cx + gx * 2), y: px(c.def.cy + gy * 2) }; }

/* ───────── 효과 ───────── */
function addText(x, y, text, color, big) { G.texts.push({ x, y, text, color, life: big ? 1.3 : 0.8, max: big ? 1.3 : 0.8, big: !!big }); }
function spark(x, y, color, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 20 + Math.random() * 50; G.fx.push({ k: 'p', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: 0.25 + Math.random() * 0.3, color }); } }
function ring(x, y, r0, r1, color, life) { G.fx.push({ k: 'r', x, y, r0, r1, life, max: life, color }); }
function beam(x1, y1, x2, y2, color) { G.fx.push({ k: 'b', x: x1, y: y1, x2, y2, life: 0.25, max: 0.25, color }); }
function slash(u, big) { G.fx.push({ k: 's', x: u.x + u.dir * 12, y: u.y - 9, dir: u.dir, life: big ? 0.2 : 0.14, max: big ? 0.2 : 0.14, color: big ? '#ffd24a' : '#f0f0f6', big: !!big }); }
function ghost(u, f) { if (u.spr) G.fx.push({ k: 'g', spr: u.spr, f: f || 1, x: u.x, y: u.y, dir: u.dir, sc: u.scale || 1, life: 0.22, max: 0.22 }); }

function fire(src, ang, dmg, o) {
  o = o || {}; const sp = o.speed || 170;
  G.projs.push({ x: src.x + Math.cos(ang) * 8, y: src.y - 9 + Math.sin(ang) * 8, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, dmg, team: src.team, src, life: o.life || 1.3, pierce: !!o.pierce, color: o.color || src.proj, hit: new Set(), big: !!o.big, slow: o.slow, burst: o.burst || 0 });
}
function zone(src, x, y, r, delay, dmg, o) {
  G.zones.push(Object.assign({ x, y, r, delay, t: 0, dmg, team: src.team, src, color: '#ff5a4a' }, o || {}));
}
function areaHit(src, x, y, r, dmg, o) {
  let n = 0;
  for (const u of G.active) { if (u.dead || !hostile(src, u)) continue; if (Math.hypot(u.x - x, u.y - 4 - y) <= r + (u.rad || 0)) { damage(src, u, dmg, o); n++; } }
  return n;
}

/* ───────── 플레이어 조작 ───────── */
const Input = { mx: 0, my: 0, attack: false };
function updatePlayer(p, dt) {
  if (p.dead) return;
  p.atkT -= dt; p.potCd -= dt; p.buffDef -= dt; p.buffSpd -= dt; if (p.atkAnim > 0) p.atkAnim -= dt; if (p.flash > 0) p.flash -= dt; if (p.slow > 0) p.slow -= dt;
  for (let i = 0; i < p.skillCd.length; i++) p.skillCd[i] -= dt;
  p.rollCd -= dt; if (p.castAnim > 0) p.castAnim -= dt; if (p.hurt > 0) p.hurt -= dt;
  if (p.comboT > 0) { p.comboT -= dt; if (p.comboT <= 0) p.combo = 0; }
  p.mp = Math.min(p.maxmp, p.mp + p.maxmp * 0.025 * dt);
  if (G.t - p.lastHit > 5) p.hp = Math.min(p.maxhp, p.hp + p.maxhp * 0.025 * dt);
  if (p.stun > 0) { p.stun -= dt; p.moving = false; return; }
  if (p.roll > 0) {                                    // 구르기: 빠르게 미끄러지며 잔상을 남긴다
    p.roll -= dt; const sp = p.spd * 3.1 * dt; moveUnit(p, p.rdx * sp, p.rdy * sp); p.moving = true;
    p.dustT -= dt; if (p.dustT <= 0) { p.dustT = 0.05; ghost(p, 1); spark(p.x, p.y - 1, '#5a564e', 1); }
    return;
  }
  let mx = Input.mx, my = Input.my, want = Input.attack;
  const manual = mx !== 0 || my !== 0;
  if (p.atkTarget && (p.atkTarget.dead || !hostile(p, p.atkTarget) || dist(p, p.atkTarget) > 420)) p.atkTarget = null;
  if (manual) p.moveTo = null;
  else {
    if (G.auto) autoPlay(p);
    let goal = null;
    if (p.atkTarget) {
      const t = p.atkTarget, d = reach(p, t);
      if (d > p.range * 0.9 || (p.ranged && !isStruct(t) && !clearShot(p, t))) goal = t; else { p.dir = t.x >= p.x ? 1 : -1; want = true; p.path = null; }
    } else if (p.moveTo) {
      if (Math.hypot(p.moveTo.x - p.x, p.moveTo.y - p.y) < 3) p.moveTo = null; else goal = p.moveTo;
    }
    if (goal) {
      const v = steer(p, goal.x, goal.y, dt);
      if (v) { mx = v[0]; my = v[1]; } else if (p.moveTo) p.moveTo = null; else if (G.auto && p.atkTarget) { p.atkTarget.noReach = G.t + 20; p.atkTarget = null; }
    }
  }
  if (mx || my) {
    const l = Math.hypot(mx, my) || 1, sp = p.spd * (p.buffSpd > 0 ? p.spdMul : 1) * (p.slow > 0 ? 0.55 : 1) * dt;
    const moved = moveUnit(p, mx / l * sp, my / l * sp);
    if (Math.abs(mx) > 0.15) p.dir = mx > 0 ? 1 : -1;
    p.lmx = mx / l; p.lmy = my / l;
    p.dustT -= dt; if (moved && p.dustT <= 0) { p.dustT = 0.26; G.fx.push({ k: 'p', x: p.x - p.lmx * 4, y: p.y, vx: -p.lmx * 12, vy: -14, life: 0.28, color: '#4a463f' }); }
    p.moving = moved; if (!moved && !manual) { p.stuck += dt; if (p.stuck > 0.7) { p.moveTo = null; p.path = null; p.stuck = 0; if (G.auto && p.atkTarget) { p.atkTarget.noReach = G.t + 20; p.atkTarget = null; } } } else p.stuck = 0;
  } else p.moving = false;
  if (want) basicAttack(p);
}
/* 목표까지의 이동 방향. 곧장 갈 수 있으면 직선, 아니면 길찾기. 더 다가갈 수 없으면 null */
function steer(u, tx, ty, dt) {
  if (clearLine(u.x, u.y, tx, ty, u)) { u.path = null; const l = Math.hypot(tx - u.x, ty - u.y) || 1; return [(tx - u.x) / l, (ty - u.y) / l]; }
  const key = Math.floor(tx / TILE) + Math.floor((ty - 2) / TILE) * MAPW;
  u.pathT = (u.pathT || 0) - dt;
  if (!u.path || u.pathKey !== key || u.pathT <= 0) { u.path = findPath(u, Math.floor(tx / TILE), Math.floor((ty - 2) / TILE)); u.pathKey = key; u.pathT = 0.6; }
  while (u.path.length && Math.hypot(u.path[0].x - u.x, u.path[0].y - u.y) < 3) u.path.shift();
  if (!u.path.length) return null;
  const w = u.path[0], l = Math.hypot(w.x - u.x, w.y - u.y) || 1; return [(w.x - u.x) / l, (w.y - u.y) / l];
}
/* 구르기: 0.3초 무적 이동. 방향을 주지 않으면 움직이던 쪽(없으면 보는 쪽)으로 구른다 */
function doRoll(dx, dy) {
  const p = G.player; if (!p || p.dead || G.paused || p.rollCd > 0 || p.stun > 0 || p.roll > 0) return;
  if (dx == null) { if (Input.mx || Input.my) { dx = Input.mx; dy = Input.my; } else if (p.moving) { dx = p.lmx; dy = p.lmy; } else { dx = p.dir; dy = 0; } }
  const l = Math.hypot(dx, dy) || 1; p.rdx = dx / l; p.rdy = dy / l; if (Math.abs(p.rdx) > 0.15) p.dir = p.rdx > 0 ? 1 : -1;
  p.roll = 0.3; p.rollCd = 1.5; p.atkAnim = 0; p.castAnim = 0; p.dustT = 0; p.path = null;
  spark(p.x, p.y - 1, '#6a665e', 5); sfx('roll');
}
function basicAttack(p) {
  if (p.atkT > 0) return;
  let t = (p.atkTarget && !invulnerable(p.atkTarget) && reach(p, p.atkTarget) <= p.range * 1.15) ? p.atkTarget : nearestHostile(p, p.range * (p.ranged ? 1.05 : 1.35), true);
  p.atkT = p.cd; p.atkAnim = 0.2;
  // 끊기지 않고 이어 친 세 번째 공격은 마무리 일격
  p.combo = p.comboT > 0 ? p.combo + 1 : 1; p.comboT = p.cd + 0.8;
  const fin = p.combo >= 3; if (fin) { p.combo = 0; p.comboT = 0; }
  if (t) p.dir = t.x >= p.x ? 1 : -1;
  if (!t) { // 잠긴 구조물 앞이면 이유를 알려 준다
    for (const o of G.active) if (isStruct(o) && hostile(p, o) && invulnerable(o) && reach(p, o) < p.range * 1.3) { damage(p, o, 1); break; }
  }
  const C = CLASSES[p.cls];
  if (fin && (t || !p.ranged)) addText(p.x, p.y - 32, C.finisher, '#ffd24a');
  if (p.ranged) {
    const a = t ? Math.atan2((t.y - 8) - (p.y - 9), t.x - p.x) : (p.dir > 0 ? 0 : Math.PI);
    if (!fin) fire(p, a, p.atk, { speed: C.projSpeed });
    else if (p.cls === 'ashbinder') fire(p, a, p.atk * 1.3, { speed: C.projSpeed, big: true, burst: 28, color: '#ff9a5a' });
    else for (const d of [-0.16, 0, 0.16]) fire(p, a + d, p.atk * 0.72, { speed: C.projSpeed + 30 });
    sfx(fin ? 'skill' : 'shot');
  } else {
    slash(p, fin);
    if (t) {
      damage(p, t, p.atk * (fin ? 1.7 : 1), fin ? { kb: 150 } : null); let n = 0;
      const lim = fin ? 5 : 2, rg = p.range * (fin ? 1.6 : 1.35);
      for (const u of G.active) { if (n >= lim) break; if (u !== t && !u.dead && hostile(p, u) && !invulnerable(u) && reach(p, u) <= rg && (u.x - p.x) * p.dir > -8) { damage(p, u, p.atk * (fin ? 1 : 0.6), fin ? { kb: 130 } : null); n++; } }
      if (fin) { G.hitstop = Math.max(G.hitstop, 0.06); G.shake = Math.max(G.shake, 0.14); ring(p.x + p.dir * 12, p.y - 8, 4, 28, '#ffd24a', 0.22); sfx('boom'); } else sfx('hit');
    } else sfx('swing');
  }
}
function useSkill(i) {
  const p = G.player; if (!p || p.dead || G.paused || p.stun > 0) return;
  const s = CLASSES[p.cls].skills[i];
  if (p.lv < s.lv) { UI.toast(`${s.name}: ${s.lv}레벨에 배운다`); return; }
  if (p.skillCd[i] > 0) return;
  if (p.mp < s.mp) { addText(p.x, p.y - 28, '마나 부족', '#7ab8ff'); return; }
  const t = (p.atkTarget && !p.atkTarget.dead && !invulnerable(p.atkTarget) && reach(p, p.atkTarget) < 150) ? p.atkTarget : nearestHostile(p, 130, true);
  if (t) p.dir = t.x >= p.x ? 1 : -1;
  switch (s.type) {
    case 'arc': {
      slash(p); ring(p.x + p.dir * 12, p.y - 8, 4, 22, '#e8e8f0', 0.2);
      for (const u of G.active) if (!u.dead && hostile(p, u) && reach(p, u) <= s.range && (u.x - p.x) * p.dir > -10) damage(p, u, p.atk * s.mult, { stun: s.stun });
      break;
    }
    case 'nova': ring(p.x, p.y - 6, 6, s.radius, s.color, 0.3); areaHit(p, p.x, p.y - 4, s.radius, p.atk * s.mult, { slow: s.slow }); break;
    case 'buff': p.buffDef = s.dur; p.defMul = s.defMul; p.hp = Math.min(p.maxhp, p.hp + p.maxhp * s.heal); ring(p.x, p.y - 6, 30, 8, '#ffd24a', 0.5); addText(p.x, p.y - 30, '불굴', '#ffd24a', true); break;
    case 'shot': { const a = t ? Math.atan2((t.y - 8) - (p.y - 9), t.x - p.x) : (p.dir > 0 ? 0 : Math.PI); fire(p, a, p.atk * s.mult, { speed: s.speed, pierce: true, color: s.color, big: true, life: 0.9 }); break; }
    case 'ground': { const x = t ? t.x : p.x + p.dir * 56, y = t ? t.y - 4 : p.y - 4; zone(p, x, y, s.radius, s.delay, p.atk * s.mult, { color: s.color }); break; }
    case 'dash': {
      let dx = -p.dir, dy = 0; if (Input.mx || Input.my) { const l = Math.hypot(Input.mx, Input.my); dx = Input.mx / l; dy = Input.my / l; } else if (t) { const l = dist(p, t) || 1; dx = (p.x - t.x) / l; dy = (p.y - t.y) / l; }
      for (let k = 0; k < s.dist; k += 4) { if (!moveUnit(p, dx * 4, dy * 4)) break; if (k % 16 === 0) spark(p.x, p.y - 8, '#3a3a48', 2); }
      p.buffSpd = s.dur; p.spdMul = s.spdMul; break;
    }
    case 'charge': {      // 돌진: 지나는 길의 적을 모두 치고 밀어낸다
      let dx = p.dir, dy = 0; if (t) { const l = dist(p, t) || 1; dx = (t.x - p.x) / l; dy = (t.y - p.y) / l; } else if (Input.mx || Input.my) { const l = Math.hypot(Input.mx, Input.my); dx = Input.mx / l; dy = Input.my / l; }
      const hit = new Set();
      for (let k = 0; k < s.dist; k += 4) {
        const ok = moveUnit(p, dx * 4, dy * 4); if (k % 12 === 0) ghost(p, 3);
        for (const u of G.active) if (!u.dead && !hit.has(u) && hostile(p, u) && !invulnerable(u) && reach(p, u) < 17) { hit.add(u); damage(p, u, p.atk * s.mult, { stun: s.stun, kb: 190 }); }
        if (!ok) break;
      }
      ring(p.x, p.y - 6, 6, 36, '#d9b45a', 0.3); G.shake = Math.max(G.shake, 0.2); if (hit.size) G.hitstop = 0.07; break;
    }
    case 'volley': {
      const a = t ? Math.atan2((t.y - 8) - (p.y - 9), t.x - p.x) : (p.dir > 0 ? 0 : Math.PI);
      for (let i = 0; i < s.count; i++) fire(p, a + (i / (s.count - 1) - 0.5) * 2 * s.spread, p.atk * s.mult, { speed: s.speed, pierce: true, color: s.color, life: 0.7 });
      break;
    }
    case 'meteor': {
      const x = t ? t.x : p.x + p.dir * 60, y = t ? t.y - 4 : p.y - 4;
      for (let i = 0; i < s.count; i++) zone(p, x + (i ? Math.random() * 76 - 38 : 0), y + (i ? Math.random() * 64 - 32 : 0), s.radius, 0.45 + i * 0.16, p.atk * s.mult, { color: s.color });
      break;
    }
    case 'drain': {
      if (!t || isStruct(t) || reach(p, t) > s.range) { UI.toast('대상이 없다'); return; }
      const v = damage(p, t, p.atk * s.mult); beam(t.x, t.y - 8, p.x, p.y - 9, '#c08cff');
      const h = Math.round(v * s.heal); p.hp = Math.min(p.maxhp, p.hp + h); addText(p.x, p.y - 28, '+' + h, '#8fe08a'); break;
    }
  }
  p.mp -= s.mp; p.skillCd[i] = s.cd; sfx('skill');
  if (s.type === 'arc' || s.type === 'charge') p.atkAnim = 0.25; else { p.atkAnim = 0; p.castAnim = 0.34; }
}
function usePotion(kind) {
  const p = G.player; if (!p || p.dead || p.potCd > 0) return;
  if (kind === 'hp') { if (p.potHP <= 0 || p.hp >= p.maxhp) return; p.potHP--; const h = Math.round(p.maxhp * 0.4); p.hp = Math.min(p.maxhp, p.hp + h); addText(p.x, p.y - 28, '+' + h, '#8fe08a'); }
  else { if (p.potMP <= 0 || p.mp >= p.maxmp) return; p.potMP--; p.mp = Math.min(p.maxmp, p.mp + p.maxmp * 0.5); addText(p.x, p.y - 28, '마나 회복', '#7ab8ff'); }
  p.potCd = 3; sfx('potion');
}
function autoPlay(p) {
  // 못 가는 대상과 너무 강한 몬스터는 건너뛴다
  const skip = o => (o.noReach > G.t) || (o.kind === 'mob' && o.level > p.lv + 2 && o.target !== p)
    || (o.castle != null && o.kind !== 'raider' && o.target !== p && !inCastle(castleOf(o), p, 6));   // 성 공략은 직접 다가가야 시작한다
  if (!p.atkTarget) { const t = nearestHostile(p, 230, false, skip) || nearestHostile(p, 130, true, skip) || nearestHostile(p, 430, false, skip); if (t) p.atkTarget = t; }
  const t = p.atkTarget;
  if (t) {
    const d = reach(p, t), sk = CLASSES[p.cls].skills;
    for (let i = 0; i < sk.length; i++) {
      const s = sk[i]; if (p.lv < s.lv || p.skillCd[i] > 0 || p.mp < s.mp) continue;
      let ok = false;
      if (s.type === 'arc') ok = d < s.range * 0.8; else if (s.type === 'nova') ok = d < s.radius * 0.7;
      else if (s.type === 'buff') ok = p.hp < p.maxhp * 0.55; else if (s.type === 'dash') ok = false; else if (s.type === 'charge') ok = d < 80;
      else ok = d < 105 && !isStruct(t);
      if (ok) { useSkill(i); break; }
    }
  }
  if (p.hp < p.maxhp * 0.35 && p.potHP > 0) usePotion('hp');
  // 터지기 직전의 장판 안에 있으면 바깥쪽으로 구른다
  if (p.rollCd <= 0) for (const z of G.zones) {
    if (z.done || z.team === 'player' || z.delay - z.t > 0.28) continue;
    const dx = p.x - z.x, dy = p.y - 4 - z.y; if (Math.hypot(dx, dy) < z.r + 8) { doRoll(dx || p.dir, dy); break; }
  }
}

/* ───────── AI ───────── */
function chooseTarget(u) {
  const p = G.player;
  if (u.target && (u.target.dead || !hostile(u, u.target) || invulnerable(u.target))) u.target = null;
  const garrison = u.kind === 'guard' || u.kind === 'lord';
  if (u.kind === 'mob' || garrison) {
    const far = Math.hypot(u.x - u.home.x, u.y - u.home.y);
    if (far > u.leash) { u.target = null; u.returning = true; }
    if (u.returning) { if (far < 14) { u.returning = false; if (u.kind === 'mob') u.hp = u.maxhp; } else return; }
  }
  if (u.kind === 'ally' && p.atkTarget && !p.atkTarget.dead && !invulnerable(p.atkTarget) && reach(u, p.atkTarget) < 200) { u.target = p.atkTarget; return; }
  const structs = u.kind === 'raider' || u.kind === 'ally', c = garrison ? castleOf(u) : null;
  let best = null, bd = u.aggro;
  for (const o of G.active) {
    if (o === u || o.dead || !hostile(u, o)) continue;
    if (isStruct(o) && (!structs || invulnerable(o))) continue;
    if (c && !inCastle(c, o, 3)) continue;
    let d = reach(u, o); if (isStruct(o)) d += 18; if (u.target === o) d -= 18;
    if (d < bd) { bd = d; best = o; }
  }
  if (best) u.target = best;
  else if (u.target && (reach(u, u.target) > u.aggro * 1.8 || (c && !inCastle(c, u.target, 4)))) u.target = null;
}
function stepToward(u, x, y, dt, mul) {
  const gx = x, gy = y;
  if (u.path) {
    u.pathT -= dt;
    while (u.path.length && Math.hypot(u.path[0].x - u.x, u.path[0].y - u.y) < 3) u.path.shift();
    if (!u.path.length || u.pathT <= 0) u.path = null; else { x = u.path[0].x; y = u.path[0].y; }
  }
  const dx = x - u.x, dy = y - u.y, l = Math.hypot(dx, dy); if (l < 1) { u.moving = false; return true; }
  const sp = u.spd * (mul || 1) * (u.slow > 0 ? 0.5 : 1) * dt;
  const moved = moveUnit(u, dx / l * sp, dy / l * sp);
  if (Math.abs(dx) > 2) u.dir = dx > 0 ? 1 : -1;
  u.moving = moved; u.stuck = moved ? 0 : u.stuck + dt;
  if (u.stuck > 0.25 && !u.path && u.kind !== 'mob') { u.path = findPath(u, Math.floor(gx / TILE), Math.floor((gy - 2) / TILE)); u.pathT = 3; if (u.path.length) u.stuck = 0; else u.path = null; }
  return false;
}
function updateUnit(u, dt) {
  if (u.flash > 0) u.flash -= dt; if (u.atkAnim > 0) u.atkAnim -= dt; if (u.slow > 0) u.slow -= dt; if (u.hurt > 0) u.hurt -= dt; u.atkT -= dt;
  if (u.immobile) return;
  if (u.kbx || u.kby) { moveUnit(u, u.kbx * dt, u.kby * dt); const k = Math.pow(0.0008, dt); u.kbx *= k; u.kby *= k; if (Math.abs(u.kbx) + Math.abs(u.kby) < 6) u.kbx = u.kby = 0; }
  if (u.stun > 0) { u.stun -= dt; u.moving = false; u.wind = 0; u.lunge = 0; return; }
  if (u.lunge > 0) {                                   // 덮치기: 빠르게 뛰어들어 한 번 문다
    u.lunge -= dt; moveUnit(u, u.lx * 250 * dt, u.ly * 250 * dt); u.moving = true; const lt = u.windT;
    if (lt && !lt.dead && !u.lungeHit && reach(u, lt) < u.range + 2) { u.lungeHit = true; u.atkAnim = 0.2; damage(u, lt, u.atk * 1.15); }
    return;
  }
  if (u.wind > 0) { u.wind -= dt; u.moving = false; if (u.wind <= 0) strike(u); return; }
  u.think -= dt; if (u.think <= 0) { u.think = 0.22 + Math.random() * 0.16; chooseTarget(u); }
  const t = u.target, p = G.player;
  if (u.boss && t && !t.dead) bossAI(u, dt, t);
  if (u.returning) { stepToward(u, u.home.x, u.home.y, dt, 1.4); return; }
  if (t && !t.dead) {
    if (reach(u, t) <= u.range && (!u.ranged || isStruct(t) || clearShot(u, t))) {
      u.moving = false; u.dir = t.x >= u.x ? 1 : -1;
      if (u.atkT <= 0) { u.atkT = u.cd; u.wind = u.ranged ? 0.22 : 0.26; u.windT = t; }   // 무기를 치켜든 뒤에 때린다 → 보고 피할 수 있다
    } else {
      if (u.pounce) { u.pounceT = (u.pounceT || 0) - dt; const d = reach(u, t); if (u.pounceT <= 0 && d > 28 && d < 66 && clearLine(u.x, u.y, t.x, t.y, u)) { u.pounceT = 4 + Math.random() * 2; u.wind = 0.32; u.windT = t; u.lungeNext = true; u.dir = t.x >= u.x ? 1 : -1; return; } }
      stepToward(u, t.x, t.y, dt);
    }
    return;
  }
  switch (u.kind) {
    case 'ally': {
      const d = dist(u, p);
      if (d > 240 || (u.stuck > 1.5 && d > 60)) { u.x = p.x - p.dir * 12; u.y = p.y + 4; u.stuck = 0; }
      else if (d > 30 + (u.slot || 0) * 9) stepToward(u, p.x - p.dir * 14, p.y + (u.slot % 2 ? 10 : -6), dt, 1.25); else u.moving = false;
      break;
    }
    case 'raider': {
      const wp = u.path && u.path[0];
      if (wp) { if (Math.hypot(wp.x - u.x, wp.y - u.y) < 12) u.path.shift(); else stepToward(u, wp.x, wp.y, dt); } else u.moving = false;
      break;
    }
    case 'mob': case 'adv': {
      u.wanderT = (u.wanderT || 0) - dt;
      if (u.wanderT <= 0) { u.wanderT = 2 + Math.random() * 4; const r = u.kind === 'adv' ? 90 : 34; u.wp = Math.random() < 0.6 ? { x: u.home.x + (Math.random() * 2 - 1) * r, y: u.home.y + (Math.random() * 2 - 1) * r } : null; }
      if (u.wp) { if (stepToward(u, u.wp.x, u.wp.y, dt, 0.5) || u.stuck > 0.4) u.wp = null; } else u.moving = false;
      break;
    }
    default:
      if (Math.hypot(u.x - u.home.x, u.y - u.home.y) > 6) stepToward(u, u.home.x, u.home.y, dt); else u.moving = false;
  }
}
/* 예비 동작이 끝난 순간의 실제 타격 */
function strike(u) {
  const t = u.windT; if (!t || t.dead) { u.lungeNext = false; return; }
  if (u.lungeNext) { u.lungeNext = false; const l = dist(u, t) || 1; u.lx = (t.x - u.x) / l; u.ly = (t.y - u.y) / l; u.lunge = 0.26; u.lungeHit = false; return; }
  u.atkAnim = 0.2; u.dir = t.x >= u.x ? 1 : -1;
  if (u.ranged) fire(u, Math.atan2((t.y - 8) - (u.y - 9), t.x - u.x), u.atk, { speed: 150 });
  else if (reach(u, t) <= u.range + 9) damage(u, t, u.atk);
}
function bossAI(u, dt, t) {
  // 원래 성주는 체력이 절반 아래로 떨어지면 격노한다
  if (u.original && !u.rage && u.hp < u.maxhp * 0.5) {
    u.rage = true; u.cd *= 0.88; u.abilT = Math.min(u.abilT, 0.6); G.shake = 0.35; ring(u.x, u.y - 8, 8, 70, u.col, 0.5); sfx('boss');
    const line = STORY.lordHalf[castleOf(u).def.id]; if (line) { addText(u.x, u.y - 46, '격노', '#ff8a70', true); UI.log(`${u.name}: "${line}"`, 'bad'); }
  }
  u.abilT -= dt; if (u.abilT > 0 || dist(u, t) > 190) return;
  u.abilT = (4.5 + Math.random() * 2.5) * (u.rage ? 0.75 : 1);
  const a = u.abil[Math.random() * u.abil.length | 0], col = u.col || '#ff5a4a';
  switch (a) {
    case 'nova': zone(u, u.x, u.y - 4, 50, 0.9, u.atk * 1.8, { color: col, follow: u }); break;
    case 'frost': zone(u, u.x, u.y - 4, 60, 0.9, u.atk * 1.3, { color: '#9fd8ff', slow: 3, follow: u }); break;
    case 'bolts': for (let i = 0; i < 10; i++) fire(u, i * 0.6283 + Math.random() * 0.3, u.atk * 0.8, { speed: 105, color: col, life: 1.8 }); break;
    case 'meteor': for (let i = 0; i < 5; i++) zone(u, t.x + (i ? (Math.random() * 110 - 55) : 0), t.y - 4 + (i ? (Math.random() * 90 - 45) : 0), 26, 0.9 + i * 0.22, u.atk * 1.5, { color: col }); break;
    case 'charge': zone(u, t.x, t.y - 4, 30, 0.75, u.atk * 1.7, { color: col, pull: u }); break;
    case 'summon': {
      const alive = G.units.filter(m => m.summoner === u && !m.dead).length; if (alive >= 4) { u.abilT = 1; break; }
      const c = castleOf(u), s = mobStats(Math.max(1, u.level - 2));
      for (let i = 0; i < 2; i++) {
        const m = mkUnit({ kind: 'guard', name: '소환된 망자', team: u.team, castle: u.castle, x: u.x + (i ? 22 : -22), y: u.y + 8, hp: Math.round(s.hp), atk: s.atk * 0.9, def: s.def, spd: 50, spr: GFX.spr.skel, aggro: 140, leash: 260, level: u.level - 2, exp: s.exp * 0.5, gold: 0, summoner: u, home: { x: c.px, y: c.py } });
        ring(m.x, m.y - 6, 2, 16, col, 0.4);
      }
      break;
    }
  }
  sfx('cast');
}

/* ───────── 성 ───────── */
function initCastles(saved) {
  G.castles = CASTLES.map((d, i) => {
    const s = saved && saved[i];
    return { i, def: d, px: px(d.cx), py: px(d.cy), owner: s ? s.owner : 'lord', garrison: s ? s.garrison : 1, lordDead: s ? !!s.lordDead : false,
      gate: null, banner: null, lordUnit: null, guards: [], awayT: 0, dirty: false, repairT: 0, introShown: s ? !!s.introShown : false };
  });
  for (const c of G.castles) setupCastle(c);
}
const ownerTeam = c => (c.owner === 'lord' ? 'lord_' + c.def.id : c.owner);
const ownerColor = c => (c.owner === 'lord' ? c.def.lord.col : c.owner === 'player' ? PLAYER_GUILD.color : guildById(c.owner).color);
const ownerName = c => (c.owner === 'lord' ? c.def.lord.name : c.owner === 'player' ? PLAYER_GUILD.name : guildById(c.owner).name);
function setupCastle(c) {
  for (const u of G.units) if (u.castle === c.i && u.kind !== 'raider') u.dead = true;
  const d = c.def, team = ownerTeam(c), [gx, gy] = d.dir, mine = c.owner === 'player', color = ownerColor(c);
  const lvl = mine ? Math.max(d.lv, (G.player ? G.player.lv : 1) - 1) + c.garrison : d.lv, s = mobStats(lvl);
  c.gate = mkUnit({ kind: 'gate', name: d.name + ' 성문', team, castle: c.i, x: px(d.gateTile.x), y: px(d.gateTile.y), hp: Math.round(mine ? 500 + 300 * c.garrison : 170 + 75 * d.lv), def: 2 + d.lv * 0.4, immobile: true, rad: 22, horiz: gy !== 0, level: lvl });
  c.banner = mkUnit({ kind: 'banner', name: d.name + ' 깃발', team, castle: c.i, x: px(d.cx), y: px(d.cy) + 4, hp: Math.round(mine ? 350 + 220 * c.garrison : 120 + 45 * d.lv), def: 0, immobile: true, rad: 7, color, level: lvl });
  c.lordUnit = null; c.guards = [];
  if (!mine && !c.lordDead) {
    const base = { kind: 'lord', team, castle: c.i, x: px(d.cx - gx * 5), y: px(d.cy - gy * 5), spd: 46, cd: 1.3, aggro: 96, leash: 230, rad: 9, level: lvl, boss: true, abilT: 4 };
    if (c.owner === 'lord') {
      const L = d.lord;
      c.lordUnit = mkUnit(Object.assign(base, { name: L.name, hp: Math.round(s.hp * (d.royal ? 18 : 9)), atk: s.atk * 1.4, def: s.def * 1.2, range: L.ranged ? 90 : 21, ranged: !!L.ranged, proj: L.col, spr: GFX.spr['lord_' + d.id], scale: d.royal ? 1.8 : 1.5, exp: s.exp * 14, gold: s.gold * 18, abil: L.abil, alpha: L.look.ghost ? 0.85 : 1, col: L.col, original: true }));
    } else {
      const gd = guildById(c.owner);
      c.lordUnit = mkUnit(Object.assign(base, { name: gd.name + ' 대장', hp: Math.round(s.hp * 7), atk: s.atk * 1.3, def: s.def * 1.1, range: 21, spr: soldierSprite(gd.color, false, true), scale: 1.35, exp: s.exp * 8, gold: s.gold * 10, abil: ['charge', 'nova'], col: gd.color }));
    }
  }
  const n = mine ? 2 + 2 * c.garrison : (d.royal ? 9 : 5);
  const spots = [[5, 3], [5, -3], [2, 4], [2, -4], [-2, 4], [-2, -4], [7, 2], [7, -2], [0, 6], [0, -6], [-4, 2], [-4, -2]];
  for (let i = 0; i < n; i++) {
    const [a, b] = spots[i % spots.length], ranged = i % 3 === 2;
    const x = d.cx + gx * a + (gx ? 0 : b), y = d.cy + gy * a + (gy ? 0 : b);
    c.guards.push(mkUnit({ kind: 'guard', name: mine ? '깃발단 수비병' : (c.owner === 'lord' ? d.name + ' 근위병' : guildById(c.owner).name + ' 병사'), team, castle: c.i, x: px(x), y: px(y) + 2,
      hp: Math.round(s.hp * (mine ? 1.4 : 1.05)), atk: s.atk * (ranged ? 0.85 : 1), def: s.def, spd: 48, range: ranged ? 84 : 17, cd: ranged ? 1.7 : 1.2, ranged, proj: '#d9c9a0',
      spr: soldierSprite(color, ranged), aggro: mine ? 110 : 74, leash: 190, level: lvl, exp: s.exp * 1.5, gold: s.gold * 1.5 }));
  }
  if (mine) mkUnit({ kind: 'npc', role: 'steward', name: d.name + ' 집사', team: 'npc', castle: c.i, x: px(d.cx - gx * 2 + (gx ? 0 : 2)), y: px(d.cy - gy * 2 + (gy ? 0 : 2)), spr: GFX.spr.steward, immobile: true });
  c.dirty = false; c.awayT = 0; c.repairT = 0;
}
function onLordSlain(c, byPlayer) {
  const d = c.def;
  if (!byPlayer) return;
  const lines = c.owner === 'lord' ? STORY.lordDeath[d.id] : null;
  if (d.royal) {
    G.quest.step = 6;
    const opts = [{ label: '왕관을 쓴다', fn: () => ending('wear') }, { label: '왕관을 부순다', fn: () => ending('break') }];
    if (G.ms.pages.every(Boolean)) opts.push({ label: '깃발단의 무덤에 묻는다', fn: () => ending('bury') });   // 일지를 모두 읽은 자만 아는 길
    UI.dialog(lines, () => UI.choice('갈라진 왕관이 그대의 손에서 하나가 된다.', opts));
    return;
  }
  if (lines) UI.dialog(lines, () => UI.toast('깃발을 꺾어라', '성 한가운데의 깃발을 부수면 성을 차지한다'));
  else UI.toast('대장을 쓰러뜨렸다', '깃발을 꺾으면 성을 되찾는다');
}
function ending(kind) {
  G.flags.ending = kind; const c = G.castles[4];
  UI.story(kind === 'wear' ? STORY.endingWear : kind === 'bury' ? STORY.endingBury : STORY.endingBreak, () => {
    captureCastle(c, 'player', true);
    UI.log('이야기는 끝났지만 전쟁은 계속된다. 성을 지키고 넓혀라.', 'good'); saveGame();
  }, { scene: kind, title: STORY.chapter[4] });
}
function captureCastle(c, team, quiet) {
  if (team.indexOf('lord_') === 0 || team === c.owner) return;
  const d = c.def, prev = c.owner, W = G.war;
  c.owner = team; c.lordDead = false; c.garrison = 1;
  if (W.siege && W.siege.castle === c.i) { for (const r of W.siege.raiders) r.dead = true; W.siege = null; W.timer = 150 + Math.random() * 60; }
  setupCastle(c);
  G.shake = 0.5; ring(c.px, c.py, 10, 120, ownerColor(c), 1);
  if (team === 'player') {
    const p = G.player, gold = 150 * d.tier; p.gold += gold; gainExp(expNeed(Math.max(1, d.lv)) * 0.6);
    sfx('capture');
    if (!quiet) UI.toast(d.name + ' 점령', `까마귀 깃발이 올랐다 · 보상 ${gold}G`);
    UI.log(`[전쟁] ${josa(PLAYER_GUILD.name, '이/가')} ${josa(d.name, '을/를')} 차지했다.`, 'good');
    if (prev === 'lord' && STORY.shard[d.id] && !G.flags['shard_' + d.id]) {
      const first = !G.castles.some(k => G.flags['shard_' + k.def.id]);
      G.flags['shard_' + d.id] = true; UI.log(STORY.shard[d.id], 'lore');
      UI.story(STORY.memory[d.id], null, { scene: d.id, title: first ? STORY.chapter[2] : d.name });
    }
    if (!W.started) { W.started = true; W.timer = 120; UI.log('성을 가진 자는 표적이 된다. 다른 길드들이 움직이기 시작했다.', 'warn'); }
    if (G.quest.step === 3) G.quest.step = 4;
    if (!G.flags.royalOpen && G.castles.slice(0, 4).every(k => k.owner === 'player')) {
      G.flags.royalOpen = true; G.quest.step = 5; sfx('level');
      UI.toast(STORY.chapter[3], '왕도의 봉인이 풀렸다 · 중앙의 왕도 벨마르로 가라');
      UI.log('[세계] 왕도 벨마르의 성문에서 재의 봉인이 걷혔다.', 'lore');
    }
  } else {
    const gd = guildById(team); G.guildPower[team] = Math.min(7, (G.guildPower[team] || 3) + 1);
    UI.log(`[전쟁] ${josa(gd.name, '이/가')} ${josa(d.name, '을/를')} 함락했다.`, prev === 'player' ? 'bad' : 'warn');
    if (prev === 'player') { UI.toast(d.name + ' 함락', gd.name + '에게 성을 빼앗겼다'); sfx('death'); }
  }
  saveGame();
}
function castleDefense(c) {
  if (c.owner === 'player') return 14 + 15 * c.garrison + c.guards.filter(g => !g.dead).length * 2;
  return 34;
}
function updateCastles(dt) {
  const p = G.player;
  for (const c of G.castles) {
    const near = dist(p, { x: c.px, y: c.py }) < 20 * TILE && !p.dead;
    const sieged = G.war.siege && G.war.siege.castle === c.i;
    if (c.owner === 'player') {
      if (!sieged && (c.gate.dead || c.guards.some(g => g.dead))) { c.repairT += dt; if (c.repairT > 40) setupCastle(c); }
      continue;
    }
    // 적 성: 플레이어가 떠나면 재정비
    const hurt = c.gate.dead || c.guards.some(g => g.dead) || (c.lordUnit && c.lordUnit.hp < c.lordUnit.maxhp);
    if (!near && hurt && !sieged) { c.awayT += dt; if (c.awayT > 25) setupCastle(c); } else c.awayT = 0;
    // 성주와의 첫 대면
    if (c.owner === 'lord' && !c.introShown && c.lordUnit && !c.lordUnit.dead && inCastle(c, p, -1) && dist(p, c.lordUnit) < 150) {
      c.introShown = true; const L = STORY.lordIntro[c.def.id]; if (L) UI.dialog(L);
    }
  }
}

/* ───────── 길드 공성 ───────── */
function updateWar(dt) {
  const W = G.war; if (!W.started) return;
  if (W.siege) return updateSiege(W.siege, dt);
  W.timer -= dt; if (W.timer > 0) return;
  const g = GUILDS[Math.random() * GUILDS.length | 0];
  const cands = G.castles.filter(c => !c.def.royal && c.owner !== 'lord' && c.owner !== g.id);
  if (!cands.length) { W.timer = 60; return; }
  const pool = []; for (const c of cands) { pool.push(c); if (c.owner === 'player') pool.push(c); }
  const c = pool[Math.random() * pool.length | 0];
  W.siege = { castle: c.i, guild: g.id, phase: 'warn', t: 45, raiders: [], total: 0 };
  const mine = c.owner === 'player';
  UI.log(`[전쟁] ${josa(g.name, '이/가')} ${josa(c.def.name, '으로/로')} 진군한다. 45초 뒤 공성 시작.`, mine ? 'bad' : 'warn');
  if (mine) { UI.toast(c.def.name + ' 공성 경보', `${josa(g.name, '이/가')} 몰려온다 · 지도에서 귀환할 수 있다`); sfx('alarm'); }
}
function updateSiege(s, dt) {
  const c = G.castles[s.castle], g = guildById(s.guild), p = G.player;
  const near = !p.dead && dist(p, { x: c.px, y: c.py }) < 24 * TILE;
  s.t -= dt;
  if (s.phase === 'warn') { if (s.t <= 0) { if (near) startRaid(s, c, g); else resolveSiege(s, c, g, 1); } return; }
  s.raiders = s.raiders.filter(u => !u.dead);
  if (!s.raiders.length) return endSiege(s, c, g, true);
  if (!near) return resolveSiege(s, c, g, s.raiders.length / s.total);
  if (s.t <= 0) { for (const r of s.raiders) r.dead = true; endSiege(s, c, g, true); }
}
function startRaid(s, c, g) {
  const p = G.player, pw = G.guildPower[g.id] || 3, n = Math.min(9, 2 + pw), lvl = Math.max(c.def.lv, p.lv - 1), st = mobStats(lvl);
  const [gx, gy] = c.def.dir, gate = { x: px(c.def.gateTile.x), y: px(c.def.gateTile.y) };
  s.phase = 'fight'; s.t = 150; s.total = n;
  for (let i = 0; i < n; i++) {
    const elite = i === 0, ranged = !elite && i % 3 === 2, o = (i % 3) - 1, back = Math.floor(i / 3);
    const x = c.def.rally.x + (gx ? back * gx : o), y = c.def.rally.y + (gy ? back * gy : o);
    const u = mkUnit({ kind: 'raider', name: elite ? g.name + ' 돌격대장' : g.name + ' 약탈병', team: g.id, castle: c.i, x: px(x), y: px(y),
      hp: Math.round(st.hp * (elite ? 4 : 1.1)), atk: st.atk * (elite ? 1.3 : 0.95), def: st.def, spd: 50, range: ranged ? 84 : 17, cd: ranged ? 1.7 : 1.2, ranged, proj: '#d9c9a0',
      spr: soldierSprite(g.color, ranged, elite), scale: elite ? 1.3 : 1, aggro: 110, level: lvl, exp: st.exp * (elite ? 6 : 1.6), gold: st.gold * (elite ? 8 : 2),
      path: [{ x: gate.x + gx * 20, y: gate.y + gy * 20 }, { x: gate.x - gx * 28, y: gate.y - gy * 28 }, { x: c.px, y: c.py + 4 }] });
    s.raiders.push(u);
  }
  UI.log(`[전쟁] ${g.name} ${n}명이 ${c.def.name} 성문에 도달했다.`, 'bad'); sfx('alarm');
  if (c.owner === 'player') UI.log(`${g.leader}: "${g.taunt}"`, 'chat');
}
function resolveSiege(s, c, g, ratio) {
  for (const r of s.raiders) r.dead = true;
  const atk = (G.guildPower[g.id] || 3) * 10 * (0.7 + Math.random() * 0.6) * ratio, def = castleDefense(c);
  if (Math.random() < atk / (atk + def)) captureCastle(c, g.id); else endSiege(s, c, g, true);
}
function endSiege(s, c, g, defended) {
  const W = G.war; W.siege = null; W.timer = 150 + Math.random() * 60;
  if (!defended) return;
  if (c.owner === 'player') {
    const fought = s.phase === 'fight', p = G.player, gold = fought ? 60 * c.def.tier : 0;
    UI.log(`[전쟁] ${c.def.name} 방어 성공. ${josa(g.name, '이/가')} 물러났다.` + (gold ? ` 전리품 ${gold}G` : ''), 'good');
    if (fought) { p.gold += gold; UI.toast(c.def.name + ' 방어 성공', `전리품 ${gold}G`); sfx('capture'); setupCastle(c); Missions.stat('defends', 1); }
  } else UI.log(`[전쟁] ${josa(ownerName(c), '이/가')} ${josa(c.def.name, '을/를')} 지켜냈다.`, 'info');
}

/* ───────── 용병 / 모험가 ───────── */
function maxAllies() { return Math.min(7, 2 + G.castles.filter(c => c.owner === 'player').length + (G.flags.allyBonus ? 1 : 0)); }
function allyCount() { return G.units.filter(u => u.kind === 'ally' && !u.dead).length; }
function scaleAlly(a) {
  const p = G.player, s = mobStats(p.lv), r = a.hp / a.maxhp;
  const b = G.flags.allyBuff ? 1.2 : 1;
  a.maxhp = Math.round(s.hp * 1.5 * b); a.hp = Math.round(a.maxhp * r); a.atk = s.atk * (a.ranged ? 0.9 : 1) * b; a.def = s.def * 1.2; a.level = p.lv;
}
function hireAlly(silent) {
  const p = G.player, n = allyCount(), ranged = n % 2 === 1;
  const a = mkUnit({ kind: 'ally', name: ranged ? '용병 석궁수' : '용병 방패병', team: 'player', x: p.x - 14, y: p.y + 6, hp: 10, spd: 66, range: ranged ? 84 : 17, cd: ranged ? 1.6 : 1.1, ranged, proj: '#d9c9a0',
    spr: soldierSprite(PLAYER_GUILD.color, ranged), aggro: 95, slot: n });
  a.maxhp = 1; a.hp = 1; scaleAlly(a); a.hp = a.maxhp;
  if (!silent) ring(a.x, a.y - 6, 2, 18, PLAYER_GUILD.color, 0.4);
  return a;
}
function spawnAdventurers() {
  const spots = [[26, 104], [22, 88], [36, 84], [50, 84], [60, 80], [44, 76], [20, 100], [60, 88]];
  spots.forEach(([sx, sy], i) => {
    const [x, y] = freeNear(sx, sy), s = mobStats(4 + i);
    const g = i % 4 === 3 ? null : GUILDS[i % 3];
    mkUnit({ kind: 'adv', name: NICKS[i % NICKS.length], tag: g ? g.name : '', tagColor: g ? g.color : '', team: 'neutral', x: px(x), y: px(y), hp: Math.round(s.hp * 3), atk: s.atk * 1.4, def: s.def, spd: 54,
      range: i % 5 === 1 || i % 5 === 2 ? 80 : 17, ranged: i % 5 === 1 || i % 5 === 2, proj: i % 5 === 2 ? '#b48cff' : '#d9c9a0', spr: advSprite(i), aggro: 70, level: 4 + i });
  });
}
function spawnNpcs() {
  const N = World.npcSpots;
  const add = (role, name, spot, spr) => mkUnit({ kind: 'npc', role, name, team: 'npc', x: px(spot[0]), y: px(spot[1]) + 2, spr: GFX.spr[spr], immobile: true });
  add('oswin', '묘지기 오스윈', N.oswin, 'oswin'); add('smith', '대장장이 하겐', N.smith, 'smith');
  add('merchant', '잡화상 릴', N.merchant, 'merchant'); add('captain', '용병대장 도른', N.captain, 'captain');
  mkUnit({ kind: 'npc', role: 'board', name: '현상금 게시판', verb: '임무 보기', team: 'npc', x: px(N.board[0]), y: px(N.board[1]) + 4, spr: GFX.spr.board, immobile: true });
}
function spawnMob(sp) {
  const m = MOBS[sp.type], s = mobStats(sp.lv);
  sp.unit = mkUnit({ kind: 'mob', name: m.name, team: 'wild', x: px(sp.x), y: px(sp.y) + 2, hp: Math.round(s.hp * m.hp), atk: s.atk * m.atk, def: s.def, spd: m.spd, range: m.range, cd: m.cd,
    ranged: !!m.ranged, proj: m.proj, spr: GFX.spr[m.spr], level: sp.lv, exp: s.exp, gold: s.gold, spawn: sp, mobType: sp.type, pounce: m.pounce, alpha: /wraith/.test(sp.type) ? 0.8 : 1 });
}

/* ───────── 퀘스트 ───────── */
function questKill(u) {
  const q = G.quest;
  if (q.step === 1 && u.mobType === 'wolf') { q.count++; if (q.count >= 5) { q.step = 2; UI.toast('늑대 사냥 완료', '오스윈에게 돌아가라'); sfx('level'); } }
}
function questText() {
  const q = G.quest, own = G.castles.slice(0, 4).filter(c => c.owner === 'player').length;
  switch (q.step) {
    case 0: return ['깃발단의 귀환', '묘지기 오스윈에게 말을 건다'];
    case 1: return ['녹슨 칼', `마을 주변의 잿빛 늑대 처치 ${q.count}/5`];
    case 2: return ['녹슨 칼', '오스윈에게 돌아간다'];
    case 3: return ['첫 번째 깃발', '북쪽 길 끝 철맹세 성을 점령한다 (권장 5레벨)'];
    case 4: return ['다섯 조각', `바깥 네 성을 모두 차지한다 ${own}/4`];
    case 5: return ['재의 옥좌', '중앙의 왕도 벨마르에서 재의 왕을 쓰러뜨린다'];
    default: return ['끝나지 않는 전쟁', `성을 지켜라 · 보유 ${G.castles.filter(c => c.owner === 'player').length}/5`];
  }
}
/* 주 임무가 가리키는 곳 (화면 밖이면 가장자리 화살표로 안내) */
function questTarget() {
  const q = G.quest.step, N = World.npcSpots, p = G.player;
  if (q === 0 || q === 2) return { x: px(N.oswin[0]), y: px(N.oswin[1]) };
  const rally = c => ({ x: px(c.def.rally.x), y: px(c.def.rally.y) });
  if (q === 3) return rally(G.castles[0]);
  if (q === 4) { let best = null, bd = 1e9; for (const c of G.castles.slice(0, 4)) if (c.owner !== 'player') { const d = dist(p, { x: c.px, y: c.py }) + c.def.lv * 60; if (d < bd) { bd = d; best = c; } } return best ? rally(best) : null; }
  if (q === 5) return rally(G.castles[4]);
  return null;
}
function talkOswin() {
  const q = G.quest, p = G.player;
  if (q.step === 0) UI.dialog(STORY.oswin0, () => { q.step = 1; q.count = 0; saveGame(); });
  else if (q.step === 1) UI.dialog([['오스윈', `아직 ${5 - q.count}마리 남았다. 마을 밖 들판에 널렸으니 서둘러라.`]]);
  else if (q.step === 2) UI.dialog(STORY.oswin1, () => { q.step = 3; p.gold += 150; p.potHP += 4; p.potMP += 2; UI.log('보상: 150G, 체력 물약 4개, 마나 물약 2개', 'good'); sfx('level'); UI.toast(STORY.chapter[1], '북쪽 길 끝, 철맹세 성으로'); saveGame(); });
  else if (G.ms.pages.every(Boolean) && !G.flags.oswinPages) UI.dialog(STORY.oswinPages, () => { G.flags.oswinPages = true; saveGame(); });
  else if (q.step === 5) UI.dialog(STORY.oswinAll);
  else {
    const id = ['iron', 'tower', 'frost', 'rose'].find(k => G.flags['shard_' + k] && !G.flags['osw_' + k]);   // 새로 얻은 조각에 대한 반응
    if (id) UI.dialog(STORY.oswinShard[id], () => { G.flags['osw_' + id] = true; saveGame(); });
    else UI.dialog([STORY.oswinIdle[Math.random() * STORY.oswinIdle.length | 0]]);
  }
}
function interact(n) {
  if (!n) return; sfx('ui');
  switch (n.role) {
    case 'oswin': talkOswin(); break;
    case 'smith': UI.menu('smith'); break;
    case 'merchant': UI.menu('shop'); break;
    case 'captain': UI.menu('merc'); break;
    case 'steward': UI.menu('castle', castleOf(n)); break;
    case 'board': UI.menu('board'); break;
    case 'page': Missions.readPage(n); break;
  }
}
function nearestNpc() {
  const p = G.player; let best = null, bd = 40;
  for (const u of G.active) if (u.kind === 'npc' && !u.dead) { const d = dist(p, u); if (d < bd) { bd = d; best = u; } }
  return best;
}
function travelTo(spot, label) {
  const p = G.player; if (p.dead) return;
  if (G.travelCd > 0) { UI.toast(`귀환 대기 ${Math.ceil(G.travelCd)}초`); return; }
  if (G.ms.board.some(m => m.state === 'active' && m.kind === 'supply')) { UI.toast('보급 수레를 끌고는 귀환할 수 없다'); return; }
  p.x = spot.x; p.y = spot.y; p.moveTo = null; p.atkTarget = null; G.travelCd = 15;
  for (const a of G.units) if (a.kind === 'ally' && !a.dead) { a.x = p.x - 12 + Math.random() * 24; a.y = p.y + 6; a.target = null; }
  ring(p.x, p.y - 6, 30, 4, '#d9b45a', 0.5); sfx('skill'); UI.log(josa(label, '으로/로') + ' 귀환했다.', 'info');
}

/* ───────── 프레임 갱신 ───────── */
function update(dt) {
  const p = G.player;
  G.t += dt; G.playtime += dt; if (G.hintT > 0) G.hintT -= dt; if (G.travelCd > 0) G.travelCd -= dt; if (G.shake > 0) G.shake -= dt;
  // 활성 유닛(플레이어 주변만 시뮬레이션)
  G.active.length = 0;
  for (const u of G.units) if (!u.dead && (u === p || Math.abs(u.x - p.x) < 440 && Math.abs(u.y - p.y) < 380)) G.active.push(u);
  updatePlayer(p, dt);
  for (const u of G.active) { if (u !== p) updateUnit(u, dt); u.anim += dt; }
  // 겹침 방지
  const A = G.active;
  for (let i = 0; i < A.length; i++) { const a = A[i]; if (a.immobile || a === p) continue;
    for (let j = i + 1; j < A.length; j++) { const b = A[j]; if (b.immobile || b === p) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 < 64 && d2 > 0.01) { const d = Math.sqrt(d2), f = (8 - d) * 0.5 / d; moveUnit(a, -dx * f, -dy * f); moveUnit(b, dx * f, dy * f); } } }
  // 투사체
  for (const b of G.projs) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (shotBlocked(Math.floor(b.x / TILE), Math.floor((b.y + 6) / TILE), b)) b.life = 0;
    for (const u of A) {
      if (u.dead || u.roll > 0 || b.hit.has(u) || !hostile(b, u) || invulnerable(u) && !isStruct(u)) continue;
      const hw = u.kind === 'gate' ? (u.horiz ? 26 : 13) : (u.rad || 5) + 4, hh = u.kind === 'gate' ? (u.horiz ? 16 : 30) : 10 * (u.scale || 1);
      if (Math.abs(u.x - b.x) < hw && Math.abs((u.y - 8) - b.y) < hh) {
        damage(b.src, u, b.dmg, { slow: b.slow }); b.hit.add(u);
        if (b.burst) { ring(b.x, b.y, 4, b.burst, b.color, 0.25); spark(b.x, b.y, b.color, 10); for (const o of A) if (o !== u && !o.dead && hostile(b, o) && !invulnerable(o) && Math.hypot(o.x - b.x, o.y - 8 - b.y) < b.burst + (o.rad || 0)) damage(b.src, o, b.dmg * 0.7); sfx('boom'); }
        if (!b.pierce) { b.life = 0; break; }
      }
    }
  }
  G.projs = G.projs.filter(b => b.life > 0);
  // 장판
  for (const z of G.zones) {
    z.t += dt; if (z.follow && !z.follow.dead) { z.x = z.follow.x; z.y = z.follow.y - 4; }
    if (z.t >= z.delay && !z.done) {
      z.done = true;
      if (z.pull && !z.pull.dead) { z.pull.x = z.x; z.pull.y = z.y + 4; if (!boxFree(z.pull.x, z.pull.y, z.pull)) { z.pull.x = z.pull.home.x; z.pull.y = z.pull.home.y; } }
      if (!z.src.dead || z.src === p) areaHit(z.src, z.x, z.y, z.r, z.dmg, { slow: z.slow });
      ring(z.x, z.y, z.r * 0.3, z.r, z.color, 0.3); spark(z.x, z.y, z.color, 12); if (dist(z, p) < 200) sfx('boom');
    }
  }
  G.zones = G.zones.filter(z => !z.done);
  for (const f of G.fx) { f.life -= dt; if (f.k === 'p') { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 120 * dt; } }
  G.fx = G.fx.filter(f => f.life > 0);
  for (const t of G.texts) { t.life -= dt; t.y -= 22 * dt; }
  G.texts = G.texts.filter(t => t.life > 0);
  // 죽은 유닛 정리 (플레이어 제외)
  if (G.units.some(u => u.dead && u !== p)) G.units = G.units.filter(u => !u.dead || u === p);
  // 몬스터 재출현
  G.spawnT -= dt;
  if (G.spawnT <= 0) { G.spawnT = 1; for (const sp of World.spawns) if (!sp.unit) { sp.timer -= 1; if (sp.timer <= 0 && Math.hypot(px(sp.x) - p.x, px(sp.y) - p.y) > 100) { spawnMob(sp); ring(sp.unit.x, sp.unit.y - 6, 2, 14, '#8a8a96', 0.4); } } }
  for (const d of G.advDead) { d.t -= dt; if (d.t <= 0) { d.u.dead = false; d.u.hp = d.u.maxhp; d.u.x = d.u.home.x; d.u.y = d.u.home.y; d.u.target = null; G.units.push(d.u); } }
  G.advDead = G.advDead.filter(d => d.t > 0);
  updateCastles(dt); updateWar(dt); Missions.update(dt);
  // 세금
  G.taxT -= dt;
  if (G.taxT <= 0) {
    G.taxT = 30; let tax = 0; for (const c of G.castles) if (c.owner === 'player') tax += 14 * c.def.tier + 4 * c.garrison;
    if (tax && G.flags.taxBonus) tax = Math.round(tax * 1.2);
    if (tax) { p.gold += tax; UI.log(`영지 세금 +${tax}G`, 'gold'); }
  }
  // 월드 채팅 연출
  G.chatT -= dt;
  if (G.chatT <= 0) { G.chatT = 14 + Math.random() * 16; UI.log(`${NICKS[Math.random() * NICKS.length | 0]}: ${CHATTER[Math.random() * CHATTER.length | 0]}`, 'chat'); }
}
