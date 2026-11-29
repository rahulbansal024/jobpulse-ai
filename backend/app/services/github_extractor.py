"""
Verified GitHub repository metric extraction ported cleanly from ResumeForge AI.
Extracts project purpose, tech stack, and exact dataset record/column/SQL/ML counts
via GitHub REST API (supporting optional GITHUB_TOKEN) + raw/HTML fallback with zero fabrication.
"""

from __future__ import annotations

import base64
import csv
from datetime import datetime, timezone
import io
import json
import re
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import unquote, urlparse
import xml.etree.ElementTree as ET
import zipfile

import httpx

from app.core.config import get_settings

GITHUB_API_BASE = "https://api.github.com"
GITHUB_RAW_BASE = "https://raw.githubusercontent.com"
GITHUB_WEB_BASE = "https://github.com"
DEFAULT_TIMEOUT_SECONDS = 10.0
MAX_DATA_FILES = 6
MAX_OTHER_FILES = 8
MAX_RAW_BYTES = 3_000_000
MAX_CSV_STREAM_BYTES = 30_000_000
MAX_XLSX_BYTES = 15_000_000
PROFILE_CACHE_TTL_SECONDS = 1800

# 30-min TTL repo list cache per username to stay safely within GitHub API rate limits
_PROFILE_REPO_CACHE: Dict[str, Tuple[float, List[Dict[str, Any]], Dict[str, Any]]] = {}

_SKILL_ALIASES: Dict[str, Tuple[str, ...]] = {
    "python": ("python", "python3", "py"),
    "sql": ("sql", "tsql", "t-sql", "pl/sql", "mysql", "postgresql", "postgres", "sqlite"),
    "postgresql": ("postgresql", "postgres", "psql"),
    "mysql": ("mysql",),
    "pandas": ("pandas",),
    "numpy": ("numpy",),
    "scikit-learn": ("scikit-learn", "scikit learn", "sklearn"),
    "power bi": ("power bi", "powerbi", "dax"),
    "tableau": ("tableau",),
    "excel": ("excel", "ms excel"),
    "fastapi": ("fastapi",),
    "react": ("react", "reactjs"),
    "typescript": ("typescript", "ts"),
    "docker": ("docker",),
    "machine learning": ("machine learning", "ml", "scikit-learn", "sklearn", "xgboost", "lightgbm"),
}


def clear_github_profile_cache(username: Optional[str] = None) -> None:
    if username:
        _PROFILE_REPO_CACHE.pop(username.strip().lower(), None)
    else:
        _PROFILE_REPO_CACHE.clear()

_SKIP_DIR_PARTS = {
    ".git",
    ".venv",
    "venv",
    "env",
    "node_modules",
    "__pycache__",
    ".pytest_cache",
    "dist",
    "build",
}

_RAW_FILENAME_PAREN_RE = re.compile(r"\s*\([^)]*\.(?:csv|xlsx|xls|sql|py|ipynb)\)", re.I)
_RAW_FILENAME_RE = re.compile(r"\b[\w./-]+\.(?:csv|xlsx|xls|sql|py|ipynb)\b", re.I)

_README_SCALE_RE = re.compile(
    r"\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?\s*[KkMmBb]|\d+(?:\.\d+)?\+?)\s+"
    r"(rows|records|entries|samples|transactions|customers|users|orders|items|products|documents|files)\b",
    re.I,
)
_README_COL_RE = re.compile(
    r"\b(\d+(?:\.\d+)?\+?)\s+(columns|cols|features|attributes|fields|variables)\b",
    re.I,
)
_README_SQL_RE = re.compile(
    r"\b(\d+\+?)\s+(?:relational\s+|analytical\s+)?(?:sql\s+)?(tables|views|queries|stored procedures|ctes|schemas)\b",
    re.I,
)
_README_DAX_KPI_RE = re.compile(
    r"\b(\d+\+?)\s+(dax\s+measures?|measures?|kpis?|dashboards?|charts?|visuals?|visualizations?|reports?)\b",
    re.I,
)
_ML_METRIC_AFTER_RE = re.compile(
    r"\b(accuracy|f1[- ]?score|f1|r2|r\^2|r²|roc[- ]?auc|auc|precision|recall|rmse|mae|mape)\s*(?:[:=-]+|\bof\b|\bis\b)\s*(\d+(?:\.\d+)?\s*%?)\b",
    re.I,
)
_ML_METRIC_BEFORE_RE = re.compile(
    r"\b(\d+(?:\.\d+)?\s*%)\s+(accuracy|f1[- ]?score|precision|recall|auc|roc[- ]?auc)\b",
    re.I,
)
_SHAPE_RE = re.compile(r"\((\d{2,7})\s*,\s*(\d{1,4})\)")

_PURPOSE_PRIMARY_HEADINGS = (
    "problem statement",
    "business problem",
    "problem",
    "objective",
    "objectives",
    "purpose",
    "project purpose",
    "goal",
    "goals",
    "business value",
    "motivation",
)
_PURPOSE_SECONDARY_HEADINGS = (
    "overview",
    "project overview",
    "about",
    "summary",
    "introduction",
    "key insights",
    "insights",
)


def _api_headers() -> Dict[str, str]:
    settings = get_settings()
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "JobPulseAI-ResumeStudio/1.0",
    }
    token = (settings.github_token or "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _web_headers() -> Dict[str, str]:
    return {
        "User-Agent": "Mozilla/5.0 (compatible; JobPulseAI/1.0)",
        "Accept": "text/html,application/xhtml+xml,text/plain,*/*",
    }


def parse_github_repo_url(url: str) -> Optional[Tuple[str, str]]:
    """Extract (owner, repo) from a GitHub repository URL, or return None if invalid."""
    raw = (url or "").strip().rstrip("/")
    if not raw:
        return None
    if not raw.lower().startswith(("http://", "https://")):
        raw = f"https://{raw}"
    parsed = urlparse(raw)
    host = (parsed.netloc or "").lower()
    if host not in {"github.com", "www.github.com"}:
        return None

    parts = [p for p in parsed.path.split("/") if p]
    if len(parts) < 2:
        return None
    owner = parts[0].strip()
    repo = parts[1].strip()
    if repo.lower().endswith(".git"):
        repo = repo[:-4]
    if not owner or not repo or owner.lower() in {"orgs", "topics", "search", "explore", "settings"}:
        return None
    return owner, repo


def normalize_github_repo_url(url: str) -> str:
    parsed = parse_github_repo_url(url)
    if not parsed:
        return (url or "").strip()
    return f"https://github.com/{parsed[0]}/{parsed[1]}"


def _strip_raw_filenames(text: str) -> str:
    cleaned = _RAW_FILENAME_PAREN_RE.sub("", text or "")
    cleaned = _RAW_FILENAME_RE.sub("", cleaned)
    return re.sub(r"\s{2,}", " ", cleaned).strip(" ,;-")


def _dedupe(items: List[str]) -> List[str]:
    seen = set()
    out: List[str] = []
    for item in items:
        cleaned = re.sub(r"\s+", " ", _strip_raw_filenames(item)).strip()
        if not cleaned:
            continue
        low = cleaned.lower()
        if low not in seen:
            seen.add(low)
            out.append(cleaned)
    return out


def _parse_numeric_magnitude(text: str) -> float:
    m = re.search(r"(\d+(?:[.,]\d+)*)\s*([kmb])?", text or "", re.I)
    if not m:
        return 0.0
    num = float(m.group(1).replace(",", ""))
    suffix = (m.group(2) or "").lower()
    if suffix == "k":
        num *= 1_000
    elif suffix == "m":
        num *= 1_000_000
    elif suffix == "b":
        num *= 1_000_000_000
    return num


def _prioritize_scale_metrics(row_counts: List[str]) -> List[str]:
    deduped = _dedupe(row_counts)
    if len(deduped) <= 1:
        return deduped
    scored = sorted(
        ((_parse_numeric_magnitude(item), item) for item in deduped),
        key=lambda x: x[0],
        reverse=True,
    )
    if scored[0][0] >= 500:
        filtered = [
            item
            for mag, item in scored
            if mag >= 100 or "customer" in item.lower() or "order" in item.lower()
        ]
        return filtered or [scored[0][1]]
    return [item for _, item in scored]


def _extract_rate_limit_headers(resp: httpx.Response) -> Dict[str, Any]:
    rem_raw = resp.headers.get("x-ratelimit-remaining")
    reset_raw = resp.headers.get("x-ratelimit-reset")
    remaining: Optional[int] = None
    reset_at: Optional[str] = None
    if rem_raw is not None:
        try:
            remaining = int(rem_raw)
        except ValueError:
            remaining = None
    if reset_raw is not None:
        try:
            ts = int(reset_raw)
            reset_at = datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        except (ValueError, OSError):
            reset_at = None
    return {
        "rateLimited": resp.status_code in (403, 429) or remaining == 0,
        "remaining": remaining,
        "resetAt": reset_at,
    }


def _extract_metrics_from_text(text: str, bucket: Dict[str, List[str]]) -> None:
    if not text:
        return
    for num, unit in _README_SCALE_RE.findall(text):
        bucket["row_counts"].append(f"{num.strip()} {unit.lower()}")
    for num, unit in _README_COL_RE.findall(text):
        bucket["scale_metrics"].append(f"{num.strip()} {unit.lower()}")
    for num, unit in _README_SQL_RE.findall(text):
        u_low = unit.lower()
        label = u_low if "sql" in u_low else f"SQL {u_low}"
        bucket["sql_counts"].append(f"{num.strip()} {label}")
    for num, unit in _README_DAX_KPI_RE.findall(text):
        u_low = re.sub(r"\s+", " ", unit.lower()).strip()
        if "dax" in u_low or u_low.startswith("measure"):
            bucket["dax_counts"].append(f"{num.strip()} {u_low}")
        else:
            bucket["kpi_counts"].append(f"{num.strip()} {u_low}")
    for metric_name, val in _ML_METRIC_AFTER_RE.findall(text):
        norm_name = (
            metric_name.strip().upper()
            if metric_name.lower() in {"f1", "r2", "r²", "r^2", "auc", "rmse", "mae", "mape"}
            else metric_name.strip().title()
        )
        val_clean = val.strip()
        num_only = float(val_clean.rstrip("%"))
        if norm_name in {"Accuracy", "Precision", "Recall", "F1", "F1-Score", "F1 Score", "R2", "R²", "R^2", "AUC", "ROC-AUC"}:
            if "%" not in val_clean and 1.0 < num_only <= 100.0:
                val_clean = f"{val_clean}%"
            elif num_only > 100.0:
                continue
        bucket["ml_scores"].append(f"{val_clean} {norm_name}")
    for val, metric_name in _ML_METRIC_BEFORE_RE.findall(text):
        bucket["ml_scores"].append(f"{val.strip()} {metric_name.strip().title()}")


def _stream_csv_counts(raw_url: str, http: httpx.Client) -> Tuple[int, int]:
    """O(1)-memory streaming CSV row/column counter up to 30 MB (ported from ResumeForge AI)."""
    total = 0
    truncated = False
    first_chunk = b""
    row_lines = 0
    partial = b""

    def _consume_chunks(chunk_iter):
        nonlocal total, truncated, first_chunk, row_lines, partial
        for chunk in chunk_iter:
            if not chunk:
                continue
            if total + len(chunk) > MAX_CSV_STREAM_BYTES:
                truncated = True
                break
            total += len(chunk)
            if not first_chunk:
                first_chunk = chunk[:8192]
            buf = partial + chunk
            lines = buf.split(b"\n")
            partial = lines[-1]
            for ln in lines[:-1]:
                if ln.strip():
                    row_lines += 1

    try:
        if hasattr(http, "stream"):
            with http.stream("GET", raw_url, headers=_web_headers()) as resp:
                if resp.status_code != 200:
                    return 0, 0
                _consume_chunks(resp.iter_bytes(chunk_size=65536))
        else:
            resp = http.get(raw_url, headers=_web_headers())
            if resp.status_code != 200:
                return 0, 0
            _consume_chunks([resp.content])
    except httpx.HTTPError:
        return 0, 0

    if not truncated and partial.strip():
        row_lines += 1

    col_count = 0
    if first_chunk:
        header_line = first_chunk.split(b"\n", 1)[0].decode("utf-8", errors="replace")
        try:
            header = next(csv.reader([header_line]), None)
            if header:
                col_count = len([h for h in header if h is not None])
        except csv.Error:
            col_count = 0

    if truncated:
        return 0, col_count
    data_rows = max(0, row_lines - 1) if row_lines > 1 else 0
    return data_rows, col_count


def _analyze_csv_text(text: str, truncated: bool = False) -> Tuple[int, int]:
    if not text:
        return 0, 0
    try:
        reader = csv.reader(io.StringIO(text))
        header = next(reader, None)
        if not header:
            return 0, 0
        col_count = len([h for h in header if h is not None])
        if truncated:
            return 0, col_count
        row_count = sum(1 for row in reader if any(cell.strip() for cell in row))
        return row_count, col_count
    except csv.Error:
        return 0, 0


def _col_letters_to_index(letters: str) -> int:
    idx = 0
    for ch in letters.upper():
        if "A" <= ch <= "Z":
            idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx


def _analyze_xlsx_bytes(raw_bytes: bytes) -> Tuple[int, int]:
    if not raw_bytes:
        return 0, 0
    best_rows, best_cols = 0, 0
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            sheet_names = sorted(
                n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
            )
            for sname in sheet_names:
                try:
                    root = ET.fromstring(zf.read(sname))
                except (KeyError, ET.ParseError):
                    continue
                ns = root.tag.split("}", 1)[0] + "}" if root.tag.startswith("{") else ""
                rows_elems = root.findall(f".//{ns}sheetData/{ns}row")
                non_empty_rows = 0
                max_col = 0
                for r_el in rows_elems:
                    cells = r_el.findall(f"{ns}c")
                    row_has_val = False
                    for c_el in cells:
                        v_el = c_el.find(f"{ns}v")
                        is_el = c_el.find(f"{ns}is")
                        if (v_el is not None and v_el.text) or (is_el is not None):
                            row_has_val = True
                            ref = c_el.get("r", "")
                            m_col = re.match(r"([A-Za-z]+)", ref)
                            max_col = max(
                                max_col,
                                _col_letters_to_index(m_col.group(1)) if m_col else len(cells),
                            )
                    if row_has_val:
                        non_empty_rows += 1
                data_rows = max(0, non_empty_rows - 1) if non_empty_rows > 1 else 0
                if data_rows > best_rows:
                    best_rows, best_cols = data_rows, max_col
    except (zipfile.BadZipFile, OSError):
        return 0, 0
    return best_rows, best_cols


def _analyze_sql_content(content: str) -> Tuple[int, int, int]:
    if not content:
        return 0, 0, 0
    tables = len(re.findall(r"\bCREATE\s+(?:OR\s+REPLACE\s+)?TABLE\b", content, re.I))
    views = len(re.findall(r"\bCREATE\s+(?:OR\s+REPLACE\s+)?VIEW\b", content, re.I))
    statements = [s.strip() for s in content.split(";") if s.strip()]
    select_queries = sum(
        1
        for stmt in statements
        if re.search(r"^(?:WITH\b|SELECT\b)", re.sub(r"^\s*--.*$", "", stmt, flags=re.M).strip(), re.I)
    )
    return tables, views, select_queries


def _analyze_ipynb_content(content: str, bucket: Dict[str, List[str]]) -> List[Tuple[int, int]]:
    shapes: List[Tuple[int, int]] = []
    try:
        nb = json.loads(content)
    except ValueError:
        return shapes
    cells = nb.get("cells", [])
    if not isinstance(cells, list):
        return shapes
    for cell in cells:
        if not isinstance(cell, dict):
            continue
        source = cell.get("source", [])
        src_txt = "".join(source) if isinstance(source, list) else str(source or "")
        if cell.get("cell_type") == "markdown":
            _extract_metrics_from_text(src_txt, bucket)
        for out in cell.get("outputs", []) or []:
            if not isinstance(out, dict):
                continue
            parts: List[str] = []
            if "text" in out:
                t = out["text"]
                parts.append("".join(t) if isinstance(t, list) else str(t))
            data = out.get("data", {})
            if isinstance(data, dict) and "text/plain" in data:
                tp = data["text/plain"]
                parts.append("".join(tp) if isinstance(tp, list) else str(tp))
            combined = "\n".join(parts)
            if combined:
                _extract_metrics_from_text(combined, bucket)
                for r_s, c_s in _SHAPE_RE.findall(combined):
                    r_i, c_i = int(r_s), int(c_s)
                    if r_i >= 50 and c_i >= 2:
                        shapes.append((r_i, c_i))
    return shapes


def _analyze_py_content(content: str, bucket: Dict[str, List[str]]) -> Tuple[int, int]:
    if not content:
        return 0, 0
    routes = len(re.findall(r"@(?:app|router|bp)\.(?:get|post|put|delete|patch|route)\(", content, re.I))
    sql_tables = len(re.findall(r"\bCREATE\s+TABLE\b", content, re.I))
    comments = [ln.strip() for ln in content.splitlines() if ln.strip().startswith("#") or '"""' in ln]
    if comments:
        _extract_metrics_from_text("\n".join(comments), bucket)
    return routes, sql_tables


def _data_file_priority(path: str) -> int:
    low = (path or "").lower()
    if any(tok in low for tok in ("cleaned", "clean", "processed", "curated", "prepared", "transformed", "final")):
        return 0
    if any(tok in low for tok in ("raw", "reference", "dump", "backup", "archive", "sample")):
        return 2
    return 1


def _select_repo_files(tree_items: List[Dict[str, Any]]) -> List[str]:
    data_candidates: List[Tuple[int, int, str]] = []
    other_candidates: List[Tuple[int, str]] = []
    ext_priority = {".sql": 1, ".ipynb": 2, ".py": 3}

    for item in tree_items:
        if item.get("type") != "blob":
            continue
        path = str(item.get("path", ""))
        if not path:
            continue
        parts_lower = {p.lower() for p in path.split("/")[:-1]}
        if parts_lower & _SKIP_DIR_PARTS:
            continue
        lower = path.lower()
        size = int(item.get("size") or 0)
        if lower.endswith((".csv", ".xlsx")):
            data_candidates.append((_data_file_priority(path), -size, path))
            continue
        for ext, prio in ext_priority.items():
            if lower.endswith(ext):
                sub_prio = prio * 10
                if lower.endswith("__init__.py") or "/test" in lower or lower.startswith("test"):
                    sub_prio += 5
                other_candidates.append((sub_prio, path))
                break

    data_candidates.sort(key=lambda x: (x[0], x[1], x[2]))
    other_candidates.sort(key=lambda x: (x[0], len(x[1]), x[1]))
    return [p for _, _, p in data_candidates[:MAX_DATA_FILES]] + [p for _, p in other_candidates[:MAX_OTHER_FILES]]


def _detect_tools_from_repo(readme_text: str, file_paths: List[str], primary_lang: str) -> List[str]:
    tools: List[str] = []
    if primary_lang:
        tools.append(primary_lang)
    exts = {p.rsplit(".", 1)[-1].lower() for p in file_paths if "." in p}
    if "sql" in exts:
        tools.append("SQL")
    if "ipynb" in exts:
        tools.append("Jupyter Notebook")
    if "pbix" in exts:
        tools.append("Power BI")
    if "twb" in exts or "twbx" in exts:
        tools.append("Tableau")

    low = (readme_text or "").lower()
    for tool_name, pattern in (
        ("Python", r"\bpython\b"),
        ("SQL", r"\bsql\b"),
        ("MySQL", r"\bmysql\b"),
        ("PostgreSQL", r"\bpostgres(?:ql)?\b"),
        ("Power BI", r"\bpower\s*bi\b"),
        ("DAX", r"\bdax\b"),
        ("Tableau", r"\btableau\b"),
        ("Pandas", r"\bpandas\b"),
        ("Scikit-learn", r"\bscikit[- ]learn\b|\bsklearn\b"),
        ("Excel", r"\bexcel\b"),
        ("FastAPI", r"\bfastapi\b"),
        ("React", r"\breact\b"),
        ("TypeScript", r"\btypescript\b"),
        ("Docker", r"\bdocker\b"),
    ):
        if re.search(pattern, low):
            tools.append(tool_name)
    return _dedupe(tools)


def _clean_markdown_prose(raw: str) -> str:
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", raw or "")
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[`*_>#]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _extract_purpose_from_readme(readme_text: str, description: str = "") -> str:
    sections: Dict[str, List[str]] = {"_intro": []}
    current = "_intro"
    for line in (readme_text or "").splitlines():
        stripped = line.strip()
        heading_match = re.match(r"^#{1,6}\s+(.+?)\s*#*$", stripped)
        if heading_match:
            current = re.sub(r"[^a-z0-9\s]", "", heading_match.group(1).lower()).strip()
            sections.setdefault(current, [])
            continue
        if not stripped or stripped.startswith(("![", "[![", "---", "```")):
            continue
        if stripped.startswith(("- ", "* ", "• ")):
            if any(h in current for h in _PURPOSE_PRIMARY_HEADINGS + ("insight",)):
                sections.setdefault(current, []).append(stripped.lstrip("-*• "))
            continue
        sections.setdefault(current, []).append(stripped)

    def _pick(chunks: List[str]) -> str:
        joined = _clean_markdown_prose(" ".join(chunks))
        if not joined or len(joined.split()) < 5:
            return ""
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", joined) if len(s.strip().split()) >= 5]
        if not sentences:
            return ""
        best = sentences[0]
        if len(best) > 190:
            best = best[:187].rsplit(" ", 1)[0].rstrip(".,;:") + "."
        elif not best.endswith((".", "!", "?")):
            best += "."
        return best

    for group in (_PURPOSE_PRIMARY_HEADINGS, _PURPOSE_SECONDARY_HEADINGS):
        for key in group:
            for sec_name, lines in sections.items():
                if sec_name == key or key in sec_name:
                    cand = _pick(lines)
                    if cand:
                        return cand

    intro_cand = _pick(sections.get("_intro", []))
    if intro_cand:
        return intro_cand
    desc_clean = _clean_markdown_prose(description)
    if len(desc_clean.split()) >= 5:
        if not desc_clean.endswith((".", "!", "?")):
            desc_clean += "."
        return desc_clean[:190]
    return ""


def _scrape_repo_tree_html(owner: str, repo: str, branch: str, client: httpx.Client) -> List[Dict[str, Any]]:
    discovered: List[str] = []
    seen = set()
    dirs = [""]
    visited = set()
    blob_re = re.compile(rf'href="/{re.escape(owner)}/{re.escape(repo)}/blob/{re.escape(branch)}/([^"?#]+)"')
    tree_re = re.compile(rf'href="/{re.escape(owner)}/{re.escape(repo)}/tree/{re.escape(branch)}/([^"?#]+)"')

    while dirs and len(visited) < 5:
        sub = dirs.pop(0)
        if sub in visited:
            continue
        visited.add(sub)
        url = f"{GITHUB_WEB_BASE}/{owner}/{repo}/tree/{branch}/{sub}" if sub else f"{GITHUB_WEB_BASE}/{owner}/{repo}"
        try:
            resp = client.get(url, headers=_web_headers())
            if resp.status_code != 200:
                continue
        except httpx.HTTPError:
            continue
        html_txt = resp.text or ""
        for raw_path in blob_re.findall(html_txt):
            path = unquote(raw_path).strip("/")
            if path and path not in seen:
                seen.add(path)
                discovered.append(path)
        for raw_dir in tree_re.findall(html_txt):
            d_path = unquote(raw_dir).strip("/")
            if d_path and d_path not in visited and d_path not in dirs:
                if any(k in d_path.lower() for k in ("data", "sql", "script", "notebook", "src", "analysis")):
                    dirs.append(d_path)
    return [{"type": "blob", "path": p, "size": 0} for p in discovered]


def fetch_github_repo_metrics(
    repo_url: str,
    client: Optional[httpx.Client] = None,
    prefetched_meta: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Fetch verified GitHub repository purpose, tech stack, and exact dataset/code counts.
    Handles 403/429 rate-limit headers (`x-ratelimit-remaining`, `x-ratelimit-reset`) gracefully
    and falls back to public raw/HTML endpoints without fabricating any numbers.
    """
    norm_url = normalize_github_repo_url(repo_url)
    parsed = parse_github_repo_url(norm_url)
    if not parsed:
        return {
            "repoUrl": (repo_url or "").strip(),
            "owner": "",
            "repo": "",
            "error": "Provide a valid GitHub repository URL like https://github.com/username/repository.",
            "rateLimited": False,
            "verifiedFacts": [],
            "toolsDetected": [],
            "suggestedBullet": "",
        }

    owner, repo = parsed
    headers = _api_headers()
    own_client = client is None
    http = client or httpx.Client(timeout=DEFAULT_TIMEOUT_SECONDS, follow_redirects=True)

    description = ""
    language = ""
    stars = 0
    forks = 0
    default_branch = "main"
    api_rate_limited = False
    rate_info: Dict[str, Any] = {"rateLimited": False, "remaining": None, "resetAt": None}

    try:
        # 1. Repo Metadata (reuse prefetched profile metadata when available to save an API call)
        if prefetched_meta is not None:
            description = str(prefetched_meta.get("description") or "").strip()
            language = str(prefetched_meta.get("language") or "").strip()
            stars = int(prefetched_meta.get("stargazers_count") or 0)
            forks = int(prefetched_meta.get("forks_count") or 0)
            default_branch = str(prefetched_meta.get("default_branch") or "main").strip()
        else:
            try:
                meta_resp = http.get(f"{GITHUB_API_BASE}/repos/{owner}/{repo}", headers=headers)
                rate_info = _extract_rate_limit_headers(meta_resp)
                if meta_resp.status_code == 404:
                    return {
                        "repoUrl": norm_url,
                        "owner": owner,
                        "repo": repo,
                        "error": f"GitHub repository '{owner}/{repo}' was not found (or is private).",
                        "rateLimited": False,
                        "rateLimitRemaining": rate_info["remaining"],
                        "rateLimitResetAt": rate_info["resetAt"],
                        "verifiedFacts": [],
                        "toolsDetected": [],
                        "suggestedBullet": "",
                    }
                if meta_resp.status_code in (403, 429):
                    api_rate_limited = True
                    rate_info["rateLimited"] = True
                elif meta_resp.status_code == 200:
                    meta = meta_resp.json()
                    description = str(meta.get("description") or "").strip()
                    language = str(meta.get("language") or "").strip()
                    stars = int(meta.get("stargazers_count") or 0)
                    forks = int(meta.get("forks_count") or 0)
                    default_branch = str(meta.get("default_branch") or "main").strip()
                else:
                    api_rate_limited = True
            except (httpx.HTTPError, ValueError):
                api_rate_limited = True

        # 2. README.md (reuse prefetched raw README if provided by profile matcher)
        readme_text = str(prefetched_meta.get("_readme_text") or "") if prefetched_meta else ""
        if not readme_text and not api_rate_limited:
            try:
                rm_resp = http.get(f"{GITHUB_API_BASE}/repos/{owner}/{repo}/readme", headers=headers)
                if rm_resp.status_code in (403, 429):
                    api_rate_limited = True
                    rate_info = _extract_rate_limit_headers(rm_resp)
                    rate_info["rateLimited"] = True
                elif rm_resp.status_code == 200:
                    rm_data = rm_resp.json()
                    encoded = rm_data.get("content", "")
                    if encoded and rm_data.get("encoding") == "base64":
                        readme_text = base64.b64decode(encoded).decode("utf-8", errors="replace")
            except (httpx.HTTPError, ValueError):
                pass

        if not readme_text:
            for br in ([default_branch] if not api_rate_limited else ["main", "master"]):
                for rm_name in ("README.md", "readme.md", "Readme.md"):
                    try:
                        raw_rm = http.get(f"{GITHUB_RAW_BASE}/{owner}/{repo}/{br}/{rm_name}", headers=_web_headers())
                        if raw_rm.status_code == 200 and raw_rm.text:
                            default_branch = br
                            readme_text = raw_rm.text
                            break
                    except httpx.HTTPError:
                        continue
                if readme_text:
                    break

        bucket: Dict[str, List[str]] = {
            "row_counts": [],
            "sql_counts": [],
            "dax_counts": [],
            "kpi_counts": [],
            "ml_scores": [],
            "scale_metrics": [],
        }
        readme_only: Dict[str, List[str]] = {k: [] for k in bucket}
        files_scanned: List[str] = []
        if readme_text:
            files_scanned.append("README.md")
            _extract_metrics_from_text(readme_text, bucket)
            _extract_metrics_from_text(readme_text, readme_only)

        readme_rows = [r for r in readme_only["row_counts"] if re.search(r"\b(?:rows?|records?|entries|samples)\b", r, re.I)]
        readme_cols = [c for c in readme_only["scale_metrics"] if re.search(r"\b(?:columns?|cols?|features?|fields?)\b", c, re.I)]

        # 3. Repository Tree (API first, HTML scrape fallback when rate-limited)
        tree_items: List[Dict[str, Any]] = []
        if not api_rate_limited:
            try:
                tree_resp = http.get(
                    f"{GITHUB_API_BASE}/repos/{owner}/{repo}/git/trees/{default_branch}?recursive=1",
                    headers=headers,
                )
                if tree_resp.status_code == 200:
                    tree_items = tree_resp.json().get("tree", []) or []
                elif tree_resp.status_code in (403, 429):
                    api_rate_limited = True
                    rate_info = _extract_rate_limit_headers(tree_resp)
                    rate_info["rateLimited"] = True
            except (httpx.HTTPError, ValueError):
                api_rate_limited = True

        if not tree_items:
            tree_items = _scrape_repo_tree_html(owner, repo, default_branch, http)
            if not tree_items and default_branch == "main":
                master_items = _scrape_repo_tree_html(owner, repo, "master", http)
                if master_items:
                    default_branch = "master"
                    tree_items = master_items

        all_paths = [str(i.get("path", "")) for i in tree_items if i.get("type") == "blob"]

        # 4. Scan selected CSV / XLSX / SQL / IPYNB / PY files for verified counts
        dataset_results: List[Tuple[int, int, int]] = []
        notebook_shapes: List[Tuple[int, int]] = []
        total_sql_tables = 0
        total_sql_views = 0
        total_sql_queries = 0
        total_api_routes = 0

        for path in _select_repo_files(tree_items):
            lower = path.lower()
            tier = _data_file_priority(path)
            raw_url = f"{GITHUB_RAW_BASE}/{owner}/{repo}/{default_branch}/{path}"

            if lower.endswith(".csv"):
                r_c, c_c = _stream_csv_counts(raw_url, http)
                if r_c > 0 or c_c > 0:
                    files_scanned.append(path)
                if r_c > 0:
                    dataset_results.append((tier, r_c, c_c))
                elif c_c > 0:
                    bucket["scale_metrics"].append(f"{c_c} columns")
                continue

            try:
                f_resp = http.get(raw_url, headers=_web_headers())
                if f_resp.status_code != 200:
                    continue
                raw_bytes = f_resp.content[:MAX_RAW_BYTES]
            except httpx.HTTPError:
                continue

            if not raw_bytes:
                continue
            files_scanned.append(path)

            if lower.endswith(".xlsx"):
                r_x, c_x = _analyze_xlsx_bytes(f_resp.content[:MAX_XLSX_BYTES])
                if r_x > 0:
                    dataset_results.append((tier, r_x, c_x))
                elif c_x > 0:
                    bucket["scale_metrics"].append(f"{c_x} columns")
            elif lower.endswith(".sql"):
                t_c, v_c, q_c = _analyze_sql_content(raw_bytes.decode("utf-8", errors="replace"))
                total_sql_tables += t_c
                total_sql_views += v_c
                total_sql_queries += q_c
            elif lower.endswith(".ipynb"):
                notebook_shapes.extend(_analyze_ipynb_content(raw_bytes.decode("utf-8", errors="replace"), bucket))
            elif lower.endswith(".py"):
                routes_c, py_t_c = _analyze_py_content(raw_bytes.decode("utf-8", errors="replace"), bucket)
                total_api_routes += routes_c
                total_sql_tables += py_t_c

        if readme_rows:
            if not readme_cols and dataset_results:
                _, _, best_cols = max(dataset_results, key=lambda x: (-x[0], x[1], x[2]))
                if best_cols > 0:
                    bucket["scale_metrics"].append(f"{best_cols} columns")
        elif dataset_results:
            _, best_rows, best_cols = max(dataset_results, key=lambda x: (-x[0], x[1], x[2]))
            col_phrase = readme_cols[0] if readme_cols else (f"{best_cols} columns" if best_cols > 0 else "")
            if col_phrase:
                bucket["row_counts"].append(f"{best_rows:,} records across {col_phrase}")
            else:
                bucket["row_counts"].append(f"{best_rows:,} records")
        elif notebook_shapes:
            best_rows, best_cols = max(notebook_shapes, key=lambda x: (x[0], x[1]))
            col_phrase = readme_cols[0] if readme_cols else (f"{best_cols} columns" if best_cols > 0 else "")
            bucket["row_counts"].append(
                f"{best_rows:,} records across {col_phrase}" if col_phrase else f"{best_rows:,} records"
            )

        if total_sql_tables > 0:
            bucket["sql_counts"].append(f"{total_sql_tables} relational SQL {'table' if total_sql_tables == 1 else 'tables'}")
        if total_sql_views > 0:
            bucket["sql_counts"].append(f"{total_sql_views} SQL {'view' if total_sql_views == 1 else 'views'}")
        if total_sql_queries > 0:
            bucket["sql_counts"].append(f"{total_sql_queries} analytical SQL {'query' if total_sql_queries == 1 else 'queries'}")
        if total_api_routes > 0:
            bucket["scale_metrics"].append(f"{total_api_routes} REST API {'endpoint' if total_api_routes == 1 else 'endpoints'}")

        row_counts = _prioritize_scale_metrics(bucket["row_counts"])
        sql_counts = _dedupe(bucket["sql_counts"])
        dax_counts = _dedupe(bucket["dax_counts"])
        kpi_counts = _dedupe(bucket["kpi_counts"])
        ml_scores = _dedupe(bucket["ml_scores"])
        scale_metrics = _dedupe(bucket["scale_metrics"])

        tools_detected = _detect_tools_from_repo(readme_text, all_paths, language)
        purpose = _extract_purpose_from_readme(readme_text, description)

        ordered_facts = _dedupe(
            row_counts[:2] + sql_counts[:2] + dax_counts[:2] + kpi_counts[:2] + ml_scores[:2] + scale_metrics[:2]
        )

        # Build clean, zero-fabrication ATS resume bullet (without messy raw URLs in bullet prose)
        project_title = repo.replace("-", " ").replace("_", " ").strip()
        tools_label = ", ".join(tools_detected[:5]) if tools_detected else (language or "Software Project")
        fact_summary = "; ".join(ordered_facts[:3])
        if purpose and fact_summary:
            suggested_bullet = f"- **{project_title}** ({tools_label}): {purpose} Verified scale: {fact_summary}."
        elif purpose:
            suggested_bullet = f"- **{project_title}** ({tools_label}): {purpose}"
        elif fact_summary:
            suggested_bullet = f"- **{project_title}** ({tools_label}): Built and verified across {fact_summary}."
        else:
            suggested_bullet = f"- **{project_title}** ({tools_label}): Public repository project (inspect README to add verified scope)."

        warning_note = ""
        if api_rate_limited:
            reset_hint = f" Resets at {rate_info['resetAt']}." if rate_info["resetAt"] else ""
            warning_note = (
                f"GitHub API rate limit reached (remaining={rate_info['remaining']}).{reset_hint} "
                + ("Extracted via public raw/HTML fallback." if files_scanned else "Add GITHUB_TOKEN in backend/.env for 5,000 req/hr.")
            )

        return {
            "repoUrl": norm_url,
            "owner": owner,
            "repo": repo,
            "title": project_title,
            "description": description,
            "purpose": purpose,
            "language": language,
            "stars": stars,
            "forks": forks,
            "toolsDetected": tools_detected,
            "verifiedFacts": ordered_facts,
            "filesScanned": files_scanned[:10],
            "suggestedBullet": suggested_bullet,
            "rateLimited": api_rate_limited,
            "rateLimitRemaining": rate_info["remaining"],
            "rateLimitResetAt": rate_info["resetAt"],
            "warning": warning_note,
            "error": "" if (files_scanned or not api_rate_limited) else warning_note,
        }
    finally:
        if own_client:
            http.close()


def extract_multiple_github_repos(
    urls: List[str],
    client: Optional[httpx.Client] = None,
) -> Dict[str, Any]:
    """Extract verified metrics across 1+ GitHub repository URLs safely."""
    settings = get_settings()
    cleaned_urls: List[str] = []
    seen = set()
    for raw in urls:
        for chunk in re.split(r"[\n,;]+", raw or ""):
            u = chunk.strip()
            if u and u.lower() not in seen:
                seen.add(u.lower())
                cleaned_urls.append(u)

    own_client = client is None
    http = client or httpx.Client(timeout=DEFAULT_TIMEOUT_SECONDS, follow_redirects=True)
    results: List[Dict[str, Any]] = []
    try:
        for url in cleaned_urls[:8]:
            results.append(fetch_github_repo_metrics(url, client=http))
    finally:
        if own_client:
            http.close()

    bullets = [r["suggestedBullet"] for r in results if r.get("suggestedBullet") and not r.get("error")]
    any_rate_limited = any(r.get("rateLimited") for r in results)
    remaining_vals = [r["rateLimitRemaining"] for r in results if r.get("rateLimitRemaining") is not None]
    reset_vals = [r["rateLimitResetAt"] for r in results if r.get("rateLimitResetAt")]

    return {
        "results": results,
        "combinedBullets": bullets,
        "tokenConfigured": bool((settings.github_token or "").strip()),
        "rateLimitStatus": {
            "rateLimited": any_rate_limited,
            "remaining": remaining_vals[-1] if remaining_vals else None,
            "resetAt": reset_vals[-1] if reset_vals else None,
            "limitTier": "5,000 req/hr (GITHUB_TOKEN)" if (settings.github_token or "").strip() else "60 req/hr (Unauthenticated)",
        },
    }


_PROFILE_STOPWORDS = {
    "and", "the", "for", "with", "using", "from", "that", "this", "will", "you", "your",
    "have", "are", "role", "work", "team", "experience", "skills", "required", "preferred",
    "strong", "good", "knowledge", "ability", "data", "developer", "engineer", "analyst",
}


def extract_github_username(raw_input: str) -> str:
    """Parse a clean GitHub username from a username, @handle, or github.com URL."""
    val = (raw_input or "").strip().lstrip("@").rstrip("/")
    if not val:
        return ""
    if "github.com" in val.lower():
        if not val.lower().startswith(("http://", "https://")):
            val = f"https://{val}"
        parts = [p for p in urlparse(val).path.split("/") if p]
        val = parts[0] if parts else ""
    if not re.match(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$", val):
        return ""
    return val


def _scrape_profile_repos_html(username: str, client: httpx.Client) -> List[Dict[str, Any]]:
    """Fallback HTML scraper when /users/{username}/repos hits API rate limit."""
    repos: List[Dict[str, Any]] = []
    seen = set()
    try:
        resp = client.get(f"{GITHUB_WEB_BASE}/{username}", params={"tab": "repositories"}, headers=_web_headers())
        if resp.status_code != 200 or not resp.text:
            return []
        pattern = re.compile(rf'href="/{re.escape(username)}/([A-Za-z0-9_.-]+)"', re.I)
        reserved = {"followers", "following", "stars", "repositories", "packages", "projects", "sponsors"}
        for name in pattern.findall(resp.text):
            low = name.lower()
            if low in reserved or low in seen:
                continue
            seen.add(low)
            repos.append(
                {
                    "name": name,
                    "html_url": f"https://github.com/{username}/{name}",
                    "description": "",
                    "language": "",
                    "topics": [],
                    "fork": False,
                    "archived": False,
                    "default_branch": "main",
                    "stargazers_count": 0,
                    "forks_count": 0,
                }
            )
    except httpx.HTTPError:
        return []
    return repos[:30]


def _skill_matches_text(skill: str, text_lower: str) -> bool:
    sk_low = (skill or "").strip().lower()
    if not sk_low:
        return False
    aliases = _SKILL_ALIASES.get(sk_low, (sk_low,))
    for candidate in aliases:
        pat = rf"(?<![a-z0-9]){re.escape(candidate)}(?![a-z0-9])"
        if re.search(pat, text_lower):
            return True
    return False


def rank_repos_against_jd(
    repos: List[Dict[str, Any]],
    jd_title: str = "",
    jd_skills: Optional[List[str]] = None,
    jd_text: str = "",
    top_k: int = 3,
    readme_by_repo: Optional[Dict[str, str]] = None,
) -> List[Dict[str, Any]]:
    """
    Filter out forks/archived repos and score remaining public repos against the JD
    using name + description + primary language + topics + optional raw README text.
    """
    candidates = [
        r for r in repos
        if isinstance(r, dict)
        and r.get("name")
        and not r.get("fork", False)
        and not r.get("archived", False)
    ]
    if not candidates:
        return []

    skills_list = [s.strip() for s in (jd_skills or []) if s and s.strip()]
    jd_combined = f"{jd_title} {' '.join(skills_list)} {jd_text}".lower()
    jd_tokens = {
        tok
        for tok in re.findall(r"[a-z0-9+#]{2,}", jd_combined)
        if tok not in _PROFILE_STOPWORDS
    }

    rm_map = readme_by_repo or {}
    scored: List[Tuple[float, Dict[str, Any]]] = []
    for repo in candidates:
        name = str(repo.get("name") or "")
        desc = str(repo.get("description") or "")
        lang = str(repo.get("language") or "")
        topics = [str(t) for t in (repo.get("topics") or []) if t]
        stars = int(repo.get("stargazers_count") or 0)
        readme_snippet = str(rm_map.get(name.lower()) or "")[:3000]

        meta_text = f"{name.replace('-', ' ').replace('_', ' ')} {desc} {lang} {' '.join(topics)}".lower()
        combined_text = f"{meta_text} {readme_snippet.lower()}"
        combined_tokens = set(re.findall(r"[a-z0-9+#]{2,}", combined_text))

        matched_skills = [sk for sk in skills_list if _skill_matches_text(sk, combined_text)]
        matched_keywords = sorted((jd_tokens & combined_tokens) - {s.lower() for s in matched_skills})

        score = (len(matched_skills) * 4.0) + (len(matched_keywords) * 1.5)
        if lang and _skill_matches_text(lang, jd_combined):
            score += 2.0
        elif lang and lang.lower() in jd_tokens:
            score += 2.0
        if readme_snippet and any(_skill_matches_text(sk, readme_snippet.lower()) for sk in skills_list):
            score += 1.5
        if desc:
            score += 0.5
        if stars > 0:
            score += min(1.0, stars * 0.1)

        if matched_skills:
            reason = f"Matches JD skills: {', '.join(matched_skills[:4])}"
            if matched_keywords:
                reason += f" · Keywords: {', '.join(matched_keywords[:3])}"
        elif matched_keywords:
            reason = f"Matches JD keywords: {', '.join(matched_keywords[:4])}"
        elif lang:
            reason = f"Recent {lang} repository matching technical profile"
        else:
            reason = "Recent non-fork repository"

        enriched = dict(repo)
        if readme_snippet:
            enriched["_readme_text"] = readme_snippet
        enriched["_relevanceScore"] = round(score, 2)
        enriched["_relevanceReason"] = reason
        scored.append((score, enriched))

    scored.sort(key=lambda pair: (pair[0], str(pair[1].get("updated_at") or "")), reverse=True)
    clamped_k = max(1, min(3, int(top_k)))
    return [item for _, item in scored[:clamped_k]]


def _prefetch_candidate_readmes(
    username: str,
    candidates: List[Dict[str, Any]],
    jd_skills: Optional[List[str]],
    jd_title: str,
    jd_text: str,
    http: httpx.Client,
) -> Dict[str, str]:
    """
    Zero-API-quota raw README enrichment for non-fork candidates whose metadata already
    shows partial JD signal or lacks a description (skipping clearly unrelated CSS/game repos).
    """
    initial_ranked = rank_repos_against_jd(
        candidates,
        jd_title=jd_title,
        jd_skills=jd_skills,
        jd_text=jd_text,
        top_k=min(8, len(candidates)),
    )
    readme_map: Dict[str, str] = {}
    for repo in initial_ranked:
        if repo.get("_relevanceScore", 0.0) <= 0.5 and repo.get("description"):
            continue
        name = str(repo.get("name") or "")
        branch = str(repo.get("default_branch") or "main").strip()
        if not name:
            continue
        try:
            raw_rm = http.get(f"{GITHUB_RAW_BASE}/{username}/{name}/{branch}/README.md", headers=_web_headers())
            if raw_rm.status_code == 200 and raw_rm.text:
                readme_map[name.lower()] = raw_rm.text
        except httpx.HTTPError:
            continue
    return readme_map


def match_github_profile_to_jd(
    username_or_url: str,
    jd_title: str = "",
    jd_skills: Optional[List[str]] = None,
    jd_text: str = "",
    top_k: int = 3,
    client: Optional[httpx.Client] = None,
    use_cache: bool = True,
) -> Dict[str, Any]:
    """
    Fetch public repos via 1 single GET /users/{username}/repos?sort=updated&per_page=30 call
    (cached per username for 30 min), rank non-fork/non-archived repos against the JD using
    name + description + language + topics + README, and run verified metric extraction ONLY on top 2-3.
    """
    settings = get_settings()
    username = extract_github_username(username_or_url)
    if not username:
        return {
            "username": "",
            "totalPublicScanned": 0,
            "nonForkCandidates": 0,
            "matchedCount": 0,
            "results": [],
            "combinedBullets": [],
            "tokenConfigured": bool((settings.github_token or "").strip()),
            "rateLimitStatus": {
                "rateLimited": False,
                "cacheHit": False,
                "remaining": None,
                "resetAt": None,
                "limitTier": "5,000 req/hr (GITHUB_TOKEN)" if (settings.github_token or "").strip() else "60 req/hr (Unauthenticated)",
            },
            "error": "Provide a valid GitHub username or profile URL (e.g., rahulbansal024).",
        }

    own_client = client is None
    http = client or httpx.Client(timeout=DEFAULT_TIMEOUT_SECONDS, follow_redirects=True)
    headers = _api_headers()
    rate_info: Dict[str, Any] = {"rateLimited": False, "remaining": None, "resetAt": None}
    raw_repos: List[Dict[str, Any]] = []
    api_rate_limited = False
    cache_hit = False
    error_msg = ""

    try:
        cache_key = username.lower()
        now_mono = time.monotonic()
        cached = _PROFILE_REPO_CACHE.get(cache_key) if use_cache else None
        if cached and (now_mono - cached[0]) < PROFILE_CACHE_TTL_SECONDS:
            raw_repos = list(cached[1])
            rate_info = dict(cached[2])
            cache_hit = True
        else:
            try:
                resp = http.get(
                    f"{GITHUB_API_BASE}/users/{username}/repos",
                    params={"sort": "updated", "per_page": 30},
                    headers=headers,
                )
                rate_info = _extract_rate_limit_headers(resp)
                if resp.status_code == 404:
                    error_msg = f"GitHub user '{username}' was not found."
                elif resp.status_code in (403, 429):
                    api_rate_limited = True
                    rate_info["rateLimited"] = True
                    raw_repos = _scrape_profile_repos_html(username, http)
                elif resp.status_code == 200:
                    payload = resp.json()
                    if isinstance(payload, list):
                        raw_repos = payload
                        if use_cache:
                            _PROFILE_REPO_CACHE[cache_key] = (now_mono, list(raw_repos), dict(rate_info))
                else:
                    api_rate_limited = True
                    raw_repos = _scrape_profile_repos_html(username, http)
            except (httpx.HTTPError, ValueError):
                api_rate_limited = True
                raw_repos = _scrape_profile_repos_html(username, http)

        if error_msg:
            return {
                "username": username,
                "totalPublicScanned": 0,
                "nonForkCandidates": 0,
                "matchedCount": 0,
                "results": [],
                "combinedBullets": [],
                "tokenConfigured": bool((settings.github_token or "").strip()),
                "rateLimitStatus": {
                    **rate_info,
                    "cacheHit": cache_hit,
                    "limitTier": "5,000 req/hr (GITHUB_TOKEN)" if (settings.github_token or "").strip() else "60 req/hr (Unauthenticated)",
                },
                "error": error_msg,
            }

        non_fork_repos = [
            r for r in raw_repos if isinstance(r, dict) and not r.get("fork", False) and not r.get("archived", False)
        ]
        non_fork_count = len(non_fork_repos)
        readme_map = _prefetch_candidate_readmes(username, non_fork_repos, jd_skills, jd_title, jd_text, http)
        top_repos = rank_repos_against_jd(
            non_fork_repos,
            jd_title=jd_title,
            jd_skills=jd_skills,
            jd_text=jd_text,
            top_k=max(2, min(3, int(top_k))),
            readme_by_repo=readme_map,
        )

        # Deep-scan ONLY the top 2-3 matched repos using prefetched metadata & README
        extracted_results: List[Dict[str, Any]] = []
        for meta in top_repos:
            repo_url = str(meta.get("html_url") or f"https://github.com/{username}/{meta['name']}")
            res = fetch_github_repo_metrics(repo_url, client=http, prefetched_meta=meta)
            res["relevanceScore"] = meta.get("_relevanceScore", 0.0)
            res["relevanceReason"] = meta.get("_relevanceReason", "")
            if rate_info.get("remaining") is not None and res.get("rateLimitRemaining") is None:
                res["rateLimitRemaining"] = rate_info["remaining"]
            if res.get("rateLimited"):
                api_rate_limited = True
                if res.get("rateLimitResetAt"):
                    rate_info["resetAt"] = res["rateLimitResetAt"]
            extracted_results.append(res)

        bullets = [r["suggestedBullet"] for r in extracted_results if r.get("suggestedBullet") and not r.get("error")]
        warning = ""
        if api_rate_limited:
            reset_hint = f" Resets at {rate_info['resetAt']}." if rate_info.get("resetAt") else ""
            warning = (
                f"GitHub API rate limit triggered during scan.{reset_hint} "
                "Add GITHUB_TOKEN in backend/.env to raise quota from 60 to 5,000 req/hr."
            )

        return {
            "username": username,
            "totalPublicScanned": len(raw_repos),
            "nonForkCandidates": non_fork_count,
            "matchedCount": len(extracted_results),
            "results": extracted_results,
            "combinedBullets": bullets,
            "tokenConfigured": bool((settings.github_token or "").strip()),
            "rateLimitStatus": {
                "rateLimited": api_rate_limited,
                "cacheHit": cache_hit,
                "remaining": rate_info.get("remaining"),
                "resetAt": rate_info.get("resetAt"),
                "limitTier": "5,000 req/hr (GITHUB_TOKEN)" if (settings.github_token or "").strip() else "60 req/hr (Unauthenticated)",
            },
            "warning": warning,
            "error": "" if (extracted_results or not api_rate_limited) else warning,
        }
    finally:
        if own_client:
            http.close()
