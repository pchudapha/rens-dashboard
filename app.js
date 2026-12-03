/* Rens Cafe & Bistro P&L dashboard: loads the P&L tab live from Google Sheets and draws it with d3. */
const C = window.CONFIG;
const T = () => window.I18N.t;
const item = (n) => window.I18N.item(n);
const money = (v) => (v < 0 ? '−$' : '$') + d3.format(',.0f')(Math.abs(v));
const moneyK = (v) => (v < 0 ? '−$' : '$') + d3.format(',.1f')(Math.abs(v) / 1000) + 'K';
const pct = (v) => d3.format('.1f')(v) + '%';
const signPct = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + d3.format('.1f')(Math.abs(v)) + '%';
const axisMoney = (v) => (v < 0 ? '−$' : '$') + d3.format('~s')(Math.abs(v));

let MONTHS = [], LINES = [], S = [], YEARS = [];
const PAGES = ['overview', 'pnl', 'budget', 'labour', 'menu'];
const pageFromHash = () => { const h = (location.hash || '').slice(1); return PAGES.includes(h) ? h : 'overview'; };
const state = { year: null, month: null, source: null, page: pageFromHash() };

/* ---------- loading ---------- */
const SECTIONS = { 'INCOME': 'Income', 'COST OF GOODS SOLD': 'COGS', 'Operating Expenses': 'Operating', 'Payroll Expenses': 'Payroll' };
const SKIP = new Set(['Cost of Goods Sold', 'EXPENSES', 'GROSS PROFIT', 'PROFIT', 'Total Expenses']);
const toNum = (s) => {
  const t = String(s || '').trim();
  if (!t) return 0;
  const n = parseFloat(t.replace(/[$,\s]/g, '').replace(/^-/, ''));
  return isNaN(n) ? 0 : (t.startsWith('-') ? -n : n);
};
function addMonths(start, k) {
  const y = +start.slice(0, 4), m = +start.slice(5, 7) - 1 + k;
  return `${y + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
}
function parseSheet(text) {
  const rows = d3.csvParseRows(text);
  let sec = null;
  const lines = [];
  let incomeTotal = null;
  rows.forEach((r) => {
    const name = (r[0] || '').trim();
    if (!name) return;
    if (SECTIONS[name]) { sec = SECTIONS[name]; return; }
    const vals = [];
    for (let i = 1; i < r.length; i += 2) vals.push(toNum(r[i]));
    if (name === 'Total Income') incomeTotal = vals;
    if (SKIP.has(name) || name.startsWith('Total') || !sec) return;
    lines.push({ s: sec, n: name, v: vals });
  });
  if (!lines.length || !incomeTotal) throw new Error('P&L layout not recognised');
  let n = incomeTotal.length;
  // last column pair is the grand total when it equals the sum of the others
  const rest = d3.sum(incomeTotal.slice(0, n - 1));
  if (n > 1 && Math.abs(incomeTotal[n - 1] - rest) < 1) n -= 1;
  // drop trailing months that have no income yet
  while (n > 0 && !incomeTotal[n - 1]) n -= 1;
  if (!n) throw new Error('No months with income');
  return lines.map((l) => ({ ...l, v: l.v.slice(0, n).concat(Array(Math.max(0, n - l.v.length)).fill(0)) }));
}
async function load() {
  const url = `https://docs.google.com/spreadsheets/d/${C.sheetId}/gviz/tq?tqx=out:csv&gid=${C.gid}&headers=0&_=${Date.now()}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    if (/^\s*</.test(text)) throw new Error('sheet is not shared publicly');
    setData(parseSheet(text), C.firstMonth);
    state.source = { live: true, at: new Date() };
  } catch (e) {
    const snap = window.SNAPSHOT;
    setData(snap.lines, snap.firstMonth);
    state.source = { live: false, error: e.message || String(e), savedOn: snap.savedOn };
  }
}
function setData(lines, first) {
  LINES = lines;
  MONTHS = d3.range(lines[0].v.length).map((k) => addMonths(first, k));
  S = MONTHS.map((m, i) => {
    const sum = (s) => d3.sum(LINES.filter((l) => l.s === s), (l) => l.v[i]);
    const drinkL = LINES.find((l) => l.n === 'Drink Sales');
    const income = sum('Income'), cogs = sum('COGS'), opex = sum('Operating'), payroll = sum('Payroll');
    const drink = drinkL ? drinkL.v[i] : 0, food = income - drink;
    const gross = income - cogs, profit = gross - opex - payroll;
    const p = (v) => (income ? v / income * 100 : 0);
    return { m, i, year: m.slice(0, 4), mon: +m.slice(5, 7), food, drink, income, cogs, opex, payroll, gross, profit,
      cogsP: p(cogs), payP: p(payroll), opexP: p(opex), profitP: p(profit), grossP: p(gross), primeP: p(cogs + payroll) };
  });
  YEARS = [...new Set(S.map((r) => r.year))];
  state.year = YEARS[YEARS.length - 1];
}

const total = (rows) => {
  const t = { income: 0, food: 0, drink: 0, cogs: 0, opex: 0, payroll: 0, gross: 0, profit: 0 };
  rows.forEach((r) => Object.keys(t).forEach((k) => { t[k] += r[k]; }));
  const p = (v) => (t.income ? v / t.income * 100 : 0);
  return Object.assign(t, { grossP: p(t.gross), profitP: p(t.profit), primeP: p(t.cogs + t.payroll), drinkP: p(t.drink) });
};
const yearRows = (y = state.year) => S.filter((r) => r.year === y);
// same calendar months of the previous year, only if every one of them exists
const priorRows = (y = state.year) => {
  const cur = yearRows(y), prev = S.filter((r) => +r.year === +y - 1);
  const match = cur.map((r) => prev.find((p) => p.mon === r.mon)).filter(Boolean);
  return match.length === cur.length && match.length ? match : null;
};

/* ---------- chart helpers ---------- */
function frame(id, h) {
  const el = document.getElementById(id);
  el.replaceChildren();
  const w = Math.max(280, el.clientWidth);
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('height', h).attr('role', 'img');
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; el.appendChild(tip);
  const show = (ev, title, rows) => {
    const head = document.createElement('div'); head.className = 'tip-h'; head.textContent = title;
    tip.replaceChildren(head, ...rows.map(([color, label, value]) => {
      const r = document.createElement('div'); r.className = 'tip-row';
      if (color) { const s = document.createElement('span'); s.className = 'sw'; s.style.background = color; r.appendChild(s); }
      const l = document.createElement('span'); l.textContent = label; r.appendChild(l);
      const b = document.createElement('b'); b.textContent = value; r.appendChild(b);
      return r;
    }));
    tip.hidden = false;
    const box = el.getBoundingClientRect();
    let x = ev.clientX - box.left + 14, y = ev.clientY - box.top + 14;
    if (x + tip.offsetWidth > box.width) x = Math.max(0, ev.clientX - box.left - tip.offsetWidth - 14);
    if (y + tip.offsetHeight > box.height) y = Math.max(0, ev.clientY - box.top - tip.offsetHeight - 10);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  };
  return { el, svg, w, show, hide: () => { tip.hidden = true; } };
}
function yAxis(svg, y, x0, x1, fmt, ticks = 5) {
  svg.append('g').attr('transform', `translate(${x0},0)`)
    .call(d3.axisLeft(y).ticks(ticks).tickSize(-(x1 - x0)).tickPadding(8).tickFormat(fmt))
    .call((g) => g.select('.domain').remove());
}
function xAxis(svg, x, yPos, fmt, step = 1) {
  svg.append('g').attr('transform', `translate(0,${yPos})`)
    .call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((d, i) => (i % step === 0 ? fmt(d) : '')))
    .call((g) => g.select('.domain').remove());
}
const every = (w, n) => Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 42))));
const dim = (r) => (r.year === state.year ? 1 : 0.32);
function barPath(x, yTop, w, yBase, rad = 4) {
  const h = yBase - yTop; if (h <= 0) return '';
  const r = Math.min(rad, w / 2, h);
  return `M${x},${yBase}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${yBase}Z`;
}
function barPathDown(x, yTop, w, yBottom, rad = 4) {
  const h = yBottom - yTop; if (h <= 0) return '';
  const r = Math.min(rad, w / 2, h);
  return `M${x},${yTop}V${yBottom - r}Q${x},${yBottom} ${x + r},${yBottom}H${x + w - r}Q${x + w},${yBottom} ${x + w},${yBottom - r}V${yTop}Z`;
}
const hitBand = (svg, x, data, top, h, onMove, onLeave) => svg.append('g').selectAll('rect').data(data).join('rect')
  .attr('x', (r) => x(r.m) - x.step() * x.paddingInner() / 2).attr('width', x.step()).attr('y', top).attr('height', h)
  .style('fill', 'transparent').on('pointerenter pointermove', onMove).on('pointerleave', onLeave);

/* ---------- static text, header, KPIs ---------- */
function applyStatic() {
  const t = T();
  document.documentElement.lang = t.htmlLang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const v = t[el.dataset.i18n];
    el.textContent = typeof v === 'function' ? v(el.dataset.i18n.startsWith('labour') ? C.labourTarget : C.primeTarget) : v;
  });
  document.querySelectorAll('#lang-switch button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === window.I18N.lang)));
}
function drawStatus() {
  const t = T(), dot = document.getElementById('status-dot'), txt = document.getElementById('status-text'), banner = document.getElementById('banner');
  if (!state.source) return;
  dot.classList.toggle('off', !state.source.live);
  if (state.source.live) {
    const at = state.source.at.toLocaleString(t.htmlLang, { dateStyle: 'medium', timeStyle: 'short' });
    txt.textContent = t.statusLive(at);
    banner.hidden = true;
  } else {
    txt.textContent = t.statusSnap;
    const d = new Date(state.source.savedOn + 'T12:00:00').toLocaleDateString(t.htmlLang, { dateStyle: 'medium' });
    const b = document.createElement('b'); b.textContent = '!';
    banner.replaceChildren(b, document.createTextNode(t.bannerSnap(d, state.source.error)));
    banner.hidden = false;
  }
}
function drawYearSwitch() {
  const t = T(), wrap = document.getElementById('year-switch');
  wrap.replaceChildren(...YEARS.map((y) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.year = y; b.setAttribute('aria-pressed', String(y === state.year));
    b.textContent = t.yearBtn(y, yearRows(y).map((r) => r.m));
    b.addEventListener('click', () => { state.year = y; state.month = null; render(); });
    return b;
  }));
}
function drawHeader() {
  const t = T(), rows = yearRows(), tt = total(rows), prev = priorRows();
  const period = t.period(rows.map((r) => r.m));
  const take = document.getElementById('takeaway');
  let parts;
  if (prev) {
    const p = total(prev);
    parts = t.takeCompare({ period, income: money(tt.income), up: tt.income >= p.income, growth: pct(Math.abs((tt.income / p.income - 1) * 100)),
      profit: money(tt.profit), margin: pct(tt.profitP), prevProfit: money(p.profit), drink: tt.drink ? pct(tt.drinkP) : null });
  } else {
    const best = rows.reduce((a, b) => (b.profit > a.profit ? b : a));
    parts = t.takeSolo({ period, income: money(tt.income), profit: money(tt.profit), margin: pct(tt.profitP),
      loss: rows.filter((r) => r.profit < 0).length, months: rows.length, best: t.mLabel(best.m), bestProfit: money(best.profit) });
  }
  take.replaceChildren(...parts.map((p) => {
    if (Array.isArray(p)) { const b = document.createElement('b'); b.textContent = p[0]; return b; }
    return document.createTextNode(p);
  }));

  const k = t.kpi, cmp = prev ? k.vs(t.period(prev.map((r) => r.m))) : '';
  const pp = prev && total(prev);
  const pts = (a, b, higherGood) => ({ txt: (a >= b ? '+' : '−') + d3.format('.1f')(Math.abs(a - b)) + ' ' + k.pts, good: higherGood ? a >= b : a <= b });
  const tiles = [
    { label: k.revenue(t.periodShort(rows.map((r) => r.m))), value: money(tt.income), d: pp && { txt: signPct((tt.income / pp.income - 1) * 100), good: tt.income >= pp.income } },
    { label: k.gross, value: pct(tt.grossP), d: pp && pts(tt.grossP, pp.grossP, true) },
    { label: k.profit, value: money(tt.profit), bad: tt.profit < 0, d: pp && { txt: (tt.profit >= pp.profit ? '+' : '−') + money(Math.abs(tt.profit - pp.profit)), good: tt.profit >= pp.profit } },
    { label: k.prime(C.primeTarget), value: pct(tt.primeP), d: pp && pts(tt.primeP, pp.primeP, false) },
    { label: k.drink, value: tt.drink ? pct(tt.drinkP) : '—', note: tt.drink ? k.drinkNote(money(tt.drink)) : k.drinkNone }
  ];
  document.getElementById('kpis-overview').replaceChildren(...tiles.map((x) => {
    const c = document.createElement('div'); c.className = 'card';
    const l = document.createElement('p'); l.className = 'kpi-label'; l.textContent = x.label;
    const v = document.createElement('p'); v.className = 'kpi-value'; v.textContent = x.value; if (x.bad) v.style.color = 'var(--bad)';
    const d = document.createElement('p'); d.className = 'kpi-delta';
    if (x.d) {
      const s = document.createElement('span'); s.className = x.d.good ? 'up' : 'down'; s.textContent = (/^[−-]/.test(x.d.txt) ? '▼ ' : '▲ ') + x.d.txt;
      d.append(s, document.createTextNode(' ' + cmp));
    } else d.textContent = x.note || k.noPrior;
    c.append(l, v, d); return c;
  }));
}

/* ---------- charts ---------- */
function drawRevenue() {
  const t = T(), H = 280, M = { t: 16, r: 8, b: 28, l: 48 };
  const firstDrink = S.find((r) => r.drink > 0);
  document.getElementById('rev-sub').textContent = firstDrink && S[0].drink === 0 ? t.revSubSplit(t.mLabel(firstDrink.m)) : t.revSubAll;
  const { svg, w, show, hide } = frame('c-revenue', H);
  svg.attr('aria-label', t.revTitle);
  const x = d3.scaleBand().domain(MONTHS).range([M.l, w - M.r]).padding(0.28);
  const y = d3.scaleLinear().domain([0, d3.max(S, (r) => r.income) * 1.08]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mTick, every(w, MONTHS.length));
  S.forEach((r) => {
    const gx = x(r.m), bw = x.bandwidth(), yFood = y(r.food);
    svg.append('path').attr('d', r.drink > 0 ? `M${gx},${y(0)}V${yFood}H${gx + bw}V${y(0)}Z` : barPath(gx, yFood, bw, y(0))).style('fill', 'var(--s1)').style('opacity', dim(r));
    if (r.drink > 0) svg.append('path').attr('d', barPath(gx, y(r.income), bw, yFood - 2)).style('fill', 'var(--s2)').style('opacity', dim(r));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  const max = S.reduce((a, b) => (b.income > a.income ? b : a));
  svg.append('text').attr('class', 'val').attr('text-anchor', 'middle').attr('x', x(max.m) + x.bandwidth() / 2).attr('y', y(max.income) - 6).text(moneyK(max.income));
  hitBand(svg, x, S, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [
    ['var(--s1)', t.food, money(r.food)], ...(r.drink ? [['var(--s2)', t.drink, `${money(r.drink)} (${pct(r.drink / r.income * 100)})`]] : []), [null, t.total, money(r.income)]]), hide);
}

function drawYoY() {
  const t = T(), H = 280, M = { t: 26, r: 8, b: 28, l: 48 };
  // compare the selected year with the one before; if it has none, the latest year that does
  let yb = state.year;
  if (!priorRows(yb)) yb = [...YEARS].reverse().find((y) => priorRows(y));
  const card = document.getElementById('yoy');
  if (!yb) { card.hidden = true; return; }
  card.hidden = false;
  const ya = String(+yb - 1);
  document.getElementById('yoy-title').textContent = t.yoyTitle(ya, yb);
  const lg = document.getElementById('yoy-legend');
  lg.replaceChildren(...[[ya, 'var(--prev)'], [yb, 'var(--s1)']].map(([label, c]) => {
    const li = document.createElement('li'); const s = document.createElement('span'); s.className = 'sw'; s.style.background = c;
    li.append(s, document.createTextNode(label)); return li;
  }));
  const cur = yearRows(yb), prev = priorRows(yb);
  const pairs = cur.map((r, k) => ({ m: r.m, a: prev[k], b: r }));
  const { svg, w, show, hide } = frame('c-yoy', H);
  svg.attr('aria-label', t.yoyTitle(ya, yb));
  const x = d3.scaleBand().domain(pairs.map((p) => p.m)).range([M.l, w - M.r]).padding(0.3);
  const xi = d3.scaleBand().domain(['a', 'b']).range([0, x.bandwidth()]).padding(0.08);
  const y = d3.scaleLinear().domain([0, d3.max(pairs, (p) => Math.max(p.a.income, p.b.income)) * 1.12]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mShort, every(w, pairs.length * 1.6));
  pairs.forEach((p) => {
    svg.append('path').attr('d', barPath(x(p.m) + xi('a'), y(p.a.income), xi.bandwidth(), y(0))).style('fill', 'var(--prev)');
    svg.append('path').attr('d', barPath(x(p.m) + xi('b'), y(p.b.income), xi.bandwidth(), y(0))).style('fill', 'var(--s1)');
    const g = (p.b.income / p.a.income - 1) * 100;
    if (x.bandwidth() > 30) svg.append('text').attr('class', 'val').attr('text-anchor', 'middle').attr('x', x(p.m) + x.bandwidth() / 2)
      .attr('y', y(Math.max(p.a.income, p.b.income)) - 7).style('fill', g >= 0 ? 'var(--good)' : 'var(--bad)').text(signPct(g));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  hitBand(svg, x, pairs, M.t, H - M.t - M.b, (ev, p) => show(ev, t.mShort(p.m), [['var(--prev)', ya, money(p.a.income)], ['var(--s1)', yb, money(p.b.income)],
    [null, t.change, signPct((p.b.income / p.a.income - 1) * 100)]]), hide);
}

function drawProfit() {
  const t = T(), H = 260, M = { t: 22, r: 8, b: 28, l: 52 };
  const { svg, w, show, hide } = frame('c-profit', H);
  svg.attr('aria-label', t.profitTitle);
  const x = d3.scaleBand().domain(MONTHS).range([M.l, w - M.r]).padding(0.3);
  const ext = d3.extent(S, (r) => r.profit);
  const y = d3.scaleLinear().domain([Math.min(0, ext[0]) * 1.2, Math.max(0, ext[1]) * 1.15]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  S.forEach((r) => {
    const d = r.profit >= 0 ? barPath(x(r.m), y(r.profit), x.bandwidth(), y(0)) : barPathDown(x(r.m), y(0), x.bandwidth(), y(r.profit));
    svg.append('path').attr('d', d).style('fill', r.profit >= 0 ? 'var(--good-fill)' : 'var(--bad-fill)').style('opacity', dim(r));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  const vis = yearRows();
  const best = vis.reduce((a, b) => (b.profit > a.profit ? b : a)), worst = vis.reduce((a, b) => (b.profit < a.profit ? b : a));
  [...new Set([best, worst])].forEach((r) => svg.append('text').attr('class', 'val').attr('text-anchor', 'middle').attr('x', x(r.m) + x.bandwidth() / 2)
    .attr('y', r.profit >= 0 ? y(r.profit) - 6 : y(r.profit) + 15).text(moneyK(r.profit)));
  xAxis(svg, x, H - M.b, t.mTick, every(w, MONTHS.length));
  hitBand(svg, x, S, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [
    [r.profit >= 0 ? 'var(--good-fill)' : 'var(--bad-fill)', r.profit >= 0 ? t.profitWord : t.lossWord, money(r.profit)],
    [null, t.ofRevenue, pct(r.profitP)], [null, t.income, money(r.income)]]), hide);
}

function drawStructure() {
  const t = T(), H = 280, M = { t: 14, r: 8, b: 28, l: 40 };
  const { svg, w, show, hide } = frame('c-structure', H);
  svg.attr('aria-label', t.structTitle);
  const x = d3.scaleBand().domain(MONTHS).range([M.l, w - M.r]).padding(0.24);
  const maxT = d3.max(S, (r) => r.cogsP + r.payP + r.opexP);
  const y = d3.scaleLinear().domain([0, Math.max(105, maxT + 3)]).range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => v);
  xAxis(svg, x, H - M.b, t.mTick, every(w, MONTHS.length));
  S.forEach((r) => {
    let acc = 0;
    const segs = [['var(--s1)', r.cogsP], ['var(--s2)', r.payP], ['var(--s3)', r.opexP]];
    if (r.profitP > 0) segs.push(['var(--good-fill)', r.profitP]);
    segs.forEach(([c, v], k) => {
      const y0 = y(acc) - (k ? 2 : 0), y1 = y(acc + v);
      svg.append('path').attr('d', k === segs.length - 1 ? barPath(x(r.m), y1, x.bandwidth(), y0) : `M${x(r.m)},${y0}V${y1}H${x(r.m) + x.bandwidth()}V${y0}Z`)
        .style('fill', c).style('opacity', dim(r));
      acc += v;
    });
  });
  svg.append('line').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(100)).attr('y2', y(100)).style('stroke', 'var(--ink)').attr('stroke-width', 1.25).attr('stroke-dasharray', '4 3');
  svg.append('text').attr('class', 'lbl').attr('x', w - M.r).attr('y', y(100) - 5).attr('text-anchor', 'end').style('fill', 'var(--ink)').text(t.equalsRevenue);
  const f = (v) => '$' + d3.format('.1f')(Math.abs(v));
  hitBand(svg, x, S, M.t, H - M.t - M.b, (ev, r) => show(ev, `${t.mLabel(r.m)} ${t.per100}`, [
    ['var(--s1)', t.cogs, f(r.cogsP)], ['var(--s2)', t.payroll, f(r.payP)], ['var(--s3)', t.opex, f(r.opexP)],
    [r.profitP >= 0 ? 'var(--good-fill)' : 'var(--bad-fill)', r.profitP >= 0 ? t.profitWord : t.lossWord, f(r.profitP)]]), hide);
}

function drawPrime() {
  const t = T(), H = 280, M = { t: 22, r: 12, b: 28, l: 40 }, TG = C.primeTarget;
  const { svg, w, show, hide } = frame('c-prime', H);
  svg.attr('aria-label', t.primeTitle);
  const x = d3.scalePoint().domain(MONTHS).range([M.l + 6, w - M.r - 6]);
  const y = d3.scaleLinear().domain([Math.min(50, d3.min(S, (r) => r.primeP) - 3), Math.max(90, d3.max(S, (r) => r.primeP) + 3)]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => v + '%');
  xAxis(svg, x, H - M.b, t.mTick, every(w * 0.75, MONTHS.length));
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', y(TG[1])).attr('height', y(TG[0]) - y(TG[1])).style('fill', 'var(--band)');
  svg.append('path').datum(S).attr('d', d3.line().x((r) => x(r.m)).y((r) => y(r.primeP))).style('fill', 'none').style('stroke', 'var(--s1)').attr('stroke-width', 2);
  svg.append('g').selectAll('circle').data(S).join('circle').attr('cx', (r) => x(r.m)).attr('cy', (r) => y(r.primeP)).attr('r', 4)
    .style('fill', 'var(--s1)').style('stroke', 'var(--surface)').attr('stroke-width', 2).style('opacity', dim);
  const last = S[S.length - 1], worst = S.reduce((a, b) => (b.primeP > a.primeP ? b : a));
  [...new Set([worst, last])].forEach((r) => svg.append('text').attr('class', 'val').attr('text-anchor', r === last ? 'end' : 'middle')
    .attr('x', x(r.m) + (r === last ? 4 : 0)).attr('y', y(r.primeP) - 10).text(pct(r.primeP)));
  const cross = svg.append('line').attr('y1', M.t).attr('y2', H - M.b).style('stroke', 'var(--axis)').style('visibility', 'hidden');
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', M.t).attr('height', H - M.t - M.b).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const r = S.reduce((a, b) => (Math.abs(x(b.m) - px) < Math.abs(x(a.m) - px) ? b : a));
      cross.attr('x1', x(r.m)).attr('x2', x(r.m)).style('visibility', 'visible');
      show(ev, t.mLabel(r.m), [['var(--s1)', 'Prime cost', pct(r.primeP)], [null, t.cogs, pct(r.cogsP)], [null, t.payroll, pct(r.payP)]]);
    })
    .on('pointerleave', () => { cross.style('visibility', 'hidden'); hide(); });
}

function drawWaterfall() {
  const t = T(), r = S.find((s) => s.m === state.month);
  const H = 290, M = { t: 22, r: 6, b: 44, l: 52 };
  const { svg, w, show, hide } = frame('c-waterfall', H);
  svg.attr('aria-label', `${t.wfTitle} ${t.mLabel(r.m)}`);
  const L = t.wfSteps;
  const steps = [{ l: L[0], v: r.income, k: 'total' }, { l: L[1], v: -r.cogs, k: 'neg' }, { l: L[2], v: r.gross, k: 'total' },
    { l: L[3], v: -r.opex, k: 'neg' }, { l: L[4], v: -r.payroll, k: 'neg' }, { l: L[5], v: r.profit, k: 'end' }];
  let run = 0;
  steps.forEach((s) => { if (s.k === 'neg') { s.y0 = run; s.y1 = run + s.v; run += s.v; } else { s.y0 = 0; s.y1 = s.v; run = s.v; } });
  const x = d3.scaleBand().domain(d3.range(steps.length)).range([M.l, w - M.r]).padding(0.26);
  const y = d3.scaleLinear().domain([Math.min(0, r.profit) * 1.3, r.income * 1.1]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  steps.forEach((s, i) => {
    const top = y(Math.max(s.y0, s.y1)), bot = y(Math.min(s.y0, s.y1));
    const fill = s.k === 'neg' ? 'var(--bad-fill)' : s.k === 'end' ? (s.v < 0 ? 'var(--bad-fill)' : 'var(--good-fill)') : 'var(--s1)';
    svg.append('rect').attr('x', x(i)).attr('width', x.bandwidth()).attr('y', top).attr('height', Math.max(1.5, bot - top)).attr('rx', 3)
      .style('fill', fill).style('fill-opacity', s.k === 'neg' ? 0.55 : 1)
      .on('pointerenter pointermove', (ev) => show(ev, s.l.join(window.I18N.lang === 'zh' ? '' : ' '), [[null, t.amount, money(s.v)], [null, t.ofRevenue, pct(s.v / r.income * 100)]]))
      .on('pointerleave', hide);
    if (i < steps.length - 1 && steps[i + 1].k === 'neg') svg.append('line').attr('x1', x(i) + x.bandwidth()).attr('x2', x(i + 1))
      .attr('y1', y(s.y1)).attr('y2', y(s.y1)).style('stroke', 'var(--axis)').attr('stroke-dasharray', '3 3');
    svg.append('text').attr('class', 'val').attr('text-anchor', 'middle').attr('x', x(i) + x.bandwidth() / 2)
      .attr('y', s.k === 'end' && s.v < 0 ? bot + 14 : top - 6).text(x.bandwidth() < 46 ? (s.v < 0 ? '−$' : '$') + d3.format('.0f')(Math.abs(s.v) / 1000) + 'K' : moneyK(s.v));
    const tx = svg.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('y', H - M.b + 18);
    s.l.forEach((p, j) => tx.append('tspan').attr('x', x(i) + x.bandwidth() / 2).attr('dy', j ? 14 : 0).text(p));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
}

function drawOpex() {
  const t = T(), rows = yearRows(), idx = rows.map((r) => r.i), inc = d3.sum(rows, (r) => r.income);
  document.getElementById('opex-sub').textContent = t.opexSub(t.period(rows.map((r) => r.m)));
  const items = LINES.filter((l) => l.s === 'Operating').map((l) => ({ n: item(l.n), v: d3.sum(idx, (i) => l.v[i]) })).filter((o) => o.v > 0).sort((a, b) => b.v - a.v);
  const top = items.slice(0, 8), rest = items.slice(8);
  if (rest.length) top.push({ n: t.others(rest.length), v: d3.sum(rest, (o) => o.v), other: true });
  const rowH = 32, H = top.length * rowH + 4;
  const { svg, w, show, hide } = frame('c-opex', H);
  svg.attr('aria-label', t.opexTitle);
  const x = d3.scaleLinear().domain([0, top[0].v]).range([0, w * 0.6]);
  top.forEach((o, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${i * rowH})`);
    g.append('text').attr('class', 'lbl').attr('y', 11).style('fill', 'var(--ink)').text(o.n);
    g.append('rect').attr('y', 16).attr('height', 10).attr('rx', 3).attr('width', Math.max(3, x(o.v))).style('fill', o.other ? 'var(--prev)' : 'var(--s3)')
      .on('pointerenter pointermove', (ev) => show(ev, o.n, [[null, t.total, money(o.v)], [null, t.avgMonth, money(o.v / rows.length)], [null, t.ofRevenue, pct(o.v / inc * 100)]]))
      .on('pointerleave', hide);
    g.append('text').attr('class', 'lbl').attr('x', Math.max(3, x(o.v)) + 8).attr('y', 25).style('fill', 'var(--ink)').text(`${money(o.v)} · ${pct(o.v / inc * 100)}`);
  });
}

function drawHeat() {
  const t = T(), rows = yearRows();
  const cats = LINES.filter((l) => l.s === 'COGS').map((l) => ({ n: item(l.n), v: l.v, t: d3.sum(rows, (r) => l.v[r.i]) })).filter((c) => c.t > 0).sort((a, b) => b.t - a.t);
  const el = document.getElementById('c-heat');
  el.style.width = '';
  const labelW = 130, minCell = 52, avail = el.parentElement.clientWidth;
  const w = Math.max(avail, labelW + rows.length * minCell);
  el.style.width = w + 'px';
  const rowH = 30, H = 26 + cats.length * rowH;
  const { svg, show, hide } = frame('c-heat', H);
  svg.attr('aria-label', t.heatTitle);
  const x = d3.scaleBand().domain(rows.map((r) => r.m)).range([labelW, w]).padding(0.05);
  const y = d3.scaleBand().domain(cats.map((c) => c.n)).range([26, H]).padding(0.08);
  const cells = []; cats.forEach((c) => rows.forEach((r) => cells.push({ c, r, a: c.v[r.i], p: r.income ? c.v[r.i] / r.income * 100 : 0 })));
  const maxP = d3.max(cells, (d) => d.p) || 1;
  const op = (p) => (p ? 0.1 + 0.85 * (p / maxP) : 0.04);
  svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('x', (r) => x(r.m) + x.bandwidth() / 2).attr('y', 14).text((r) => t.mShort(r.m));
  svg.append('g').selectAll('text').data(cats).join('text').attr('class', 'lbl').attr('x', labelW - 10).attr('text-anchor', 'end')
    .attr('y', (c) => y(c.n) + y.bandwidth() / 2 + 4).style('fill', 'var(--ink)').text((c) => c.n);
  svg.append('g').selectAll('rect').data(cells).join('rect').attr('x', (d) => x(d.r.m)).attr('y', (d) => y(d.c.n)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 4)
    .style('fill', 'var(--s1)').style('fill-opacity', (d) => op(d.p))
    .on('pointerenter pointermove', (ev, d) => show(ev, `${d.c.n} · ${t.mLabel(d.r.m)}`, [[null, t.amount, money(d.a)], [null, t.ofRevenue, pct(d.p)]]))
    .on('pointerleave', hide);
  svg.append('g').selectAll('text').data(cells).join('text').attr('class', 'lbl').attr('text-anchor', 'middle').style('pointer-events', 'none')
    .attr('x', (d) => x(d.r.m) + x.bandwidth() / 2).attr('y', (d) => y(d.c.n) + y.bandwidth() / 2 + 4)
    .style('fill', (d) => (op(d.p) > 0.55 ? 'var(--on-fill)' : 'var(--ink)')).style('font-weight', (d) => (op(d.p) > 0.55 ? 600 : 400))
    .text((d) => (d.a ? d3.format('.1f')(d.p) : '–'));
}


function fillMonths() {
  const t = T(), sel = document.getElementById('wf-month'), rows = yearRows();
  if (!rows.some((r) => r.m === state.month)) state.month = rows[rows.length - 1].m;
  sel.replaceChildren(...rows.map((r) => new Option(t.mLabel(r.m), r.m)));
  sel.value = state.month;
}

function kpiCards(id, tiles, cmp) {
  document.getElementById(id).replaceChildren(...tiles.map((x) => {
    const c = document.createElement('div'); c.className = 'card';
    const l = document.createElement('p'); l.className = 'kpi-label'; l.textContent = x.label;
    const v = document.createElement('p'); v.className = 'kpi-value'; v.textContent = x.value; if (x.bad) v.style.color = 'var(--bad)';
    const d = document.createElement('p'); d.className = 'kpi-delta';
    if (x.d) {
      const sp = document.createElement('span'); sp.className = x.d.good ? 'up' : 'down'; sp.textContent = (/^[−-]/.test(x.d.txt) ? '▼ ' : '▲ ') + x.d.txt;
      d.append(sp, document.createTextNode(' ' + cmp));
    } else d.textContent = x.note || T().kpi.noPrior;
    c.append(l, v, d); return c;
  }));
}
const ptsDelta = (a, b, higherGood) => ({ txt: (a >= b ? '+' : '−') + d3.format('.1f')(Math.abs(a - b)) + ' ' + T().kpi.pts, good: higherGood ? a >= b : a <= b });
const emptyChart = (id, msg) => { const el = document.getElementById(id); const p = document.createElement('p'); p.className = 'sub'; p.style.padding = '48px 0'; p.textContent = msg; el.replaceChildren(p); };

/* ---------- labour & payroll ---------- */
const payrollParts = (i) => {
  const pay = LINES.filter((l) => l.s === 'Payroll');
  const wages = d3.sum(pay.filter((l) => /^wages$/i.test(l.n)), (l) => l.v[i]);
  const incent = d3.sum(pay.filter((l) => /bonus|commission/i.test(l.n)), (l) => l.v[i]);
  const all = d3.sum(pay, (l) => l.v[i]);
  return { wages, incent, statutory: all - wages - incent, all };
};
const labourTotals = (rows) => {
  const p = rows.map((r) => payrollParts(r.i));
  const all = d3.sum(p, (x) => x.all), inc = d3.sum(rows, (r) => r.income);
  return { all, wages: d3.sum(p, (x) => x.wages), statutory: d3.sum(p, (x) => x.statutory), pct: inc ? all / inc * 100 : 0, per: all ? inc / all : 0 };
};
function drawLabourKpis() {
  const t = T(), k = t.labourKpi, rows = yearRows(), prev = priorRows();
  const a = labourTotals(rows), b = prev && labourTotals(prev);
  const cmp = prev ? t.kpi.vs(t.period(prev.map((r) => r.m))) : '';
  const chg = (x, y, higherGood) => ({ txt: signPct((x / y - 1) * 100), good: higherGood ? x >= y : x <= y });
  kpiCards('kpis-labour', [
    { label: k.total, value: money(a.all), d: b && chg(a.all, b.all, false) },
    { label: k.pct, value: pct(a.pct), d: b && ptsDelta(a.pct, b.pct, false) },
    { label: k.wages, value: money(a.wages), d: b && chg(a.wages, b.wages, false) },
    { label: k.statutory, value: money(a.statutory), d: b && chg(a.statutory, b.statutory, false) },
    { label: k.per, value: '$' + d3.format('.2f')(a.per), d: b && { txt: (a.per >= b.per ? '+' : '−') + '$' + d3.format('.2f')(Math.abs(a.per - b.per)), good: a.per >= b.per } }
  ], cmp);
}
function drawLabourPct() {
  const t = T(), H = 280, M = { t: 22, r: 12, b: 28, l: 40 }, TG = C.labourTarget;
  const data = S.map((r) => ({ ...r, lp: r.income ? r.payroll / r.income * 100 : 0 }));
  const { svg, w, show, hide } = frame('c-labour-pct', H);
  svg.attr('aria-label', t.labourPctTitle);
  const x = d3.scalePoint().domain(MONTHS).range([M.l + 6, w - M.r - 6]);
  const y = d3.scaleLinear().domain([Math.min(20, d3.min(data, (r) => r.lp) - 3), Math.max(55, d3.max(data, (r) => r.lp) + 3)]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => v + '%');
  xAxis(svg, x, H - M.b, t.mTick, every(w * 0.75, MONTHS.length));
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', y(TG[1])).attr('height', y(TG[0]) - y(TG[1])).style('fill', 'var(--band)');
  svg.append('path').datum(data).attr('d', d3.line().x((r) => x(r.m)).y((r) => y(r.lp))).style('fill', 'none').style('stroke', 'var(--s2)').attr('stroke-width', 2);
  svg.append('g').selectAll('circle').data(data).join('circle').attr('cx', (r) => x(r.m)).attr('cy', (r) => y(r.lp)).attr('r', 4)
    .style('fill', 'var(--s2)').style('stroke', 'var(--surface)').attr('stroke-width', 2).style('opacity', dim);
  const last = data[data.length - 1], worst = data.reduce((a, b) => (b.lp > a.lp ? b : a));
  [...new Set([worst, last])].forEach((r) => svg.append('text').attr('class', 'val').attr('text-anchor', r === last ? 'end' : 'middle')
    .attr('x', x(r.m) + (r === last ? 4 : 0)).attr('y', y(r.lp) - 10).text(pct(r.lp)));
  const cross = svg.append('line').attr('y1', M.t).attr('y2', H - M.b).style('stroke', 'var(--axis)').style('visibility', 'hidden');
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', M.t).attr('height', H - M.t - M.b).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const r = data.reduce((a, b) => (Math.abs(x(b.m) - px) < Math.abs(x(a.m) - px) ? b : a));
      cross.attr('x1', x(r.m)).attr('x2', x(r.m)).style('visibility', 'visible');
      show(ev, t.mLabel(r.m), [['var(--s2)', t.labourWord, pct(r.lp)], [null, t.payroll, money(r.payroll)], [null, t.income, money(r.income)]]);
    })
    .on('pointerleave', () => { cross.style('visibility', 'hidden'); hide(); });
}
function drawPerLabour() {
  const t = T(), H = 280, M = { t: 22, r: 8, b: 28, l: 40 };
  const data = S.map((r) => ({ ...r, per: r.payroll ? r.income / r.payroll : 0 }));
  const { svg, w, show, hide } = frame('c-per-labour', H);
  svg.attr('aria-label', t.perLabourTitle);
  const x = d3.scaleBand().domain(MONTHS).range([M.l, w - M.r]).padding(0.28);
  const y = d3.scaleLinear().domain([0, d3.max(data, (r) => r.per) * 1.12]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => '$' + d3.format('.1f')(v), 4);
  xAxis(svg, x, H - M.b, t.mTick, every(w, MONTHS.length));
  data.forEach((r) => svg.append('path').attr('d', barPath(x(r.m), y(r.per), x.bandwidth(), y(0))).style('fill', 'var(--s1)').style('opacity', dim(r)));
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  const vis = data.filter((r) => r.year === state.year), best = vis.reduce((a, b) => (b.per > a.per ? b : a));
  svg.append('text').attr('class', 'val').attr('text-anchor', 'middle').attr('x', x(best.m) + x.bandwidth() / 2).attr('y', y(best.per) - 6).text('$' + d3.format('.2f')(best.per));
  hitBand(svg, x, data, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [['var(--s1)', t.perLabourTitle, '$' + d3.format('.2f')(r.per)], [null, t.income, money(r.income)], [null, t.payroll, money(r.payroll)]]), hide);
}
function drawLabourMix() {
  const t = T(), H = 280, M = { t: 16, r: 8, b: 28, l: 48 };
  const data = S.map((r) => ({ ...r, ...payrollParts(r.i) }));
  const { svg, w, show, hide } = frame('c-labour-mix', H);
  svg.attr('aria-label', t.labourMixTitle);
  const x = d3.scaleBand().domain(MONTHS).range([M.l, w - M.r]).padding(0.28);
  const y = d3.scaleLinear().domain([0, d3.max(data, (r) => r.all) * 1.08]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mTick, every(w, MONTHS.length));
  data.forEach((r) => {
    let acc = 0;
    const segs = [['var(--s1)', r.wages], ['var(--s2)', r.statutory], ['var(--s3)', r.incent]].filter((sg) => sg[1] > 0);
    segs.forEach(([c, v], k) => {
      const y0 = y(acc) - (k ? 2 : 0), y1 = y(acc + v);
      svg.append('path').attr('d', k === segs.length - 1 ? barPath(x(r.m), y1, x.bandwidth(), y0) : `M${x(r.m)},${y0}V${y1}H${x(r.m) + x.bandwidth()}V${y0}Z`)
        .style('fill', c).style('opacity', dim(r));
      acc += v;
    });
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  const max = data.filter((r) => r.year === state.year).reduce((a, b) => (b.all > a.all ? b : a));
  svg.append('text').attr('class', 'val').attr('text-anchor', 'middle').attr('x', x(max.m) + x.bandwidth() / 2).attr('y', y(max.all) - 6).text(moneyK(max.all));
  hitBand(svg, x, data, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [['var(--s1)', t.wagesWord, money(r.wages)], ['var(--s2)', t.statutoryWord, money(r.statutory)],
    ['var(--s3)', t.incentiveWord, money(r.incent)], [null, t.total, money(r.all)]]), hide);
}

/* ---------- menu performance (category level) ---------- */
const isDrinkCost = (n) => /^(alcohol|drinks)$/i.test(n);
const menuRows = () => yearRows().filter((r) => r.drink > 0).map((r) => {
  const dc = d3.sum(LINES.filter((l) => l.s === 'COGS' && isDrinkCost(l.n)), (l) => l.v[r.i]);
  const fc = r.cogs - dc;
  return { ...r, dc, fc, fcP: r.food ? fc / r.food * 100 : 0, dcP: r.drink ? dc / r.drink * 100 : 0, fgp: r.food - fc, dgp: r.drink - dc };
});
function drawMenuKpis() {
  const t = T(), k = t.menuKpi, rows = menuRows();
  if (!rows.length) {
    kpiCards('kpis-menu', [k.food, k.drink, k.foodCost, k.drinkCost].map((label) => ({ label, value: '—', note: k.none })), '');
    return;
  }
  const food = d3.sum(rows, (r) => r.food), drink = d3.sum(rows, (r) => r.drink), fc = d3.sum(rows, (r) => r.fc), dc = d3.sum(rows, (r) => r.dc);
  const period = t.period(rows.map((r) => r.m));
  kpiCards('kpis-menu', [
    { label: k.food, value: money(food), note: `${pct(food / (food + drink) * 100)} · ${period}` },
    { label: k.drink, value: money(drink), note: `${pct(drink / (food + drink) * 100)} · ${period}` },
    { label: k.foodCost, value: pct(fc / food * 100), note: `${money(fc)} · ${period}` },
    { label: k.drinkCost, value: pct(dc / drink * 100), note: `${money(dc)} · ${period}` }
  ], '');
}
function drawCost() {
  const t = T(), rows = menuRows();
  if (!rows.length) return emptyChart('c-cost', t.menuEmpty);
  const H = 280, M = { t: 22, r: 44, b: 28, l: 40 };
  const { svg, w, show, hide } = frame('c-cost', H);
  svg.attr('aria-label', t.costTitle);
  const x = d3.scalePoint().domain(rows.map((r) => r.m)).range([M.l + 10, w - M.r - 10]);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => Math.max(r.fcP, r.dcP)) * 1.15]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => v + '%');
  xAxis(svg, x, H - M.b, t.mShort);
  [['fcP', 'var(--s1)', t.food], ['dcP', 'var(--s2)', t.drink]].forEach(([k, c, name]) => {
    svg.append('path').datum(rows).attr('d', d3.line().x((r) => x(r.m)).y((r) => y(r[k]))).style('fill', 'none').style('stroke', c).attr('stroke-width', 2);
    svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', (r) => x(r.m)).attr('cy', (r) => y(r[k])).attr('r', 4).style('fill', c).style('stroke', 'var(--surface)').attr('stroke-width', 2);
    const last = rows[rows.length - 1];
    svg.append('text').attr('class', 'val').attr('x', x(last.m) + 9).attr('y', y(last[k]) + 4).text(pct(last[k]));
  });
  const cross = svg.append('line').attr('y1', M.t).attr('y2', H - M.b).style('stroke', 'var(--axis)').style('visibility', 'hidden');
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', M.t).attr('height', H - M.t - M.b).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const r = rows.reduce((a, b) => (Math.abs(x(b.m) - px) < Math.abs(x(a.m) - px) ? b : a));
      cross.attr('x1', x(r.m)).attr('x2', x(r.m)).style('visibility', 'visible');
      show(ev, t.mLabel(r.m), [['var(--s1)', t.food, `${pct(r.fcP)} (${money(r.fc)})`], ['var(--s2)', t.drink, `${pct(r.dcP)} (${money(r.dc)})`]]);
    })
    .on('pointerleave', () => { cross.style('visibility', 'hidden'); hide(); });
}
function drawGP() {
  const t = T(), rows = menuRows();
  if (!rows.length) return emptyChart('c-gp', t.menuEmpty);
  const H = 280, M = { t: 22, r: 8, b: 28, l: 48 };
  const { svg, w, show, hide } = frame('c-gp', H);
  svg.attr('aria-label', t.gpTitle);
  const x = d3.scaleBand().domain(rows.map((r) => r.m)).range([M.l, w - M.r]).padding(0.35);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.fgp + r.dgp) * 1.12]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mShort);
  rows.forEach((r) => {
    svg.append('path').attr('d', `M${x(r.m)},${y(0)}V${y(r.fgp)}H${x(r.m) + x.bandwidth()}V${y(0)}Z`).style('fill', 'var(--s1)');
    svg.append('path').attr('d', barPath(x(r.m), y(r.fgp + r.dgp), x.bandwidth(), y(r.fgp) - 2)).style('fill', 'var(--s2)');
    if (x.bandwidth() > 34) svg.append('text').attr('class', 'val').attr('text-anchor', 'middle').attr('x', x(r.m) + x.bandwidth() / 2).attr('y', y(r.fgp + r.dgp) - 6).text(moneyK(r.fgp + r.dgp));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [['var(--s1)', t.food, `${money(r.fgp)} (${pct(r.fgp / r.food * 100)})`],
    ['var(--s2)', t.drink, `${money(r.dgp)} (${pct(r.dgp / r.drink * 100)})`], [null, t.total, money(r.fgp + r.dgp)]]), hide);
}

/* ---------- weekly budget (waiting for data) ---------- */
function drawBudget() {
  document.getElementById('budget-cols').replaceChildren(...T().budgetCols.map(([c, ex]) => {
    const tr = document.createElement('tr'); const a = document.createElement('td'); a.textContent = c; const b = document.createElement('td'); b.textContent = ex;
    tr.append(a, b); return tr;
  }));
}

/* ---------- pages ---------- */
const DRAW = {
  overview: [drawHeader, drawRevenue, drawYoY, drawProfit],
  pnl: [fillMonths, drawWaterfall, drawStructure, drawPrime, drawOpex, drawHeat],
  budget: [drawBudget],
  labour: [drawLabourKpis, drawLabourPct, drawPerLabour, drawLabourMix],
  menu: [drawMenuKpis, drawCost, drawGP]
};
function showPage() {
  const t = T(), pg = state.page;
  const names = { overview: t.navOverview, pnl: t.navPnl, budget: t.navBudget, labour: t.navLabour, menu: t.navMenu };
  PAGES.forEach((p) => { document.getElementById(p).hidden = p !== pg; });
  document.querySelectorAll('#nav a').forEach((a) => (a.dataset.page === pg ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.getElementById('page-title').textContent = names[pg];
  document.getElementById('page-sub').textContent = t.pageSub[pg];
  document.querySelector('.head .controls').hidden = pg === 'budget';
  document.title = `${names[pg]} · Rens Cafe & Bistro`;
}
function render() {
  applyStatic();
  showPage();
  if (!S.length) return;
  drawStatus(); drawYearSwitch();
  DRAW[state.page].forEach((fn) => { try { fn(); } catch (e) { console.error(fn.name, e); } });
}

/* ---------- events ---------- */
window.addEventListener('hashchange', () => { state.page = pageFromHash(); render(); window.scrollTo(0, 0); });
document.getElementById('wf-month').addEventListener('change', (e) => { state.month = e.target.value; drawWaterfall(); });
document.querySelectorAll('#lang-switch button').forEach((b) => b.addEventListener('click', () => { window.I18N.set(b.dataset.lang); render(); }));
let lastW = 0;
new ResizeObserver(() => {
  const w = document.querySelector('.main').clientWidth;
  if (Math.abs(w - lastW) > 4) { lastW = w; if (S.length) render(); }
}).observe(document.querySelector('.main'));

applyStatic();
load().then(render);
