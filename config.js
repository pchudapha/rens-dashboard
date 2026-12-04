// Where the dashboard reads its numbers.
// The sheet must stay shared as "Anyone with the link can view".
window.CONFIG = {
  sheetId: '1knh595zFUleYivTv1p7pCPiCNeUZpL5c14MSpkCV7HY',
  gid: '272673704',
  // Months are read from the P&L tab's header row ("Jan. 2025 / Current").
  // Only if that header is missing are the value columns read in order, starting from this month.
  firstMonth: '2025-01',
  // Optional tabs for the Staff Reimbursement and Payment Tracking pages (matched by tab name).
  reimbursementsTab: 'Reimbursements',
  paymentsTab: 'Payment Tracking',
  // Optional recipe tab for the Cost per Dish page, and the food cost % a dish should stay at or under.
  dishTab: 'Cost per Dish',
  dishCostTarget: 30,
  // Prime cost reference band (% of income) used across the dashboard.
  primeTarget: [60, 65],
  // Labour cost reference band (% of income) on the Labour & Payroll page.
  labourTarget: [25, 35]
};
