import type { Express } from "express";
import { db } from "./db";
import { storage } from "./storage";
import { sql, and, eq, gte, lte, desc, ne, isNull, isNotNull, or } from "drizzle-orm";
import {
  patients, programEnrollments, timeLogs, carePlans, carePlanItems,
  patientVitals, patientConditions, cptBillingCodes, claims, adminUsers,
  revenueSnapshots, revenueByCode, accessEnrollments, practices,
} from "@shared/schema";
import { adminAuth } from "./admin-routes";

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

// month stored as 3-letter uppercase abbreviation: JAN, FEB, MAR, ...
const MONTH_ABBREV = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
function monthNum(abbrev: string): number { return MONTH_ABBREV.indexOf(abbrev.toUpperCase()) + 1; }
function monthAbbrev(n: number): string { return MONTH_ABBREV[n - 1] ?? "JAN"; }

export function registerReportsRoutes(app: Express) {

  // ── Report 1: Monthly Revenue Summary ──────────────────────────────────────

  app.get("/api/reports/revenue-summary", adminAuth, async (req, res) => {
    try {
      const practiceId = getPracticeId(req);
      const now = new Date();
      const currentMonthNum = now.getMonth() + 1; // 1-12
      const currentMonthAbbrev = monthAbbrev(currentMonthNum);
      const currentYear = now.getFullYear();

      // Last 6 months: build list of {year, monthAbbrev} pairs
      const last6: Array<{ year: number; abbrev: string; label: string }> = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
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

      // CPT code breakdown from claims
      const claimConds: any[] = [gte(claims.serviceDate, `${currentYear}-${String(currentMonthNum).padStart(2, "0")}-01`)];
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
        const timeConds: any[] = [gte(timeLogs.logDate, `${currentYear}-${String(currentMonthNum).padStart(2, "0")}-01`)];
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
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
      const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59).toISOString();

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
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      const daysInMonth = monthEnd.getDate();
      const daysRemaining = daysInMonth - now.getDate();
      const daysElapsed = now.getDate();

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
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const next30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30);
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const daysRemaining = daysInMonth - now.getDate();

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
      const elevenMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      const dueSoon = activePlans.filter(p => new Date(p.createdAt) <= elevenMonthsAgo);
      const overdue = activePlans.filter(p => new Date(p.createdAt) <= new Date(now.getFullYear(), now.getMonth() - 12, 1));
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
