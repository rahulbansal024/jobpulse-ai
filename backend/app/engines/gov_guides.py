from typing import Any, Dict, List


_COMMON_DOCS = [
    "10th & 12th Mark Sheets / Certificates (DOB & identity verification)",
    "Graduation / MCA / B.Tech Semester Mark Sheets & Provisional/Final Degree",
    "Recent Passport-Size Photograph & Scanned Signature (check portal KB/dimension limits)",
    "Valid Government Photo ID (Aadhaar / PAN / Passport / Voter ID)",
    "Category / EWS / PwBD / Domicile Certificate (if claiming reservation or fee exemption)",
]

_PORTAL_GUIDES: Dict[str, Dict[str, Any]] = {
    "SSC": {
        "portalName": "Staff Selection Commission (ssc.gov.in — OTR Portal)",
        "defaultFee": "₹100 (Gen/OBC Male) · Exempt for Women, SC, ST, PwBD & ESM",
        "defaultAge": "18 – 30 years (post-wise; check official SSC notice)",
        "defaultSelection": ["Tier-I CBT", "Tier-II CBT / Skill or Technical Paper", "Document Verification"],
        "defaultStages": ["Computer Based Examination (Tier I)", "Tier II / Domain Paper", "DV"],
        "howToApplySteps": [
            "Open https://ssc.gov.in/ and click 'Login or Register' to complete One-Time Registration (OTR) using Aadhaar, mobile OTP, and email OTP.",
            "Note your generated SSC Registration Number and reset the temporary password on first login.",
            "Log in with your OTR credentials, select the active recruitment advertisement, and click 'Apply'.",
            "Verify pre-filled personal and educational details (10th, Graduation/MCA), choose exam centre preferences, and confirm category/age relaxation details.",
            "Capture or upload live photograph and scanned signature strictly within ssc.gov.in pixel & size rules.",
            "Pay the examination fee online via BHIM UPI / Net Banking / RuPay Card (if not fee-exempt) and download the submitted application PDF + fee receipt.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "SSC OTR Registration Number & Active Mobile/Email for OTP",
        ],
    },
    "RPSC": {
        "portalName": "Rajasthan SSO Portal (sso.rajasthan.gov.in) → Recruitment Portal",
        "defaultFee": "₹600 (One-Time Registration Gen/Creamy Layer) · ₹400 (Reserved/Rajasthan Domicile)",
        "defaultAge": "21 – 40 years (check official RPSC notification cutoff)",
        "defaultSelection": ["Written Examination (Objective Papers)", "Interview / Document Verification (as applicable)"],
        "defaultStages": ["Written Exam Paper I & Paper II", "Document Verification"],
        "howToApplySteps": [
            "Visit https://sso.rajasthan.gov.in/ and register or sign in with your Rajasthan SSO ID (Jan Aadhaar / Google / Citizen registration).",
            "Open the 'Recruitment Portal' app from your SSO dashboard and complete One-Time Registration (OTR) profile & Aadhaar e-KYC.",
            "If this is your first Rajasthan state exam under OTR, pay the one-time OTR fee inside Recruitment Portal.",
            "Locate the active RPSC recruitment (e.g., Programmer / Technical Cadre) under 'Ongoing Recruitments' and click 'Apply Now'.",
            "Verify MCA / B.Tech qualification details, domicile/category status, upload white-background passport photo & signature, and submit.",
            "Save the final RPSC Application ID and print the submitted form PDF for Document Verification.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "Rajasthan SSO ID Credentials & Aadhaar / Jan Aadhaar (if Rajasthan domicile)",
            "RPSC OTR Fee Receipt / OTR Profile Verification",
        ],
    },
    "RSSB": {
        "portalName": "Rajasthan SSO Portal (sso.rajasthan.gov.in) → RSSB Recruitment",
        "defaultFee": "₹600 (OTR Gen) · ₹400 (SC/ST/OBC-NCL/MBC/EWS/PwBD)",
        "defaultAge": "18 – 40 years (check official RSSB notification)",
        "defaultSelection": ["Written Examination (OMR/CBT)", "Typing / Skill Test (if notified)", "Document Verification"],
        "defaultStages": ["Written Examination", "Document Verification"],
        "howToApplySteps": [
            "Sign in to https://sso.rajasthan.gov.in/ using your SSO ID and launch the 'Recruitment Portal' app.",
            "Ensure One-Time Registration (OTR) details, Aadhaar KYC, and category information match your academic certificates.",
            "Select the RSSB Computer Instructor / Informatics Assistant / Programmer notification under Ongoing Recruitments.",
            "Confirm educational eligibility (MCA / B.Tech / PGDCA / Graduate as specified), upload passport photo & signature, and preview carefully.",
            "Complete OTR fee payment if pending, submit the form, and archive the Application Number & PDF printout.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "Rajasthan SSO ID & OTR Reference",
            "RSCIT / O-Level / PGDCA / MCA Certificate (as required by the specific RSSB post)",
        ],
    },
    "IBPS": {
        "portalName": "IBPS Online Application Portal (ibpsonline.ibps.in / ibps.in)",
        "defaultFee": "₹850 (Gen/OBC/EWS) · ₹175 (SC/ST/PwBD)",
        "defaultAge": "20 – 30 years (check official IBPS CRP notification)",
        "defaultSelection": ["Online Preliminary Exam", "Online Mains Exam (Professional Knowledge)", "Common Interview"],
        "defaultStages": ["Prelims", "Mains (IT / Specialist Knowledge)", "Interview"],
        "howToApplySteps": [
            "Visit https://www.ibps.in/ and open the active CRP Specialist Officers (SO) / PO / Clerk recruitment link.",
            "Click 'Click here for New Registration', enter name, mobile number, and email ID to receive your provisional Registration Number & Password.",
            "Upload your scanned Photograph, Signature, Left Thumb Impression, and Handwritten Declaration in exact IBPS JPEG size limits.",
            "Fill in graduation and MCA/B.Tech percentage & passing date details carefully, then select participating bank preferences in priority order.",
            "Review every field before pressing 'Complete Registration' (no edits allowed after final submit), pay fee online, and download the e-Receipt & Application PDF.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "Left Thumb Impression scan (black/blue ink on white paper)",
            "Self-written IBPS Handwritten Declaration scan (exact wording from notification)",
        ],
    },
    "NIC": {
        "portalName": "NIELIT / NIC Recruitment Portal (nielit.gov.in / calicut.nielit.in)",
        "defaultFee": "₹800 (Gen/OBC) · Exempt for SC/ST/PwBD/Women candidates",
        "defaultAge": "Up to 30 years (Gen; relaxations as per Central Govt norms)",
        "defaultSelection": ["Written Examination (65% Technical + 35% Generic)", "Interview (for Scientist-B)"],
        "defaultStages": ["CBT/OMR Technical + Generic Exam", "Personal Interview (Scientist-B)"],
        "howToApplySteps": [
            "Open https://www.nic.gov.in/work-with-us/ or the linked NIELIT recruitment microsite specified in the official NIC advertisement.",
            "Register as a new candidate with a valid email ID and mobile number to activate your login.",
            "Fill personal details, choose preferred post (Scientist-B / Scientific Officer / Technical Assistant), and enter B.Tech/MCA/M.Sc percentage.",
            "Upload photo, signature, and qualifying degree/semester mark sheet PDFs in the required format.",
            "Pay application fee online (if applicable), lock and submit the application, and retain the printout with registration ID.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "Consolidated Mark Sheet / Degree Certificate proving 60%+ aggregate (as notified)",
        ],
    },
    "ISRO": {
        "portalName": "ISRO ICRB Recruitment Portal (isro.gov.in/Careers.html)",
        "defaultFee": "₹250 – ₹750 (verify processing/exam fee & refund clause in official ICRB PDF)",
        "defaultAge": "18 – 28 / 35 years (post-dependent; verify official ISRO advt)",
        "defaultSelection": ["Written Test", "Interview / Skill Test (for Technical posts)"],
        "defaultStages": ["Written Examination", "Interview / Skill Test"],
        "howToApplySteps": [
            "Visit https://www.isro.gov.in/Careers.html and select the active ICRB Scientist/Engineer or Technical Assistant advertisement.",
            "Read post codes and branch/MCA/B.Sc/B.Tech eligibility codes carefully before clicking 'Apply Online'.",
            "Complete registration, enter academic marks semester-wise accurately, and select your preferred written test city.",
            "Upload passport photo & signature scans, pay the fee via Bharatkosh / SBI Collect / Net Banking link as instructed, and save the Registration Number.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "Semester-wise CGPA-to-Percentage conversion proof (if issued by university)",
        ],
    },
    "DRDO": {
        "portalName": "DRDO RAC / CEPTAM Portal (rac.gov.in / drdo.gov.in)",
        "defaultFee": "₹100 (Gen/OBC/EWS Male) · Exempt for SC/ST/PwBD/Women",
        "defaultAge": "Up to 28 / 30 years (post-dependent; check official RAC/CEPTAM PDF)",
        "defaultSelection": ["GATE Shortlisting / CBT Tier-I & II", "Personal Interview / Skill Test"],
        "defaultStages": ["Screening / CBT", "Technical Interview / Trade Test"],
        "howToApplySteps": [
            "Open https://rac.gov.in/ (for Scientist-B) or https://www.drdo.gov.in/careers (for CEPTAM STA-B) and register with email & mobile.",
            "Verify whether GATE score or CBT written exam applies to the exact post code in the PDF.",
            "Upload scanned photograph, signature, ID proof, and degree/mark sheets (self-attested PDFs if requested).",
            "Submit application, pay fee online if required, and save the locked application copy before closing date.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "GATE Scorecard (if applying to GATE-based Scientist-B post)",
        ],
    },
    "RRB": {
        "portalName": "Railway Recruitment Board Portal (rrbapply.gov.in)",
        "defaultFee": "₹500 (Gen/OBC/EWS; partial refund after CBT-1) · ₹250 (SC/ST/Female/EBC)",
        "defaultAge": "18 – 33 / 36 years (post-dependent; verify official RRB CEN PDF)",
        "defaultSelection": ["CBT Stage 1", "CBT Stage 2", "Document Verification & Medical Exam"],
        "defaultStages": ["CBT-1", "CBT-2", "DV & Medical"],
        "howToApplySteps": [
            "Visit https://www.rrbapply.gov.in/ and create an RRB 'Create an Account' profile using Aadhaar verification or verified Photo ID.",
            "Log in and select your target RRB Zone carefully (zone selection cannot usually be changed later).",
            "Verify educational qualifications (Degree / MCA / Diploma as applicable), enter bank details for CBT-1 fee refund, and upload photo & signature.",
            "Pay application fee online and download the confirmation page & payment receipt.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "Candidate Bank Account Details (IFSC & Account No. for CBT-1 fee refund)",
        ],
    },
    "UPSC": {
        "portalName": "UPSC Online Application Portal (upsconline.nic.in)",
        "defaultFee": "₹25 – ₹100 (Gen/OBC/EWS Male) · Exempt for Female/SC/ST/PwBD",
        "defaultAge": "21 – 32 / 35 years (check official UPSC advertisement)",
        "defaultSelection": ["Recruitment Test / Prelims & Mains", "Personality Test / Interview"],
        "defaultStages": ["Written / Recruitment Test", "Interview / Personality Test"],
        "howToApplySteps": [
            "Open https://upsconline.nic.in/ and complete One Time Registration (OTR) once.",
            "Sign in with Email/Mobile/OTR ID, verify personal profile, and open the active UPSC notification.",
            "Complete application Part I & Part II (fee payment, exam centre selection, photo/signature & ID proof PDF upload).",
            "Download the final submitted application PDF immediately after locking.",
        ],
        "documentsChecklist": _COMMON_DOCS,
    },
    "CDAC": {
        "portalName": "C-DAC Careers Portal (cdac.in/careers)",
        "defaultFee": "₹0 – ₹500 (post-dependent; many Project Engineer roles have zero fee)",
        "defaultAge": "Up to 35 / 37 years (post-dependent; verify official C-DAC advt)",
        "defaultSelection": ["Shortlisting / Written Test", "Technical Interview"],
        "defaultStages": ["Technical Screening", "Technical & HR Interview"],
        "howToApplySteps": [
            "Open https://www.cdac.in/index.aspx?id=current_jobs and filter by centre (Pune, Bengaluru, Delhi, Jaipur, Noida).",
            "Select the active Project Engineer / Technical Officer post matching MCA / B.Tech (CS/IT).",
            "Register via email OTP, enter semester marks, upload resume PDF, photo & signature, and submit before deadline.",
            "Save the C-DAC Application Reference Number for interview shortlisting updates.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "Updated Technical Resume (PDF) & Experience/Internship Letters (if any)",
        ],
    },
    "PSU": {
        "portalName": "Official PSU Recruitment Portal (NTPC / IOCL / ONGC / BHEL Careers)",
        "defaultFee": "₹300 – ₹500 (Gen/OBC/EWS) · Exempt for SC/ST/PwBD/Ex-SM",
        "defaultAge": "Up to 27 – 30 years (Executive Trainee / Officer; check PSU PDF)",
        "defaultSelection": ["GATE CS / CBT Technical Exam", "Group Discussion & Personal Interview"],
        "defaultStages": ["CBT / GATE Shortlisting", "GD & Technical Interview", "Medical & DV"],
        "howToApplySteps": [
            "Open the official PSU career portal (e.g., careers.ntpc.co.in, iocl.com, ongcindia.com) and verify active Executive Trainee / IT Officer advertisement.",
            "Check whether the cycle uses GATE CS score or an independent CBT Computer Science test.",
            "Register with email/mobile, fill 10th/12th/Graduation/MCA marks, upload photo, signature & category certificate.",
            "Pay application fee online (if applicable) and save the locked PSU Application Slip.",
        ],
        "documentsChecklist": [
            *_COMMON_DOCS,
            "GATE CS Scorecard (when GATE-based shortlisting applies)",
        ],
    },
    "COURT": {
        "portalName": "High Court / District Court Recruitment Portal (hcraj.nic.in / ecourts.gov.in)",
        "defaultFee": "₹500 – ₹750 (Gen) · ₹400 – ₹500 (OBC/EWS/SC/ST)",
        "defaultAge": "18 – 40 years (check official High Court notification)",
        "defaultSelection": ["Written Screening Test", "Computer Efficiency & Speed Test / Interview", "Document Verification"],
        "defaultStages": ["Written Exam", "Computer / Skill Test", "DV"],
        "howToApplySteps": [
            "Open the official High Court recruitment portal (e.g., https://hcraj.nic.in/hcraj/recruitment.php) and read the post notification.",
            "Complete candidate registration using SSO/portal login, Aadhaar/Photo ID, and active mobile number.",
            "Enter 10th/12th/Computer certificate (RSCIT/COPA) details carefully, upload photo & signature, and pay fee.",
            "Download the submitted application receipt and keep originals ready for skill/DV rounds.",
        ],
        "documentsChecklist": [
            "10th & 12th Mark Sheets / Certificates (DOB verification)",
            "RSCIT / CCC / COPA / Computer Operations Certificate (if notified)",
            "Recent Passport-Size Photograph & Scanned Signature",
            "Valid Government Photo ID & Rajasthan/State Domicile Certificate",
        ],
    },
}

_DEFAULT_GOV_GUIDE: Dict[str, Any] = {
    "portalName": "Official Government Recruitment Portal",
    "defaultFee": "Verify exact category-wise fee in Official Notification PDF",
    "defaultAge": "Verify post-wise age limit & relaxation in Official Notification PDF",
    "defaultSelection": ["Written Test / CBT", "Skill Test / Interview (if applicable)", "Document Verification"],
    "defaultStages": ["Written Exam", "Interview / DV"],
    "howToApplySteps": [
        "Open the Official Notification link first and verify post-code eligibility, MCA/Graduate degree acceptance, and final result cutoff date.",
        "Open the Official Apply Portal, complete One-Time Registration (OTR) with your active email and mobile number.",
        "Fill personal, category, and academic records carefully matching your 10th & degree certificates.",
        "Upload passport photograph, signature, and required certificates in the prescribed format/size.",
        "Pay application fee through official online gateway (if applicable) and download the final submitted application PDF.",
    ],
    "documentsChecklist": _COMMON_DOCS,
}


def resolve_gov_portal_guide(
    title: str = "",
    company: str = "",
    organization: str = "",
    source_name: str = "",
    apply_url: str = "",
) -> Dict[str, Any]:
    """Match a Gov/Banking/PSU job to its official recruitment portal steps without fabricating dates."""
    hay = " ".join([title or "", company or "", organization or "", source_name or "", apply_url or ""]).lower()
    if "rpsc" in hay:
        return _PORTAL_GUIDES["RPSC"]
    if "rssb" in hay or "rsmssb" in hay:
        return _PORTAL_GUIDES["RSSB"]
    if "ibps" in hay:
        return _PORTAL_GUIDES["IBPS"]
    if "nic " in hay or "nic.gov" in hay or "nielit" in hay or "national informatics" in hay:
        return _PORTAL_GUIDES["NIC"]
    if "isro" in hay:
        return _PORTAL_GUIDES["ISRO"]
    if "drdo" in hay or "rac.gov" in hay:
        return _PORTAL_GUIDES["DRDO"]
    if "ssc" in hay or "staff selection" in hay:
        return _PORTAL_GUIDES["SSC"]
    if "rrb" in hay or "railway" in hay:
        return _PORTAL_GUIDES["RRB"]
    if "upsc" in hay:
        return _PORTAL_GUIDES["UPSC"]
    if "c-dac" in hay or "cdac" in hay:
        return _PORTAL_GUIDES["CDAC"]
    if "psu" in hay or "ntpc" in hay or "iocl" in hay or "ongc" in hay or "bhel" in hay:
        return _PORTAL_GUIDES["PSU"]
    if "court" in hay or "hcraj" in hay:
        return _PORTAL_GUIDES["COURT"]
    return _DEFAULT_GOV_GUIDE
