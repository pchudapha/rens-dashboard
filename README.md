# Rens Cafe & Bistro — P&L Dashboard

Profit & loss dashboard for Rens Cafe & Bistro (Ren Robot Ltd.), in English and Simplified Chinese.

## Where the numbers come from

Each time the page opens it reads the **P&L** tab of the company Google Sheet live (set in `config.js`).

- The sheet must stay shared as **Anyone with the link can view**.
- The tab has no month header row. Value columns are read in pairs (amount, % of income) starting from `firstMonth` in `config.js`; the last pair is detected as the grand total.
- To add a month, insert its column pair before the total column. Months with no income yet are ignored.
- If Google Sheets can't be reached, the page shows the copy in `snapshot.js` with a notice.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page layout |
| `styles.css` | Styles, light and dark themes |
| `config.js` | Sheet id, tab id, first month, prime-cost target |
| `i18n.js` | English and Chinese text |
| `app.js` | Loading, calculations and charts (d3) |
| `snapshot.js` | Fallback copy of the sheet |

Language: toggle in the sidebar, or open with `?lang=en` / `?lang=zh`.

Deployed on Vercel from the `main` branch: every push to `main` goes to production.
