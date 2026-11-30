from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class GovMetaSchema(BaseModel):
    vacancyCount: Optional[int] = None
    payLevel: Optional[str] = None
    ageLimit: Optional[str] = None
    ageCutoffDate: Optional[str] = None
    ageRelaxation: Optional[str] = None
    applicationFee: Optional[str] = None
    selectionProcess: List[str] = Field(default_factory=list)
    examStages: List[str] = Field(default_factory=list)
    lifecycleStatus: str = "Active"
    portalName: Optional[str] = None
    howToApplySteps: List[str] = Field(default_factory=list)
    documentsChecklist: List[str] = Field(default_factory=list)


class JobCreate(BaseModel):
    title: str
    company: str
    organization: Optional[str] = None
    sector: str = "Private"
    category: str = "Data & Analytics"
    employmentType: str = "Full-time"
    workMode: str = "Hybrid"
    city: str = "India"
    state: str = "Pan-India"
    country: str = "India"
    salaryMinLpa: Optional[float] = None
    salaryMaxLpa: Optional[float] = None
    salaryLabel: str = "Not Disclosed"
    expMinYears: float = 0
    expMaxYears: float = 1
    fresherEligible: bool = True
    degreeRequirements: List[str] = Field(default_factory=list)
    educationTier: Optional[str] = None
    region: Optional[str] = None
    minPercentageOrCgpa: Optional[str] = None
    requiredSkills: List[str] = Field(default_factory=list)
    preferredSkills: List[str] = Field(default_factory=list)
    description: str = ""
    responsibilities: List[str] = Field(default_factory=list)
    source: str = "Manual Entry"
    sourceUrl: str = ""
    officialApplyUrl: str = ""
    officialNotificationUrl: Optional[str] = None
    postedDate: str = ""
    deadlineDate: Optional[str] = None
    examDate: Optional[str] = None
    provenance: str = "Sample Data"
    verificationTimestamp: str = ""
    trustRiskLevel: str = "Low Risk"
    trustIndicators: List[str] = Field(default_factory=list)
    govMeta: Optional[GovMetaSchema] = None


class JobOut(JobCreate):
    id: str
    logoText: str = "JP"
    logoBg: str = "bg-blue-600"
    extraMetadata: Dict[str, Any] = Field(default_factory=dict)
