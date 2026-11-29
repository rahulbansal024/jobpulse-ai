# JobPulse AI — Database Documentation (Phase 2)

## Engine & Migrations
- **Primary Target:** PostgreSQL 16 (`postgresql+psycopg://...` via [docker-compose.yml](../docker-compose.yml) or managed Supabase/Postgres).
- **Local Dev Fallback:** `sqlite:///./jobpulse_dev.db` when `DATABASE_URL` is not overridden in `.env`.
- **Migrations:** Managed by Alembic (`backend/alembic/versions/`). Initial revision: `e65be8425759_initial_phase2_schema.py`.

## Phase 2 Tables
1. **Identity & Editable Profile:** `users`, `profiles`, `educations`, `user_skills`, `projects`, `certifications`, `career_preferences`
2. **Jobs & Government Metadata:** `job_sources`, `jobs`, `job_skills`, `gov_notifications`
3. **Tracking & Alerts:** `applications`, `application_notes`, `calendar_events`, `saved_searches`, `notifications`

## Running Migrations
```powershell
cd C:\Users\rahul\jobpulse-ai\backend
.\.venv\Scripts\alembic.exe upgrade head
```
