const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();
app.use(cors());

// Do NOT parse the body here. The proxy streams it untouched to each service.

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const AUTH_URL = process.env.AUTH_SERVICE_URL || 'http://localhost:4001';
const EXPENSE_URL = process.env.EXPENSE_SERVICE_URL || 'http://localhost:4002';
const STATS_URL = process.env.STATS_SERVICE_URL || 'http://localhost:4003';

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'api-gateway' });
});

// 1. Public routes: registration and sign-in. No token needed.
app.use(
  '/api/auth',
  createProxyMiddleware({
    target: AUTH_URL,
    changeOrigin: true,
    pathRewrite: { '^/api/auth': '' },
  })
);

// 2. Guard: every other /api route requires a valid JWT.
app.use('/api', (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.replace(/^Bearer\s+/i, '');

  if (!token) {
    return res.status(401).json({ error: 'sign in required' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    // Pass identity downstream so services never trust a raw client header.
    req.headers['x-user-id'] = payload.sub;
    req.headers['x-user-email'] = payload.email;
    next();
  } catch {
    return res.status(401).json({ error: 'session expired, please sign in again' });
  }
});

// 3. Protected service routes
app.use(
  '/api/expenses',
  createProxyMiddleware({
    target: EXPENSE_URL,
    changeOrigin: true,
    pathRewrite: { '^/api/expenses': '/expenses' },
  })
);

app.use(
  '/api/stats',
  createProxyMiddleware({
    target: STATS_URL,
    changeOrigin: true,
    pathRewrite: { '^/api/stats': '/stats' },
  })
);

app.use((_req, res) => {
  res.status(404).json({ error: 'route not found' });
});

app.listen(PORT, () => {
  console.log(`api-gateway listening on port ${PORT}`);
});
