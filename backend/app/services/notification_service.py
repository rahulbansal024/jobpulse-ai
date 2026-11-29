from datetime import date, datetime, timezone
from email.message import EmailMessage
import smtplib
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.engines.matching import compute_backend_job_match
from app.models.job import Job
from app.models.prep import StudyTask, TopicMasteryRecord
from app.models.tracker import Application, CalendarEvent, Notification
from app.models.user import Profile, User


def _days_until(date_str: Optional[str], today: date) -> Optional[int]:
    if not date_str:
        return None
    raw = date_str.strip()[:10]
    try:
        target = datetime.strptime(raw, "%Y-%m-%d").date()
        return (target - today).days
    except ValueError:
        return None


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


def _add_deadline_window_alert(
    db: Session,
    user_id: str,
    label: str,
    date_str: Optional[str],
    note: str,
    target_page: str,
    today: date,
) -> int:
    delta = _days_until(date_str, today)
    if delta is None or delta < 0 or delta > 7:
        return 0
    window_tag = "3-Day Urgent Deadline" if delta <= 3 else "7-Day Upcoming Deadline"
    title = f"{window_tag}: {label}"
    due_phrase = "today" if delta == 0 else f"in {delta} day(s)"
    msg = f"Due {due_phrase} ({date_str}). {note}".strip()
    return 1 if _create_unique_notification(db, user_id, "Deadline", title, msg, target_page) else 0


def generate_user_alerts(db: Session, user: User, reference_date: Optional[date] = None) -> int:
    """
    Generate deduplicated in-app notifications for high matches,
    3-day & 7-day upcoming deadlines (Calendar, Applications, Jobs), weak topics, and follow-ups.
    """
    created = 0
    today = reference_date or datetime.now(timezone.utc).date()
    profile = db.query(Profile).filter(Profile.user_id == user.id).first()
    jobs = (
        db.query(Job)
        .filter(Job.trust_risk_level != "High Risk")
        .order_by(Job.created_at.desc())
        .all()
    )

    if profile:
        for job in jobs[:15]:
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

    # Upcoming 3-day / 7-day job deadlines and exam dates
    for job in jobs[:25]:
        created += _add_deadline_window_alert(
            db,
            user.id,
            f"{job.title} ({job.organization})",
            job.deadline_date,
            f"Verify submission portal ({job.sector}).",
            "gov" if job.sector != "Private" else "jobs",
            today,
        )
        if job.exam_date:
            created += _add_deadline_window_alert(
                db,
                user.id,
                f"{job.title} Exam",
                job.exam_date,
                "Check admit card / exam schedule on official portal.",
                "gov" if job.sector != "Private" else "calendar",
                today,
            )

    # Upcoming 3-day / 7-day calendar events
    events = db.query(CalendarEvent).filter(CalendarEvent.user_id == user.id).all()
    for ev in events:
        if ev.event_type in ("Deadline", "Exam", "Interview", "Admit Card"):
            created += _add_deadline_window_alert(
                db,
                user.id,
                ev.title,
                ev.event_date,
                ev.note or f"{ev.event_type} reminder.",
                "calendar",
                today,
            )

    # Active application deadlines / interview dates within 3 or 7 days
    apps = (
        db.query(Application)
        .filter(
            Application.user_id == user.id,
            Application.status.in_(["Saved", "To Apply", "Applied", "Assessment", "Interview"]),
        )
        .all()
    )
    for app in apps:
        created += _add_deadline_window_alert(
            db,
            user.id,
            f"{app.job_title} ({app.company})",
            app.deadline_date or app.interview_date,
            f"Tracker status: {app.status}.",
            "applications",
            today,
        )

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


def _resolve_recipient(user_email: str, explicit_recipient: Optional[str] = None) -> str:
    settings = get_settings()
    if explicit_recipient and explicit_recipient.strip():
        return explicit_recipient.strip()
    if settings.email_to and settings.email_to.strip():
        return settings.email_to.strip()
    if user_email.endswith(".local") and settings.smtp_user:
        return settings.smtp_user.strip()
    return user_email


def send_email_smtp(
    to_email: str,
    subject: str,
    body: str,
) -> Dict[str, Any]:
    """
    Deliver email over SMTP STARTTLS (supporting Gmail smtp.gmail.com:587 + 16-char App Password).
    Falls back cleanly with status='smtp_not_configured' when credentials are absent.
    """
    settings = get_settings()
    if not (settings.smtp_host and settings.smtp_user and settings.smtp_password):
        return {
            "sent": False,
            "status": "smtp_not_configured",
            "recipient": to_email,
            "message": "SMTP credentials are not configured in backend/.env; using in-app notifications.",
        }

    clean_password = settings.smtp_password.replace(" ", "")
    sender = (
        settings.email_from
        if settings.email_from and not settings.email_from.endswith(".local")
        else settings.smtp_user
    )

    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = sender
        msg["To"] = to_email
        msg.set_content(body)
        with smtplib.SMTP(settings.smtp_host, int(settings.smtp_port), timeout=12) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(settings.smtp_user, clean_password)
            server.send_message(msg)
        return {
            "sent": True,
            "status": "sent",
            "recipient": to_email,
            "message": f"Email sent cleanly via {settings.smtp_host}:{settings.smtp_port} to {to_email}.",
        }
    except Exception as exc:
        return {
            "sent": False,
            "status": f"smtp_error: {exc}",
            "recipient": to_email,
            "message": f"SMTP delivery failed cleanly (in-app notifications unaffected): {exc}",
        }


def build_user_digest(
    db: Session,
    user: User,
    frequency: str = "daily",
    dispatch_email: bool = True,
) -> Dict[str, Any]:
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

    recipient = _resolve_recipient(user.email)
    if dispatch_email:
        smtp_res = send_email_smtp(
            to_email=recipient,
            subject=f"JobPulse AI {frequency.title()} Digest",
            body=summary + "\n\n" + "\n".join(f"- {i}" for i in items),
        )
    else:
        smtp_res = {"status": "skipped", "recipient": recipient}

    return {
        "frequency": frequency,
        "newAlertsGenerated": new_alerts,
        "unreadCount": len(unread_rows),
        "pendingStudyTasks": pending_tasks,
        "summary": summary,
        "items": items,
        "emailStatus": smtp_res["status"],
        "recipient": smtp_res["recipient"],
    }


def send_test_email_or_fallback(
    db: Session,
    user: User,
    recipient_email: Optional[str] = None,
) -> Dict[str, Any]:
    """Attempt sending a test digest email via configured Gmail/SMTP STARTTLS or fall back cleanly in-app."""
    digest = build_user_digest(db, user, frequency="daily", dispatch_email=False)
    target = _resolve_recipient(user.email, recipient_email)

    settings = get_settings()
    smtp_configured = bool(settings.smtp_host and settings.smtp_user and settings.smtp_password)
    if not smtp_configured:
        _create_unique_notification(
            db,
            user.id,
            "Study",
            "In-App Notification Fallback Active",
            "Gmail SMTP is not configured in backend/.env (SMTP_HOST, SMTP_USER, SMTP_PASSWORD); alerts continue via in-app Notification Center.",
            "profile",
        )
        db.commit()
        return {
            "sent": False,
            "smtpConfigured": False,
            "status": "smtp_not_configured",
            "recipient": target,
            "message": "SMTP not configured in backend/.env — fell back cleanly to in-app notifications.",
        }

    res = send_email_smtp(
        to_email=target,
        subject="JobPulse AI — Test Career Digest Notification",
        body=(
            f"Hello,\n\nThis is a test notification from your local JobPulse AI assistant.\n"
            f"{digest['summary']}\n\nTop Alerts:\n"
            + "\n".join(f"- {i}" for i in (digest["items"] or ["No unread alerts right now."]))
        ),
    )
    return {
        "sent": res["sent"],
        "smtpConfigured": True,
        "status": res["status"],
        "recipient": res["recipient"],
        "message": res["message"],
    }
