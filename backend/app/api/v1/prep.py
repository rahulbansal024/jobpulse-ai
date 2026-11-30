from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.seed import create_default_profile_for_user
from app.db.session import get_db
from app.engines.prep import (
    build_job_syllabus_and_resources,
    build_pyq_and_topic_analysis,
    generate_7_day_smart_revision_plan,
    generate_exam_mcqs_for_job,
    generate_study_plan_for_job,
    get_syllabus_checklist_progress,
    grade_quiz_submission,
    run_prep_assistant_chat,
    save_syllabus_checklist_progress,
)
from app.models.job import Job
from app.models.prep import QuizQuestionRecord, Resource, StudyTask, TopicMasteryRecord
from app.models.user import Profile, User

router = APIRouter(tags=["Preparation & Study Planner"])


class StudyTaskCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    subject: str = "General"
    targetJobOrExam: str = "General Prep"
    scheduledDate: str = "2026-12-01"
    durationMins: int = Field(default=60, ge=10, le=360)
    notes: str = ""


class StudyTaskPatch(BaseModel):
    completed: Optional[bool] = None
    notes: Optional[str] = None
    scheduledDate: Optional[str] = None


class GeneratePlanRequest(BaseModel):
    jobId: str
    dailyHours: Optional[int] = Field(default=None, ge=1, le=14)


class QuizSubmitRequest(BaseModel):
    title: str = "Practice Set"
    answers: Dict[str, int]
    responseTimes: Optional[Dict[str, int]] = None


class GenerateMcqRequest(BaseModel):
    jobId: str
    count: int = Field(default=5, ge=1, le=15)
    topicFocus: Optional[str] = None


class SyllabusChecklistPatch(BaseModel):
    completedItems: List[str] = Field(default_factory=list)


class PrepAssistantChatRequest(BaseModel):
    jobId: Optional[str] = None
    language: str = "Simple English"
    message: str = Field(..., min_length=1, max_length=1200)
    history: List[Dict[str, str]] = Field(default_factory=list)


def _serialize_task(t: StudyTask) -> Dict[str, Any]:
    return {
        "id": t.id,
        "title": t.title,
        "subject": t.subject,
        "targetJobOrExam": t.target_job_or_exam,
        "scheduledDate": t.scheduled_date,
        "durationMins": t.duration_mins,
        "completed": t.completed,
        "notes": t.notes,
    }


@router.get("/resources")
def list_resources(
    subject: Optional[str] = Query(default=None),
    free_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    query = db.query(Resource)
    if free_only:
        query = query.filter(Resource.is_free.is_(True))
    if subject and subject != "All":
        query = query.filter(Resource.subject.ilike(f"%{subject}%"))
    rows = query.order_by(Resource.is_free.desc(), Resource.sequence_order.asc()).all()
    return [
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
        for r in rows
    ]


@router.get("/prep/{job_id}")
def get_job_preparation(job_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return build_job_syllabus_and_resources(db, job)


@router.get("/prep/{job_id}/checklist")
def get_job_checklist(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    return {
        "jobId": job_id,
        "completedItems": get_syllabus_checklist_progress(db, current_user.id, job_id),
    }


@router.put("/prep/{job_id}/checklist")
def update_job_checklist(
    job_id: str,
    payload: SyllabusChecklistPatch,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    saved = save_syllabus_checklist_progress(db, current_user.id, job_id, payload.completedItems)
    return {"jobId": job_id, "completedItems": saved}


@router.post("/prep/generate-mcqs")
def generate_prep_mcqs(
    payload: GenerateMcqRequest,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, payload.jobId)
    if not job:
        raise HTTPException(status_code=404, detail="Target job not found.")
    return generate_exam_mcqs_for_job(db, job, count=payload.count, topic_focus=payload.topicFocus)


@router.get("/prep/{job_id}/pyq-analysis")
def get_job_pyq_analysis(job_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Target job not found.")
    return build_pyq_and_topic_analysis(db, job)


@router.post("/prep/{job_id}/smart-revision-plan")
def create_7_day_smart_revision_plan(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Target job not found.")
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile:
        profile = create_default_profile_for_user(db, current_user)
        db.commit()
        db.refresh(profile)
    return generate_7_day_smart_revision_plan(db, current_user.id, profile, job)


@router.post("/prep/assistant-chat")
def prep_assistant_chat(
    payload: PrepAssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, payload.jobId) if payload.jobId else None
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile:
        profile = create_default_profile_for_user(db, current_user)
        db.commit()
        db.refresh(profile)
    return run_prep_assistant_chat(
        db=db,
        profile=profile,
        job=job,
        language=payload.language,
        message=payload.message,
        history=payload.history,
    )


@router.get("/study-tasks")
def list_study_tasks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    rows = (
        db.query(StudyTask)
        .filter(StudyTask.user_id == current_user.id)
        .order_by(StudyTask.scheduled_date.asc())
        .all()
    )
    return [_serialize_task(r) for r in rows]


@router.post("/study-tasks", status_code=status.HTTP_201_CREATED)
def create_study_task(
    payload: StudyTaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    row = StudyTask(
        user_id=current_user.id,
        title=payload.title,
        subject=payload.subject,
        target_job_or_exam=payload.targetJobOrExam,
        scheduled_date=payload.scheduledDate,
        duration_mins=payload.durationMins,
        completed=False,
        notes=payload.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_task(row)


@router.patch("/study-tasks/{task_id}")
def update_study_task(
    task_id: str,
    payload: StudyTaskPatch,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    row = (
        db.query(StudyTask)
        .filter(StudyTask.id == task_id, StudyTask.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Study task not found.")

    if payload.completed is not None:
        row.completed = payload.completed
    if payload.notes is not None:
        row.notes = payload.notes
    if payload.scheduledDate is not None:
        row.scheduled_date = payload.scheduledDate

    db.commit()
    db.refresh(row)
    return _serialize_task(row)


@router.post("/study-plans/generate")
def generate_study_plan(
    payload: GeneratePlanRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, payload.jobId)
    if not job:
        raise HTTPException(status_code=404, detail="Target job not found.")
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile:
        profile = create_default_profile_for_user(db, current_user)
        db.commit()
        db.refresh(profile)
    return generate_study_plan_for_job(db, current_user.id, profile, job, payload.dailyHours)


@router.get("/quizzes/questions")
def list_quiz_questions(
    topic: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    query = db.query(QuizQuestionRecord)
    if topic:
        query = query.filter(QuizQuestionRecord.topic.ilike(f"%{topic}%"))
    rows = query.all()
    return [
        {
            "id": q.id,
            "topic": q.topic,
            "subject": q.subject,
            "sourceLabel": "Verified PYQ" if q.source_label in ("Verified PYQ", "Verified PYQ Reference") else "AI-Generated Practice",
            "sourceNote": q.source_note,
            "difficulty": q.difficulty,
            "question": q.question_text,
            "options": q.options_json or [],
            "correctIndex": q.correct_index,
            "explanation": q.explanation,
        }
        for q in rows
    ]


@router.post("/quizzes/submit")
def submit_quiz(
    payload: QuizSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    return grade_quiz_submission(
        db,
        current_user.id,
        payload.answers,
        payload.title,
        payload.responseTimes,
    )


@router.get("/progress/mastery")
def get_topic_mastery(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    rows = (
        db.query(TopicMasteryRecord)
        .filter(TopicMasteryRecord.user_id == current_user.id)
        .order_by(TopicMasteryRecord.mastery_score.asc())
        .all()
    )
    return [
        {
            "id": r.id,
            "subject": r.subject,
            "topic": r.topic,
            "attempted": r.attempted,
            "correct": r.correct,
            "accuracyPct": round((r.correct / max(r.attempted, 1)) * 100, 1),
            "avgTimeSec": r.avg_time_sec,
            "masteryScore": r.mastery_score,
            "needsRevision": r.mastery_score < 65,
            "lastRevised": r.last_revised,
        }
        for r in rows
    ]
