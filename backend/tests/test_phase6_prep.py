import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.base import Base
from app.db.seed import seed_initial_data
from app.db.session import get_db
from app.main import create_app


@pytest.fixture()
def client():
    db_fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(db_fd)
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestingSessionLocal() as db:
        seed_initial_data(db)

    app = create_app()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as tc:
        yield tc

    engine.dispose()
    if os.path.exists(db_path):
        os.remove(db_path)


def test_resources_syllabus_and_study_planner(client: TestClient):
    res_list = client.get("/api/v1/resources?free_only=true")
    assert res_list.status_code == 200
    assert len(res_list.json()) >= 5
    assert all(r["isFree"] for r in res_list.json())

    jobs = client.get("/api/v1/jobs").json()
    prep = client.get(f"/api/v1/prep/{jobs[0]['id']}")
    assert prep.status_code == 200
    assert len(prep.json()["syllabusSections"]) >= 2
    assert len(prep.json()["recommendedResources"]) >= 1

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    plan = client.post(
        "/api/v1/study-plans/generate",
        json={"jobId": jobs[0]["id"], "dailyHours": 4},
        headers=headers,
    )
    assert plan.status_code == 200
    assert plan.json()["tasksCreated"] >= 1

    tasks = client.get("/api/v1/study-tasks", headers=headers).json()
    assert len(tasks) >= 3

    patch = client.patch(
        f"/api/v1/study-tasks/{tasks[0]['id']}",
        json={"completed": True},
        headers=headers,
    )
    assert patch.status_code == 200
    assert patch.json()["completed"] is True


def test_quiz_grading_and_adaptive_mastery(client: TestClient):
    questions = client.get("/api/v1/quizzes/questions").json()
    assert len(questions) >= 3
    assert all(q["sourceLabel"] == "AI-Generated Practice" for q in questions)

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    answers = {
        questions[0]["id"]: questions[0]["correctIndex"],  # correct
        questions[1]["id"]: (questions[1]["correctIndex"] + 1) % 4,  # incorrect
    }
    response_times = {
        questions[0]["id"]: 22,
        questions[1]["id"]: 90,
    }
    sub = client.post(
        "/api/v1/quizzes/submit",
        json={"title": "Unit Test Quiz", "answers": answers, "responseTimes": response_times},
        headers=headers,
    )
    assert sub.status_code == 200
    sdata = sub.json()
    assert sdata["totalQuestions"] == 2
    assert sdata["correctCount"] == 1
    assert questions[1]["topic"] in sdata["weakTopics"]
    assert len(sdata["suggestedRevisionTasks"]) >= 1
    assert sdata["results"][0]["sourceLabel"] == "AI-Generated Practice"

    mastery = client.get("/api/v1/progress/mastery", headers=headers)
    assert mastery.status_code == 200
    m_rows = mastery.json()
    assert len(m_rows) >= 4
    assert all("accuracyPct" in row and "avgTimeSec" in row and "needsRevision" in row for row in m_rows)


def test_multi_level_education_tiers_and_skill_relevance(client: TestClient):
    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    # Profile defaults to all 4 education tiers enabled and persists updates
    prof = client.get("/api/v1/profile", headers=headers)
    assert prof.status_code == 200
    pdata = prof.json()
    assert set(pdata["educationTiers"]) == {
        "10th Pass",
        "12th Pass",
        "Graduation (Any Degree)",
        "MCA / CS-IT",
    }

    pdata["educationTiers"] = ["12th Pass", "MCA / CS-IT"]
    upd = client.put("/api/v1/profile", json=pdata, headers=headers)
    assert upd.status_code == 200
    assert set(upd.json()["educationTiers"]) == {"12th Pass", "MCA / CS-IT"}

    # Gov endpoint returns all 4 tiers when unfiltered and supports tier/status/region filters
    all_gov = client.get("/api/v1/gov-notifications").json()
    tiers_present = {j["educationTier"] for j in all_gov}
    assert {"10th Pass", "12th Pass", "Graduation (Any Degree)", "MCA / CS-IT"}.issubset(tiers_present)

    for expected_tier in ("10th Pass", "12th Pass", "Graduation (Any Degree)", "MCA / CS-IT"):
        filtered = client.get(f"/api/v1/gov-notifications?education_tier={expected_tier}").json()
        assert len(filtered) >= 1
        assert all(j["educationTier"] == expected_tier for j in filtered)

    raj_gov = client.get("/api/v1/gov-notifications?region=Rajasthan").json()
    assert len(raj_gov) >= 3
    assert all("rajasthan" in (j.get("region") or "").lower() for j in raj_gov)

    upcoming_gov = client.get("/api/v1/gov-notifications?status=Upcoming").json()
    assert len(upcoming_gov) >= 2
    assert all(j["govMeta"]["lifecycleStatus"] == "Upcoming" for j in upcoming_gov)

    # Skill relevance filtering prioritizes computer/data/IT roles over unrelated manual jobs
    from app.engines.normalizer import compute_skill_relevance

    rel_score, _, is_rel = compute_skill_relevance(
        "SSC CHSL (10+2) — Data Entry Operator (DEO) & LDC",
        "Spreadsheet compilation, Excel, and computer operations.",
        "Central Gov 12th Level",
        ["Excel", "Computer Operations"],
        [],
        ["SQL", "Python", "Excel", "Computer Operations"],
    )
    assert is_rel is True
    assert rel_score >= 60

    unrel_score, _, is_unrel = compute_skill_relevance(
        "Field Peon & Driver",
        "Manual dispatch and vehicle driving duty.",
        "General Support",
        [],
        [],
        ["SQL", "Python", "Excel", "Computer Operations"],
    )
    assert is_unrel is False
    assert unrel_score < rel_score


def test_prep_center_syllabus_resources_checklist_and_mcq_generation(client: TestClient, monkeypatch):
    from app.engines import prep as prep_engine

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    # Verify module-by-module syllabus + free resource links across 10th/12th/Grad/MCA & Private
    gov_12 = client.get("/api/v1/gov-notifications?education_tier=12th%20Pass").json()[0]
    prep_12 = client.get(f"/api/v1/prep/{gov_12['id']}").json()
    assert prep_12["educationTier"] == "12th Pass"
    assert len(prep_12["syllabusSections"]) >= 3
    first_mod = prep_12["syllabusSections"][0]
    assert first_mod["moduleId"]
    assert len(first_mod["resourceLinks"]) >= 3
    link_types = {lnk["type"] for lnk in first_mod["resourceLinks"]}
    assert "YouTube" in link_types
    assert "PYQ" in link_types

    # Verify checklist persistence
    key_item = f"{first_mod['moduleId']}::{first_mod['topics'][0]}"
    put_chk = client.put(
        f"/api/v1/prep/{gov_12['id']}/checklist",
        json={"completedItems": [key_item]},
        headers=headers,
    )
    assert put_chk.status_code == 200
    assert key_item in put_chk.json()["completedItems"]

    get_chk = client.get(f"/api/v1/prep/{gov_12['id']}/checklist", headers=headers)
    assert get_chk.status_code == 200
    assert key_item in get_chk.json()["completedItems"]

    # Verify MCQ generation offline fallback (when LLM is unconfigured)
    class _OfflineProvider:
        def is_configured(self):
            return False

    monkeypatch.setattr(prep_engine, "get_llm_provider", lambda: _OfflineProvider())
    mcq_off = client.post(
        "/api/v1/prep/generate-mcqs",
        json={"jobId": gov_12["id"], "count": 4},
        headers=headers,
    )
    assert mcq_off.status_code == 200
    mbody = mcq_off.json()
    assert mbody["provider"] == "offline_fallback"
    assert mbody["provenance"] == "AI-Generated Practice"
    assert len(mbody["questions"]) == 4

    # Submit generated MCQs cleanly
    ans = {q["id"]: q["correctIndex"] for q in mbody["questions"]}
    sub = client.post(
        "/api/v1/quizzes/submit",
        json={"title": "12th DEO Practice", "answers": ans},
        headers=headers,
    )
    assert sub.status_code == 200
    assert sub.json()["accuracyPct"] == 100.0

    # Verify Gemini-mocked MCQ generation path
    class _MockGeminiProvider:
        def is_configured(self):
            return True

        def generate_text(self, *_a, **_kw):
            class _R:
                provider = "gemini"
                structured = {
                    "questions": [
                        {
                            "topic": "SQL Joins",
                            "subject": "SQL & DBMS",
                            "difficulty": "Medium",
                            "question": "Which JOIN preserves all rows from the left table even when no match exists on the right?",
                            "options": ["INNER JOIN", "LEFT JOIN", "CROSS JOIN", "SELF JOIN"],
                            "correctIndex": 1,
                            "explanation": "LEFT JOIN keeps every row from the left table and fills unmatched right columns with NULL.",
                        }
                    ]
                }
            return _R()

    monkeypatch.setattr(prep_engine, "get_llm_provider", lambda: _MockGeminiProvider())
    priv_job = client.get("/api/v1/jobs?sector=Private").json()[0]
    mcq_gem = client.post(
        "/api/v1/prep/generate-mcqs",
        json={"jobId": priv_job["id"], "count": 1},
        headers=headers,
    )
    assert mcq_gem.status_code == 200
    gbody = mcq_gem.json()
    assert gbody["provider"] == "gemini"
    assert len(gbody["questions"]) == 1
    assert "LEFT JOIN" in gbody["questions"][0]["options"]


def test_time_window_filter_pyq_analysis_and_prep_assistant_chat(client: TestClient, monkeypatch):
    from datetime import datetime, timedelta, timezone
    from app.engines import prep as prep_engine
    from app.providers.sources.adzuna import AdzunaIndiaSource

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    # 1. Verify AdzunaIndiaSource forwards max_days_old (1 / 7 / 30) cleanly
    from app.providers.sources import adzuna as adzuna_mod

    captured_params = {}

    class _MockSettings:
        adzuna_app_id = "demo-id"
        adzuna_app_key = "demo-key"

    class _MockResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {"results": []}

    class _MockClient:
        def __init__(self, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, params=None):
            captured_params.update(params or {})
            return _MockResponse()

    import httpx

    monkeypatch.setattr(adzuna_mod, "get_settings", lambda: _MockSettings())
    monkeypatch.setattr(httpx, "Client", _MockClient)
    src = AdzunaIndiaSource()
    src.fetch_jobs(query="Data Analyst", limit=5, max_days_old=7)
    assert captured_params.get("max_days_old") == 7

    # 2. Verify GET /api/v1/jobs?max_days_old= filters old vs fresh posted_date
    fresh_date = datetime.now(timezone.utc).date().isoformat()
    old_date = (datetime.now(timezone.utc).date() - timedelta(days=20)).isoformat()
    fresh_res = client.post(
        "/api/v1/jobs",
        json={
            "title": "Fresh SQL Analyst",
            "company": "TestCorp",
            "sector": "Private",
            "location": "Jaipur",
            "postedDate": fresh_date,
        },
        headers=headers,
    )
    old_res = client.post(
        "/api/v1/jobs",
        json={
            "title": "Old Archive Analyst",
            "company": "OldCorp",
            "sector": "Private",
            "location": "Jaipur",
            "postedDate": old_date,
        },
        headers=headers,
    )
    assert fresh_res.status_code == 201 and old_res.status_code == 201

    jobs_7d = client.get("/api/v1/jobs?sector=Private&max_days_old=7").json()
    titles_7d = {j["title"] for j in jobs_7d}
    assert "Fresh SQL Analyst" in titles_7d
    assert "Old Archive Analyst" not in titles_7d

    jobs_30d = client.get("/api/v1/jobs?sector=Private&max_days_old=30").json()
    titles_30d = {j["title"] for j in jobs_30d}
    assert "Fresh SQL Analyst" in titles_30d
    assert "Old Archive Analyst" in titles_30d

    # 3. Verify PYQ analysis + 7-Day Smart Revision Plan + Prep Assistant Chat (Offline fallback + Gemini mock)
    class _OfflineProvider:
        def is_configured(self):
            return False

    monkeypatch.setattr(prep_engine, "get_llm_provider", lambda: _OfflineProvider())

    mca_job = client.get("/api/v1/gov-notifications?education_tier=MCA%20%2F%20CS-IT").json()[0]
    pyq = client.get(f"/api/v1/prep/{mca_job['id']}/pyq-analysis")
    assert pyq.status_code == 200
    pbody = pyq.json()
    assert [p["year"] for p in pbody["previousYearPapers"]] == [2025, 2024, 2023, 2022]
    assert len(pbody["topicAnalysis"]["highPriorityTopics"]) >= 3
    assert len(pbody["topicAnalysis"]["recurringPatterns"]) >= 2

    plan_res = client.post(f"/api/v1/prep/{mca_job['id']}/smart-revision-plan", headers=headers)
    assert plan_res.status_code == 200
    plan_data = plan_res.json()
    assert plan_data["tasksCreated"] == 7
    assert len(plan_data["days"]) == 7

    chat_off = client.post(
        "/api/v1/prep/assistant-chat",
        json={
            "jobId": mca_job["id"],
            "language": "Hinglish",
            "message": "Explain Normalization simply",
        },
        headers=headers,
    )
    assert chat_off.status_code == 200
    c_off = chat_off.json()
    assert c_off["language"] == "Hinglish"
    assert c_off["provider"] == "offline_tutor"
    assert "BCNF" in c_off["reply"]

    class _MockGeminiTutor:
        def is_configured(self):
            return True

        def generate_text(self, *_a, **_kw):
            class _R:
                provider = "gemini"
                text = "Hey Rahul! Here are 5 tricky SQL questions tailored for your target exam."
                structured = None
            return _R()

    monkeypatch.setattr(prep_engine, "get_llm_provider", lambda: _MockGeminiTutor())
    chat_gem = client.post(
        "/api/v1/prep/assistant-chat",
        json={
            "jobId": mca_job["id"],
            "language": "Simple English",
            "message": "Give 5 tricky SQL questions",
        },
        headers=headers,
    )
    assert chat_gem.status_code == 200
    c_gem = chat_gem.json()
    assert c_gem["provider"] == "gemini"
    assert c_gem["language"] == "Simple English"
    assert "SQL" in c_gem["reply"]
