import re
from typing import Any, Dict, List, Tuple
from urllib.parse import urlparse

SHORTENER_DOMAINS = {"bit.ly", "tinyurl.com", "t.co", "rb.gy", "cutt.ly", "shorturl.at"}
TRUSTED_OFFICIAL_SUFFIXES = (".gov.in", ".nic.in", ".ac.in", "ibps.in", "sbi.co.in", "rbi.org.in")
FREE_EMAIL_PROVIDERS = ("@gmail.com", "@yahoo.com", "@hotmail.com", "@outlook.com")


def evaluate_job_trust(job_data: Dict[str, Any]) -> Tuple[str, List[str]]:
    """
    Evaluate job trust indicators conservatively.
    Returns (risk_level, indicators) without claiming absolute certainty.
    """
    indicators: List[str] = []
    risk_points = 0

    title = job_data.get("title") or ""
    desc = job_data.get("description") or ""
    company = job_data.get("company") or ""
    apply_url = job_data.get("official_apply_url") or job_data.get("source_url") or ""
    combined = f"{title} {desc}".lower()

    # 1. Payment / registration fee check (private roles asking for money are high risk)
    sector = job_data.get("sector") or "Private"
    if sector == "Private" and re.search(
        r"(registration fee|security deposit|refundable deposit|pay\s*₹|processing fee|training fee)",
        combined,
    ):
        risk_points += 50
        indicators.append("Mentions upfront payment/deposit in a private job posting")

    # 2. URL & domain checks
    parsed = urlparse(apply_url)
    host = (parsed.netloc or "").lower()
    if apply_url:
        if parsed.scheme != "https":
            risk_points += 15
            indicators.append("Application link does not use HTTPS")
        if host in SHORTENER_DOMAINS:
            risk_points += 25
            indicators.append(f"Uses URL shortener ({host}) instead of direct corporate/official domain")
        if re.match(r"^\d{1,3}(\.\d{1,3}){3}$", host):
            risk_points += 35
            indicators.append("Application URL points to a raw IP address")
        if any(host.endswith(suf) for suf in TRUSTED_OFFICIAL_SUFFIXES):
            indicators.append(f"Verified official government/academic domain ({host})")
    else:
        risk_points += 15
        indicators.append("Missing direct application URL")

    # 3. Off-platform messaging-only HR contact
    if re.search(r"(telegram\s*hr|whatsapp\s*only|dm\s*on\s*telegram|t\.me/)", combined):
        risk_points += 25
        indicators.append("Directs candidates exclusively to Telegram/WhatsApp messaging")

    # 4. Free email HR contact for corporate role
    if any(provider in combined for provider in FREE_EMAIL_PROVIDERS):
        risk_points += 15
        indicators.append("Uses personal free-email contact instead of corporate domain")

    # 5. Unrealistic fresher pay spike
    sal_max = job_data.get("salary_max_lpa")
    fresher = job_data.get("fresher_eligible", True)
    emp_type = job_data.get("employment_type", "")
    if fresher and sal_max and (
        (emp_type == "Part-time" and sal_max >= 12.0) or sal_max >= 45.0
    ):
        risk_points += 25
        indicators.append(f"Unusually high fresher/part-time compensation claim (₹{sal_max} LPA)")

    # 6. Missing organization identity
    if not company or "unverified" in company.lower() or "confidential" in company.lower():
        risk_points += 15
        indicators.append("Organization identity is missing or unverified")

    if risk_points >= 50:
        return ("High Risk", indicators)
    if risk_points >= 20:
        return ("Review Needed", indicators)

    if not indicators:
        indicators.append("No common scam/fee red flags detected in text or URL")
    return ("Low Risk", indicators)
