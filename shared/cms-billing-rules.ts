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
  minimumMinutes: number;
  tiers: CptBillingTier[];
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
};

export function calculatePatientBilling(
  program: string,
  totalMinutes: number
): BillingResult {
  const rules = CMS_BILLING_RULES[program];

  if (!rules || totalMinutes < (rules?.minimumMinutes ?? 20)) {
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
