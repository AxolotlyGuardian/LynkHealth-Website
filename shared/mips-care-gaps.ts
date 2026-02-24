export interface MIPSCareGap {
  measureId: string;
  title: string;
  description: string;
  category: "preventive" | "chronic" | "behavioral" | "medication" | "screening";
  conditions: string[];
  ageMin?: number;
  ageMax?: number;
  gender?: "male" | "female";
  frequency: string;
  actions: string[];
  icdCodes?: string[];
}

export const MIPS_CARE_GAPS: MIPSCareGap[] = [
  {
    measureId: "MIPS-001",
    title: "Diabetes: Hemoglobin A1c (HbA1c) Poor Control (>9%)",
    description: "Percentage of patients with diabetes whose most recent HbA1c level is greater than 9.0%",
    category: "chronic",
    conditions: ["diabetes", "diabetes mellitus", "type 2 diabetes", "type 1 diabetes", "diabetes mellitus type 2", "diabetes mellitus type 1", "dm2", "dm1"],
    ageMin: 18,
    ageMax: 75,
    frequency: "Every 3 months if uncontrolled, every 6 months if controlled",
    actions: [
      "Order HbA1c lab test",
      "Review medication adherence",
      "Assess diet and exercise plan",
      "Consider medication adjustment if HbA1c > 9%",
      "Refer to diabetes education if needed"
    ],
    icdCodes: ["E11", "E10", "E13"]
  },
  {
    measureId: "MIPS-110",
    title: "Preventive Care: Influenza Immunization",
    description: "Percentage of patients who received an influenza immunization during the flu season",
    category: "preventive",
    conditions: ["*"],
    ageMin: 6,
    frequency: "Annually (flu season Oct-Mar)",
    actions: [
      "Offer influenza vaccine",
      "Document vaccination or patient refusal",
      "Check for contraindications"
    ]
  },
  {
    measureId: "MIPS-111",
    title: "Pneumococcal Vaccination Status",
    description: "Percentage of patients who have received recommended pneumococcal vaccines",
    category: "preventive",
    conditions: ["*"],
    ageMin: 65,
    frequency: "Per CDC schedule (PCV20 or PCV15 + PPSV23)",
    actions: [
      "Assess vaccination history",
      "Administer PCV20 or PCV15 + PPSV23 per guidelines",
      "Document vaccination status"
    ]
  },
  {
    measureId: "MIPS-112",
    title: "Breast Cancer Screening",
    description: "Percentage of women who had a mammogram to screen for breast cancer within the past 2 years",
    category: "screening",
    conditions: ["*"],
    ageMin: 50,
    ageMax: 74,
    gender: "female",
    frequency: "Every 2 years",
    actions: [
      "Order screening mammogram",
      "Review results and follow up on abnormalities",
      "Document screening status"
    ]
  },
  {
    measureId: "MIPS-113",
    title: "Colorectal Cancer Screening",
    description: "Percentage of patients who received appropriate screening for colorectal cancer",
    category: "screening",
    conditions: ["*"],
    ageMin: 45,
    ageMax: 75,
    frequency: "Colonoscopy every 10 years, FIT/FOBT annually, or CT colonography every 5 years",
    actions: [
      "Determine appropriate screening method",
      "Order colonoscopy, FIT, FOBT, or CT colonography",
      "Follow up on positive results",
      "Document screening completion"
    ]
  },
  {
    measureId: "MIPS-117",
    title: "Diabetes: Eye Exam",
    description: "Percentage of patients with diabetes who had a retinal eye exam during the measurement period",
    category: "chronic",
    conditions: ["diabetes", "diabetes mellitus", "type 2 diabetes", "type 1 diabetes", "diabetes mellitus type 2", "diabetes mellitus type 1", "dm2", "dm1"],
    ageMin: 18,
    ageMax: 75,
    frequency: "Annually",
    actions: [
      "Refer for dilated retinal eye exam",
      "Obtain results from ophthalmologist",
      "Document findings and follow-up plan"
    ],
    icdCodes: ["E11", "E10", "E13"]
  },
  {
    measureId: "MIPS-118",
    title: "Heart Failure: Beta-Blocker Therapy",
    description: "Percentage of patients with heart failure and LVEF < 40% who were prescribed beta-blocker therapy",
    category: "medication",
    conditions: ["heart failure", "congestive heart failure", "chf", "hfref", "systolic heart failure", "left ventricular systolic dysfunction"],
    ageMin: 18,
    frequency: "Ongoing with each visit",
    actions: [
      "Verify LVEF assessment is current",
      "Prescribe or continue beta-blocker if LVEF < 40%",
      "Document contraindications if beta-blocker not prescribed",
      "Monitor heart rate and blood pressure"
    ],
    icdCodes: ["I50", "I50.2", "I50.4"]
  },
  {
    measureId: "MIPS-119",
    title: "Diabetes: Medical Attention for Nephropathy",
    description: "Percentage of patients with diabetes who had a nephropathy screening test or evidence of nephropathy during the measurement period",
    category: "chronic",
    conditions: ["diabetes", "diabetes mellitus", "type 2 diabetes", "type 1 diabetes", "diabetes mellitus type 2", "diabetes mellitus type 1"],
    ageMin: 18,
    ageMax: 75,
    frequency: "Annually",
    actions: [
      "Order urine albumin-to-creatinine ratio (UACR)",
      "Order serum creatinine / eGFR",
      "Review ACE inhibitor/ARB therapy if nephropathy present",
      "Refer to nephrology if eGFR declining"
    ],
    icdCodes: ["E11", "E10", "E13"]
  },
  {
    measureId: "MIPS-126",
    title: "Diabetes: Statin Therapy",
    description: "Percentage of patients with diabetes aged 40-75 who were prescribed statin therapy",
    category: "medication",
    conditions: ["diabetes", "diabetes mellitus", "type 2 diabetes", "type 1 diabetes", "diabetes mellitus type 2", "diabetes mellitus type 1"],
    ageMin: 40,
    ageMax: 75,
    frequency: "Ongoing assessment",
    actions: [
      "Assess cardiovascular risk factors",
      "Prescribe moderate-to-high intensity statin",
      "Document medical reason if statin not prescribed",
      "Monitor lipid panel annually"
    ],
    icdCodes: ["E11", "E10"]
  },
  {
    measureId: "MIPS-130",
    title: "Documentation of Current Medications",
    description: "Percentage of visits with documentation of current medications in the medical record",
    category: "preventive",
    conditions: ["*"],
    ageMin: 18,
    frequency: "Every visit",
    actions: [
      "Review and reconcile medication list",
      "Document all current medications including OTC",
      "Identify and resolve discrepancies",
      "Assess medication adherence"
    ]
  },
  {
    measureId: "MIPS-134",
    title: "Screening for Depression and Follow-Up Plan",
    description: "Percentage of patients screened for depression using PHQ-9 with a documented follow-up plan for positive screens",
    category: "behavioral",
    conditions: ["*"],
    ageMin: 12,
    frequency: "Annually",
    actions: [
      "Administer PHQ-9 screening",
      "Score and document results",
      "Create follow-up plan if score >= 10",
      "Refer to behavioral health if indicated",
      "Consider medication if appropriate"
    ]
  },
  {
    measureId: "MIPS-226",
    title: "Tobacco Use: Screening and Cessation Intervention",
    description: "Percentage of patients screened for tobacco use and provided cessation intervention if identified as a user",
    category: "preventive",
    conditions: ["*"],
    ageMin: 18,
    frequency: "At least annually",
    actions: [
      "Screen for tobacco use status",
      "Provide cessation counseling for tobacco users",
      "Offer pharmacotherapy (nicotine replacement, varenicline, bupropion)",
      "Document cessation plan or non-use status"
    ]
  },
  {
    measureId: "MIPS-236",
    title: "Hypertension: Controlling High Blood Pressure",
    description: "Percentage of patients with hypertension whose blood pressure is adequately controlled (<140/90 mmHg)",
    category: "chronic",
    conditions: ["hypertension", "essential hypertension", "high blood pressure", "htn", "elevated blood pressure", "hypertensive disease"],
    ageMin: 18,
    ageMax: 85,
    frequency: "Every visit, at minimum quarterly",
    actions: [
      "Measure and document blood pressure",
      "Assess medication adherence",
      "Adjust antihypertensive medications if BP > 140/90",
      "Recommend lifestyle modifications (diet, exercise, sodium restriction)",
      "Order home BP monitoring if indicated"
    ],
    icdCodes: ["I10", "I11", "I12", "I13"]
  },
  {
    measureId: "MIPS-238",
    title: "BMI Screening and Follow-Up Plan",
    description: "Percentage of patients with documented BMI and follow-up plan for BMI outside normal parameters",
    category: "preventive",
    conditions: ["*"],
    ageMin: 18,
    frequency: "Annually",
    actions: [
      "Measure and document height, weight, and BMI",
      "Create follow-up plan if BMI >= 25 or < 18.5",
      "Provide nutritional counseling referral",
      "Consider bariatric referral if BMI >= 40"
    ]
  },
  {
    measureId: "MIPS-305",
    title: "COPD: Bronchodilator Therapy",
    description: "Percentage of patients with COPD who were prescribed a long-acting bronchodilator",
    category: "medication",
    conditions: ["copd", "chronic obstructive pulmonary disease", "emphysema", "chronic bronchitis"],
    ageMin: 40,
    frequency: "Ongoing with each visit",
    actions: [
      "Confirm COPD diagnosis with spirometry",
      "Prescribe long-acting bronchodilator (LABA, LAMA, or combination)",
      "Assess inhaler technique",
      "Review and adjust therapy based on GOLD classification",
      "Order pulmonary function tests if not recent"
    ],
    icdCodes: ["J44", "J43", "J41", "J42"]
  },
  {
    measureId: "MIPS-309",
    title: "COPD: Spirometry Evaluation",
    description: "Percentage of patients with new COPD diagnosis who had spirometry testing to confirm diagnosis",
    category: "chronic",
    conditions: ["copd", "chronic obstructive pulmonary disease", "emphysema", "chronic bronchitis"],
    ageMin: 40,
    frequency: "At diagnosis, then as clinically indicated",
    actions: [
      "Order pre- and post-bronchodilator spirometry",
      "Document FEV1/FVC ratio",
      "Classify COPD severity per GOLD criteria",
      "Adjust treatment plan based on results"
    ],
    icdCodes: ["J44", "J43"]
  },
  {
    measureId: "MIPS-317",
    title: "Preventive Care: Screening for High Blood Pressure",
    description: "Percentage of patients who were screened for high blood pressure and received follow-up",
    category: "screening",
    conditions: ["*"],
    ageMin: 18,
    frequency: "Every visit",
    actions: [
      "Measure blood pressure using proper technique",
      "Document reading in medical record",
      "Provide follow-up plan for elevated readings (>120/80)",
      "Recommend lifestyle modifications as needed"
    ]
  },
  {
    measureId: "MIPS-318",
    title: "Falls: Screening for Future Fall Risk",
    description: "Percentage of patients who were screened for future fall risk",
    category: "screening",
    conditions: ["*"],
    ageMin: 65,
    frequency: "Annually",
    actions: [
      "Screen for fall risk using validated tool",
      "Assess gait and balance",
      "Review medications for fall risk contributors",
      "Create fall prevention plan",
      "Refer to physical therapy if indicated"
    ]
  },
  {
    measureId: "MIPS-320",
    title: "CKD: Blood Pressure Management",
    description: "Percentage of patients with CKD who had blood pressure managed to target",
    category: "chronic",
    conditions: ["chronic kidney disease", "ckd", "renal insufficiency", "kidney disease", "renal failure"],
    ageMin: 18,
    frequency: "Every visit, at minimum quarterly",
    actions: [
      "Measure and document blood pressure (target < 130/80)",
      "Prescribe ACE inhibitor or ARB if proteinuria present",
      "Monitor serum creatinine and potassium",
      "Adjust medications as needed",
      "Order urine albumin annually"
    ],
    icdCodes: ["N18", "N19"]
  },
  {
    measureId: "MIPS-321",
    title: "CKD: Lab Testing (Calcium, Phosphorus, PTH)",
    description: "Percentage of patients with CKD Stage 3-5 who had appropriate lab testing",
    category: "chronic",
    conditions: ["chronic kidney disease", "ckd", "renal insufficiency", "kidney disease", "ckd stage 3", "ckd stage 4", "ckd stage 5"],
    ageMin: 18,
    frequency: "Every 6-12 months depending on CKD stage",
    actions: [
      "Order serum calcium, phosphorus, and intact PTH",
      "Order comprehensive metabolic panel",
      "Assess for mineral bone disorder",
      "Adjust vitamin D supplementation as needed",
      "Refer to nephrology for CKD Stage 4-5"
    ],
    icdCodes: ["N18.3", "N18.4", "N18.5"]
  },
  {
    measureId: "MIPS-322",
    title: "Cardiac Rehabilitation Referral",
    description: "Percentage of patients with qualifying cardiac event who were referred to cardiac rehab",
    category: "chronic",
    conditions: ["myocardial infarction", "heart attack", "mi", "cabg", "coronary artery bypass", "pci", "percutaneous coronary intervention", "heart valve surgery", "cardiac surgery"],
    ageMin: 18,
    frequency: "Within 12 weeks of qualifying event",
    actions: [
      "Refer to outpatient cardiac rehabilitation program",
      "Document referral date and program details",
      "Follow up on enrollment and attendance",
      "Coordinate with cardiology team"
    ],
    icdCodes: ["I21", "I25.1"]
  },
  {
    measureId: "MIPS-374",
    title: "Closing the Referral Loop: Receipt of Specialist Report",
    description: "Percentage of patients with a referral who had a report from the specialist received and reviewed",
    category: "preventive",
    conditions: ["*"],
    ageMin: 18,
    frequency: "Within 30 days of referral",
    actions: [
      "Track all outgoing referrals",
      "Follow up on pending specialist reports",
      "Review and acknowledge received reports",
      "Document care coordination actions taken"
    ]
  },
  {
    measureId: "MIPS-390",
    title: "Statin Therapy for Cardiovascular Disease Prevention",
    description: "Percentage of patients with clinical ASCVD who were prescribed statin therapy",
    category: "medication",
    conditions: ["coronary artery disease", "cad", "atherosclerosis", "peripheral vascular disease", "pvd", "cerebrovascular disease", "stroke", "tia", "carotid stenosis", "atherosclerotic cardiovascular disease", "ascvd"],
    ageMin: 21,
    ageMax: 75,
    frequency: "Ongoing assessment",
    actions: [
      "Prescribe high-intensity statin therapy",
      "Document medical reason if statin not prescribed",
      "Monitor lipid panel within 4-12 weeks of starting",
      "Assess for statin side effects",
      "Consider PCSK9 inhibitor if intolerant to statins"
    ],
    icdCodes: ["I25", "I70", "I63", "G45"]
  },
  {
    measureId: "MIPS-391",
    title: "Follow-Up After Emergency Department Visit for Mental Health",
    description: "Percentage of ED visits for mental health conditions with follow-up within 30 days",
    category: "behavioral",
    conditions: ["depression", "major depressive disorder", "anxiety", "bipolar disorder", "schizophrenia", "psychosis", "mental health", "psychiatric disorder", "mood disorder"],
    ageMin: 6,
    frequency: "Within 7-30 days of ED visit",
    actions: [
      "Schedule follow-up appointment within 7 days of ED visit",
      "Coordinate with mental health provider",
      "Review and adjust medications",
      "Assess safety plan",
      "Document follow-up care"
    ],
    icdCodes: ["F32", "F33", "F41", "F31", "F20"]
  },
  {
    measureId: "MIPS-394",
    title: "Osteoporosis Management after Fracture",
    description: "Percentage of patients with fracture who had bone density testing or osteoporosis medication",
    category: "chronic",
    conditions: ["osteoporosis", "fracture", "osteopenia", "bone density loss"],
    ageMin: 50,
    gender: "female",
    frequency: "Within 6 months of fracture",
    actions: [
      "Order DEXA bone density scan",
      "Prescribe bisphosphonate or other osteoporosis medication",
      "Ensure adequate calcium and vitamin D intake",
      "Assess fall risk",
      "Document treatment plan"
    ],
    icdCodes: ["M80", "M81"]
  },
  {
    measureId: "MIPS-398",
    title: "Optimal Asthma Control",
    description: "Percentage of patients with asthma who achieved optimal control",
    category: "chronic",
    conditions: ["asthma", "bronchial asthma", "reactive airway disease"],
    ageMin: 5,
    ageMax: 64,
    frequency: "Every 3-6 months",
    actions: [
      "Administer Asthma Control Test (ACT)",
      "Review rescue inhaler use frequency",
      "Assess step-up or step-down therapy",
      "Review inhaler technique",
      "Update asthma action plan",
      "Check environmental triggers"
    ],
    icdCodes: ["J45"]
  },
  {
    measureId: "MIPS-400",
    title: "Anxiety Screening and Follow-Up",
    description: "Percentage of patients screened for anxiety using GAD-7 with follow-up for positive screens",
    category: "behavioral",
    conditions: ["*"],
    ageMin: 12,
    frequency: "Annually",
    actions: [
      "Administer GAD-7 screening tool",
      "Score and document results",
      "Create treatment plan if GAD-7 >= 10",
      "Consider CBT referral",
      "Assess for medication if indicated"
    ]
  },
  {
    measureId: "MIPS-402",
    title: "Tobacco Use and Help with Quitting (CCM/RPM)",
    description: "Percentage of patients in care management programs assessed for tobacco use with cessation support",
    category: "preventive",
    conditions: ["*"],
    ageMin: 18,
    frequency: "Every care management contact",
    actions: [
      "Assess tobacco use at each care management contact",
      "Provide brief cessation intervention using 5 A's",
      "Offer referral to quit line (1-800-QUIT-NOW)",
      "Prescribe cessation medications if appropriate",
      "Follow up on quit attempt progress"
    ]
  },
  {
    measureId: "MIPS-418",
    title: "Osteoporosis: DEXA Screening",
    description: "Percentage of women aged 65+ who had DEXA scan for osteoporosis screening",
    category: "screening",
    conditions: ["*"],
    ageMin: 65,
    gender: "female",
    frequency: "Baseline, then every 2 years if risk factors present",
    actions: [
      "Order DEXA bone density scan",
      "Review T-score results",
      "Initiate treatment if T-score <= -2.5",
      "Ensure adequate calcium and vitamin D",
      "Assess fall risk"
    ]
  },
  {
    measureId: "MIPS-431",
    title: "Advance Care Planning",
    description: "Percentage of patients aged 65+ who had advance care planning documented",
    category: "preventive",
    conditions: ["*"],
    ageMin: 65,
    frequency: "Annually or with significant health change",
    actions: [
      "Discuss goals of care and treatment preferences",
      "Document advance directive or healthcare proxy",
      "Review and update existing advance directives",
      "Document discussion in medical record"
    ]
  },
  {
    measureId: "MIPS-438",
    title: "Statin Therapy for Patients with Diabetes",
    description: "Percentage of patients with diabetes aged 40-75 receiving statin therapy for cardiovascular risk reduction",
    category: "medication",
    conditions: ["diabetes", "diabetes mellitus", "type 2 diabetes", "type 1 diabetes"],
    ageMin: 40,
    ageMax: 75,
    frequency: "Ongoing assessment",
    actions: [
      "Assess 10-year ASCVD risk",
      "Prescribe moderate-to-high intensity statin",
      "Document contraindication or patient refusal if not prescribed",
      "Monitor lipid panel"
    ],
    icdCodes: ["E11", "E10"]
  },
  {
    measureId: "MIPS-439",
    title: "Age-Appropriate Screening: Lung Cancer (LDCT)",
    description: "Percentage of eligible patients who received low-dose CT scan for lung cancer screening",
    category: "screening",
    conditions: ["*"],
    ageMin: 50,
    ageMax: 80,
    frequency: "Annually for eligible patients (20+ pack-year history, current or quit within 15 years)",
    actions: [
      "Assess smoking history (pack-years)",
      "Order low-dose CT scan if eligible",
      "Document shared decision-making discussion",
      "Follow up on results per Lung-RADS",
      "Provide smoking cessation counseling"
    ]
  },
  {
    measureId: "MIPS-CKD-ACE",
    title: "CKD: ACE Inhibitor/ARB Therapy",
    description: "Percentage of CKD patients with proteinuria who are prescribed ACE inhibitor or ARB therapy",
    category: "medication",
    conditions: ["chronic kidney disease", "ckd", "diabetic nephropathy", "kidney disease", "proteinuria", "albuminuria"],
    ageMin: 18,
    frequency: "Ongoing with each visit",
    actions: [
      "Check for proteinuria (UACR > 30 mg/g)",
      "Prescribe ACE inhibitor or ARB",
      "Monitor potassium and creatinine after initiation",
      "Document reason if not prescribed"
    ],
    icdCodes: ["N18", "E11.65"]
  },
  {
    measureId: "MIPS-HF-ACE",
    title: "Heart Failure: ACE Inhibitor/ARB/ARNI Therapy",
    description: "Percentage of HFrEF patients prescribed ACE inhibitor, ARB, or ARNI therapy",
    category: "medication",
    conditions: ["heart failure", "congestive heart failure", "chf", "hfref", "systolic heart failure"],
    ageMin: 18,
    frequency: "Ongoing with each visit",
    actions: [
      "Assess LVEF (target LVEF < 40%)",
      "Prescribe ACE inhibitor, ARB, or sacubitril/valsartan (ARNI)",
      "Titrate to target doses",
      "Monitor renal function and potassium",
      "Document contraindications if not prescribed"
    ],
    icdCodes: ["I50.2", "I50.4"]
  },
  {
    measureId: "MIPS-AFib",
    title: "Atrial Fibrillation: Anticoagulation Therapy",
    description: "Percentage of patients with atrial fibrillation and CHA2DS2-VASc score >= 2 on anticoagulation",
    category: "medication",
    conditions: ["atrial fibrillation", "afib", "a-fib", "atrial flutter"],
    ageMin: 18,
    frequency: "Ongoing with each visit",
    actions: [
      "Calculate CHA2DS2-VASc score",
      "Prescribe anticoagulation if score >= 2 (men) or >= 3 (women)",
      "Assess bleeding risk (HAS-BLED score)",
      "Monitor for side effects and compliance",
      "Document reason if anticoagulation not prescribed"
    ],
    icdCodes: ["I48"]
  },
  {
    measureId: "MIPS-Pain",
    title: "Pain Assessment and Follow-Up",
    description: "Percentage of patients with chronic pain who had documented pain assessment and management plan",
    category: "chronic",
    conditions: ["chronic pain", "back pain", "arthritis", "osteoarthritis", "rheumatoid arthritis", "neuropathy", "fibromyalgia", "joint pain"],
    ageMin: 18,
    frequency: "Every visit",
    actions: [
      "Assess pain using standardized scale (0-10)",
      "Review current pain management plan",
      "Consider non-pharmacological interventions",
      "Review opioid agreement if applicable",
      "Check prescription drug monitoring program (PDMP)"
    ],
    icdCodes: ["G89", "M54", "M15", "M16", "M17", "M79.7"]
  },
  {
    measureId: "MIPS-Thyroid",
    title: "Hypothyroidism: TSH Monitoring",
    description: "Percentage of patients on thyroid replacement therapy who had TSH tested within measurement period",
    category: "chronic",
    conditions: ["hypothyroidism", "thyroid disorder", "hashimoto", "hypothyroid", "thyroiditis"],
    ageMin: 18,
    frequency: "Annually, or 6-8 weeks after dose change",
    actions: [
      "Order TSH level",
      "Adjust levothyroxine dose based on results",
      "Assess symptoms of hypo/hyperthyroidism",
      "Review medication interactions"
    ],
    icdCodes: ["E03", "E06"]
  },
  {
    measureId: "MIPS-CAD-Aspirin",
    title: "CAD: Antiplatelet Therapy",
    description: "Percentage of patients with CAD who were prescribed aspirin or antiplatelet therapy",
    category: "medication",
    conditions: ["coronary artery disease", "cad", "ischemic heart disease", "angina", "history of mi", "myocardial infarction"],
    ageMin: 18,
    frequency: "Ongoing",
    actions: [
      "Prescribe aspirin 81mg daily or clopidogrel if aspirin intolerant",
      "Assess bleeding risk",
      "Document contraindications if not prescribed",
      "Review dual antiplatelet therapy duration post-stent"
    ],
    icdCodes: ["I25", "I20"]
  },
];

export function getApplicableCareGaps(
  conditions: string[],
  age: number,
  gender?: string
): MIPSCareGap[] {
  const normalizedConditions = conditions.map(c => c.toLowerCase().trim());

  return MIPS_CARE_GAPS.filter(gap => {
    if (gap.ageMin !== undefined && age < gap.ageMin) return false;
    if (gap.ageMax !== undefined && age > gap.ageMax) return false;
    if (gap.gender && gender && gap.gender !== gender.toLowerCase()) return false;

    if (gap.conditions.includes("*")) return true;

    return gap.conditions.some(gc =>
      normalizedConditions.some(pc =>
        pc.includes(gc.toLowerCase()) || gc.toLowerCase().includes(pc)
      )
    );
  });
}

export function categorizeCareGaps(gaps: MIPSCareGap[]): Record<string, MIPSCareGap[]> {
  const categories: Record<string, MIPSCareGap[]> = {
    preventive: [],
    screening: [],
    chronic: [],
    medication: [],
    behavioral: [],
  };

  for (const gap of gaps) {
    if (categories[gap.category]) {
      categories[gap.category].push(gap);
    }
  }

  return categories;
}

export const CATEGORY_LABELS: Record<string, { label: string; color: string; bgColor: string; borderColor: string }> = {
  preventive: { label: "Preventive Care", color: "text-green-700", bgColor: "bg-green-50", borderColor: "border-green-200" },
  screening: { label: "Screenings", color: "text-blue-700", bgColor: "bg-blue-50", borderColor: "border-blue-200" },
  chronic: { label: "Chronic Disease Management", color: "text-amber-700", bgColor: "bg-amber-50", borderColor: "border-amber-200" },
  medication: { label: "Medication Management", color: "text-purple-700", bgColor: "bg-purple-50", borderColor: "border-purple-200" },
  behavioral: { label: "Behavioral Health", color: "text-pink-700", bgColor: "bg-pink-50", borderColor: "border-pink-200" },
};
