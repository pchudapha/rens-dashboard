// Where the dashboard reads its numbers.
// The sheet must stay shared as "Anyone with the link can view".
window.CONFIG = {
  sheetId: '1knh595zFUleYivTv1p7pCPiCNeUZpL5c14MSpkCV7HY',
  gid: '272673704',
  // Months are read from the P&L tab's header row ("Jan. 2025 / Current").
  // Only if that header is missing are the value columns read in order, starting from this month.
  firstMonth: '2025-01',
  // Optional tabs for the Staff Reimbursement and Payment Tracking pages (matched by tab name).
  reimbursementsTab: 'Reimbursement',
  paymentsTab: 'Payment Tracking',
  // Ren Robot invoices (dates are day/month/year); robotGid is used if the name is not found
  robotTab: 'Robot Rev.',
  robotGid: '18210549',
  // Recipe costing tab for the Cost per Dish page: one block per dish (title, No./Ingredients table, Dine-in and Delivery summary).
  // Found by name; dishGid is used if the name is not found. dishCostTarget is the food cost % a dish should stay at or under.
  dishTab: 'Cost',
  dishGid: '1689992807',
  dishCostTarget: 25,
  // Weekly Budget page: purchases (cost of goods sold) should stay at this % of sales.
  purchaseTarget: 25,
  // Weekly Budget is food only: these cost-of-goods lines from the P&L are left out
  budgetExclude: ['Alcohol', 'Drinks'],
  // Prime cost reference band (% of income) used across the dashboard.
  primeTarget: [60, 65],
  // Labour cost reference band (% of income) on the Labour & Payroll page.
  labourTarget: [25, 35]
};
