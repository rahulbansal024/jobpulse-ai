import os
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.base import Base
from app.db.seed import seed_initial_data
from app.db.session import get_db
from app.engines.normalizer import expand_search_keywords, normalize_raw_job, parse_iso_date
from app.engines.trust import evaluate_job_trust
from app.main import create_app
from app.models.job import Job
from app.providers.sources.base import BaseJobSource, SourceFetchResult
from app.services.discovery_service import run_discovery_pipeline


class _StubSourceA(BaseJobSource):
    name = "Stub Source A"
    source_type = "public_api"
    base_url = "https://example.org/jobs"

    def fetch_jobs(self, query: str = "", limit: int = 10) -> SourceFetchResult:
        return SourceFetchResult(
            source_name=self.name,
            status="ok",
            items=[
                {
                    "external_id": "stub-101",
                    "title": "Junior Data Analyst",
                    "company": "Alpha Metrics",
                    "location": "Bengaluru",
                    "description": "Need Python, SQL, and Power BI for MIS reporting.",
                    "source_name": self.name,
                    "source_url": "https://aggregator.example.com/job/101",
                    "official_apply_url": "https://aggregator.example.com/job/101",
                    "posted_date": "29-11-2026",
                }
            ],
            message="Stub fetched 1 item.",
        )


class _StubSourceBOfficial(BaseJobSource):
    name = "Stub Official Gov"
    source_type = "official_rss"
    base_url = "https://example.gov.in"

    def fetch_jobs(self, query: str = "", limit: int = 10) -> SourceFetchResult:
        return SourceFetchResult(
            source_name=self.name,
            status="ok",
            items=[
                {
                    "external_id": "stub-gov-101",
                    "title": "Junior Data Analyst",
                    "company": "Alpha Metrics",
                    "location": "Bengaluru",
                    "description": "Need Python, SQL, Power BI and Pandas for MIS reporting.",
                    "source_name": self.name,
                    "source_url": "https://careers.nic.in/job/101",
                    "official_apply_url": "https://careers.nic.in/job/101",
                    "deadline_date": "2026-12-25",
                }
            ],
            message="Stub official fetched 1 item.",
        )


@pytest.fixture()
def db_and_client():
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
        yield TestingSessionLocal, tc

    engine.dispose()
    if os.path.exists(db_path):
        os.remove(db_path)


def test_normalizer_and_role_expansion():
    assert parse_iso_date("29-11-2026") == "2026-11-29"
    expanded = expand_search_keywords("Data Analyst")
    assert "bi analyst" in expanded
    assert "mis executive" in expanded

    norm = normalize_raw_job(
        {
            "title": "  AI / ML Intern ",
            "company": "Neural Labs",
            "description": "Remote internship using Python, FastAPI, and Scikit-learn.",
            "posted_date": "2026-11-28T10:00:00Z",
        }
    )
    assert norm["employment_type"] == "Internship"
    assert norm["work_mode"] == "Remote"
    assert norm["fresher_eligible"] is True
    assert "Python" in norm["required_skills"]
    assert "FastAPI" in norm["required_skills"]


def test_trust_risk_analyzer():
    risk_high, inds_high = evaluate_job_trust(
        {
            "title": "Part-time Data Analyst",
            "company": "Unverified Recruiter",
            "description": "Pay ₹2,000 registration fee and contact Telegram HR.",
            "official_apply_url": "http://bit.ly/fakejob",
            "sector": "Private",
            "salary_max_lpa": 18.0,
            "fresher_eligible": True,
            "employment_type": "Part-time",
        }
    )
    assert risk_high == "High Risk"
    assert len(inds_high) >= 3

    risk_low, _ = evaluate_job_trust(
        {
            "title": "IT Officer",
            "company": "NIC",
            "description": "Official recruitment.",
            "official_apply_url": "https://www.nic.in/recruitment",
            "sector": "Government",
        }
    )
    assert risk_low == "Low Risk"


def test_discovery_deduplication_merges_official_url(db_and_client):
    SessionLocal, _ = db_and_client
    with SessionLocal() as db:
        first_run = run_discovery_pipeline(
            db=db,
            query="data analyst",
            sources=[_StubSourceA()],
        )
        assert first_run["total_inserted"] == 1
        assert first_run["total_merged"] == 0

        # Second run with same job from an official .nic.in domain should merge, not duplicate
        second_run = run_discovery_pipeline(
            db=db,
            query="data analyst",
            sources=[_StubSourceBOfficial()],
        )
        assert second_run["total_inserted"] == 0
        assert second_run["total_merged"] == 1

        matches = db.query(Job).filter(Job.company == "Alpha Metrics").all()
        assert len(matches) == 1
        assert matches[0].official_apply_url == "https://careers.nic.in/job/101"
        assert matches[0].deadline_date == "2026-12-25"
        assert len(matches[0].extra_metadata.get("merged_sources", [])) == 2


def test_discovery_sources_ssrf_and_trust_endpoints(db_and_client):
    _, client = db_and_client

    sources = client.get("/api/v1/discovery/sources")
    assert sources.status_code == 200
    assert len(sources.json()) >= 4

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    # SSRF defense: localhost URLs must be rejected with HTTP 400
    ssrf = client.post(
        "/api/v1/jobs/ingest-url",
        json={"url": "http://127.0.0.1:8000/health"},
        headers=headers,
    )
    assert ssrf.status_code == 400

    # Trust check on seeded job
    jobs = client.get("/api/v1/jobs").json()
    tc = client.post(f"/api/v1/jobs/{jobs[0]['id']}/trust-check")
    assert tc.status_code == 200
    assert tc.json()["trustRiskLevel"] in ("Low Risk", "Review Needed", "High Risk")
