import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Wallet,
  LayoutDashboard,
  ArrowLeftRight,
  ChartNoAxesCombined,
  Settings,
  LogOut,
  Plus,
  Search,
  Moon,
  Sun,
  TrendingUp,
  TrendingDown,
  CreditCard,
  Trash2,
  Pencil,
  X,
  Menu,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  ShieldCheck,
  Mail,
  Lock,
  UserRound,
  CalendarDays,
  SlidersHorizontal,
  PiggyBank,
  Receipt,
  Target,
  Tags,
  RotateCcw,
} from "lucide-react";

const AUTH_URL = import.meta.env.VITE_AUTH_URL || "http://localhost:5001";
const EXPENSE_URL = import.meta.env.VITE_EXPENSE_URL || "http://localhost:5002";
const TOKEN_KEY = "sm_token";
const THEME_KEY = "sm_theme";
const KPI_KEY = "sm_kpis";

const COLORS = [
  "#7c5cf6",
  "#27b88a",
  "#f2a35e",
  "#4f9df7",
  "#e5566d",
  "#c084fc",
  "#f7c948",
  "#2dd4bf",
];

const CATEGORIES = [
  "Food & Dining",
  "Transport",
  "Shopping",
  "Bills & Utilities",
  "Entertainment",
  "Health",
  "Education",
  "Travel",
  "Salary",
  "Other",
];

const PERIODS = [
  { id: "3m", label: "3M", name: "Last 3 months" },
  { id: "6m", label: "6M", name: "Last 6 months" },
  { id: "12m", label: "12M", name: "Last 12 months" },
  { id: "year", label: "Year", name: "Calendar year" },
  { id: "custom", label: "Custom", name: "Custom range" },
  { id: "all", label: "All", name: "All time" },
];

const DEFAULT_KPIS = ["balance", "income", "expense", "count"];

const money = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(Number(n || 0));

const pad = (n) => String(n).padStart(2, "0");
const round2 = (n) => Math.round(n * 100) / 100;
const kFormat = (v) =>
  `$${Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + "k" : v}`;

// Local date (not UTC) so the default date matches the user's calendar.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

// Key for the month n months before the current month, e.g. "2026-07".
const monthOffsetKey = (n) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  return monthKey(d);
};

// "2026-10" -> "Oct 26" (or "Oct" when withYear is false).
const monthLabel = (key, withYear = false) => {
  const [y, m] = key.split("-").map(Number);
  const short = new Date(y, m - 1, 1).toLocaleString("en-US", {
    month: "short",
  });
  return withYear ? `${short} ${String(y).slice(2)}` : short;
};

// Every "YYYY-MM" key from `from` to `to`, inclusive, capped at 60 months.
function monthRange(from, to) {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  const out = [];
  let y = fy;
  let m = fm;
  while (y * 12 + m <= ty * 12 + tm && out.length < 60) {
    out.push(`${y}-${pad(m)}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

// Months for the custom range, in order, even if the user picked "to" first.
function customKeys(custom) {
  if (!custom.from || !custom.to) return [];
  const [a, b] =
    custom.from <= custom.to
      ? [custom.from, custom.to]
      : [custom.to, custom.from];
  return monthRange(a, b);
}

// Show every x-axis label. Long ranges get angled labels so they stay readable.
const xTick = (count) => ({
  tick: {
    fill: "var(--muted)",
    fontSize: 11,
    angle: count > 18 ? -35 : 0,
    textAnchor: count > 18 ? "end" : "middle",
  },
  height: count > 18 ? 60 : 30,
});

const KPI_CATALOG = [
  {
    id: "balance",
    title: "Net balance",
    hint: "Income minus expenses",
    icon: Wallet,
    tone: "purple",
    format: (m) => money(m.balance),
  },
  {
    id: "income",
    title: "Total income",
    hint: "Money coming in",
    icon: TrendingUp,
    tone: "green",
    format: (m) => money(m.income),
  },
  {
    id: "expense",
    title: "Total expenses",
    hint: "Money going out",
    icon: TrendingDown,
    tone: "orange",
    format: (m) => money(m.expense),
  },
  {
    id: "count",
    title: "Transactions",
    hint: "Recorded in this period",
    icon: CreditCard,
    tone: "blue",
    format: (m) => m.count,
  },
  {
    id: "savings",
    title: "Savings rate",
    hint: "Share of income kept",
    icon: PiggyBank,
    tone: "green",
    format: (m) => `${m.savingsRate.toFixed(1)}%`,
  },
  {
    id: "avg",
    title: "Average expense",
    hint: "Per expense transaction",
    icon: Receipt,
    tone: "orange",
    format: (m) => money(m.avgExpense),
  },
  {
    id: "largest",
    title: "Largest expense",
    hint: "Biggest single outflow",
    icon: Target,
    tone: "blue",
    format: (m) => money(m.largest),
  },
  {
    id: "topCategory",
    title: "Top category",
    hint: "Where most money goes",
    icon: Tags,
    tone: "purple",
    format: (m) => m.topCategory || "—",
  },
];

const axisTick = { fill: "var(--muted)", fontSize: 11 };
const tooltipStyle = {
  background: "var(--panel)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  color: "var(--text)",
};

const expenseApi = axios.create({
  baseURL: EXPENSE_URL,
  timeout: 10000,
  headers: { "Content-Type": "application/json" },
});
const authApi = axios.create({ baseURL: AUTH_URL, timeout: 10000 });

// Attach the token to every expense request, read fresh from storage.
expenseApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

function errorMessage(err, fallback) {
  if (!err.response) {
    return "Cannot reach the server. Make sure the backend services are running.";
  }
  return err.response.data?.message || fallback;
}

function readKpis() {
  try {
    const saved = JSON.parse(localStorage.getItem(KPI_KEY));
    if (Array.isArray(saved)) {
      return saved.filter((id) => KPI_CATALOG.some((k) => k.id === id));
    }
  } catch {
    // Corrupted storage: fall back to defaults.
  }
  return DEFAULT_KPIS;
}

// Computes every number and series for the selected period, in the browser.
function buildAnalytics(items, period, year, custom) {
  const now = new Date();
  const thisYear = now.getFullYear();
  const itemYears = items.map((x) => Number(x.date.slice(0, 4)));

  let scoped;
  let buckets;
  let size = 7; // compare the first 7 characters: YYYY-MM

  if (period === "custom") {
    const active = customKeys(custom).filter((k) => !custom.hidden.includes(k));
    const keySet = new Set(active);
    scoped = items.filter((x) => keySet.has(x.date.slice(0, 7)));
    buckets = active.map((k) => ({ key: k, label: monthLabel(k, true) }));
  } else if (period === "all") {
    scoped = items;
    size = 4; // YYYY
    const firstYear = itemYears.length
      ? Math.min(...itemYears, thisYear)
      : thisYear;
    const lastYear = itemYears.length
      ? Math.max(...itemYears, thisYear)
      : thisYear;
    buckets = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => {
      const y = String(firstYear + i);
      return { key: y, label: y };
    });
  } else if (period === "year") {
    scoped = items.filter((x) => x.date.startsWith(`${year}-`));
    buckets = Array.from({ length: 12 }, (_, i) => ({
      key: `${year}-${pad(i + 1)}`,
      label: new Date(year, i, 1).toLocaleString("en-US", { month: "short" }),
    }));
  } else {
    const n = { "3m": 3, "6m": 6, "12m": 12 }[period] || 6;
    const startKey = monthOffsetKey(n - 1);
    scoped = items.filter((x) => x.date.slice(0, 7) >= startKey);
    buckets = Array.from({ length: n }, (_, i) => {
      const d = new Date(thisYear, now.getMonth() - (n - 1 - i), 1);
      return {
        key: monthKey(d),
        label: d.toLocaleString("en-US", { month: "short" }),
      };
    });
  }

  const series = buckets.map((b) => {
    let income = 0;
    let expense = 0;
    for (const x of scoped) {
      if (x.date.slice(0, size) !== b.key) continue;
      if (x.type === "income") income += x.amount;
      else expense += x.amount;
    }
    const net = income - expense;
    return {
      label: b.label,
      income: round2(income),
      expense: round2(expense),
      net: round2(net),
      savingsPct: income > 0 ? round2((net / income) * 100) : 0,
    };
  });

  let running = 0;
  const trend = series.map((s) => {
    running += s.net;
    return { label: s.label, balance: round2(running) };
  });

  const incomeItems = scoped.filter((x) => x.type === "income");
  const expenseItems = scoped.filter((x) => x.type === "expense");
  const sum = (list) => round2(list.reduce((s, x) => s + x.amount, 0));
  const income = sum(incomeItems);
  const expense = sum(expenseItems);

  const catMap = new Map();
  for (const x of expenseItems) {
    catMap.set(x.category, (catMap.get(x.category) || 0) + x.amount);
  }
  const categories = [...catMap]
    .map(([name, value]) => ({ name, value: round2(value) }))
    .sort((a, b) => b.value - a.value);

  const metrics = {
    balance: round2(income - expense),
    income,
    expense,
    count: scoped.length,
    savingsRate: income ? ((income - expense) / income) * 100 : 0,
    avgExpense: expenseItems.length ? expense / expenseItems.length : 0,
    largest: expenseItems.reduce((m, x) => Math.max(m, x.amount), 0),
    topCategory: categories[0]?.name || "",
  };

  return { metrics, series, trend, categories, scoped };
}

function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem(TOKEN_KEY) || "",
  );
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(() =>
    Boolean(localStorage.getItem(TOKEN_KEY)),
  );
  const [theme, setTheme] = useState(
    () => localStorage.getItem(THEME_KEY) || "light",
  );
  const [authMode, setAuthMode] = useState("login");
  const [authBusy, setAuthBusy] = useState(false);
  const [page, setPage] = useState("Overview");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [period, setPeriod] = useState("6m");
  const [year, setYear] = useState(new Date().getFullYear());
  const [custom, setCustom] = useState(() => ({
    from: monthOffsetKey(5),
    to: monthKey(new Date()),
    hidden: [],
  }));
  const [showCustomize, setShowCustomize] = useState(false);
  const [kpis, setKpis] = useState(readKpis);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(KPI_KEY, JSON.stringify(kpis));
  }, [kpis]);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setUser(null);
    setChecking(false);
    setItems([]);
    setPage("Overview");
    setError("");
  }, []);

  // Only a 401 from /api/auth/me signs the user out.
  useEffect(() => {
    if (!token) {
      setChecking(false);
      return;
    }
    let active = true;
    setChecking(true);
    authApi
      .get("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => {
        if (active) setUser(r.data.user);
      })
      .catch((e) => {
        if (!active) return;
        if (e.response?.status === 401) logout();
        else setError(errorMessage(e, "Could not verify your session."));
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [token, logout]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await expenseApi.get("/api/expenses");
      setItems(data.expenses || []);
    } catch (e) {
      const msg = errorMessage(e, "Could not load your transactions.");
      setError(
        e.response?.status === 401
          ? `${msg} The expense service did not accept your session. Check that JWT_SECRET matches in both .env files.`
          : msg,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) loadData();
  }, [user, loadData]);

  async function handleAuth(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    setError("");
    setAuthBusy(true);
    try {
      if (authMode === "register") {
        await authApi.post("/api/auth/register", payload);
        form.reset();
        setAuthMode("login");
        setError("Account created. Sign in with your new account.");
      } else {
        const { data } = await authApi.post("/api/auth/login", payload);
        if (!data?.token) {
          setError(
            "Sign-in failed: the server did not return a session token.",
          );
          return;
        }
        localStorage.setItem(TOKEN_KEY, data.token);
        setChecking(true);
        setItems([]);
        setUser(data.user || null);
        setToken(data.token);
      }
    } catch (err) {
      setError(errorMessage(err, "Authentication failed. Please try again."));
    } finally {
      setAuthBusy(false);
    }
  }

  async function saveExpense(data) {
    try {
      if (editing) await expenseApi.put(`/api/expenses/${editing.id}`, data);
      else await expenseApi.post("/api/expenses", data);
      setModal(false);
      setEditing(null);
      await loadData();
    } catch (e) {
      // Thrown so the modal shows the message and stays open.
      throw new Error(errorMessage(e, "Could not save transaction."));
    }
  }

  async function deleteExpense(id) {
    if (!window.confirm("Delete this transaction?")) return;
    try {
      await expenseApi.delete(`/api/expenses/${id}`);
      await loadData();
    } catch (e) {
      setError(errorMessage(e, "Could not delete transaction."));
    }
  }

  function toggleKpi(id) {
    setKpis((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleMonth(key) {
    setCustom((c) => ({
      ...c,
      hidden: c.hidden.includes(key)
        ? c.hidden.filter((k) => k !== key)
        : [...c.hidden, key],
    }));
  }

  const years = useMemo(() => {
    const set = new Set([
      new Date().getFullYear(),
      ...items.map((x) => Number(x.date.slice(0, 4))),
    ]);
    return [...set].sort((a, b) => b - a);
  }, [items]);

  const analytics = useMemo(
    () => buildAnalytics(items, period, year, custom),
    [items, period, year, custom],
  );

  const periodInfo = PERIODS.find((p) => p.id === period);
  const periodLabel =
    period === "year" ? `${year} (calendar year)` : periodInfo?.name || "";

  const filtered = items.filter(
    (x) =>
      (filter === "All" || x.type === filter.toLowerCase()) &&
      ((x.title || "").toLowerCase().includes(query.toLowerCase()) ||
        (x.category || "").toLowerCase().includes(query.toLowerCase())),
  );

  const openNew = () => {
    setEditing(null);
    setModal(true);
  };
  const openEdit = (x) => {
    setEditing(x);
    setModal(true);
  };

  if (!user) {
    if (checking) {
      return (
        <div className="auth-layout">
          <div className="loading-line">Checking your session…</div>
        </div>
      );
    }
    return (
      <AuthScreen
        mode={authMode}
        busy={authBusy}
        setMode={(m) => {
          setAuthMode(m);
          setError("");
        }}
        onSubmit={handleAuth}
        error={error}
        theme={theme}
        setTheme={setTheme}
      />
    );
  }

  const initials = user.name?.[0]?.toUpperCase() || "?";
  const showToolbar = page === "Overview" || page === "Analytics";
  const customList = customKeys(custom);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <Wallet size={21} />
          </div>
          <span>
            spend<span className="brand-accent">mart</span>
          </span>
          <button
            className="icon-btn mobile-close"
            onClick={() => setMobileOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          {[
            { name: "Overview", icon: LayoutDashboard },
            { name: "Transactions", icon: ArrowLeftRight },
            { name: "Analytics", icon: ChartNoAxesCombined },
          ].map((n) => (
            <button
              key={n.name}
              className={`nav-link ${page === n.name ? "active" : ""}`}
              onClick={() => {
                setPage(n.name);
                setMobileOpen(false);
              }}
            >
              <n.icon size={19} />
              {n.name}
              {n.name === "Transactions" && (
                <span className="nav-count">{items.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="upgrade-card">
            <div className="upgrade-icon">
              <Sparkles size={17} />
            </div>
            <strong>Your money, in focus.</strong>
            <p>Small steps today build a stronger financial future.</p>
          </div>
          <button
            className={`nav-link ${page === "Settings" ? "active" : ""}`}
            onClick={() => setPage("Settings")}
          >
            <Settings size={19} />
            Settings
          </button>
          <div className="profile-row">
            <div className="avatar">{initials}</div>
            <div className="profile-copy">
              <strong>{user.name}</strong>
              <span>{user.email}</span>
            </div>
            <button className="icon-btn" title="Sign out" onClick={logout}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="top-left">
            <button
              className="icon-btn mobile-menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu />
            </button>
            <div>
              <div className="eyebrow">YOUR FINANCIAL SPACE</div>
              <h1>{page}</h1>
            </div>
          </div>
          <div className="top-actions">
            <div className="date-pill">
              <CalendarDays size={15} />
              {new Date().toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </div>
            <button
              className="icon-btn theme-toggle"
              onClick={() =>
                setTheme((t) => (t === "light" ? "dark" : "light"))
              }
              title="Toggle theme"
            >
              {theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
            </button>
            <div className="top-avatar">{initials}</div>
          </div>
        </header>

        <div className="content">
          {error && (
            <div className="alert" role="alert">
              {error}
              <button onClick={() => setError("")}>
                <X size={15} />
              </button>
            </div>
          )}

          {showToolbar && (
            <>
              <div className="toolbar">
                <div className="segmented" role="group" aria-label="Period">
                  {PERIODS.map((p) => (
                    <button
                      key={p.id}
                      className={period === p.id ? "selected" : ""}
                      onClick={() => setPeriod(p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="toolbar-actions">
                  {period === "year" && (
                    <select
                      className="toolbar-select"
                      value={year}
                      onChange={(e) => setYear(Number(e.target.value))}
                    >
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    className="secondary-btn"
                    onClick={() => setShowCustomize((v) => !v)}
                  >
                    <SlidersHorizontal size={16} /> Customize KPIs
                  </button>
                </div>
              </div>
              <p className="period-note">Showing: {periodLabel}</p>

              {period === "custom" && (
                <section className="panel customize-panel">
                  <div className="custom-range">
                    <label>
                      From
                      <input
                        type="month"
                        value={custom.from}
                        onChange={(e) =>
                          setCustom((c) => ({ ...c, from: e.target.value }))
                        }
                      />
                    </label>
                    <label>
                      To
                      <input
                        type="month"
                        value={custom.to}
                        onChange={(e) =>
                          setCustom((c) => ({ ...c, to: e.target.value }))
                        }
                      />
                    </label>
                    <button
                      className="text-btn"
                      onClick={() => setCustom((c) => ({ ...c, hidden: [] }))}
                    >
                      Select all months
                    </button>
                  </div>
                  <p className="period-note">
                    Click months to include or exclude them.
                  </p>
                  <div className="month-chips">
                    {customList.map((k) => {
                      const off = custom.hidden.includes(k);
                      return (
                        <button
                          key={k}
                          className={`chip ${off ? "off" : "on"}`}
                          onClick={() => toggleMonth(k)}
                        >
                          {monthLabel(k, true)}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {showCustomize && (
                <section className="panel customize-panel">
                  <div className="customize-head">
                    <strong>Choose KPI cards</strong>
                    <button
                      className="text-btn"
                      onClick={() => setKpis(DEFAULT_KPIS)}
                    >
                      <RotateCcw size={14} /> Reset
                    </button>
                  </div>
                  <div className="kpi-options">
                    {KPI_CATALOG.map((k) => (
                      <label key={k.id} className="kpi-option">
                        <input
                          type="checkbox"
                          checked={kpis.includes(k.id)}
                          onChange={() => toggleKpi(k.id)}
                        />
                        {k.title}
                      </label>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {page === "Overview" && (
            <Overview
              analytics={analytics}
              kpis={kpis}
              items={items}
              loading={loading}
              onAdd={openNew}
              onAll={() => setPage("Transactions")}
              onEdit={openEdit}
              onDelete={deleteExpense}
            />
          )}
          {page === "Transactions" && (
            <Transactions
              items={filtered}
              query={query}
              setQuery={setQuery}
              filter={filter}
              setFilter={setFilter}
              onAdd={openNew}
              onEdit={openEdit}
              onDelete={deleteExpense}
            />
          )}
          {page === "Analytics" && (
            <Analytics
              analytics={analytics}
              items={items}
              periodLabel={periodLabel}
            />
          )}
          {page === "Settings" && (
            <SettingsPage
              user={user}
              theme={theme}
              setTheme={setTheme}
              logout={logout}
            />
          )}
        </div>
      </main>

      {modal && (
        <ExpenseModal
          initial={editing}
          onClose={() => {
            setModal(false);
            setEditing(null);
          }}
          onSave={saveExpense}
        />
      )}
    </div>
  );
}

function AuthScreen({ mode, busy, setMode, onSubmit, error, theme, setTheme }) {
  const isLogin = mode === "login";
  return (
    <div className="auth-layout">
      <div className="auth-visual">
        <div className="auth-brand">
          <div className="brand-mark">
            <Wallet size={21} />
          </div>
          spend<span>mart</span>
        </div>
        <div className="auth-hero">
          <div className="eyebrow light-eyebrow">
            A CLEARER VIEW OF YOUR MONEY
          </div>
          <h1>
            Make every
            <br />
            dollar <em>count.</em>
          </h1>
          <p>
            A calmer, smarter way to understand your spending, build better
            habits, and stay in control of your finances.
          </p>
          <div className="visual-card">
            <div className="visual-card-top">
              <span>Spending overview</span>
              <span className="live-dot">● &nbsp;YOUR SPACE</span>
            </div>
            <div className="visual-amount">$2,840.50</div>
            <div className="visual-caption">Your finances, made simple</div>
            <div className="mini-bars">
              {[32, 52, 41, 75, 57, 88, 62, 78, 48, 92, 66, 81].map((v, i) => (
                <span key={i} style={{ height: `${v}%` }} />
              ))}
            </div>
            <div className="mini-legend">
              <span>Jan</span>
              <span>Dec</span>
            </div>
          </div>
        </div>
        <div className="auth-footer">
          PRIVATE BY DESIGN <span>•</span> BUILT FOR BETTER HABITS
        </div>
      </div>

      <div className="auth-form-side">
        <button
          className="auth-theme"
          onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
        >
          {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
          <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
        </button>
        <div className="auth-form-wrap">
          <div className="mobile-brand">
            <div className="brand-mark">
              <Wallet size={20} />
            </div>
            spend<span>mart</span>
          </div>
          <div className="form-kicker">
            {isLogin ? "WELCOME BACK" : "GET STARTED"}
          </div>
          <h2>{isLogin ? "Sign in to SpendMart" : "Create your account"}</h2>
          <p className="form-subtitle">
            {isLogin
              ? "Pick up where you left off. Your finances are waiting."
              : "Start building a clearer picture of your money."}
          </p>

          <form onSubmit={onSubmit} className="auth-form">
            {!isLogin && (
              <label>
                Full name
                <div className="input-wrap">
                  <UserRound size={17} />
                  <input
                    name="name"
                    placeholder="Your name"
                    required
                    minLength="2"
                    maxLength="80"
                  />
                </div>
              </label>
            )}
            <label>
              Email address
              <div className="input-wrap">
                <Mail size={17} />
                <input
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  required
                />
              </div>
            </label>
            <label>
              Password
              <div className="input-wrap">
                <Lock size={17} />
                <input
                  type="password"
                  name="password"
                  placeholder="At least 8 characters"
                  required
                  minLength="8"
                  maxLength="72"
                />
              </div>
            </label>
            {error && (
              <div
                className={
                  error.startsWith("Account created")
                    ? "success-message"
                    : "form-error"
                }
              >
                {error}
              </div>
            )}
            <button
              className="primary-btn auth-submit"
              type="submit"
              disabled={busy}
            >
              {busy ? "Please wait..." : isLogin ? "Sign in" : "Create account"}{" "}
              <ArrowUpRight size={17} />
            </button>
          </form>

          <div className="auth-switch">
            {isLogin ? "Don't have an account?" : "Already have an account?"}
            <button onClick={() => setMode(isLogin ? "register" : "login")}>
              {isLogin ? "Create account" : "Sign in"}
            </button>
          </div>
          <div className="auth-secure">
            <ShieldCheck size={15} /> Your account is protected with encrypted
            passwords and secure sessions.
          </div>
        </div>
        <div className="auth-bottom">
          © {new Date().getFullYear()} SpendMart <span>•</span> Personal
          finance, simplified
        </div>
      </div>
    </div>
  );
}

function ChartEmpty({ text = "Add transactions to see this chart." }) {
  return (
    <div className="empty-chart">
      <ChartNoAxesCombined size={28} />
      <span>{text}</span>
    </div>
  );
}

function CashFlowChart({ series }) {
  const x = xTick(series.length);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={series}
        margin={{ top: 12, right: 8, left: -10, bottom: 0 }}
        barGap={4}
        barCategoryGap="22%"
      >
        <CartesianGrid
          strokeDasharray="3 5"
          vertical={false}
          stroke="var(--border)"
        />
        <XAxis
          dataKey="label"
          axisLine={false}
          tickLine={false}
          interval={0}
          minTickGap={0}
          height={x.height}
          tick={x.tick}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={axisTick}
          tickFormatter={kFormat}
        />
        <Tooltip
          cursor={{ fill: "var(--border)", opacity: 0.25 }}
          formatter={(v, name) => [money(v), name]}
          contentStyle={tooltipStyle}
        />
        <Legend
          verticalAlign="bottom"
          iconType="circle"
          wrapperStyle={{ paddingTop: 12, fontSize: 12 }}
        />
        <Bar
          dataKey="income"
          name="Income"
          fill="#27b88a"
          radius={[6, 6, 0, 0]}
          maxBarSize={36}
        />
        <Bar
          dataKey="expense"
          name="Expenses"
          fill="#f2a35e"
          radius={[6, 6, 0, 0]}
          maxBarSize={36}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

function NetTrendChart({ trend }) {
  const x = xTick(trend.length);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={trend}
        margin={{ top: 12, right: 8, left: -10, bottom: 0 }}
      >
        <CartesianGrid
          strokeDasharray="3 5"
          vertical={false}
          stroke="var(--border)"
        />
        <XAxis
          dataKey="label"
          axisLine={false}
          tickLine={false}
          interval={0}
          height={x.height}
          tick={x.tick}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={axisTick}
          tickFormatter={kFormat}
        />
        <Tooltip
          formatter={(v) => [money(v), "Cumulative balance"]}
          contentStyle={tooltipStyle}
        />
        <Area
          type="monotone"
          dataKey="balance"
          stroke="#7c5cf6"
          strokeWidth={2.5}
          fill="#7c5cf6"
          fillOpacity={0.15}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function SavingsChart({ series }) {
  const x = xTick(series.length);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        data={series}
        margin={{ top: 12, right: 8, left: -10, bottom: 0 }}
      >
        <CartesianGrid
          strokeDasharray="3 5"
          vertical={false}
          stroke="var(--border)"
        />
        <XAxis
          dataKey="label"
          axisLine={false}
          tickLine={false}
          interval={0}
          height={x.height}
          tick={x.tick}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={axisTick}
          tickFormatter={(v) => `${v}%`}
        />
        <Tooltip
          formatter={(v) => [`${Number(v).toFixed(1)}%`, "Savings rate"]}
          contentStyle={tooltipStyle}
        />
        <Line
          type="monotone"
          dataKey="savingsPct"
          stroke="#27b88a"
          strokeWidth={2.5}
          dot={{ r: 4, fill: "#27b88a" }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

function CategoryDonut({ categories }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={categories}
          dataKey="value"
          nameKey="name"
          innerRadius="60%"
          outerRadius="88%"
          paddingAngle={3}
          stroke="none"
        >
          {categories.map((c, i) => (
            <Cell key={c.name} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(v) => money(v)} contentStyle={tooltipStyle} />
      </PieChart>
    </ResponsiveContainer>
  );
}

function CategoryBars({ categories }) {
  const top = categories.slice(0, 8);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={top}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
      >
        <CartesianGrid
          strokeDasharray="3 5"
          horizontal={false}
          stroke="var(--border)"
        />
        <XAxis
          type="number"
          axisLine={false}
          tickLine={false}
          tick={axisTick}
          tickFormatter={kFormat}
        />
        <YAxis
          type="category"
          dataKey="name"
          axisLine={false}
          tickLine={false}
          tick={axisTick}
          width={120}
        />
        <Tooltip
          cursor={{ fill: "var(--border)", opacity: 0.25 }}
          formatter={(v) => money(v)}
          contentStyle={tooltipStyle}
        />
        <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={18}>
          {top.map((c, i) => (
            <Cell key={c.name} fill={COLORS[i % COLORS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function CategoryLegend({ categories, limit = 4 }) {
  return (
    <div className="category-legend">
      {categories.slice(0, limit).map((c, i) => (
        <div key={c.name}>
          <span>
            <i style={{ background: COLORS[i % COLORS.length] }} />
            {c.name}
          </span>
          <strong>{money(c.value)}</strong>
        </div>
      ))}
    </div>
  );
}

function StatCard({ title, value, icon: Icon, tone, hint }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{title}</span>
        <div className={`stat-icon ${tone}`}>
          <Icon size={19} />
        </div>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-hint">
        <span className="hint-mark">↗</span>
        {hint}
      </div>
    </div>
  );
}

function TransactionTable({ items, onEdit, onDelete }) {
  return (
    <div className="table-scroll">
      <table className="transactions-table">
        <thead>
          <tr>
            <th>DESCRIPTION</th>
            <th>CATEGORY</th>
            <th>DATE</th>
            <th>TYPE</th>
            <th className="align-right">AMOUNT</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((x) => (
            <tr key={x.id}>
              <td>
                <div className="transaction-name">
                  <div className={`transaction-icon ${x.type}`}>
                    {x.type === "income" ? (
                      <ArrowDownRight size={17} />
                    ) : (
                      <ArrowUpRight size={17} />
                    )}
                  </div>
                  <div>
                    <strong>{x.title}</strong>
                    {x.note && <span>{x.note}</span>}
                  </div>
                </div>
              </td>
              <td>
                <span className="category-pill">{x.category}</span>
              </td>
              <td className="date-cell">
                {new Date(`${x.date}T12:00:00`).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </td>
              <td>
                <span className={`type-label ${x.type}`}>{x.type}</span>
              </td>
              <td className={`amount-cell ${x.type}`}>
                {x.type === "income" ? "+" : "−"}
                {money(x.amount)}
              </td>
              <td>
                <div className="row-actions">
                  <button
                    className="icon-btn"
                    title="Edit"
                    onClick={() => onEdit(x)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-btn danger-hover"
                    title="Delete"
                    onClick={() => onDelete(x.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Overview({
  analytics,
  kpis,
  items,
  loading,
  onAdd,
  onAll,
  onEdit,
  onDelete,
}) {
  const { metrics, series, categories } = analytics;
  const hasData = series.some((s) => s.income || s.expense);
  const cards = KPI_CATALOG.filter((k) => kpis.includes(k.id));
  const recent = items.slice(0, 5);

  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">HERE'S YOUR MONEY AT A GLANCE</div>
          <h2>
            Good to see you <span className="wave">✳</span>
          </h2>
          <p>Here's what's happening with your finances.</p>
        </div>
        <button className="primary-btn" onClick={onAdd}>
          <Plus size={18} /> Add transaction
        </button>
      </div>

      {cards.length ? (
        <div className="stat-grid">
          {cards.map((k) => (
            <StatCard
              key={k.id}
              title={k.title}
              value={k.format(metrics)}
              icon={k.icon}
              tone={k.tone}
              hint={k.hint}
            />
          ))}
        </div>
      ) : (
        <section className="panel empty-state compact">
          <strong>No KPI cards selected</strong>
          <p>Use "Customize KPIs" above to add cards back.</p>
        </section>
      )}

      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <h3>Cash flow</h3>
              <p>Income and expenses for the selected period</p>
            </div>
          </div>
          <div className="chart-wrap">
            {hasData ? <CashFlowChart series={series} /> : <ChartEmpty />}
          </div>
        </section>

        <section className="panel category-panel">
          <div className="panel-heading">
            <div>
              <h3>Spending by category</h3>
              <p>Where your money goes</p>
            </div>
            <button className="text-btn" onClick={onAll}>
              Details <ArrowUpRight size={14} />
            </button>
          </div>
          {categories.length ? (
            <>
              <div className="donut-wrap">
                <CategoryDonut categories={categories} />
                <div className="donut-center">
                  <strong>{money(metrics.expense)}</strong>
                  <span>Total spent</span>
                </div>
              </div>
              <CategoryLegend categories={categories} />
            </>
          ) : (
            <ChartEmpty text="No expenses in this period." />
          )}
        </section>
      </div>

      <section className="panel recent-panel">
        <div className="panel-heading">
          <div>
            <h3>Recent transactions</h3>
            <p>Your latest financial activity</p>
          </div>
          <button className="text-btn" onClick={onAll}>
            View all <ArrowUpRight size={14} />
          </button>
        </div>
        {recent.length ? (
          <TransactionTable
            items={recent}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ) : (
          <div className="empty-state">
            <div className="empty-icon">
              <Wallet />
            </div>
            <strong>Your story starts here</strong>
            <p>Add your first income or expense to see it appear here.</p>
            <button className="primary-btn small-btn" onClick={onAdd}>
              <Plus size={16} /> Add transaction
            </button>
          </div>
        )}
      </section>

      {loading && (
        <div className="loading-line">Refreshing your financial overview…</div>
      )}
    </>
  );
}

function Transactions({
  items,
  query,
  setQuery,
  filter,
  setFilter,
  onAdd,
  onEdit,
  onDelete,
}) {
  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">YOUR MONEY MOVEMENT</div>
          <h2>Transactions</h2>
          <p>Keep every income and expense in one place.</p>
        </div>
        <button className="primary-btn" onClick={onAdd}>
          <Plus size={18} /> Add transaction
        </button>
      </div>
      <section className="panel transaction-panel">
        <div className="transaction-tools">
          <div className="search-box">
            <Search size={17} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search transactions..."
            />
          </div>
          <div className="filter-tabs">
            {["All", "Expense", "Income"].map((x) => (
              <button
                key={x}
                className={filter === x ? "selected" : ""}
                onClick={() => setFilter(x)}
              >
                {x}
              </button>
            ))}
          </div>
        </div>
        {items.length ? (
          <TransactionTable items={items} onEdit={onEdit} onDelete={onDelete} />
        ) : (
          <div className="empty-state">
            <div className="empty-icon">
              <Search />
            </div>
            <strong>No transactions found</strong>
            <p>Try a different search or add a new transaction.</p>
            <button className="primary-btn small-btn" onClick={onAdd}>
              <Plus size={16} /> Add transaction
            </button>
          </div>
        )}
      </section>
    </>
  );
}

function Analytics({ analytics, items, periodLabel }) {
  const { metrics, series, trend, categories } = analytics;
  const hasData = series.some((s) => s.income || s.expense);
  const analyticsKpis = KPI_CATALOG.filter((k) =>
    ["savings", "avg", "largest", "topCategory"].includes(k.id),
  );

  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">UNDERSTAND YOUR HABITS</div>
          <h2>Analytics</h2>
          <p>Explore patterns and get a clearer view of your money.</p>
        </div>
      </div>

      <div className="stat-grid analytics-stats">
        {analyticsKpis.map((k) => (
          <StatCard
            key={k.id}
            title={k.title}
            value={k.format(metrics)}
            icon={k.icon}
            tone={k.tone}
            hint={k.hint}
          />
        ))}
      </div>

      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <h3>Net balance trend</h3>
              <p>Running balance across the period</p>
            </div>
          </div>
          <div className="chart-wrap">
            {hasData ? <NetTrendChart trend={trend} /> : <ChartEmpty />}
          </div>
        </section>

        <section className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <h3>Savings rate</h3>
              <p>Percent of income kept each period</p>
            </div>
          </div>
          <div className="chart-wrap">
            {hasData ? <SavingsChart series={series} /> : <ChartEmpty />}
          </div>
        </section>
      </div>

      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <h3>Income vs expenses</h3>
              <p>Side-by-side comparison</p>
            </div>
          </div>
          <div className="chart-wrap">
            {hasData ? <CashFlowChart series={series} /> : <ChartEmpty />}
          </div>
        </section>

        <section className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <h3>Top categories</h3>
              <p>Largest expense categories</p>
            </div>
          </div>
          <div className="chart-wrap">
            {categories.length ? (
              <CategoryBars categories={categories} />
            ) : (
              <ChartEmpty text="No expenses in this period." />
            )}
          </div>
        </section>
      </div>

      <div className="dashboard-grid">
        <section className="panel category-panel">
          <div className="panel-heading">
            <div>
              <h3>Category share</h3>
              <p>How expenses split across categories</p>
            </div>
          </div>
          {categories.length ? (
            <>
              <div className="donut-wrap">
                <CategoryDonut categories={categories} />
                <div className="donut-center">
                  <strong>{money(metrics.expense)}</strong>
                  <span>Total spent</span>
                </div>
              </div>
              <CategoryLegend
                categories={categories}
                limit={categories.length}
              />
            </>
          ) : (
            <ChartEmpty text="No expenses in this period." />
          )}
        </section>

        <section className="panel category-panel">
          <div className="panel-heading">
            <div>
              <h3>Quick insight</h3>
              <p>Based on the selected period</p>
            </div>
          </div>
          <div className="insight-banner">
            <div className="insight-symbol">
              <Sparkles />
            </div>
            <div>
              <strong>
                {metrics.count
                  ? `${metrics.count} transactions recorded`
                  : "No activity in this period"}
              </strong>
              <p>
                {metrics.topCategory
                  ? `${metrics.topCategory} is your biggest expense. You are keeping ${metrics.savingsRate.toFixed(1)}% of your income.`
                  : "Add expenses and income to see personalised insights."}
              </p>
            </div>
          </div>
          <p className="period-note">Showing: {periodLabel}</p>
          <p className="period-note">All-time transactions: {items.length}</p>
        </section>
      </div>
    </>
  );
}

function SettingsPage({ user, theme, setTheme, logout }) {
  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">MAKE IT YOURS</div>
          <h2>Settings</h2>
          <p>Manage your preferences and account session.</p>
        </div>
      </div>

      <section className="panel settings-panel">
        <div className="settings-section">
          <div className="settings-heading">
            <div>
              <h3>Profile information</h3>
              <p>Your SpendMart account details</p>
            </div>
            <div className="settings-avatar">
              {user.name?.[0]?.toUpperCase()}
            </div>
          </div>
          <div className="profile-detail">
            <span>Full name</span>
            <strong>{user.name}</strong>
          </div>
          <div className="profile-detail">
            <span>Email address</span>
            <strong>{user.email}</strong>
          </div>
        </div>

        <div className="settings-section">
          <div>
            <h3>Appearance</h3>
            <p>Choose how SpendMart looks on your device.</p>
          </div>
          <div className="theme-options">
            <button
              className={
                theme === "light" ? "theme-option chosen" : "theme-option"
              }
              onClick={() => setTheme("light")}
            >
              <Sun size={20} />
              <span>Light</span>
              {theme === "light" && <span className="checkmark">✓</span>}
            </button>
            <button
              className={
                theme === "dark" ? "theme-option chosen" : "theme-option"
              }
              onClick={() => setTheme("dark")}
            >
              <Moon size={20} />
              <span>Dark</span>
              {theme === "dark" && <span className="checkmark">✓</span>}
            </button>
          </div>
        </div>

        <div className="settings-section logout-section">
          <div>
            <h3>Sign out</h3>
            <p>End your current SpendMart session on this device.</p>
          </div>
          <button className="secondary-btn logout-btn" onClick={logout}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </section>

      <div className="settings-note">
        <ShieldCheck size={17} />
        <span>
          Demo storage: account and transaction data are held in backend memory
          and are cleared if the relevant service restarts.
        </span>
      </div>
    </>
  );
}

function ExpenseModal({ initial, onClose, onSave }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const f = new FormData(e.currentTarget);
    try {
      await onSave({
        title: String(f.get("title") || "").trim(),
        amount: Number(f.get("amount")),
        type: f.get("type"),
        category: f.get("category"),
        date: f.get("date"),
        note: String(f.get("note") || "").trim(),
      });
    } catch (error) {
      setErr(error.message || "Unable to save transaction.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-card">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">KEEP YOUR RECORDS CURRENT</div>
            <h2>{initial ? "Edit transaction" : "Add transaction"}</h2>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X />
          </button>
        </div>
        <form onSubmit={submit} className="expense-form">
          <label>
            Description
            <input
              name="title"
              placeholder="e.g. Grocery shopping"
              defaultValue={initial?.title || ""}
              required
              maxLength="80"
            />
          </label>
          <div className="form-two">
            <label>
              Amount
              <input
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="0.00"
                defaultValue={initial?.amount || ""}
                required
              />
            </label>
            <label>
              Type
              <select name="type" defaultValue={initial?.type || "expense"}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </label>
          </div>
          <div className="form-two">
            <label>
              Category
              <select
                name="category"
                defaultValue={initial?.category || "Food & Dining"}
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Date
              <input
                name="date"
                type="date"
                defaultValue={initial?.date || today()}
                required
              />
            </label>
          </div>
          <label>
            Note <span className="optional">(optional)</span>
            <textarea
              name="note"
              placeholder="Add a little detail..."
              defaultValue={initial?.note || ""}
              rows="3"
              maxLength="180"
            />
          </label>
          {err && <div className="form-error">{err}</div>}
          <div className="modal-actions">
            <button type="button" className="secondary-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={busy}>
              {busy
                ? "Saving..."
                : initial
                  ? "Save changes"
                  : "Add transaction"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default App;
