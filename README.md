# RoadMind — Self-Learning Road Damage Intelligence System

RoadMind is a full-stack road damage reporting, AI vision inspection, spatial deduplication, and municipal repair governance platform.

## Project Structure

- `server.ts` & `server/` — Live Node.js + Express + SQLite + Gemini Vision runtime server (runs on port 3000 in AI Studio).
- `src/` — Complete React 19 + TypeScript + Tailwind CSS + Leaflet + Recharts web application (16 pages).
- `backend/` — Python FastAPI + SQLAlchemy + GeoAlchemy2 + Alembic + Pytest backend for PostGIS deployments.
- `ai-engine/` — OpenCV preprocessing + PyTorch YOLOv8 detection, training, and evaluation pipeline.
- `mobile/` — React Native + Expo TypeScript mobile client (`expo-image-picker`, `expo-location`).
- `database/` — PostgreSQL + PostGIS initialization schema with GiST spatial indexes.
- `deployment/` & `docker-compose.yml` — Multi-container Docker + Nginx configuration.
- `tests/` — Automated Vitest API and role-permission integration tests.

## Quick Start (Live Web + Express Runtime)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Seeded test accounts (all use password `RoadMind2026!`):
- Citizen: `citizen@roadmind.gov`
- Inspector: `inspector@roadmind.gov`
- Admin: `admin@roadmind.gov`

## Running Automated Tests

```bash
npm test
```

## Full Docker + PostGIS + Python Deployment

```bash
docker compose up --build
```
