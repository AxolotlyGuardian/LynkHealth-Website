/**
 * Patient Portal API Routes
 *
 * REST API for the patient-facing portal. All routes are prefixed
 * with /api/portal and require patient authentication via portalAuth
 * middleware (except auth endpoints).
 *
 * Features:
 * - Authentication (magic link login/logout)
 * - Patient profile and demographics
 * - Care plans and goals
 * - Appointments
 * - Messaging with care team
 * - Health metrics and vitals
 * - Medications
 * - Documents
 *
 * HIPAA: All endpoints are scoped to the authenticated patient's own data.
 * No cross-patient data access is possible.
 */
import type { Express } from "express";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  portalAuth,
  validateMagicLink,
  generateMagicLink,
  portalLogout,
  type PortalRequest,
} from "../patient-auth";
import { writeAuditLog, AuditAction } from "../audit";

export function registerPortalRoutes(app: Express) {
  // ── Authentication ───────────────────────────────────────────────────────

  /**
   * POST /api/portal/auth/request-access
   * Request a magic link for portal access. Sends link via email.
   */
  app.post("/api/portal/auth/request-access", async (req, res) => {
    try {
      const schema = z.object({
        email: z.string().email(),
        dateOfBirth: z.string(), // For identity verification
      });
      const { email, dateOfBirth } = schema.parse(req.body);

      // Find patient by email and DOB (identity verification)
      const result = await db.execute(sql`
        SELECT id, practice_id, first_name, last_name, email
        FROM patients
        WHERE LOWER(email) = LOWER(${email})
          AND date_of_birth = ${dateOfBirth}
          AND status = 'active'
        LIMIT 1
      `);

      const patient = result.rows[0] as any;

      // Always return success to prevent email enumeration
      if (!patient) {
        return res.json({
          success: true,
          message: "If an account exists with that email and date of birth, you will receive an access link.",
        });
      }

      // Generate magic link
      const { token, expiresAt } = await generateMagicLink(patient.id, patient.practice_id);

      // In production, send via email service
      // For now, log the link (would integrate with existing email service)
      const portalUrl = `${req.protocol}://${req.get("host")}/portal/verify?token=${token}`;
      console.log(`[Portal] Magic link for ${email}: ${portalUrl}`);

      // TODO: Integrate with existing email service
      // await sendPortalAccessEmail(patient.email, patient.first_name, portalUrl, expiresAt);

      res.json({
        success: true,
        message: "If an account exists with that email and date of birth, you will receive an access link.",
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid email or date of birth format" });
      }
      console.error("[Portal] Request access error:", error);
      res.status(500).json({ error: "An error occurred. Please try again." });
    }
  });

  /**
   * POST /api/portal/auth/verify
   * Verify a magic link token and create a portal session.
   */
  app.post("/api/portal/auth/verify", async (req, res) => {
    try {
      const { token } = z.object({ token: z.string() }).parse(req.body);
      const result = await validateMagicLink(token, req, res);

      if (!result.success) {
        return res.status(401).json({ error: result.error });
      }

      res.json({
        success: true,
        patient: {
          firstName: result.patient!.firstName,
          lastName: result.patient!.lastName,
          email: result.patient!.email,
        },
      });
    } catch (error) {
      console.error("[Portal] Verify error:", error);
      res.status(500).json({ error: "Verification failed" });
    }
  });

  /**
   * POST /api/portal/auth/logout
   * Destroy the portal session.
   */
  app.post("/api/portal/auth/logout", portalAuth as any, async (req: any, res) => {
    await portalLogout(req, res);
  });

  /**
   * GET /api/portal/auth/me
   * Get the current authenticated patient's basic info.
   */
  app.get("/api/portal/auth/me", portalAuth as any, async (req: any, res) => {
    const patient = req.portalPatient;
    res.json({
      id: patient.id,
      firstName: patient.firstName,
      lastName: patient.lastName,
      email: patient.email,
      dateOfBirth: patient.dateOfBirth,
    });
  });

  // ── Patient Profile ──────────────────────────────────────────────────────

  /**
   * GET /api/portal/profile
   * Get the patient's full profile (demographics, contacts).
   */
  app.get("/api/portal/profile", portalAuth as any, async (req: any, res) => {
    try {
      const result = await db.execute(sql`
        SELECT id, first_name, last_name, date_of_birth, gender, email, phone,
               address, city, state, zip_code, emergency_contact_name,
               emergency_contact_phone, primary_provider_name, care_manager_name
        FROM patients WHERE id = ${req.portalPatient.id}
      `);
      res.json(result.rows[0] || {});
    } catch (error) {
      console.error("[Portal] Profile error:", error);
      res.status(500).json({ error: "Failed to load profile" });
    }
  });

  /**
   * PATCH /api/portal/profile
   * Update limited patient profile fields (phone, address, emergency contact).
   */
  app.patch("/api/portal/profile", portalAuth as any, async (req: any, res) => {
    try {
      const schema = z.object({
        phone: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
        emergencyContactName: z.string().optional(),
        emergencyContactPhone: z.string().optional(),
      });
      const updates = schema.parse(req.body);
      const patientId = req.portalPatient.id;

      // Build dynamic update
      const setClauses: string[] = [];
      const values: any[] = [];
      if (updates.phone !== undefined) { setClauses.push("phone = $" + (values.length + 1)); values.push(updates.phone); }
      if (updates.address !== undefined) { setClauses.push("address = $" + (values.length + 1)); values.push(updates.address); }
      if (updates.city !== undefined) { setClauses.push("city = $" + (values.length + 1)); values.push(updates.city); }
      if (updates.state !== undefined) { setClauses.push("state = $" + (values.length + 1)); values.push(updates.state); }
      if (updates.zipCode !== undefined) { setClauses.push("zip_code = $" + (values.length + 1)); values.push(updates.zipCode); }
      if (updates.emergencyContactName !== undefined) { setClauses.push("emergency_contact_name = $" + (values.length + 1)); values.push(updates.emergencyContactName); }
      if (updates.emergencyContactPhone !== undefined) { setClauses.push("emergency_contact_phone = $" + (values.length + 1)); values.push(updates.emergencyContactPhone); }

      if (setClauses.length > 0) {
        setClauses.push("updated_at = NOW()");
        await db.execute(sql`
          UPDATE patients SET phone = COALESCE(${updates.phone}, phone),
            address = COALESCE(${updates.address}, address),
            city = COALESCE(${updates.city}, city),
            state = COALESCE(${updates.state}, state),
            zip_code = COALESCE(${updates.zipCode}, zip_code),
            emergency_contact_name = COALESCE(${updates.emergencyContactName}, emergency_contact_name),
            emergency_contact_phone = COALESCE(${updates.emergencyContactPhone}, emergency_contact_phone),
            updated_at = NOW()
          WHERE id = ${patientId}
        `);

        await writeAuditLog({
          action: AuditAction.PORTAL_PROFILE_UPDATED,
          resourceType: "patient",
          resourceId: patientId,
          ipAddress: req.ip,
          outcome: "success",
          details: { updatedFields: Object.keys(updates) },
        });
      }

      res.json({ success: true });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input", details: error.errors });
      }
      console.error("[Portal] Profile update error:", error);
      res.status(500).json({ error: "Failed to update profile" });
    }
  });

  // ── Care Plans ───────────────────────────────────────────────────────────

  /**
   * GET /api/portal/care-plans
   * Get the patient's active care plans with goals/items.
   */
  app.get("/api/portal/care-plans", portalAuth as any, async (req: any, res) => {
    try {
      const plans = await db.execute(sql`
        SELECT cp.id, cp.title, cp.status, cp.created_at, cp.updated_at
        FROM care_plans cp
        WHERE cp.patient_id = ${req.portalPatient.id}
        ORDER BY cp.status = 'active' DESC, cp.updated_at DESC
      `);

      // Get items for each plan
      const plansWithItems = await Promise.all(
        (plans.rows as any[]).map(async (plan) => {
          const items = await db.execute(sql`
            SELECT id, item_type, description, status, target_date, completed_at, notes
            FROM care_plan_items
            WHERE care_plan_id = ${plan.id}
            ORDER BY status = 'active' DESC, created_at ASC
          `);
          return { ...plan, items: items.rows };
        })
      );

      res.json(plansWithItems);
    } catch (error) {
      console.error("[Portal] Care plans error:", error);
      res.status(500).json({ error: "Failed to load care plans" });
    }
  });

  // ── Appointments ─────────────────────────────────────────────────────────

  /**
   * GET /api/portal/appointments
   * Get the patient's upcoming and past appointments.
   */
  app.get("/api/portal/appointments", portalAuth as any, async (req: any, res) => {
    try {
      const upcoming = req.query.type !== "past";
      const dateFilter = upcoming
        ? sql`AND a.appointment_date >= CURRENT_DATE`
        : sql`AND a.appointment_date < CURRENT_DATE`;

      const result = await db.execute(sql`
        SELECT a.id, a.appointment_date, a.appointment_time, a.appointment_type,
               a.status, a.provider_name, a.location, a.notes, a.duration_minutes
        FROM tc_appointments a
        WHERE a.patient_id = ${req.portalPatient.id} ${dateFilter}
        ORDER BY a.appointment_date ${upcoming ? sql`ASC` : sql`DESC`}
        LIMIT 50
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[Portal] Appointments error:", error);
      res.status(500).json({ error: "Failed to load appointments" });
    }
  });

  // ── Messaging ────────────────────────────────────────────────────────────

  /**
   * GET /api/portal/messages
   * Get messages between the patient and care team.
   */
  app.get("/api/portal/messages", portalAuth as any, async (req: any, res) => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await db.execute(sql`
        SELECT id, author_name, message, message_type, is_pinned, created_at,
               CASE WHEN author_id = 0 THEN 'patient' ELSE 'care_team' END as sender_type
        FROM care_team_messages
        WHERE patient_id = ${req.portalPatient.id}
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);

      const countResult = await db.execute(sql`
        SELECT COUNT(*) as total FROM care_team_messages
        WHERE patient_id = ${req.portalPatient.id}
      `);

      res.json({
        messages: result.rows,
        total: Number((countResult.rows[0] as any)?.total || 0),
      });
    } catch (error) {
      console.error("[Portal] Messages error:", error);
      res.status(500).json({ error: "Failed to load messages" });
    }
  });

  /**
   * POST /api/portal/messages
   * Send a message to the care team.
   */
  app.post("/api/portal/messages", portalAuth as any, async (req: any, res) => {
    try {
      const schema = z.object({
        message: z.string().min(1).max(5000),
      });
      const { message } = schema.parse(req.body);
      const patient = req.portalPatient;

      const result = await db.execute(sql`
        INSERT INTO care_team_messages (patient_id, author_id, author_name, message, message_type)
        VALUES (${patient.id}, 0, ${patient.firstName + " " + patient.lastName + " (Patient)"}, ${message}, 'patient_message')
        RETURNING id, author_name, message, message_type, created_at
      `);

      await writeAuditLog({
        action: AuditAction.PORTAL_MESSAGE_SENT,
        resourceType: "patient",
        resourceId: patient.id,
        ipAddress: req.ip,
        outcome: "success",
      });

      res.json(result.rows[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid message" });
      }
      console.error("[Portal] Send message error:", error);
      res.status(500).json({ error: "Failed to send message" });
    }
  });

  // ── Health Metrics / Vitals ──────────────────────────────────────────────

  /**
   * GET /api/portal/vitals
   * Get the patient's vital signs history.
   */
  app.get("/api/portal/vitals", portalAuth as any, async (req: any, res) => {
    try {
      const vitalType = req.query.type as string | undefined;
      const limit = Math.min(parseInt(req.query.limit as string) || 30, 100);

      let typeFilter = sql``;
      if (vitalType) {
        typeFilter = sql`AND vital_type = ${vitalType}`;
      }

      const result = await db.execute(sql`
        SELECT id, vital_type, value, unit, source, notes, recorded_at, created_at
        FROM patient_vitals
        WHERE patient_id = ${req.portalPatient.id} ${typeFilter}
        ORDER BY recorded_at DESC
        LIMIT ${limit}
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[Portal] Vitals error:", error);
      res.status(500).json({ error: "Failed to load vitals" });
    }
  });

  /**
   * POST /api/portal/vitals
   * Submit a patient-reported vital reading.
   */
  app.post("/api/portal/vitals", portalAuth as any, async (req: any, res) => {
    try {
      const schema = z.object({
        vitalType: z.enum(["blood_pressure", "heart_rate", "blood_glucose", "weight", "temperature", "oxygen_saturation", "respiratory_rate"]),
        value: z.string().min(1),
        unit: z.string().optional(),
        notes: z.string().optional(),
        recordedAt: z.string().optional(),
      });
      const data = schema.parse(req.body);

      const result = await db.execute(sql`
        INSERT INTO patient_vitals (patient_id, vital_type, value, unit, source, notes, recorded_at)
        VALUES (${req.portalPatient.id}, ${data.vitalType}, ${data.value},
                ${data.unit || null}, 'patient_reported_verbal',
                ${data.notes || null}, ${data.recordedAt || new Date().toISOString()})
        RETURNING id, vital_type, value, unit, source, notes, recorded_at
      `);

      await writeAuditLog({
        action: AuditAction.PORTAL_VITAL_SUBMITTED,
        resourceType: "patient",
        resourceId: req.portalPatient.id,
        ipAddress: req.ip,
        outcome: "success",
        details: { vitalType: data.vitalType },
      });

      res.json(result.rows[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid vital data", details: error.errors });
      }
      console.error("[Portal] Submit vital error:", error);
      res.status(500).json({ error: "Failed to submit vital" });
    }
  });

  /**
   * GET /api/portal/vitals/summary
   * Get a summary of latest vitals by type.
   */
  app.get("/api/portal/vitals/summary", portalAuth as any, async (req: any, res) => {
    try {
      const result = await db.execute(sql`
        SELECT DISTINCT ON (vital_type)
          vital_type, value, unit, source, recorded_at
        FROM patient_vitals
        WHERE patient_id = ${req.portalPatient.id}
        ORDER BY vital_type, recorded_at DESC
      `);
      res.json(result.rows);
    } catch (error) {
      console.error("[Portal] Vitals summary error:", error);
      res.status(500).json({ error: "Failed to load vitals summary" });
    }
  });

  // ── Medications ──────────────────────────────────────────────────────────

  /**
   * GET /api/portal/medications
   * Get the patient's current medication list.
   */
  app.get("/api/portal/medications", portalAuth as any, async (req: any, res) => {
    try {
      const activeOnly = req.query.active !== "false";
      const statusFilter = activeOnly ? sql`AND status = 'active'` : sql``;

      const result = await db.execute(sql`
        SELECT id, medication_name, dosage, frequency, route, prescriber,
               start_date, end_date, status, medication_type, notes
        FROM patient_medications
        WHERE patient_id = ${req.portalPatient.id} ${statusFilter}
        ORDER BY status = 'active' DESC, medication_name ASC
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[Portal] Medications error:", error);
      res.status(500).json({ error: "Failed to load medications" });
    }
  });

  // ── Documents ────────────────────────────────────────────────────────────

  /**
   * GET /api/portal/documents
   * Get the patient's shared documents (care plans, summaries, etc.).
   */
  app.get("/api/portal/documents", portalAuth as any, async (req: any, res) => {
    try {
      const result = await db.execute(sql`
        SELECT id, document_type, file_name, description, uploaded_at
        FROM patient_documents
        WHERE patient_id = ${req.portalPatient.id}
          AND (shared_with_patient = true OR document_type IN ('care_plan_summary', 'after_visit_summary'))
        ORDER BY uploaded_at DESC
        LIMIT 50
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[Portal] Documents error:", error);
      res.status(500).json({ error: "Failed to load documents" });
    }
  });

  // ── Care Team ────────────────────────────────────────────────────────────

  /**
   * GET /api/portal/care-team
   * Get the patient's assigned care team members.
   */
  app.get("/api/portal/care-team", portalAuth as any, async (req: any, res) => {
    try {
      const result = await db.execute(sql`
        SELECT pctm.id, pctm.role, pctm.member_name, pctm.specialty,
               pctm.phone, pctm.email, pctm.is_primary
        FROM patient_care_team_members pctm
        WHERE pctm.patient_id = ${req.portalPatient.id}
        ORDER BY pctm.is_primary DESC, pctm.role ASC
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[Portal] Care team error:", error);
      res.status(500).json({ error: "Failed to load care team" });
    }
  });
}
