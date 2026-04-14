import type { Express, Request, Response, NextFunction } from "express";
import express from "express";
import { readFileSync } from "fs";
import { join } from "path";
import multer from "multer";
import ExcelJS from "exceljs";
import { parse as parseCsvSync } from "csv-parse/sync";
import { storage } from "./storage";
import { adminAuth, requireRole } from "./admin-routes";
import { requirePermission, Permission } from "./rbac";
import { practiceContext } from "./practice-context";
import { phiAuditMiddleware } from "./audit";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import {
  insertPatientSchema, insertPatientConditionSchema, insertPatientMedicationSchema,
  insertPatientAllergySchema, insertPatientVitalSchema, insertPatientInsuranceSchema,
  insertProgramEnrollmentSchema, insertCarePlanSchema, insertCarePlanItemSchema,
  insertTimeLogSchema, insertClinicalTaskSchema, insertPatientAssessmentSchema,
  insertCalendarEventSchema, insertClaimSchema,
  insertCarePlanTemplateSchema, insertCarePlanTemplateItemSchema,
  insertPoorEngagementFormSchema,
  insertBillingEvaluationFormSchema,
  insertCallLogSchema,
  insertThresholdAlertSchema,
  insertSdohAssessmentSchema,
  insertOutreachRuleSchema,
  insertCareTeamMessageSchema,
  insertPatientProcedureSchema,
  insertPatientImmunizationSchema,
  insertPatientLabResultSchema,
  insertPatientScreeningSchema,
  insertClinicalReferralSchema,
  insertRpmThresholdConfigSchema,
  insertPatientCareTeamMemberSchema,
  insertSmartGoalSchema,
  insertPatientPhoneSchema,
  insertCallAttemptSchema,
  insertScheduledFollowupSchema,
  insertPatientNeedSchema,
  updatePatientNeedSchema,
  insertClinicalOutcomeAnalysisSchema,
  updateClinicalOutcomeAnalysisSchema,
  insertPatientEnrollmentSnapshotSchema,
  updatePatientEnrollmentSnapshotSchema,
  VITAL_TYPES,
  CARE_TEAM_ROLES,
  callLogs,
  smartGoals,
  thresholdAlerts,
  acpRecords,
  outreachRules,
  patients,
  adminUsers,
  userPracticeAssignments,
  tcStaffTimeLogs,
  tcAppointments,
  tcClaims,
  patientEncounters,
  programEnrollments,
  carePlans,
  carePlanItems,
  timeLogs,
  clinicalTasks,
  sdohAssessments,
  patientConditions,
  patientPhones,
  callAttempts,
  scheduledFollowups,
  calendarEvents,
  clinicPayers,
  patientInsurance,
  prnQueueEntries,
  commRiskDismissals,
  patientVitals,
  patientMedications,
  patientLabResults,
  patientNeeds,
  clinicalOutcomeAnalyses,
  messageLogs,
  csvImportLogs,
  insertCsvImportLogSchema,
  clinicProfiles,
  WORKLIST_COLUMN_DEFAULTS,
} from "@shared/schema";
import type { VitalType } from "@shared/schema";
import { z } from "zod";
import { db } from "./db";
import { eq, and, sql, gte, lt, lte, desc, isNull, isNotNull, ne, or, count, avg, sum, inArray } from "drizzle-orm";
import { fetchAppointmentsForPatient } from "./thoroughcare-client";

function getRequestPracticeId(req: any): number | undefined {
  if (req.allPracticeAccess && !req.practiceId) return undefined;
  return req.practiceId || undefined;
}

async function verifyPatientPracticeAccess(req: any, patientId: number): Promise<boolean> {
  if (req.allPracticeAccess) return true;
  const practiceId = req.practiceId;
  if (!practiceId) return false;
  const patient = await storage.getPatient(patientId);
  if (!patient) return false;
  return patient.practiceId === practiceId;
}

export function registerClinicalRoutes(app: Express) {
  // HIPAA: Audit log every clinical API request that touches PHI
  app.use("/api/clinical", phiAuditMiddleware("clinical"));

  const clinicalAuth = [adminAuth, practiceContext()];

  // Admin-only guard: restricts to super_admin or admin roles
  const adminOnly = (req: any, res: any, next: any) => {
    const role = req.adminUser?.role;
    if (role === "super_admin" || role === "admin") return next();
    return res.status(403).json({ error: "Admin access required" });
  };

  // ============================================================
  // ICD-10 Code Search (CCIR v2026.1 — 75,725 codes)
  // ============================================================

  // Load once into memory: [[code, description, chronic], ...]
  let icd10Codes: [string, string, number][] = [];
  try {
    const raw = readFileSync(join(process.cwd(), "server/data/icd10_codes.json"), "utf8");
    icd10Codes = JSON.parse(raw);
    console.log(`[ICD-10] Loaded ${icd10Codes.length} codes into memory`);
  } catch (e) {
    console.warn("[ICD-10] Could not load icd10_codes.json — search will return empty results", e);
  }

  app.get("/api/clinical/icd10/search", ...clinicalAuth, (req, res) => {
    const q = ((req.query.q as string) || "").trim().toLowerCase();
    const chronicOnly = req.query.chronic_only === "true";
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);

    if (q.length < 2) return res.json([]);

    const results: { code: string; description: string; chronic: number }[] = [];
    const qUpper = q.toUpperCase();

    // First pass: exact code prefix matches (highest priority)
    for (const [code, desc, chronic] of icd10Codes) {
      if (results.length >= limit) break;
      if (chronicOnly && chronic !== 1) continue;
      if (code.replace(".", "").startsWith(qUpper.replace(".", "")) || code.startsWith(qUpper)) {
        results.push({ code, description: desc, chronic });
      }
    }

    // Second pass: description keyword matches (if still room)
    if (results.length < limit) {
      const existing = new Set(results.map(r => r.code));
      for (const [code, desc, chronic] of icd10Codes) {
        if (results.length >= limit) break;
        if (chronicOnly && chronic !== 1) continue;
        if (existing.has(code)) continue;
        if (desc.toLowerCase().includes(q)) {
          results.push({ code, description: desc, chronic });
          existing.add(code);
        }
      }
    }

    res.json(results);
  });

  // ============================================================
  // Patients
  // ============================================================

  app.get("/api/clinical/patients", ...clinicalAuth, async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 25;
      const search = req.query.search as string | undefined;
      const status = req.query.status as string | undefined;
      const unenrolledReason = req.query.unenrolledReason as string | undefined;
      const holdReason = req.query.holdReason as string | undefined;
      const practiceId = getRequestPracticeId(req);
      const result = await storage.listPatients(practiceId, search, page, limit, status, unenrolledReason, holdReason);
      res.json(result);
    } catch (error) {
      console.error("Error listing patients:", error);
      res.status(500).json({ error: "Failed to list patients" });
    }
  });

  // ── Auto-assign hold reasons ──────────────────────────────────────────────
  const HOME_HEALTH_ICD_PREFIXES = ["Z74", "Z75", "Z99", "Z96", "Z93", "Z94"];
  const HOME_HEALTH_KEYWORDS = ["home health", "homebound", "skilled nursing", "home care"];

  async function classifyHoldReason(patientId: number, engagementScore: number | null): Promise<string> {
    const conditions = await db.select().from(patientConditions).where(eq(patientConditions.patientId, patientId));
    const hasHomeHealth = conditions.some(c => {
      const code = (c.icdCode || "").toUpperCase();
      const desc = (c.description || "").toLowerCase();
      return HOME_HEALTH_ICD_PREFIXES.some(prefix => code.startsWith(prefix)) ||
             HOME_HEALTH_KEYWORDS.some(kw => desc.includes(kw));
    });
    if (hasHomeHealth) return "home_health_hold";
    if (engagementScore !== null && engagementScore <= 3) return "poor_engagement_hold";
    if (engagementScore === null) return "poor_engagement_hold";
    return "general_hold";
  }

  app.get("/api/clinical/patients/auto-assign-hold-preview", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const conditions = [eq(patients.status, "inactive"), isNull(patients.holdReason)];
      if (practiceId) conditions.push(eq(patients.practiceId, practiceId));

      const unassigned = await db.select({ id: patients.id, engagementScore: patients.engagementScore })
        .from(patients)
        .where(and(...conditions));

      const counts = { home_health_hold: 0, poor_engagement_hold: 0, general_hold: 0, total: unassigned.length };
      for (const p of unassigned) {
        const reason = await classifyHoldReason(p.id, p.engagementScore);
        counts[reason as keyof typeof counts] = (counts[reason as keyof typeof counts] as number) + 1;
      }
      res.json(counts);
    } catch (error) {
      res.status(500).json({ error: "Failed to preview hold assignments" });
    }
  });

  app.post("/api/clinical/patients/auto-assign-hold", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const conditions = [eq(patients.status, "inactive"), isNull(patients.holdReason)];
      if (practiceId) conditions.push(eq(patients.practiceId, practiceId));

      const unassigned = await db.select({ id: patients.id, engagementScore: patients.engagementScore })
        .from(patients)
        .where(and(...conditions));

      const results = { home_health_hold: 0, poor_engagement_hold: 0, general_hold: 0, total: 0 };
      for (const p of unassigned) {
        const reason = await classifyHoldReason(p.id, p.engagementScore);
        await db.update(patients).set({ holdReason: reason }).where(eq(patients.id, p.id));
        results[reason as keyof typeof results] = (results[reason as keyof typeof results] as number) + 1;
        results.total++;
      }
      res.json({ success: true, ...results });
    } catch (error) {
      res.status(500).json({ error: "Failed to assign hold reasons" });
    }
  });
  // ──────────────────────────────────────────────────────────────────────────

  app.get("/api/clinical/patients/:id", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const patient = await storage.getPatient(patientId);
      if (!patient) return res.status(404).json({ error: "Patient not found" });
      res.json(patient);
    } catch (error) {
      res.status(500).json({ error: "Failed to get patient" });
    }
  });

  app.post("/api/clinical/patients", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertPatientSchema.parse(req.body);
      const scopedPracticeId = getRequestPracticeId(req);
      if (scopedPracticeId && data.practiceId !== scopedPracticeId) return res.status(403).json({ error: "Cannot create patient in another practice" });
      const patient = await storage.createPatient(data);
      res.status(201).json(patient);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create patient" });
    }
  });

  app.put("/api/clinical/patients/:id", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      // Only super_admin or the patient's assigned care manager may edit demographics
      const currentUser = (req as any).adminUser;
      if (currentUser?.role !== "super_admin") {
        const existing = await storage.getPatient(patientId);
        if (!existing) return res.status(404).json({ error: "Patient not found" });
        if (existing.assignedCareManagerId !== currentUser?.id) {
          return res.status(403).json({ error: "Only the assigned care manager or a super admin may edit this patient." });
        }
      }

      const patient = await storage.updatePatient(patientId, req.body);
      if (!patient) return res.status(404).json({ error: "Patient not found" });
      res.json(patient);
    } catch (error) {
      res.status(500).json({ error: "Failed to update patient" });
    }
  });

  app.delete("/api/clinical/patients/:id", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      await storage.deletePatient(patientId);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete patient" });
    }
  });

  // ============================================================
  // Patient Conditions
  // ============================================================

  app.get("/api/clinical/patients/:id/conditions", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const conditions = await storage.getPatientConditions(patientId);
      res.json(conditions);
    } catch (error) {
      res.status(500).json({ error: "Failed to get conditions" });
    }
  });

  app.post("/api/clinical/patients/:id/conditions", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientConditionSchema.parse({ ...req.body, patientId });
      const condition = await storage.createPatientCondition(data);
      const userId = (req as any).adminUser?.id ?? 1;
      const practiceId = getRequestPracticeId(req);
      storage.fireAutomationRulesForCondition(
        patientId, practiceId, condition.icdCode ?? null, condition.description ?? null, userId
      ).catch(err => console.error("[AutomationRule] Fire failed:", err));
      res.status(201).json(condition);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create condition" });
    }
  });

  app.put("/api/clinical/conditions/:id", ...clinicalAuth, async (req, res) => {
    try {
      const condition = await storage.updatePatientCondition(parseInt(req.params.id), req.body);
      if (!condition) return res.status(404).json({ error: "Condition not found" });
      res.json(condition);
    } catch (error) {
      res.status(500).json({ error: "Failed to update condition" });
    }
  });

  app.delete("/api/clinical/conditions/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientCondition(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete condition" });
    }
  });

  // ============================================================
  // Patient Medications
  // ============================================================

  app.get("/api/clinical/patients/:id/medications", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const medications = await storage.getPatientMedications(patientId);
      res.json(medications);
    } catch (error) {
      res.status(500).json({ error: "Failed to get medications" });
    }
  });

  app.post("/api/clinical/patients/:id/medications", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientMedicationSchema.parse({ ...req.body, patientId });
      const medication = await storage.createPatientMedication(data);
      res.status(201).json(medication);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create medication" });
    }
  });

  app.put("/api/clinical/medications/:id", ...clinicalAuth, async (req, res) => {
    try {
      const medication = await storage.updatePatientMedication(parseInt(req.params.id), req.body);
      if (!medication) return res.status(404).json({ error: "Medication not found" });
      res.json(medication);
    } catch (error) {
      res.status(500).json({ error: "Failed to update medication" });
    }
  });

  app.delete("/api/clinical/medications/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientMedication(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete medication" });
    }
  });

  // ============================================================
  // Patient Allergies
  // ============================================================

  app.get("/api/clinical/patients/:id/allergies", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const allergies = await storage.getPatientAllergies(patientId);
      res.json(allergies);
    } catch (error) {
      res.status(500).json({ error: "Failed to get allergies" });
    }
  });

  app.post("/api/clinical/patients/:id/allergies", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientAllergySchema.parse({ ...req.body, patientId });
      const allergy = await storage.createPatientAllergy(data);
      res.status(201).json(allergy);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create allergy" });
    }
  });

  app.put("/api/clinical/allergies/:id", ...clinicalAuth, async (req, res) => {
    try {
      const allergy = await storage.updatePatientAllergy(parseInt(req.params.id), req.body);
      if (!allergy) return res.status(404).json({ error: "Allergy not found" });
      res.json(allergy);
    } catch (error) {
      res.status(500).json({ error: "Failed to update allergy" });
    }
  });

  app.delete("/api/clinical/allergies/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientAllergy(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete allergy" });
    }
  });

  // ============================================================
  // Patient Vitals
  // ============================================================

  app.get("/api/clinical/patients/:id/vitals", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const vitals = await storage.getPatientVitals(patientId, limit);
      res.json(vitals);
    } catch (error) {
      res.status(500).json({ error: "Failed to get vitals" });
    }
  });

  app.post("/api/clinical/patients/:id/vitals", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientVitalSchema.parse({ ...req.body, patientId });
      const vital = await storage.createPatientVital(data);
      res.status(201).json(vital);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create vital" });
    }
  });

  app.put("/api/clinical/vitals/:id", ...clinicalAuth, async (req, res) => {
    try {
      const vital = await storage.updatePatientVital(parseInt(req.params.id), req.body);
      if (!vital) return res.status(404).json({ error: "Vital not found" });
      res.json(vital);
    } catch (error) {
      res.status(500).json({ error: "Failed to update vital" });
    }
  });

  app.delete("/api/clinical/vitals/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientVital(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete vital" });
    }
  });

  // ============================================================
  // Patient Insurance
  // ============================================================

  app.get("/api/clinical/patients/:id/insurance", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const insurance = await storage.getPatientInsurance(patientId);
      res.json(insurance);
    } catch (error) {
      res.status(500).json({ error: "Failed to get insurance" });
    }
  });

  app.post("/api/clinical/patients/:id/insurance", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientInsuranceSchema.parse({ ...req.body, patientId });
      const insurance = await storage.createPatientInsurance(data);
      res.status(201).json(insurance);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create insurance" });
    }
  });

  app.put("/api/clinical/insurance/:id", ...clinicalAuth, async (req, res) => {
    try {
      const insurance = await storage.updatePatientInsurance(parseInt(req.params.id), req.body);
      if (!insurance) return res.status(404).json({ error: "Insurance not found" });
      res.json(insurance);
    } catch (error) {
      res.status(500).json({ error: "Failed to update insurance" });
    }
  });

  app.delete("/api/clinical/insurance/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientInsurance(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete insurance" });
    }
  });

  // ============================================================
  // Patient Procedures
  // ============================================================

  app.get("/api/clinical/patients/:id/procedures", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const procedures = await storage.getPatientProcedures(patientId);
      res.json(procedures);
    } catch (error) {
      res.status(500).json({ error: "Failed to get procedures" });
    }
  });

  app.post("/api/clinical/patients/:id/procedures", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientProcedureSchema.parse({ ...req.body, patientId });
      const procedure = await storage.createPatientProcedure(data);
      res.status(201).json(procedure);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create procedure" });
    }
  });

  app.put("/api/clinical/procedures/:id", ...clinicalAuth, async (req, res) => {
    try {
      const procedure = await storage.updatePatientProcedure(parseInt(req.params.id), req.body);
      if (!procedure) return res.status(404).json({ error: "Procedure not found" });
      res.json(procedure);
    } catch (error) {
      res.status(500).json({ error: "Failed to update procedure" });
    }
  });

  app.delete("/api/clinical/procedures/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientProcedure(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete procedure" });
    }
  });

  // ============================================================
  // Patient Immunizations
  // ============================================================

  app.get("/api/clinical/patients/:id/immunizations", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const immunizations = await storage.getPatientImmunizations(patientId);
      res.json(immunizations);
    } catch (error) {
      res.status(500).json({ error: "Failed to get immunizations" });
    }
  });

  app.post("/api/clinical/patients/:id/immunizations", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientImmunizationSchema.parse({ ...req.body, patientId });
      const immunization = await storage.createPatientImmunization(data);
      res.status(201).json(immunization);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create immunization" });
    }
  });

  app.put("/api/clinical/immunizations/:id", ...clinicalAuth, async (req, res) => {
    try {
      const immunization = await storage.updatePatientImmunization(parseInt(req.params.id), req.body);
      if (!immunization) return res.status(404).json({ error: "Immunization not found" });
      res.json(immunization);
    } catch (error) {
      res.status(500).json({ error: "Failed to update immunization" });
    }
  });

  app.delete("/api/clinical/immunizations/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientImmunization(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete immunization" });
    }
  });

  // ============================================================
  // Patient Lab Results
  // ============================================================

  app.get("/api/clinical/patients/:id/lab-results", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const labResults = await storage.getPatientLabResults(patientId);
      res.json(labResults);
    } catch (error) {
      res.status(500).json({ error: "Failed to get lab results" });
    }
  });

  app.post("/api/clinical/patients/:id/lab-results", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientLabResultSchema.parse({ ...req.body, patientId });
      const labResult = await storage.createPatientLabResult(data);
      res.status(201).json(labResult);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create lab result" });
    }
  });

  app.put("/api/clinical/lab-results/:id", ...clinicalAuth, async (req, res) => {
    try {
      const labResult = await storage.updatePatientLabResult(parseInt(req.params.id), req.body);
      if (!labResult) return res.status(404).json({ error: "Lab result not found" });
      res.json(labResult);
    } catch (error) {
      res.status(500).json({ error: "Failed to update lab result" });
    }
  });

  app.delete("/api/clinical/lab-results/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientLabResult(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete lab result" });
    }
  });

  // ============================================================
  // Patient Screenings
  // ============================================================

  app.get("/api/clinical/patients/:id/screenings", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const screenings = await storage.getPatientScreenings(patientId);
      res.json(screenings);
    } catch (error) {
      res.status(500).json({ error: "Failed to get screenings" });
    }
  });

  app.post("/api/clinical/patients/:id/screenings", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientScreeningSchema.parse({ ...req.body, patientId });
      const screening = await storage.createPatientScreening(data);
      res.status(201).json(screening);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create screening" });
    }
  });

  app.put("/api/clinical/screenings/:id", ...clinicalAuth, async (req, res) => {
    try {
      const screening = await storage.updatePatientScreening(parseInt(req.params.id), req.body);
      if (!screening) return res.status(404).json({ error: "Screening not found" });
      res.json(screening);
    } catch (error) {
      res.status(500).json({ error: "Failed to update screening" });
    }
  });

  app.get("/api/clinical/patients/:id/encounters", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const [encounters, appointments] = await Promise.all([
        db.select().from(patientEncounters).where(eq(patientEncounters.patientId, patientId)).orderBy(desc(patientEncounters.startDate)).limit(200),
        db.select().from(tcAppointments).where(eq(tcAppointments.patientId, patientId)).orderBy(desc(tcAppointments.startDate)).limit(200),
      ]);
      res.json({ encounters, appointments });
    } catch (error) {
      res.status(500).json({ error: "Failed to get encounters" });
    }
  });

  app.get("/api/clinical/patients/:id/tc-claims", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const claims = await db.select().from(tcClaims).where(eq(tcClaims.patientId, patientId)).orderBy(desc(tcClaims.createdDate));
      res.json(claims);
    } catch (error) {
      res.status(500).json({ error: "Failed to get TC claims" });
    }
  });

  app.delete("/api/clinical/screenings/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientScreening(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete screening" });
    }
  });

  // ============================================================
  // Program Enrollments
  // ============================================================

  app.get("/api/clinical/patients/:id/enrollments", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const enrollments = await storage.getEnrollments(patientId);
      res.json(enrollments);
    } catch (error) {
      res.status(500).json({ error: "Failed to get enrollments" });
    }
  });

  app.get("/api/clinical/worklist/:programType", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const enrollments = await storage.getEnrollmentsByProgram(req.params.programType, practiceId);
      res.json(enrollments);
    } catch (error) {
      res.status(500).json({ error: "Failed to get worklist" });
    }
  });

  app.get("/api/clinical/worklists", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 25;
      const programType = req.query.programType as string | undefined;
      const status = (req.query.status as string) || "active";
      const search = req.query.search as string | undefined;
      const completionFilter = req.query.completion as string | undefined;

      // Fetch clinic profile for column config
      const [profileRow] = practiceId
        ? await db.select().from(clinicProfiles).where(eq(clinicProfiles.practiceId, practiceId))
        : [undefined];
      const columnConfig = {
        ...WORKLIST_COLUMN_DEFAULTS,
        ...(profileRow?.worklistColumnConfig ?? {}),
      };

      const allEnrollments = await storage.getEnrollments(undefined, practiceId);
      let filtered = allEnrollments.filter((e: any) => e.status === status);
      if (programType) filtered = filtered.filter((e: any) => e.programType === programType);

      const worklistItems = await Promise.all(
        filtered.map(async (enrollment: any) => {
          try {
            const patient = await storage.getPatient(enrollment.patientId);
            if (!patient) return null;
            return { enrollment, patient };
          } catch { return null; }
        })
      );

      let items = worklistItems.filter(Boolean) as any[];

      if (search) {
        const s = search.toLowerCase();
        items = items.filter((item: any) =>
          item.patient.firstName?.toLowerCase().includes(s) ||
          item.patient.lastName?.toLowerCase().includes(s) ||
          item.patient.mrn?.toLowerCase().includes(s)
        );
      }

      const completeCount = items.filter((item: any) => (item.enrollment.minutesThisMonth || 0) >= 20).length;
      const incompleteCount = items.length - completeCount;

      if (completionFilter === "complete") {
        items = items.filter((item: any) => (item.enrollment.minutesThisMonth || 0) >= 20);
      } else if (completionFilter === "incomplete") {
        items = items.filter((item: any) => (item.enrollment.minutesThisMonth || 0) < 20);
      }

      const total = items.length;
      const offset = (page - 1) * limit;
      const paged = items.slice(offset, offset + limit);

      // ── Call engagement enrichment (batch) ──────────────────────
      const pagedPatientIds = paged.map((item: any) => item.patient.id);
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      let callEngagementMap: Record<number, {
        daysSinceLastSuccessful: number | null;
        daysSinceLastAttempt: number | null;
        totalCallAttemptsMonth: number;
        unsuccessfulStreak: number;
        lastCallOutcome: string | null;
      }> = {};

      let followUpMap: Record<number, string | null> = {};

      if (pagedPatientIds.length > 0) {
        // Fetch all call attempts for paged patients
        const attempts = await db
          .select()
          .from(callAttempts)
          .where(inArray(callAttempts.patientId, pagedPatientIds))
          .orderBy(desc(callAttempts.attemptedAt));

        // Group by patientId
        const byPatient: Record<number, typeof attempts> = {};
        for (const a of attempts) {
          if (!byPatient[a.patientId]) byPatient[a.patientId] = [];
          byPatient[a.patientId].push(a);
        }

        for (const pid of pagedPatientIds) {
          const patAttempts = byPatient[pid] ?? [];
          const monthAttempts = patAttempts.filter(
            a => new Date(a.attemptedAt) >= monthStart
          );
          const lastAttempt = patAttempts[0] ?? null;
          const lastSuccessful = patAttempts.find(a => a.outcome === "reached") ?? null;

          const daysDiff = (d: Date | string | null) =>
            d ? Math.floor((now.getTime() - new Date(d).getTime()) / 86400000) : null;

          // Compute unsuccessful streak: count consecutive non-reached from most recent
          let streak = 0;
          for (const a of patAttempts) {
            if (a.outcome === "reached") break;
            streak++;
          }

          callEngagementMap[pid] = {
            daysSinceLastSuccessful: daysDiff(lastSuccessful?.attemptedAt ?? null),
            daysSinceLastAttempt: daysDiff(lastAttempt?.attemptedAt ?? null),
            totalCallAttemptsMonth: monthAttempts.length,
            unsuccessfulStreak: streak,
            lastCallOutcome: lastAttempt?.outcome ?? null,
          };
        }

        // Fetch next follow-up dates for paged patients (status=scheduled, future dates)
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const followups = await db
          .select()
          .from(scheduledFollowups)
          .where(
            and(
              inArray(scheduledFollowups.patientId, pagedPatientIds),
              gte(scheduledFollowups.scheduledDate, todayStart),
              eq(scheduledFollowups.status, "scheduled")
            )
          )
          .orderBy(scheduledFollowups.scheduledDate);

        const followupsByPatient: Record<number, string | null> = {};
        for (const f of followups) {
          if (!followupsByPatient[f.patientId]) {
            followupsByPatient[f.patientId] = f.scheduledDate instanceof Date
              ? f.scheduledDate.toISOString()
              : String(f.scheduledDate);
          }
        }
        followUpMap = followupsByPatient;
      }

      // Merge engagement data into paged items
      const enriched = paged.map((item: any) => {
        const eng = callEngagementMap[item.patient.id] ?? {
          daysSinceLastSuccessful: null,
          daysSinceLastAttempt: null,
          totalCallAttemptsMonth: 0,
          unsuccessfulStreak: 0,
          lastCallOutcome: null,
        };
        return {
          ...item,
          callEngagement: eng,
          nextFollowUpDate: followUpMap[item.patient.id] ?? null,
        };
      });

      res.json({ worklist: enriched, total, completeCount, incompleteCount, columnConfig });
    } catch (error) {
      console.error("Worklist error:", error);
      res.status(500).json({ error: "Failed to get worklist" });
    }
  });

  app.post("/api/clinical/enrollments", ...clinicalAuth, async (req, res) => {
    try {
      const enrollingUserId = (req as any).adminUser?.id ?? null;
      const data = insertProgramEnrollmentSchema.parse({ ...req.body, enrollingUserId });

      if (data.programType === "CCM" || data.programType === "PCM") {
        const conditions = await storage.getPatientConditions(data.patientId);
        const chronicCodeSet = new Set(
          icd10Codes.filter(([, , chronic]) => chronic === 1).map(([code]) => code)
        );
        const chronicCount = conditions.filter(c =>
          c.status === "active" && chronicCodeSet.has(c.icdCode)
        ).length;

        if (data.programType === "CCM" && chronicCount < 2) {
          return res.status(422).json({
            error: `CCM enrollment requires at least 2 chronic conditions. This patient has ${chronicCount}.`,
          });
        }
        if (data.programType === "PCM" && chronicCount !== 1) {
          return res.status(422).json({
            error: `PCM enrollment requires exactly 1 chronic condition. This patient has ${chronicCount}.`,
          });
        }
      }

      if (data.practiceId) {
        const disabledPayers = await db
          .select({ payerName: clinicPayers.payerName })
          .from(clinicPayers)
          .where(
            and(
              eq(clinicPayers.practiceId, data.practiceId),
              eq(clinicPayers.isEnabled, false)
            )
          );

        if (disabledPayers.length > 0) {
          const disabledPayerNames = new Set(disabledPayers.map((p) => p.payerName));
          const patientInsurances = await db
            .select({ payerName: patientInsurance.payerName })
            .from(patientInsurance)
            .where(
              and(
                eq(patientInsurance.patientId, data.patientId),
                eq(patientInsurance.status, "active")
              )
            );

          const blockedPayer = patientInsurances.find((pi) => disabledPayerNames.has(pi.payerName));
          if (blockedPayer) {
            return res.status(422).json({
              error: `Cannot enroll patient: the payer "${blockedPayer.payerName}" is currently disabled for this clinic.`,
            });
          }
        }
      }

      const enrollment = await storage.createEnrollment(data);
      res.status(201).json(enrollment);
    } catch (error: any) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      if (error?.statusCode === 409) return res.status(409).json({ error: error.message });
      res.status(500).json({ error: "Failed to create enrollment" });
    }
  });

  app.put("/api/clinical/enrollments/:id", ...clinicalAuth, async (req, res) => {
    try {
      const enrollment = await storage.updateEnrollment(parseInt(req.params.id), req.body);
      if (!enrollment) return res.status(404).json({ error: "Enrollment not found" });
      res.json(enrollment);
    } catch (error) {
      res.status(500).json({ error: "Failed to update enrollment" });
    }
  });

  app.delete("/api/clinical/enrollments/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteEnrollment(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete enrollment" });
    }
  });

  // Bulk enrollment - enroll multiple patients in a program at once
  app.post("/api/clinical/enrollments/bulk", ...clinicalAuth, async (req, res) => {
    try {
      const { patientIds, programType, practiceId } = req.body;
      if (!Array.isArray(patientIds) || !programType || !practiceId) {
        return res.status(400).json({ error: "patientIds (array), programType, and practiceId are required" });
      }
      const results: { patientId: number; success: boolean; error?: string }[] = [];
      for (const patientId of patientIds) {
        try {
          const enrollment = await storage.createEnrollment({ patientId, programType, practiceId, status: "enrolled" });
          // Auto-create care plan
          try {
            await storage.createCarePlan({ patientId, enrollmentId: enrollment.id, title: `${programType} Care Plan`, status: "active" });
          } catch { /* best-effort */ }
          results.push({ patientId, success: true });
        } catch (e: any) {
          results.push({ patientId, success: false, error: e.message });
        }
      }
      const successCount = results.filter(r => r.success).length;
      res.json({ totalRequested: patientIds.length, enrolled: successCount, failed: patientIds.length - successCount, results });
    } catch (error) {
      res.status(500).json({ error: "Failed to perform bulk enrollment" });
    }
  });

  // ============================================================
  // Care Plans
  // ============================================================

  app.get("/api/clinical/patients/:id/care-plans", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const plans = await storage.getCarePlans(patientId);
      res.json(plans);
    } catch (error) {
      res.status(500).json({ error: "Failed to get care plans" });
    }
  });

  app.get("/api/clinical/care-plans/:id", ...clinicalAuth, async (req, res) => {
    try {
      const plan = await storage.getCarePlan(parseInt(req.params.id));
      if (!plan) return res.status(404).json({ error: "Care plan not found" });
      res.json(plan);
    } catch (error) {
      res.status(500).json({ error: "Failed to get care plan" });
    }
  });

  app.post("/api/clinical/care-plans", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertCarePlanSchema.parse(req.body);
      const plan = await storage.createCarePlan(data);
      res.status(201).json(plan);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create care plan" });
    }
  });

  app.put("/api/clinical/care-plans/:id", ...clinicalAuth, async (req, res) => {
    try {
      const plan = await storage.updateCarePlan(parseInt(req.params.id), req.body);
      if (!plan) return res.status(404).json({ error: "Care plan not found" });
      res.json(plan);
    } catch (error) {
      res.status(500).json({ error: "Failed to update care plan" });
    }
  });

  app.delete("/api/clinical/care-plans/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteCarePlan(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete care plan" });
    }
  });

  // ============================================================
  // Care Plan Items
  // ============================================================

  app.get("/api/clinical/care-plans/:id/items", ...clinicalAuth, async (req, res) => {
    try {
      const items = await storage.getCarePlanItems(parseInt(req.params.id));
      res.json(items);
    } catch (error) {
      res.status(500).json({ error: "Failed to get care plan items" });
    }
  });

  app.post("/api/clinical/care-plan-items", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertCarePlanItemSchema.parse(req.body);
      const item = await storage.createCarePlanItem(data);
      res.status(201).json(item);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create care plan item" });
    }
  });

  app.put("/api/clinical/care-plan-items/:id", ...clinicalAuth, async (req, res) => {
    try {
      const item = await storage.updateCarePlanItem(parseInt(req.params.id), req.body);
      if (!item) return res.status(404).json({ error: "Care plan item not found" });
      res.json(item);
    } catch (error) {
      res.status(500).json({ error: "Failed to update care plan item" });
    }
  });

  app.delete("/api/clinical/care-plan-items/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteCarePlanItem(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete care plan item" });
    }
  });

  // ============================================================
  // Time Logs
  // ============================================================

  app.get("/api/clinical/patients/:id/time-logs", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const logs = await storage.getTimeLogs(patientId);
      res.json(logs);
    } catch (error) {
      res.status(500).json({ error: "Failed to get time logs" });
    }
  });

  app.get("/api/clinical/patients/:id/time-summary", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const programType = req.query.programType as string;
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      if (!programType || !month || !year) {
        return res.status(400).json({ error: "programType, month, and year are required" });
      }
      const summary = await storage.getTimeLogSummary(patientId, programType, month, year);
      res.json(summary);
    } catch (error) {
      res.status(500).json({ error: "Failed to get time summary" });
    }
  });

  app.post("/api/clinical/time-logs", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertTimeLogSchema.parse(req.body);
      const log = await storage.createTimeLog(data);
      res.status(201).json(log);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create time log" });
    }
  });

  app.put("/api/clinical/time-logs/:id", ...clinicalAuth, async (req, res) => {
    try {
      const log = await storage.updateTimeLog(parseInt(req.params.id), req.body);
      if (!log) return res.status(404).json({ error: "Time log not found" });
      res.json(log);
    } catch (error) {
      res.status(500).json({ error: "Failed to update time log" });
    }
  });

  app.delete("/api/clinical/time-logs/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteTimeLog(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete time log" });
    }
  });

  // ============================================================
  // Patient Assessments
  // ============================================================

  app.get("/api/clinical/patients/:id/assessments", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const assessments = await storage.getAssessments(patientId);
      res.json(assessments);
    } catch (error) {
      res.status(500).json({ error: "Failed to get assessments" });
    }
  });

  app.post("/api/clinical/assessments", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertPatientAssessmentSchema.parse(req.body);
      const assessment = await storage.createAssessment(data);
      res.status(201).json(assessment);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create assessment" });
    }
  });

  // ============================================================
  // Claims
  // ============================================================

  app.get("/api/clinical/claims", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const programType = req.query.programType as string | undefined;
      const status = req.query.status as string | undefined;
      const claimsList = await storage.getClaims(practiceId, programType, status);
      res.json(claimsList);
    } catch (error) {
      res.status(500).json({ error: "Failed to get claims" });
    }
  });

  app.post("/api/clinical/claims", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertClaimSchema.parse(req.body);
      const claim = await storage.createClaim(data);
      res.status(201).json(claim);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create claim" });
    }
  });

  app.put("/api/clinical/claims/:id", ...clinicalAuth, async (req, res) => {
    try {
      const claim = await storage.updateClaim(parseInt(req.params.id), req.body);
      if (!claim) return res.status(404).json({ error: "Claim not found" });
      res.json(claim);
    } catch (error) {
      res.status(500).json({ error: "Failed to update claim" });
    }
  });

  // ============================================================
  // Admin User Management
  // ============================================================

  app.get("/api/admin/users", adminAuth, async (req, res) => {
    try {
      const users = await storage.getAdminUsers();
      res.json(users.map(u => ({ ...u, passwordHash: undefined })));
    } catch (error) {
      res.status(500).json({ error: "Failed to get users" });
    }
  });

  app.post("/api/admin/users", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const { email, password, role, name } = req.body;
      if (!email || !password || !name) return res.status(400).json({ error: "Email, name, and password required" });
      const passwordHash = await bcrypt.hash(password, 12);
      const user = await storage.createAdminUser({ email, passwordHash, role: role || "care_manager", name });
      res.status(201).json({ ...user, passwordHash: undefined });
    } catch (error: any) {
      if (error.message?.includes("duplicate") || error.code === "23505") return res.status(409).json({ error: "Email already exists" });
      res.status(500).json({ error: "Failed to create user" });
    }
  });

  app.put("/api/admin/users/:id", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const updates: any = { ...req.body };
      if (updates.password) {
        updates.passwordHash = await bcrypt.hash(updates.password, 12);
        delete updates.password;
      }
      const user = await storage.updateAdminUser(parseInt(req.params.id), updates);
      if (!user) return res.status(404).json({ error: "User not found" });
      res.json({ ...user, passwordHash: undefined });
    } catch (error) {
      res.status(500).json({ error: "Failed to update user" });
    }
  });

  // ============================================================
  // TC Staff Sync - Create user profiles from TC time log data
  // ============================================================

  app.get("/api/admin/tc-staff", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const staffRows = await db.selectDistinct({
        staffName: tcStaffTimeLogs.staffName,
        practiceId: tcStaffTimeLogs.practiceId,
      }).from(tcStaffTimeLogs).where(sql`${tcStaffTimeLogs.staffName} IS NOT NULL AND ${tcStaffTimeLogs.staffName} != ''`);

      const staffMap: Record<string, { canonicalName: string; practiceIds: Set<number> }> = {};
      for (const row of staffRows) {
        let name = row.staffName;
        const parenMatch = name.match(/^(.+?)\s*\(.*\)$/);
        const canonicalName = parenMatch ? parenMatch[1].trim() : name.trim();

        if (!staffMap[canonicalName]) {
          staffMap[canonicalName] = { canonicalName, practiceIds: new Set() };
        }
        if (row.practiceId) {
          staffMap[canonicalName].practiceIds.add(row.practiceId);
        }
      }

      const existingUsers = await storage.getAdminUsers();
      const existingNames = new Set(existingUsers.map(u => u.name.toLowerCase()));

      const existingAssignments = await db.select().from(userPracticeAssignments);
      const existingAssignmentKeys = new Set(existingAssignments.map(a => `${a.userId}-${a.practiceId}`));

      const result = Object.values(staffMap).map(s => ({
        name: s.canonicalName,
        practiceIds: Array.from(s.practiceIds),
        alreadyExists: existingNames.has(s.canonicalName.toLowerCase()),
        existingUserId: existingUsers.find(u => u.name.toLowerCase() === s.canonicalName.toLowerCase())?.id || null,
      }));

      res.json(result);
    } catch (error) {
      console.error("Failed to get TC staff:", error);
      res.status(500).json({ error: "Failed to get TC staff" });
    }
  });

  app.post("/api/admin/tc-staff/sync", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const { staffToSync } = req.body;
      if (!Array.isArray(staffToSync)) return res.status(400).json({ error: "staffToSync array required" });

      const staffRows = await db.selectDistinct({
        staffName: tcStaffTimeLogs.staffName,
        practiceId: tcStaffTimeLogs.practiceId,
      }).from(tcStaffTimeLogs).where(sql`${tcStaffTimeLogs.staffName} IS NOT NULL AND ${tcStaffTimeLogs.staffName} != ''`);

      const staffMap: Record<string, Set<number>> = {};
      for (const row of staffRows) {
        const parenMatch = row.staffName.match(/^(.+?)\s*\(.*\)$/);
        const canonicalName = parenMatch ? parenMatch[1].trim() : row.staffName.trim();
        if (!staffMap[canonicalName]) staffMap[canonicalName] = new Set();
        if (row.practiceId) staffMap[canonicalName].add(row.practiceId);
      }

      const existingUsers = await storage.getAdminUsers();
      const existingUserMap: Record<string, number> = {};
      for (const u of existingUsers) {
        existingUserMap[u.name.toLowerCase()] = u.id;
      }

      const existingAssignments = await db.select().from(userPracticeAssignments);
      const existingAssignmentKeys = new Set(existingAssignments.map(a => `${a.userId}-${a.practiceId}`));

      const validRoles = ["care_coordinator", "enrollment_specialist", "billing_specialist", "practice_admin"];
      const results: Array<{ name: string; action: string; userId: number; practicesAssigned: number[] }> = [];
      // V-02 FIX: Per-user random temp passwords generated inside the loop below.

      for (const item of staffToSync) {
        const name = item.name?.trim();
        const role = validRoles.includes(item.role) ? item.role : "care_coordinator";
        if (!name) continue;

        let userId = existingUserMap[name.toLowerCase()];

        if (!userId) {
          const emailBase = name.toLowerCase().replace(/[^a-z0-9]/g, ".").replace(/\.+/g, ".").replace(/^\.+|\.+$/g, "");
          let email = `${emailBase}@lynkhealthcare.com`;
          const existingByEmail = existingUsers.find(u => u.email === email);
          if (existingByEmail && existingByEmail.name.toLowerCase() !== name.toLowerCase()) {
            email = `${emailBase}.${Date.now()}@lynkhealthcare.com`;
          }

          // Each new staff user gets a unique cryptographically random temp password.
          // mustChangePassword=1 forces reset on first login. Password is never logged.
          const tempPw = crypto.randomBytes(16).toString("hex");
          const tempPwHash = await bcrypt.hash(tempPw, 12);
          try {
            const newUser = await storage.createAdminUser({
              email,
              name,
              passwordHash: tempPwHash,
              role,
              status: "active",
              mustChangePassword: 1,
            });
            userId = newUser.id;
          } catch (err: any) {
            if (err.code === "23505" || err.message?.includes("duplicate")) {
              const fallbackEmail = `${emailBase}.${Date.now()}@lynkhealthcare.com`;
              const tempPw2 = crypto.randomBytes(16).toString("hex");
              const tempPwHash2 = await bcrypt.hash(tempPw2, 12);
              const newUser = await storage.createAdminUser({
                email: fallbackEmail,
                name,
                passwordHash: tempPwHash2,
                role,
                status: "active",
                mustChangePassword: 1,
              });
              userId = newUser.id;
            } else {
              throw err;
            }
          }
        }

        const practiceIds = staffMap[name] ? Array.from(staffMap[name]) : (item.practiceIds || []);
        const assignedPractices: number[] = [];

        for (const pid of practiceIds) {
          const key = `${userId}-${pid}`;
          if (!existingAssignmentKeys.has(key)) {
            await db.insert(userPracticeAssignments).values({ userId, practiceId: pid });
            existingAssignmentKeys.add(key);
            assignedPractices.push(pid);
          }
        }

        results.push({
          name,
          action: existingUserMap[name.toLowerCase()] ? "existing" : "created",
          userId,
          practicesAssigned: assignedPractices,
        });
      }

      res.json({
        totalProcessed: results.length,
        created: results.filter(r => r.action === "created").length,
        existing: results.filter(r => r.action === "existing").length,
        results,
      });
    } catch (error) {
      console.error("Failed to sync TC staff:", error);
      res.status(500).json({ error: "Failed to sync TC staff" });
    }
  });

  // ============================================================
  // CSV Export
  // ============================================================

  app.get("/api/admin/export/revenue", adminAuth, async (req, res) => {
    try {
      let month = (req.query.month as string || "").toUpperCase();
      const FULL_TO_ABBREV: Record<string, string> = { JANUARY: "JAN", FEBRUARY: "FEB", MARCH: "MAR", APRIL: "APR", MAY: "MAY", JUNE: "JUN", JULY: "JUL", AUGUST: "AUG", SEPTEMBER: "SEP", OCTOBER: "OCT", NOVEMBER: "NOV", DECEMBER: "DEC" };
      if (FULL_TO_ABBREV[month]) month = FULL_TO_ABBREV[month];
      const year = parseInt(req.query.year as string);
      if (!month || !year) return res.status(400).json({ error: "month and year required" });
      const revenue = await storage.getRevenueSnapshots(month, year);
      const csv = ["Practice ID,Department,Program,Claims,Concatenated,Non-Concatenated,Revenue (cents)"];
      revenue.forEach(r => {
        csv.push(`${r.practiceId},${r.department || ""},${r.programType},${r.claimCount},${r.concatenatedCount},${r.nonConcatenatedCount},${r.totalRevenue}`);
      });
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename=revenue_${month}_${year}.csv`);
      res.send(csv.join("\n"));
    } catch (error) {
      res.status(500).json({ error: "Failed to export revenue" });
    }
  });

  app.get("/api/admin/export/enrollments", adminAuth, async (req, res) => {
    try {
      let month = (req.query.month as string || "").toUpperCase();
      const FULL_TO_ABBREV: Record<string, string> = { JANUARY: "JAN", FEBRUARY: "FEB", MARCH: "MAR", APRIL: "APR", MAY: "MAY", JUNE: "JUN", JULY: "JUL", AUGUST: "AUG", SEPTEMBER: "SEP", OCTOBER: "OCT", NOVEMBER: "NOV", DECEMBER: "DEC" };
      if (FULL_TO_ABBREV[month]) month = FULL_TO_ABBREV[month];
      const year = parseInt(req.query.year as string);
      if (!month || !year) return res.status(400).json({ error: "month and year required" });
      const snapshots = await storage.getAggregatedSnapshots(month, year);
      const csv = ["Practice ID,Department,Program,Enrolled,Not Enrolled,Inactive"];
      snapshots.forEach(s => {
        csv.push(`${s.practiceId},${s.department || ""},${s.programType},${s.patientsEnrolled},${s.notEnrolled},${s.inactive}`);
      });
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename=enrollments_${month}_${year}.csv`);
      res.send(csv.join("\n"));
    } catch (error) {
      res.status(500).json({ error: "Failed to export enrollments" });
    }
  });

  // ============================================================
  // Analytics Trend Data
  // ============================================================

  const getLynkPracticeId = async () => {
    const allPractices = await storage.getPractices();
    return allPractices.find(p => p.name.toLowerCase() === "lynk healthcare")?.id;
  };

  const filterRevenueSnapshots = (snapshots: any[], practiceId?: number, department?: string, lynkId?: number) => {
    if (department) {
      return snapshots.filter(s => s.practiceId === practiceId && s.department === department);
    }
    if (practiceId) {
      return snapshots.filter(s => s.practiceId === practiceId && !s.department);
    }
    // For "All Practices": use the empty-department rows for every practice — these are
    // the per-practice aggregates stored by the revenue sync. The old Lynk-special-case
    // (department rows) is no longer correct since 2026 sync stores Lynk at practice level.
    return snapshots.filter(s => !s.department);
  };

  const filterProgramSnapshots = (snapshots: any[], practiceId?: number, department?: string, lynkId?: number) => {
    if (department) {
      return snapshots.filter(s => s.practiceId === practiceId && s.department === department);
    }
    if (practiceId) {
      return snapshots.filter(s => s.practiceId === practiceId && !s.department);
    }
    return snapshots.filter(s => {
      if (lynkId && s.practiceId === lynkId) return !!s.department;
      return !s.department;
    });
  };

  app.get("/api/admin/trends/revenue", adminAuth, async (req, res) => {
    try {
      const months = parseInt(req.query.months as string) || 12;
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const department = req.query.department as string | undefined;
      const lynkId = await getLynkPracticeId();
      const now = new Date();
      const MONTH_ABBREVS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const series: Array<{ month: string; year: number; totalRevenue: number; totalClaims: number }> = [];

      for (let i = months - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const month = MONTH_ABBREVS[d.getMonth()];
        const year = d.getFullYear();
        const snapshots = await storage.getRevenueSnapshots(month, year);
        const filtered = filterRevenueSnapshots(snapshots, practiceId, department, lynkId);
        const totalRevenue = filtered.reduce((sum, s) => sum + (s.totalRevenue || 0), 0);
        const totalClaims = filtered.reduce((sum, s) => sum + (s.claimCount || 0), 0);
        series.push({ month, year, totalRevenue, totalClaims });
      }

      res.json(series);
    } catch (error) {
      res.status(500).json({ error: "Failed to get revenue trends" });
    }
  });

  app.get("/api/admin/trends/revenue-by-program", adminAuth, async (req, res) => {
    try {
      const months = parseInt(req.query.months as string) || 6;
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const department = req.query.department as string | undefined;
      const lynkId = await getLynkPracticeId();
      const now = new Date();
      const MONTH_ABBREVS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const series: Array<{ month: string; year: number; CCM: number; RPM: number; BHI: number; PCM: number; RTM: number; APCM: number; OTHER: number }> = [];

      for (let i = months - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const month = MONTH_ABBREVS[d.getMonth()];
        const year = d.getFullYear();
        const snapshots = await storage.getRevenueSnapshots(month, year);
        const filtered = filterRevenueSnapshots(snapshots, practiceId, department, lynkId);
        const byProgram: Record<string, number> = { CCM: 0, RPM: 0, BHI: 0, PCM: 0, RTM: 0, APCM: 0, OTHER: 0 };
        filtered.forEach(s => {
          const key = byProgram.hasOwnProperty(s.programType) ? s.programType : "OTHER";
          byProgram[key] += s.totalRevenue || 0;
        });
        series.push({ month, year, ...byProgram } as any);
      }

      res.json(series);
    } catch (error) {
      res.status(500).json({ error: "Failed to get revenue by program" });
    }
  });

  app.get("/api/admin/trends/practice-comparison", adminAuth, async (req, res) => {
    try {
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      if (!month || !year) return res.status(400).json({ error: "month and year required" });
      const allRevenue = await storage.getRevenueSnapshots(month, year);
      const allSnapshots = await storage.getAggregatedSnapshots(month, year);
      const allPractices = await storage.getPractices();
      const practiceMap = new Map(allPractices.map(p => [p.id, p.name]));

      const lynkPractice = allPractices.find(p => p.name.toLowerCase() === "lynk healthcare");
      const lynkId = lynkPractice?.id;

      const practiceData: Record<string, { practiceId: number; department?: string; name: string; revenue: number; claims: number; enrolled: number }> = {};

      allRevenue.forEach(s => {
        if (s.practiceId === lynkId && s.department) {
          const key = `${s.practiceId}:${s.department}`;
          if (!practiceData[key]) practiceData[key] = { practiceId: s.practiceId, department: s.department, name: s.department, revenue: 0, claims: 0, enrolled: 0 };
          practiceData[key].revenue += s.totalRevenue || 0;
          practiceData[key].claims += s.claimCount || 0;
        } else if (s.practiceId !== lynkId && !s.department) {
          const key = `${s.practiceId}`;
          if (!practiceData[key]) practiceData[key] = { practiceId: s.practiceId, name: practiceMap.get(s.practiceId) || `Practice ${s.practiceId}`, revenue: 0, claims: 0, enrolled: 0 };
          practiceData[key].revenue += s.totalRevenue || 0;
          practiceData[key].claims += s.claimCount || 0;
        }
      });
      allSnapshots.forEach(s => {
        if (s.practiceId === lynkId && s.department) {
          const key = `${s.practiceId}:${s.department}`;
          if (!practiceData[key]) practiceData[key] = { practiceId: s.practiceId, department: s.department, name: s.department, revenue: 0, claims: 0, enrolled: 0 };
          practiceData[key].enrolled += s.patientsEnrolled || 0;
        } else if (s.practiceId !== lynkId && !s.department) {
          const key = `${s.practiceId}`;
          if (!practiceData[key]) practiceData[key] = { practiceId: s.practiceId, name: practiceMap.get(s.practiceId) || `Practice ${s.practiceId}`, revenue: 0, claims: 0, enrolled: 0 };
          practiceData[key].enrolled += s.patientsEnrolled || 0;
        }
      });

      res.json(Object.values(practiceData).sort((a, b) => b.revenue - a.revenue));
    } catch (error) {
      res.status(500).json({ error: "Failed to get practice comparison" });
    }
  });

  // ============================================================
  // Dashboard
  // ============================================================

  app.get("/api/clinical/dashboard/stats", ...clinicalAuth, async (req: any, res) => {
    try {
      const userId = req.adminUser?.id;
      const practiceId = req.practiceId || null;
      const stats = await storage.getDashboardStats(userId, practiceId);
      res.json(stats);
    } catch (error) {
      console.error("Dashboard stats error:", error);
      res.status(500).json({ error: "Failed to get dashboard stats" });
    }
  });

  app.get("/api/clinical/dashboard/recent-tasks", ...clinicalAuth, async (req: any, res) => {
    try {
      const userId = req.adminUser?.id;
      const practiceId = req.practiceId || null;
      let tasks = await storage.getTasks(userId);
      if (practiceId) {
        const { patients: practicePatients } = await storage.listPatients(practiceId, undefined, 1, 100000);
        const practicePatientIds = new Set(practicePatients.map(p => p.id));
        tasks = tasks.filter(t => !t.patientId || practicePatientIds.has(t.patientId));
      }
      res.json(tasks.slice(0, 20));
    } catch (error) {
      res.status(500).json({ error: "Failed to get recent tasks" });
    }
  });

  app.get("/api/clinical/dashboard/upcoming-events", ...clinicalAuth, async (req: any, res) => {
    try {
      const userId = req.adminUser?.id;
      const practiceId = req.practiceId || null;
      const now = new Date();
      const endOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
      let events = await storage.getEvents(userId, now, endOfWeek);
      if (practiceId) {
        const { patients: practicePatients } = await storage.listPatients(practiceId, undefined, 1, 100000);
        const practicePatientIds = new Set(practicePatients.map(p => p.id));
        events = events.filter(e => !e.patientId || practicePatientIds.has(e.patientId));
      }
      res.json(events);
    } catch (error) {
      res.status(500).json({ error: "Failed to get upcoming events" });
    }
  });

  // ============================================================
  // CM Clinical Alerts
  // Returns 5 types of actionable clinical alerts for the logged-in CM's patients
  // ============================================================

  app.get("/api/clinical/dashboard/alerts", ...clinicalAuth, async (req: any, res) => {
    try {
      const userId = req.adminUser?.id;
      const practiceId = req.practiceId || null;

      // Get patients assigned to this CM
      const cmPatientsConds: any[] = [eq(patients.status, "active")];
      if (practiceId) cmPatientsConds.push(eq(patients.practiceId, practiceId));
      if (userId) cmPatientsConds.push(eq(patients.assignedCareManagerId, userId));

      const cmPatients = await db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, practiceId: patients.practiceId, enrolledAt: patients.createdAt })
        .from(patients)
        .where(and(...cmPatientsConds));

      const patientIds = cmPatients.map(p => p.id);
      if (patientIds.length === 0) return res.json({ alerts: [] });

      const patientMap: Record<number, { id: number; firstName: string; lastName: string }> = {};
      for (const p of cmPatients) patientMap[p.id] = p;

      const alerts: Array<{
        type: string;
        patientId: number;
        patientName: string;
        detail: string;
        link: string;
      }> = [];

      // 1. Elevated BP: 3+ consecutive elevated readings (systolic >= 140 or diastolic >= 90)
      const bpVitals = await db.select()
        .from(patientVitals)
        .where(and(
          inArray(patientVitals.patientId, patientIds),
          eq(patientVitals.vitalType, "blood_pressure")
        ))
        .orderBy(desc(patientVitals.recordedAt));

      const bpByPatient: Record<number, typeof bpVitals> = {};
      for (const v of bpVitals) {
        if (!bpByPatient[v.patientId]) bpByPatient[v.patientId] = [];
        bpByPatient[v.patientId].push(v);
      }

      for (const [pidStr, readings] of Object.entries(bpByPatient)) {
        const pid = parseInt(pidStr);
        const recent = readings.slice(0, 10);
        let consecutiveElevated = 0;
        for (const r of recent) {
          const sys = r.bpSystolic;
          const dia = r.bpDiastolic;
          const elevatedFromValue = r.value.match(/(\d+)\s*\/\s*(\d+)/);
          let isSysElevated = sys != null && sys >= 140;
          let isDiaElevated = dia != null && dia >= 90;
          if (!isSysElevated && !isDiaElevated && elevatedFromValue) {
            isSysElevated = parseInt(elevatedFromValue[1]) >= 140;
            isDiaElevated = parseInt(elevatedFromValue[2]) >= 90;
          }
          if (isSysElevated || isDiaElevated) {
            consecutiveElevated++;
          } else {
            break;
          }
        }
        if (consecutiveElevated >= 3) {
          const p = patientMap[pid];
          alerts.push({
            type: "elevated_bp",
            patientId: pid,
            patientName: `${p.firstName} ${p.lastName}`,
            detail: `${consecutiveElevated} consecutive elevated BP readings`,
            link: `/clinical/patients/${pid}#vitals`,
          });
        }
      }

      // 2. A1C increase since last lab
      const a1cLabs = await db.select()
        .from(patientLabResults)
        .where(and(
          inArray(patientLabResults.patientId, patientIds),
          sql`(${patientLabResults.labType} = 'a1c' OR LOWER(${patientLabResults.name}) LIKE '%a1c%' OR LOWER(${patientLabResults.name}) LIKE '%hemoglobin a1c%')`
        ))
        .orderBy(desc(patientLabResults.createdAt));

      const a1cByPatient: Record<number, typeof a1cLabs> = {};
      for (const l of a1cLabs) {
        if (!a1cByPatient[l.patientId]) a1cByPatient[l.patientId] = [];
        a1cByPatient[l.patientId].push(l);
      }

      for (const [pidStr, labs] of Object.entries(a1cByPatient)) {
        if (labs.length < 2) continue;
        const pid = parseInt(pidStr);
        const latest = labs[0];
        const prior = labs[1];
        const latestVal = latest.value ?? parseFloat(latest.conclusion?.match(/(\d+\.?\d*)/)?.[1] || "0");
        const priorVal = prior.value ?? parseFloat(prior.conclusion?.match(/(\d+\.?\d*)/)?.[1] || "0");
        if (latestVal > priorVal && priorVal > 0) {
          const p = patientMap[pid];
          alerts.push({
            type: "a1c_increase",
            patientId: pid,
            patientName: `${p.firstName} ${p.lastName}`,
            detail: `A1C increased from ${priorVal.toFixed(1)} to ${latestVal.toFixed(1)}%`,
            link: `/clinical/patients/${pid}#labs`,
          });
        }
      }

      // 3. Patient needs open 30+ days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split("T")[0];

      const openNeeds = await db.select()
        .from(patientNeeds)
        .where(and(
          inArray(patientNeeds.patientId, patientIds),
          sql`${patientNeeds.status} IN ('identified', 'in_progress')`,
          or(
            sql`${patientNeeds.identifiedDate} <= ${thirtyDaysAgoStr}`,
            and(
              isNull(patientNeeds.identifiedDate),
              lte(patientNeeds.createdAt, thirtyDaysAgo)
            )
          )
        ));

      for (const n of openNeeds) {
        const p = patientMap[n.patientId];
        if (!p) continue;
        alerts.push({
          type: "open_need",
          patientId: n.patientId,
          patientName: `${p.firstName} ${p.lastName}`,
          detail: `Need "${n.needType.replace(/_/g, " ")}" open for 30+ days`,
          link: `/clinical/patients/${n.patientId}#needs`,
        });
      }

      // 4. Pending COA actions (outcome_status = pending_action, in_progress, or pending_follow_up)
      const pendingCoas = await db.select()
        .from(clinicalOutcomeAnalyses)
        .where(and(
          inArray(clinicalOutcomeAnalyses.patientId, patientIds),
          sql`${clinicalOutcomeAnalyses.outcomeStatus} IN ('pending_action', 'in_progress', 'pending_follow_up')`
        ));

      for (const c of pendingCoas) {
        const p = patientMap[c.patientId];
        if (!p) continue;
        alerts.push({
          type: "pending_coa",
          patientId: c.patientId,
          patientName: `${p.firstName} ${p.lastName}`,
          detail: `${c.analysisType?.replace(/_/g, " ")} COA pending action`,
          link: `/clinical/patients/${c.patientId}#coa`,
        });
      }

      // 5. Medication count increased since last COA review
      // Find last COA date per patient, then check for meds added after that
      const lastCoaByPatient: Record<number, Date> = {};
      const latestCoas = await db.select({ patientId: clinicalOutcomeAnalyses.patientId, createdAt: clinicalOutcomeAnalyses.createdAt })
        .from(clinicalOutcomeAnalyses)
        .where(inArray(clinicalOutcomeAnalyses.patientId, patientIds))
        .orderBy(desc(clinicalOutcomeAnalyses.createdAt));
      for (const c of latestCoas) {
        if (!lastCoaByPatient[c.patientId] && c.createdAt) {
          lastCoaByPatient[c.patientId] = c.createdAt;
        }
      }
      const defaultReviewCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000); // 90 days ago if no COA

      const activeMeds = await db.select({ patientId: patientMedications.patientId, id: patientMedications.id, createdAt: patientMedications.createdAt })
        .from(patientMedications)
        .where(and(
          inArray(patientMedications.patientId, patientIds),
          eq(patientMedications.isActive, true)
        ));

      const medsByPatient: Record<number, typeof activeMeds> = {};
      for (const m of activeMeds) {
        if (!medsByPatient[m.patientId]) medsByPatient[m.patientId] = [];
        medsByPatient[m.patientId].push(m);
      }

      for (const [pidStr, meds] of Object.entries(medsByPatient)) {
        const pid = parseInt(pidStr);
        const reviewCutoff = lastCoaByPatient[pid] ?? defaultReviewCutoff;
        const total = meds.length;
        const added = meds.filter(m => m.createdAt && m.createdAt > reviewCutoff).length;
        if (added > 0) {
          const p = patientMap[pid];
          alerts.push({
            type: "medication_increase",
            patientId: pid,
            patientName: `${p.firstName} ${p.lastName}`,
            detail: `${added} new medication${added > 1 ? "s" : ""} added since last review (${total} active)`,
            link: `/clinical/patients/${pid}#medications`,
          });
        }
      }

      // Deduplicate: one alert per patient per type
      const seen = new Set<string>();
      const dedupedAlerts = alerts.filter(a => {
        const key = `${a.type}:${a.patientId}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      res.json({ alerts: dedupedAlerts });
    } catch (error) {
      console.error("[Dashboard Alerts]", error);
      res.status(500).json({ error: "Failed to get clinical alerts" });
    }
  });

  // ============================================================
  // Tasks CRUD (full)
  // ============================================================

  app.get("/api/clinical/tasks", ...clinicalAuth, async (req: any, res) => {
    try {
      const assignedTo = req.query.assignedTo ? parseInt(req.query.assignedTo as string) : undefined;
      const patientId = req.query.patientId ? parseInt(req.query.patientId as string) : undefined;
      const tasks = await storage.getTasks(assignedTo, patientId);
      res.json(tasks);
    } catch (error) {
      res.status(500).json({ error: "Failed to get tasks" });
    }
  });

  app.post("/api/clinical/tasks", ...clinicalAuth, async (req: any, res) => {
    try {
      const data = insertClinicalTaskSchema.parse({ ...req.body, createdBy: req.adminUser?.id || req.body.createdBy });
      const task = await storage.createTask(data);
      res.status(201).json(task);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create task" });
    }
  });

  app.put("/api/clinical/tasks/:id", ...clinicalAuth, async (req, res) => {
    try {
      const task = await storage.updateTask(parseInt(req.params.id), req.body);
      if (!task) return res.status(404).json({ error: "Task not found" });
      res.json(task);
    } catch (error) {
      res.status(500).json({ error: "Failed to update task" });
    }
  });

  app.delete("/api/clinical/tasks/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteTask(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete task" });
    }
  });

  // ============================================================
  // Calendar Events CRUD (full)
  // ============================================================

  app.get("/api/clinical/events", ...clinicalAuth, async (req: any, res) => {
    try {
      const userId = req.query.userId ? parseInt(req.query.userId as string) : undefined;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;
      const includeTc = req.query.includeTc !== "false";
      const practiceId = req.practiceId || undefined;

      const events = await storage.getEvents(userId, startDate, endDate);

      if (!includeTc) {
        return res.json(events);
      }

      const tcAppts = await storage.getTcAppointments(
        startDate?.toISOString(),
        endDate?.toISOString(),
        practiceId
      );

      const patientIds = Array.from(new Set(tcAppts.map(a => a.patientId)));
      const patientNames: Record<number, string> = {};
      for (const pid of patientIds) {
        const patient = await storage.getPatient(pid);
        if (patient) {
          patientNames[pid] = `${patient.firstName || ""} ${patient.lastName || ""}`.trim();
        }
      }

      const tcEvents = tcAppts.map(appt => ({
        id: `tc-${appt.id}`,
        title: appt.description || appt.serviceType || "TC Appointment",
        eventType: "tc_appointment",
        startTime: appt.startDate || "",
        endTime: appt.startDate || "",
        status: appt.status || "scheduled",
        outcome: null,
        notes: appt.comment || null,
        patientId: appt.patientId,
        patientName: patientNames[appt.patientId] || null,
        participantName: appt.participantName || null,
        userId: null,
        createdAt: appt.createdAt,
        source: "thoroughcare" as const,
      }));

      const localEvents = events.map(e => ({
        ...e,
        id: String(e.id),
        patientName: null as string | null,
        patientPhone: null as string | null,
        patientClinic: null as string | null,
        participantName: null as string | null,
        source: "local" as const,
      }));

      const localPatientIds = Array.from(new Set(localEvents.filter(e => e.patientId).map(e => e.patientId!)));
      const patientDetails: Record<number, { name: string; phone: string | null; practiceId: number | null }> = {};
      for (const pid of localPatientIds) {
        if (!patientNames[pid]) {
          const patient = await storage.getPatient(pid);
          if (patient) {
            patientNames[pid] = `${patient.firstName || ""} ${patient.lastName || ""}`.trim();
            patientDetails[pid] = { name: patientNames[pid], phone: patient.phone || null, practiceId: patient.practiceId };
          }
        }
      }

      const practiceNames: Record<number, string> = {};
      const practiceIdsNeeded = Array.from(new Set(Object.values(patientDetails).map(d => d.practiceId).filter(Boolean) as number[]));
      if (practiceIdsNeeded.length > 0) {
        try {
          const allPractices = await storage.getPractices();
          for (const p of allPractices) {
            if (practiceIdsNeeded.includes(p.id)) practiceNames[p.id] = p.name;
          }
        } catch {}
      }

      for (const e of localEvents) {
        if (e.patientId && patientNames[e.patientId]) {
          e.patientName = patientNames[e.patientId];
        }
        if (e.patientId && patientDetails[e.patientId]) {
          e.patientPhone = patientDetails[e.patientId].phone;
          const prid = patientDetails[e.patientId].practiceId;
          if (prid && practiceNames[prid]) e.patientClinic = practiceNames[prid];
        }
      }

      res.json([...localEvents, ...tcEvents]);
    } catch (error) {
      console.error("Failed to get events:", error);
      res.status(500).json({ error: "Failed to get events" });
    }
  });

  app.post("/api/clinical/events", ...clinicalAuth, async (req: any, res) => {
    try {
      // Admin users can assign to any staff member via assignedUserId; otherwise default to self
      const userId = req.body.assignedUserId
        ? parseInt(req.body.assignedUserId)
        : (req.adminUser?.id || req.body.userId);
      const data = insertCalendarEventSchema.parse({ ...req.body, userId });
      const event = await storage.createEvent(data);
      res.status(201).json(event);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      console.error("Create event error:", error);
      res.status(500).json({ error: "Failed to create event" });
    }
  });

  app.put("/api/clinical/events/:id", ...clinicalAuth, async (req, res) => {
    try {
      const event = await storage.updateEvent(parseInt(req.params.id), req.body);
      if (!event) return res.status(404).json({ error: "Event not found" });
      res.json(event);
    } catch (error) {
      res.status(500).json({ error: "Failed to update event" });
    }
  });

  app.delete("/api/clinical/events/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteEvent(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete event" });
    }
  });

  // ============================================================
  // Admin Calendar (all events across practices, filterable)
  // ============================================================

  app.get("/api/clinical/admin/calendar", adminAuth, async (req: any, res) => {
    try {
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;
      const practiceFilter = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const userFilter = req.query.userId ? parseInt(req.query.userId as string) : undefined;

      const allLocalEvents = await storage.getEvents(userFilter, startDate, endDate);

      const tcAppts = await storage.getTcAppointments(
        startDate?.toISOString(),
        endDate?.toISOString(),
        practiceFilter
      );

      const adminUsers = await storage.getAdminUsers();
      const userMap: Record<number, { name: string; role: string }> = {};
      for (const u of adminUsers) {
        userMap[u.id] = { name: u.name || u.email, role: u.role };
      }

      const allPatientIdsList = [
        ...allLocalEvents.filter(e => e.patientId).map(e => e.patientId!),
        ...tcAppts.map(a => a.patientId),
      ];
      const allPatientIds = Array.from(new Set(allPatientIdsList));
      const patientNames: Record<number, string> = {};
      const patientPractice: Record<number, number> = {};
      const patientPhone: Record<number, string> = {};
      const patientEmail: Record<number, string> = {};
      for (const pid of allPatientIds) {
        const patient = await storage.getPatient(pid);
        if (patient) {
          patientNames[pid] = `${patient.firstName || ""} ${patient.lastName || ""}`.trim();
          patientPractice[pid] = patient.practiceId;
          if (patient.phone) patientPhone[pid] = patient.phone;
          if (patient.email) patientEmail[pid] = patient.email;
        }
      }

      // Compute comm-risk patient IDs (no successful contact in 60+ days)
      const SUCC_OUTCOMES_CAL = ['successful_patient','successful_advocate','successful_pharmacy','successful_provider','successful_other'];
      const commRiskPatientIds = new Set<number>();
      if (allPatientIds.length > 0) {
        const callLogLatest = await db
          .select({
            patientId: callLogs.patientId,
            lastSuccess: sql<string>`MAX(CASE WHEN ${callLogs.outcome} IN ('successful_patient','successful_advocate','successful_pharmacy','successful_provider','successful_other') THEN ${callLogs.createdAt} END)`,
          })
          .from(callLogs)
          .where(inArray(callLogs.patientId, allPatientIds))
          .groupBy(callLogs.patientId);
        const nowMs = Date.now();
        for (const row of callLogLatest) {
          if (!row.lastSuccess) {
            commRiskPatientIds.add(row.patientId!);
          } else {
            const days = Math.floor((nowMs - new Date(row.lastSuccess).getTime()) / 86400000);
            if (days >= 60) commRiskPatientIds.add(row.patientId!);
          }
        }
        // Patients with no call logs at all are also comm risk
        const patientsWithCalls = new Set(callLogLatest.map(r => r.patientId));
        for (const pid of allPatientIds) {
          if (!patientsWithCalls.has(pid)) commRiskPatientIds.add(pid);
        }
      }

      let localEvents = allLocalEvents.map(e => ({
        ...e,
        id: String(e.id),
        patientName: e.patientId ? patientNames[e.patientId] || null : null,
        patientPhone: e.patientId ? patientPhone[e.patientId] || null : null,
        patientEmail: e.patientId ? patientEmail[e.patientId] || null : null,
        practiceId: e.patientId ? patientPractice[e.patientId] || null : null,
        participantName: null as string | null,
        userName: e.userId ? userMap[e.userId]?.name || null : null,
        userRole: e.userId ? userMap[e.userId]?.role || null : null,
        isCommRisk: e.patientId ? commRiskPatientIds.has(e.patientId) : false,
        source: "local" as const,
      }));

      if (practiceFilter) {
        localEvents = localEvents.filter(e => !e.practiceId || e.practiceId === practiceFilter);
      }

      let tcEvents = tcAppts.map(appt => ({
        id: `tc-${appt.id}`,
        title: appt.description || appt.serviceType || "TC Appointment",
        eventType: "tc_appointment",
        purpose: null as string | null,
        programs: null as string | null,
        startTime: appt.startDate || "",
        endTime: appt.startDate || "",
        status: appt.status || "scheduled",
        outcome: null as string | null,
        notes: appt.comment || null,
        nextCallDate: null as string | null,
        patientId: appt.patientId,
        patientName: patientNames[appt.patientId] || null,
        patientPhone: patientPhone[appt.patientId] || null,
        patientEmail: patientEmail[appt.patientId] || null,
        practiceId: appt.practiceId,
        participantName: appt.participantName || null,
        userId: null,
        userName: null as string | null,
        userRole: null as string | null,
        isCommRisk: appt.patientId ? commRiskPatientIds.has(appt.patientId) : false,
        createdAt: appt.createdAt,
        source: "thoroughcare" as const,
      }));

      // When filtering by staff, find patients they have time logs for in ThoroughCare
      if (userFilter) {
        const filterUserName = userMap[userFilter]?.name?.toLowerCase().trim();
        // ThoroughCare appointments do not include staff assignment data — the participant
        // field is null in all records. There is no reliable way to determine which staff
        // member a TC appointment belongs to, so TC events are excluded when filtering by staff.
        tcEvents = [];
      }

      res.json([...localEvents, ...tcEvents]);
    } catch (error) {
      console.error("Failed to get admin calendar events:", error);
      res.status(500).json({ error: "Failed to get calendar events" });
    }
  });

  app.post("/api/clinical/admin/calendar/sync-tc", adminAuth, async (req: any, res) => {
    try {
      console.log("[TC Calendar Sync] Starting per-patient appointment sync from ThoroughCare...");

      const activePatients = await db.select({
        id: patients.id,
        thoroughcareId: patients.thoroughcareId,
        practiceId: patients.practiceId,
      }).from(patients).where(
        and(
          sql`${patients.thoroughcareId} IS NOT NULL`,
          eq(patients.status, "active")
        )
      );

      if (activePatients.length === 0) {
        return res.json({ synced: 0, patientsProcessed: 0, total: 0, message: "No active patients with ThoroughCare IDs found" });
      }

      console.log(`[TC Calendar Sync] Fetching appointments for ${activePatients.length} active patients...`);

      let totalFetched = 0;
      let synced = 0;
      let errors = 0;
      const allRecords: any[] = [];

      const CONCURRENCY = 2;
      const DELAY_BETWEEN_BATCHES = 500;
      for (let i = 0; i < activePatients.length; i += CONCURRENCY) {
        const batch = activePatients.slice(i, i + CONCURRENCY);
        const results = await Promise.allSettled(
          batch.map(async (p) => {
            const appts = await fetchAppointmentsForPatient(p.thoroughcareId!);
            return { patient: p, appts };
          })
        );

        for (const result of results) {
          if (result.status === "fulfilled") {
            const { patient, appts } = result.value;
            totalFetched += appts.length;
            for (const appt of appts) {
              allRecords.push({
                patientId: patient.id,
                practiceId: patient.practiceId,
                tcAppointmentId: appt.id,
                status: appt.status,
                serviceType: appt.serviceType,
                startDate: appt.startDate,
                description: appt.description,
                comment: appt.comment,
                participantName: appt.participantName,
                participantRole: appt.participantRole,
                lastUpdated: appt.lastUpdated,
              });
            }
          } else {
            errors++;
          }
        }

        if (i + CONCURRENCY < activePatients.length) {
          await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES));
        }

        if ((i + CONCURRENCY) % 50 === 0) {
          console.log(`[TC Calendar Sync] Progress: ${Math.min(i + CONCURRENCY, activePatients.length)}/${activePatients.length} patients processed, ${totalFetched} appointments found`);
        }
      }

      if (totalFetched === 0 && errors === activePatients.length) {
        console.error("[TC Calendar Sync] All patient fetches failed - preserving existing data");
        return res.status(502).json({ error: "Failed to fetch appointments from ThoroughCare. Existing data preserved." });
      }

      await db.delete(tcAppointments);

      const INSERT_BATCH = 100;
      for (let i = 0; i < allRecords.length; i += INSERT_BATCH) {
        const insertBatch = allRecords.slice(i, i + INSERT_BATCH);
        await db.insert(tcAppointments).values(insertBatch);
        synced += insertBatch.length;
      }

      console.log(`[TC Calendar Sync] Complete: ${synced} appointments synced from ${activePatients.length} active patients (${errors} errors)`);
      res.json({ synced, patientsProcessed: activePatients.length, errors, total: totalFetched });
    } catch (error: any) {
      console.error("[TC Calendar Sync] Error:", error.message);
      res.status(500).json({ error: "Failed to sync calendar from ThoroughCare" });
    }
  });

  // ============================================================
  // Care Plan Templates
  // ============================================================

  app.get("/api/clinical/templates", ...clinicalAuth, async (req, res) => {
    try {
      const programType = req.query.programType as string | undefined;
      const templates = await storage.getCarePlanTemplates(programType);
      res.json(templates);
    } catch (error) {
      res.status(500).json({ error: "Failed to get templates" });
    }
  });

  app.get("/api/clinical/templates/:id", ...clinicalAuth, async (req, res) => {
    try {
      const template = await storage.getCarePlanTemplate(parseInt(req.params.id));
      if (!template) return res.status(404).json({ error: "Template not found" });
      const items = await storage.getCarePlanTemplateItems(template.id);
      res.json({ ...template, items });
    } catch (error) {
      res.status(500).json({ error: "Failed to get template" });
    }
  });

  app.post("/api/clinical/templates", ...clinicalAuth, requirePermission(Permission.MANAGE_TEMPLATES), async (req: any, res) => {
    try {
      const { items, ...templateData } = req.body;
      const data = insertCarePlanTemplateSchema.parse({ ...templateData, createdBy: req.adminUser?.id || templateData.createdBy });
      const template = await storage.createCarePlanTemplate(data);
      if (items && Array.isArray(items)) {
        for (const item of items) {
          await storage.createCarePlanTemplateItem({ ...item, templateId: template.id });
        }
      }
      const savedItems = await storage.getCarePlanTemplateItems(template.id);
      res.status(201).json({ ...template, items: savedItems });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      console.error("Create template error:", error);
      res.status(500).json({ error: "Failed to create template" });
    }
  });

  app.put("/api/clinical/templates/:id", ...clinicalAuth, requirePermission(Permission.MANAGE_TEMPLATES), async (req, res) => {
    try {
      const { items, ...updates } = req.body;
      const template = await storage.updateCarePlanTemplate(parseInt(req.params.id), updates);
      if (!template) return res.status(404).json({ error: "Template not found" });
      res.json(template);
    } catch (error) {
      res.status(500).json({ error: "Failed to update template" });
    }
  });

  app.delete("/api/clinical/templates/:id", ...clinicalAuth, requirePermission(Permission.MANAGE_TEMPLATES), async (req, res) => {
    try {
      await storage.deleteCarePlanTemplate(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete template" });
    }
  });

  app.post("/api/clinical/templates/:id/items", ...clinicalAuth, requirePermission(Permission.MANAGE_TEMPLATES), async (req, res) => {
    try {
      const data = insertCarePlanTemplateItemSchema.parse({ ...req.body, templateId: parseInt(req.params.id) });
      const item = await storage.createCarePlanTemplateItem(data);
      res.status(201).json(item);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create template item" });
    }
  });

  app.delete("/api/clinical/template-items/:id", ...clinicalAuth, requirePermission(Permission.MANAGE_TEMPLATES), async (req, res) => {
    try {
      await storage.deleteCarePlanTemplateItem(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete template item" });
    }
  });

  app.post("/api/clinical/templates/:id/apply", ...clinicalAuth, async (req, res) => {
    try {
      const templateId = parseInt(req.params.id);
      const { patientId, enrollmentId } = req.body;
      if (!patientId || !enrollmentId) return res.status(400).json({ error: "patientId and enrollmentId required" });

      const template = await storage.getCarePlanTemplate(templateId);
      if (!template) return res.status(404).json({ error: "Template not found" });

      const items = await storage.getCarePlanTemplateItems(templateId);
      const carePlan = await storage.createCarePlan({
        patientId,
        enrollmentId,
        title: template.name,
        status: "active",
      });

      for (const item of items) {
        await storage.createCarePlanItem({
          carePlanId: carePlan.id,
          itemType: item.itemType,
          description: item.description,
          status: "active",
        });
      }

      const planItems = await storage.getCarePlanItems(carePlan.id);
      res.status(201).json({ ...carePlan, items: planItems });
    } catch (error) {
      console.error("Apply template error:", error);
      res.status(500).json({ error: "Failed to apply template" });
    }
  });

  app.get("/api/admin/trends/enrollments", adminAuth, async (req, res) => {
    try {
      const months = parseInt(req.query.months as string) || 12;
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const department = req.query.department as string | undefined;
      const lynkId = await getLynkPracticeId();
      const now = new Date();
      const MONTH_ABBREVS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const series: Array<{ month: string; year: number; enrolled: number; inactive: number }> = [];

      for (let i = months - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const month = MONTH_ABBREVS[d.getMonth()];
        const year = d.getFullYear();
        const snapshots = await storage.getAggregatedSnapshots(month, year);
        const filtered = filterProgramSnapshots(snapshots, practiceId, department, lynkId);
        const enrolled = filtered.reduce((sum, s) => sum + (s.patientsEnrolled || 0), 0);
        const inactive = filtered.reduce((sum, s) => sum + (s.inactive || 0), 0);
        series.push({ month, year, enrolled, inactive });
      }

      res.json(series);
    } catch (error) {
      res.status(500).json({ error: "Failed to get enrollment trends" });
    }
  });

  // ============================================================
  // Poor Engagement Forms
  // ============================================================

  app.post("/api/clinical/forms/poor-engagement", ...clinicalAuth, async (req, res) => {
    try {
      const parsed = insertPoorEngagementFormSchema.parse({
        ...req.body,
        status: "pending",
        submittedBy: (req as any).adminUser?.id,
      });
      const form = await storage.createPoorEngagementForm(parsed);
      res.status(201).json(form);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Validation failed", details: error.errors });
      }
      console.error("Error submitting poor engagement form:", error);
      res.status(500).json({ error: "Failed to submit form" });
    }
  });

  app.get("/api/clinical/forms/poor-engagement", ...clinicalAuth, async (req, res) => {
    try {
      const status = req.query.status as string | undefined;
      const forms = await storage.listPoorEngagementForms(status);
      res.json(forms);
    } catch (error) {
      console.error("Error listing poor engagement forms:", error);
      res.status(500).json({ error: "Failed to list forms" });
    }
  });

  app.patch("/api/clinical/forms/poor-engagement/:id", ...clinicalAuth, requirePermission(Permission.MANAGE_FORMS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { status, reviewNotes } = req.body;
      if (!status || !["approved", "rejected"].includes(status)) {
        return res.status(400).json({ error: "Status must be 'approved' or 'rejected'" });
      }
      const reviewerId = (req as any).adminUser?.id;
      const updated = await storage.updatePoorEngagementFormStatus(id, status, reviewerId, reviewNotes);
      if (!updated) return res.status(404).json({ error: "Form not found" });
      res.json(updated);
    } catch (error) {
      console.error("Error updating poor engagement form:", error);
      res.status(500).json({ error: "Failed to update form" });
    }
  });

  // ============================================================
  // Billing Evaluation Forms
  // ============================================================

  app.post("/api/clinical/forms/billing-evaluation", ...clinicalAuth, async (req, res) => {
    try {
      const parsed = insertBillingEvaluationFormSchema.parse({
        ...req.body,
        status: "pending",
        submittedBy: (req as any).adminUser?.id,
      });
      const form = await storage.createBillingEvaluationForm(parsed);
      res.status(201).json(form);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Validation failed", details: error.errors });
      }
      console.error("Error submitting billing evaluation form:", error);
      res.status(500).json({ error: "Failed to submit form" });
    }
  });

  app.get("/api/clinical/forms/billing-evaluation", ...clinicalAuth, async (req, res) => {
    try {
      const status = req.query.status as string | undefined;
      const forms = await storage.listBillingEvaluationForms(status);
      res.json(forms);
    } catch (error) {
      console.error("Error listing billing evaluation forms:", error);
      res.status(500).json({ error: "Failed to list forms" });
    }
  });

  app.patch("/api/clinical/forms/billing-evaluation/:id", ...clinicalAuth, requirePermission(Permission.MANAGE_FORMS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { status, reviewNotes } = req.body;
      if (!status || !["approved", "rejected"].includes(status)) {
        return res.status(400).json({ error: "Status must be 'approved' or 'rejected'" });
      }
      const reviewerId = (req as any).adminUser?.id;
      const updated = await storage.updateBillingEvaluationFormStatus(id, status, reviewerId, reviewNotes);
      if (!updated) return res.status(404).json({ error: "Form not found" });
      res.json(updated);
    } catch (error) {
      console.error("Error updating billing evaluation form:", error);
      res.status(500).json({ error: "Failed to update form" });
    }
  });

  app.patch("/api/clinical/patients/:id/status", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const { status, inactiveReason, inactiveReasonDetail, unenrolledReason, holdReason, outreachNote } = req.body;
      const validStatuses = ["active", "eligible", "inactive", "unenrolled", "prn", "declined", "considering", "revoked", "failed_contact"];
      if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({ error: "Invalid status" });
      }
      const updateData: any = { status };
      if (status === "inactive") {
        updateData.holdReason = holdReason || null;
        updateData.inactiveReason = inactiveReason || null;
        updateData.inactiveReasonDetail = inactiveReasonDetail || null;
        updateData.inactiveAt = new Date();
        updateData.unenrolledReason = null;
        updateData.unenrolledAt = null;
      } else if (status === "unenrolled") {
        updateData.unenrolledReason = unenrolledReason || null;
        updateData.unenrolledAt = new Date();
        updateData.holdReason = null;
        updateData.inactiveReason = null;
        updateData.inactiveReasonDetail = null;
        updateData.inactiveAt = null;
      } else {
        updateData.holdReason = null;
        updateData.inactiveReason = null;
        updateData.inactiveReasonDetail = null;
        updateData.inactiveAt = null;
        updateData.unenrolledReason = null;
        updateData.unenrolledAt = null;
      }
      const updated = await storage.updatePatient(patientId, updateData);
      if (!updated) return res.status(404).json({ error: "Patient not found" });
      res.json(updated);
    } catch (error) {
      console.error("Error updating patient status:", error);
      res.status(500).json({ error: "Failed to update patient status" });
    }
  });

  app.get("/api/clinical/patients/:id/call-logs", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const logs = await storage.getCallLogs(patientId);
      res.json(logs);
    } catch (error) {
      res.status(500).json({ error: "Failed to get call logs" });
    }
  });

  app.post("/api/clinical/patients/:id/call-logs", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const userId = (req as any).adminUser?.id;
      const practiceId = (req as any).practiceId;
      const data = insertCallLogSchema.parse({
        ...req.body,
        patientId,
        userId: userId || 0,
        practiceId: practiceId || req.body.practiceId || 0,
      });
      const log = await storage.createCallLog(data);
      res.json(log);
    } catch (error) {
      console.error("Error creating call log:", error);
      res.status(500).json({ error: "Failed to create call log" });
    }
  });

  // ─── SDOH Assessment Routes ─────────────────────────────────────────────────
  app.get("/api/clinical/patients/:id/sdoh", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const assessments = await storage.getSdohAssessments(patientId);
      res.json(assessments);
    } catch (error) {
      res.status(500).json({ error: "Failed to get SDOH assessments" });
    }
  });

  app.post("/api/clinical/patients/:id/sdoh", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const assessedBy = req.adminUser?.id;
      const data = insertSdohAssessmentSchema.parse({ ...req.body, patientId, assessedBy });
      const assessment = await storage.createSdohAssessment(data);
      res.status(201).json(assessment);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create SDOH assessment" });
    }
  });

  app.put("/api/clinical/sdoh/:id", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updated = await storage.updateSdohAssessment(id, req.body);
      if (!updated) return res.status(404).json({ error: "Assessment not found" });
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: "Failed to update SDOH assessment" });
    }
  });

  // ─── Risk Stratification ────────────────────────────────────────────────────
  app.post("/api/clinical/patients/:id/compute-risk", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      // Gather clinical data in parallel
      const [conditions, medications, sdohList, timeLogs, currentPatient] = await Promise.all([
        storage.getPatientConditions(patientId),
        storage.getPatientMedications(patientId),
        storage.getSdohAssessments(patientId),
        storage.getTimeLogs(patientId),
        storage.getPatient(patientId),
      ]);

      // Scoring algorithm
      let score = 1;

      // Chronic conditions: +1 each, max +5
      score += Math.min(conditions.length, 5);

      // Active medications: +0.5 each, max +3
      score += Math.min(medications.length * 0.5, 3);

      // SDOH needs intervention: +2
      const latestSdoh = sdohList[0];
      if (latestSdoh?.overallStatus === "needs_intervention") score += 2;
      // No SDOH screening on record: +1
      if (!latestSdoh) score += 1;

      // Minutes logged this month — < 20 min = +1
      const now = new Date();
      const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const minutesThisMonth = timeLogs
        .filter(t => t.serviceDate?.startsWith(monthPrefix))
        .reduce((sum, t) => sum + (t.duration || 0), 0);
      if (minutesThisMonth < 20) score += 1;

      // Clamp to 1-10
      const finalScore = Math.min(10, Math.max(1, Math.round(score)));
      const riskLevel = finalScore >= 7 ? "high" : finalScore >= 4 ? "medium" : "low";

      const [updated] = await Promise.all([
        storage.updatePatient(patientId, { riskLevel, riskScore: finalScore }),
        storage.insertScoreHistory({
          patientId,
          riskScore: finalScore,
          riskLevel,
          engagementScore: (currentPatient as any)?.engagementScore ?? null,
          computedBy: req.adminUser?.id ?? null,
        }),
      ]);
      res.json({ riskScore: finalScore, riskLevel, patient: updated });
    } catch (error) {
      console.error("Error computing risk score:", error);
      res.status(500).json({ error: "Failed to compute risk score" });
    }
  });

  // ─── Advanced Care Planning (ACP) ──────────────────────────────────────────
  app.get("/api/clinical/patients/:id/acp", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const record = await storage.getAcpRecord(patientId);
      res.json(record || null);
    } catch (error) {
      res.status(500).json({ error: "Failed to get ACP record" });
    }
  });

  app.put("/api/clinical/patients/:id/acp", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const recordedBy = req.adminUser?.id;
      const record = await storage.upsertAcpRecord(patientId, { ...req.body, recordedBy, practiceId: req.practiceId });
      res.json(record);
    } catch (error) {
      res.status(500).json({ error: "Failed to save ACP record" });
    }
  });

  // ─── Engagement Scoring ─────────────────────────────────────────────────────
  app.post("/api/clinical/patients/:id/compute-engagement", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      const [timeLogs, sdohList, enrollments, currentPatient] = await Promise.all([
        storage.getTimeLogs(patientId),
        storage.getSdohAssessments(patientId),
        storage.getEnrollments(patientId),
        storage.getPatient(patientId),
      ]);

      let score = 3; // base

      // Time logged this month (≥20 min = +2, 10-19 = +1)
      const now = new Date();
      const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const minutesThisMonth = timeLogs
        .filter(t => t.serviceDate?.startsWith(monthPrefix))
        .reduce((sum, t) => sum + (t.duration || 0), 0);
      if (minutesThisMonth >= 20) score += 2;
      else if (minutesThisMonth >= 10) score += 1;

      // SDOH screening done: +1
      if (sdohList.length > 0) score += 1;

      // Active enrollment in at least one program: +1
      const activeEnrollments = enrollments.filter((e: any) => e.status === "enrolled" || e.status === "active");
      if (activeEnrollments.length > 0) score += 1;

      // Multiple call sessions logged: +1 per 5 logs, max +2
      score += Math.min(2, Math.floor(timeLogs.length / 5));

      // Clamp to 1-10
      const finalScore = Math.min(10, Math.max(1, Math.round(score)));
      const [updated] = await Promise.all([
        storage.updatePatient(patientId, { engagementScore: finalScore }),
        storage.insertScoreHistory({
          patientId,
          engagementScore: finalScore,
          riskScore: (currentPatient as any)?.riskScore ?? null,
          riskLevel: (currentPatient as any)?.riskLevel ?? null,
          computedBy: req.adminUser?.id ?? null,
        }),
      ]);
      res.json({ engagementScore: finalScore, patient: updated });
    } catch (error) {
      console.error("Error computing engagement score:", error);
      res.status(500).json({ error: "Failed to compute engagement score" });
    }
  });

  // ─── Score History ───────────────────────────────────────────────────────────
  app.get("/api/clinical/patients/:id/score-history", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const history = await storage.getScoreHistory(patientId, 24);
      res.json(history.reverse()); // oldest-first for charting
    } catch (error) {
      res.status(500).json({ error: "Failed to get score history" });
    }
  });

  // ─── Population Health Panel ────────────────────────────────────────────────
  app.get("/api/clinical/population-health", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const programType = req.query.programType as string | undefined;

      // All active patients
      const { patients: activePatients } = await storage.listPatients(practiceId, undefined, 1, 1000, "active");

      // Risk distribution
      const riskDist = { high: 0, medium: 0, low: 0, none: 0 };
      for (const p of activePatients) {
        const lvl = (p as any).riskLevel || "low";
        if (lvl === "high") riskDist.high++;
        else if (lvl === "medium") riskDist.medium++;
        else riskDist.low++;
      }

      // SDOH screening rate
      let sdohScreened = 0;
      let sdohNeedsIntervention = 0;
      for (const p of activePatients) {
        const sdoh = await storage.getLatestSdohAssessment(p.id);
        if (sdoh) {
          sdohScreened++;
          if (sdoh.overallStatus === "needs_intervention") sdohNeedsIntervention++;
        }
      }
      const sdohScreeningRate = activePatients.length > 0
        ? Math.round((sdohScreened / activePatients.length) * 100)
        : 0;

      // Average risk score + engagement score
      const riskScores = activePatients.map((p: any) => p.riskScore).filter((s: any) => s != null);
      const avgRiskScore = riskScores.length > 0
        ? Math.round((riskScores.reduce((a: number, b: number) => a + b, 0) / riskScores.length) * 10) / 10
        : null;

      const engagementScores = activePatients.map((p: any) => p.engagementScore).filter((s: any) => s != null);
      const avgEngagementScore = engagementScores.length > 0
        ? Math.round((engagementScores.reduce((a: number, b: number) => a + b, 0) / engagementScores.length) * 10) / 10
        : null;

      // Consent completion rate
      const consentObtained = activePatients.filter((p: any) => p.consentStatus === "obtained").length;
      const consentRate = activePatients.length > 0
        ? Math.round((consentObtained / activePatients.length) * 100)
        : 0;

      // Top patients by risk score — include active program types
      const topRiskRaw = [...activePatients]
        .filter((p: any) => p.riskScore != null)
        .sort((a: any, b: any) => (b.riskScore || 0) - (a.riskScore || 0))
        .slice(0, 10);

      const topRiskPatients: {
        id: number;
        firstName: string;
        lastName: string;
        mrn: string;
        riskScore: number | null;
        riskLevel: string;
        engagementScore: number | null;
        careManagerId: number | null;
        careManagerName: string | null;
        location: string | null;
        programTypes: string[];
      }[] = [];
      for (const p of topRiskRaw) {
        const enrollments = await storage.getEnrollments(p.id);
        const activePrograms = (enrollments || [])
          .filter((e: any) => e.status === "active")
          .map((e: any) => e.programType);
        let careManagerName: string | null = null;
        if (p.assignedCareManagerId) {
          const cm = await storage.getAdminUserById(p.assignedCareManagerId);
          careManagerName = cm?.name ?? null;
        }
        topRiskPatients.push({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          mrn: p.mrn,
          riskScore: p.riskScore,
          riskLevel: p.riskLevel || "low",
          engagementScore: p.engagementScore,
          careManagerId: p.assignedCareManagerId ?? null,
          careManagerName,
          location: p.location ?? null,
          programTypes: [...new Set(activePrograms)],
        });
      }

      res.json({
        totalActivePatients: activePatients.length,
        highRiskCount: riskDist.high,
        mediumRiskCount: riskDist.medium,
        lowRiskCount: riskDist.low,
        sdohScreeningRate,
        avgRiskScore,
        avgEngagementScore,
        consentRate,
        topRiskPatients,
      });
    } catch (error) {
      console.error("Population health error:", error);
      res.status(500).json({ error: "Failed to get population health data" });
    }
  });

  // ─── Revenue Projections ─────────────────────────────────────────────────────
  const CPT_RATES: Record<string, { code: string; label: string; rate: number }> = {
    ccm_20: { code: "99490", label: "CCM 20 min", rate: 6200 },
    ccm_40: { code: "99439", label: "CCM +20 min", rate: 4700 },
    complex_60: { code: "99487", label: "Complex CCM 60 min", rate: 13000 },
    complex_90: { code: "99489", label: "Complex CCM +30 min", rate: 11200 },
    rpm_20: { code: "99457", label: "RPM 20 min", rate: 5100 },
    rpm_40: { code: "99458", label: "RPM +20 min", rate: 4200 },
    rpm_device: { code: "99454", label: "RPM device (16+ days)", rate: 5500 },
  };

  app.get("/api/clinical/revenue-projections", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);

      // Fetch billing provider type for NP reimbursement modifier (85% vs 100%)
      let npMultiplier = 1.0;
      if (practiceId) {
        const [cp] = await db.select({ billingProviderType: clinicProfiles.billingProviderType })
          .from(clinicProfiles).where(eq(clinicProfiles.practiceId, practiceId));
        if (cp?.billingProviderType === "NP") npMultiplier = 0.85;
      }

      const { patients: activePatients } = await storage.listPatients(practiceId, undefined, 1, 1000, "active");

      if (activePatients.length === 0) {
        return res.json({ totalActivePatients: 0, totalBillablePatients: 0, totalProjectedRevenue: 0, byProgram: {}, byCode: {}, patients: [] });
      }

      const TC_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const now = new Date();
      const currentMonthAbbrev = TC_MONTHS[now.getMonth()];
      const currentYear = now.getFullYear();
      const startOfMonthStr = `${currentYear}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
      const patientIds = activePatients.map(p => p.id);

      // Batch fetch: enrollments, TC time logs, internal time logs
      const [allEnrollments, tcLogs, internalLogs] = await Promise.all([
        db.select({ patientId: programEnrollments.patientId, programType: programEnrollments.programType })
          .from(programEnrollments)
          .where(and(inArray(programEnrollments.patientId, patientIds), eq(programEnrollments.status, "enrolled"))),
        db.select({ patientTcId: tcStaffTimeLogs.patientTcId, totalMinutes: sum(tcStaffTimeLogs.minutes) })
          .from(tcStaffTimeLogs)
          .where(and(
            eq(tcStaffTimeLogs.month, currentMonthAbbrev),
            eq(tcStaffTimeLogs.year, currentYear),
            practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : sql`1=1`,
            isNotNull(tcStaffTimeLogs.patientTcId),
          ))
          .groupBy(tcStaffTimeLogs.patientTcId),
        db.select({ patientId: timeLogs.patientId, totalSeconds: sum(timeLogs.durationSeconds) })
          .from(timeLogs)
          .where(and(inArray(timeLogs.patientId, patientIds), gte(timeLogs.logDate, startOfMonthStr)))
          .groupBy(timeLogs.patientId),
      ]);

      // Build lookup maps
      const enrollmentsByPatient = new Map<number, string[]>();
      for (const e of allEnrollments) {
        if (!enrollmentsByPatient.has(e.patientId)) enrollmentsByPatient.set(e.patientId, []);
        enrollmentsByPatient.get(e.patientId)!.push(e.programType);
      }
      const tcMinutesByTcId = new Map<string, number>();
      for (const l of tcLogs) {
        if (l.patientTcId) tcMinutesByTcId.set(l.patientTcId, Number(l.totalMinutes ?? 0));
      }
      const internalMinutesByPatient = new Map<number, number>();
      for (const l of internalLogs) {
        internalMinutesByPatient.set(l.patientId, Math.floor(Number(l.totalSeconds ?? 0) / 60));
      }

      let totalProjected = 0;
      let totalBillable = 0;
      const byProgram: Record<string, number> = {};
      const byCode: Record<string, { count: number; revenue: number }> = {};
      const patientProjections: Array<{
        patientId: number; patientName: string; mrn: string | null;
        programs: string[]; minutesThisMonth: number;
        qualifiedCodes: Array<{ code: string; label: string; rate: number }>;
        projectedRevenue: number;
      }> = [];

      for (const p of activePatients) {
        const programs = enrollmentsByPatient.get(p.id) ?? [];
        const tcMinutes = p.thoroughcareId ? (tcMinutesByTcId.get(p.thoroughcareId) ?? 0) : 0;
        const internalMinutes = internalMinutesByPatient.get(p.id) ?? 0;
        const minutes = tcMinutes + internalMinutes;

        const codes: Array<{ code: string; label: string; rate: number }> = [];
        for (const prog of programs) {
          if (["CCM", "PCM", "BHI", "APCM"].includes(prog)) {
            if (minutes >= 20) codes.push(CPT_RATES.ccm_20);
            if (minutes >= 40) codes.push(CPT_RATES.ccm_40);
          }
          if (["RPM", "RTM"].includes(prog)) {
            if (minutes >= 20) codes.push(CPT_RATES.rpm_20);
            if (minutes >= 40) codes.push(CPT_RATES.rpm_40);
            codes.push(CPT_RATES.rpm_device);
          }
        }

        const patientRevenue = codes.reduce((s, c) => s + Math.round(c.rate * npMultiplier), 0);
        if (codes.length > 0) totalBillable++;
        totalProjected += patientRevenue;
        for (const prog of programs) byProgram[prog] = (byProgram[prog] || 0) + patientRevenue;
        for (const c of codes) {
          if (!byCode[c.code]) byCode[c.code] = { count: 0, revenue: 0 };
          byCode[c.code].count++;
          byCode[c.code].revenue += Math.round(c.rate * npMultiplier);
        }
        patientProjections.push({
          patientId: p.id,
          patientName: `${p.lastName}, ${p.firstName}`,
          mrn: p.mrn ?? null,
          programs,
          minutesThisMonth: minutes,
          qualifiedCodes: codes.map(c => ({ ...c, rate: Math.round(c.rate * npMultiplier) })),
          projectedRevenue: patientRevenue,
        });
      }

      patientProjections.sort((a, b) => b.projectedRevenue - a.projectedRevenue);

      res.json({
        totalActivePatients: activePatients.length,
        totalBillablePatients: totalBillable,
        totalProjectedRevenue: totalProjected,
        npMultiplier,
        byProgram,
        byCode,
        patients: patientProjections.slice(0, 50),
      });
    } catch (error) {
      console.error("Revenue projections error:", error);
      res.status(500).json({ error: "Failed to compute revenue projections" });
    }
  });

  app.get("/api/clinical/threshold-alerts", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const monthYear = req.query.monthYear as string || new Date().toISOString().slice(0, 7);
      const alerts = await storage.getThresholdAlerts(practiceId, monthYear);
      res.json(alerts);
    } catch (error) {
      res.status(500).json({ error: "Failed to get threshold alerts" });
    }
  });

  // ============================================================
  // Clinical Referrals
  // ============================================================

  app.get("/api/clinical/patients/:id/referrals", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const referrals = await storage.getReferrals(patientId);
      res.json(referrals);
    } catch (error) {
      res.status(500).json({ error: "Failed to get referrals" });
    }
  });

  app.post("/api/clinical/patients/:id/referrals", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const practiceId = getRequestPracticeId(req);
      const data = insertClinicalReferralSchema.parse({ ...req.body, patientId, practiceId });
      const referral = await storage.createReferral(data);
      res.status(201).json(referral);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create referral" });
    }
  });

  app.put("/api/clinical/referrals/:id", ...clinicalAuth, async (req, res) => {
    try {
      const referral = await storage.updateReferral(parseInt(req.params.id), req.body);
      if (!referral) return res.status(404).json({ error: "Referral not found" });
      res.json(referral);
    } catch (error) {
      res.status(500).json({ error: "Failed to update referral" });
    }
  });

  app.delete("/api/clinical/referrals/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteReferral(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete referral" });
    }
  });

  // ============================================================
  // RPM Threshold Configs
  // ============================================================

  app.get("/api/clinical/patients/:id/rpm-thresholds", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const configs = await storage.getRpmThresholdConfigs(patientId);
      res.json(configs);
    } catch (error) {
      res.status(500).json({ error: "Failed to get RPM thresholds" });
    }
  });

  app.post("/api/clinical/patients/:id/rpm-thresholds", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const practiceId = getRequestPracticeId(req);
      const data = insertRpmThresholdConfigSchema.parse({ ...req.body, patientId, practiceId, createdBy: req.adminUser?.id });
      const config = await storage.createRpmThresholdConfig(data);
      res.status(201).json(config);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create RPM threshold" });
    }
  });

  app.put("/api/clinical/rpm-thresholds/:id", ...clinicalAuth, async (req, res) => {
    try {
      const config = await storage.updateRpmThresholdConfig(parseInt(req.params.id), req.body);
      if (!config) return res.status(404).json({ error: "RPM threshold not found" });
      res.json(config);
    } catch (error) {
      res.status(500).json({ error: "Failed to update RPM threshold" });
    }
  });

  app.delete("/api/clinical/rpm-thresholds/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteRpmThresholdConfig(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete RPM threshold" });
    }
  });

  // RPM Threshold Alerts
  app.get("/api/clinical/rpm-alerts", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const patientId = req.query.patientId ? parseInt(req.query.patientId as string) : undefined;
      const alerts = await storage.getRpmThresholdAlerts(patientId, practiceId);
      res.json(alerts);
    } catch (error) {
      res.status(500).json({ error: "Failed to get RPM alerts" });
    }
  });

  app.post("/api/clinical/rpm-alerts/:id/dismiss", ...clinicalAuth, async (req, res) => {
    try {
      await storage.dismissRpmThresholdAlert(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to dismiss RPM alert" });
    }
  });

  // ============================================================
  // Care Plan Export (HTML for PDF printing)
  // ============================================================

  app.get("/api/clinical/care-plans/:id/export", ...clinicalAuth, async (req, res) => {
    try {
      const plan = await storage.getCarePlan(parseInt(req.params.id));
      if (!plan) return res.status(404).json({ error: "Care plan not found" });
      const items = await storage.getCarePlanItems(plan.id);
      const patient = await storage.getPatient(plan.patientId);
      if (!patient) return res.status(404).json({ error: "Patient not found" });

      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Care Plan - ${patient.lastName}, ${patient.firstName}</title>
<style>body{font-family:Arial,sans-serif;max-width:800px;margin:0 auto;padding:20px;color:#333}
h1{color:#1e3a5f;border-bottom:2px solid #d4a017;padding-bottom:8px}
h2{color:#1e3a5f;margin-top:24px}
table{width:100%;border-collapse:collapse;margin:12px 0}
th,td{border:1px solid #ddd;padding:8px;text-align:left;font-size:13px}
th{background:#f8f9fa;font-weight:600}
.meta{color:#666;font-size:13px;margin:4px 0}
.badge{display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600}
.active{background:#dcfce7;color:#166534}.completed{background:#dbeafe;color:#1e40af}
.footer{margin-top:40px;border-top:1px solid #eee;padding-top:12px;font-size:11px;color:#999}
@media print{body{padding:0}}</style></head><body>
<h1>Care Plan</h1>
<p class="meta"><strong>Patient:</strong> ${patient.lastName}, ${patient.firstName} ${patient.dateOfBirth ? `| DOB: ${patient.dateOfBirth}` : ""} ${patient.mrn ? `| MRN: ${patient.mrn}` : ""}</p>
<p class="meta"><strong>Plan:</strong> ${plan.title || "Untitled"} | <strong>Status:</strong> <span class="badge ${plan.status}">${plan.status}</span></p>
<p class="meta"><strong>Created:</strong> ${plan.createdAt ? new Date(plan.createdAt).toLocaleDateString() : "—"}</p>
${items.length > 0 ? `<h2>Care Plan Items</h2>
<table><thead><tr><th>Item</th><th>Type</th><th>Status</th><th>Due Date</th><th>Notes</th></tr></thead>
<tbody>${items.map(i => `<tr><td>${i.title || ""}</td><td>${i.type || ""}</td><td><span class="badge ${i.status}">${i.status || ""}</span></td><td>${i.dueDate || "—"}</td><td>${i.notes || ""}</td></tr>`).join("")}</tbody></table>` : "<p>No care plan items defined.</p>"}
<div class="footer"><p>Generated by Lynk Health on ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}</p>
<p>This document is for clinical use only and contains protected health information.</p></div></body></html>`;

      res.setHeader("Content-Type", "text/html");
      res.send(html);
    } catch (error) {
      res.status(500).json({ error: "Failed to export care plan" });
    }
  });

  app.patch("/api/clinical/threshold-alerts/:id/dismiss", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const alert = await storage.dismissThresholdAlert(id);
      res.json(alert);
    } catch (error) {
      res.status(500).json({ error: "Failed to dismiss alert" });
    }
  });

  app.get("/api/clinical/patient-status-counts", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const counts = await storage.getPatientStatusCounts(practiceId);
      res.json(counts);
    } catch (error) {
      res.status(500).json({ error: "Failed to get status counts" });
    }
  });

  app.get("/api/clinical/staffing-scorecard", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const monthYear = req.query.monthYear as string || new Date().toISOString().slice(0, 7);
      const scorecard = await storage.getStaffingScorecard(practiceId, monthYear);
      res.json(scorecard);
    } catch (error) {
      res.status(500).json({ error: "Failed to get staffing scorecard" });
    }
  });

  // ============================================================
  // Analytics & Reporting Endpoints
  // ============================================================

  app.get("/api/admin/analytics/staff-productivity", adminAuth, async (req, res) => {
    try {
      const { month, year, practiceId, department } = req.query;
      const m = (month as string) || "JAN";
      const y = parseInt(year as string) || new Date().getFullYear();
      const conditions: any[] = [sql`month = ${m}`, sql`year = ${y}`];
      if (practiceId && practiceId !== "all") conditions.push(sql`practice_id = ${parseInt(practiceId as string)}`);
      if (department && department !== "all") conditions.push(sql`department = ${department}`);
      const where = sql.join(conditions, sql` AND `);

      const [programResult, staffResult, totalResult] = await Promise.all([
        db.execute(sql`
          SELECT 
            staff_tc_id,
            staff_name,
            staff_role,
            program_type,
            SUM(minutes) as total_minutes,
            COUNT(DISTINCT patient_tc_id) as patient_count,
            COUNT(*) as log_count
          FROM tc_staff_time_logs
          WHERE ${where}
          GROUP BY staff_tc_id, staff_name, staff_role, program_type
          ORDER BY total_minutes DESC
        `),
        db.execute(sql`
          SELECT 
            staff_tc_id,
            COUNT(DISTINCT patient_tc_id) as distinct_patient_count
          FROM tc_staff_time_logs
          WHERE ${where}
          GROUP BY staff_tc_id
        `),
        db.execute(sql`
          SELECT COUNT(DISTINCT patient_tc_id) as total_unique_patients
          FROM tc_staff_time_logs
          WHERE ${where}
        `),
      ]);
      const staffPatients = new Map<string, number>();
      for (const row of staffResult.rows as any[]) {
        staffPatients.set(row.staff_tc_id, Number(row.distinct_patient_count));
      }
      const totalUniquePatients = Number((totalResult.rows as any[])[0]?.total_unique_patients || 0);
      res.json({ programRows: programResult.rows, staffPatients: Object.fromEntries(staffPatients), totalUniquePatients });
    } catch (error) {
      console.error("[Analytics] Staff productivity error:", error);
      res.status(500).json({ error: "Failed to get staff productivity" });
    }
  });

  app.get("/api/admin/analytics/staff-trends", adminAuth, async (req, res) => {
    try {
      const months = parseInt(req.query.months as string) || 6;
      const { practiceId, department } = req.query;
      const conditions: any[] = [];
      if (practiceId && practiceId !== "all") conditions.push(sql`practice_id = ${parseInt(practiceId as string)}`);
      if (department && department !== "all") conditions.push(sql`department = ${department}`);

      const now = new Date();
      const MONTHS_ARR = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const monthFilters: any[] = [];
      for (let i = 0; i < months; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        monthFilters.push(sql`(month = ${MONTHS_ARR[d.getMonth()]} AND year = ${d.getFullYear()})`);
      }
      if (monthFilters.length > 0) conditions.push(sql`(${sql.join(monthFilters, sql` OR `)})`);
      const where = conditions.length > 0 ? sql.join(conditions, sql` AND `) : sql`1=1`;

      const result = await db.execute(sql`
        SELECT 
          staff_name,
          month,
          year,
          SUM(minutes) as total_minutes,
          COUNT(DISTINCT patient_tc_id) as patient_count,
          COUNT(DISTINCT program_type) as program_count
        FROM tc_staff_time_logs
        WHERE ${where}
        GROUP BY staff_name, month, year
        ORDER BY year, month
      `);
      res.json(result.rows);
    } catch (error) {
      console.error("[Analytics] Staff trends error:", error);
      res.status(500).json({ error: "Failed to get staff trends" });
    }
  });

  app.get("/api/admin/analytics/patient-engagement", adminAuth, async (req, res) => {
    try {
      const { month, year, practiceId, department } = req.query;
      const m = (month as string) || "JAN";
      const y = parseInt(year as string) || new Date().getFullYear();
      const conditions: any[] = [sql`t.month = ${m}`, sql`t.year = ${y}`];
      if (practiceId && practiceId !== "all") conditions.push(sql`t.practice_id = ${parseInt(practiceId as string)}`);
      if (department && department !== "all") conditions.push(sql`t.department = ${department}`);
      const where = sql.join(conditions, sql` AND `);

      const result = await db.execute(sql`
        SELECT 
          t.patient_tc_id,
          t.program_type,
          SUM(t.minutes) as total_minutes,
          COUNT(*) as log_count,
          COUNT(DISTINCT t.staff_tc_id) as staff_count
        FROM tc_staff_time_logs t
        WHERE ${where} AND t.patient_tc_id IS NOT NULL
        GROUP BY t.patient_tc_id, t.program_type
        ORDER BY total_minutes DESC
      `);

      const patientPrograms = result.rows as any[];
      const thresholdMap: Record<string, number> = { CCM: 20, RPM: 20, BHI: 20, PCM: 30, RTM: 20 };
      let meetingThreshold = 0;
      let belowThreshold = 0;
      let totalMinutes = 0;
      const patientTotals = new Map<string, number>();

      for (const row of patientPrograms) {
        const mins = Number(row.total_minutes);
        totalMinutes += mins;
        const threshold = thresholdMap[row.program_type] || 20;
        if (mins >= threshold) meetingThreshold++;
        else belowThreshold++;
        const existing = patientTotals.get(row.patient_tc_id) || 0;
        patientTotals.set(row.patient_tc_id, existing + mins);
      }

      const uniquePatients = patientTotals.size;
      const avgMinutesPerPatient = uniquePatients > 0 ? Math.round(totalMinutes / uniquePatients) : 0;

      const minutesBuckets = { under10: 0, ten_to_20: 0, twenty_to_40: 0, forty_to_60: 0, over60: 0 };
      for (const [, mins] of patientTotals) {
        if (mins < 10) minutesBuckets.under10++;
        else if (mins < 20) minutesBuckets.ten_to_20++;
        else if (mins < 40) minutesBuckets.twenty_to_40++;
        else if (mins < 60) minutesBuckets.forty_to_60++;
        else minutesBuckets.over60++;
      }

      const topEntries = Array.from(patientTotals.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
      const topPatientIds = topEntries.map(([id]) => id);

      let nameMap = new Map<string, string>();
      let cmMap = new Map<string, string>();

      if (topPatientIds.length > 0) {
        const inClause = sql.join(topPatientIds.map(id => sql`${id}`), sql`, `);
        const [nameRows, cmRows] = await Promise.all([
          db.execute(sql`
            SELECT DISTINCT ON (thoroughcare_id) thoroughcare_id,
              first_name || ' ' || last_name AS full_name
            FROM patients
            WHERE thoroughcare_id IN (${inClause})
            ORDER BY thoroughcare_id, id ASC
          `),
          db.execute(sql`
            SELECT patient_tc_id, staff_name
            FROM (
              SELECT patient_tc_id, staff_name,
                ROW_NUMBER() OVER (PARTITION BY patient_tc_id ORDER BY SUM(minutes) DESC) AS rn
              FROM tc_staff_time_logs
              WHERE month = ${m} AND year = ${y}
                AND patient_tc_id IN (${inClause})
              GROUP BY patient_tc_id, staff_name
            ) ranked
            WHERE rn = 1
          `),
        ]);
        nameMap = new Map((nameRows.rows as any[]).map(r => [r.thoroughcare_id, r.full_name]));
        cmMap = new Map((cmRows.rows as any[]).map(r => [r.patient_tc_id, r.staff_name]));
      }

      const topPatients = topEntries.map(([id, mins]) => ({
        patientTcId: id,
        totalMinutes: mins,
        patientName: nameMap.get(id) ?? null,
        careManager: cmMap.get(id) ?? null,
      }));

      res.json({
        uniquePatients,
        totalMinutes,
        avgMinutesPerPatient,
        meetingThreshold,
        belowThreshold,
        minutesBuckets,
        topPatients,
        programBreakdown: patientPrograms.slice(0, 500),
      });
    } catch (error) {
      console.error("[Analytics] Patient engagement error:", error);
      res.status(500).json({ error: "Failed to get patient engagement" });
    }
  });

  app.get("/api/admin/analytics/program-performance", adminAuth, async (req, res) => {
    try {
      const months = parseInt(req.query.months as string) || 6;
      const { practiceId, department } = req.query;
      const conditions: any[] = [];
      if (practiceId && practiceId !== "all") conditions.push(sql`practice_id = ${parseInt(practiceId as string)}`);
      if (department && department !== "all") conditions.push(sql`department = ${department}`);

      const now = new Date();
      const MONTHS_ARR = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const monthFilters: any[] = [];
      for (let i = 0; i < months; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        monthFilters.push(sql`(month = ${MONTHS_ARR[d.getMonth()]} AND year = ${d.getFullYear()})`);
      }
      if (monthFilters.length > 0) conditions.push(sql`(${sql.join(monthFilters, sql` OR `)})`);
      const where = conditions.length > 0 ? sql.join(conditions, sql` AND `) : sql`1=1`;

      const result = await db.execute(sql`
        SELECT 
          program_type,
          month,
          year,
          SUM(minutes) as total_minutes,
          COUNT(DISTINCT patient_tc_id) as patient_count,
          COUNT(DISTINCT staff_tc_id) as staff_count,
          COUNT(*) as log_count
        FROM tc_staff_time_logs
        WHERE ${where}
        GROUP BY program_type, month, year
        ORDER BY program_type, year, month
      `);
      res.json(result.rows);
    } catch (error) {
      console.error("[Analytics] Program performance error:", error);
      res.status(500).json({ error: "Failed to get program performance" });
    }
  });

  app.get("/api/admin/analytics/practice-deep-dive", adminAuth, async (req, res) => {
    try {
      const { month, year } = req.query;
      const m = (month as string) || "JAN";
      const y = parseInt(year as string) || new Date().getFullYear();

      const result = await db.execute(sql`
        SELECT 
          t.practice_id,
          p.name as practice_name,
          SUM(t.minutes) as total_minutes,
          COUNT(DISTINCT t.patient_tc_id) as patient_count,
          COUNT(DISTINCT t.staff_tc_id) as staff_count,
          COUNT(DISTINCT t.program_type) as program_count,
          COUNT(*) as log_count
        FROM tc_staff_time_logs t
        LEFT JOIN practices p ON t.practice_id = p.id
        WHERE t.month = ${m} AND t.year = ${y}
        GROUP BY t.practice_id, p.name
        ORDER BY total_minutes DESC
      `);

      const programResult = await db.execute(sql`
        SELECT 
          practice_id,
          program_type,
          SUM(minutes) as total_minutes,
          COUNT(DISTINCT patient_tc_id) as patient_count
        FROM tc_staff_time_logs
        WHERE month = ${m} AND year = ${y}
        GROUP BY practice_id, program_type
      `);

      const programsByPractice = new Map<number, any[]>();
      for (const row of programResult.rows as any[]) {
        const pid = row.practice_id;
        if (!programsByPractice.has(pid)) programsByPractice.set(pid, []);
        programsByPractice.get(pid)!.push({
          program: row.program_type,
          minutes: Number(row.total_minutes),
          patients: Number(row.patient_count),
        });
      }

      const practices = (result.rows as any[]).map(r => ({
        practiceId: r.practice_id,
        practiceName: r.practice_name || "Unknown",
        totalMinutes: Number(r.total_minutes),
        patientCount: Number(r.patient_count),
        staffCount: Number(r.staff_count),
        programCount: Number(r.program_count),
        logCount: Number(r.log_count),
        avgMinutesPerPatient: Number(r.patient_count) > 0 ? Math.round(Number(r.total_minutes) / Number(r.patient_count)) : 0,
        programs: programsByPractice.get(r.practice_id) || [],
      }));

      res.json(practices);
    } catch (error) {
      console.error("[Analytics] Practice deep dive error:", error);
      res.status(500).json({ error: "Failed to get practice deep dive" });
    }
  });

  app.get("/api/admin/analytics/time-distribution", adminAuth, async (req, res) => {
    try {
      const { month, year, practiceId, department } = req.query;
      const m = (month as string) || "JAN";
      const y = parseInt(year as string) || new Date().getFullYear();
      const conditions: any[] = [sql`month = ${m}`, sql`year = ${y}`];
      if (practiceId && practiceId !== "all") conditions.push(sql`practice_id = ${parseInt(practiceId as string)}`);
      if (department && department !== "all") conditions.push(sql`department = ${department}`);
      const where = sql.join(conditions, sql` AND `);

      const dayResult = await db.execute(sql`
        SELECT 
          EXTRACT(DOW FROM log_date::date) as day_of_week,
          SUM(minutes) as total_minutes,
          COUNT(*) as log_count,
          COUNT(DISTINCT patient_tc_id) as patient_count
        FROM tc_staff_time_logs
        WHERE ${where} AND log_date IS NOT NULL
        GROUP BY day_of_week
        ORDER BY day_of_week
      `);

      const programMixResult = await db.execute(sql`
        SELECT 
          program_type,
          SUM(minutes) as total_minutes,
          COUNT(DISTINCT patient_tc_id) as patient_count,
          COUNT(DISTINCT staff_tc_id) as staff_count
        FROM tc_staff_time_logs
        WHERE ${where}
        GROUP BY program_type
        ORDER BY total_minutes DESC
      `);

      const roleResult = await db.execute(sql`
        SELECT 
          COALESCE(staff_role, 'Unknown') as role,
          SUM(minutes) as total_minutes,
          COUNT(DISTINCT staff_tc_id) as staff_count,
          COUNT(DISTINCT patient_tc_id) as patient_count
        FROM tc_staff_time_logs
        WHERE ${where}
        GROUP BY staff_role
        ORDER BY total_minutes DESC
      `);

      const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const byDayOfWeek = (dayResult.rows as any[]).map(r => ({
        day: dayNames[Number(r.day_of_week)] || "Unknown",
        dayNum: Number(r.day_of_week),
        totalMinutes: Number(r.total_minutes),
        logCount: Number(r.log_count),
        patientCount: Number(r.patient_count),
      }));

      const byProgram = (programMixResult.rows as any[]).map(r => ({
        program: r.program_type,
        totalMinutes: Number(r.total_minutes),
        patientCount: Number(r.patient_count),
        staffCount: Number(r.staff_count),
      }));

      const byRole = (roleResult.rows as any[]).map(r => ({
        role: r.role,
        totalMinutes: Number(r.total_minutes),
        staffCount: Number(r.staff_count),
        patientCount: Number(r.patient_count),
      }));

      res.json({ byDayOfWeek, byProgram, byRole });
    } catch (error) {
      console.error("[Analytics] Time distribution error:", error);
      res.status(500).json({ error: "Failed to get time distribution" });
    }
  });

  // ─── Billing Export ─────────────────────────────────────────────────────────

  app.get("/api/clinical/billing-export", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);

      const allEnrollments = await storage.getEnrollments();
      let enrollments = allEnrollments.filter((e: any) => e.status === "active");
      if (practiceId) enrollments = enrollments.filter((e: any) => e.practiceId === practiceId);

      const billingCodes = await storage.getCptBillingCodes(practiceId || undefined);
      const codeMap: Record<string, any> = {};
      for (const c of billingCodes) codeMap[c.cptCode] = c;

      const rows: any[] = [];
      for (const enrollment of enrollments) {
        const patient = await storage.getPatient(enrollment.patientId);
        if (!patient) continue;

        const timeLogs = await storage.getTimeLogs(enrollment.patientId);
        const monthLogs = timeLogs.filter((t: any) => {
          const logDate = (t.serviceDate || t.createdAt || "").toString().slice(0, 7);
          return logDate === month && t.programType === enrollment.programType;
        });
        const totalMinutes = monthLogs.reduce((sum: number, t: any) => sum + (t.duration || 0), 0);

        // Determine CPT code based on program and minutes
        let cptCode = "";
        let description = "";
        const prog = enrollment.programType;
        if (prog === "CCM") {
          if (totalMinutes >= 60) { cptCode = "99491"; description = "CCM ≥60 min"; }
          else if (totalMinutes >= 20) { cptCode = "99490"; description = "CCM 20–59 min"; }
        } else if (prog === "RPM") {
          if (totalMinutes >= 20) { cptCode = "99457"; description = "RPM ≥20 min"; }
        } else if (prog === "BHI") {
          if (totalMinutes >= 20) { cptCode = "99484"; description = "BHI ≥20 min"; }
        } else if (prog === "TCM") {
          cptCode = "99495"; description = "TCM Moderate";
        } else if (prog === "APCM") {
          cptCode = "G0511"; description = "APCM";
        }

        if (!cptCode) continue;

        const codeInfo = codeMap[cptCode];
        const claimRate = codeInfo?.claimRate || 0;
        const invoiceRate = codeInfo?.invoiceRate || codeInfo?.customRate || 0;

        rows.push({
          patientName: `${patient.lastName}, ${patient.firstName}`,
          mrn: patient.mrn || "",
          program: prog,
          month,
          minutesLogged: totalMinutes,
          cptCode,
          description,
          claimRate: claimRate.toFixed(2),
          invoiceRate: invoiceRate.toFixed(2),
        });
      }

      res.json({ month, rows, totalRows: rows.length });
    } catch (error) {
      console.error("Billing export error:", error);
      res.status(500).json({ error: "Failed to generate billing export" });
    }
  });

  // ─── Care Gap Closure Stats ─────────────────────────────────────────────────

  app.get("/api/clinical/care-gap-stats", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);

      // Get patient IDs for practice scope
      const { patients: practicePatients } = await storage.listPatients(practiceId, undefined, 1, 1000);
      const practicePatientIds = new Set(practicePatients.map((p: any) => p.id));

      // Fetch all tasks, filter by practice patient IDs and care_gap source
      const allTasks = await storage.getTasks();
      const gapTasks = allTasks.filter((t: any) =>
        t.source === "care_gap" && t.careGapMeasureId &&
        (!practiceId || (t.patientId && practicePatientIds.has(t.patientId)))
      );

      // Group by measureId
      const byMeasure: Record<string, { measureId: string; pending: number; inProgress: number; completed: number; total: number }> = {};
      for (const t of gapTasks) {
        const mid = t.careGapMeasureId as string;
        if (!byMeasure[mid]) byMeasure[mid] = { measureId: mid, pending: 0, inProgress: 0, completed: 0, total: 0 };
        byMeasure[mid].total++;
        if (t.status === "completed") byMeasure[mid].completed++;
        else if (t.status === "in_progress") byMeasure[mid].inProgress++;
        else byMeasure[mid].pending++;
      }

      const measures = Object.values(byMeasure).sort((a, b) => b.total - a.total);
      const totalTasks = gapTasks.length;
      const totalCompleted = gapTasks.filter((t: any) => t.status === "completed").length;
      const overallClosureRate = totalTasks > 0 ? Math.round((totalCompleted / totalTasks) * 100) : 0;

      res.json({ measures, totalTasks, totalCompleted, overallClosureRate });
    } catch (error) {
      console.error("Care gap stats error:", error);
      res.status(500).json({ error: "Failed to get care gap stats" });
    }
  });

  // ─── Outreach Rules ──────────────────────────────────────────────────────────

  app.get("/api/clinical/outreach-rules", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const rules = await storage.getOutreachRules(practiceId);
      res.json(rules);
    } catch (error) {
      res.status(500).json({ error: "Failed to get outreach rules" });
    }
  });

  app.post("/api/clinical/outreach-rules", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const data = insertOutreachRuleSchema.parse({ ...req.body, practiceId });
      const rule = await storage.createOutreachRule(data);
      res.status(201).json(rule);
    } catch (error: any) {
      res.status(400).json({ error: "Invalid request" });
    }
  });

  app.patch("/api/clinical/outreach-rules/:id", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const rule = await storage.updateOutreachRule(id, req.body);
      res.json(rule);
    } catch (error: any) {
      res.status(400).json({ error: "Invalid request" });
    }
  });

  app.delete("/api/clinical/outreach-rules/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deleteOutreachRule(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ error: "Invalid request" });
    }
  });

  app.post("/api/clinical/outreach-rules/evaluate", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const user = (req as any).adminUser;
      const rules = await storage.getOutreachRules(practiceId);
      const activeRules = rules.filter((r: any) => r.isActive);

      if (activeRules.length === 0) {
        return res.json({ tasksCreated: 0, patientsMatched: 0, results: [] });
      }

      const { patients: activePatients } = await storage.listPatients(practiceId, undefined, 1, 1000, "active");

      const now = new Date();
      const results: any[] = [];
      let totalTasksCreated = 0;
      const matchedPatientIds = new Set<number>();

      for (const rule of activeRules) {
        const matched: any[] = [];
        for (const patient of activePatients) {
          let qualifies = true;

          // Engagement score condition
          if (rule.conditionEngagementBelow != null) {
            const score = (patient as any).engagementScore;
            if (score == null || score >= rule.conditionEngagementBelow) qualifies = false;
          }

          // Days since contact condition
          if (qualifies && rule.conditionDaysSinceContact != null) {
            const lastContact = (patient as any).lastContactDate;
            if (lastContact) {
              const daysSince = Math.floor((now.getTime() - new Date(lastContact).getTime()) / 86400000);
              if (daysSince < rule.conditionDaysSinceContact) qualifies = false;
            }
          }

          // Risk level condition
          if (qualifies && rule.conditionRiskLevel) {
            if ((patient as any).riskLevel !== rule.conditionRiskLevel) qualifies = false;
          }

          if (qualifies) matched.push(patient);
        }

        // Create tasks for matched patients (avoid duplicates)
        let tasksCreated = 0;
        for (const patient of matched) {
          matchedPatientIds.add(patient.id);
          const dueDate = new Date(now.getTime() + (rule.taskDueDays || 3) * 86400000);
          await storage.createTask({
            patientId: patient.id,
            title: rule.taskTitle,
            description: `Auto-generated by outreach rule: "${rule.name}"`,
            priority: rule.taskPriority as any || "normal",
            status: "pending",
            dueDate: dueDate.toISOString().split("T")[0],
            source: "manual",
            assignedTo: user?.id || undefined,
            createdBy: user?.id || 1,
          });
          tasksCreated++;
          totalTasksCreated++;
        }

        await storage.markOutreachRuleEvaluated(rule.id);
        results.push({ ruleId: rule.id, ruleName: rule.name, patientsMatched: matched.length, tasksCreated });
      }

      res.json({ tasksCreated: totalTasksCreated, patientsMatched: matchedPatientIds.size, results });
    } catch (error) {
      console.error("Outreach evaluate error:", error);
      res.status(500).json({ error: "Failed to evaluate outreach rules" });
    }
  });

  // ============================================================
  // Smart Clinical Alerts
  // ============================================================

  app.get("/api/clinical/patients/:id/smart-alerts", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      const MONTH_ABBREVS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const now = new Date();
      const currentMonthAbbrev = MONTH_ABBREVS[now.getMonth()];
      const currentYear = now.getFullYear();

      const [patient, timeLogs, tasks, sdohList] = await Promise.all([
        storage.getPatient(patientId),
        storage.getTimeLogs(patientId),
        storage.getTasks(undefined, patientId),
        storage.getSdohAssessments(patientId),
      ]);

      if (!patient) return res.status(404).json({ error: "Patient not found" });

      const alerts: Array<{ type: string; severity: string; message: string; tab?: string }> = [];
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const currentYearMonthPrefix = `${currentYear}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const CCM_CODES = new Set(["99490","99487","99439","99489","99491"]);

      // Internal Lynk time logs for this month
      const monthLogs = timeLogs.filter((t: any) => new Date(t.logDate || t.createdAt) >= startOfMonth);
      const totalSecondsThisMonth = monthLogs.reduce((sum: number, t: any) => sum + (t.durationSeconds || 0), 0);
      const lynkMinutes = Math.floor(totalSecondsThisMonth / 60);

      // TC staff time logs for this month (linked via thoroughcareId)
      let tcStaffMinutes = 0;
      const patientTcId = (patient as any).thoroughcareId;
      if (patientTcId) {
        const tcLogs = await db.select({ minutes: tcStaffTimeLogs.minutes })
          .from(tcStaffTimeLogs)
          .where(and(
            eq(tcStaffTimeLogs.patientTcId, patientTcId),
            eq(tcStaffTimeLogs.month, currentMonthAbbrev),
            eq(tcStaffTimeLogs.year, currentYear),
          ));
        tcStaffMinutes = tcLogs.reduce((sum, r) => sum + (r.minutes || 0), 0);
      }

      // TC claims for this month — extract minutes from submittedInfo text.
      // billable_period_start is NULL on many recent claims; fall back to created_date.
      let tcClaimMinutes = 0;
      const monthStart = `${currentYear}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
      const monthEnd   = `${currentYear}-${String(now.getMonth() + 2).padStart(2, "0")}-01`;
      const thisMonthClaims = await db.select({ submittedInfo: tcClaims.submittedInfo, procedures: tcClaims.procedures })
        .from(tcClaims)
        .where(and(
          eq(tcClaims.patientId, patientId),
          sql`(
            (${tcClaims.billablePeriodStart} IS NOT NULL AND ${tcClaims.billablePeriodStart} >= ${monthStart} AND ${tcClaims.billablePeriodStart} < ${monthEnd})
            OR
            (${tcClaims.billablePeriodStart} IS NULL AND ${tcClaims.createdDate} >= ${monthStart} AND ${tcClaims.createdDate} < ${monthEnd})
          )`,
        ));
      for (const claim of thisMonthClaims) {
        // Only count CCM-type claims
        let hasCcm = false;
        try {
          const procs = typeof claim.procedures === "string" ? JSON.parse(claim.procedures) : (claim.procedures || []);
          hasCcm = procs.some((p: any) => CCM_CODES.has(p.code));
        } catch { /* ignore */ }
        if (hasCcm && claim.submittedInfo) {
          const m = claim.submittedInfo.match(/(\d+)\s*minutes?/i);
          if (m) tcClaimMinutes = Math.max(tcClaimMinutes, parseInt(m[1]));
        }
      }

      // When TC has already filed a claim this month, treat it as authoritative
      // (TC rounds down 1 min vs raw staff logs — use the billed figure for consistency).
      const minutesThisMonth = tcClaimMinutes > 0
        ? Math.max(tcClaimMinutes, lynkMinutes)
        : Math.max(lynkMinutes + tcStaffMinutes, 0);

      // Time-deficit alert
      if (minutesThisMonth < 10) {
        alerts.push({ type: "time", severity: "critical", message: `Only ${minutesThisMonth} min logged this month — below CCM threshold (20 min required)`, tab: "time-logs" });
      } else if (minutesThisMonth < 20) {
        alerts.push({ type: "time", severity: "warning", message: `${minutesThisMonth}/20 min logged this month — approaching billable threshold`, tab: "time-logs" });
      }

      // Billing tier opportunity alert — notify when within 15 min of the next 20-min CCM tier
      if (minutesThisMonth >= 20) {
        const nextTier = (Math.floor(minutesThisMonth / 20) + 1) * 20;
        const gap = nextTier - minutesThisMonth;
        if (gap <= 15) {
          alerts.push({ type: "billing", severity: "info", message: `${minutesThisMonth} min logged — only ${gap} min away from next CCM billing tier (${nextTier} min)`, tab: "enrollments" });
        }
      }

      const riskScore = (patient as any).riskScore;
      if (riskScore != null && riskScore >= 8) {
        alerts.push({ type: "risk", severity: "critical", message: `Risk score ${riskScore}/10 — patient flagged as high risk` });
      } else if (riskScore != null && riskScore >= 6) {
        alerts.push({ type: "risk", severity: "warning", message: `Risk score ${riskScore}/10 — elevated risk, review care plan`, tab: "care-plans" });
      }

      const today = now.toISOString().split("T")[0];
      const overdueTasks = tasks.filter((t: any) => t.dueDate && t.dueDate < today && !["completed", "cancelled"].includes(t.status));
      if (overdueTasks.length > 0) {
        alerts.push({ type: "task", severity: overdueTasks.length >= 3 ? "critical" : "warning", message: `${overdueTasks.length} overdue task${overdueTasks.length > 1 ? "s" : ""} — action required` });
      }

      if ((patient as any).engagementScore != null && (patient as any).engagementScore <= 3) {
        alerts.push({ type: "engagement", severity: "warning", message: `Low engagement score (${(patient as any).engagementScore}/10) — patient may be disengaging` });
      }

      // SDOH alerts
      const latestSdoh = sdohList[0];
      if (!latestSdoh) {
        alerts.push({ type: "sdoh", severity: "warning", message: "No SDOH screening on record — screening recommended", tab: "sdoh" });
      } else if (latestSdoh.overallStatus === "needs_intervention") {
        const concerns: string[] = [];
        if (latestSdoh.foodInsecurity === "yes") concerns.push("food insecurity");
        if (latestSdoh.housingInsecurity === "yes") concerns.push("housing instability");
        if (latestSdoh.transportationNeeds === "yes") concerns.push("transportation needs");
        if (latestSdoh.utilityDifficulties === "yes") concerns.push("utility difficulties");
        if (latestSdoh.interpersonalSafety === "yes") concerns.push("safety concerns");
        alerts.push({ type: "sdoh", severity: "critical", message: `SDOH needs intervention: ${concerns.join(", ")}`, tab: "sdoh" });
      }

      res.json({ patientId, alerts, minutesThisMonth, riskScore, overdueTaskCount: overdueTasks.length });
    } catch (error) {
      console.error("Smart alerts error:", error);
      res.status(500).json({ error: "Failed to compute smart alerts" });
    }
  });

  app.get("/api/clinical/alerts", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const patientsResult = await storage.listPatients(practiceId, undefined, 1, 500, "active");
      const activePatients = patientsResult.patients;

      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const today = now.toISOString().split("T")[0];

      const alertRows: Array<{
        patientId: number; patientName: string; mrn: string | null;
        alertType: string; severity: string; message: string;
      }> = [];

      await Promise.all(activePatients.map(async (p) => {
        const [timeLogs, tasks] = await Promise.all([
          storage.getTimeLogs(p.id),
          storage.getTasks(undefined, p.id),
        ]);

        const name = `${p.lastName}, ${p.firstName}`;

        const monthLogs = timeLogs.filter((t: any) => new Date(t.logDate || t.createdAt) >= startOfMonth);
        const minutes = Math.floor(monthLogs.reduce((s: number, t: any) => s + (t.durationSeconds || 0), 0) / 60);
        if (minutes < 20 && p.status === "active") {
          alertRows.push({ patientId: p.id, patientName: name, mrn: p.mrn ?? null, alertType: "time", severity: minutes < 10 ? "critical" : "warning", message: `${minutes}/20 min this month` });
        }

        const riskScore = (p as any).riskScore;
        if (riskScore != null && riskScore >= 6) {
          alertRows.push({ patientId: p.id, patientName: name, mrn: p.mrn ?? null, alertType: "risk", severity: riskScore >= 8 ? "critical" : "warning", message: `Risk score ${riskScore}/10` });
        }

        const overdue = tasks.filter((t: any) => t.dueDate && t.dueDate < today && !["completed", "cancelled"].includes(t.status));
        if (overdue.length > 0) {
          alertRows.push({ patientId: p.id, patientName: name, mrn: p.mrn ?? null, alertType: "task", severity: overdue.length >= 3 ? "critical" : "warning", message: `${overdue.length} overdue task${overdue.length > 1 ? "s" : ""}` });
        }
      }));

      const summary = {
        total: alertRows.length,
        critical: alertRows.filter(a => a.severity === "critical").length,
        warning: alertRows.filter(a => a.severity === "warning").length,
        byType: {
          time: alertRows.filter(a => a.alertType === "time").length,
          risk: alertRows.filter(a => a.alertType === "risk").length,
          task: alertRows.filter(a => a.alertType === "task").length,
        },
      };

      res.json({ alerts: alertRows, summary });
    } catch (error) {
      console.error("Alerts center error:", error);
      res.status(500).json({ error: "Failed to load alerts" });
    }
  });

  // ============================================================
  // Care Team Messages (Handoff Notes)
  // ============================================================

  app.get("/api/clinical/patients/:id/messages", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const messages = await storage.getCareTeamMessages(patientId);
      res.json(messages);
    } catch (error) {
      res.status(500).json({ error: "Failed to get messages" });
    }
  });

  app.post("/api/clinical/patients/:id/messages", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const user = req.adminUser;
      const data = insertCareTeamMessageSchema.parse({
        ...req.body,
        patientId,
        authorId: user?.id ?? 1,
        authorName: user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.username : "Unknown",
      });
      const msg = await storage.createCareTeamMessage(data);
      res.status(201).json(msg);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create message" });
    }
  });

  app.delete("/api/clinical/messages/:id", ...clinicalAuth, async (req: any, res) => {
    try {
      await storage.deleteCareTeamMessage(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete message" });
    }
  });

  app.put("/api/clinical/messages/:id/pin", ...clinicalAuth, async (req: any, res) => {
    try {
      const msg = await storage.pinCareTeamMessage(parseInt(req.params.id), req.body.isPinned ?? true);
      res.json(msg);
    } catch (error) {
      res.status(500).json({ error: "Failed to pin message" });
    }
  });

  // ============================================================
  // Patient Care Team Members (Role-Based)
  // ============================================================

  app.get("/api/clinical/patients/:id/care-team-members", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const members = await storage.getPatientCareTeamMembers(patientId);
      res.json(members);
    } catch (error) {
      res.status(500).json({ error: "Failed to get care team members" });
    }
  });

  app.post("/api/clinical/patients/:id/care-team-members", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientCareTeamMemberSchema.parse({
        ...req.body,
        patientId,
      });
      const member = await storage.addPatientCareTeamMember(data);
      res.status(201).json(member);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to add care team member" });
    }
  });

  app.put("/api/clinical/care-team-members/:id", ...clinicalAuth, async (req: any, res) => {
    try {
      const member = await storage.updatePatientCareTeamMember(parseInt(req.params.id), req.body);
      if (!member) return res.status(404).json({ error: "Member not found" });
      res.json(member);
    } catch (error) {
      res.status(500).json({ error: "Failed to update care team member" });
    }
  });

  app.delete("/api/clinical/care-team-members/:id", ...clinicalAuth, async (req: any, res) => {
    try {
      await storage.removePatientCareTeamMember(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to remove care team member" });
    }
  });

  // ─── Enhanced Analytics ───────────────────────────────────────────────────

  app.get("/api/clinical/analytics/panel", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const where = practiceId ? eq(patients.practiceId, practiceId) : sql`1=1`;

      const statusRows = await db
        .select({ status: patients.status, count: count() })
        .from(patients)
        .where(where)
        .groupBy(patients.status);

      const riskRows = await db
        .select({ riskLevel: patients.riskLevel, count: count() })
        .from(patients)
        .where(and(where, eq(patients.status, "active")))
        .groupBy(patients.riskLevel);

      const programRows = await db
        .select({ programType: programEnrollments.programType, count: count() })
        .from(programEnrollments)
        .innerJoin(patients, eq(programEnrollments.patientId, patients.id))
        .where(and(
          practiceId ? eq(patients.practiceId, practiceId) : sql`1=1`,
          eq(programEnrollments.status, "enrolled")
        ))
        .groupBy(programEnrollments.programType);

      const avgScores = await db
        .select({
          avgRisk: avg(patients.riskScore),
          avgEngagement: avg(patients.engagementScore),
        })
        .from(patients)
        .where(and(where, eq(patients.status, "active")));

      res.json({
        statusDistribution: statusRows,
        riskDistribution: riskRows,
        programMix: programRows,
        avgRiskScore: Number(avgScores[0]?.avgRisk ?? 0).toFixed(1),
        avgEngagementScore: Number(avgScores[0]?.avgEngagement ?? 0).toFixed(1),
      });
    } catch (error) {
      console.error("Analytics panel error:", error);
      res.status(500).json({ error: "Failed to load panel analytics" });
    }
  });

  app.get("/api/clinical/analytics/quality", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const patientWhere = practiceId ? eq(patients.practiceId, practiceId) : sql`1=1`;

      const activePatients = await db
        .select({ id: patients.id, consentStatus: patients.consentStatus })
        .from(patients)
        .where(and(patientWhere, eq(patients.status, "active")));

      const patientIds = activePatients.map(p => p.id);
      const total = patientIds.length;

      if (total === 0) {
        return res.json({ consentRate: 0, sdohScreeningRate: 0, goalCompletionRate: 0, totalActivePatients: 0 });
      }

      const consented = activePatients.filter(p => p.consentStatus === "obtained").length;

      const screenedRows = await db
        .select({ patientId: sdohAssessments.patientId })
        .from(sdohAssessments)
        .where(inArray(sdohAssessments.patientId, patientIds));
      const screened = new Set(screenedRows.map(r => r.patientId)).size;

      const goalRows = await db
        .select({ status: carePlanItems.status, count: count() })
        .from(carePlanItems)
        .innerJoin(carePlans, eq(carePlanItems.carePlanId, carePlans.id))
        .innerJoin(patients, eq(carePlans.patientId, patients.id))
        .where(patientWhere)
        .groupBy(carePlanItems.status);

      const totalGoals = goalRows.reduce((s, r) => s + Number(r.count), 0);
      const metGoals = goalRows.find(r => r.status === "Met")?.count ?? 0;

      res.json({
        totalActivePatients: total,
        consentRate: Math.round((consented / total) * 100),
        sdohScreeningRate: Math.round((screened / total) * 100),
        goalCompletionRate: totalGoals > 0 ? Math.round((Number(metGoals) / totalGoals) * 100) : 0,
        totalGoals,
        metGoals: Number(metGoals),
      });
    } catch (error) {
      console.error("Analytics quality error:", error);
      res.status(500).json({ error: "Failed to load quality metrics" });
    }
  });

  app.get("/api/clinical/analytics/churn-risk", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const where = practiceId
        ? and(eq(patients.status, "active"), eq(patients.practiceId, practiceId))
        : eq(patients.status, "active");

      const atRisk = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          lastName: patients.lastName,
          mrn: patients.mrn,
          riskScore: patients.riskScore,
          riskLevel: patients.riskLevel,
          engagementScore: patients.engagementScore,
        })
        .from(patients)
        .where(and(
          where,
          or(
            lte(patients.engagementScore, 3),
            and(isNull(patients.engagementScore), lte(patients.riskScore, 3))
          )
        ))
        .orderBy(patients.engagementScore)
        .limit(20);

      res.json(atRisk);
    } catch (error) {
      console.error("Analytics churn-risk error:", error);
      res.status(500).json({ error: "Failed to load churn risk data" });
    }
  });

  app.get("/api/clinical/analytics/staff", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const TC_MONTHS_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const now = new Date();
      const currentMonthAbbr = TC_MONTHS_ABBR[now.getMonth()];
      const currentYear = now.getFullYear();
      const startOfMonthStr = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-01";

      // Primary source: TC staff time logs (have direct practiceId)
      const tcRows = await db
        .select({
          staffName: tcStaffTimeLogs.staffName,
          totalMinutes: sum(tcStaffTimeLogs.minutes),
          logCount: count(),
        })
        .from(tcStaffTimeLogs)
        .where(and(
          eq(tcStaffTimeLogs.month, currentMonthAbbr),
          eq(tcStaffTimeLogs.year, currentYear),
          practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : sql`1=1`,
          isNotNull(tcStaffTimeLogs.staffName),
        ))
        .groupBy(tcStaffTimeLogs.staffName)
        .orderBy(desc(sum(tcStaffTimeLogs.minutes)))
        .limit(15);

      // Secondary source: internal time logs (filter by patient's practiceId)
      let internalRows: { userId: number | null; totalSeconds: string | number | null; logCount: string | number }[] = [];
      const practicePatIds = practiceId
        ? (await db.select({ id: patients.id }).from(patients).where(eq(patients.practiceId, practiceId))).map(p => p.id)
        : [];

      const internalWhere = practiceId && practicePatIds.length > 0
        ? and(gte(timeLogs.logDate, startOfMonthStr), inArray(timeLogs.patientId, practicePatIds))
        : practiceId
          ? sql`1=0`
          : gte(timeLogs.logDate, startOfMonthStr);

      internalRows = await db
        .select({ userId: timeLogs.userId, totalSeconds: sum(timeLogs.durationSeconds), logCount: count() })
        .from(timeLogs)
        .where(internalWhere)
        .groupBy(timeLogs.userId)
        .orderBy(desc(sum(timeLogs.durationSeconds)))
        .limit(10);

      const taskRows = await db
        .select({ assignedTo: clinicalTasks.assignedTo, completed: count() })
        .from(clinicalTasks)
        .where(eq(clinicalTasks.status, "completed"))
        .groupBy(clinicalTasks.assignedTo);
      const taskMap = Object.fromEntries(taskRows.map(r => [r.assignedTo, Number(r.completed)]));

      // Merge into a name-keyed map
      const staffMap = new Map<string, { name: string; minutesThisMonth: number; sessionCount: number; tasksCompleted: number; userId: number | null }>();

      for (const row of tcRows) {
        if (!row.staffName) continue;
        const existing = staffMap.get(row.staffName);
        const mins = Number(row.totalMinutes ?? 0);
        const sessions = Number(row.logCount ?? 0);
        if (existing) { existing.minutesThisMonth += mins; existing.sessionCount += sessions; }
        else staffMap.set(row.staffName, { name: row.staffName, minutesThisMonth: mins, sessionCount: sessions, tasksCompleted: 0, userId: null });
      }

      await Promise.all(internalRows.map(async (row) => {
        let name = `User ${row.userId}`;
        try {
          const user = await storage.getAdminUser(row.userId!);
          if (user) name = `${user.firstName} ${user.lastName}`;
        } catch {}
        const mins = Math.round(Number(row.totalSeconds ?? 0) / 60);
        const sessions = Number(row.logCount ?? 0);
        const existing = staffMap.get(name);
        if (existing) { existing.minutesThisMonth += mins; existing.sessionCount += sessions; if (row.userId) existing.userId = row.userId; }
        else staffMap.set(name, { name, minutesThisMonth: mins, sessionCount: sessions, tasksCompleted: taskMap[String(row.userId)] ?? 0, userId: row.userId });
      }));

      const staffData = Array.from(staffMap.values())
        .sort((a, b) => b.minutesThisMonth - a.minutesThisMonth)
        .slice(0, 10);

      res.json(staffData);
    } catch (error) {
      console.error("Analytics staff error:", error);
      res.status(500).json({ error: "Failed to load staff analytics" });
    }
  });

  app.get("/api/clinical/analytics/time-trend", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const TC_MONTHS_TREND = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const now = new Date();

      // Build the last 6 months as (year, monthAbbrev, label) tuples
      const monthPairs: { year: number; month: string; label: string }[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        monthPairs.push({
          year: d.getFullYear(),
          month: TC_MONTHS_TREND[d.getMonth()],
          label: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        });
      }

      // Filter for TC logs using exact (year, month) pairs
      const monthOrConditions = monthPairs.map(mp =>
        and(eq(tcStaffTimeLogs.year, mp.year), eq(tcStaffTimeLogs.month, mp.month))
      );

      const tcRows = await db
        .select({
          year: tcStaffTimeLogs.year,
          month: tcStaffTimeLogs.month,
          totalMinutes: sum(tcStaffTimeLogs.minutes),
          sessionCount: count(),
          uniquePatients: sql<number>`count(distinct ${tcStaffTimeLogs.patientTcId})`,
        })
        .from(tcStaffTimeLogs)
        .where(and(
          or(...monthOrConditions),
          practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : sql`1=1`,
        ))
        .groupBy(tcStaffTimeLogs.year, tcStaffTimeLogs.month);

      // Map TC rows → YYYY-MM keyed
      const tcByLabel = new Map<string, { totalMinutes: number; sessionCount: number; uniquePatients: number }>();
      for (const r of tcRows) {
        const pair = monthPairs.find(mp => mp.year === r.year && mp.month === r.month);
        if (pair) tcByLabel.set(pair.label, { totalMinutes: Number(r.totalMinutes ?? 0), sessionCount: Number(r.sessionCount ?? 0), uniquePatients: Number(r.uniquePatients ?? 0) });
      }

      // Secondary: internal time logs for same range (no practiceId filter needed here since TC covers that)
      const startDateStr = monthPairs[0].label + "-01";
      const intRaw = await db
        .select({
          month: sql<string>`to_char(${timeLogs.logDate}::date, 'YYYY-MM')`,
          totalMinutes: sql<number>`round(sum(${timeLogs.durationSeconds}) / 60.0)`,
          sessionCount: count(),
          uniquePatients: sql<number>`count(distinct ${timeLogs.patientId})`,
        })
        .from(timeLogs)
        .where(gte(timeLogs.logDate, startDateStr))
        .groupBy(sql`to_char(${timeLogs.logDate}::date, 'YYYY-MM')`);

      for (const r of intRaw) {
        const existing = tcByLabel.get(r.month);
        if (existing) { existing.totalMinutes += Number(r.totalMinutes ?? 0); existing.sessionCount += Number(r.sessionCount ?? 0); existing.uniquePatients += Number(r.uniquePatients ?? 0); }
        else tcByLabel.set(r.month, { totalMinutes: Number(r.totalMinutes ?? 0), sessionCount: Number(r.sessionCount ?? 0), uniquePatients: Number(r.uniquePatients ?? 0) });
      }

      // Return sorted by label (YYYY-MM), ensuring all 6 months appear
      const result = monthPairs.map(mp => {
        const data = tcByLabel.get(mp.label) ?? { totalMinutes: 0, sessionCount: 0, uniquePatients: 0 };
        return { month: mp.label, ...data };
      });
      res.json(result);
    } catch (error) {
      console.error("Analytics time-trend error:", error);
      res.status(500).json({ error: "Failed to load time trend" });
    }
  });

  // ─── CPT Code Trends ──────────────────────────────────────────────────────────

  app.get("/api/clinical/analytics/cpt-trends", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);

      // NP reimbursement modifier
      let npMultiplier = 1.0;
      if (practiceId) {
        const [cp] = await db.select({ billingProviderType: clinicProfiles.billingProviderType })
          .from(clinicProfiles).where(eq(clinicProfiles.practiceId, practiceId));
        if (cp?.billingProviderType === "NP") npMultiplier = 0.85;
      }

      const monthsBack = Math.min(Math.max(parseInt((req.query.months as string) || "12"), 3), 24);
      const TC_MONTHS_CPT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const now = new Date();

      // Build month pairs (oldest first)
      const monthPairs: { year: number; month: string; label: string }[] = [];
      for (let i = monthsBack - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        monthPairs.push({
          year: d.getFullYear(),
          month: TC_MONTHS_CPT[d.getMonth()],
          label: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        });
      }

      const CPT_INFO_TREND: Record<string, { description: string; program: string; rate: number }> = {
        "99490": { description: "CCM 20+ min", program: "CCM", rate: 6200 },
        "99439": { description: "CCM Additional 20 min", program: "CCM", rate: 4700 },
        "99487": { description: "Complex CCM 60+ min", program: "CCM", rate: 13000 },
        "99457": { description: "RPM 20+ min", program: "RPM", rate: 5100 },
        "99458": { description: "RPM Additional 20 min", program: "RPM", rate: 4200 },
        "99454": { description: "RPM Device (16+ days)", program: "RPM", rate: 5500 },
        "99484": { description: "BHI 20+ min", program: "BHI", rate: 4900 },
      };

      function calcCptCodes(programs: string[], minutes: number): string[] {
        const codes: string[] = [];
        for (const prog of programs) {
          if (["CCM", "PCM", "APCM"].includes(prog)) {
            if (minutes >= 20) codes.push("99490");
            if (minutes >= 40) codes.push("99439");
            if (minutes >= 60) codes.push("99487");
          }
          if (prog === "BHI") {
            if (minutes >= 20) codes.push("99484");
          }
          if (["RPM", "RTM"].includes(prog)) {
            if (minutes >= 20) codes.push("99457");
            if (minutes >= 40) codes.push("99458");
            codes.push("99454"); // device always qualifies if enrolled
          }
        }
        return [...new Set(codes)];
      }

      const monthOrConditions = monthPairs.map(mp =>
        and(eq(tcStaffTimeLogs.year, mp.year), eq(tcStaffTimeLogs.month, mp.month))
      );

      // Batch 1: TC time logs per (year, month, patientTcId)
      const tcRows = await db
        .select({
          year: tcStaffTimeLogs.year,
          month: tcStaffTimeLogs.month,
          patientTcId: tcStaffTimeLogs.patientTcId,
          totalMinutes: sum(tcStaffTimeLogs.minutes),
        })
        .from(tcStaffTimeLogs)
        .where(and(
          or(...monthOrConditions),
          practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : sql`1=1`,
          isNotNull(tcStaffTimeLogs.patientTcId),
        ))
        .groupBy(tcStaffTimeLogs.year, tcStaffTimeLogs.month, tcStaffTimeLogs.patientTcId);

      if (tcRows.length === 0) {
        return res.json({ months: monthPairs.map(m => m.label), series: [], totalsByCode: {} });
      }

      // Batch 2: Patient enrollments for all TC patient IDs
      const allTcIds = [...new Set(tcRows.map(r => r.patientTcId).filter(Boolean))] as string[];
      const enrollmentRows = await db
        .select({
          thoroughcareId: patients.thoroughcareId,
          programType: programEnrollments.programType,
        })
        .from(patients)
        .innerJoin(programEnrollments, and(
          eq(programEnrollments.patientId, patients.id),
          eq(programEnrollments.status, "enrolled"),
        ))
        .where(inArray(patients.thoroughcareId, allTcIds));

      // Build tcId → programs map
      const programsByTcId = new Map<string, string[]>();
      for (const e of enrollmentRows) {
        if (!e.thoroughcareId) continue;
        if (!programsByTcId.has(e.thoroughcareId)) programsByTcId.set(e.thoroughcareId, []);
        programsByTcId.get(e.thoroughcareId)!.push(e.programType);
      }

      // Accumulate CPT code qualifications per (label, cptCode)
      const cptByMonthCode = new Map<string, Map<string, { count: number; revenue: number }>>();
      for (const mp of monthPairs) cptByMonthCode.set(mp.label, new Map());

      for (const row of tcRows) {
        const pair = monthPairs.find(mp => mp.year === row.year && mp.month === row.month);
        if (!pair) continue;
        const programs = programsByTcId.get(row.patientTcId ?? "") ?? [];
        if (programs.length === 0) continue;
        const codes = calcCptCodes(programs, Number(row.totalMinutes ?? 0));
        const monthMap = cptByMonthCode.get(pair.label)!;
        for (const code of codes) {
          const existing = monthMap.get(code) ?? { count: 0, revenue: 0 };
          existing.count++;
          existing.revenue += Math.round((CPT_INFO_TREND[code]?.rate ?? 0) * npMultiplier);
          monthMap.set(code, existing);
        }
      }

      // Collect all CPT codes that appear in any month, ordered by total revenue desc
      const codeTotals = new Map<string, number>();
      for (const monthMap of cptByMonthCode.values()) {
        for (const [code, d] of monthMap) {
          codeTotals.set(code, (codeTotals.get(code) ?? 0) + d.revenue);
        }
      }
      const allCptCodes = [...codeTotals.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);

      // Build series
      const series = allCptCodes.map(code => ({
        cptCode: code,
        description: CPT_INFO_TREND[code]?.description ?? code,
        program: CPT_INFO_TREND[code]?.program ?? "",
        rate: Math.round((CPT_INFO_TREND[code]?.rate ?? 0) * npMultiplier),
        data: monthPairs.map(mp => {
          const d = cptByMonthCode.get(mp.label)?.get(code) ?? { count: 0, revenue: 0 };
          return { month: mp.label, patientCount: d.count, revenue: d.revenue };
        }),
      }));

      // Totals per code (current month, prior month, all-time in range)
      const currentLabel = monthPairs[monthPairs.length - 1].label;
      const prevLabel = monthPairs[monthPairs.length - 2]?.label;
      const totalsByCode = Object.fromEntries(allCptCodes.map(code => {
        const s = series.find(s => s.cptCode === code)!;
        const curr = s.data.find(d => d.month === currentLabel) ?? { patientCount: 0, revenue: 0 };
        const prev = prevLabel ? (s.data.find(d => d.month === prevLabel) ?? { patientCount: 0, revenue: 0 }) : { patientCount: 0, revenue: 0 };
        const totalPatients = s.data.reduce((sum, d) => sum + d.patientCount, 0);
        const totalRevenue = s.data.reduce((sum, d) => sum + d.revenue, 0);
        return [code, { curr, prev, totalPatients, totalRevenue }];
      }));

      res.json({ months: monthPairs.map(m => m.label), series, totalsByCode, npMultiplier });
    } catch (err) {
      console.error("CPT trends error:", err);
      res.status(500).json({ error: "Failed to fetch CPT trends" });
    }
  });

  // ─── Billing Report ───────────────────────────────────────────────────────────

  app.get("/api/clinical/analytics/billing-report", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId = getRequestPracticeId(req);

      // NP reimbursement modifier (85% vs 100%)
      let npMultiplier = 1.0;
      if (practiceId) {
        const [cp] = await db.select({ billingProviderType: clinicProfiles.billingProviderType })
          .from(clinicProfiles).where(eq(clinicProfiles.practiceId, practiceId));
        if (cp?.billingProviderType === "NP") npMultiplier = 0.85;
      }

      const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);

      const [yearStr, monthStr] = month.split("-");
      const year = parseInt(yearStr);
      const monthNum = parseInt(monthStr);

      const startOfMonth = new Date(year, monthNum - 1, 1);
      const endOfMonth = new Date(year, monthNum, 0, 23, 59, 59, 999);

      const prevDate = new Date(year, monthNum - 2, 1);
      const prevYear = prevDate.getFullYear();
      const prevMonthNum = prevDate.getMonth() + 1;
      const startOfPrevMonth = new Date(prevYear, prevMonthNum - 1, 1);
      const endOfPrevMonth = new Date(prevYear, prevMonthNum, 0, 23, 59, 59, 999);

      const CPT_INFO: Record<string, { description: string; program: string; rate: number }> = {
        "99490": { description: "CCM 20+ min", program: "CCM", rate: 6200 },
        "99439": { description: "CCM Additional 20 min", program: "CCM", rate: 4700 },
        "99487": { description: "Complex CCM 60+ min", program: "CCM", rate: 13000 },
        "99457": { description: "RPM 20+ min", program: "RPM", rate: 5100 },
        "99458": { description: "RPM Additional 20 min", program: "RPM", rate: 4200 },
        "99454": { description: "RPM Device (16+ days)", program: "RPM", rate: 5500 },
        "99484": { description: "BHI 20+ min", program: "BHI", rate: 4900 },
      };

      function calcCodes(programs: string[], minutes: number, conditionCount: number): string[] {
        const codes: string[] = [];
        for (const prog of programs) {
          if (["CCM", "PCM", "BHI", "APCM"].includes(prog)) {
            if (minutes >= 20) codes.push("99490");
            if (minutes >= 40) codes.push("99439");
            if (minutes >= 60 && conditionCount >= 2) codes.push("99487");
          }
          if (["RPM", "RTM"].includes(prog)) {
            if (minutes >= 20) codes.push("99457");
            if (minutes >= 40) codes.push("99458");
            codes.push("99454");
          }
          if (prog === "BHI" && minutes >= 20) codes.push("99484");
        }
        return [...new Set(codes)];
      }

      const { patients: activePatients } = await storage.listPatients(practiceId, undefined, 1, 1000, "active");

      const cptCurrent: Record<string, { patientCount: number; revenue: number }> = {};
      const cptPrev: Record<string, { patientCount: number; revenue: number }> = {};
      const patientRows: any[] = [];
      let totalRevenueCurrent = 0;
      let totalRevenuePrev = 0;
      let billablePatientsCurrent = 0;

      if (activePatients.length > 0) {
        const TC_MONTHS_BILL = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
        const patientIds = activePatients.map(p => p.id);
        const currMonthAbbrev = TC_MONTHS_BILL[monthNum - 1];
        const prevMonthAbbrev = TC_MONTHS_BILL[prevMonthNum - 1];
        const currStartStr = startOfMonth.toISOString().slice(0, 10);
        const currEndStr = endOfMonth.toISOString().slice(0, 10);
        const prevStartStr = startOfPrevMonth.toISOString().slice(0, 10);
        const prevEndStr = endOfPrevMonth.toISOString().slice(0, 10);

        // Batch fetch all data in parallel
        const [allEnrollments, tcCurrLogs, tcPrevLogs, intCurrLogs, intPrevLogs] = await Promise.all([
          db.select({ patientId: programEnrollments.patientId, programType: programEnrollments.programType })
            .from(programEnrollments)
            .where(and(inArray(programEnrollments.patientId, patientIds), eq(programEnrollments.status, "enrolled"))),
          db.select({ patientTcId: tcStaffTimeLogs.patientTcId, totalMinutes: sum(tcStaffTimeLogs.minutes) })
            .from(tcStaffTimeLogs)
            .where(and(eq(tcStaffTimeLogs.month, currMonthAbbrev), eq(tcStaffTimeLogs.year, year), practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : sql`1=1`, isNotNull(tcStaffTimeLogs.patientTcId)))
            .groupBy(tcStaffTimeLogs.patientTcId),
          db.select({ patientTcId: tcStaffTimeLogs.patientTcId, totalMinutes: sum(tcStaffTimeLogs.minutes) })
            .from(tcStaffTimeLogs)
            .where(and(eq(tcStaffTimeLogs.month, prevMonthAbbrev), eq(tcStaffTimeLogs.year, prevYear), practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : sql`1=1`, isNotNull(tcStaffTimeLogs.patientTcId)))
            .groupBy(tcStaffTimeLogs.patientTcId),
          db.select({ patientId: timeLogs.patientId, totalSeconds: sum(timeLogs.durationSeconds) })
            .from(timeLogs)
            .where(and(inArray(timeLogs.patientId, patientIds), gte(timeLogs.logDate, currStartStr), lte(timeLogs.logDate, currEndStr)))
            .groupBy(timeLogs.patientId),
          db.select({ patientId: timeLogs.patientId, totalSeconds: sum(timeLogs.durationSeconds) })
            .from(timeLogs)
            .where(and(inArray(timeLogs.patientId, patientIds), gte(timeLogs.logDate, prevStartStr), lte(timeLogs.logDate, prevEndStr)))
            .groupBy(timeLogs.patientId),
        ]);

        // Build lookup maps
        const enrollsByPatient = new Map<number, string[]>();
        for (const e of allEnrollments) {
          if (!enrollsByPatient.has(e.patientId)) enrollsByPatient.set(e.patientId, []);
          enrollsByPatient.get(e.patientId)!.push(e.programType);
        }
        const tcCurrMin = new Map<string, number>();
        for (const l of tcCurrLogs) if (l.patientTcId) tcCurrMin.set(l.patientTcId, Number(l.totalMinutes ?? 0));
        const tcPrevMin = new Map<string, number>();
        for (const l of tcPrevLogs) if (l.patientTcId) tcPrevMin.set(l.patientTcId, Number(l.totalMinutes ?? 0));
        const intCurrMin = new Map<number, number>();
        for (const l of intCurrLogs) intCurrMin.set(l.patientId, Math.floor(Number(l.totalSeconds ?? 0) / 60));
        const intPrevMin = new Map<number, number>();
        for (const l of intPrevLogs) intPrevMin.set(l.patientId, Math.floor(Number(l.totalSeconds ?? 0) / 60));

        for (const p of activePatients) {
          const programs = enrollsByPatient.get(p.id) ?? [];
          const currMinutes = (p.thoroughcareId ? (tcCurrMin.get(p.thoroughcareId) ?? 0) : 0) + (intCurrMin.get(p.id) ?? 0);
          const prevMinutes = (p.thoroughcareId ? (tcPrevMin.get(p.thoroughcareId) ?? 0) : 0) + (intPrevMin.get(p.id) ?? 0);

          const currCodes = calcCodes(programs, currMinutes, 0);
          const prevCodes = calcCodes(programs, prevMinutes, 0);

          for (const code of currCodes) {
            const info = CPT_INFO[code];
            if (!info) continue;
            const adjRate = Math.round(info.rate * npMultiplier);
            if (!cptCurrent[code]) cptCurrent[code] = { patientCount: 0, revenue: 0 };
            cptCurrent[code].patientCount++;
            cptCurrent[code].revenue += adjRate;
            totalRevenueCurrent += adjRate;
          }
          if (currCodes.length > 0) billablePatientsCurrent++;

          for (const code of prevCodes) {
            const info = CPT_INFO[code];
            if (!info) continue;
            const adjRate = Math.round(info.rate * npMultiplier);
            if (!cptPrev[code]) cptPrev[code] = { patientCount: 0, revenue: 0 };
            cptPrev[code].patientCount++;
            cptPrev[code].revenue += adjRate;
            totalRevenuePrev += adjRate;
          }

          for (const code of currCodes) {
            const info = CPT_INFO[code];
            if (!info) continue;
            patientRows.push({
              patientId: p.id,
              patientName: `${p.lastName}, ${p.firstName}`,
              mrn: p.mrn ?? null,
              programs,
              minutesLogged: currMinutes,
              cptCode: code,
              description: info.description,
              program: info.program,
              projectedRevenue: Math.round(info.rate * npMultiplier),
            });
          }
        }
      }

      const allCodes = new Set([...Object.keys(cptCurrent), ...Object.keys(cptPrev)]);
      const byCptCode = Array.from(allCodes).map(code => {
        const curr = cptCurrent[code] || { patientCount: 0, revenue: 0 };
        const prev = cptPrev[code] || { patientCount: 0, revenue: 0 };
        const info = CPT_INFO[code] || { description: code, program: "—", rate: 0 };
        return {
          cptCode: code,
          description: info.description,
          program: info.program,
          patientCount: curr.patientCount,
          projectedRevenue: curr.revenue,
          prevPatientCount: prev.patientCount,
          prevRevenue: prev.revenue,
          change: curr.revenue - prev.revenue,
          changePct: prev.revenue > 0 ? Math.round(((curr.revenue - prev.revenue) / prev.revenue) * 100) : null,
          ratePerPatient: info.rate,
        };
      }).sort((a, b) => b.projectedRevenue - a.projectedRevenue);

      patientRows.sort((a, b) => b.projectedRevenue - a.projectedRevenue);

      const revenueChange = totalRevenueCurrent - totalRevenuePrev;
      const revenueChangePct = totalRevenuePrev > 0
        ? Math.round((revenueChange / totalRevenuePrev) * 100)
        : null;

      res.json({
        month,
        prevMonth: `${prevYear}-${String(prevMonthNum).padStart(2, "0")}`,
        npMultiplier,
        summary: {
          totalPatients: activePatients.length,
          totalBillablePatients: billablePatientsCurrent,
          totalProjectedRevenue: totalRevenueCurrent,
          prevMonthRevenue: totalRevenuePrev,
          revenueChange,
          revenueChangePct,
        },
        byCptCode,
        patients: patientRows,
      });
    } catch (error) {
      console.error("Billing report error:", error);
      res.status(500).json({ error: "Failed to generate billing report" });
    }
  });

  // ─── Clinical Automation Rules ────────────────────────────────────────────────

  app.get("/api/clinical/automation-rules", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const rules = await storage.getAutomationRules(practiceId ?? undefined);
      res.json(rules);
    } catch (error) {
      console.error("Get automation rules error:", error);
      res.status(500).json({ error: "Failed to load automation rules" });
    }
  });

  app.post("/api/clinical/automation-rules", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const rule = await storage.createAutomationRule({ ...req.body, practiceId });
      res.status(201).json(rule);
    } catch (error) {
      console.error("Create automation rule error:", error);
      res.status(500).json({ error: "Failed to create automation rule" });
    }
  });

  app.put("/api/clinical/automation-rules/:id", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const rule = await storage.updateAutomationRule(id, req.body);
      if (!rule) return res.status(404).json({ error: "Rule not found" });
      res.json(rule);
    } catch (error) {
      console.error("Update automation rule error:", error);
      res.status(500).json({ error: "Failed to update automation rule" });
    }
  });

  app.delete("/api/clinical/automation-rules/:id", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteAutomationRule(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Delete automation rule error:", error);
      res.status(500).json({ error: "Failed to delete automation rule" });
    }
  });

  app.get("/api/clinical/automation-rules/events", ...clinicalAuth, async (req, res) => {
    try {
      const ruleId = req.query.ruleId ? parseInt(req.query.ruleId as string) : undefined;
      const patientId = req.query.patientId ? parseInt(req.query.patientId as string) : undefined;
      const events = await storage.getAutomationRuleEvents({ ruleId, patientId, limit: 200 });
      res.json(events);
    } catch (error) {
      console.error("Get automation rule events error:", error);
      res.status(500).json({ error: "Failed to load events" });
    }
  });

  // ============================================================
  // Patient Documents
  // ============================================================

  app.get("/api/clinical/patients/:id/documents", ...clinicalAuth, async (req, res) => {
    try {
      const docs = await storage.getPatientDocuments(parseInt(req.params.id));
      res.json(docs.map(d => ({ ...d, fileData: undefined })));
    } catch (error) {
      res.status(500).json({ error: "Failed to get documents" });
    }
  });

  app.post("/api/clinical/patients/:id/documents", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const { filename, originalName, mimeType, fileSizeBytes, category, description, fileData } = req.body;
      if (!filename || !fileData) return res.status(400).json({ error: "filename and fileData required" });
      const authorName = req.adminUser?.name || req.adminUser?.email || "Unknown";
      const doc = await storage.createPatientDocument({
        patientId,
        filename,
        originalName: originalName || filename,
        mimeType: mimeType || "application/octet-stream",
        fileSizeBytes: fileSizeBytes || 0,
        category: category || "general",
        description: description || null,
        uploadedBy: req.adminUser?.id,
        uploadedByName: authorName,
        fileData,
      });
      res.status(201).json({ ...doc, fileData: undefined });
    } catch (error) {
      console.error("Upload document error:", error);
      res.status(500).json({ error: "Failed to upload document" });
    }
  });

  app.get("/api/clinical/patients/:patientId/documents/:id/download", ...clinicalAuth, async (req, res) => {
    try {
      const docs = await storage.getPatientDocuments(parseInt(req.params.patientId));
      const doc = docs.find(d => d.id === parseInt(req.params.id));
      if (!doc) return res.status(404).json({ error: "Document not found" });
      const buf = Buffer.from(doc.fileData as string, "base64");
      res.setHeader("Content-Type", doc.mimeType || "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename="${doc.originalName || doc.filename}"`);
      res.send(buf);
    } catch (error) {
      res.status(500).json({ error: "Failed to download document" });
    }
  });

  app.delete("/api/clinical/patients/:patientId/documents/:id", ...clinicalAuth, async (req, res) => {
    try {
      await storage.deletePatientDocument(parseInt(req.params.id));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete document" });
    }
  });

  // ============================================================
  // Chart Banner Notes
  // ============================================================

  app.put("/api/clinical/patients/:id/banner-notes", ...clinicalAuth, async (req, res) => {
    try {
      await storage.updatePatientBannerNotes(parseInt(req.params.id), req.body.notes ?? "");
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to update banner notes" });
    }
  });

  // ============================================================
  // User Proxy Assignment
  // ============================================================

  app.put("/api/clinical/users/:id/proxy", adminAuth, async (req, res) => {
    try {
      const userId = parseInt(req.params.id);
      const { proxyUserId, proxyStartDate, proxyEndDate } = req.body;
      const updated = await storage.setUserProxy(userId, proxyUserId ?? null, proxyStartDate ?? null, proxyEndDate ?? null);
      if (!updated) return res.status(404).json({ error: "User not found" });
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: "Failed to set proxy" });
    }
  });

  app.get("/api/clinical/users", ...clinicalAuth, async (req, res) => {
    try {
      const users = await storage.getAdminUsers();
      res.json(users.map(u => ({ id: u.id, name: u.name, email: u.email, role: u.role, proxyUserId: u.proxyUserId, proxyStartDate: u.proxyStartDate, proxyEndDate: u.proxyEndDate })));
    } catch (error) {
      res.status(500).json({ error: "Failed to get users" });
    }
  });

  // ============================================================
  // Calls Center — cross-patient call log
  // ============================================================

  app.get("/api/clinical/calls", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId: number | null = req.practiceId ?? null;
      const { outcome, contactType, from, to, limit: limitParam } = req.query as Record<string, string>;
      const limitVal = Math.min(parseInt(limitParam || "200"), 500);

      let query = db
        .select({
          id: callLogs.id,
          patientId: callLogs.patientId,
          patientName: sql<string>`${patients.firstName} || ' ' || ${patients.lastName}`,
          practiceId: callLogs.practiceId,
          userId: callLogs.userId,
          programType: callLogs.programType,
          contactType: callLogs.contactType,
          outcome: callLogs.outcome,
          phoneNumber: callLogs.phoneNumber,
          callDurationSeconds: callLogs.callDurationSeconds,
          notes: callLogs.notes,
          callStartedAt: callLogs.callStartedAt,
          createdAt: callLogs.createdAt,
        })
        .from(callLogs)
        .leftJoin(patients, eq(callLogs.patientId, patients.id))
        .orderBy(desc(callLogs.createdAt))
        .limit(limitVal) as any;

      const rows = await query;

      let filtered = rows as any[];
      if (practiceId) filtered = filtered.filter((r: any) => r.practiceId === practiceId);
      if (outcome) filtered = filtered.filter((r: any) => r.outcome === outcome);
      if (contactType) filtered = filtered.filter((r: any) => r.contactType === contactType);
      if (from) filtered = filtered.filter((r: any) => r.createdAt >= new Date(from));
      if (to) filtered = filtered.filter((r: any) => r.createdAt <= new Date(to));

      res.json(filtered);
    } catch (error) {
      console.error("Error fetching calls:", error);
      res.status(500).json({ error: "Failed to fetch calls" });
    }
  });

  app.post("/api/clinical/calls", ...clinicalAuth, async (req: any, res) => {
    try {
      const user = req.adminUser;
      const practiceId = req.practiceId ?? req.body.practiceId ?? 0;
      const data = insertCallLogSchema.parse({
        ...req.body,
        userId: user?.id ?? 0,
        practiceId,
      });
      const log = await storage.createCallLog(data);
      res.status(201).json(log);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create call log" });
    }
  });

  // ============================================================
  // Messages Inbox — cross-patient unified messages
  // ============================================================

  app.get("/api/clinical/messages-inbox", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId: number | null = req.practiceId ?? null;
      const { messageType, pinned, limit: limitParam } = req.query as Record<string, string>;
      const limitVal = Math.min(parseInt(limitParam || "200"), 500);

      const rows = await db
        .select({
          id: careTeamMessages.id,
          patientId: careTeamMessages.patientId,
          patientName: sql<string>`${patients.firstName} || ' ' || ${patients.lastName}`,
          practiceId: patients.practiceId,
          authorId: careTeamMessages.authorId,
          authorName: careTeamMessages.authorName,
          message: careTeamMessages.message,
          messageType: careTeamMessages.messageType,
          isPinned: careTeamMessages.isPinned,
          createdAt: careTeamMessages.createdAt,
        })
        .from(careTeamMessages)
        .leftJoin(patients, eq(careTeamMessages.patientId, patients.id))
        .orderBy(desc(careTeamMessages.createdAt))
        .limit(limitVal);

      let filtered = rows as any[];
      if (practiceId) filtered = filtered.filter((r: any) => r.practiceId === practiceId);
      if (messageType) filtered = filtered.filter((r: any) => r.messageType === messageType);
      if (pinned === "true") filtered = filtered.filter((r: any) => r.isPinned);

      res.json(filtered);
    } catch (error) {
      console.error("Error fetching messages inbox:", error);
      res.status(500).json({ error: "Failed to fetch messages inbox" });
    }
  });

  app.post("/api/clinical/messages-inbox", ...clinicalAuth, async (req: any, res) => {
    try {
      const user = req.adminUser;
      const data = insertCareTeamMessageSchema.parse({
        ...req.body,
        authorId: user?.id ?? 1,
        authorName: user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.username : "Unknown",
      });
      const msg = await storage.createCareTeamMessage(data);
      res.status(201).json(msg);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create message" });
    }
  });

  // ── SMART Goals ──────────────────────────────────────────────────────────
  app.get("/api/clinical/patients/:id/smart-goals", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const rows = await db.select().from(smartGoals)
        .where(eq(smartGoals.patientId, patientId))
        .orderBy(desc(smartGoals.createdAt));
      res.json(rows);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch SMART goals" });
    }
  });

  app.post("/api/clinical/patients/:id/smart-goals", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const data = insertSmartGoalSchema.parse({ ...req.body, patientId });
      const [goal] = await db.insert(smartGoals).values(data).returning();
      res.status(201).json(goal);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create SMART goal" });
    }
  });

  app.put("/api/clinical/smart-goals/:goalId", ...clinicalAuth, async (req: any, res) => {
    try {
      const goalId = parseInt(req.params.goalId);
      const { id: _id, createdAt: _c, ...body } = req.body;
      const [updated] = await db.update(smartGoals)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(smartGoals.id, goalId))
        .returning();
      if (!updated) return res.status(404).json({ error: "Goal not found" });
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: "Failed to update SMART goal" });
    }
  });

  app.delete("/api/clinical/smart-goals/:goalId", ...clinicalAuth, async (req: any, res) => {
    try {
      const goalId = parseInt(req.params.goalId);
      await db.delete(smartGoals).where(eq(smartGoals.id, goalId));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete SMART goal" });
    }
  });

  // ============================================================
  // Patient Phones — multi-number support
  // ============================================================

  app.get("/api/clinical/patients/:id/phones", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const phones = await db.select().from(patientPhones)
        .where(eq(patientPhones.patientId, patientId))
        .orderBy(desc(patientPhones.isPrimary), patientPhones.phoneType);
      res.json(phones);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch patient phones" });
    }
  });

  app.post("/api/clinical/patients/:id/phones", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const data = insertPatientPhoneSchema.parse({ ...req.body, patientId });
      if (data.isPrimary) {
        await db.update(patientPhones)
          .set({ isPrimary: false, updatedAt: new Date() })
          .where(eq(patientPhones.patientId, patientId));
      }
      const [phone] = await db.insert(patientPhones).values(data).returning();
      res.status(201).json(phone);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to add patient phone" });
    }
  });

  app.put("/api/clinical/patient-phones/:phoneId", ...clinicalAuth, async (req: any, res) => {
    try {
      const phoneId = parseInt(req.params.phoneId);
      const { id: _id, createdAt: _c, patientId, ...body } = req.body;
      if (body.isPrimary && patientId) {
        await db.update(patientPhones)
          .set({ isPrimary: false, updatedAt: new Date() })
          .where(eq(patientPhones.patientId, patientId));
      }
      const [updated] = await db.update(patientPhones)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(patientPhones.id, phoneId))
        .returning();
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: "Failed to update patient phone" });
    }
  });

  app.delete("/api/clinical/patient-phones/:phoneId", ...clinicalAuth, async (req: any, res) => {
    try {
      const phoneId = parseInt(req.params.phoneId);
      await db.delete(patientPhones).where(eq(patientPhones.id, phoneId));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete patient phone" });
    }
  });

  // ============================================================
  // Carrier Lookup — detect landline vs mobile via Twilio Lookup
  // ============================================================

  app.post("/api/clinical/patient-phones/:phoneId/carrier-lookup", ...clinicalAuth, async (req: any, res) => {
    try {
      const phoneId = parseInt(req.params.phoneId);
      const [phoneRecord] = await db.select().from(patientPhones)
        .where(eq(patientPhones.id, phoneId));
      if (!phoneRecord) return res.status(404).json({ error: "Phone not found" });

      const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
      const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
      if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
        return res.status(503).json({ error: "Twilio not configured" });
      }

      const twilio = (await import("twilio")).default;
      const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
      const lookup = await client.lookups.v1.phoneNumbers(phoneRecord.phoneNumber)
        .fetch({ type: ["carrier"] });

      const carrierType = lookup.carrier?.type || null;
      const isMobile = carrierType === "mobile" || carrierType === "voip";

      const [updated] = await db.update(patientPhones)
        .set({ isMobile, carrierLookedUp: true, updatedAt: new Date() })
        .where(eq(patientPhones.id, phoneId))
        .returning();

      res.json({ success: true, isMobile, carrierType, phone: updated });
    } catch (error) {
      console.error("Carrier lookup error:", error);
      res.status(500).json({ error: "Carrier lookup failed" });
    }
  });

  // Bulk carrier lookup for all unchecked phones for a patient
  app.post("/api/clinical/patients/:id/carrier-lookup", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const unchecked = await db.select().from(patientPhones)
        .where(and(
          eq(patientPhones.patientId, patientId),
          eq(patientPhones.carrierLookedUp, false)
        ));

      if (unchecked.length === 0) return res.json({ success: true, updated: 0, results: [] });

      const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
      const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
      if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
        return res.status(503).json({ error: "Twilio not configured" });
      }

      const twilio = (await import("twilio")).default;
      const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
      const results: Array<{ phoneId: number; phoneNumber: string; isMobile: boolean | null; carrierType: string | null }> = [];

      for (const phone of unchecked) {
        try {
          const lookup = await client.lookups.v1.phoneNumbers(phone.phoneNumber)
            .fetch({ type: ["carrier"] });
          const carrierType = lookup.carrier?.type || null;
          const isMobile = carrierType === "mobile" || carrierType === "voip";
          await db.update(patientPhones)
            .set({ isMobile, carrierLookedUp: true, updatedAt: new Date() })
            .where(eq(patientPhones.id, phone.id));
          results.push({ phoneId: phone.id, phoneNumber: phone.phoneNumber, isMobile, carrierType });
        } catch (e) {
          results.push({ phoneId: phone.id, phoneNumber: phone.phoneNumber, isMobile: null, carrierType: null });
        }
      }

      res.json({ success: true, updated: results.filter(r => r.isMobile !== null).length, results });
    } catch (error) {
      console.error("Bulk carrier lookup error:", error);
      res.status(500).json({ error: "Bulk carrier lookup failed" });
    }
  });

  // ============================================================
  // Call Attempts — log per-phone attempts
  // ============================================================

  app.get("/api/clinical/patients/:id/call-attempts", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const attempts = await db.select().from(callAttempts)
        .where(eq(callAttempts.patientId, patientId))
        .orderBy(desc(callAttempts.attemptedAt));
      res.json(attempts);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch call attempts" });
    }
  });

  app.post("/api/clinical/call-attempts", ...clinicalAuth, async (req: any, res) => {
    try {
      const user = req.adminUser;
      const data = insertCallAttemptSchema.parse({
        ...req.body,
        careManagerId: user?.id,
      });

      const [attempt] = await db.insert(callAttempts).values(data).returning();

      if (data.patientPhoneId) {
        const currentPhone = await db.select().from(patientPhones)
          .where(eq(patientPhones.id, data.patientPhoneId)).limit(1);
        if (currentPhone.length > 0) {
          const newCount = currentPhone[0].attemptCount + 1;
          const exhausted = newCount >= 3 && data.outcome !== 'reached';
          await db.update(patientPhones)
            .set({ attemptCount: newCount, isExhausted: exhausted, updatedAt: new Date() })
            .where(eq(patientPhones.id, data.patientPhoneId));
        }
      }

      res.status(201).json(attempt);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to log call attempt" });
    }
  });

  // ============================================================
  // Scheduled Follow-ups — post-call follow-up workflow
  // ============================================================

  app.get("/api/clinical/followups", ...clinicalAuth, async (req: any, res) => {
    try {
      const user = req.adminUser;
      const userId = req.query.userId ? parseInt(req.query.userId as string) : user?.id;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

      const followups = await db.select().from(scheduledFollowups)
        .where(and(
          eq(scheduledFollowups.careManagerId, userId),
          startDate ? gte(scheduledFollowups.scheduledDate, startDate) : undefined,
          endDate ? lte(scheduledFollowups.scheduledDate, endDate) : undefined,
        ))
        .orderBy(scheduledFollowups.scheduledDate);

      res.json(followups);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch follow-ups" });
    }
  });

  app.post("/api/clinical/followups", ...clinicalAuth, async (req: any, res) => {
    try {
      const user = req.adminUser;
      const data = insertScheduledFollowupSchema.parse({
        ...req.body,
        careManagerId: req.body.careManagerId || user?.id,
      });

      const [followup] = await db.insert(scheduledFollowups).values(data).returning();

      const callTypeToEventType: Record<string, string> = {
        ccm: "ccm_call",
        rpm: "rpm_call",
        bhi: "bhi_call",
        outreach: "outreach_call",
        general: "follow_up",
      };
      const eventType = callTypeToEventType[data.callType] || "follow_up";

      let patientName = "";
      if (data.patientId) {
        const patient = await storage.getPatient(data.patientId);
        if (patient) patientName = `${patient.firstName} ${patient.lastName}`.trim();
      }

      const startTime = new Date(data.scheduledDate);
      const endTime = new Date(startTime.getTime() + 20 * 60000);

      const [event] = await db.insert(calendarEvents).values({
        userId: data.careManagerId,
        patientId: data.patientId,
        title: patientName ? `Follow-up: ${patientName}` : "Follow-up Call",
        eventType,
        startTime,
        endTime,
        status: "scheduled",
        notes: data.notes || "Scheduled from post-call workflow",
      }).returning();

      await db.update(scheduledFollowups)
        .set({ calendarEventId: event.id, updatedAt: new Date() })
        .where(eq(scheduledFollowups.id, followup.id));

      res.status(201).json({ followup: { ...followup, calendarEventId: event.id }, calendarEvent: event });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      console.error("Failed to create follow-up:", error);
      res.status(500).json({ error: "Failed to create follow-up" });
    }
  });

  app.put("/api/clinical/followups/:id", ...clinicalAuth, async (req: any, res) => {
    try {
      const followupId = parseInt(req.params.id);
      const { id: _id, createdAt: _c, ...body } = req.body;
      const [updated] = await db.update(scheduledFollowups)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(scheduledFollowups.id, followupId))
        .returning();
      if (!updated) return res.status(404).json({ error: "Follow-up not found" });
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: "Failed to update follow-up" });
    }
  });

  // ============================================================
  // Post-Call Outcome — log call result and return attempt count
  // ============================================================

  app.post("/api/clinical/post-call-outcome", ...clinicalAuth, async (req: any, res) => {
    try {
      const user = req.adminUser;
      const {
        patientId,
        phoneNumber,
        patientPhoneId,
        outcome,
        durationSeconds,
        notes,
        voiceCallLogId,
      } = req.body;

      if (!patientId || !outcome) {
        return res.status(400).json({ error: "patientId and outcome are required" });
      }

      const [attempt] = await db.insert(callAttempts).values({
        patientId,
        patientPhoneId: patientPhoneId || null,
        phoneNumber: phoneNumber || "",
        careManagerId: user.id,
        outcome,
        durationSeconds: durationSeconds || null,
        notes: notes || null,
        voiceCallLogId: voiceCallLogId || null,
        attemptedAt: new Date(),
      }).returning();

      let attemptCount = 0;
      let isExhausted = false;
      let resolvedPhoneId: number | null = patientPhoneId || null;

      if (!resolvedPhoneId && phoneNumber) {
        const matchingPhone = await db.select().from(patientPhones)
          .where(and(eq(patientPhones.patientId, patientId), eq(patientPhones.phoneNumber, phoneNumber)))
          .limit(1);
        if (matchingPhone.length > 0) resolvedPhoneId = matchingPhone[0].id;
      }

      if (resolvedPhoneId) {
        const [phoneRecord] = await db.select().from(patientPhones)
          .where(eq(patientPhones.id, resolvedPhoneId));
        if (phoneRecord) {
          const isFailedOutcome = outcome !== 'reached';
          const newFailedCount = isFailedOutcome ? phoneRecord.attemptCount + 1 : phoneRecord.attemptCount;
          const exhausted = newFailedCount >= 3;
          await db.update(patientPhones)
            .set({ attemptCount: newFailedCount, isExhausted: exhausted, updatedAt: new Date() })
            .where(eq(patientPhones.id, resolvedPhoneId));
          attemptCount = newFailedCount;
          isExhausted = exhausted;
        }
      } else {
        const failedAttempts = await db.select().from(callAttempts)
          .where(and(
            eq(callAttempts.patientId, patientId),
            eq(callAttempts.phoneNumber, phoneNumber || ""),
            ne(callAttempts.outcome, 'reached')
          ));
        attemptCount = failedAttempts.length;
        isExhausted = attemptCount >= 3;
      }

      type PhoneRecord = typeof patientPhones.$inferSelect;
      let nextPhoneSuggestion: PhoneRecord | null = null;
      if (isExhausted && resolvedPhoneId) {
        const allPatientPhones = await db.select().from(patientPhones)
          .where(and(eq(patientPhones.patientId, patientId), ne(patientPhones.id, resolvedPhoneId)));
        nextPhoneSuggestion = allPatientPhones.find(p => !p.isExhausted) ?? null;
      }

      const patient = await storage.getPatient(patientId);
      const emergencyContactPrompt = isExhausted && !nextPhoneSuggestion && patient?.emergencyContactPhone
        ? {
            name: patient.emergencyContactName,
            phone: patient.emergencyContactPhone,
            message: `Hi, this is [Your Name] from [Practice Name] care management. We've been trying to reach your family member for a scheduled care call. Could you please have them call us back at [Clinic Number]? Thank you.`
          }
        : null;

      res.json({
        success: true,
        attempt,
        attemptCount,
        isExhausted,
        nextPhoneSuggestion,
        emergencyContactPrompt,
      });
    } catch (error) {
      console.error("Post-call outcome error:", error);
      res.status(500).json({ error: "Failed to log call outcome" });
    }
  });

  // ============================================================
  // PRN Eligibility — compute whether a patient meets PRN requirements
  // Rules:
  //   - minimum 6 total call attempts
  //   - all available phone numbers attempted (patient + emergency contact if exists)
  //   - emergency contact attempted if patient has one
  //   - minimum 60 days since last successful contact (outcome: successful_*)
  // ============================================================

  const SUCCESSFUL_OUTCOMES = ["successful_patient", "successful_advocate", "successful_pharmacy", "successful_provider", "successful_other"];
  const MIN_CALL_ATTEMPTS = 6;
  const PRN_DAYS_THRESHOLD = 60;

  app.get("/api/clinical/patients/:id/prn-eligibility", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      const patient = await storage.getPatient(patientId);
      if (!patient) return res.status(404).json({ error: "Patient not found" });

      const logs = await storage.getCallLogs(patientId);

      const totalAttempts = logs.length;
      const successfulLogs = logs.filter((l: any) => SUCCESSFUL_OUTCOMES.includes(l.outcome || ""));
      const lastSuccessful = successfulLogs.length > 0
        ? successfulLogs.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0]
        : null;

      const daysSinceContact = lastSuccessful
        ? Math.floor((Date.now() - new Date(lastSuccessful.createdAt).getTime()) / 86400000)
        : null;

      const numbersAttempted = new Set(logs.map((l: any) => l.phoneNumber).filter(Boolean));
      const patientHasPhone = !!patient.phone;
      const patientHasEmergencyContact = !!patient.emergencyContactPhone;
      const primaryAttempted = !patientHasPhone || numbersAttempted.has(patient.phone);
      const emergencyAttempted = !patientHasEmergencyContact || numbersAttempted.has(patient.emergencyContactPhone);

      const requirements = {
        minAttempts: { met: totalAttempts >= MIN_CALL_ATTEMPTS, required: MIN_CALL_ATTEMPTS, actual: totalAttempts, label: `Minimum ${MIN_CALL_ATTEMPTS} call attempts` },
        allNumbersTried: { met: primaryAttempted, label: "All patient phone numbers attempted" },
        emergencyContactTried: { met: emergencyAttempted, label: patientHasEmergencyContact ? "Emergency contact attempted" : "Emergency contact attempted (none on file)" },
        daysSinceContact: { met: daysSinceContact !== null && daysSinceContact >= PRN_DAYS_THRESHOLD, required: PRN_DAYS_THRESHOLD, actual: daysSinceContact, label: `60+ days since last successful contact` },
      };

      const eligible = Object.values(requirements).every(r => r.met);

      res.json({
        eligible,
        requirements,
        totalAttempts,
        daysSinceContact,
        lastSuccessfulContactDate: lastSuccessful?.createdAt || null,
        emergencyContactOnFile: patientHasEmergencyContact,
        numbersAttempted: Array.from(numbersAttempted),
      });
    } catch (error) {
      console.error("PRN eligibility error:", error);
      res.status(500).json({ error: "Failed to compute PRN eligibility" });
    }
  });

  // Submit patient to PRN queue
  app.post("/api/clinical/patients/:id/prn-submit", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      const patient = await storage.getPatient(patientId);
      if (!patient) return res.status(404).json({ error: "Patient not found" });

      const user = req.adminUser;
      const practiceId = req.practiceId || patient.practiceId;

      const logs = await storage.getCallLogs(patientId);
      const totalAttempts = logs.length;
      const successfulLogs = logs.filter((l: any) => SUCCESSFUL_OUTCOMES.includes(l.outcome || ""));
      const lastSuccessful = successfulLogs.length > 0
        ? successfulLogs.sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0]
        : null;
      const daysSinceContact = lastSuccessful ? Math.floor((Date.now() - new Date(lastSuccessful.createdAt).getTime()) / 86400000) : null;
      const numbersAttempted = Array.from(new Set(logs.map((l: any) => l.phoneNumber).filter(Boolean)));
      const emergencyContactAttempted = patient.emergencyContactPhone ? numbersAttempted.includes(patient.emergencyContactPhone) : false;

      const recentAttempts = logs.slice(0, 10).map((l: any) => `${new Date(l.createdAt).toLocaleDateString()} — ${l.outcome || "unknown"} (${l.phoneNumber || "unknown number"})`);
      const commHistorySummary = `${totalAttempts} total call attempts. Last successful contact: ${lastSuccessful ? new Date(lastSuccessful.createdAt).toLocaleDateString() : "never"}. Numbers tried: ${numbersAttempted.join(", ") || "none"}.\n\nRecent attempts:\n${recentAttempts.join("\n")}`;

      const entry = await db.insert(prnQueueEntries).values({
        patientId,
        practiceId,
        submittedByUserId: user?.id || 0,
        submittedByName: user?.name || null,
        status: "pending_review",
        totalCallAttempts: totalAttempts,
        successfulCallAttempts: successfulLogs.length,
        numbersAttempted: numbersAttempted.join(","),
        emergencyContactAttempted,
        daysSinceLastContact: daysSinceContact,
        lastSuccessfulContactDate: lastSuccessful ? new Date(lastSuccessful.createdAt) : null,
        commHistorySummary,
      }).returning();

      await storage.updatePatient(patientId, { status: "prn" });

      res.json({ success: true, entry: entry[0] });
    } catch (error) {
      console.error("PRN submit error:", error);
      res.status(500).json({ error: "Failed to submit PRN" });
    }
  });

  // List PRN queue (admin/operations only)
  app.get("/api/clinical/prn-queue", ...clinicalAuth, async (req: any, res) => {
    try {
      const practiceId: number | null = req.practiceId ?? null;
      let query = db
        .select({
          id: prnQueueEntries.id,
          patientId: prnQueueEntries.patientId,
          patientName: sql<string>`${patients.firstName} || ' ' || ${patients.lastName}`,
          practiceId: prnQueueEntries.practiceId,
          submittedByName: prnQueueEntries.submittedByName,
          status: prnQueueEntries.status,
          totalCallAttempts: prnQueueEntries.totalCallAttempts,
          successfulCallAttempts: prnQueueEntries.successfulCallAttempts,
          daysSinceLastContact: prnQueueEntries.daysSinceLastContact,
          emergencyContactAttempted: prnQueueEntries.emergencyContactAttempted,
          lastSuccessfulContactDate: prnQueueEntries.lastSuccessfulContactDate,
          commHistorySummary: prnQueueEntries.commHistorySummary,
          createdAt: prnQueueEntries.createdAt,
          reviewedByName: prnQueueEntries.reviewedByName,
          reviewedAt: prnQueueEntries.reviewedAt,
          reviewNotes: prnQueueEntries.reviewNotes,
        })
        .from(prnQueueEntries)
        .leftJoin(patients, eq(prnQueueEntries.patientId, patients.id))
        .orderBy(desc(prnQueueEntries.createdAt)) as any;

      const rows = await query;
      const filtered = practiceId ? rows.filter((r: any) => r.practiceId === practiceId) : rows;
      res.json(filtered);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch PRN queue" });
    }
  });

  // ============================================================
  // Emergency Contact SMS — HIPAA-safe callback request
  // ============================================================

  app.post("/api/clinical/emergency-contact-sms", ...clinicalAuth, async (req: any, res) => {
    try {
      const { patientId, toPhone, message, clinicId } = req.body;
      if (!patientId || !toPhone || !message) {
        return res.status(400).json({ error: "patientId, toPhone, and message are required" });
      }

      const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
      const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;

      if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
        return res.status(503).json({ error: "SMS not configured" });
      }

      const { default: twilio } = await import("twilio");
      const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

      let fromNumber: string | null = null;
      if (clinicId) {
        const { clinicPhoneConfig } = await import("@shared/schema");
        const cfg = await db.select().from(clinicPhoneConfig)
          .where(eq(clinicPhoneConfig.clinicId, clinicId)).limit(1);
        fromNumber = cfg[0]?.twilioPhoneNumber || null;
      }

      if (!fromNumber) {
        const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;
        if (!messagingServiceSid) {
          return res.status(503).json({ error: "No outbound SMS number available" });
        }
        await client.messages.create({ body: message, messagingServiceSid, to: toPhone });
      } else {
        await client.messages.create({ body: message, from: fromNumber, to: toPhone });
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Emergency contact SMS error:", error);
      res.status(500).json({ error: "Failed to send SMS" });
    }
  });

  // ============================================================
  // Communication Risk — check 60-day alert for patient chart open
  // ============================================================

  app.get("/api/clinical/patients/:id/comm-risk", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      const CCM_CODES_SET = new Set(["99490","99487","99439","99489","99491"]);
      const candidates: Date[] = [];

      // 1. Internal Lynk call logs — successful outcomes
      const logs = await storage.getCallLogs(patientId);
      const successfulLogs = logs.filter((l: any) => SUCCESSFUL_OUTCOMES.includes(l.outcome || ""));
      for (const l of successfulLogs) {
        if (l.createdAt) candidates.push(new Date(l.createdAt));
      }

      // 2. TC appointments — "fulfilled" status implies successful patient contact
      const appts = await db.select({ startDate: tcAppointments.startDate, status: tcAppointments.status })
        .from(tcAppointments)
        .where(and(
          eq(tcAppointments.patientId, patientId),
          eq(tcAppointments.status, "fulfilled"),
        ));
      for (const appt of appts) {
        if (appt.startDate) candidates.push(new Date(appt.startDate));
      }

      // 3. TC claims — any billed CCM claim proves successful patient contact that month;
      //    use created_date as proxy for when the interaction occurred.
      const claims = await db.select({ createdDate: tcClaims.createdDate, procedures: tcClaims.procedures })
        .from(tcClaims)
        .where(eq(tcClaims.patientId, patientId));
      for (const claim of claims) {
        let hasCcm = false;
        try {
          const procs = typeof claim.procedures === "string" ? JSON.parse(claim.procedures) : (claim.procedures || []);
          hasCcm = procs.some((p: any) => CCM_CODES_SET.has(p.code));
        } catch { /* ignore */ }
        if (hasCcm && claim.createdDate) candidates.push(new Date(claim.createdDate));
      }

      // Pick the most recent successful contact across all sources
      const lastContactDate = candidates.length > 0
        ? new Date(Math.max(...candidates.map(d => d.getTime())))
        : null;

      const daysSinceContact = lastContactDate
        ? Math.floor((Date.now() - lastContactDate.getTime()) / 86400000)
        : null;

      const isCommRisk = daysSinceContact === null || daysSinceContact >= 60;

      res.json({
        isCommRisk,
        daysSinceContact,
        lastSuccessfulContactDate: lastContactDate?.toISOString() || null,
        threshold: 60,
      });
    } catch (error) {
      res.status(500).json({ error: "Failed to compute communication risk" });
    }
  });

  // Log dismissal of 60-day alert
  app.post("/api/clinical/patients/:id/comm-risk/dismiss", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });

      const user = req.adminUser;
      const { daysSinceContact, lastContactDate } = req.body;

      await db.insert(commRiskDismissals).values({
        patientId,
        dismissedByUserId: user?.id || 0,
        dismissedByName: user?.name || null,
        daysSinceContact: daysSinceContact || null,
        lastContactDate: lastContactDate ? new Date(lastContactDate) : null,
      });

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to log dismissal" });
    }
  });

  // ============================================================
  // Admin Reports — restricted to admin/super_admin
  // ============================================================

  const adminReportsAuth = [...clinicalAuth];

  // Report: Patients with no follow-up scheduled
  app.get("/api/clinical/reports/no-followup", ...adminReportsAuth, async (req: any, res) => {
    try {
      const practiceId: number | null = req.practiceId ?? null;

      const now = new Date();
      const activePatients = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          lastName: patients.lastName,
          assignedCareManagerId: patients.assignedCareManagerId,
          careManagerName: patients.careManagerName,
          practiceId: patients.practiceId,
          status: patients.status,
        })
        .from(patients)
        .where(and(
          eq(patients.status, "active"),
          practiceId ? eq(patients.practiceId, practiceId) : sql`1=1`,
        ));

      const scheduledPatientIds = await db
        .select({ patientId: calendarEvents.patientId })
        .from(calendarEvents)
        .where(and(
          eq(calendarEvents.status, "scheduled"),
          gte(calendarEvents.startTime, now),
        ));
      const scheduledSet = new Set(scheduledPatientIds.map((r: any) => r.patientId));

      const callLogLatest = await db
        .select({
          patientId: callLogs.patientId,
          createdAt: sql<string>`MAX(${callLogs.createdAt})`,
        })
        .from(callLogs)
        .groupBy(callLogs.patientId);
      const lastContactMap = new Map(callLogLatest.map((r: any) => [r.patientId, r.createdAt]));

      const result = activePatients
        .filter((p: any) => !scheduledSet.has(p.id))
        .map((p: any) => ({
          ...p,
          lastContactDate: lastContactMap.get(p.id) || null,
        }));

      res.json(result);
    } catch (error) {
      console.error("No-followup report error:", error);
      res.status(500).json({ error: "Failed to generate report" });
    }
  });

  // Bulk assign follow-ups from no-followup report
  app.post("/api/clinical/reports/no-followup/bulk-assign", ...adminReportsAuth, async (req: any, res) => {
    try {
      const user = req.adminUser;
      const practiceId = req.practiceId || 0;
      const { patientIds, dueDate } = req.body;
      if (!Array.isArray(patientIds) || patientIds.length === 0) {
        return res.status(400).json({ error: "patientIds required" });
      }

      const tasks = await db.insert(clinicalTasks).values(
        patientIds.map((pid: number) => ({
          patientId: pid,
          createdBy: user?.id || 0,
          assignedTo: user?.id || 0,
          title: "Follow-up required — no scheduled contact",
          priority: "high",
          status: "pending",
          dueDate: dueDate || null,
          source: "admin_report",
          isAdminTask: true,
        }))
      ).returning();

      res.json({ success: true, created: tasks.length });
    } catch (error) {
      res.status(500).json({ error: "Failed to bulk assign follow-ups" });
    }
  });

  // Report: CM call activity
  app.get("/api/clinical/reports/cm-call-activity", ...adminReportsAuth, async (req: any, res) => {
    try {
      const practiceId: number | null = req.practiceId ?? null;
      const { days: daysParam } = req.query as Record<string, string>;
      const days = parseInt(daysParam || "30");
      const since = new Date(Date.now() - days * 86400000);

      const allUsers = await storage.getAdminUsers();
      const cms = allUsers.filter((u: any) => u.role === "care_coordinator");

      const recentCalls = await db
        .select({
          userId: callLogs.userId,
          outcome: callLogs.outcome,
          callDurationSeconds: callLogs.callDurationSeconds,
          createdAt: callLogs.createdAt,
          practiceId: callLogs.practiceId,
        })
        .from(callLogs)
        .where(gte(callLogs.createdAt, since));

      const filteredCalls = practiceId ? recentCalls.filter((c: any) => c.practiceId === practiceId) : recentCalls;

      const FLAG_WINDOW_START_HOUR = 14;
      const FLAG_WINDOW_END_HOUR = 16;
      const FLAG_CONSECUTIVE_DAYS = 5;

      const result = cms.map((cm: any) => {
        const myCalls = filteredCalls.filter((c: any) => c.userId === cm.id);
        const successfulCalls = myCalls.filter((c: any) => SUCCESSFUL_OUTCOMES.includes(c.outcome || ""));
        const durations = myCalls.filter((c: any) => (c.callDurationSeconds || 0) > 0).map((c: any) => c.callDurationSeconds);
        const avgDuration = durations.length > 0 ? Math.round(durations.reduce((a: number, b: number) => a + b, 0) / durations.length) : 0;

        const callsByDay: Record<string, number> = {};
        myCalls.forEach((c: any) => {
          const day = new Date(c.createdAt).toISOString().split("T")[0];
          callsByDay[day] = (callsByDay[day] || 0) + 1;
        });

        const windowDays: Record<string, boolean> = {};
        myCalls.forEach((c: any) => {
          const d = new Date(c.createdAt);
          const hour = d.getHours();
          if (hour >= FLAG_WINDOW_START_HOUR && hour < FLAG_WINDOW_END_HOUR) {
            const day = d.toISOString().split("T")[0];
            windowDays[day] = true;
          }
        });

        const sortedDays = Array.from({ length: days }, (_, i) => {
          const d = new Date(Date.now() - (days - 1 - i) * 86400000);
          return d.toISOString().split("T")[0];
        });

        let maxGap = 0;
        let currentGap = 0;
        for (const day of sortedDays) {
          if (!windowDays[day]) {
            currentGap++;
            maxGap = Math.max(maxGap, currentGap);
          } else {
            currentGap = 0;
          }
        }
        const flagged2to4pm = maxGap >= FLAG_CONSECUTIVE_DAYS;

        return {
          userId: cm.id,
          name: cm.name,
          email: cm.email,
          totalCalls: myCalls.length,
          successfulCalls: successfulCalls.length,
          unsuccessfulCalls: myCalls.length - successfulCalls.length,
          avgDurationSeconds: avgDuration,
          callsByDay,
          flagged2to4pm,
          maxGapDays: maxGap,
          windowLabel: "2–4 PM",
        };
      });

      res.json(result);
    } catch (error) {
      console.error("CM call activity report error:", error);
      res.status(500).json({ error: "Failed to generate CM call activity report" });
    }
  });

  // Report: Patients with no successful contact in 60+ days
  app.get("/api/clinical/reports/comm-risk-patients", ...adminReportsAuth, async (req: any, res) => {
    try {
      const practiceId: number | null = req.practiceId ?? null;
      const { clinic, cmId } = req.query as Record<string, string>;

      const activePatients = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          lastName: patients.lastName,
          assignedCareManagerId: patients.assignedCareManagerId,
          careManagerName: patients.careManagerName,
          practiceId: patients.practiceId,
          status: patients.status,
          phone: patients.phone,
          emergencyContactPhone: patients.emergencyContactPhone,
        })
        .from(patients)
        .where(and(
          eq(patients.status, "active"),
          practiceId ? eq(patients.practiceId, practiceId) : sql`1=1`,
          cmId ? eq(patients.assignedCareManagerId, parseInt(cmId)) : sql`1=1`,
        ));

      const callLogLatest = await db
        .select({
          patientId: callLogs.patientId,
          createdAt: sql<string>`MAX(CASE WHEN ${callLogs.outcome} IN ('successful_patient','successful_advocate','successful_pharmacy','successful_provider','successful_other') THEN ${callLogs.createdAt} END)`,
        })
        .from(callLogs)
        .groupBy(callLogs.patientId);

      const lastSuccessMap = new Map(callLogLatest.map((r: any) => [r.patientId, r.createdAt]));

      const now = Date.now();
      const result = activePatients
        .map((p: any) => {
          const lastContact = lastSuccessMap.get(p.id);
          const daysSince = lastContact
            ? Math.floor((now - new Date(lastContact).getTime()) / 86400000)
            : null;
          return { ...p, lastSuccessfulContactDate: lastContact || null, daysSinceContact: daysSince };
        })
        .filter((p: any) => p.daysSinceContact === null || p.daysSinceContact >= 60)
        .sort((a: any, b: any) => (b.daysSinceContact ?? 9999) - (a.daysSinceContact ?? 9999));

      res.json(result);
    } catch (error) {
      console.error("Comm risk patients report error:", error);
      res.status(500).json({ error: "Failed to generate comm risk patients report" });
    }
  });

  // Weekly communication risk report (same data, just labeled as weekly snapshot)
  app.get("/api/clinical/reports/weekly-comm-risk", ...adminReportsAuth, async (req: any, res) => {
    try {
      const practiceId: number | null = req.practiceId ?? null;
      const activePatients = await db
        .select({
          id: patients.id,
          firstName: patients.firstName,
          lastName: patients.lastName,
          assignedCareManagerId: patients.assignedCareManagerId,
          careManagerName: patients.careManagerName,
          practiceId: patients.practiceId,
          status: patients.status,
        })
        .from(patients)
        .where(and(
          eq(patients.status, "active"),
          practiceId ? eq(patients.practiceId, practiceId) : sql`1=1`,
        ));

      const callLogLatest = await db
        .select({
          patientId: callLogs.patientId,
          createdAt: sql<string>`MAX(CASE WHEN ${callLogs.outcome} IN ('successful_patient','successful_advocate','successful_pharmacy','successful_provider','successful_other') THEN ${callLogs.createdAt} END)`,
        })
        .from(callLogs)
        .groupBy(callLogs.patientId);

      const lastSuccessMap = new Map(callLogLatest.map((r: any) => [r.patientId, r.createdAt]));
      const now = Date.now();

      const atRisk = activePatients
        .map((p: any) => {
          const lastContact = lastSuccessMap.get(p.id);
          const daysSince = lastContact ? Math.floor((now - new Date(lastContact).getTime()) / 86400000) : null;
          return { ...p, lastSuccessfulContactDate: lastContact || null, daysSinceContact: daysSince };
        })
        .filter((p: any) => p.daysSinceContact === null || p.daysSinceContact >= 60)
        .sort((a: any, b: any) => (b.daysSinceContact ?? 9999) - (a.daysSinceContact ?? 9999));

      res.json({
        generatedAt: new Date().toISOString(),
        weekOf: new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" }),
        totalAtRisk: atRisk.length,
        patients: atRisk,
      });
    } catch (error) {
      res.status(500).json({ error: "Failed to generate weekly report" });
    }
  });

  // ── COA (Clinical Outcome Analyses) ──────────────────────────────────────
  app.get("/api/clinical/patients/:id/coas", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const rows = await storage.getPatientCoas(patientId);
      res.json(rows);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch COAs" });
    }
  });

  app.post("/api/clinical/patients/:id/coas", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const user = req.adminUser;
      const data = insertPatientCoaSchema.parse({
        ...req.body,
        patientId,
        createdByUserId: user?.id,
        createdByName: user?.name,
      });
      const row = await storage.createPatientCoa(data);
      res.status(201).json(row);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create COA" });
    }
  });

  app.put("/api/clinical/coas/:coaId", ...clinicalAuth, async (req: any, res) => {
    try {
      const coaId = parseInt(req.params.coaId);
      const { id: _id, createdAt: _c, updatedAt: _u, patientId: _p, ...updates } = req.body;
      const row = await storage.updatePatientCoa(coaId, updates);
      if (!row) return res.status(404).json({ error: "COA not found" });
      res.json(row);
    } catch (error) {
      res.status(500).json({ error: "Failed to update COA" });
    }
  });

  app.delete("/api/clinical/coas/:coaId", ...clinicalAuth, async (req: any, res) => {
    try {
      const coaId = parseInt(req.params.coaId);
      await storage.deletePatientCoa(coaId);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete COA" });
    }
  });

  // ── Patient Needs ─────────────────────────────────────────────────────────
  app.get("/api/clinical/patients/:id/needs", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const rows = await storage.getPatientNeeds(patientId);
      res.json(rows);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch patient needs" });
    }
  });

  app.post("/api/clinical/patients/:id/needs", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const user = req.adminUser;
      const data = insertPatientNeedSchema.parse({
        ...req.body,
        patientId,
        createdByUserId: user?.id,
        createdByName: user?.name,
      });
      const row = await storage.createPatientNeed(data);
      res.status(201).json(row);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create patient need" });
    }
  });

  app.put("/api/clinical/needs/:id", ...clinicalAuth, async (req: any, res) => {
    try {
      const id = parseInt(req.params.id);
      const existing = await storage.getPatientNeed(id);
      if (!existing) return res.status(404).json({ error: "Need not found" });
      if (!await verifyPatientPracticeAccess(req, existing.patientId)) return res.status(403).json({ error: "Access denied" });
      const updates = updatePatientNeedSchema.parse(req.body);
      const mergedStatus = updates.status ?? existing.status;
      const mergedNotes = updates.fulfillmentNotes !== undefined ? updates.fulfillmentNotes : existing.fulfillmentNotes;
      if (mergedStatus === "unfulfilled_closed" && (!mergedNotes || mergedNotes.trim() === "")) {
        return res.status(400).json({ error: "fulfillmentNotes is required when status is unfulfilled_closed" });
      }
      const need = await storage.updatePatientNeed(id, updates);
      if (!need) return res.status(404).json({ error: "Need not found" });
      res.json(need);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to update patient need" });
    }
  });

  app.delete("/api/clinical/needs/:id", ...clinicalAuth, async (req: any, res) => {
    try {
      const id = parseInt(req.params.id);
      const existing = await storage.getPatientNeed(id);
      if (!existing) return res.status(404).json({ error: "Need not found" });
      if (!await verifyPatientPracticeAccess(req, existing.patientId)) return res.status(403).json({ error: "Access denied" });
      await storage.deletePatientNeed(id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete patient need" });
    }
  });

  // ============================================================
  // Patient Enrollment Snapshots
  // ============================================================

  app.get("/api/clinical/patients/:id/snapshots", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const enrollmentId = req.query.enrollmentId ? parseInt(req.query.enrollmentId as string) : undefined;
      const snapshots = await storage.getPatientEnrollmentSnapshots(patientId, enrollmentId);
      res.json(snapshots);
    } catch (error) {
      res.status(500).json({ error: "Failed to get enrollment snapshots" });
    }
  });

  app.post("/api/clinical/patients/:id/snapshots", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const data = insertPatientEnrollmentSnapshotSchema.parse({ ...req.body, patientId });
      const snapshot = await storage.createPatientEnrollmentSnapshot(data);
      res.status(201).json(snapshot);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to create enrollment snapshot" });
    }
  });

  app.put("/api/clinical/snapshots/:id", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const existing = await storage.getPatientEnrollmentSnapshot(id);
      if (!existing) return res.status(404).json({ error: "Snapshot not found" });
      if (!await verifyPatientPracticeAccess(req, existing.patientId)) return res.status(403).json({ error: "Access denied" });
      const updates = updatePatientEnrollmentSnapshotSchema.parse(req.body);
      const snapshot = await storage.updatePatientEnrollmentSnapshot(id, updates);
      if (!snapshot) return res.status(404).json({ error: "Snapshot not found" });
      res.json(snapshot);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors });
      res.status(500).json({ error: "Failed to update enrollment snapshot" });
    }
  });

  app.delete("/api/clinical/snapshots/:id", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const existing = await storage.getPatientEnrollmentSnapshot(id);
      if (!existing) return res.status(404).json({ error: "Snapshot not found" });
      if (!await verifyPatientPracticeAccess(req, existing.patientId)) return res.status(403).json({ error: "Access denied" });
      await storage.deletePatientEnrollmentSnapshot(id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete enrollment snapshot" });
    }
  });

  // ============================================================
  // Polypharmacy Query
  // ============================================================

  app.get("/api/clinical/polypharmacy", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);
      const threshold = req.query.threshold ? parseInt(req.query.threshold as string) : 9;
      const results = await storage.getPatientsWithPolypharmacy(practiceId, threshold);
      res.json({ threshold, count: results.length, patients: results });
    } catch (error) {
      res.status(500).json({ error: "Failed to query polypharmacy patients" });
    }
  });

  // ============================================================
  // Population Health Clinical Outcomes
  // ============================================================

  app.get("/api/clinical/population-health-clinical", ...clinicalAuth, async (req, res) => {
    try {
      const sessionPracticeId = getRequestPracticeId(req);
      const allPracticeAccess = (req as any).allPracticeAccess && !sessionPracticeId;

      // Supported query filters
      const careManagerIdParam = req.query.careManagerId ? parseInt(req.query.careManagerId as string) : null;
      const programTypeParam = req.query.programType as string | undefined;
      const dateFromParam = req.query.dateFrom as string | undefined;
      const dateToParam = req.query.dateTo as string | undefined;
      const locationParam = req.query.location as string | undefined;
      // Admin context: filter by a specific practice from the dropdown
      const practiceIdFilterParam = req.query.practiceIdFilter ? parseInt(req.query.practiceIdFilter as string) : null;

      // Effective practiceId: admin-selected practice overrides session practice
      const practiceId = practiceIdFilterParam || sessionPracticeId;

      // If filtering by programType, collect only patientIds enrolled in that program
      let programPatientIds: Set<number> | null = null;
      if (programTypeParam && programTypeParam !== "all") {
        const enrollments = await storage.getEnrollmentsByProgram(programTypeParam, practiceId || undefined);
        const active = enrollments.filter(e => e.status === "enrolled" || e.status === "active");
        programPatientIds = new Set(active.map(e => e.patientId));
      }

      // Get all active patients (use location/department for clinic filter)
      const { patients: allActivePatients } = await storage.listPatients(
        practiceId, undefined, 1, 2000, "active",
        undefined, undefined,
        locationParam && locationParam !== "all" ? locationParam : undefined
      );

      // Build dropdown options:
      // - Admin with all-practice access → always return the full practices list for the dropdown
      //   (so the dropdown stays populated even when a specific practice is selected)
      // - Single-practice context → list distinct department/location values
      let allLocations: string[] = [];
      let availablePractices: { id: number; name: string }[] = [];
      if (allPracticeAccess) {
        const allPracticeRows = await storage.getPractices();
        availablePractices = allPracticeRows
          .filter(p => p.id !== 5) // exclude demo practice
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(p => ({ id: p.id, name: p.name }));
      } else {
        allLocations = [...new Set(allActivePatients.map(p => p.location).filter(Boolean))].sort() as string[];
      }

      // Apply additional in-memory filters (care manager, program)
      const activePatients = allActivePatients.filter(p => {
        if (careManagerIdParam && p.assignedCareManagerId !== careManagerIdParam) return false;
        if (programPatientIds && !programPatientIds.has(p.id)) return false;
        return true;
      });

      // Build a Set of filtered patientIds for consistent polypharmacy scoping
      const filteredPatientIds = new Set(activePatients.map(p => p.id));

      let bpControlled = 0, bpTotal = 0;
      let a1cUnder8 = 0, a1cTotal = 0;
      let totalMedCount = 0, patientsWithMeds = 0;
      let improving = 0, stable = 0, worsening = 0;

      for (const p of activePatients) {
        const [conditions, vitals, labs, medications] = await Promise.all([
          storage.getPatientConditions(p.id),
          storage.getPatientVitals(p.id, 20),
          storage.getPatientLabResults(p.id),
          storage.getPatientMedications(p.id),
        ]);

        // Medication count (active meds)
        const activeMeds = medications.filter(m => m.isActive && m.status === "active");
        if (activeMeds.length > 0) {
          totalMedCount += activeMeds.length;
          patientsWithMeds++;
        }

        // Apply date range filter to vitals if requested
        const filteredVitals = vitals.filter(v => {
          if (!dateFromParam && !dateToParam) return true;
          const rDate = v.recordedAt ? new Date(v.recordedAt) : null;
          if (!rDate) return false;
          if (dateFromParam && rDate < new Date(dateFromParam)) return false;
          if (dateToParam && rDate > new Date(dateToParam + "T23:59:59Z")) return false;
          return true;
        });

        // BP control: hypertensive patients (ICD I10-I16) with controlled BP (<140/90)
        const isHypertensive = conditions.some(c =>
          c.icdCode && /^I1[0-6]/.test(c.icdCode) && c.status === "active"
        );
        if (isHypertensive) {
          bpTotal++;
          const bpVitals = filteredVitals.filter(v => v.vitalType === "blood_pressure" && v.bpSystolic && v.bpDiastolic);
          if (bpVitals.length > 0) {
            const latest = bpVitals[0];
            if ((latest.bpSystolic ?? 999) < 140 && (latest.bpDiastolic ?? 999) < 90) {
              bpControlled++;
            }
          }
        }

        // A1C: diabetic patients (ICD E08-E13) with A1C < 8.0
        const isDiabetic = conditions.some(c =>
          c.icdCode && /^E(08|09|10|11|12|13)/.test(c.icdCode) && c.status === "active"
        );
        if (isDiabetic) {
          // Apply date range filter to labs (same semantics as vitals filter)
          const filteredLabs = labs.filter(l => {
            if (l.labType !== "a1c" || l.value == null) return false;
            if (!dateFromParam && !dateToParam) return true;
            const labDateStr = l.labDate ?? l.recordedDate ?? null;
            if (!labDateStr) return false;
            const lDate = new Date(labDateStr);
            if (dateFromParam && lDate < new Date(dateFromParam)) return false;
            if (dateToParam && lDate > new Date(dateToParam + "T23:59:59Z")) return false;
            return true;
          });
          if (filteredLabs.length > 0) {
            a1cTotal++;
            const sortedLabs = [...filteredLabs].sort((la, lb) => {
              const da = la.labDate ?? la.recordedDate ?? "";
              const db = lb.labDate ?? lb.recordedDate ?? "";
              return db.localeCompare(da);
            });
            if ((sortedLabs[0].value ?? 999) < 8.0) a1cUnder8++;
          }
        }

        // Trend: compare most recent BP vs earliest BP in window
        const bpVitals = filteredVitals.filter(v => v.vitalType === "blood_pressure" && v.bpSystolic);
        if (bpVitals.length >= 2) {
          const latestSys = bpVitals[0].bpSystolic ?? 0;
          const olderSys = bpVitals[bpVitals.length - 1].bpSystolic ?? 0;
          const diff = olderSys - latestSys;
          if (diff > 5) improving++;
          else if (diff < -5) worsening++;
          else stable++;
        }
      }

      const avgMedCount = patientsWithMeds > 0 ? Math.round((totalMedCount / patientsWithMeds) * 10) / 10 : 0;
      const bpControlRate = bpTotal > 0 ? Math.round((bpControlled / bpTotal) * 100) : null;
      const a1cControlRate = a1cTotal > 0 ? Math.round((a1cUnder8 / a1cTotal) * 100) : null;

      // Polypharmacy count (9+ meds) — consistently scoped to the filtered patient set
      const allPolypharmacy = await storage.getPatientsWithPolypharmacy(practiceId, 9);
      const hasActiveFilters = careManagerIdParam != null || programPatientIds != null || (locationParam && locationParam !== "all") || practiceIdFilterParam != null;
      const polypharmacyCount = hasActiveFilters
        ? allPolypharmacy.filter(pp => filteredPatientIds.has(pp.patientId)).length
        : allPolypharmacy.length;

      res.json({
        bpControlRate,
        bpControlled,
        bpTotal,
        a1cControlRate,
        a1cUnder8,
        a1cTotal,
        avgMedCount,
        polypharmacyCount,
        improving,
        stable,
        worsening,
        totalWithTrend: improving + stable + worsening,
        availableLocations: allLocations,
        availablePractices,
      });
    } catch (error) {
      console.error("Population health clinical error:", error);
      res.status(500).json({ error: "Failed to get clinical outcome data" });
    }
  });

  // ============================================================
  // RPM Coordinator Dashboard
  // ============================================================

  app.get("/api/clinical/rpm-coordinator", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = getRequestPracticeId(req);

      // Get all RPM enrollments for this practice
      const rpmEnrollments = await storage.getEnrollmentsByProgram("RPM", practiceId || undefined);
      const activeEnrollments = rpmEnrollments.filter(e => e.status === "enrolled" || e.status === "active");

      const now = new Date();
      const results: {
        patientId: number;
        firstName: string;
        lastName: string;
        mrn: string | null;
        dob: string | null;
        careManagerName: string | null;
        clinicName: string | null;
        enrollmentId: number;
        enrolledAt: Date;
        latestBpSystolic: number | null;
        latestBpDiastolic: number | null;
        latestReadingAt: Date | null;
        withinLast24h: boolean;
        withinLast48h: boolean;
        withinLast7d: boolean;
        controlStatus: "controlled" | "poorly_controlled" | "needs_followup";
        trend: "improving" | "stable" | "worsening";
      }[] = [];

      for (const enrollment of activeEnrollments) {
        const patient = await storage.getPatient(enrollment.patientId);
        if (!patient) continue;

        const vitals = await storage.getPatientVitals(enrollment.patientId, 30);
        const bpVitals = vitals.filter(v => v.vitalType === "blood_pressure" && v.bpSystolic != null && v.bpDiastolic != null);

        const latestVital = vitals.length > 0 ? vitals[0] : null;
        const latestBp = bpVitals.length > 0 ? bpVitals[0] : null;

        // Reading recency
        const lastReadingAt = latestVital ? new Date(latestVital.recordedAt) : null;
        const hoursSinceReading = lastReadingAt ? (now.getTime() - lastReadingAt.getTime()) / (1000 * 60 * 60) : null;
        const withinLast24h = hoursSinceReading != null && hoursSinceReading <= 24;
        const withinLast48h = hoursSinceReading != null && hoursSinceReading <= 48;
        const withinLast7d = hoursSinceReading != null && hoursSinceReading <= 168;

        // Control status from latest BP reading
        // If there is no BP reading at all (regardless of other vitals), patient needs follow-up
        let controlStatus: "controlled" | "poorly_controlled" | "needs_followup";
        if (!latestBp || latestBp.bpSystolic == null || latestBp.bpDiastolic == null) {
          controlStatus = "needs_followup";
        } else if (latestBp.bpSystolic >= 160 || latestBp.bpDiastolic >= 100) {
          controlStatus = "needs_followup";
        } else if (latestBp.bpSystolic >= 140 || latestBp.bpDiastolic >= 90) {
          controlStatus = "poorly_controlled";
        } else {
          controlStatus = "controlled";
        }

        // Trend over BP readings (30-day window)
        let trend: "improving" | "stable" | "worsening" = "stable";
        if (bpVitals.length >= 2) {
          const latestSys = bpVitals[0].bpSystolic ?? 0;
          const olderSys = bpVitals[bpVitals.length - 1].bpSystolic ?? 0;
          const diff = olderSys - latestSys;
          if (diff > 5) trend = "improving";
          else if (diff < -5) trend = "worsening";
        }

        // Care manager name — prefer the stored field on patient, fall back to enrollment CM
        let careManagerName: string | null = patient.careManagerName ?? null;
        if (!careManagerName && enrollment.assignedCareManagerId) {
          const cm = await storage.getAdminUserById(enrollment.assignedCareManagerId);
          if (cm) careManagerName = cm.name;
        }

        results.push({
          patientId: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          mrn: patient.mrn ?? null,
          dob: patient.dateOfBirth ?? null,
          careManagerName,
          clinicName: patient.location ?? null,
          enrollmentId: enrollment.id,
          enrolledAt: enrollment.enrolledAt,
          latestBpSystolic: latestBp?.bpSystolic ?? null,
          latestBpDiastolic: latestBp?.bpDiastolic ?? null,
          latestReadingAt: latestVital?.recordedAt ?? null,
          withinLast24h,
          withinLast48h,
          withinLast7d,
          controlStatus,
          trend,
        });
      }

      // Sort: needs_followup first, then poorly_controlled, then controlled
      const statusOrder: Record<string, number> = { needs_followup: 0, poorly_controlled: 1, controlled: 2 };
      results.sort((a, b) => (statusOrder[a.controlStatus] ?? 0) - (statusOrder[b.controlStatus] ?? 0));

      res.json({ patients: results, total: results.length });
    } catch (error) {
      console.error("RPM coordinator error:", error);
      res.status(500).json({ error: "Failed to get RPM coordinator data" });
    }
  });

  // Flag for CM or Provider (RPM quick actions)
  app.post("/api/clinical/rpm-coordinator/flag", ...clinicalAuth, async (req, res) => {
    try {
      const { patientId, flagType, note } = req.body;
      if (!patientId || !flagType) return res.status(400).json({ error: "patientId and flagType required" });
      if (!["cm", "provider"].includes(flagType)) return res.status(400).json({ error: "flagType must be 'cm' or 'provider'" });

      // Enforce practice-scoped access: patient must belong to the current user's practice
      if (!await verifyPatientPracticeAccess(req, patientId)) {
        return res.status(403).json({ error: "Access denied: patient is not in your practice" });
      }

      const patient = await storage.getPatient(patientId);
      if (!patient) return res.status(404).json({ error: "Patient not found" });

      const currentUser = (req as any).adminUser;

      const taskData: z.infer<typeof insertClinicalTaskSchema> = {
        patientId,
        title: flagType === "cm"
          ? `RPM Alert: Flag for Care Manager — ${patient.firstName} ${patient.lastName}`
          : `RPM Alert: Flag for Provider Review — ${patient.firstName} ${patient.lastName}`,
        description: (note as string | undefined) || (flagType === "cm"
          ? "Patient flagged for care manager review via RPM Coordinator dashboard."
          : "Patient flagged for provider follow-up via RPM Coordinator dashboard. Action: review recent RPM readings."),
        status: "pending",
        priority: "high",
        source: "rpm_coordinator",
        assignedTo: flagType === "cm" ? (patient.assignedCareManagerId ?? null) : null,
        createdBy: currentUser?.id ?? 0,
        dueDate: null,
        completedAt: null,
        careGapMeasureId: null,
        isAdminTask: false,
      };

      const task = await storage.createTask(taskData);
      res.json({ success: true, taskId: task.id });
    } catch (error) {
      console.error("RPM flag error:", error);
      res.status(500).json({ error: "Failed to create flag" });
    }
  });

  // ============================================================
  // Vitals Trend
  // ============================================================

  app.get("/api/clinical/patients/:id/vitals-trend", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      if (!await verifyPatientPracticeAccess(req, patientId)) return res.status(403).json({ error: "Access denied" });
      const vitalTypeRaw = req.query.vitalType as string;
      if (!vitalTypeRaw) return res.status(400).json({ error: "vitalType query parameter is required" });
      const vitalTypeResult = z.enum(VITAL_TYPES).safeParse(vitalTypeRaw);
      if (!vitalTypeResult.success) {
        return res.status(400).json({ error: `Invalid vitalType. Must be one of: ${VITAL_TYPES.join(", ")}` });
      }
      const trend = await storage.getVitalsTrend(patientId, vitalTypeResult.data);
      res.json(trend);
    } catch (error) {
      res.status(500).json({ error: "Failed to get vitals trend" });
    }
  });

  // ============================================================
  // CSV / XLSX Import Utility
  // ============================================================

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

  async function parseSpreadsheet(buffer: Buffer, filename: string): Promise<any[][]> {
    const ext = (filename.split(".").pop() || "").toLowerCase();
    if (ext === "csv") {
      return parseCsvSync(buffer, { skipEmptyLines: true, relax_column_count: true }) as any[][];
    }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    const rows: any[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      rows.push((row.values as any[]).slice(1).map((v: any) => (v == null ? "" : v)));
    });
    return rows;
  }

  // Preview: parse file and return first 10 rows + detected columns
  app.post("/api/clinical/import/preview", ...clinicalAuth, adminOnly, upload.single("file"), async (req: any, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file uploaded" });
      const buffer = req.file.buffer;
      const rows: any[] = await parseSpreadsheet(buffer, req.file.originalname);
      if (rows.length === 0) return res.status(400).json({ error: "File is empty" });
      const headers = rows[0] as string[];
      const preview = rows.slice(1, 11).map(row => {
        const obj: Record<string, any> = {};
        headers.forEach((h, i) => { obj[h] = row[i]; });
        return obj;
      });
      res.json({ headers, preview, totalRows: rows.length - 1, filename: req.file.originalname });
    } catch (error: any) {
      res.status(400).json({ error: "Failed to parse file: " + error.message });
    }
  });

  // Commit: validate all rows and import
  app.post("/api/clinical/import/commit", ...clinicalAuth, adminOnly, upload.single("file"), async (req: any, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file uploaded" });
      const userId = req.adminUser?.id;
      const userName = req.adminUser?.name;
      const columnMap: Record<string, string> = JSON.parse(req.body.columnMap || "{}");
      const importType: string = req.body.importType || "vitals";

      const buffer = req.file.buffer;
      const rows: any[] = await parseSpreadsheet(buffer, req.file.originalname);
      if (rows.length < 2) return res.status(400).json({ error: "File has no data rows" });

      const headers = rows[0] as string[];
      const dataRows = rows.slice(1);

      let imported = 0;
      let skipped = 0;
      let errored = 0;
      const errorDetails: Array<{ row: number; reason: string }> = [];

      for (let i = 0; i < dataRows.length; i++) {
        const rowIdx = i + 2;
        const rawRow = dataRows[i] as any[];
        const row: Record<string, any> = {};
        headers.forEach((h, j) => { row[h] = rawRow[j]; });

        try {
          if (importType === "vitals") {
            const patientIdCol = columnMap.patientId;
            const mrnCol = columnMap.mrn;
            const vitalTypeCol = columnMap.vitalType;
            const valueCol = columnMap.value;
            const dateCol = columnMap.date;

            const patientIdRaw = patientIdCol ? row[patientIdCol] : null;
            const mrnRaw = mrnCol ? row[mrnCol] : null;
            const vitalTypeRaw = vitalTypeCol ? row[vitalTypeCol] : null;
            const valueRaw = valueCol ? row[valueCol] : null;
            const dateRaw = dateCol ? row[dateCol] : null;

            if (!vitalTypeRaw || !valueRaw) {
              errorDetails.push({ row: rowIdx, reason: "Missing required fields: vitalType, value" });
              errored++;
              continue;
            }

            if (!patientIdRaw && !mrnRaw) {
              errorDetails.push({ row: rowIdx, reason: "Missing patient identifier: patientId or MRN required" });
              errored++;
              continue;
            }

            // Resolve patient — prefer ID, fall back to MRN lookup; enforce practice scoping
            const importerPracticeId: number | null = req.allPracticeAccess ? null : (req.practiceId ?? null);
            let patientId: number;
            if (patientIdRaw) {
              const pid = parseInt(String(patientIdRaw));
              if (isNaN(pid)) { errorDetails.push({ row: rowIdx, reason: "Invalid patientId" }); errored++; continue; }
              const patient = await storage.getPatient(pid);
              if (!patient) { errorDetails.push({ row: rowIdx, reason: `Patient ${pid} not found` }); skipped++; continue; }
              // Enforce practice scope
              if (importerPracticeId !== null && patient.practiceId !== importerPracticeId) {
                errorDetails.push({ row: rowIdx, reason: `Patient ${pid} is not in your authorized practice` });
                skipped++;
                continue;
              }
              patientId = pid;
            } else {
              const mrnStr = String(mrnRaw).trim();
              // Scope MRN lookup by practice for non-global admins
              const mrnConds: any[] = [eq(patients.mrn, mrnStr)];
              if (importerPracticeId !== null) mrnConds.push(eq(patients.practiceId, importerPracticeId));
              const [mrnPatient] = await db.select({ id: patients.id, practiceId: patients.practiceId }).from(patients).where(and(...mrnConds)).limit(1);
              if (!mrnPatient) { errorDetails.push({ row: rowIdx, reason: `Patient with MRN "${mrnStr}" not found in your authorized practice` }); skipped++; continue; }
              patientId = mrnPatient.id;
            }

            const vitalType = String(vitalTypeRaw).trim().toLowerCase().replace(/ /g, "_");
            if (!(VITAL_TYPES as readonly string[]).includes(vitalType)) { errorDetails.push({ row: rowIdx, reason: `Invalid vitalType: ${vitalType}` }); errored++; continue; }

            const recordedAt = dateRaw ? new Date(dateRaw) : new Date();
            if (isNaN(recordedAt.getTime())) { errorDetails.push({ row: rowIdx, reason: "Invalid date" }); errored++; continue; }

            const valueStr = String(valueRaw).trim();
            let bpSystolic: number | undefined;
            let bpDiastolic: number | undefined;
            if (vitalType === "blood_pressure") {
              const m = valueStr.match(/(\d+)\s*\/\s*(\d+)/);
              if (m) { bpSystolic = parseInt(m[1]); bpDiastolic = parseInt(m[2]); }
            }

            await db.insert(patientVitals).values({
              patientId,
              vitalType: vitalType as VitalType,
              value: valueStr,
              recordedAt,
              source: "ehr_import",
              recordedBy: userId,
              bpSystolic,
              bpDiastolic,
            });
            imported++;
          } else {
            skipped++;
          }
        } catch (rowErr: any) {
          errorDetails.push({ row: rowIdx, reason: rowErr.message });
          errored++;
        }
      }

      await db.insert(csvImportLogs).values({
        sourceFilename: req.file.originalname,
        importType,
        importedBy: userId,
        importedByName: userName,
        rowsImported: imported,
        rowsSkipped: skipped,
        rowsErrored: errored,
        errorDetails: errorDetails.length > 0 ? JSON.stringify(errorDetails) : null,
        status: "completed",
      });

      res.json({ success: true, imported, skipped, errored, errorDetails });
    } catch (error: any) {
      res.status(500).json({ error: "Import failed: " + error.message });
    }
  });

  // GET import logs
  app.get("/api/clinical/import/logs", ...clinicalAuth, adminOnly, async (req: any, res) => {
    try {
      const logs = await db.select().from(csvImportLogs).orderBy(desc(csvImportLogs.createdAt)).limit(50);
      res.json(logs);
    } catch (error) {
      res.status(500).json({ error: "Failed to get import logs" });
    }
  });

  // ── Health Trends (vitals + labs for charting) ────────────────────────────
  app.get("/api/clinical/patients/:id/health-trends", ...clinicalAuth, async (req: any, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const vitals = await storage.getPatientVitals(patientId, 200);
      const labs = await storage.getPatientLabResults(patientId);
      const meds = await storage.getPatientMedications(patientId);

      const bpPoints: { date: string; systolic: number; diastolic: number }[] = [];
      const weightPoints: { date: string; value: number }[] = [];

      for (const v of vitals) {
        const dateStr = v.recordedAt ? new Date(v.recordedAt).toISOString().split("T")[0] : null;
        if (!dateStr) continue;
        const vt = v.vitalType.toLowerCase().replace(/ /g, "_");
        if (vt === "blood_pressure" || vt === "blood pressure") {
          const m = v.value.match(/(\d+)\s*\/\s*(\d+)/);
          if (m) {
            bpPoints.push({ date: dateStr, systolic: parseInt(m[1]), diastolic: parseInt(m[2]) });
          }
        } else if (vt === "weight") {
          const n = parseFloat(v.value);
          if (!isNaN(n)) weightPoints.push({ date: dateStr, value: n });
        }
      }

      const a1cPoints: { date: string; value: number }[] = [];
      for (const l of labs) {
        const dateStr = l.date;
        if (!dateStr) continue;
        const name = l.name.toLowerCase();
        if (name.includes("a1c") || name.includes("hemoglobin a1c") || name.includes("hba1c") || name.includes("glycat")) {
          const m = l.conclusion?.match(/(\d+\.?\d*)/);
          if (m) a1cPoints.push({ date: dateStr, value: parseFloat(m[1]) });
        }
      }

      const medCountByDate: Record<string, number> = {};
      const activeMeds = meds.filter(m => m.status === "active");
      if (activeMeds.length > 0 && vitals.length > 0) {
        const earliest = vitals.reduce((d, v) => {
          const t = v.recordedAt ? new Date(v.recordedAt).getTime() : Infinity;
          return t < d ? t : d;
        }, Date.now());
        const step = 30 * 24 * 60 * 60 * 1000;
        for (let t = earliest; t <= Date.now(); t += step) {
          const d = new Date(t).toISOString().split("T")[0];
          medCountByDate[d] = activeMeds.length;
        }
      }

      const medCountPoints = Object.entries(medCountByDate).map(([date, count]) => ({ date, count }));

      res.json({ bp: bpPoints, weight: weightPoints, a1c: a1cPoints, medCount: medCountPoints });
    } catch (error) {
      console.error("[HealthTrends]", error);
      res.status(500).json({ error: "Failed to fetch health trends" });
    }
  });

}
