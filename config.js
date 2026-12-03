// Where the dashboard reads its numbers.
// The sheet must stay shared as "Anyone with the link can view".
window.CONFIG = {
  sheetId: '1knh595zFUleYivTv1p7pCPiCNeUZpL5c14MSpkCV7HY',
  gid: '272673704',
  // The P&L tab has no month header row: its value columns are read in order, starting from this month.
  firstMonth: '2025-01',
  // Prime cost reference band (% of income) used across the dashboard.
  primeTarget: [60, 65],
  // Labour cost reference band (% of income) on the Labour & Payroll page.
  labourTarget: [25, 35]
};
