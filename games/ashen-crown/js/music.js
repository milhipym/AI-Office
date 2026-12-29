/* 잿빛 왕관 — 배경음악
   음원 파일 없이 Web Audio로 그때그때 연주한다.
   곡은 "음계의 몇 번째 음인가"로 적은 문자열이다. 한 글자 = 8분음표.
     숫자 0~9 : 음계의 음(0 = 으뜸음, 7 = 한 옥타브 위)   a : 으뜸음 바로 아래 음
     -        : 앞 음을 이어서                              . : 쉼
   지역·상황이 바뀌면 곡이 서서히 바뀐다. */
const SCALES = {
  minor:    [0, 2, 3, 5, 7, 8, 10],
  dorian:   [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11]
};
/* root: 선율의 으뜸음(MIDI)  spb: 한 마디의 8분음표 수  prog: 마디마다의 화음(음계 몇 번째 음이 밑음인가)
   bass·arp·drum: 한 마디짜리 반복 패턴. bass는 화음 기준(0 밑음·4 5도·7 옥타브), arp는 화음 구성음 번호(0·1·2·3=옥타브, c=한꺼번에)
   drum: k 큰북 · s 작은북 · h 딸랑 · t 손북
   form: 연주 순서. 대문자면 선율 있음, 소문자면 반주만 */
const SONGS = {
  // 시작 화면·이야기 장면 — 벨마르 연대기
  chronicle: { bpm: 66, root: 62, scale: 'minor', spb: 8, lead: 'flute', pluck: 'harp', vol: 1,
    bass: '0-------', arp: '0.1.2.1.', drum: '........', pad: 0.5, form: 'aABA',
    A: { prog: [0, 5, 2, 6, 0, 3, 4, 0], mel: ['4---2-1-', '0-----a-', '2---4-2-', '1-----..', '4---7-6-', '5---4-3-', '4---1-a-', '0-------'] },
    B: { prog: [5, 6, 0, 0, 3, 6, 4, 4], mel: ['7-5-7-9-', '8---6-4-', '7-----4-', '2-1-0-..', '3-5-7-5-', '6---4-1-', '4-----3-', '1-------'] } },
  // 까마귀 둥지와 들판 — 류트가 이끄는 민요
  home: { bpm: 88, root: 64, scale: 'dorian', spb: 8, lead: 'reed', pluck: 'lute', vol: 1,
    bass: '0---4---', arp: '0.2.1.2.', drum: 't..t..t.', pad: 0.3, form: 'aABA',
    A: { prog: [0, 6, 0, 6, 2, 6, 0, 0], mel: ['0-2-4-2-', '3-1-3---', '4-542-0-', '1---a-..', '2-4-6-4-', '3-6-5-3-', '4-2-1-0-', '0-----..'] },
    B: { prog: [3, 3, 0, 0, 3, 6, 0, 0], mel: ['7-5-3-5-', '7---5-3-', '4-2-4-7-', '4-----..', '3-5-7-8-', '8-6-3-1-', '2-1-0-a-', '0-------'] } },
  // 잿불 황무지 — 철맹세 성의 행진
  south: { bpm: 104, root: 60, scale: 'minor', spb: 8, lead: 'brass', pluck: 'lute', vol: 1,
    bass: '0-0-4-0-', arp: '..c...c.', drum: 'k.s.k.ss', pad: 0.35, form: 'aABA',
    A: { prog: [0, 0, 5, 6, 0, 0, 3, 4], mel: ['0--02-4-', '4---2-0-', '5--57-5-', '6---3-1-', '0--02-4-', '7---4-2-', '5-3-5-7-', '8---6-4-'] },
    B: { prog: [5, 5, 6, 6, 3, 3, 4, 4], mel: ['7-5-7-9-', '9---7-5-', '8-6-8-6-', '8---6-3-', '7-5-3-5-', '7-----5-', '4-6-8-6-', '4-----..'] } },
  // 검은 늪 — 드문드문 울리는 종
  west: { bpm: 72, root: 64, scale: 'phrygian', spb: 8, lead: 'bell', pluck: 'harp', vol: 1,
    bass: '0-------', arp: '0...2...', drum: 't.......', pad: 0.6, form: 'aAbB',
    A: { prog: [0, 1, 0, 1, 0, 6, 1, 0], mel: ['4-----5-', '5---3---', '4---2-1-', '1-------', '..4-7-5-', '6---3---', '5-3-1---', '0-------'] },
    B: { prog: [0, 0, 1, 1, 6, 6, 0, 0], mel: ['....7---', '8-7-5---', '....5---', '7-5-3---', '..3-6-8-', '7-----6-', '4-------', '........'] } },
  // 서리 고원 — 높고 차가운 종소리
  north: { bpm: 76, root: 69, scale: 'minor', spb: 8, lead: 'bell', pluck: 'harp', vol: 0.9,
    bass: '0-------', arp: '0.2.3.2.', drum: '........', pad: 0.5, form: 'aABA',
    A: { prog: [0, 5, 2, 6, 0, 5, 3, 4], mel: ['4---7---', '7-5---7-', '6---4-2-', '3---1---', '0-2-4-7-', '5---7-5-', '3-5-7-5-', '4-----..'] },
    B: { prog: [5, 6, 0, 0, 5, 6, 4, 4], mel: ['9-7-5-7-', '8---6-3-', '7---4-2-', '4-----..', '5-7-9-7-', '8-6-8---', '8---6-4-', '4-------'] } },
  // 가시 숲 — 시든 왈츠 (3박)
  east: { bpm: 132, root: 67, scale: 'harmonic', spb: 6, lead: 'reed', pluck: 'lute', vol: 1,
    bass: '0-----', arp: '..c.c.', drum: 't.h.h.', pad: 0.3, form: 'aABA',
    A: { prog: [0, 0, 3, 3, 4, 4, 0, 0], mel: ['4-2-0-', '2-4-7-', '7-5-3-', '5---3-', '4-6-8-', '8---6-', '7-4-2-', '0-----'] },
    B: { prog: [5, 5, 3, 3, 4, 4, 0, 0], mel: ['9-7-5-', '7---9-', '5-7-9-', '7---5-', '8-6-4-', '6---8-', '9-7-4-', '7-----'] } },
  // 왕도 벨마르 — 낮은 합창과 조종
  ash: { bpm: 60, root: 50, scale: 'phrygian', spb: 8, lead: 'choir', pluck: 'bell', vol: 0.85,
    bass: '0-------', arp: '3.......', drum: 'k..k....', pad: 0.7, form: 'aAbB',
    A: { prog: [0, 0, 1, 0, 0, 6, 1, 0], mel: ['0-------', '2---1---', '1---3---', '2---0---', '4-------', '3---1---', '5---3-1-', '0-------'] },
    B: { prog: [0, 1, 0, 1, 6, 6, 0, 0], mel: ['4---7---', '8---5---', '7---4---', '5-3-1---', '3---6---', '8-6-3---', '2---0---', '0-------'] } },
  // 공성·적의 성 안 — 몰아치는 북
  battle: { bpm: 138, root: 62, scale: 'minor', spb: 8, lead: 'brass', pluck: 'lute', vol: 0.85,
    bass: '00704070', arp: '..c...c.', drum: 'khshkksh', pad: 0.3, form: 'aABA',
    A: { prog: [0, 0, 5, 6, 0, 0, 5, 4], mel: ['0-024-2-', '4-247---', '5-579-7-', '8-6-3-6-', '7-764-2-', '4-210---', '5-7-9-7-', '8---6-4-'] },
    B: { prog: [3, 3, 0, 0, 5, 6, 4, 4], mel: ['75357-5-', '75357-9-', '97479-7-', '4---..4-', '5-7-9-7-', '8-6-8---', '86468-6-', '4---444-'] } }
};
SONGS.boss = Object.assign({}, SONGS.battle, { bpm: 150, root: 65, form: 'ABAB' });   // 성주전: 같은 곡을 더 높고 빠르게

const Music = {
  on: true, cur: null, want: null, wantT: 0, swapAt: 0, step: 0, nextT: 0, bus: null, wet: null, noise: null, level: 0.22,   // 효과음보다 조금 낮게 깔린다
  init() {
    const ac = Snd.ctx; if (!ac || this.bus) return;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(ac.destination);
    this.bus = ac.createGain(); this.bus.gain.value = 0; this.bus.connect(comp);
    // 짧은 메아리 — 돌벽에 울리는 느낌
    const dl = ac.createDelay(1), fb = ac.createGain(), lp = ac.createBiquadFilter(); this.wet = ac.createGain();
    dl.delayTime.value = 0.31; fb.gain.value = 0.3; lp.type = 'lowpass'; lp.frequency.value = 2000; this.wet.gain.value = 0.26;
    this.wet.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(this.bus);
    const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = buf;
  },
  /* 지금 어떤 곡이 어울리는가 */
  pick() {
    if (!UI.started || !$('story').hidden) return 'chronicle';
    const p = G.player; if (!p) return 'chronicle';
    for (const u of G.active) if (u.boss && !u.dead && u.team !== 'player' && u.target && dist(u, p) < 260) return 'boss';
    const sg = G.war.siege;
    for (const c of G.castles) {
      if (c.owner !== 'player' && inCastle(c, p, 1)) return 'battle';
      if (sg && sg.castle === c.i && inCastle(c, p, 12)) return 'battle';
    }
    return zoneAt(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
  },
  /* 매 프레임 호출: 곡 고르기, 바꾸기, 조금 앞의 음을 미리 예약 */
  tick(dt) {
    const ac = Snd.ctx; if (!ac) return; if (!this.bus) this.init();
    const now = ac.currentTime, on = this.on && !Snd.muted && ac.state === 'running';
    if (!on) { if (this.cur) { this.bus.gain.setTargetAtTime(0, now, 0.08); this.cur = null; } return; }
    const w = this.pick();
    if (w !== this.want) { this.want = w; this.wantT = 0; } else this.wantT += dt;
    // 경계를 오갈 때 곡이 깜빡이지 않도록 잠시 머문 뒤에 바꾼다 (전투는 바로)
    const hold = !this.cur ? 0 : (w === 'battle' || w === 'boss' || w === 'chronicle') ? 0.25 : 1.6;
    if (w !== this.cur && this.wantT >= hold && !this.swapAt) { this.swapAt = now + (this.cur ? 0.9 : 0.02); this.bus.gain.setTargetAtTime(0, now, 0.22); }
    if (this.swapAt && now >= this.swapAt) {
      this.swapAt = 0; this.cur = this.want; this.step = 0; this.nextT = now + 0.08;
      this.bus.gain.cancelScheduledValues(now); this.bus.gain.setTargetAtTime(this.level * SONGS[this.cur].vol, now, 0.5);
    }
    if (!this.cur) return;
    const S = SONGS[this.cur], sd = 30 / S.bpm;
    if (this.nextT < now - 0.2) this.nextT = now + 0.06;         // 탭이 숨겨졌다 돌아온 경우
    while (this.nextT < now + 0.3) { this.play(S, this.step, this.nextT, sd); this.nextT += sd; this.step++; }
  },
  deg(S, d) { const sc = SCALES[S.scale], o = Math.floor(d / 7); return S.root + o * 12 + sc[d - o * 7]; },
  len(str, pos) { let n = 1; while (pos + n < str.length && str[pos + n] === '-') n++; return n; },
  play(S, step, t, sd) {
    const spb = S.spb, bar = Math.floor(step / spb), pos = step % spb, pass = Math.floor(bar / 8) % S.form.length, f = S.form[pass];
    const sec = S[f.toUpperCase()], inBar = bar % 8, ch = sec.prog[inBar], withMel = f === f.toUpperCase(), last = inBar === 7;
    if (pos === 0 && S.pad) for (const k of [0, 2, 4]) this.voice('pad', this.deg(S, ch + k) - 12, t, sd * spb, 0.028 * S.pad);
    let c = S.bass[pos];
    if (c >= '0' && c <= '9') { let b = this.deg(S, ch + (+c)) - 24; if (b < 36) b += 12; this.voice('bass', b, t, sd * this.len(S.bass, pos), 0.11); }   // 너무 낮으면 작은 스피커에서 안 들린다
    c = S.arp[pos];
    const low = S.pluck === 'bell' ? 0 : 12;                  // 반주는 선율보다 한 옥타브 아래
    if (c === 'c') { for (const k of [0, 2, 4]) this.voice(S.pluck, this.deg(S, ch + k) - low, t, sd * 1.6, 0.03); }
    else if (c >= '0' && c <= '9') this.voice(S.pluck, this.deg(S, ch + [0, 2, 4, 7][+c]) - low, t, sd * 2.4, 0.045);
    if (withMel) { const m = sec.mel[inBar]; c = m[pos]; if (c !== '-' && c !== '.') this.voice(S.lead, this.deg(S, c === 'a' ? -1 : +c), t, sd * this.len(m, pos), 0.07); }
    c = S.drum[pos]; if (c !== '.') this.drum(c, t, withMel ? 1 : 0.7);
    if (last && withMel && pos >= spb - 2 && S.bpm > 100 && S.drum[0] === 'k') this.drum('s', t, 0.8);   // 마디 끝 채움
  },
  env(g, t, a, peak, dur, rel) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + Math.max(a, dur)); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + rel); },
  decay(g, t, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d); },
  osc(type, f, t, end, dest, det) { const o = Snd.ctx.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det; o.connect(dest); o.start(t); o.stop(end); return o; },
  out(g, send) { g.connect(this.bus); if (send) { const s = Snd.ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(this.wet); } },
  voice(kind, midi, t, dur, v) {
    const ac = Snd.ctx, f = 440 * Math.pow(2, (midi - 69) / 12), g = ac.createGain();
    switch (kind) {
      case 'pad': { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650; lp.connect(g); this.env(g, t, 0.7, v, dur, 1.1); const e = t + dur + 1.3;
        this.osc('sawtooth', f, t, e, lp, -7); this.osc('sawtooth', f, t, e, lp, 7); this.out(g, 0.5); break; }
      case 'choir': { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 2; lp.connect(g); this.env(g, t, 0.35, v * 0.8, dur, 0.7); const e = t + dur + 0.9;
        this.osc('sawtooth', f, t, e, lp, -9); this.osc('sawtooth', f, t, e, lp, 9); this.osc('triangle', f * 2, t, e, lp); this.out(g, 0.8); break; }
      case 'bass': { this.decay(g, t, v, Math.min(1.6, dur * 1.1 + 0.15)); const e = t + Math.min(1.6, dur * 1.1 + 0.15) + 0.05; this.osc('triangle', f, t, e, g); this.osc('sine', f, t, e, g); this.out(g, 0); break; }
      case 'lute': { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.3); lp.connect(g);
        this.decay(g, t, v, Math.min(0.9, dur + 0.25)); const e = t + Math.min(0.9, dur + 0.25) + 0.05; this.osc('square', f, t, e, lp); this.osc('triangle', f * 2, t, e, lp, 4); this.out(g, 0.4); break; }
      case 'harp': { this.decay(g, t, v, Math.min(1.5, dur + 0.5)); const e = t + Math.min(1.5, dur + 0.5) + 0.05; this.osc('triangle', f, t, e, g); this.osc('sine', f * 2, t, e, g, 3); this.out(g, 0.7); break; }
      case 'bell': { this.decay(g, t, v, 2.2); const e = t + 2.3, g2 = ac.createGain(); g2.gain.value = 0.3; g2.connect(g); this.osc('sine', f, t, e, g); this.osc('sine', f * 2.76, t, e, g2); this.osc('sine', f * 5.4, t, t + 0.4, g2); this.out(g, 0.9); break; }
      case 'flute': { this.env(g, t, 0.07, v, dur * 0.9, 0.18); const e = t + dur + 0.4, o = this.osc('sine', f, t, e, g), g3 = ac.createGain(); g3.gain.value = 0.25; g3.connect(g); this.osc('triangle', f * 2, t, e, g3);
        const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.006, t + 0.35); l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(e); this.out(g, 0.8); break; }
      case 'reed': { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.connect(g); this.env(g, t, 0.025, v * 0.6, dur * 0.85, 0.1); const e = t + dur + 0.3;
        this.osc('square', f, t, e, lp); this.osc('triangle', f, t, e, lp, 6); this.out(g, 0.6); break; }
      case 'brass': { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1700, t + 0.08); lp.connect(g); this.env(g, t, 0.04, v * 0.65, dur * 0.85, 0.12); const e = t + dur + 0.3;
        this.osc('sawtooth', f, t, e, lp, -5); this.osc('sawtooth', f / 2, t, e, lp, 5); this.out(g, 0.5); break; }
    }
  },
  drum(c, t, k) {
    const ac = Snd.ctx, g = ac.createGain();
    const noise = (type, freq, d, v) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(); s.buffer = this.noise; fl.type = type; fl.frequency.value = freq; s.connect(fl); fl.connect(g); this.decay(g, t, v * k, d); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02); };
    const thump = (f0, f1, d, v) => { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); o.connect(g); this.decay(g, t, v * k, d); o.start(t); o.stop(t + d + 0.02); };
    if (c === 'k') thump(130, 42, 0.24, 0.3); else if (c === 't') thump(190, 95, 0.2, 0.13);
    else if (c === 's') noise('bandpass', 1700, 0.13, 0.11); else if (c === 'h') noise('highpass', 6500, 0.04, 0.045);
    this.out(g, c === 'h' ? 0 : 0.25);
  }
};
