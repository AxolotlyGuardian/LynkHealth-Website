export type ProgramBillingType = "time_based" | "flat_monthly" | "episode";

export interface CptBillingTier {
  code: string;
  description: string;
  minuteThreshold: number;
  isAddOn: boolean;
  maxPerMonth: number | null;
  incrementMinutes: number;
}

export interface ProgramBillingRules {
  program: string;
  billingType: ProgramBillingType;
  minimumMinutes: number;
  tiers: CptBillingTier[];
  notes?: string;
}

export interface BillingResult {
  program: string;
  totalMinutes: number;
  billableMinutes: number;
  unbilledMinutes: number;
  claims: BillingClaim[];
  totalClaimCount: number;
  isBelowThreshold: boolean;
}

export interface BillingClaim {
  cptCode: string;
  description: string;
  minutesCovered: number;
  count: number;
}

export const CMS_BILLING_RULES: Record<string, ProgramBillingRules> = {
  CCM: {
    program: "CCM",
    billingType: "time_based",
    minimumMinutes: 20,
    tiers: [
      {
        code: "99490",
        description: "CCM - Initial 20 min clinical staff",
        minuteThreshold: 20,
        isAddOn: false,
        maxPerMonth: 1,
        incrementMinutes: 20,
      },
      {
        code: "99439",
        description: "CCM - Each additional 20 min clinical staff",
        minuteThreshold: 40,
        isAddOn: true,
        maxPerMonth: 2,
        incrementMinutes: 20,
      },
    ],
  },
  RPM: {
    program: "RPM",
    billingType: "time_based",
    minimumMinutes: 20,
    tiers: [
      {
        code: "99457",
        description: "RPM - Remote monitoring treatment, initial 20 min",
        minuteThreshold: 20,
        isAddOn: false,
        maxPerMonth: 1,
        incrementMinutes: 20,
      },
      {
        code: "99458",
        description: "RPM - Remote monitoring treatment, additional 20 min",
        minuteThreshold: 40,
        isAddOn: true,
        maxPerMonth: null,
        incrementMinutes: 20,
      },
    ],
  },
  BHI: {
    program: "BHI",
    billingType: "time_based",
    minimumMinutes: 20,
    tiers: [
      {
        code: "99484",
        description: "BHI - Care management services, initial 20 min",
        minuteThreshold: 20,
        isAddOn: false,
        maxPerMonth: 1,
        incrementMinutes: 20,
      },
    ],
  },
  PCM: {
    program: "PCM",
    billingType: "time_based",
    minimumMinutes: 30,
    tiers: [
      {
        code: "99424",
        description: "PCM - Initial 30 min clinical staff",
        minuteThreshold: 30,
        isAddOn: false,
        maxPerMonth: 1,
        incrementMinutes: 30,
      },
      {
        code: "99425",
        description: "PCM - Each additional 30 min clinical staff",
        minuteThreshold: 60,
        isAddOn: true,
        maxPerMonth: null,
        incrementMinutes: 30,
      },
    ],
  },
  RTM: {
    program: "RTM",
    billingType: "time_based",
    minimumMinutes: 20,
    tiers: [
      {
        code: "98980",
        description: "RTM - Treatment management, initial 20 min",
        minuteThreshold: 20,
        isAddOn: false,
        maxPerMonth: 1,
        incrementMinutes: 20,
      },
      {
        code: "98981",
        description: "RTM - Treatment management, additional 20 min",
        minuteThreshold: 40,
        isAddOn: true,
        maxPerMonth: null,
        incrementMinutes: 20,
      },
    ],
  },
  APCM: {
    program: "APCM",
    billingType: "flat_monthly",
    minimumMinutes: 0,
    notes: "Non-time-based. Flat monthly rate based on patient complexity (condition count + QMB status). Cannot be billed concurrently with CCM, PCM, or TCM. Use calculateAPCMBilling() instead.",
    tiers: [
      { code: "G0556", description: "APCM - Low complexity (1 chronic condition)", minuteThreshold: 0, isAddOn: false, maxPerMonth: 1, incrementMinutes: 0 },
      { code: "G0557", description: "APCM - Moderate complexity (2+ chronic conditions)", minuteThreshold: 0, isAddOn: false, maxPerMonth: 1, incrementMinutes: 0 },
      { code: "G0558", description: "APCM - High complexity (2+ conditions + QMB)", minuteThreshold: 0, isAddOn: false, maxPerMonth: 1, incrementMinutes: 0 },
    ],
  },
  TCM: {
    program: "TCM",
    billingType: "episode",
    minimumMinutes: 0,
    notes: "Episode-based billing per hospital discharge. One claim per 30-day post-discharge episode. Use calculateTCMBilling() instead.",
    tiers: [
      { code: "99495", description: "TCM - Moderate complexity (14-day follow-up)", minuteThreshold: 0, isAddOn: false, maxPerMonth: 1, incrementMinutes: 0 },
      { code: "99496", description: "TCM - High complexity (7-day follow-up)", minuteThreshold: 0, isAddOn: false, maxPerMonth: 1, incrementMinutes: 0 },
    ],
  },
};

export function calculatePatientBilling(
  program: string,
  totalMinutes: number
): BillingResult {
  const rules = CMS_BILLING_RULES[program];

  // Non-time-based programs (APCM, TCM) cannot be calculated from minutes
  if (!rules || rules.billingType === "flat_monthly" || rules.billingType === "episode") {
    return {
      program,
      totalMinutes,
      billableMinutes: 0,
      unbilledMinutes: 0,
      claims: [],
      totalClaimCount: 0,
      isBelowThreshold: false,
    };
  }

  if (totalMinutes < (rules?.minimumMinutes ?? 20)) {
    return {
      program,
      totalMinutes,
      billableMinutes: 0,
      unbilledMinutes: totalMinutes,
      claims: [],
      totalClaimCount: 0,
      isBelowThreshold: true,
    };
  }

  const claims: BillingClaim[] = [];
  let billableMinutes = 0;

  const baseTier = rules.tiers[0];
  claims.push({
    cptCode: baseTier.code,
    description: baseTier.description,
    minutesCovered: baseTier.incrementMinutes,
    count: 1,
  });
  billableMinutes += baseTier.incrementMinutes;

  if (rules.tiers.length > 1) {
    const addOnTier = rules.tiers[1];
    const remainingMinutes = totalMinutes - baseTier.incrementMinutes;
    const addOnCount = Math.floor(remainingMinutes / addOnTier.incrementMinutes);
    const cappedCount = addOnTier.maxPerMonth
      ? Math.min(addOnCount, addOnTier.maxPerMonth)
      : addOnCount;

    if (cappedCount > 0) {
      claims.push({
        cptCode: addOnTier.code,
        description: addOnTier.description,
        minutesCovered: cappedCount * addOnTier.incrementMinutes,
        count: cappedCount,
      });
      billableMinutes += cappedCount * addOnTier.incrementMinutes;
    }
  }

  return {
    program,
    totalMinutes,
    billableMinutes: Math.min(billableMinutes, totalMinutes),
    unbilledMinutes: Math.max(0, totalMinutes - billableMinutes),
    claims,
    totalClaimCount: claims.reduce((sum, c) => sum + c.count, 0),
    isBelowThreshold: false,
  };
}

export interface StaffBillingSummary {
  staffTcId: string;
  staffName: string;
  totalMinutes: number;
  billableMinutes: number;
  unbilledMinutes: number;
  belowThresholdMinutes: number;
  totalClaims: number;
  claimsByCode: Record<string, number>;
  programBreakdown: Record<string, {
    totalMinutes: number;
    billableMinutes: number;
    unbilledMinutes: number;
    belowThresholdMinutes: number;
    patientCount: number;
    belowThresholdPatients: number;
    claims: number;
  }>;
}

export function aggregateStaffBilling(
  patientRows: Array<{
    staffTcId: string;
    staffName: string;
    programType: string;
    patientTcId: string;
    totalMinutes: number;
  }>
): StaffBillingSummary[] {
  const staffMap = new Map<string, {
    staffName: string;
    patients: Map<string, { programType: string; totalMinutes: number }>;
  }>();

  for (const row of patientRows) {
    let staff = staffMap.get(row.staffTcId);
    if (!staff) {
      staff = { staffName: row.staffName, patients: new Map() };
      staffMap.set(row.staffTcId, staff);
    }
    const patKey = `${row.patientTcId}|${row.programType}`;
    const existing = staff.patients.get(patKey);
    if (existing) {
      existing.totalMinutes += row.totalMinutes;
    } else {
      staff.patients.set(patKey, {
        programType: row.programType,
        totalMinutes: row.totalMinutes,
      });
    }
  }

  const results: StaffBillingSummary[] = [];

  for (const [staffTcId, staff] of staffMap) {
    let totalMinutes = 0;
    let billableMinutes = 0;
    let unbilledMinutes = 0;
    let belowThresholdMinutes = 0;
    let totalClaims = 0;
    const claimsByCode: Record<string, number> = {};
    const programBreakdown: Record<string, {
      totalMinutes: number;
      billableMinutes: number;
      unbilledMinutes: number;
      belowThresholdMinutes: number;
      patientCount: number;
      belowThresholdPatients: number;
      claims: number;
    }> = {};

    for (const [, patient] of staff.patients) {
      const billing = calculatePatientBilling(patient.programType, patient.totalMinutes);
      totalMinutes += billing.totalMinutes;
      billableMinutes += billing.billableMinutes;
      unbilledMinutes += billing.unbilledMinutes;
      totalClaims += billing.totalClaimCount;

      if (billing.isBelowThreshold) {
        belowThresholdMinutes += billing.totalMinutes;
      }

      for (const claim of billing.claims) {
        claimsByCode[claim.cptCode] = (claimsByCode[claim.cptCode] || 0) + claim.count;
      }

      if (!programBreakdown[patient.programType]) {
        programBreakdown[patient.programType] = {
          totalMinutes: 0,
          billableMinutes: 0,
          unbilledMinutes: 0,
          belowThresholdMinutes: 0,
          patientCount: 0,
          belowThresholdPatients: 0,
          claims: 0,
        };
      }
      const pb = programBreakdown[patient.programType];
      pb.totalMinutes += billing.totalMinutes;
      pb.billableMinutes += billing.billableMinutes;
      pb.unbilledMinutes += billing.unbilledMinutes;
      pb.patientCount += 1;
      pb.claims += billing.totalClaimCount;
      if (billing.isBelowThreshold) {
        pb.belowThresholdMinutes += billing.totalMinutes;
        pb.belowThresholdPatients += 1;
      }
    }

    results.push({
      staffTcId,
      staffName: staff.staffName,
      totalMinutes,
      billableMinutes,
      unbilledMinutes,
      belowThresholdMinutes,
      totalClaims,
      claimsByCode,
      programBreakdown,
    });
  }

  return results;
}

// ─── APCM: Flat Monthly Billing ─────────────────────────────────────────────
// APCM is non-time-based. The applicable G-code is determined by the patient's
// number of chronic conditions and QMB (Qualified Medicare Beneficiary) status.
export function calculateAPCMBilling(
  conditionCount: number,
  isQMB: boolean
): BillingResult {
  let code: string;
  let description: string;
  let rateCents: number;

  if (isQMB && conditionCount >= 2) {
    code = "G0558";
    description = "APCM - High complexity (2+ conditions + QMB)";
    rateCents = 10280;
  } else if (conditionCount >= 2) {
    code = "G0557";
    description = "APCM - Moderate complexity (2+ chronic conditions)";
    rateCents = 4719;
  } else {
    code = "G0556";
    description = "APCM - Low complexity (1 chronic condition)";
    rateCents = 1441;
  }

  return {
    program: "APCM",
    totalMinutes: 0,
    billableMinutes: 0,
    unbilledMinutes: 0,
    claims: [{ cptCode: code, description, minutesCovered: 0, count: 1 }],
    totalClaimCount: 1,
    isBelowThreshold: false,
  };
}

// ─── TCM: Episode-Based Billing ─────────────────────────────────────────────
// TCM is billed once per 30-day post-discharge episode.
// 99495 = moderate complexity (contact within 2 biz days, face-to-face within 14)
// 99496 = high complexity (contact within 2 biz days, face-to-face within 7)
export function calculateTCMBilling(
  complexity: "moderate" | "high"
): BillingResult {
  const code = complexity === "high" ? "99496" : "99495";
  const description =
    complexity === "high"
      ? "TCM - High complexity (7-day face-to-face)"
      : "TCM - Moderate complexity (14-day face-to-face)";

  return {
    program: "TCM",
    totalMinutes: 0,
    billableMinutes: 0,
    unbilledMinutes: 0,
    claims: [{ cptCode: code, description, minutesCovered: 0, count: 1 }],
    totalClaimCount: 1,
    isBelowThreshold: false,
  };
}

// Programs that use time-based billing (minutes tracked in worklists)
export const TIME_BASED_PROGRAMS = ["CCM", "RPM", "BHI", "PCM", "RTM"] as const;
export const FLAT_MONTHLY_PROGRAMS = ["APCM"] as const;
export const EPISODE_PROGRAMS = ["TCM"] as const;

export function isTimeBased(program: string): boolean {
  return CMS_BILLING_RULES[program]?.billingType === "time_based";
}
export function isFlatMonthly(program: string): boolean {
  return CMS_BILLING_RULES[program]?.billingType === "flat_monthly";
}
export function isEpisodeBased(program: string): boolean {
  return CMS_BILLING_RULES[program]?.billingType === "episode";
}
