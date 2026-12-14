const express = require('express');
const cors = require('cors');
const { randomUUID } = require('crypto');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 4002;
const DEFAULT_CURRENCY = (process.env.DEFAULT_CURRENCY || 'PKR').toUpperCase();
const CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Health', 'Entertainment', 'Other'];

// In-memory storage: userId -> array of expenses. Lost on restart.
const store = new Map();
const listFor = (uid) => {
  if (!store.has(uid)) store.set(uid, []);
  return store.get(uid);
};

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

// Gateway verifies the JWT and sets x-user-id. Refuse anything without it.
const requireUser = (req, res, next) => {
  const uid = req.headers['x-user-id'];
  if (!uid) return res.status(401).json({ error: 'sign in required' });
  req.userId = uid;
  next();
};

// Validates only the fields present in body. partial=true for updates.
function parseExpense(body, partial = false) {
  const errors = [];
  const data = {};

  if (!partial || body.amount !== undefined) {
    const amount = Number(body.amount);
    if (body.amount === undefined || body.amount === '' || !Number.isFinite(amount) || amount <= 0) {
      errors.push('amount must be a number greater than 0');
    } else {
      data.amount = Math.round(amount * 100) / 100;
    }
  }

  if (!partial || body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) {
      errors.push(`category must be one of: ${CATEGORIES.join(', ')}`);
    } else {
      data.category = body.category;
    }
  }

  if (!partial || body.date !== undefined) {
    const date = body.date ?? new Date().toISOString().slice(0, 10);
    if (!isDate(date)) errors.push('date must be in YYYY-MM-DD format');
    else data.date = date;
  }

  if (!partial || body.currency !== undefined) {
    const cur = String(body.currency ?? DEFAULT_CURRENCY).toUpperCase();
    if (!/^[A-Z]{3}$/.test(cur)) errors.push('currency must be a 3-letter code, e.g. PKR, USD, GBP');
    else data.currency = cur;
  }

  if (!partial || body.note !== undefined) {
    const note = String(body.note ?? '').trim();
    if (note.length > 200) errors.push('note must be 200 characters or less');
    else data.note = note;
  }

  return { errors, data };
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'expense-service' });
});

// Public metadata for the frontend dropdowns
app.get('/expenses/categories', (_req, res) => {
  res.json({ categories: CATEGORIES, defaultCurrency: DEFAULT_CURRENCY });
});

app.use('/expenses', requireUser);

// GET /expenses?category=Food&from=2026-01-01&to=2026-12-31
app.get('/expenses', (req, res) => {
  let items = [...listFor(req.userId)];
  const { category, from, to } = req.query;

  if (category) items = items.filter((e) => e.category === category);
  if (from) items = items.filter((e) => e.date >= from);
  if (to) items = items.filter((e) => e.date <= to);

  items.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  res.json({ count: items.length, expenses: items });
});

// GET /expenses/:id
app.get('/expenses/:id', (req, res) => {
  const expense = listFor(req.userId).find((e) => e.id === req.params.id);
  if (!expense) return res.status(404).json({ error: 'expense not found' });
  res.json({ expense });
});

// POST /expenses  { amount, category, date?, currency?, note? }
app.post('/expenses', (req, res) => {
  const { errors, data } = parseExpense(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });

  const now = new Date().toISOString();
  const expense = { id: randomUUID(), ...data, createdAt: now, updatedAt: now };
  listFor(req.userId).push(expense);
  res.status(201).json({ expense });
});

// PUT /expenses/:id  (send only the fields to change)
app.put('/expenses/:id', (req, res) => {
  const items = listFor(req.userId);
  const idx = items.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'expense not found' });

  const { errors, data } = parseExpense(req.body || {}, true);
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });
  if (Object.keys(data).length === 0) return res.status(400).json({ error: 'nothing to update' });

  items[idx] = { ...items[idx], ...data, updatedAt: new Date().toISOString() };
  res.json({ expense: items[idx] });
});

// DELETE /expenses/:id
app.delete('/expenses/:id', (req, res) => {
  const items = listFor(req.userId);
  const idx = items.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'expense not found' });

  const [removed] = items.splice(idx, 1);
  res.json({ deleted: removed });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'route not found' });
});

app.listen(PORT, () => {
  console.log(`expense-service listening on port ${PORT}`);
});
