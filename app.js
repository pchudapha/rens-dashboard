/* Rens Cafe & Bistro P&L dashboard: loads the P&L tab live from Google Sheets and draws it with d3. */
const C = window.CONFIG;
const T = () => window.I18N.t;
const item = (n) => window.I18N.item(n);
const money = (v) => (v < 0 ? '−$' : '$') + d3.format(',.0f')(Math.abs(v));
const moneyK = (v) => (v < 0 ? '−$' : '$') + d3.format(',.1f')(Math.abs(v) / 1000) + 'K';
const pct = (v) => d3.format('.1f')(v) + '%';
const signPct = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + d3.format('.1f')(Math.abs(v)) + '%';
const axisMoney = (v) => (v < 0 ? '−$' : '$') + d3.format('~s')(Math.abs(v));

let MONTHS = [], LINES = [], S = [], YEARS = [], RAW = null;
const PAGES = ['pnl', 'overview', 'budget', 'labour', 'dish', 'foodcost', 'reimburse', 'payments', 'robot'];
// which business each page belongs to (sidebar section and the line above the title)
const ROBOT_PAGES = new Set(['robot']);
const ALIAS = { menu: 'dish' };
const pageFromHash = () => { const h = (location.hash || '').slice(1); return PAGES.includes(h) ? h : ALIAS[h] || 'overview'; };
const state = { pnlMode: 'v', fcMonth: null, year: null, month: null, source: null, page: pageFromHash(), reimbMonth: null, robotYear: null, tabs: { reimb: null, pay: null, dish: null, robot: null } };

/* ---------- loading ---------- */
// section headings, matched without regard to capitals (the sheet has used both "INCOME" and "Income")
const SECTIONS = { 'income': 'Income', 'cost of goods sold': 'COGS', 'operating expenses': 'Operating', 'payroll expenses': 'Payroll' };
const SKIP = new Set(['expenses', 'gross profit', 'profit', 'total expenses']);
const toNum = (s) => {
  const t = String(s || '').trim();
  if (!t) return 0;
  const n = parseFloat(t.replace(/[$,\s]/g, '').replace(/^-/, ''));
  return isNaN(n) ? 0 : (t.startsWith('-') ? -n : n);
};
function addMonths(start, k) {
  const y = +start.slice(0, 4), m = +start.slice(5, 7) - 1 + k;
  return `${y + Math.floor(m / 12)}-${String((((m % 12) + 12) % 12) + 1).padStart(2, '0')}`;
}
const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// "Jan. 2025 Current", "May 2025", "September 2025" -> "2025-01" etc.; anything else -> null
function monthFromLabel(s) {
  const m = String(s || '').trim().match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})\b/);
  if (!m) return null;
  const k = MON3.indexOf(m[1].toLowerCase());
  return k < 0 ? null : `${m[2]}-${String(k + 1).padStart(2, '0')}`;
}
function parseSheet(text) {
  const rows = d3.csvParseRows(text);
  // Month header: gviz folds the two header rows into labels like "Jan. 2025 Current" / "Jan. 2025 % of Income".
  // Each month's amount column is the first column carrying that month that is not a % column.
  let cols = null, months = null;
  const head = rows.slice(0, 3).findIndex((r) => r.some((c) => monthFromLabel(c)));
  if (head >= 0) {
    cols = []; months = [];
    rows[head].forEach((c, i) => {
      const m = monthFromLabel(c);
      if (i > 0 && m && !/%/.test(c) && !months.includes(m)) { cols.push(i); months.push(m); }
    });
    if (!cols.length) cols = months = null;
  }
  let sec = null;
  const lines = [];
  let incomeTotal = null;
  rows.forEach((r) => {
    const name = (r[0] || '').trim();
    if (!name) return;
    const low = name.toLowerCase();
    if (SECTIONS[low]) { sec = SECTIONS[low]; return; }
    const vals = [];
    if (cols) cols.forEach((i) => vals.push(toNum(r[i])));
    else for (let i = 1; i < r.length; i += 2) vals.push(toNum(r[i]));
    if (low === 'total income') incomeTotal = vals;
    // a "Total ..." line closes its section, so lines after it (Uncategorized Expense, Other Income, Other Expenses) are left out
    if (/^total/i.test(name)) { sec = null; return; }
    if (SKIP.has(low) || !sec) return;
    lines.push({ s: sec, n: name, v: vals });
  });
  if (!lines.length || !incomeTotal) throw new Error('P&L layout not recognised');
  let n = incomeTotal.length;
  if (!cols) {
    // no header: the last column pair is the grand total when it equals the sum of the others
    const rest = d3.sum(incomeTotal.slice(0, n - 1));
    if (n > 1 && Math.abs(incomeTotal[n - 1] - rest) < 1) n -= 1;
  }
  // drop trailing months that have no income yet
  while (n > 0 && !incomeTotal[n - 1]) n -= 1;
  if (!n) throw new Error('No months with income');
  return {
    lines: lines.map((l) => ({ ...l, v: l.v.slice(0, n).concat(Array(Math.max(0, n - l.v.length)).fill(0)) })),
    months: months ? months.slice(0, n) : d3.range(n).map((k) => addMonths(C.firstMonth, k))
  };
}
const gviz = (q) => `https://docs.google.com/spreadsheets/d/${C.sheetId}/gviz/tq?tqx=out:csv&${q}&_=${Date.now()}`;
async function fetchText(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const text = await res.text();
  if (/^\s*</.test(text)) throw new Error('sheet is not shared publicly');
  return text;
}
async function load() {
  const tabs = loadTabs();
  try {
    const text = await fetchText(gviz(`gid=${C.gid}&headers=2`));
    const p = parseSheet(text);
    setData(p.lines, p.months);
    RAW = d3.csvParseRows(text);
    state.source = { live: true, at: new Date() };
  } catch (e) {
    const snap = window.SNAPSHOT;
    setData(snap.lines, d3.range(snap.lines[0].v.length).map((k) => addMonths(snap.firstMonth, k)));
    state.source = { live: false, error: e.message || String(e), savedOn: snap.savedOn };
  }
  state.tabs = await tabs;
}
function setData(lines, months) {
  LINES = lines;
  MONTHS = months;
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

/* ---------- optional tabs: staff reimbursements and payments ---------- */
const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const pickCol = (o, names) => { for (const n of names) if (o[n]) return o[n]; return ''; };
function parseDate(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*\.?[-\s,]+(\d{4})/);
  if (m && MON3.includes(m[2].toLowerCase())) return new Date(+m[3], MON3.indexOf(m[2].toLowerCase()), +m[1]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const [mo, d] = a > 12 ? [b, a] : [a, b];
    return new Date(y, mo - 1, d);
  }
  const t = Date.parse(s);
  if (isNaN(t)) return null;
  const d = new Date(t); d.setHours(0, 0, 0, 0); return d;
}
// Reads a tab by name. gviz answers an unknown tab name with the first tab, so the tab only counts when its headers match.
async function loadTab(name, need) {
  try {
    const parsed = d3.csvParse(await fetchText(gviz(`sheet=${encodeURIComponent(name)}&headers=1`)));
    const keys = parsed.columns.map(norm);
    // each need is a column name, or a list of names any one of which will do
    if (!need.every((k) => [].concat(k).some((a) => keys.includes(a)))) return null;
    return parsed.map((r) => { const o = {}; parsed.columns.forEach((c) => { o[norm(c)] = String(r[c] || '').trim(); }); return o; });
  } catch (e) { return null; }
}
const reimbStatus = (v) => { const s = norm(v); return /reject|declin/.test(s) ? 'rejected' : /^(unpaid|not paid)/.test(s) ? 'approved' : /paid/.test(s) ? 'paid' : /approv/.test(s) ? 'approved' : 'pending'; };
const payStatus = (v) => { const s = norm(v); return s === 'true' || s === 'yes' || s === '✓' ? 'paid' : /^(unpaid|not paid|false|no)/.test(s) ? 'unpaid' : /paid/.test(s) ? 'paid' : 'unpaid'; };
// Invoice column: any mark (有, yes, TRUE, ✓) means the invoice is on file; blank, no or 没有 means it is missing
const hasMark = (v) => { const s = norm(v); return !!s && !/^(false|no|n|没有|無|无|missing|-)$/.test(s); };
// Confirmation Sent: TRUE = sent, FALSE = not yet; blank or X = not needed for that payee
const confState = (v) => { const s = norm(v); return s === 'true' || s === 'yes' || s === '✓' ? 'sent' : s === 'false' || s === 'no' ? 'notSent' : 'na'; };
/* Recipe costing tab. gviz drops the dish names (they sit in a number column), so the tab is read from its
   HTML view instead, which keeps every cell as shown. Each dish is a block: title, then a "No. | Ingredients | …" table,
   then two summaries side by side: Dine-in (labels in the 8th column, values in the 9th) and Delivery (11th and 12th). */
const sheetHtml = (path) => `https://docs.google.com/spreadsheets/d/${C.sheetId}/${path}${path.includes('?') ? '&' : '?'}_=${Date.now()}`;
async function fetchHtml(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return new DOMParser().parseFromString(await res.text(), 'text/html');
}
// cell text in a grid, with merged cells filled into their first slot only
function htmlGrid(doc) {
  const grid = [], below = [];
  doc.querySelectorAll('table tr').forEach((tr, r) => {
    const line = grid[r] = grid[r] || [];
    let c = 0;
    tr.querySelectorAll('td').forEach((td) => {
      while (line[c] !== undefined) c++;
      const cs = +td.getAttribute('colspan') || 1, rs = +td.getAttribute('rowspan') || 1;
      td.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
      // checkboxes are drawn as icons: read them as TRUE / FALSE
      const box = td.querySelector('use'), ref = box ? box.getAttribute('href') || box.getAttribute('xlink:href') || '' : '';
      if (/checkbox/.test(ref)) td.textContent = /unchecked/.test(ref) ? 'FALSE' : 'TRUE';
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) {
        const row = grid[r + i] = grid[r + i] || [];
        row[c + j] = i === 0 && j === 0 ? td.textContent.trim() : '';
      }
      c += cs;
    });
  });
  return grid;
}
function shapeCostBlocks(grid) {
  const g = (r, c) => (grid[r] && grid[r][c]) || '';
  const key = (s) => norm(s).replace(/[^a-z ]/g, '').trim();
  const share = (s) => { const m = String(s).match(/(\d+(?:\.\d+)?)\s*%/); return m ? +m[1] : null; };
  const out = [];
  grid.forEach((line, r) => line.forEach((v, c) => {
    if (norm(v) !== 'no.' || norm(g(r, c + 1)) !== 'ingredients') return;
    let n = ''; for (let k = 1; k <= 3 && !n; k++) n = g(r - k, c);
    const items = []; let rr = r + 1;
    while (/^\d+$/.test(g(rr, c))) {
      if (g(rr, c + 1)) items.push({ n: g(rr, c + 1), c: toNum(g(rr, c + 11)), sup: g(rr, c + 12) });
      rr++;
    }
    const din = {}, del = {}; let dinLbl = '', delLbl = '';
    for (let q = rr; q < rr + 10 && norm(g(q, c)) !== 'no.'; q++) {
      if (g(q, c + 7)) din[key(g(q, c + 7))] = g(q, c + 8);
      if (g(q, c + 10)) del[key(g(q, c + 10))] = g(q, c + 11);
      dinLbl = dinLbl || g(q, c + 6); delLbl = delLbl || g(q, c + 9);
    }
    const cost = toNum(din['total cost']) || d3.sum(items, (it) => it.c);
    const price = toNum(din['selling price']) || toNum(del['selling price']);
    const costD = toNum(din['final total cost']) || cost, costO = toNum(del['final total cost']) || costD;
    if (!n || !items.length) return;
    out.push({ n, items, cost, price, costD, costO, indD: share(dinLbl), indO: share(delLbl),
      costP: price ? costD / price * 100 : null, costPO: price ? costO / price * 100 : null });
  }));
  return out.length ? out : null;
}
// find a tab's gid by name from the sheet's HTML view; fallback if the name is not there
async function gidOf(name, fallback) {
  try {
    const page = await (await fetch(sheetHtml('htmlview'), { cache: 'no-store' })).text();
    const m = [...page.matchAll(/name:\s*"((?:[^"\\]|\\.)*)"[^}]*?gid:\s*"(\d+)"/g)].find((x) => norm(x[1].replace(/\\x26/g, '&')) === norm(name));
    if (m) return m[2];
  } catch (e) { /* use the fallback */ }
  return fallback;
}
const dmy = (v) => { const m = String(v || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? new Date(+m[3], m[2] - 1, +m[1]) : parseDate(v); };
/* Ren Robot invoices: Invoice No, Invoice Date (day/month/year), Customer, Subtotal, Tax, Total, Paid (checkbox), Remark.
   Read from the HTML view because gviz drops dates it cannot read as month/day. */
async function loadRobotTab() {
  try {
    const gid = await gidOf(C.robotTab, C.robotGid);
    if (!gid) return null;
    const grid = htmlGrid(await fetchHtml(sheetHtml(`htmlview/sheet?headers=false&gid=${gid}`)));
    const hr = grid.findIndex((r) => r && r.some((v) => norm(v) === 'customer') && r.some((v) => norm(v) === 'total'));
    if (hr < 0) return null;
    const keys = grid[hr].map(norm), col = (r, ...names) => { for (const n of names) { const i = keys.indexOf(n); if (i >= 0 && r[i]) return r[i]; } return ''; };
    const out = grid.slice(hr + 1).map((r) => {
      const sub = toNum(col(r, 'subtotal')), tax = toNum(col(r, 'tax')), tot = toNum(col(r, 'total')) || sub + tax;
      return { no: col(r, 'invoice no', 'invoice no.', 'invoice #', 'invoice'), date: dmy(col(r, 'invoice date', 'date')), cust: col(r, 'customer') || '—',
        sub: sub || tot - tax, tax, amt: tot, status: payStatus(col(r, 'paid', 'paid?', 'status')), remark: col(r, 'remark', 'remarks', 'note'),
        void: /void|cancel/i.test(col(r, 'remark', 'remarks', 'note')) };
    }).filter((x) => x.amt && x.date);
    return out.length ? out : null;
  } catch (e) { return null; }
}
/* Food bills for the Weekly Budget page: the accounting export "transaction detail by account" for Cost of Goods Sold.
   A heading row per category (Dairy & Eggs, Meat, …), then one row per bill line: Transaction date, Transaction type, #,
   Name (supplier), Description, Account Name ("Cost of Goods Sold:Meat"), Item split account, Amount, Balance; "Total for …" rows.
   Read from the HTML view because gviz drops dates it cannot read as month/day. */
async function loadBillsTab() {
  try {
    const gid = await gidOf(C.billsTab, C.billsGid);
    if (!gid) return null;
    const grid = htmlGrid(await fetchHtml(sheetHtml(`htmlview/sheet?headers=false&gid=${gid}`)));
    const hr = grid.findIndex((r) => r && r.some((v) => norm(v) === 'transaction date') && r.some((v) => norm(v) === 'amount'));
    if (hr < 0) return null;
    const keys = grid[hr].map(norm), at = (n) => keys.indexOf(n);
    const cD = at('transaction date'), cNo = at('#'), cN = at('name'), cDesc = at('description'), cAcc = at('account name'), cA = at('amount');
    const out = [];
    let heading = null;
    grid.slice(hr + 1).forEach((r) => {
      if (!r) return;
      const g = (i) => (i >= 0 ? String(r[i] || '').trim() : '');
      const first = String(r[0] || '').trim();
      if (first && !/^total\b/i.test(first)) heading = first;
      if (/^total\b/i.test(first) || !g(cA)) return;
      const acc = g(cAcc), cat = acc.includes(':') ? acc.split(':').pop().trim() : heading;
      out.push({ date: dmy(g(cD)), no: g(cNo), sup: g(cN) || '—', desc: g(cDesc), cat: cat || '—', amt: toNum(g(cA)) });
    });
    // a bill line with no date takes the date of another line of the same bill
    const dateOf = new Map(out.filter((x) => x.date && x.no).map((x) => [x.no, x.date]));
    out.forEach((x) => { if (!x.date && x.no) x.date = dateOf.get(x.no) || null; });
    const ok = out.filter((x) => x.amt && x.date);
    return ok.length ? ok : null;
  } catch (e) { return null; }
}
/* POS item sales by month. Category rows, item rows (Sold, Net sales) and modifier rows (Modifier qty. sold) as exported;
   blank Month / Category / Category/Item cells carry down. Read from the HTML view so "1/2026" stays as typed. */
function salesMonth(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = s.match(/^\d{1,2}\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}`;
  return monthFromLabel(s);
}
async function loadSalesTab() {
  try {
    const gid = await gidOf(C.salesTab, C.salesGid);
    if (!gid) return null;
    const grid = htmlGrid(await fetchHtml(sheetHtml(`htmlview/sheet?headers=false&gid=${gid}`)));
    const hr = grid.findIndex((r) => r && r.some((v) => norm(v) === 'category/item'));
    if (hr < 0) return null;
    const keys = grid[hr].map(norm), at = (...n) => { for (const k of n) { const i = keys.indexOf(k); if (i >= 0) return i; } return -1; };
    const cM = at('month'), cC = at('category'), cI = at('category/item'), cN = at('net sales'), cMod = at('modifier name'),
      cMq = at('modifier qty. sold', 'modifier qty sold'), cS = at('sold', 'qty sold', 'items sold');
    const items = [];
    let month = null, cat = null, cur = null;
    grid.slice(hr + 1).forEach((r) => {
      if (!r) return;
      const g = (i) => (i >= 0 ? String(r[i] || '').trim() : '');
      if (g(cM)) month = salesMonth(g(cM)) || month;
      if (g(cC)) { cat = g(cC); cur = null; }
      if (!month || !cat || norm(cat) === 'total') return;
      if (g(cI)) { cur = { m: month, cat, n: g(cI), sold: toNum(g(cS)), net: toNum(g(cN)), mods: [] }; items.push(cur); }
      else if (g(cMod) && cur) cur.mods.push({ n: g(cMod), q: toNum(g(cMq)) });
    });
    return items.length ? items : null;
  } catch (e) { return null; }
}
async function loadCostTab() {
  try {
    let gid = C.dishGid;
    try {
      const page = await (await fetch(sheetHtml('htmlview'), { cache: 'no-store' })).text();
      const m = [...page.matchAll(/name:\s*"((?:[^"\\]|\\.)*)"[^}]*?gid:\s*"(\d+)"/g)]
        .find((x) => norm(x[1].replace(/\\x26/g, '&')) === norm(C.dishTab));
      if (m) gid = m[2];
    } catch (e) { /* fall back to dishGid */ }
    if (!gid) return null;
    return shapeCostBlocks(htmlGrid(await fetchHtml(sheetHtml(`htmlview/sheet?headers=false&gid=${gid}`))));
  } catch (e) { return null; }
}
async function loadTabs() {
  const [r, p, d, rb, ds, bl] = await Promise.all([
    loadTab(C.reimbursementsTab, [['员工', 'staff'], ['总金额', '金额', 'amount', 'total']]),
    loadTab(C.paymentsTab, [['payee', '收款人'], ['总金额', 'amount', 'total', '金额'], ['paid?', 'paid', 'status']]),
    loadCostTab(),
    loadRobotTab(),
    loadSalesTab(),
    loadBillsTab()
  ]);
  return {
    dish: d,
    bills: bl,
    sales: ds,
    robot: rb,
    // one row per item a staff member bought: 员工 staff, 发票日期 receipt date, Store, 费用类型 category, 费用细节 item,
    // 金额 + GST + PST + Bottle Deposit = 总金额 total, Paid? checkbox, Payment Date, Invoice, Confirmation Sent
    reimb: r && r.map((o) => {
      const total = toNum(pickCol(o, ['总金额', 'total', 'amount'])) || toNum(o['金额']) + toNum(o['gst 5%']) + toNum(o['pst 7%']) + toNum(o['bottle deposit']);
      return { date: parseDate(pickCol(o, ['发票日期', 'date'])), staff: pickCol(o, ['员工', 'staff']) || '—', store: (o['store'] || '').trim() || '—',
        cat: pickCol(o, ['费用类型', 'category']) || '—', item: pickCol(o, ['费用细节', 'item', 'description']), amt: total,
        status: payStatus(pickCol(o, ['paid?', 'paid', 'status'])), paid: parseDate(pickCol(o, ['payment date', 'paid date'])),
        hasInv: hasMark(o['invoice']), conf: confState(pickCol(o, ['confirmation sent', 'confirmation'])) };
    }).filter((x) => x.amt && x.date),
    pay: p && p.map((o) => ({ due: parseDate(pickCol(o, ['deadline', 'due date', 'due'])), payee: pickCol(o, ['payee', '收款人']) || '—',
      inv: pickCol(o, ['invoice #', 'invoice no', 'invoice no.', 'invoice number']),
      // 总金额 is the total with tax; without it, 金额 + GST + PST + bottle deposit
      amt: toNum(pickCol(o, ['总金额', 'amount', 'total'])) || toNum(o['金额']) + toNum(o['gst 5%']) + toNum(o['pst 7%']) + toNum(o['bottle deposit']),
      status: payStatus(pickCol(o, ['paid?', 'paid', 'status'])), paid: parseDate(pickCol(o, ['payment date', 'paid date', 'date paid'])),
      hasInv: hasMark(o['invoice']), conf: confState(pickCol(o, ['confirmation sent', 'confirmation'])) })).filter((x) => x.amt)
  };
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
// equal card heights on the overview: extra chart height per chart id, set by equalizeOverview()
const FIT = {};
const fitH = (id, h) => Math.max(h, FIT[id] || 0);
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
const band = (rows, M, w, pad) => d3.scaleBand().domain(rows.map((r) => r.m)).range([M.l, w - M.r]).padding(pad);
const signMoneyK = (v) => (v < 0 ? '−' : '+') + moneyK(Math.abs(v));
const signPts = (v) => (v < 0 ? '−' : '+') + d3.format('.1f')(Math.abs(v)) + ' ' + T().kpi.pts;
// a money trend under 0.5% of average monthly revenue per month counts as flat
const moneyFlat = (rows) => 0.005 * (d3.mean(rows, (r) => r.income) || 0);
// least-squares line through the months shown; null with fewer than 3 months
function fit(vals) {
  const n = vals.length;
  if (n < 3) return null;
  const mx = (n - 1) / 2, my = d3.mean(vals);
  let sxy = 0, sxx = 0;
  vals.forEach((v, i) => { sxy += (i - mx) * (v - my); sxx += (i - mx) ** 2; });
  const b = sxy / sxx;
  return { b, a: my - b * mx, n };
}
function trendLine(svg, x, y, rows, acc) {
  const f = fit(rows.map(acc));
  if (!f) return null;
  const cx = (r) => x(r.m) + (x.bandwidth ? x.bandwidth() / 2 : 0);
  svg.append('line').attr('class', 'trend-line').attr('x1', cx(rows[0])).attr('x2', cx(rows[rows.length - 1]))
    .attr('y1', y(f.a)).attr('y2', y(f.a + f.b * (f.n - 1)));
  return f;
}
// chip under the card title: "Revenue trend ▲ +$4.2K per month"; good = 1 when rising is good, -1 when falling is good, 0 neutral
function trendChip(id, name, f, fmt, good, flat) {
  const t = T(), holder = document.getElementById(id).closest('.card').querySelector('.card-head > div');
  holder.querySelectorAll('.trend').forEach((n) => n.remove());
  if (!f) return;
  const isFlat = Math.abs(f.b) < flat;
  const p = document.createElement('p');
  p.className = 'trend ' + (isFlat || !good ? 'flat' : (f.b > 0) === (good > 0) ? 'up' : 'down');
  p.textContent = t.trend(name, isFlat ? '→ ' + t.trendFlat : (f.b > 0 ? '▲ ' : '▼ ') + t.perMonth(fmt(f.b)));
  p.title = t.trendHelp;
  holder.appendChild(p);
}
// the month before r, even across a year boundary
const prevMonth = (r) => (r.i > 0 && S[r.i - 1].m === addMonths(r.m, -1) ? S[r.i - 1] : null);
// tooltip row comparing with the previous month: 'rel' = % change, 'abs' = money change, 'pts' = percentage points
function mom(r, acc, kind) {
  const p = prevMonth(r), t = T();
  if (!p) return null;
  const a = acc(r), b = acc(p);
  if (kind === 'rel') return b ? [null, t.vsPrev, signPct((a / b - 1) * 100)] : null;
  if (kind === 'abs') return [null, t.vsPrev, (a >= b ? '+' : '−') + money(Math.abs(a - b))];
  return [null, t.vsPrev, signPts(a - b)];
}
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
// value label; tone 'good' / 'bad' colours the number green / red (the marks themselves stay blue)
function label(svg, x, y, text, tone, opt = {}) {
  const g = svg.append('g').attr('class', 'lab' + (tone ? ' ' + tone : '')).attr('transform', `translate(${x},${y})${opt.rotate ? ' rotate(-90)' : ''}`);
  const tx = g.append('text').attr('class', 'val').attr('text-anchor', opt.anchor || 'middle').text(text);
  return g;
}
const NARROW = 36;
// label above a bar (below it when down), turned upright when the bar is too narrow for flat text
function barLabel(svg, x0, bw, yEdge, text, tone, down = false) {
  if (bw >= NARROW) return label(svg, x0 + bw / 2, down ? yEdge + 15 : yEdge - 6, text, tone);
  return label(svg, x0 + bw / 2 + 4, down ? yEdge + 7 : yEdge - 7, text, tone, { rotate: true, anchor: down ? 'end' : 'start' });
}
const headroom = (bw) => (bw >= NARROW ? 1.16 : 1.36);
const kShort = (v) => (v < 0 ? '−$' : '$') + (Math.abs(v) >= 1000 ? d3.format(',.0f')(Math.abs(v) / 1000) + 'K' : d3.format(',.0f')(Math.abs(v)));
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const inkOn = (color) => (d3.hsl(color).l > 0.62 ? '#0b0b0b' : '#ffffff');
// same calendar month one year earlier
const lastYear = (r) => S.find((p) => +p.year === +r.year - 1 && p.mon === r.mon) || null;
const toneOf = (good) => (good ? 'good' : 'bad');

/* ---------- KPI cards ---------- */
// tile: { label, value, tone, d: {txt, good}, sub, note }
function kpiCards(id, tiles, cmp) {
  document.getElementById(id).replaceChildren(...tiles.map((x) => {
    const c = document.createElement('div'); c.className = 'card kpi' + (x.tone ? ' kpi-' + x.tone : '');
    const l = document.createElement('p'); l.className = 'kpi-label'; l.textContent = x.label;
    const v = document.createElement('p'); v.className = 'kpi-value'; v.textContent = x.value; if (x.bad) v.style.color = 'var(--bad)';
    c.append(l, v);
    if (x.sub) { const s = document.createElement('p'); s.className = 'kpi-sub'; s.textContent = x.sub; c.appendChild(s); }
    const d = document.createElement('p'); d.className = 'kpi-delta';
    if (x.d) {
      const sp = document.createElement('span'); sp.className = x.d.good ? 'up' : 'down'; sp.textContent = (/^[−-]/.test(x.d.txt) ? '▼ ' : '▲ ') + x.d.txt;
      d.append(sp, document.createTextNode(' ' + cmp));
    } else d.textContent = x.note || '';
    c.appendChild(d);
    return c;
  }));
}
const ptsDelta = (a, b, higherGood) => ({ txt: (a >= b ? '+' : '−') + d3.format('.1f')(Math.abs(a - b)) + ' ' + T().kpi.pts, good: higherGood ? a >= b : a <= b });
const emptyChart = (id, msg) => { const el = document.getElementById(id); const p = document.createElement('p'); p.className = 'sub'; p.style.padding = '48px 0'; p.textContent = msg; el.replaceChildren(p); };

// overview KPIs: just the amount and which way it is heading.
// With last year to compare: change on the same months last year. Without: the trend across this year's months.
function drawHeader() {
  const t = T(), k = t.kpi, rows = yearRows(), tt = total(rows), prev = priorRows(), pp = prev && total(prev);
  const share = (v, inc) => (inc ? v / inc * 100 : 0);
  const slope = (acc) => { const f = fit(rows.map(acc)); return f ? f.b : null; };
  // money trend per month; costs are judged by their share of revenue (points per month)
  const moneyTrend = (acc, upGood) => { const b = slope(acc); return b === null ? null : { txt: signMoneyK(b), good: upGood ? b >= 0 : b <= 0 }; };
  const ptsTrend = (acc) => { const b = slope(acc); return b === null ? null : { txt: signPts(b), good: b <= 0 }; };
  const cmp = pp ? k.vsLY : k.aMonth;
  const costTile = (label, key) => ({ label, value: money(tt[key]), note: '',
    d: pp ? ptsDelta(share(tt[key], tt.income), share(pp[key], pp.income), false) : ptsTrend((r) => share(r[key], r.income)) });
  kpiCards('kpis-overview', [
    { label: k.revenue(t.periodShort(rows.map((r) => r.m))), value: money(tt.income), note: '',
      d: pp ? { txt: signPct((tt.income / pp.income - 1) * 100), good: tt.income >= pp.income } : moneyTrend((r) => r.income, true) },
    costTile(t.cogs, 'cogs'),
    costTile(t.opex, 'opex'),
    costTile(t.payroll, 'payroll'),
    { label: k.profit, value: money(tt.profit), tone: toneOf(tt.profit >= 0), note: '',
      d: pp ? { txt: (tt.profit >= pp.profit ? '+' : '−') + money(Math.abs(tt.profit - pp.profit)), good: tt.profit >= pp.profit } : moneyTrend((r) => r.profit, true) },
    { label: k.prime(C.primeTarget), value: pct(tt.primeP), tone: toneOf(tt.primeP <= C.primeTarget), note: '',
      d: pp ? ptsDelta(tt.primeP, pp.primeP, false) : ptsTrend((r) => r.primeP) }
  ], cmp);
}

/* ---------- charts ---------- */
function drawRevenue() {
  const t = T(), rows = yearRows(), H = fitH('c-revenue', 290), M = { t: 16, r: 8, b: 28, l: 48 };
  const firstDrink = rows.find((r) => r.drink > 0);
  const compared = rows.some((r) => lastYear(r));
  document.querySelectorAll('#c-revenue').forEach((el) => el.closest('.card').querySelectorAll('.legend li.ly').forEach((li) => { li.style.display = compared ? '' : 'none'; }));
  document.getElementById('rev-sub').textContent = (!firstDrink ? t.revSubFoodOnly : rows[0].drink === 0 ? t.revSubSplit(t.mLabel(firstDrink.m)) : t.revSubAll)
    + ' ' + (compared ? t.revRule : t.revRuleNone);
  const { svg, w, show, hide } = frame('c-revenue', H);
  svg.attr('aria-label', t.revTitle);
  const x = band(rows, M, w, 0.24);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.income) * headroom(x.bandwidth())]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mShort, every(w, rows.length));
  rows.forEach((r) => {
    const gx = x(r.m), bw = x.bandwidth(), yFood = y(r.food);
    svg.append('path').attr('d', r.drink > 0 ? `M${gx},${y(0)}V${yFood}H${gx + bw}V${y(0)}Z` : barPath(gx, yFood, bw, y(0))).style('fill', 'var(--s1)');
    if (r.drink > 0) svg.append('path').attr('d', barPath(gx, y(r.income), bw, yFood - 2)).style('fill', 'var(--s3)');
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  const f = trendLine(svg, x, y, rows, (r) => r.income);
  trendChip('c-revenue', t.tn.revenue, f, signMoneyK, 1, moneyFlat(rows));
  rows.forEach((r) => { const ly = lastYear(r); barLabel(svg, x(r.m), x.bandwidth(), y(r.income), kShort(r.income), ly ? toneOf(r.income >= ly.income) : null); });
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => {
    const ly = lastYear(r);
    show(ev, t.mLabel(r.m), [
      ['var(--s1)', t.food, money(r.food)], ...(r.drink ? [['var(--s3)', t.drink, `${money(r.drink)} (${pct(r.drink / r.income * 100)})`]] : []), [null, t.total, money(r.income)],
      ...(ly ? [[null, t.vsLastYear, signPct((r.income / ly.income - 1) * 100)]] : []), mom(r, (s) => s.income, 'rel')].filter(Boolean));
  }, hide);
}

function drawYoY() {
  const t = T(), H = fitH('c-yoy', 290), M = { t: 26, r: 8, b: 28, l: 48 };
  // compare the selected year with the one before; if it has none, the latest year that does
  let yb = state.year;
  if (!priorRows(yb)) yb = [...YEARS].reverse().find((y) => priorRows(y));
  const card = document.getElementById('yoy');
  if (!yb) { card.hidden = true; return; }
  card.hidden = false;
  const ya = String(+yb - 1);
  document.getElementById('yoy-title').textContent = t.yoyTitle(ya, yb);
  const lg = document.getElementById('yoy-legend');
  lg.replaceChildren(...[[ya, 'sw', 'var(--prev)'], [yb, 'sw', 'var(--s1)'], [t.trendOf(ya), 'sw sw-trend sw-trend-prev'], [t.trendOf(yb), 'sw sw-trend']].map(([lab, cls, c]) => {
    const li = document.createElement('li'); const s = document.createElement('span'); s.className = cls; if (c) s.style.background = c;
    li.append(s, document.createTextNode(lab)); return li;
  }));
  const cur = yearRows(yb), prev = priorRows(yb);
  const pairs = cur.map((r, k) => ({ m: r.m, a: prev[k], b: r }));
  const { svg, w, show, hide } = frame('c-yoy', H);
  svg.attr('aria-label', t.yoyTitle(ya, yb));
  const x = d3.scaleBand().domain(pairs.map((p) => p.m)).range([M.l, w - M.r]).padding(0.26);
  const xi = d3.scaleBand().domain(['a', 'b']).range([0, x.bandwidth()]).padding(0.08);
  const y = d3.scaleLinear().domain([0, d3.max(pairs, (p) => Math.max(p.a.income, p.b.income)) * 1.14]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mShort, every(w, pairs.length * 1.6));
  pairs.forEach((p) => {
    svg.append('path').attr('d', barPath(x(p.m) + xi('a'), y(p.a.income), xi.bandwidth(), y(0))).style('fill', 'var(--prev)');
    svg.append('path').attr('d', barPath(x(p.m) + xi('b'), y(p.b.income), xi.bandwidth(), y(0))).style('fill', 'var(--s1)');
    const g = (p.b.income / p.a.income - 1) * 100;
    const txt = x.bandwidth() > 44 ? signPct(g) : (g >= 0 ? '+' : '−') + d3.format('.0f')(Math.abs(g)) + '%';
    label(svg, x(p.m) + x.bandwidth() / 2, y(Math.max(p.a.income, p.b.income)) - 9, txt, toneOf(g >= 0));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  // a trend line for each year, drawn through the centres of that year's bars
  const trends = {};
  [['a', 'trend-line trend-prev'], ['b', 'trend-line']].forEach(([k, cls]) => {
    const f = fit(pairs.map((p) => p[k].income));
    if (!f) return;
    trends[k] = f;
    const cx = (p) => x(p.m) + xi(k) + xi.bandwidth() / 2;
    svg.append('line').attr('class', cls).attr('x1', cx(pairs[0])).attr('x2', cx(pairs[pairs.length - 1])).attr('y1', y(f.a)).attr('y2', y(f.a + f.b * (f.n - 1)));
  });
  const perM = (k) => trends[k] ? [null, t.trendOf(k === 'a' ? ya : yb), (trends[k].b >= 0 ? '▲ ' : '▼ ') + t.perMonth(signMoneyK(trends[k].b))] : null;
  hitBand(svg, x, pairs, M.t, H - M.t - M.b, (ev, p) => show(ev, t.mShort(p.m), [['var(--prev)', ya, money(p.a.income)], ['var(--s1)', yb, money(p.b.income)],
    [null, t.change, signPct((p.b.income / p.a.income - 1) * 100)], perM('a'), perM('b')].filter(Boolean)), hide);
}

function drawProfit() {
  const t = T(), rows = yearRows(), H = 280, M = { t: 22, r: 8, b: 28, l: 52 };
  const { svg, w, show, hide } = frame('c-profit', H);
  svg.attr('aria-label', t.profitTitle);
  const x = band(rows, M, w, 0.3);
  const ext = d3.extent(rows, (r) => r.profit), hr = headroom(x.bandwidth());
  const y = d3.scaleLinear().domain([Math.min(0, ext[0]) * (hr + 0.1), Math.max(0, ext[1]) * hr]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  rows.forEach((r) => {
    const d = r.profit >= 0 ? barPath(x(r.m), y(r.profit), x.bandwidth(), y(0)) : barPathDown(x(r.m), y(0), x.bandwidth(), y(r.profit));
    svg.append('path').attr('d', d).style('fill', 'var(--s1)');
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  const f = trendLine(svg, x, y, rows, (r) => r.profit);
  trendChip('c-profit', t.tn.profit, f, signMoneyK, 1, moneyFlat(rows));
  rows.forEach((r) => barLabel(svg, x(r.m), x.bandwidth(), y(r.profit), kShort(r.profit), toneOf(r.profit >= 0), r.profit < 0));
  xAxis(svg, x, H - M.b, t.mShort, every(w, rows.length));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [
    ['var(--s1)', r.profit >= 0 ? t.profitWord : t.lossWord, money(r.profit)],
    [null, t.ofRevenue, pct(r.profitP)], [null, t.income, money(r.income)], mom(r, (s) => s.profit, 'abs')].filter(Boolean)), hide);
}

function drawStructure() {
  const t = T(), rows = yearRows(), H = fitH('c-structure', 290), M = { t: 14, r: 8, b: 28, l: 40 };
  const { svg, w, show, hide } = frame('c-structure', H);
  svg.attr('aria-label', t.structTitle);
  const x = band(rows, M, w, 0.2);
  const costP = (r) => r.cogsP + r.payP + r.opexP;
  const y = d3.scaleLinear().domain([0, Math.max(105, d3.max(rows, costP) + 3)]).range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => v);
  xAxis(svg, x, H - M.b, t.mShort, every(w, rows.length));
  const colors = { s1: cssVar('--s1'), s2: cssVar('--s2'), s3: cssVar('--s3'), good: cssVar('--s4') };
  rows.forEach((r) => {
    let acc = 0;
    const segs = [[colors.s1, r.cogsP], [colors.s2, r.payP], [colors.s3, r.opexP]];
    if (r.profitP > 0) segs.push([colors.good, r.profitP]);
    segs.forEach(([c, v], k) => {
      const y0 = y(acc) - (k ? 2 : 0), y1 = y(acc + v);
      svg.append('path').attr('d', k === segs.length - 1 ? barPath(x(r.m), y1, x.bandwidth(), y0) : `M${x(r.m)},${y0}V${y1}H${x(r.m) + x.bandwidth()}V${y0}Z`).style('fill', c);
      if (y0 - y1 >= 15 && x.bandwidth() >= 22) svg.append('text').attr('class', 'seg-val').attr('text-anchor', 'middle').attr('x', x(r.m) + x.bandwidth() / 2)
        .attr('y', (y0 + y1) / 2 + 4).style('fill', inkOn(c)).text(d3.format('.0f')(v));
      acc += v;
    });
  });
  svg.append('line').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(100)).attr('y2', y(100)).style('stroke', 'var(--ink)').attr('stroke-width', 1.25).attr('stroke-dasharray', '4 3');
  svg.append('text').attr('class', 'lbl').attr('x', w - M.r).attr('y', y(100) - 5).attr('text-anchor', 'end').style('fill', 'var(--ink)').text(t.equalsRevenue);
  // months whose costs topped revenue: a red "Loss" pill, or a red marker when the bar is too narrow for text
  rows.filter((r) => costP(r) > 100).forEach((r) => {
    const cx = x(r.m) + x.bandwidth() / 2, top = y(costP(r));
    if (x.bandwidth() >= 46) label(svg, cx, top - 8, t.lossWord, 'bad');
    else svg.append('path').attr('d', `M${cx - 5},${top - 10}L${cx + 5},${top - 10}L${cx},${top - 3}Z`).style('fill', 'var(--bad-fill)');
  });
  const fl = trendLine(svg, x, y, rows, costP);
  trendChip('c-structure', t.tn.costs, fl, signPts, -1, 0.15);
  const f = (v) => '$' + d3.format('.1f')(Math.abs(v));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, `${t.mLabel(r.m)} ${t.per100}`, [
    ['var(--s1)', t.cogs, f(r.cogsP)], ['var(--s2)', t.payroll, f(r.payP)], ['var(--s3)', t.opex, f(r.opexP)],
    ['var(--s4)', r.profitP >= 0 ? t.profitWord : t.lossWord, f(r.profitP)],
    mom(r, costP, 'pts')].filter(Boolean)), hide);
}

// line chart of a % metric against a target band: points at or under the top of the band are green, above it red
function pctLine(id, rows, acc, color, band, title, name, tipRows, lowerGood = true) {
  // band: one target, or [low, high]
  band = [].concat(band); if (band.length === 1) band = [band[0], band[0]];
  const t = T(), H = fitH(id, 290), M = { t: 26, r: 18, b: 28, l: 40 };
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', title);
  const x = d3.scalePoint().domain(rows.map((r) => r.m)).range([M.l + 18, w - M.r - 14]);
  const y = d3.scaleLinear().domain([Math.min(band[0] - 8, d3.min(rows, acc) - 4), Math.max(band[1] + 20, d3.max(rows, acc) + 5)]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => v + '%');
  xAxis(svg, x, H - M.b, t.mShort, every(w * 0.75, rows.length));
  if (band[0] !== band[1]) {
    svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', y(band[1])).attr('height', y(band[0]) - y(band[1])).style('fill', 'var(--band)');
    svg.append('line').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(band[1])).attr('y2', y(band[1])).style('stroke', 'var(--muted)').attr('stroke-width', 1).attr('stroke-dasharray', '2 3').style('opacity', 0.7);
  } else {
    // a single target: dashed line, its value under the line's left end
    svg.append('line').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(band[1])).attr('y2', y(band[1])).style('stroke', 'var(--ink)').attr('stroke-width', 1.2).attr('stroke-dasharray', '5 4');
    svg.append('text').attr('class', 'lbl').attr('x', M.l + 4).attr('y', y(band[1]) + 13).attr('text-anchor', 'start').text(t.tgtAt(band[1]));
  }
  const f = trendLine(svg, x, y, rows, acc);
  trendChip(id, name, f, signPts, -1, 0.15);
  const ok = (r) => (lowerGood ? acc(r) <= band[1] : acc(r) >= band[0]);
  svg.append('path').datum(rows).attr('d', d3.line().x((r) => x(r.m)).y((r) => y(acc(r)))).style('fill', 'none').style('stroke', color).attr('stroke-width', 2);
  svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', (r) => x(r.m)).attr('cy', (r) => y(acc(r))).attr('r', 5)
    .style('fill', color).style('stroke', 'var(--surface)').attr('stroke-width', 2);
  const step = rows.length > 1 ? x(rows[1].m) - x(rows[0].m) : 99;
  const fmt = step >= 44 ? pct : (v) => d3.format('.0f')(v) + '%';
  rows.forEach((r, i) => {
    // alternate above/below when points are close together so labels don't collide
    const below = step < 44 && i % 2 === 1;
    label(svg, x(r.m), y(acc(r)) + (below ? 20 : -12), fmt(acc(r)), toneOf(ok(r)));
  });
  const cross = svg.append('line').attr('y1', M.t).attr('y2', H - M.b).style('stroke', 'var(--axis)').style('visibility', 'hidden');
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', M.t).attr('height', H - M.t - M.b).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const r = rows.reduce((a, b) => (Math.abs(x(b.m) - px) < Math.abs(x(a.m) - px) ? b : a));
      cross.attr('x1', x(r.m)).attr('x2', x(r.m)).style('visibility', 'visible');
      show(ev, t.mLabel(r.m), [[color, name, pct(acc(r))], ...tipRows(r), mom(r, acc, 'pts')].filter(Boolean));
    })
    .on('pointerleave', () => { cross.style('visibility', 'hidden'); hide(); });
}
function drawPrime() {
  const t = T();
  pctLine('c-prime', yearRows(), (r) => r.primeP, 'var(--s1)', C.primeTarget, t.primeTitle, t.tn.prime,
    (r) => [[null, t.cogs, pct(r.cogsP)], [null, t.payroll, pct(r.payP)]]);
}

function drawWaterfall() {
  // no month picked (or one outside the year): the whole year
  if (state.month !== 'all' && !yearRows().some((r) => r.m === state.month)) state.month = 'all';
  const t = T(), all = state.month === 'all', r = all ? total(yearRows()) : S.find((s) => s.m === state.month);
  const H = fitH('c-waterfall', 300), M = { t: 24, r: 6, b: 44, l: 52 };
  const { svg, w, show, hide } = frame('c-waterfall', H);
  svg.attr('aria-label', `${t.wfTitle} ${all ? t.wfAllYear(state.year) : t.mLabel(r.m)}`);
  const L = t.wfSteps;
  const steps = [{ l: L[0], v: r.income, k: 'total' }, { l: L[1], v: -r.cogs, k: 'neg' }, { l: L[2], v: r.gross, k: 'total' },
    { l: L[3], v: -r.opex, k: 'neg' }, { l: L[4], v: -r.payroll, k: 'neg' }, { l: L[5], v: r.profit, k: 'end' }];
  let run = 0;
  steps.forEach((s) => { if (s.k === 'neg') { s.y0 = run; s.y1 = run + s.v; run += s.v; } else { s.y0 = 0; s.y1 = s.v; run = s.v; } });
  const x = d3.scaleBand().domain(d3.range(steps.length)).range([M.l, w - M.r]).padding(0.26);
  const y = d3.scaleLinear().domain([Math.min(0, r.profit) * 1.4, r.income * 1.12]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  steps.forEach((s, i) => {
    const top = y(Math.max(s.y0, s.y1)), bot = y(Math.min(s.y0, s.y1));
    const fill = s.k === 'neg' ? 'var(--s2)' : 'var(--s1)';
    svg.append('rect').attr('x', x(i)).attr('width', x.bandwidth()).attr('y', top).attr('height', Math.max(1.5, bot - top)).attr('rx', 3)
      .style('fill', fill).style('fill-opacity', s.k === 'neg' ? 0.75 : 1)
      .on('pointerenter pointermove', (ev) => show(ev, s.l.join(window.I18N.lang === 'zh' ? '' : ' '), [[null, t.amount, money(s.v)], [null, t.ofRevenue, pct(s.v / r.income * 100)]]))
      .on('pointerleave', hide);
    if (i < steps.length - 1 && steps[i + 1].k === 'neg') svg.append('line').attr('x1', x(i) + x.bandwidth()).attr('x2', x(i + 1))
      .attr('y1', y(s.y1)).attr('y2', y(s.y1)).style('stroke', 'var(--axis)').attr('stroke-dasharray', '3 3');
    const txt = x.bandwidth() < 50 ? kShort(s.v) : moneyK(s.v);
    // numbers carry the colour: costs red, gross and net profit green (red if a loss), revenue plain
    const tone = s.k === 'neg' ? 'bad' : i === 0 ? null : toneOf(s.v >= 0);
    if (s.k === 'end') label(svg, x(i) + x.bandwidth() / 2, s.v < 0 ? bot + 15 : top - 8, txt, tone);
    else label(svg, x(i) + x.bandwidth() / 2, top - 6, txt, tone);
    const tx = svg.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('y', H - M.b + 18);
    s.l.forEach((p, j) => tx.append('tspan').attr('x', x(i) + x.bandwidth() / 2).attr('dy', j ? 14 : 0).text(p));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
}

// the six cards at the top of the overview share one height: the tallest card sets it, the others' charts grow to match
const EQUAL = [['c-revenue', drawRevenue], ['c-yoy', drawYoY], ['c-waterfall', drawWaterfall], ['c-structure', drawStructure], ['c-prime', drawPrime], ['c-opex', drawOpex]];
function equalizeOverview() {
  EQUAL.forEach(([id]) => { delete FIT[id]; });
  const cards = EQUAL.map(([id]) => document.getElementById(id).closest('.card'));
  if (cards.some((c) => !c.offsetParent) || cards[0].getBoundingClientRect().top !== cards[1].getBoundingClientRect().top) { EQUAL.forEach(([, f]) => f()); return; }
  EQUAL.forEach(([, f]) => f());
  const tall = Math.max(...cards.map((c) => c.getBoundingClientRect().height));
  EQUAL.forEach(([id, f], i) => {
    const el = document.getElementById(id), cardBox = cards[i].getBoundingClientRect(), pad = parseFloat(getComputedStyle(cards[i]).paddingBottom) || 0;
    const room = Math.floor(tall - (el.getBoundingClientRect().top - cardBox.top) - pad);
    FIT[id] = room; f();
  });
}
function drawOpex() {
  const t = T(), rows = yearRows(), idx = rows.map((r) => r.i), inc = d3.sum(rows, (r) => r.income);
  document.getElementById('opex-sub').textContent = t.opexSub(t.period(rows.map((r) => r.m)));
  const items = LINES.filter((l) => l.s === 'Operating').map((l) => ({ n: item(l.n), v: d3.sum(idx, (i) => l.v[i]) })).filter((o) => o.v > 0).sort((a, b) => b.v - a.v);
  const top = items.slice(0, 8), rest = items.slice(8);
  if (rest.length) top.push({ n: t.others(rest.length), v: d3.sum(rest, (o) => o.v), other: true });
  const rowH = Math.max(32, Math.min(52, (fitH('c-opex', 0) - 4) / top.length)), H = Math.max(top.length * rowH + 4, fitH('c-opex', 0));
  const { svg, w, show, hide } = frame('c-opex', H);
  svg.attr('aria-label', t.opexTitle);
  const x = d3.scaleLinear().domain([0, top[0].v]).range([0, w * 0.6]);
  top.forEach((o, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${i * rowH})`);
    g.append('text').attr('class', 'lbl').attr('y', 11).style('fill', 'var(--ink)').text(o.n);
    g.append('rect').attr('y', 16).attr('height', 10).attr('rx', 3).attr('width', Math.max(3, x(o.v))).style('fill', o.other ? 'var(--prev)' : 'var(--s1)')
      .on('pointerenter pointermove', (ev) => show(ev, o.n, [[null, t.total, money(o.v)], [null, t.avgMonth, money(o.v / rows.length)], [null, t.ofRevenue, pct(o.v / inc * 100)]]))
      .on('pointerleave', hide);
    g.append('text').attr('class', 'val').attr('x', Math.max(3, x(o.v)) + 8).attr('y', 25).text(`${money(o.v)} · ${pct(o.v / inc * 100)}`);
  });
}

// top 5 cost-of-goods categories, full dollar amounts, shaded by amount
function drawHeat() {
  const t = T(), rows = yearRows();
  const cats = LINES.filter((l) => l.s === 'COGS').map((l) => ({ n: item(l.n), v: l.v, t: d3.sum(rows, (r) => l.v[r.i]) }))
    .filter((c) => c.t > 0).sort((a, b) => b.t - a.t).slice(0, 5);
  const el = document.getElementById('c-heat');
  el.style.width = '';
  const labelW = 132, totalW = 96, minCell = 70, avail = el.parentElement.clientWidth;
  const w = Math.max(avail, labelW + rows.length * minCell + totalW);
  el.style.width = w + 'px';
  const rowH = 38, H = 28 + cats.length * rowH;
  const { svg, show, hide } = frame('c-heat', H);
  svg.attr('aria-label', t.heatTitle);
  const x = d3.scaleBand().domain(rows.map((r) => r.m)).range([labelW, w - totalW]).padding(0.05);
  const y = d3.scaleBand().domain(cats.map((c) => c.n)).range([28, H]).padding(0.08);
  const cells = []; cats.forEach((c) => rows.forEach((r) => cells.push({ c, r, a: c.v[r.i], p: r.income ? c.v[r.i] / r.income * 100 : 0 })));
  const maxA = d3.max(cells, (d) => d.a) || 1;
  const ramp = d3.interpolateRgb(cssVar('--heat-lo'), cssVar('--heat-hi'));
  const fill = (a) => ramp(Math.max(0, a) / maxA);
  svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('x', (r) => x(r.m) + x.bandwidth() / 2).attr('y', 16).text((r) => t.mShort(r.m));
  svg.append('text').attr('class', 'lbl').attr('text-anchor', 'end').attr('x', w - 8).attr('y', 16).text(t.total);
  svg.append('g').selectAll('text').data(cats).join('text').attr('class', 'lbl').attr('x', labelW - 10).attr('text-anchor', 'end')
    .attr('y', (c) => y(c.n) + y.bandwidth() / 2 + 4).style('fill', 'var(--ink)').text((c) => c.n);
  svg.append('g').selectAll('rect').data(cells).join('rect').attr('x', (d) => x(d.r.m)).attr('y', (d) => y(d.c.n)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 4)
    .style('fill', (d) => fill(d.a))
    .on('pointerenter pointermove', (ev, d) => show(ev, `${d.c.n} · ${t.mLabel(d.r.m)}`, [[null, t.amount, money(d.a)], [null, t.ofRevenue, pct(d.p)]]))
    .on('pointerleave', hide);
  svg.append('g').selectAll('text').data(cells).join('text').attr('class', 'heat-val').attr('text-anchor', 'middle').style('pointer-events', 'none')
    .attr('x', (d) => x(d.r.m) + x.bandwidth() / 2).attr('y', (d) => y(d.c.n) + y.bandwidth() / 2 + 4)
    .style('fill', (d) => inkOn(fill(d.a))).text((d) => (d.a ? money(d.a) : '–'));
  svg.append('g').selectAll('text').data(cats).join('text').attr('class', 'val').attr('text-anchor', 'end').attr('x', w - 8)
    .attr('y', (c) => y(c.n) + y.bandwidth() / 2 + 4).text((c) => money(c.t));
}

function fillMonths() {
  const t = T(), sel = document.getElementById('wf-month'), rows = yearRows();
  // the whole selected year unless a month was picked on this visit
  if (state.month !== 'all' && !rows.some((r) => r.m === state.month)) state.month = 'all';
  sel.replaceChildren(new Option(t.wfAllYear(state.year), 'all'), ...rows.map((r) => new Option(t.mLabel(r.m), r.m)));
  sel.value = state.month;
}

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
// revenue per labour dollar that matches the top of the labour benchmark (35% -> $2.86)
const perTarget = () => 100 / C.labourTarget;
function drawLabourKpis() {
  const t = T(), k = t.labourKpi, rows = yearRows(), prev = priorRows();
  const a = labourTotals(rows), b = prev && labourTotals(prev);
  const cmp = prev ? t.kpi.vsLY : '';
  const chg = (x, y, higherGood) => ({ txt: signPct((x / y - 1) * 100), good: higherGood ? x >= y : x <= y });
  kpiCards('kpis-labour', [
    { label: k.total, value: money(a.all), d: b && chg(a.all, b.all, false) },
    { label: k.pct(C.labourTarget), value: pct(a.pct), tone: toneOf(a.pct <= C.labourTarget), d: b && ptsDelta(a.pct, b.pct, false) },
    { label: k.wages, value: money(a.wages), d: b && chg(a.wages, b.wages, false) },
    { label: k.statutory, value: money(a.statutory), d: b && chg(a.statutory, b.statutory, false) },
    { label: k.per, value: '$' + d3.format('.2f')(a.per), tone: toneOf(a.per >= perTarget()),
      d: b && { txt: (a.per >= b.per ? '+' : '−') + '$' + d3.format('.2f')(Math.abs(a.per - b.per)), good: a.per >= b.per } }
  ], cmp);
}
// where the selected year's payroll goes, one slice per payroll line in the P&L
function drawLabourSplit() {
  const t = T(), id = 'c-labour-split', rows = yearRows(), idx = rows.map((r) => r.i);
  document.getElementById('labour-split-sub').textContent = t.labourSplitSub(t.period(rows.map((r) => r.m)));
  const parts = LINES.filter((l) => l.s === 'Payroll').map((l) => ({ n: item(l.n), v: d3.sum(idx, (i) => l.v[i]) })).filter((p) => p.v > 0).sort((a, b) => b.v - a.v);
  const all = d3.sum(parts, (p) => p.v);
  if (!all) return emptyChart(id, t.noneThisYear(state.year));
  const cols = d3.quantize(d3.interpolateRgb(cssVar('--s1'), cssVar('--s4')), Math.max(2, parts.length));
  parts.forEach((p, i) => { p.color = cols[i]; });
  const el = document.getElementById(id), fullH = fillTo(id, 'c-labour-mix', 300);
  const legendH = 18 + parts.length * 26;
  const size = Math.max(160, Math.min(el.clientWidth - 20, fullH - legendH - 8, 300)), H = Math.max(fullH, size + 8 + legendH);
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.labourSplitTitle);
  const top0 = Math.max(4, (H - size - legendH) / 2), r = size / 2;
  const g = svg.append('g').attr('transform', `translate(${w / 2},${top0 + r})`);
  g.selectAll('path').data(d3.pie().sort(null).value((p) => p.v).padAngle(0.012)(parts)).join('path')
    .attr('d', d3.arc().innerRadius(r * 0.62).outerRadius(r).cornerRadius(3)).style('fill', (d) => d.data.color)
    .on('pointerenter pointermove', (ev, d) => show(ev, d.data.n, [[d.data.color, t.total, money(d.data.v)], [null, t.shareWord, pct(d.data.v / all * 100)]]))
    .on('pointerleave', hide);
  g.append('text').attr('class', 'ring-val').attr('text-anchor', 'middle').attr('y', 4).style('font-size', size < 220 ? '20px' : null).text(kShort(all));
  g.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('y', size < 220 ? 20 : 24).text(t.payroll);
  const lw = Math.min(w, 300), x0 = Math.max(0, (w - lw) / 2);
  parts.forEach((p, i) => {
    const row = svg.append('g').attr('transform', `translate(${x0},${top0 + size + 26 + i * 26})`);
    row.append('rect').attr('y', -10).attr('width', 10).attr('height', 10).attr('rx', 2).style('fill', p.color);
    row.append('text').attr('class', 'lbl').attr('x', 18).style('fill', 'var(--ink)').text(p.n);
    row.append('text').attr('class', 'val').attr('x', lw - 52).attr('text-anchor', 'end').text(money(p.v));
    row.append('text').attr('class', 'lbl').attr('x', lw).attr('text-anchor', 'end').style('fill', 'var(--muted)').text(pct(p.v / all * 100));
  });
}
function drawLabourPct() {
  const t = T();
  pctLine('c-labour-pct', yearRows(), (r) => r.payP, 'var(--s1)', C.labourTarget, t.labourPctTitle, t.labourWord,
    (r) => [[null, t.payroll, money(r.payroll)], [null, t.income, money(r.income)]]);
}
function drawPerLabour() {
  const t = T(), H = 290, M = { t: 22, r: 8, b: 28, l: 44 }, goal = perTarget();
  document.getElementById('per-labour-sub').textContent = t.perLabourSub('$' + d3.format('.2f')(goal));
  const rows = yearRows().map((r) => ({ ...r, per: r.payroll ? r.income / r.payroll : 0 }));
  const perOf = (r) => (r.payroll ? r.income / r.payroll : 0);
  const { svg, w, show, hide } = frame('c-per-labour', H);
  svg.attr('aria-label', t.perLabourTitle);
  const x = band(rows, M, w, 0.26);
  const y = d3.scaleLinear().domain([0, Math.max(goal, d3.max(rows, (r) => r.per)) * headroom(x.bandwidth())]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => '$' + d3.format('.1f')(v), 4);
  xAxis(svg, x, H - M.b, t.mShort, every(w, rows.length));
  rows.forEach((r) => svg.append('path').attr('d', barPath(x(r.m), y(r.per), x.bandwidth(), y(0))).style('fill', 'var(--s1)'));
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  svg.append('line').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(goal)).attr('y2', y(goal)).style('stroke', 'var(--muted)').attr('stroke-width', 1.25).attr('stroke-dasharray', '2 3');
  const f = trendLine(svg, x, y, rows, (r) => r.per);
  trendChip('c-per-labour', t.tn.per, f, (v) => (v < 0 ? '−$' : '+$') + d3.format('.2f')(Math.abs(v)), 1, 0.01);
  rows.forEach((r) => barLabel(svg, x(r.m), x.bandwidth(), y(r.per), '$' + d3.format('.2f')(r.per), toneOf(r.per >= goal)));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => {
    const p = prevMonth(r);
    show(ev, t.mLabel(r.m), [['var(--s1)', t.perLabourTitle, '$' + d3.format('.2f')(r.per)], [null, t.income, money(r.income)], [null, t.payroll, money(r.payroll)],
      ...(p ? [[null, t.vsPrev, (r.per >= perOf(p) ? '+$' : '−$') + d3.format('.2f')(Math.abs(r.per - perOf(p)))]] : [])]);
  }, hide);
}
function drawLabourMix() {
  const t = T(), H = 290, M = { t: 16, r: 8, b: 28, l: 48 };
  const rows = yearRows().map((r) => ({ ...r, ...payrollParts(r.i) }));
  const { svg, w, show, hide } = frame('c-labour-mix', H);
  svg.attr('aria-label', t.labourMixTitle);
  const x = band(rows, M, w, 0.26);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.all) * headroom(x.bandwidth())]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mShort, every(w, rows.length));
  rows.forEach((r) => {
    let acc = 0;
    const segs = [['var(--s1)', r.wages], ['var(--s2)', r.statutory], ['var(--s3)', r.incent]].filter((sg) => sg[1] > 0);
    segs.forEach(([c, v], k) => {
      const y0 = y(acc) - (k ? 2 : 0), y1 = y(acc + v);
      svg.append('path').attr('d', k === segs.length - 1 ? barPath(x(r.m), y1, x.bandwidth(), y0) : `M${x(r.m)},${y0}V${y1}H${x(r.m) + x.bandwidth()}V${y0}Z`).style('fill', c);
      acc += v;
    });
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  const f = trendLine(svg, x, y, rows, (r) => r.all);
  // payroll going up is not good or bad on its own (it follows sales), so the chip stays neutral
  trendChip('c-labour-mix', t.tn.payroll, f, signMoneyK, 0, moneyFlat(rows) / 3);
  rows.forEach((r) => barLabel(svg, x(r.m), x.bandwidth(), y(r.all), kShort(r.all)));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [['var(--s1)', t.wagesWord, money(r.wages)], ['var(--s2)', t.statutoryWord, money(r.statutory)],
    ['var(--s3)', t.incentiveWord, money(r.incent)], [null, t.total, money(r.all)], mom(r, (s) => s.payroll, 'rel')].filter(Boolean)), hide);
}

/* ---------- cost per dish (from the recipe costing tab, dine-in figures only) ---------- */
const money2 = (v) => (v < 0 ? '−$' : '$') + d3.format(',.2f')(Math.abs(v));
function drawDish() {
  const t = T(), k = t.dishKpi, goal = C.dishCostTarget;
  const data = tabOrSetup('dish', state.tabs.dish, t.dishCols);
  document.getElementById('dish-setup-rule').textContent = t.dishSetupRule(goal);
  if (!data) return;
  const priced = data.filter((d) => d.price > 0), noPrice = data.filter((d) => !(d.price > 0));
  const over = priced.filter((d) => d.costP > goal).sort((a, b) => b.costP - a.costP), ok = priced.filter((d) => d.costP <= goal);
  const avg = priced.length ? d3.mean(priced, (d) => d.costP) : null;
  kpiCards('kpis-dish', [
    { label: k.avg(goal), value: avg == null ? '—' : pct(avg), tone: avg == null ? null : toneOf(avg <= goal) },
    { label: k.ok, value: `${ok.length} / ${priced.length}` },
    { label: k.over(goal), value: String(over.length), tone: toneOf(!over.length) },
    { label: k.profit, value: priced.length ? money2(d3.mean(priced, (d) => d.price - d.costD)) : '—' }
  ], '');
  drawDishProfit(priced);
  document.getElementById('dish-over-sub').textContent = t.dishOverSub(goal);
  drawDishOver(over, goal);
  document.getElementById('dish-status-sub').textContent = t.dishStatusSub(goal);
  drawDishStatus([
    { n: t.dishOkLbl(goal), rows: ok, color: 'var(--s1)', tone: 'good' },
    { n: t.dishOverLbl(goal), rows: over, color: 'var(--s2)', tone: 'bad' },
    { n: t.dishNoPrice, rows: noPrice, color: 'var(--s4)' }
  ], priced.length, fillTo('c-dish-status', 'c-dish-over', 300));
  document.getElementById('dish-spread-sub').textContent = t.dishSpreadSub(goal);
  drawDishSpread(priced, goal, fillTo('c-dish-spread', 'c-dish-profit', 260));
  document.querySelectorAll('#dish details.more').forEach((d) => { d.open = false; });
  const h = t.dishHeads;
  const list = data.slice().sort((a, b) => (b.costP ?? -1) - (a.costP ?? -1));
  listTable('t-dish', [[h[0], true], [h[1]], [h[2]], [h[3]], [h[4]]], list.map((d) => [
    d.n, d.price ? money2(d.price) : '—', d.costD ? money2(d.costD) : '—',
    d.price ? [pct(d.costP), d.costP > goal ? 'neg strong' : 'pos strong'] : '—', d.price ? money2(d.price - d.costD) : '—'
  ]), '');
}
// top 10 by profit: each bar is the selling price, split into final cost and profit
function drawDishProfit(rows) {
  const t = T(), id = 'c-dish-profit';
  if (!rows.length) return emptyChart(id, t.dishNoPrices);
  rows = rows.map((d) => ({ ...d, profit: d.price - d.costD })).sort((a, b) => b.profit - a.profit).slice(0, 10);
  const el = document.getElementById(id);
  const rowH = 34, labelW = Math.min(190, el.clientWidth * 0.4), H = rows.length * rowH + 4;
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.dishProfitTitle);
  const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.price)]).range([labelW, w - 64]);
  rows.forEach((d, i) => {
    const yy = i * rowH;
    svg.append('text').attr('class', 'lbl').attr('x', labelW - 10).attr('y', yy + 19).attr('text-anchor', 'end').style('fill', 'var(--ink)').text(d.n);
    svg.append('rect').attr('x', labelW).attr('y', yy + 8).attr('height', 16).attr('width', Math.max(1, x(d.profit) - labelW)).style('fill', 'var(--s1)');
    svg.append('rect').attr('x', x(d.profit)).attr('y', yy + 8).attr('height', 16).attr('width', Math.max(0, x(d.price) - x(d.profit))).style('fill', 'var(--s3)');
    svg.append('text').attr('class', 'val').attr('x', labelW + 6).attr('y', yy + 20).style('fill', '#fff').text(money2(d.profit));
    svg.append('text').attr('class', 'lbl').attr('x', x(d.price) + 6).attr('y', yy + 20).style('fill', 'var(--muted)').text(money2(d.price));
    svg.append('rect').attr('x', 0).attr('y', yy).attr('width', w).attr('height', rowH).style('fill', 'transparent')
      .on('pointerenter pointermove', (ev) => show(ev, d.n, [[null, t.dishHeads[1], money2(d.price)], ['var(--s3)', t.dishHeads[2], money2(d.costD)],
        ['var(--s1)', t.dishHeads[4], money2(d.profit)], [null, t.dishHeads[3], pct(d.costP)]]))
      .on('pointerleave', hide);
  });
}
// height that makes chart `id` end level with the already drawn chart `ref` in the same grid row
function fillTo(id, ref, min) {
  const a = document.getElementById(id), b = document.getElementById(ref);
  if (!a || !b || a.offsetParent === null) return min;
  a.replaceChildren();
  const same = Math.abs(a.closest('.card').getBoundingClientRect().top - b.closest('.card').getBoundingClientRect().top) < 2;
  return same ? Math.max(min, Math.round(b.getBoundingClientRect().bottom - a.getBoundingClientRect().top)) : min;
}
// donut: how many priced dishes are on target
function drawDishStatus(parts, pricedN, fullH = 300) {
  const t = T(), id = 'c-dish-status', el = document.getElementById(id);
  parts = parts.filter((p) => p.rows.length);
  const legendH = 24 + parts.length * 28;
  const size = Math.max(180, Math.min(el.clientWidth - 20, fullH - legendH - 40, 290)), H = Math.max(fullH, size + 8 + legendH);
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.dishStatusTitle);
  const all = d3.sum(parts, (p) => p.rows.length);
  const top0 = Math.max(4, (H - size - legendH) / 2);
  const r = size / 2, g = svg.append('g').attr('transform', `translate(${w / 2},${top0 + r})`);
  g.selectAll('path').data(d3.pie().sort(null).value((p) => p.rows.length).padAngle(0.015)(parts)).join('path')
    .attr('d', d3.arc().innerRadius(r * 0.62).outerRadius(r).cornerRadius(3)).style('fill', (d) => d.data.color)
    .on('pointerenter pointermove', (ev, d) => show(ev, d.data.n, [[d.data.color, t.dishWord, t.dishCount(d.data.rows.length)], [null, t.shareWord, pct(d.data.rows.length / all * 100)]]))
    .on('pointerleave', hide);
  const okN = parts[0] && parts[0].tone === 'good' ? parts[0].rows.length : 0;
  g.append('text').attr('class', 'ring-val').attr('text-anchor', 'middle').attr('y', 6).style('font-size', size > 240 ? '34px' : null).text(`${okN}/${pricedN}`);
  g.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('y', size > 240 ? 32 : 24).text(t.dishOnTargetWord);
  parts.forEach((p, i) => {
    const row = svg.append('g').attr('transform', `translate(${Math.max(0, w / 2 - 120)},${top0 + size + 30 + i * 28})`);
    row.append('rect').attr('y', -10).attr('width', 10).attr('height', 10).attr('rx', 2).style('fill', p.color);
    row.append('text').attr('class', 'lbl').attr('x', 18).style('fill', 'var(--ink)').text(p.n);
    const v = row.append('text').attr('class', 'val').attr('x', 240).attr('text-anchor', 'end').text(t.dishCount(p.rows.length));
    if (p.tone && p.rows.length) v.style('fill', `var(--${p.tone})`);
  });
}
// the dishes above target, worst first, as tiles: full name, food cost %, and how much cost to cut to reach target
function drawDishOver(rows, goal) {
  const t = T(), el = document.getElementById('c-dish-over');
  if (!rows.length) return emptyChart('c-dish-over', t.dishKpi.allGood);
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const grid = mk('ul', 'dish-tiles');
  rows.forEach((d) => {
    const li = mk('li', 'dish-tile');
    li.title = [d.n, `${t.dishHeads[1]} ${money2(d.price)} · ${t.dishHeads[2]} ${money2(d.costD)}`,
      ...d.items.slice().sort((a, b) => b.c - a.c).slice(0, 3).map((it) => `· ${it.n} ${money2(it.c)}`)].join('\n');
    li.append(mk('span', 'dt-name', d.n), mk('span', 'dt-pct', pct(d.costP)),
      mk('span', 'dt-gap', t.dishCut(money2(d.costD - d.price * goal / 100))),
      mk('span', 'dt-sub', `${money2(d.costD)} / ${money2(d.price)}`));
    grid.appendChild(li);
  });
  el.replaceChildren(grid);
}
// how the menu spreads across food cost bands of 5 points
function drawDishSpread(rows, goal, H = 260) {
  const t = T(), id = 'c-dish-spread';
  if (!rows.length) return emptyChart(id, t.dishNoPrices);
  const top = Math.max(goal + 10, 35), edges = d3.range(0, top, 5);
  const bins = edges.map((lo, i) => {
    const last = i === edges.length - 1;
    const rs = rows.filter((d) => d.costP > lo - (lo === 0 ? 1 : 0) && (last || d.costP <= lo + 5));
    const key = last ? `${lo}%+` : `${lo}–${lo + 5}%`;
    return { key, m: key, lo, rows: rs, v: rs.length };
  });
  const M = { t: 22, r: 8, b: 30, l: 30 };
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.dishSpreadTitle);
  const x = d3.scaleBand().domain(bins.map((b) => b.key)).range([M.l, w - M.r]).padding(0.22);
  const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.v) * 1.18 || 1]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => (Number.isInteger(v) ? String(v) : ''));
  bins.forEach((b) => {
    svg.append('text').attr('class', 'axis-lbl lbl').attr('x', x(b.key) + x.bandwidth() / 2).attr('y', H - 10).attr('text-anchor', 'middle').text(b.key);
    if (!b.v) return;
    svg.append('path').attr('d', barPath(x(b.key), y(b.v), x.bandwidth(), y(0))).style('fill', 'var(--s1)');
    label(svg, x(b.key) + x.bandwidth() / 2, y(b.v) - 6, String(b.v), b.lo + 5 <= goal ? 'good' : 'bad', { anchor: 'middle' });
  });
  const gx = x(bins.find((b) => b.lo === goal)?.key) - x.step() * x.paddingInner() / 2;
  if (gx) {
    svg.append('line').attr('x1', gx).attr('x2', gx).attr('y1', M.t - 8).attr('y2', H - M.b).style('stroke', 'var(--ink)').attr('stroke-dasharray', '4 3');
    svg.append('text').attr('class', 'lbl').attr('x', gx + 4).attr('y', M.t - 10).style('fill', 'var(--ink)').text(t.dishTargetLbl(goal));
  }
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  hitBand(svg, x, bins, M.t, H - M.t - M.b, (ev, b) => show(ev, t.dishBand(b.key), [[null, t.dishWord, t.dishCount(b.v)], ...b.rows.slice(0, 6).map((d) => [null, '· ' + d.n, pct(d.costP)])]), hide);
}

/* ---------- weekly budget (waiting for data) ---------- */
// Purchase budget from the P&L: average monthly FOOD sales this year (drinks left out) x target % = monthly budget.
// Purchases are recorded daily, so the monthly budget is spread over the days of each month (daily budget = monthly / days in month),
// and a week's budget is the sum of its days. Weeks start on Monday.
const daysIn = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const weekStart = (d) => { const s = new Date(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); s.setHours(0, 0, 0, 0); return s; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
function drawBudget() {
  const t = T(), b = t.bg, goal = C.purchaseTarget, y = YEARS[YEARS.length - 1];
  // food only: drink purchases (C.budgetExclude, e.g. Alcohol and Drinks) are taken out of cost of goods on this page
  const skip = new Set((C.budgetExclude || []).map(norm));
  const foodLines = LINES.filter((l) => l.s === 'COGS' && !skip.has(norm(l.n)));
  const rows = yearRows(y).map((r) => ({ ...r, cogs: d3.sum(foodLines, (l) => l.v[r.i]) }));
  if (!rows.length) return;
  const n = rows.length, sales = d3.sum(rows, (r) => r.food), cogs = d3.sum(rows, (r) => r.cogs);
  const avgM = sales / n, mBudget = avgM * goal / 100, cogsP = sales ? cogs / sales * 100 : 0, avgCogs = cogs / n;
  const dayBudget = (d) => mBudget / daysIn(d);
  const now = today0(), wk0 = weekStart(now);
  // the weeks of this month (Monday to Sunday, cut at the month's first and last day), each with the budget for its days
  const first = new Date(now.getFullYear(), now.getMonth(), 1), last = new Date(now.getFullYear(), now.getMonth(), daysIn(now));
  const weeks = []; for (let s0 = weekStart(first); s0 <= last; s0 = addDays(s0, 7)) {
    const a = s0 < first ? first : s0, z = addDays(s0, 6) > last ? last : addDays(s0, 6), days = Math.round((z - a) / 864e5) + 1;
    weeks.push({ a, z, days, v: dayBudget(now) * days, cur: +s0 === +wk0 });
  }
  const cur = weeks.find((w) => w.cur), wkDays = d3.range(cur.days).map((i) => addDays(cur.a, i)), wkBudget = cur.v;
  const period = t.period(rows.map((r) => r.m));
  const monthName = now.toLocaleDateString(t.htmlLang, { month: 'long', year: 'numeric' });
  const range = (a, z) => `${a.toLocaleDateString(t.htmlLang, { day: 'numeric', month: 'short' })} – ${z.toLocaleDateString(t.htmlLang, { day: 'numeric', month: 'short' })}`;
  kpiCards('kpis-budget', [
    { label: b.kAvg, value: money(avgM) },
    { label: b.kMonth(goal), value: money(mBudget) },
    { label: b.kWeek, value: money(wkBudget), note: range(cur.a, cur.z) },
    { label: b.kPct(goal), value: pct(cogsP), tone: toneOf(cogsP <= goal) }
  ], '');
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  // one line for the maths: average sales × target = monthly budget ÷ days = daily budget
  document.getElementById('bg-calc').replaceChildren(...b.formula(money(avgM), goal, money(mBudget), daysIn(now), money(dayBudget(now)))
    .map((p) => (Array.isArray(p) ? mk('b', '', p[0]) : document.createTextNode(p))));
  document.getElementById('bg-weeks-title').textContent = b.weeksTitle(monthName);
  // the month as one bar, a segment per week, as wide as its days
  document.getElementById('bg-weeks').replaceChildren(...weeks.map((w) => {
    const li = mk('li', w.cur ? 'cur' : ''); li.style.flexGrow = String(w.days);
    li.append(mk('span', 'w-range', range(w.a, w.z)), mk('span', 'w-val', money(w.v)), mk('span', 'w-days', w.cur ? b.thisWeek : b.daysWord(w.days))); return li;
  }));
  // budget shared out by this year's purchase mix
  const cats = foodLines.map((l) => ({ n: item(l.n), v: d3.sum(rows, (r) => l.v[r.i]) })).filter((c) => c.v / cogs >= 0.001).sort((a, b) => b.v - a.v);
  const tot = d3.sum(cats, (c) => c.v);
  cats.forEach((c) => { c.share = c.v / tot; });
  const bills = state.tabs.bills && state.tabs.bills.filter((x) => !skip.has(norm(x.cat)));
  const monthSpent = bills ? d3.sum(bills.filter((x) => x.date >= first && x.date <= last), (x) => x.amt) : null;
  drawBudgetNext(bills, wk0, dayBudget, cats, range);
  if (bills) drawBudgetWeek(bills, wkDays, dayBudget, wkBudget, cats, now, range(cur.a, cur.z), monthSpent, mBudget);
  else drawBudgetMock(wkDays, dayBudget, wkBudget, cats, now, range(cur.a, cur.z));
  document.querySelector('#budget .mock-badge').hidden = !!state.tabs.bills;
  document.querySelector('#budget .mock-card').classList.toggle('real', !!state.tabs.bills);
  listTable('t-bg-cat', [[b.cHeads[0], true], [b.cHeads[1]], [b.cHeads[2]], [b.cHeads[3]]], cats.map((c) => [c.n, pct(c.share * 100), [money(wkBudget * c.share), 'strong'], money(mBudget * c.share)])
    .concat([[b.total, '100%', [money(wkBudget), 'strong'], [money(mBudget), 'strong']]]), '');
  document.getElementById('bg-month-sub').textContent = b.monthSub(goal);
  drawBudgetMonths(rows, goal, fillTo('c-bg-month', 't-bg-cat', 300));
}
// next week's budget to hand the chef: the week's total and each category's share; last week's bills against last week's budget
function drawBudgetNext(bills, wk0, dayBudget, cats, range) {
  const t = T(), b = t.bg, mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const days = (s) => d3.range(7).map((i) => addDays(s, i)), weekBud = (s) => d3.sum(days(s), dayBudget);
  const n0 = addDays(wk0, 7), n1 = addDays(n0, 6), p0 = addDays(wk0, -7), p1 = addDays(p0, 6);
  const tot = weekBud(n0), shown = cats.filter((c) => c.share >= 0.02), rest = 1 - d3.sum(shown, (c) => c.share);
  const lines = shown.map((c) => ({ n: c.n, v: tot * c.share })).concat(rest > 0.001 ? [{ n: b.nxOther, v: tot * rest, other: true }] : []);
  document.getElementById('bg-next-sub').textContent = b.nxSub(range(n0, n1));
  // left: the total
  const left = mk('div'); left.append(mk('div', 'nx-total', money(tot)), mk('p', 'mk-note', b.nxPerDay(money(tot / 7))));
  // middle: each category for the week and a day
  const ul = mk('ul', 'nx-cats');
  const row = (cells) => { const li = mk('li'); cells.forEach(([txt, cls]) => li.appendChild(mk('span', cls || '', txt))); ul.appendChild(li); };
  row([['', 'head'], [b.nxWeekH, 'head r'], [b.nxPerDayH, 'head r']]);
  lines.forEach((l) => row([[l.n], [money(l.v), 'r strong'], [money(l.v / 7), 'r muted']]));
  // right: last week, spent against budget per category (from the bills)
  const right = mk('div');
  if (bills) {
    const pb = weekBud(p0), inW = bills.filter((x) => x.date >= p0 && x.date <= p1), by = d3.rollup(inW, (v) => d3.sum(v, (x) => x.amt), (x) => norm(x.cat));
    const ul2 = mk('ul', 'nx-cats'), row2 = (cells) => { const li = mk('li'); cells.forEach(([txt, cls]) => li.appendChild(mk('span', cls || '', txt))); ul2.appendChild(li); };
    const used = d3.sum(inW, (x) => x.amt);
    row2([[t.total, 'strong'], [money(used), 'r strong ' + (used > pb ? 'txt-bad' : 'txt-good')], [money(pb), 'r muted']]);
    shown.forEach((c) => { const u = by.get(norm(c.n)) || 0, bd = pb * c.share; row2([[c.n], [money(u), 'r ' + (u > bd ? 'txt-bad' : '')], [money(bd), 'r muted']]); });
    right.append(ul2, mk('p', 'mk-note', b.nxLastNote));
  }
  const col = (title, node) => { const d = mk('div', 'mk-col'); d.append(mk('h3', '', title), node); return d; };
  document.getElementById('bg-next').replaceChildren(col(b.nxTotal, left), col(b.nxCats, ul), ...(bills ? [col(b.nxLast(range(p0, p1)), right)] : []));
  // a plain text copy to send the chef
  const btn = document.getElementById('bg-copy');
  btn.textContent = t.bgCopy; btn.classList.remove('done');
  btn.onclick = async () => {
    const txt = [b.nxMsg(range(n0, n1), money(tot)), ...lines.map((l) => `• ${l.n}: ${money(l.v)}`)].join('\n');
    try { await navigator.clipboard.writeText(txt); } catch (e) { window.prompt('', txt); return; }
    btn.textContent = b.copied; btn.classList.add('done');
  };
}
// this week from the bills in the COGS tab: budget, spent and left; each day against the daily budget; each category against its share of the week
function drawBudgetWeek(bills, days, dayBudget, wkBudget, cats, now, rangeTxt, monthSpent, mBudget) {
  const t = T(), b = t.bg, today = Math.round((now - days[0]) / 864e5);
  const key = (d) => +d, inWeek = bills.filter((x) => x.date >= days[0] && x.date <= days[days.length - 1]);
  const spent = days.map((d) => d3.sum(inWeek.filter((x) => key(x.date) === key(d)), (x) => x.amt));
  const used = d3.sum(spent), left = wkBudget - used, daysLeft = Math.max(0, days.length - today - 1), perDay = daysLeft ? left / daysLeft : 0;
  document.getElementById('bg-mock-sub').textContent = b.realSub(rangeTxt);
  const el = document.getElementById('bg-mock');
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const sum = mk('div', 'mk-sum'), nums = mk('div', 'mk-nums');
  [[b.mBudget, money(wkBudget), ''], [b.mUsed, money(used), ''], [b.mLeft, money(left), left >= 0 ? 'txt-good' : 'txt-bad']].forEach(([l, v, c]) => {
    const d = mk('div', 'mk-num'); d.append(mk('span', 'mk-lbl', l), mk('span', 'mk-val ' + c, v)); nums.appendChild(d);
  });
  const bar = mk('div', 'mk-bar'); const fill = mk('span'); fill.style.width = Math.min(100, used / wkBudget * 100) + '%'; bar.appendChild(fill);
  const mark = mk('i', 'mk-today'); mark.style.left = (today + 0.5) / days.length * 100 + '%'; mark.title = b.paceMark; bar.appendChild(mark);
  sum.append(nums, bar, mk('p', 'mk-note', b.mUsedPct(pct(used / wkBudget * 100))));
  if (daysLeft) sum.append(mk('p', 'mk-note strong', b.mPerDay(daysLeft, money(Math.max(0, perDay)))));
  const mo = mk('p', 'mk-note'); mo.append(document.createTextNode(b.monthSoFar + ' '), mk('b', monthSpent > mBudget ? 'txt-bad' : '', money(monthSpent)), document.createTextNode(` / ${money(mBudget)}`));
  sum.append(mo);
  const chart = mk('div', 'mk-chart'); chart.id = 'c-bg-mock-days';
  // each category: spent this week against its share of the week's budget (share from this year's purchases in the P&L)
  const spentBy = d3.rollup(inWeek, (v) => d3.sum(v, (x) => x.amt), (x) => norm(x.cat));
  const rowsC = cats.map((c) => ({ n: c.n, bud: wkBudget * c.share, u: spentBy.get(norm(c.n)) || 0 }));
  // categories billed that the P&L does not have (no budget of their own)
  spentBy.forEach((u, k) => { if (!cats.some((c) => norm(c.n) === k)) rowsC.push({ n: inWeek.find((x) => norm(x.cat) === k).cat, bud: 0, u }); });
  const catBox = mk('ul', 'mk-cats');
  rowsC.filter((c) => c.bud >= wkBudget * 0.02 || c.u).forEach((c) => {
    const li = mk('li'), head = mk('div', 'mk-cat-head');
    head.append(mk('span', '', c.n), mk('span', c.u > c.bud ? 'txt-bad' : '', `${money(c.u)} / ${money(c.bud)}`));
    const cb = mk('div', 'mk-bar thin'), cf = mk('span'); cf.style.width = (c.bud ? Math.min(100, c.u / c.bud * 100) : 100) + '%'; cb.appendChild(cf);
    li.append(head, cb); catBox.appendChild(li);
  });
  const col = (title, node) => { const d = mk('div', 'mk-col'); d.append(mk('h3', '', title), node); return d; };
  el.replaceChildren(col(b.mColWeek, sum), col(b.mColDays, chart), col(b.mColCats, catBox));
  const H = 170, M = { t: 18, r: 4, b: 24, l: 36 };
  const data = days.map((d, i) => ({ m: String(i), d, v: spent[i], bud: dayBudget(d), bills: inWeek.filter((x) => key(x.date) === key(d)) }));
  const { svg, w, show, hide } = frame('c-bg-mock-days', H);
  const x = d3.scaleBand().domain(data.map((r) => r.m)).range([M.l, w - M.r]).padding(0.28);
  const yS = d3.scaleLinear().domain([0, d3.max(data, (r) => Math.max(r.v, r.bud)) * 1.25]).nice().range([H - M.b, M.t]);
  yAxis(svg, yS, M.l, w - M.r, axisMoney, 3);
  data.forEach((r, i) => {
    svg.append('text').attr('class', 'lbl').attr('x', x(r.m) + x.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle').style('fill', i === today ? 'var(--ink)' : null).style('font-weight', i === today ? 700 : null)
      .text(r.d.toLocaleDateString(t.htmlLang, { weekday: 'short' }));
    if (r.v) svg.append('path').attr('d', barPath(x(r.m), yS(r.v), x.bandwidth(), yS(0), 3)).style('fill', 'var(--s1)');
    svg.append('line').attr('x1', x(r.m) - 3).attr('x2', x(r.m) + x.bandwidth() + 3).attr('y1', yS(r.bud)).attr('y2', yS(r.bud)).style('stroke', 'var(--ink)').attr('stroke-dasharray', '4 3');
    if (r.v) label(svg, x(r.m) + x.bandwidth() / 2, Math.min(yS(r.v), yS(r.bud)) - 5, kShort(r.v), toneOf(r.v <= r.bud), { anchor: 'middle' });
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', yS(0)).attr('y2', yS(0));
  hitBand(svg, x, data, M.t, H - M.t - M.b, (ev, r) => show(ev, r.d.toLocaleDateString(t.htmlLang, { weekday: 'long', day: 'numeric', month: 'short' }),
    d3.rollups(r.bills, (v) => d3.sum(v, (x) => x.amt), (x) => x.cat).sort((a, c) => c[1] - a[1]).map(([n, v]) => [null, item(n), money(v)]).concat([['var(--s1)', b.mUsed, money(r.v)], [null, b.dayBudgetWord, money(r.bud)]])), hide);
}
// MOCKUP of the weekly tracker: sample spending until the purchases tab exists
function drawBudgetMock(days, dayBudget, wkBudget, cats, now, rangeTxt) {
  const t = T(), b = t.bg, today = Math.round((now - days[0]) / 864e5);
  const f = [1.3, 0.62, 1.42, 0.88, 0.55, 1.1, 0.4];
  const spent = days.map((d, i) => (i < today ? dayBudget(d) * f[i] : i === today ? dayBudget(d) * f[i] * 0.5 : 0));
  const used = d3.sum(spent), left = wkBudget - used, daysLeft = days.length - today, perDay = daysLeft ? left / daysLeft : 0;
  document.getElementById('bg-mock-sub').textContent = b.mockSub(rangeTxt);
  const el = document.getElementById('bg-mock');
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  // left: budget, used, left, progress
  const sum = mk('div', 'mk-sum');
  const nums = mk('div', 'mk-nums');
  [[b.mBudget, money(wkBudget), ''], [b.mUsed, money(used), ''], [b.mLeft, money(left), left >= 0 ? 'txt-good' : 'txt-bad']].forEach(([l, v, c]) => {
    const d = mk('div', 'mk-num'); d.append(mk('span', 'mk-lbl', l), mk('span', 'mk-val ' + c, v)); nums.appendChild(d);
  });
  const bar = mk('div', 'mk-bar'); const fill = mk('span'); fill.style.width = Math.min(100, used / wkBudget * 100) + '%'; bar.appendChild(fill);
  const mark = mk('i', 'mk-today'); mark.style.left = (today + 0.5) / days.length * 100 + '%'; mark.title = b.paceMark; bar.appendChild(mark);
  sum.append(nums, bar, mk('p', 'mk-note', b.mUsedPct(pct(used / wkBudget * 100))), mk('p', 'mk-note strong', b.mPerDay(daysLeft, money(perDay))));
  // middle: spending each day against the daily budget
  const chart = mk('div', 'mk-chart'); chart.id = 'c-bg-mock-days';
  // right: by category, used against each category's share of the week
  const catBox = mk('ul', 'mk-cats');
  const jit = [1.08, 0.82, 1.21, 0.7, 0.95];
  cats.slice(0, 5).forEach((c, i) => {
    const bud = wkBudget * c.share, u = used * c.share * jit[i];
    const li = mk('li'); const head = mk('div', 'mk-cat-head');
    head.append(mk('span', '', c.n), mk('span', u > bud ? 'txt-bad' : '', `${money(u)} / ${money(bud)}`));
    const cb = mk('div', 'mk-bar thin'); const cf = mk('span'); cf.style.width = Math.min(100, u / bud * 100) + '%'; cb.appendChild(cf);
    li.append(head, cb); catBox.appendChild(li);
  });
  const col = (title, node) => { const d = mk('div', 'mk-col'); d.append(mk('h3', '', title), node); return d; };
  el.replaceChildren(col(b.mColWeek, sum), col(b.mColDays, chart), col(b.mColCats, catBox));
  // daily columns
  const H = 170, M = { t: 18, r: 4, b: 24, l: 36 };
  const data = days.map((d, i) => ({ m: String(i), d, v: spent[i], bud: dayBudget(d), past: i <= today }));
  const { svg, w, show, hide } = frame('c-bg-mock-days', H);
  const x = d3.scaleBand().domain(data.map((r) => r.m)).range([M.l, w - M.r]).padding(0.28);
  const yS = d3.scaleLinear().domain([0, d3.max(data, (r) => Math.max(r.v, r.bud)) * 1.25]).nice().range([H - M.b, M.t]);
  yAxis(svg, yS, M.l, w - M.r, axisMoney, 3);
  data.forEach((r, i) => {
    svg.append('text').attr('class', 'lbl').attr('x', x(r.m) + x.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle').style('fill', i === today ? 'var(--ink)' : null).style('font-weight', i === today ? 700 : null)
      .text(r.d.toLocaleDateString(t.htmlLang, { weekday: 'short' }));
    if (r.v) svg.append('path').attr('d', barPath(x(r.m), yS(r.v), x.bandwidth(), yS(0), 3)).style('fill', 'var(--s1)');
    svg.append('line').attr('x1', x(r.m) - 3).attr('x2', x(r.m) + x.bandwidth() + 3).attr('y1', yS(r.bud)).attr('y2', yS(r.bud)).style('stroke', 'var(--ink)').attr('stroke-dasharray', '4 3');
    if (r.v) label(svg, x(r.m) + x.bandwidth() / 2, Math.min(yS(r.v), yS(r.bud)) - 5, money(r.v), toneOf(r.v <= r.bud), { anchor: 'middle' });
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', yS(0)).attr('y2', yS(0));
  hitBand(svg, x, data, M.t, H - M.t - M.b, (ev, r) => show(ev, r.d.toLocaleDateString(t.htmlLang, { weekday: 'long', day: 'numeric', month: 'short' }),
    [['var(--s1)', b.mUsed, money(r.v)], [null, b.dayBudgetWord, money(r.bud)]]), hide);
}
// each month: purchases as a bar, the budget (target % of that month's sales) as a dashed mark
function drawBudgetMonths(rows, goal, H = 300) {
  const t = T(), b = t.bg, id = 'c-bg-month', M = { t: 22, r: 8, b: 28, l: 48 };
  const data = rows.map((r) => ({ ...r, bud: r.food * goal / 100 }));
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.bgMonthTitle);
  const x = band(data, M, w, 0.3);
  const y = d3.scaleLinear().domain([0, d3.max(data, (r) => Math.max(r.cogs, r.bud)) * headroom(x.bandwidth())]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mShort, every(w, data.length));
  data.forEach((r) => {
    svg.append('path').attr('d', barPath(x(r.m), y(r.cogs), x.bandwidth(), y(0))).style('fill', 'var(--s1)');
    svg.append('line').attr('x1', x(r.m) - 4).attr('x2', x(r.m) + x.bandwidth() + 4).attr('y1', y(r.bud)).attr('y2', y(r.bud)).style('stroke', 'var(--ink)').style('stroke-width', 2).attr('stroke-dasharray', '5 3');
    barLabel(svg, x(r.m), x.bandwidth(), Math.min(y(r.cogs), y(r.bud)), kShort(r.cogs), toneOf(r.cogs <= r.bud));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  hitBand(svg, x, data, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [[null, t.food, money(r.food)], ['var(--s1)', b.actualM, money(r.cogs)],
    [null, b.budgetM(goal), money(r.bud)], [null, r.cogs > r.bud ? b.overBy : b.underBy, money(Math.abs(r.cogs - r.bud))]]), hide);
}

/* ---------- staff reimbursement & payment tracking ---------- */
const sumAmt = (rows) => d3.sum(rows, (r) => r.amt);
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const daysFrom = (a, b) => Math.round((b - a) / 864e5);
const fmtDate = (d) => (d ? d.toLocaleDateString(T().htmlLang, { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
const inYear = (d) => !!d && d.getFullYear() === +state.year;
function fillCols(id, cols) {
  document.getElementById(id).replaceChildren(...cols.map(([c, ex]) => {
    const tr = document.createElement('tr'); const a = document.createElement('td'); a.textContent = c; const b = document.createElement('td'); b.textContent = ex;
    tr.append(a, b); return tr;
  }));
}
// shows the setup card until the tab exists; returns the tab's rows or null
function tabOrSetup(page, data, cols) {
  document.getElementById(page + '-setup').hidden = !!data;
  document.getElementById(page + '-body').hidden = !data;
  if (!data) fillCols(page + '-cols', cols);
  return data;
}
// horizontal bars, largest first, top 8 plus "others"
// opt.fill: stretch rows to opt.height and bars to the full width
function hbars(id, items, color, label, tip, opt = {}) {
  const t = T();
  items = items.filter((o) => o.v > 0).sort((a, b) => b.v - a.v);
  if (!items.length) return emptyChart(id, t.noneThisYear(state.year));
  const lim = opt.limit || 8, top = items.slice(0, lim), rest = items.slice(lim);
  if (rest.length && !opt.noOthers) top.push({ n: t.others(rest.length), v: d3.sum(rest, (o) => o.v), rows: rest.flatMap((o) => o.rows), other: true });
  const rowH = opt.fill ? Math.max(32, Math.min(64, (opt.height || 0) / top.length)) : 32;
  const barH = opt.fill ? Math.max(10, Math.min(18, rowH - 26)) : 10;
  const H = top.length * rowH + 4, all = d3.sum(top, (o) => o.v);
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', label);
  const x = d3.scaleLinear().domain([0, d3.max(top, (o) => o.v)]).range([0, opt.fill ? w - 130 : w * 0.6]);
  top.forEach((o, i) => {
    const g = svg.append('g').attr('transform', `translate(0,${i * rowH})`);
    g.append('text').attr('class', 'lbl').attr('y', 11).style('fill', 'var(--ink)').text(o.n);
    g.append('rect').attr('y', 16).attr('height', barH).attr('rx', 3).attr('width', Math.max(3, x(o.v))).style('fill', o.other ? 'var(--prev)' : color)
      .on('pointerenter pointermove', (ev) => show(ev, o.n, tip(o))).on('pointerleave', hide);
    const fmt = opt.money || money;
    g.append('text').attr('class', 'val').attr('x', Math.max(3, x(o.v)) + 8).attr('y', 16 + barH / 2 + 4).text(opt.noShare ? fmt(o.v) : `${fmt(o.v)} · ${pct(o.v / all * 100)}`);
  });
}
const groupBy = (rows, key) => [...d3.group(rows, (r) => r[key])].map(([n, rs]) => ({ n, v: sumAmt(rs), rows: rs }));
function chip(text, kind) { const s = document.createElement('span'); s.className = 'chip ' + kind; s.textContent = text; return s; }
// heads: [label, alignLeft]; rows: arrays of cells, each a string, a Node, or [string, className]
function listTable(id, heads, rows, emptyMsg) {
  const table = document.getElementById(id);
  const thead = document.createElement('thead'), htr = document.createElement('tr');
  heads.forEach(([h, left]) => { const th = document.createElement('th'); th.textContent = h; if (left) th.className = 'l'; htr.appendChild(th); });
  thead.appendChild(htr);
  const tbody = document.createElement('tbody');
  if (!rows.length) {
    const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = heads.length; td.className = 'l empty-row'; td.textContent = emptyMsg;
    tr.appendChild(td); tbody.appendChild(tr);
  }
  rows.forEach((cells) => {
    const tr = document.createElement('tr');
    cells.forEach((c, k) => {
      const td = document.createElement('td');
      if (heads[k][1]) td.className = 'l';
      if (c instanceof Node) td.appendChild(c);
      else if (Array.isArray(c)) { if (c[0] instanceof Node) td.appendChild(c[0]); else td.textContent = c[0]; td.classList.add(...c[1].split(' ')); }
      else td.textContent = c;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.replaceChildren(thead, tbody);
}

// Staff reimbursement: what staff bought, and whether they have been paid back
function drawReimb() {
  const t = T(), k = t.reimbKpi;
  const all = tabOrSetup('reimburse', state.tabs.reimb, t.reimbCols);
  if (!all) return;
  const months = [...new Set(all.map((r) => d3.timeFormat('%Y-%m')(r.date)))].sort();
  if (state.reimbMonth && !months.includes(state.reimbMonth)) state.reimbMonth = null;
  const seg = document.getElementById('reimb-months');
  seg.replaceChildren(...[null, ...months].map((m) => {
    const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = m ? t.mLabel(m) : t.allWord;
    bt.setAttribute('aria-pressed', String(state.reimbMonth === m)); bt.addEventListener('click', () => { state.reimbMonth = m; drawReimb(); }); return bt;
  }));
  const data = state.reimbMonth ? all.filter((r) => d3.timeFormat('%Y-%m')(r.date) === state.reimbMonth) : all;
  const owed = data.filter((r) => r.status !== 'paid'), paid = data.filter((r) => r.status === 'paid');
  const staff = groupBy(data, 'staff').sort((a, b) => b.v - a.v), spent = sumAmt(data);
  kpiCards('kpis-reimburse', [
    { label: k.spent, value: money(spent), note: k.count(data.length) },
    { label: k.owed, value: money(sumAmt(owed)), tone: owed.length ? 'bad' : 'good', note: owed.length ? k.count(owed.length) : '' },
    { label: k.paidBack, value: money(sumAmt(paid)), note: k.count(paid.length) },
    { label: t.reimbTopBuyer, value: staff[0] ? staff[0].n : '—', note: staff[0] ? money(staff[0].v) : '' }
  ], '');
  // one colour per category, the same in the tiles and the treemap
  const cats = groupBy(data, 'cat').sort((a, b) => b.v - a.v);
  const cols = d3.quantize(d3.interpolateRgb(cssVar('--s1'), cssVar('--s4')), Math.max(2, cats.length));
  const color = new Map(cats.map((c, i) => [c.n, cols[i]]));
  document.getElementById('reimb-legend').replaceChildren(...cats.map((c) => {
    const li = document.createElement('li'), sw = document.createElement('i'); sw.className = 'sw'; sw.style.background = color.get(c.n);
    li.append(sw, document.createTextNode(c.n)); return li;
  }));
  drawReimbPeople(staff, cats, color);
  drawReimbChecks(data);
  // treemap and stores side by side, the same height
  drawReimbTree(cats, color, 320);
  drawReimbStores(data, 320);
  const cA = document.getElementById('c-reimb-cat').closest('.card'), cB = document.getElementById('c-reimb-store').closest('.card');
  if (cA.getBoundingClientRect().top === cB.getBoundingClientRect().top) {
    const d = cA.offsetHeight - cB.offsetHeight;
    if (d > 0) drawReimbStores(data, 320 + d); else if (d < 0) drawReimbTree(cats, color, 320 - d);
  }
}
const elx = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
// one tile per staff member: total, a bar split by category, and whether they have been paid back
function drawReimbPeople(staff, cats, color) {
  const t = T(), now = today0(), ul = document.getElementById('c-reimb-people');
  if (!staff.length) { ul.replaceChildren(elx('li', 'sub', t.reimbNone)); return; }
  ul.replaceChildren(...staff.map((s) => {
    const owe = s.rows.filter((r) => r.status !== 'paid'), oweAmt = sumAmt(owe), noInv = s.rows.filter((r) => !r.hasInv);
    const li = elx('li', 'staff-tile' + (owe.length ? ' st-bad' : ''));
    const head = elx('div', 'st-head');
    head.append(elx('span', 'st-av', s.n.trim().charAt(0).toUpperCase()), elx('span', 'st-name', s.n), elx('span', 'st-n', t.reimbKpi.count(s.rows.length)));
    const bar = elx('div', 'st-bar');
    const mine = cats.map((c) => ({ c, v: d3.sum(s.rows.filter((r) => r.cat === c.n), (r) => r.amt) })).filter((o) => o.v > 0);
    mine.forEach((o) => { const seg = elx('span'); seg.style.flex = String(o.v); seg.style.background = color.get(o.c.n); seg.title = `${o.c.n} · ${money(o.v)} · ${pct(o.v / s.v * 100)}`; bar.appendChild(seg); });
    const top = mine.slice().sort((a, b) => b.v - a.v)[0];
    const status = elx('p', 'st-status ' + (owe.length ? 'txt-bad' : 'txt-good'), owe.length ? `${t.reimbOwedLine(money(oweAmt))} · ${t.reimbOldest(daysFrom(d3.min(owe, (r) => r.date), now))}` : '✓ ' + t.reimbAllPaidBack);
    li.append(head, elx('p', 'st-total', money(s.v)), bar, elx('p', 'st-mostly', top ? t.reimbMostly(top.c.n, pct(top.v / s.v * 100)) : ''), status);
    if (noInv.length) li.appendChild(elx('p', 'st-warn txt-bad', t.reimbNoReceipt(noInv.length)));
    return li;
  }));
}
// what was bought: a treemap, one block per category split into its items
function drawReimbTree(cats, color, H = 320) {
  const t = T(), id = 'c-reimb-cat', all = d3.sum(cats, (c) => c.v);
  if (!all) return emptyChart(id, t.reimbNone);
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.reimbCatTitle);
  // one block per category (费用类型), biggest first
  const root = d3.hierarchy({ children: cats.map((c) => ({ n: c.n, v: c.v, rows: c.rows })) }).sum((d) => (d.children ? 0 : d.v)).sort((a, b) => b.value - a.value);
  d3.treemap().size([w, H]).paddingInner(3).round(true)(root);
  const ink = (c) => (d3.hsl(c).l > 0.6 ? '#0b2545' : '#ffffff');
  root.leaves().forEach((l) => {
    const c = color.get(l.data.n), fg = ink(c), lw = l.x1 - l.x0, lh = l.y1 - l.y0;
    svg.append('rect').attr('x', l.x0).attr('y', l.y0).attr('width', lw).attr('height', lh).attr('rx', 6).style('fill', c)
      .on('pointerenter pointermove', (ev) => show(ev, l.data.n, [[c, t.total, money(l.data.v)], [null, t.shareWord, pct(l.data.v / all * 100)], [null, t.reimbItemsWord, t.reimbKpi.count(l.data.rows.length)]]))
      .on('pointerleave', hide);
    if (lw < 60 || lh < 34) return;
    const tx = svg.append('text').attr('x', l.x0 + 10).attr('y', l.y0 + 20).style('fill', fg).style('pointer-events', 'none');
    tx.append('tspan').style('font-size', '13px').style('font-weight', 700).text(clip(l.data.n, Math.floor((lw - 16) / 7)));
    tx.append('tspan').attr('x', l.x0 + 10).attr('dy', 18).style('font-size', '12px').text(lw >= 130 ? `${money(l.data.v)} · ${pct(l.data.v / all * 100)}` : money(l.data.v));
  });
}
const clip = (s, n) => s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s;
// top 5 stores by amount, as columns
function drawReimbStores(data, H = 300) {
  const t = T(), id = 'c-reimb-store', all = sumAmt(data);
  const rows = groupBy(data, 'store').filter((o) => o.v > 0).sort((a, b) => b.v - a.v).slice(0, 5).map((o) => ({ ...o, m: o.n }));
  if (!rows.length) return emptyChart(id, t.reimbNone);
  const M = { t: 26, r: 8, b: 44, l: 48 };
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.reimbStoreTitle);
  const x = d3.scaleBand().domain(rows.map((r) => r.m)).range([M.l, w - M.r]).padding(0.32);
  const y = d3.scaleLinear().domain([0, rows[0].v * 1.15]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  // store names under the columns, wrapped onto two lines when long
  const wrap = (txt, max) => { const words = txt.split(' '), out = ['']; words.forEach((wd) => { const cur = out[out.length - 1]; if (cur && (cur + ' ' + wd).length > max && out.length < 2) out.push(wd); else out[out.length - 1] = cur ? cur + ' ' + wd : wd; }); return out; };
  rows.forEach((r) => {
    svg.append('path').attr('d', barPath(x(r.m), y(r.v), x.bandwidth(), y(0))).style('fill', 'var(--s1)');
    label(svg, x(r.m) + x.bandwidth() / 2, y(r.v) - 6, money(r.v), null, { anchor: 'middle' });
    const tx = svg.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').style('fill', 'var(--ink)');
    wrap(r.n, Math.max(8, Math.floor(x.step() / 7))).forEach((ln, i) => tx.append('tspan').attr('x', x(r.m) + x.bandwidth() / 2).attr('y', H - M.b + 16 + i * 14).text(ln));
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, r.n, [['var(--s1)', t.total, money(r.v)], [null, t.shareWord, pct(r.v / all * 100)], [null, t.reimbItemsWord, t.reimbKpi.count(r.rows.length)],
    ...r.rows.slice().sort((a, b) => b.amt - a.amt).slice(0, 3).map((o) => [null, '· ' + (o.item || '—'), money(o.amt)])]), hide);
}
// payback and paperwork: three rings, each with a traffic-light status
function drawReimbChecks(data) {
  const t = T(), paid = data.filter((r) => r.status === 'paid'), owed = data.filter((r) => r.status !== 'paid');
  const noInv = data.filter((r) => !r.hasInv), confAsk = paid.filter((r) => r.conf !== 'na'), noConf = paid.filter((r) => r.conf === 'notSent');
  const all = sumAmt(data);
  const items = [
    { n: t.ringPaid, share: all ? sumAmt(paid) / all * 100 : 100, of: t.ringOfMoney(money(sumAmt(paid)), money(all)), todo: owed, todoTxt: t.reimbTodoPay },
    { n: t.ringInv, share: data.length ? (data.length - noInv.length) / data.length * 100 : 100, of: t.ringOfItems(data.length - noInv.length, data.length), todo: noInv, todoTxt: t.ckMissing },
    { n: t.ringConf, share: confAsk.length ? (confAsk.length - noConf.length) / confAsk.length * 100 : 100, of: t.ringOfItems(confAsk.length - noConf.length, confAsk.length), todo: noConf, todoTxt: t.ckNotSent }
  ];
  document.getElementById('c-reimb-checks').replaceChildren(...items.map((it) => {
    const level = !it.todo.length ? 'good' : it.share >= 80 ? 'warn' : 'bad';
    const li = elx('li', 'cr cr-' + level), size = 96, r = size / 2;
    const svg = d3.select(li).append('svg').attr('viewBox', `0 0 ${size} ${size}`).attr('width', size).attr('height', size).attr('aria-hidden', 'true');
    const g = svg.append('g').attr('transform', `translate(${r},${r})`), arc = d3.arc().innerRadius(r * 0.76).outerRadius(r).cornerRadius(3);
    g.append('path').attr('d', arc({ startAngle: 0, endAngle: Math.PI * 2 })).style('fill', 'var(--line)');
    g.append('path').attr('d', arc({ startAngle: 0, endAngle: Math.PI * 2 * Math.min(100, it.share) / 100 })).style('fill', 'var(--s1)');
    g.append('text').attr('text-anchor', 'middle').attr('y', 6).attr('class', 'cr-pct').text(d3.format('.0f')(Math.floor(it.share)) + '%');
    const body = elx('div', 'cr-body');
    body.append(elx('p', 'cr-name', it.n), elx('p', 'cr-of', it.of));
    const row = elx('p', 'cr-row'); row.append(elx('span', 'ck-badge', t.ckLevel[level]), elx('span', 'cr-todo', level === 'good' ? t.paperAllDone : `${it.todoTxt(it.todo.length)} · ${money(sumAmt(it.todo))}`));
    body.appendChild(row); li.appendChild(body);
    return li;
  }));
}

function drawPayments() {
  const t = T(), k = t.payKpi;
  const data = tabOrSetup('payments', state.tabs.pay, t.payCols);
  if (!data) return;
  const now = today0(), yr = now.getFullYear();
  const thisMonth = (d) => !!d && d.getFullYear() === yr && d.getMonth() === now.getMonth();
  const unpaid = data.filter((r) => r.status === 'unpaid').map((r) => ({ ...r, left: r.due ? daysFrom(now, r.due) : null }));
  const overdue = unpaid.filter((r) => r.left !== null && r.left < 0);
  // a paid bill with no payment date is counted on its deadline
  const paid = data.filter((r) => r.status === 'paid').map((r) => ({ ...r, paid: r.paid || r.due })).filter((r) => r.paid);
  const paidY = paid.filter((r) => r.paid.getFullYear() === yr), paidM = paid.filter((r) => thisMonth(r.paid));
  const noInv = data.filter((r) => !r.hasInv);
  const noConf = paid.filter((r) => r.conf === 'notSent');
  kpiCards('kpis-payments', [
    { label: k.waiting, value: money(sumAmt(unpaid)), note: k.count(unpaid.length) },
    { label: k.overdue, value: money(sumAmt(overdue)), tone: overdue.length ? 'bad' : 'good', note: overdue.length ? k.count(overdue.length) : '' },
    { label: k.paidMonth(now.toLocaleDateString(t.htmlLang, { month: 'long', year: 'numeric' })), value: money(sumAmt(paidM)), note: k.count(paidM.length) },
    { label: k.paid(yr), value: money(sumAmt(paidY)), note: k.count(paidY.length) },
    { label: k.noInvoice, value: String(noInv.length), tone: noInv.length ? 'bad' : 'good', note: noInv.length ? money(sumAmt(noInv)) : '' },
    { label: k.noConfirm, value: String(noConf.length), tone: noConf.length ? 'bad' : 'good', note: noConf.length ? money(sumAmt(noConf)) : '' }
  ], '');
  // the tracking period runs from the first month with a payment to this month
  const first = d3.min(paid, (r) => r.paid) || now;
  const start = new Date(first.getFullYear(), first.getMonth(), 1);
  document.getElementById('pay-period').textContent = t.payPeriod(fmtMonth(start), fmtMonth(now));
  const inPeriod = paid.filter((r) => r.paid >= start && r.paid <= endOfMonth(now));
  drawPayMonths(inPeriod, start, now);
  drawPayWeeks(inPeriod, start, now);
  drawUrgency([
    { n: t.bOverdue, rows: overdue, color: 'var(--s1)', tone: 'bad' },
    { n: t.bWeek, rows: unpaid.filter((r) => r.left !== null && r.left >= 0 && r.left <= 7), color: 'var(--s2)', tone: 'warn' },
    { n: t.bLater, rows: unpaid.filter((r) => r.left !== null && r.left > 7), color: 'var(--s3)' },
    { n: t.bNoDate, rows: unpaid.filter((r) => r.left === null), color: 'var(--s4)' }
  ].map((b) => ({ ...b, v: sumAmt(b.rows) })));
  drawChecklist([
    { n: t.ckInvoice, sub: t.ckInvoiceSub(data.length), todo: noInv, done: data.length - noInv.length, total: data.length, todoTxt: t.ckMissing },
    { n: t.ckConfirm, sub: t.ckConfirmSub(paid.filter((r) => r.conf !== 'na').length), todo: noConf, done: paid.filter((r) => r.conf === 'sent').length,
      total: paid.filter((r) => r.conf !== 'na').length, todoTxt: t.ckNotSent, note: t.ckNa(paid.filter((r) => r.conf === 'na').length) },
    { n: t.ckOverdue, sub: t.ckOverdueSub(unpaid.length), todo: overdue, done: unpaid.length - overdue.length, total: unpaid.length, todoTxt: t.ckLate }
  ]);
  // stretch the payee bars to the height of the tallest card beside it
  const rowHeight = Math.max(document.getElementById('c-pay-bucket').offsetHeight, document.getElementById('c-pay-paper').offsetHeight);
  hbars('c-pay-payee', groupBy(unpaid, 'payee'), 'var(--s1)', t.payPayeeTitle, (o) => [[null, t.total, money(o.v)], [null, t.billsWord, t.payKpi.count(o.rows.length)],
    [null, t.nextDue, fmtDate(d3.min(o.rows, (r) => r.due))]], { fill: true, height: rowHeight });
}
const fmtMonth = (d) => d.toLocaleDateString(T().htmlLang, { month: 'short', year: 'numeric' });
const endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59);
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// bars: amount paid each month of the tracking period
function drawPayMonths(paid, start, now) {
  const t = T(), H = 280, M = { t: 18, r: 8, b: 28, l: 48 };
  const months = [];
  for (let d = new Date(start); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(monthKey(d));
  const rows = months.map((m) => { const rs = paid.filter((r) => monthKey(r.paid) === m); return { m, v: sumAmt(rs), n: rs.length }; });
  if (!d3.sum(rows, (r) => r.v)) return emptyChart('c-pay-month', t.noneThisYear(now.getFullYear()));
  const { svg, w, show, hide } = frame('c-pay-month', H);
  svg.attr('aria-label', t.payMonthTitle);
  const x = band(rows, M, w, rows.length < 5 ? 0.42 : 0.28);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.v) * headroom(x.bandwidth())]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, (m) => t.mLabel(m), 1);
  rows.forEach((r) => {
    if (r.v > 0) svg.append('path').attr('d', barPath(x(r.m), y(r.v), x.bandwidth(), y(0))).style('fill', 'var(--s1)');
    barLabel(svg, x(r.m), x.bandwidth(), y(Math.max(0, r.v)), r.v ? moneyK(r.v) : '$0');
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [['var(--s1)', t.stPaid, money(r.v)], [null, t.billsWord, t.payKpi.count(r.n)]]), hide);
}

// area line: amount paid each week (weeks start on Monday)
function drawPayWeeks(paid, start, now) {
  const t = T(), H = 280, M = { t: 26, r: 22, b: 28, l: 48 };
  const monday = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const weeks = [];
  for (let d = monday(start); d <= now; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) weeks.push(d);
  const rows = weeks.map((wk) => {
    const end = new Date(wk.getFullYear(), wk.getMonth(), wk.getDate() + 7);
    const rs = paid.filter((r) => r.paid >= wk && r.paid < end);
    return { wk, v: sumAmt(rs), n: rs.length };
  });
  if (rows.length < 2) return emptyChart('c-pay-week', t.noneThisYear(now.getFullYear()));
  const { svg, w, show, hide } = frame('c-pay-week', H);
  svg.attr('aria-label', t.payWeekTitle);
  const x = d3.scaleTime().domain(d3.extent(rows, (r) => r.wk)).range([M.l + 8, w - M.r]);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.v) * 1.18 || 1]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  // the first week is labelled from the start of the period (e.g. Oct 1 rather than Sep 28)
  const fmtWk = (d) => (d < start ? start : d).toLocaleDateString(t.htmlLang, { month: 'short', day: 'numeric' });
  const step = every(w, rows.length * 1.4);
  svg.append('g').attr('transform', `translate(0,${H - M.b})`)
    .call(d3.axisBottom(x).tickValues(rows.filter((r, i) => i % step === 0).map((r) => r.wk)).tickSize(0).tickPadding(8).tickFormat(fmtWk))
    .call((g) => g.select('.domain').remove());
  svg.append('path').datum(rows).attr('d', d3.area().x((r) => x(r.wk)).y0(y(0)).y1((r) => y(r.v)).curve(d3.curveMonotoneX))
    .style('fill', 'var(--s2)').style('fill-opacity', 0.16);
  svg.append('path').datum(rows).attr('d', d3.line().x((r) => x(r.wk)).y((r) => y(r.v)).curve(d3.curveMonotoneX))
    .style('fill', 'none').style('stroke', 'var(--s1)').attr('stroke-width', 2);
  svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', (r) => x(r.wk)).attr('cy', (r) => y(r.v)).attr('r', 3.5)
    .style('fill', 'var(--s1)').style('stroke', 'var(--surface)').attr('stroke-width', 1.5);
  const gap = rows.length > 1 ? x(rows[1].wk) - x(rows[0].wk) : 99;
  rows.forEach((r, i) => { if (gap >= 34 || i % 2 === 0 || i === rows.length - 1) label(svg, x(r.wk), y(r.v) - 10, kShort(r.v)); });
  const avg = d3.mean(rows, (r) => r.v);
  svg.append('line').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(avg)).attr('y2', y(avg)).style('stroke', 'var(--muted)').attr('stroke-dasharray', '3 3');
  svg.append('text').attr('class', 'lbl').attr('x', M.l + 4).attr('y', y(avg) - 5).attr('text-anchor', 'start').text(t.weekAvg(kShort(avg)));
  const cross = svg.append('line').attr('y1', M.t).attr('y2', H - M.b).style('stroke', 'var(--axis)').style('visibility', 'hidden');
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', M.t).attr('height', H - M.t - M.b).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const r = rows.reduce((a, b) => (Math.abs(x(b.wk) - px) < Math.abs(x(a.wk) - px) ? b : a));
      cross.attr('x1', x(r.wk)).attr('x2', x(r.wk)).style('visibility', 'visible');
      show(ev, t.weekOf(fmtWk(r.wk)), [['var(--s1)', t.stPaid, money(r.v)], [null, t.billsWord, t.payKpi.count(r.n)]]);
    })
    .on('pointerleave', () => { cross.style('visibility', 'hidden'); hide(); });
}

// donut: what is waiting to be paid, split by urgency; total in the middle
function drawUrgency(parts) {
  const t = T(), el = document.getElementById('c-pay-bucket');
  const all = d3.sum(parts, (p) => p.v);
  if (!all) return emptyChart('c-pay-bucket', t.payNoneOpen);
  const size = Math.min(210, el.clientWidth), H = size + 8 + parts.length * 26;
  const { svg, w, show, hide } = frame('c-pay-bucket', H);
  svg.attr('aria-label', t.payBucketTitle);
  const r = size / 2, g = svg.append('g').attr('transform', `translate(${w / 2},${r + 4})`);
  const pie = d3.pie().sort(null).value((p) => p.v).padAngle(0.012);
  g.selectAll('path').data(pie(parts)).join('path').attr('d', d3.arc().innerRadius(r * 0.62).outerRadius(r).cornerRadius(3))
    .style('fill', (d) => d.data.color)
    .on('pointerenter pointermove', (ev, d) => show(ev, d.data.n, [[d.data.color, t.total, money(d.data.v)], [null, t.billsWord, t.payKpi.count(d.data.rows.length)], [null, t.shareWord, pct(d.data.v / all * 100)]]))
    .on('pointerleave', hide);
  g.append('text').attr('class', 'ring-val').attr('text-anchor', 'middle').attr('y', 4).text(moneyK(all));
  g.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('y', 24).text(t.payKpi.waiting);
  parts.forEach((p, i) => {
    const yy = size + 26 + i * 26, row = svg.append('g').attr('transform', `translate(${Math.max(0, w / 2 - 130)},${yy})`);
    row.append('rect').attr('y', -10).attr('width', 10).attr('height', 10).attr('rx', 2).style('fill', p.color);
    row.append('text').attr('class', 'lbl').attr('x', 18).style('fill', 'var(--ink)').text(`${p.n} (${p.rows.length})`);
    const v = row.append('text').attr('class', 'val').attr('x', 260).attr('text-anchor', 'end').text(money(p.v));
    if (p.v && p.tone) v.style('fill', `var(--${p.tone})`);
  });
}

// checklist as traffic lights: done (100%), nearly there (80%+), needs follow-up (below 80%)
function drawChecklist(items) {
  const t = T(), el = document.getElementById('c-pay-paper');
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const ul = mk('ul', 'checklist');
  items.forEach((it) => {
    const share = it.total ? it.done / it.total * 100 : 100;
    const level = !it.todo.length ? 'good' : share >= 80 ? 'warn' : 'bad';
    const li = mk('li', 'ck-' + level);
    li.appendChild(mk('span', 'ck-light'));
    const body = mk('div', 'ck-body');
    body.appendChild(mk('div', 'ck-name', it.n));
    const row = mk('div', 'ck-row');
    row.append(mk('span', 'ck-pct', d3.format('.0f')(share) + '%'), mk('span', 'ck-badge', t.ckLevel[level]));
    row.appendChild(mk('span', 'ck-todo', level === 'good' ? t.paperAllDone : `${it.todoTxt(it.todo.length)} · ${money(sumAmt(it.todo))}`));
    body.appendChild(row);
    body.appendChild(mk('p', 'ck-sub', `${it.sub} · ${t.ckDone(it.done, it.total)}`));
    if (it.note) body.appendChild(mk('p', 'ck-sub', it.note));
    li.appendChild(body);
    ul.appendChild(li);
  });
  el.replaceChildren(ul);
}

// Ren Robot revenue: invoices by month and what has been collected
function drawRobot() {
  const t = T(), k = t.robKpi;
  const all = tabOrSetup('robot', state.tabs.robot, t.robotCols);
  if (!all) return;
  const years = [...new Set(all.map((r) => String(r.date.getFullYear())))].sort();
  if (!state.robotYear || !years.includes(state.robotYear)) state.robotYear = years[years.length - 1];
  const seg = document.getElementById('robot-years');
  seg.style.display = years.length < 2 ? 'none' : '';
  seg.replaceChildren(...years.map((y) => {
    const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = y;
    bt.setAttribute('aria-pressed', String(state.robotYear === y)); bt.addEventListener('click', () => { state.robotYear = y; drawRobot(); }); return bt;
  }));
  const inYear = all.filter((r) => String(r.date.getFullYear()) === state.robotYear);
  const voided = inYear.filter((r) => r.void), live = inYear.filter((r) => !r.void);
  const paid = live.filter((r) => r.status === 'paid'), open = live.filter((r) => r.status !== 'paid');
  const now = today0(), rev = d3.sum(live, (r) => r.sub);
  const oldest = open.length ? d3.max(open, (r) => daysFrom(r.date, now)) : 0;
  kpiCards('kpis-robot', [
    { label: k.revenue(state.robotYear), value: money(rev), note: k.exTax },
    { label: k.invoices, value: String(live.length), note: voided.length ? k.voided(voided.length) : '' },
    { label: k.collected, value: money(sumAmt(paid)), tone: 'good', note: k.count(paid.length) },
    { label: k.open, value: money(sumAmt(open)), tone: open.length ? 'bad' : 'good', note: open.length ? k.count(open.length) : '' }
  ], '');
  drawRobotCollect(live, open, paid, now);
  drawRobotMonths(live, now, fillTo('c-rob-month', 'c-rob-collect', 300));
}
// revenue (before tax) by invoice month, collected and still open stacked
function drawRobotMonths(live, now, H = 300) {
  const t = T(), id = 'c-rob-month', M = { t: 24, r: 8, b: 28, l: 52 };
  if (!live.length) return emptyChart(id, t.reimbNone);
  const y0 = +state.robotYear, first = d3.min(live, (r) => r.date.getMonth());
  const lastM = y0 === now.getFullYear() ? now.getMonth() : Math.max(11, d3.max(live, (r) => r.date.getMonth()));
  const rows = d3.range(first, lastM + 1).map((mi) => {
    const rs = live.filter((r) => r.date.getMonth() === mi);
    const paid = d3.sum(rs.filter((r) => r.status === 'paid'), (r) => r.sub), open = d3.sum(rs.filter((r) => r.status !== 'paid'), (r) => r.sub);
    return { m: `${y0}-${String(mi + 1).padStart(2, '0')}`, paid, open, v: paid + open, n: rs.length };
  });
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', t.robMonthTitle);
  const x = band(rows, M, w, 0.3);
  const y = d3.scaleLinear().domain([0, (d3.max(rows, (r) => r.v) || 1) * 1.15]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  xAxis(svg, x, H - M.b, t.mShort, every(w, rows.length));
  rows.forEach((r) => {
    if (r.paid) svg.append('rect').attr('x', x(r.m)).attr('y', y(r.paid)).attr('width', x.bandwidth()).attr('height', y(0) - y(r.paid)).style('fill', 'var(--s1)');
    if (r.open) svg.append('path').attr('d', barPath(x(r.m), y(r.v), x.bandwidth(), y(r.paid))).style('fill', 'var(--s3)');
    else if (r.paid) svg.append('path').attr('d', barPath(x(r.m), y(r.paid), x.bandwidth(), y(0))).style('fill', 'var(--s1)');
    if (r.v) label(svg, x(r.m) + x.bandwidth() / 2, y(r.v) - 6, x.bandwidth() < 40 ? kShort(r.v) : moneyK(r.v), null, { anchor: 'middle' });
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  trendLine(svg, x, y, rows, (r) => r.v);
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [['var(--s1)', t.robPaidWord, money(r.paid)], ['var(--s3)', t.robOpenWord, money(r.open)], [null, t.total, money(r.v)], [null, t.robInvWord, String(r.n)]]), hide);
}
// how much has been collected: a ring, and the unpaid invoices oldest first
function drawRobotCollect(live, open, paid, now) {
  const t = T(), el = document.getElementById('c-rob-collect'), all = sumAmt(live), got = sumAmt(paid);
  const share = all ? got / all * 100 : 100;
  const size = 250, r = size / 2;
  const top = elx('div', 'rc-top'), ring = elx('div', 'rc-ring');
  const svg = d3.select(ring).append('svg').attr('viewBox', `0 0 ${size} ${size}`).attr('width', size).attr('height', size).attr('role', 'img').attr('aria-label', t.robCollectTitle);
  const g = svg.append('g').attr('transform', `translate(${r},${r})`), arc = d3.arc().innerRadius(r * 0.78).outerRadius(r).cornerRadius(5);
  g.append('path').attr('d', arc({ startAngle: 0, endAngle: Math.PI * 2 })).style('fill', 'var(--line)');
  g.append('path').attr('d', arc({ startAngle: 0, endAngle: Math.PI * 2 * share / 100 })).style('fill', 'var(--s1)');
  g.append('text').attr('class', 'ring-val').attr('text-anchor', 'middle').attr('y', 8).style('font-size', '40px').style('fill', open.length ? 'var(--bad)' : 'var(--good)').text(d3.format('.0f')(Math.floor(share)) + '%');
  g.append('text').attr('class', 'lbl').attr('text-anchor', 'middle').attr('y', 34).style('font-size', '14px').text(t.robCollectedWord);
  const dl = elx('dl', 'rc-sum');
  [[t.robBilled, money(all), ''], [t.robPaidWord, money(got), 'txt-good'], [t.robOpenWord, money(all - got), open.length ? 'txt-bad' : 'txt-good']].forEach(([a, b, c]) => { dl.append(elx('dt', '', a), elx('dd', c, b)); });
  top.append(dl);
  const list = elx('ul', 'rc-list');
  if (!open.length) list.appendChild(elx('li', 'rc-none txt-good', '✓ ' + t.robAllPaid));
  open.slice().sort((a, b) => a.date - b.date).slice(0, 6).forEach((r) => {
    const li = elx('li'), d = daysFrom(r.date, now);
    const left = elx('div', 'rc-l'); left.append(elx('span', 'rc-cust', r.cust), elx('span', 'rc-meta', `${r.no} · ${fmtDate(r.date)}`));
    const right = elx('div', 'rc-r'); right.append(elx('span', 'rc-amt txt-bad', money(r.amt)), elx('span', 'rc-meta', t.robDays(d)));
    li.append(left, right); list.appendChild(li);
  });
  if (open.length > 6) list.appendChild(elx('li', 'rc-more', t.robMore(open.length - 6)));
  // ring on the left, totals and the waiting list on the right
  const right = elx('div', 'rc-right'); right.append(top, elx('p', 'rc-head', t.robWaiting), list);
  el.replaceChildren(ring, right);
}
/* ---------- Food cost check: what the recipes say the food sold should have cost, against what was bought ---------- */
// name key for matching POS names with recipe names: lower case, letters and digits only, a few spellings made the same
const dkey = (s) => norm(s).replace(/&/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\bpao\b/g, 'pow').replace(/\bflavors?\b/g, 'flavours').replace(/\bprawns\b/g, 'prawn').trim();
const PROTEIN = /^(chicken|tofu|prawns?|pork|beef|shrimp|seafood|fish)$/i;
// vegetarian choices: never the meat recipe, even when the dish has one
const VEG = /^(veggie|vegan|vegetarian|tofu & veggie|vegetable)$/i;
function matchSales(items, recipes) {
  const book = new Map(recipes.map((r) => [dkey(r.n), r]));
  // dishAlias values are a recipe name, or [recipe name, how many recipe portions one sale is]
  const alias = new Map(Object.entries(C.dishAlias || {}).map(([a, b]) => [dkey(a), [].concat(b)]));
  const named = (n) => { const a = alias.get(dkey(n)); return a ? dkey(a[0]) : dkey(n); };
  const look = (key) => {
    const a = alias.get(key), r = book.get(a ? dkey(a[0]) : key);
    if (!r || !a || !(a[1] > 1)) return r || null;
    return { ...r, n: `${r.n} ×${a[1]}`, costD: r.costD * a[1], costO: r.costO * a[1], price: r.price * a[1] };
  };
  const find = (n) => look(dkey(n)) || book.get(named(n)) || null;
  // "R - One Flavor" / "Regular" -> "r", "L - One Flavor" / "Large" -> "l", "A - Chicken" -> "chicken", "Tom Yum / Curry" -> "tom yum curry"
  const modKey = (m) => {
    const t = String(m).trim(), x = t.match(/^([RL])\s*-\s*one flavou?r/i);
    if (x) return x[1];
    if (/^regular$/i.test(t)) return 'R';
    if (/^large$/i.test(t)) return 'L';
    return t.replace(/^[A-Z]\s*-\s*/, '');
  };
  const variant = (item, mod) => look(dkey(item + ' ' + modKey(mod))) || look(dkey(named(item) + ' ' + modKey(mod))) || null;
  const skip = new Set((C.salesExclude || []).map(norm));
  const drinkNames = new Set(items.filter((i) => skip.has(norm(i.cat))).map((i) => dkey(i.n)));
  const lines = [], missing = [];
  items.forEach((it) => {
    if (skip.has(norm(it.cat)) || skip.has(norm(it.n))) return;
    const deliv = C.salesDelivery.test(it.cat);
    const add = (r, q, share, src = it.n) => lines.push({ m: it.m, r, q, src, sales: it.net * share, cost: q * (deliv ? r.costO : r.costD), deliv });
    const miss = (n, q, share) => missing.push({ m: it.m, n, cat: it.cat, q, sales: it.net * share });
    const direct = find(it.n);
    const vars = it.mods.map((m) => ({ m, r: variant(it.n, m.n) })).filter((v) => v.r && v.m.q > 0);
    const loose = it.mods.filter((m) => m.q > 0 && !variant(it.n, m.n) && (VEG.test(modKey(m.n)) || (!direct && PROTEIN.test(modKey(m.n)))));
    if (vars.length || loose.length) {
      // the protein or size is a modifier: split the dishes sold between them
      const vq = d3.sum(vars, (v) => v.m.q) + d3.sum(loose, (m) => m.q), sold = it.sold || vq;
      const k = vq > sold ? sold / vq : 1, rest = Math.max(0, sold - vq);
      vars.forEach((v) => add(v.r, v.m.q * k, sold ? v.m.q * k / sold : 0, `${it.n} · ${v.m.n}`));
      loose.forEach((m) => miss(`${it.n} · ${m.n}`, m.q * k, sold ? m.q * k / sold : 0));
      if (rest > 0) direct ? add(direct, rest, rest / sold) : miss(it.n, rest, rest / sold);
    } else if (direct) add(direct, it.sold, 1);
    else {
      // a combo or a group whose modifiers are the dishes themselves (Birthday set › Meat Lover Platter):
      // every dish in it counts at its recipe cost; the set's sales are split by the dishes' menu prices,
      // and modifiers that are not dishes (flavours, upgrades) take no share
      const mods = it.mods.filter((m) => m.q > 0 && !drinkNames.has(dkey(m.n)));
      const hits = mods.map((m) => ({ m, r: find(m.n) })).filter((h) => h.r);
      // a dish in the set whose flavour is its own modifier (Fish HotPot + "A - Tomyum"): split it by the flavours picked
      Object.entries(C.comboFlavour || {}).forEach(([dish, flav]) => {
        const d = mods.find((m) => dkey(m.n) === dkey(dish));
        if (!d) return;
        const picks = Object.entries(flav).map(([f, rn]) => ({ q: d3.sum(mods.filter((m) => dkey(modKey(m.n)) === dkey(f)), (m) => m.q), r: find(rn) })).filter((x) => x.q > 0 && x.r);
        const all = d3.sum(picks, (x) => x.q);
        picks.forEach((x) => hits.push({ m: { n: `${d.n} · ${x.r.n}`, q: d.q * x.q / all }, r: x.r }));
      });
      if (hits.length) {
        const wt = (h) => h.m.q * (h.r.price > 0 ? h.r.price : 1), all = d3.sum(hits, wt);
        hits.forEach((h) => add(h.r, h.m.q, wt(h) / all, `${it.n} · ${h.m.n}`));
      } else miss(it.n, it.sold, 1);
    }
  });
  return { lines, missing };
}
function drawFoodCost() {
  const t = T(), k = t.fc, goal = C.foodCostTarget;
  const items = tabOrSetup('foodcost', state.tabs.sales, t.fcCols);
  if (!items) return;
  // dine-in dishes that have a recipe in the Cost tab; delivery and items without a recipe are left out
  const recipes = state.tabs.dish || [];
  const all = matchSales(items, recipes).lines.filter((l) => !l.deliv), lines = all.filter((l) => l.r.costD > 0);
  const months = [...new Set(items.map((i) => i.m))].sort();
  // start on the latest month
  if (!state.fcMonth || !months.includes(state.fcMonth)) state.fcMonth = months[months.length - 1];
  const seg = document.getElementById('fc-months');
  seg.replaceChildren(...months.map((m) => {
    const b = elx('button', '', t.mLabel(m)); b.type = 'button'; b.setAttribute('aria-pressed', String(state.fcMonth === m));
    b.addEventListener('click', () => { state.fcMonth = m; drawFoodCost(); }); return b;
  }));
  const skip = new Set((C.budgetExclude || []).map(norm));
  // one row per month: recipe cost of the dine-in dishes sold, and food bought in the P&L (alcohol and drinks left out)
  const rows = months.map((m) => {
    const L = lines.filter((l) => l.m === m), sales = d3.sum(L, (l) => l.sales), cost = d3.sum(L, (l) => l.cost);
    const pl = S.find((r) => r.m === m);
    const bought = pl ? d3.sum(LINES.filter((l) => l.s === 'COGS' && !skip.has(norm(l.n))), (l) => l.v[pl.i]) : null;
    return { m, L, A: all.filter((l) => l.m === m), sales, cost, qty: d3.sum(L, (l) => l.q), costP: sales ? cost / sales * 100 : 0, bought, food: pl ? pl.food : null, boughtP: bought != null && pl.food ? bought / pl.food * 100 : null };
  });
  const r = rows.find((x) => x.m === state.fcMonth);
  kpiCards('kpis-foodcost', [
    { label: k.sales, value: money(r.sales), note: k.salesNote(d3.format(',.0f')(r.qty)) },
    { label: k.recipe(goal), value: pct(r.costP), tone: toneOf(r.costP <= goal), note: k.recipeNote(money(r.cost)) },
    { label: k.bought(goal), value: r.boughtP == null ? '—' : pct(r.boughtP), tone: r.boughtP == null ? null : toneOf(r.boughtP <= goal), note: r.boughtP == null ? k.noPl : k.boughtNote(money(r.bought)) }
  ], '');
  drawFcCompare(rows, goal);
  drawFcDishes(r);
  const both = rows.filter((x) => x.boughtP != null && x.sales);
  document.getElementById('fc-gap-ok').textContent = k.gapOk(C.foodCostGap);
  drawFcGap(both);
  drawFcScatter(both, goal);
  drawFcTable(r, goal, recipes);
  // the dish table always starts folded
  document.querySelectorAll('#foodcost details.more').forEach((d) => { d.open = false; });
}
// food cost % each month: by recipe and as bought, against the fixed target (dashed line)
function drawFcCompare(rows, goal, H = 300) {
  const t = T(), k = t.fc, id = 'c-fc-compare', M = { t: 26, r: 8, b: 28, l: 40 };
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', k.compareTitle);
  const x = band(rows, M, w, rows.length < 3 ? 0.45 : 0.25), x2 = d3.scaleBand().domain(['e', 'a']).range([0, x.bandwidth()]).padding(0.12);
  const top = Math.max(goal, d3.max(rows, (r) => Math.max(r.costP, r.boughtP || 0)) || 0);
  const y = d3.scaleLinear().domain([0, top * 1.2]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, (v) => v + '%');
  // one year: month names only; narrow bars: whole-number labels
  const oneYear = new Set(rows.map((r) => r.m.slice(0, 4))).size === 1;
  xAxis(svg, x, H - M.b, oneYear ? t.mShort : t.mLabel, every(w, rows.length));
  const narrow = x2.bandwidth() < 34;
  rows.forEach((r) => {
    [['e', r.costP, 'var(--s3)'], ['a', r.boughtP, 'var(--s1)']].forEach(([key, v, col]) => {
      if (v == null) return;
      const x0 = x(r.m) + x2(key);
      svg.append('path').attr('d', barPath(x0, y(v), x2.bandwidth(), y(0))).style('fill', col);
      if (x2.bandwidth() < 14 && key === 'e') return; // too thin for two labels: the bought bar keeps its label
      const g = label(svg, x0 + x2.bandwidth() / 2, y(v) - 6, narrow ? d3.format('.0f')(v) + '%' : pct(v), toneOf(v <= goal));
      if (narrow) g.select('text').style('font-size', '10px');
    });
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  svg.append('line').attr('class', 'target-line').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(goal)).attr('y2', y(goal))
    .style('stroke', 'var(--ink)').style('stroke-dasharray', '5 4').style('stroke-width', 1.2);
  svg.append('text').attr('class', 'lbl').attr('x', w - M.r).attr('y', y(goal) - 5).attr('text-anchor', 'end').text(k.tgt(goal));
  hitBand(svg, x, rows, M.t, H - M.t - M.b, (ev, r) => show(ev, t.mLabel(r.m), [
    ['var(--s3)', k.recipeWord, `${money(r.cost)} · ${pct(r.costP)}`],
    ['var(--s1)', k.boughtWord, r.bought == null ? '—' : `${money(r.bought)} · ${pct(r.boughtP)}`],
    [null, k.tgt(goal), '']]), hide);
}
// each month: points of sales bought beyond what the recipes needed; within the allowance is normal
function drawFcGap(rows, H = 280) {
  const t = T(), k = t.fc, id = 'c-fc-gap', M = { t: 22, r: 8, b: 28, l: 44 }, lim = C.foodCostGap;
  if (!rows.length) return emptyChart(id, k.noPl);
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', k.gapTitle);
  const data = rows.map((r) => ({ ...r, g: r.boughtP - r.costP }));
  const x = band(data, M, w, 0.3);
  const ext = Math.max(lim * 2, d3.max(data, (d) => Math.abs(d.g)));
  const y = d3.scaleLinear().domain([Math.min(-lim, d3.min(data, (d) => d.g)) * 1.15, Math.max(lim, d3.max(data, (d) => d.g)) * 1.15]).nice().range([H - M.b, M.t]);
  // the normal band
  svg.append('rect').attr('x', M.l).attr('width', w - M.l - M.r).attr('y', y(lim)).attr('height', y(-lim) - y(lim)).style('fill', 'var(--band)');
  yAxis(svg, y, M.l, w - M.r, (v) => (v > 0 ? '+' : '') + v);
  const oneYear = new Set(data.map((r) => r.m.slice(0, 4))).size === 1;
  xAxis(svg, x, H - M.b, oneYear ? t.mShort : t.mLabel, every(w, data.length));
  data.forEach((d) => {
    const up = d.g >= 0;
    svg.append('path').attr('d', up ? barPath(x(d.m), y(d.g), x.bandwidth(), y(0)) : barPathDown(x(d.m), y(0), x.bandwidth(), y(d.g))).style('fill', 'var(--s1)');
    const txt = (d.g > 0 ? '+' : d.g < 0 ? '−' : '') + d3.format('.1f')(Math.abs(d.g));
    const g = label(svg, x(d.m) + x.bandwidth() / 2, up ? y(d.g) - 6 : y(d.g) + 14, txt, toneOf(Math.abs(d.g) <= lim));
    if (x.bandwidth() < 30) g.select('text').style('font-size', '10px');
  });
  svg.append('line').attr('class', 'base').attr('x1', M.l).attr('x2', w - M.r).attr('y1', y(0)).attr('y2', y(0));
  hitBand(svg, x, data, M.t, H - M.t - M.b, (ev, d) => show(ev, t.mLabel(d.m), [
    ['var(--s3)', k.recipeWord, pct(d.costP)], ['var(--s1)', k.boughtWord, `${money(d.bought)} · ${pct(d.boughtP)}`], [null, k.gapWord, signPts(d.g)],
    [null, k.gapMoney, (d.g >= 0 ? '+' : '−') + money(Math.abs(d.g) / 100 * d.food).replace('−', '')]]), hide);
}
// each month a dot: food sales across, food bought up. Dots near the recipe line mean purchases follow sales.
function drawFcScatter(rows, goal, H = 280) {
  const t = T(), k = t.fc, id = 'c-fc-scatter', M = { t: 14, r: 16, b: 34, l: 52 };
  if (!rows.length) return emptyChart(id, k.noPl);
  const { svg, w, show, hide } = frame(id, H);
  svg.attr('aria-label', k.scatterTitle);
  const pts = rows.map((r) => { const pl = S.find((s) => s.m === r.m); return { ...r, fs: pl.food }; });
  const rate = d3.sum(pts, (p) => p.costP * p.fs) / d3.sum(pts, (p) => p.fs) / 100;
  const xMax = d3.max(pts, (p) => p.fs) * 1.08, xMin = d3.min(pts, (p) => p.fs) * 0.9;
  const x = d3.scaleLinear().domain([xMin, xMax]).nice().range([M.l, w - M.r]);
  const yMax = Math.max(d3.max(pts, (p) => p.bought), x.domain()[1] * goal / 100) * 1.08;
  const y = d3.scaleLinear().domain([0, yMax]).nice().range([H - M.b, M.t]);
  yAxis(svg, y, M.l, w - M.r, axisMoney);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(5).tickFormat(axisMoney).tickSize(0).tickPadding(8)).call((g) => g.select('.domain').remove());
  const [x0, x1] = x.domain();
  const line = (r, col) => svg.append('line').attr('x1', x(x0)).attr('x2', x(x1)).attr('y1', y(x0 * r)).attr('y2', y(x1 * r)).style('stroke', col).style('stroke-dasharray', '5 4').style('stroke-width', 1.4);
  line(rate, 'var(--s2)'); line(goal / 100, 'var(--ink)');
  const placed = [];
  pts.slice().sort((a, b) => y(a.bought) - y(b.bought)).forEach((p) => {
    const ok = p.boughtP - p.costP <= C.foodCostGap && p.boughtP - p.costP >= -C.foodCostGap;
    // month labels sit right of the dot, nudged down when they would cover another label
    let ly = y(p.bought) + 4;
    const lx = x(p.fs) + 9;
    for (let n = 0; n < 6 && placed.some((q) => Math.abs(q.x - lx) < 30 && Math.abs(q.y - ly) < 12); n++) ly += 12;
    placed.push({ x: lx, y: ly });
    p.ly = ly; p.ok = ok;
  });
  pts.forEach((p) => {
    const ok = p.ok;
    svg.append('circle').attr('cx', x(p.fs)).attr('cy', y(p.bought)).attr('r', 6).style('fill', 'var(--s1)').style('stroke', '#fff').style('stroke-width', 1.5)
      .on('pointerenter pointermove', (ev) => show(ev, t.mLabel(p.m), [[null, k.plSales, money(p.fs)], ['var(--s1)', k.boughtWord, `${money(p.bought)} · ${pct(p.boughtP)}`], ['var(--s3)', k.recipeWord, pct(p.costP)]]))
      .on('pointerleave', hide);
    svg.append('text').attr('class', 'lbl ' + (ok ? 'txt-good' : 'txt-bad')).attr('x', x(p.fs) + 9).attr('y', p.ly).style('font-size', '10.5px').style('font-weight', 600)
      .style('fill', ok ? 'var(--good)' : 'var(--bad)').text(t.mShort(p.m));
  });
  svg.append('text').attr('class', 'lbl').attr('x', (M.l + w - M.r) / 2).attr('y', H - 2).attr('text-anchor', 'middle').text(k.plSales);
}
// which dishes the ingredients went into, by recipe cost
function drawFcDishes(r) {
  const t = T(), k = t.fc;
  const by = fcByDish(r);
  hbars('c-fc-dishes', by, 'var(--s1)', k.dishesTitle, (o) => (o.other ? [[null, k.cost, money(o.v)]] : [
    [null, k.qty, d3.format(',.0f')(o.q)], [null, k.cost, money(o.v)], [null, k.salesWord, money(o.s)], [null, k.costPct, pct(o.s ? o.v / o.s * 100 : 0)]]),
  { limit: 10, fill: true, height: fillTo('c-fc-dishes', 'c-fc-compare', 300) });
}
const fcByDish = (r) => [...d3.rollup(r.L, (ls) => ({ q: d3.sum(ls, (l) => l.q), v: d3.sum(ls, (l) => l.cost), s: d3.sum(ls, (l) => l.sales), unit: ls[0].r.costD }), (l) => l.r.n)]
  .map(([n, o]) => ({ n, ...o, rows: [] }));
// every recipe in the Cost tab, with what was sold of it this month (dine-in), highest food cost % first
function drawFcTable(r, goal, recipes) {
  const t = T(), k = t.fc, h = k.heads;
  const sold = new Map(fcByDish({ L: r.A }).map((o) => [o.n, o]));
  const rows = recipes.map((d) => sold.get(d.n) || { n: d.n, q: 0, s: 0, v: 0, unit: d.costD });
  // extra rows for multiples such as "Chicken Satay ×4"
  sold.forEach((o, n) => { if (!recipes.some((d) => d.n === n)) rows.push(o); });
  // highest food cost % first; dishes with no % (not sold, no cost yet) at the end
  const fp = (o) => (o.q && o.s && o.unit ? o.v / o.s * 100 : -1);
  rows.sort((a, b) => fp(b) - fp(a) || b.s - a.s || a.n.localeCompare(b.n));
  listTable('t-fc-dishes', [[h[0], true], [h[1]], [h[2]], [h[3]], [h[4]], [h[5]]], rows.map((o) => {
    const p = o.s && o.unit ? o.v / o.s * 100 : null;
    if (!o.q) return [[o.n, 'muted'], [k.notSold, 'muted'], '', o.unit ? money2(o.unit) : [k.noCost, 'muted'], '', ''];
    return [o.n, d3.format(',.0f')(o.q), money(o.s), o.unit ? money2(o.unit) : [k.noCost, 'muted'], o.unit ? money(o.v) : '—', p == null ? '—' : [pct(p), p > goal ? 'neg strong' : 'pos strong']];
  }), '');
}
/* ---------- P&L: the sheet itself, one year at a time ---------- */
const PNL_KEY = new Set(['gross profit', 'profit']);
// top headings; other headings (Operating Expenses, Payroll Expenses) sit one step in
const PNL_TOP = new Set(['income', 'cost of goods sold', 'expenses']);
// lines the owner does not want shown: everything between Total Expenses and Profit, and Uncategorized Expense
const PNL_HIDE = new Set(['uncategorized expense']);
function drawPnl() {
  const t = T(), wrap = document.getElementById('pnl-table');
  const seg = document.getElementById('pnl-mode');
  seg.replaceChildren(...[['v', t.pnlAmount], ['p', t.pnlShare]].map(([k, txt]) => {
    const b = elx('button', '', txt); b.type = 'button'; b.setAttribute('aria-pressed', String(state.pnlMode === k));
    b.addEventListener('click', () => { state.pnlMode = k; drawPnl(); }); return b;
  }));
  if (!RAW) { wrap.replaceChildren(elx('p', 'pnl-none', t.pnlOffline)); return; }
  // columns of the chosen year that have income: [month, amount column, % column]
  const head = RAW[0], have = new Set(yearRows().map((r) => r.m)), cols = [];
  head.forEach((c, i) => {
    const m = monthFromLabel(c);
    if (i && m && have.has(m) && !/%/.test(c)) cols.push({ m, v: i, p: head.findIndex((h, j) => j > i && monthFromLabel(h) === m && /%/.test(h)) });
  });
  const isNum = (s) => /\d/.test(s || '');
  const amtCols = head.map((c, i) => i).filter((i) => i && !/%/.test(head[i]));
  const rows = [], heads = new Map();
  let depth = 0;
  let hiding = false;
  RAW.slice(1).forEach((r) => {
    const name = (r[0] || '').trim(), low = name.toLowerCase();
    if (!name) return;
    if (low === 'profit') hiding = false;
    if (hiding || PNL_HIDE.has(low)) return;
    if (low === 'total expenses') hiding = true;
    const vals = cols.map((c) => (isNum(r[c.v]) ? toNum(r[c.v]) : null));
    const prev = rows[rows.length - 1];
    if (prev && prev.name === name && prev.vals.join() === vals.join()) return; // the sheet repeats a total line
    // a heading has no amount in any month of any year (INCOME, Cost of Goods Sold, Operating Expenses ...)
    const kind = PNL_KEY.has(low) ? 'key' : /^total/i.test(name) ? 'total' : amtCols.every((i) => !toNum(r[i])) ? 'sec' : 'item';
    // indent from the layout: CAPITAL headings at the top, sub-headings one step in, lines under them one more
    let level;
    if (kind === 'key') level = depth = 0;
    else if (kind === 'sec') { level = PNL_TOP.has(low) || (name === name.toUpperCase() && !heads.size) ? 0 : heads.has(low) ? heads.get(low) : 1; if (!heads.has(low)) heads.set(low, level); depth = level + 1; }
    else if (kind === 'total') { const h = heads.get(low.replace(/^total\s+(for\s+)?/, '')); level = h != null ? h : Math.max(0, depth - 1); depth = level; }
    else level = depth;
    rows.push({ name, level, kind, vals, pcts: cols.map((c) => (c.p > 0 ? r[c.p] : '')) });
  });
  const income = rows.find((x) => x.name.toLowerCase() === 'total income');
  const incSum = income ? d3.sum(income.vals) : 0;
  const fmtV = (v) => (v == null ? '' : (v < 0 ? '−' : '') + d3.format(',.2f')(Math.abs(v)));
  const fmtP = (v) => (v == null ? '' : (v < 0 ? '−' : '') + d3.format('.2f')(Math.abs(v)) + '%');
  const table = elx('table', 'pnl');
  const thead = table.createTHead().insertRow();
  thead.appendChild(elx('th', 'pnl-name', state.year));
  cols.forEach((c) => thead.appendChild(elx('th', '', t.mShort(c.m))));
  thead.appendChild(elx('th', 'pnl-tot', t.pnlTotal(state.year)));
  const body = table.createTBody();
  rows.forEach((x) => {
    const tr = body.insertRow(); tr.className = 'pnl-' + x.kind + ' lv' + Math.min(x.level, 3);
    tr.appendChild(elx('td', 'pnl-name', x.name));
    if (x.kind === 'sec') { const td = elx('td'); td.colSpan = cols.length + 1; tr.appendChild(td); return; }
    const sum = x.vals.some((v) => v != null) ? d3.sum(x.vals, (v) => v || 0) : null;
    const cell = (v, ptxt, cls) => {
      const shown = state.pnlMode === 'v' ? fmtV(v) : v == null ? '' : ptxt != null ? ptxt : '';
      const td = elx('td', cls || '', shown || '–');
      if (!shown) td.classList.add('pnl-blank');
      if (x.kind === 'key' && v) td.classList.add(v < 0 ? 'txt-bad' : 'txt-good');
      tr.appendChild(td);
    };
    x.vals.forEach((v, k) => { const p = x.pcts[k] && x.pcts[k].trim(); cell(v, p ? p.replace(/^-/, '−') : null); });
    cell(sum, sum == null || !incSum ? null : fmtP(sum / incSum * 100), 'pnl-tot');
  });
  const box = elx('div', 'pnl-wrap'); box.appendChild(table);
  wrap.replaceChildren(box);
  // shrink the text until the whole year fits across without scrolling sideways (not below 8px)
  for (let k = 0; k < 4 && box.scrollWidth > box.clientWidth + 1; k++) {
    const fs = parseFloat(getComputedStyle(table).fontSize), next = Math.max(8, fs * box.clientWidth / box.scrollWidth - 0.1);
    if (next >= fs) break;
    table.style.fontSize = next + 'px';
  }
}
/* ---------- pages ---------- */
const DRAW = {
  pnl: [drawPnl],
  overview: [drawHeader, drawRevenue, drawYoY, fillMonths, drawWaterfall, drawStructure, drawProfit, drawPrime, drawOpex, drawHeat, equalizeOverview],
  budget: [drawBudget],
  labour: [drawLabourKpis, drawLabourPct, drawPerLabour, drawLabourMix, drawLabourSplit],
  dish: [drawDish],
  foodcost: [drawFoodCost],
  reimburse: [drawReimb],
  payments: [drawPayments],
  robot: [drawRobot]
};
function showPage() {
  const t = T(), pg = state.page;
  const names = { pnl: t.navPnl, overview: t.navOverview, budget: t.navBudget, labour: t.navLabour, dish: t.navDish, foodcost: t.navFc, reimburse: t.navReimb, payments: t.navPay, robot: t.navRobotRev };
  PAGES.forEach((p) => { document.getElementById(p).hidden = p !== pg; });
  document.querySelectorAll('#nav a').forEach((a) => (a.dataset.page === pg ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.getElementById('page-title').textContent = names[pg];
  document.getElementById('page-sub').textContent = t.pageSub[pg];
  document.querySelector('.head .controls').hidden = pg === 'budget' || pg === 'dish' || pg === 'foodcost' || pg === 'payments' || pg === 'reimburse' || pg === 'robot';
  // on a phone the nav is one scrolling row: bring the current page into view
  const nav = document.getElementById('nav'), curA = nav.querySelector('a[aria-current]');
  if (curA && getComputedStyle(nav).flexDirection === 'row') nav.scrollLeft = curA.offsetLeft - nav.offsetLeft - 16;
  const biz = ROBOT_PAGES.has(pg) ? t.secRobot : t.secCafe;
  document.getElementById('eyebrow').textContent = biz;
  document.title = `${names[pg]} · ${biz}`;
}
function render() {
  applyStatic();
  showPage();
  if (!S.length) return;
  drawStatus(); drawYearSwitch();
  DRAW[state.page].forEach((fn) => { try { fn(); } catch (e) { console.error(fn.name, e); } });
}

/* ---------- events ---------- */
window.addEventListener('hashchange', () => {
  state.page = pageFromHash();
  // every visit starts from the defaults: whole year on the overview, all months on reimbursements, latest month on food cost
  state.month = null; state.reimbMonth = null; state.fcMonth = null;
  render(); window.scrollTo(0, 0);
});
document.getElementById('wf-month').addEventListener('change', (e) => { state.month = e.target.value; drawWaterfall(); });
window.addEventListener('resize', () => { if (state.page === 'overview') { clearTimeout(window.__eq); window.__eq = setTimeout(equalizeOverview, 200); } });
document.querySelectorAll('#lang-switch button').forEach((b) => b.addEventListener('click', () => { window.I18N.set(b.dataset.lang); render(); }));
let lastW = 0;
new ResizeObserver(() => {
  const w = document.querySelector('.main').clientWidth;
  if (Math.abs(w - lastW) > 4) { lastW = w; if (S.length) render(); }
}).observe(document.querySelector('.main'));

// on a phone nothing is drawn and the sheet is never fetched
if (!window.IS_PHONE) { applyStatic(); load().then(render); }
