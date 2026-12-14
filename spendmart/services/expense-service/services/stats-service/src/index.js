const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());

const PORT = process.env.PORT || 4003;
const EXPENSE_URL = process.env.EXPENSE_SERVICE_URL || 'http://localhost:4002';
const DEFAULT_CURRENCY = (process.env.DEFAULT_CURRENCY || 'PKR').toUpperCase();
const CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Health', 'Entertainment', 'Other'];
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const round2 = (n) => Math.round(n * 100) / 100;

// Gateway already verified the JWT. Refuse anything without the user header.
const requireUser = (req, res, next) => {
  if (!req.headers['x-user-id']) return res.status(401).json({ error: 'sign in required' });
  next();
};
app.use('/stats', requireUser);

// Ask expense-service for this user's expenses (it only returns their own).
async function fetchExpenses(req) {
  const res = await fetch(`${EXPENSE_URL}/expenses`, {
    headers: { 'x-user-id': req.headers['x-user-id'] },
  });
  if (!res.ok) throw new Error(`expense-service responded ${res.status}`);
  const body = await res.json();
  return body.expenses;
}

function filterExpenses(items, { from, to, category }) {
  return items.filter(
    (e) =>
      (!from || e.date >= from) &&
      (!to || e.date <= to) &&
      (!category || e.category === category)
  );
}

// Pick the currency to chart: the requested one, or the one used most.
function resolveCurrency(requested, items) {
  if (requested) return String(requested).toUpperCase();
  const counts = {};
  for (const e of items) counts[e.currency] = (counts[e.currency] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : DEFAULT_CURRENCY;
}

// Wraps async handlers so errors become JSON responses instead of crashes.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    console.error(err.message);
    res.status(502).json({ error: 'could not load expenses right now' });
  }
};

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'stats-service' });
});

// GET /stats/summary?from=&to=&currency=
// Totals per currency (or just one currency if specified).
app.get(
  '/stats/summary',
  handle(async (req, res) => {
    const all = await fetchExpenses(req);
    const items = filterExpenses(all, req.query);
    const currencies = req.query.currency
      ? [String(req.query.currency).toUpperCase()]
      : [...new Set(items.map((e) => e.currency))];

    const byCurrency = currencies.map((cur) => {
      const rows = items.filter((e) => e.currency === cur);
      const amounts = rows.map((e) => e.amount);
      const total = amounts.reduce((a, b) => a + b, 0);
      return {
        currency: cur,
        total: round2(total),
        count: rows.length,
        average: rows.length ? round2(total / rows.length) : 0,
        highest: amounts.length ? Math.max(...amounts) : 0,
        lowest: amounts.length ? Math.min(...amounts) : 0,
      };
    });

    res.json({ byCurrency });
  })
);

// GET /stats/by-category?currency=&from=&to=
// Donut or pie chart data, sorted biggest first.
app.get(
  '/stats/by-category',
  handle(async (req, res) => {
    const all = await fetchExpenses(req);
    const currency = resolveCurrency(req.query.currency, all);
    const items = filterExpenses(all, req.query).filter((e) => e.currency === currency);

    const total = items.reduce((sum, e) => sum + e.amount, 0);
    const categories = CATEGORIES.map((category) => {
      const rows = items.filter((e) => e.category === category);
      const sum = rows.reduce((s, e) => s + e.amount, 0);
      return {
        category,
        total: round2(sum),
        count: rows.length,
        percent: total ? round2((sum / total) * 100) : 0,
      };
    })
      .filter((c) => c.count > 0)
      .sort((a, b) => b.total - a.total);

    res.json({ currency, total: round2(total), categories });
  })
);

// GET /stats/monthly?year=2026&currency=
// Always returns 12 months so bar charts line up.
app.get(
  '/stats/monthly',
  handle(async (req, res) => {
    const all = await fetchExpenses(req);
    const currency = resolveCurrency(req.query.currency, all);
    const year = Number(req.query.year) || new Date().getUTCFullYear();
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: 'year must be between 2000 and 2100' });
    }

    const items = all.filter((e) => e.currency === currency && e.date.startsWith(`${year}-`));
    const months = MONTH_LABELS.map((label, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      const rows = items.filter((e) => e.date.startsWith(key));
      return {
        month: key,
        label,
        total: round2(rows.reduce((s, e) => s + e.amount, 0)),
        count: rows.length,
      };
    });

    res.json({ currency, year, months });
  })
);

// GET /stats/daily?days=30&currency=
// Line chart data. Includes days with zero spending.
app.get(
  '/stats/daily',
  handle(async (req, res) => {
    const all = await fetchExpenses(req);
    const currency = resolveCurrency(req.query.currency, all);
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
    const items = all.filter((e) => e.currency === currency);

    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const total = items.filter((e) => e.date === date).reduce((s, e) => s + e.amount, 0);
      series.push({ date, total: round2(total) });
    }

    res.json({ currency, days, series });
  })
);

app.use((_req, res) => {
  res.status(404).json({ error: 'route not found' });
});

app.listen(PORT, () => {
  console.log(`stats-service listening on port ${PORT}`);
});
