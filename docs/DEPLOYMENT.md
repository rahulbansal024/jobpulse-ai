# JobPulse AI — Deployment Guide

## 1. Environment Variables
Copy `.env.example` to `.env` in the repository root (and `backend/.env` when running backend directly) and set:
- `SECRET_KEY` — Strong random JWT signing key (required in production)
- `DATABASE_URL` — PostgreSQL connection string (e.g. `postgresql+psycopg://postgres:postgres@postgres:5432/jobpulse` or Supabase pooler URL)
- `LLM_PROVIDER` — `gemini` (default), `openai`, or `ollama`
- `GEMINI_API_KEY` / `OPENAI_API_KEY` — Optional LLM credentials (never committed or exposed to frontend)
- `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` — Optional authorized Adzuna India API credentials
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` — Optional email digest settings

## 2. Full Stack via Docker Compose
```bash
cd jobpulse-ai
cp .env.example .env
docker compose up -d --build
```
- Frontend UI: `http://localhost:8080`
- Backend API & Swagger: `http://localhost:8000/docs`
- PostgreSQL: `localhost:5432`

## 3. Local Development (Without Docker)
1. **Backend:**
   ```powershell
   cd C:\Users\rahul\jobpulse-ai\backend
   .\.venv\Scripts\alembic.exe upgrade head
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
2. **Frontend:**
   ```powershell
   cd C:\Users\rahul\jobpulse-ai\frontend
   npm run dev
   ```

## 4. Verification Suite
```powershell
cd C:\Users\rahul\jobpulse-ai\backend
.\.venv\Scripts\pytest.exe -v

cd C:\Users\rahul\jobpulse-ai\frontend
npm run typecheck
npm run build
```
