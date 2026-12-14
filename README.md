# SpendMart — Personal Expense Tracker

SpendMart is a responsive personal finance dashboard built with React, Node.js and Express. The backend is split into two independently running services: authentication and expense management.

## Features

- Registration and sign-in flow. Users must create an account and sign in before they can access the application.
- Password hashing with bcrypt and signed JWT sessions.
- Protected expense API with user-specific transaction lists.
- Create, edit, list and delete income/expense transactions.
- Overview cards for balance, income, expenses and transaction count.
- Cash-flow chart and spending-by-category chart.
- Transaction search and type filters.
- Light and dark themes, including a saved theme preference.
- Responsive desktop and mobile layout.

## Technology

- Frontend: React 18, Vite, Recharts, Lucide React, Axios, CSS
- Backend: Node.js, Express, JWT, bcryptjs, Helmet, express-rate-limit
- Architecture: Auth Service (port 5001), Expense Service (port 5002), React frontend (port 5173)
- Storage: In-memory JavaScript Maps. MongoDB is intentionally not used.

## Important storage limitation

This project intentionally has no database. User accounts are held in the authentication service's memory, while transactions are held in the expense service's memory. Restarting a service clears the data held by that service. If the authentication service restarts, previously created accounts are gone and users must register again. This is for local demos and learning only. For a real deployed product, use persistent storage and additional production security controls.

## Requirements

- Node.js 20 or later (Node.js 20 LTS recommended)
- npm

Check versions:

```bash
node -v
npm -v
```

## Setup

1. Extract the project ZIP and open a terminal in the `spendmart` folder.
2. Install dependencies:

```bash
npm install
npm run install:all
```

3. Create local environment files by copying the examples.

Windows PowerShell:

```powershell
Copy-Item auth-service/.env.example auth-service/.env
Copy-Item expense-service/.env.example expense-service/.env
Copy-Item frontend/.env.example frontend/.env
```

macOS/Linux:

```bash
cp auth-service/.env.example auth-service/.env
cp expense-service/.env.example expense-service/.env
cp frontend/.env.example frontend/.env
```

4. Open both backend `.env` files. Set the same long random `JWT_SECRET` value in `auth-service/.env` and `expense-service/.env`. Keep the secret private. For local testing, the example placeholder will work, but do not use it in a deployed environment.

5. Start all three applications from the root `spendmart` folder:

```bash
npm run dev
```

6. Open the frontend:

```text
http://localhost:5173
```

The frontend talks to the auth service at `http://localhost:5001` and the expense service at `http://localhost:5002`.

## Run services separately

If you prefer three terminals, run each command from the project root.

Terminal 1 — Authentication service:

```bash
npm run dev --prefix auth-service
```

Terminal 2 — Expense service:

```bash
npm run dev --prefix expense-service
```

Terminal 3 — React frontend:

```bash
npm run dev --prefix frontend
```

## User flow

1. Open `http://localhost:5173`.
2. Select **Create account** and register with a name, email and password (at least 8 characters).
3. After successful registration, SpendMart returns to the sign-in form.
4. Sign in with the same email and password.
5. The frontend verifies the session and then loads the protected dashboard.
6. Add income or expense transactions, edit or delete them, and review the dashboard and analytics.
7. Sign out to return to the sign-in screen. A user cannot access protected expense endpoints without a valid JWT.

## API endpoints

### Auth service — `http://localhost:5001`

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/api/auth/register` | Create an account |
| POST | `/api/auth/login` | Sign in and receive a JWT |
| GET | `/api/auth/me` | Verify token and retrieve current user |

### Expense service — `http://localhost:5002`

All `/api/expenses` endpoints require `Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/api/expenses` | List current user's transactions |
| POST | `/api/expenses` | Create a transaction |
| PUT | `/api/expenses/:id` | Update a transaction |
| DELETE | `/api/expenses/:id` | Delete a transaction |
| GET | `/api/expenses/stats/summary` | Dashboard and chart statistics |

Transaction example:

```json
{
  "title": "Grocery shopping",
  "amount": 45.5,
  "type": "expense",
  "category": "Food & Dining",
  "date": "2026-12-13",
  "note": "Weekly groceries"
}
```

Valid transaction types are `expense` and `income`. Amount must be greater than zero.

## Project structure

```text
spendmart/
├── auth-service/
│   ├── src/server.js
│   ├── .env.example
│   └── package.json
├── expense-service/
│   ├── src/server.js
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/App.jsx
│   ├── src/main.jsx
│   ├── src/styles.css
│   ├── index.html
│   ├── .env.example
│   └── package.json
├── package.json
└── README.md
```

## Troubleshooting

- **Frontend cannot connect:** confirm all three processes are running and ports 5173, 5001 and 5002 are available.
- **CORS error:** confirm `CLIENT_ORIGIN=http://localhost:5173` in both backend `.env` files.
- **JWT invalid after restarting a service:** the demo uses memory storage. Restarting the auth service removes registered accounts; register again. Both services must also use the same `JWT_SECRET`.
- **Port already in use:** stop the process using the port or change the relevant `PORT` and update the frontend environment URL.

## Production considerations

This is a learning/demo starter, not a production financial application. Before deployment, add a persistent database, refresh-token/session revocation, stronger validation, automated tests, audit logging, HTTPS, secrets management, monitoring, and a gateway or service discovery strategy. Do not store real financial records in the in-memory demo.
