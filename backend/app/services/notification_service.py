from email.message import EmailMessage
import smtplib
from typing import Any, Dict, List
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.engines.matching import compute_backend_job_match
from app.models.job import Job
from app.models.prep import StudyTask, TopicMasteryRecord
from app.models.tracker import Application, CalendarEvent, Notification
from app.models.user import Profile, User


def _create_unique_notification(
    db: Session,
    user_id: str,
    category: str,
    title: str,
    message: str,
    target_page: str,
) -> bool:
    """Insert a notification only if an identical title does not already exist for the user."""
    exists = (
        db.query(Notification)
        .filter(Notification.user_id == user_id, Notification.title == title)
        .first()
    )
    if exists:
        return False
    db.add(
        Notification(
            user_id=user_id,
            category=category,
            title=title,
            message=message,
            target_page=target_page,
            is_read=False,
        )
    )
    return True


def generate_user_alerts(db: Session, user: User) -> int:
    """Generate deduplicated in-app notifications for high matches, deadlines, study tasks, and follow-ups."""
    created = 0
    profile = db.query(Profile).filter(Profile.user_id == user.id).first()
    jobs = db.query(Job).filter(Job.trust_risk_level != "High Risk").all()

    if profile:
        for job in jobs[:10]:
            m = compute_backend_job_match(job, profile)
            if m["overallScore"] >= 80:
                if _create_unique_notification(
                    db,
                    user.id,
                    "Match",
                    f"High Match ({m['overallScore']}%): {job.title}",
                    f"{job.company} ({job.work_mode}) aligns strongly with your skills.",
                    "jobs",
                ):
                    created += 1

    # Upcoming deadlines / calendar events
    events = db.query(CalendarEvent).filter(CalendarEvent.user_id == user.id).all()
    for ev in events[:5]:
        if ev.event_type in ("Deadline", "Exam", "Interview"):
            if _create_unique_notification(
                db,
                user.id,
                "Deadline",
                f"Upcoming {ev.event_type}: {ev.title}",
                f"Scheduled date: {ev.event_date}. {ev.note}",
                "calendar",
            ):
                created += 1

    # Weak topic revision reminder
    weak = (
        db.query(TopicMasteryRecord)
        .filter(TopicMasteryRecord.user_id == user.id, TopicMasteryRecord.mastery_score < 65)
        .order_by(TopicMasteryRecord.mastery_score.asc())
        .first()
    )
    if weak:
        if _create_unique_notification(
            db,
            user.id,
            "Study",
            f"Weak Topic Alert: {weak.topic} ({weak.mastery_score}% mastery)",
            "Recommended 20-minute revision sprint in Study Mentor.",
            "mentor",
        ):
            created += 1

    # Pending application follow-up
    pending_apps = (
        db.query(Application)
        .filter(Application.user_id == user.id, Application.status == "Applied")
        .count()
    )
    if pending_apps > 0:
        if _create_unique_notification(
            db,
            user.id,
            "Application",
            f"Application Follow-up Check ({pending_apps} active)",
            "Review submitted applications and follow-up dates in your Kanban tracker.",
            "applications",
        ):
            created += 1

    db.commit()
    return created


def build_user_digest(db: Session, user: User, frequency: str = "daily") -> Dict[str, Any]:
    """Compile a structured daily/weekly career digest and dispatch SMTP email only when configured."""
    new_alerts = generate_user_alerts(db, user)
    pending_tasks = (
        db.query(StudyTask)
        .filter(StudyTask.user_id == user.id, StudyTask.completed.is_(False))
        .count()
    )
    unread_rows = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .order_by(Notification.created_at.desc())
        .limit(8)
        .all()
    )

    items: List[str] = [f"[{n.category}] {n.title}" for n in unread_rows]
    summary = (
        f"JobPulse AI {frequency.title()} Digest for {user.email}: "
        f"{len(unread_rows)} unread alert(s), {pending_tasks} pending study task(s)."
    )

    settings = get_settings()
    email_status = "smtp_not_configured"
    if settings.smtp_host and settings.smtp_user and settings.smtp_password:
        try:
            msg = EmailMessage()
            msg["Subject"] = f"JobPulse AI {frequency.title()} Digest"
            msg["From"] = settings.email_from
            msg["To"] = user.email
            msg.set_content(summary + "\n\n" + "\n".join(f"- {i}" for i in items))
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                server.starttls()
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
            email_status = "sent"
        except Exception as exc:
            email_status = f"smtp_error: {exc}"

    return {
        "frequency": frequency,
        "newAlertsGenerated": new_alerts,
        "unreadCount": len(unread_rows),
        "pendingStudyTasks": pending_tasks,
        "summary": summary,
        "items": items,
        "emailStatus": email_status,
    }
