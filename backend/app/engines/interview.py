import json
import re
from typing import Any, Dict, List, Optional

from app.models.job import Job
from app.models.user import Profile
from app.providers.llm import get_llm_provider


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


def _build_round_plan(job: Optional[Job], profile: Profile, round_type: str = "Mixed") -> List[Dict[str, str]]:
    skills = list((job.required_skills if job else None) or [s.skill_name for s in profile.skills]) or ["SQL", "Python"]
    proj_title = profile.projects[0].title if profile.projects else "your primary project"
    role_title = job.title if job else "Software / Data Analyst Role"
    company = job.company if job else "the hiring team"
    first_name = (profile.full_name or "Rahul").strip().split()[0] or "Rahul"

    if round_type == "Technical":
        return [
            {"category": "Technical Core", "prompt": f"Hi {first_name}, welcome to your mock interview for {role_title}. Let's start with your first question: explain a core concept or trade-off in {skills[0]} with a real example from your work."},
            {"category": "Applied Coding / Query", "prompt": f"How would you debug a slow query or performance bottleneck using {skills[min(1, len(skills)-1)]}?"},
            {"category": "System & Edge Cases", "prompt": f"What data validation, edge cases, or error-handling checks do you implement in {proj_title}?"},
            {"category": "Architecture Synthesis", "prompt": f"If requirements doubled in data volume for {proj_title}, what would you refactor first?"},
        ]
    if round_type == "Behavioral":
        return [
            {"category": "Behavioral (STAR)", "prompt": f"Hi {first_name}, welcome to your mock interview for {role_title}. Let's start with your first question: tell me about a time a bug or data discrepancy blocked progress in {proj_title}, and how you verified the fix."},
            {"category": "Collaboration & Ownership", "prompt": "Describe a situation where you received critical feedback or had to meet a tight deadline. How did you adapt?"},
            {"category": "Learning Agility", "prompt": f"Which required skill for {role_title} ({skills[0]}) did you learn most recently, and how did you prove competency?"},
            {"category": "Role Motivation", "prompt": f"Why {role_title} at {company}, and how does your academic/project background align cleanly?"},
        ]

    return [
        {
            "category": "Technical Foundation",
            "prompt": f"Hi {first_name}, welcome to your mock interview for {role_title} at {company}. Let's start with your first question: how have you applied {skills[0]} in practice, and what edge cases did you verify?",
        },
        {
            "category": "Project Deep-Dive",
            "prompt": f"Walk me through the workflow, key technical decisions, and measurable verification in '{proj_title}'.",
        },
        {
            "category": "Scenario & Debugging",
            "prompt": f"Suppose an input pipeline or query for {role_title} produces unexpected duplicates or nulls when using {skills[min(1, len(skills)-1)]}. How do you diagnose it step by step?",
        },
        {
            "category": "Behavioral (STAR) & Fit",
            "prompt": f"Finally, describe a challenging problem you solved systematically (Situation -> Task -> Action -> Result) and why you want to join {company}.",
        },
    ]


def start_mock_interview(job: Optional[Job], profile: Profile, round_type: str = "Mixed") -> Dict[str, Any]:
    """Initialize a 4-turn role-tailored mock interview state."""
    plan = _build_round_plan(job, profile, round_type)
    first = plan[0]
    first_prompt = first["prompt"]

    provider = get_llm_provider()
    if provider.is_configured():
        try:
            first_name = (profile.full_name or "Rahul").strip().split()[0] or "Rahul"
            skills_str = ", ".join((job.required_skills if job else []) or [s.skill_name for s in profile.skills[:5]])
            proj_str = profile.projects[0].title if profile.projects else "academic coursework"
            res = provider.generate_text(
                f"Candidate First Name: {first_name}\n"
                f"Role: {job.title if job else 'Technical Role'} at {job.company if job else 'Target Company'}\n"
                f"Round Focus: {round_type}\nRequired Skills: {skills_str}\nCandidate Project: {proj_str}\n"
                f"Greet {first_name} warmly by name (e.g. 'Hi {first_name}, welcome to your mock interview. Let's start with your first question.') and ask ONLY Question 1 (2-3 crisp sentences).",
                system_prompt="You are a concise Indian technical & English voice interview coach running Turn 1 of a 4-turn mock interview.",
            )
            if res.text:
                first_prompt = res.text.strip()
        except Exception:
            pass

    turns = [
        {
            "turn": 1,
            "role": "interviewer",
            "category": first["category"],
            "text": first_prompt,
        }
    ]
    return {
        "roundType": round_type,
        "totalTurns": len(plan),
        "currentTurn": 1,
        "isCompleted": False,
        "plan": plan,
        "turns": turns,
        "evaluations": [],
    }


def _score_turn_deterministic(question: str, answer: str, job: Optional[Job]) -> Dict[str, Any]:
    ans = (answer or "").strip()
    words = len(ans.split())
    ans_low = ans.lower()
    req_skills = [s.lower() for s in ((job.required_skills if job else []) or [])]
    matched_skills = [s for s in req_skills if s in ans_low]

    clarity = min(95, 45 + min(words, 80) // 2)
    if any(cue in ans_low for cue in ("because", "therefore", "result", "tested", "verified", "step")):
        clarity = min(98, clarity + 8)

    tech = 50 + len(matched_skills) * 12
    if any(term in ans_low for term in ("index", "join", "null", "edge", "complexity", "schema", "accuracy", "api", "query", "test")):
        tech += 15
    if words < 18:
        tech = max(35, tech - 15)
    tech = min(96, tech)

    weak_flag = ""
    if words < 25:
        weak_flag = "Answer was too brief; explain concrete steps and edge cases (aim for 45+ words)."
    elif not matched_skills and req_skills:
        weak_flag = f"Mention relevant tools/concepts explicitly where applicable (e.g., {', '.join(req_skills[:2])})."
    elif not any(cue in ans_low for cue in ("verified", "tested", "measured", "result", "outcome")):
        weak_flag = "Add how you validated or tested the final output."

    coach_note = (
        f"Technical {tech}% · Clarity {clarity}%. "
        + (weak_flag if weak_flag else "Well-structured answer grounded in concrete verification.")
    )
    return {
        "technicalScore": tech,
        "clarityScore": clarity,
        "wordCount": words,
        "weakArea": weak_flag,
        "coachNote": coach_note,
    }


def process_mock_turn(
    state: Dict[str, Any],
    answer: str,
    job: Optional[Job],
    profile: Profile,
    finish_early: bool = False,
) -> Dict[str, Any]:
    """Record user answer, score turn, and either ask next tailored question or produce final scorecard."""
    turns = list(state.get("turns") or [])
    evals = list(state.get("evaluations") or [])
    plan = list(state.get("plan") or _build_round_plan(job, profile, state.get("roundType", "Mixed")))
    total_turns = int(state.get("totalTurns") or len(plan))
    current_turn = int(state.get("currentTurn") or 1)

    last_q = next((t["text"] for t in reversed(turns) if t.get("role") == "interviewer"), "")
    ans_clean = (answer or "").strip()

    if ans_clean:
        turns.append({"turn": current_turn, "role": "candidate", "text": ans_clean})
        turn_eval = _score_turn_deterministic(last_q, ans_clean, job)
        turn_eval["turn"] = current_turn
        evals.append(turn_eval)
    else:
        turn_eval = {
            "turn": current_turn,
            "technicalScore": 0,
            "clarityScore": 0,
            "wordCount": 0,
            "weakArea": "Question skipped without an answer.",
            "coachNote": "Skipped turn.",
        }

    should_finish = finish_early or current_turn >= total_turns
    if not should_finish:
        next_turn_num = current_turn + 1
        next_item = plan[next_turn_num - 1]
        next_question = next_item["prompt"]

        provider = get_llm_provider()
        if provider.is_configured() and ans_clean:
            try:
                res = provider.generate_text(
                    f"Role: {job.title if job else 'Technical Role'}\n"
                    f"Turn {current_turn} Question: {last_q}\n"
                    f"Candidate Answer: {ans_clean[:600]}\n"
                    f"Next Topic ({next_item['category']}): {next_item['prompt']}\n"
                    "Return JSON with keys 'coachNote' (1 concise sentence evaluating the answer) and "
                    "'nextQuestion' (acknowledge briefly and ask Question " + str(next_turn_num) + ").",
                    system_prompt="You are a structured technical interviewer. Output valid JSON only.",
                )
                if res.text:
                    raw_txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", res.text.strip(), flags=re.IGNORECASE)
                    parsed = json.loads(raw_txt)
                    if parsed.get("coachNote"):
                        turn_eval["coachNote"] = str(parsed["coachNote"])
                    if parsed.get("nextQuestion"):
                        next_question = str(parsed["nextQuestion"])
            except Exception:
                pass

        turns.append(
            {
                "turn": next_turn_num,
                "role": "interviewer",
                "category": next_item["category"],
                "text": next_question,
            }
        )
        updated_state = {
            **state,
            "currentTurn": next_turn_num,
            "isCompleted": False,
            "turns": turns,
            "evaluations": evals,
        }
        return {
            "state": updated_state,
            "coachNote": turn_eval["coachNote"],
            "nextQuestion": next_question,
            "nextCategory": next_item["category"],
            "turnNumber": next_turn_num,
            "totalTurns": total_turns,
            "isCompleted": False,
            "turns": turns,
            "finalFeedback": None,
        }

    # Final structured scorecard
    scored = [e for e in evals if e.get("wordCount", 0) > 0]
    tech_avg = round(sum(e["technicalScore"] for e in scored) / max(len(scored), 1)) if scored else 0
    clarity_avg = round(sum(e["clarityScore"] for e in scored) / max(len(scored), 1)) if scored else 0
    overall = round(tech_avg * 0.55 + clarity_avg * 0.45)

    weak_areas = list(dict.fromkeys([e["weakArea"] for e in evals if e.get("weakArea")]))
    strengths = [
        f"Completed {len(scored)}/{total_turns} interview turn(s) for {job.title if job else 'target role'}."
    ]
    if tech_avg >= 70:
        strengths.append("Demonstrated practical domain & technical reasoning.")
    if clarity_avg >= 70:
        strengths.append("Clear structured communication across explanations.")

    next_steps = [
        "Practice STAR structure (Situation, Task, Action, Verified Result) on behavioral prompts.",
        f"Review top required skills ({', '.join((job.required_skills if job else [])[:3]) or 'SQL, Python'}) with concrete project edge cases.",
    ]
    if weak_areas:
        next_steps.insert(0, weak_areas[0])

    final_feedback = {
        "overallScore": overall,
        "technicalAccuracyScore": tech_avg,
        "communicationClarityScore": clarity_avg,
        "turnsCompleted": len(scored),
        "totalTurns": total_turns,
        "strengths": strengths,
        "weakAreas": weak_areas or ["Keep sharpening measurable technical validation details."],
        "nextSteps": next_steps,
        "perTurnBreakdown": evals,
    }
    updated_state = {
        **state,
        "currentTurn": current_turn,
        "isCompleted": True,
        "turns": turns,
        "evaluations": evals,
    }
    return {
        "state": updated_state,
        "coachNote": turn_eval["coachNote"],
        "nextQuestion": None,
        "nextCategory": None,
        "turnNumber": current_turn,
        "totalTurns": total_turns,
        "isCompleted": True,
        "turns": turns,
        "finalFeedback": final_feedback,
    }
