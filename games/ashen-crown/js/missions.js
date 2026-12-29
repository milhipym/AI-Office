'use strict';
/* 잿빛 왕관 — 임무: 게시판(반복 임무), 이야기 임무(마을 사람), 과업, 깃발단 일지
   저장되는 상태는 G.ms, 소환한 유닛처럼 저장하지 않는 것은 Missions.rt 에 둔다. */

const MS_COLOR = '#6fd0d8';
const Missions = {
  rt: {}, tick: 0,
  fresh() {
    const side = {}; for (const k in SIDE) side[k] = { step: 0, st: 'new', n: 0 };
    return { side, board: [], pages: PAGE_SPOTS.map(() => 0), stat: { kills: 0, gates: 0, defends: 0, board: 0, elites: 0, dodges: 0 }, feats: {}, seq: 1 };
  },
  init(saved) {
    const f = Missions.fresh(), ms = G.ms = saved ? Object.assign(f, saved) : f;
    for (const k in SIDE) if (!ms.side[k]) ms.side[k] = { step: 0, st: 'new', n: 0 };
    ms.stat = Object.assign(Missions.fresh().stat, ms.stat);
    while (ms.pages.length < PAGE_SPOTS.length) ms.pages.push(0);
    Missions.rt = {};
    while (ms.board.length < 3) ms.board.push(Missions.gen());
    // 아직 읽지 않은 일지를 월드에 놓는다
    PAGE_SPOTS.forEach((s, i) => {
      if (ms.pages[i]) return; const [x, y] = freeNear(s[0], s[1]);
      mkUnit({ kind: 'npc', role: 'page', page: i, name: '깃발단 일지', verb: '읽기', team: 'npc', x: px(x), y: px(y) + 3, spr: GFX.spr.page, immobile: true, glow: 34 });
    });
    // 진행 중이던 임무의 대상을 다시 불러낸다
    for (const m of ms.board) if (m.state === 'active') Missions.start(m, true);
    for (const k in SIDE) { const s = ms.side[k], st = SIDE[k].steps[s.step]; if (s.st === 'active' && st && st.kind === 'elite') Missions.sideElite(k); }
  },
  stat(name, n) { if (G.ms) G.ms.stat[name] = (G.ms.stat[name] || 0) + n; },

  /* ───────── 게시판 임무 ───────── */
  gen() {
    const p = G.player, ms = G.ms, lv = p.lv;
    const zs = Object.keys(ZONES).filter(k => ZONES[k].lv[0] <= lv + 1), zk = zs[Math.max(0, zs.length - 1 - (Math.random() * 2 | 0))], Z = ZONES[zk];
    const own = G.castles.filter(c => c.owner === 'player' && !c.def.royal);
    const kinds = ['hunt', 'hunt', 'elite', 'elite', 'scout', 'night']; if (own.length) kinds.push('supply', 'supply');
    const used = new Set(ms.board.map(m => m.kind)); let kind = kinds[Math.random() * kinds.length | 0];
    for (let i = 0; i < 8 && used.has(kind); i++) kind = kinds[Math.random() * kinds.length | 0];   // 같은 종류가 겹치지 않게
    const mlv = Math.max(Z.lv[0], Math.min(Z.lv[1] + 1, lv)), mul = { hunt: 1, elite: 1.5, scout: 0.8, supply: 1.1, night: 1.6 }[kind];
    const m = { id: ms.seq++, kind, zone: zk, lv: mlv, state: 'offer', n: 0, need: 1, gold: Math.round((30 + 16 * mlv) * mul), exp: Math.round(expNeed(mlv) * 0.22 * mul), pot: kind === 'elite' || kind === 'night' ? 2 : 0 };
    const spots = World.spawns.filter(s => s.zone === zk);
    const spot = () => { const s = spots.splice(Math.random() * spots.length | 0, 1)[0]; return { x: px(s.x), y: px(s.y) + 2 }; };
    switch (kind) {
      case 'hunt': { const types = [...new Set(Z.mobs)]; m.type = types[Math.random() * types.length | 0]; m.need = 6 + (Math.random() * 4 | 0); m.title = MOBS[m.type].name + ' 토벌'; m.desc = `${Z.name}에서 ${MOBS[m.type].name} ${m.need}마리 처치`; break; }
      case 'elite': m.pos = spot(); m.title = '현상범: ' + Z.elite[0]; m.desc = `${Z.name}에 나타난 우두머리를 처치 (지도에 푸른 점)`; break;
      case 'scout': m.need = 3; m.pts = [spot(), spot(), spot()]; m.title = Z.name + ' 정찰'; m.desc = `${Z.name}의 표시된 세 지점을 살핀다`; break;
      case 'night': m.need = 3; m.pos = spot(); m.title = '망자의 밤'; m.desc = `${Z.name}의 표시된 곳에서 세 차례 습격을 버틴다`; break;
      case 'supply': { const c = own[Math.random() * own.length | 0]; m.castle = c.i; m.title = c.def.name + ' 보급'; m.desc = `제한 시간 안에 ${c.def.name} 안뜰까지 보급품을 나른다 (귀환 사용 불가)`; break; }
    }
    return m;
  },
  accept(m) { m.state = 'active'; m.n = 0; Missions.start(m, false); UI.toast('임무 수락', m.title); UI.log(`[임무] ${m.title} — ${m.desc}`, 'info'); sfx('ui'); saveGame(); },
  start(m, restore) {
    const p = G.player, rt = Missions.rt[m.id] = { units: [], cool: 1.5, wave: false };
    if (m.kind === 'elite') rt.units = Missions.spawnElite(m.pos, ZONES[m.zone].elite[0], ZONES[m.zone].elite[1], m.lv, { m: m.id });
    if (m.kind === 'supply' && !restore) { const s = castleSpot(G.castles[m.castle]); m.t = Math.round((Math.abs(s.x - p.x) + Math.abs(s.y - p.y)) / (p.spd * 0.8) + 30); }
  },
  /* 우두머리 한 체와 부하 둘. tag 로 어느 임무의 대상인지 표시한다 */
  spawnElite(pos, name, type, lv, tag, guild) {
    const M = MOBS[type] || MOBS.deserter, s = mobStats(lv), col = guild ? guildById(guild).color : null;
    const e = mkUnit({ kind: 'mob', name, team: 'wild', x: pos.x, y: pos.y, hp: Math.round(s.hp * 6 * M.hp), atk: s.atk * 1.25 * M.atk, def: s.def * 1.1, spd: M.spd, range: M.range + 3, cd: M.cd,
      ranged: !!M.ranged, proj: M.proj, spr: col ? soldierSprite(col, false, true) : GFX.spr[M.spr], scale: 1.4, level: lv, exp: s.exp * 7, gold: s.gold * 9, boss: true, elite: true,
      abil: M.ranged ? ['bolts'] : ['charge', 'nova'], abilT: 3, col: col || '#ff8a4a', rad: 8, aggro: 96, leash: 210, mobType: type, tag, glow: 40 });
    const out = [e];
    for (let i = 0; i < 2; i++) out.push(mkUnit({ kind: 'mob', name: col ? guildById(guild).name + ' 수금꾼' : M.name, team: 'wild', x: pos.x + (i ? 20 : -20), y: pos.y + 10, hp: Math.round(s.hp * M.hp), atk: s.atk * M.atk, def: s.def, spd: M.spd, range: M.range, cd: M.cd,
      ranged: !!M.ranged, proj: M.proj, spr: col ? soldierSprite(col, false) : GFX.spr[M.spr], level: lv, exp: s.exp, gold: s.gold, mobType: type, pounce: M.pounce }));
    return out;
  },
  wave(m, rt) {
    const Z = ZONES[m.zone], s = mobStats(m.lv), n = 3 + m.n; rt.wave = true;
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + Math.random(), type = m.zone === 'home' ? 'skel' : Z.mobs[i % Z.mobs.length], M = MOBS[type];
      const [tx, ty] = freeNear(Math.floor((m.pos.x + Math.cos(a) * 64) / TILE), Math.floor((m.pos.y + Math.sin(a) * 64) / TILE));
      const u = mkUnit({ kind: 'mob', name: M.name, team: 'wild', x: px(tx), y: px(ty) + 2, hp: Math.round(s.hp * M.hp), atk: s.atk * M.atk, def: s.def, spd: M.spd * 1.1, range: M.range, cd: M.cd,
        ranged: !!M.ranged, proj: M.proj, spr: GFX.spr[M.spr], level: m.lv, exp: s.exp * 0.8, gold: s.gold, mobType: type, pounce: M.pounce, aggro: 260, leash: 420, target: G.player });
      rt.units.push(u); ring(u.x, u.y - 6, 2, 18, '#b48cff', 0.5);
    }
    UI.log(`[임무] 망자의 밤 — ${m.n + 1}번째 습격이 시작됐다.`, 'warn'); sfx('alarm');
  },
  wipe(m) { const rt = Missions.rt[m.id]; if (rt) for (const u of rt.units) u.dead = true; delete Missions.rt[m.id]; },
  complete(m) {
    const p = G.player, ms = G.ms; delete Missions.rt[m.id];
    p.gold += m.gold; gainExp(m.exp); if (m.pot) p.potHP += m.pot; ms.stat.board++;
    UI.toast('임무 완수', `${m.title} · ${m.gold}G` + (m.pot ? ` · 물약 ${m.pot}병` : ''));
    UI.log(`[임무] ${m.title} 완수. 보상 ${m.gold}G, 경험치 ${m.exp}` + (m.pot ? `, 붉은 물약 ${m.pot}병` : ''), 'good'); sfx('capture');
    ms.board[ms.board.indexOf(m)] = Missions.gen(); saveGame();
  },
  fail(m, why) { Missions.wipe(m); m.state = 'offer'; m.n = 0; if (m.pts) for (const q of m.pts) q.done = 0; UI.toast('임무 실패', `${m.title} · ${why}`); UI.log(`[임무] ${m.title} 실패 (${why}). 게시판에서 다시 받을 수 있다.`, 'bad'); sfx('death'); },
  abandon(m) { Missions.wipe(m); G.ms.board[G.ms.board.indexOf(m)] = Missions.gen(); UI.log(`[임무] ${josa(m.title, '을/를')} 포기했다.`, 'info'); saveGame(); },
  progress(m) { return m.kind === 'supply' ? `남은 시간 ${Math.max(0, Math.ceil(m.t))}초` : m.kind === 'elite' ? '추적 중' : `${m.n}/${m.need}`; },

  /* ───────── 이야기 임무 ───────── */
  sideOf(role) { for (const k in SIDE) if (SIDE[k].role === role) return k; return null; },
  sideTalk(k) {
    const D = SIDE[k], s = G.ms.side[k], st = D.steps[s.step], p = G.player;
    if (s.st === 'end' || !st) return UI.dialog([[D.who, D.idle]]);
    if (s.st === 'new') return UI.dialog(st.intro, () => {
      s.st = 'active'; s.n = 0;
      if (st.kind === 'stat') s.base = G.ms.stat[st.stat]; if (st.kind === 'scout') s.done = st.pts.map(() => 0); if (st.kind === 'elite') Missions.sideElite(k);
      UI.toast('이야기 임무 · ' + D.title, st.goal); UI.log(`[이야기 임무] ${D.title} — ${st.goal}`, 'lore'); sfx('ui'); saveGame();
    });
    if (s.st === 'active') return UI.dialog([[D.who, st.wait]]);
    UI.dialog(st.done, () => {
      const R = st.reward;
      if (R.gold) p.gold += R.gold; if (R.potHP) p.potHP += R.potHP; if (R.potMP) p.potMP += R.potMP;
      if (R.wLv && p.wLv < 15) { p.wLv += R.wLv; recalc(p); }
      if (R.flag) { G.flags[R.flag] = true; for (const a of G.units) if (a.kind === 'ally') scaleAlly(a); }
      gainExp(expNeed(p.lv) * 0.3);
      UI.log(`[이야기 임무] ${D.title} ${s.step + 1}/${D.steps.length} 완수. 보상: ${st.rewardText}`, 'good'); UI.toast(`${D.title} ${s.step + 1}/${D.steps.length}`, '보상: ' + st.rewardText); sfx('capture');
      s.step++; s.n = 0; s.st = s.step >= D.steps.length ? 'end' : 'new'; saveGame();
    });
  },
  sideReady(k) { const s = G.ms.side[k], D = SIDE[k]; if (s.st !== 'active') return; s.st = 'ready'; UI.toast('이야기 임무 달성', `${D.who}에게 돌아가 알린다`); sfx('level'); },
  sideElite(k) {
    const st = SIDE[k].steps[G.ms.side[k].step], [x, y] = freeNear(st.at[0], st.at[1]), lv = Math.max(st.lv, Math.min(G.player.lv, st.lv + 4));
    Missions.rt['side_' + k] = { units: Missions.spawnElite({ x: px(x), y: px(y) + 2 }, st.name, st.spr || 'deserter', lv, { side: k }, st.guild) };
  },
  sidePts(k) {
    const key = 'pts_' + k + G.ms.side[k].step;
    return Missions.rt[key] || (Missions.rt[key] = SIDE[k].steps[G.ms.side[k].step].pts.map(q => { const [x, y] = freeNear(q[0], q[1]); return { x: px(x), y: px(y) }; }));
  },
  sideProg(k) {
    const s = G.ms.side[k], st = SIDE[k].steps[s.step];
    if (st.kind === 'kill') return `${st.goal} ${s.n}/${st.need}`;
    if (st.kind === 'scout') return `${st.goal} ${s.done.filter(Boolean).length}/${st.pts.length}`;
    return st.goal;
  },
  /* NPC 머리 위 표시: 새 이야기는 !, 보고할 것이 있으면 ? */
  mark(u) {
    if (G.quest.step < 1) return null; const k = Missions.sideOf(u.role); if (!k) return null;
    const st = G.ms.side[k].st; return st === 'new' ? '!' : st === 'ready' ? '?' : null;
  },

  /* ───────── 일지 ───────── */
  readPage(u) {
    const ms = G.ms, i = u.page, n = ms.pages.filter(Boolean).length + 1;
    UI.dialog([[`깃발단장 에다의 일지 (${n}/${PAGE_SPOTS.length})`, STORY.pages[i]]], () => {
      ms.pages[i] = 1; u.dead = true; gainExp(expNeed(G.player.lv) * 0.12); UI.log('[일지] ' + STORY.pages[i], 'lore'); sfx('level');
      if (n === PAGE_SPOTS.length) UI.toast('일지를 모두 모았다', '오스윈에게 보여 주자');
      saveGame();
    });
  },

  /* ───────── 과업 ───────── */
  featVal(f) { return f.stat ? G.ms.stat[f.stat] : f.get(); },
  checkFeats() {
    const ms = G.ms, p = G.player;
    for (const f of FEATS) if (!ms.feats[f.id] && Missions.featVal(f) >= f.need) {
      ms.feats[f.id] = 1; p.gold += f.gold; UI.toast('과업 달성 · ' + f.name, `${f.desc} · ${f.gold}G`); UI.log(`[과업] ${f.name} 달성. 보상 ${f.gold}G`, 'gold'); sfx('level');
    }
  },

  /* ───────── 진행 ───────── */
  onKill(u, byPlayer) {
    const ms = G.ms; if (!ms) return;
    if (u.tag) {                                   // 임무 대상은 누가 쓰러뜨렸든 완수로 친다
      ms.stat.elites++;
      if (u.tag.m) { const m = ms.board.find(k => k.id === u.tag.m && k.state === 'active'); if (m) Missions.complete(m); }
      else if (u.tag.side) Missions.sideReady(u.tag.side);
      return;
    }
    if (!byPlayer || u.kind !== 'mob') return;
    ms.stat.kills++;
    for (const m of ms.board.slice()) if (m.state === 'active' && m.kind === 'hunt' && m.type === u.mobType) { m.n++; if (m.n >= m.need) Missions.complete(m); }
    for (const k in SIDE) {
      const s = ms.side[k], st = SIDE[k].steps[s.step];
      if (s.st === 'active' && st && st.kind === 'kill' && st.types.includes(u.mobType)) { s.n++; addText(u.x, u.y - 32, `검 회수 ${s.n}/${st.need}`, MS_COLOR); if (s.n >= st.need) Missions.sideReady(k); }
    }
  },
  update(dt) {
    const ms = G.ms, p = G.player; if (!ms || p.dead) return;
    for (const m of ms.board.slice()) {
      if (m.state !== 'active') continue;
      const rt = Missions.rt[m.id] || (Missions.rt[m.id] = { units: [], cool: 1.5, wave: false });
      if (m.kind === 'scout') {
        for (const q of m.pts) if (!q.done && Math.hypot(q.x - p.x, q.y - p.y) < 30) { q.done = 1; m.n++; ring(q.x, q.y - 4, 4, 32, MS_COLOR, 0.5); sfx('ui'); addText(q.x, q.y - 26, `정찰 ${m.n}/${m.need}`, MS_COLOR, true); }
        if (m.n >= m.need) Missions.complete(m);
      } else if (m.kind === 'supply') {
        const c = G.castles[m.castle], s = castleSpot(c); m.t -= dt;
        if (c.owner !== 'player') Missions.fail(m, '성을 빼앗겼다'); else if (Math.hypot(s.x - p.x, s.y - p.y) < 46) Missions.complete(m); else if (m.t <= 0) Missions.fail(m, '시간 초과');
      } else if (m.kind === 'night') {
        const d = Math.hypot(m.pos.x - p.x, m.pos.y - p.y); rt.units = rt.units.filter(u => !u.dead);
        if (d > 320) { for (const u of rt.units) u.dead = true; rt.units = []; rt.wave = false; }
        else if (!rt.units.length) {
          if (rt.wave) { rt.wave = false; m.n++; rt.cool = 2.5; if (m.n >= m.need) { Missions.complete(m); continue; } addText(p.x, p.y - 40, `습격 ${m.n}/${m.need} 격퇴`, MS_COLOR, true); }
          if (d < 110) { rt.cool -= dt; if (rt.cool <= 0) Missions.wave(m, rt); }
        }
      }
    }
    Missions.tick -= dt; if (Missions.tick > 0) return; Missions.tick = 0.4;
    for (const k in SIDE) {
      const s = ms.side[k], st = SIDE[k].steps[s.step]; if (s.st !== 'active' || !st) continue;
      if (st.kind === 'check') { if (st.check()) Missions.sideReady(k); }
      else if (st.kind === 'stat') { if (ms.stat[st.stat] - (s.base || 0) >= st.need) Missions.sideReady(k); }
      else if (st.kind === 'scout') {
        Missions.sidePts(k).forEach((q, i) => { if (!s.done[i] && Math.hypot(q.x - p.x, q.y - p.y) < 40) { s.done[i] = 1; ring(q.x, q.y - 4, 4, 32, MS_COLOR, 0.5); sfx('ui'); addText(q.x, q.y - 26, `수레 ${s.done.filter(Boolean).length}/${st.pts.length}`, MS_COLOR, true); } });
        if (s.done.every(Boolean)) Missions.sideReady(k);
      }
    }
    Missions.checkFeats();
  },
  /* HUD 에 띄울 진행 줄 */
  lines() {
    const out = [], ms = G.ms; if (!ms) return out;
    for (const m of ms.board) if (m.state === 'active') out.push(m.title + ' · ' + Missions.progress(m));
    for (const k in SIDE) { const s = ms.side[k], D = SIDE[k]; if (s.st === 'active') out.push(Missions.sideProg(k)); else if (s.st === 'ready') out.push(`${D.title} · ${D.who}에게 보고`); }
    return out;
  },
  /* 지도·화살표로 안내할 지점 */
  targets() {
    const out = [], ms = G.ms; if (!ms) return out;
    const alive = rt => { const e = rt && rt.units[0]; return e && !e.dead ? { x: e.x, y: e.y } : null; };
    for (const m of ms.board) {
      if (m.state !== 'active') continue;
      if (m.kind === 'scout') { for (const q of m.pts) if (!q.done) out.push(q); }
      else if (m.kind === 'supply') out.push(castleSpot(G.castles[m.castle]));
      else if (m.pos) out.push((m.kind === 'elite' && alive(Missions.rt[m.id])) || m.pos);
    }
    for (const k in SIDE) {
      const s = ms.side[k], st = SIDE[k].steps[s.step]; if (!st) continue;
      if (s.st === 'active' && st.kind === 'elite') { const e = alive(Missions.rt['side_' + k]); if (e) out.push(e); }
      else if (s.st === 'active' && st.kind === 'scout') Missions.sidePts(k).forEach((q, i) => { if (!s.done[i]) out.push(q); });
      else if (s.st === 'ready') { const sp = World.npcSpots[SIDE[k].role]; out.push({ x: px(sp[0]), y: px(sp[1]) }); }
    }
    return out;
  }
};
