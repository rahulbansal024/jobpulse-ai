from fastapi import APIRouter

from app.api.v1 import (
    auth,
    automation,
    discovery,
    gov,
    intelligence,
    jobs,
    prep,
    profile,
    studio,
    tracker,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(profile.router)
api_router.include_router(jobs.router)
api_router.include_router(discovery.router)
api_router.include_router(intelligence.router)
api_router.include_router(gov.router)
api_router.include_router(prep.router)
api_router.include_router(studio.router)
api_router.include_router(automation.router)
api_router.include_router(tracker.router)
