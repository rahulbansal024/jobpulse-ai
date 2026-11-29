from typing import Any, Dict, List

from app.models.job import Job
from app.models.user import Profile


def generate_interview_pack(job: Job, profile: Profile) -> Dict[str, Any]:
    """
    Generate structured technical, project, HR, behavioral, and scenario interview questions.
    Clearly distinguishes AI practice guidance from verified company interview leaks.
    """
    skills = list(job.required_skills or [])[:4]
    proj_title = profile.projects[0].title if profile.projects else "your primary academic project"

    questions: List[Dict[str, str]] = []
    for sk in skills:
        questions.append(
            {
                "category": "Technical",
                "question": f"How have you applied {sk} in practice, and what edge cases or performance trade-offs did you handle?",
                "guidance": f"Give a concrete example involving {sk} from your coursework or {proj_title}.",
            }
        )

    questions.extend(
        [
            {
                "category": "Project Deep-Dive",
                "question": f"Walk me through the architecture, data flow, and validation steps in '{proj_title}'.",
                "guidance": "Explain problem statement -> data/system design -> verified outcome -> what you would improve next.",
            },
            {
                "category": "Behavioral (STAR)",
                "question": "Tell me about a time a technical bug or unexpected dataset anomaly blocked your progress and how you resolved it.",
                "guidance": "Structure with Situation, Task, Action (debugging steps), and verifiable Result.",
            },
            {
                "category": "HR & Role Motivation",
                "question": f"Why are you interested in {job.title} at {job.company}, and how does your {profile.educations[0].degree if profile.educations else 'degree'} background prepare you?",
                "guidance": "Connect your genuine academic/project work directly to the listed job responsibilities.",
            },
        ]
    )

    return {
        "jobId": job.id,
        "roleTitle": job.title,
        "company": job.company,
        "provenance": "AI Practice (Generated preparation questions — not claimed as company-specific leaks)",
        "questions": questions,
    }


def evaluate_interview_answer(question: str, answer: str) -> Dict[str, Any]:
    """Provide structured communication & technical depth feedback on a practice answer."""
    ans = (answer or "").strip()
    words = len(ans.split())
    strengths = []
    improvements = []

    if words >= 40:
        strengths.append("Good explanation depth and context.")
    else:
        improvements.append("Expand your answer (aim for 45–90 words) with concrete technical steps.")

    if any(w in ans.lower() for w in ("because", "therefore", "result", "tested", "verified", "query", "model")):
        strengths.append("Includes reasoning or verification cues.")
    else:
        improvements.append("Explain *why* you chose that approach and how you tested/verified it.")

    return {
        "wordCount": words,
        "clarityScore": min(95, 55 + min(words, 80) // 2),
        "strengths": strengths or ["Clear direct response."],
        "improvements": improvements or ["Strong structure—keep concise and grounded in real metrics."],
    }


def draft_cover_letter(job: Job, profile: Profile) -> Dict[str, str]:
    """Prepare a reviewable cover letter draft without submitting anything automatically."""
    edu = profile.educations[0] if profile.educations else None
    edu_phrase = f"{edu.degree} ({edu.specialization})" if edu else "Computer Applications"
    skills_str = ", ".join([s.skill_name for s in profile.skills][:6])
    proj = profile.projects[0].title if profile.projects else "applied analytics and software projects"

    letter = (
        f"Dear Hiring Team at {job.organization},\n\n"
        f"I am writing to express my interest in the {job.title} role. "
        f"As a {edu_phrase} candidate based in {profile.city}, {profile.country}, "
        f"I have built hands-on experience in {skills_str}, including {proj}.\n\n"
        f"Your focus on {', '.join((job.required_skills or ['core technical delivery'])[:4])} aligns directly with my preparation and project work. "
        f"I would welcome the opportunity to contribute and learn with your team.\n\n"
        f"Sincerely,\n{profile.full_name}\n{profile.phone}"
    )
    return {
        "jobId": job.id,
        "coverLetter": letter,
        "reviewReminder": "Review and verify all details manually before submitting on the official portal. JobPulse AI never auto-submits applications.",
    }
