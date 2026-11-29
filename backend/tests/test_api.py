import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.security import hash_password, verify_password
from app.db.base import Base
from app.db.seed import seed_initial_data
from app.db.session import get_db
from app.main import create_app


@pytest.fixture()
def client():
    db_fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(db_fd)
    test_url = f"sqlite:///{db_path}"
    engine = create_engine(test_url, connect_args={"check_same_thread": False})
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


def test_password_hash_and_verify():
    hashed = hash_password("StrongPass!123")
    assert verify_password("StrongPass!123", hashed) is True
    assert verify_password("WrongPass", hashed) is False


def test_health_and_seeded_jobs(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    jobs_res = client.get("/api/v1/jobs")
    assert jobs_res.status_code == 200
    jobs = jobs_res.json()
    assert len(jobs) >= 2
    assert any("IBPS" in j["title"] for j in jobs)


def test_register_login_profile_and_tracker_crud(client: TestClient):
    # Register new user
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "student@example.com",
            "password": "Password@2026",
            "full_name": "Aarav Sharma",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Verify /me
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "student@example.com"

    # Fetch and update profile
    prof = client.get("/api/v1/profile", headers=headers)
    assert prof.status_code == 200
    prof_data = prof.json()
    assert prof_data["fullName"] == "Aarav Sharma"

    prof_data["skills"].append("Docker")
    prof_data["city"] = "Pune"
    upd = client.put("/api/v1/profile", json=prof_data, headers=headers)
    assert upd.status_code == 200
    assert "Docker" in upd.json()["skills"]
    assert upd.json()["city"] == "Pune"

    # Applications CRUD
    app_create = client.post(
        "/api/v1/applications",
        json={
            "jobTitle": "Python Backend Intern",
            "company": "Acme Cloud",
            "status": "To Apply",
            "notes": "Prepare FastAPI repo link",
        },
        headers=headers,
    )
    assert app_create.status_code == 201
    app_id = app_create.json()["id"]

    app_patch = client.patch(
        f"/api/v1/applications/{app_id}",
        json={"status": "Applied"},
        headers=headers,
    )
    assert app_patch.status_code == 200
    assert app_patch.json()["status"] == "Applied"

    # Calendar Events CRUD
    ev_create = client.post(
        "/api/v1/calendar/events",
        json={
            "title": "SQL Mock Test",
            "eventType": "Study Task",
            "date": "2026-12-05",
            "isVerifiedDate": True,
            "note": "Evening session",
        },
        headers=headers,
    )
    assert ev_create.status_code == 201

    # Saved Searches CRUD
    ss = client.post(
        "/api/v1/saved-searches",
        json={"name": "Remote AI Roles", "filters": {"workMode": "Remote"}},
        headers=headers,
    )
    assert ss.status_code == 201

    # Delete user cleanup
    delete_res = client.delete("/api/v1/auth/me", headers=headers)
    assert delete_res.status_code == 204


def test_private_noise_filter_and_fresher_relevant_endpoint(client: TestClient):
    from app.engines.normalizer import is_irrelevant_noise_job

    assert is_irrelevant_noise_job("WordPress Developer", "Build WordPress sites", 0.0, "Private") is True
    assert is_irrelevant_noise_job("Office Assistant & Receptionist", "Handle desk work", 0.0, "Private") is True
    assert is_irrelevant_noise_job("Photoshop Graphic Designer", "Print media", 1.0, "Private") is True
    assert is_irrelevant_noise_job("Senior Data Architect", "Requires 6+ years experience", 6.0, "Private") is True
    assert is_irrelevant_noise_job("Junior Data Analyst (Fresher)", "SQL Python Power BI", 0.0, "Private") is False
    assert is_irrelevant_noise_job("Business Analyst (0-2 yrs)", "SQL and Excel KPIs", 0.0, "Private") is False
    assert is_irrelevant_noise_job("Product Analyst Trainee", "Funnel metrics", 0.0, "Private") is False
    assert is_irrelevant_noise_job("SQL / BI Analyst", "PostgreSQL & Power BI", 1.0, "Private") is False

    # Even if a noisy role were inserted manually, fresher_relevant=true filters it out
    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    client.post(
        "/api/v1/jobs",
        json={
            "title": "Office Assistant & WordPress Helper",
            "company": "Generic Local Org",
            "sector": "Private",
            "fresherEligible": True,
            "expMinYears": 0,
            "expMaxYears": 1,
            "officialApplyUrl": "https://example.org/apply",
        },
        headers=headers,
    )
    filtered = client.get("/api/v1/jobs?sector=Private&fresher_relevant=true").json()
    titles = [j["title"] for j in filtered]
    assert "Office Assistant & WordPress Helper" not in titles
    assert any("Data Analyst" in t for t in titles)
    assert any("Business Analyst" in t for t in titles)
