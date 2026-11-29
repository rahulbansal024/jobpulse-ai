from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.logging import logger
from app.core.rate_limit import SecurityAndRateLimitMiddleware
from app.db.base import Base
from app.db.seed import seed_initial_data
from app.db.session import SessionLocal, engine
from app.workers.scheduler import start_scheduler, stop_scheduler
import app.models  # noqa: F401


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize schema in dev mode, seed baseline demo data, and manage background scheduler."""
    settings = get_settings()
    logger.info("Starting %s in %s mode", settings.app_name, settings.app_env)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_initial_data(db)
    if settings.enable_scheduler:
        start_scheduler()
    yield
    stop_scheduler()
    logger.info("Shutting down %s", settings.app_name)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="JobPulse AI REST API",
        lifespan=lifespan,
    )

    app.add_middleware(SecurityAndRateLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health", tags=["System"])
    def health():
        return {"status": "ok", "version": "1.0.0"}

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
