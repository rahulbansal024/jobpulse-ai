# JobPulse AI

An AI-powered career intelligence platform built to discover verified jobs, internships, and government recruitment notifications, evaluate gate-based eligibility and skill gaps, generate personalized study plans, optimize ATS resumes (with `.docx` export), and track career progress.

## Implemented Capabilities (Phases 0–11 Complete)
- **3-Column SaaS UI:** Left navigation sidebar, clean center workspace with Insights bar charts & circular match gauges, and pastel-gradient `Pulse AI` right-hand copilot (with Light & Dark mode).
- **Compliant Job Discovery & Trust:** Remotive, Arbeitnow, Adzuna (env-key gated), official Gov RSS feeds, SSRF-safe URL importer, normalization, deduplication, and Trust/Scam risk indicators.
- **Matching, Eligibility & Gov PDF Intelligence:** Configurable weighted alignment scoring, strict gate-based eligibility checks, and `pypdf` PDF/OCR analyzer with page citations and grounded Q&A.
- **Preparation, Mentor & Studio:** Verified free-first resources, Study Planner, adaptive mastery quizzes (`AI Practice`), 7-mode Study Mentor (English/Hindi/Hinglish), Resume ATS Optimizer with `.docx` export, Interview Prep & Cover Letter Assistant.
- **Automation, Security & Deployment:** APScheduler background sync & deduplicated daily/weekly digests, PBKDF2 + JWT auth, security headers, rate limiting, and Docker Compose stack.

## Quick Start

### Option A: Local Development
1. **Backend:**
   ```powershell
   cd C:\Users\rahul\jobpulse-ai\backend
   .\.venv\Scripts\alembic.exe upgrade head
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
   Swagger API docs: `http://localhost:8000/docs`
2. **Frontend:**
   ```powershell
   cd C:\Users\rahul\jobpulse-ai\frontend
   npm run dev
   ```
   UI: `http://localhost:5173`

### Option B: Docker Compose (PostgreSQL + FastAPI + Nginx Frontend)
```bash
cd jobpulse-ai
cp .env.example .env
docker compose up -d --build
```

## Running Tests & Builds
```powershell
cd C:\Users\rahul\jobpulse-ai\backend
.\.venv\Scripts\pytest.exe -v

cd C:\Users\rahul\jobpulse-ai\frontend
npm run typecheck
npm run build
```

## Documentation
- [Architecture Plan](docs/ARCHITECTURE.md)
- [Database Docs](docs/DATABASE.md)
- [API Reference](docs/API.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Progress Log](docs/PROGRESS.md)
- [Project Checklist](docs/CHECKLIST.md)
