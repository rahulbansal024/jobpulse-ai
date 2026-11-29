from typing import List, Optional
from pydantic import BaseModel, Field


class EducationSchema(BaseModel):
    id: Optional[str] = None
    degree: str
    specialization: str = ""
    institution: str = ""
    graduationYear: int = 2026
    scoreType: str = "CGPA"
    scoreValue: float = 0.0
    isPursuing: bool = False


class ProjectSchema(BaseModel):
    id: Optional[str] = None
    title: str
    description: str = ""
    techStack: List[str] = Field(default_factory=list)
    url: Optional[str] = None


class MatchWeightsSchema(BaseModel):
    skills: int = 40
    education: int = 20
    experience: int = 15
    careerRelevance: int = 10
    location: int = 5
    salary: int = 5
    jobType: int = 5


class GitHubUrlPatch(BaseModel):
    githubUrl: str = ""


class ProfilePayload(BaseModel):
    fullName: str
    email: str
    phone: str = ""
    city: str = "Jaipur"
    state: str = "Rajasthan"
    country: str = "India"
    age: int = 23
    nationality: str = "India"
    category: str = "General"
    headline: str = ""
    careerGoals: str = ""
    githubUrl: str = ""
    dailyStudyHours: int = 4
    educations: List[EducationSchema] = Field(default_factory=list)
    skills: List[str] = Field(default_factory=list)
    projects: List[ProjectSchema] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    preferredRoles: List[str] = Field(default_factory=list)
    govInterests: List[str] = Field(default_factory=list)
    preferredLocations: List[str] = Field(default_factory=list)
    workModes: List[str] = Field(default_factory=list)
    sectorPreference: str = "Both"
    minSalaryLpa: float = 4.5
    weights: MatchWeightsSchema = Field(default_factory=MatchWeightsSchema)
