# SpendMart – Expense Tracker (MERN + Microservices)

SpendMart is an expense tracker built as independent microservices behind one API gateway.
Users must register and sign in before they can reach any part of the app.
Data is kept in memory on each service (no database), so it resets when the containers restart.

## Architecture

| Service          | Port | Responsibility                                          | Status    |
|------------------|------|---------------------------------------------------------|-----------|
| api-gateway      | 4000 | Single entry point, JWT guard, routes requests          | Chunk 1   |
| auth-service     | 4001 | Register, login, token verification (bcrypt + JWT)      | Chunk 1   |
| expense-service  | 4002 | Add, list, edit, delete expenses                        | Chunk 2   |
| stats-service    | 4003 | Totals, category breakdowns, monthly trends for charts  | Chunk 3   |
| frontend (React) | 3000 | Sign up / sign in, dashboard, expenses, stats, dark mode| Chunk 4   |

## Project layout

```
spendmart/
├── docker-compose.yml
├── README.md
└── services/
    ├── api-gateway/
    │   ├── Dockerfile
    │   ├── package.json
    │   └── src/index.js
    └── auth-service/
        ├── Dockerfile
        ├── package.json
        └── src/index.js
```

## Run (Chunk 1)

Without Docker, in two terminals:

```bash
cd services/auth-service && npm install && npm start
cd services/api-gateway && npm install && npm start
```

With Docker:

```bash
docker compose up --build
```

## Try the auth flow

```bash
# Register
curl -X POST http://localhost:4000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Hamza","email":"hamza@example.com","password":"secret123"}'

# Sign in
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"hamza@example.com","password":"secret123"}'

# Any protected route without a token returns 401
curl -i http://localhost:4000/api/expenses
```

## Security notes

- Set a strong `JWT_SECRET` before deploying. The default is for local development only.
- Passwords are hashed with bcrypt and never returned by the API.
- Tokens expire after one day.
