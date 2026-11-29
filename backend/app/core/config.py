import secrets
from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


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

    # Authorized Job Source APIs (Phase 3)
    adzuna_app_id: str = ""
    adzuna_app_key: str = ""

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

    # CORS origins for Vite frontend
    cors_origins: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
    ]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
