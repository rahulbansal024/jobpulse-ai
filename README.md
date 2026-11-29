# JobPulse AI

An end-to-end, integrity-first **AI Career Intelligence, Preparation & Application Workspace** built for Indian fresher and graduate technical candidates across both private tech roles and public-sector/government IT exams.

---

## Core Architecture

- **Frontend (`frontend/`):** React 18, TypeScript, Vite, Tailwind CSS — 3-column workspace (`Sidebar` navigation, focused center workspace, and `Pulse AI` right-hand Copilot panel with Light/Dark theme).
- **Backend (`backend/`):** FastAPI, SQLAlchemy 2.0, Pydantic v2, APScheduler, JWT Auth, `pypdf` + Gemini OCR fallback, and `python-docx` single-page ATS resume generation.
- **Database:** Seamless dual support for **local SQLite** (`sqlite:///./jobpulse_dev.db`) and **production PostgreSQL / Supabase** (`postgresql+psycopg://` with automatic `sslmode=require`).

---

## Key Capabilities

- **Compliant Job Discovery & Trust Shield:** Live aggregation from Remotive, Arbeitnow, Adzuna India (quota-protected), and official government RSS/HTML portals (IBPS, ISRO Careers, UPSC, SSC, RPSC, RSSB, NIC) with deduplication and trust/scam heuristics.
- **Gate-Based Matching & Government PDF Analyzer:** Transparent skill/education/experience match breakdown (`MatchRing`), strict age/degree eligibility gates, and split **Official Extracted Facts vs. AI Summaries** with page citations + OCR fallback (zero date/vacancy fabrication).
- **Preparation Intelligence & Adaptive Learning:** Distinguishes **Skill-Based Preparation** (private jobs) vs. **Exam-Based Preparation** (government notices), labels inferred syllabi as **Estimated Preparation Syllabus**, tracks per-topic attempts, accuracy, and response time in DB, and auto-schedules adaptive revision tasks.
- **7-Mode AI Study Mentor (`Gemini`):** Interactive mentor (`Learn`, `Quiz`, `Exam`, `Revision`, `Weakness`, `Interview`, `Coding`) in **English**, **Hindi**, and **Hinglish**, grounded in your profile skills, weakest tracked topics, and active target jobs with persisted session history.
- **Resume Studio & Multi-Turn Mock Interviewer:** Validates & parses `.pdf`, `.docx` (paragraphs + tables), and `.txt`/`.md` resumes, outputs zero-fabrication ATS scores & bullet rewrites, exports single-page ATS `.docx` resumes, and runs a 4-turn mock interviewer with a structured final scorecard.
- **Quota-Safe Automation & Alerts:** Background APScheduler skips quota-protected sources automatically (`include_quota_sources=False`), generates deduplicated 3-day & 7-day deadline alerts, and supports optional **Gmail STARTTLS SMTP (`port 587`)** or clean in-app fallback.

---

## Local Setup

### 1. Environment Variables
Copy [`.env.example`](.env.example) to `backend/.env` and fill in optional keys (`GEMINI_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `SMTP_*`):

```powershell
copy .env.example backend\.env
```

### 2. Backend (FastAPI — Port `8000`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
- Health check: `http://127.0.0.1:8000/health`
- Interactive Swagger docs: `http://127.0.0.1:8000/docs`

### 3. Frontend (React + Vite — Port `5173`)
```powershell
cd frontend
npm install
npm run dev
```
- App URL: `http://127.0.0.1:5173`

---

## Free Deployment Guide (Supabase + Render + Vercel)

### Step 1: Database — Supabase (Free Tier PostgreSQL)
1. Create a free Supabase project and copy the **URI** connection string (`Settings -> Database -> Connection string`, Session/Direct pooler).
2. Ensure the format starts with `postgresql://...` (JobPulse AI automatically normalizes `postgres://` / `postgresql://` to `postgresql+psycopg://` with `sslmode=require`).

### Step 2: Backend — Render (Free Web Service)
1. Connect this GitHub repository to Render and select Blueprint (`render.yaml`) or create a Web Service with **Root Directory** set to `backend`:
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
2. Add environment variables in Render:
   - `APP_ENV=production`
   - `SECRET_KEY=<random-64-char-string>`
   - `DATABASE_URL=<your-supabase-postgresql-uri>`
   - `CORS_ORIGINS=https://your-project.vercel.app`
   - Optional: `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-flash-lite-latest`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_TO`

> **Render Free Tier Cold Start Note:** On Render's free plan, the FastAPI service spins down after ~15 minutes of inactivity. The first request after idle may take **30–50 seconds** to wake up before returning `200 OK`; subsequent requests respond normally.

### Step 3: Frontend — Vercel (Free Static Hosting)
1. Import this repository in Vercel with **Root Directory** set to `frontend` (Framework Preset: **Vite**). [`frontend/vercel.json`](frontend/vercel.json) already configures SPA fallback rewrites.
2. Add Environment Variable in Vercel:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`
3. Deploy, then copy your live `https://<your-project>.vercel.app` URL into `CORS_ORIGINS` on Render and redeploy/save.

---

## Running Tests & Production Build Verification

```powershell
# Backend test suite
cd backend
.\.venv\Scripts\pytest.exe -v

# Frontend typecheck & production build
cd frontend
npm run build
```
