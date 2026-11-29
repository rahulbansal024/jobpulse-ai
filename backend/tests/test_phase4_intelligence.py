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


def test_llm_status_and_fallback_semantic_jd(client: TestClient):
    status = client.get("/api/v1/llm/status")
    assert status.status_code == 200
    body = status.json()
    assert body["provider"] in ("gemini", "openai", "ollama")

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    jobs = client.get("/api/v1/jobs").json()

    sem = client.post(f"/api/v1/jobs/{jobs[0]['id']}/semantic-analyze", headers=headers)
    assert sem.status_code == 200
    assert "summary" in sem.json()
    assert "mandatory_skills" in sem.json()


def test_matching_and_gov_eligibility_gates(client: TestClient):
    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    jobs = client.get("/api/v1/jobs").json()

    private_job = next(j for j in jobs if j["sector"] == "Private")
    gov_job = next(j for j in jobs if j["sector"] != "Private")

    # Deterministic match endpoint persists and returns dimension breakdown
    match_res = client.post(f"/api/v1/jobs/{private_job['id']}/match", headers=headers)
    assert match_res.status_code == 200
    mdata = match_res.json()
    assert 0 <= mdata["overallScore"] <= 100
    assert "Python" in mdata["matchedSkills"]
    assert "not a selection probability" in mdata["disclaimer"].lower()

    # Gate-based eligibility on IBPS gov job with pursuing MCA must be Eligibility Unclear
    elig_res = client.post(f"/api/v1/jobs/{gov_job['id']}/eligibility", headers=headers)
    assert elig_res.status_code == 200
    edata = elig_res.json()
    assert edata["status"] == "Eligibility Unclear"
    assert "verify directly from the official notification" in edata["explanation"].lower()
    assert len(edata["gates"]) >= 3
