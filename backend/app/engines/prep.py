import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus

from sqlalchemy.orm import Session

from app.engines.normalizer import infer_education_tier
from app.models.job import Job
from app.models.prep import (
    QuizAttemptRecord,
    QuizQuestionRecord,
    Resource,
    StudyPlan,
    StudyTask,
    SyllabusProgressRecord,
    TopicMasteryRecord,
)
from app.models.user import Profile
from app.providers.llm import get_llm_provider


def _build_module_resource_links(module_title: str, topics: List[str], is_cs_or_tech: bool, exam_name: str) -> List[Dict[str, str]]:
    """Attach free YouTube, GeeksforGeeks/NPTEL/Microsoft Learn, and PYQ search links for a syllabus module."""
    topic_q = quote_plus(f"{module_title} {' '.join(topics[:2])} tutorial")
    pyq_q = quote_plus(f"{exam_name} {module_title} previous year questions pdf")
    links: List[Dict[str, str]] = [
        {
            "title": f"YouTube: {module_title} Tutorial",
            "provider": "YouTube Free",
            "type": "YouTube",
            "url": f"https://www.youtube.com/results?search_query={topic_q}",
        }
    ]
    if is_cs_or_tech:
        gfg_q = quote_plus(f"site:geeksforgeeks.org {module_title} {topics[0] if topics else ''}")
        links.append(
            {
                "title": f"GeeksforGeeks: {module_title} Notes",
                "provider": "GeeksforGeeks",
                "type": "Notes",
                "url": f"https://www.google.com/search?q={gfg_q}",
            }
        )
        links.append(
            {
                "title": "NPTEL / SWAYAM CS Lectures",
                "provider": "NPTEL",
                "type": "Course",
                "url": "https://nptel.ac.in/",
            }
        )
    else:
        links.append(
            {
                "title": f"Concept & Practice: {module_title}",
                "provider": "IndiaBIX / GfG Free",
                "type": "Practice",
                "url": f"https://www.google.com/search?q={quote_plus(module_title + ' practice questions answers')}",
            }
        )

    links.append(
        {
            "title": f"PYQ Search: {module_title}",
            "provider": "PYQ Archive Search",
            "type": "PYQ",
            "url": f"https://www.google.com/search?q={pyq_q}",
        }
    )
    return links


def build_job_syllabus_and_resources(db: Session, job: Job) -> Dict[str, Any]:
    """
    Build reusable module-by-module syllabus & topic-specific free resource recommendations for a job/exam.
    Covers 10th, 12th, Graduation, MCA/CS-IT gov exams and Private skill-based roles.
    """
    is_gov = job.sector != "Private"
    skills = list(job.required_skills or []) + list(job.preferred_skills or [])
    tier = getattr(job, "education_tier", None) or infer_education_tier(
        job.title, job.degree_requirements, job.description, job.sector
    )
    title_l = (job.title or "").lower()

    raw_modules: List[Dict[str, Any]] = []
    if is_gov:
        prov_label = "Estimated Preparation Syllabus (Verify official notification PDF)"
        if tier == "10th Pass":
            raw_modules = [
                {
                    "moduleId": "mod-10-computer",
                    "subject": "Computer Operations & Office Basics",
                    "weightage": "Core Computer Module",
                    "topics": skills or ["Computer Fundamentals", "MS Word & Excel Basics", "Internet & Email", "Keyboard Shortcuts"],
                    "provenance": prov_label,
                    "isCs": True,
                },
                {
                    "moduleId": "mod-10-quant",
                    "subject": "Numerical & Mathematical Ability",
                    "weightage": "High Weightage",
                    "topics": ["Number System & Simplification", "Percentages & Ratios", "Averages, Profit & Loss", "Time, Work & Speed"],
                    "provenance": prov_label,
                    "isCs": False,
                },
                {
                    "moduleId": "mod-10-reasoning",
                    "subject": "Reasoning & Problem Solving",
                    "weightage": "High Weightage",
                    "topics": ["Alpha-Numeric Series", "Coding-Decoding", "Analogy & Odd One Out", "Directions & Blood Relations"],
                    "provenance": prov_label,
                    "isCs": False,
                },
                {
                    "moduleId": "mod-10-ga-eng",
                    "subject": "General Awareness & Basic English",
                    "weightage": "Scoring Section",
                    "topics": ["Static GK & Indian Polity", "Current Affairs (6 Months)", "Basic Grammar & Vocabulary", "Reading Comprehension"],
                    "provenance": prov_label,
                    "isCs": False,
                },
            ]
        elif tier == "12th Pass":
            raw_modules = [
                {
                    "moduleId": "mod-12-computer-deo",
                    "subject": "Computer Knowledge, MS Excel & DEO Skill Test",
                    "weightage": "Core DEO / LDC Module",
                    "topics": list(dict.fromkeys(skills + ["MS Excel Formulas & Shortcuts", "MS Word & Office Automation", "Networking & Cyber Hygiene", "Typing Speed & Accuracy (35 WPM)"])),
                    "provenance": prov_label,
                    "isCs": True,
                },
                {
                    "moduleId": "mod-12-quant",
                    "subject": "Quantitative Aptitude & Basic DI",
                    "weightage": "Tier-I & Tier-II",
                    "topics": ["Percentage, Ratio & Average", "Algebra & Geometry Basics", "Mensuration & Trigonometry", "Data Interpretation Tables"],
                    "provenance": prov_label,
                    "isCs": False,
                },
                {
                    "moduleId": "mod-12-reasoning",
                    "subject": "General Intelligence & Logical Reasoning",
                    "weightage": "Tier-I & Tier-II",
                    "topics": ["Syllogism & Venn Diagrams", "Seating Arrangement", "Number & Figure Series", "Non-Verbal Paper Folding & Mirror"],
                    "provenance": prov_label,
                    "isCs": False,
                },
                {
                    "moduleId": "mod-12-ga-lang",
                    "subject": "General Awareness / State GK & Language",
                    "weightage": "Merit Decider",
                    "topics": [
                        "Rajasthan History, Geography & Polity" if "rajasthan" in title_l or "rssb" in title_l else "Indian History, Polity & Economy",
                        "General Science & Current Affairs",
                        "English / Hindi Grammar & Comprehension",
                    ],
                    "provenance": prov_label,
                    "isCs": False,
                },
            ]
        elif tier == "Graduation (Any Degree)":
            is_ia = "informatics" in title_l or "suchna" in title_l
            if is_ia:
                raw_modules = [
                    {
                        "moduleId": "mod-grad-ia-core",
                        "subject": "Computer Fundamentals, DBMS & Office Tools",
                        "weightage": "High Weightage",
                        "topics": ["DBMS & SQL Queries", "MS Office, Excel & Data Processing", "Number System & Computer Architecture", "Internet, Networking & Cyber Security"],
                        "provenance": prov_label,
                        "isCs": True,
                    },
                    {
                        "moduleId": "mod-grad-ia-prog",
                        "subject": "Programming Basics & Data Representation",
                        "weightage": "Core Technical",
                        "topics": ["C / C++ / Python Fundamentals", "Flowcharts & Algorithms", "Web & HTML/CSS Basics"],
                        "provenance": prov_label,
                        "isCs": True,
                    },
                    {
                        "moduleId": "mod-grad-ia-gk",
                        "subject": "Reasoning, DI & Rajasthan / India GK",
                        "weightage": "Qualifying & Merit",
                        "topics": ["Data Interpretation & Logical Reasoning", "Rajasthan GK & Current IT Initiatives", "Typing Speed Test (Hindi/English)"],
                        "provenance": prov_label,
                        "isCs": False,
                    },
                ]
            else:
                raw_modules = [
                    {
                        "moduleId": "mod-grad-quant",
                        "subject": "Quantitative Aptitude & Data Interpretation",
                        "weightage": "Prelims + Mains",
                        "topics": ["Data Interpretation (Bar/Pie/Caselet)", "Arithmetic (Ratio, SI/CI, Time-Work)", "Probability, Permutation & Statistics", "Algebra & Number System"],
                        "provenance": prov_label,
                        "isCs": False,
                    },
                    {
                        "moduleId": "mod-grad-reasoning",
                        "subject": "Logical Reasoning & Analytical Ability",
                        "weightage": "Prelims + Mains",
                        "topics": ["Puzzles & Seating Arrangements", "Syllogism & Inequalities", "Input-Output & Coding", "Critical Reasoning"],
                        "provenance": prov_label,
                        "isCs": False,
                    },
                    {
                        "moduleId": "mod-grad-computer",
                        "subject": "Computer Knowledge, Excel & Database Basics",
                        "weightage": "Qualifying / Technical",
                        "topics": list(dict.fromkeys((skills[:4] if skills else []) + ["MS Excel & Office Suite", "DBMS & SQL Basics", "Computer Networks & Internet", "Cyber Security & Shortcuts"])),
                        "provenance": prov_label,
                        "isCs": True,
                    },
                    {
                        "moduleId": "mod-grad-ga-eng",
                        "subject": "English Language & General / Banking / State Awareness",
                        "weightage": "Merit Section",
                        "topics": [
                            "Banking & Financial Awareness" if job.sector == "Banking" else "Current Affairs & Static GK",
                            "Reading Comprehension & Error Spotting",
                            "Cloze Test & Para Jumbles",
                        ],
                        "provenance": prov_label,
                        "isCs": False,
                    },
                ]
        else:
            # MCA / CS-IT Tier
            stages = (job.gov_notification.exam_stages or job.gov_notification.selection_process) if job.gov_notification else []
            raw_modules = [
                {
                    "moduleId": "mod-mca-dbms",
                    "subject": "DBMS, Normalization & SQL",
                    "weightage": "High Weightage (20-25%)",
                    "topics": ["ER Diagrams & Relational Algebra", "Normalization (1NF to BCNF)", "SQL Joins, Subqueries, CTEs & Views", "Transactions, ACID & Concurrency Control"],
                    "provenance": prov_label,
                    "isCs": True,
                },
                {
                    "moduleId": "mod-mca-cn",
                    "subject": "Computer Networks & Security",
                    "weightage": "High Weightage (18-22%)",
                    "topics": ["OSI & TCP/IP Reference Models", "IPv4 Addressing & CIDR Subnetting", "Routing, TCP Congestion & Flow Control", "HTTP, DNS, TLS & Network Security"],
                    "provenance": prov_label,
                    "isCs": True,
                },
                {
                    "moduleId": "mod-mca-os",
                    "subject": "Operating Systems & Architecture",
                    "weightage": "Core CS (15-20%)",
                    "topics": ["CPU Scheduling & Context Switching", "Process Synchronization & Deadlocks", "Virtual Memory, Paging & Segmentation", "Digital Logic & Memory Hierarchy"],
                    "provenance": prov_label,
                    "isCs": True,
                },
                {
                    "moduleId": "mod-mca-dsa-se",
                    "subject": "Data Structures, Algorithms & Software Engineering",
                    "weightage": "Core CS (20%)",
                    "topics": list(dict.fromkeys(["Arrays, Trees, Graphs & Hashing", "Sorting, Searching & Complexity", "OOP (Java / Python / C++)", "SDLC, Agile, Testing & System Design"] + [s for s in skills if s not in ("DBMS", "SQL", "Computer Networks", "Operating Systems")][:3])),
                    "provenance": prov_label,
                    "isCs": True,
                },
                {
                    "moduleId": "mod-mca-generic",
                    "subject": "Exam Pattern, Generic Aptitude & Stages",
                    "weightage": "Screening / Paper-I",
                    "topics": stages or ["Quantitative Aptitude & Logical Reasoning", "English / Rajasthan GK (if state exam)", "Technical Interview Defense"],
                    "provenance": "Official Portal Ref" if stages else prov_label,
                    "isCs": False,
                },
            ]
    else:
        # Private Sector Skill-Based Prep
        req = list(job.required_skills or ["SQL", "Python", "Excel"])
        pref = list(job.preferred_skills or ["Power BI", "Data Modeling"])
        raw_modules = [
            {
                "moduleId": "mod-priv-core-sql-py",
                "subject": "Core Technical & Querying Stack",
                "weightage": "Mandatory JD Skills",
                "topics": req,
                "provenance": "Skill-Based JD Prep (Private Sector)",
                "isCs": True,
            },
            {
                "moduleId": "mod-priv-bi-analytics",
                "subject": "BI Reporting, Analytics & Preferred Tools",
                "weightage": "Role Differentiators",
                "topics": pref or ["Power BI DAX & Dashboards", "Excel Pivot & Automation", "KPI Storytelling"],
                "provenance": "Skill-Based JD Prep (Private Sector)",
                "isCs": True,
            },
            {
                "moduleId": "mod-priv-interview",
                "subject": "Case Studies, Portfolio & Interview Defense",
                "weightage": "Hiring Round Focus",
                "topics": [
                    f"End-to-end {job.title} Case Study & Funnel Metrics",
                    "SQL / Python Timed Coding Assessment",
                    "STAR Behavioral & Project Architecture Walkthrough",
                ],
                "provenance": "Skill-Based JD Prep (Interview Focus)",
                "isCs": False,
            },
        ]

    syllabus_sections = []
    for mod in raw_modules:
        syllabus_sections.append(
            {
                "moduleId": mod["moduleId"],
                "subject": mod["subject"],
                "weightage": mod["weightage"],
                "topics": mod["topics"],
                "provenance": mod["provenance"],
                "resourceLinks": _build_module_resource_links(
                    mod["subject"], mod["topics"], mod["isCs"], job.title
                ),
            }
        )

    # Match relevant verified free-first resources
    all_res = db.query(Resource).order_by(Resource.is_free.desc(), Resource.sequence_order.asc()).all()
    matched_res = []
    skill_tokens = {s.lower() for s in skills}
    for r in all_res:
        hay = f"{r.title} {r.topic} {r.subject}".lower()
        if any(tok in hay for tok in skill_tokens) or not skill_tokens:
            matched_res.append(r)

    if not matched_res:
        matched_res = all_res[:5]

    return {
        "jobId": job.id,
        "title": job.title,
        "educationTier": tier,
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


_FALLBACK_MCQS_BY_CATEGORY: Dict[str, List[Dict[str, Any]]] = {
    "10th_12th_computer": [
        {
            "topic": "Computer Operations & MS Excel",
            "subject": "Computer Operations",
            "difficulty": "Easy",
            "question": "In MS Excel, which keyboard shortcut opens the 'Format Cells' dialog box directly?",
            "options": ["Ctrl + 1", "Ctrl + F", "Alt + F4", "Shift + F2"],
            "correctIndex": 0,
            "explanation": "Ctrl + 1 opens the Format Cells dialog in MS Excel for number, alignment, font, and border formatting.",
        },
        {
            "topic": "Computer Operations & Shortcuts",
            "subject": "Office Automation",
            "difficulty": "Easy",
            "question": "Which Excel function returns the count of cells in a range that meet a single given condition?",
            "options": ["SUMIF", "COUNTIF", "VLOOKUP", "CONCAT"],
            "correctIndex": 1,
            "explanation": "COUNTIF(range, criteria) counts the number of cells within a range that satisfy the specified condition.",
        },
        {
            "topic": "Computer Fundamentals",
            "subject": "Computer Knowledge",
            "difficulty": "Easy",
            "question": "Which memory is volatile and loses its stored instructions when power is switched off?",
            "options": ["ROM", "SSD", "RAM", "EEPROM"],
            "correctIndex": 2,
            "explanation": "RAM (Random Access Memory) is volatile primary memory, whereas ROM, EEPROM, and SSD retain data without power.",
        },
        {
            "topic": "Quantitative Aptitude Basics",
            "subject": "Numerical Ability",
            "difficulty": "Medium",
            "question": "A data entry operator types 2,100 words in 60 minutes. What is their typing speed in words per minute (WPM)?",
            "options": ["30 WPM", "35 WPM", "40 WPM", "42 WPM"],
            "correctIndex": 1,
            "explanation": "2,100 words / 60 minutes = 35 WPM.",
        },
        {
            "topic": "Networking & Cyber Hygiene",
            "subject": "Computer Operations",
            "difficulty": "Medium",
            "question": "What does HTTPS add on top of standard HTTP for secure portal transactions?",
            "options": ["Static IP assignment", "TLS/SSL encryption", "DNS caching", "FTP file compression"],
            "correctIndex": 1,
            "explanation": "HTTPS wraps HTTP traffic inside TLS/SSL encryption to protect integrity and confidentiality.",
        },
    ],
    "graduation_data": [
        {
            "topic": "SQL Queries & Aggregation",
            "subject": "SQL & Data Analysis",
            "difficulty": "Medium",
            "question": "Which SQL clause filters grouped rows AFTER aggregate functions like COUNT() or SUM() are computed?",
            "options": ["WHERE", "HAVING", "ORDER BY", "DISTINCT"],
            "correctIndex": 1,
            "explanation": "WHERE filters individual rows before grouping, whereas HAVING filters groups created by GROUP BY.",
        },
        {
            "topic": "Quantitative Aptitude & DI",
            "subject": "Data Interpretation",
            "difficulty": "Medium",
            "question": "If monthly sales rise from 400 units to 500 units, what is the percentage increase?",
            "options": ["20%", "25%", "30%", "15%"],
            "correctIndex": 1,
            "explanation": "Increase = (500 - 400) / 400 * 100 = 100 / 400 * 100 = 25%.",
        },
        {
            "topic": "Excel & MIS Reporting",
            "subject": "MIS & Excel",
            "difficulty": "Medium",
            "question": "In Power BI and Excel Power Query, which operation converts wide month columns (Jan, Feb, Mar) into a tidy Month-Value pair?",
            "options": ["Merge Queries", "Unpivot Columns", "Group By", "Transpose Only"],
            "correctIndex": 1,
            "explanation": "Unpivot Columns transforms wide attribute columns into attribute-value rows suitable for relational data models.",
        },
        {
            "topic": "Power BI & DAX",
            "subject": "BI & Analytics",
            "difficulty": "Medium",
            "question": "Which DAX function modifies the filter context while evaluating an expression?",
            "options": ["SUMX()", "CALCULATE()", "RELATED()", "DISTINCT()"],
            "correctIndex": 1,
            "explanation": "CALCULATE(expression, filter1, ...) evaluates an expression in a modified filter context.",
        },
        {
            "topic": "Python & Pandas",
            "subject": "Data Analysis",
            "difficulty": "Easy",
            "question": "In Pandas, which method removes rows containing missing (NaN) values?",
            "options": ["df.fillna()", "df.dropna()", "df.isna()", "df.drop_duplicates()"],
            "correctIndex": 1,
            "explanation": "df.dropna() drops rows or columns with missing values; fillna() imputes them.",
        },
    ],
    "mca_cs_it": [
        {
            "topic": "DBMS & Transactions",
            "subject": "CS Core (MCA / CS-IT)",
            "difficulty": "Medium",
            "question": "Which ACID property guarantees that committed transaction effects survive a power failure or crash?",
            "options": ["Atomicity", "Consistency", "Isolation", "Durability"],
            "correctIndex": 3,
            "explanation": "Durability ensures once a transaction commits, its changes persist in non-volatile storage even across crashes.",
        },
        {
            "topic": "Operating Systems",
            "subject": "CS Core (MCA / CS-IT)",
            "difficulty": "Medium",
            "question": "Which of the following is NOT one of Coffman's four necessary conditions for deadlock?",
            "options": ["Mutual Exclusion", "Hold and Wait", "Preemption Allowed", "Circular Wait"],
            "correctIndex": 2,
            "explanation": "Deadlock requires NO preemption. Allowing preemption breaks a necessary condition for deadlock.",
        },
        {
            "topic": "Computer Networks",
            "subject": "CS Core (MCA / CS-IT)",
            "difficulty": "Medium",
            "question": "At which OSI layer do routers primarily inspect IP addresses to forward packets across networks?",
            "options": ["Data Link Layer (Layer 2)", "Network Layer (Layer 3)", "Transport Layer (Layer 4)", "Session Layer (Layer 5)"],
            "correctIndex": 1,
            "explanation": "Routers operate at the Network Layer (Layer 3) using logical IP addresses.",
        },
        {
            "topic": "Data Structures & Algorithms",
            "subject": "CS Core (MCA / CS-IT)",
            "difficulty": "Medium",
            "question": "What is the worst-case time complexity of searching an element in a balanced Binary Search Tree (AVL/Red-Black) of N nodes?",
            "options": ["O(1)", "O(log N)", "O(N)", "O(N log N)"],
            "correctIndex": 1,
            "explanation": "Self-balancing BSTs keep height O(log N), ensuring worst-case search in O(log N).",
        },
        {
            "topic": "SQL Query Optimization",
            "subject": "SQL & DBMS",
            "difficulty": "Medium",
            "question": "Which index structure is most commonly used by PostgreSQL and MySQL InnoDB for range queries (<, >, BETWEEN)?",
            "options": ["Hash Index", "B-Tree / B+Tree Index", "Bitmap Index only", "Bloom Filter"],
            "correctIndex": 1,
            "explanation": "B-Tree / B+Tree indexes keep keys sorted, supporting both equality and efficient range scans.",
        },
    ],
}


def generate_exam_mcqs_for_job(
    db: Session,
    job: Job,
    count: int = 5,
    topic_focus: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Generate role/exam-specific MCQs using Gemini when configured,
    falling back deterministically to tier-matched CS/Data/Aptitude MCQs.
    Persists generated questions in QuizQuestionRecord so submit/mastery tracking works identically.
    """
    tier = getattr(job, "education_tier", None) or infer_education_tier(
        job.title, job.degree_requirements, job.description, job.sector
    )
    skills = list(job.required_skills or []) + list(job.preferred_skills or [])
    provider = get_llm_provider()
    used_provider = "offline_fallback"
    raw_items: List[Dict[str, Any]] = []

    if provider.is_configured():
        try:
            prompt = (
                f"Generate {count} multiple-choice practice questions for:\n"
                f"Target Role/Exam: {job.title} ({job.organization})\n"
                f"Education Tier: {tier}\n"
                f"Skills/Topics: {', '.join(skills[:8]) or 'SQL, Python, Computer Operations'}\n"
                f"{f'Specific Topic Focus: {topic_focus}' if topic_focus else ''}\n\n"
                "Return ONLY valid JSON with key 'questions' containing a list of objects, each having:\n"
                "- topic (string)\n- subject (string)\n- difficulty ('Easy' | 'Medium' | 'Hard')\n"
                "- question (string)\n- options (array of exactly 4 distinct strings)\n"
                "- correctIndex (integer 0..3)\n- explanation (concise 1-2 sentence string)\n"
                "Never claim these are official previous-year questions."
            )
            res = provider.generate_text(
                prompt,
                system_prompt="You are an Indian technical & competitive exam question author. Output strict JSON only.",
            )
            parsed = res.structured or {}
            candidates = parsed.get("questions") if isinstance(parsed, dict) else None
            if isinstance(candidates, list) and candidates:
                for item in candidates[:count]:
                    opts = item.get("options") or []
                    c_idx = item.get("correctIndex")
                    if (
                        isinstance(item.get("question"), str)
                        and isinstance(opts, list)
                        and len(opts) == 4
                        and isinstance(c_idx, int)
                        and 0 <= c_idx < 4
                    ):
                        raw_items.append(
                            {
                                "topic": str(item.get("topic") or skills[0] if skills else "General Practice")[:140],
                                "subject": str(item.get("subject") or job.category or "Prep")[:110],
                                "difficulty": str(item.get("difficulty") or "Medium")[:30],
                                "question": item["question"].strip(),
                                "options": [str(o) for o in opts],
                                "correctIndex": c_idx,
                                "explanation": str(item.get("explanation") or "Review core concepts for this topic.").strip(),
                            }
                        )
                if raw_items:
                    used_provider = res.provider
        except Exception:
            raw_items = []

    if not raw_items:
        if tier in ("10th Pass", "12th Pass"):
            bank = _FALLBACK_MCQS_BY_CATEGORY["10th_12th_computer"]
        elif tier == "MCA / CS-IT" and job.sector != "Private":
            bank = _FALLBACK_MCQS_BY_CATEGORY["mca_cs_it"]
        else:
            bank = _FALLBACK_MCQS_BY_CATEGORY["graduation_data"] + _FALLBACK_MCQS_BY_CATEGORY["mca_cs_it"][:2]
        if topic_focus:
            focused = [q for q in bank if topic_focus.lower() in f"{q['topic']} {q['subject']} {q['question']}".lower()]
            raw_items = (focused or bank)[:count]
        else:
            raw_items = bank[:count]

    persisted_questions: List[Dict[str, Any]] = []
    for item in raw_items:
        existing = (
            db.query(QuizQuestionRecord)
            .filter(QuizQuestionRecord.question_text == item["question"])
            .first()
        )
        if not existing:
            existing = QuizQuestionRecord(
                topic=item["topic"],
                subject=item["subject"],
                source_label="AI-Generated Practice",
                source_note=f"AI practice question tailored for {job.title} ({tier}) — not an official PYQ.",
                difficulty=item["difficulty"],
                question_text=item["question"],
                options_json=item["options"],
                correct_index=item["correctIndex"],
                explanation=item["explanation"],
            )
            db.add(existing)
            db.flush()
        persisted_questions.append(
            {
                "id": existing.id,
                "topic": existing.topic,
                "subject": existing.subject,
                "sourceLabel": "AI-Generated Practice",
                "sourceNote": existing.source_note,
                "difficulty": existing.difficulty,
                "question": existing.question_text,
                "options": existing.options_json or [],
                "correctIndex": existing.correct_index,
                "explanation": existing.explanation,
            }
        )

    db.commit()
    return {
        "jobId": job.id,
        "title": job.title,
        "educationTier": tier,
        "provider": used_provider,
        "provenance": "AI-Generated Practice",
        "questions": persisted_questions,
    }


def get_syllabus_checklist_progress(db: Session, user_id: str, job_id: str) -> List[str]:
    rec = (
        db.query(SyllabusProgressRecord)
        .filter(SyllabusProgressRecord.user_id == user_id, SyllabusProgressRecord.job_id == job_id)
        .first()
    )
    return list(rec.completed_items_json or []) if rec else []


def save_syllabus_checklist_progress(
    db: Session, user_id: str, job_id: str, completed_items: List[str]
) -> List[str]:
    cleaned = list(dict.fromkeys(str(i).strip() for i in completed_items if str(i).strip()))
    rec = (
        db.query(SyllabusProgressRecord)
        .filter(SyllabusProgressRecord.user_id == user_id, SyllabusProgressRecord.job_id == job_id)
        .first()
    )
    if not rec:
        rec = SyllabusProgressRecord(
            user_id=user_id,
            job_id=job_id,
            completed_items_json=cleaned,
        )
        db.add(rec)
    else:
        rec.completed_items_json = cleaned
    db.commit()
    db.refresh(rec)
    return list(rec.completed_items_json or [])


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
