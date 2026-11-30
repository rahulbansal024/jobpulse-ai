import { JobRecord } from '../types';

export interface GovPortalGuide {
  portalName: string;
  defaultFee: string;
  defaultAge: string;
  defaultSelection: string[];
  defaultStages: string[];
  howToApplySteps: string[];
  documentsChecklist: string[];
}

const COMMON_DOCS: string[] = [
  '10th & 12th Mark Sheets / Certificates (DOB & identity verification)',
  'Graduation / MCA / B.Tech Semester Mark Sheets & Provisional/Final Degree',
  'Recent Passport-Size Photograph & Scanned Signature (check portal KB limits)',
  'Valid Government Photo ID (Aadhaar / PAN / Passport / Voter ID)',
  'Category / EWS / PwBD / Domicile Certificate (if claiming reservation or fee exemption)',
];

const GUIDES: Record<string, GovPortalGuide> = {
  SSC: {
    portalName: 'Staff Selection Commission (ssc.gov.in — OTR Portal)',
    defaultFee: '₹100 (Gen/OBC Male) · Exempt for Women, SC, ST, PwBD & ESM',
    defaultAge: '18 – 30 years (post-wise; check official SSC notice)',
    defaultSelection: ['Tier-I CBT', 'Tier-II CBT / Skill or Technical Paper', 'Document Verification'],
    defaultStages: ['Computer Based Examination (Tier I)', 'Tier II / Domain Paper', 'DV'],
    howToApplySteps: [
      "Open https://ssc.gov.in/ and click 'Login or Register' to complete One-Time Registration (OTR) using Aadhaar, mobile OTP, and email OTP.",
      'Note your generated SSC Registration Number and reset the temporary password on first login.',
      "Log in with OTR credentials, select the active recruitment advertisement, and click 'Apply'.",
      'Verify pre-filled personal & academic details (10th, Graduation/MCA), choose exam centres, and confirm category/age relaxation.',
      'Upload or capture live photograph & scanned signature within ssc.gov.in pixel and size guidelines.',
      'Pay examination fee online via BHIM UPI / Net Banking / RuPay Card (if applicable) and download the submitted form PDF.',
    ],
    documentsChecklist: [...COMMON_DOCS, 'SSC OTR Registration Number & Active Mobile/Email for OTP'],
  },
  RPSC: {
    portalName: 'Rajasthan SSO Portal (sso.rajasthan.gov.in) → Recruitment Portal',
    defaultFee: '₹600 (One-Time Registration Gen/Creamy Layer) · ₹400 (Reserved/Rajasthan Domicile)',
    defaultAge: '21 – 40 years (check official RPSC notification cutoff)',
    defaultSelection: ['Written Examination (Objective Papers)', 'Interview / Document Verification'],
    defaultStages: ['Written Exam Paper I & Paper II', 'Document Verification'],
    howToApplySteps: [
      'Visit https://sso.rajasthan.gov.in/ and sign in or register using your Rajasthan SSO ID (Jan Aadhaar / Citizen login).',
      "Open the 'Recruitment Portal' app from your SSO dashboard and complete One-Time Registration (OTR) & Aadhaar e-KYC.",
      'Pay the one-time OTR fee inside Recruitment Portal if not previously paid.',
      "Select the active RPSC post (e.g., Programmer / Technical Cadre) under 'Ongoing Recruitments' and click 'Apply Now'.",
      'Verify MCA / B.Tech qualification details, domicile/category status, upload white-background passport photo & signature, and submit.',
      'Download the final RPSC Application PDF and keep the Application ID ready for Document Verification.',
    ],
    documentsChecklist: [
      ...COMMON_DOCS,
      'Rajasthan SSO ID Credentials & Aadhaar / Jan Aadhaar (if Rajasthan domicile)',
      'RPSC OTR Fee Receipt / OTR Profile Verification',
    ],
  },
  RSSB: {
    portalName: 'Rajasthan SSO Portal (sso.rajasthan.gov.in) → RSSB Recruitment',
    defaultFee: '₹600 (OTR Gen) · ₹400 (SC/ST/OBC-NCL/MBC/EWS/PwBD)',
    defaultAge: '18 – 40 years (check official RSSB notification)',
    defaultSelection: ['Written Examination (OMR/CBT)', 'Typing / Skill Test (if notified)', 'Document Verification'],
    defaultStages: ['Written Examination', 'Document Verification'],
    howToApplySteps: [
      "Sign in to https://sso.rajasthan.gov.in/ with your SSO ID and open the 'Recruitment Portal' app.",
      'Verify your One-Time Registration (OTR) profile and Aadhaar KYC match your academic certificates.',
      'Select the RSSB Computer Instructor / Informatics Assistant / Programmer recruitment under Ongoing Recruitments.',
      'Confirm MCA / BCA / B.Tech / PGDCA qualification eligibility, upload photo & signature, and preview before final submission.',
      'Complete OTR fee payment if pending, submit, and archive the Application Number & PDF printout.',
    ],
    documentsChecklist: [
      ...COMMON_DOCS,
      'Rajasthan SSO ID & OTR Reference',
      'RSCIT / O-Level / PGDCA / MCA Certificate (as specified by post)',
    ],
  },
  IBPS: {
    portalName: 'IBPS Online Application Portal (ibpsonline.ibps.in / ibps.in)',
    defaultFee: '₹850 (Gen/OBC/EWS) · ₹175 (SC/ST/PwBD)',
    defaultAge: '20 – 30 years (check official IBPS CRP notification)',
    defaultSelection: ['Online Preliminary Exam', 'Online Mains Exam (Professional Knowledge)', 'Common Interview'],
    defaultStages: ['Prelims', 'Mains (IT / Specialist Knowledge)', 'Interview'],
    howToApplySteps: [
      'Visit https://www.ibps.in/ and open the active CRP Specialist Officers (SO) / PO / Clerk recruitment link.',
      "Click 'Click here for New Registration' and generate your provisional Registration Number & Password.",
      'Upload scanned Photograph, Signature, Left Thumb Impression, and Handwritten Declaration matching exact IBPS JPEG size limits.',
      'Enter graduation & MCA percentage/passing dates accurately and rank participating bank preferences.',
      "Review carefully before 'Complete Registration', pay fee online, and save the e-Receipt & Application PDF.",
    ],
    documentsChecklist: [
      ...COMMON_DOCS,
      'Left Thumb Impression scan (black/blue ink on white paper)',
      'Self-written IBPS Handwritten Declaration scan (exact notification text)',
    ],
  },
  NIC: {
    portalName: 'NIELIT / NIC Recruitment Portal (nielit.gov.in / nic.gov.in)',
    defaultFee: '₹800 (Gen/OBC) · Exempt for SC/ST/PwBD/Women candidates',
    defaultAge: 'Up to 30 years (Gen; relaxations as per Central Govt norms)',
    defaultSelection: ['Written Examination (65% Technical + 35% Generic)', 'Interview (Scientist-B)'],
    defaultStages: ['CBT/OMR Technical + Generic Exam', 'Personal Interview'],
    howToApplySteps: [
      'Open https://www.nic.gov.in/work-with-us/ or the linked NIELIT recruitment portal referenced in the official advertisement.',
      'Register with a valid email & mobile number to activate candidate login.',
      'Select preferred post (Scientist-B / Scientific Officer), enter B.Tech/MCA/M.Sc marks, and upload required degree/photo scans.',
      'Pay application fee online (if applicable), lock the form, and download the registration printout.',
    ],
    documentsChecklist: [...COMMON_DOCS, 'Consolidated Mark Sheet / Degree proving required % aggregate'],
  },
  ISRO: {
    portalName: 'ISRO ICRB Recruitment Portal (isro.gov.in/Careers.html)',
    defaultFee: '₹250 – ₹750 (verify processing fee & refund clause in official ICRB PDF)',
    defaultAge: '18 – 28 / 35 years (post-wise; check official ISRO advt)',
    defaultSelection: ['Written Test', 'Interview / Skill Test'],
    defaultStages: ['Written Examination', 'Interview / Skill Test'],
    howToApplySteps: [
      'Visit https://www.isro.gov.in/Careers.html and select the active ICRB Scientist/Engineer or Technical Assistant advertisement.',
      'Check post codes and MCA / B.E./B.Tech eligibility notes carefully before opening Apply Online.',
      'Complete registration, enter semester-wise marks, choose written test city, upload photo & signature, and submit.',
      'Pay fee via Bharatkosh / SBI Collect / Net Banking link as instructed and retain your Registration Number.',
    ],
    documentsChecklist: [...COMMON_DOCS, 'University CGPA-to-Percentage conversion proof (if applicable)'],
  },
  DRDO: {
    portalName: 'DRDO RAC / CEPTAM Portal (rac.gov.in / drdo.gov.in)',
    defaultFee: '₹100 (Gen/OBC/EWS Male) · Exempt for SC/ST/PwBD/Women',
    defaultAge: 'Up to 28 / 30 years (post-wise; check official RAC/CEPTAM PDF)',
    defaultSelection: ['GATE / CBT Tier-I & II', 'Personal Interview / Skill Test'],
    defaultStages: ['Screening / CBT', 'Technical Interview / Trade Test'],
    howToApplySteps: [
      'Open https://rac.gov.in/ (Scientist-B) or https://www.drdo.gov.in/careers (CEPTAM STA-B) and register with email & mobile.',
      'Check whether GATE score or CBT written exam applies to your target post code.',
      'Upload scanned photo, signature, ID proof, and self-attested degree/mark sheets if required.',
      'Pay fee online (if applicable), lock the form, and save the submitted application copy.',
    ],
    documentsChecklist: [...COMMON_DOCS, 'GATE Scorecard (if applying to GATE-based Scientist-B post)'],
  },
  RRB: {
    portalName: 'Railway Recruitment Board Portal (rrbapply.gov.in)',
    defaultFee: '₹500 (Gen/OBC/EWS; partial refund after CBT-1) · ₹250 (SC/ST/Female/EBC)',
    defaultAge: '18 – 33 / 36 years (verify official RRB CEN PDF)',
    defaultSelection: ['CBT Stage 1', 'CBT Stage 2', 'Document Verification & Medical Exam'],
    defaultStages: ['CBT-1', 'CBT-2', 'DV & Medical'],
    howToApplySteps: [
      "Visit https://www.rrbapply.gov.in/ and create an RRB account via Aadhaar e-verification or Photo ID.",
      'Log in and carefully choose your RRB Zone (zone choice is typically final).',
      'Verify educational qualifications (MCA / B.Tech / Degree), enter bank details for CBT-1 fee refund, upload scans, and submit.',
      'Pay fee online and download the final confirmation receipt.',
    ],
    documentsChecklist: [...COMMON_DOCS, 'Bank Account Details (IFSC & Account No. for CBT-1 fee refund)'],
  },
  UPSC: {
    portalName: 'UPSC Online Application Portal (upsconline.nic.in)',
    defaultFee: '₹25 – ₹100 (Gen/OBC/EWS Male) · Exempt for Female/SC/ST/PwBD',
    defaultAge: '21 – 32 / 35 years (check official UPSC notice)',
    defaultSelection: ['Recruitment Test / Prelims & Mains', 'Personality Test / Interview'],
    defaultStages: ['Written / Recruitment Test', 'Interview'],
    howToApplySteps: [
      'Open https://upsconline.nic.in/ and complete One Time Registration (OTR).',
      'Log in, verify profile, select the active UPSC advertisement, and fill Application Part I & II.',
      'Pay fee, upload photo, signature & Photo ID PDF, and download the final submitted PDF.',
    ],
    documentsChecklist: COMMON_DOCS,
  },
  CDAC: {
    portalName: 'C-DAC Careers Portal (cdac.in/careers)',
    defaultFee: '₹0 – ₹500 (post-dependent; many Project Engineer roles have zero fee)',
    defaultAge: 'Up to 35 / 37 years (post-dependent; verify official C-DAC advt)',
    defaultSelection: ['Shortlisting / Written Test', 'Technical Interview'],
    defaultStages: ['Technical Screening', 'Technical & HR Interview'],
    howToApplySteps: [
      'Open https://www.cdac.in/index.aspx?id=current_jobs and filter by centre (Pune, Bengaluru, Delhi, Jaipur, Noida).',
      'Select the active Project Engineer / Technical Officer post matching MCA / B.Tech (CS/IT).',
      'Register via email OTP, enter semester marks, upload resume PDF, photo & signature, and submit.',
      'Save the C-DAC Application Reference Number for interview updates.',
    ],
    documentsChecklist: [...COMMON_DOCS, 'Updated Technical Resume (PDF)'],
  },
  PSU: {
    portalName: 'Official PSU Recruitment Portal (NTPC / IOCL / ONGC / BHEL)',
    defaultFee: '₹300 – ₹500 (Gen/OBC/EWS) · Exempt for SC/ST/PwBD/Ex-SM',
    defaultAge: 'Up to 27 – 30 years (Executive Trainee / Officer; check PSU PDF)',
    defaultSelection: ['GATE CS / CBT Technical Exam', 'Group Discussion & Personal Interview'],
    defaultStages: ['CBT / GATE Shortlisting', 'GD & Technical Interview', 'Medical & DV'],
    howToApplySteps: [
      'Open the official PSU career portal (careers.ntpc.co.in, iocl.com, ongcindia.com) and verify active IT Officer advertisement.',
      'Confirm whether the cycle uses GATE CS score or an independent CBT Computer Science test.',
      'Register, enter 10th/12th/Graduation/MCA marks, upload photo, signature & category certificate, and pay fee online.',
      'Download and archive the locked PSU Application Slip.',
    ],
    documentsChecklist: [...COMMON_DOCS, 'GATE CS Scorecard (if GATE-based shortlisting applies)'],
  },
  COURT: {
    portalName: 'High Court / District Court Recruitment Portal (hcraj.nic.in / ecourts.gov.in)',
    defaultFee: '₹500 – ₹750 (Gen) · ₹400 – ₹500 (OBC/EWS/SC/ST)',
    defaultAge: '18 – 40 years (check official High Court notification)',
    defaultSelection: ['Written Screening Test', 'Computer Efficiency Test / Interview', 'Document Verification'],
    defaultStages: ['Written Exam', 'Computer / Skill Test', 'DV'],
    howToApplySteps: [
      'Open the official High Court recruitment portal (https://hcraj.nic.in/) and read the post notification.',
      'Complete candidate registration with Aadhaar/Photo ID and active mobile number.',
      'Enter 10th/12th/Computer certificate (RSCIT/COPA) details, upload photo & signature, and submit.',
      'Keep the application PDF and original certificates ready for skill/DV rounds.',
    ],
    documentsChecklist: [
      '10th & 12th Mark Sheets / Certificates (DOB verification)',
      'RSCIT / CCC / COPA / Computer Operations Certificate (if notified)',
      'Recent Passport-Size Photograph & Scanned Signature',
      'Valid Government Photo ID & Domicile Certificate',
    ],
  },
};

const DEFAULT_GUIDE: GovPortalGuide = {
  portalName: 'Official Government Recruitment Portal',
  defaultFee: 'Verify exact category-wise fee in Official Notification PDF',
  defaultAge: 'Verify post-wise age limit & relaxation in Official Notification PDF',
  defaultSelection: ['Written Test / CBT', 'Skill Test / Interview (if applicable)', 'Document Verification'],
  defaultStages: ['Written Exam', 'Interview / DV'],
  howToApplySteps: [
    'Read the Official Notification PDF first to verify MCA/Graduate eligibility, post codes, and final result cutoff date.',
    'Open the Official Apply Portal and complete One-Time Registration (OTR) using your active email and mobile.',
    'Enter academic percentages, category, and domicile details accurately matching certificates.',
    'Upload photograph, signature, and required documents, pay fee (if applicable), and archive the submitted PDF.',
  ],
  documentsChecklist: COMMON_DOCS,
};

export function resolveGovPortalGuide(job: JobRecord): GovPortalGuide {
  const backendSteps = job.govMeta?.howToApplySteps ?? [];
  const hay = `${job.title} ${job.company} ${job.organization} ${job.source} ${job.officialApplyUrl}`.toLowerCase();

  let fallback = DEFAULT_GUIDE;
  if (hay.includes('rpsc')) fallback = GUIDES.RPSC;
  else if (hay.includes('rssb') || hay.includes('rsmssb')) fallback = GUIDES.RSSB;
  else if (hay.includes('ibps')) fallback = GUIDES.IBPS;
  else if (hay.includes('nic ') || hay.includes('nic.gov') || hay.includes('nielit') || hay.includes('national informatics')) {
    fallback = GUIDES.NIC;
  } else if (hay.includes('isro')) fallback = GUIDES.ISRO;
  else if (hay.includes('drdo') || hay.includes('rac.gov')) fallback = GUIDES.DRDO;
  else if (hay.includes('ssc') || hay.includes('staff selection')) fallback = GUIDES.SSC;
  else if (hay.includes('rrb') || hay.includes('railway')) fallback = GUIDES.RRB;
  else if (hay.includes('upsc')) fallback = GUIDES.UPSC;
  else if (hay.includes('c-dac') || hay.includes('cdac')) fallback = GUIDES.CDAC;
  else if (hay.includes('psu') || hay.includes('ntpc') || hay.includes('iocl') || hay.includes('ongc') || hay.includes('bhel')) fallback = GUIDES.PSU;
  else if (hay.includes('court') || hay.includes('hcraj')) fallback = GUIDES.COURT;

  return {
    portalName: job.govMeta?.portalName || fallback.portalName,
    defaultFee: job.govMeta?.applicationFee || fallback.defaultFee,
    defaultAge: job.govMeta?.ageLimit || fallback.defaultAge,
    defaultSelection:
      job.govMeta?.selectionProcess && job.govMeta.selectionProcess.length > 0
        ? job.govMeta.selectionProcess
        : fallback.defaultSelection,
    defaultStages:
      job.govMeta?.examStages && job.govMeta.examStages.length > 0
        ? job.govMeta.examStages
        : fallback.defaultStages,
    howToApplySteps: backendSteps.length > 0 ? backendSteps : fallback.howToApplySteps,
    documentsChecklist:
      job.govMeta?.documentsChecklist && job.govMeta.documentsChecklist.length > 0
        ? job.govMeta.documentsChecklist
        : fallback.documentsChecklist,
  };
}
