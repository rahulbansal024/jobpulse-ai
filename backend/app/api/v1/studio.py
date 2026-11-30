from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.core.security import get_current_user
from app.db.seed import create_default_profile_for_user
from app.db.session import get_db
from app.engines.interview import (
    draft_cover_letter,
    evaluate_interview_answer,
    evaluate_voice_coach_answer,
    generate_interview_pack,
    get_voice_coach_question,
    process_mock_turn,
    start_mock_interview,
)
from app.engines.mentor_copilot import (
    get_mentor_session,
    list_mentor_sessions,
    run_copilot_query,
    run_study_mentor,
)
from app.engines.resume_studio import (
    analyze_resume_against_job,
    export_markdown_to_docx_bytes,
    parse_resume_bytes,
)
from app.models.job import Job
from app.models.studio import InterviewSession, ResumeAnalysis, ResumeFile
from app.models.user import Profile, User
from app.services.github_extractor import (
    extract_multiple_github_repos,
    match_github_profile_to_jd,
)

router = APIRouter(tags=["Study Mentor, Copilot, Resume & Interview"])


class MentorChatRequest(BaseModel):
    mode: str = "Learn"
    language: str = "English"
    message: str = Field(..., min_length=1, max_length=1000)
    sessionId: Optional[str] = None


class CopilotChatRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1000)
    contextJobId: Optional[str] = None


class ResumeAnalyzeRequest(BaseModel):
    resumeId: Optional[str] = None
    resumeText: Optional[str] = None
    jobId: Optional[str] = None
    verifiedGithubBullets: Optional[List[str]] = None


class GitHubExtractRequest(BaseModel):
    urls: List[str] = Field(..., min_length=1, max_length=10)


class GitHubProfileMatchRequest(BaseModel):
    github_username: Optional[str] = None
    githubUsername: Optional[str] = None
    job_id: Optional[str] = None
    jobId: Optional[str] = None
    jd_text: Optional[str] = None
    jdText: Optional[str] = None
    top_k: int = Field(default=3, ge=2, le=3)
    topK: Optional[int] = Field(default=None, ge=2, le=3)


class InterviewGenerateRequest(BaseModel):
    jobId: str


class InterviewFeedbackRequest(BaseModel):
    question: str
    answer: str


class CoverLetterRequest(BaseModel):
    jobId: str


class MockInterviewStartRequest(BaseModel):
    jobId: str
    roundType: str = "Mixed"


class MockInterviewTurnRequest(BaseModel):
    sessionId: str
    answer: str = ""
    finishEarly: bool = False


class VoiceCoachQuestionRequest(BaseModel):
    mode: str = "HR & Introduction"
    jobId: Optional[str] = None
    questionIndex: int = 0


class VoiceCoachEvaluateRequest(BaseModel):
    mode: str = "HR & Introduction"
    question: str
    transcript: str = Field(..., min_length=1, max_length=3000)
    jobId: Optional[str] = None


def _get_profile(db: Session, user: User) -> Profile:
    profile = db.query(Profile).filter(Profile.user_id == user.id).first()
    if not profile:
        profile = create_default_profile_for_user(db, user)
        db.commit()
        db.refresh(profile)
    return profile


@router.post("/mentor/chat")
def mentor_chat(
    payload: MentorChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    return run_study_mentor(
        db=db,
        user_id=current_user.id,
        mode=payload.mode,
        language=payload.language,
        message=payload.message,
        session_id=payload.sessionId,
    )


@router.get("/mentor/sessions")
def mentor_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    return {"sessions": list_mentor_sessions(db, current_user.id)}


@router.get("/mentor/sessions/{session_id}")
def mentor_session_detail(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    detail = get_mentor_session(db, current_user.id, session_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Mentor session not found.")
    return detail


@router.post("/copilot/chat")
def copilot_chat(
    payload: CopilotChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    profile = _get_profile(db, current_user)
    return run_copilot_query(
        db=db,
        user_id=current_user.id,
        profile=profile,
        query=payload.query,
        context_job_id=payload.contextJobId,
    )


@router.post("/resumes/upload")
async def upload_resume(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    data = await file.read()
    if not data or len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Resume file is empty or exceeds 10 MB.")
    filename = file.filename or "resume.txt"
    try:
        parsed_text = parse_resume_bytes(data, filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse resume: {exc}") from exc

    rec = ResumeFile(
        user_id=current_user.id,
        filename=filename,
        mime_type=file.content_type or "application/octet-stream",
        parsed_text=parsed_text,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    ext = filename.rsplit(".", 1)[-1].upper() if "." in filename else "TXT"
    return {
        "id": rec.id,
        "filename": rec.filename,
        "format": ext,
        "charCount": len(parsed_text),
        "wordCount": len(parsed_text.split()),
        "parsedText": parsed_text,
    }


@router.post("/resumes/analyze")
def analyze_resume(
    payload: ResumeAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    profile = _get_profile(db, current_user)
    resume_file: ResumeFile | None = None

    if payload.resumeId:
        resume_file = (
            db.query(ResumeFile)
            .filter(ResumeFile.id == payload.resumeId, ResumeFile.user_id == current_user.id)
            .first()
        )
        if not resume_file:
            raise HTTPException(status_code=404, detail="Resume file not found.")
        text = payload.resumeText or resume_file.parsed_text
    else:
        text = (payload.resumeText or "").strip()
        if not text:
            raise HTTPException(status_code=400, detail="Provide resumeText or resumeId.")
        resume_file = ResumeFile(
            user_id=current_user.id,
            filename="pasted_resume.txt",
            mime_type="text/plain",
            parsed_text=text,
        )
        db.add(resume_file)
        db.flush()

    job = db.get(Job, payload.jobId) if payload.jobId else None
    result = analyze_resume_against_job(
        text,
        profile,
        job,
        extra_project_bullets=payload.verifiedGithubBullets,
    )

    analysis = ResumeAnalysis(
        resume_id=resume_file.id,
        job_id=job.id if job else None,
        ats_score=result["atsScore"],
        keyword_coverage=result["keywordCoverage"],
        missing_keywords=result["missingKeywords"],
        suggestions_json=result["suggestions"],
        tailored_draft_md=result["tailoredDraftMd"],
    )
    db.add(analysis)
    db.commit()

    return {"resumeId": resume_file.id, "analysisId": analysis.id, **result}


@router.post("/resume/github-extract")
def extract_github_project_metrics(
    payload: GitHubExtractRequest,
    _current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Extract strictly verified GitHub repository metrics (zero fabrication, rate-limit safe)."""
    return extract_multiple_github_repos(payload.urls)


@router.post("/resume/github-match-profile")
def match_github_profile_projects(
    payload: GitHubProfileMatchRequest,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Scan a public GitHub profile in 1 API call, rank non-fork repos against target JD metadata,
    and extract verified metrics ONLY from the top 2-3 matched repos.
    """
    username = (payload.github_username or payload.githubUsername or "").strip()
    if not username:
        raise HTTPException(status_code=400, detail="Provide github_username or profile URL.")

    job_id = payload.job_id or payload.jobId
    jd_title = ""
    jd_skills: List[str] = []
    jd_extra = payload.jd_text or payload.jdText or ""

    if job_id:
        job = db.get(Job, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Target job not found.")
        jd_title = job.title
        jd_skills = list(dict.fromkeys([*(job.required_skills or []), *(job.preferred_skills or [])]))
        if not jd_extra:
            jd_extra = f"{job.description or ''} {' '.join(job.responsibilities or [])}"

    k = payload.topK if payload.topK is not None else payload.top_k
    return match_github_profile_to_jd(
        username_or_url=username,
        jd_title=jd_title,
        jd_skills=jd_skills,
        jd_text=jd_extra,
        top_k=k,
    )


@router.get("/resumes/{resume_id}/export")
def export_resume(
    resume_id: str,
    format: str = Query(default="docx", pattern="^(docx|md)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(ResumeFile)
        .filter(ResumeFile.id == resume_id, ResumeFile.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    latest_analysis = (
        db.query(ResumeAnalysis)
        .filter(ResumeAnalysis.resume_id == resume.id)
        .order_by(ResumeAnalysis.created_at.desc())
        .first()
    )
    content_md = (
        latest_analysis.tailored_draft_md
        if latest_analysis and latest_analysis.tailored_draft_md
        else resume.parsed_text
    )

    if format == "md":
        return Response(
            content=content_md.encode("utf-8"),
            media_type="text/markdown",
            headers={"Content-Disposition": 'attachment; filename="JobPulse_Resume.md"'},
        )

    docx_bytes = export_markdown_to_docx_bytes(content_md)
    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": 'attachment; filename="JobPulse_ATS_Resume.docx"'},
    )


@router.post("/interviews/generate")
def generate_interview(
    payload: InterviewGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, payload.jobId)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    profile = _get_profile(db, current_user)
    pack = generate_interview_pack(job, profile)

    session = InterviewSession(
        user_id=current_user.id,
        job_id=job.id,
        role_title=job.title,
        questions_json=pack["questions"],
    )
    db.add(session)
    db.commit()
    return {"sessionId": session.id, **pack}


@router.post("/interviews/feedback")
def interview_feedback(
    payload: InterviewFeedbackRequest,
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return evaluate_interview_answer(payload.question, payload.answer)


@router.post("/interviews/mock/start")
def start_mock_interview_endpoint(
    payload: MockInterviewStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, payload.jobId)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    profile = _get_profile(db, current_user)
    state = start_mock_interview(job, profile, payload.roundType)

    session = InterviewSession(
        user_id=current_user.id,
        job_id=job.id,
        role_title=job.title,
        questions_json=[state],
        feedback_json=[],
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    first_turn = state["turns"][0]
    return {
        "sessionId": session.id,
        "roleTitle": job.title,
        "company": job.company,
        "roundType": state["roundType"],
        "turnNumber": state["currentTurn"],
        "totalTurns": state["totalTurns"],
        "isCompleted": False,
        "interviewerMessage": first_turn["text"],
        "category": first_turn["category"],
        "turns": state["turns"],
        "provenance": "AI-Generated Practice (Multi-Turn Mock Interview — not claimed as company-specific leaks)",
    }


@router.post("/interviews/mock/turn")
def mock_interview_turn_endpoint(
    payload: MockInterviewTurnRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    session = (
        db.query(InterviewSession)
        .filter(InterviewSession.id == payload.sessionId, InterviewSession.user_id == current_user.id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Mock interview session not found.")

    state = dict((session.questions_json or [{}])[0]) if isinstance(session.questions_json, list) and session.questions_json else {}
    if state.get("isCompleted"):
        return {
            "sessionId": session.id,
            "turnNumber": state.get("currentTurn", 4),
            "totalTurns": state.get("totalTurns", 4),
            "isCompleted": True,
            "turns": state.get("turns", []),
            "finalFeedback": (session.feedback_json or [None])[0],
        }

    if not payload.finishEarly and not (payload.answer or "").strip():
        raise HTTPException(status_code=400, detail="Provide an answer or set finishEarly=true.")

    job = db.get(Job, session.job_id) if session.job_id else None
    profile = _get_profile(db, current_user)
    outcome = process_mock_turn(state, payload.answer, job, profile, finish_early=payload.finishEarly)

    session.questions_json = [outcome["state"]]
    flag_modified(session, "questions_json")
    if outcome["finalFeedback"]:
        session.feedback_json = [outcome["finalFeedback"]]
        flag_modified(session, "feedback_json")

    db.commit()

    return {
        "sessionId": session.id,
        "coachNote": outcome["coachNote"],
        "nextQuestion": outcome["nextQuestion"],
        "nextCategory": outcome["nextCategory"],
        "turnNumber": outcome["turnNumber"],
        "totalTurns": outcome["totalTurns"],
        "isCompleted": outcome["isCompleted"],
        "turns": outcome["turns"],
        "finalFeedback": outcome["finalFeedback"],
    }


@router.post("/interviews/voice-coach/question")
def voice_coach_question(
    payload: VoiceCoachQuestionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, payload.jobId) if payload.jobId else None
    profile = _get_profile(db, current_user)
    return get_voice_coach_question(payload.mode, profile, job, payload.questionIndex)


@router.post("/interviews/voice-coach/evaluate")
def voice_coach_evaluate(
    payload: VoiceCoachEvaluateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    job = db.get(Job, payload.jobId) if payload.jobId else None
    profile = _get_profile(db, current_user)
    return evaluate_voice_coach_answer(
        mode=payload.mode,
        question=payload.question,
        transcript=payload.transcript,
        profile=profile,
        job=job,
    )


@router.post("/applications/cover-letter")
def prepare_cover_letter(
    payload: CoverLetterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    job = db.get(Job, payload.jobId)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    profile = _get_profile(db, current_user)
    return draft_cover_letter(job, profile)
