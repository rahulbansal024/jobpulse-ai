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


def test_automation_status_and_deduplicated_digest(client: TestClient, monkeypatch):
    from datetime import datetime, timedelta, timezone

    auto = client.get("/api/v1/automation/status")
    assert auto.status_code == 200
    adata = auto.json()
    assert adata["running"] is True
    assert adata["quotaProtected"] is True
    assert "Adzuna India" in adata["quotaProtectedSources"]
    job_ids = [j["id"] for j in adata["jobs"]]
    assert "periodic_job_discovery" in job_ids
    assert "periodic_deadline_alerts" in job_ids

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    # Add upcoming 2-day and 6-day deadlines to verify 3-day & 7-day alert windows
    today = datetime.now(timezone.utc).date()
    in_2_days = (today + timedelta(days=2)).isoformat()
    in_6_days = (today + timedelta(days=6)).isoformat()

    c1 = client.post(
        "/api/v1/calendar/events",
        json={"title": "Urgent 2-Day Submission", "eventType": "Deadline", "date": in_2_days, "note": "Verify PDF"},
        headers=headers,
    )
    assert c1.status_code == 201
    c2 = client.post(
        "/api/v1/calendar/events",
        json={"title": "Weekly 6-Day Exam", "eventType": "Exam", "date": in_6_days, "note": "Check admit card"},
        headers=headers,
    )
    assert c2.status_code == 201

    # First digest run generates deduplicated alerts and reports honest SMTP status
    d1 = client.post("/api/v1/notifications/digest/preview?frequency=daily", headers=headers)
    assert d1.status_code == 200
    body1 = d1.json()
    assert body1["unreadCount"] >= 2
    assert body1["emailStatus"] == "smtp_not_configured"
    notif_titles = [n["title"] for n in client.get("/api/v1/notifications", headers=headers).json()]
    assert "3-Day Urgent Deadline: Urgent 2-Day Submission" in notif_titles
    assert "7-Day Upcoming Deadline: Weekly 6-Day Exam" in notif_titles

    # Immediate second run must not duplicate identical notification titles
    d2 = client.post("/api/v1/notifications/digest/preview?frequency=daily", headers=headers)
    assert d2.status_code == 200
    assert d2.json()["newAlertsGenerated"] == 0

    # Test email graceful fallback when SMTP is not configured
    fallback = client.post("/api/v1/notifications/test-email", json={}, headers=headers)
    assert fallback.status_code == 200
    assert fallback.json()["sent"] is False
    assert fallback.json()["smtpConfigured"] is False
    assert fallback.json()["status"] == "smtp_not_configured"

    # Mock Gmail SMTP STARTTLS delivery on port 587 with spaced 16-char App Password
    sent_calls = []

    class _FakeSMTP:
        def __init__(self, host, port, timeout=10):
            sent_calls.append(("init", host, port))

        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

        def ehlo(self):
            sent_calls.append(("ehlo",))

        def starttls(self):
            sent_calls.append(("starttls",))

        def login(self, user, pwd):
            sent_calls.append(("login", user, pwd))

        def send_message(self, msg):
            sent_calls.append(("send", msg["To"], msg["Subject"]))

    import smtplib

    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_port", 587)
    monkeypatch.setattr(settings, "smtp_user", "demo@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "abcd efgh ijkl mnop")
    monkeypatch.setattr(smtplib, "SMTP", _FakeSMTP)

    ok_email = client.post("/api/v1/notifications/test-email", json={}, headers=headers)
    assert ok_email.status_code == 200
    assert ok_email.json()["sent"] is True
    assert ok_email.json()["recipient"] == "demo@gmail.com"
    assert ("init", "smtp.gmail.com", 587) in sent_calls
    assert ("starttls",) in sent_calls
    assert ("login", "demo@gmail.com", "abcdefghijklmnop") in sent_calls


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


def test_production_postgres_url_and_cors_parsing():
    from app.core.config import Settings, normalize_database_url

    assert normalize_database_url("sqlite:///./jobpulse_dev.db") == "sqlite:///./jobpulse_dev.db"

    supa_norm = normalize_database_url("postgres://user:pass@db.example.supabase.co:5432/postgres")
    assert supa_norm.startswith("postgresql+psycopg://user:pass@db.example.supabase.co:5432/postgres")
    assert "sslmode=require" in supa_norm

    local_pg = normalize_database_url("postgresql://postgres:postgres@localhost:5432/jobpulse")
    assert local_pg == "postgresql+psycopg://postgres:postgres@localhost:5432/jobpulse"

    parsed = Settings._parse_cors_origins("https://jobpulse.vercel.app/, http://localhost:5173 ")
    assert parsed == ["https://jobpulse.vercel.app", "http://localhost:5173"]
