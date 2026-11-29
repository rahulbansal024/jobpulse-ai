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
