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


def test_mentor_and_grounded_copilot(client: TestClient):
    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    mentor = client.post(
        "/api/v1/mentor/chat",
        json={"mode": "Learn", "language": "Hinglish", "message": "Normalization BCNF"},
        headers=headers,
    )
    assert mentor.status_code == 200
    mdata = mentor.json()
    assert mdata["provenance"] == "AI-Generated Practice"
    assert "BCNF" in mdata["reply"]
    assert mdata.get("sessionId")
    assert mdata["contextUsed"]["skillsCount"] >= 1
    assert len(mdata["contextUsed"]["weakTopics"]) >= 1

    # Continue same session in Hindi and verify persistence + all remaining modes
    follow = client.post(
        "/api/v1/mentor/chat",
        json={
            "mode": "Weakness",
            "language": "Hindi",
            "message": "Mera weakest topic revise karwao",
            "sessionId": mdata["sessionId"],
        },
        headers=headers,
    )
    assert follow.status_code == 200
    assert follow.json()["sessionId"] == mdata["sessionId"]

    for extra_mode in ("Quiz", "Exam", "Revision", "Interview", "Coding"):
        r = client.post(
            "/api/v1/mentor/chat",
            json={"mode": extra_mode, "language": "English", "message": f"Practice {extra_mode}"},
            headers=headers,
        )
        assert r.status_code == 200
        assert r.json()["mode"] == extra_mode

    sessions = client.get("/api/v1/mentor/sessions", headers=headers)
    assert sessions.status_code == 200
    assert len(sessions.json()["sessions"]) >= 1

    detail = client.get(f"/api/v1/mentor/sessions/{mdata['sessionId']}", headers=headers)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 4

    copilot = client.post(
        "/api/v1/copilot/chat",
        json={"query": "Find Data Analyst jobs"},
        headers=headers,
    )
    assert copilot.status_code == 200
    assert "Data Analyst" in " ".join(copilot.json()["bullets"])

    # Unknown role must not fabricate fake jobs
    empty_copilot = client.post(
        "/api/v1/copilot/chat",
        json={"query": "Astronaut underwater welding"},
        headers=headers,
    )
    assert empty_copilot.status_code == 200
    assert "do not invent" in empty_copilot.json()["text"].lower()


def test_resume_analyze_docx_export_and_interview(client: TestClient):
    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    jobs = client.get("/api/v1/jobs").json()

    # Upload txt resume
    up = client.post(
        "/api/v1/resumes/upload",
        files={"file": ("resume.txt", b"Rahul Bansal\nEducation: MCA AI & DS\nSkills: Python, SQL, Pandas", "text/plain")},
        headers=headers,
    )
    assert up.status_code == 200
    resume_id = up.json()["id"]

    ana = client.post(
        "/api/v1/resumes/analyze",
        json={"resumeId": resume_id, "jobId": jobs[0]["id"]},
        headers=headers,
    )
    assert ana.status_code == 200
    assert ana.json()["atsScore"] >= 40
    assert "Rahul Bansal" in ana.json()["tailoredDraftMd"]

    # Export DOCX binary (ZIP/PK header)
    exp = client.get(f"/api/v1/resumes/{resume_id}/export?format=docx", headers=headers)
    assert exp.status_code == 200
    assert exp.content[:2] == b"PK"

    # Interview pack + feedback + cover letter
    iv = client.post(
        "/api/v1/interviews/generate",
        json={"jobId": jobs[0]["id"]},
        headers=headers,
    )
    assert iv.status_code == 200
    assert len(iv.json()["questions"]) >= 3

    fb = client.post(
        "/api/v1/interviews/feedback",
        json={
            "question": iv.json()["questions"][0]["question"],
            "answer": "I used Python and SQL window functions to clean order rows and verified counts before building KPI charts.",
        },
        headers=headers,
    )
    assert fb.status_code == 200
    assert fb.json()["clarityScore"] >= 60

    cl = client.post(
        "/api/v1/applications/cover-letter",
        json={"jobId": jobs[0]["id"]},
        headers=headers,
    )
    assert cl.status_code == 200
    assert "never auto-submits" in cl.json()["reviewReminder"].lower()


def test_phase8_real_docx_pdf_upload_ats_tailoring_and_multi_turn_mock(client: TestClient):
    import io
    from docx import Document

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    jobs = client.get("/api/v1/jobs").json()

    # 1. Invalid extension rejected cleanly
    bad = client.post(
        "/api/v1/resumes/upload",
        files={"file": ("malware.exe", b"MZ1234", "application/octet-stream")},
        headers=headers,
    )
    assert bad.status_code == 400

    # 2. Real DOCX upload containing paragraph + table row
    doc = Document()
    doc.add_paragraph("Rahul Bansal - MCA Candidate")
    doc.add_paragraph("- built sql and python pipeline for analytics")
    tbl = doc.add_table(rows=1, cols=2)
    tbl.cell(0, 0).text = "Skills"
    tbl.cell(0, 1).text = "Python, SQL, Pandas"
    buf = io.BytesIO()
    doc.save(buf)

    up_docx = client.post(
        "/api/v1/resumes/upload",
        files={
            "file": (
                "rahul_resume.docx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
        headers=headers,
    )
    assert up_docx.status_code == 200
    up_body = up_docx.json()
    assert up_body["format"] == "DOCX"
    assert "Python, SQL, Pandas" in up_body["parsedText"]

    # 3. Analyze uploaded DOCX against job -> zero-fabrication check + bulletRewrites
    ana = client.post(
        "/api/v1/resumes/analyze",
        json={"resumeId": up_body["id"], "jobId": jobs[0]["id"]},
        headers=headers,
    )
    assert ana.status_code == 200
    ana_body = ana.json()
    assert "bulletRewrites" in ana_body
    assert "strict zero-fabrication" in ana_body["integrityNote"].lower()

    # 4. Export single-page ATS DOCX and inspect margins
    exp = client.get(f"/api/v1/resumes/{up_body['id']}/export?format=docx", headers=headers)
    assert exp.status_code == 200
    exported_doc = Document(io.BytesIO(exp.content))
    assert round(exported_doc.sections[0].top_margin.inches, 2) == 0.45

    # 5. Interactive multi-turn mock interview -> turn 1 -> finishEarly scorecard
    start = client.post(
        "/api/v1/interviews/mock/start",
        json={"jobId": jobs[0]["id"], "roundType": "Technical"},
        headers=headers,
    )
    assert start.status_code == 200
    s_body = start.json()
    assert s_body["turnNumber"] == 1
    assert s_body["totalTurns"] == 4
    assert s_body["isCompleted"] is False
    assert "rahul" in s_body["interviewerMessage"].lower()

    turn2 = client.post(
        "/api/v1/interviews/mock/turn",
        json={
            "sessionId": s_body["sessionId"],
            "answer": "I used Python and SQL joins to aggregate sales metrics and verified row counts against source CSVs.",
            "finishEarly": False,
        },
        headers=headers,
    )
    assert turn2.status_code == 200
    assert turn2.json()["turnNumber"] == 2
    assert turn2.json()["isCompleted"] is False

    finish = client.post(
        "/api/v1/interviews/mock/turn",
        json={
            "sessionId": s_body["sessionId"],
            "answer": "I checked null values and added pytest assertions before deploying.",
            "finishEarly": True,
        },
        headers=headers,
    )
    assert finish.status_code == 200
    f_body = finish.json()
    assert f_body["isCompleted"] is True
    assert f_body["finalFeedback"]["overallScore"] >= 40
    assert "technicalAccuracyScore" in f_body["finalFeedback"]
    assert "communicationClarityScore" in f_body["finalFeedback"]


def test_github_extractor_rate_limit_and_ats90_audit(client: TestClient, monkeypatch):
    import base64
    import httpx
    from app.services import github_extractor

    readme_md = (
        "# Restaurant Orders Analytics\n"
        "## Problem Statement\n"
        "Analyzed customer ordering patterns to identify peak kitchen bottlenecks.\n"
    )
    csv_body = "order_id,item,category,price\n" + "\n".join(
        f"{i},Pasta,Mains,250" for i in range(1, 251)
    )
    sql_body = "CREATE TABLE orders (id INT); CREATE VIEW v_top AS SELECT * FROM orders; SELECT COUNT(*) FROM orders;"

    class _FakeResp:
        def __init__(self, status_code: int, json_data=None, text: str = "", headers=None):
            self.status_code = status_code
            self._json = json_data
            self.text = text
            self.content = text.encode("utf-8")
            self.headers = headers or {}

        def json(self):
            return self._json

    class _FakeClient:
        def __init__(self, rate_limit_mode: bool = False, **_kw):
            self.rate_limit_mode = rate_limit_mode

        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

        def close(self):
            pass

        def get(self, url: str, **_kw):
            if self.rate_limit_mode and "api.github.com" in url:
                return _FakeResp(
                    403,
                    {"message": "API rate limit exceeded"},
                    headers={"x-ratelimit-remaining": "0", "x-ratelimit-reset": "1893456000"},
                )
            if url.endswith("/repos/rahul/orders-bi"):
                return _FakeResp(
                    200,
                    {"description": "Orders SQL analytics", "language": "Python", "default_branch": "main"},
                    headers={"x-ratelimit-remaining": "58"},
                )
            if url.endswith("/repos/rahul/orders-bi/readme"):
                return _FakeResp(
                    200,
                    {"encoding": "base64", "content": base64.b64encode(readme_md.encode()).decode()},
                )
            if "/git/trees/" in url:
                return _FakeResp(
                    200,
                    {
                        "tree": [
                            {"type": "blob", "path": "data/cleaned_orders.csv", "size": 5000},
                            {"type": "blob", "path": "sql/analysis.sql", "size": 1000},
                        ]
                    },
                )
            if url.endswith("/main/README.md"):
                return _FakeResp(200, text=readme_md)
            if url.endswith("/main/data/cleaned_orders.csv"):
                return _FakeResp(200, text=csv_body)
            if url.endswith("/main/sql/analysis.sql"):
                return _FakeResp(200, text=sql_body)
            if url == "https://github.com/rahul/orders-bi":
                return _FakeResp(
                    200,
                    text='<a href="/rahul/orders-bi/blob/main/data/cleaned_orders.csv">csv</a>',
                )
            return _FakeResp(404)

    monkeypatch.setattr(github_extractor.httpx, "Client", lambda **_kw: _FakeClient(rate_limit_mode=False))

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    jobs = client.get("/api/v1/jobs").json()

    ext = client.post(
        "/api/v1/resume/github-extract",
        json={"urls": ["https://github.com/rahul/orders-bi"]},
        headers=headers,
    )
    assert ext.status_code == 200
    edata = ext.json()
    assert len(edata["results"]) == 1
    repo_res = edata["results"][0]
    assert repo_res["rateLimited"] is False
    assert "250 records" in " ".join(repo_res["verifiedFacts"])
    assert "4 columns" in " ".join(repo_res["verifiedFacts"])
    assert ".csv" not in repo_res["suggestedBullet"].lower()

    # Pass extracted verified bullet into Resume Analyze & check ATS 90+ Audit checklist
    ana = client.post(
        "/api/v1/resumes/analyze",
        json={
            "resumeText": (
                "Rahul Bansal\nrahul@example.com | +91 9876543210 | linkedin.com/in/rahul | github.com/rahul\n"
                "## Summary\nMCA AI & DS fresher targeting Data Analyst roles with Python, SQL, and Pandas.\n"
                "## Skills\nPython, SQL, Pandas, FastAPI\n"
                "## Experience\n- Analyzed 1,200 support records and improved triage speed by 15%.\n"
                "## Education\n- MCA AI & DS (8.6 CGPA)\n"
            ),
            "jobId": jobs[0]["id"],
            "verifiedGithubBullets": [repo_res["suggestedBullet"]],
        },
        headers=headers,
    )
    assert ana.status_code == 200
    abody = ana.json()
    assert "ats90Audit" in abody
    assert len(abody["ats90Audit"]["criteria"]) == 7
    assert "Verified GitHub Projects" in abody["tailoredDraftMd"] or "orders bi" in abody["tailoredDraftMd"].lower()

    # Mocked 403/429 GitHub API rate-limit must fail gracefully with reset info + raw fallback
    monkeypatch.setattr(github_extractor.httpx, "Client", lambda **_kw: _FakeClient(rate_limit_mode=True))
    rl = client.post(
        "/api/v1/resume/github-extract",
        json={"urls": ["https://github.com/rahul/orders-bi"]},
        headers=headers,
    )
    assert rl.status_code == 200
    rl_res = rl.json()
    assert rl_res["rateLimitStatus"]["rateLimited"] is True
    assert rl_res["rateLimitStatus"]["remaining"] == 0
    assert rl_res["rateLimitStatus"]["resetAt"] is not None
    assert "250 records" in " ".join(rl_res["results"][0]["verifiedFacts"])


def test_github_profile_match_ranks_top_k_without_deep_scanning_irrelevant(client: TestClient, monkeypatch):
    import base64
    from app.services import github_extractor

    called_urls = []
    profile_repos = [
        {
            "name": "forked-sql-practice",
            "html_url": "https://github.com/rahulbansal024/forked-sql-practice",
            "description": "Python SQL analytics fork",
            "language": "SQL",
            "topics": ["sql", "analytics"],
            "fork": True,
            "archived": False,
            "default_branch": "main",
            "stargazers_count": 5,
            "forks_count": 0,
            "updated_at": "2026-11-29T10:00:00Z",
        },
        {
            "name": "archived-old-notes",
            "html_url": "https://github.com/rahulbansal024/archived-old-notes",
            "description": "Archived Python SQL notes",
            "language": "Python",
            "topics": ["python", "sql"],
            "fork": False,
            "archived": True,
            "default_branch": "main",
            "stargazers_count": 1,
            "forks_count": 0,
            "updated_at": "2026-11-28T10:00:00Z",
        },
        {
            "name": "css-toy-animations",
            "html_url": "https://github.com/rahulbansal024/css-toy-animations",
            "description": "Pure CSS hover animations",
            "language": "CSS",
            "topics": ["css", "animation"],
            "fork": False,
            "archived": False,
            "default_branch": "main",
            "stargazers_count": 0,
            "forks_count": 0,
            "updated_at": "2026-11-27T10:00:00Z",
        },
        {
            "name": "retro-snake-game",
            "html_url": "https://github.com/rahulbansal024/retro-snake-game",
            "description": "2D arcade game loop",
            "language": "C++",
            "topics": ["game"],
            "fork": False,
            "archived": False,
            "default_branch": "main",
            "stargazers_count": 0,
            "forks_count": 0,
            "updated_at": "2026-11-26T10:00:00Z",
        },
        {
            "name": "restaurant-orders-sql",
            "html_url": "https://github.com/rahulbansal024/restaurant-orders-sql",
            "description": "Data Analyst KPI dashboard with Python Pandas and SQL queries",
            "language": "Python",
            "topics": ["sql", "pandas", "power-bi", "data-analyst"],
            "fork": False,
            "archived": False,
            "default_branch": "main",
            "stargazers_count": 4,
            "forks_count": 1,
            "updated_at": "2026-11-29T09:00:00Z",
        },
        {
            "name": "customer-retention-bi",
            "html_url": "https://github.com/rahulbansal024/customer-retention-bi",
            "description": "Excel and SQL cohort retention reporting pipeline",
            "language": "Python",
            "topics": ["python", "sql", "excel", "reporting"],
            "fork": False,
            "archived": False,
            "default_branch": "main",
            "stargazers_count": 3,
            "forks_count": 0,
            "updated_at": "2026-11-25T09:00:00Z",
        },
    ]

    csv_orders = "id,item,qty,total\n" + "\n".join(f"{i},Dosa,2,180" for i in range(1, 301))
    readme_orders = "## Purpose\nBuilt SQL & Pandas order pipeline to uncover revenue trends."

    class _Resp:
        def __init__(self, status_code: int, json_data=None, text: str = "", headers=None):
            self.status_code = status_code
            self._json = json_data
            self.text = text
            self.content = text.encode("utf-8")
            self.headers = headers or {}

        def json(self):
            return self._json

    class _MockClient:
        def __init__(self, **_kw):
            pass

        def close(self):
            pass

        def get(self, url: str, **_kw):
            called_urls.append(url)
            if url.endswith("/users/rahulbansal024/repos"):
                return _Resp(200, profile_repos, headers={"x-ratelimit-remaining": "55"})
            if url.endswith("/restaurant-orders-sql/readme"):
                return _Resp(200, {"encoding": "base64", "content": base64.b64encode(readme_orders.encode()).decode()})
            if url.endswith("/customer-retention-bi/readme"):
                return _Resp(200, {"encoding": "base64", "content": base64.b64encode(b"## Overview\nCohort churn analysis using SQL and Excel.").decode()})
            if "/git/trees/" in url:
                if "restaurant-orders-sql" in url:
                    return _Resp(200, {"tree": [{"type": "blob", "path": "data/orders_clean.csv", "size": 4000}]})
                if "customer-retention-bi" in url:
                    return _Resp(200, {"tree": [{"type": "blob", "path": "sql/cohorts.sql", "size": 1200}]})
            if url.endswith("/orders_clean.csv"):
                return _Resp(200, text=csv_orders)
            if url.endswith("/cohorts.sql"):
                return _Resp(200, text="CREATE TABLE cohorts (id INT); SELECT * FROM cohorts;")
            return _Resp(404)

    monkeypatch.setattr(github_extractor.httpx, "Client", lambda **_kw: _MockClient())
    github_extractor.clear_github_profile_cache()

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    jobs = client.get("/api/v1/jobs").json()
    analyst_job = next(j for j in jobs if "Data Analyst" in j["title"])

    # Verify persistent githubUrl endpoint & profile serialization
    gp = client.patch(
        "/api/v1/profile/github",
        json={"githubUrl": "https://github.com/rahulbansal024"},
        headers=headers,
    )
    assert gp.status_code == 200
    assert gp.json()["githubUrl"] == "https://github.com/rahulbansal024"
    prof = client.get("/api/v1/profile", headers=headers)
    assert prof.status_code == 200
    assert prof.json()["githubUrl"] == "https://github.com/rahulbansal024"

    resp = client.post(
        "/api/v1/resume/github-match-profile",
        json={
            "github_username": "https://github.com/rahulbansal024",
            "job_id": analyst_job["id"],
            "top_k": 2,
        },
        headers=headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["username"] == "rahulbansal024"
    assert data["totalPublicScanned"] == 6
    assert data["nonForkCandidates"] == 4
    assert data["matchedCount"] == 2
    assert data["rateLimitStatus"]["cacheHit"] is False

    matched_names = [r["repo"] for r in data["results"]]
    assert matched_names == ["restaurant-orders-sql", "customer-retention-bi"]
    assert all(r["relevanceReason"] for r in data["results"])
    assert "300 records" in " ".join(data["results"][0]["verifiedFacts"])

    # Second profile match call within 30 min must hit cache (0 additional /users/ calls)
    resp2 = client.post(
        "/api/v1/resume/github-match-profile",
        json={"github_username": "rahulbansal024", "job_id": analyst_job["id"], "top_k": 2},
        headers=headers,
    )
    assert resp2.status_code == 200
    assert resp2.json()["rateLimitStatus"]["cacheHit"] is True

    # Verify profile endpoint was hit ONCE and irrelevant/fork/archived repos were NEVER deep-scanned
    assert called_urls.count("https://api.github.com/users/rahulbansal024/repos") == 1
    for forbidden in ("forked-sql-practice", "archived-old-notes", "css-toy-animations", "retro-snake-game"):
        assert not any(forbidden in u for u in called_urls)
    github_extractor.clear_github_profile_cache()

    # Verify ported ResumeForge AI deterministic rules & numeric anti-fabrication guard
    from app.services.ats_audit import (
        categorize_skills_for_ats,
        clean_resume_bullet_rule_based,
        contains_unverified_numbers,
    )

    cleaned_b, reasons = clean_resume_bullet_rule_based("Responsible for building various SQL dashboards in order to track KPIs")
    assert cleaned_b.startswith("Built ")
    assert "various" not in cleaned_b.lower()
    assert len(reasons) >= 1
    assert contains_unverified_numbers("Built SQL dashboard on 1,173 records", "Built SQL dashboard on 51,290 records") is True
    assert contains_unverified_numbers("Built SQL dashboard on 1,173 records", "Automated SQL analytics across 1,173 records") is False
    cats = categorize_skills_for_ats(["Python", "SQL", "Power BI", "Communication"], ["SQL", "Python"])
    assert any("Databases & SQL" in c for c in cats)
    assert not any("Communication" in c for c in cats)


def test_voice_interview_and_english_coach_endpoints(client: TestClient, monkeypatch):
    from app.engines import interview as interview_engine

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    priv_job = client.get("/api/v1/jobs?sector=Private").json()[0]

    # 1. Opening voice prompt personalized to Rahul
    q_res = client.post(
        "/api/v1/interviews/voice-coach/question",
        json={"mode": "HR & Introduction", "jobId": priv_job["id"], "questionIndex": 0},
        headers=headers,
    )
    assert q_res.status_code == 200
    q_data = q_res.json()
    assert q_data["mode"] == "HR & Introduction"
    assert "Rahul" in q_data["openingVoicePrompt"]
    assert q_data["question"]

    # 2. Offline evaluation detects filler words + grammar upgrades + scores out of 10
    class _OfflineProvider:
        def is_configured(self):
            return False

    monkeypatch.setattr(interview_engine, "get_llm_provider", lambda: _OfflineProvider())
    eval_off = client.post(
        "/api/v1/interviews/voice-coach/evaluate",
        json={
            "mode": "HR & Introduction",
            "question": q_data["question"],
            "transcript": "um myself rahul and actually I discuss about SQL and Python project where basically I passed out recently.",
            "jobId": priv_job["id"],
        },
        headers=headers,
    )
    assert eval_off.status_code == 200
    e_off = eval_off.json()
    assert e_off["provider"] == "offline_fallback"
    assert 1 <= e_off["overallScoreOutOf10"] <= 10
    assert 1 <= e_off["englishFluencyScoreOutOf10"] <= 10
    assert e_off["fillerAnalysis"]["totalFillers"] >= 3
    assert "um" in e_off["fillerAnalysis"]["counts"]
    assert any("I am" in c["improved"] for c in e_off["grammarCorrections"])
    assert e_off["modelAnswer"]

    # 3. Gemini-mocked evaluation path
    class _MockGeminiCoach:
        def is_configured(self):
            return True

        def generate_text(self, *_a, **_kw):
            class _R:
                provider = "gemini"
                structured = {
                    "overallScoreOutOf10": 8.6,
                    "contentScoreOutOf10": 9.0,
                    "englishFluencyScoreOutOf10": 8.2,
                    "grammarCorrections": [
                        {
                            "original": "actually I discuss about SQL",
                            "improved": "I analyzed datasets using SQL",
                            "reason": "Remove filler 'actually' and drop redundant 'about' after 'discuss'.",
                        }
                    ],
                    "modelAnswer": "I am Rahul Bansal, an MCA candidate with hands-on SQL, Python, and Power BI experience.",
                    "coachSummary": "Strong technical clarity; trim filler words for executive delivery.",
                }
            return _R()

    monkeypatch.setattr(interview_engine, "get_llm_provider", lambda: _MockGeminiCoach())
    eval_gem = client.post(
        "/api/v1/interviews/voice-coach/evaluate",
        json={
            "mode": "Technical (SQL / Python / Analytics / CS)",
            "question": "Explain how you used SQL in your project.",
            "transcript": "Actually I discuss about SQL joins and DENSE_RANK in my restaurant analytics project.",
            "jobId": priv_job["id"],
        },
        headers=headers,
    )
    assert eval_gem.status_code == 200
    e_gem = eval_gem.json()
    assert e_gem["provider"] == "gemini"
    assert e_gem["overallScoreOutOf10"] == 8.6
    assert "I analyzed datasets using SQL" == e_gem["grammarCorrections"][0]["improved"]
