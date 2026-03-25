import {
  fetchOrganizations,
  fetchEnrollments,
  fetchTasksForPeriod,
  fetchPatientsForOrg,
  fetchCarePlansForPatientsBatch,
  fetchClaimsForPeriod,
  fetchAllClaims,
  fetchPractitioners,
  fetchFullCarePlans,
  fetchAllGoals,
  fetchAllConditions,
  fetchCarePlanDetailsForPatient,
  fetchGoalsForPatient,
  fetchConditionsForPatient,
  fetchEnrollmentsForPatient,
  fetchMedicationsForPatient,
  fetchAllergiesForPatient,
  fetchProceduresForPatient,
  fetchEncountersForPatient,
  fetchObservationsForPatient,
  fetchTasksForPatient,
  fetchCoverageForPatient,
  fetchPatientDemographics,
  fetchCareTeamsForPatient,
  fetchAppointmentsForPatient,
  fetchClinicalImpressionsForPatient,
  fetchDocumentReferencesForPatient,
  fetchRiskAssessmentsForPatient,
  fetchClaimsForPatient,
  fetchImmunizationsForPatient,
  fetchDiagnosticReportsForPatient,
  fetchScreeningsForPatient,
} from "./thoroughcare-client";
import { db } from "./db";
import { practices, programSnapshots, revenueSnapshots, revenueByCode, tcSyncLog, tcStaffTimeLogs, staffRoleOverrides, prnPatientStatus, patients, programEnrollments, carePlans, carePlanItems, patientConditions, patientMedications, patientAllergies, patientProcedures, patientEncounters, patientVitals, patientInsurance, tcCareTeams, tcAppointments, tcClinicalImpressions, tcDocumentReferences, tcPatientFlags, tcRiskAssessments, tcClaims, tcCarePlanNotes, patientFlagDefinitions, patientFlagAssignments, patientImmunizations, patientLabResults, patientScreenings } from "@shared/schema";
import { eq, and, sql, desc } from "drizzle-orm";
import { encryptField, decryptField } from "./encryption";
import { storage } from "./storage";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const LYNK_TC_ORG_ID = 1707;
const LYNK_PRACTICE_NAME = "Lynk Healthcare";

const ALL_PROGRAM_TYPES = [
  "CCM",   // Chronic Care Management
  "PCM",   // Principal Care Management
  "BHI",   // Behavioral Health Integration
  "RPM",   // Remote Patient Monitoring
  "RTM",   // Remote Therapeutic Monitoring
  "APCM",  // Advanced Primary Care Management
  "CCCM",  // Complex Chronic Care Management
  "CCO",   // Chronic Care Optimization
  "AWV",   // Annual Wellness Visit
];

interface SyncProgress {
  status: "idle" | "running" | "completed" | "error";
  step: string;
  progress: number;
  details: string;
  startedAt?: Date;
  completedAt?: Date;
  error?: string;
}

let currentSync: SyncProgress = {
  status: "idle",
  step: "",
  progress: 0,
  details: "",
};

export function getSyncStatus(): SyncProgress {
  return { ...currentSync };
}

function updateProgress(step: string, progress: number, details: string) {
  currentSync.step = step;
  currentSync.progress = progress;
  currentSync.details = details;
  console.log(`[TC Sync] ${step}: ${details} (${progress}%)`);
}

export async function runFullSync(month?: string, year?: number): Promise<SyncProgress> {
  if (currentSync.status === "running") {
    return currentSync;
  }

  const now = new Date();
  const targetMonth = month || MONTHS[now.getMonth()];
  const targetYear = year || now.getFullYear();

  currentSync = {
    status: "running",
    step: "Starting",
    progress: 0,
    details: "Initializing sync...",
    startedAt: now,
  };

  const [logEntry] = await db.insert(tcSyncLog).values({
    syncType: "full",
    status: "running",
    details: `Syncing ${targetMonth} ${targetYear}`,
  }).returning();

  try {
    updateProgress("Organizations", 5, "Fetching practices from ThoroughCare...");
    const orgData = await syncOrganizations();

    updateProgress("Patients", 10, "Building patient-to-practice mapping...");
    const patientData = await buildPatientOrgMap(orgData.tcOrgIds, orgData.lynkDeptToDbId, orgData.orgToDbMap);

    updateProgress("Enrollments", 20, "Fetching enrollment data...");
    const enrollmentData = await syncEnrollments(patientData);

    updateProgress("Patient Status", 35, "Updating patient statuses from enrollment data...");
    await updatePatientStatusesFromEnrollments();

    updateProgress("CarePlans", 40, "Resolving program assignments for dual-enrolled patients...");
    await resolveOverlapWithCarePlans(enrollmentData);

    await syncConditionsAndCarePlanDetails();

    updateProgress("Time Logs", 59, `Fetching time logs for ${targetMonth} ${targetYear}...`);
    const timeData = await syncTimeLogs(targetMonth, targetYear, patientData);

    updateProgress("Snapshots", 80, "Building program snapshots...");
    await buildSnapshots(enrollmentData, timeData, targetMonth, targetYear, patientData);

    updateProgress("PRN Status", 90, "Computing PRN status for patients...");
    await computePrnStatus(patientData);

    updateProgress("Complete", 100, `Sync completed successfully`);
    currentSync.status = "completed";
    currentSync.completedAt = new Date();

    const totalRecords = enrollmentData.totalEnrollments + timeData.totalLogs;
    await db.update(tcSyncLog).set({
      status: "completed",
      recordsProcessed: totalRecords,
      details: `Synced: ${enrollmentData.totalEnrollments} enrollments, ${timeData.totalLogs} time logs for ${targetMonth} ${targetYear}`,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  } catch (error: any) {
    currentSync.status = "error";
    currentSync.error = error.message;
    console.error("[TC Sync] Error:", error);

    await db.update(tcSyncLog).set({
      status: "error",
      details: error.message,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  }
}

function generateMonthRange(totalMonths: number): Array<{ month: string; year: number }> {
  const now = new Date();
  const months: Array<{ month: string; year: number }> = [];
  for (let i = 0; i < totalMonths; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ month: MONTHS[d.getMonth()], year: d.getFullYear() });
  }
  return months;
}

export async function runHistoricalSync(totalMonths: number = 24): Promise<SyncProgress> {
  if (currentSync.status === "running") {
    return currentSync;
  }

  const now = new Date();
  const monthRange = generateMonthRange(totalMonths);

  currentSync = {
    status: "running",
    step: "Starting",
    progress: 0,
    details: `Initializing historical sync (${totalMonths} months)...`,
    startedAt: now,
  };

  const [logEntry] = await db.insert(tcSyncLog).values({
    syncType: "historical",
    status: "running",
    details: `Historical sync: ${totalMonths} months`,
  }).returning();

  try {
    updateProgress("Organizations", 2, "Fetching practices from ThoroughCare...");
    const orgData = await syncOrganizations();

    updateProgress("Patients", 5, "Building patient-to-practice mapping...");
    const patientData = await buildPatientOrgMap(orgData.tcOrgIds, orgData.lynkDeptToDbId, orgData.orgToDbMap);

    updateProgress("Enrollments", 10, "Fetching enrollment data...");
    const enrollmentData = await syncEnrollments(patientData);

    updateProgress("Patient Status", 15, "Updating patient statuses from enrollment data...");
    await updatePatientStatusesFromEnrollments();

    updateProgress("CarePlans", 18, "Resolving program assignments for dual-enrolled patients...");
    await resolveOverlapWithCarePlans(enrollmentData);

    await syncConditionsAndCarePlanDetails();

    let totalTimeLogs = 0;
    const monthProgressBase = 25;
    const monthProgressRange = 70;

    for (let i = 0; i < monthRange.length; i++) {
      const { month, year } = monthRange[i];
      const monthLabel = `${month} ${year}`;
      const monthPct = monthProgressBase + Math.round((i / monthRange.length) * monthProgressRange);

      updateProgress("Historical Sync", monthPct, `Month ${i + 1}/${monthRange.length}: Fetching time logs for ${monthLabel}...`);
      const timeData = await syncTimeLogs(month, year, patientData);
      totalTimeLogs += timeData.totalLogs;

      updateProgress("Historical Sync", monthPct + Math.round(monthProgressRange / monthRange.length / 2), `Month ${i + 1}/${monthRange.length}: Building snapshots for ${monthLabel}...`);
      await buildSnapshots(enrollmentData, timeData, month, year, patientData);
    }

    updateProgress("PRN Status", 96, "Computing PRN status for patients...");
    await computePrnStatus(patientData);

    updateProgress("Complete", 100, `Historical sync completed: ${totalMonths} months, ${totalTimeLogs} total time logs`);
    currentSync.status = "completed";
    currentSync.completedAt = new Date();

    await db.update(tcSyncLog).set({
      status: "completed",
      recordsProcessed: enrollmentData.totalEnrollments + totalTimeLogs,
      details: `Historical sync: ${totalMonths} months, ${enrollmentData.totalEnrollments} enrollments, ${totalTimeLogs} time logs`,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  } catch (error: any) {
    currentSync.status = "error";
    currentSync.error = error.message;
    console.error("[TC Historical Sync] Error:", error);

    await db.update(tcSyncLog).set({
      status: "error",
      details: error.message,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  }
}

interface OrgSyncResult {
  tcOrgIds: number[];
  orgToDbMap: Map<number, number>;
  lynkDeptToDbId: Map<string, number>;
}

function extractDeptName(raw: string): string {
  return raw.replace(/\s*\[.*?\]\s*$/, "").trim();
}

const PRN_DEPT_NAMES = ["PRN", "PRN [16]"];

function isActiveDept(raw: string): boolean {
  if (raw.startsWith("(NA)")) return false;
  if (PRN_DEPT_NAMES.some(p => raw === p || raw.startsWith("PRN"))) return false;
  return true;
}

async function syncOrganizations(): Promise<OrgSyncResult> {
  const orgs = await fetchOrganizations();
  const orgToDbMap = new Map<number, number>();
  const lynkDeptToDbId = new Map<string, number>();
  const tcOrgIds: number[] = [];

  for (const org of orgs) {
    const tcId = org.id;
    const name = org.name || "Unknown";
    const alias = org.alias || null;
    const active = org.active !== false;

    tcOrgIds.push(tcId);

    const deptNames: string[] = [];
    if (org.extension) {
      for (const ext of org.extension) {
        if (ext.url?.includes("organization-department") && ext.value?.text) {
          deptNames.push(ext.value.text);
        }
      }
    }

    if (tcId === LYNK_TC_ORG_ID) {
      const existingLynkPractices = await db.select().from(practices).where(eq(practices.thoroughcareId, tcId));
      const existingByDept = new Map<string | null, typeof existingLynkPractices[0]>();
      for (const p of existingLynkPractices) {
        existingByDept.set(p.tcDepartment, p);
      }

      const parentPractice = existingByDept.get(null) || existingLynkPractices.find(p => !p.tcDepartment);
      if (parentPractice) {
        await db.update(practices).set({
          name: LYNK_PRACTICE_NAME,
          thoroughcareAlias: alias,
          status: "active",
          departments: null,
        }).where(eq(practices.id, parentPractice.id));
        orgToDbMap.set(tcId, parentPractice.id);
      } else {
        const [newParent] = await db.insert(practices).values({
          name: LYNK_PRACTICE_NAME,
          thoroughcareId: tcId,
          thoroughcareAlias: alias,
          status: "active",
          departments: null,
        }).returning();
        orgToDbMap.set(tcId, newParent.id);
      }

      for (const rawDept of deptNames) {
        const deptClean = extractDeptName(rawDept);
        const isActive = isActiveDept(rawDept);

        if (!isActive) continue;

        const existing = existingByDept.get(rawDept) ||
          existingLynkPractices.find(p => p.tcDepartment === rawDept) ||
          existingLynkPractices.find(p => p.name === deptClean && p.tcDepartment);

        if (existing) {
          await db.update(practices).set({
            name: deptClean,
            thoroughcareId: tcId,
            tcDepartment: rawDept,
            thoroughcareAlias: alias,
            status: "active",
            departments: null,
          }).where(eq(practices.id, existing.id));
          lynkDeptToDbId.set(deptClean, existing.id);
          lynkDeptToDbId.set(rawDept, existing.id);
        } else {
          const [newPractice] = await db.insert(practices).values({
            name: deptClean,
            thoroughcareId: tcId,
            tcDepartment: rawDept,
            thoroughcareAlias: alias,
            status: "active",
            departments: null,
          }).returning();
          lynkDeptToDbId.set(deptClean, newPractice.id);
          lynkDeptToDbId.set(rawDept, newPractice.id);
        }
      }

      continue;
    }

    const existingAll = await db.select().from(practices).where(eq(practices.thoroughcareId, tcId));
    const existingNonDept = existingAll.find(p => !p.tcDepartment);

    if (existingNonDept) {
      await db.update(practices).set({
        name,
        thoroughcareAlias: alias,
        status: active ? "active" : "inactive",
        departments: deptNames.length > 0 ? JSON.stringify(deptNames) : null,
      }).where(eq(practices.id, existingNonDept.id));
      orgToDbMap.set(tcId, existingNonDept.id);
    } else {
      const [newPractice] = await db.insert(practices).values({
        name,
        thoroughcareId: tcId,
        thoroughcareAlias: alias,
        status: active ? "active" : "inactive",
        departments: deptNames.length > 0 ? JSON.stringify(deptNames) : null,
      }).returning();
      orgToDbMap.set(tcId, newPractice.id);
    }
  }

  updateProgress("Organizations", 8, `Synced ${orgs.length} orgs, split ${lynkDeptToDbId.size} Lynk departments into practices`);
  return { tcOrgIds, orgToDbMap, lynkDeptToDbId };
}

interface PatientData {
  orgMap: Map<string, number>;
  deptMap: Map<string, string>;
  inactivePatients: Set<string>;
  lynkDeptToDbId: Map<string, number>;
  prnPatients: Set<string>;
}

function parseFhirPatient(patient: any, practiceId: number, isPrn?: boolean) {
  const nameEntry = patient.name?.[0] || {};
  const firstName = nameEntry.given?.join(" ") || "";
  const lastName = nameEntry.family || "";
  const phone = patient.telecom?.find((t: any) => t.system === "phone")?.value || null;
  const email = patient.telecom?.find((t: any) => t.system === "email")?.value || null;
  const addr = patient.address?.[0] || {};

  const flags = patient.extension?.find((e: any) => e.url === "flags")?.value || [];
  const isInactive = flags.includes("INACTIVE");

  let status = "eligible";
  if (isInactive || isPrn) {
    status = "inactive";
  }

  return {
    practiceId,
    thoroughcareId: String(patient.id),
    firstName,
    lastName,
    dateOfBirth: patient.birthDate || null,
    gender: patient.gender || null,
    phone,
    email,
    address: [addr.line?.join(", ")].filter(Boolean).join("") || null,
    city: addr.city || null,
    state: addr.state || null,
    zipCode: addr.postalCode || null,
    status,
  };
}

async function buildPatientOrgMap(tcOrgIds: number[], lynkDeptToDbId: Map<string, number>, orgToDbMap?: Map<number, number>): Promise<PatientData> {
  const orgMap = new Map<string, number>();
  const deptMap = new Map<string, string>();
  const inactivePatients = new Set<string>();
  const prnPatients = new Set<string>();
  let storedCount = 0;

  for (let i = 0; i < tcOrgIds.length; i++) {
    const orgId = tcOrgIds[i];
    updateProgress("Patients", 10 + Math.round((i / tcOrgIds.length) * 8), `Fetching patients for org ${i + 1}/${tcOrgIds.length}...`);

    try {
      const fetchedPatients = await fetchPatientsForOrg(orgId);
      for (const patient of fetchedPatients) {
        const patientId = String(patient.id);
        orgMap.set(patientId, orgId);
        const deptExt = patient.extension?.find((e: any) => e.url === "department");
        if (deptExt?.value) {
          const deptVal = deptExt.value;
          const isPrn = PRN_DEPT_NAMES.some(p => deptVal === p || deptVal.startsWith("PRN"));
          if (isPrn && orgId === LYNK_TC_ORG_ID) {
            prnPatients.add(patientId);
          } else {
            deptMap.set(patientId, deptVal);
          }
        }
        const flags = patient.extension?.find((e: any) => e.url === "flags")?.value || [];
        if (flags.includes("INACTIVE")) {
          inactivePatients.add(patientId);
        }

        if (orgToDbMap) {
          let practiceId: number | undefined;
          if (orgId === LYNK_TC_ORG_ID && deptExt?.value) {
            const deptVal = deptExt.value;
            const deptClean = extractDeptName(deptVal);
            practiceId = lynkDeptToDbId.get(deptVal) || lynkDeptToDbId.get(deptClean);
          }
          if (!practiceId) {
            practiceId = orgToDbMap.get(orgId);
          }
          if (practiceId) {
            try {
              const isPrn = prnPatients.has(patientId);
              const parsed = parseFhirPatient(patient, practiceId, isPrn);
              if (parsed.firstName || parsed.lastName) {
                await storage.upsertThoroughcarePatient(parsed);
                storedCount++;
              }
            } catch (err: any) {
              console.error(`[TC Sync] Error storing patient ${patientId}:`, err.message);
            }
          }
        }
      }
    } catch (err) {
      console.error(`[TC Sync] Error fetching patients for org ${orgId}:`, err);
    }
  }

  const deptCount = new Set(deptMap.values()).size;
  const storedMsg = orgToDbMap ? `, ${storedCount} stored in DB` : "";
  updateProgress("Patients", 18, `Mapped ${orgMap.size} patients to ${tcOrgIds.length} organizations (${inactivePatients.size} inactive, ${prnPatients.size} PRN, ${deptCount} departments${storedMsg})`);
  return { orgMap, deptMap, inactivePatients, lynkDeptToDbId, prnPatients };
}

interface ProgramStats {
  active: number;
  inactive: number;
  total: number;
  activePatientIds: Set<string>;
}

interface EnrollmentData {
  totalEnrollments: number;
  byOrg: Map<number, Map<string, ProgramStats>>;
  byOrgDept: Map<number, Map<string, Map<string, ProgramStats>>>;
}

function getOrCreateStats(map: Map<string, ProgramStats>, key: string): ProgramStats {
  if (!map.has(key)) {
    map.set(key, { active: 0, inactive: 0, total: 0, activePatientIds: new Set() });
  }
  return map.get(key)!;
}

async function buildTcToDbPatientMap(): Promise<Map<string, { dbId: number; practiceId: number }>> {
  const rows = await db.select({ id: patients.id, thoroughcareId: patients.thoroughcareId, practiceId: patients.practiceId })
    .from(patients)
    .where(sql`${patients.thoroughcareId} IS NOT NULL`);
  const map = new Map<string, { dbId: number; practiceId: number }>();
  for (const row of rows) {
    if (row.thoroughcareId) map.set(row.thoroughcareId, { dbId: row.id, practiceId: row.practiceId });
  }
  return map;
}

async function syncEnrollments(patientData: PatientData): Promise<EnrollmentData> {
  const { orgMap, deptMap, inactivePatients } = patientData;

  const enrollments = await fetchEnrollments((page, total) => {
    const pct = Math.min(20 + Math.round((page / total) * 18), 38);
    updateProgress("Enrollments", pct, `Fetching enrollments page ${page}/${total}...`);
  });

  const tcToDb = await buildTcToDbPatientMap();
  console.log(`[TC Sync] TC-to-DB patient map size: ${tcToDb.size}`);

  const byOrg = new Map<number, Map<string, ProgramStats>>();
  const byOrgDept = new Map<number, Map<string, Map<string, ProgramStats>>>();
  let storedEnrollments = 0;
  let unmatchedPatients = 0;
  let skippedNoRef = 0;
  const enrollmentByKey = new Map<string, { patientId: number; practiceId: number; programType: string; status: string; enrolledAt: Date; inactiveReason: string | null; inactiveAt: Date | null }>();

  for (const enrollment of enrollments) {
    const patientRef = enrollment.patient?.reference;
    let programCode = enrollment.type?.coding?.[0]?.code;

    if (!programCode || !patientRef) { skippedNoRef++; continue; }

    programCode = programCode.toUpperCase();

    const patientId = patientRef.replace("Patient/", "");
    const tcOrgId = orgMap.get(patientId) || 0;
    const dept = deptMap.get(patientId) || null;

    if (!byOrg.has(tcOrgId)) byOrg.set(tcOrgId, new Map());
    const orgStats = getOrCreateStats(byOrg.get(tcOrgId)!, programCode);
    orgStats.total++;

    let deptStats: ProgramStats | null = null;
    if (dept) {
      if (!byOrgDept.has(tcOrgId)) byOrgDept.set(tcOrgId, new Map());
      const orgDepts = byOrgDept.get(tcOrgId)!;
      if (!orgDepts.has(dept)) orgDepts.set(dept, new Map());
      deptStats = getOrCreateStats(orgDepts.get(dept)!, programCode);
      deptStats.total++;
    }

    const isActive = enrollment.status?.toLowerCase() === "active";
    const isPatientInactive = inactivePatients.has(patientId);

    if (isActive && !isPatientInactive) {
      orgStats.active++;
      orgStats.activePatientIds.add(patientId);
      if (deptStats) {
        deptStats.active++;
        deptStats.activePatientIds.add(patientId);
      }
    } else {
      orgStats.inactive++;
      if (deptStats) deptStats.inactive++;
    }

    const periodStart = enrollment.period?.start;
    const periodEnd = enrollment.period?.end;
    const enrolledAt = periodStart ? new Date(periodStart) : new Date();

    const dbPatient = tcToDb.get(patientId);
    if (!dbPatient) {
      unmatchedPatients++;
    } else {
      const enrollStatus = (isActive && !isPatientInactive) ? "enrolled" : "inactive";
      const rawTcStatus = enrollment.status || null;
      const inactiveAt = (!isActive || isPatientInactive) && periodEnd ? new Date(periodEnd) : null;
      const key = `${dbPatient.dbId}:${programCode}`;
      const existing = enrollmentByKey.get(key);
      if (!existing || (enrollStatus === "enrolled" && existing.status !== "enrolled")) {
        enrollmentByKey.set(key, {
          patientId: dbPatient.dbId,
          practiceId: dbPatient.practiceId,
          programType: programCode,
          status: enrollStatus,
          enrolledAt,
          inactiveReason: enrollStatus === "inactive" ? rawTcStatus : null,
          inactiveAt: enrollStatus === "inactive" ? inactiveAt : null,
        });
      }
    }
  }

  const enrollmentBatch = Array.from(enrollmentByKey.values());

  if (enrollmentBatch.length > 0) {
    const existingEnrollments = await db.select({
      patientId: programEnrollments.patientId,
      programType: programEnrollments.programType,
      id: programEnrollments.id,
      status: programEnrollments.status,
    }).from(programEnrollments);
    const existingSet = new Map<string, number>();
    const existingStatusMap = new Map<number, string>();
    for (const e of existingEnrollments) {
      existingSet.set(`${e.patientId}:${e.programType}`, e.id);
      existingStatusMap.set(e.id, e.status || "");
    }

    const toInsert: typeof enrollmentBatch = [];
    const toUpdate: Array<{ id: number; status: string; inactiveReason: string | null; inactiveAt: Date | null }> = [];

    for (const e of enrollmentBatch) {
      const key = `${e.patientId}:${e.programType}`;
      const existingId = existingSet.get(key);
      if (existingId) {
        const currentStatus = existingStatusMap.get(existingId) || "";
        const inactiveAt = e.inactiveAt ?? (e.status === "inactive" && currentStatus === "enrolled" ? new Date() : null);
        toUpdate.push({ id: existingId, status: e.status, inactiveReason: e.inactiveReason, inactiveAt, currentStatus });
      } else {
        toInsert.push(e);
      }
    }

    const BATCH_SIZE = 200;
    for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
      const batch = toInsert.slice(i, i + BATCH_SIZE);
      try {
        await db.insert(programEnrollments).values(batch.map(e => ({
          patientId: e.patientId,
          practiceId: e.practiceId,
          programType: e.programType,
          status: e.status,
          enrolledAt: e.enrolledAt,
          inactiveReason: e.inactiveReason,
          inactiveAt: e.inactiveAt,
        })));
        storedEnrollments += batch.length;
      } catch (err: any) {
        for (const e of batch) {
          try {
            await db.insert(programEnrollments).values({
              patientId: e.patientId,
              practiceId: e.practiceId,
              programType: e.programType,
              status: e.status,
              enrolledAt: e.enrolledAt,
              inactiveReason: e.inactiveReason,
              inactiveAt: e.inactiveAt,
            });
            storedEnrollments++;
          } catch (innerErr: any) {
            console.error(`[TC Sync] Error storing enrollment:`, innerErr.message);
          }
        }
      }
    }

    for (const u of toUpdate) {
      try {
        const updateFields: Record<string, any> = { status: u.status, updatedAt: new Date() };
        if (u.inactiveReason !== undefined) updateFields.inactiveReason = u.inactiveReason;
        if (u.inactiveAt !== null && u.inactiveAt !== undefined) updateFields.inactiveAt = u.inactiveAt;
        await db.update(programEnrollments)
          .set(updateFields)
          .where(eq(programEnrollments.id, u.id));
        storedEnrollments++;
      } catch (err: any) {
        console.error(`[TC Sync] Error updating enrollment ${u.id}:`, err.message);
      }
    }
  }

  let orgSummary = "";
  byOrg.forEach((programs, orgId) => {
    let total = 0;
    programs.forEach((stats) => { total += stats.activePatientIds.size; });
    if (total > 0) orgSummary += `org${orgId}:${total} `;
  });

  console.log(`[TC Sync] Enrollment summary: ${enrollments.length} total, ${storedEnrollments} stored, ${unmatchedPatients} unmatched, ${skippedNoRef} skipped (no ref), ${enrollmentBatch.length} batched`);
  updateProgress("Enrollments", 38, `Processed ${enrollments.length} enrollments, ${storedEnrollments} stored (${orgSummary.trim()})`);
  return { totalEnrollments: enrollments.length, byOrg, byOrgDept };
}

async function resolveOverlapWithCarePlans(enrollmentData: EnrollmentData): Promise<void> {
  const CONFLICTING_PROGRAMS = ["CCM", "PCM", "CCCM", "APCM"];

  let totalOverlap = 0;
  const overlapByOrg = new Map<number, string[]>();

  const orgEntries = Array.from(enrollmentData.byOrg.entries());
  for (const [orgId, programs] of orgEntries) {
    const programSets = new Map<string, Set<string>>();
    for (const prog of CONFLICTING_PROGRAMS) {
      const stats = programs.get(prog);
      if (stats && stats.activePatientIds.size > 0) {
        programSets.set(prog, stats.activePatientIds);
      }
    }

    if (programSets.size < 2) continue;

    const overlapPatients = new Set<string>();
    const allPatientSets = Array.from(programSets.values());
    for (let i = 0; i < allPatientSets.length; i++) {
      for (let j = i + 1; j < allPatientSets.length; j++) {
        const setI = Array.from(allPatientSets[i]);
        for (const pid of setI) {
          if (allPatientSets[j].has(pid)) {
            overlapPatients.add(pid);
          }
        }
      }
    }

    if (overlapPatients.size === 0) continue;

    totalOverlap += overlapPatients.size;
    overlapByOrg.set(orgId, Array.from(overlapPatients));
  }

  if (totalOverlap === 0) {
    updateProgress("CarePlans", 50, "No dual-enrolled patients found, skipping CarePlan resolution");
    await storeCarePlansForDbPatients();
    return;
  }

  updateProgress("CarePlans", 42, `Found ${totalOverlap} dual-enrolled patients across ${overlapByOrg.size} orgs. Fetching CarePlans...`);

  let resolved = 0;
  let totalProcessed = 0;

  const overlapEntries = Array.from(overlapByOrg.entries());
  for (const [orgId, patientIds] of overlapEntries) {
    const programs = enrollmentData.byOrg.get(orgId)!;

    const carePlans = await fetchCarePlansForPatientsBatch(patientIds, (completed, total) => {
      const pct = 42 + Math.round(((totalProcessed + completed) / totalOverlap) * 10);
      updateProgress("CarePlans", Math.min(pct, 52), `Fetching CarePlans: ${totalProcessed + completed}/${totalOverlap}...`);
    });

    const carePlanEntries = Array.from(carePlans.entries());
    for (const [patientId, activeCarePlans] of carePlanEntries) {
      const enrolledIn: string[] = [];
      for (const prog of CONFLICTING_PROGRAMS) {
        if (programs.get(prog)?.activePatientIds.has(patientId)) {
          enrolledIn.push(prog);
        }
      }

      if (enrolledIn.length < 2) continue;

      const carePlanPrograms = new Set(activeCarePlans);

      const PROGRAM_PRIORITY = ["PCM", "APCM", "CCCM", "CCM"];
      let primaryProgram: string | null = null;
      for (const prog of PROGRAM_PRIORITY) {
        if (enrolledIn.includes(prog) && carePlanPrograms.has(prog)) {
          primaryProgram = prog;
          break;
        }
      }
      if (!primaryProgram) {
        for (const prog of PROGRAM_PRIORITY) {
          if (enrolledIn.includes(prog)) {
            primaryProgram = prog;
            break;
          }
        }
      }
      if (!primaryProgram) {
        primaryProgram = enrolledIn[0];
      }

      for (const prog of enrolledIn) {
        if (prog !== primaryProgram) {
          const stats = programs.get(prog)!;
          if (stats.activePatientIds.has(patientId)) {
            stats.activePatientIds.delete(patientId);
            stats.active--;
            stats.inactive++;
            resolved++;

            const orgDepts = enrollmentData.byOrgDept.get(orgId);
            if (orgDepts) {
              for (const [, deptPrograms] of Array.from(orgDepts.entries())) {
                const deptStats = deptPrograms.get(prog);
                if (deptStats?.activePatientIds.has(patientId)) {
                  deptStats.activePatientIds.delete(patientId);
                  deptStats.active--;
                  deptStats.inactive++;
                }
              }
            }
          }
        }
      }
    }

    totalProcessed += patientIds.length;
  }

  const postSummary: string[] = [];
  const postOrgEntries = Array.from(enrollmentData.byOrg.entries());
  for (const [orgId, programs] of postOrgEntries) {
    for (const prog of CONFLICTING_PROGRAMS) {
      const stats = programs.get(prog);
      if (stats && stats.activePatientIds.size > 0) {
        postSummary.push(`org${orgId} ${prog}:${stats.activePatientIds.size}`);
      }
    }
  }

  updateProgress("CarePlans", 53, `Resolved ${resolved} dual-enrollments. Post-dedup: ${postSummary.join(", ")}`);

  await storeCarePlansForDbPatients();
}

async function storeCarePlansForDbPatients(): Promise<void> {
  const allEnrollments = await db.select().from(programEnrollments);
  if (allEnrollments.length === 0) return;

  const existingCarePlans = await db.select({ patientId: carePlans.patientId, enrollmentId: carePlans.enrollmentId }).from(carePlans);
  const existingCpSet = new Set(existingCarePlans.map(cp => `${cp.patientId}:${cp.enrollmentId}`));

  const carePlanBatch: Array<{ patientId: number; enrollmentId: number; title: string; status: string }> = [];
  for (const e of allEnrollments) {
    const key = `${e.patientId}:${e.id}`;
    if (existingCpSet.has(key)) continue;
    carePlanBatch.push({
      patientId: e.patientId,
      enrollmentId: e.id,
      title: `${e.programType} Care Plan`,
      status: e.status === "enrolled" ? "active" : "inactive",
    });
  }

  let stored = 0;
  if (carePlanBatch.length > 0) {
    const BATCH_SIZE = 200;
    for (let i = 0; i < carePlanBatch.length; i += BATCH_SIZE) {
      const batch = carePlanBatch.slice(i, i + BATCH_SIZE);
      try {
        await db.insert(carePlans).values(batch);
        stored += batch.length;
      } catch (err: any) {
        for (const cp of batch) {
          try {
            await db.insert(carePlans).values(cp);
            stored++;
          } catch (innerErr: any) {
            console.error(`[TC Sync] Error storing care plan:`, innerErr.message);
          }
        }
      }
    }
  }

  console.log(`[TC Sync] Care plans: ${carePlanBatch.length} new, ${stored} stored`);
  updateProgress("CarePlans", 55, `Stored ${stored} care plan records`);
}

async function syncConditionsAndCarePlanDetails(): Promise<void> {
  const tcToDb = await buildTcToDbPatientMap();
  if (tcToDb.size === 0) {
    console.log(`[TC Sync] No TC patients mapped in DB, skipping care plan details sync`);
    return;
  }

  updateProgress("CarePlanDetails", 56, "Fetching conditions and care plan details from ThoroughCare...");

  let allConditions: Awaited<ReturnType<typeof fetchAllConditions>> = [];
  let allGoals: Awaited<ReturnType<typeof fetchAllGoals>> = [];
  let allCarePlanDetails: Awaited<ReturnType<typeof fetchFullCarePlans>> = [];

  const fetchErrors: string[] = [];

  try {
    allConditions = await fetchAllConditions((page, total) => {
      updateProgress("CarePlanDetails", 56, `Fetching conditions page ${page}/${total || "?"}...`);
    });
  } catch (err: any) {
    fetchErrors.push(`Conditions: ${err.message}`);
    console.error(`[TC Sync] Error fetching conditions: ${err.message}`);
  }

  try {
    allGoals = await fetchAllGoals((page, total) => {
      updateProgress("CarePlanDetails", 56, `Fetching goals page ${page}/${total || "?"}...`);
    });
  } catch (err: any) {
    fetchErrors.push(`Goals: ${err.message}`);
    console.error(`[TC Sync] Error fetching goals: ${err.message}`);
  }

  try {
    allCarePlanDetails = await fetchFullCarePlans((page, total) => {
      updateProgress("CarePlanDetails", 57, `Fetching care plan details page ${page}/${total || "?"}...`);
    });
  } catch (err: any) {
    fetchErrors.push(`CarePlanDetails: ${err.message}`);
    console.error(`[TC Sync] Error fetching care plan details: ${err.message}`);
  }

  if (fetchErrors.length > 0) {
    console.warn(`[TC Sync] ${fetchErrors.length} fetch error(s) during care plan details sync (continuing with available data): ${fetchErrors.join("; ")}`);
  }

  console.log(`[TC Sync] Fetched: ${allConditions.length} conditions, ${allGoals.length} goals, ${allCarePlanDetails.length} care plan details (from ${tcToDb.size} mapped patients)`);

  let storedConditions = 0;
  let skippedCondNoPatient = 0;
  let skippedCondDup = 0;

  if (allConditions.length > 0) {
    const existingConditions = await db.select({
      patientId: patientConditions.patientId,
      description: patientConditions.description,
    }).from(patientConditions);
    const existingCondSet = new Set(existingConditions.map(c => `${c.patientId}:${decryptField(c.description)}`));

    const condBatch: Array<{ patientId: number; icdCode: string; description: string; status: string; onsetDate?: string | null; isCurrent?: number; isPatientReported?: number; isAssessment?: number }> = [];
    for (const cond of allConditions) {
      const dbPatient = tcToDb.get(cond.tcPatientId);
      if (!dbPatient) { skippedCondNoPatient++; continue; }
      const key = `${dbPatient.dbId}:${cond.description}`;
      if (existingCondSet.has(key)) { skippedCondDup++; continue; }
      existingCondSet.add(key);
      condBatch.push({
        patientId: dbPatient.dbId,
        icdCode: cond.icdCode || "unknown",
        description: encryptField(cond.description),
        status: cond.status,
        onsetDate: cond.onsetDate || null,
        isCurrent: cond.isCurrent ? 1 : 0,
        isPatientReported: cond.isPatientReported ? 1 : 0,
        isAssessment: cond.isAssessment ? 1 : 0,
      });
    }

    const BATCH_SIZE = 200;
    for (let i = 0; i < condBatch.length; i += BATCH_SIZE) {
      const batch = condBatch.slice(i, i + BATCH_SIZE);
      try {
        await db.insert(patientConditions).values(batch);
        storedConditions += batch.length;
      } catch (err: any) {
        console.warn(`[TC Sync] Batch insert failed for ${batch.length} conditions, falling back to individual inserts: ${err.message}`);
        for (const c of batch) {
          try {
            await db.insert(patientConditions).values(c);
            storedConditions++;
          } catch (innerErr: any) {
            console.warn(`[TC Sync] Skipped condition for patient ${c.patientId}: ${innerErr.message}`);
          }
        }
      }
    }
    console.log(`[TC Sync] Conditions: ${allConditions.length} fetched, ${storedConditions} stored, ${skippedCondNoPatient} skipped (no patient match), ${skippedCondDup} skipped (duplicates)`);
  }

  const allDbCarePlans = await db.select({
    id: carePlans.id,
    patientId: carePlans.patientId,
    enrollmentId: carePlans.enrollmentId,
  }).from(carePlans);

  const allDbEnrollments = await db.select({
    id: programEnrollments.id,
    patientId: programEnrollments.patientId,
    programType: programEnrollments.programType,
  }).from(programEnrollments);
  const enrollmentLookup = new Map<string, number>();
  for (const e of allDbEnrollments) {
    enrollmentLookup.set(`${e.patientId}:${e.programType}`, e.id);
  }

  const carePlanLookup = new Map<string, number>();
  for (const cp of allDbCarePlans) {
    carePlanLookup.set(`${cp.patientId}:${cp.enrollmentId}`, cp.id);
  }

  const existingItems = await db.select({
    carePlanId: carePlanItems.carePlanId,
    itemType: carePlanItems.itemType,
    description: carePlanItems.description,
  }).from(carePlanItems);
  const existingItemSet = new Set(existingItems.map(i => `${i.carePlanId}:${i.itemType}:${i.description}`));

  let storedItems = 0;
  let skippedItemNoPatient = 0;
  let skippedItemNoEnrollment = 0;
  let skippedItemNoCarePlan = 0;
  let skippedItemNoProgramCode = 0;
  let skippedItemDup = 0;
  const itemBatch: Array<{ carePlanId: number; itemType: string; description: string; status: string; targetDate?: string | null; notes?: string | null; conditionName?: string | null }> = [];

  const bulkGoalConditionMap = new Map<string, string>();
  for (const goal of allGoals) {
    const condName = goal.conditionName || goal.category;
    if (condName) {
      bulkGoalConditionMap.set(`${goal.tcPatientId}:${goal.description}`, condName);
    }
  }

  const unmatchedPrograms = new Map<string, number>();

  for (const cpDetail of allCarePlanDetails) {
    const dbPatient = tcToDb.get(cpDetail.tcPatientId);
    if (!dbPatient) { skippedItemNoPatient++; continue; }
    if (!cpDetail.programCode) { skippedItemNoProgramCode++; continue; }

    const enrollmentId = enrollmentLookup.get(`${dbPatient.dbId}:${cpDetail.programCode}`);
    if (!enrollmentId) {
      skippedItemNoEnrollment++;
      const progKey = cpDetail.programCode;
      unmatchedPrograms.set(progKey, (unmatchedPrograms.get(progKey) || 0) + 1);
      continue;
    }

    const carePlanId = carePlanLookup.get(`${dbPatient.dbId}:${enrollmentId}`);
    if (!carePlanId) { skippedItemNoCarePlan++; continue; }

    for (const goal of cpDetail.goals) {
      const key = `${carePlanId}:goal:${goal.description}`;
      if (existingItemSet.has(key)) { skippedItemDup++; continue; }
      existingItemSet.add(key);
      const conditionName = bulkGoalConditionMap.get(`${cpDetail.tcPatientId}:${goal.description}`) || (cpDetail.conditions.length === 1 ? cpDetail.conditions[0].description : null);
      itemBatch.push({
        carePlanId,
        itemType: "goal",
        description: goal.description,
        status: goal.status === "achieved" ? "completed" : "active",
        conditionName,
      });
    }

    for (const act of cpDetail.activities) {
      const itemType = act.type === "barrier" ? "barrier" : "intervention";
      const key = `${carePlanId}:${itemType}:${act.description}`;
      if (existingItemSet.has(key)) { skippedItemDup++; continue; }
      existingItemSet.add(key);
      itemBatch.push({
        carePlanId,
        itemType,
        description: act.description,
        status: act.status === "completed" || act.status === "resolved" ? "completed" : "active",
      });
    }
  }

  const patientCarePlanMap = new Map<number, number[]>();
  for (const cp of allDbCarePlans) {
    const list = patientCarePlanMap.get(cp.patientId) || [];
    list.push(cp.id);
    patientCarePlanMap.set(cp.patientId, list);
  }

  let skippedGoalNoPatient = 0;
  let skippedGoalNoCarePlan = 0;
  let skippedGoalDup = 0;
  let storedGoalsFromEndpoint = 0;

  for (const goal of allGoals) {
    const dbPatient = tcToDb.get(goal.tcPatientId);
    if (!dbPatient) { skippedGoalNoPatient++; continue; }

    const cpIds = patientCarePlanMap.get(dbPatient.dbId);
    if (!cpIds || cpIds.length === 0) { skippedGoalNoCarePlan++; continue; }

    let placed = false;
    for (const cpId of cpIds) {
      const key = `${cpId}:goal:${goal.description}`;
      if (existingItemSet.has(key)) { skippedGoalDup++; placed = true; break; }
      existingItemSet.add(key);
      itemBatch.push({
        carePlanId: cpId,
        itemType: "goal",
        description: goal.description,
        status: goal.status === "achieved" || goal.status === "completed" ? "completed" : "active",
        targetDate: goal.targetDate || null,
        conditionName: goal.conditionName || goal.category || null,
      });
      storedGoalsFromEndpoint++;
      placed = true;
      break;
    }
    if (!placed) { skippedGoalNoCarePlan++; }
  }

  if (itemBatch.length > 0) {
    const BATCH_SIZE = 200;
    for (let i = 0; i < itemBatch.length; i += BATCH_SIZE) {
      const batch = itemBatch.slice(i, i + BATCH_SIZE);
      try {
        await db.insert(carePlanItems).values(batch);
        storedItems += batch.length;
      } catch (err: any) {
        console.warn(`[TC Sync] Batch insert failed for ${batch.length} care plan items, falling back to individual inserts: ${err.message}`);
        for (const item of batch) {
          try {
            await db.insert(carePlanItems).values(item);
            storedItems++;
          } catch (innerErr: any) {
            console.warn(`[TC Sync] Skipped care plan item (cp=${item.carePlanId}, type=${item.itemType}): ${innerErr.message}`);
          }
        }
      }
    }
  }

  if (unmatchedPrograms.size > 0) {
    const unmatchedSummary = Array.from(unmatchedPrograms.entries()).map(([prog, count]) => `${prog}:${count}`).join(", ");
    console.warn(`[TC Sync] Care plan details skipped by program (no enrollment match): ${unmatchedSummary}`);
  }

  console.log(`[TC Sync] Care plan items from CarePlan endpoint: ${allCarePlanDetails.length} care plans processed, skipped: ${skippedItemNoPatient} (no patient), ${skippedItemNoProgramCode} (no program code), ${skippedItemNoEnrollment} (no enrollment), ${skippedItemNoCarePlan} (no care plan), ${skippedItemDup} (duplicates)`);
  console.log(`[TC Sync] Goals from Goal endpoint: ${allGoals.length} goals processed, ${storedGoalsFromEndpoint} placed, skipped: ${skippedGoalNoPatient} (no patient), ${skippedGoalNoCarePlan} (no care plan), ${skippedGoalDup} (duplicates)`);
  console.log(`[TC Sync] Totals: ${storedConditions} conditions + ${storedItems} care plan items stored`);
  updateProgress("CarePlanDetails", 58, `Stored ${storedConditions} conditions, ${storedItems} care plan items (${fetchErrors.length} fetch errors)`);
}

export interface PatientSyncResult {
  patientId: number;
  tcPatientId: string;
  enrollments: { synced: number; total: number };
  conditions: { synced: number; total: number };
  carePlanItems: { synced: number; total: number };
  goals: { synced: number; total: number };
  carePlans: { synced: number; total: number };
  medications: { synced: number; total: number };
  allergies: { synced: number; total: number };
  procedures: { synced: number; total: number };
  encounters: { synced: number; total: number };
  vitals: { synced: number; total: number };
  timeLogs: { synced: number; total: number };
  insurance: { synced: number; total: number };
  demographics: { updated: boolean };
  careTeams: { synced: number; total: number };
  appointments: { synced: number; total: number };
  clinicalImpressions: { synced: number; total: number };
  documents: { synced: number; total: number };
  flags: { synced: number; total: number };
  riskAssessments: { synced: number; total: number };
  tcClaims: { synced: number; total: number };
  immunizations: { synced: number; total: number };
  labResults: { synced: number; total: number };
  screenings: { synced: number; total: number };
  rawData: {
    tcEnrollments: any[];
    tcConditions: any[];
    tcCarePlans: any[];
    tcGoals: any[];
    tcMedications: any[];
    tcAllergies: any[];
    tcProcedures: any[];
    tcEncounters: any[];
    tcObservations: any[];
  };
  errors: string[];
}

export async function syncSinglePatient(dbPatientId: number): Promise<PatientSyncResult> {
  const [patient] = await db.select({
    id: patients.id,
    thoroughcareId: patients.thoroughcareId,
    practiceId: patients.practiceId,
  }).from(patients).where(eq(patients.id, dbPatientId));

  if (!patient || !patient.thoroughcareId) {
    throw new Error(`Patient ${dbPatientId} not found or has no ThoroughCare ID`);
  }

  const tcId = patient.thoroughcareId;
  const result: PatientSyncResult = {
    patientId: dbPatientId,
    tcPatientId: tcId,
    enrollments: { synced: 0, total: 0 },
    conditions: { synced: 0, total: 0 },
    carePlanItems: { synced: 0, total: 0 },
    goals: { synced: 0, total: 0 },
    carePlans: { synced: 0, total: 0 },
    medications: { synced: 0, total: 0 },
    allergies: { synced: 0, total: 0 },
    procedures: { synced: 0, total: 0 },
    encounters: { synced: 0, total: 0 },
    vitals: { synced: 0, total: 0 },
    timeLogs: { synced: 0, total: 0 },
    insurance: { synced: 0, total: 0 },
    demographics: { updated: false },
    careTeams: { synced: 0, total: 0 },
    appointments: { synced: 0, total: 0 },
    clinicalImpressions: { synced: 0, total: 0 },
    documents: { synced: 0, total: 0 },
    flags: { synced: 0, total: 0 },
    riskAssessments: { synced: 0, total: 0 },
    tcClaims: { synced: 0, total: 0 },
    immunizations: { synced: 0, total: 0 },
    labResults: { synced: 0, total: 0 },
    screenings: { synced: 0, total: 0 },
    rawData: { tcEnrollments: [], tcConditions: [], tcCarePlans: [], tcGoals: [], tcMedications: [], tcAllergies: [], tcProcedures: [], tcEncounters: [], tcObservations: [] },
    errors: [],
  };

  console.log(`[TC Patient Sync] Starting sync for patient ${dbPatientId} (TC ID: ${tcId})`);

  const safeFetch = <T>(name: string, fn: () => Promise<T>, fallback: T): Promise<T> =>
    fn().catch(err => { console.error(`[TC API] Error fetching ${name} for patient ${tcId}: ${err.message}`); result.errors.push(`${name}: ${err.message}`); return fallback; });

  const [tcEnrollments, tcConditions, tcCarePlans] = await Promise.all([
    safeFetch("enrollments", () => fetchEnrollmentsForPatient(tcId), []),
    safeFetch("conditions", () => fetchConditionsForPatient(tcId), []),
    safeFetch("care plans", () => fetchCarePlanDetailsForPatient(tcId), []),
  ]);

  const [tcGoals, tcMedications, tcAllergies] = await Promise.all([
    safeFetch("goals", () => fetchGoalsForPatient(tcId), []),
    safeFetch("medications", () => fetchMedicationsForPatient(tcId), []),
    safeFetch("allergies", () => fetchAllergiesForPatient(tcId), []),
  ]);

  const [tcProcedures, tcEncounters, tcObservations] = await Promise.all([
    safeFetch("procedures", () => fetchProceduresForPatient(tcId), []),
    safeFetch("encounters", () => fetchEncountersForPatient(tcId), []),
    safeFetch("observations", () => fetchObservationsForPatient(tcId), []),
  ]);

  const [tcTasks, tcCoverage, tcDemographics] = await Promise.all([
    safeFetch("tasks", () => fetchTasksForPatient(tcId), []),
    safeFetch("coverage", () => fetchCoverageForPatient(tcId), []),
    safeFetch("demographics", () => fetchPatientDemographics(tcId), null),
  ]);

  const [tcCareTeamData, tcAppointmentData, tcClinicalImpressionData] = await Promise.all([
    safeFetch("care teams", () => fetchCareTeamsForPatient(tcId), []),
    safeFetch("appointments", () => fetchAppointmentsForPatient(tcId), []),
    safeFetch("clinical impressions", () => fetchClinicalImpressionsForPatient(tcId), []),
  ]);

  const [tcDocumentData, tcRiskData, tcClaimData] = await Promise.all([
    safeFetch("documents", () => fetchDocumentReferencesForPatient(tcId), []),
    safeFetch("risk assessments", () => fetchRiskAssessmentsForPatient(tcId), []),
    safeFetch("claims", () => fetchClaimsForPatient(tcId), []),
  ]);

  const [tcImmunizations, tcLabResults, tcScreenings] = await Promise.all([
    safeFetch("immunizations", () => fetchImmunizationsForPatient(tcId), []),
    safeFetch("lab results", () => fetchDiagnosticReportsForPatient(tcId), []),
    safeFetch("screenings", () => fetchScreeningsForPatient(tcId), []),
  ]);

  result.immunizations.total = tcImmunizations.length;
  result.labResults.total = tcLabResults.length;
  result.screenings.total = tcScreenings.length;

  result.rawData = { tcEnrollments, tcConditions, tcCarePlans: tcCarePlans as any, tcGoals, tcMedications, tcAllergies, tcProcedures, tcEncounters, tcObservations };
  result.enrollments.total = tcEnrollments.length;
  result.conditions.total = tcConditions.length;
  result.goals.total = tcGoals.length;
  result.medications.total = tcMedications.length;
  result.allergies.total = tcAllergies.length;
  result.procedures.total = tcProcedures.length;
  result.encounters.total = tcEncounters.length;
  result.vitals.total = tcObservations.length;
  result.carePlanItems.total = tcCarePlans.reduce((sum, cp) => sum + cp.goals.length + cp.activities.length, 0);

  console.log(`[TC Patient Sync] Fetched: ${tcEnrollments.length} enrollments, ${tcConditions.length} conditions, ${tcCarePlans.length} care plans (with ${result.carePlanItems.total} items), ${tcGoals.length} goals, ${tcMedications.length} medications, ${tcAllergies.length} allergies, ${tcProcedures.length} procedures, ${tcEncounters.length} encounters, ${tcObservations.length} observations`);

  if (tcCarePlans.length === 0) {
    console.warn(`[TC Patient Sync] Zero care plans returned from TC for patient ${tcId} - TC may use different query param`);
  }
  if (tcGoals.length === 0) {
    console.warn(`[TC Patient Sync] Zero goals returned from TC for patient ${tcId}`);
  }
  for (const cp of tcCarePlans) {
    console.log(`[TC Patient Sync] CarePlan: program=${cp.programCode || "NONE"}, goals=${cp.goals.length}, activities=${cp.activities.length}, conditions=${cp.conditions.length}`);
  }

  const existingEnrollments = await db.select({
    id: programEnrollments.id,
    programType: programEnrollments.programType,
    status: programEnrollments.status,
  }).from(programEnrollments).where(eq(programEnrollments.patientId, dbPatientId));
  const existingEnrollmentSet = new Map<string, { id: number; status: string }>();
  for (const e of existingEnrollments) {
    existingEnrollmentSet.set(e.programType, { id: e.id, status: e.status || "" });
  }

  // Mirror the bulk sync: if TC marks this patient as INACTIVE at the patient level
  // (via a flag extension on the Patient resource), force all enrollments to inactive
  // even if their individual status still reads "enrolled" in TC.
  const patientLevelFlags: string[] = ((tcDemographics as any)?.flags || []).map((f: string) => f.toUpperCase());
  const isPatientInactive = patientLevelFlags.includes("INACTIVE");
  if (isPatientInactive) {
    console.log(`[TC Patient Sync] Patient ${tcId} has INACTIVE flag — forcing all enrollments to inactive`);
  }

  for (const enrollment of tcEnrollments) {
    const enrolledDate = enrollment.periodStart ? new Date(enrollment.periodStart) : new Date();
    const tcStatus = enrollment.status || "";
    const isActive = tcStatus === "enrolled" && !isPatientInactive;
    const mappedStatus = isActive ? "enrolled" : "inactive";
    const rawTcStatus = enrollment.rawTcStatus || tcStatus;
    const inactiveReason = isActive ? null : (isPatientInactive ? "INACTIVE" : rawTcStatus);
    const inactiveAt = !isActive && enrollment.periodEnd ? new Date(enrollment.periodEnd) : null;
    const existing = existingEnrollmentSet.get(enrollment.programCode);

    if (existing) {
      try {
        const wasEnrolled = existing.status === "enrolled";
        const nowInactive = mappedStatus === "inactive";
        const resolvedInactiveAt = inactiveAt ?? (wasEnrolled && nowInactive ? new Date() : null);
        const updateFields: Record<string, any> = {
          status: mappedStatus,
          enrolledAt: enrolledDate,
          updatedAt: new Date(),
          inactiveReason,
        };
        if (resolvedInactiveAt) updateFields.inactiveAt = resolvedInactiveAt;
        await db.update(programEnrollments)
          .set(updateFields)
          .where(eq(programEnrollments.id, existing.id));
        result.enrollments.synced++;
      } catch (err: any) {
        result.errors.push(`Update enrollment ${enrollment.programCode}: ${err.message}`);
      }
    } else {
      try {
        const [newEnrollment] = await db.insert(programEnrollments).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          programType: enrollment.programCode,
          status: mappedStatus,
          enrolledAt: enrolledDate,
          inactiveReason,
          inactiveAt,
        }).returning();
        existingEnrollmentSet.set(enrollment.programCode, { id: newEnrollment.id, status: mappedStatus });
        result.enrollments.synced++;
      } catch (err: any) {
        result.errors.push(`Insert enrollment ${enrollment.programCode}: ${err.message}`);
      }
    }
  }

  const enrollmentIds = await db.select({
    id: programEnrollments.id,
    programType: programEnrollments.programType,
    status: programEnrollments.status,
  }).from(programEnrollments).where(eq(programEnrollments.patientId, dbPatientId));
  const enrollmentByProgram = new Map<string, number>();
  for (const e of enrollmentIds) {
    enrollmentByProgram.set(e.programType, e.id);
  }

  const hasActiveEnrollment = enrollmentIds.some(e => e.status === "enrolled");
  const [currentPatient] = await db.select({ status: patients.status }).from(patients).where(eq(patients.id, dbPatientId));
  if (currentPatient && currentPatient.status !== "unenrolled") {
    const newStatus = hasActiveEnrollment ? "active" : "eligible";
    if (currentPatient.status !== newStatus) {
      await db.update(patients).set({ status: newStatus, updatedAt: new Date() }).where(eq(patients.id, dbPatientId));
      console.log(`[TC Patient Sync] Updated patient ${dbPatientId} status: ${currentPatient.status} -> ${newStatus}`);
    }
  }

  const existingCps = await db.select({
    id: carePlans.id,
    enrollmentId: carePlans.enrollmentId,
  }).from(carePlans).where(eq(carePlans.patientId, dbPatientId));
  const cpByEnrollment = new Map<number, number>();
  for (const cp of existingCps) {
    cpByEnrollment.set(cp.enrollmentId, cp.id);
  }

  for (const [programType, enrollmentId] of enrollmentByProgram.entries()) {
    if (cpByEnrollment.has(enrollmentId)) continue;
    try {
      const enrollmentRecord = enrollmentIds.find(e => e.id === enrollmentId);
      const [newCp] = await db.insert(carePlans).values({
        patientId: dbPatientId,
        enrollmentId,
        title: `${programType} Care Plan`,
        status: "active",
      }).returning();
      cpByEnrollment.set(enrollmentId, newCp.id);
      result.carePlans.synced++;
    } catch (err: any) {
      result.errors.push(`Insert care plan for ${programType}: ${err.message}`);
    }
  }
  result.carePlans.total = enrollmentByProgram.size;

  const existingCondSet = new Set<string>();
  const existingConds = await db.select({
    description: patientConditions.description,
  }).from(patientConditions).where(eq(patientConditions.patientId, dbPatientId));
  for (const c of existingConds) {
    existingCondSet.add(decryptField(c.description));
  }

  for (const cond of tcConditions) {
    if (existingCondSet.has(cond.description)) continue;
    try {
      await db.insert(patientConditions).values({
        patientId: dbPatientId,
        icdCode: cond.icdCode || "unknown",
        description: encryptField(cond.description),
        status: cond.status,
        onsetDate: cond.onsetDate || null,
        isCurrent: cond.isCurrent ? 1 : 0,
        isPatientReported: cond.isPatientReported ? 1 : 0,
        isAssessment: cond.isAssessment ? 1 : 0,
      });
      existingCondSet.add(cond.description);
      result.conditions.synced++;
    } catch (err: any) {
      result.errors.push(`Insert condition "${cond.description}": ${err.message}`);
    }
  }

  const existingItemSet = new Set<string>();
  const allCpIds = Array.from(cpByEnrollment.values());
  if (allCpIds.length > 0) {
    const existingItems = await db.select({
      carePlanId: carePlanItems.carePlanId,
      itemType: carePlanItems.itemType,
      description: carePlanItems.description,
    }).from(carePlanItems).where(sql`${carePlanItems.carePlanId} IN (${sql.join(allCpIds.map(id => sql`${id}`), sql`, `)})`);
    for (const item of existingItems) {
      existingItemSet.add(`${item.carePlanId}:${item.itemType}:${item.description}`);
    }
  }

  const goalConditionMap = new Map<string, string>();
  for (const goal of tcGoals) {
    if (goal.conditionName) {
      goalConditionMap.set(goal.description, goal.conditionName);
    } else if (goal.category) {
      goalConditionMap.set(goal.description, goal.category);
    }
  }

  for (const cpDetail of tcCarePlans) {
    const programCode = cpDetail.programCode;
    let carePlanId: number | undefined;

    if (programCode) {
      const enrollmentId = enrollmentByProgram.get(programCode);
      if (enrollmentId) {
        carePlanId = cpByEnrollment.get(enrollmentId);
      }
    }

    if (!carePlanId && allCpIds.length > 0) {
      carePlanId = allCpIds[0];
      if (programCode) {
        console.log(`[TC Patient Sync] Falling back to first care plan for program ${programCode} (no enrollment match)`);
      }
    }

    if (!carePlanId) {
      result.errors.push(`No care plan available for TC CarePlan (program: ${programCode || "unknown"})`);
      continue;
    }

    for (const goal of cpDetail.goals) {
      const key = `${carePlanId}:goal:${goal.description}`;
      if (existingItemSet.has(key)) continue;
      const conditionName = goalConditionMap.get(goal.description) || (cpDetail.conditions.length === 1 ? cpDetail.conditions[0].description : null);
      try {
        await db.insert(carePlanItems).values({
          carePlanId,
          itemType: "goal",
          description: goal.description,
          status: goal.status === "achieved" ? "completed" : "active",
          conditionName,
        });
        existingItemSet.add(key);
        result.carePlanItems.synced++;
      } catch (err: any) {
        result.errors.push(`Insert goal "${goal.description}": ${err.message}`);
      }
    }

    for (const act of cpDetail.activities) {
      const itemType = act.type === "barrier" ? "barrier" : "intervention";
      const key = `${carePlanId}:${itemType}:${act.description}`;
      if (existingItemSet.has(key)) continue;
      try {
        await db.insert(carePlanItems).values({
          carePlanId,
          itemType,
          description: act.description,
          status: act.status === "completed" || act.status === "resolved" ? "completed" : "active",
        });
        existingItemSet.add(key);
        result.carePlanItems.synced++;
      } catch (err: any) {
        result.errors.push(`Insert ${itemType} "${act.description}": ${err.message}`);
      }
    }

    for (const cond of cpDetail.conditions) {
      if (existingCondSet.has(cond.description)) continue;
      try {
        await db.insert(patientConditions).values({
          patientId: dbPatientId,
          icdCode: cond.code || "unknown",
          description: encryptField(cond.description),
          status: "active",
        });
        existingCondSet.add(cond.description);
        result.conditions.synced++;
      } catch (err: any) {
        result.errors.push(`Insert condition from care plan "${cond.description}": ${err.message}`);
      }
    }
  }

  for (const goal of tcGoals) {
    let placed = false;
    for (const cpId of allCpIds) {
      const key = `${cpId}:goal:${goal.description}`;
      if (existingItemSet.has(key)) { placed = true; break; }
      try {
        await db.insert(carePlanItems).values({
          carePlanId: cpId,
          itemType: "goal",
          description: goal.description,
          status: goal.status === "achieved" || goal.status === "completed" ? "completed" : "active",
          targetDate: goal.targetDate || null,
          conditionName: goal.conditionName || goal.category || null,
        });
        existingItemSet.add(key);
        result.goals.synced++;
        placed = true;
        break;
      } catch (err: any) {
        result.errors.push(`Insert goal from Goal endpoint "${goal.description}": ${err.message}`);
      }
    }
  }

  // Sync medications (insert new + update existing with route/source/reasonTaken)
  const existingMedSet = new Set<string>();
  const existingMedsData = await db.select({
    id: patientMedications.id,
    name: patientMedications.name,
    route: patientMedications.route,
    source: patientMedications.source,
    reasonTaken: patientMedications.reasonTaken,
  }).from(patientMedications).where(eq(patientMedications.patientId, dbPatientId));
  const existingMedMap = new Map<string, { id: number; route: string | null; source: string | null; reasonTaken: string | null }>();
  for (const m of existingMedsData) {
    const decryptedName = decryptField(m.name);
    existingMedSet.add(decryptedName.toLowerCase());
    existingMedMap.set(decryptedName.toLowerCase(), { id: m.id, route: m.route, source: m.source, reasonTaken: m.reasonTaken });
  }

  for (const med of tcMedications) {
    const key = med.name.toLowerCase();
    const existing = existingMedMap.get(key);
    if (existing) {
      if ((!existing.route && med.route) || (!existing.source && med.source) || (!existing.reasonTaken && med.reasonTaken)) {
        try {
          await db.update(patientMedications)
            .set({
              route: med.route || existing.route,
              source: med.source || existing.source,
              reasonTaken: med.reasonTaken || existing.reasonTaken,
              dosage: med.dosage ? encryptField(med.dosage) : undefined,
              frequency: med.frequency ? encryptField(med.frequency) : undefined,
              prescribedBy: med.prescribedBy || undefined,
            })
            .where(eq(patientMedications.id, existing.id));
          result.medications.synced++;
        } catch (err: any) {
          result.errors.push(`Update medication "${med.name}": ${err.message}`);
        }
      }
      continue;
    }
    try {
      await db.insert(patientMedications).values({
        patientId: dbPatientId,
        name: encryptField(med.name),
        dosage: med.dosage ? encryptField(med.dosage) : null,
        frequency: med.frequency ? encryptField(med.frequency) : null,
        prescribedBy: med.prescribedBy || null,
        startDate: med.startDate || null,
        route: med.route || null,
        source: med.source || null,
        reasonTaken: med.reasonTaken || null,
        status: med.status === "stopped" || med.status === "cancelled" ? "inactive" : "active",
      });
      existingMedSet.add(key);
      result.medications.synced++;
    } catch (err: any) {
      result.errors.push(`Insert medication "${med.name}": ${err.message}`);
    }
  }

  // Sync allergies
  const existingAllergySet = new Set<string>();
  const existingAllergies = await db.select({
    allergen: patientAllergies.allergen,
  }).from(patientAllergies).where(eq(patientAllergies.patientId, dbPatientId));
  for (const a of existingAllergies) {
    existingAllergySet.add(decryptField(a.allergen).toLowerCase());
  }

  for (const allergy of tcAllergies) {
    if (existingAllergySet.has(allergy.allergen.toLowerCase())) continue;
    try {
      await db.insert(patientAllergies).values({
        patientId: dbPatientId,
        allergen: encryptField(allergy.allergen),
        reaction: allergy.reaction ? encryptField(allergy.reaction) : null,
        severity: allergy.severity || "moderate",
        status: allergy.status === "inactive" || allergy.status === "resolved" ? "inactive" : "active",
      });
      existingAllergySet.add(allergy.allergen.toLowerCase());
      result.allergies.synced++;
    } catch (err: any) {
      result.errors.push(`Insert allergy "${allergy.allergen}": ${err.message}`);
    }
  }

  // Update care plan titles and status from TC data
  for (const cpDetail of tcCarePlans) {
    const programCode = cpDetail.programCode;
    if (!programCode) continue;
    const enrollmentId = enrollmentByProgram.get(programCode);
    if (!enrollmentId) continue;
    const cpId = cpByEnrollment.get(enrollmentId);
    if (!cpId) continue;
    try {
      await db.update(carePlans)
        .set({
          title: cpDetail.title || `${programCode} Care Plan`,
          status: cpDetail.status === "completed" || cpDetail.status === "revoked" ? "completed" : "active",
          updatedAt: new Date(),
        })
        .where(eq(carePlans.id, cpId));
    } catch (err: any) {
      result.errors.push(`Update care plan title for ${programCode}: ${err.message}`);
    }
  }

  // Sync care plan notes from TC CarePlan API
  try {
    await db.delete(tcCarePlanNotes).where(eq(tcCarePlanNotes.patientId, dbPatientId));
    let notesStored = 0;
    for (const cpDetail of tcCarePlans) {
      const programCode = cpDetail.programCode;
      const enrollmentId = enrollmentByProgram.get(programCode);
      const cpId = enrollmentId ? cpByEnrollment.get(enrollmentId) : undefined;
      for (const note of cpDetail.notes || []) {
        if (!note.text) continue;
        try {
          await db.insert(tcCarePlanNotes).values({
            patientId: dbPatientId,
            practiceId: patient.practiceId,
            tcNoteId: note.noteId || null,
            carePlanId: cpId || null,
            program: programCode || null,
            authorRef: note.authorRef || null,
            authorName: null,
            noteDate: note.noteDate || null,
            noteText: note.text,
          });
          notesStored++;
        } catch (noteErr: any) {
          result.errors.push(`Insert care plan note: ${noteErr.message}`);
        }
      }
    }
    console.log(`[TC Patient Sync] Synced ${notesStored} care plan notes`);
  } catch (err: any) {
    result.errors.push(`Care plan notes sync: ${err.message}`);
  }

  // Sync immunizations
  const existingImmunSet = new Set<string>();
  const existingImmuns = await db.select({ name: patientImmunizations.name }).from(patientImmunizations).where(eq(patientImmunizations.patientId, dbPatientId));
  for (const im of existingImmuns) existingImmunSet.add(im.name.toLowerCase());
  for (const imm of tcImmunizations) {
    if (existingImmunSet.has(imm.name.toLowerCase())) continue;
    try {
      await db.insert(patientImmunizations).values({
        patientId: dbPatientId,
        name: imm.name,
        date: imm.date || null,
        status: imm.status || "completed",
        site: imm.site || null,
        route: imm.route || null,
        doseQuantity: imm.doseQuantity || null,
        performer: imm.performer || null,
        lotNumber: imm.lotNumber || null,
        expirationDate: imm.expirationDate || null,
        source: imm.source || null,
      });
      existingImmunSet.add(imm.name.toLowerCase());
      result.immunizations.synced++;
    } catch (err: any) {
      result.errors.push(`Insert immunization "${imm.name}": ${err.message}`);
    }
  }

  // Sync lab results (diagnostic reports)
  const existingLabSet = new Set<string>();
  const existingLabs = await db.select({ name: patientLabResults.name, date: patientLabResults.date }).from(patientLabResults).where(eq(patientLabResults.patientId, dbPatientId));
  for (const l of existingLabs) existingLabSet.add(`${l.name.toLowerCase()}|${l.date || ""}`);
  for (const lab of tcLabResults) {
    const labKey = `${lab.name.toLowerCase()}|${lab.date || ""}`;
    if (existingLabSet.has(labKey)) continue;
    try {
      await db.insert(patientLabResults).values({
        patientId: dbPatientId,
        name: lab.name,
        status: lab.status || "final",
        date: lab.date || null,
        category: lab.category || null,
        conclusion: lab.conclusion || null,
        performer: lab.performer || null,
        code: lab.code || null,
      });
      existingLabSet.add(labKey);
      result.labResults.synced++;
    } catch (err: any) {
      result.errors.push(`Insert lab result "${lab.name}": ${err.message}`);
    }
  }

  // Sync screenings (questionnaire responses)
  const existingScreenSet = new Set<string>();
  const existingScreens = await db.select({ name: patientScreenings.name, date: patientScreenings.date }).from(patientScreenings).where(eq(patientScreenings.patientId, dbPatientId));
  for (const s of existingScreens) existingScreenSet.add(`${s.name.toLowerCase()}|${s.date || ""}`);
  for (const scr of tcScreenings) {
    const scrKey = `${scr.name.toLowerCase()}|${scr.date || ""}`;
    if (existingScreenSet.has(scrKey)) continue;
    try {
      await db.insert(patientScreenings).values({
        patientId: dbPatientId,
        name: scr.name,
        status: scr.status || "completed",
        date: scr.date || null,
        score: scr.score || null,
        interpretation: scr.interpretation || null,
        performer: scr.performer || null,
      });
      existingScreenSet.add(scrKey);
      result.screenings.synced++;
    } catch (err: any) {
      result.errors.push(`Insert screening "${scr.name}": ${err.message}`);
    }
  }

  // Sync procedures (surgical history)
  const existingProcSet = new Set<string>();
  const existingProcs = await db.select({
    description: patientProcedures.description,
  }).from(patientProcedures).where(eq(patientProcedures.patientId, dbPatientId));
  for (const p of existingProcs) {
    existingProcSet.add(decryptField(p.description).toLowerCase());
  }

  for (const proc of tcProcedures) {
    if (existingProcSet.has(proc.description.toLowerCase())) continue;
    try {
      await db.insert(patientProcedures).values({
        patientId: dbPatientId,
        description: encryptField(proc.description),
        procedureCode: proc.code || null,
        codeSystem: proc.codeSystem || null,
        status: proc.status,
        performedDate: proc.performedDate || null,
        performer: proc.performer ? encryptField(proc.performer) : null,
        category: proc.category || null,
      });
      existingProcSet.add(proc.description.toLowerCase());
      result.procedures.synced++;
    } catch (err: any) {
      result.errors.push(`Insert procedure "${proc.description}": ${err.message}`);
    }
  }

  // Sync encounters
  const existingEncSet = new Set<string>();
  const existingEncs = await db.select({
    encounterType: patientEncounters.encounterType,
    startDate: patientEncounters.startDate,
  }).from(patientEncounters).where(eq(patientEncounters.patientId, dbPatientId));
  for (const e of existingEncs) {
    existingEncSet.add(`${e.encounterType}:${e.startDate || ""}`);
  }

  for (const enc of tcEncounters) {
    const key = `${enc.encounterType}:${enc.startDate || ""}`;
    if (existingEncSet.has(key)) continue;
    try {
      await db.insert(patientEncounters).values({
        patientId: dbPatientId,
        encounterType: enc.encounterType,
        status: enc.status,
        description: enc.description ? encryptField(enc.description) : null,
        startDate: enc.startDate || null,
        endDate: enc.endDate || null,
        provider: enc.provider ? encryptField(enc.provider) : null,
        location: enc.location ? encryptField(enc.location) : null,
        reasonCode: enc.reasonCode || null,
        reasonDisplay: enc.reasonDisplay ? encryptField(enc.reasonDisplay) : null,
      });
      existingEncSet.add(key);
      result.encounters.synced++;
    } catch (err: any) {
      result.errors.push(`Insert encounter "${enc.encounterType}": ${err.message}`);
    }
  }

  // Sync observations as vitals (delete TC-sourced vitals and re-insert with corrected mappings)
  if (tcObservations.length > 0) {
    await db.delete(patientVitals).where(
      and(eq(patientVitals.patientId, dbPatientId), eq(patientVitals.source, "thoroughcare"))
    );

    // Merge separate BP systolic/diastolic readings that share the same timestamp
    const bpByTime: Record<string, { systolic?: string; diastolic?: string; date?: string; category?: string }> = {};
    const mergedObs: Array<{ type: string; value: string; unit?: string; date?: string; category?: string }> = [];
    for (const obs of tcObservations) {
      if (obs.type === "Blood Pressure") {
        const timeKey = obs.date || "unknown";
        if (!bpByTime[timeKey]) bpByTime[timeKey] = { date: obs.date, category: obs.category };
        const numVal = parseFloat(obs.value);
        if (!isNaN(numVal)) {
          const existing = bpByTime[timeKey];
          if (!existing.systolic) {
            existing.systolic = obs.value;
          } else if (!existing.diastolic) {
            // If the new value is larger, it's systolic; swap if needed
            if (numVal > parseFloat(existing.systolic)) {
              existing.diastolic = existing.systolic;
              existing.systolic = obs.value;
            } else {
              existing.diastolic = obs.value;
            }
          }
        }
      } else {
        mergedObs.push(obs);
      }
    }
    for (const [, bp] of Object.entries(bpByTime)) {
      if (bp.systolic && bp.diastolic) {
        mergedObs.push({ type: "Blood Pressure", value: `${bp.systolic} / ${bp.diastolic}`, unit: "mmHg", date: bp.date, category: bp.category });
      } else if (bp.systolic) {
        mergedObs.push({ type: "Blood Pressure", value: bp.systolic, unit: "mmHg", date: bp.date, category: bp.category });
      }
    }

    for (const obs of mergedObs) {
      const recordedAt = obs.date ? new Date(obs.date) : new Date();
      try {
        await db.insert(patientVitals).values({
          patientId: dbPatientId,
          vitalType: obs.type,
          value: encryptField(obs.value),
          unit: obs.unit || null,
          recordedAt,
          source: "thoroughcare",
          notes: obs.category || null,
        });
        result.vitals.synced++;
      } catch (err: any) {
        result.errors.push(`Insert vital "${obs.type}": ${err.message}`);
      }
    }
  }

  // Sync time logs from TC Tasks — current month ONLY.
  // SAFETY: TC's /v1/Task API does NOT reliably filter by patient across pages. The fetched
  // tasks have already been pre-filtered by patient reference in fetchTasksForPatient, but
  // we re-filter here as an additional guard. We also cap at 300 tasks: a legitimate patient
  // will never have >300 care-manager time entries in a single fetch (first 500 from TC).
  // If we get an unreasonably large set it means TC returned system-wide data — skip to
  // protect the database.
  const patientRef = `Patient/${tcId}`;
  const guardedTasks = tcTasks.filter((task: any) =>
    task.for?.reference === patientRef || task.subject?.reference === patientRef
  );
  const now = new Date();
  const currentMonth = MONTHS[now.getMonth()];
  const currentYear = now.getFullYear();

  if (guardedTasks.length > 300) {
    console.warn(`[TC Patient Sync] SAFETY GUARD: Patient ${tcId} returned ${guardedTasks.length} tasks (even after patient filter) — skipping time log sync to prevent data corruption.`);
    result.errors.push(`time logs: safety guard triggered (${guardedTasks.length} tasks, expected <300)`);
  } else {
    result.timeLogs.total = guardedTasks.length;
    if (guardedTasks.length > 0) {
      const practMap = await getPractitionerMap();
      const roleOverrides = await db.select().from(staffRoleOverrides);
      const roleOverrideMap = new Map<string, string>();
      for (const o of roleOverrides) {
        roleOverrideMap.set(o.staffTcId, o.overrideRole);
      }

      // Only delete current-month records — historical data is managed by the nightly/historical sync.
      await db.delete(tcStaffTimeLogs).where(
        and(
          eq(tcStaffTimeLogs.patientTcId, tcId),
          eq(tcStaffTimeLogs.month, currentMonth),
          eq(tcStaffTimeLogs.year, currentYear)
        )
      );

      const logBatch: any[] = [];
      for (const task of guardedTasks) {
        let programCode = task.code?.coding?.[0]?.code;
        const taskDescription = task.description || "";
        const categoryDisplay = task.code?.coding?.[0]?.display || "";
        if (!programCode) continue;
        programCode = programCode.toUpperCase();

        let minutes = 0;
        const secondsMatch = taskDescription.match(/(\d+)\s*seconds/);
        if (secondsMatch) {
          minutes = Math.round(parseInt(secondsMatch[1]) / 60);
        } else if (task.executionPeriod?.start && task.executionPeriod?.end) {
          const start = new Date(task.executionPeriod.start).getTime();
          const end = new Date(task.executionPeriod.end).getTime();
          minutes = Math.round((end - start) / 60000);
        }
        if (minutes <= 0) continue;

        let staffTcId: string | null = null;
        let staffName: string | null = null;
        let staffRole: string | null = null;
        const performedBy = task.performer?.find((p: any) => p.function?.coding?.[0]?.code === "performed-by");
        const loggedByPerf = task.performer?.find((p: any) => p.function?.coding?.[0]?.code === "logged-by");
        const performerRef = performedBy?.actor?.reference || task.performer?.[0]?.actor?.reference || "";
        if (performerRef) {
          staffTcId = performerRef.replace("Practitioner/", "").replace("PractitionerRole/", "") || null;
          if (staffTcId) {
            const practInfo = practMap.get(staffTcId);
            if (practInfo) {
              staffName = practInfo.name;
              staffRole = roleOverrideMap.get(staffTcId) || practInfo.role;
            }
          }
        }

        let loggedByName: string | null = null;
        const loggedByRef = loggedByPerf?.actor?.reference || "";
        if (loggedByRef) {
          const loggedByTcId = loggedByRef.replace("Practitioner/", "").replace("PractitionerRole/", "");
          if (loggedByTcId) {
            const practInfo = practMap.get(loggedByTcId);
            if (practInfo) loggedByName = practInfo.name;
          }
        }

        const logDate = task.executionPeriod?.start ? new Date(task.executionPeriod.start).toISOString().split("T")[0] : new Date().toISOString().split("T")[0];
        const logDateObj = new Date(logDate);
        const month = MONTHS[logDateObj.getMonth()];
        const year = logDateObj.getFullYear();
        const taskId = String(task.id || `${tcId}-${programCode}-${logDate}-${staffTcId || "unknown"}-${minutes}`);

        logBatch.push({
          tcTaskId: taskId,
          practiceId: patient.practiceId,
          department: null,
          patientTcId: tcId,
          programType: programCode,
          description: categoryDisplay || null,
          staffTcId,
          staffName,
          staffRole,
          loggedByName: loggedByName || staffName,
          minutes,
          logDate,
          month,
          year,
        });
      }

      if (logBatch.length > 0) {
        try {
          for (let i = 0; i < logBatch.length; i += 500) {
            await db.insert(tcStaffTimeLogs)
              .values(logBatch.slice(i, i + 500))
              .onConflictDoNothing();
          }
          result.timeLogs.synced = logBatch.length;
        } catch (err: any) {
          result.errors.push(`Insert time logs: ${err.message}`);
        }
      }
    }
  }

  // Sync insurance/coverage
  result.insurance.total = tcCoverage.length;
  if (tcCoverage.length > 0) {
    await db.delete(patientInsurance).where(eq(patientInsurance.patientId, dbPatientId));
    for (const cov of tcCoverage) {
      try {
        await db.insert(patientInsurance).values({
          patientId: dbPatientId,
          insuranceType: cov.insuranceType,
          payerName: cov.payerName ? encryptField(cov.payerName) : null,
          memberId: cov.memberId ? encryptField(cov.memberId) : null,
          groupNumber: cov.groupNumber ? encryptField(cov.groupNumber) : null,
          planName: cov.planName || null,
          effectiveDate: cov.effectiveDate || null,
          terminationDate: cov.terminationDate || null,
          status: cov.status,
        });
        result.insurance.synced++;
      } catch (err: any) {
        result.errors.push(`Insert insurance "${cov.payerName}": ${err.message}`);
      }
    }
  }

  // Update patient demographics
  if (tcDemographics) {
    try {
      const updates: Record<string, any> = {};
      if (tcDemographics.firstName?.trim()) updates.firstName = encryptField(tcDemographics.firstName.trim());
      if (tcDemographics.lastName?.trim()) updates.lastName = encryptField(tcDemographics.lastName.trim());
      if (tcDemographics.middleName?.trim()) updates.middleName = encryptField(tcDemographics.middleName.trim());
      if (tcDemographics.dateOfBirth?.trim()) updates.dateOfBirth = encryptField(tcDemographics.dateOfBirth.trim());
      if (tcDemographics.gender?.trim()) updates.gender = tcDemographics.gender.trim();
      if (tcDemographics.phone?.trim()) updates.phone = encryptField(tcDemographics.phone.trim());
      if (tcDemographics.email?.trim()) updates.email = encryptField(tcDemographics.email.trim());
      if (tcDemographics.address?.trim()) updates.address = encryptField(tcDemographics.address.trim());
      if (tcDemographics.city?.trim()) updates.city = tcDemographics.city.trim();
      if (tcDemographics.state?.trim()) updates.state = tcDemographics.state.trim();
      if (tcDemographics.zipCode?.trim()) updates.zipCode = tcDemographics.zipCode.trim();
      if (tcDemographics.careManagerName?.trim()) updates.careManagerName = tcDemographics.careManagerName.trim();
      if (tcDemographics.primaryProviderName?.trim()) updates.primaryProviderName = tcDemographics.primaryProviderName.trim();
      if (tcDemographics.department?.trim()) updates.location = tcDemographics.department.trim();
      if (tcDemographics.riskLevel?.trim()) updates.riskLevel = tcDemographics.riskLevel.trim();
      if (tcDemographics.ehrId?.trim()) updates.mrn = tcDemographics.ehrId.trim();
      if (Object.keys(updates).length > 0) {
        updates.updatedAt = new Date();
        updates.ehrSource = "thoroughcare";
        await db.update(patients).set(updates).where(eq(patients.id, dbPatientId));
        result.demographics.updated = true;
      }
    } catch (err: any) {
      result.errors.push(`Update demographics: ${err.message}`);
    }
  }

  // Sync Care Teams
  if (tcCareTeamData.length > 0) {
    result.careTeams.total = tcCareTeamData.length;
    try {
      await db.delete(tcCareTeams).where(eq(tcCareTeams.patientId, dbPatientId));
      for (const ct of tcCareTeamData) {
        await db.insert(tcCareTeams).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          tcCareTeamId: ct.id,
          teamName: ct.name,
          category: ct.category,
          participants: JSON.stringify(ct.participants),
          lastUpdated: ct.lastUpdated,
        });
        result.careTeams.synced++;
      }
      const primaryTeam = tcCareTeamData.find((t: any) => t.category === "primary") || tcCareTeamData[0];
      if (primaryTeam) {
        const careManagerP = primaryTeam.participants?.find((p: any) => p.role === "care_manager");
        const physicianP = primaryTeam.participants?.find((p: any) => p.role === "physician");
        const headerUpdates: Record<string, any> = {};
        if (careManagerP?.name && careManagerP.name !== "Unknown") headerUpdates.careManagerName = careManagerP.name;
        if (physicianP?.name && physicianP.name !== "Unknown") headerUpdates.primaryProviderName = physicianP.name;
        if (Object.keys(headerUpdates).length > 0) {
          headerUpdates.updatedAt = new Date();
          await db.update(patients).set(headerUpdates).where(eq(patients.id, dbPatientId));
        }
      }
    } catch (err: any) {
      result.errors.push(`CareTeams: ${err.message}`);
    }
  }

  // Sync Appointments
  if (tcAppointmentData.length > 0) {
    result.appointments.total = tcAppointmentData.length;
    try {
      await db.delete(tcAppointments).where(eq(tcAppointments.patientId, dbPatientId));
      for (const apt of tcAppointmentData) {
        await db.insert(tcAppointments).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          tcAppointmentId: apt.id,
          status: apt.status,
          serviceType: apt.serviceType,
          startDate: apt.startDate,
          description: apt.description,
          comment: apt.comment,
          participantName: apt.participantName,
          participantRole: apt.participantRole,
          lastUpdated: apt.lastUpdated,
        });
        result.appointments.synced++;
      }
    } catch (err: any) {
      result.errors.push(`Appointments: ${err.message}`);
    }
  }

  // Sync Clinical Impressions
  if (tcClinicalImpressionData.length > 0) {
    result.clinicalImpressions.total = tcClinicalImpressionData.length;
    try {
      await db.delete(tcClinicalImpressions).where(eq(tcClinicalImpressions.patientId, dbPatientId));
      for (const ci of tcClinicalImpressionData) {
        await db.insert(tcClinicalImpressions).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          tcImpressionId: ci.id,
          status: ci.status,
          description: ci.description,
          date: ci.date,
          practitionerRef: ci.practitionerRef,
          program: ci.program,
          problemRef: ci.problemRef,
          notes: ci.notes,
          lastUpdated: ci.lastUpdated,
        });
        result.clinicalImpressions.synced++;
      }
    } catch (err: any) {
      result.errors.push(`ClinicalImpressions: ${err.message}`);
    }
  }

  // Sync Document References
  if (tcDocumentData.length > 0) {
    result.documents.total = tcDocumentData.length;
    try {
      await db.delete(tcDocumentReferences).where(eq(tcDocumentReferences.patientId, dbPatientId));
      for (const doc of tcDocumentData) {
        await db.insert(tcDocumentReferences).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          tcDocumentId: doc.id,
          documentType: doc.documentType,
          status: doc.status,
          description: doc.description,
          date: doc.date,
          authorRef: doc.authorRef,
          contentUrl: doc.contentUrl,
          lastUpdated: doc.lastUpdated,
        });
        result.documents.synced++;
      }
    } catch (err: any) {
      result.errors.push(`Documents: ${err.message}`);
    }
  }

  // Sync Flags - use patient extension flags from demographics (not /v1/Flag which returns org-level definitions)
  const demographicsRetrieved = tcDemographics !== null && tcDemographics !== undefined;
  const patientFlags: string[] = demographicsRetrieved ? ((tcDemographics as any)?.flags || []) : [];
  if (patientFlags.length > 0) {
    result.flags.total = patientFlags.length;
    try {
      await db.delete(tcPatientFlags).where(eq(tcPatientFlags.patientId, dbPatientId));
      await db.delete(patientFlagAssignments).where(and(eq(patientFlagAssignments.patientId, dbPatientId), eq(patientFlagAssignments.source, "tc")));
      for (const flagName of patientFlags) {
        if (!flagName || typeof flagName !== "string") continue;
        await db.insert(tcPatientFlags).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          tcFlagId: flagName,
          code: flagName,
          status: "active",
          lastUpdated: new Date().toISOString(),
        });
        const existingDefs = await db.select().from(patientFlagDefinitions).where(eq(patientFlagDefinitions.name, flagName));
        let flagDefId: number;
        if (existingDefs.length > 0) {
          flagDefId = existingDefs[0].id;
        } else {
          const tcColors = ["blue", "green", "orange", "purple", "teal", "pink", "red", "indigo", "yellow", "gray"];
          const colorIndex = Math.abs(flagName.split("").reduce((a: number, c: string) => a + c.charCodeAt(0), 0)) % tcColors.length;
          const [newDef] = await db.insert(patientFlagDefinitions).values({
            name: flagName,
            color: tcColors[colorIndex],
            isGlobal: true,
          }).returning();
          flagDefId = newDef.id;
        }
        const existingAssignment = await db.select().from(patientFlagAssignments)
          .where(and(eq(patientFlagAssignments.patientId, dbPatientId), eq(patientFlagAssignments.flagDefinitionId, flagDefId)));
        if (existingAssignment.length === 0) {
          await db.insert(patientFlagAssignments).values({
            patientId: dbPatientId,
            flagDefinitionId: flagDefId,
            source: "tc",
            tcFlagId: flagName,
          });
        }
        result.flags.synced++;
      }
    } catch (err: any) {
      result.errors.push(`Flags: ${err.message}`);
    }
  } else if (demographicsRetrieved) {
    await db.delete(tcPatientFlags).where(eq(tcPatientFlags.patientId, dbPatientId));
    await db.delete(patientFlagAssignments).where(and(eq(patientFlagAssignments.patientId, dbPatientId), eq(patientFlagAssignments.source, "tc")));
  }

  // Sync Risk Assessments
  if (tcRiskData.length > 0) {
    result.riskAssessments.total = tcRiskData.length;
    try {
      await db.delete(tcRiskAssessments).where(eq(tcRiskAssessments.patientId, dbPatientId));
      for (const risk of tcRiskData) {
        await db.insert(tcRiskAssessments).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          tcRiskId: risk.id,
          status: risk.status,
          date: risk.date,
          reason: risk.reason,
          basisValue: risk.basisValue,
          severityCode: risk.severityCode,
          lastUpdated: risk.lastUpdated,
        });
        result.riskAssessments.synced++;
      }
    } catch (err: any) {
      result.errors.push(`RiskAssessments: ${err.message}`);
    }
  }

  // Sync TC Claims
  if (tcClaimData.length > 0) {
    result.tcClaims.total = tcClaimData.length;
    try {
      const practMap = await getPractitionerMap();
      await db.delete(tcClaims).where(eq(tcClaims.patientId, dbPatientId));
      for (const claim of tcClaimData) {
        const providerId = claim.providerRef?.replace("Practitioner/", "") || "";
        const providerInfo = practMap.get(providerId);
        const providerName = providerInfo ? `${providerInfo.name.split(" ").slice(-1)[0]}, ${providerInfo.name.split(" ").slice(0, -1).join(" ")}` : null;

        const careTeamId = claim.careTeamRef?.replace("CareTeam/", "") || "";
        const careTeamInfo = practMap.get(careTeamId);
        const careManagerName = careTeamInfo ? `${careTeamInfo.name.split(" ").slice(-1)[0]}, ${careTeamInfo.name.split(" ").slice(0, -1).join(" ")}` : null;

        await db.insert(tcClaims).values({
          patientId: dbPatientId,
          practiceId: patient.practiceId,
          tcClaimId: claim.id,
          status: claim.status,
          createdDate: claim.createdDate,
          billablePeriodStart: claim.billablePeriodStart,
          billablePeriodEnd: claim.billablePeriodEnd,
          providerRef: claim.providerRef,
          providerName,
          careManagerRef: claim.careTeamRef,
          careManagerName,
          diagnoses: claim.diagnoses,
          procedures: claim.procedures,
          submittedInfo: claim.submittedInfo,
          lastUpdated: claim.lastUpdated,
        });
        result.tcClaims.synced++;
      }
    } catch (err: any) {
      result.errors.push(`Claims: ${err.message}`);
    }
  }

  console.log(`[TC Patient Sync] Complete for patient ${dbPatientId}: ${result.enrollments.synced}/${result.enrollments.total} enrollments, ${result.conditions.synced}/${result.conditions.total} conditions, ${result.carePlanItems.synced} care plan items, ${result.goals.synced}/${result.goals.total} goals, ${result.medications.synced}/${result.medications.total} medications, ${result.allergies.synced}/${result.allergies.total} allergies, ${result.procedures.synced}/${result.procedures.total} procedures, ${result.encounters.synced}/${result.encounters.total} encounters, ${result.vitals.synced}/${result.vitals.total} vitals, ${result.timeLogs.synced}/${result.timeLogs.total} time logs, ${result.insurance.synced}/${result.insurance.total} insurance, ${result.careTeams.synced} care teams, ${result.appointments.synced} appointments, ${result.clinicalImpressions.synced} impressions, ${result.documents.synced} documents, ${result.flags.synced} flags, ${result.riskAssessments.synced} risks, ${result.tcClaims.synced} claims, demographics=${result.demographics.updated}, ${result.errors.length} errors`);
  return result;
}

interface TimeData {
  totalLogs: number;
  patientMinutes: Map<string, Map<string, number>>;
}

let practitionerCache: Map<string, { name: string; role: string }> | null = null;

async function getPractitionerMap(): Promise<Map<string, { name: string; role: string }>> {
  if (practitionerCache) return practitionerCache;

  updateProgress("Practitioners", 50, "Fetching practitioner directory...");
  const practitioners = await fetchPractitioners();
  const map = new Map<string, { name: string; role: string }>();

  for (const p of practitioners) {
    const id = String(p.id);
    const name = p.name?.text || `${p.name?.given?.[0] || ""} ${p.name?.family || ""}`.trim() || "Unknown";

    const roleExt = p.extension?.find((e: any) =>
      e.url === "http://hl7.org/fhir/StructureDefinition/Coding" &&
      e.value?.system?.includes("user_roles")
    );
    const roleCode = roleExt?.value?.code || "";

    const roleMap: Record<string, string> = {
      care_manager: "Care Manager",
      practice_admin: "Practice Admin",
      customer_admin: "Admin",
      nurse: "Nurse",
      provider: "Provider",
      developer: "Developer",
      basic_reporting: "Reporting",
      inactive: "Inactive",
      enrollment_specialist: "Enrollment Specialist",
    };
    const role = roleMap[roleCode] || roleCode || "Staff";

    map.set(id, { name, role });
  }

  practitionerCache = map;
  console.log(`[TC Sync] Built practitioner lookup with ${map.size} entries`);
  return map;
}

export function clearPractitionerCache() {
  practitionerCache = null;
}

async function syncTimeLogs(month: string, year: number, patientData?: PatientData): Promise<TimeData> {
  const monthIdx = MONTHS.indexOf(month);
  const startDate = new Date(year, monthIdx, 1);
  const endDate = new Date(year, monthIdx + 1, 1);
  const startStr = startDate.toISOString().split("T")[0];
  const endStr = endDate.toISOString().split("T")[0];

  const practMap = await getPractitionerMap();

  let tasks: any[];
  try {
    tasks = await fetchTasksForPeriod(startStr, endStr, (page, total) => {
      const pct = Math.min(55 + Math.round((page / total) * 20), 75);
      updateProgress("Time Logs", pct, `Fetching time logs page ${page}/${total}...`);
    });
  } catch (error) {
    console.error("[TC Sync] Error fetching tasks:", error);
    tasks = [];
  }

  const patientMinutes = new Map<string, Map<string, number>>();

  const allPractices = await db.select().from(practices);
  const tcIdToDbId = new Map<number, number>();
  for (const p of allPractices) {
    if (p.thoroughcareId && !p.tcDepartment) {
      tcIdToDbId.set(p.thoroughcareId, p.id);
    }
  }

  await db.delete(tcStaffTimeLogs)
    .where(and(eq(tcStaffTimeLogs.month, month), eq(tcStaffTimeLogs.year, year)));

  const roleOverrides = await db.select().from(staffRoleOverrides);
  const roleOverrideMap = new Map<string, string>();
  for (const o of roleOverrides) {
    roleOverrideMap.set(o.staffTcId, o.overrideRole);
  }

  const staffLogBatch: any[] = [];

  for (const task of tasks) {
    const patientRef = task.for?.reference;
    let programCode = task.code?.coding?.[0]?.code;
    const taskDescription = task.description || "";
    const categoryDisplay = task.code?.coding?.[0]?.display || "";

    if (!patientRef || !programCode) continue;

    programCode = programCode.toUpperCase();
    const patientId = patientRef.replace("Patient/", "");
    const secondsMatch = taskDescription.match(/(\d+)\s*seconds/);
    let minutes = 0;

    if (secondsMatch) {
      minutes = Math.round(parseInt(secondsMatch[1]) / 60);
    } else if (task.executionPeriod?.start && task.executionPeriod?.end) {
      const start = new Date(task.executionPeriod.start).getTime();
      const end = new Date(task.executionPeriod.end).getTime();
      minutes = Math.round((end - start) / 60000);
    }

    if (!patientMinutes.has(patientId)) {
      patientMinutes.set(patientId, new Map());
    }
    const programMins = patientMinutes.get(patientId)!;
    programMins.set(programCode, (programMins.get(programCode) || 0) + minutes);

    let staffTcId: string | null = null;
    let staffName: string | null = null;
    let staffRole: string | null = null;

    const performedBy = task.performer?.find((p: any) =>
      p.function?.coding?.[0]?.code === "performed-by"
    );
    const loggedBy = task.performer?.find((p: any) =>
      p.function?.coding?.[0]?.code === "logged-by"
    );
    const performerRef = performedBy?.actor?.reference || task.performer?.[0]?.actor?.reference || "";
    if (performerRef) {
      staffTcId = performerRef.replace("Practitioner/", "").replace("PractitionerRole/", "") || null;
      if (staffTcId) {
        const practInfo = practMap.get(staffTcId);
        if (practInfo) {
          staffName = practInfo.name;
          staffRole = roleOverrideMap.get(staffTcId) || practInfo.role;
        }
      }
    }

    let loggedByName: string | null = null;
    const loggedByRef = loggedBy?.actor?.reference || "";
    if (loggedByRef) {
      const loggedByTcId = loggedByRef.replace("Practitioner/", "").replace("PractitionerRole/", "");
      if (loggedByTcId) {
        const practInfo = practMap.get(loggedByTcId);
        if (practInfo) loggedByName = practInfo.name;
      }
    }

    let dbPracticeId: number | null = null;
    let department: string | null = null;
    if (patientData) {
      const tcOrgId = patientData.orgMap.get(patientId);
      if (tcOrgId !== undefined) {
        if (tcOrgId === LYNK_TC_ORG_ID) {
          if (patientData.prnPatients.has(patientId)) {
            dbPracticeId = tcIdToDbId.get(tcOrgId) || null;
            department = null;
          } else {
            const patientDept = patientData.deptMap.get(patientId);
            if (patientDept) {
              const deptPracticeId = patientData.lynkDeptToDbId.get(patientDept);
              if (deptPracticeId) {
                dbPracticeId = deptPracticeId;
                department = null;
              } else {
                dbPracticeId = tcIdToDbId.get(tcOrgId) || null;
                department = patientDept;
              }
            } else {
              dbPracticeId = tcIdToDbId.get(tcOrgId) || null;
            }
          }
        } else {
          dbPracticeId = tcIdToDbId.get(tcOrgId) || null;
          department = patientData.deptMap.get(patientId) || null;
        }
      }
    }

    const logDate = task.executionPeriod?.start
      ? new Date(task.executionPeriod.start).toISOString().split("T")[0]
      : startStr;

    const taskId = String(task.id || `${patientId}-${programCode}-${logDate}-${staffTcId || "unknown"}-${minutes}`);

    staffLogBatch.push({
      tcTaskId: taskId,
      practiceId: dbPracticeId,
      department,
      patientTcId: patientId,
      programType: programCode,
      description: categoryDisplay || null,
      staffTcId,
      staffName,
      staffRole,
      loggedByName: loggedByName || staffName,
      minutes,
      logDate,
      month,
      year,
    });

    if (staffLogBatch.length >= 500) {
      await db.insert(tcStaffTimeLogs).values(staffLogBatch);
      staffLogBatch.length = 0;
    }
  }

  if (staffLogBatch.length > 0) {
    await db.insert(tcStaffTimeLogs).values(staffLogBatch);
  }

  updateProgress("Time Logs", 75, `Processed ${tasks.length} time logs for ${patientMinutes.size} patients`);
  return { totalLogs: tasks.length, patientMinutes };
}

function buildSnapshotForProgram(
  programType: string,
  enrollment: ProgramStats,
  timeData: TimeData,
): Record<string, any> {
  const patientsEnrolled = enrollment.activePatientIds.size;
  const inactive = enrollment.inactive;

  const patientMinutesList: number[] = [];
  let patientsWithTime = 0;

  const activeIds = Array.from(enrollment.activePatientIds);
  for (const patientId of activeIds) {
    const patientPrograms = timeData.patientMinutes.get(patientId);
    if (patientPrograms) {
      const programMinutes = patientPrograms.get(programType);
      if (programMinutes !== undefined) {
        patientMinutesList.push(programMinutes);
        patientsWithTime++;
      } else if ((programType === "PCM" || programType === "CCCM" || programType === "APCM") && patientPrograms.has("CCM")) {
        patientMinutesList.push(patientPrograms.get("CCM")!);
        patientsWithTime++;
      }
    }
  }

  const timeBuckets = categorizeMinutes(programType, patientMinutesList);
  timeBuckets.mins0 = Math.max(0, patientsEnrolled - patientsWithTime);

  return {
    programType,
    patientsEnrolled,
    notEnrolled: 0,
    inactive,
    source: "thoroughcare",
    syncedAt: new Date(),
    ...timeBuckets,
  };
}

async function buildSnapshots(
  enrollmentData: EnrollmentData,
  timeData: TimeData,
  month: string,
  year: number,
  patientData?: PatientData
) {
  const allPractices = await db.select().from(practices);
  const tcIdToDbId = new Map<number, number>();
  for (const p of allPractices) {
    if (p.thoroughcareId && !p.tcDepartment) {
      tcIdToDbId.set(p.thoroughcareId, p.id);
    }
  }

  const lynkDeptToDbId = patientData?.lynkDeptToDbId || new Map<string, number>();

  await db.delete(programSnapshots)
    .where(and(eq(programSnapshots.month, month), eq(programSnapshots.year, year)));

  const orgEntries = Array.from(enrollmentData.byOrg.entries());
  for (const [tcOrgId, programs] of orgEntries) {
    let dbPracticeId: number | undefined;

    if (tcOrgId === 0) {
      dbPracticeId = allPractices[0]?.id;
    } else {
      dbPracticeId = tcIdToDbId.get(tcOrgId);
    }

    if (!dbPracticeId) continue;

    if (tcOrgId === LYNK_TC_ORG_ID) {
      const orgDepts = enrollmentData.byOrgDept.get(tcOrgId);
      if (orgDepts) {
        for (const [deptName, deptPrograms] of Array.from(orgDepts.entries())) {
          const deptPracticeId = lynkDeptToDbId.get(deptName);

          for (const programType of ALL_PROGRAM_TYPES) {
            const enrollment = deptPrograms.get(programType);
            if (!enrollment || (enrollment.activePatientIds.size === 0 && enrollment.inactive === 0)) continue;

            const snapshotData = buildSnapshotForProgram(programType, enrollment, timeData);
            if (deptPracticeId) {
              await db.insert(programSnapshots).values({
                practiceId: deptPracticeId,
                department: null,
                month,
                year,
                ...snapshotData,
              } as any);
            } else {
              await db.insert(programSnapshots).values({
                practiceId: dbPracticeId,
                department: deptName,
                month,
                year,
                ...snapshotData,
              } as any);
            }
          }
        }
      }

      for (const programType of ALL_PROGRAM_TYPES) {
        const orgEnrollment = programs.get(programType);
        if (!orgEnrollment || (orgEnrollment.activePatientIds.size === 0 && orgEnrollment.inactive === 0)) continue;

        const snapshotData = buildSnapshotForProgram(programType, orgEnrollment, timeData);
        await db.insert(programSnapshots).values({
          practiceId: dbPracticeId,
          department: null,
          month,
          year,
          ...snapshotData,
        } as any);
      }

      continue;
    }

    for (const programType of ALL_PROGRAM_TYPES) {
      const enrollment = programs.get(programType);
      if (!enrollment || (enrollment.activePatientIds.size === 0 && enrollment.inactive === 0)) continue;

      const snapshotData = buildSnapshotForProgram(programType, enrollment, timeData);
      await db.insert(programSnapshots).values({
        practiceId: dbPracticeId,
        department: null,
        month,
        year,
        ...snapshotData,
      } as any);
    }

    const orgDepts = enrollmentData.byOrgDept.get(tcOrgId);
    if (orgDepts) {
      for (const [deptName, deptPrograms] of Array.from(orgDepts.entries())) {
        for (const programType of ALL_PROGRAM_TYPES) {
          const enrollment = deptPrograms.get(programType);
          if (!enrollment || (enrollment.activePatientIds.size === 0 && enrollment.inactive === 0)) continue;

          const snapshotData = buildSnapshotForProgram(programType, enrollment, timeData);
          await db.insert(programSnapshots).values({
            practiceId: dbPracticeId,
            department: deptName,
            month,
            year,
            ...snapshotData,
          } as any);
        }
      }
    }
  }

  updateProgress("Snapshots", 95, `Built per-practice and per-department program snapshots for ${month} ${year}`);
}

const PRN_THRESHOLD_DAYS = 90;

async function updatePatientStatusesFromEnrollments(): Promise<void> {
  const activeEnrollmentRows = await db.selectDistinct({ patientId: programEnrollments.patientId })
    .from(programEnrollments)
    .where(eq(programEnrollments.status, "enrolled"));

  const activePatientIds = new Set(activeEnrollmentRows.map(r => r.patientId));
  const BATCH_SIZE = 200;

  if (activePatientIds.size > 0) {
    const ids = Array.from(activePatientIds);
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const batch = ids.slice(i, i + BATCH_SIZE);
      await db.update(patients)
        .set({ status: "active" })
        .where(
          sql`${patients.id} IN (${sql.join(batch.map(id => sql`${id}`), sql`, `)}) AND ${patients.status} = 'eligible'`
        );
    }
  }

  const allPatientIds = await db.select({ id: patients.id })
    .from(patients)
    .where(eq(patients.status, "active"));

  const staleActiveIds = allPatientIds
    .filter(p => !activePatientIds.has(p.id))
    .map(p => p.id);

  if (staleActiveIds.length > 0) {
    for (let i = 0; i < staleActiveIds.length; i += BATCH_SIZE) {
      const batch = staleActiveIds.slice(i, i + BATCH_SIZE);
      await db.update(patients)
        .set({ status: "eligible" })
        .where(
          sql`${patients.id} IN (${sql.join(batch.map(id => sql`${id}`), sql`, `)})`
        );
    }
    console.log(`[TC Sync] Demoted ${staleActiveIds.length} patients from active to eligible (no active enrollments)`);
  }

  const eligibleCount = await db.select({ count: sql<number>`count(*)` })
    .from(patients)
    .where(eq(patients.status, "eligible"));
  const activeCount = await db.select({ count: sql<number>`count(*)` })
    .from(patients)
    .where(eq(patients.status, "active"));
  const inactiveCount = await db.select({ count: sql<number>`count(*)` })
    .from(patients)
    .where(eq(patients.status, "inactive"));

  console.log(`[TC Sync] Patient status summary: ${Number(activeCount[0]?.count || 0)} active, ${Number(eligibleCount[0]?.count || 0)} eligible, ${Number(inactiveCount[0]?.count || 0)} inactive`);
}

async function computePrnStatus(patientData: PatientData): Promise<void> {
  const { prnPatients, lynkDeptToDbId } = patientData;
  const now = new Date();

  const allPractices = await db.select().from(practices);
  const tcIdToDbId = new Map<number, number>();
  for (const p of allPractices) {
    if (p.thoroughcareId && !p.tcDepartment) {
      tcIdToDbId.set(p.thoroughcareId, p.id);
    }
  }

  const lastContactRows = await db.select({
    patientTcId: tcStaffTimeLogs.patientTcId,
    practiceId: tcStaffTimeLogs.practiceId,
    lastDate: sql<string>`max(${tcStaffTimeLogs.logDate})`,
  }).from(tcStaffTimeLogs)
    .where(sql`${tcStaffTimeLogs.patientTcId} IS NOT NULL`)
    .groupBy(tcStaffTimeLogs.patientTcId, tcStaffTimeLogs.practiceId);

  const patientLastContact = new Map<string, { lastDate: Date | null; practiceId: number }>();
  const patientAllPractices = new Map<string, Map<number, string>>();

  for (const row of lastContactRows) {
    if (!row.patientTcId) continue;
    const pid = row.patientTcId;
    const practiceId = row.practiceId || 0;

    if (!patientAllPractices.has(pid)) patientAllPractices.set(pid, new Map());
    patientAllPractices.get(pid)!.set(practiceId, row.lastDate || "");

    const existing = patientLastContact.get(pid);
    const rowDate = row.lastDate ? new Date(row.lastDate) : null;
    if (!existing || (rowDate && (!existing.lastDate || rowDate > existing.lastDate))) {
      patientLastContact.set(pid, { lastDate: rowDate, practiceId });
    }
  }

  await db.delete(prnPatientStatus);

  const prnEntries: Array<{
    patientTcId: string;
    practiceId: number;
    originalPracticeId: number | null;
    isPrn: boolean;
    prnReason: string;
    lastContactDate: Date | null;
    prnSince: Date | null;
    autoFlagged: boolean;
  }> = [];

  const prnPracticeId = allPractices.find(p => p.name === "PRN")?.id || null;

  Array.from(prnPatients).forEach(patientId => {
    const contact = patientLastContact.get(patientId);
    const practiceHistory = patientAllPractices.get(patientId);
    
    let originalPracticeId: number | null = null;
    if (practiceHistory) {
      let bestPractice = 0;
      let bestDate = "";
      practiceHistory.forEach((lastDate, pId) => {
        if (pId === prnPracticeId) return;
        if (lastDate > bestDate) {
          bestDate = lastDate;
          bestPractice = pId;
        }
      });
      if (bestPractice > 0) originalPracticeId = bestPractice;
    }

    if (!originalPracticeId) {
      const lynkParentId = tcIdToDbId.get(LYNK_TC_ORG_ID);
      originalPracticeId = lynkParentId || 1;
    }

    prnEntries.push({
      patientTcId: patientId,
      practiceId: originalPracticeId,
      originalPracticeId,
      isPrn: true,
      prnReason: "TC department: PRN (no contact 3+ months)",
      lastContactDate: contact?.lastDate || null,
      prnSince: contact?.lastDate || null,
      autoFlagged: true,
    });
  });

  patientLastContact.forEach((contact, patientId) => {
    if (prnPatients.has(patientId)) return;
    if (!contact.lastDate) return;

    const daysSince = Math.floor((now.getTime() - contact.lastDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysSince >= PRN_THRESHOLD_DAYS) {
      prnEntries.push({
        patientTcId: patientId,
        practiceId: contact.practiceId,
        originalPracticeId: contact.practiceId,
        isPrn: true,
        prnReason: `Auto-flagged: no contact for ${daysSince} days (threshold: ${PRN_THRESHOLD_DAYS})`,
        lastContactDate: contact.lastDate,
        prnSince: contact.lastDate,
        autoFlagged: true,
      });
    }
  });

  if (prnEntries.length > 0) {
    const BATCH_SIZE = 100;
    for (let i = 0; i < prnEntries.length; i += BATCH_SIZE) {
      const batch = prnEntries.slice(i, i + BATCH_SIZE);
      await db.insert(prnPatientStatus).values(batch);
    }
  }

  const tcFlagged = prnEntries.filter(e => prnPatients.has(e.patientTcId)).length;
  const autoFlagged = prnEntries.length - tcFlagged;
  console.log(`[TC Sync] PRN status: ${tcFlagged} TC-flagged, ${autoFlagged} auto-flagged (${PRN_THRESHOLD_DAYS}+ days), ${prnEntries.length} total`);
  updateProgress("PRN Status", 95, `PRN: ${tcFlagged} TC-flagged, ${autoFlagged} auto-flagged, ${prnEntries.length} total`);
}


const CPT_RATES: Record<string, number> = {
  "99490": 6200, "99439": 4700, "99491": 8300, "99487": 9300, "99489": 7500,
  "99457": 5000, "99458": 4200, "99473": 1100, "99474": 6300,
  "99453": 1900, "99454": 6400, "99091": 5600,
  "99426": 7100, "99427": 5300,
  "99484": 5100,
  "99424": 8300, "99425": 7100,
  "G0506": 7400, "G2064": 7100, "G2065": 5300,
  "99497": 8600, "99498": 7500,
  "G0438": 17200, "G0439": 11800,
  "99483": 28200,
};

function getClaimServiceMonth(claim: any): { month: string; year: number } | null {
  const dateStr = claim.billablePeriod?.start || claim.item?.[0]?.servicedDate || claim.created;
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return { month: MONTHS[d.getMonth()], year: d.getFullYear() };
}

function programFromClaimCode(code: string): string | null {
  const map: Record<string, string> = {
    "CCM": "CCM", "Chronic Care Management": "CCM",
    "PCM": "PCM", "Principal Care Management": "PCM",
    "BHI": "BHI", "Behavioral Health Integration": "BHI",
    "RPM": "RPM", "Remote Patient Monitoring": "RPM",
    "RTM": "RTM", "Remote Therapeutic Monitoring": "RTM",
    "APCM": "APCM", "Advanced Primary Care Management": "APCM",
    "CCCM": "CCCM", "Complex Chronic Care Management": "CCCM",
    "CCO": "CCO", "Chronic Care Optimization": "CCO",
    "AWV": "AWV", "Annual Wellness Visit": "AWV",
  };
  return map[code] || null;
}

async function loadCptRatesFromDb(effectiveYear?: number): Promise<Record<string, number>> {
  const { cptBillingCodes } = await import("@shared/schema");
  const conditions = [eq(cptBillingCodes.isActive, 1)];
  if (effectiveYear) {
    conditions.push(eq(cptBillingCodes.effectiveYear, effectiveYear));
  }
  const codes = await db.select().from(cptBillingCodes).where(and(...conditions));
  const rates: Record<string, number> = {};
  for (const c of codes) {
    rates[c.code] = c.rateCents;
  }
  if (Object.keys(rates).length === 0) {
    console.log(`[Revenue] No billing codes in DB for year ${effectiveYear || 'any'}, falling back to hardcoded rates`);
    return CPT_RATES;
  }
  console.log(`[Revenue] Loaded ${Object.keys(rates).length} billing code rates from database (year: ${effectiveYear || 'all'})`);
  return rates;
}

function processClaimData(
  claim: any,
  orgMap: Map<string, number>,
  deptMap: Map<string, string>,
  tcIdToDbId: Map<number, number>,
  allPractices: any[],
  ratesMap?: Record<string, number>,
  lynkDeptToDbId?: Map<string, number>
): { practiceId: number; department: string | null; programType: string; revenue: number; codeBreakdown: Array<{ cptCode: string; revenue: number }> } | null {
  const patientRef = claim.patient?.reference;
  if (!patientRef) return null;

  const patientId = patientRef.replace("Patient/", "");
  const tcOrgId = orgMap.get(patientId) || 0;
  const dept = deptMap.get(patientId) || null;

  let dbPracticeId: number | undefined;
  let resolvedDept: string | null = dept;

  if (tcOrgId === 0) {
    dbPracticeId = allPractices[0]?.id;
  } else if (tcOrgId === LYNK_TC_ORG_ID && dept && lynkDeptToDbId) {
    const deptPracticeId = lynkDeptToDbId.get(dept);
    if (deptPracticeId) {
      dbPracticeId = deptPracticeId;
      resolvedDept = null;
    } else {
      dbPracticeId = tcIdToDbId.get(tcOrgId);
    }
  } else {
    dbPracticeId = tcIdToDbId.get(tcOrgId);
  }
  if (!dbPracticeId) return null;

  let programType: string | null = null;
  if (claim.item?.[0]?.productOrService?.coding?.[0]?.code) {
    programType = programFromClaimCode(claim.item[0].productOrService.coding[0].code);
  }
  if (!programType && claim.supportingInfo?.[0]?.valueString) {
    const info = claim.supportingInfo[0].valueString;
    for (const prog of ALL_PROGRAM_TYPES) {
      if (info.toUpperCase().includes(prog)) {
        programType = prog;
        break;
      }
    }
  }
  if (!programType) programType = "OTHER";

  const rates = ratesMap || CPT_RATES;
  let claimRevenue = 0;
  const codeBreakdown: Array<{ cptCode: string; revenue: number }> = [];

  if (claim.item && Array.isArray(claim.item)) {
    for (const item of claim.item) {
      const cptCode = item.productOrService?.coding?.[0]?.code;
      const multiplier = item.productOrService?.coding?.[0]?.multiplier || 1;
      if (cptCode && rates[cptCode]) {
        const codeRev = rates[cptCode];
        for (let m = 0; m < multiplier; m++) {
          claimRevenue += codeRev;
          codeBreakdown.push({ cptCode, revenue: codeRev });
        }
      }
    }
  }

  if (codeBreakdown.length === 0 && claim.procedure) {
    for (const proc of claim.procedure) {
      const cptCode = proc.concept?.coding?.[0]?.code;
      const multiplier = proc.concept?.coding?.[0]?.multiplier || 1;
      if (cptCode && rates[cptCode]) {
        const codeRev = rates[cptCode];
        for (let m = 0; m < multiplier; m++) {
          claimRevenue += codeRev;
          codeBreakdown.push({ cptCode, revenue: codeRev });
        }
      }
    }
  }

  return { practiceId: dbPracticeId, department: resolvedDept, programType, revenue: claimRevenue, codeBreakdown };
}

async function storeRevenueForMonth(
  month: string,
  year: number,
  revenueByKey: Map<string, { practiceId: number; department: string | null; programType: string; revenue: number; count: number; concatenated: number; nonConcatenated: number }>,
  codeRevenueByKey?: Map<string, { practiceId: number; department: string | null; programType: string; cptCode: string; revenue: number; count: number }>
) {
  await db.delete(revenueSnapshots)
    .where(and(eq(revenueSnapshots.month, month), eq(revenueSnapshots.year, year)));

  for (const entry of Array.from(revenueByKey.values())) {
    await db.insert(revenueSnapshots).values({
      practiceId: entry.practiceId,
      department: entry.department,
      programType: entry.programType,
      month,
      year,
      claimCount: entry.count,
      concatenatedCount: entry.concatenated,
      nonConcatenatedCount: entry.nonConcatenated,
      totalRevenue: entry.revenue,
      source: "thoroughcare",
      syncedAt: new Date(),
    });
  }

  if (codeRevenueByKey && codeRevenueByKey.size > 0) {
    await db.delete(revenueByCode)
      .where(and(eq(revenueByCode.month, month), eq(revenueByCode.year, year)));

    for (const entry of Array.from(codeRevenueByKey.values())) {
      await db.insert(revenueByCode).values({
        practiceId: entry.practiceId,
        department: entry.department,
        programType: entry.programType,
        cptCode: entry.cptCode,
        month,
        year,
        claimCount: entry.count,
        totalRevenue: entry.revenue,
        syncedAt: new Date(),
      });
    }
  }
}

async function syncClaimsForMonth(
  month: string,
  year: number,
  patientData: PatientData
): Promise<{ totalClaims: number; totalRevenueCents: number }> {
  const monthIdx = MONTHS.indexOf(month);
  const startDate = new Date(year, monthIdx, 1);
  const endDate = new Date(year, monthIdx + 1, 1);
  const startStr = startDate.toISOString().split("T")[0];
  const endStr = endDate.toISOString().split("T")[0];

  let claims: any[];
  try {
    claims = await fetchClaimsForPeriod(startStr, endStr, (page, total) => {
      updateProgress("Claims", 0, `Fetching claims page ${page}/${total} for ${month} ${year}...`);
    });
  } catch (error) {
    console.error(`[TC Sync] Error fetching claims for ${month} ${year}:`, error);
    claims = [];
  }

  const filteredClaims = claims.filter((claim) => {
    const svcMonth = getClaimServiceMonth(claim);
    return svcMonth && svcMonth.month === month && svcMonth.year === year;
  });

  console.log(`[TC Sync] Claims fetched: ${claims.length} by _lastUpdated, ${filteredClaims.length} with service date in ${month} ${year}`);

  if (filteredClaims.length === 0) {
    await db.delete(revenueSnapshots)
      .where(and(eq(revenueSnapshots.month, month), eq(revenueSnapshots.year, year)));
    return { totalClaims: 0, totalRevenueCents: 0 };
  }

  const { orgMap, deptMap, lynkDeptToDbId } = patientData;
  const allPractices = await db.select().from(practices);
  const tcIdToDbId = new Map<number, number>();
  for (const p of allPractices) {
    if (p.thoroughcareId && !p.tcDepartment) tcIdToDbId.set(p.thoroughcareId, p.id);
  }

  const dbRates = await loadCptRatesFromDb(year);
  const revenueByKey = new Map<string, { practiceId: number; department: string | null; programType: string; revenue: number; count: number; concatenated: number; nonConcatenated: number }>();
  const codeRevenueByKey = new Map<string, { practiceId: number; department: string | null; programType: string; cptCode: string; revenue: number; count: number }>();
  let totalRevenueCents = 0;

  for (const claim of filteredClaims) {
    const result = processClaimData(claim, orgMap, deptMap, tcIdToDbId, allPractices, dbRates, lynkDeptToDbId);
    if (!result) continue;

    totalRevenueCents += result.revenue;
    const isConcatenated = result.codeBreakdown.length > 1;

    const orgKey = `${result.practiceId}|null|${result.programType}`;
    if (!revenueByKey.has(orgKey)) {
      revenueByKey.set(orgKey, { practiceId: result.practiceId, department: null, programType: result.programType, revenue: 0, count: 0, concatenated: 0, nonConcatenated: 0 });
    }
    const orgEntry = revenueByKey.get(orgKey)!;
    orgEntry.revenue += result.revenue;
    orgEntry.count++;
    if (isConcatenated) orgEntry.concatenated++; else orgEntry.nonConcatenated++;

    for (const cb of result.codeBreakdown) {
      const codeOrgKey = `${result.practiceId}|null|${result.programType}|${cb.cptCode}`;
      if (!codeRevenueByKey.has(codeOrgKey)) {
        codeRevenueByKey.set(codeOrgKey, { practiceId: result.practiceId, department: null, programType: result.programType, cptCode: cb.cptCode, revenue: 0, count: 0 });
      }
      const codeEntry = codeRevenueByKey.get(codeOrgKey)!;
      codeEntry.revenue += cb.revenue;
      codeEntry.count++;

      if (result.department) {
        const codeDeptKey = `${result.practiceId}|${result.department}|${result.programType}|${cb.cptCode}`;
        if (!codeRevenueByKey.has(codeDeptKey)) {
          codeRevenueByKey.set(codeDeptKey, { practiceId: result.practiceId, department: result.department, programType: result.programType, cptCode: cb.cptCode, revenue: 0, count: 0 });
        }
        const codeDeptEntry = codeRevenueByKey.get(codeDeptKey)!;
        codeDeptEntry.revenue += cb.revenue;
        codeDeptEntry.count++;
      }
    }

    if (result.department) {
      const deptKey = `${result.practiceId}|${result.department}|${result.programType}`;
      if (!revenueByKey.has(deptKey)) {
        revenueByKey.set(deptKey, { practiceId: result.practiceId, department: result.department, programType: result.programType, revenue: 0, count: 0, concatenated: 0, nonConcatenated: 0 });
      }
      const deptEntry = revenueByKey.get(deptKey)!;
      deptEntry.revenue += result.revenue;
      deptEntry.count++;
      if (isConcatenated) deptEntry.concatenated++; else deptEntry.nonConcatenated++;
    }
  }

  await storeRevenueForMonth(month, year, revenueByKey, codeRevenueByKey);
  return { totalClaims: filteredClaims.length, totalRevenueCents };
}

export async function runRevenueSync(month?: string, year?: number): Promise<SyncProgress> {
  if (currentSync.status === "running") {
    return currentSync;
  }

  const now = new Date();
  const targetMonth = month || MONTHS[now.getMonth()];
  const targetYear = year || now.getFullYear();

  currentSync = {
    status: "running",
    step: "Starting",
    progress: 0,
    details: "Initializing revenue sync...",
    startedAt: now,
  };

  const [logEntry] = await db.insert(tcSyncLog).values({
    syncType: "revenue",
    status: "running",
    details: `Revenue sync for ${targetMonth} ${targetYear}`,
  }).returning();

  try {
    updateProgress("Organizations", 5, "Fetching practices...");
    const orgData = await syncOrganizations();

    updateProgress("Patients", 15, "Building patient-to-practice mapping...");
    const patientData = await buildPatientOrgMap(orgData.tcOrgIds, orgData.lynkDeptToDbId, orgData.orgToDbMap);

    updateProgress("Claims", 30, `Fetching claims for ${targetMonth} ${targetYear}...`);
    const result = await syncClaimsForMonth(targetMonth, targetYear, patientData);

    const revDollars = (result.totalRevenueCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
    updateProgress("Complete", 100, `Revenue sync completed: ${result.totalClaims} claims, ${revDollars} total`);
    currentSync.status = "completed";
    currentSync.completedAt = new Date();

    await db.update(tcSyncLog).set({
      status: "completed",
      recordsProcessed: result.totalClaims,
      details: `Revenue sync: ${result.totalClaims} claims, ${revDollars} for ${targetMonth} ${targetYear}`,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  } catch (error: any) {
    currentSync.status = "error";
    currentSync.error = error.message;
    console.error("[TC Revenue Sync] Error:", error);

    await db.update(tcSyncLog).set({
      status: "error",
      details: error.message,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  }
}

export async function runHistoricalRevenueSync(totalMonths: number = 24): Promise<SyncProgress> {
  if (currentSync.status === "running") {
    return currentSync;
  }

  const now = new Date();
  const monthRange = generateMonthRange(totalMonths);
  const validMonths = new Set(monthRange.map(m => `${m.month}-${m.year}`));

  currentSync = {
    status: "running",
    step: "Starting",
    progress: 0,
    details: `Initializing historical revenue sync (${totalMonths} months)...`,
    startedAt: now,
  };

  const [logEntry] = await db.insert(tcSyncLog).values({
    syncType: "historical_revenue",
    status: "running",
    details: `Historical revenue sync: ${totalMonths} months`,
  }).returning();

  try {
    updateProgress("Organizations", 3, "Fetching practices...");
    const orgData = await syncOrganizations();

    updateProgress("Patients", 8, "Building patient-to-practice mapping...");
    const patientData = await buildPatientOrgMap(orgData.tcOrgIds, orgData.lynkDeptToDbId, orgData.orgToDbMap);
    const { orgMap, deptMap } = patientData;

    const allPractices = await db.select().from(practices);
    const tcIdToDbId = new Map<number, number>();
    for (const p of allPractices) {
      if (p.thoroughcareId && !p.tcDepartment) tcIdToDbId.set(p.thoroughcareId, p.id);
    }

    updateProgress("Claims", 15, "Fetching all claims from ThoroughCare...");
    let allClaims: any[];
    try {
      allClaims = await fetchAllClaims((page, total) => {
        updateProgress("Claims", 15 + Math.round((page / Math.max(total, 1)) * 30), `Fetching claims page ${page}/${total}...`);
      });
    } catch (error) {
      console.error("[TC Historical Revenue Sync] Error fetching claims:", error);
      allClaims = [];
    }

    console.log(`[TC Historical Revenue Sync] Fetched ${allClaims.length} total claims, bucketing by service date...`);

    const claimsByMonth = new Map<string, any[]>();
    let skippedNoDate = 0;
    let skippedOutOfRange = 0;

    for (const claim of allClaims) {
      const svcMonth = getClaimServiceMonth(claim);
      if (!svcMonth) { skippedNoDate++; continue; }
      const key = `${svcMonth.month}-${svcMonth.year}`;
      if (!validMonths.has(key)) { skippedOutOfRange++; continue; }
      if (!claimsByMonth.has(key)) claimsByMonth.set(key, []);
      claimsByMonth.get(key)!.push(claim);
    }

    console.log(`[TC Historical Revenue Sync] Bucketed into ${claimsByMonth.size} months (${skippedNoDate} no date, ${skippedOutOfRange} out of range)`);

    const ratesByYear = new Map<number, Record<string, number>>();
    const uniqueYears = Array.from(new Set(monthRange.map(m => m.year)));
    for (const y of uniqueYears) {
      ratesByYear.set(y, await loadCptRatesFromDb(y));
    }

    let totalClaims = 0;
    let totalRevenueCents = 0;
    let monthIdx = 0;

    for (const { month, year } of monthRange) {
      const pct = 50 + Math.round((monthIdx / monthRange.length) * 45);
      const key = `${month}-${year}`;
      const monthClaims = claimsByMonth.get(key) || [];
      updateProgress("Processing", pct, `Processing ${month} ${year}: ${monthClaims.length} claims...`);

      const dbRates = ratesByYear.get(year) || CPT_RATES;
      const revenueByKey = new Map<string, { practiceId: number; department: string | null; programType: string; revenue: number; count: number; concatenated: number; nonConcatenated: number }>();
      const codeRevenueByKey = new Map<string, { practiceId: number; department: string | null; programType: string; cptCode: string; revenue: number; count: number }>();

      for (const claim of monthClaims) {
        const result = processClaimData(claim, orgMap, deptMap, tcIdToDbId, allPractices, dbRates, patientData.lynkDeptToDbId);
        if (!result) continue;

        totalRevenueCents += result.revenue;
        totalClaims++;
        const isConcatenated = result.codeBreakdown.length > 1;

        const orgKey = `${result.practiceId}|null|${result.programType}`;
        if (!revenueByKey.has(orgKey)) {
          revenueByKey.set(orgKey, { practiceId: result.practiceId, department: null, programType: result.programType, revenue: 0, count: 0, concatenated: 0, nonConcatenated: 0 });
        }
        const orgEntry = revenueByKey.get(orgKey)!;
        orgEntry.revenue += result.revenue;
        orgEntry.count++;
        if (isConcatenated) orgEntry.concatenated++; else orgEntry.nonConcatenated++;

        for (const cb of result.codeBreakdown) {
          const codeOrgKey = `${result.practiceId}|null|${result.programType}|${cb.cptCode}`;
          if (!codeRevenueByKey.has(codeOrgKey)) {
            codeRevenueByKey.set(codeOrgKey, { practiceId: result.practiceId, department: null, programType: result.programType, cptCode: cb.cptCode, revenue: 0, count: 0 });
          }
          const codeEntry = codeRevenueByKey.get(codeOrgKey)!;
          codeEntry.revenue += cb.revenue;
          codeEntry.count++;

          if (result.department) {
            const codeDeptKey = `${result.practiceId}|${result.department}|${result.programType}|${cb.cptCode}`;
            if (!codeRevenueByKey.has(codeDeptKey)) {
              codeRevenueByKey.set(codeDeptKey, { practiceId: result.practiceId, department: result.department, programType: result.programType, cptCode: cb.cptCode, revenue: 0, count: 0 });
            }
            const codeDeptEntry = codeRevenueByKey.get(codeDeptKey)!;
            codeDeptEntry.revenue += cb.revenue;
            codeDeptEntry.count++;
          }
        }

        if (result.department) {
          const deptKey = `${result.practiceId}|${result.department}|${result.programType}`;
          if (!revenueByKey.has(deptKey)) {
            revenueByKey.set(deptKey, { practiceId: result.practiceId, department: result.department, programType: result.programType, revenue: 0, count: 0, concatenated: 0, nonConcatenated: 0 });
          }
          const deptEntry = revenueByKey.get(deptKey)!;
          deptEntry.revenue += result.revenue;
          deptEntry.count++;
          if (isConcatenated) deptEntry.concatenated++; else deptEntry.nonConcatenated++;
        }
      }

      await storeRevenueForMonth(month, year, revenueByKey, codeRevenueByKey);
      monthIdx++;
    }

    const revDollars = (totalRevenueCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
    updateProgress("Complete", 100, `Historical revenue sync: ${totalMonths} months, ${totalClaims} claims, ${revDollars}`);
    currentSync.status = "completed";
    currentSync.completedAt = new Date();

    await db.update(tcSyncLog).set({
      status: "completed",
      recordsProcessed: totalClaims,
      details: `Historical revenue: ${totalMonths} months, ${totalClaims} claims, ${revDollars}`,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  } catch (error: any) {
    currentSync.status = "error";
    currentSync.error = error.message;
    console.error("[TC Historical Revenue Sync] Error:", error);

    await db.update(tcSyncLog).set({
      status: "error",
      details: error.message,
      completedAt: new Date(),
    }).where(eq(tcSyncLog.id, logEntry.id));

    return currentSync;
  }
}

function categorizeMinutes(programType: string, minutesList: number[]): Record<string, number> {
  const buckets: Record<string, number> = {
    mins0: 0,
    mins1to4: 0,
    mins1to9: 0,
    mins1to29: 0,
    mins5to9: 0,
    mins10to14: 0,
    mins10to19: 0,
    mins15to19: 0,
    mins20to39: 0,
    mins20Plus: 0,
    mins30to59: 0,
    mins40to59: 0,
    mins40Plus: 0,
    mins60Plus: 0,
  };

  for (const mins of minutesList) {
    if (mins === 0) {
      buckets.mins0++;
    } else {
      if (mins >= 1 && mins <= 4) buckets.mins1to4++;
      if (mins >= 1 && mins <= 9) buckets.mins1to9++;
      if (mins >= 1 && mins <= 29) buckets.mins1to29++;
      if (mins >= 5 && mins <= 9) buckets.mins5to9++;
      if (mins >= 10 && mins <= 14) buckets.mins10to14++;
      if (mins >= 10 && mins <= 19) buckets.mins10to19++;
      if (mins >= 15 && mins <= 19) buckets.mins15to19++;
      if (mins >= 20 && mins <= 39) buckets.mins20to39++;
      if (mins >= 20) buckets.mins20Plus++;
      if (mins >= 30 && mins <= 59) buckets.mins30to59++;
      if (mins >= 40 && mins <= 59) buckets.mins40to59++;
      if (mins >= 40) buckets.mins40Plus++;
      if (mins >= 60) buckets.mins60Plus++;
    }
  }

  return buckets;
}

export interface BulkSyncProgress {
  status: "idle" | "running" | "completed" | "error";
  total: number;
  completed: number;
  failed: number;
  currentPatientId?: number;
  startedAt?: Date;
  finishedAt?: Date;
  errors: string[];
}

let bulkSyncProgress: BulkSyncProgress = {
  status: "idle",
  total: 0,
  completed: 0,
  failed: 0,
  errors: [],
};

export function getBulkSyncProgress(): BulkSyncProgress {
  return { ...bulkSyncProgress };
}

let resyncAffectedProgress: BulkSyncProgress = {
  status: "idle",
  total: 0,
  completed: 0,
  failed: 0,
  errors: [],
};

export function getResyncAffectedProgress(): BulkSyncProgress {
  return { ...resyncAffectedProgress };
}

export async function runResyncAffectedPatients(lookbackHours = 6): Promise<void> {
  if (resyncAffectedProgress.status === "running") {
    throw new Error("A resync of affected patients is already in progress");
  }

  // Find patients whose time logs (outside the current month) were re-written recently.
  // These are patients synced with the pre-pagination-fix code whose time logs may be incomplete.
  const now = new Date();
  const monthNames = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
  const currentMonth = monthNames[now.getMonth()];
  const currentYear = now.getFullYear();

  const rows = await db.execute(sql`
    SELECT DISTINCT p.id
    FROM tc_staff_time_logs tl
    JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
    WHERE tl.synced_at >= NOW() - INTERVAL '${sql.raw(String(lookbackHours))} hours'
      AND NOT (tl.month = ${currentMonth} AND tl.year = ${currentYear})
    ORDER BY p.id
  `);

  const patientIds = (rows.rows as any[]).map((r) => r.id as number);

  resyncAffectedProgress = {
    status: "running",
    total: patientIds.length,
    completed: 0,
    failed: 0,
    startedAt: new Date(),
    errors: [],
  };

  console.log(`[Resync Affected] Starting resync for ${patientIds.length} patients affected by pagination bug`);

  for (const id of patientIds) {
    resyncAffectedProgress.currentPatientId = id;
    try {
      await syncSinglePatient(id);
      resyncAffectedProgress.completed++;
      console.log(`[Resync Affected] ${resyncAffectedProgress.completed}/${resyncAffectedProgress.total} — patient ${id} done`);
    } catch (err: any) {
      resyncAffectedProgress.failed++;
      resyncAffectedProgress.errors.push(`Patient ${id}: ${err.message}`);
      console.error(`[Resync Affected] Failed patient ${id}: ${err.message}`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  resyncAffectedProgress.status = "completed";
  resyncAffectedProgress.finishedAt = new Date();
  resyncAffectedProgress.currentPatientId = undefined;
  console.log(`[Resync Affected] Done — ${resyncAffectedProgress.completed} succeeded, ${resyncAffectedProgress.failed} failed`);
}

export async function runBulkPatientSync(practiceId?: number): Promise<void> {
  if (bulkSyncProgress.status === "running") {
    throw new Error("A bulk sync is already in progress");
  }

  const patientRows = await db
    .select({ id: patients.id, thoroughcareId: patients.thoroughcareId })
    .from(patients)
    .where(sql`${patients.thoroughcareId} IS NOT NULL${practiceId ? sql` AND ${patients.practiceId} = ${practiceId}` : sql``}`);

  bulkSyncProgress = {
    status: "running",
    total: patientRows.length,
    completed: 0,
    failed: 0,
    startedAt: new Date(),
    errors: [],
  };

  console.log(`[Bulk Sync] Starting bulk sync for ${patientRows.length} patients${practiceId ? ` in practice ${practiceId}` : ""}`);

  for (const p of patientRows) {
    bulkSyncProgress.currentPatientId = p.id;
    try {
      await syncSinglePatient(p.id);
      bulkSyncProgress.completed++;
      console.log(`[Bulk Sync] ${bulkSyncProgress.completed}/${bulkSyncProgress.total} — patient ${p.id} done`);
    } catch (err: any) {
      bulkSyncProgress.failed++;
      const msg = `Patient ${p.id}: ${err.message}`;
      bulkSyncProgress.errors.push(msg);
      console.error(`[Bulk Sync] Failed: ${msg}`);
    }
    // Small delay between patients to avoid flooding TC API
    await new Promise((r) => setTimeout(r, 300));
  }

  bulkSyncProgress.status = "completed";
  bulkSyncProgress.finishedAt = new Date();
  bulkSyncProgress.currentPatientId = undefined;
  console.log(`[Bulk Sync] Done — ${bulkSyncProgress.completed} succeeded, ${bulkSyncProgress.failed} failed`);
}
