import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";

// Load .env from THIS folder, regardless of where node was started.
config({ path: fileURLToPath(new URL("./.env", import.meta.url)) });

const PORT = Number(process.env.PORT) || 5002;
const JWT_SECRET =
  process.env.JWT_SECRET || "local-development-secret-change-this";
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Non-secret fingerprint: must match the auth-service value exactly.
const secretFingerprint = createHash("sha256")
  .update(JWT_SECRET)
  .digest("hex")
  .slice(0, 8);
console.log(`[expense-service] JWT_SECRET fingerprint: ${secretFingerprint}`);
if (!process.env.JWT_SECRET) {
  console.warn(
    "[expense-service] JWT_SECRET is not set in expense-service/.env. Using the built-in default. " +
      "Set the same JWT_SECRET in auth-service/.env.",
  );
}

// Demo-only in-memory storage: userId -> transactions. Cleared on restart.
const expenses = new Map();

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: CLIENT_ORIGIN.split(",").map((s) => s.trim()) }));
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_req, res) =>
  res.json({
    service: "expense-service",
    status: "ok",
    secret: secretFingerprint,
  }),
);

const expenseLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300 });

function describeJwtError(err) {
  if (err.name === "TokenExpiredError") {
    return "Your session has expired. Please sign in again.";
  }
  if (err.message === "invalid signature") {
    return "The expense service could not verify your session because its JWT_SECRET differs from the auth service. Set the same JWT_SECRET in both .env files and restart both services.";
  }
  return "Your session is invalid. Please sign in again.";
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token) {
    return res.status(401).json({ message: "Please sign in to continue." });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || !payload.sub) {
      throw new Error("Token has no subject");
    }
    req.userId = payload.sub;
    return next();
  } catch (err) {
    console.warn(`[expense-service] auth rejected: ${err.message}`);
    return res.status(401).json({ message: describeJwtError(err) });
  }
}

app.use("/api/expenses", expenseLimiter, requireAuth);

function itemsFor(userId) {
  if (!expenses.has(userId)) expenses.set(userId, []);
  return expenses.get(userId);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function parseExpense(raw) {
  const body = raw && typeof raw === "object" ? raw : {};
  const title = String(body.title ?? "").trim();
  const category = String(body.category ?? "").trim();
  const type = String(body.type ?? "");
  const date = String(body.date ?? "");
  const note = String(body.note ?? "").trim();
  const amount = Number(body.amount);

  if (!title || title.length > 80)
    return {
      error: "Description is required and must be 80 characters or fewer.",
    };
  if (!Number.isFinite(amount) || amount <= 0)
    return { error: "Amount must be a positive number." };
  if (!["expense", "income"].includes(type))
    return { error: "Type must be expense or income." };
  if (!category) return { error: "Category is required." };
  if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date)))
    return { error: "Date must be in YYYY-MM-DD format." };
  if (note.length > 180)
    return { error: "Note must be 180 characters or fewer." };

  return {
    data: { title, category, type, date, note, amount: round2(amount) },
  };
}

app.get("/api/expenses", (req, res) => {
  const items = [...itemsFor(req.userId)].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  res.json({ expenses: items });
});

app.post("/api/expenses", (req, res) => {
  const { data, error } = parseExpense(req.body);
  if (error) return res.status(400).json({ message: error });
  const item = { id: randomUUID(), ...data };
  itemsFor(req.userId).push(item);
  res.status(201).json({ expense: item });
});

app.put("/api/expenses/:id", (req, res) => {
  const { data, error } = parseExpense(req.body);
  if (error) return res.status(400).json({ message: error });
  const items = itemsFor(req.userId);
  const index = items.findIndex((x) => x.id === req.params.id);
  if (index < 0)
    return res.status(404).json({ message: "Transaction not found." });
  items[index] = { ...items[index], ...data };
  res.json({ expense: items[index] });
});

app.delete("/api/expenses/:id", (req, res) => {
  const items = itemsFor(req.userId);
  const index = items.findIndex((x) => x.id === req.params.id);
  if (index < 0)
    return res.status(404).json({ message: "Transaction not found." });
  items.splice(index, 1);
  res.json({ message: "Transaction deleted." });
});

app.get("/api/expenses/stats/summary", (req, res) => {
  const items = itemsFor(req.userId);
  const incomeItems = items.filter((x) => x.type === "income");
  const expenseItems = items.filter((x) => x.type === "expense");
  const sum = (list) => round2(list.reduce((s, x) => s + x.amount, 0));

  const income = sum(incomeItems);
  const expense = sum(expenseItems);

  const categoryTotals = new Map();
  for (const x of expenseItems) {
    categoryTotals.set(
      x.category,
      (categoryTotals.get(x.category) || 0) + x.amount,
    );
  }
  const byCategory = [...categoryTotals]
    .map(([category, total]) => ({ category, total: round2(total) }))
    .sort((a, b) => b.total - a.total);

  const now = new Date();
  const monthly = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      month: d.toLocaleString("en-US", { month: "short" }),
      income: sum(incomeItems.filter((x) => x.date.startsWith(key))),
      expense: sum(expenseItems.filter((x) => x.date.startsWith(key))),
    };
  });

  res.json({
    income,
    expense,
    balance: round2(income - expense),
    count: items.length,
    byCategory,
    monthly,
  });
});

app.use((_req, res) => res.status(404).json({ message: "Route not found." }));

app.use((err, _req, res, _next) => {
  if (err.type === "entity.parse.failed")
    return res
      .status(400)
      .json({ message: "Request body must be valid JSON." });
  if (err.type === "entity.too.large")
    return res.status(413).json({ message: "Request body is too large." });
  console.error(err);
  return res
    .status(500)
    .json({ message: "Something went wrong on the server." });
});

// On Vercel serverless, export the app instead of listening on a port.
if (process.env.VERCEL !== "1") {
  app.listen(PORT, () =>
    console.log(`Expense service running at http://localhost:${PORT}`),
  );
}

export default app;
