from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.engines.eligibility import evaluate_backend_eligibility
from app.engines.matching import compute_backend_job_match
from app.models.job import Job
from app.models.prep import QuizQuestionRecord, TopicMasteryRecord
from app.models.studio import AIConversation
from app.models.tracker import Application
from app.models.user import Profile
from app.providers.llm import get_llm_provider


VALID_MENTOR_MODES = ("Learn", "Quiz", "Exam", "Revision", "Weakness", "Interview", "Coding")
VALID_MENTOR_LANGUAGES = ("English", "Hindi", "Hinglish")

MODE_DIRECTIVES: Dict[str, str] = {
    "Learn": "Explain clearly step-by-step with intuition, one concise example, and a quick checkpoint question.",
    "Quiz": "Give 1 interactive practice question with 4 options (A-D), do NOT spoil the answer immediately unless asked, and label it 'AI-Generated Practice (not an official PYQ)'.",
    "Exam": "Frame an IT Officer / technical exam-style timed drill question or strategy note, clearly marking any sample questions as 'AI-Generated Practice (not an official PYQ)'.",
    "Revision": "Provide concise active-recall flashcards (Q -> A) and a rapid revision checklist focused on weak topics.",
    "Weakness": "Diagnose the learner's weakest tracked topic from context, explain the common trap, and prescribe a 15-minute targeted fix.",
    "Interview": "Act as a technical interviewer for the target role: ask a focused question or critique the user's answer with concrete follow-up criteria.",
    "Coding": "Provide a hands-on SQL or Python coding problem with input/output expectations, edge cases, and time/space or index notes.",
}

LANGUAGE_DIRECTIVES: Dict[str, str] = {
    "English": "Respond in clear, encouraging English.",
    "Hindi": "Respond in clear natural Hindi (Devanagari script) while keeping standard CS/SQL technical keywords in English where helpful.",
    "Hinglish": "Respond in natural Hinglish (conversational Hindi written in Roman script mixed with standard technical English terms).",
}


def _load_mentor_context(db: Session, user_id: str) -> Dict[str, Any]:
    profile = db.query(Profile).filter(Profile.user_id == user_id).first()
    skills = [s.skill_name for s in (profile.skills if profile else [])][:12]
    prefs = profile.preferences if profile else None
    target_roles = list((prefs.preferred_roles if prefs else []) or [])[:5]
    if prefs and prefs.gov_interests:
        target_roles = list(dict.fromkeys(target_roles + list(prefs.gov_interests)))[:6]

    degree_label = "MCA Candidate"
    if profile and profile.educations:
        ed = profile.educations[0]
        degree_label = f"{ed.degree} {ed.specialization}".strip() or ed.degree
    elif profile and profile.headline:
        degree_label = profile.headline

    weak_topics = (
        db.query(TopicMasteryRecord)
        .filter(TopicMasteryRecord.user_id == user_id)
        .order_by(TopicMasteryRecord.mastery_score.asc())
        .all()
    )

    apps = (
        db.query(Application)
        .filter(
            Application.user_id == user_id,
            Application.status.in_(["Saved", "To Apply", "Applied", "Assessment", "Interview"]),
        )
        .order_by(Application.updated_at.desc())
        .limit(5)
        .all()
    )
    target_jobs = [f"{a.job_title} at {a.company} ({a.status})" for a in apps]
    if not target_jobs:
        recent_jobs = db.query(Job).order_by(Job.created_at.desc()).limit(3).all()
        target_jobs = [f"{j.title} at {j.organization} ({j.sector})" for j in recent_jobs]

    weak_summaries = [
        (
            f"{t.topic} ({t.mastery_score}% mastery, "
            f"{round((t.correct / max(t.attempted, 1)) * 100)}% accuracy across {t.attempted} attempts, "
            f"avg {t.avg_time_sec}s/q)"
        )
        for t in weak_topics[:4]
    ]

    return {
        "profile": profile,
        "degree_label": degree_label,
        "skills": skills,
        "target_roles": target_roles,
        "weak_topics": weak_topics,
        "weak_summaries": weak_summaries,
        "target_jobs": target_jobs,
    }


def list_mentor_sessions(db: Session, user_id: str, limit: int = 12) -> List[Dict[str, Any]]:
    rows = (
        db.query(AIConversation)
        .filter(AIConversation.user_id == user_id, AIConversation.mode.like("mentor:%"))
        .order_by(AIConversation.updated_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "mode": r.mode.split(":", 1)[1] if ":" in r.mode else "Learn",
            "title": r.title,
            "messageCount": len(r.messages_json or []),
            "updatedAt": r.updated_at.isoformat() if r.updated_at else "",
        }
        for r in rows
    ]


def get_mentor_session(db: Session, user_id: str, session_id: str) -> Optional[Dict[str, Any]]:
    row = (
        db.query(AIConversation)
        .filter(AIConversation.id == session_id, AIConversation.user_id == user_id)
        .first()
    )
    if not row:
        return None
    return {
        "id": row.id,
        "mode": row.mode.split(":", 1)[1] if ":" in row.mode else "Learn",
        "title": row.title,
        "messages": row.messages_json or [],
        "updatedAt": row.updated_at.isoformat() if row.updated_at else "",
    }


def run_study_mentor(
    db: Session,
    user_id: str,
    mode: str,
    language: str,
    message: str,
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    7-mode AI Study Mentor (Learn, Quiz, Exam, Revision, Weakness, Interview, Coding).
    Grounded in Profile skills, TopicMasteryRecord, and active target jobs; persists AIConversation session history.
    """
    norm_mode = mode if mode in VALID_MENTOR_MODES else "Learn"
    norm_lang = language if language in VALID_MENTOR_LANGUAGES else "English"

    ctx_data = _load_mentor_context(db, user_id)
    weak_topics = ctx_data["weak_topics"]
    weakest = weak_topics[0] if weak_topics else None

    convo: Optional[AIConversation] = None
    if session_id:
        convo = (
            db.query(AIConversation)
            .filter(AIConversation.id == session_id, AIConversation.user_id == user_id)
            .first()
        )
    prior_messages: List[Dict[str, Any]] = list(convo.messages_json or []) if convo else []

    history_snippet = ""
    if prior_messages:
        recent_turns = prior_messages[-6:]
        history_snippet = "\nRecent session turns:\n" + "\n".join(
            f"- {m.get('role', 'user').title()}: {str(m.get('text', ''))[:240]}"
            for m in recent_turns
        )

    profile = ctx_data["profile"]
    degree_label = ctx_data["degree_label"]
    ctx_lines = [
        f"Candidate: {profile.full_name if profile else 'Candidate'} ({degree_label})",
        f"Verified Profile Skills: {', '.join(ctx_data['skills']) or 'SQL, Python'}",
        f"Target Roles: {', '.join(ctx_data['target_roles']) or 'Data Analyst, IT Officer'}",
        f"Active Target Jobs/Applications: {'; '.join(ctx_data['target_jobs']) or 'None logged yet'}",
        f"Weakest Tracked Topics: {'; '.join(ctx_data['weak_summaries']) or 'No weak topics logged yet'}",
    ]
    context_block = "\n".join(ctx_lines) + history_snippet

    reply: Optional[str] = None
    used_provider = "deterministic_tutor"

    provider = get_llm_provider()
    if provider.is_configured():
        try:
            sys_prompt = (
                f"You are JobPulse AI Study Mentor operating in {norm_mode} mode. "
                f"{LANGUAGE_DIRECTIVES[norm_lang]} "
                f"{MODE_DIRECTIVES[norm_mode]} "
                "Ground explanations in the candidate's actual skills, weak topics, and target jobs provided in context. "
                "Never claim AI-generated questions are official previous-year questions (PYQs) unless explicitly verified, "
                "and never fabricate official exam dates or URLs."
            )
            res = provider.generate_text(
                f"Candidate DB Context:\n{context_block}\n\nUser Prompt ({norm_mode} · {norm_lang}): {message}",
                system_prompt=sys_prompt,
            )
            if res.text:
                reply = res.text
                used_provider = res.provider
        except Exception:
            reply = None

    if not reply:
        q_sample = db.query(QuizQuestionRecord).first()
        top_job = ctx_data["target_jobs"][0] if ctx_data["target_jobs"] else "Data Analyst / IT Officer"
        skills_preview = ", ".join(ctx_data["skills"][:4]) or "SQL, Python"
        if norm_mode == "Weakness" and weakest:
            reply = (
                f"[Weakness Mode · {norm_lang}] Focusing on your lowest-mastery topic: "
                f"{weakest.topic} ({weakest.mastery_score}% mastery across {weakest.attempted} attempts, "
                f"avg {weakest.avg_time_sec}s/q) for {top_job}. "
                "Step 1: Review core rules and edge cases. Step 2: Solve 3 untimed practice items before timing yourself."
            )
        elif norm_mode in ("Quiz", "Exam") and q_sample:
            opts = " | ".join(f"({i+1}) {o}" for i, o in enumerate(q_sample.options_json or []))
            reply = (
                f"[{norm_mode} Mode · AI-Generated Practice (not an official PYQ) · {norm_lang}] "
                f"Topic: {q_sample.topic}\nQuestion: {q_sample.question_text}\nOptions: {opts}"
            )
        elif norm_mode == "Revision":
            topics_str = ", ".join(t.topic for t in weak_topics[:3]) or "SQL Joins, Normalization, OSI Layers"
            reply = (
                f"[Revision Mode · {norm_lang}] Quick flashcard drill for '{message}' (Skills: {skills_preview}): "
                f"1) Card: Core invariant of {topics_str}. 2) Card: Edge cases in {top_job}. "
                "Complete 2 timed questions after reviewing."
            )
        elif norm_mode == "Interview":
            reply = (
                f"[Interview Mode · AI-Generated Practice · {norm_lang}] Target: {top_job} (Skills: {skills_preview}). "
                f"Prompt for '{message}': Walk through one bottleneck you solved using {skills_preview}, "
                "the exact metric tracked, and how you tested edge cases."
            )
        elif norm_mode == "Coding":
            reply = (
                f"[Coding Mode · AI-Generated Practice · {norm_lang}] Problem for '{message}' ({skills_preview}): "
                "Write a SQL query using DENSE_RANK() partitioned by category to return top-2 items per group, "
                "and note index/complexity trade-offs."
            )
        else:
            if norm_lang == "Hinglish":
                reply = (
                    f"[Learn Mode · Hinglish] '{message}' ko step-by-step samajhte hain (Target: {top_job}): "
                    "1) Pehle basic definition aur intuition clear karo. "
                    "2) Apne core skills ke context me ek chhota table/code example dry-run karo. "
                    "3) Common interview/exam edge cases check karo."
                )
            elif norm_lang == "Hindi":
                reply = (
                    f"[Learn Mode · Hindi] '{message}' को चरण-दर-चरण समझें ({top_job} के लिए): "
                    "1) मूल अवधारणा स्पष्ट करें, 2) एक छोटे उदाहरण का अभ्यास करें, 3) सामान्य त्रुटियों की जांच करें।"
                )
            else:
                reply = (
                    f"[Learn Mode · English] Step-by-step guide for '{message}' (Target: {top_job}; Skills: {skills_preview}): "
                    "1) Clarify the core invariant/rule, 2) Trace a small concrete example, "
                    "3) Test boundary conditions commonly checked in interviews and IT Officer exams."
                )

    new_turns = [
        {"role": "user", "text": message, "mode": norm_mode, "language": norm_lang},
        {"role": "assistant", "text": reply, "mode": norm_mode, "language": norm_lang, "provider": used_provider},
    ]

    if convo is None:
        convo = AIConversation(
            user_id=user_id,
            mode=f"mentor:{norm_mode}",
            title=f"Mentor {norm_mode}: {message[:60]}",
            messages_json=new_turns,
        )
        db.add(convo)
    else:
        convo.mode = f"mentor:{norm_mode}"
        convo.messages_json = prior_messages + new_turns
        flag_modified(convo, "messages_json")

    db.commit()
    db.refresh(convo)

    return {
        "sessionId": convo.id,
        "mode": norm_mode,
        "language": norm_lang,
        "provider": used_provider,
        "reply": reply,
        "provenance": "AI-Generated Practice",
        "contextUsed": {
            "weakTopics": [t.topic for t in weak_topics[:3]],
            "targetJobs": ctx_data["target_jobs"][:3],
            "skillsCount": len(ctx_data["skills"]),
        },
    }


def run_copilot_query(
    db: Session,
    user_id: str,
    profile: Profile,
    query: str,
    context_job_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Tool-grounded AI Career Copilot.
    Queries collected Job records, Match engine, and Eligibility gates directly;
    never invents unverified job listings.
    """
    q = query.strip().lower()
    all_jobs = db.query(Job).order_by(Job.created_at.desc()).all()

    filtered = all_jobs
    if any(k in q for k in ("gov", "ibps", "nic", "ssc", "upsc", "rpsc", "it officer", "mca")):
        filtered = [j for j in all_jobs if j.sector != "Private"]
    elif "intern" in q:
        filtered = [j for j in all_jobs if "intern" in (j.employment_type or "").lower() or "intern" in j.title.lower()]
    elif "remote" in q:
        filtered = [j for j in all_jobs if (j.work_mode or "").lower() == "remote"]
    elif any(k in q for k in ("data", "analyst", "python", "ai", "ml")):
        filtered = [
            j
            for j in all_jobs
            if any(tok in f"{j.title} {j.category} {' '.join(j.required_skills or [])}".lower() for tok in ("data", "analyst", "python", "ai", "ml"))
        ]
    else:
        stop = {"find", "show", "list", "jobs", "job", "roles", "role", "for", "the", "me", "with", "what", "which", "best"}
        tokens = [w for w in q.split() if len(w) >= 3 and w not in stop]
        if tokens:
            filtered = [
                j
                for j in all_jobs
                if any(
                    tok in f"{j.title} {j.company} {j.city} {j.category} {' '.join(j.required_skills or [])}".lower()
                    for tok in tokens
                )
            ]

    # Exclude high-risk postings from recommendations unless asked
    safe_matches = [j for j in filtered if j.trust_risk_level != "High Risk"]

    stop_words = {"find", "show", "list", "jobs", "job", "roles", "role", "for", "the", "me", "with", "what", "which", "best"}
    query_terms = [w for w in q.split() if len(w) >= 2 and w not in stop_words]
    query_phrase = " ".join(query_terms)

    scored: List[Dict[str, Any]] = []
    for j in safe_matches:
        m = compute_backend_job_match(j, profile)
        e = evaluate_backend_eligibility(j, profile)
        title_low = j.title.lower()
        phrase_hit = 1 if (query_phrase and query_phrase in title_low) else 0
        token_hits = sum(1 for t in query_terms if t in title_low)
        scored.append(
            {
                "jobId": j.id,
                "title": j.title,
                "company": j.company,
                "score": m["overallScore"],
                "eligibility": e["status"],
                "applyUrl": j.official_apply_url,
                "_rank": (phrase_hit, token_hits, m["overallScore"]),
            }
        )
    scored.sort(key=lambda x: x["_rank"], reverse=True)

    if context_job_id and any(k in q for k in ("eligible", "fit", "resume", "this job", "compare")):
        ctx_job = db.get(Job, context_job_id)
        if ctx_job:
            m = compute_backend_job_match(ctx_job, profile)
            e = evaluate_backend_eligibility(ctx_job, profile)
            return {
                "cardTitle": f"Context Analysis: {ctx_job.title}",
                "text": f"{m['explanation']} Eligibility gate status: {e['status']}.",
                "bullets": [
                    f"Match score: {m['overallScore']}% (Skills {m['breakdown']['skillsScore']}%, Edu {m['breakdown']['educationScore']}%)",
                    f"Matched skills: {', '.join(m['matchedSkills']) or 'None'}",
                    f"Missing skills: {', '.join(m['missingSkills']) or 'None'}",
                    f"Eligibility note: {e['explanation']}",
                ],
                "provenanceNote": "Grounded in database job record & deterministic profile engines.",
            }

    if not scored:
        return {
            "cardTitle": "No Collected Records Matched",
            "text": f"No collected jobs in the database matched '{query}'. I do not invent listings—try running Discovery on the Jobs page or uploading an official Gov PDF.",
            "bullets": ["Try broader keywords or run Discover / Import URL in Jobs."],
            "provenanceNote": "Zero-fabrication policy: only collected records are returned.",
        }

    return {
        "cardTitle": f"Database Matches ({len(scored)} shown)",
        "text": f"Found {len(safe_matches)} collected record(s) matching '{query}' ranked by your profile alignment:",
        "bullets": [
            f"{item['title']} ({item['company']}) — {item['score']}% alignment · {item['eligibility']}"
            for item in scored[:3]
        ],
        "provenanceNote": "Grounded strictly in collected PostgreSQL/SQLite job records.",
    }
