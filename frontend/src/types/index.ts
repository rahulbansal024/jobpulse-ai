export type NavPage =
  | 'dashboard'
  | 'jobs'
  | 'job-detail'
  | 'gov'
  | 'prep'
  | 'mentor'
  | 'applications'
  | 'calendar'
  | 'analytics'
  | 'profile';

export type ProvenanceTag =
  | 'Sample Data'
  | 'Official Portal Ref'
  | 'AI-Extracted'
  | 'AI-Inferred'
  | 'AI Practice'
  | 'AI-Generated Practice'
  | 'Verified PYQ';

export type SectorType = 'Private' | 'Government' | 'PSU' | 'Banking';

export type EducationTier =
  | '10th Pass'
  | '12th Pass'
  | 'Graduation (Any Degree)'
  | 'MCA / CS-IT';

export type GovRegion =
  | 'All India'
  | 'Rajasthan RPSC & RSSB'
  | 'Central & Banking';

export type EmploymentType =
  | 'Full-time'
  | 'Internship'
  | 'Apprenticeship'
  | 'Graduate Trainee'
  | 'Contract'
  | 'Part-time';

export type WorkMode = 'Remote' | 'Hybrid' | 'Onsite';

export type EligibilityStatus =
  | 'Eligible'
  | 'Likely Eligible'
  | 'Not Eligible'
  | 'Eligibility Unclear';

export type GovLifecycleStatus =
  | 'Active'
  | 'Admit Card'
  | 'Interview Scheduled'
  | 'Deadline Approaching'
  | 'Upcoming'
  | 'Exam Scheduled'
  | 'Result Announced'
  | 'Closed';

export type ApplicationStatus =
  | 'Saved'
  | 'To Apply'
  | 'Applied'
  | 'Assessment'
  | 'Interview'
  | 'Offer'
  | 'Rejected'
  | 'Withdrawn';

export type MentorMode =
  | 'Learn'
  | 'Quiz'
  | 'Exam'
  | 'Revision'
  | 'Weakness'
  | 'Interview'
  | 'Coding';

export type TrustRiskLevel = 'Low Risk' | 'Review Needed' | 'High Risk';

export interface MatchWeights {
  skills: number;
  education: number;
  experience: number;
  careerRelevance: number;
  location: number;
  salary: number;
  jobType: number;
}

export interface EducationItem {
  id: string;
  degree: string;
  specialization: string;
  institution: string;
  graduationYear: number;
  scoreType: 'CGPA' | 'Percentage';
  scoreValue: number;
  isPursuing: boolean;
}

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  techStack: string[];
  url?: string;
}

export interface UserProfile {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  country: string;
  age: number;
  nationality: string;
  category: string;
  headline: string;
  careerGoals: string;
  githubUrl?: string;
  dailyStudyHours: number;
  educations: EducationItem[];
  skills: string[];
  projects: ProjectItem[];
  certifications: string[];
  languages: string[];
  preferredRoles: string[];
  govInterests: string[];
  preferredLocations: string[];
  workModes: WorkMode[];
  sectorPreference: 'Both' | 'Private' | 'Government';
  minSalaryLpa: number;
  educationTiers?: EducationTier[];
  weights: MatchWeights;
}

export interface EligibilityGate {
  criterion: string;
  required: string;
  userValue: string;
  passed: boolean | 'unclear';
}

export interface JobRecord {
  id: string;
  title: string;
  company: string;
  organization: string;
  logoText: string;
  logoBg: string;
  sector: SectorType;
  category: string;
  employmentType: EmploymentType;
  workMode: WorkMode;
  city: string;
  state: string;
  country: string;
  salaryMinLpa?: number;
  salaryMaxLpa?: number;
  salaryLabel: string;
  expMinYears: number;
  expMaxYears: number;
  fresherEligible: boolean;
  degreeRequirements: string[];
  educationTier?: EducationTier;
  region?: string;
  minPercentageOrCgpa?: string;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  responsibilities: string[];
  source: string;
  sourceUrl: string;
  officialApplyUrl: string;
  officialNotificationUrl?: string;
  postedDate: string;
  applyStartDate?: string;
  deadlineDate?: string;
  examDate?: string;
  provenance: ProvenanceTag;
  verificationTimestamp: string;
  trustRiskLevel: TrustRiskLevel;
  trustIndicators: string[];
  // Optional government metadata
  govMeta?: {
    vacancyCount?: number;
    payLevel?: string;
    ageLimit?: string;
    ageCutoffDate?: string;
    ageRelaxation?: string;
    applicationFee?: string;
    selectionProcess: string[];
    examStages: string[];
    lifecycleStatus: GovLifecycleStatus;
    portalName?: string;
    howToApplySteps?: string[];
    documentsChecklist?: string[];
  };
  // Pre-annotated official/inferred notes
  eligibilityOverride?: {
    status: EligibilityStatus;
    explanation: string;
    conditions: string[];
    missingInfo: string[];
    gates: EligibilityGate[];
    citation: string;
  };
  syllabusTopics?: {
    moduleId?: string;
    subject: string;
    weightage?: string;
    topics: string[];
    isEstimated: boolean;
    resourceLinks?: {
      title: string;
      provider: string;
      type: string;
      url: string;
    }[];
  }[];
  interviewFocus?: string[];
}

export interface MatchResult {
  overallScore: number;
  skillRelevanceScore?: number;
  educationTier?: EducationTier;
  skillsScore: number;
  educationScore: number;
  experienceScore: number;
  careerRelevanceScore: number;
  locationScore: number;
  salaryScore: number;
  jobTypeScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  partialSkills: string[];
  explanation: string;
  improvements: string[];
}

export interface ResourceItem {
  id: string;
  title: string;
  provider: string;
  topic: string;
  subject: string;
  url: string;
  resourceType: 'Documentation' | 'Course' | 'YouTube' | 'Practice' | 'Book' | 'Official Portal';
  isFree: boolean;
  verificationStatus: 'Official Verified' | 'Curated Free' | 'Paid Platform';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  sequenceOrder: number;
  language: string;
  description: string;
}

export interface StudyTask {
  id: string;
  title: string;
  subject: string;
  targetJobOrExam: string;
  scheduledDate: string;
  durationMins: number;
  completed: boolean;
  notes: string;
}

export interface TopicMastery {
  id: string;
  subject: string;
  topic: string;
  attempted: number;
  correct: number;
  accuracyPct?: number;
  avgTimeSec: number;
  masteryScore: number;
  needsRevision?: boolean;
  lastRevised: string;
}

export interface QuizQuestion {
  id: string;
  topic: string;
  subject: string;
  sourceLabel: 'AI-Generated Practice' | 'Verified PYQ';
  sourceNote: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ApplicationRecord {
  id: string;
  jobId: string;
  jobTitle: string;
  company: string;
  status: ApplicationStatus;
  appliedDate?: string;
  deadlineDate?: string;
  interviewDate?: string;
  followUpDate?: string;
  resumeUsed: string;
  notes: string;
  contactDetails?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  eventType: 'Deadline' | 'Exam' | 'Interview' | 'Admit Card' | 'Study Task';
  date: string;
  relatedJobId?: string;
  isVerifiedDate: boolean;
  note: string;
}

export interface NotificationItem {
  id: string;
  category: 'Match' | 'Government' | 'Deadline' | 'Study' | 'Application';
  title: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  targetPage: NavPage;
}

export interface CopilotMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  cardTitle?: string;
  bullets?: string[];
  badges?: string[];
  actionLabel?: string;
  actionPage?: NavPage;
  provenanceNote?: string;
  timestamp: string;
}
