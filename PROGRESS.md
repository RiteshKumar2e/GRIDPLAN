# GRIDPLAN: Work Status

_Last updated: 19 December 2026_

This file records what has been built so far, what is half-done and what is still left.

---

## 1. At a glance

| Area | Status |
|---|---|
| Backend: FastAPI, Turso, CP-SAT optimizer | Done and tested |
| Your Turso database (schema, demo data, first optimization run) | Done |
| Planning workspace: 10 app pages | Done |
| Launch checklist (SEO, 404, privacy and terms, consent, mobile menu …) | Done |
| Landing page (`/`) | Code written, type-check passes, **not yet visually verified** |
| Footer, "Built by Ritesh Kumar" credit | Implemented with small LinkedIn, GitHub and email links |
| Delayed portfolio promotion | Separate floating panel; appears once per session after an idle dwell |
| Login, Register, Forgot and Reset password pages | Frontend and FastAPI endpoints implemented |
| Protected app routes | Frontend redirects and backend API authentication implemented |
| README ("professional and interactive") | Basic README exists, **upgrade pending** |

> **Important:** account registration, sign-in, sign-out, session checks and password reset now use the FastAPI API. Apply the schema with `python -m scripts.init_db` before using the endpoints on a database that has not been initialized since auth tables were added.

---

## 2. Done

### Backend (`backend/`)
- FastAPI app with all API endpoints under `/api`. Interactive docs are at `/api/docs`.
- **Turso only**: there is no local SQLite or in-memory fallback, and startup fails if the URL is not a remote libSQL URL.
- Custom SQLAlchemy dialect on the `libsql` driver, with automatic recovery from Turso's expired streams.
- **CP-SAT optimizer** (Google OR-Tools):
  - Constraints: deadlines, release times, operating hours, maintenance, capacity, duration, no-overlap, dependencies and the site power limit.
  - Objective: minimise Σ power × price × time.
  - Compared against an energy-agnostic baseline.
  - Status is reported honestly: *optimal*, *feasible* (time limit reached) or *infeasible*, the last with an explanation.
- **Dynamic rescheduling**: covers breakdowns, urgent orders, deadline changes, capacity changes and tariff changes. Finished, running and locked work stays fixed, and the before/after diff explains each change.
- **Scenario simulator**: runs in memory and is always labelled as a simulation.
- **Reports**: six report types with CSV export.
- Security: rate limiting, security headers and optional HTTPS enforcement.
- Authentication: scrypt password hashes, hashed server-side session/reset tokens, HttpOnly cookies, protected planning APIs, and per-IP auth rate limits.
- Database scripts:
  - `python -m scripts.init_db` creates the schema.
  - `python -m scripts.check_db` checks the connection.
  - `python -m scripts.seed` loads the demo data.
- **Tests:** Last run: 36 passed, 15 skipped. API integration tests are skipped unless a separate `TEST_TURSO_DATABASE_URL` is configured.

### Your Turso database
- Schema created on `gridplan-…turso.io`.
- Demo data loaded: 5 machines, 14 orders, 3 tariffs and 72 hourly rates.
- First optimization run: **optimal, ₹30,736 against a ₹39,882 baseline (22.9 % lower), 12/12 orders scheduled.**
- The Turso dashboard shows "0 rows" because its numbers lag behind. The data is there, and `python -m scripts.check_db` confirms it.

### Planning workspace (frontend)
| Page | What it does |
|---|---|
| Overview | Cost, today's tariff, deadline risk, utilization, recent runs |
| Production orders | Create, edit, delete, search, filter, sort and import/export CSV |
| Machines | Capacity, power, operating hours and maintenance windows |
| Energy tariffs | 24-hour price editor, periods, validity and activation |
| Production schedule | Gantt chart: day and week views, drag to move with backend validation, lock, versions, conflicts |
| Optimization | Run the solver; baseline vs optimized comparison, cost by period, load profile, history |
| Rescheduling | Six event types, freeze time, previous vs revised plan with explanations |
| Scenario simulator | Presets and custom changes, comparison, history |
| Reports | Six reports, CSV download and print view |
| Settings | Horizon, time slot, power limit, currency, solver time limit |

Also done:
- Custom SVG logo with a GSAP animation, and a favicon set and social preview image.
- 404, Privacy and Terms pages, and a consent banner.
- Mobile menu, sitemap and robots.txt, and reduced-motion support.
- The production build succeeds.

### Other fixes this session
- The leftover Vite process that blocked `npm run dev` was stopped.
- A duplicate API server on port 8000 was stopped. Your own server keeps running.

---

## 3. Written, but not yet verified in the browser

### Landing page (`/`)
The Overview moved to `/overview`. The landing page sections are:

1. Sticky nav: logo, then Platform, How it Works, Optimization, Solutions and Resources, then Sign in and Create account.
2. **Hero**: "Production, Scheduled Smarter." with an animated schedule. Eight orders move out of peak hours; the cost is computed live from the real demo tariff, and you can toggle between the two plans.
3. **The challenge**: the price of each hour of the day, and five problems.
4. **Introducing GRIDPLAN**: inputs feed the CP-SAT model, which produces the optimized schedule.
5. **How it works**: Configure, Optimize, Evaluate, Reschedule. Each step links to its app page.
6. **Optimization engine**: the formula `min C = Σ P(j)·E(t)·x(j,t)`, nine constraints and a baseline vs optimized comparison.
7. **Dynamic rescheduling**: five events as tabs, each showing the previous and updated schedule.
8. **Scenario comparison**: four scenarios. The figures are **real simulator output on the demo plant** and are clearly labelled "Simulated".
9. **Industries**: five sectors, with original line drawings instead of stock photos.
10. **Resources**, then the final CTA "Make every production hour count."

### Footer and developer credit
- Footer columns: Platform, Resources and Account. The bottom row has the copyright, Privacy, Terms and **"Built by Ritesh Kumar"**.
- LinkedIn and GitHub open in new tabs; email opens the default mail application.
- A separate non-modal portfolio promotion appears after 105 seconds of visible, idle browsing, pauses on auth routes, and is shown once per browser session.

### Authentication (frontend part)
- Pages: `/login`, `/register`, `/forgot-password` and `/reset-password?token=…`.
  - Show/hide password, a strength meter and inline validation.
  - Loading, error and success states.
  - "Remember me", and redirect to the requested page after login.
- App pages need a signed-in user; anyone else is redirected to `/login`.
- The sidebar shows the signed-in user and a **Sign out** button.

### Backend authentication
- Register/login/logout/me and forgot/reset-password routes are implemented and use the existing Turso models.
- Password reset links are single use, expire after the configured 30-minute default, and are emailed through SMTP (development logs the link when SMTP is not configured).
- Planning, catalog, reporting and optimization endpoints require an authenticated session; health and auth routes remain public as appropriate.
- Integration coverage now includes session enforcement and password-reset revocation/reuse checks. The integration suite still requires a separate test Turso database.

---

## 4. Next steps

1. Apply the auth schema to your Turso database using `python -m scripts.init_db`; this creates missing auth tables without changing existing data.
2. Configure SMTP in `backend/.env` for password-reset email delivery outside development/test.
3. Verify the landing and authentication pages at desktop, tablet and mobile sizes.
4. Run the production build, lint and the API integration suite against the separate test database.
5. **README upgrade**: badges, a table of contents, collapsible sections and a Mermaid architecture diagram.

---

## 5. How to run (current)

```powershell
# Backend
cd backend
.venv\Scripts\activate
uvicorn app.main:app --reload --port 8000

# Frontend (new terminal)
cd frontend
npm run dev        # http://localhost:5173
```

Nothing has been committed or pushed; the folder is not a git repository.
