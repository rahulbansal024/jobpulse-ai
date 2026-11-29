import json
import secrets
from functools import lru_cache
from typing import Any, List
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_database_url(raw_url: str) -> str:
    """
    Normalize local SQLite and production PostgreSQL (Supabase/Render) connection strings.
    - Rewrites postgres:// and postgresql:// to postgresql+psycopg:// for psycopg v3.
    - Appends sslmode=require for remote PostgreSQL hosts when sslmode is not already specified.
    """
    url = (raw_url or "").strip()
    if not url or url.startswith("sqlite"):
        return url or "sqlite:///./jobpulse_dev.db"

    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]

    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme.startswith("postgresql") and host and host not in ("localhost", "127.0.0.1", "postgres", "db"):
        query_items = dict(parse_qsl(parsed.query, keep_blank_values=True))
        if "sslmode" not in query_items:
            query_items["sslmode"] = "require"
            url = urlunparse(parsed._replace(query=urlencode(query_items)))
    return url


class Settings(BaseSettings):
    """Application settings loaded strictly from environment variables."""

    app_name: str = "JobPulse AI API"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"

    # Security: always override SECRET_KEY in production via .env
    secret_key: str = secrets.token_urlsafe(32)
    access_token_expire_minutes: int = 120
    jwt_algorithm: str = "HS256"

    # Primary DB: PostgreSQL in production; SQLite dev fallback when local Postgres isn't running
    database_url: str = "sqlite:///./jobpulse_dev.db"

    # Authorized Job Source & GitHub APIs
    adzuna_app_id: str = ""
    adzuna_app_key: str = ""
    github_token: str = ""

    # Configurable LLM Provider Abstraction (Phase 4)
    llm_provider: str = "gemini"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-flash-lite-latest"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.1"

    # Automation, Rate Limiting & Notifications (Phase 9-10)
    enable_scheduler: bool = True
    rate_limit_per_minute: int = 180
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = "noreply@jobpulse.local"
    email_to: str = ""

    # CORS origins for Vite frontend (accepts JSON array or comma-separated URLs)
    cors_origins: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
    ]

    @field_validator("database_url", mode="after")
    @classmethod
    def _normalize_db_url(cls, val: str) -> str:
        return normalize_database_url(val)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, val: Any) -> List[str]:
        if isinstance(val, str):
            raw = val.strip()
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        return [str(o).strip().rstrip("/") for o in parsed if str(o).strip()]
                except ValueError:
                    pass
            return [part.strip().rstrip("/") for part in raw.split(",") if part.strip()]
        if isinstance(val, list):
            return [str(o).strip().rstrip("/") for o in val if str(o).strip()]
        return ["http://localhost:5173"]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
