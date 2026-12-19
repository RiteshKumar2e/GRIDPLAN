# GRIDPLAN

Production scheduling that follows the electricity price. GRIDPLAN builds machine schedules with Google OR-Tools CP-SAT so that energy-intensive work runs in cheaper tariff periods, while every deadline, machine, maintenance, dependency and power-limit constraint still holds.

Built for HackDay 2.0, problem **IND03: Dynamically Scheduled Production Based on Peak-Load Grid Pricing**.

## Features

- **Overview**: active plan cost, tariff for today, upcoming deadlines with risk, utilization, recent runs and activity.
- **Production orders**: create, edit, delete, search, filter, sort, status changes, dependencies, CSV import and export.
- **Machines**: capacity, base power, operating hours, supported operations, maintenance and breakdown windows.
- **Energy tariffs**: 24-hour price profiles with peak, normal and off-peak periods, validity dates, validation and activation.
- **Production schedule**: interactive Gantt chart with day and week views, tariff strip, peak shading, maintenance, deadlines and conflicts. You can drag a block to move it, and the backend validates the move before saving it as a new version. Blocks can be locked, and the version history is kept.
- **Optimization**: a CP-SAT model compared with an energy-agnostic baseline. It reports cost, saving, deadline compliance, utilization, the load profile, unscheduled orders with reasons and infeasibility diagnostics. Status is reported honestly as *optimal* (proven), *feasible* (time limit reached) or *infeasible / timeout*.
- **Dynamic rescheduling**: covers machine breakdowns, urgent orders, deadline changes, capacity changes and tariff changes. Work that is finished, running or locked before the freeze time stays fixed. The before/after diff explains each change.
- **Scenario simulator**: what-if runs held entirely in memory (peak price +20%, machine down, urgent order and others). Results are always labelled as simulated.
- **Reports**: six report types, with CSV download and a print view.
- **Accounts**: email/password registration and sign-in, HttpOnly cookie sessions, protected planning APIs, and single-use password reset links.
- **Launch quality**:
  - Responsive layout with a mobile menu, a custom 404 page, and privacy and terms pages.
  - An opt-in, cookie-less analytics banner.
  - A sitemap, robots.txt, Open Graph image and favicon set.
  - HTTPS enforcement and security headers, rate limiting, and animations that respect reduced-motion settings.
  - Footer social links and a delayed, session-limited portfolio invitation that does not interrupt sign-in forms.

## How the optimizer works

Time is split into slots (30 minutes by default) across the planning horizon. For each order *j* and each compatible machine *m*, CP-SAT gets an optional interval with these constraints:

| Constraint | Model |
|---|---|
| Assignment | each order is on exactly one machine, or unscheduled with a priority-weighted penalty when partial schedules are allowed |
| Duration | `max(processing time, quantity / machine capacity)`, rounded up to whole slots |
| Release and deadline | start ≥ release, end ≤ deadline |
| No overlap | `AddNoOverlap` per machine, including maintenance, off-shift hours and fixed work |
| Dependencies | successor start ≥ predecessor end |
| Site power limit | `AddCumulative` on (order power + machine base power) |
| Objective | minimise Σ power × price(t) × slot length over the slots each order runs in, using a prefix-sum cost table and an `Element` constraint |

The **baseline** is a second CP-SAT solve over the same orders and constraints that ignores prices and finishes work as early as possible, so the comparison isolates the effect of tariff-aware planning.

## Project structure

```
GRIDPLAN/
├── backend/            FastAPI + SQLAlchemy (Turso/libSQL) + OR-Tools
│   ├── app/
│   │   ├── api/routes/     REST endpoints (/api/...)
│   │   ├── algorithms/     tariff timeline, conflict detection
│   │   ├── optimization/   CP-SAT model, problem spec, KPI evaluation
│   │   ├── services/       orders, schedules, optimization, rescheduling, scenarios, reports
│   │   ├── database/       engine, libSQL dialect, write lock
│   │   ├── models/ schemas/ repositories/ middleware/ core/
│   ├── scripts/        init_db, check_db, seed
│   ├── tests/          pytest (unit + API integration)
│   ├── index.py        Vercel FastAPI entrypoint
│   ├── .env.example
│   └── requirements.txt
├── frontend/           React + TypeScript + Vite + Tailwind + GSAP + Recharts
│   ├── public/         favicon, brand SVGs, social image, manifest
│   ├── src/            pages, components, services, hooks, store, animations
│   └── .env.example
└── README.md
```

## Requirements

- Python 3.12
- Node.js 22 (or 20.19 and newer)
- A hosted **Turso** database. GRIDPLAN uses no local SQLite file and no in-memory fallback: the backend refuses to start without a remote libSQL URL.

## 1. Create the Turso database

```bash
turso db create gridplan
turso db show gridplan --url          # -> TURSO_DATABASE_URL (libsql://...)
turso db tokens create gridplan       # -> TURSO_AUTH_TOKEN
```

To run the integration tests, create a **second** database, for example `gridplan-test`. The tests wipe it.

## 2. Backend

```bash
cd backend
python -m venv .venv
# Windows:      .venv\Scripts\activate
# macOS/Linux:  source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
```

Fill in `backend/.env`:

| Variable | Purpose |
|---|---|
| `TURSO_DATABASE_URL` | `libsql://<db>-<org>.turso.io` (required) |
| `TURSO_AUTH_TOKEN` | Turso token (required for `*.turso.io`) |
| `FRONTEND_URL` | allowed CORS origin; production: `https://gridplan-eight.vercel.app` |
| `ADDITIONAL_CORS_ORIGINS` | extra allowed origins, including local UI: `http://localhost:5173` |
| `ENFORCE_HTTPS` | `true` in production: redirect to HTTPS and send HSTS |
| `RATE_LIMIT_PER_MINUTE` | mutating requests per IP per minute (solver endpoints: 20) |
| `AUTH_RATE_LIMIT_PER_MINUTE` | authentication requests per IP per minute, including reset-token checks |
| `SESSION_COOKIE_NAME`, `COOKIE_SAMESITE`, `COOKIE_SECURE` | HttpOnly cookie name, SameSite policy, and optional Secure override |
| `SESSION_HOURS`, `REMEMBER_DAYS` | session expiry for ordinary and remembered sign-ins |
| `PASSWORD_RESET_MINUTES` | single-use reset-link lifetime |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS` | optional SMTP delivery for password reset |
| `TEST_TURSO_DATABASE_URL`, `TEST_TURSO_AUTH_TOKEN` | separate database for integration tests |

In development/test, if SMTP is not configured, reset links are written to the backend log. In staging/production, configure SMTP before enabling password reset. The browser only receives an HttpOnly session cookie; the database stores scrypt password hashes and SHA-256 digests of session/reset tokens.

Create the schema, check the connection, load the demo data and start the API:

```bash
python -m scripts.init_db
python -m scripts.check_db
python -m scripts.seed              # demo plant; refuses if data already exists
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API: http://127.0.0.1:8000/api
- Interactive docs: http://127.0.0.1:8000/api/docs
- Health check: http://127.0.0.1:8000/api/health

Other database commands:

```bash
python -m scripts.seed --reset      # delete ALL GRIDPLAN data, then reseed
python -m scripts.init_db --drop    # drop and recreate every table (destructive)
```

### Demo data

`scripts.seed` inserts a fictional automotive-components plant, marked as demo data throughout the UI:

- 5 machines, two of which run 06:00–22:00 only.
- 2 maintenance windows.
- 3 tariff profiles. The active one is an industrial time-of-day tariff: off-peak 22:00–06:00, peak 09:00–12:00 and 18:00–22:00.
- 12 pending orders, two of them with dependencies, plus 2 completed orders.
- A 420 kW site power limit.

The planning horizon starts tomorrow at 00:00.

## 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
npm run dev                   # http://localhost:5173
```

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | local development: `https://gridplan-backend.vercel.app/api`; Vercel: `/api` (proxied to the hosted backend) |
| `VITE_SITE_URL` | public origin, used for sitemap.xml, robots.txt and the HTTPS redirect |
| `VITE_SUPPORT_EMAIL` | optional; shows a clickable support e-mail in the footer and legal pages |
| `VITE_ANALYTICS_DOMAIN`, `VITE_ANALYTICS_SRC` | optional Plausible-compatible analytics, loaded only after opt-in |

Frontend env files hold no secrets: everything in them ships to the browser. The app runs locally at `http://localhost:5173` and sends API requests to `https://gridplan-backend.vercel.app/api`; no local backend is required.

Other scripts:

```bash
npm run typecheck     # TypeScript, no emit
npm run lint          # oxlint
npm run build         # production build to dist/ (also writes sitemap.xml and robots.txt)
npm run preview       # serve the production build
npm run assets        # regenerate PNG favicons and the social image from the SVG sources
```

## 4. Using it

1. Open **Overview** to see the demo plant and today's tariff.
2. Go to **Optimization** and press **Run optimization**. The result shows optimized vs baseline cost, the split by tariff period and the load profile.
3. Open the schedule in the **Production schedule** Gantt. Drag a block to another time or machine; the move is validated before it is saved as a new version.
4. In **Rescheduling**, record a machine breakdown or an urgent order and compare the revised plan with the previous one.
5. In **Scenario simulator**, try *Peak price +20%* to see the effect without touching production data.
6. Export any table from **Reports**.

## 5. Tests

```bash
cd backend
pytest -q
```

- The **optimizer and tariff tests** run without a database. They cover brute-force optimality checks on small instances, deadlines, maintenance, power limits, dependencies, capacity, infeasibility diagnostics and tariff validation.
- The **API integration tests** need `TEST_TURSO_DATABASE_URL` / `TEST_TURSO_AUTH_TOKEN`, pointing at a separate database. They are skipped when those are empty and refuse to run against the main database.

## API overview

All endpoints are under `/api`; the full schema is at `/api/docs`. Health and auth routes are public as appropriate; all planning/data routes require a valid session cookie.

| Area | Endpoints |
|---|---|
| Authentication | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/forgot-password`, `GET/POST /auth/reset-password` |
| Health and dashboard | `GET /health`, `GET /dashboard/overview` |
| Orders | `GET/POST /orders`, `GET/PUT/DELETE /orders/{id}`, `PATCH /orders/{id}/status`, `GET /orders/export`, `POST /orders/import` |
| Machines | `GET/POST /machines`, `PUT/DELETE /machines/{id}`, `POST/DELETE /machines/{id}/maintenance[/{wid}]` |
| Tariffs | `GET/POST /tariffs`, `PUT/DELETE /tariffs/{id}`, `POST /tariffs/{id}/activate`, `POST /tariffs/validate` |
| Settings | `GET/PUT /settings` |
| Schedules | `GET /schedules`, `GET /schedules/active`, `GET /schedules/{id}`, `POST /schedules/{id}/activate`, `POST .../assignments/{aid}/validate`, `PUT .../assignments/{aid}`, `PATCH .../assignments/{aid}/lock` |
| Optimization | `POST /optimization/run`, `GET /optimization`, `GET /optimization/{id}` |
| Rescheduling | `POST /rescheduling/run` |
| Scenarios | `GET /scenarios/presets`, `GET/POST /scenarios`, `GET/DELETE /scenarios/{id}` |
| Reports | `GET /reports`, `GET /reports/{type}?format=csv` |

## Production notes

- Set `ENVIRONMENT=production` and `ENFORCE_HTTPS=true` on the backend, and serve both apps over HTTPS.
- Set backend `FRONTEND_URL=https://gridplan-eight.vercel.app` for password-reset links and `ADDITIONAL_CORS_ORIGINS=http://localhost:5173` so the hosted API accepts local frontend development. For local Vite, `VITE_API_BASE_URL` points directly to `https://gridplan-backend.vercel.app/api`; for the Vercel frontend, set it to `/api` so `frontend/vercel.json` proxies API requests through the frontend origin. Set `VITE_SITE_URL=https://gridplan-eight.vercel.app` for production builds.
- For separate Vercel frontend/backend domains, set backend `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true` so the browser can send the HttpOnly session cookie cross-site.
- Run several API workers only if they share the same Turso database. Writes are serialised per process.

## Vercel environment setup

Open [Vercel Dashboard](https://vercel.com/dashboard), select each project, then open **Settings → Environment Variables**. Configure Production (and Preview if used) for both projects, save, then redeploy.

**Frontend project** (Root Directory: `frontend/`):

| Name | Value |
|---|---|
| `VITE_API_BASE_URL` | `/api` |
| `VITE_SITE_URL` | `https://gridplan-eight.vercel.app` |

`frontend/vercel.json` sends `/api/*` to the backend before applying the SPA fallback. This keeps deployed authentication requests same-origin; local development still calls the hosted backend directly.

**Backend project** (Root Directory: `backend/`, FastAPI entrypoint: `index.py`):

| Name | Value |
|---|---|
| `TURSO_DATABASE_URL` | Your hosted Turso URL |
| `TURSO_AUTH_TOKEN` | Your Turso auth token |
| `ENVIRONMENT` | `production` |
| `FRONTEND_URL` | `https://gridplan-eight.vercel.app` |
| `ADDITIONAL_CORS_ORIGINS` | `http://localhost:5173` |
| `ENFORCE_HTTPS` | `true` |
| `COOKIE_SAMESITE` | `none` |
| `COOKIE_SECURE` | `true` |
| `ADMIN_EMAIL` | `riteshgridplan@gmail.com` |
| `ADMIN_PASSWORD_HASH` | Generated scrypt hash; never use the plaintext password |

The backend’s health URL is [`https://gridplan-backend.vercel.app/api/health`](https://gridplan-backend.vercel.app/api/health). Check it before retrying frontend sign-in. See [Vercel’s FastAPI deployment guide](https://vercel.com/docs/frameworks/backend/fastapi) and [environment variable documentation](https://vercel.com/docs/environment-variables).

## Limitations

- Time is plant-local: all times are naive local datetimes, with no time-zone conversion.
- Energy cost covers the tariff energy price only. Demand charges and taxes are not modelled.
- Large instances (hundreds of orders over 14 days in 15-minute slots) may reach the time limit. The result is then reported as *feasible*, not optimal.
- Planning API endpoints require a signed-in account. Accounts are not isolated into separate plant workspaces; all signed-in users currently share the configured GRIDPLAN plant data.
