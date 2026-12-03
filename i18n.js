(() => {
  const EN_M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = (m) => +m.slice(5, 7);
  const yr = (m) => m.slice(0, 4);

  const en = {
    htmlLang: 'en',
    brandSub: 'Management Dashboard', navLabel: 'Businesses', soon: 'Coming soon',
    eyebrow: 'Profit & Loss', loading: 'Loading data from Google Sheets…',
    food: 'Food', drink: 'Drinks', profitWord: 'Profit', lossWord: 'Loss',
    cogs: 'Cost of goods sold', payroll: 'Payroll', opex: 'Operating expenses',
    grossProfit: 'Gross profit', netProfit: 'Net profit', income: 'Income', total: 'Total',
    revTitle: 'Monthly revenue, food and drinks',
    revSubSplit: (m) => `Drink sales are recorded separately from ${m}; before that they are included in food.`,
    revSubAll: 'Food and drink sales by month.',
    yoyTitle: (a, b) => `Revenue ${b} vs the same months of ${a}`,
    yoySub: 'Labels show growth on the prior year.',
    profitTitle: 'Net profit (loss) by month', profitSub: 'Green months made a profit; red months made a loss.',
    structTitle: 'Where every $100 of revenue goes', structSub: 'A bar above the 100 line means total costs exceeded revenue that month.',
    per100: 'of every $100', equalsRevenue: '= revenue 100',
    primeTitle: 'Prime cost vs target', primeSub: 'Cost of goods sold plus payroll, as % of revenue.',
    target: (t) => `Target ${t[0]}–${t[1]}%`,
    wfTitle: 'From revenue to net profit', wfSub: 'Where each dollar of revenue goes.', month: 'Month',
    wfSteps: [['Revenue'], ['COGS'], ['Gross', 'profit'], ['Operating', 'expenses'], ['Payroll'], ['Net', 'profit']],
    amount: 'Amount', ofRevenue: 'Of revenue', vsRevenue: '% of revenue', avgMonth: 'Monthly average', change: 'Change',
    opexTitle: 'Largest operating expenses',
    opexSub: (p) => `Total for ${p} · % of revenue`,
    others: (n) => `Others (${n} items)`,
    heatTitle: 'Cost of goods by category (% of revenue)',
    heatSub: 'Darker cells take a larger share of revenue. Hover for the dollar amount.',
    tableTitle: 'Full profit & loss statement', tableSub: 'Lines that are zero all year are hidden · red figures are negative.',
    item: 'Line item', totalFor: (p) => `Total ${p}`,
    sections: { Income: 'INCOME', COGS: 'COST OF GOODS SOLD', Operating: 'OPERATING EXPENSES', Payroll: 'PAYROLL EXPENSES' },
    notesTitle: 'About this data',
    note1: 'Figures are read live from the "P&L" tab of the company Google Sheet each time the page opens. The tab has no month header, so its columns are read in order from January 2025.',
    note2: 'Prime cost = cost of goods sold + all payroll expenses, divided by total income. The 60–65% band is a common restaurant benchmark, not a company target.',
    note3: 'Edit the Google Sheet and reload this page to see the change. Add a new month as the next column pair, before the total column.',
    robotEmpty: 'This page is reserved for the Ren Robot profit & loss. It will use the same layout as Rens Cafe & Bistro once the data is ready.',
    kpi: {
      revenue: (p) => `Revenue (${p})`, gross: 'Gross margin', profit: 'Net profit (loss)', prime: (t) => `Prime cost (target ${t[0]}–${t[1]}%)`,
      drink: 'Drinks share of sales', vs: (p) => `vs ${p}`, pts: 'pts', noPrior: 'No prior-year data to compare',
      drinkNote: (v) => `${v} of total sales`, drinkNone: 'Not recorded separately this year'
    },
    statusLive: (t) => `Live from Google Sheets · ${t}`, statusSnap: 'Showing saved copy',
    bannerSnap: (d, e) => `Couldn't load the Google Sheet (${e}). Showing the copy saved on ${d}.`,
    errorTitle: 'Couldn’t load data',
    month: 'Month',
    period: (ms) => (ms.length === 12 ? yr(ms[0]) : `${EN_M[mon(ms[0]) - 1]}–${EN_M[mon(ms[ms.length - 1]) - 1]} ${yr(ms[0])}`),
    periodShort: (ms) => (ms.length === 12 ? 'full year' : `${EN_M[mon(ms[0]) - 1]}–${EN_M[mon(ms[ms.length - 1]) - 1]}`),
    yearBtn: (y, ms) => (ms.length === 12 ? y : `${y} (${EN_M[mon(ms[0]) - 1]}–${EN_M[mon(ms[ms.length - 1]) - 1]})`),
    mLabel: (m) => `${EN_M[mon(m) - 1]} ${yr(m)}`,
    mShort: (m) => EN_M[mon(m) - 1],
    mTick: (m) => EN_M[mon(m) - 1] + (mon(m) === 1 ? ` '${m.slice(2, 4)}` : ''),
    takeCompare: (b) => [
      `Revenue for ${b.period} was `, [b.income], `, ${b.up ? 'up' : 'down'} `, [b.growth], ` on the same period last year. Net profit was `, [b.profit],
      ` (${b.margin} of revenue) versus `, [b.prevProfit], ` a year earlier`,
      ...(b.drink ? [`, and drinks made up `, [b.drink], ` of sales.`] : ['.'])],
    takeSolo: (b) => [
      `Revenue for ${b.period} was `, [b.income], ` with net profit of `, [b.profit], ` (${b.margin}). `, [`${b.loss} of ${b.months} months`],
      ` ran at a loss; the best month was `, [b.best], ` with a profit of `, [b.bestProfit], '.']
  };

  const zh = {
    htmlLang: 'zh-Hans',
    brandSub: '管理仪表板', navLabel: '业务', soon: '即将推出',
    eyebrow: '损益表', loading: '正在从 Google 表格加载数据…',
    food: '餐食', drink: '饮品', profitWord: '盈利', lossWord: '亏损',
    cogs: '销售成本', payroll: '人工费用', opex: '运营费用',
    grossProfit: '毛利', netProfit: '净利润', income: '营收', total: '合计',
    revTitle: '月度营收：餐食与饮品',
    revSubSplit: (m) => `饮品销售自${m}起单独记录，此前计入餐食。`,
    revSubAll: '每月餐食与饮品销售额。',
    yoyTitle: (a, b) => `${b}年营收与${a}年同期对比`,
    yoySub: '柱上数字为同比增长率。',
    profitTitle: '月度净利润（亏损）', profitSub: '绿色为盈利月份，红色为亏损月份。',
    structTitle: '每 $100 营收的去向', structSub: '柱子超过 100 线表示当月总成本高于营收。',
    per100: '（每 $100 营收）', equalsRevenue: '= 营收 100',
    primeTitle: '主要成本与目标对比', primeSub: '销售成本加人工费用占营收的百分比。',
    target: (t) => `目标 ${t[0]}–${t[1]}%`,
    wfTitle: '从营收到净利润', wfSub: '每一块钱营收的去向。', month: '月份',
    wfSteps: [['营收'], ['销售成本'], ['毛利'], ['运营', '费用'], ['人工', '费用'], ['净利润']],
    amount: '金额', ofRevenue: '占营收', vsRevenue: '占营收 %', avgMonth: '月均', change: '变化',
    opexTitle: '主要运营费用',
    opexSub: (p) => `${p}合计 · 占营收 %`,
    others: (n) => `其他（${n} 项）`,
    heatTitle: '各类原料成本（占营收 %）',
    heatSub: '颜色越深，占营收比例越高。将鼠标移到格子上查看金额。',
    tableTitle: '完整损益表', tableSub: '全年为零的项目已隐藏 · 红色数字为负值。',
    item: '项目', totalFor: (p) => `${p}合计`,
    sections: { Income: '营收', COGS: '销售成本', Operating: '运营费用', Payroll: '人工费用' },
    notesTitle: '数据说明',
    note1: '每次打开页面时，数据都会从公司 Google 表格的"P&L"工作表实时读取。该工作表没有月份标题，因此各列按顺序从 2025 年 1 月开始读取。',
    note2: '主要成本 = 销售成本 + 全部人工费用，再除以总营收。60–65% 是餐饮业常用参考区间，并非公司目标。',
    note3: '修改 Google 表格后重新加载本页即可看到更新。新增月份时，请在合计列之前添加新的一组列。',
    robotEmpty: '此页面预留给 Ren Robot 的损益表，数据准备好后将采用与 Rens Cafe & Bistro 相同的版式。',
    kpi: {
      revenue: (p) => `营收（${p}）`, gross: '毛利率', profit: '净利润（亏损）', prime: (t) => `主要成本（目标 ${t[0]}–${t[1]}%）`,
      drink: '饮品销售占比', vs: (p) => `对比 ${p}`, pts: '个百分点', noPrior: '无上年数据可对比',
      drinkNote: (v) => `总销售额中 ${v}`, drinkNone: '本年未单独记录'
    },
    statusLive: (t) => `Google 表格实时数据 · ${t}`, statusSnap: '显示已保存的副本',
    bannerSnap: (d, e) => `无法加载 Google 表格（${e}），当前显示 ${d} 保存的副本。`,
    errorTitle: '无法加载数据',
    period: (ms) => (ms.length === 12 ? `${yr(ms[0])}年` : `${yr(ms[0])}年${mon(ms[0])}–${mon(ms[ms.length - 1])}月`),
    periodShort: (ms) => (ms.length === 12 ? '全年' : `${mon(ms[0])}–${mon(ms[ms.length - 1])}月`),
    yearBtn: (y, ms) => (ms.length === 12 ? `${y}年` : `${y}年（${mon(ms[0])}–${mon(ms[ms.length - 1])}月）`),
    mLabel: (m) => `${yr(m)}年${mon(m)}月`,
    mShort: (m) => `${mon(m)}月`,
    mTick: (m) => (mon(m) === 1 ? `${m.slice(2, 4)}年1月` : `${mon(m)}月`),
    takeCompare: (b) => [
      `${b.period}营收 `, [b.income], `，较去年同期${b.up ? '增长' : '下降'} `, [b.growth], `。净利润 `, [b.profit],
      `（占营收 ${b.margin}），去年同期为 `, [b.prevProfit], ...(b.drink ? [`；饮品占销售额 `, [b.drink], '。'] : ['。'])],
    takeSolo: (b) => [
      `${b.period}营收 `, [b.income], `，净利润 `, [b.profit], `（${b.margin}）。`, [`${b.months} 个月中有 ${b.loss} 个月`],
      `亏损，表现最好的是 `, [b.best], `，利润 `, [b.bestProfit], '。']
  };

  const ITEMS_ZH = {
    'Drink Sales': '饮品销售', 'Food Sales': '餐食销售', 'Alcohol': '酒类', 'Bread & Bakery': '面包烘焙', 'Dairy & Eggs': '乳制品与蛋类',
    'Drinks': '饮料', 'Dry & Canned': '干货与罐头', 'Food Container': '餐盒包装', 'Meat': '肉类', 'Others': '其他', 'Produce & Frozen': '蔬果与冷冻品',
    'Seafood': '海鲜', 'Advertising': '广告', 'Bank charges': '银行手续费', 'Cleaning Supplies': '清洁用品', 'Customs & Import Duties': '关税与进口税',
    'Decoration': '装饰', 'Depreciation': '折旧', 'Freight and Delivery': '运费与配送', 'Insurance': '保险', 'Interest expense': '利息支出',
    'Janitorial Services': '保洁服务', 'Membership Fee': '会员费', 'Non-Refundable Bottle Deposit': '不可退瓶押金', 'Office expenses': '办公费用',
    'Other Expenses': '其他费用', 'Platform/Transaction Fees': '平台/交易手续费', 'Rent or lease payments': '租金', 'Repair and maintenance': '维修保养',
    'Restaurant Supplies': '餐厅用品', 'Software Fee': '软件费', 'Stationery and printing': '文具与印刷', 'Utilities': '水电费',
    'WorkSafeBC Premiums': 'WorkSafeBC 保费', 'Employee Bonus': '员工奖金', 'Employee Commission': '员工佣金', 'Employer CPP': '雇主 CPP 供款',
    'Employer EI': '雇主 EI 供款', 'Vacation Pay': '假期工资', 'Wages': '工资',
    'Total Income': '营收合计', 'Total Cost of Goods Sold': '销售成本合计', 'Gross Profit': '毛利', 'Total Operating Expenses': '运营费用合计',
    'Total Payroll Expenses': '人工费用合计', 'Total Expenses': '费用合计', 'Profit': '净利润'
  };

  const pick = () => {
    try { const q = new URLSearchParams(location.search).get('lang'); if (q === 'zh' || q === 'en') return q; } catch (e) {}
    try { const s = localStorage.getItem('rr-lang'); if (s === 'zh' || s === 'en') return s; } catch (e) {}
    return (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  };

  window.I18N = {
    dict: { en, zh },
    lang: pick(),
    get t() { return this.dict[this.lang]; },
    item(name) { return this.lang === 'zh' ? (ITEMS_ZH[name] || name) : name; },
    set(lang) { this.lang = lang; try { localStorage.setItem('rr-lang', lang); } catch (e) {} }
  };
})();
