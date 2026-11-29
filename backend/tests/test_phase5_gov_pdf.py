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


def _build_minimal_pdf(text_lines: list[str]) -> bytes:
    """Construct a valid single-page PDF with embedded text stream for testing pypdf extraction."""
    stream_cmds = ["BT", "/F1 12 Tf", "50 750 Td"]
    for idx, line in enumerate(text_lines):
        escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        if idx > 0:
            stream_cmds.append("0 -18 Td")
        stream_cmds.append(f"({escaped}) Tj")
    stream_cmds.append("ET")
    stream_bytes = "\n".join(stream_cmds).encode("latin-1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
        f"4 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
        + stream_bytes
        + b"\nendstream\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    pdf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(pdf)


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


def test_gov_pdf_upload_extraction_and_qa(client: TestClient):
    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    pdf_bytes = _build_minimal_pdf(
        [
            "Organization: National Informatics Centre (NIC)",
            "Recruitment for: Scientist-B Technical Cadre 2026",
            "Post Name: Scientist-B (IT)",
            "Total Vacancies: 71 posts",
            "Essential Qualification: MCA or B.Tech in Computer Science with 60% marks",
            "Age Limit: 21 to 30 years",
            "Last Date: 28-12-2026",
            "Application Fee: Rs 800 for General/OBC",
        ]
    )

    upload = client.post(
        "/api/v1/gov-notifications/analyze-pdf",
        files={"file": ("nic_scientist_b.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert upload.status_code == 200
    data = upload.json()
    assert data["pageCount"] == 1
    assert "National Informatics Centre" in data["extractedOfficial"]["organization"]
    assert data["pageCitations"]["organization"] == "Page 1"
    assert "71" in data["extractedOfficial"]["vacancy_count"]
    assert "syllabus" in data["unverifiedFields"]

    # Ask grounded question
    ask = client.post(
        f"/api/v1/gov-notifications/documents/{data['id']}/ask",
        json={"question": "What is the age limit and vacancy count?"},
        headers=headers,
    )
    assert ask.status_code == 200
    assert "Page 1" in ask.json()["answer"]

    # Invalid file signature rejected
    bad = client.post(
        "/api/v1/gov-notifications/analyze-pdf",
        files={"file": ("fake.pdf", b"not-a-pdf", "application/pdf")},
        headers=headers,
    )
    assert bad.status_code == 400


def test_gov_html_parser_and_no_fabrication():
    from app.providers.sources.gov_rss import _parse_public_html_notices

    sample_html = """
    <html><body>
      <a href="/login">Candidate Login Portal</a>
      <a href="/index.php/specialist-officers/">CRP Specialist Officers IT Officer Recruitment</a>
      <a href="/careers/scientist-sc.html">Advt No. ISRO:ICRB:2026 Recruitment of Scientist/Engineer SC</a>
    </body></html>
    """
    items = _parse_public_html_notices(
        sample_html,
        label="IBPS Official Portal",
        org="IBPS",
        category="Banking Recruitment",
        base_url="https://www.ibps.in/",
        query="data analyst",
        limit=5,
    )
    assert len(items) == 2
    assert all("Login" not in item["title"] for item in items)
    assert items[0]["official_apply_url"].startswith("https://www.ibps.in/")
    assert items[0]["provenance"] == "Official Portal Ref"


def test_scanned_pdf_ocr_fallback_and_unverified_handling(client: TestClient, monkeypatch):
    from app.engines import pdf_ocr

    # Empty-text PDF simulates a scanned image-only PDF
    scanned_pdf = _build_minimal_pdf([""])

    class _NoOcrProvider:
        def is_configured(self):
            return False

    monkeypatch.setattr(pdf_ocr, "_try_local_tesseract_ocr", lambda _d: None)
    monkeypatch.setattr(pdf_ocr, "get_llm_provider", lambda: _NoOcrProvider())

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    res = client.post(
        "/api/v1/gov-notifications/analyze-pdf",
        files={"file": ("scanned_notice.pdf", scanned_pdf, "application/pdf")},
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["ocrStatus"] == "scanned_pdf_ocr_unavailable"
    assert "deadline" in body["unverifiedFields"]
    assert "Unverified" in body["extractedOfficial"]["deadline"]

    # Now test OCR fallback path when Gemini/OCR returns transcribed text
    class _MockOcrProvider:
        def is_configured(self):
            return True

        def extract_pdf_text(self, _data):
            return "--- PAGE 1 ---\nOrganization: ISRO\nPost Name: Scientist Engineer SC\nLast Date: 15-01-2027"

        def generate_text(self, *_a, **_kw):
            class _R:
                text = "ISRO recruitment for Scientist Engineer SC; closing date 15-01-2027."
            return _R()

    monkeypatch.setattr(pdf_ocr, "get_llm_provider", lambda: _MockOcrProvider())
    res2 = client.post(
        "/api/v1/gov-notifications/analyze-pdf",
        files={"file": ("scanned_isro.pdf", scanned_pdf, "application/pdf")},
        headers=headers,
    )
    assert res2.status_code == 200
    body2 = res2.json()
    assert body2["ocrUsed"] is True
    assert body2["ocrStatus"] == "gemini_multimodal_ocr"
    assert "ISRO" in body2["extractedOfficial"]["organization"]
    assert body2["extractedOfficial"]["deadline"] == "15-01-2027"


def test_scheduled_discovery_protects_adzuna_quota(client: TestClient):
    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}

    # Test pipeline directly with stub + AdzunaIndiaSource under include_quota_sources=False
    from app.providers.sources.adzuna import AdzunaIndiaSource
    from app.services.discovery_service import run_discovery_pipeline

    # Trigger via API with include_quota_sources=false (mirrors scheduled job behavior)
    # Use a test-safe source list via service call to avoid external network calls in pytest
    from app.db.session import SessionLocal

    with SessionLocal() as db:
        report = run_discovery_pipeline(
            db,
            query="data analyst",
            limit_per_source=2,
            sources=[AdzunaIndiaSource()],
            include_quota_sources=False,
        )
    assert report["sources"][0]["status"] == "skipped_quota_protection"
    assert report["sources"][0]["fetched"] == 0


def test_gov_title_cleanup_and_lifecycle_auto_tagging(client: TestClient):
    from app.engines.normalizer import clean_job_title, infer_gov_lifecycle_status

    assert clean_job_title("ISRO Scientist SC Recruitment - Read More") == "ISRO Scientist SC Recruitment"
    assert clean_job_title("NIC Programmer Vacancy View Details...") == "NIC Programmer Vacancy"

    assert infer_gov_lifecycle_status("IBPS SO IT Officer Result 2026 Declared") == "Result Announced"
    assert infer_gov_lifecycle_status("RSSB Computer Instructor Admit Card Download") == "Admit Card"
    assert infer_gov_lifecycle_status("ISRO Technical Assistant Interview Schedule") == "Interview Scheduled"

    auth = client.post("/api/v1/auth/demo-login")
    headers = {"Authorization": f"Bearer {auth.json()['access_token']}"}
    created = client.post(
        "/api/v1/jobs",
        json={
            "title": "ISRO Scientist SC Interview Schedule Read More",
            "company": "ISRO",
            "organization": "ISRO",
            "sector": "Government",
            "category": "Scientific & Technical",
            "workMode": "Onsite",
            "city": "Bengaluru",
            "state": "Karnataka",
            "salaryLabel": "Pay Level 10",
            "fresherEligible": True,
            "degreeRequirements": ["MCA"],
            "requiredSkills": ["C++", "Python"],
            "description": "Official ISRO interview schedule notice.",
            "source": "ISRO Careers",
            "sourceUrl": "https://www.isro.gov.in/Careers.html",
            "officialApplyUrl": "https://www.isro.gov.in/Careers.html",
        },
        headers=headers,
    )
    assert created.status_code == 201
    body = created.json()
    assert body["title"] == "ISRO Scientist SC Interview Schedule"
    assert body["govMeta"]["lifecycleStatus"] == "Interview Scheduled"
    assert body["govMeta"]["portalName"]
    assert len(body["govMeta"]["howToApplySteps"]) >= 3
    assert len(body["govMeta"]["documentsChecklist"]) >= 4


def test_gov_portal_how_to_apply_guides_seeded_and_serialized(client: TestClient):
    gov_jobs = client.get("/api/v1/jobs?sector=Government").json()
    titles = " | ".join(j["title"] for j in gov_jobs)
    assert "SSC" in titles
    assert "NIC" in titles
    assert "ISRO" in titles
    assert "DRDO" in titles
    assert "RRB" in titles
    assert "RPSC" in titles
    assert "RSSB" in titles

    ssc_job = next(j for j in gov_jobs if "SSC" in j["title"])
    assert "ssc.gov.in" in ssc_job["govMeta"]["portalName"].lower()
    assert any("OTR" in step for step in ssc_job["govMeta"]["howToApplySteps"])
    assert len(ssc_job["govMeta"]["documentsChecklist"]) >= 4

    rpsc_job = next(j for j in gov_jobs if "RPSC" in j["title"])
    assert "sso.rajasthan.gov.in" in rpsc_job["govMeta"]["portalName"].lower()
    assert any("SSO ID" in step for step in rpsc_job["govMeta"]["howToApplySteps"])
