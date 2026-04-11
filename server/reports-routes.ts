import type { Express } from "express";
import { db } from "./db";
import { storage } from "./storage";
import { sql, and, eq, gte, lte, desc, ne, isNull, isNotNull, or, inArray, count, sum } from "drizzle-orm";
import {
  patients, programEnrollments, timeLogs, carePlans, carePlanItems,
  patientVitals, patientConditions, cptBillingCodes, claims, adminUsers,
  revenueSnapshots, revenueByCode, accessEnrollments, practices,
  patientLabResults, patientMedications, patientNeeds, clinicalOutcomeAnalyses,
  userPracticeAssignments, clinicProfiles, rpmThresholdAlerts, patientFlagAssignments,
  tcStaffTimeLogs,
} from "@shared/schema";
import { adminAuth } from "./admin-routes";
import { requirePermission, Permission } from "./rbac";
import { practiceContext } from "./practice-context";

const CPT_MONTHLY_RATES: Record<string, { label: string; program: string; rateCents: number }> = {
  "99490": { label: "CCM Initial (20 min)", program: "CCM", rateCents: 6200 },
  "99439": { label: "CCM Complex Addl (20 min)", program: "CCM", rateCents: 4700 },
  "99491": { label: "CCM Complex Initial (30 min)", program: "CCM", rateCents: 8600 },
  "99437": { label: "CCM Complex Addl (30 min)", program: "CCM", rateCents: 6000 },
  "99454": { label: "RPM Device Supply", program: "RPM", rateCents: 5400 },
  "99457": { label: "RPM Review (20 min)", program: "RPM", rateCents: 5100 },
  "99458": { label: "RPM Addl Review (20 min)", program: "RPM", rateCents: 3900 },
  "99484": { label: "BHI Care Mgmt (20 min)", program: "BHI", rateCents: 4900 },
  "99426": { label: "PCM Initial (30 min)", program: "PCM", rateCents: 8700 },
  "99427": { label: "PCM Addl (30 min)", program: "PCM", rateCents: 6200 },
};

function getPracticeId(req: any): number | null {
  const p = req.adminUser?.selectedPracticeId ?? req.query?.practiceId;
  return p ? parseInt(p) : null;
}

function getMonthRange(offset = 0) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const end = new Date(now.getFullYear(), now.getMonth() - offset + 1, 0, 23, 59, 59);
  return { start, end, year: start.getFullYear(), month: start.getMonth() + 1 };
}

function getSelectedMonth(req: any) {
  const now = new Date();
  const y = req.query.year ? parseInt(req.query.year as string) : now.getFullYear();
  const m = req.query.month ? parseInt(req.query.month as string) : now.getMonth() + 1;
  const clampedM = Math.max(1, Math.min(12, m));
  const monthStart = new Date(y, clampedM - 1, 1);
  const monthEnd = new Date(y, clampedM, 0, 23, 59, 59);
  const isCurrentMonth = y === now.getFullYear() && clampedM === now.getMonth() + 1;
  const daysInMonth = monthEnd.getDate();
  const daysElapsed = isCurrentMonth ? now.getDate() : daysInMonth;
  const daysRemaining = isCurrentMonth ? daysInMonth - now.getDate() : 0;
  return { year: y, monthNum: clampedM, abbrev: monthAbbrev(clampedM), monthStart, monthEnd, daysInMonth, daysElapsed, daysRemaining, isCurrentMonth };
}

// month stored as 3-letter uppercase abbreviation: JAN, FEB, MAR, ...
const MONTH_ABBREV = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
function monthNum(abbrev: string): number { return MONTH_ABBREV.indexOf(abbrev.toUpperCase()) + 1; }
function monthAbbrev(n: number): string { return MONTH_ABBREV[n - 1] ?? "JAN"; }

export function registerReportsRoutes(app: Express) {

  // ── Report 1: Monthly Revenue Summary ──────────────────────────────────────

  app.get("/api/reports/revenue-summary", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const sel = getSelectedMonth(req);
      const currentMonthNum = sel.monthNum;
      const currentMonthAbbrev = sel.abbrev;
      const currentYear = sel.year;

      // Last 6 months ending at selected month
      const last6: Array<{ year: number; abbrev: string; label: string }> = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(sel.year, sel.monthNum - 1 - i, 1);
        const mn = d.getMonth() + 1;
        const yr = d.getFullYear();
        last6.push({ year: yr, abbrev: monthAbbrev(mn), label: `${monthAbbrev(mn)} ${yr}` });
      }
      const earliestYear = Math.min(...last6.map(m => m.year));

      // Pull all snapshots from the range
      const snapshotConds: any[] = [gte(revenueSnapshots.year, earliestYear)];
      if (practiceId) snapshotConds.push(eq(revenueSnapshots.practiceId, practiceId));
      const snapshots = await db.select().from(revenueSnapshots).where(and(...snapshotConds));

      // Filter to last 6 months only
      const filtered = snapshots.filter(s => last6.some(m => m.year === s.year && m.abbrev === s.month));

      // Aggregate by month
      const monthlyMap: Record<string, { month: string; total: number; CCM: number; RPM: number; BHI: number; other: number }> = {};
      for (const entry of last6) {
        monthlyMap[entry.label] = { month: entry.label, total: 0, CCM: 0, RPM: 0, BHI: 0, other: 0 };
      }
      for (const s of filtered) {
        const label = `${s.month} ${s.year}`;
        if (!monthlyMap[label]) continue;
        const rev = Number(s.totalRevenue ?? 0);
        monthlyMap[label].total += rev;
        if (s.programType === "CCM") monthlyMap[label].CCM += rev;
        else if (s.programType === "RPM") monthlyMap[label].RPM += rev;
        else if (s.programType === "BHI") monthlyMap[label].BHI += rev;
        else monthlyMap[label].other += rev;
      }
      const trendData = last6.map(m => monthlyMap[m.label]).filter(Boolean);

      // YTD total
      const ytdSnaps = snapshots.filter(s => s.year === currentYear);
      const ytdTotal = ytdSnaps.reduce((s, r) => s + Number(r.totalRevenue ?? 0), 0);

      // Current month revenue
      const curSnaps = snapshots.filter(s => s.year === currentYear && s.month === currentMonthAbbrev);
      const curMonthTotal = curSnaps.reduce((s, r) => s + Number(r.totalRevenue ?? 0), 0);

      // Prior month revenue (for MoM)
      const priorMonthNum = currentMonthNum === 1 ? 12 : currentMonthNum - 1;
      const priorYear = currentMonthNum === 1 ? currentYear - 1 : currentYear;
      const priorMonthAbbrev = monthAbbrev(priorMonthNum);
      const priorSnaps = snapshots.filter(s => s.year === priorYear && s.month === priorMonthAbbrev);
      const priorMonthTotal = priorSnaps.reduce((s, r) => s + Number(r.totalRevenue ?? 0), 0);
      const momChange = curMonthTotal - priorMonthTotal;
      const momPct = priorMonthTotal > 0 ? Math.round((momChange / priorMonthTotal) * 100) : 0;

      // CPT code breakdown from claims (selected month)
      const claimDateStart = `${currentYear}-${String(currentMonthNum).padStart(2, "0")}-01`;
      const claimDateEnd = `${currentYear}-${String(currentMonthNum).padStart(2, "0")}-${String(sel.daysInMonth).padStart(2, "0")}`;
      const claimConds: any[] = [
        gte(claims.serviceDate, claimDateStart),
        lte(claims.serviceDate, claimDateEnd),
      ];
      if (practiceId) claimConds.push(eq(claims.practiceId, practiceId));
      const claimsData = await db.select().from(claims).where(and(...claimConds));

      const cptBreakdown: Record<string, { code: string; label: string; patientsBilled: number; totalBilled: number; totalCollected: number; collectionRate: number }> = {};
      for (const c of claimsData) {
        const code = c.cptCode ?? "unknown";
        if (!cptBreakdown[code]) {
          cptBreakdown[code] = {
            code,
            label: CPT_MONTHLY_RATES[code]?.label ?? code,
            patientsBilled: 0,
            totalBilled: Number(c.amountCents ?? 0),
            totalCollected: 0,
            collectionRate: 0,
          };
        }
        cptBreakdown[code].patientsBilled++;
        cptBreakdown[code].totalBilled += Number(c.amountCents ?? 0);
        if (c.status === "paid") cptBreakdown[code].totalCollected += Number(c.amountCents ?? 0);
      }
      for (const entry of Object.values(cptBreakdown)) {
        entry.collectionRate = entry.totalBilled > 0 ? Math.round((entry.totalCollected / entry.totalBilled) * 100) : 0;
      }

      // If no claims, estimate from time_logs
      let estimatedRevenue = 0;
      if (claimsData.length === 0) {
        const timeConds: any[] = [
          gte(timeLogs.logDate, claimDateStart),
          lte(timeLogs.logDate, claimDateEnd),
        ];
        const timePats = practiceId ? await storage.listPatients(practiceId, undefined, 1, 1000) : { patients: [] };
        const patIds = timePats.patients.map(p => p.id);
        const allTimeLogs = await db.select().from(timeLogs).where(and(...timeConds));
        const patientMinutes: Record<string, { minutes: number; programs: string[] }> = {};
        for (const log of allTimeLogs) {
          if (practiceId && !patIds.includes(log.patientId)) continue;
          const k = `${log.patientId}-${log.programType}`;
          if (!patientMinutes[k]) patientMinutes[k] = { minutes: 0, programs: [log.programType ?? "CCM"] };
          patientMinutes[k].minutes += Math.floor((log.durationSeconds ?? 0) / 60);
        }
        for (const [, v] of Object.entries(patientMinutes)) {
          const prog = v.programs[0];
          if (["CCM", "PCM", "BHI", "APCM"].includes(prog)) {
            if (v.minutes >= 20) estimatedRevenue += 6200;
            if (v.minutes >= 40) estimatedRevenue += 4700;
          } else if (["RPM", "RTM"].includes(prog)) {
            estimatedRevenue += 5400 + 5100;
            if (v.minutes >= 40) estimatedRevenue += 3900;
          }
        }
      }

      // Upcoming opportunity: eligible not enrolled patients
      const eligibleConds = [eq(patients.status, "eligible")];
      if (practiceId) eligibleConds.push(eq(patients.practiceId, practiceId));
      const eligiblePatients = await db.select({ id: patients.id }).from(patients).where(and(...eligibleConds));
      const estimatedOpportunityPerPatient = 6200;
      const upcomingOpportunity = eligiblePatients.length * estimatedOpportunityPerPatient;

      // Practice revenue share (default 70% practice / 30% Lynk)
      const practiceSharePct = 70;
      const totalRevenue = curMonthTotal > 0 ? curMonthTotal : estimatedRevenue;

      res.json({
        currentMonth: { year: currentYear, month: currentMonthNum },
        totalRevenueCents: totalRevenue,
        practiceShareCents: Math.round(totalRevenue * practiceSharePct / 100),
        lynkShareCents: Math.round(totalRevenue * (100 - practiceSharePct) / 100),
        ytdTotalCents: ytdTotal,
        momChangeCents: momChange,
        momChangePct: momPct,
        trendData,
        cptBreakdown: Object.values(cptBreakdown),
        estimatedFromTimeLogs: claimsData.length === 0,
        eligiblePatientsCount: eligiblePatients.length,
        upcomingOpportunityCents: upcomingOpportunity,
        denials: {
          count: claimsData.filter(c => c.status === "denied").length,
          rate: claimsData.length > 0 ? Math.round((claimsData.filter(c => c.status === "denied").length / claimsData.length) * 100) : 0,
        },
      });
    } catch (err) {
      console.error("Revenue summary error:", err);
      res.status(500).json({ error: "Failed to generate revenue summary" });
    }
  });

  // ── Report 2: Enrollment Pipeline ──────────────────────────────────────────

  app.get("/api/reports/enrollment-pipeline", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const sel = getSelectedMonth(req);
      const monthStart = sel.monthStart.toISOString();
      const lastMonthStart = new Date(sel.year, sel.monthNum - 2, 1).toISOString();
      const lastMonthEnd = new Date(sel.year, sel.monthNum - 1, 0, 23, 59, 59).toISOString();

      const enrollConds: any[] = [];
      if (practiceId) enrollConds.push(eq(programEnrollments.practiceId, practiceId));

      const allEnrollments = await db.select({
        id: programEnrollments.id,
        programType: programEnrollments.programType,
        status: programEnrollments.status,
        enrolledAt: programEnrollments.enrolledAt,
        inactiveAt: programEnrollments.inactiveAt,
        consentObtained: programEnrollments.consentObtained,
      }).from(programEnrollments).where(enrollConds.length ? and(...enrollConds) : undefined);

      const programs = ["CCM", "RPM", "BHI", "PCM", "APCM", "TCM", "RTM"];
      const byProgram: Record<string, { active: number; pendingConsent: number; eligible: number; disenrolledThisMonth: number; netChange: number }> = {};

      for (const prog of programs) {
        const progEnrollments = allEnrollments.filter(e => e.programType === prog);
        const active = progEnrollments.filter(e => e.status === "enrolled").length;
        const pendingConsent = progEnrollments.filter(e => e.status === "pending_consent").length;
        const eligible = progEnrollments.filter(e => e.status === "eligible").length;
        const disenrolledThisMonth = progEnrollments.filter(e =>
          e.status === "inactive" && e.inactiveAt && new Date(e.inactiveAt) >= new Date(monthStart)
        ).length;
        const newThisMonth = progEnrollments.filter(e =>
          e.status === "enrolled" && e.enrolledAt && new Date(e.enrolledAt) >= new Date(monthStart)
        ).length;

        byProgram[prog] = { active, pendingConsent, eligible, disenrolledThisMonth, netChange: newThisMonth - disenrolledThisMonth };
      }

      // Total active patients
      const patConds = [eq(patients.status, "active")];
      if (practiceId) patConds.push(eq(patients.practiceId, practiceId));
      const activePatsResult = await db.select({ id: patients.id }).from(patients).where(and(...patConds));

      // Eligible not enrolled
      const eligConds = [eq(patients.status, "eligible")];
      if (practiceId) eligConds.push(eq(patients.practiceId, practiceId));
      const eligPatsResult = await db.select({ id: patients.id }).from(patients).where(and(...eligConds));

      // Funnel
      const totalEligible = eligPatsResult.length + activePatsResult.length;
      const consentInitiated = allEnrollments.filter(e => ["pending_consent", "enrolled"].includes(e.status)).length;
      const consentSigned = allEnrollments.filter(e => e.consentObtained === 1).length;
      const totalActive = allEnrollments.filter(e => e.status === "enrolled").length;

      // Revenue impact of gaps
      const unEnrolledRevOpportunity = eligPatsResult.length * 6200;

      res.json({
        byProgram,
        totalActivePatients: activePatsResult.length,
        totalEligibleNotEnrolled: eligPatsResult.length,
        funnel: {
          eligible: totalEligible,
          consentInitiated,
          consentSigned,
          active: totalActive,
          conversionRate: totalEligible > 0 ? Math.round((totalActive / totalEligible) * 100) : 0,
        },
        revenueOpportunityCents: unEnrolledRevOpportunity,
      });
    } catch (err) {
      console.error("Enrollment pipeline error:", err);
      res.status(500).json({ error: "Failed to generate enrollment pipeline" });
    }
  });

  // ── Report 3: RPM Device Compliance ────────────────────────────────────────

  app.get("/api/reports/rpm-compliance", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const sel = getSelectedMonth(req);
      const monthStart = sel.monthStart;
      const monthEnd = sel.monthEnd;
      const { daysInMonth, daysRemaining, daysElapsed } = sel;

      // Get RPM enrolled patients
      const rpmConds: any[] = [
        eq(programEnrollments.programType, "RPM"),
        eq(programEnrollments.status, "enrolled"),
      ];
      if (practiceId) rpmConds.push(eq(programEnrollments.practiceId, practiceId));
      const rpmEnrollments = await db.select({ patientId: programEnrollments.patientId })
        .from(programEnrollments).where(and(...rpmConds));

      const rpmPatientIds = [...new Set(rpmEnrollments.map(e => e.patientId))];

      // Get vitals transmitted this month (each distinct day = 1 transmission day)
      const results: Array<{
        patientId: number;
        patientName: string;
        daysTransmitted: number;
        status: "on_track" | "at_risk" | "non_compliant";
        projectedDays: number;
        revenueAtRisk: number;
      }> = [];

      for (const patId of rpmPatientIds) {
        const vitals = await db.select({ recordedAt: patientVitals.recordedAt })
          .from(patientVitals)
          .where(and(
            eq(patientVitals.patientId, patId),
            gte(patientVitals.recordedAt, monthStart),
            lte(patientVitals.recordedAt, monthEnd),
          ));

        const distinctDays = new Set(vitals.map(v => new Date(v.recordedAt).toDateString())).size;
        const dailyRate = daysElapsed > 0 ? distinctDays / daysElapsed : 0;
        const projectedDays = Math.round(distinctDays + (dailyRate * daysRemaining));

        const pat = await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })
          .from(patients).where(eq(patients.id, patId));
        const name = pat[0] ? `${pat[0].firstName ?? ""} ${pat[0].lastName ?? ""}`.trim() : `Patient ${patId}`;

        let status: "on_track" | "at_risk" | "non_compliant" = "on_track";
        if (projectedDays < 10) status = "non_compliant";
        else if (projectedDays < 16) status = "at_risk";

        results.push({
          patientId: patId,
          patientName: name,
          daysTransmitted: distinctDays,
          status,
          projectedDays: Math.min(projectedDays, daysInMonth),
          revenueAtRisk: status !== "on_track" ? 10500 : 0,
        });
      }

      const onTrack = results.filter(r => r.status === "on_track");
      const atRisk = results.filter(r => r.status === "at_risk");
      const nonCompliant = results.filter(r => r.status === "non_compliant");
      const totalAtRiskRevenue = [...atRisk, ...nonCompliant].reduce((s, r) => s + r.revenueAtRisk, 0);

      res.json({
        daysInMonth,
        daysElapsed,
        daysRemaining,
        billingThreshold: 16,
        totalRpmPatients: rpmPatientIds.length,
        onTrackCount: onTrack.length,
        atRiskCount: atRisk.length,
        nonCompliantCount: nonCompliant.length,
        totalRevenuAtRiskCents: totalAtRiskRevenue,
        patients: results.sort((a, b) => a.daysTransmitted - b.daysTransmitted),
      });
    } catch (err) {
      console.error("RPM compliance error:", err);
      res.status(500).json({ error: "Failed to generate RPM compliance report" });
    }
  });

  // ── Report 4: Clinical Outcomes ─────────────────────────────────────────────

  app.get("/api/reports/clinical-outcomes", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const patConds = [eq(patients.status, "active")];
      if (practiceId) patConds.push(eq(patients.practiceId, practiceId));

      const activePats = await db.select({ id: patients.id, riskLevel: patients.riskLevel, riskScore: patients.riskScore })
        .from(patients).where(and(...patConds));
      const patIds = activePats.map(p => p.id);
      const total = patIds.length;

      // Hypertension: BP < 140/90 — look for systolic BP vitals
      let bpMet = 0, bpTotal = 0;
      const bpVitals = await db.select({ patientId: patientVitals.patientId, value: patientVitals.value })
        .from(patientVitals)
        .where(and(eq(patientVitals.vitalType, "blood_pressure"), isNotNull(patientVitals.value)));

      const latestBpByPatient: Record<number, string> = {};
      for (const v of bpVitals) {
        if (patIds.includes(v.patientId)) latestBpByPatient[v.patientId] = v.value;
      }
      for (const [, bp] of Object.entries(latestBpByPatient)) {
        const parts = bp.split("/");
        if (parts.length === 2) {
          bpTotal++;
          const systolic = parseInt(parts[0]);
          if (!isNaN(systolic) && systolic < 140) bpMet++;
        }
      }

      // Diabetes: look for diabetes conditions
      const diabetesConditions = await db.select({ patientId: patientConditions.patientId })
        .from(patientConditions)
        .where(and(sql`${patientConditions.icdCode} LIKE 'E1%'`, eq(patientConditions.isCurrent, 1)));
      const diabetesPatIds = [...new Set(diabetesConditions.filter(c => patIds.includes(c.patientId)).map(c => c.patientId))];

      // Goal attainment
      const goalItems = await db.select({ carePlanId: carePlanItems.carePlanId, status: carePlanItems.status })
        .from(carePlanItems);
      const totalGoals = goalItems.length;
      const metGoals = goalItems.filter(g => g.status === "Met").length;

      // Avg risk score
      const avgRisk = total > 0 ? (activePats.reduce((s, p) => s + (p.riskScore ?? 5), 0) / total).toFixed(1) : "5.0";

      // High risk count
      const highRiskCount = activePats.filter(p => p.riskLevel === "high").length;

      res.json({
        totalActivePatients: total,
        hypertension: {
          patientsWithBpData: bpTotal,
          meetingTarget: bpMet,
          pct: bpTotal > 0 ? Math.round((bpMet / bpTotal) * 100) : null,
          target: "BP < 140/90",
          indicator: bpTotal > 0 && (bpMet / bpTotal) >= 0.7 ? "green" : bpTotal > 0 && (bpMet / bpTotal) >= 0.5 ? "yellow" : "red",
        },
        diabetes: {
          patientsWithDiabetes: diabetesPatIds.length,
          indicator: "yellow",
        },
        goalAttainment: {
          total: totalGoals,
          met: metGoals,
          pct: totalGoals > 0 ? Math.round((metGoals / totalGoals) * 100) : 0,
          indicator: totalGoals > 0 && (metGoals / totalGoals) >= 0.7 ? "green" : "yellow",
        },
        riskProfile: {
          avgRiskScore: parseFloat(avgRisk),
          highRiskCount,
          highRiskPct: total > 0 ? Math.round((highRiskCount / total) * 100) : 0,
        },
      });
    } catch (err) {
      console.error("Clinical outcomes error:", err);
      res.status(500).json({ error: "Failed to generate clinical outcomes" });
    }
  });

  // ── Report 5: Care Plan & Compliance Dashboard ──────────────────────────────

  app.get("/api/reports/care-plan-compliance", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const sel = getSelectedMonth(req);
      const now = new Date();
      const monthStart = sel.monthStart;
      const { daysInMonth, daysRemaining } = sel;

      // Get active patients
      const patConds = [eq(patients.status, "active")];
      if (practiceId) patConds.push(eq(patients.practiceId, practiceId));
      const activePats = await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })
        .from(patients).where(and(...patConds));
      const patIds = activePats.map(p => p.id);

      // Care plans
      const allCarePlans = await db.select().from(carePlans);
      const relevantPlans = allCarePlans.filter(p => patIds.includes(p.patientId));
      const activePlans = relevantPlans.filter(p => p.status === "active");

      // Plans due for renewal (created >11 months ago, active)
      const elevenMonthsAgo = new Date(sel.year, sel.monthNum - 1 - 11, 1);
      const dueSoon = activePlans.filter(p => new Date(p.createdAt) <= elevenMonthsAgo);
      const overdue = activePlans.filter(p => new Date(p.createdAt) <= new Date(sel.year, sel.monthNum - 1 - 12, 1));
      const needsSignature = relevantPlans.filter(p => !p.signedOffAt && p.status === "active");

      // Monthly time per patient
      const allTimeLogs = await db.select({
        patientId: timeLogs.patientId,
        durationSeconds: timeLogs.durationSeconds,
        logDate: timeLogs.logDate,
      }).from(timeLogs).where(gte(timeLogs.logDate, monthStart.toISOString().split("T")[0]));

      const patientMinutes: Record<number, number> = {};
      const patientLastContact: Record<number, string> = {};

      for (const log of allTimeLogs) {
        if (!patIds.includes(log.patientId)) continue;
        patientMinutes[log.patientId] = (patientMinutes[log.patientId] ?? 0) + Math.floor((log.durationSeconds ?? 0) / 60);
        if (!patientLastContact[log.patientId] || log.logDate > patientLastContact[log.patientId]) {
          patientLastContact[log.patientId] = log.logDate ?? "";
        }
      }

      // Touchpoint compliance
      const above20 = patIds.filter(id => (patientMinutes[id] ?? 0) >= 20).length;
      const above40 = patIds.filter(id => (patientMinutes[id] ?? 0) >= 40).length;
      const below10 = patIds.filter(id => (patientMinutes[id] ?? 0) < 10);

      // Last contact analysis
      const daysSinceContact = activePats.map(p => {
        const lastContact = patientLastContact[p.id];
        const days = lastContact
          ? Math.floor((now.getTime() - new Date(lastContact).getTime()) / 86400000)
          : 999;
        return { patientId: p.id, name: `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim(), days, lastContact: lastContact ?? null };
      }).sort((a, b) => b.days - a.days);

      const over30Days = daysSinceContact.filter(p => p.days > 30);
      const over60Days = daysSinceContact.filter(p => p.days > 60);

      // At-risk patients (< 10 min this month)
      const atRiskPatients = below10.map(id => {
        const pat = activePats.find(p => p.id === id);
        return {
          patientId: id,
          name: pat ? `${pat.firstName ?? ""} ${pat.lastName ?? ""}`.trim() : `Patient ${id}`,
          minutesLogged: patientMinutes[id] ?? 0,
          minutesNeeded: 20 - (patientMinutes[id] ?? 0),
        };
      });

      res.json({
        carePlans: {
          active: activePlans.length,
          dueSoon: dueSoon.length,
          overdue: overdue.length,
          needsSignature: needsSignature.length,
        },
        touchpointCompliance: {
          totalActivePatients: patIds.length,
          above20Min: above20,
          above40Min: above40,
          below10Min: below10.length,
          daysRemainingInMonth: daysRemaining,
        },
        atRiskPatients: atRiskPatients.slice(0, 20),
        lastContactAnalysis: {
          over30DaysCount: over30Days.length,
          over60DaysCount: over60Days.length,
          longestNoContact: daysSinceContact.slice(0, 10),
        },
      });
    } catch (err) {
      console.error("Care plan compliance error:", err);
      res.status(500).json({ error: "Failed to generate care plan compliance report" });
    }
  });

  // ── Report 6: Cumulative Value (Annual) ─────────────────────────────────────

  app.get("/api/reports/cumulative-value", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);

      // All-time revenue from revenue_snapshots
      const snapConds: any[] = [];
      if (practiceId) snapConds.push(eq(revenueSnapshots.practiceId, practiceId));
      const allSnaps = await db.select().from(revenueSnapshots).where(snapConds.length ? and(...snapConds) : undefined);

      const totalRevenueCents = allSnaps.reduce((s, r) => s + Number(r.totalRevenue ?? 0), 0);
      const totalClaims = allSnaps.reduce((s, r) => s + (r.claimCount ?? 0), 0);

      // Total patients ever enrolled
      const enrollConds: any[] = [];
      if (practiceId) enrollConds.push(eq(programEnrollments.practiceId, practiceId));
      const allEnrollments = await db.select({ patientId: programEnrollments.patientId }).from(programEnrollments)
        .where(enrollConds.length ? and(...enrollConds) : undefined);
      const totalPatientsEnrolled = new Set(allEnrollments.map(e => e.patientId)).size;

      // Total care hours from time_logs
      const logConds: any[] = [];
      const allTimeLogs = await db.select({ durationSeconds: timeLogs.durationSeconds, patientId: timeLogs.patientId })
        .from(timeLogs).where(logConds.length ? and(...logConds) : undefined);
      const relevantLogs = practiceId
        ? allTimeLogs.filter(l => allEnrollments.some(e => e.patientId === l.patientId))
        : allTimeLogs;
      const totalCareMinutes = relevantLogs.reduce((s, l) => s + Math.floor((l.durationSeconds ?? 0) / 60), 0);
      const totalCareHours = Math.round(totalCareMinutes / 60);

      // Revenue by year
      const byYear: Record<number, number> = {};
      for (const s of allSnaps) {
        byYear[s.year] = (byYear[s.year] ?? 0) + Number(s.totalRevenue ?? 0);
      }
      const yearlyTrend = Object.entries(byYear).map(([year, revenue]) => ({ year: parseInt(year), revenueCents: revenue })).sort((a, b) => a.year - b.year);

      // Revenue by program (all time)
      const byProgram: Record<string, number> = {};
      for (const s of allSnaps) {
        const prog = s.programType ?? "unknown";
        byProgram[prog] = (byProgram[prog] ?? 0) + Number(s.totalRevenue ?? 0);
      }

      // ROI framing
      const currentYear = new Date().getFullYear();
      const ytdRevenue = allSnaps.filter(s => s.year === currentYear).reduce((s, r) => s + Number(r.totalRevenue ?? 0), 0);

      res.json({
        totalRevenueCents,
        totalClaims,
        totalPatientsEnrolled,
        totalCareHours,
        ytdRevenueCents: ytdRevenue,
        yearlyTrend,
        revenueByProgram: byProgram,
        roi: totalRevenueCents > 0 ? "∞ (no out-of-pocket cost)" : "N/A",
      });
    } catch (err) {
      console.error("Cumulative value error:", err);
      res.status(500).json({ error: "Failed to generate cumulative value report" });
    }
  });

  // Auth middleware for clinical reports: admin + VIEW_CLINICAL permission + practice context
  const clinicalReportAuth = [adminAuth, practiceContext(), requirePermission(Permission.VIEW_CLINICAL)];

  /**
   * Resolve the effective practice filter for a clinical report request.
   * - Super admins and admins with allPracticeAccess can filter by any practiceId from the query.
   * - Restricted users (practice_admin, CM) are always scoped to their assigned practice(s),
   *   regardless of what is in the query string.
   */
  function getEffectivePracticeId(req: any): number | null {
    const allAccess = req.allPracticeAccess === true;
    if (allAccess) {
      // Global admins may optionally filter by a specific practice via query param
      return req.query.practiceId ? parseInt(req.query.practiceId as string) : null;
    }
    // Restricted users: enforce their assigned practice context
    const ctxPracticeId = req.practiceId as number | null;
    if (!ctxPracticeId && Array.isArray(req.assignedPracticeIds) && req.assignedPracticeIds.length > 0) {
      return req.assignedPracticeIds[0];
    }
    return ctxPracticeId ?? null;
  }

  // ── Clinical Reports ────────────────────────────────────────────────────────

  // 1. Hypertension Control Report — per-patient snapshot + monthly % at target trend
  app.get("/api/clinical-reports/hypertension-control", ...clinicalReportAuth, async (req: any, res) => {
    try {
      const practiceId = getEffectivePracticeId(req);
      const cmId = req.query.cmId ? parseInt(req.query.cmId as string) : null;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();

      const patientConds: any[] = [eq(patients.status, "active")];
      if (practiceId) patientConds.push(eq(patients.practiceId, practiceId));
      if (cmId) patientConds.push(eq(patients.assignedCareManagerId, cmId));

      const activePatients = await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, careManagerName: patients.careManagerName }).from(patients).where(and(...patientConds));
      const patientIds = activePatients.map(p => p.id);

      if (patientIds.length === 0) return res.json({ rows: [], summary: { total: 0, atTarget: 0, pctAtTarget: 0 }, trend: [] });

      const bpVitals = await db.select().from(patientVitals).where(and(
        inArray(patientVitals.patientId, patientIds),
        eq(patientVitals.vitalType, "blood_pressure"),
        gte(patientVitals.recordedAt, startDate),
        lte(patientVitals.recordedAt, endDate)
      )).orderBy(desc(patientVitals.recordedAt));

      // Helper to parse BP from a vital record
      const parseBP = (v: typeof bpVitals[0]) => {
        let sys = v.bpSystolic ?? null;
        let dia = v.bpDiastolic ?? null;
        if ((sys === null || dia === null) && v.value) {
          const m = v.value.match(/(\d+)\s*\/\s*(\d+)/);
          if (m) { sys = parseInt(m[1]); dia = parseInt(m[2]); }
        }
        return { systolic: sys, diastolic: dia };
      };

      // Latest BP per patient for summary table
      const latestByPatient: Record<number, typeof bpVitals[0]> = {};
      for (const v of bpVitals) {
        if (!latestByPatient[v.patientId]) latestByPatient[v.patientId] = v;
      }

      const rows = activePatients.map(p => {
        const latest = latestByPatient[p.id];
        const { systolic, diastolic } = latest ? parseBP(latest) : { systolic: null, diastolic: null };
        const atTarget = systolic !== null && diastolic !== null && systolic < 140 && diastolic < 90;
        return {
          patientId: p.id,
          patientName: `${p.firstName} ${p.lastName}`,
          careManagerName: p.careManagerName,
          lastBpDate: latest?.recordedAt?.toISOString().split("T")[0] ?? null,
          systolic,
          diastolic,
          atTarget,
        };
      });

      // Monthly trend: for each month bucket, find the most recent reading per patient within that month
      // and compute % at target for that month's cohort
      const monthBuckets: Record<string, { total: number; atTarget: number }> = {};
      for (const v of bpVitals) {
        if (!v.recordedAt) continue;
        const d = new Date(v.recordedAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        if (!monthBuckets[key]) monthBuckets[key] = { total: 0, atTarget: 0 };
      }
      // For each patient, use their most recent reading per month (sort descending)
      const patientMonthSeen: Record<string, boolean> = {};
      for (const v of [...bpVitals].sort((a, b) => (b.recordedAt?.getTime() ?? 0) - (a.recordedAt?.getTime() ?? 0))) {
        if (!v.recordedAt) continue;
        const d = new Date(v.recordedAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        const pkey = `${v.patientId}:${key}`;
        if (patientMonthSeen[pkey]) continue;
        patientMonthSeen[pkey] = true;
        const { systolic: sys, diastolic: dia } = parseBP(v);
        if (sys !== null && dia !== null) {
          monthBuckets[key].total++;
          if (sys < 140 && dia < 90) monthBuckets[key].atTarget++;
        }
      }
      const trend = Object.keys(monthBuckets).sort().map(month => ({
        month,
        total: monthBuckets[month].total,
        atTarget: monthBuckets[month].atTarget,
        pctAtTarget: monthBuckets[month].total > 0 ? Math.round((monthBuckets[month].atTarget / monthBuckets[month].total) * 100) : 0,
      }));

      const withBp = rows.filter(r => r.systolic !== null);
      const atTarget = rows.filter(r => r.atTarget).length;
      return res.json({ rows, summary: { total: patientIds.length, withBpData: withBp.length, atTarget, pctAtTarget: withBp.length > 0 ? Math.round((atTarget / withBp.length) * 100) : 0 }, trend });
    } catch (err) {
      console.error("Hypertension control report error:", err);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // 2. A1C Improvement Report
  app.get("/api/clinical-reports/a1c-improvement", ...clinicalReportAuth, async (req: any, res) => {
    try {
      const practiceId = getEffectivePracticeId(req);
      const cmId = req.query.cmId ? parseInt(req.query.cmId as string) : null;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : null;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : null;

      const patientConds: any[] = [eq(patients.status, "active")];
      if (practiceId) patientConds.push(eq(patients.practiceId, practiceId));
      if (cmId) patientConds.push(eq(patients.assignedCareManagerId, cmId));

      const activePatients = await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, careManagerName: patients.careManagerName }).from(patients).where(and(...patientConds));
      const patientIds = activePatients.map(p => p.id);

      if (patientIds.length === 0) return res.json({ rows: [], summary: { avgChange: 0 } });

      const labConds: any[] = [
        inArray(patientLabResults.patientId, patientIds),
        sql`(${patientLabResults.labType} = 'a1c' OR LOWER(${patientLabResults.name}) LIKE '%a1c%')`,
      ];
      if (startDate) labConds.push(gte(patientLabResults.createdAt, startDate));
      if (endDate) labConds.push(lte(patientLabResults.createdAt, endDate));

      const a1cLabs = await db.select().from(patientLabResults).where(and(...labConds)).orderBy(patientLabResults.patientId, patientLabResults.createdAt);

      const labsByPatient: Record<number, typeof a1cLabs> = {};
      for (const l of a1cLabs) {
        if (!labsByPatient[l.patientId]) labsByPatient[l.patientId] = [];
        labsByPatient[l.patientId].push(l);
      }

      const getA1cVal = (lab: typeof a1cLabs[0]) => {
        if (lab.value != null) return lab.value;
        const m = lab.conclusion?.match(/(\d+\.?\d*)/);
        return m ? parseFloat(m[1]) : null;
      };

      const rows: any[] = [];
      let totalChange = 0;
      let countWithChange = 0;

      for (const p of activePatients) {
        const labs = labsByPatient[p.id] || [];
        if (labs.length < 2) continue;
        const baseline = getA1cVal(labs[0]);
        const current = getA1cVal(labs[labs.length - 1]);
        if (baseline === null || current === null) continue;
        const change = current - baseline;
        totalChange += change;
        countWithChange++;
        rows.push({
          patientId: p.id,
          patientName: `${p.firstName} ${p.lastName}`,
          careManagerName: p.careManagerName,
          baselineA1c: baseline,
          currentA1c: current,
          change: parseFloat(change.toFixed(2)),
          baselineDate: labs[0].labDate ?? labs[0].createdAt?.toISOString().split("T")[0],
          currentDate: labs[labs.length - 1].labDate ?? labs[labs.length - 1].createdAt?.toISOString().split("T")[0],
          improved: change < 0,
        });
      }

      const avgChange = countWithChange > 0 ? parseFloat((totalChange / countWithChange).toFixed(2)) : 0;
      rows.sort((a, b) => a.change - b.change);
      return res.json({ rows, summary: { total: patientIds.length, withA1cData: countWithChange, avgChange } });
    } catch (err) {
      console.error("A1C improvement report error:", err);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // 3. Polypharmacy Report (9+ medications) with trend
  app.get("/api/clinical-reports/polypharmacy", ...clinicalReportAuth, async (req: any, res) => {
    try {
      const practiceId = getEffectivePracticeId(req);
      const cmId = req.query.cmId ? parseInt(req.query.cmId as string) : null;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : null;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : null;

      const patientConds: any[] = [eq(patients.status, "active")];
      if (practiceId) patientConds.push(eq(patients.practiceId, practiceId));
      if (cmId) patientConds.push(eq(patients.assignedCareManagerId, cmId));

      const activePatients = await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, careManagerName: patients.careManagerName }).from(patients).where(and(...patientConds));
      const patientIds = activePatients.map(p => p.id);

      if (patientIds.length === 0) return res.json({ rows: [], summary: { total: 0, polypharmacy: 0, pctPolypharmacy: 0 } });

      // Current active medications
      const activeMeds = await db.select({ patientId: patientMedications.patientId, id: patientMedications.id, startDate: patientMedications.startDate }).from(patientMedications).where(and(
        inArray(patientMedications.patientId, patientIds),
        eq(patientMedications.isActive, true)
      ));

      const medCountByPatient: Record<number, number> = {};
      for (const m of activeMeds) {
        medCountByPatient[m.patientId] = (medCountByPatient[m.patientId] || 0) + 1;
      }

      // Trend: count meds added within date range vs before
      const trendCutoff = startDate ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      const medCountBefore: Record<number, number> = {};
      for (const m of activeMeds) {
        const addedAt = m.startDate ? new Date(m.startDate) : null;
        if (!addedAt || addedAt < trendCutoff) {
          medCountBefore[m.patientId] = (medCountBefore[m.patientId] || 0) + 1;
        }
      }

      const rows = activePatients
        .map(p => {
          const currentCount = medCountByPatient[p.id] || 0;
          const priorCount = medCountBefore[p.id] || 0;
          const trend = currentCount - priorCount;
          return { patientId: p.id, patientName: `${p.firstName} ${p.lastName}`, careManagerName: p.careManagerName, medicationCount: currentCount, priorMedicationCount: priorCount, medicationTrend: trend };
        })
        .filter(r => r.medicationCount >= 9)
        .sort((a, b) => b.medicationCount - a.medicationCount);

      return res.json({ rows, summary: { total: patientIds.length, polypharmacy: rows.length, pctPolypharmacy: patientIds.length > 0 ? Math.round((rows.length / patientIds.length) * 100) : 0 } });
    } catch (err) {
      console.error("Polypharmacy report error:", err);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // 4. Need Fulfillment Report
  app.get("/api/clinical-reports/need-fulfillment", ...clinicalReportAuth, async (req: any, res) => {
    try {
      const practiceId = getEffectivePracticeId(req);
      const cmId = req.query.cmId ? parseInt(req.query.cmId as string) : null;
      const startDate = req.query.startDate ? req.query.startDate as string : null;
      const endDate = req.query.endDate ? req.query.endDate as string : null;

      const needConds: any[] = [];
      if (startDate) needConds.push(gte(patientNeeds.identifiedDate, startDate));
      if (endDate) needConds.push(lte(patientNeeds.identifiedDate, endDate));
      if (practiceId) needConds.push(eq(patientNeeds.clinicId, practiceId));

      // CM filter: resolve via assigned patients
      let patientIdFilter: number[] | null = null;
      if (cmId) {
        const cmPatients = await db.select({ id: patients.id }).from(patients).where(and(eq(patients.status, "active"), eq(patients.assignedCareManagerId, cmId)));
        patientIdFilter = cmPatients.map(p => p.id);
        if (patientIdFilter.length === 0) return res.json({ summary: { totalNeeds: 0, fulfilled: 0, fulfillmentRate: 0, avgDaysToFulfill: 0 }, byType: [] });
        needConds.push(inArray(patientNeeds.patientId, patientIdFilter));
      }

      const allNeeds = await db.select().from(patientNeeds).where(needConds.length ? and(...needConds) : undefined);

      const totalNeeds = allNeeds.length;
      const fulfilled = allNeeds.filter(n => n.status === "fulfilled");
      const fulfillmentRate = totalNeeds > 0 ? Math.round((fulfilled.length / totalNeeds) * 100) : 0;

      const avgDaysToFulfill = fulfilled.reduce((acc, n) => {
        if (!n.identifiedDate || !n.fulfillmentDate) return acc;
        const start = new Date(n.identifiedDate).getTime();
        const end = new Date(n.fulfillmentDate).getTime();
        const days = Math.round((end - start) / (1000 * 60 * 60 * 24));
        return acc + days;
      }, 0) / (fulfilled.length || 1);

      const byType: Record<string, { type: string; total: number; fulfilled: number; rate: number; avgDays: number }> = {};
      for (const n of allNeeds) {
        const type = n.needType || "other";
        if (!byType[type]) byType[type] = { type, total: 0, fulfilled: 0, rate: 0, avgDays: 0 };
        byType[type].total++;
        if (n.status === "fulfilled") byType[type].fulfilled++;
      }
      for (const t of Object.values(byType)) {
        t.rate = t.total > 0 ? Math.round((t.fulfilled / t.total) * 100) : 0;
        const fulfilledOfType = allNeeds.filter(n => n.needType === t.type && n.status === "fulfilled" && n.identifiedDate && n.fulfillmentDate);
        const totalDays = fulfilledOfType.reduce((a, n) => {
          const diff = Math.round((new Date(n.fulfillmentDate!).getTime() - new Date(n.identifiedDate!).getTime()) / (1000 * 60 * 60 * 24));
          return a + diff;
        }, 0);
        t.avgDays = fulfilledOfType.length > 0 ? Math.round(totalDays / fulfilledOfType.length) : 0;
      }

      return res.json({ summary: { totalNeeds, fulfilled: fulfilled.length, fulfillmentRate, avgDaysToFulfill: Math.round(avgDaysToFulfill) }, byType: Object.values(byType).sort((a, b) => b.total - a.total) });
    } catch (err) {
      console.error("Need fulfillment report error:", err);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // 5. COA Activity Report
  app.get("/api/clinical-reports/coa-activity", ...clinicalReportAuth, async (req: any, res) => {
    try {
      const practiceId = getEffectivePracticeId(req);
      const cmId = req.query.cmId ? parseInt(req.query.cmId as string) : null;
      const startDate = req.query.startDate ? req.query.startDate as string : null;
      const endDate = req.query.endDate ? req.query.endDate as string : null;

      const coaConds: any[] = [];
      if (startDate) coaConds.push(gte(clinicalOutcomeAnalyses.analysisDate, startDate));
      if (endDate) coaConds.push(lte(clinicalOutcomeAnalyses.analysisDate, endDate));
      if (cmId) coaConds.push(eq(clinicalOutcomeAnalyses.cmUserId, cmId));
      if (practiceId) coaConds.push(eq(clinicalOutcomeAnalyses.clinicId, practiceId));

      const allCoa = await db.select().from(clinicalOutcomeAnalyses).where(coaConds.length ? and(...coaConds) : undefined).orderBy(desc(clinicalOutcomeAnalyses.createdAt));

      const byCm: Record<string, { cmId: number | null; cmName: string; total: number; byStatus: Record<string, number> }> = {};
      const byType: Record<string, { type: string; total: number; byStatus: Record<string, number> }> = {};
      const byStatus: Record<string, number> = {};

      for (const c of allCoa) {
        const cmKey = String(c.cmUserId ?? "unknown");
        if (!byCm[cmKey]) byCm[cmKey] = { cmId: c.cmUserId, cmName: "Unknown CM", total: 0, byStatus: {} };
        byCm[cmKey].total++;
        byCm[cmKey].byStatus[c.outcomeStatus] = (byCm[cmKey].byStatus[c.outcomeStatus] || 0) + 1;

        const t = c.analysisType || "other";
        if (!byType[t]) byType[t] = { type: t, total: 0, byStatus: {} };
        byType[t].total++;
        byType[t].byStatus[c.outcomeStatus] = (byType[t].byStatus[c.outcomeStatus] || 0) + 1;

        byStatus[c.outcomeStatus] = (byStatus[c.outcomeStatus] || 0) + 1;
      }

      // Enrich CM names
      const cmIds = Object.values(byCm).map(c => c.cmId).filter(Boolean) as number[];
      if (cmIds.length > 0) {
        const cmUsers = await db.select({ id: adminUsers.id, name: adminUsers.name }).from(adminUsers).where(inArray(adminUsers.id, cmIds));
        for (const u of cmUsers) {
          const key = String(u.id);
          if (byCm[key]) byCm[key].cmName = u.name;
        }
      }

      return res.json({ total: allCoa.length, byCm: Object.values(byCm), byType: Object.values(byType), byStatus });
    } catch (err) {
      console.error("COA activity report error:", err);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // ── Executive Snapshot (PDF Export) ─────────────────────────────────────────

  app.get("/api/reports/executive-snapshot", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const sel = getSelectedMonth(req);
      const { monthStart, monthEnd, monthNum: mNum, year: mYear, abbrev: mAbbrev } = sel;

      // NP billing multiplier
      let npMultiplier = 1.0;
      let billingProviderType = "MD";
      if (practiceId) {
        const [cp] = await db.select({ billingProviderType: clinicProfiles.billingProviderType })
          .from(clinicProfiles).where(eq(clinicProfiles.practiceId, practiceId));
        if (cp?.billingProviderType === "NP") { npMultiplier = 0.85; billingProviderType = "NP"; }
      }

      // Practice info
      let practiceName = "All Practices";
      if (practiceId) {
        const [pr] = await db.select({ name: practices.name }).from(practices).where(eq(practices.id, practiceId));
        if (pr) practiceName = pr.name;
      }

      const mStartISO = monthStart.toISOString();
      const mEndISO = monthEnd.toISOString();
      const mStartDate = monthStart.toISOString().slice(0, 10);
      const mEndDate = monthEnd.toISOString().slice(0, 10);

      // Safe condition builders
      const patConds: any[] = [eq(patients.status, "active")];
      if (practiceId) patConds.push(eq(patients.practiceId, practiceId));
      const enrBaseConds: any[] = [];
      if (practiceId) enrBaseConds.push(eq(programEnrollments.practiceId, practiceId));

      // ── Enrollment ───────────────────────────────────────────────────────────
      const activePatients = await db.select({ id: patients.id })
        .from(patients)
        .where(and(...patConds));
      const activeIds = activePatients.map(p => p.id);
      const totalEnrolled = activeIds.length;

      // New enrollments this period
      const newEnrConds: any[] = [...enrBaseConds,
        gte(programEnrollments.enrolledAt, new Date(mStartISO)),
        lte(programEnrollments.enrolledAt, new Date(mEndISO))];
      const newEnrollments = await db.select({ id: programEnrollments.id })
        .from(programEnrollments)
        .where(and(...newEnrConds));

      // Unenrollments with reasons — use SQL string comparison for nullable unenrolledAt
      const unenrConds: any[] = [...enrBaseConds, eq(programEnrollments.status, "unenrolled")];
      const unenrollments = await db.select({
        id: programEnrollments.id,
        reason: programEnrollments.inactiveReason,
        unenrolledAt: programEnrollments.unenrolledAt,
      })
        .from(programEnrollments)
        .where(and(...unenrConds));

      // Filter unenrollments to this period in JS (avoids nullable timestamp comparison in SQL)
      const periodUnenrollments = unenrollments.filter(u => {
        if (!u.unenrolledAt) return false;
        const d = new Date(u.unenrolledAt);
        return d >= monthStart && d <= monthEnd;
      });

      const unenrollReasonCounts: Record<string, number> = {};
      for (const u of periodUnenrollments) {
        const r = u.reason || "Not specified";
        unenrollReasonCounts[r] = (unenrollReasonCounts[r] || 0) + 1;
      }

      // ── Clinical Activity ────────────────────────────────────────────────────
      const TC_MONTHS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const mAbbrevUC = TC_MONTHS[mNum - 1];

      let totalMinutes = 0;
      let billablePatients20 = 0;

      if (activeIds.length > 0) {
        // Internal time logs (batched if large)
        const BATCH = 500;
        const patientMinutes = new Map<number, number>();

        for (let i = 0; i < activeIds.length; i += BATCH) {
          const batch = activeIds.slice(i, i + BATCH);
          const logRows = await db.select({ patientId: timeLogs.patientId, totalSec: sum(timeLogs.durationSeconds) })
            .from(timeLogs)
            .where(and(inArray(timeLogs.patientId, batch),
              gte(timeLogs.logDate, mStartDate), lte(timeLogs.logDate, mEndDate)))
            .groupBy(timeLogs.patientId);
          for (const l of logRows) patientMinutes.set(l.patientId, Math.floor(Number(l.totalSec ?? 0) / 60));
        }

        // TC time logs
        const tcConds: any[] = [eq(tcStaffTimeLogs.month, mAbbrevUC), eq(tcStaffTimeLogs.year, mYear)];
        if (practiceId) tcConds.push(eq(tcStaffTimeLogs.practiceId, practiceId));
        const tcLogs = await db.select({ patientTcId: tcStaffTimeLogs.patientTcId, totalMin: sum(tcStaffTimeLogs.minutes) })
          .from(tcStaffTimeLogs).where(and(...tcConds)).groupBy(tcStaffTimeLogs.patientTcId);

        const tcMinByTcId = new Map<string, number>();
        for (const l of tcLogs) if (l.patientTcId) tcMinByTcId.set(l.patientTcId, Number(l.totalMin ?? 0));

        // Match TC patients to DB patients
        const ptConds: any[] = [isNotNull(patients.thoroughcareId)];
        if (practiceId) ptConds.push(eq(patients.practiceId, practiceId));
        const patWithTc = await db.select({ id: patients.id, thoroughcareId: patients.thoroughcareId })
          .from(patients).where(and(...ptConds));
        for (const p of patWithTc) {
          if (p.thoroughcareId) {
            const tcMins = tcMinByTcId.get(p.thoroughcareId) ?? 0;
            patientMinutes.set(p.id, (patientMinutes.get(p.id) ?? 0) + tcMins);
          }
        }

        for (const mins of patientMinutes.values()) totalMinutes += mins;
        for (const mins of patientMinutes.values()) if (mins >= 20) billablePatients20++;
      }

      const avgMinutesPerPatient = totalEnrolled > 0 ? Math.round(totalMinutes / totalEnrolled) : 0;

      // ── Revenue ──────────────────────────────────────────────────────────────
      const revConds: any[] = [eq(revenueSnapshots.month, mAbbrevUC), eq(revenueSnapshots.year, mYear),
        isNull(revenueSnapshots.department), ne(revenueSnapshots.practiceId, 5)];
      if (practiceId) revConds.push(eq(revenueSnapshots.practiceId, practiceId));
      const revSnapshots = await db.select({
        totalRevenue: revenueSnapshots.totalRevenue,
        programType: revenueSnapshots.programType,
      }).from(revenueSnapshots).where(and(...revConds));

      let totalRevenueCents = revSnapshots.reduce((s, r) => s + (r.totalRevenue ?? 0), 0);

      // If no snapshot data, estimate from time logs
      let estimatedFromTimeLogs = false;
      if (totalRevenueCents === 0 && totalEnrolled > 0) {
        estimatedFromTimeLogs = true;
        const estimatedRate = Math.round(6200 * npMultiplier);
        totalRevenueCents = billablePatients20 * estimatedRate;
      } else {
        totalRevenueCents = Math.round(totalRevenueCents * npMultiplier);
      }

      const revenuePerPatient = totalEnrolled > 0 ? Math.round(totalRevenueCents / totalEnrolled) : 0;

      // ── Program Health ───────────────────────────────────────────────────────
      let completedCarePlans = 0;
      let overdueForContact = 0;
      let highRiskCount = 0;

      if (activeIds.length > 0) {
        // Care plans - batched
        const BATCH = 500;
        let cpActive = 0;
        for (let i = 0; i < activeIds.length; i += BATCH) {
          const batch = activeIds.slice(i, i + BATCH);
          const cpRows = await db.select({ status: carePlans.status })
            .from(carePlans).where(inArray(carePlans.patientId, batch));
          cpActive += cpRows.filter(c => c.status === "active").length;
        }
        completedCarePlans = cpActive;

        // Overdue for contact: no time logged this month (batched)
        const loggedIds = new Set<number>();
        for (let i = 0; i < activeIds.length; i += BATCH) {
          const batch = activeIds.slice(i, i + BATCH);
          const loggedRows = await db.select({ patientId: timeLogs.patientId })
            .from(timeLogs)
            .where(and(inArray(timeLogs.patientId, batch),
              gte(timeLogs.logDate, mStartDate), lte(timeLogs.logDate, mEndDate)));
          for (const r of loggedRows) loggedIds.add(r.patientId);
        }
        overdueForContact = activeIds.filter(id => !loggedIds.has(id)).length;

        // High-risk flags (batched)
        let flagCount = 0;
        for (let i = 0; i < activeIds.length; i += BATCH) {
          const batch = activeIds.slice(i, i + BATCH);
          const flagRows = await db.select({ id: patientFlagAssignments.id })
            .from(patientFlagAssignments).where(inArray(patientFlagAssignments.patientId, batch));
          flagCount += flagRows.length;
        }
        highRiskCount = flagCount;
      }

      // ── RPM Devices ──────────────────────────────────────────────────────────
      const rpmConds: any[] = [eq(programEnrollments.status, "enrolled"),
        inArray(programEnrollments.programType, ["RPM", "RTM"])];
      if (practiceId) rpmConds.push(eq(programEnrollments.practiceId, practiceId));
      const rpmEnrollments = await db.select({ patientId: programEnrollments.patientId })
        .from(programEnrollments).where(and(...rpmConds));
      const rpmPatientIds = [...new Set(rpmEnrollments.map(e => e.patientId))];
      const rpmActive = rpmPatientIds.length;

      let devicesTransmitting = 0;
      let alertVolume = 0;

      if (rpmPatientIds.length > 0) {
        // Patients with at least one vital reading this month
        const BATCH = 500;
        const transmittingIds = new Set<number>();
        let alertCount = 0;
        for (let i = 0; i < rpmPatientIds.length; i += BATCH) {
          const batch = rpmPatientIds.slice(i, i + BATCH);
          const vitals = await db.select({ patientId: patientVitals.patientId })
            .from(patientVitals)
            .where(and(inArray(patientVitals.patientId, batch),
              gte(patientVitals.recordedAt, new Date(mStartISO)),
              lte(patientVitals.recordedAt, new Date(mEndISO))));
          for (const v of vitals) transmittingIds.add(v.patientId);

          const alerts = await db.select({ id: rpmThresholdAlerts.id })
            .from(rpmThresholdAlerts)
            .where(and(inArray(rpmThresholdAlerts.patientId, batch),
              gte(rpmThresholdAlerts.createdAt, new Date(mStartISO)),
              lte(rpmThresholdAlerts.createdAt, new Date(mEndISO))));
          alertCount += alerts.length;
        }
        devicesTransmitting = transmittingIds.size;
        alertVolume = alertCount;
      }

      res.json({
        generatedAt: new Date().toISOString(),
        period: { month: mNum, year: mYear, label: `${mAbbrevUC} ${mYear}` },
        practiceName,
        billingProviderType,
        npMultiplier,
        estimatedFromTimeLogs,
        enrollment: {
          totalEnrolled,
          newEnrollmentsCount: newEnrollments.length,
          unenrollmentsCount: periodUnenrollments.length,
          unenrollReasons: unenrollReasonCounts,
        },
        clinicalActivity: {
          totalMinutes,
          avgMinutesPerPatient,
          billablePatients20,
          billableRate: totalEnrolled > 0 ? Math.round((billablePatients20 / totalEnrolled) * 100) : 0,
        },
        revenue: {
          totalRevenueCents,
          revenuePerPatient,
          estimatedFromTimeLogs,
        },
        programHealth: {
          completedCarePlans,
          overdueForContact,
          highRiskCount,
        },
        rpm: {
          isActive: rpmActive > 0,
          devicesDeployed: rpmActive,
          devicesTransmitting,
          alertVolume,
          transmissionRate: rpmActive > 0 ? Math.round((devicesTransmitting / rpmActive) * 100) : 0,
        },
      });
    } catch (err) {
      console.error("Executive snapshot error:", err);
      res.status(500).json({ error: "Failed to generate executive snapshot" });
    }
  });

  // ── Report 7: ACCESS Performance ────────────────────────────────────────────

  app.get("/api/reports/access-performance", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const conds: any[] = [];
      if (practiceId) conds.push(eq(accessEnrollments.practiceId, practiceId));

      const enrollments = await db.select().from(accessEnrollments)
        .where(conds.length ? and(...conds) : undefined);

      const tracks = ["eCKM", "CKM", "MSK", "BH"];
      const byTrack: Record<string, { track: string; enrolled: number; metOutcome: number; oar: number; subs: number; ssr: number }> = {};

      for (const track of tracks) {
        const trackEnrollments = enrollments.filter(e => e.clinicalTrack === track);
        const met = trackEnrollments.filter(e => e.currentOutcomeStatus === "met").length;
        const subs = trackEnrollments.filter(e => e.substituteServiceReceived).length;
        byTrack[track] = {
          track,
          enrolled: trackEnrollments.length,
          metOutcome: met,
          oar: trackEnrollments.length > 0 ? Math.round((met / trackEnrollments.length) * 100) : 0,
          subs,
          ssr: trackEnrollments.length > 0 ? Math.round(((trackEnrollments.length - subs) / trackEnrollments.length) * 100) : 100,
        };
      }

      const totalEnrolled = enrollments.length;
      const totalMet = enrollments.filter(e => e.currentOutcomeStatus === "met").length;
      const overallOar = totalEnrolled > 0 ? Math.round((totalMet / totalEnrolled) * 100) : 0;
      const totalSubs = enrollments.filter(e => e.substituteServiceReceived).length;
      const overallSsr = totalEnrolled > 0 ? Math.round(((totalEnrolled - totalSubs) / totalEnrolled) * 100) : 100;

      // Projected withhold recovery (assuming $3000/patient withheld)
      const withholdPerPatient = 300000;
      const projectedRecovery = totalEnrolled > 0 ? Math.round((overallOar / 100) * (overallSsr / 100) * totalEnrolled * withholdPerPatient) : 0;

      res.json({
        totalEnrolled,
        byTrack: Object.values(byTrack),
        overallOar,
        overallSsr,
        oapThreshold: 50,
        projectedWithholdRecoveryCents: projectedRecovery,
        patients: enrollments,
        isPreLaunch: totalEnrolled === 0,
      });
    } catch (err) {
      console.error("ACCESS performance error:", err);
      res.status(500).json({ error: "Failed to generate ACCESS performance report" });
    }
  });
}
