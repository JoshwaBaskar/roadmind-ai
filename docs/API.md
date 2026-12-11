# RoadMind REST API Reference

Base URL: `/api` (Express runtime) or `http://localhost:8000/api` (FastAPI `/docs` OpenAPI Swagger).

- `GET /api/health` — Service health, active model version, and Gemini Vision availability.
- `GET /api/public/stats` — Public landing snapshot from database records.
- `POST /api/auth/register` — Register a Citizen account (`scrypt` password hash + JWT).
- `POST /api/auth/login` — Authenticate and receive JWT Bearer token.
- `GET /api/auth/me` & `PATCH /api/auth/me` — Fetch or update authenticated user profile & password.
- `GET /api/users` & `PATCH /api/users/:id` — List users and manage roles/activation (Admin).
- `POST /api/ai/analyze` — Run server-side Gemini Vision pavement analysis or explicit Demo Mode.
- `POST /api/reports/check-duplicates` — Spatial + temporal + hash duplicate matching.
- `GET /api/reports`, `POST /api/reports`, `GET /api/reports/:id` — Create, filter, and inspect road reports.
- `PATCH /api/reports/:id/assign`, `PATCH /api/reports/:id/status` — Inspector assignment & status transitions.
- `POST /api/reports/:id/inspections` — Inspector verification + self-learning `ai_feedback` recording.
- `GET /api/repairs`, `POST /api/repairs`, `PATCH /api/repairs/:id`, `POST /api/repairs/:id/evidence` — Repair dispatch & before/after photo proof.
- `GET /api/datasets`, `POST /api/datasets`, `GET /api/datasets/:id/export` — Self-learning dataset snapshots & JSON export.
- `GET /api/models`, `POST /api/models/train`, `PATCH /api/models/:id/decision` — Candidate model registration, approval, rejection, and rollback.
- `GET /api/analytics` — Live KPIs, category/severity distributions, monthly trends, hotspots, repair cost metrics, and AI agreement rate.
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all` — Real-time user notifications.
- `GET /api/settings`, `PATCH /api/settings`, `GET /api/audit-logs` — Platform deduplication configuration and audit log trail.
