# JobPulse AI — REST API Reference (Phase 2)

Base URL: `http://localhost:8000/api/v1` (Interactive OpenAPI docs at `http://localhost:8000/docs`).

## System
- `GET /health` — Health check (`{"status": "ok", "version": "0.2.0"}`)

## Auth (`/api/v1/auth`)
- `POST /auth/register` — Register new account + initialize default editable profile, returns JWT
- `POST /auth/login` — Authenticate with email/password, returns JWT
- `POST /auth/demo-login` — Issue JWT for seeded development demo profile
- `GET /auth/me` — Get current authenticated user
- `DELETE /auth/me` — Delete account and cascaded user data

## Profile (`/api/v1/profile`)
- `GET /profile` — Fetch full profile, education, skills, projects, certifications, preferences & match weights
- `PUT /profile` — Update full profile & weights

## Jobs & Discovery (`/api/v1`)
- `GET /jobs` — Query jobs (`q`, `sector`, `work_mode`, `fresher_only`)
- `GET /jobs/{job_id}` — Get single job details
- `POST /jobs` — Create normalized job record (authenticated)
- `GET /discovery/sources` — List configured compliant job sources and sync timestamps
- `POST /discovery/run` — Run enabled sources, normalize, deduplicate, and trust-score listings
- `POST /jobs/ingest-url` — Fetch and normalize a permitted public career URL (with SSRF & CAPTCHA guards)
- `POST /jobs/{job_id}/trust-check` — Evaluate trust risk indicators on a job record
- `POST /jobs/{job_id}/match` — Compute and persist deterministic weighted alignment score & skill gaps
- `POST /jobs/{job_id}/eligibility` — Run and persist gate-based eligibility evaluation
- `POST /jobs/{job_id}/semantic-analyze` — Extract semantic JD summary/skills via configured LLM or deterministic fallback
- `GET /llm/status` — Check active LLM provider & configuration status

## Government Intelligence & PDF Analyzer (`/api/v1/gov-notifications`)
- `GET /gov-notifications` — List government, banking, and PSU notifications
- `GET /gov-notifications/documents` — List saved analyzed notification PDFs
- `POST /gov-notifications/analyze-pdf` — Upload PDF or submit permitted official PDF URL for cited extraction
- `GET /gov-notifications/documents/{doc_id}` — Fetch saved notification summary & extracted fields
- `POST /gov-notifications/documents/{doc_id}/ask` — Ask grounded questions with page citations

## Preparation, Resources, Study Planner & Quizzes (`/api/v1`)
- `GET /resources` — List curated free-first learning resources (`subject`, `free_only`)
- `GET /prep/{job_id}` — Get syllabus breakdown and topic-matched resources for a job/exam
- `GET /study-tasks`, `POST /study-tasks`, `PATCH /study-tasks/{task_id}` — Study Planner task CRUD
- `POST /study-plans/generate` — Generate and persist prioritized daily study tasks from weak topics & skill gaps
- `GET /quizzes/questions`, `POST /quizzes/submit` — Serve labeled practice questions, grade answers, and update adaptive mastery
- `GET /progress/mastery` — Return per-topic mastery metrics ordered by weakest topics first

## Study Mentor, Career Copilot, Resume & Interview Studio (`/api/v1`)
- `POST /mentor/chat` — 7-mode Study Mentor (`Learn`, `Quiz`, `Exam`, `Revision`, `Weakness`, `Interview`, `Coding`)
- `POST /copilot/chat` — Database-grounded Career Copilot (never invents listings)
- `POST /resumes/upload` — Parse uploaded `.pdf`, `.docx`, `.txt`, or `.md` resume
- `POST /resumes/analyze` — Compute ATS readability, JD keyword gaps, and honest tailored Markdown draft
- `GET /resumes/{resume_id}/export` — Download ATS-friendly `.docx` or `.md` resume
- `POST /interviews/generate`, `POST /interviews/feedback` — Generate practice questions & evaluate user answers
- `POST /applications/cover-letter` — Prepare reviewable cover letter draft (never auto-submits)

## Automation & Notification Digests (`/api/v1`)
- `GET /automation/status` — Inspect APScheduler background job status and next run times
- `POST /notifications/digest/preview` — Generate deduplicated alerts and return daily/weekly digest preview & SMTP status

## Applications, Calendar, Saved Searches & Notifications (`/api/v1`)
- `GET /applications`, `POST /applications`, `PATCH /applications/{app_id}`, `DELETE /applications/{app_id}`
- `GET /calendar/events`, `POST /calendar/events`
- `GET /saved-searches`, `POST /saved-searches`
- `GET /notifications`, `PATCH /notifications/{notif_id}/read`
