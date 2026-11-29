from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models.job import Job
from app.models.prep import (
    QuizAttemptRecord,
    QuizQuestionRecord,
    Resource,
    StudyPlan,
    StudyTask,
    TopicMasteryRecord,
)
from app.models.user import Profile


def build_job_syllabus_and_resources(db: Session, job: Job) -> Dict[str, Any]:
    """
    Build reusable syllabus & topic-specific resource recommendations for a job/exam.
    Distinguishes government exam patterns from private skill-based preparation,
    and never fabricates official syllabus claims.
    """
    is_gov = job.sector != "Private"
    skills = list(job.required_skills or []) + list(job.preferred_skills or [])

    if is_gov and job.gov_notification:
        stages = job.gov_notification.exam_stages or job.gov_notification.selection_process or []
        syllabus_sections = [
            {
                "subject": "Core Technical / Professional Knowledge",
                "topics": skills or ["DBMS", "SQL", "Computer Networks", "Operating Systems"],
                "provenance": "Estimated Prep Syllabus (Verify official notification PDF annexure)",
            },
            {
                "subject": "Exam Stages",
                "topics": stages or ["Written Examination", "Interview"],
                "provenance": "Official Portal Ref" if stages else "Estimated Prep Syllabus",
            },
        ]
    else:
        syllabus_sections = [
            {
                "subject": "Mandatory Role Skills",
                "topics": list(job.required_skills or ["Python", "SQL"]),
                "provenance": "Skill-Based JD Prep (Private Sector)",
            },
            {
                "subject": "Preferred & Portfolio Differentiators",
                "topics": list(job.preferred_skills or ["End-to-end Project & Interview Defense"]),
                "provenance": "Skill-Based JD Prep (Private Sector)",
            },
        ]

    # Match relevant verified free-first resources
    all_res = db.query(Resource).order_by(Resource.is_free.desc(), Resource.sequence_order.asc()).all()
    matched_res = []
    skill_tokens = {s.lower() for s in skills}
    for r in all_res:
        hay = f"{r.title} {r.topic} {r.subject}".lower()
        if any(tok in hay for tok in skill_tokens) or not skill_tokens:
            matched_res.append(r)

    if not matched_res:
        matched_res = all_res[:4]

    return {
        "jobId": job.id,
        "title": job.title,
        "prepType": "Exam-Based Preparation" if is_gov else "Skill-Based Preparation",
        "syllabusSections": syllabus_sections,
        "recommendedResources": [
            {
                "id": r.id,
                "title": r.title,
                "provider": r.provider,
                "topic": r.topic,
                "subject": r.subject,
                "url": r.url,
                "resourceType": r.resource_type,
                "isFree": r.is_free,
                "verificationStatus": r.verification_status,
                "difficulty": r.difficulty,
                "sequenceOrder": r.sequence_order,
                "language": r.language,
                "description": r.description,
            }
            for r in matched_res
        ],
    }


def generate_study_plan_for_job(
    db: Session,
    user_id: str,
    profile: Profile,
    job: Job,
    daily_hours: int | None = None,
) -> Dict[str, Any]:
    """Generate and persist a personalized daily/weekly study plan & tasks."""
    hours = daily_hours or profile.daily_study_hours or 4
    weak_rows = (
        db.query(TopicMasteryRecord)
        .filter(TopicMasteryRecord.user_id == user_id, TopicMasteryRecord.mastery_score < 65)
        .all()
    )
    weak_topics = [w.topic for w in weak_rows]

    user_skills_lower = {s.skill_name.lower() for s in profile.skills}
    missing_skills = [sk for sk in (job.required_skills or []) if sk.lower() not in user_skills_lower]

    priority_topics = weak_topics + missing_skills + [
        sk for sk in (job.required_skills or []) if sk not in missing_skills
    ]
    priority_topics = list(dict.fromkeys(priority_topics))[:5] or ["Core Technical Revision", "Mock Practice"]

    today = datetime.now(timezone.utc).date()
    plan = StudyPlan(
        user_id=user_id,
        job_id=job.id,
        title=f"Prep Plan: {job.title}",
        target_date=job.deadline_date or (today + timedelta(days=14)).isoformat(),
        daily_hours=hours,
        roadmap_json={
            "priorityTopics": priority_topics,
            "weakFocus": weak_topics,
            "skillGaps": missing_skills,
            "revisionCadence": "Every 3rd day spaced revision + 1 timed practice set",
        },
    )
    db.add(plan)
    db.flush()

    created_tasks: List[StudyTask] = []
    mins_per_task = max(45, min(120, hours * 20))
    for idx, topic in enumerate(priority_topics):
        sched = (today + timedelta(days=idx)).isoformat()
        t = StudyTask(
            study_plan_id=plan.id,
            user_id=user_id,
            title=f"{topic} — Concept Review & Practice",
            subject=job.category or "Preparation",
            target_job_or_exam=job.title,
            scheduled_date=sched,
            duration_mins=mins_per_task,
            completed=False,
            notes="Prioritized from adaptive weakness/skill-gap analysis.",
        )
        db.add(t)
        created_tasks.append(t)

    db.commit()
    for t in created_tasks:
        db.refresh(t)

    return {
        "planId": plan.id,
        "title": plan.title,
        "dailyHours": plan.daily_hours,
        "roadmap": plan.roadmap_json,
        "tasksCreated": len(created_tasks),
    }


def grade_quiz_submission(
    db: Session,
    user_id: str,
    answers: Dict[str, int],
    title: str = "Practice Set",
) -> Dict[str, Any]:
    """Grade quiz answers, persist QuizAttemptRecord, and adaptively update TopicMasteryRecord."""
    if not answers:
        return {"totalQuestions": 0, "correctCount": 0, "accuracyPct": 0.0, "weakTopics": [], "results": []}

    questions = db.query(QuizQuestionRecord).filter(QuizQuestionRecord.id.in_(list(answers.keys()))).all()
    q_map = {q.id: q for q in questions}

    correct_count = 0
    weak_topics: List[str] = []
    results = []
    today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    for q_id, chosen_idx in answers.items():
        q = q_map.get(q_id)
        if not q:
            continue
        is_correct = chosen_idx == q.correct_index
        if is_correct:
            correct_count += 1
        elif q.topic not in weak_topics:
            weak_topics.append(q.topic)

        # Update adaptive TopicMasteryRecord
        tm = (
            db.query(TopicMasteryRecord)
            .filter(TopicMasteryRecord.user_id == user_id, TopicMasteryRecord.topic == q.topic)
            .first()
        )
        if not tm:
            tm = TopicMasteryRecord(
                user_id=user_id,
                subject=q.subject,
                topic=q.topic,
                attempted=0,
                correct=0,
                avg_time_sec=45,
                mastery_score=0,
                last_revised=today_iso,
            )
            db.add(tm)
        tm.attempted += 1
        if is_correct:
            tm.correct += 1
        tm.mastery_score = round((tm.correct / max(tm.attempted, 1)) * 100)
        tm.last_revised = today_iso

        results.append(
            {
                "questionId": q.id,
                "topic": q.topic,
                "chosenIndex": chosen_idx,
                "correctIndex": q.correct_index,
                "isCorrect": is_correct,
                "explanation": q.explanation,
                "sourceLabel": q.source_label,
            }
        )

    total = len(results)
    accuracy = round((correct_count / max(total, 1)) * 100, 1)
    attempt = QuizAttemptRecord(
        user_id=user_id,
        title=title,
        total_questions=total,
        correct_count=correct_count,
        accuracy_pct=accuracy,
        weak_topics=weak_topics,
    )
    db.add(attempt)
    db.commit()

    return {
        "attemptId": attempt.id,
        "totalQuestions": total,
        "correctCount": correct_count,
        "accuracyPct": accuracy,
        "weakTopics": weak_topics,
        "results": results,
    }
