const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 4001;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const TOKEN_TTL = '1d';

// In-memory user store (no database). Keyed by normalised email.
// Data is lost when the service restarts.
const users = new Map();

const normaliseEmail = (email = '') => email.trim().toLowerCase();

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

const signToken = (u) =>
  jwt.sign({ sub: u.id, email: u.email, name: u.name }, JWT_SECRET, { expiresIn: TOKEN_TTL });

const readBearer = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '');

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'auth-service', users: users.size });
});

// POST /register  { name, email, password }
app.post('/register', async (req, res) => {
  const { name, email, password } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email and password are required' });
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return res.status(400).json({ error: 'please enter a valid email address' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'password must be at least 6 characters' });
  }

  const key = normaliseEmail(email);
  if (users.has(key)) {
    return res.status(409).json({ error: 'an account with this email already exists' });
  }

  const user = {
    id: randomUUID(),
    name: name.trim(),
    email: key,
    passwordHash: await bcrypt.hash(password, 10),
    createdAt: new Date().toISOString(),
  };
  users.set(key, user);

  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

// POST /login  { email, password }
app.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  const user = users.get(normaliseEmail(email));

  const ok = user && (await bcrypt.compare(password || '', user.passwordHash));
  if (!ok) {
    return res.status(401).json({ error: 'invalid email or password' });
  }

  res.json({ token: signToken(user), user: publicUser(user) });
});

// GET /me  (Authorization: Bearer <token>)
app.get('/me', (req, res) => {
  try {
    const payload = jwt.verify(readBearer(req), JWT_SECRET);
    const user = users.get(payload.email);
    if (!user) return res.status(401).json({ error: 'account no longer exists' });
    res.json({ user: publicUser(user) });
  } catch {
    res.status(401).json({ error: 'invalid or expired session' });
  }
});

app.listen(PORT, () => {
  console.log(`auth-service listening on port ${PORT}`);
});
