import type { Express } from "express";
import { db } from "./db";
import { adminAuth } from "./admin-routes";
import { practiceContext, isUserAssignedToPractice } from "./practice-context";
import {
  clinicProfiles,
  clinicProviders,
  clinicProviderChangeLogs,
  clinicPrograms,
  clinicProgramLogs,
  clinicPayers,
  clinicPayerLogs,
  clinicCareGaps,
  clinicNotifications,
  adminUsers,
  practices,
  programEnrollments,
  patientInsurance,
  patients,
  userPracticeAssignments,
} from "@shared/schema";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { z } from "zod";

function getActingUser(req: any) {
  return {
    id: req.adminUser?.id ?? 0,
    name: req.adminUser?.name ?? "Unknown",
    role: req.adminUser?.role ?? "",
  };
}

function isAdmin(role: string) {
  return ["super_admin", "admin"].includes(role);
}

function canEditClinicalSections(role: string) {
  return ["super_admin", "admin", "practice_admin"].includes(role);
}

function canEditPayerSections(role: string) {
  return ["super_admin", "admin", "billing_specialist", "practice_admin"].includes(role);
}

function canViewClinicProfile(role: string) {
  return ["super_admin", "admin", "practice_admin", "billing_specialist"].includes(role);
}

async function sendClinicNotifications(
  practiceId: number,
  type: string,
  title: string,
  message: string,
  link: string
) {
  const allUsers = await db.select().from(adminUsers);

  const practiceAssignments = await db
    .select({ userId: userPracticeAssignments.userId })
    .from(userPracticeAssignments)
    .where(eq(userPracticeAssignments.practiceId, practiceId));
  const assignedUserIds = new Set(practiceAssignments.map((a) => a.userId));

  const targets = allUsers.filter((u) => {
    const isBillingOrAdmin = ["billing_specialist", "super_admin", "admin"].includes(u.role);
    const isAssignedCareManager = u.role === "care_coordinator" && assignedUserIds.has(u.id);
    return isBillingOrAdmin || isAssignedCareManager;
  });

  if (targets.length === 0) return;
  await db.insert(clinicNotifications).values(
    targets.map((u) => ({
      recipientId: u.id,
      practiceId,
      type,
      title,
      message,
      link,
      isRead: false,
    }))
  );
}

async function checkPracticeAccess(req: any, practiceId: number): Promise<boolean> {
  const user = getActingUser(req);
  if (isAdmin(user.role)) return true;
  return isUserAssignedToPractice(user.id, practiceId);
}

export function registerClinicProfileRoutes(app: Express) {
  const auth = [adminAuth, practiceContext()];

  // ─── Clinic Profile Core Info ────────────────────────────────────────────────

  app.get("/api/clinical/clinic-profile/:practiceId", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canViewClinicProfile(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions to view clinic profiles" });
    }
    const practiceId = parseInt(req.params.practiceId);
    if (isNaN(practiceId)) return res.status(400).json({ error: "Invalid practice id" });

    if (!await checkPracticeAccess(req, practiceId)) {
      return res.status(403).json({ error: "Access denied to this clinic" });
    }

    const [practice] = await db.select().from(practices).where(eq(practices.id, practiceId));
    if (!practice) return res.status(404).json({ error: "Practice not found" });

    const [profile] = await db
      .select()
      .from(clinicProfiles)
      .where(eq(clinicProfiles.practiceId, practiceId));

    return res.json({ practice, profile: profile ?? null });
  });

  app.put("/api/clinical/clinic-profile/:practiceId", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditClinicalSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    if (isNaN(practiceId)) return res.status(400).json({ error: "Invalid practice id" });
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const schema = z.object({
      phone: z.string().optional().nullable(),
      address: z.string().optional().nullable(),
      city: z.string().optional().nullable(),
      state: z.string().optional().nullable(),
      zipCode: z.string().optional().nullable(),
      ehrSystem: z.string().optional().nullable(),
      accountManager: z.string().optional().nullable(),
      billingContact: z.string().optional().nullable(),
      primaryContact: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      name: z.string().optional(),
      npi: z.string().optional().nullable(),
      // Practice-level classification
      practiceType: z.string().optional().nullable(),
      defaultPlaceOfService: z.string().optional().nullable(),
      // Billing provider type for Medicare reimbursement rate
      billingProviderType: z.enum(["MD", "NP"]).optional().nullable(),
      // Worklist & program configuration (clinic_profiles fields)
      worklistColumnConfig: z.record(z.boolean()).optional().nullable(),
      patientMandatoryFields: z.array(z.string()).optional().nullable(),
      ccmMaxCodes99439: z.number().int().min(0).max(99).optional().nullable(),
      ccmMaxCodes99489: z.number().int().min(0).max(99).optional().nullable(),
      ccmMaxCodes99437: z.number().int().min(0).max(99).optional().nullable(),
      syncCareTeam: z.boolean().optional(),
      adminOnlyTeamReassignment: z.boolean().optional(),
      requireIcd10s: z.boolean().optional(),
      allowVideoVisits: z.boolean().optional(),
      showLoggedBy: z.boolean().optional(),
    });

    const body = schema.parse(req.body);
    const { name, npi, practiceType, defaultPlaceOfService, ...profileFields } = body;

    const practiceUpdates: Record<string, any> = {};
    if (name) practiceUpdates.name = name;
    if (npi) practiceUpdates.npi = npi;
    if (practiceType !== undefined) practiceUpdates.practiceType = practiceType;
    if (defaultPlaceOfService !== undefined) practiceUpdates.defaultPlaceOfService = defaultPlaceOfService;
    if (Object.keys(practiceUpdates).length > 0) {
      await db.update(practices).set(practiceUpdates).where(eq(practices.id, practiceId));
    }

    const [existing] = await db
      .select()
      .from(clinicProfiles)
      .where(eq(clinicProfiles.practiceId, practiceId));

    if (existing) {
      await db
        .update(clinicProfiles)
        .set({ ...profileFields, updatedAt: new Date() })
        .where(eq(clinicProfiles.practiceId, practiceId));
    } else {
      await db.insert(clinicProfiles).values({ practiceId, ...profileFields });
    }

    const [updated] = await db
      .select()
      .from(clinicProfiles)
      .where(eq(clinicProfiles.practiceId, practiceId));
    const [updatedPractice] = await db
      .select()
      .from(practices)
      .where(eq(practices.id, practiceId));

    return res.json({ practice: updatedPractice, profile: updated });
  });

  // ─── Providers ────────────────────────────────────────────────────────────────

  app.get("/api/clinical/clinic-profile/:practiceId/providers", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canViewClinicProfile(user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    const practiceId = parseInt(req.params.practiceId);
    if (isNaN(practiceId)) return res.status(400).json({ error: "Invalid practice id" });
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const providers = await db
      .select()
      .from(clinicProviders)
      .where(eq(clinicProviders.practiceId, practiceId))
      .orderBy(clinicProviders.name);

    return res.json(providers);
  });

  app.post("/api/clinical/clinic-profile/:practiceId/providers", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditClinicalSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const schema = z.object({
      name: z.string().min(1),
      providerType: z.string().optional().default("physician"),
      specialty: z.string().optional().nullable(),
      npi: z.string().optional().nullable(),
      isActive: z.boolean().optional().default(true),
      ccmEnabled: z.boolean().optional().default(false),
      rpmEnabled: z.boolean().optional().default(false),
    });

    const body = schema.parse(req.body);
    const [provider] = await db
      .insert(clinicProviders)
      .values({ practiceId, ...body })
      .returning();

    await db.insert(clinicProviderChangeLogs).values({
      providerId: provider.id,
      practiceId,
      changedBy: user.id,
      changedByName: user.name,
      changeType: "created",
      newValue: JSON.stringify(body),
    });

    return res.json(provider);
  });

  app.put("/api/clinical/clinic-profile/:practiceId/providers/:id", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditClinicalSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    const providerId = parseInt(req.params.id);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const schema = z.object({
      name: z.string().optional(),
      providerType: z.string().optional(),
      specialty: z.string().optional().nullable(),
      npi: z.string().optional().nullable(),
      isActive: z.boolean().optional(),
      ccmEnabled: z.boolean().optional(),
      rpmEnabled: z.boolean().optional(),
    });

    const body = schema.parse(req.body);

    const [existing] = await db
      .select()
      .from(clinicProviders)
      .where(and(eq(clinicProviders.id, providerId), eq(clinicProviders.practiceId, practiceId)));
    if (!existing) return res.status(404).json({ error: "Provider not found" });

    await db
      .update(clinicProviders)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(clinicProviders.id, providerId));

    const changes = Object.keys(body)
      .filter((k) => (body as any)[k] !== undefined && (body as any)[k] !== (existing as any)[k])
      .map((k) => `${k}: ${(existing as any)[k]} -> ${(body as any)[k]}`);

    if (changes.length > 0) {
      await db.insert(clinicProviderChangeLogs).values({
        providerId,
        practiceId,
        changedBy: user.id,
        changedByName: user.name,
        changeType: "updated",
        oldValue: JSON.stringify(existing),
        newValue: JSON.stringify(body),
        notes: changes.join("; "),
      });
    }

    const [updated] = await db.select().from(clinicProviders).where(eq(clinicProviders.id, providerId));
    return res.json(updated);
  });

  app.delete("/api/clinical/clinic-profile/:practiceId/providers/:id", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditClinicalSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    const providerId = parseInt(req.params.id);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    await db.delete(clinicProviders).where(
      and(eq(clinicProviders.id, providerId), eq(clinicProviders.practiceId, practiceId))
    );
    return res.json({ success: true });
  });

  app.get("/api/clinical/clinic-profile/:practiceId/providers/:id/logs", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canViewClinicProfile(user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    const practiceId = parseInt(req.params.practiceId);
    const providerId = parseInt(req.params.id);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const logs = await db
      .select()
      .from(clinicProviderChangeLogs)
      .where(
        and(
          eq(clinicProviderChangeLogs.providerId, providerId),
          eq(clinicProviderChangeLogs.practiceId, practiceId)
        )
      )
      .orderBy(desc(clinicProviderChangeLogs.createdAt));

    return res.json(logs);
  });

  // ─── Programs ────────────────────────────────────────────────────────────────

  app.get("/api/clinical/clinic-profile/:practiceId/programs", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canViewClinicProfile(user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    const practiceId = parseInt(req.params.practiceId);
    if (isNaN(practiceId)) return res.status(400).json({ error: "Invalid practice id" });
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const programs = await db
      .select()
      .from(clinicPrograms)
      .where(eq(clinicPrograms.practiceId, practiceId));

    const logs = await db
      .select()
      .from(clinicProgramLogs)
      .where(eq(clinicProgramLogs.practiceId, practiceId))
      .orderBy(desc(clinicProgramLogs.createdAt));

    return res.json({ programs, logs });
  });

  app.post("/api/clinical/clinic-profile/:practiceId/programs/:programType/toggle", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!isAdmin(user.role)) {
      return res.status(403).json({ error: "Only admins can toggle programs" });
    }
    const practiceId = parseInt(req.params.practiceId);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });
    const programType = req.params.programType.toUpperCase();

    const schema = z.object({
      status: z.enum(["active", "stopped_enrollments", "discontinued"]),
      discontinueMode: z.string().optional().nullable(),
      reason: z.string().optional().nullable(),
    });

    const body = schema.parse(req.body);

    const [existing] = await db
      .select()
      .from(clinicPrograms)
      .where(and(eq(clinicPrograms.practiceId, practiceId), eq(clinicPrograms.programType, programType)));

    const now = new Date();

    if (existing) {
      await db
        .update(clinicPrograms)
        .set({
          status: body.status,
          reason: body.reason,
          discontinueMode: body.discontinueMode,
          toggledBy: user.id,
          toggledByName: user.name,
          toggledAt: now,
          updatedAt: now,
        })
        .where(eq(clinicPrograms.id, existing.id));
    } else {
      await db.insert(clinicPrograms).values({
        practiceId,
        programType,
        status: body.status,
        reason: body.reason,
        discontinueMode: body.discontinueMode,
        toggledBy: user.id,
        toggledByName: user.name,
        toggledAt: now,
      });
    }

    await db.insert(clinicProgramLogs).values({
      practiceId,
      programType,
      action: `toggled_to_${body.status}`,
      status: body.status,
      discontinueMode: body.discontinueMode,
      reason: body.reason,
      performedBy: user.id,
      performedByName: user.name,
    });

    let flaggedPatientCount = 0;
    if (body.status === "discontinued") {
      const flaggedAt = new Date();
      const flagReason = `${programType} program discontinued at clinic${body.reason ? `: ${body.reason}` : ""}`;
      const updateResult = await db
        .update(programEnrollments)
        .set({
          status: "flagged_for_unenrollment",
          inactiveReason: flagReason,
          updatedAt: flaggedAt,
        })
        .where(
          and(
            eq(programEnrollments.practiceId, practiceId),
            eq(programEnrollments.programType, programType),
            eq(programEnrollments.status, "enrolled")
          )
        )
        .returning({ id: programEnrollments.id });
      flaggedPatientCount = updateResult.length;
    }

    if (body.status !== "active") {
      const [practice] = await db.select().from(practices).where(eq(practices.id, practiceId));
      const practiceName = practice?.name ?? `Practice ${practiceId}`;
      const discontinueNote = body.status === "discontinued" && flaggedPatientCount > 0
        ? ` ${flaggedPatientCount} active enrollment(s) have been flagged for unenrollment review.`
        : "";
      await sendClinicNotifications(
        practiceId,
        "program_toggled_off",
        `${programType} Program Turned Off – ${practiceName}`,
        `The ${programType} program at ${practiceName} has been set to "${body.status}".${body.reason ? ` Reason: ${body.reason}` : ""}${discontinueNote}`,
        `/clinical/clinic-profile/${practiceId}`
      );
    }

    const [updatedProgram] = await db
      .select()
      .from(clinicPrograms)
      .where(and(eq(clinicPrograms.practiceId, practiceId), eq(clinicPrograms.programType, programType)));

    return res.json(updatedProgram);
  });

  // ─── Payers ──────────────────────────────────────────────────────────────────

  app.get("/api/clinical/clinic-profile/:practiceId/payers", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canViewClinicProfile(user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    const practiceId = parseInt(req.params.practiceId);
    if (isNaN(practiceId)) return res.status(400).json({ error: "Invalid practice id" });
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const payers = await db
      .select()
      .from(clinicPayers)
      .where(eq(clinicPayers.practiceId, practiceId))
      .orderBy(clinicPayers.payerName);

    const logs = await db
      .select()
      .from(clinicPayerLogs)
      .where(eq(clinicPayerLogs.practiceId, practiceId))
      .orderBy(desc(clinicPayerLogs.createdAt))
      .limit(50);

    return res.json({ payers, logs });
  });

  app.post("/api/clinical/clinic-profile/:practiceId/payers", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditPayerSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const schema = z.object({ payerName: z.string().min(1) });
    const { payerName } = schema.parse(req.body);

    const [payer] = await db
      .insert(clinicPayers)
      .values({ practiceId, payerName, isEnabled: true, toggledBy: user.id, toggledByName: user.name, toggledAt: new Date() })
      .returning();

    await db.insert(clinicPayerLogs).values({
      payerId: payer.id,
      practiceId,
      payerName,
      action: "added",
      performedBy: user.id,
      performedByName: user.name,
      affectedPatientCount: 0,
    });

    return res.json(payer);
  });

  app.put("/api/clinical/clinic-profile/:practiceId/payers/:id/toggle", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditPayerSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    const payerId = parseInt(req.params.id);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const schema = z.object({ isEnabled: z.boolean() });
    const { isEnabled } = schema.parse(req.body);

    const [existing] = await db
      .select()
      .from(clinicPayers)
      .where(and(eq(clinicPayers.id, payerId), eq(clinicPayers.practiceId, practiceId)));
    if (!existing) return res.status(404).json({ error: "Payer not found" });

    let affectedPatientCount = 0;
    let affectedPatients: Array<{ id: number; name: string; status: string }> = [];

    if (!isEnabled) {
      const practicePatients = await db
        .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, status: patients.status })
        .from(patients)
        .where(
          and(
            eq(patients.practiceId, practiceId),
            inArray(patients.status, ["active", "prn", "patient_hold"])
          )
        );
      const patientIds = practicePatients.map((p) => p.id);
      if (patientIds.length > 0) {
        const matchingInsurance = await db
          .select({ patientId: patientInsurance.patientId })
          .from(patientInsurance)
          .where(
            and(
              eq(patientInsurance.payerName, existing.payerName),
              inArray(patientInsurance.patientId, patientIds)
            )
          );
        const matchingPatientIds = new Set(matchingInsurance.map((r) => r.patientId));
        affectedPatients = practicePatients
          .filter((p) => matchingPatientIds.has(p.id))
          .map((p) => ({
            id: p.id,
            name: `${p.firstName} ${p.lastName}`,
            status: p.status,
          }));
        affectedPatientCount = affectedPatients.length;
      }
    }

    await db
      .update(clinicPayers)
      .set({ isEnabled, toggledBy: user.id, toggledByName: user.name, toggledAt: new Date(), updatedAt: new Date() })
      .where(eq(clinicPayers.id, payerId));

    await db.insert(clinicPayerLogs).values({
      payerId,
      practiceId,
      payerName: existing.payerName,
      action: isEnabled ? "enabled" : "disabled",
      performedBy: user.id,
      performedByName: user.name,
      affectedPatientCount,
    });

    const [updated] = await db.select().from(clinicPayers).where(eq(clinicPayers.id, payerId));
    return res.json({ payer: updated, affectedPatientCount, affectedPatients });
  });

  app.delete("/api/clinical/clinic-profile/:practiceId/payers/:id", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditPayerSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    const payerId = parseInt(req.params.id);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    await db.delete(clinicPayers).where(
      and(eq(clinicPayers.id, payerId), eq(clinicPayers.practiceId, practiceId))
    );
    return res.json({ success: true });
  });

  // ─── Care Gaps ────────────────────────────────────────────────────────────────

  app.get("/api/clinical/clinic-profile/:practiceId/care-gaps", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canViewClinicProfile(user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    const practiceId = parseInt(req.params.practiceId);
    if (isNaN(practiceId)) return res.status(400).json({ error: "Invalid practice id" });
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const gaps = await db
      .select()
      .from(clinicCareGaps)
      .where(eq(clinicCareGaps.practiceId, practiceId))
      .orderBy(clinicCareGaps.gapName);

    return res.json(gaps);
  });

  app.post("/api/clinical/clinic-profile/:practiceId/care-gaps", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditClinicalSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const schema = z.object({
      gapName: z.string().min(1),
      gapCategory: z.string().optional().nullable(),
      priority: z.enum(["primary", "secondary", "not_applicable"]).default("secondary"),
    });
    const body = schema.parse(req.body);

    const [gap] = await db
      .insert(clinicCareGaps)
      .values({ practiceId, ...body, updatedBy: user.id, updatedByName: user.name })
      .returning();

    return res.json(gap);
  });

  app.put("/api/clinical/clinic-profile/:practiceId/care-gaps/:id", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditClinicalSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    const gapId = parseInt(req.params.id);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    const schema = z.object({
      gapName: z.string().optional(),
      gapCategory: z.string().optional().nullable(),
      priority: z.enum(["primary", "secondary", "not_applicable"]).optional(),
    });
    const body = schema.parse(req.body);

    await db
      .update(clinicCareGaps)
      .set({ ...body, updatedBy: user.id, updatedByName: user.name, updatedAt: new Date() })
      .where(and(eq(clinicCareGaps.id, gapId), eq(clinicCareGaps.practiceId, practiceId)));

    const [updated] = await db.select().from(clinicCareGaps).where(eq(clinicCareGaps.id, gapId));
    return res.json(updated);
  });

  app.delete("/api/clinical/clinic-profile/:practiceId/care-gaps/:id", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canEditClinicalSections(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    const practiceId = parseInt(req.params.practiceId);
    const gapId = parseInt(req.params.id);
    if (!await checkPracticeAccess(req, practiceId)) return res.status(403).json({ error: "Access denied to this clinic" });

    await db.delete(clinicCareGaps).where(
      and(eq(clinicCareGaps.id, gapId), eq(clinicCareGaps.practiceId, practiceId))
    );
    return res.json({ success: true });
  });

  // ─── Notifications ───────────────────────────────────────────────────────────

  app.get("/api/clinical/notifications", ...auth, async (req, res) => {
    const user = getActingUser(req);
    const notifications = await db
      .select()
      .from(clinicNotifications)
      .where(eq(clinicNotifications.recipientId, user.id))
      .orderBy(desc(clinicNotifications.createdAt))
      .limit(50);
    return res.json(notifications);
  });

  app.put("/api/clinical/notifications/:id/read", ...auth, async (req, res) => {
    const user = getActingUser(req);
    const notifId = parseInt(req.params.id);
    await db
      .update(clinicNotifications)
      .set({ isRead: true })
      .where(and(eq(clinicNotifications.id, notifId), eq(clinicNotifications.recipientId, user.id)));
    return res.json({ success: true });
  });

  app.put("/api/clinical/notifications/mark-all-read", ...auth, async (req, res) => {
    const user = getActingUser(req);
    await db
      .update(clinicNotifications)
      .set({ isRead: true })
      .where(eq(clinicNotifications.recipientId, user.id));
    return res.json({ success: true });
  });

  // ─── Clinic list (for selecting which clinic to manage) ─────────────────────

  app.get("/api/clinical/clinic-profiles", ...auth, async (req, res) => {
    const user = getActingUser(req);
    if (!canViewClinicProfile(user.role)) {
      return res.status(403).json({ error: "Insufficient permissions to view clinic profiles" });
    }

    if (isAdmin(user.role)) {
      const allPractices = await db.select().from(practices).where(eq(practices.status, "active"));
      return res.json(allPractices);
    }

    const assignments = await db
      .select({ practiceId: userPracticeAssignments.practiceId })
      .from(userPracticeAssignments)
      .where(eq(userPracticeAssignments.userId, user.id));
    const assignedIds = assignments.map((a) => a.practiceId);

    if (assignedIds.length === 0) return res.json([]);

    const assignedPractices = await db
      .select()
      .from(practices)
      .where(and(eq(practices.status, "active"), inArray(practices.id, assignedIds)));
    return res.json(assignedPractices);
  });
}
