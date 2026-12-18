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
  // Food Cost Check page: monthly item sales exported from the POS (Month, Category, Category/Item, Net sales,
  // Modifier name, Modifier qty. sold, Sold). Blank Category / Category/Item cells carry down from the row above.
  salesTab: 'Dish Sales',
  salesGid: '799747689',
  // POS categories that are not food (left out, like Alcohol and Drinks on the Weekly Budget page)
  salesExclude: ['Drinks', 'Alcohol'],
  // POS categories sold for delivery: their dishes use the delivery cost (with container) from the Cost tab
  salesDelivery: /uber|online|doordash|skip|fantuan|delivery/i,
  // POS name -> recipe name in the Cost tab, where the two differ. Dishes whose protein or size is a modifier
  // (Pad Thai + Chicken, Tom Yum Fish Hotpot + R - One Flavor) are matched to "Pad Thai Chicken", "... (R)" by themselves.
  // food cost % (of food sales) the dishes and the food bought should stay at or under
  foodCostTarget: 30,
  // food bought may differ from the recipe cost by this many points of sales (waste, staff meals, stock) and still look normal
  foodCostGap: 3,
  dishAlias: {
    'Meat Lover Platter (Great Value)': 'Meat Lover Platter',
    'Slow Braised Panang Curry Beef Ribs': 'Panang Curry Beef Ribs',
    'Crispy Soft Shell Crab Karee': 'Soft Shell Crab Karee',
    'Giant Pineapple Seafood Fried Rice': 'Pineapple Fried Rice',
    'Fried Rice - Tom Yum Crab & Fish Roe': 'Crab & Fish Roe Fried Rice',
    'Tom Yum Crab & Fish Roe Fried Rice': 'Crab & Fish Roe Fried Rice',
    'Classic Thai Style Fried Rice': 'Classic Thai Fried Rice',
    'Papaya Salad': 'Green Papaya Salad',
    'Pork Spring Roll': 'Pork Spring Roll (4 Pcs)',
    'House Made Crispy Pork Spring Roll': 'Pork Spring Roll (4 Pcs)',
    'Thai Style Chicken Wings': 'Chicken Wings (8 pcs)',
    'Signature Rib Eye Steak Salad': 'Rib Eye Steak Salad',
    'Pomelo Tuna Sashimi Salad': 'Pomelo Tuna Salad',
    'Thai Curry Fish Hotpot': 'Green Curry Fish Hotpot',
    'Creamy Tom Yum Seafood Soup': 'Tom Yum Seafood Soup',
    'Tom Kha Coconut Chicken Soup': 'Tom Kha Chicken Soup',
    'Golden Banana Rolls': 'Banana Rolls',
    'House Made Coconut Ice Cream': 'Coconut Ice Cream',
    'Coconut Ice Cream (1 Scoop)': 'Coconut Ice Cream',
    // names used from October 2026
    'Pad Kra Pow (Dinner)': 'Pad Kra Pow',
    'Spring Rolls Pork': 'Pork Spring Roll (4 Pcs)',
    'Chicken Satay (4pcs)': ['Chicken Satay', 4],
    'Mango Sticky Rice (Now)': 'Mango Sticky Rice',
    'Mango Sticky Rice (Later)': 'Mango Sticky Rice',
    'Durian Sticky Rice (Now)': 'Durian Sticky Rice',
    'Durian Sticky Rice (Later)': 'Durian Sticky Rice',
    'Classic Thai Style Fried Rice - Crab & Fish Roe': 'Crab & Fish Roe Fried Rice',
    'Classic Fried Rice with Crab & Fish Roe': 'Crab & Fish Roe Fried Rice',
    'Slow-Braised Panang Short Ribs': 'Panang Curry Beef Ribs',
    // lunch fish hotpot: the flavour is a modifier, regular size
    'Fish Hotpot (R) Tom Yum': 'Tom Yum Fish Hotpot (R)',
    'Fish Hotpot (R) Green Curry': 'Green Curry Fish Hotpot (R)',
    'Fish Hotpot (R) Nam Ya': 'Nam Ya Curry Fish Hotpot (R)',
    // recipes still to be costed in the Cost tab (counted once they have a cost)
    'Five-Spice Slow- Braised Pork Hock': 'Kao Kha Moo',
    'Thai Chicken Rice': 'Kao Mun Gai'
  },
  // Weekly Budget page: purchases (cost of goods sold) should stay at this % of sales.
  purchaseTarget: 25,
  // Weekly Budget is food only: these cost-of-goods lines from the P&L are left out
  budgetExclude: ['Alcohol', 'Drinks'],
  // Prime cost reference band (% of income) used across the dashboard.
  primeTarget: [60, 65],
  // Labour cost reference band (% of income) on the Labour & Payroll page.
  labourTarget: [25, 35]
};
