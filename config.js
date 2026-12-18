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
  // Weekly Budget page: food supplier bills (accounting export of Cost of Goods Sold by account: one row per bill line, category in Account Name; dates day/month/year)
  billsTab: 'COGS',
  billsGid: '120688642',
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
  foodCostTarget: 25,
  // food bought may differ from the recipe cost by this many points of sales (waste, staff meals, stock) and still look normal
  foodCostGap: 3,
  // dishes in a set whose flavour is picked as a separate modifier: dish → { flavour modifier → recipe }
  comboFlavour: {
    'Fish HotPot': { 'Tomyum': 'Tom Yum Fish Hotpot (R)', 'Green Curry': 'Green Curry Fish Hotpot (R)', 'Namya': 'Nam Ya Curry Fish Hotpot (R)' }
  },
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
    'Golden Banana Rolls (Now)': 'Banana Rolls',
    'Golden Banana Rolls (Later)': 'Banana Rolls',
    'Golden Deep Fried Banana Rolls': 'Banana Rolls',
    'Durian Sticky Rice (Now)': 'Durian Sticky Rice',
    'Durian Sticky Rice (Later)': 'Durian Sticky Rice',
    'Classic Thai Style Fried Rice - Crab & Fish Roe': 'Crab & Fish Roe Fried Rice',
    'Classic Fried Rice with Crab & Fish Roe': 'Crab & Fish Roe Fried Rice',
    'Slow-Braised Panang Short Ribs': 'Panang Curry Beef Ribs',
    // Spring Rolls with no choice made are pork
    'Spring Rolls': 'Pork Spring Roll (4 Pcs)',
    // lunch menu recipes (lunch dishes are not matched to the dinner recipes)
    'Five-Spice Slow- Braised Pork Hock': 'Kao Kha Moo',
    'Thai Chicken Rice': 'Kao Mun Gai'
  },
  // Weekly Budget page: purchases (cost of goods sold) should stay at this % of food sales.
  purchaseTarget: 25,
  // Weekly Budget is food only: these cost-of-goods lines from the P&L are left out
  budgetExclude: ['Alcohol', 'Drinks'],
  // Prime cost target (% of income): cost of goods 25% + labour 35%.
  primeTarget: 60,
  // Labour cost target (% of income) on the Labour & Payroll page.
  labourTarget: 35
};
