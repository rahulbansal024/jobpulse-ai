from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.job import GovNotification, Job, JobSkill, JobSource
from app.models.prep import QuizQuestionRecord, Resource, StudyTask, TopicMasteryRecord
from app.models.tracker import Application, CalendarEvent, Notification
from app.models.user import (
    CareerPreference,
    Certification,
    Education,
    Profile,
    Project,
    User,
    UserSkill,
)

DEFAULT_DEMO_EMAIL = "rahul.bansal@jobpulse.local"

DEFAULT_ROLES = [
    "Data Analyst",
    "Business Analyst",
    "BI Analyst",
    "MIS Executive",
    "Reporting Analyst",
    "Data Science Intern",
    "Data Scientist (entry level)",
    "AI Engineer (entry level)",
    "Machine Learning Engineer (entry level)",
    "Python Developer",
    "Java Developer",
    "Software Developer",
    "Full Stack Developer",
    "AI Full Stack Developer",
    "IT Support",
    "Application Support",
    "Cloud Support Associate",
    "Cloud Engineer (entry level)",
    "DevOps Intern",
    "IT Specialist",
]

DEFAULT_GOV_INTERESTS = [
    "IBPS SO IT Officer",
    "IBPS PO",
    "SBI PO",
    "SBI SO",
    "SBI Clerk",
    "IBPS Clerk",
    "IBPS RRB Officer",
    "IBPS RRB Office Assistant",
    "RBI Recruitment",
    "SSC Recruitment",
    "UPSC Recruitment",
    "NIC",
    "NIELIT",
    "ISRO",
    "DRDO",
    "PSU Technical Jobs",
    "Rajasthan Government Recruitment",
]

DEFAULT_SKILLS = [
    "Python",
    "SQL",
    "Pandas",
    "NumPy",
    "Power BI",
    "Excel",
    "Machine Learning",
    "Scikit-learn",
    "FastAPI",
    "React",
    "TypeScript",
    "DBMS",
    "Computer Networks",
    "Operating Systems",
    "Git",
    "Linux",
]


def create_default_profile_for_user(db: Session, user: User, full_name: str = "Rahul Bansal") -> Profile:
    """Populate a complete editable default profile for a newly registered or seeded user."""
    profile = Profile(
        user_id=user.id,
        full_name=full_name,
        phone="+91-98XXX-XXXXX",
        city="Jaipur",
        state="Rajasthan",
        country="India",
        age=23,
        nationality="India",
        category="General",
        headline="MCA (AI & Data Science) · Fresher · Python, SQL, ML & Full-Stack",
        career_goals=(
            "Secure a Data Analyst / AI-ML / Software Engineering role or qualify for "
            "Government IT Officer & Technical Cadre exams."
        ),
        daily_study_hours=4,
        languages=["English", "Hindi"],
    )
    db.add(profile)
    db.flush()

    db.add_all(
        [
            Education(
                profile_id=profile.id,
                degree="MCA",
                specialization="Artificial Intelligence & Data Science",
                institution="State Technical University, Rajasthan",
                graduation_year=2026,
                score_type="CGPA",
                score_value=8.4,
                is_pursuing=True,
            ),
            Education(
                profile_id=profile.id,
                degree="BCA",
                specialization="Computer Applications",
                institution="University of Rajasthan",
                graduation_year=2024,
                score_type="Percentage",
                score_value=76.5,
                is_pursuing=False,
            ),
        ]
    )

    for skill in DEFAULT_SKILLS:
        db.add(
            UserSkill(
                profile_id=profile.id,
                skill_name=skill,
                normalized_name=skill.lower(),
            )
        )

    db.add_all(
        [
            Project(
                profile_id=profile.id,
                title="Restaurant Management Analytics Dashboard",
                description="Cleaned order datasets using Python & Pandas and modeled BI KPIs.",
                tech_stack=["Python", "Pandas", "Excel", "SQL"],
            ),
            Project(
                profile_id=profile.id,
                title="JobPulse AI Career Intelligence Platform",
                description="Full-stack career discovery, deterministic matching, and study intelligence.",
                tech_stack=["React", "TypeScript", "FastAPI", "PostgreSQL"],
            ),
        ]
    )

    for cert in [
        "Red Hat Enterprise Linux Automation with Ansible (AU294)",
        "Red Hat OpenShift Development I: Introduction to Containers",
        "Python Programming with Red Hat (AD141)",
        "Cloud Computing Foundations",
    ]:
        db.add(Certification(profile_id=profile.id, name=cert, issuer="Red Hat / Coursera"))

    db.add(
        CareerPreference(
            profile_id=profile.id,
            preferred_roles=DEFAULT_ROLES,
            gov_interests=DEFAULT_GOV_INTERESTS,
            preferred_locations=["Jaipur", "Bengaluru", "Pune", "NCR / Gurgaon", "Remote", "Anywhere in India"],
            work_modes=["Remote", "Hybrid", "Onsite"],
            sector_preference="Both",
            min_salary_lpa=4.5,
            match_weights={
                "skills": 40,
                "education": 20,
                "experience": 15,
                "careerRelevance": 10,
                "location": 5,
                "salary": 5,
                "jobType": 5,
            },
        )
    )
    return profile


def seed_initial_data(db: Session) -> None:
    """Seed development/demo records idempotently on startup."""
    existing_user = db.query(User).filter(User.email == DEFAULT_DEMO_EMAIL).first()
    if not existing_user:
        demo_user = User(
            email=DEFAULT_DEMO_EMAIL,
            password_hash=hash_password("JobPulseDemo!2026"),
            is_active=True,
        )
        db.add(demo_user)
        db.flush()
        create_default_profile_for_user(db, demo_user, "Rahul Bansal")

        db.add_all(
            [
                Application(
                    user_id=demo_user.id,
                    job_title="Junior Data Analyst (Fresher)",
                    company="FinEdge Analytics India",
                    status="Applied",
                    applied_date="2026-11-28",
                    deadline_date="2026-12-12",
                    resume_used="Rahul_Resume_DataAnalyst_v2.pdf",
                    notes="Highlighted Restaurant Analytics Python/SQL project.",
                ),
                Application(
                    user_id=demo_user.id,
                    job_title="IBPS Specialist Officer — IT Officer (Scale I)",
                    company="IBPS",
                    status="To Apply",
                    deadline_date="2026-12-18",
                    resume_used="Official Gov Portal",
                    notes="Verify MCA final semester completion date clause on ibps.in.",
                ),
            ]
        )

        db.add_all(
            [
                CalendarEvent(
                    user_id=demo_user.id,
                    title="DBMS Normalization & SQL Revision Sprint",
                    event_type="Study Task",
                    event_date="2026-11-30",
                    is_verified_date=True,
                    note="Scheduled from Study Planner",
                ),
                CalendarEvent(
                    user_id=demo_user.id,
                    title="IBPS SO IT Officer — Verify Official Closing Date",
                    event_type="Deadline",
                    event_date="2026-12-18",
                    is_verified_date=False,
                    note="Check official ibps.in notification PDF",
                ),
            ]
        )

        db.add(
            Notification(
                user_id=demo_user.id,
                category="Government",
                title="Eligibility Verification Needed: IBPS SO IT Officer",
                message="Check final-year MCA completion cutoff directly on ibps.in before submitting.",
                target_page="gov",
                is_read=False,
            )
        )

    if db.query(Job).count() == 0:
        src = JobSource(
            name="Phase 2 Seed Repository",
            source_type="seed_preview",
            base_url="https://www.ncs.gov.in/",
        )
        db.add(src)
        db.flush()

        seed_jobs = [
            {
                "title": "Junior Data Analyst (Fresher)",
                "company": "FinEdge Analytics India",
                "organization": "FinEdge Analytics India",
                "logo_text": "FE",
                "logo_bg": "bg-blue-600",
                "sector": "Private",
                "category": "Data & Analytics",
                "employment_type": "Full-time",
                "work_mode": "Hybrid",
                "city": "Bengaluru",
                "state": "Karnataka",
                "salary_min_lpa": 5.5,
                "salary_max_lpa": 8.0,
                "salary_label": "₹5.5 – ₹8.0 LPA",
                "fresher_eligible": True,
                "degree_requirements": ["MCA", "B.Tech", "BCA", "B.Sc Computer Science"],
                "required_skills": ["Python", "SQL", "Excel", "Power BI", "Pandas"],
                "preferred_skills": ["Tableau", "Statistics"],
                "description": "Analyze customer funnels and build daily MIS & Power BI dashboards.",
                "responsibilities": [
                    "Write optimized SQL queries and Python/Pandas scripts.",
                    "Maintain weekly MIS and BI reporting pipelines.",
                ],
                "source_name": "Phase 2 DB Seed (Sample Data)",
                "source_url": "https://www.ncs.gov.in/",
                "official_apply_url": "https://www.ncs.gov.in/",
                "posted_date": "2026-11-27",
                "deadline_date": "2026-12-12",
                "provenance": "Sample Data",
                "verification_timestamp": "2026-11-29 IST (DB Seed)",
                "trust_risk_level": "Low Risk",
                "trust_indicators": ["No upfront fee", "Realistic fresher salary band"],
            },
            {
                "title": "IBPS Specialist Officer — IT Officer (Scale I)",
                "company": "IBPS (Participating Public Sector Banks)",
                "organization": "Institute of Banking Personnel Selection",
                "logo_text": "IB",
                "logo_bg": "bg-emerald-600",
                "sector": "Banking",
                "category": "Government IT Officer",
                "employment_type": "Full-time",
                "work_mode": "Onsite",
                "city": "Pan-India",
                "state": "All States",
                "salary_min_lpa": 8.5,
                "salary_max_lpa": 11.5,
                "salary_label": "Scale I Pay + Allowances",
                "fresher_eligible": True,
                "degree_requirements": ["MCA", "B.E./B.Tech (CS/IT)"],
                "required_skills": ["DBMS", "SQL", "Computer Networks", "Operating Systems"],
                "preferred_skills": ["Cyber Security", "Data Structures"],
                "description": "Specialist IT Officer cadre in public sector banks.",
                "responsibilities": ["Maintain core banking database integrity and network security."],
                "source_name": "Official IBPS Portal Reference",
                "source_url": "https://www.ibps.in/",
                "official_apply_url": "https://www.ibps.in/",
                "official_notification_url": "https://www.ibps.in/",
                "posted_date": "2026-11-20",
                "deadline_date": "2026-12-18",
                "provenance": "Official Portal Ref",
                "verification_timestamp": "Verify active cycle on ibps.in",
                "trust_risk_level": "Low Risk",
                "trust_indicators": ["Official ibps.in domain reference"],
                "gov_meta": {
                    "vacancy_count": 170,
                    "pay_level": "JMGS-I",
                    "age_limit": "20 – 30 years",
                    "selection_process": ["Online Prelims", "Online Mains", "Interview"],
                    "exam_stages": ["Prelims", "Mains IT Knowledge", "Interview"],
                    "lifecycle_status": "Deadline Approaching",
                },
            },
        ]

        for jdata in seed_jobs:
            gov_meta = jdata.pop("gov_meta", None)
            job = Job(
                source_id=src.id,
                normalized_title=jdata["title"].lower(),
                **jdata,
            )
            db.add(job)
            db.flush()
            for sk in jdata["required_skills"]:
                db.add(JobSkill(job_id=job.id, skill_name=sk, normalized_name=sk.lower(), is_mandatory=True))
            if gov_meta:
                db.add(GovNotification(job_id=job.id, **gov_meta))

    if db.query(Resource).count() == 0:
        db.add_all(
            [
                Resource(
                    title="SQLBolt — Interactive SQL Lessons & Exercises",
                    provider="SQLBolt",
                    topic="SQL Queries & Joins",
                    subject="SQL & DBMS",
                    url="https://sqlbolt.com/",
                    resource_type="Practice",
                    is_free=True,
                    verification_status="Curated Free",
                    difficulty="Beginner",
                    sequence_order=1,
                    language="English",
                    description="Hands-on browser exercises covering SELECT, JOINs, and aggregations.",
                ),
                Resource(
                    title="Kaggle Learn — Pandas & Intro to Machine Learning",
                    provider="Kaggle",
                    topic="Pandas & Machine Learning",
                    subject="AI & Data Science",
                    url="https://www.kaggle.com/learn",
                    resource_type="Course",
                    is_free=True,
                    verification_status="Curated Free",
                    difficulty="Beginner",
                    sequence_order=2,
                    language="English",
                    description="Short notebook-driven free micro-courses with hands-on datasets.",
                ),
                Resource(
                    title="Microsoft Learn — Power BI Data Analyst Path",
                    provider="Microsoft Learn",
                    topic="Power BI & DAX",
                    subject="BI & Reporting",
                    url="https://learn.microsoft.com/en-us/training/powerplatform/power-bi",
                    resource_type="Documentation",
                    is_free=True,
                    verification_status="Official Verified",
                    difficulty="Intermediate",
                    sequence_order=3,
                    language="English",
                    description="Official free Microsoft curriculum for data modeling and DAX.",
                ),
                Resource(
                    title="NPTEL — DBMS & Computer Networks",
                    provider="NPTEL / SWAYAM",
                    topic="DBMS, Normalization & Networking",
                    subject="CS Core (IBPS SO / NIC)",
                    url="https://nptel.ac.in/",
                    resource_type="Course",
                    is_free=True,
                    verification_status="Official Verified",
                    difficulty="Intermediate",
                    sequence_order=4,
                    language="English",
                    description="University-grade IIT lectures for NIC Scientist-B & IBPS SO IT.",
                ),
                Resource(
                    title="FastAPI Official Documentation & Tutorial",
                    provider="FastAPI",
                    topic="REST APIs & Pydantic",
                    subject="Backend Engineering",
                    url="https://fastapi.tiangolo.com/tutorial/",
                    resource_type="Documentation",
                    is_free=True,
                    verification_status="Official Verified",
                    difficulty="Intermediate",
                    sequence_order=5,
                    language="English",
                    description="Official guide covering async endpoints, Pydantic, and OpenAPI.",
                ),
                Resource(
                    title="HackerRank SQL & Python Practice Tracks",
                    provider="HackerRank",
                    topic="Coding & SQL Assessments",
                    subject="Technical Practice",
                    url="https://www.hackerrank.com/domains/sql",
                    resource_type="Practice",
                    is_free=True,
                    verification_status="Curated Free",
                    difficulty="Intermediate",
                    sequence_order=6,
                    language="English",
                    description="Timed SQL and Python screening problems.",
                ),
            ]
        )

    if db.query(QuizQuestionRecord).count() == 0:
        db.add_all(
            [
                QuizQuestionRecord(
                    topic="SQL Window Functions",
                    subject="SQL & DBMS",
                    source_label="AI-Generated Practice",
                    source_note="AI-generated practice question (not an official PYQ).",
                    difficulty="Medium",
                    question_text="Which SQL window function assigns the same rank to tied rows without leaving gaps?",
                    options_json=["ROW_NUMBER()", "RANK()", "DENSE_RANK()", "NTILE()"],
                    correct_index=2,
                    explanation="DENSE_RANK() assigns identical ranks to ties without skipping subsequent rank numbers.",
                ),
                QuizQuestionRecord(
                    topic="Normalization & Keys",
                    subject="CS Core (IBPS SO / NIC)",
                    source_label="AI-Generated Practice",
                    source_note="AI-generated practice question for IT Officer DBMS revision.",
                    difficulty="Medium",
                    question_text="A relation is in 3NF and every determinant in non-trivial X -> Y is a superkey. Which normal form is satisfied?",
                    options_json=["1NF only", "2NF only", "BCNF", "Unnormalized Form"],
                    correct_index=2,
                    explanation="BCNF requires every determinant of every non-trivial functional dependency to be a superkey.",
                ),
                QuizQuestionRecord(
                    topic="IPv4 Subnetting & OSI",
                    subject="Computer Networks",
                    source_label="AI-Generated Practice",
                    source_note="AI-generated practice question for NIC / IBPS networking.",
                    difficulty="Medium",
                    question_text="How many usable host IP addresses exist in an IPv4 /26 subnet?",
                    options_json=["30", "62", "64", "126"],
                    correct_index=1,
                    explanation="A /26 mask leaves 6 host bits: 2^6 - 2 = 62 usable hosts.",
                ),
                QuizQuestionRecord(
                    topic="Model Evaluation Metrics",
                    subject="AI & Data Science",
                    source_label="AI-Generated Practice",
                    source_note="AI-generated practice question for ML Intern interviews.",
                    difficulty="Easy",
                    question_text="On an imbalanced fraud dataset (1% positives), which metric is most informative alongside Recall?",
                    options_json=["Raw Accuracy", "Precision-Recall AUC / F1", "MSE", "R-Squared"],
                    correct_index=1,
                    explanation="Raw accuracy hides minority-class errors; PR-AUC and F1 directly measure positive class quality.",
                ),
            ]
        )

    demo_ref = db.query(User).filter(User.email == DEFAULT_DEMO_EMAIL).first()
    if demo_ref and db.query(StudyTask).filter(StudyTask.user_id == demo_ref.id).count() == 0:
        db.add_all(
            [
                StudyTask(
                    user_id=demo_ref.id,
                    title="SQL Window Functions (RANK, DENSE_RANK, Moving Avg)",
                    subject="SQL & DBMS",
                    target_job_or_exam="Junior Data Analyst",
                    scheduled_date="2026-11-29",
                    duration_mins=60,
                    completed=True,
                    notes="Completed 10 SQLBolt/HackerRank queries.",
                ),
                StudyTask(
                    user_id=demo_ref.id,
                    title="DBMS Normalization (1NF to BCNF) & ACID Transactions",
                    subject="CS Core (IBPS SO / NIC)",
                    target_job_or_exam="IBPS SO IT Officer",
                    scheduled_date="2026-11-30",
                    duration_mins=75,
                    completed=False,
                    notes="Focus on functional dependency closures.",
                ),
                StudyTask(
                    user_id=demo_ref.id,
                    title="Computer Networks: TCP Congestion Control & Subnetting",
                    subject="Computer Networks",
                    target_job_or_exam="NIC Scientist-B / IBPS SO",
                    scheduled_date="2026-12-01",
                    duration_mins=90,
                    completed=False,
                    notes="Practice CIDR /26 and /27 subnet masks.",
                ),
            ]
        )

    if demo_ref and db.query(TopicMasteryRecord).filter(TopicMasteryRecord.user_id == demo_ref.id).count() == 0:
        db.add_all(
            [
                TopicMasteryRecord(
                    user_id=demo_ref.id,
                    subject="SQL & DBMS",
                    topic="SQL Window Functions",
                    attempted=24,
                    correct=21,
                    avg_time_sec=38,
                    mastery_score=88,
                    last_revised="2026-11-28",
                ),
                TopicMasteryRecord(
                    user_id=demo_ref.id,
                    subject="CS Core (IBPS SO / NIC)",
                    topic="Normalization & Keys",
                    attempted=18,
                    correct=11,
                    avg_time_sec=54,
                    mastery_score=61,
                    last_revised="2026-11-25",
                ),
                TopicMasteryRecord(
                    user_id=demo_ref.id,
                    subject="Computer Networks",
                    topic="IPv4 Subnetting & OSI",
                    attempted=16,
                    correct=8,
                    avg_time_sec=65,
                    mastery_score=50,
                    last_revised="2026-11-21",
                ),
                TopicMasteryRecord(
                    user_id=demo_ref.id,
                    subject="AI & Data Science",
                    topic="Model Evaluation Metrics",
                    attempted=15,
                    correct=13,
                    avg_time_sec=41,
                    mastery_score=87,
                    last_revised="2026-11-27",
                ),
            ]
        )

    db.commit()
