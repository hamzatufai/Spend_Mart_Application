import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// Load .env from THIS folder, regardless of where node was started.
config({ path: fileURLToPath(new URL("./.env", import.meta.url)) });

const PORT = Number(process.env.PORT) || 5001;
const JWT_SECRET =
  process.env.JWT_SECRET || "local-development-secret-change-this";
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Non-secret fingerprint: both services should print the same value.
const secretFingerprint = createHash("sha256")
  .update(JWT_SECRET)
  .digest("hex")
  .slice(0, 8);
console.log(`[auth-service] JWT_SECRET fingerprint: ${secretFingerprint}`);
if (!process.env.JWT_SECRET) {
  console.warn(
    "[auth-service] JWT_SECRET is not set in auth-service/.env. Using the built-in default. " +
      "Set the same JWT_SECRET in expense-service/.env.",
  );
}

// Demo-only in-memory storage. All accounts are lost on restart.
const users = new Map(); // id -> { id, name, email, passwordHash }

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: CLIENT_ORIGIN.split(",").map((s) => s.trim()) }));
app.use(express.json({ limit: "10kb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));

app.get("/health", (_req, res) =>
  res.json({
    service: "auth-service",
    status: "ok",
    secret: secretFingerprint,
  }),
);

function bodyOf(req) {
  return req.body && typeof req.body === "object" ? req.body : {};
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function findByEmail(email) {
  for (const user of users.values()) {
    if (user.email === email) return user;
  }
  return null;
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}

function createToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "2h",
  });
}

app.post("/api/auth/register", async (req, res) => {
  try {
    const body = bodyOf(req);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";

    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ message: "Name, email and password are required." });
    }
    if (name.length > 80) {
      return res
        .status(400)
        .json({ message: "Name must be 80 characters or fewer." });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }
    if (password.length < 8 || password.length > 72) {
      return res
        .status(400)
        .json({ message: "Password must be 8 to 72 characters." });
    }
    if (findByEmail(email)) {
      return res
        .status(409)
        .json({ message: "An account with this email already exists." });
    }

    const user = {
      id: randomUUID(),
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
    };
    users.set(user.id, user);

    return res.status(201).json({
      message: "Account created. Please sign in.",
      user: publicUser(user),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Could not create account." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const body = bodyOf(req);
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";

    const user = findByEmail(email);
    const valid = Boolean(
      user && password && (await bcrypt.compare(password, user.passwordHash)),
    );
    if (!valid) {
      return res.status(401).json({ message: "Incorrect email or password." });
    }

    return res.json({ token: createToken(user), user: publicUser(user) });
  } catch (err) {
    console.error(err);
    return res
      .status(500)
      .json({ message: "Could not sign you in. Please try again." });
  }
});

app.get("/api/auth/me", (req, res) => {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) {
    return res.status(401).json({ message: "Please sign in to continue." });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    const user = users.get(payload.sub);
    if (!user) {
      // Happens after an auth-service restart: the token is valid but the account is gone.
      return res
        .status(401)
        .json({ message: "Account not found. Please register again." });
    }
    return res.json({ user: publicUser(user) });
  } catch (err) {
    console.warn(`[auth-service] /me rejected token: ${err.message}`);
    return res
      .status(401)
      .json({ message: "Session expired. Please sign in again." });
  }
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
    console.log(`Auth service running at http://localhost:${PORT}`),
  );
}

export default app;
