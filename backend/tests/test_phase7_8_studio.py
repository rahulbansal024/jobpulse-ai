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
