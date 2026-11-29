from typing import Any, Dict, List
from apscheduler.schedulers.background import BackgroundScheduler

from app.core.logging import logger
from app.db.session import SessionLocal
from app.models.user import User
from app.services.discovery_service import run_discovery_pipeline
from app.services.notification_service import generate_user_alerts

scheduler = BackgroundScheduler()


def _scheduled_discovery_job() -> None:
    try:
        with SessionLocal() as db:
            # Protect Adzuna 25-call quota: scheduled runs exclude quota-limited sources
            res = run_discovery_pipeline(
                db,
                query="data analyst",
                limit_per_source=5,
                include_quota_sources=False,
            )
            logger.info(
                "Scheduled discovery completed (quota-protected): %d inserted, %d merged",
                res["total_inserted"],
                res["total_merged"],
            )
    except Exception as exc:
        logger.warning("Scheduled discovery failed cleanly: %s", exc)


def _scheduled_alert_job() -> None:
    try:
        with SessionLocal() as db:
            users = db.query(User).filter(User.is_active.is_(True)).all()
            total = sum(generate_user_alerts(db, u) for u in users)
            logger.info("Scheduled alert check generated %d new notifications", total)
    except Exception as exc:
        logger.warning("Scheduled alert check failed cleanly: %s", exc)


def start_scheduler() -> None:
    if scheduler.running:
        return
    scheduler.add_job(
        _scheduled_discovery_job,
        "interval",
        hours=6,
        id="periodic_job_discovery",
        replace_existing=True,
    )
    scheduler.add_job(
        _scheduled_alert_job,
        "interval",
        hours=12,
        id="periodic_deadline_alerts",
        replace_existing=True,
    )
    scheduler.start()
    logger.info("APScheduler started with 2 background automation jobs.")


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
        logger.info("APScheduler stopped cleanly.")


def get_scheduler_status() -> Dict[str, Any]:
    jobs: List[Dict[str, Any]] = []
    for job in scheduler.get_jobs():
        jobs.append(
            {
                "id": job.id,
                "nextRun": job.next_run_time.isoformat() if job.next_run_time else None,
                "trigger": str(job.trigger),
            }
        )
    return {
        "running": scheduler.running,
        "quotaProtected": True,
        "quotaProtectedSources": ["Adzuna India"],
        "jobs": jobs,
    }
