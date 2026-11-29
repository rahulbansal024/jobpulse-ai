from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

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
                "provenance": "Estimated Preparation Syllabus (Verify official notification PDF annexure)",
            },
            {
                "subject": "Exam Stages",
                "topics": stages or ["Written Examination", "Interview"],
                "provenance": "Official Portal Ref" if stages else "Estimated Preparation Syllabus",
            },
        ]
    elif is_gov:
        syllabus_sections = [
            {
                "subject": "CS Core & Technical Paper (Estimated)",
                "topics": skills or ["DBMS", "SQL", "Computer Networks", "Operating Systems", "Data Structures"],
                "provenance": "Estimated Preparation Syllabus (Verify official notification PDF annexure)",
            },
            {
                "subject": "Aptitude, Reasoning & Exam Stages (Estimated)",
                "topics": ["Quantitative Aptitude", "Logical Reasoning", "Technical Screening / Interview"],
                "provenance": "Estimated Preparation Syllabus",
            },
        ]
    else:
        syllabus_sections = [
            {
                "subject": "Mandatory Role Skills",
                "topics": list(job.required_skills or ["Python", "SQL"]),
                "provenance": "Skill-Based JD Prep (Private Sector)" if job.required_skills else "Estimated Preparation Syllabus (Private Role)",
            },
            {
                "subject": "Preferred & Portfolio Differentiators",
                "topics": list(job.preferred_skills or ["End-to-end Project & Interview Defense"]),
                "provenance": "Skill-Based JD Prep (Private Sector)" if job.preferred_skills else "Estimated Preparation Syllabus (Interview Focus)",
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

    is_gov = job.sector in ("Government", "Banking", "PSU")
    prep_type = "Exam-Based Preparation" if is_gov else "Skill-Based Preparation"

    today = datetime.now(timezone.utc).date()
    plan = StudyPlan(
        user_id=user_id,
        job_id=job.id,
        title=f"Prep Plan ({prep_type}): {job.title}",
        target_date=job.deadline_date or (today + timedelta(days=14)).isoformat(),
        daily_hours=hours,
        roadmap_json={
            "prepType": prep_type,
            "syllabusLabel": "Estimated Preparation Syllabus" if is_gov else "Skill-Based JD Roadmap",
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


def _normalize_question_label(raw_label: str) -> str:
    if raw_label == "Verified PYQ Reference" or raw_label == "Verified PYQ":
        return "Verified PYQ"
    return "AI-Generated Practice"


def grade_quiz_submission(
    db: Session,
    user_id: str,
    answers: Dict[str, int],
    title: str = "Practice Set",
    response_times: Optional[Dict[str, int]] = None,
) -> Dict[str, Any]:
    """Grade quiz answers, persist QuizAttemptRecord, update TopicMasteryRecord & auto-suggest revision tasks."""
    if not answers:
        return {
            "totalQuestions": 0,
            "correctCount": 0,
            "accuracyPct": 0.0,
            "weakTopics": [],
            "suggestedRevisionTasks": [],
            "results": [],
        }

    questions = db.query(QuizQuestionRecord).filter(QuizQuestionRecord.id.in_(list(answers.keys()))).all()
    q_map = {q.id: q for q in questions}

    correct_count = 0
    weak_topics: List[str] = []
    topic_meta: Dict[str, Dict[str, Any]] = {}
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

        raw_sec = (response_times or {}).get(q_id, 45)
        try:
            resp_sec = max(5, min(600, int(raw_sec)))
        except (TypeError, ValueError):
            resp_sec = 45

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
                avg_time_sec=resp_sec,
                mastery_score=0,
                last_revised=today_iso,
            )
            db.add(tm)

        prev_attempted = tm.attempted or 0
        if prev_attempted == 0:
            tm.avg_time_sec = resp_sec
        else:
            tm.avg_time_sec = round(((tm.avg_time_sec * prev_attempted) + resp_sec) / (prev_attempted + 1))

        tm.attempted = prev_attempted + 1
        if is_correct:
            tm.correct += 1
        accuracy_pct = round((tm.correct / max(tm.attempted, 1)) * 100, 1)
        tm.mastery_score = round(accuracy_pct)
        tm.last_revised = today_iso

        if tm.mastery_score < 65 and q.topic not in weak_topics:
            weak_topics.append(q.topic)

        topic_meta[q.topic] = {
            "subject": tm.subject,
            "masteryScore": tm.mastery_score,
            "accuracyPct": accuracy_pct,
            "avgTimeSec": tm.avg_time_sec,
        }

        results.append(
            {
                "questionId": q.id,
                "topic": q.topic,
                "chosenIndex": chosen_idx,
                "correctIndex": q.correct_index,
                "isCorrect": is_correct,
                "responseTimeSec": resp_sec,
                "explanation": q.explanation,
                "sourceLabel": _normalize_question_label(q.source_label),
            }
        )

    # Auto-create adaptive revision StudyTasks for weak topics if not already scheduled
    suggested_tasks: List[Dict[str, Any]] = []
    for topic in weak_topics:
        meta = topic_meta.get(topic, {})
        existing_task = (
            db.query(StudyTask)
            .filter(
                StudyTask.user_id == user_id,
                StudyTask.completed.is_(False),
                StudyTask.title.ilike(f"%{topic}%"),
            )
            .first()
        )
        if not existing_task:
            task = StudyTask(
                user_id=user_id,
                title=f"Adaptive Revision: {topic}",
                subject=meta.get("subject", "Adaptive Revision"),
                target_job_or_exam="Weak Topic Revision Loop",
                scheduled_date=today_iso,
                duration_mins=45,
                completed=False,
                notes=(
                    f"Auto-flagged from quiz performance ({meta.get('masteryScore', 0)}% mastery, "
                    f"avg {meta.get('avgTimeSec', 45)}s/question)."
                ),
            )
            db.add(task)
            db.flush()
            existing_task = task

        suggested_tasks.append(
            {
                "id": existing_task.id,
                "title": existing_task.title,
                "subject": existing_task.subject,
                "scheduledDate": existing_task.scheduled_date,
                "durationMins": existing_task.duration_mins,
                "reason": (
                    f"{meta.get('masteryScore', 0)}% mastery · avg {meta.get('avgTimeSec', 45)}s/q"
                ),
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
        "suggestedRevisionTasks": suggested_tasks,
        "results": results,
    }
