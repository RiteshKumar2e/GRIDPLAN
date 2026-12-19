<div align="center">

<img src="docs/readme-banner.svg" alt="GRIDPLAN: Intelligent Production Scheduling. Energy-Aware Optimization." width="100%" />

<h1>GRIDPLAN</h1>

**Intelligent Production Scheduling. Energy-Aware Optimization.**

*Plan production around electricity prices, machine constraints and delivery deadlines.*

<p>
  <a href="https://www.python.org/"><img alt="Python 3.12" src="https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white" /></a>
  <a href="https://fastapi.tiangolo.com/"><img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-0.168-009688?logo=fastapi&logoColor=white" /></a>
  <a href="https://react.dev/"><img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" /></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" /></a>
  <a href="https://developers.google.com/optimization/cp/cp_solver"><img alt="OR-Tools CP-SAT" src="https://img.shields.io/badge/OR--Tools-CP--SAT-4285F4?logo=google&logoColor=white" /></a>
  <a href="https://turso.tech/"><img alt="Turso / libSQL" src="https://img.shields.io/badge/Turso-libSQL-4FF8D2?logo=turso&logoColor=black" /></a>
</p>

<p>
  <a href="https://gridplan-eight.vercel.app/"><b>Live application</b></a>
  &nbsp;·&nbsp;
  <a href="https://gridplan-backend.vercel.app/api/docs"><b>API docs</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/RiteshKumar2e/GRIDPLAN"><b>Repository</b></a>
</p>

</div>

GRIDPLAN decides **when** each production order should run and **on which compatible machine**, so that energy-intensive work lands in cheaper tariff hours. Schedules are built with Google OR-Tools **CP-SAT** and must satisfy every hard constraint: deadlines, release times, machine capacity and operating hours, maintenance, dependencies and the plant's power limit. Every optimized plan is compared with a baseline built from the same orders, so the reported saving comes from tariff-aware timing alone.

Built for HackDay 2.0, problem **IND03: Dynamically Scheduled Production Based on Peak-Load Grid Pricing**.

> [!TIP]
> **Try it without signing up.** On the [live application](https://gridplan-eight.vercel.app/), press **Try the demo plant**. It opens a temporary workspace with a fictional sample plant, which is deleted after 24 hours.

---

## Contents

1. [The problem](#the-problem)
2. [How GRIDPLAN works](#how-gridplan-works)
3. [Key features](#key-features)
4. [Optimization methodology](#optimization-methodology)
5. [Architecture](#architecture)
6. [Technology stack](#technology-stack)
7. [Project structure](#project-structure)
8. [Installation and setup](#installation-and-setup)
9. [Environment configuration](#environment-configuration)
10. [Database setup](#database-setup)
11. [Running the application](#running-the-application)
12. [API reference](#api-reference)
13. [Testing](#testing)
14. [Deployment](#deployment)
15. [Security](#security)
16. [Known limitations](#known-limitations)
17. [Roadmap](#roadmap)
18. [Contributing](#contributing)
19. [Author](#author)

---

## The problem

Industrial electricity is often billed on a **time-of-day tariff**: cheap at night, expensive during morning and evening peaks. In the sample tariff used here, the peak rate is more than twice the off-peak rate. A plant that runs its furnaces and presses whenever an operator happens to start them pays peak prices for work that could have run a few hours earlier or later at no cost to delivery.

Moving work by hand does not scale. Every order has a release time and a deadline, only some machines can process it, machines have maintenance windows and shift hours, some orders depend on others, and the whole site must stay under its contracted power limit.

**GRIDPLAN's answer:** model all of those rules exactly, let a constraint solver find the cheapest schedule that satisfies them, and show plainly how that schedule compares with a baseline plan.

## How GRIDPLAN works

```mermaid
flowchart LR
    A[Production orders<br/>quantity, release, deadline,<br/>power, priority, dependencies]
    B[Machines<br/>capacity, base power, hours,<br/>maintenance, operations]
    C[Electricity tariff<br/>24 hourly prices,<br/>peak / normal / off-peak]
    D{{CP-SAT optimization}}
    E[Production schedule<br/>Gantt, cost, KPIs,<br/>baseline comparison]
    F[Monitoring and rescheduling<br/>breakdowns, urgent orders,<br/>what-if scenarios]
    A --> D
    B --> D
    C --> D
    D --> E --> F
    F -- re-plan remaining work --> D
```

1. **Describe the plant.** Add machines, a tariff profile and the orders to plan, or import orders from CSV.
2. **Optimize.** One click builds the CP-SAT model and solves it within a time limit (10 s by default).
3. **Review.** The plan appears as a Gantt chart with peak-hour shading, alongside the baseline, the cost split by tariff period and the site load profile.
4. **Adapt.** When a machine breaks down or an urgent order arrives, rescheduling re-plans only the remaining work. Scenarios preview a change before you commit to it.

## Key features

| Area | What it does | Why it matters on the shop floor |
|---|---|---|
| **Production orders** | Create, edit, filter and sort orders. Each has quantity, duration, power, priority, release time, deadline, eligible machine type or operation, and predecessors. CSV import and export. | One reliable source of the work to plan, including the order in which it must happen. |
| **Machines** | Capacity per hour, base power, operating hours, supported operations, and maintenance or breakdown windows. | The solver only assigns work a machine can actually do, when it is actually available. |
| **Time-of-day tariffs** | 24-hour price profiles with peak, normal and off-peak periods, validity dates, validation and activation. | Prices drive the objective; switching the active tariff re-prices every plan. |
| **Interactive Gantt** | Day and week views, tariff strip, peak shading, maintenance and deadline markers, conflict highlighting. Blocks can be dragged or locked. Each move is validated by the backend and saved as a new schedule version. | Planners stay in control: they can override the optimizer without breaking a rule. |
| **CP-SAT optimization** | Exact constraint model with an energy-cost objective; reports solver status, optimality gap and the reason for every unscheduled order. | Savings come from a solver, not a heuristic, and failures are explained rather than hidden. |
| **Baseline comparison** | The same orders, scheduled as early as possible with prices ignored. Shows cost, saving, peak-hour share, deadline compliance, utilization and peak load. | A fair yardstick: the difference is attributable to tariff-aware timing only. |
| **Dynamic rescheduling** | Machine breakdowns, urgent orders, deadline changes and tariff changes. Finished, running and locked work before the freeze time stays fixed, and a before/after diff lists every change. | Real plants change during the day; re-planning must not disturb work already on the floor. |
| **Scenario simulation** | What-if runs (peak price +20%, machine unavailable, urgent order, deadlines 12 h earlier, off-peak 25% cheaper, or custom). Results are held in memory and labelled as simulated. | Managers can weigh cost against risk before changing real data. |
| **Infeasibility diagnostics** | When no schedule satisfies every hard constraint, GRIDPLAN reports which orders cannot be placed and why. | Planners know whether to move a deadline, add capacity or drop an order. |
| **Reports** | Six reports (production schedule, energy cost, optimization runs, machine utilization, deadline compliance, scenario comparison) with CSV download and a print view. | Results can leave the app for review and audit. |
| **Accounts and workspaces** | Email/password accounts with HttpOnly cookie sessions and single-use password reset. Each account has its own isolated plant workspace. A temporary demo workspace is available without sign-up. | Plants never see each other's data; evaluators can try the app immediately. |
| **Admin console** | A separate admin sign-in with views of users, activity, machines, production orders and optimization runs across all workspaces. Admins can change a user's role or deactivate an account; every change is audited. | Operators can monitor and support the platform without touching plant data. |
| **Responsive interface** | Works on phones, tablets and desktops, respects reduced-motion settings, and has a custom 404 page, legal pages and an opt-in analytics banner. | Usable on the shop floor as well as at a desk. |

## Optimization methodology

The model lives in [`backend/app/optimization/solver.py`](backend/app/optimization/solver.py), with problem construction in [`problem.py`](backend/app/optimization/problem.py) and KPI evaluation in [`evaluation.py`](backend/app/optimization/evaluation.py).

### Time and decisions

The planning horizon (3 days by default) is divided into slots of $\Delta$ hours (30 minutes by default). For every order $j$ and every machine $m$ in its eligible set $M_j$:

| Symbol | Meaning |
|---|---|
| $x_{j,m} \in \lbrace 0,1 \rbrace$ | order $j$ runs on machine $m$ |
| $z_j \in \lbrace 0,1 \rbrace$ | order $j$ is scheduled at all |
| $s_{j,m}$ | start slot of $j$ on $m$, an integer variable |
| $d_{j,m}$ | duration in slots: $\left\lceil \max\left(\text{processing time}_j,\ \text{quantity}_j / \text{capacity}_m\right) / \Delta \right\rceil$ |
| $I_{j,m}$ | optional interval $[s_{j,m},\ s_{j,m}+d_{j,m})$, present only when $x_{j,m}=1$ |
| $P_j,\ B_m$ | process power of the order and base power of the machine, in kW |
| $\pi_t$ | tariff price in slot $t$, in currency per kWh |
| $w_j$ | priority weight: 1, 2, 4 or 8 for priorities 1 to 4 |

### Constraints

| Constraint | Formulation |
|---|---|
| Assignment | $\sum_{m \in M_j} x_{j,m} = z_j$; $z_j = 1$ whenever partial schedules are not allowed |
| Machine compatibility | $M_j$ contains only machines that support the order's type or operation and are available |
| Release and deadline | $\text{release}_j \le s_{j,m}$ and $s_{j,m} + d_{j,m} \le \text{deadline}_j$ |
| No overlap | `AddNoOverlap` on each machine over its order intervals, maintenance windows, off-shift hours and preserved work |
| Dependencies | $\text{start}_j \ge \text{end}_k$ for every predecessor $k$; a successor is scheduled only if its predecessor is |
| Site power limit | `AddCumulative` over all intervals with demand $P_j + B_m$ and capacity equal to the site's kW limit |

### Objective

$$
\min\; \sum_{j}\sum_{m \in M_j} x_{j,m}\,\bigl(P_j + B_m\bigr)\,\Delta \sum_{t=s_{j,m}}^{s_{j,m}+d_{j,m}-1} \pi_t \;+\; \Lambda \sum_j w_j\,(1 - z_j)
$$

The first term is the energy cost of every scheduled order: power × slot length × price, summed over the slots it occupies. The second term penalises leaving an order unscheduled. $\Lambda$ is larger than any achievable energy cost, so the solver never drops an order to save money, and it drops higher-priority orders last.

**Modelling strategy.** The price sum is not expanded slot by slot. For each order and machine, GRIDPLAN precomputes a prefix-sum table of the cost of starting at every feasible slot. An `AddElement` constraint then links the start variable to its cost. This gives the same objective, solved exactly, with far fewer variables.

**Tie-breaking.** Many schedules can share the minimum cost. When the cost is proven optimal, a second pass holds it fixed and minimises total completion time, so the same data always reports the same, earliest-finishing plan.

### Baseline

The baseline is a second CP-SAT solve over exactly the orders the optimizer scheduled, under the same constraints, with the objective changed to *minimise total completion time* and prices ignored. This is what an as-soon-as-possible dispatcher produces. The saving reported is therefore attributable to tariff-aware timing only.

### Solver status

| Status | Meaning |
|---|---|
| **Optimal** | Proven optimal: no schedule satisfying all constraints has a lower objective. |
| **Feasible** | A valid schedule was found, but the time limit was reached before optimality was proven. The optimality gap is reported. |
| **Infeasible** | No schedule satisfies all hard constraints. Diagnostics name the orders that cannot be placed and why. |
| **Unknown (timeout)** | The time limit was reached before any feasible schedule was found. |

GRIDPLAN does not guarantee a saving or a proven optimum for every instance. Savings depend on how much flexibility the orders have, and large instances can stop at *feasible*.

## Architecture

```mermaid
flowchart TB
    subgraph Browser
        UI["React + TypeScript SPA<br/>pages, Gantt, charts, forms"]
    end
    subgraph Vercel_FE["Vercel: frontend project"]
        Static["Static build (Vite)"]
        Rewrite["/api/* rewrite"]
    end
    subgraph Vercel_BE["Vercel: backend project (FastAPI)"]
        MW["Middleware<br/>HTTPS, security headers,<br/>rate limits, request ids"]
        Routes["REST routes /api/*"]
        Services["Services<br/>orders, schedules, optimization,<br/>rescheduling, scenarios, reports"]
        Opt["OR-Tools CP-SAT engine<br/>model, baseline, KPI evaluation"]
        Repo["Repositories + SQLAlchemy<br/>per-account tenancy filter"]
    end
    DB[("Turso / libSQL")]

    UI --> Static
    UI -- same-origin /api --> Rewrite --> MW --> Routes --> Services
    Services --> Opt
    Services --> Repo --> DB
```

| Layer | Responsibilities |
|---|---|
| **Frontend** (`frontend/`) | Routing, forms with validation, Gantt and chart rendering, session-aware navigation. It holds no secrets and calls the API on its own origin. |
| **API** (`backend/app/api`, `middleware`) | Authentication, authorization, input validation with Pydantic, HTTPS enforcement, security headers and rate limits. |
| **Services** (`backend/app/services`) | Business rules: building planning problems, running optimizations, rescheduling with freeze times, scenarios, reports and the admin bootstrap. |
| **Optimization engine** (`backend/app/optimization`) | Pure functions from a problem specification to a schedule: CP-SAT model, baseline and KPIs. It has no database access. |
| **Persistence** (`backend/app/database`, `models`, `repositories`) | SQLAlchemy models over Turso/libSQL. Every planning record carries an `owner_id`, and a session-level filter scopes queries to the signed-in account. |

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router, React Hook Form + Zod, Recharts, Axios |
| Motion | GSAP (ScrollTrigger), Motion, Lenis smooth scrolling, Swiper, Three.js + React Three Fiber (lazy-loaded) |
| Backend | Python 3.12, FastAPI, Pydantic 2, pydantic-settings, SQLAlchemy 2, Uvicorn |
| Optimization | Google OR-Tools CP-SAT |
| Database | Turso (libSQL) via the `libsql` driver |
| Testing and tooling | Pytest, TypeScript `tsc -b`, oxlint, Vite production build |
| Hosting | Vercel, with separate frontend and backend projects |

## Project structure

```text
GRIDPLAN/
├── backend/
│   ├── app/
│   │   ├── api/routes/       REST endpoints: auth, admin, orders, machines, tariffs, schedules,
│   │   │                     optimization, rescheduling, scenarios, reports, dashboard, settings
│   │   ├── algorithms/       tariff timeline, schedule conflict detection
│   │   ├── optimization/     CP-SAT model (solver.py), problem spec, KPI evaluation
│   │   ├── services/         business logic, workspace setup, sample plant, admin bootstrap, mailer
│   │   ├── database/         engine, libSQL integration, tenancy filter, schema version
│   │   ├── models/           SQLAlchemy entities
│   │   ├── schemas/          Pydantic request and response models
│   │   ├── repositories/     data access
│   │   ├── middleware/       request ids, security headers, HTTPS, rate limiting
│   │   └── core/             settings, security helpers, errors
│   ├── scripts/              init_db, check_db, seed, hash_admin_password
│   ├── tests/                optimizer, tariff/config, admin security and API integration tests
│   ├── index.py              Vercel FastAPI entrypoint
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/               favicons, brand SVGs, social image, web manifest
│   ├── src/
│   │   ├── pages/            public site, auth, workspace pages, admin console
│   │   ├── components/       landing, layout, navigation, schedule, forms, common UI
│   │   ├── services/         HTTP client, typed API, analytics
│   │   ├── hooks/ store/     UI hooks, smooth scrolling, auth / plant / toast state
│   │   └── animations/       shared GSAP helpers
│   ├── vercel.json           /api rewrite, security headers, SPA fallback
│   ├── vite.config.ts        dev proxy, chunking, sitemap.xml and robots.txt generation
│   └── .env.example
├── docs/                     README assets
└── README.md
```

## Installation and setup

**Prerequisites**

- Python 3.12
- Node.js 22 (or 20.19 and newer)
- A hosted [Turso](https://turso.tech/) database, plus a second one if you run the integration tests

**1. Create the database**

```bash
turso db create gridplan
turso db show gridplan --url          # -> TURSO_DATABASE_URL (libsql://...)
turso db tokens create gridplan       # -> TURSO_AUTH_TOKEN
```

**2. Backend**

macOS / Linux:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Windows PowerShell:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Fill in `backend/.env` (see [Environment configuration](#environment-configuration)), then create the schema and check the connection:

```bash
python -m scripts.init_db       # creates tables and migrates older schemas
python -m scripts.check_db      # verifies the database connection
```

**3. Frontend**

```bash
cd frontend
npm install
cp .env.example .env            # Windows PowerShell: Copy-Item .env.example .env
```

## Environment configuration

### Backend (`backend/.env`)

| Variable | Required | Purpose | Example |
|---|---|---|---|
| `TURSO_DATABASE_URL` | Yes | Hosted libSQL database URL | `libsql://<db>-<org>.turso.io` |
| `TURSO_AUTH_TOKEN` | Yes for `*.turso.io` | Database token | `<turso-token>` |
| `ENVIRONMENT` | No | `development`, `test`, `staging` or `production` | `production` |
| `FRONTEND_URL` | Yes | Allowed CORS origin and base of password-reset links | `https://gridplan-eight.vercel.app` |
| `ADDITIONAL_CORS_ORIGINS` | No | Extra comma-separated origins | `http://localhost:5173` |
| `ENFORCE_HTTPS` | Production | Redirect to HTTPS and send HSTS | `true` |
| `RATE_LIMIT_PER_MINUTE` | No | Mutating requests per IP per minute (solver endpoints: 20) | `240` |
| `AUTH_RATE_LIMIT_PER_MINUTE` | No | Authentication requests per IP per minute | `10` |
| `SESSION_COOKIE_NAME`, `COOKIE_SAMESITE`, `COOKIE_SECURE` | No | Session cookie name, SameSite policy, and an optional override of the `Secure` flag | `gridplan_session`, `lax`, `true` |
| `SESSION_HOURS`, `REMEMBER_DAYS` | No | Session lifetime for ordinary and remembered sign-ins | `12`, `30` |
| `PASSWORD_RESET_MINUTES` | No | Lifetime of a single-use reset link | `30` |
| `ADMIN_EMAIL` | For the admin console | Email of the administrator account | `admin@example.com` |
| `ADMIN_PASSWORD_HASH` | For the admin console | scrypt hash from `python -m scripts.hash_admin_password` | `<scrypt-hash>` |
| `ADMIN_PASSWORD` | Optional | Plain admin password; takes precedence over the hash. Prefer the hash. | `<password>` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS` | For password reset outside development | Mail delivery for reset links | `smtp.example.com`, `587`, … |
| `TEST_TURSO_DATABASE_URL`, `TEST_TURSO_AUTH_TOKEN` | For integration tests | A separate database; the tests wipe it | `libsql://<test-db>-<org>.turso.io` |

In development and test, if SMTP is not configured, reset links are written to the backend log.

### Frontend (`frontend/.env`)

> [!WARNING]
> Every `VITE_` variable is compiled into the JavaScript bundle and is visible to anyone. Never put secrets in the frontend environment.

| Variable | Required | Purpose | Example |
|---|---|---|---|
| `VITE_API_BASE_URL` | Yes | API base. Keep `/api`: the Vite dev proxy and the Vercel rewrite forward it, which keeps the session cookie first-party. | `/api` |
| `VITE_SITE_URL` | Production | Public origin used for `sitemap.xml`, `robots.txt` and the HTTPS redirect | `https://gridplan-eight.vercel.app` |
| `VITE_SUPPORT_EMAIL` | No | Shows a support e-mail link in the footer and legal pages | `support@example.com` |
| `VITE_ANALYTICS_DOMAIN`, `VITE_ANALYTICS_SRC` | No | Plausible-compatible analytics, loaded only after opt-in | `gridplan-eight.vercel.app` |
| `DEV_API_PROXY` | No (dev only, not sent to the browser) | Where `npm run dev` forwards `/api` | `https://gridplan-backend.vercel.app` or `http://127.0.0.1:8000` |

## Database setup

> [!IMPORTANT]
> GRIDPLAN requires a Turso/libSQL database. It has no local SQLite file and no in-memory fallback, and the backend refuses to start without a configured database URL.

- **Schema.** `python -m scripts.init_db` creates every table and records a schema version. It migrates older schemas in place; the move to per-account workspaces removes old shared planning data but keeps user accounts.
- **New accounts start empty.** Registering creates an empty workspace with default plant settings. Nothing is seeded automatically.
- **Sample plant (development and evaluation only).** `python -m scripts.seed --email you@example.com` loads a fictional automotive-components plant into one existing account. It has 5 machines, 2 maintenance windows, 3 tariff profiles, 12 pending orders (two with dependencies) and a 420 kW site limit, and it is labelled as demonstration data in the UI. It refuses to overwrite a workspace that already has orders unless you pass `--replace`. The public **Try the demo plant** button loads the same data into a temporary account.
- **Test data.** The integration tests create their own account and sample plant in `TEST_TURSO_DATABASE_URL`, and refuse to run against the main database.

> [!CAUTION]
> These commands delete data:
>
> ```bash
> python -m scripts.init_db --drop                       # drops and recreates every GRIDPLAN table
> python -m scripts.seed --email you@example.com --replace  # replaces that account's planning data
> ```

## Running the application

```bash
# backend/ (virtual environment active)
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# frontend/
npm run dev                     # http://localhost:5173
```

| URL | What |
|---|---|
| `http://localhost:5173` | Web application |
| `http://127.0.0.1:8000/api/docs` | Interactive OpenAPI documentation |
| `http://127.0.0.1:8000/api/health` | Health check |

By default `npm run dev` forwards `/api` to the hosted backend, so you can work on the frontend without running the API locally. Set `DEV_API_PROXY=http://127.0.0.1:8000` to use your local backend.

**A first run**

1. Register, or press **Try the demo plant**.
2. Follow the getting-started checklist: add machines, a tariff and orders.
3. Open **Optimization** and run it. Compare the optimized cost with the baseline.
4. Open the **Production schedule** Gantt and drag a block; the move is validated before it is saved.
5. In **Rescheduling**, record a machine breakdown and review the before/after diff.
6. In **Scenarios**, run *Peak price +20%* to see the effect without touching real data.

Other frontend scripts:

```bash
npm run typecheck     # TypeScript, no emit
npm run lint          # oxlint
npm run build         # production build to dist/, including sitemap.xml and robots.txt
npm run preview       # serve the production build
npm run assets        # regenerate PNG favicons and the social image from the SVG sources
```

## API reference

All endpoints are under `/api`. The full, always-current schema is at [`/api/docs`](https://gridplan-backend.vercel.app/api/docs). Planning routes require a session cookie and only ever see the signed-in account's data.

| Area | Endpoints |
|---|---|
| Health | `GET /health` |
| Authentication | `POST /auth/register` · `POST /auth/login` · `POST /auth/demo` · `POST /auth/logout` · `GET /auth/me` · `GET /auth/session` · `POST /auth/forgot-password` · `GET POST /auth/reset-password` |
| Dashboard | `GET /dashboard/overview` |
| Orders | `GET POST /orders` · `GET PUT DELETE /orders/{order_id}` · `PATCH /orders/{order_id}/status` · `GET /orders/export` · `POST /orders/import` |
| Machines | `GET POST /machines` · `GET PUT DELETE /machines/{machine_id}` · `POST /machines/{machine_id}/maintenance` · `DELETE /machines/{machine_id}/maintenance/{window_id}` |
| Tariffs | `GET POST /tariffs` · `POST /tariffs/validate` · `GET PUT DELETE /tariffs/{profile_id}` · `POST /tariffs/{profile_id}/activate` |
| Settings | `GET PUT /settings` |
| Schedules | `GET /schedules` · `GET /schedules/active` · `GET /schedules/{schedule_id}` · `POST /schedules/{schedule_id}/activate` · `POST /schedules/{id}/assignments/{assignment_id}/validate` · `PUT /schedules/{id}/assignments/{assignment_id}` · `PATCH /schedules/{id}/assignments/{assignment_id}/lock` |
| Optimization | `POST /optimization/run` · `GET /optimization` · `GET /optimization/{run_id}` |
| Rescheduling | `POST /rescheduling/run` |
| Scenarios | `GET /scenarios/presets` · `GET POST /scenarios` · `GET DELETE /scenarios/{scenario_id}` |
| Reports | `GET /reports` · `GET /reports/{report_type}` (add `?format=csv` to download) |
| Admin | `POST /admin/auth/login` · `GET /admin/auth/me` · `POST /admin/auth/logout` · `GET /admin/dashboard` · `GET /admin/users` · `GET PATCH /admin/users/{user_id}` · `GET /admin/users/{user_id}/activity` · `GET /admin/production-orders` · `GET /admin/machines` · `GET /admin/optimization` · `GET /admin/activity` · `GET /admin/settings` |

## Testing

```bash
cd backend
pytest -q
```

| Suite | What it verifies | Needs a database |
|---|---|---|
| `tests/test_optimizer.py` | Brute-force optimality checks on small instances, deadlines, maintenance, power limits, dependencies, capacity and infeasibility diagnostics | No |
| `tests/test_tariffs_config.py` | Energy-cost formula, hourly slot prices, tariff validity and rate validation, and the rule that the database URL must be a remote libSQL URL | No |
| `tests/test_admin_security.py` | Admin password-hash validation, idempotent admin bootstrap, and that regular users are refused on admin routes | No |
| `tests/test_api.py` | End-to-end API: auth and password reset, CRUD, optimization against the baseline, rescheduling, scenarios, reports, account isolation, the admin console and the demo workspace | Yes: `TEST_TURSO_DATABASE_URL` |

The integration tests are skipped when `TEST_TURSO_DATABASE_URL` is empty, and refuse to run against the main database.

Frontend checks:

```bash
cd frontend
npm run typecheck && npm run lint && npm run build
```

## Deployment

GRIDPLAN runs as two Vercel projects. The frontend proxies `/api/*` to the backend, so the browser only ever talks to one origin.

| | Frontend | Backend |
|---|---|---|
| Root directory | `frontend/` | `backend/` |
| Build | `npm run build` → `dist/` | FastAPI via `index.py` |
| URL | https://gridplan-eight.vercel.app | https://gridplan-backend.vercel.app |
| Environment | `VITE_API_BASE_URL=/api`, `VITE_SITE_URL=https://gridplan-eight.vercel.app` | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `ENVIRONMENT=production`, `FRONTEND_URL`, `ENFORCE_HTTPS=true`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, SMTP settings |

- **API proxy.** `frontend/vercel.json` rewrites `/api/:path*` to the backend before the SPA fallback. Sign-in therefore uses a first-party cookie.
- **CORS and cookies.** The backend allows `FRONTEND_URL` and `ADDITIONAL_CORS_ORIGINS`. If you serve the frontend and API from different sites without the proxy, set `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true`.
- **HTTPS.** With `ENFORCE_HTTPS=true` the backend redirects to HTTPS and sends HSTS. The frontend project also sends HSTS and security headers from `vercel.json`.
- **Health check.** [`/api/health`](https://gridplan-backend.vercel.app/api/health) reports API status, database latency and whether the schema is initialised. Check it before debugging sign-in.
- **Migrations.** Run `python -m scripts.init_db` against the production database before deploying code that raises the schema version.

After changing environment variables in Vercel (**Settings → Environment Variables**), redeploy the project.

## Security

Implemented protections:

- **Passwords** are stored as scrypt hashes. New passwords need a minimum length, at least one letter and one number, and must not be the account's email address.
- **Sessions** use random tokens in an `HttpOnly`, `SameSite` cookie, marked `Secure` in production or whenever HTTPS is enforced. Only a SHA-256 digest of each token is stored, and sessions expire (12 hours, or 30 days with *remember me*).
- **Password reset** links are single-use, expire after 30 minutes and are stored as digests. The request endpoint answers the same way whether or not the account exists.
- **Authorization** happens on the backend. Every planning query is scoped to the signed-in account by a session-level tenancy filter. Admin routes require an administrator account that matches the configured `ADMIN_EMAIL`, and regular users get `403`.
- **Rate limiting** applies per client IP, with stricter budgets for authentication and for solver endpoints.
- **Transport** is protected by HTTPS redirects and HSTS. Responses carry `X-Content-Type-Options`, `X-Frame-Options: DENY`, a `Referrer-Policy` and, on the frontend, a `Permissions-Policy`.
- **Input validation** uses Pydantic schemas on every request body and Zod schemas in the forms.
- **No secrets in the frontend.** Only public `VITE_` settings are bundled.

**Reporting a vulnerability.** Please do not open a public issue. Contact the author privately through the links in the [Author](#author) section, with steps to reproduce.

## Known limitations

- **Plant-local time.** All times are naive local datetimes, with no time-zone conversion.
- **Energy price only.** The objective covers the tariff energy price. Demand (maximum-kW) charges, taxes and fixed charges are not in the objective; peak load is reported, and the site kW limit is enforced as a hard constraint.
- **Solver time limits.** Large instances, such as hundreds of orders over 14 days in 15-minute slots, may stop at *feasible* rather than *optimal*. The status and optimality gap are always reported.
- **Whole-order runs.** Each order runs on exactly one machine without interruption; splitting and pre-emption are not modelled. Furnace preheating and setup times are not modelled separately either.
- **Per-instance rate limits.** Rate-limit counters live in each server process, so on a serverless platform they apply per instance rather than globally.
- **Serialised writes.** Writes are serialised per process. Run several API workers only against the same Turso database.

## Roadmap

These are **planned, not implemented**:

- Demand-charge-aware objective (cost of the monthly maximum kW) alongside energy cost.
- A cost-versus-lateness trade-off control, showing savings as deadlines are relaxed.
- Setup and changeover times, furnace preheat and holding power.
- Order splitting across machines and shifts.
- Tariff import from utility schedules, and time-zone-aware planning.
- A shared rate-limit store for multi-instance deployments.

## Contributing

1. Fork the repository and create a branch from `main`.
2. Keep changes focused, and add or update tests for behaviour changes.
3. Run `pytest -q` in `backend/` and `npm run typecheck && npm run lint && npm run build` in `frontend/`.
4. Never commit `.env` files or credentials.
5. Open a pull request that describes the change and how you verified it.

## Author

**Ritesh Kumar**

<p>
  <a href="https://github.com/RiteshKumar2e"><img alt="GitHub" src="https://img.shields.io/badge/GitHub-RiteshKumar2e-181717?logo=github&logoColor=white" /></a>
  <a href="https://www.linkedin.com/in/riteshkumar-tech/"><img alt="LinkedIn" src="https://img.shields.io/badge/LinkedIn-riteshkumar--tech-0A66C2?logo=linkedin&logoColor=white" /></a>
  <a href="https://riteshkr.info/"><img alt="Portfolio" src="https://img.shields.io/badge/Portfolio-riteshkr.info-641C32" /></a>
  <a href="mailto:riteshkumar90359@gmail.com"><img alt="Email" src="https://img.shields.io/badge/Email-riteshkumar90359%40gmail.com-451323?logo=gmail&logoColor=white" /></a>
</p>
