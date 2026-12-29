'use strict';
/* MY DART 화면. 숫자는 서버가 data 폴더에서 읽어 준 값을 그대로 그린다. */

const $ = (id) => document.getElementById(id);
const DAY = 86400000;
const UP = '#d63a26', DOWN = '#1f5fbf', PRICE = '#a8651a';
const SERIES = ['#111111', '#6f6f6b', '#b0b0ab'];

const METRICS = [
  ['revenue', '매출'], ['cogs', '매출원가'], ['gross', '매출총이익'], ['sga', '판관비'],
  ['op', '영업이익'], ['pretax', '세전이익'], ['net', '순이익'], ['margin', '영업이익률'],
  ['inventory', '재고'], ['ocf', '영업현금'],
];
const LABEL = Object.fromEntries(METRICS);
Object.assign(LABEL, { opex: '영업비용', nonop: '영업외손익', tax: '법인세' });
const MEANING = {
  revenue: '물건과 서비스를 팔아 번 돈 전체예요.',
  cogs: '판 물건을 만들거나 사 오는 데 직접 든 돈이에요.',
  gross: '매출에서 매출원가를 뺀 돈이에요.',
  sga: '판매비와 관리비. 광고, 물류, 인건비, 연구개발처럼 팔고 관리하는 데 든 돈이에요.',
  opex: '매출원가와 판관비를 합친 돈이에요. 이 회사는 둘을 나눠 공시하지 않아요.',
  op: '본업으로 번 이익이에요. 매출에서 매출원가와 판관비를 뺀 값이에요.',
  nonop: '이자, 환율, 투자처럼 본업 밖에서 생긴 손익이에요. 세전이익에서 영업이익을 뺀 값이에요.',
  pretax: '법인세를 내기 전 이익이에요.',
  tax: '이익에 대해 내는 세금이에요.',
  net: '세금까지 내고 남은 최종 이익이에요. 연결 전체 기준이에요.',
};

const S = { companies: [], code: null, data: null, q: null, metrics: ['op'], price: true,
            version: -1, key: true, refresh: {}, calc: false, brief: null, briefTimer: null };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const comma = (n) => Math.round(n).toLocaleString('ko-KR');

async function api(path, post) {
  const r = await fetch(path, post ? { method: 'POST', headers: { 'X-MyDart': '1' }, keepalive: true } : {});
  if (!r.ok) throw new Error(path);
  return r.json();
}

/* ---------- 표기 ---------- */
function won(v, sign) {
  if (v == null) return '—';
  if (v === 0) return '0';
  const a = Math.abs(v);
  let s;
  if (a >= 1e13) s = (a / 1e12).toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '조';
  else if (a >= 1e12) s = (a / 1e12).toFixed(2) + '조';
  else if (a >= 1e9) s = comma(a / 1e8) + '억';
  else s = (a / 1e8).toFixed(1) + '억';
  return (v < 0 ? '-' : sign ? '+' : '') + s;
}
// 작년 대비: 세 배 넘게 늘면 % 대신 배수, 적자가 끼면 말로 적는다
function chg(cur, prev) {
  if (cur == null || prev == null || prev === 0) return { text: '—', dir: 0, kind: 'none' };
  if (cur === prev) return { text: '변동 없음', dir: 0, kind: 'pct', pct: 0 };
  if (prev < 0) {
    if (cur >= 0) return { text: '흑자전환', dir: 1, kind: 'word', verb: '흑자로 돌아섰' };
    return cur > prev ? { text: '적자 축소', dir: 1, kind: 'word', verb: '적자가 줄었' }
                      : { text: '적자 확대', dir: -1, kind: 'word', verb: '적자가 커졌' };
  }
  if (cur < 0) return { text: '적자전환', dir: -1, kind: 'word', verb: '적자로 돌아섰' };
  const ratio = cur / prev;
  if (ratio > 3) return { text: ratio.toFixed(1) + '배', dir: 1, kind: 'times', pct: (ratio - 1) * 100 };
  const pct = (ratio - 1) * 100;
  return { text: (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%', dir: pct > 0 ? 1 : pct < 0 ? -1 : 0, kind: 'pct', pct };
}
const cls = (dir) => (dir > 0 ? 'up' : dir < 0 ? 'down' : 'mute');
const arrow = (dir) => (dir > 0 ? '▲ ' : dir < 0 ? '▼ ' : '');
const qEnd = (q) => `${q.year}-${['03-31', '06-30', '09-30', '12-31'][q.quarter - 1]}`;
const md = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}`;
const reportName = (q) => (q.quarter === 4 ? '사업보고서' : q.quarter === 2 ? '반기보고서' : '분기보고서');

function val(q, m) {
  if (!q) return null;
  const v = q.values;
  if (m === 'margin') return v.op != null && v.revenue ? (v.op / v.revenue) * 100 : null;
  if (m === 'nonop') return v.pretax != null && v.op != null ? v.pretax - v.op : null;
  return v[m] ?? null;
}
const show = (m, v) => (v == null ? '—' : m === 'margin' ? v.toFixed(1) + '%' : won(v));
const cur = () => S.data.quarters.find((q) => q.id === S.q);
const find = (y, n) => S.data.quarters.find((q) => q.year === y && q.quarter === n);
const lastYear = () => { const c = cur(); return c && find(c.year - 1, c.quarter); };
const before = () => { const qs = S.data.quarters, i = qs.indexOf(cur()); return i > 0 ? qs[i - 1] : null; };

/* ---------- 왼쪽 띠, 맨 위 줄 ---------- */
function renderSide() {
  $('companies').innerHTML = S.companies.map((c) =>
    `<button data-code="${esc(c.code)}" class="${c.code === S.code ? 'on' : ''}"><b>${esc(c.name)}</b><small>${esc(c.code)}</small></button>`).join('');
}

function renderTop() {
  const d = S.data, c = d && cur();
  let title = '<b>분기 실적: 연결기준</b>';
  if (c && c.filed) title += ` · ${+c.filed.slice(5, 7)}월 ${+c.filed.slice(8, 10)}일 공시 · ${reportName(c)}`;
  if (S.refresh.running) title += ` · <span class="spin"></span>${esc(S.refresh.message || '확인 중')}`;
  else if (d && d.checked) title += ` · ${d.checked.slice(11, 16)} 확인`;
  let period = '';
  if (c) {
    const sel = d.selectable.map((id) => d.quarters.find((q) => q.id === id));
    const years = [...new Set(sel.map((q) => q.year))].sort((a, b) => b - a);
    period = `당기 <select id="year">${years.map((y) => `<option ${y === c.year ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <span class="mute">전기 <b>${c.year - 1}</b></span>` +
      [1, 2, 3, 4].map((n) => {
        const q = sel.find((x) => x.year === c.year && x.quarter === n);
        const ok = q && q.values.revenue != null;
        return `<button class="qbtn ${n === c.quarter ? 'on' : ''}" data-q="${ok ? q.id : ''}" ${ok ? '' : 'disabled'}>Q${n}</button>`;
      }).join('');
  }
  $('top').innerHTML = `<div class="title">${title}</div><div class="period">${period}</div>`;
}

function renderNotice() {
  let html = '';
  if (!S.key) {
    html = `<b>DART 인증키가 아직 없어요.</b><br>
      1. <a href="https://opendart.fss.or.kr" target="_blank" rel="noopener">opendart.fss.or.kr</a> → 인증키 신청/관리 → 인증키 신청 (무료, 바로 발급)<br>
      2. 이 앱 폴더에 <code>.env</code> 파일을 만들고 <code>DART_API_KEY=받은키</code> 한 줄을 넣기<br>
      3. 앱을 껐다가 다시 켜기`;
  } else if (S.refresh.error) {
    html = esc(S.refresh.error);
  } else if (S.data && S.data.error) {
    html = `${esc(S.data.name)}: ${esc(S.data.error)}`;
  } else if (S.data && !S.data.quarters.length) {
    html = S.refresh.running ? '<span class="spin"></span>DART에서 실적을 처음 받는 중이에요. 회사당 몇 초씩 걸려요.' : '아직 받은 실적이 없어요.';
  }
  $('notice').innerHTML = html;
}

/* ---------- 첫째 줄: 카드 ---------- */
function renderCards() {
  const d = S.data, c = cur(), p = lastYear();
  if (!c) { $('cards').innerHTML = ''; return; }
  const link = c.rcept_no ? `<a href="https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${encodeURIComponent(c.rcept_no)}" target="_blank" rel="noopener">DART 원문</a>` : '';
  let html = `<div class="card kpi company"><div class="line"><div><div class="big">${esc(d.name)}</div><div class="last">${esc(d.code)}</div></div>${link}</div></div>`;
  for (const m of ['revenue', 'op', 'net']) {
    const a = val(c, m), b = val(p, m), ch = chg(a, b);
    const extra = m === 'op' && val(c, 'margin') != null ? ` <span class="mute">영업이익률 ${val(c, 'margin').toFixed(1)}%</span>` : '';
    html += `<div class="card kpi"><div class="label">${LABEL[m]}${extra}</div>
      <div class="line"><div class="big">${won(a)}</div>
      <div class="chg">작년 같은 분기보다<b class="${cls(ch.dir)}">${arrow(ch.dir)}${ch.text}</b></div></div>
      <div class="last">작년 ${won(b)}</div></div>`;
  }
  $('cards').innerHTML = html;
}

/* ---------- 둘째 줄 왼쪽: 지표별 분기 트렌드 ---------- */
function niceTicks(lo, hi, n) {
  if (lo === hi) { hi = lo + 1; }
  const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const out = [];
  for (let t = Math.floor(lo / step) * step; t <= hi + step * 0.999; t += step) out.push(+t.toPrecision(12));
  return out;
}
function axisLabel(m, t, max) {
  if (t === 0) return '0';
  if (m === 'margin') return +t.toFixed(1) + '%';
  if (m === 'price') return max >= 1e4 ? +(t / 1e4).toFixed(1) + '만' : comma(t);
  return max >= 1e12 ? +(t / 1e12).toFixed(2) + '조' : comma(t / 1e8) + '억';
}

function renderTrend() {
  const d = S.data, c = cur();
  if (!c) { $('trend').innerHTML = ''; return; }
  const qs = d.quarters, p = lastYear();
  const W = Math.max(360, $('trend').clientWidth - 122), H = 300, L = 48, R = S.price ? 44 : 12, T = 18, B = 40;
  const tq = qs.map((q) => Date.parse(qEnd(q)));
  const prices = S.price ? d.prices.map(([day, v]) => [Date.parse(day), v]) : [];
  const t0 = tq[0] - 40 * DAY;
  const t1 = Math.max(tq[tq.length - 1] + 45 * DAY, prices.length ? prices[prices.length - 1][0] + 10 * DAY : 0);
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);

  // 지표마다 0을 포함한 자기 눈금을 쓴다(왼쪽 눈금 글자는 첫 지표 기준)
  const scales = S.metrics.map((m) => {
    const vs = qs.map((q) => val(q, m)).filter((v) => v != null);
    const ticks = niceTicks(Math.min(0, ...vs), Math.max(0, ...vs), 4);
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    return { m, ticks, max: Math.max(...vs.map(Math.abs), 0), y: (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B) };
  });
  const ci = qs.indexOf(c);
  const line = scales.map((s) => qs.map((q, i) => { const v = val(q, s.m); return v == null ? null : [x(tq[i]), s.y(v)]; }));
  let g = '';
  const s0 = scales[0];
  if (s0) {
    const upto = line[0].slice(0, ci + 1).filter(Boolean);   // 첫 지표는 고른 분기까지 옅게 칠한다
    if (upto.length > 1) g += `<polygon fill="#ececea" points="${upto[0][0]},${s0.y(0)} ${upto.map((q) => q.join(',')).join(' ')} ${upto[upto.length - 1][0]},${s0.y(0)}"/>`;
    for (const t of s0.ticks) {
      g += `<line x1="${L}" x2="${W - R}" y1="${s0.y(t)}" y2="${s0.y(t)}" stroke="${t === 0 ? '#bdbdb8' : '#ecebe8'}"/>`;
      g += `<text x="${L - 6}" y="${s0.y(t) + 3.5}" text-anchor="end" font-size="10" fill="#8a8a86">${axisLabel(s0.m, t, s0.max)}</text>`;
    }
  }
  qs.forEach((q, i) => {
    g += `<text x="${x(tq[i])}" y="${H - B + 15}" text-anchor="middle" font-size="10" fill="#8a8a86">Q${q.quarter}</text>`;
    if (q.quarter === 1) g += `<text x="${x(tq[i])}" y="${H - B + 29}" text-anchor="middle" font-size="10.5" font-weight="700">${q.year}</text>`;
  });

  // 실적 발표일(잠정실적, 없으면 보고서 공시일) 세로 점선
  const rel = d.releases[c.id] || c.filed;
  if (rel) {
    const rx = x(Date.parse(rel)), right = rx > W - R - 70;
    g += `<line x1="${rx}" x2="${rx}" y1="${T}" y2="${H - B}" stroke="#8a8a86" stroke-dasharray="3 3"/>`;
    g += `<text x="${rx + (right ? -5 : 5)}" y="${H - B - 6}" text-anchor="${right ? 'end' : 'start'}" font-size="10" fill="#8a8a86">실적 발표 ${md(rel)}</text>`;
  }

  // 주가(오른쪽 눈금)
  let lastPrice = null;
  if (prices.length) {
    const pt = niceTicks(0, Math.max(...prices.map((r) => r[1])), 4);
    const hi = pt[pt.length - 1], py = (v) => T + (1 - v / hi) * (H - T - B);
    for (const t of pt.slice(1)) g += `<text x="${W - R + 6}" y="${py(t) + 3.5}" font-size="10" fill="${PRICE}">${axisLabel('price', t, hi)}</text>`;
    g += `<polyline fill="none" stroke="${PRICE}" stroke-width="1.3" points="${prices.filter((r) => r[0] >= t0).map((r) => `${x(r[0]).toFixed(1)},${py(r[1]).toFixed(1)}`).join(' ')}"/>`;
    lastPrice = d.prices[d.prices.length - 1];
  }

  // 실적 선
  scales.slice().reverse().forEach((s) => {
    const k = scales.indexOf(s), color = SERIES[k], pts = line[k];
    let seg = [];
    const flush = () => { if (seg.length > 1) g += `<polyline fill="none" stroke="${color}" stroke-width="${k === 0 ? 1.8 : 1.4}" ${k === 2 ? 'stroke-dasharray="4 3"' : ''} points="${seg.map((q) => q.join(',')).join(' ')}"/>`; seg = []; };
    pts.forEach((q) => (q ? seg.push(q.map((n) => n.toFixed(1))) : flush()));
    flush();
    if (k !== 0) return;
    pts.forEach((q) => { if (q) g += `<circle cx="${q[0]}" cy="${q[1]}" r="2" fill="${color}"/>`; });
    // 숫자는 첫 지표의 이번 분기와 작년 같은 분기에만 적는다
    const mark = (q, open, label) => {
      const i = qs.indexOf(q), pt = i >= 0 ? pts[i] : null;
      if (!pt) return;
      const left = pt[0] < L + 80 ? false : open || pt[0] > W - R - 80;
      g += `<circle cx="${pt[0]}" cy="${pt[1]}" r="3.6" fill="${open ? '#fff' : color}" stroke="${color}" stroke-width="1.5"/>`;
      g += `<text x="${pt[0] + (left ? -7 : 7)}" y="${pt[1] - 7}" text-anchor="${left ? 'end' : 'start'}" font-size="11" font-weight="700" fill="${color}" paint-order="stroke" stroke="#fff" stroke-width="3">${label}</text>`;
    };
    if (p) mark(p, true, '작년 ' + show(s.m, val(p, s.m)));
    mark(c, false, show(s.m, val(c, s.m)));
  });

  const legend = S.metrics.map((m, k) => `<span class="legend"><i style="background:${SERIES[k]}"></i>${LABEL[m]} <b>${show(m, val(c, m))}</b></span>`).join('') +
    (lastPrice ? `<span class="legend" style="color:${PRICE}"><i style="background:${PRICE}"></i>주가 <b>${comma(lastPrice[1])}원</b> ${md(lastPrice[0])}</span>` : '');
  const list = METRICS.map(([m, label]) => {
    const k = S.metrics.indexOf(m);
    return `<button data-m="${m}" class="${k >= 0 ? 'on' : ''}"><i style="${k >= 0 ? `background:${SERIES[k]}` : ''}"></i>${label}</button>`;
  }).join('') + `<button data-m="price" class="${S.price ? 'on' : ''}"><i style="${S.price ? `background:${PRICE}` : ''}"></i>주가</button>`;
  const note = S.price && !d.prices.length ? `<div class="mute" style="font-size:11px">${esc(d.price_note || '주가를 아직 받지 못했어요')}</div>` : '';
  $('trend').innerHTML = `<div class="head"><h2>지표별 분기 트렌드</h2><div class="right">${legend}</div></div>
    <div class="trend-body"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="지표별 분기 트렌드">${g}</svg><div class="metrics">${list}</div></div>${note}`;
}

/* ---------- 둘째 줄 오른쪽: 실적 브리핑 ---------- */
function headline(c, p) {
  const span = (ch) => `<span class="${cls(ch.dir)}">${ch.kind === 'pct' ? Math.abs(ch.pct).toFixed(1) + '%' : ch.text}</span>`;
  const say = (ch) => {
    if (ch.kind === 'none') return null;
    if (ch.kind === 'word') return `<span class="${cls(ch.dir)}">${ch.verb}</span>`;
    if (ch.kind === 'times') return `${span(ch)}로 늘었`;
    if (Math.abs(ch.pct) < 0.05) return '거의 그대로였';
    return `${span(ch)} ${ch.pct > 0 ? '늘었' : '줄었'}`;
  };
  const r = chg(val(c, 'revenue'), val(p, 'revenue')), o = chg(val(c, 'op'), val(p, 'op')), n = chg(val(c, 'net'), val(p, 'net'));
  const rs = say(r), os = say(o), ns = say(n);
  if (!rs && !os) return '작년 같은 분기와 비교할 숫자가 없어요.';
  const bigger = r.kind === 'pct' && o.kind === 'pct' && r.dir === o.dir && r.dir !== 0 && Math.abs(o.pct) > Math.abs(r.pct);
  let s = '작년 같은 분기보다 ';
  if (rs) s += `매출은 ${rs}${os ? '고, ' : '어요.'}`;
  if (os) s += `영업이익은 ${bigger ? '그보다 더 크게 ' : ''}${os}어요.`;
  if (ns) s += ` 순이익${n.dir === o.dir && os ? '도' : '은'} ${ns}어요.`;
  return s;
}
function shortChg(a, b) {
  const ch = chg(a, b);
  if (ch.kind === 'none') return '—';
  if (ch.kind === 'pct' && Math.abs(ch.pct) < 1) return '<b>거의 그대로</b>';
  return `<b class="${cls(ch.dir)}">${arrow(ch.dir)}${ch.text}</b>`;
}
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');
const source = (it) => `<a class="src" href="${safeUrl(it.url)}" target="_blank" rel="noopener noreferrer">${esc(it.outlet || '원문')} ${md(it.date)}</a>${it.verified ? '' : '<span class="tag" title="앱이 이 링크를 직접 열어 보지 못했어요. 눌러서 확인해 주세요.">확인 못 함</span>'}`;

function renderBrief() {
  const c = cur(), p = lastYear(), b = before(), br = S.brief;
  if (!c) { $('brief').innerHTML = ''; return; }
  let why, next = '';
  if (!br || br.status === 'none') {
    why = `<button id="briefGo">뉴스에서 이유 찾기</button> <span class="mute">1~3분 걸려요</span>`;
  } else if (br.status === 'running') {
    why = `<span class="spin"></span>뉴스에서 이유를 찾는 중이에요. 1~3분 걸려요.`;
  } else if (br.status === 'error') {
    why = `${esc(br.error)} <button id="briefGo">다시 찾기</button>`;
  } else if (br.not_found) {
    why = `실적 발표 뒤에 나온 글 중 확인된 이유를 못 찾았어요. <button id="briefRedo">다시 찾기</button>`;
  } else {
    why = '<ul>' + br.reasons.map((r) => `<li><span class="${r.direction === 'down' ? 'down' : 'up'}">${r.direction === 'down' ? '▼' : '▲'}</span> ${esc(r.text)} ${source(r)}</li>`).join('') + '</ul>';
    if (br.next) next = `<dt>다음에</dt><dd>${esc(br.next.text)} ${source(br.next)}</dd>`;
  }
  const qoq = b ? `<dt>직전 분기</dt><dd>${b.quarter}분기보다 매출 ${shortChg(val(c, 'revenue'), val(b, 'revenue'))} · 영업이익 ${shortChg(val(c, 'op'), val(b, 'op'))}</dd>` : '';
  $('brief').className = 'card brief';
  $('brief').innerHTML = `<div class="head"><h2>실적 브리핑</h2><span class="sub">숫자는 DART, 이유는 뉴스</span></div>
    <div class="headline">${headline(c, p)}</div>
    <dl><dt>이유</dt><dd>${why}</dd>${qoq}${next}</dl>`;
}

async function loadBrief(auto) {
  clearTimeout(S.briefTimer);
  const code = S.code, q = S.q;
  if (!code || !q) return;
  const path = `/api/briefing?code=${encodeURIComponent(code)}&q=${encodeURIComponent(q)}`;
  try {
    let br = await api(path);
    const latest = S.data.selectable[S.data.selectable.length - 1];
    if (auto && br.status === 'none' && q === latest) br = await api(path, true);  // 최근 분기는 알아서 찾는다
    if (code !== S.code || q !== S.q) return;
    S.brief = br;
    renderBrief();
    if (br.status === 'running') S.briefTimer = setTimeout(() => loadBrief(false), 4000);
  } catch (e) { /* 앱이 꺼졌을 때는 조용히 둔다 */ }
}
async function startBrief(force) {
  S.brief = await api(`/api/briefing?code=${encodeURIComponent(S.code)}&q=${encodeURIComponent(S.q)}${force ? '&force=1' : ''}`, true);
  renderBrief();
  S.briefTimer = setTimeout(() => loadBrief(false), 4000);
}

/* ---------- 셋째 줄 왼쪽: 손익계산서 ---------- */
function renderTable() {
  const c = cur(), p = lastYear();
  if (!c) { $('table').innerHTML = ''; return; }
  const split = c.values.cogs != null && c.values.sga != null;
  const rows = split ? ['revenue', 'cogs', 'gross', 'sga', 'op', 'nonop', 'pretax', 'tax', 'net']
                     : ['revenue', 'opex', 'op', 'nonop', 'pretax', 'tax', 'net'];
  const share = (q, m) => { const v = val(q, m), r = val(q, 'revenue'); return v == null || !r ? '—' : ((v / r) * 100).toFixed(1) + '%'; };
  const body = rows.map((m) => {
    const a = val(c, m), b = val(p, m), ch = chg(a, b);
    const k = m === 'op' ? 'key' : ['revenue', 'gross', 'pretax', 'net'].includes(m) ? 'sum' : '';
    return `<tr class="${k}"><td data-tip="${esc(MEANING[m])}">${LABEL[m]}</td><td>${won(a)}</td><td class="w">${share(c, m)}</td>
      <td>${won(b)}</td><td class="w">${share(p, m)}</td><td>${a == null || b == null ? '—' : won(a - b)}</td>
      <td class="${cls(ch.dir)}">${ch.text}</td></tr>`;
  }).join('');
  const notes = [...c.notes.map((n) => `${c.id} ${n}`), ...(p ? p.notes.map((n) => `${p.id} ${n}`) : [])];
  $('table').innerHTML = `<div class="head"><h2>손익계산서</h2><span class="sub">석 달치 · 4분기는 1년치에서 9월까지 누적을 뺀 값 · 항목에 마우스를 올리면 뜻이 보여요</span></div>
    <table class="is"><thead><tr><th>항목</th><th>당기<small>${c.year} Q${c.quarter}</small></th><th>비중</th>
    <th>전기<small>${c.year - 1} Q${c.quarter}</small></th><th>비중</th><th>증감</th><th>증감률</th></tr></thead><tbody>${body}</tbody></table>
    ${notes.length ? `<ul class="notes">${notes.map((n) => `<li>· ${esc(n)}</li>`).join('')}</ul>` : ''}`;
}

/* ---------- 셋째 줄 오른쪽: 더 팔았나, 비용을 아꼈나 ---------- */
const STEP_WORD = {
  volume: ['매출이 늘어', '매출이 줄어'],
  cogs: ['매출에서 원가가 차지하는 비중이 줄어', '매출에서 원가가 차지하는 비중이 커져'],
  sga: ['판관비 비중이 줄어', '판관비 비중이 커져'],
  opex: ['매출에서 비용이 차지하는 비중이 줄어', '매출에서 비용이 차지하는 비중이 커져'],
};
function renderWaterfall() {
  const c = cur();
  if (!c) { $('wf').innerHTML = ''; return; }
  const w = c.waterfall, head = `<h2>더 팔았나, 비용을 아꼈나</h2><span class="sub">영업이익이 달라진 이유 · ${c.year - 1} Q${c.quarter} → ${c.year} Q${c.quarter}</span>`;
  $('wf').className = 'card wf';
  if (!w || !w.ok) { $('wf').innerHTML = `<div class="head">${head}</div><p class="mute">${esc((w && w.why) || '계산할 숫자가 없어요')}</p>`; return; }

  const pct = (r) => (r * 100).toFixed(1) + '%';
  const amt = (v) => `<b class="${v >= 0 ? 'up' : 'down'}">${won(Math.abs(v))}</b>`;
  const parts = w.steps.map((s, i) => {
    const last = i === w.steps.length - 1;
    return `${STEP_WORD[s.key][s.value >= 0 ? 0 : 1]} ${amt(s.value)}${s.value >= 0 ? (last ? '이 더해졌어요' : '이 더해졌고') : (last ? '이 줄었어요' : '이 줄었고')}`;
  });
  const sentence = `${parts.join(', ')}. 그래서 영업이익은 ${amt(w.delta)} ${w.delta >= 0 ? '늘었어요' : '줄었어요'}.`;

  // 막대: 작년 영업이익 → 이유별 증감 → 올해 영업이익
  const W = Math.max(320, $('wf').clientWidth - 30), H = 262, L = 14, R = 14, T = 48, B = 40;
  const bars = [{ label: `${c.year - 1} Q${c.quarter}`, from: 0, to: w.start, total: true }];
  let level = w.start;
  for (const s of w.steps) { bars.push({ label: s.label, from: level, to: level + s.value, value: s.value }); level += s.value; }
  bars.push({ label: `${c.year} Q${c.quarter}`, from: 0, to: w.end, total: true });
  const all = bars.flatMap((b) => [b.from, b.to]);
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all), span = hi - lo || 1;
  const y = (v) => T + (1 - (v - lo) / span) * (H - T - B);
  const slot = (W - L - R) / bars.length, bw = Math.min(46, slot * 0.42);
  const cx = (i) => L + slot * (i + 0.5);
  let g = `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#111"/>`;
  bars.forEach((b, i) => {
    const top = Math.min(y(b.from), y(b.to)), h = Math.max(Math.abs(y(b.from) - y(b.to)), 1.5);
    const color = b.total ? '#111' : b.value >= 0 ? UP : DOWN;
    g += `<rect x="${cx(i) - bw / 2}" y="${top}" width="${bw}" height="${h}" fill="${color}"/>`;
    const text = b.total ? won(b.to) : won(b.value, true);
    const ly = b.total && b.to < 0 ? top + h + 13 : top - 6;
    g += `<text x="${cx(i)}" y="${ly}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${b.total ? '#111' : color}">${text}</text>`;
    g += `<text x="${cx(i)}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#8a8a86">${esc(b.label)}</text>`;
    if (i < bars.length - 1) g += `<line x1="${cx(i) + bw / 2}" x2="${cx(i + 1) - bw / 2}" y1="${y(b.to)}" y2="${y(b.to)}" stroke="#bdbdb8"/>`;
  });
  const n = bars.length - 1;
  g += `<path d="M${cx(0)},${T - 18} v-6 H${cx(n)} v6" fill="none" stroke="#8a8a86"/>`;
  g += `<text x="${(cx(0) + cx(n)) / 2}" y="${T - 30}" text-anchor="middle" font-size="11" fill="#555">${w.delta >= 0 ? '늘어난' : '줄어든'} 영업이익 <tspan font-weight="700" fill="${w.delta >= 0 ? UP : DOWN}">${won(w.delta, true)}</tspan></text>`;

  let calc = '';
  if (S.calc) {
    const line = (s) => {
      if (s.key === 'volume') return `<b>판매 규모</b>${amt2(s.value)}<div>매출이 달라진 만큼 × 작년 영업이익률<br>(${won(w.rev1)} − ${won(w.rev0)}) × ${pct(w.margin0)}</div>`;
      const name = s.key === 'cogs' ? '원가' : s.key === 'sga' ? '판관비' : '영업비용', ga = s.key === 'opex' ? '이' : '가';
      return `<b>${s.label}</b>${amt2(s.value)}<div>매출에서 ${name}${ga} 차지하는 비율이 달라진 만큼 × 올해 매출<br>(${pct(s.rate0)} − ${pct(s.rate1)}) × ${won(w.rev1)} · ${name} ${won(s.amount0)} → ${won(s.amount1)}</div>`;
    };
    const amt2 = (v) => `<span class="${v >= 0 ? 'up' : 'down'}" style="font-weight:700">${won(v, true)}</span>`;
    calc = `<div class="calc">${w.steps.map(line).join('')}<b>모두 더하면</b>${amt2(w.delta)}<div>${won(w.end)} − ${won(w.start)} · 비율이 내려가면 이익이 늘어난 거예요. 화면의 비율은 반올림한 값이에요.</div>
      ${w.split ? '' : '<div>이 분기는 매출원가와 판관비를 나누지 않고 영업비용 하나로 합쳤어요.</div>'}</div>`;
  }
  $('wf').innerHTML = `<div class="head">${head}<div class="right"><button class="ghost" id="calcBtn">계산 과정 ${S.calc ? '접기' : ''}</button></div></div>
    <div><span class="mute">영업이익률</span><span class="margin">${pct(w.margin0)} → ${pct(w.margin1)}</span>
    <span style="float:right;font-size:11.5px"><i class="sq" style="background:${UP}"></i>이익을 늘림 &nbsp;<i class="sq" style="background:${DOWN}"></i>이익을 줄임</span></div>
    <p>${sentence}</p><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="영업이익이 달라진 이유">${g}</svg>${calc}`;
}

/* ---------- 흐름 ---------- */
function renderAll() {
  renderSide(); renderTop(); renderNotice(); renderCards(); renderTrend(); renderBrief(); renderTable(); renderWaterfall();
}

function pickQuarter(id) {
  S.q = id; S.brief = null;
  renderAll();
  loadBrief(true);
}

async function loadCompany(code, keepQuarter) {
  S.code = code;
  const d = await api(`/api/company?code=${encodeURIComponent(code)}`);
  if (code !== S.code) return;
  S.data = d;
  const ok = d.selectable.filter((id) => d.quarters.find((q) => q.id === id).values.revenue != null);
  const q = keepQuarter && ok.includes(S.q) ? S.q : ok[ok.length - 1] || d.selectable[d.selectable.length - 1] || null;
  pickQuarter(q);
}

async function poll() {
  try {
    const first = S.version < 0;
    const st = await api(first ? '/api/state' : '/api/state?peek=1');
    S.key = st.key; S.refresh = st.refresh; S.companies = st.companies;
    if (first) {
      S.version = st.refresh.version;
      if (st.companies.length) await loadCompany(st.companies[0].code);
      else renderAll();
    } else if (st.refresh.version !== S.version) {   // 새 보고서 확인이 끝났으면 화면을 다시 그린다
      S.version = st.refresh.version;
      if (S.code) await loadCompany(S.code, true);
    } else {
      renderSide(); renderTop(); renderNotice();
    }
  } catch (e) { /* 앱이 꺼졌으면 그대로 둔다 */ }
  setTimeout(poll, S.refresh.running ? 1500 : 60000);
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.code) loadCompany(t.dataset.code);
  else if (t.dataset.q) pickQuarter(t.dataset.q);
  else if (t.dataset.m === 'price') { S.price = !S.price; renderTrend(); }
  else if (t.dataset.m) {
    const m = t.dataset.m, i = S.metrics.indexOf(m);
    if (i >= 0) { if (S.metrics.length > 1) S.metrics.splice(i, 1); }
    else { if (S.metrics.length >= 3) S.metrics.shift(); S.metrics.push(m); }  // 세 개까지
    renderTrend();
  } else if (t.id === 'calcBtn') { S.calc = !S.calc; renderWaterfall(); }
  else if (t.id === 'briefGo') startBrief(false);
  else if (t.id === 'briefRedo') startBrief(true);
});
document.addEventListener('change', (e) => {
  if (e.target.id !== 'year') return;
  const y = +e.target.value, c = cur(), d = S.data;
  const sel = d.selectable.map((id) => d.quarters.find((q) => q.id === id)).filter((q) => q.year === y && q.values.revenue != null);
  const same = sel.find((q) => q.quarter === c.quarter) || sel[sel.length - 1];
  if (same) pickQuarter(same.id);
});
document.addEventListener('mousemove', (e) => {
  const t = e.target.closest ? e.target.closest('[data-tip]') : null, tip = $('tip');
  if (!t) { tip.style.display = 'none'; return; }
  tip.textContent = t.dataset.tip;
  tip.style.display = 'block';
  tip.style.left = Math.min(e.clientX + 12, innerWidth - 280) + 'px';
  tip.style.top = e.clientY + 14 + 'px';
});

// 브라우저가 열려 있다는 신호. 창을 닫으면 앱도 잠시 뒤 꺼진다.
let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (S.data) { renderTrend(); renderWaterfall(); } }, 150); });

const beat = () => api('/api/heartbeat', true).catch(() => {});
beat();
setInterval(beat, 10000);
addEventListener('pagehide', () => { api('/api/bye', true).catch(() => {}); });
poll();
