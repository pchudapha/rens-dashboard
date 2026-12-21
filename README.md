# Rens Cafe & Bistro — P&L Dashboard

Profit & loss dashboard for Rens Cafe & Bistro (Ren Robot Ltd.), in English and Simplified Chinese.

## Where the numbers come from

Each time the page opens it reads the **P&L** tab of the company Google Sheet live (set in `config.js`).

- The sheet must stay shared as **Anyone with the link can view**.
- Months come from the tab's header row ("Jan. 2025" over "Current / % of Income"). The "Total" columns are skipped.
- To add a month, add its column pair with the month in the header. Months with no income yet are ignored.
- If the header row is ever removed, value columns are read in pairs starting from `firstMonth` in `config.js`.
- **Staff Reimbursement** reads an optional tab named `Reimbursements` (columns: Date, Staff, Category, Description, Amount, Status, Paid date; Status is Pending, Approved, Paid or Rejected).
- **Payment Tracking** reads the `Payment Tracking` tab (columns: 收款人, Invoice #, Amount, Deadline, Paid?, Payment Date, Invoice, Confirmation Sent). Invoice = 有 means on file; Confirmation Sent blank or X means not needed.
- Until a tab exists, its page shows the columns to add. Tab names are set in `config.js`.
- **Cost per Dish** reads an optional tab named `Cost per Dish`, one row per ingredient (columns: Dish, Category, Selling price, Ingredient, Quantity, Unit, Cost per unit). A dish is green at or under `dishCostTarget` (25%) food cost, red above.
- **Food Cost Check** reads the `Dish Sales` tab (the POS item sales report, one block per month with a `Month` column; blank Category / Category/Item cells carry down). Only dine-in dishes that have a recipe in the `Cost` tab are counted: dishes sold × dine-in recipe cost gives the food cost by recipe. It is shown next to food bought in the P&L (Alcohol and Drinks left out) and a fixed target, `foodCostTarget` in `config.js`. POS names that differ from recipe names are paired in `dishAlias`; protein and size modifiers (Pad Thai + Chicken, R - One Flavor) are matched automatically.
- **P&L** shows the P&L tab as it is, one year at a time (amounts or % of income, with a year total). The P&L charts all sit on **Overview**. The main area is white and chart marks are navy/steel blues; green and red colour only the numbers (good / needs attention). Green is used only in the sidebar.
- Charts show the selected year only, with a dashed straight-line trend and a chip giving the average change per month.
- Targets (`config.js`): prime cost 60% of income, labour 35% of income, food purchases and food cost 25% of food sales (Weekly Budget, Cost per Dish, Food Cost Check).
- If Google Sheets can't be reached, the page shows the copy in `snapshot.js` with a notice.

## Access

One shared password, like the EV dashboard. `middleware.js` sends anyone not signed in to `/login`; the right password sets a signed cookie for 12 hours. `/logout` (the Sign out link in the sidebar) signs that browser out.

Set in Vercel → Project → Settings → Environment Variables (Production), then redeploy:

- `DASHBOARD_PASSWORD`: the password everyone types
- `SESSION_SECRET`: a long random string (at least 16 characters) that signs the cookie

Until both are set, the login page says the password is not set up and the dashboard stays locked. Changing either signs everyone out.

Phones and tablets (iPad included) get a "computer only" notice: `middleware.js` refuses the page to phone and tablet browsers, and the check at the top of `index.html` also catches an iPad asking for the desktop site.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page layout |
| `styles.css` | Styles, light and dark themes |
| `config.js` | Sheet id, tab id, optional tab names, targets |
| `i18n.js` | English and Chinese text |
| `app.js` | Loading, calculations and charts (d3) |
| `snapshot.js` | Fallback copy of the sheet |
| `middleware.js` | Password sign-in; phones and tablets refused |

Language: toggle in the top-right corner, or open with `?lang=en` / `?lang=zh`.

Deployed on Vercel from the `main` branch: every push to `main` goes to production.
