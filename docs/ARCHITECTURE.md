# RoadMind System Architecture

## Runtime Modes

1. **AI Studio Live Full-Stack Runtime (`server.ts` + `src/`)**:
   - Executes directly in Node.js on port 3000 with Vite middleware, Express REST API, SQLite relational persistence (`better-sqlite3`), spatial Haversine duplicate detection, and `@google/genai` (`gemini-4-hydrogen`) vision analysis (plus an explicit Demo Mode when `GEMINI_API_KEY` is absent).
2. **Containerized Production Stack (`backend/`, `ai-engine/`, `database/`, `docker-compose.yml`)**:
   - Full source code and Docker configuration for FastAPI + SQLAlchemy + Alembic, PostgreSQL + PostGIS (`ST_DWithin` / GiST spatial queries), PyTorch/YOLOv8 + OpenCV inference/training, and React Native Expo mobile client (`mobile/`).

## Architecture Diagram

```mermaid
flowchart TB
  Citizen["Citizen Web & Expo Mobile"] --> Gateway["Nginx / Express Port 3000"]
  Inspector["Inspector Workbench"] --> Gateway
  Admin["Admin Governance Console"] --> Gateway

  Gateway --> Auth["JWT + scrypt / bcrypt RBAC"]
  Gateway --> Reports["Reports & Duplicate Engine"]
  Gateway --> AI["AI Vision Detector (Gemini Vision / YOLOv8 / Demo Mode)"]
  Gateway --> Repairs["Repair Tasks & Before/After Evidence"]

  Reports --> DB["SQLite (Live Preview) / PostgreSQL + PostGIS (Docker)"]
  AI --> Feedback["Inspector Feedback Loop -> Dataset Snapshots -> Candidate Models"]
  Feedback --> Admin
```
