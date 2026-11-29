import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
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


def test_security_headers_and_auth_enforcement(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "DENY"

    # Protected routes must reject unauthenticated callers
    unauth = client.get("/api/v1/profile")
    assert unauth.status_code == 401


def test_automation_status_and_deduplicated_digest(client: TestClient):
    auto = client.get("/api/v1/automation/status")
    assert auto.status_code == 200
    assert auto.json()["running"] is True
    job_ids = [j["id"] for j in auto.json()["jobs"]]
    assert "periodic_job_discovery" in job_ids
    assert "periodic_deadline_alerts" in job_ids

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    # First digest run generates deduplicated alerts and reports honest SMTP status
    d1 = client.post("/api/v1/notifications/digest/preview?frequency=daily", headers=headers)
    assert d1.status_code == 200
    body1 = d1.json()
    assert body1["unreadCount"] >= 1
    assert body1["emailStatus"] == "smtp_not_configured"

    # Immediate second run must not duplicate identical notification titles
    d2 = client.post("/api/v1/notifications/digest/preview?frequency=daily", headers=headers)
    assert d2.status_code == 200
    assert d2.json()["newAlertsGenerated"] == 0


def test_rate_limiter_enforces_limit(client: TestClient, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "rate_limit_per_minute", 3)
    # Create a fresh TestClient so middleware hit window starts clean
    app = create_app()
    with TestClient(app) as limited_client:
        assert limited_client.get("/health").status_code == 200
        assert limited_client.get("/health").status_code == 200
        assert limited_client.get("/health").status_code == 200
        blocked = limited_client.get("/health")
        assert blocked.status_code == 429
