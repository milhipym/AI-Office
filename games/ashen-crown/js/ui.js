'use strict';
/* 잿빛 왕관 — HUD, 대화, 메뉴, 입력, 효과음 */

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/* ───────── 효과음 (WebAudio 합성) ───────── */
const Snd = { ctx: null, muted: false };
function sfx(name) {
  if (Snd.muted || !Snd.ctx) return;
  const ac = Snd.ctx, t0 = ac.currentTime;
  const tone = (f, d, type, v, when, f2) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'square';
    o.frequency.setValueAtTime(f, t0 + (when || 0)); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + (when || 0) + d);
    g.gain.setValueAtTime(v || 0.05, t0 + (when || 0)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + (when || 0) + d);
    o.connect(g).connect(ac.destination); o.start(t0 + (when || 0)); o.stop(t0 + (when || 0) + d + 0.02);
  };
  switch (name) {
    case 'hit': tone(190, 0.07, 'square', 0.05, 0, 90); break;
    case 'swing': tone(320, 0.06, 'triangle', 0.03, 0, 160); break;
    case 'roll': tone(240, 0.13, 'triangle', 0.035, 0, 560); break;
    case 'shot': tone(720, 0.07, 'triangle', 0.04, 0, 300); break;
    case 'skill': tone(440, 0.16, 'sawtooth', 0.04, 0, 880); break;
    case 'cast': tone(160, 0.3, 'sawtooth', 0.04, 0, 80); break;
    case 'boom': tone(110, 0.25, 'square', 0.06, 0, 40); break;
    case 'gate': tone(90, 0.5, 'square', 0.08, 0, 30); tone(60, 0.6, 'sawtooth', 0.06, 0.05, 25); break;
    case 'boss': tone(130, 0.7, 'sawtooth', 0.07, 0, 40); break;
    case 'potion': tone(520, 0.1, 'sine', 0.05, 0, 780); break;
    case 'ui': tone(660, 0.04, 'square', 0.025); break;
    case 'level': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.045, i * 0.09)); break;
    case 'capture': [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'square', 0.05, i * 0.13)); break;
    case 'death': [330, 262, 196, 147].forEach((f, i) => tone(f, 0.25, 'triangle', 0.06, i * 0.16)); break;
    case 'alarm': [0, 0.3, 0.6].forEach(w => { tone(880, 0.12, 'square', 0.05, w); tone(660, 0.12, 'square', 0.05, w + 0.13); }); break;
  }
}
function initAudio() {
  if (!Snd.ctx) { try { Snd.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { Snd.ctx = null; } }
  if (Snd.ctx && Snd.ctx.state === 'suspended') Snd.ctx.resume();
}
/* 소리 설정: 0 모두 켬 · 1 음악만 끔 · 2 모두 끔 (브라우저에 기억) */
const SOUND_KEY = 'ashen-crown-sound';
function setSound(mode) {
  Snd.mode = mode; Snd.muted = mode === 2; Music.on = mode === 0;
  $('btnMute').textContent = ['음악 끄기', '소리 끄기', '소리 켜기'][mode];
  try { localStorage.setItem(SOUND_KEY, String(mode)); } catch (e) {}
}

const UI = {
  started: false, menuOpen: null, menuCastle: null, hudT: 0, miniT: 0, joy: null,
  /* 로그 */
  log(text, type) {
    const box = $('chat'), row = el('div', 'line ' + (type || 'info'), text);
    box.appendChild(row); while (box.children.length > 40) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  },
  toast(title, sub) {
    const t = $('toast'); t.textContent = ''; t.appendChild(el('strong', null, title)); if (sub) t.appendChild(el('span', null, sub));
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  },
  /* 대화 */
  dialog(lines, done) {
    if (!lines || !lines.length) { if (done) done(); return; }
    G.paused = true; const box = $('dialog'); box.hidden = false; let i = 0, shown = 0, timer = null;
    const who = $('dlgWho'), txt = $('dlgText');
    const show = () => { who.textContent = lines[i][0]; shown = 0; txt.textContent = ''; clearInterval(timer); timer = setInterval(() => { shown += 2; txt.textContent = lines[i][1].slice(0, shown); if (shown >= lines[i][1].length) clearInterval(timer); }, 22); };
    const next = () => {
      if (shown < lines[i][1].length) { shown = 999; clearInterval(timer); txt.textContent = lines[i][1]; return; }
      i++; sfx('ui');
      if (i >= lines.length) { box.hidden = true; UI.dlgNext = null; G.paused = false; if (done) done(); } else show();
    };
    UI.dlgNext = next; show();
  },
  choice(title, opts) {
    G.paused = true; const box = $('choice'); box.hidden = false; box.textContent = '';
    box.appendChild(el('p', null, title));
    const row = el('div', 'row'); box.appendChild(row);
    opts.forEach(o => { const b = el('button', 'btn big', o.label); b.onclick = () => { box.hidden = true; G.paused = false; sfx('ui'); o.fn(); }; row.appendChild(b); });
  },
  /* 전체 화면 이야기 */
  story(lines, done, o) {
    o = o || {};
    G.paused = true; const box = $('story'), body = $('storyBody'); box.hidden = false; body.textContent = ''; let i = 0;
    const bg = $('storyBg'), ttl = $('storyTitle');
    bg.hidden = !o.scene; ttl.hidden = !o.title; ttl.textContent = o.title || '';
    if (o.scene) {      // 화면 비율에 맞춰 장면을 그린다 (짧은 변 170px 기준의 픽셀 그림)
      const a = View.cssW / View.cssH, W = a >= 1 ? Math.min(420, Math.round(170 * a)) : 170, H = a >= 1 ? 170 : Math.min(420, Math.round(170 / a));
      bg.width = W; bg.height = H; bg.getContext('2d').drawImage(paintScene(o.scene, W, H), 0, 0);
    }
    const add = () => { const p = el('p', null, lines[i]); body.appendChild(p); i++; $('storyNext').textContent = i >= lines.length ? '계속' : '다음'; };
    $('storyNext').onclick = () => { sfx('ui'); if (i < lines.length) add(); else { box.hidden = true; G.paused = false; if (done) done(); } };
    add();
  },
  death(sec, done) {
    const box = $('death'); box.hidden = false; let left = sec; $('deathT').textContent = left;
    const iv = setInterval(() => { left--; $('deathT').textContent = Math.max(0, left); if (left <= 0) { clearInterval(iv); box.hidden = true; done(); } }, 1000);
  },

  /* ───────── 메뉴 ───────── */
  menu(kind, castle) {
    UI.menuOpen = kind; UI.menuCastle = castle || null; $('modal').hidden = false; UI.renderMenu();
  },
  closeMenu() { UI.menuOpen = null; $('modal').hidden = true; },
  renderMenu() {
    const kind = UI.menuOpen; if (!kind) return;
    const p = G.player, body = $('modalBody'); body.textContent = '';
    const titles = { smith: '대장간', shop: '잡화점', merc: '용병 막사', castle: UI.menuCastle ? UI.menuCastle.def.name : '성', map: '벨마르 전도', char: '까마귀 ' + CLASSES[p.cls].name, board: '현상금 게시판', journal: '임무 일람' };
    $('modalTitle').textContent = titles[kind];
    $('modalGold').textContent = p.gold + ' G';
    const item = (name, desc, cost, label, ok, fn) => {
      const r = el('div', 'item'), l = el('div', 'meta');
      l.appendChild(el('b', null, name)); l.appendChild(el('span', null, desc)); r.appendChild(l);
      const b = el('button', 'btn', label + (cost ? ' · ' + cost + 'G' : '')); b.disabled = !ok || (cost > p.gold);
      b.onclick = () => { fn(); UI.renderMenu(); UI.refresh(); }; r.appendChild(b); body.appendChild(r);
    };
    const section = t => body.appendChild(el('h4', null, t));
    const row = (name, desc, right, cls) => { const r = el('div', 'item' + (cls ? ' ' + cls : '')), l = el('div', 'meta'); l.appendChild(el('b', null, name)); l.appendChild(el('span', null, desc)); r.appendChild(l); if (right) r.appendChild(el('em', 'tag', right)); body.appendChild(r); return r; };
    // 마을 사람의 사연(이야기 임무)
    const sideItem = k => {
      if (G.quest.step < 1) return; const D = SIDE[k], s = G.ms.side[k], st = D.steps[s.step];
      const desc = s.st === 'end' ? '사연을 모두 들었다' : s.st === 'new' ? `${D.who}의 사연 ${s.step + 1}/${D.steps.length}` : s.st === 'ready' ? '달성 · 보상: ' + st.rewardText : Missions.sideProg(k);
      item('이야기 · ' + D.title, desc, 0, s.st === 'ready' ? '보고' : s.st === 'new' ? '듣기' : '대화', true, () => { UI.closeMenu(); Missions.sideTalk(k); });
    };
    const shopItems = () => {
      const dc = G.flags.shopDisc ? 0.8 : 1, hp = Math.round((12 + 2 * p.lv) * dc), mp = Math.round((10 + 2 * p.lv) * dc);
      item('붉은 물약', `체력 40% 회복 · 보유 ${p.potHP}`, hp, '구매', true, () => { p.gold -= hp; p.potHP++; sfx('potion'); });
      item('붉은 물약 묶음', '다섯 병', hp * 5, '구매', true, () => { p.gold -= hp * 5; p.potHP += 5; sfx('potion'); });
      item('푸른 물약', `마나 50% 회복 · 보유 ${p.potMP}`, mp, '구매', true, () => { p.gold -= mp; p.potMP++; sfx('potion'); });
    };
    const mercItems = () => {
      const n = allyCount(), mx = maxAllies(), cost = 50 + 20 * p.lv;
      item('용병 고용', `방패병과 석궁수가 번갈아 합류 · 현재 ${n}/${mx} (성을 가질수록 상한 증가)`, cost, '고용', n < mx, () => { p.gold -= cost; hireAlly(); sfx('level'); });
    };
    if (kind === 'shop') { sideItem('lil'); shopItems(); }
    else if (kind === 'merc') { sideItem('dorn'); mercItems(); }
    else if (kind === 'smith') {
      sideItem('hagen');
      const rates = [1, 1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15];
      const ench = (key, name, eff) => {
        const n = p[key];
        if (n >= 15) { item(`${name} +15`, '더는 벼릴 수 없다', 0, '최대', false, () => { }); return; }
        const cost = Math.round(30 * Math.pow(n + 1, 1.7)), rate = Math.min(1, rates[n] + (G.flags.smithBless ? 0.1 : 0));
        item(`${name} +${n} → +${n + 1}`, `${eff} · 성공률 ${Math.round(rate * 100)}% (실패해도 단계는 유지)`, cost, '강화', true, () => {
          p.gold -= cost;
          if (Math.random() < rate) { p[key]++; recalc(p); sfx('level'); UI.log(`${name} +${p[key]} 강화 성공.`, 'good'); UI.toast('강화 성공', `${name} +${p[key]}`); }
          else { sfx('death'); UI.log(`${name} 강화 실패. ${cost}G가 재가 되었다.`, 'bad'); UI.toast('강화 실패', '대장장이가 고개를 젓는다'); }
        });
      };
      ench('wLv', '무기', '공격력 +12%');
      ench('aLv', '갑옷', '방어력 +10%, 체력 +5%');
    } else if (kind === 'castle') {
      const c = UI.menuCastle;
      section('수비대');
      if (c.garrison >= 5) item('수비대 5단계', '성벽 위에 빈자리가 없다', 0, '최대', false, () => { });
      else {
        const cost = Math.round(110 * c.garrison * (1 + 0.4 * c.def.tier));
        item(`수비대 ${c.garrison}단계 → ${c.garrison + 1}단계`, `수비병 ${2 + 2 * c.garrison}명 → ${4 + 2 * c.garrison}명, 성문·깃발 강화 · 자리를 비웠을 때 방어 확률 상승`, cost, '증원', true, () => { G.player.gold -= cost; c.garrison++; setupCastle(c); sfx('level'); UI.closeMenu(); UI.toast('수비대 증원', `${c.def.name} ${c.garrison}단계`); saveGame(); });
      }
      body.appendChild(el('p', 'note', `30초마다 세금 ${14 * c.def.tier + 4 * c.garrison}G · 현재 방어력 ${castleDefense(c)}`));
      section('임무'); item('현상금 게시판', '집사가 까마귀 둥지의 게시판을 대신 전한다', 0, '보기', true, () => UI.menu('board'));
      section('용병'); mercItems(); section('보급'); shopItems();
    } else if (kind === 'map') {
      const cv = el('canvas', 'bigmap'); cv.width = MAPW * 3; cv.height = MAPH * 3; body.appendChild(cv); drawMap(cv.getContext('2d'), 3, true);
      section('귀환');
      const sp = World.npcSpots.spawn;
      item(VILLAGE.name, '깃발단의 폐허 마을 · 대장간, 잡화점, 용병 막사', 0, '귀환', G.travelCd <= 0, () => { travelTo({ x: px(sp[0]), y: px(sp[1]) }, VILLAGE.name); UI.closeMenu(); });
      for (const c of G.castles) {
        const mine = c.owner === 'player', s = G.war.siege && G.war.siege.castle === c.i ? G.war.siege : null;
        let desc = `${ownerName(c)} · 권장 ${c.def.lv}레벨`;
        if (mine) desc = `까마귀 깃발단 · 수비대 ${c.garrison}단계`;
        if (c.def.royal && !G.flags.royalOpen && c.owner === 'lord') desc += ' · 봉인됨';
        if (s) desc += ` · ${guildById(s.guild).name} 공성 ${s.phase === 'warn' ? Math.ceil(s.t) + '초 전' : '진행 중'}`;
        item(c.def.name, desc, 0, mine ? '귀환' : '적성', mine && G.travelCd <= 0, () => { travelTo(castleSpot(c), c.def.name); UI.closeMenu(); });
      }
    } else if (kind === 'board') {
      body.appendChild(el('p', 'note', '수락한 임무는 화면 왼쪽 위에 표시된다. 목표 지점은 지도의 푸른 점과 화면 가장자리의 푸른 화살표가 가리키고, 달성하면 보상은 그 자리에서 들어온다.'));
      for (const m of G.ms.board) {
        const rw = `보상 ${m.gold}G · 경험치 ${m.exp}` + (m.pot ? ` · 물약 ${m.pot}병` : '');
        if (m.state === 'offer') item(`${m.title} · 권장 ${m.lv}레벨`, `${m.desc} · ${rw}`, 0, '수락', true, () => Missions.accept(m));
        else item(`${m.title} · 진행 중`, `${m.desc} · ${Missions.progress(m)} · ${rw}`, 0, '포기', true, () => Missions.abandon(m));
      }
    } else if (kind === 'journal') {
      const ms = G.ms, q = questText();
      section('주 임무'); row(q[0], q[1]);
      section('이야기 임무');
      for (const k in SIDE) { const D = SIDE[k], s = ms.side[k], st = D.steps[s.step];
        row(`${D.title} — ${D.who}`, s.st === 'end' ? '완결' : G.quest.step < 1 ? '아직 말을 붙이지 않았다' : s.st === 'new' ? `${D.who}에게 말을 걸면 시작한다` : s.st === 'ready' ? `${D.who}에게 보고 · 보상: ${st.rewardText}` : Missions.sideProg(k), s.st === 'end' ? '완결' : `${s.step}/${D.steps.length}`, s.st === 'end' ? 'done' : ''); }
      section('게시판 임무');
      const act = ms.board.filter(m => m.state === 'active');
      if (!act.length) body.appendChild(el('p', 'note', '진행 중인 임무가 없다. 까마귀 둥지의 현상금 게시판이나 보유한 성의 집사에게서 받는다.'));
      for (const m of act) item(m.title, `${m.desc} · ${Missions.progress(m)} · 보상 ${m.gold}G`, 0, '포기', true, () => Missions.abandon(m));
      section('과업');
      for (const f of FEATS) { const got = !!ms.feats[f.id]; row(f.name, `${f.desc} · 보상 ${f.gold}G`, got ? '달성' : `${Math.min(f.need, Missions.featVal(f))}/${f.need}`, got ? 'done' : ''); }
      section(`깃발단장 에다의 일지 ${ms.pages.filter(Boolean).length}/${PAGE_SPOTS.length}`);
      if (!ms.pages.some(Boolean)) body.appendChild(el('p', 'note', '벨마르 곳곳에 흩어진 쪽지. 어둠 속에서 희미하게 빛난다.'));
      ms.pages.forEach((got, i) => { if (got) body.appendChild(el('p', 'lore', STORY.pages[i])); });
    } else if (kind === 'char') {
      const C = CLASSES[p.cls];
      const grid = el('div', 'stats');
      [['레벨', p.lv], ['경험치', `${p.exp} / ${expNeed(p.lv)}`], ['체력', `${Math.ceil(p.hp)} / ${p.maxhp}`], ['마나', `${Math.floor(p.mp)} / ${p.maxmp}`], ['공격력', Math.round(p.atk)], ['방어력', Math.round(p.def)], ['무기 강화', '+' + p.wLv], ['갑옷 강화', '+' + p.aLv], ['용병', `${allyCount()} / ${maxAllies()}`], ['보유 성', G.castles.filter(c => c.owner === 'player').length + ' / 5']]
        .forEach(([k, v]) => { const d = el('div'); d.appendChild(el('span', null, k)); d.appendChild(el('b', null, '' + v)); grid.appendChild(d); });
      body.appendChild(grid);
      section('기술');
      C.skills.forEach((s, i) => { const r = el('div', 'item'), l = el('div', 'meta'); l.appendChild(el('b', null, `${i + 1}. ${s.name}` + (p.lv < s.lv ? ` (${s.lv}레벨)` : ''))); l.appendChild(el('span', null, `${s.desc} · 마나 ${s.mp} · 재사용 ${s.cd}초`)); r.appendChild(l); body.appendChild(r); });
      section('조작');
      body.appendChild(el('p', 'note', '이동 WASD·방향키 또는 화면 드래그 · 땅/적을 누르면 이동/공격 · 공격 Space (세 번째 연속 공격은 마무리 일격) · 구르기 Shift (0.3초 무적) · 기술 1 2 3 4 · 물약 Q E · 대화 F · 지도 M · 임무 J · 자동 사냥 R'));
      const reset = el('button', 'btn danger', '처음부터 다시 시작'); let armed = false;
      reset.onclick = () => { if (!armed) { armed = true; reset.textContent = '정말 지웁니다 — 한 번 더 누르기'; return; } clearSave(); location.reload(); };
      body.appendChild(reset);
    }
  },

  /* ───────── HUD 갱신 ───────── */
  refresh() {
    const p = G.player; if (!p) return;
    $('lv').textContent = 'Lv.' + p.lv; $('cls').textContent = CLASSES[p.cls].name;
    $('hpBar').style.width = Math.max(0, p.hp / p.maxhp * 100) + '%'; $('hpTxt').textContent = Math.ceil(Math.max(0, p.hp)) + ' / ' + p.maxhp;
    $('mpBar').style.width = (p.mp / p.maxmp * 100) + '%'; $('mpTxt').textContent = Math.floor(p.mp) + ' / ' + p.maxmp;
    $('xpBar').style.width = (p.exp / expNeed(p.lv) * 100) + '%';
    $('gold').textContent = p.gold + ' G';
    const q = questText(); $('qTitle').textContent = q[0]; $('qBody').textContent = q[1];
    $('zone').textContent = ZONES[zoneAt(Math.floor(p.x / TILE), Math.floor(p.y / TILE))].name;
    $('potHP').textContent = p.potHP; $('potMP').textContent = p.potMP;
    const sk = CLASSES[p.cls].skills;
    for (let i = 0; i < sk.length; i++) {
      const b = $('sk' + i), s = sk[i], locked = p.lv < s.lv;
      b.classList.toggle('locked', locked); b.classList.toggle('nomp', !locked && p.mp < s.mp);
      b.querySelector('.cd').style.height = locked ? '100%' : Math.max(0, p.skillCd[i] / s.cd * 100) + '%';
    }
    $('btnAuto').classList.toggle('on', G.auto);
    $('btnRoll').querySelector('.cd').style.height = Math.max(0, p.rollCd / 1.5 * 100) + '%';
    const ml = Missions.lines().slice(0, 4), box = $('msList'), key = ml.join('|');
    if (box.dataset.k !== key) { box.dataset.k = key; box.textContent = ''; box.hidden = !ml.length; for (const t of ml) box.appendChild(el('span', null, t)); }
    // 공성 알림
    const s = G.war.siege, bar = $('siege');
    if (s) {
      const c = G.castles[s.castle], g = guildById(s.guild);
      bar.hidden = false; bar.classList.toggle('mine', c.owner === 'player');
      bar.textContent = `${c.owner === 'player' ? '공성 경보' : '공성'} · ${g.name} → ${c.def.name} · ` + (s.phase === 'warn' ? `${Math.ceil(s.t)}초 뒤 개시` : `교전 중 (적 ${s.raiders.length}명)`);
    } else bar.hidden = true;
    // 대화 안내
    const n = nearestNpc(), pr = $('prompt');
    if (n && !UI.menuOpen && !G.paused) { pr.hidden = false; pr.textContent = n.name + ' — ' + (n.verb || '대화') + ' (F)'; UI.promptNpc = n; } else { pr.hidden = true; UI.promptNpc = null; }
    if (UI.menuOpen) $('modalGold').textContent = p.gold + ' G';
  },
  update(dt) {
    UI.hudT -= dt; if (UI.hudT <= 0) { UI.hudT = 0.1; UI.refresh(); }
    UI.miniT -= dt; if (UI.miniT <= 0) { UI.miniT = 0.25; drawMap($('mini').getContext('2d'), 1, false); }
  }
};

/* 미니맵 / 전도 */
function drawMap(g, k, labels) {
  g.imageSmoothingEnabled = false;
  g.drawImage(World.miniCv, 0, 0, MAPW * k, MAPH * k);
  const p = G.player, blink = (performance.now() / 300 | 0) % 2;
  for (const c of G.castles) {
    const s = G.war.siege && G.war.siege.castle === c.i, r = (c.def.royal ? 5 : 4) * k;
    g.fillStyle = '#0b0a0e'; g.fillRect(c.def.cx * k - r - 1, c.def.cy * k - r - 1, r * 2 + 2, r * 2 + 2);
    g.fillStyle = s && blink ? '#ffffff' : ownerColor(c); g.fillRect(c.def.cx * k - r, c.def.cy * k - r, r * 2, r * 2);
    if (labels) { g.font = '12px Galmuri11, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#0b0a0e'; g.fillText(c.def.name, c.def.cx * k + 1, c.def.cy * k + r + 14); g.fillStyle = '#e8e4da'; g.fillText(c.def.name, c.def.cx * k, c.def.cy * k + r + 13); }
  }
  g.fillStyle = '#d9b45a'; g.fillRect(VILLAGE.x * k - k, VILLAGE.y * k - k, 2 * k + 1, 2 * k + 1);
  if (labels) { g.fillStyle = '#e8e4da'; g.fillText(VILLAGE.name, VILLAGE.x * k, VILLAGE.y * k + 16); }
  if (p && UI.started) {
    const dot = (q, col) => { const x = q.x / TILE * k, y = q.y / TILE * k, r = Math.max(2, k); g.fillStyle = '#0b0a0e'; g.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2); g.fillStyle = col; g.fillRect(x - r, y - r, r * 2, r * 2); };
    for (const q of Missions.targets()) dot(q, blink ? '#ffffff' : MS_COLOR);
  }
  if (p) { const x = p.x / TILE * k, y = p.y / TILE * k; g.fillStyle = '#0b0a0e'; g.fillRect(x - 2 * k, y - 2 * k, 4 * k, 4 * k); g.fillStyle = blink ? '#ffffff' : '#ffd24a'; g.fillRect(x - k, y - k, 2 * k, 2 * k); }
}

/* ───────── 입력 ───────── */
const Keys = {};
function bindInput() {
  const cv = $('cv');
  const setMove = () => {
    let x = 0, y = 0;
    if (Keys.KeyA || Keys.ArrowLeft) x--; if (Keys.KeyD || Keys.ArrowRight) x++; if (Keys.KeyW || Keys.ArrowUp) y--; if (Keys.KeyS || Keys.ArrowDown) y++;
    if (UI.joy && UI.joy.active) { x = UI.joy.dx; y = UI.joy.dy; }
    Input.mx = x; Input.my = y; Input.attack = !!(Keys.Space || UI.atkHeld);
  };
  UI.setMove = setMove;
  addEventListener('keydown', e => {
    if (!UI.started) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (UI.dlgNext && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyF')) { UI.dlgNext(); return; }
    if (e.code === 'Escape') { UI.closeMenu(); return; }
    Keys[e.code] = true; setMove();
    if (G.paused) return;
    switch (e.code) {
      case 'Digit1': useSkill(0); break; case 'Digit2': useSkill(1); break; case 'Digit3': useSkill(2); break; case 'Digit4': useSkill(3); break;
      case 'ShiftLeft': case 'ShiftRight': case 'KeyK': doRoll(); break;
      case 'KeyJ': UI.menuOpen === 'journal' ? UI.closeMenu() : UI.menu('journal'); break;
      case 'KeyQ': usePotion('hp'); break; case 'KeyE': usePotion('mp'); break;
      case 'KeyF': case 'Enter': if (UI.promptNpc) interact(UI.promptNpc); break;
      case 'KeyM': UI.menuOpen === 'map' ? UI.closeMenu() : UI.menu('map'); break;
      case 'KeyC': UI.menuOpen === 'char' ? UI.closeMenu() : UI.menu('char'); break;
      case 'KeyR': toggleAuto(); break;
    }
  });
  addEventListener('keyup', e => { Keys[e.code] = false; setMove(); });
  addEventListener('blur', () => { for (const k in Keys) Keys[k] = false; UI.atkHeld = false; setMove(); });

  // 캔버스: 누르기 = 이동/대상 지정, 터치 드래그 = 조이스틱
  let down = null;
  cv.addEventListener('pointerdown', e => {
    if (!UI.started || G.paused) return; initAudio();
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', moved: false };
    try { cv.setPointerCapture(e.pointerId); } catch (_) { }
  });
  cv.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== down.id || !down.touch) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y, l = Math.hypot(dx, dy);
    if (l > 12) {
      down.moved = true; const m = Math.min(1, l / 44);
      UI.joy = { active: true, dx: dx / l * m, dy: dy / l * m, x: down.x, y: down.y, kx: down.x + dx / l * Math.min(l, 44), ky: down.y + dy / l * Math.min(l, 44) };
      const j = $('joy'), k = $('joyKnob'); j.hidden = false; j.style.left = down.x + 'px'; j.style.top = down.y + 'px'; k.style.transform = `translate(${UI.joy.kx - down.x}px, ${UI.joy.ky - down.y}px)`;
      setMove();
    }
  });
  const up = e => {
    if (!down || e.pointerId !== down.id) return;
    if (!down.moved) tapWorld(e.clientX, e.clientY);
    down = null; UI.joy = null; $('joy').hidden = true; setMove();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  // 버튼
  const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); on(); }); if (off) { b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); } };
  hold('btnAtk', () => { UI.atkHeld = true; setMove(); }, () => { UI.atkHeld = false; setMove(); });
  [0, 1, 2, 3].forEach(i => hold('sk' + i, () => useSkill(i)));
  hold('btnRoll', () => doRoll());
  hold('btnHP', () => usePotion('hp')); hold('btnMP', () => usePotion('mp'));
  $('btnAuto').onclick = toggleAuto;
  $('btnMap').onclick = () => UI.menu('map'); $('btnChar').onclick = () => UI.menu('char'); $('btnJournal').onclick = () => UI.menu('journal');
  $('btnMute').onclick = () => setSound(((Snd.mode || 0) + 1) % 3);
  let sm = 0; try { sm = +localStorage.getItem(SOUND_KEY) || 0; } catch (e) {}
  setSound(sm > 2 ? 0 : sm);
  // 브라우저는 첫 입력 전에는 소리를 막는다 → 첫 입력에서 소리를 연다 (시작 화면 음악)
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, initAudio, { passive: true }));
  $('siege').onclick = () => UI.menu('map');
  $('mini').onclick = () => UI.menu('map');
  $('prompt').onclick = () => { if (UI.promptNpc) interact(UI.promptNpc); };
  $('modalClose').onclick = UI.closeMenu;
  $('modal').addEventListener('pointerdown', e => { if (e.target === $('modal')) UI.closeMenu(); });
  $('dialog').onclick = () => { if (UI.dlgNext) UI.dlgNext(); };
}
function toggleAuto() { G.auto = !G.auto; if (!G.auto) { G.player.atkTarget = null; } UI.toast(G.auto ? '자동 사냥 켜짐' : '자동 사냥 꺼짐'); UI.refresh(); }
function tapWorld(cx, cy) {
  const p = G.player; if (!p || p.dead) return;
  const r = $('cv').getBoundingClientRect();
  const wx = View.camX + (cx - r.left) * View.dpr / View.s, wy = View.camY + (cy - r.top) * View.dpr / View.s;
  let best = null, bd = 18;
  for (const u of G.active) {
    if (u === p || u.dead) continue;
    const d = Math.hypot(u.x - wx, (u.y - 9 * (u.scale || 1)) - wy) - (u.rad || 0);
    if (d < bd) { bd = d; best = u; }
  }
  if (best && best.kind === 'npc') { if (dist(p, best) < 44) interact(best); else p.moveTo = { x: best.x, y: best.y + 12 }; p.atkTarget = null; return; }
  if (best && hostile(p, best)) { p.atkTarget = best; p.moveTo = null; ring(best.x, best.y, 12, 4, '#ff5a4a', 0.25); return; }
  p.atkTarget = null; p.moveTo = { x: wx, y: wy }; ring(wx, wy, 8, 2, '#d9d9e2', 0.25);
}
