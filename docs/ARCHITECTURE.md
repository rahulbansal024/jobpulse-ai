# JobPulse AI — Technical Architecture

See the full Phase 0 design specification in the project plan. Core layers:

1. **Frontend (`frontend/`)**: React 18 + TypeScript + Vite + Tailwind CSS using the 3-column SaaS theme (Left Navigation Sidebar, Center Workspace, Right Pastel-Gradient AI Career Copilot).
2. **Backend (`backend/`, Phase 2+)**: FastAPI modular REST API (`/api/v1`) with PostgreSQL, SQLAlchemy 2.0, Alembic migrations, and JWT auth.
3. **Core Engines (Phase 3–8)**:
   - Compliant Job Discovery, Normalization & Deduplication
   - Deterministic Weighted Job Matching + Gate-Based Eligibility Analyzer
   - Government Notification PDF & OCR Extractor
   - Preparation Center, Resource Recommender, Study Planner & 7-Mode Study Mentor
   - Resume ATS Optimizer, Interview Coach & Trust/Scam Analyzer
4. **LLM Provider Abstraction**: `BaseLLMProvider` supporting Gemini (primary), OpenAI-compatible, and local Ollama endpoints via environment configuration.
