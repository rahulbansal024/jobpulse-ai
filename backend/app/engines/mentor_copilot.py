from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.engines.eligibility import evaluate_backend_eligibility
from app.engines.matching import compute_backend_job_match
from app.models.job import Job
from app.models.prep import QuizQuestionRecord, TopicMasteryRecord
from app.models.studio import AIConversation
from app.models.user import Profile
from app.providers.llm import get_llm_provider


def run_study_mentor(
    db: Session,
    user_id: str,
    mode: str,
    language: str,
    message: str,
) -> Dict[str, Any]:
    """
    7-mode AI Study Mentor (Learn, Quiz, Exam, Revision, Weakness, Interview, Coding).
    Uses configured LLM when available; otherwise provides deterministic adaptive tutoring
    grounded in TopicMasteryRecord & QuizQuestionRecord without mislabeling practice as PYQs.
    """
    weak_topics = (
        db.query(TopicMasteryRecord)
        .filter(TopicMasteryRecord.user_id == user_id)
        .order_by(TopicMasteryRecord.mastery_score.asc())
        .all()
    )
    weakest = weak_topics[0] if weak_topics else None

    provider = get_llm_provider()
    if provider.is_configured():
        try:
            sys_prompt = (
                f"You are JobPulse AI Study Mentor in {mode} mode. Respond in {language}. "
                "Never claim practice questions are official previous-year questions unless verified."
            )
            ctx = f"Weakest tracked topic: {weakest.topic} ({weakest.mastery_score}% mastery)." if weakest else ""
            res = provider.generate_text(f"{ctx}\nUser prompt: {message}", system_prompt=sys_prompt)
            if res.text:
                return {
                    "mode": mode,
                    "language": language,
                    "provider": res.provider,
                    "reply": res.text,
                    "provenance": "AI Practice",
                }
        except Exception:
            pass

    q_sample = db.query(QuizQuestionRecord).first()
    if mode == "Weakness" and weakest:
        reply = (
            f"[Weakness Mode · {language}] Focusing on your lowest-mastery topic: "
            f"{weakest.topic} ({weakest.mastery_score}% mastery across {weakest.attempted} attempts). "
            "Step 1: Review core rules and edge cases. Step 2: Complete 3 untimed practice items before timing yourself."
        )
    elif mode in ("Quiz", "Exam") and q_sample:
        opts = " | ".join(f"({i+1}) {o}" for i, o in enumerate(q_sample.options_json or []))
        reply = (
            f"[{mode} Mode · AI Practice (not an official PYQ)] Topic: {q_sample.topic}\n"
            f"Question: {q_sample.question_text}\nOptions: {opts}"
        )
    elif mode == "Revision":
        topics_str = ", ".join(t.topic for t in weak_topics[:3]) or "SQL Joins, Normalization, OSI Layers"
        reply = (
            f"[Revision Mode · {language}] Quick revision checklist for '{message}': "
            f"Prioritize active recall flashcards on {topics_str}, then solve 2 timed questions."
        )
    elif mode == "Interview":
        reply = (
            f"[Interview Mode · AI Practice] Technical & Project Defense Prompt for '{message}': "
            "Explain one concrete bottleneck you observed in your project, the metric you tracked, and how you validated the fix."
        )
    elif mode == "Coding":
        reply = (
            f"[Coding Mode · AI Practice] Problem prompt related to '{message}': "
            "Write a SQL query using DENSE_RANK() partitioned by category to return top-2 items per group, and state time/index considerations."
        )
    else:
        if language == "Hinglish":
            reply = (
                f"[Learn Mode · Hinglish] '{message}' ko step-by-step samajhte hain: "
                "1) Pehle basic definition aur intuition clear karo. "
                "2) Ek chhota table/code example dry-run karo. "
                "3) Common interview/exam edge cases check karo."
            )
        elif language == "Hindi":
            reply = (
                f"[Learn Mode · Hindi] '{message}' को चरण-दर-चरण समझें: "
                "1) मूल अवधारणा स्पष्ट करें, 2) एक छोटे उदाहरण का अभ्यास करें, 3) सामान्य त्रुटियों की जांच करें।"
            )
        else:
            reply = (
                f"[Learn Mode · English] Step-by-step guide for '{message}': "
                "1) Clarify the core invariant/rule, 2) Trace a small concrete example, "
                "3) Test boundary conditions commonly checked in interviews and IT Officer exams."
            )

    convo = AIConversation(
        user_id=user_id,
        mode=f"mentor:{mode}",
        title=f"Mentor {mode}: {message[:60]}",
        messages_json=[{"role": "user", "text": message}, {"role": "assistant", "text": reply}],
    )
    db.add(convo)
    db.commit()

    return {
        "mode": mode,
        "language": language,
        "provider": "deterministic_tutor",
        "reply": reply,
        "provenance": "AI Practice",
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

    scored: List[Dict[str, Any]] = []
    for j in safe_matches[:5]:
        m = compute_backend_job_match(j, profile)
        e = evaluate_backend_eligibility(j, profile)
        scored.append(
            {
                "jobId": j.id,
                "title": j.title,
                "company": j.company,
                "score": m["overallScore"],
                "eligibility": e["status"],
                "applyUrl": j.official_apply_url,
            }
        )
    scored.sort(key=lambda x: x["score"], reverse=True)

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
