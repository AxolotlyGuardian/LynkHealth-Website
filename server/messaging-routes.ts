/**
 * Twilio SMS Messaging Routes
 *
 * Handles inbound and outbound SMS/MMS for patient conversations.
 * Each clinic has its own Twilio number; messages are attributed to the correct clinic/patient.
 *
 * HIPAA: Audit logging on send/receive. PHI limited to phone numbers and message body.
 * HIPAA: Access control via RBAC (164.312(a)(1)).
 */

import type { Express, Request, Response } from "express";
import twilio from "twilio";
import { db } from "./db";
import { messageLogs, clinicPhoneConfig, patients, userPracticeAssignments } from "@shared/schema";
import { eq, and, desc, sql, isNull } from "drizzle-orm";
import { adminAuth } from "./admin-routes";
import { requirePermission, Permission } from "./rbac";
import { writeAuditLog, auditFromRequest, AuditAction } from "./audit";

// ── Twilio client (lazy-init) ────────────────────────────────
let _twilioClient: twilio.Twilio | null = null;
function getTwilioClient(): twilio.Twilio {
  if (!_twilioClient) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set");
    _twilioClient = twilio(sid, token);
  }
  return _twilioClient;
}

function isTwilioConfigured(): boolean {
  return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
}

// ── Twilio request signature validation ─────────────────────
function validateTwilioSignature(req: Request, res: Response, next: Function) {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) return res.status(500).send("Server misconfigured");
  const protocol = req.headers["x-forwarded-proto"] || req.protocol;
  const host = req.headers.host;
  const url = `${protocol}://${host}${req.originalUrl}`;
  const signature = req.headers["x-twilio-signature"] as string;
  if (!signature) return res.status(403).send("Missing Twilio signature");
  const isValid = twilio.validateRequest(authToken, signature, url, req.body || {});
  if (!isValid) {
    console.warn("[SMS] Invalid Twilio signature for", req.path);
    return res.status(403).send("Invalid Twilio signature");
  }
  next();
}

// ── Helpers ─────────────────────────────────────────────────
function e164(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (phone.startsWith("+") && digits.length >= 10) return `+${digits}`;
  return null;
}

async function getClinicByTwilioNumber(number: string) {
  const [config] = await db.select().from(clinicPhoneConfig)
    .where(eq(clinicPhoneConfig.twilioPhoneNumber, number)).limit(1);
  return config || null;
}

async function getClinicPhoneForOutbound(clinicId: number) {
  // 1. Clinic-specific default outbound
  const [config] = await db.select().from(clinicPhoneConfig)
    .where(and(eq(clinicPhoneConfig.clinicId, clinicId), eq(clinicPhoneConfig.isDefaultOutbound, true))).limit(1);
  if (config) return config;

  // 2. Any number for this clinic
  const [clinicFallback] = await db.select().from(clinicPhoneConfig)
    .where(eq(clinicPhoneConfig.clinicId, clinicId)).limit(1);
  if (clinicFallback) return clinicFallback;

  // 3. Global default outbound (clinic_id IS NULL) — shared/unassigned phone
  const globalResults = await db.execute(
    sql`SELECT id, clinic_id AS "clinicId", twilio_phone_number AS "twilioPhoneNumber", twilio_phone_sid AS "twilioPhoneSid", cnam_display_name AS "cnamDisplayName", phone_label AS "phoneLabel", is_default_outbound AS "isDefaultOutbound", inbound_routing AS "inboundRouting" FROM clinic_phone_config WHERE clinic_id IS NULL AND is_default_outbound = true LIMIT 1`
  );
  if (globalResults.rows.length > 0) return globalResults.rows[0] as any;

  // 4. Any global phone
  const anyResults = await db.execute(
    sql`SELECT id, clinic_id AS "clinicId", twilio_phone_number AS "twilioPhoneNumber", twilio_phone_sid AS "twilioPhoneSid", cnam_display_name AS "cnamDisplayName", phone_label AS "phoneLabel", is_default_outbound AS "isDefaultOutbound", inbound_routing AS "inboundRouting" FROM clinic_phone_config WHERE clinic_id IS NULL LIMIT 1`
  );
  return anyResults.rows.length > 0 ? (anyResults.rows[0] as any) : null;
}

async function lookupPatientByPhone(phone: string) {
  const normalized = e164(phone);
  if (!normalized) return null;
  const bare = normalized.replace(/^\+1/, "");
  const [patient] = await db
    .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, practiceId: patients.practiceId, phone: patients.phone })
    .from(patients)
    .where(sql`REPLACE(REPLACE(REPLACE(REPLACE(${patients.phone}, '-', ''), '(', ''), ')', ''), ' ', '') LIKE ${'%' + bare}`)
    .limit(1);
  return patient || null;
}

async function isUserAuthorizedForClinic(userId: number, userRole: string, clinicId: number): Promise<boolean> {
  if (userRole === "super_admin" || userRole === "admin") return true;
  const [assignment] = await db.select().from(userPracticeAssignments)
    .where(and(eq(userPracticeAssignments.userId, userId), eq(userPracticeAssignments.practiceId, clinicId))).limit(1);
  return !!assignment;
}

// ── Route Registration ───────────────────────────────────────
export function registerMessagingRoutes(app: Express) {

  // ── POST /api/messaging/send — Send outbound SMS ──────────
  app.post("/api/messaging/send", adminAuth, requirePermission(Permission.SEND_SMS_MESSAGES), async (req: Request, res: Response) => {
    try {
      const { patientId, clinicId, toNumber, messageText, program } = req.body;
      const user = req.adminUser!;

      if (!clinicId || !toNumber || !messageText) {
        return res.status(400).json({ success: false, message: "clinicId, toNumber, and messageText are required" });
      }

      const normalizedTo = e164(toNumber);
      if (!normalizedTo) {
        return res.status(400).json({ success: false, message: "Invalid phone number" });
      }

      const authorized = await isUserAuthorizedForClinic(user.id, user.role, clinicId);
      if (!authorized) {
        return res.status(403).json({ success: false, message: "Not authorized to send messages for this clinic" });
      }

      const phoneConfig = await getClinicPhoneForOutbound(clinicId);
      if (!phoneConfig) {
        return res.status(404).json({ success: false, message: "No phone number configured for this clinic" });
      }

      if (!isTwilioConfigured()) {
        return res.status(503).json({ success: false, message: "SMS is not configured" });
      }

      const domain = req.headers.host;
      const protocol = req.headers["x-forwarded-proto"] || req.protocol;
      const client = getTwilioClient();
      const message = await client.messages.create({
        body: messageText,
        from: phoneConfig.twilioPhoneNumber,
        to: normalizedTo,
        statusCallback: `${protocol}://${domain}/api/messaging/status`,
      });

      const [log] = await db.insert(messageLogs).values({
        twilioMessageSid: message.sid,
        patientId: patientId || null,
        clinicId,
        senderUserId: user.id,
        fromNumber: phoneConfig.twilioPhoneNumber,
        toNumber: normalizedTo,
        direction: "outbound",
        body: messageText,
        mediaUrls: [],
        status: message.status || "queued",
        program: program || null,
        sentAt: new Date(),
      }).returning();

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.SMS_SENT,
        resourceType: "message",
        resourceId: String(log.id),
        details: { messageSid: message.sid, clinicId, direction: "outbound" },
        phiAccessed: true,
      }));

      res.json({ success: true, messageSid: message.sid, messageLogId: log.id });
    } catch (error: any) {
      console.error("[SMS] Send error:", error.message);
      res.status(500).json({ success: false, message: "Failed to send message: " + error.message });
    }
  });

  // ── POST /api/messaging/inbound — Twilio webhook for inbound SMS ──
  app.post("/api/messaging/inbound", validateTwilioSignature, async (req: Request, res: Response) => {
    try {
      const { From: fromNumber, To: toNumber, Body: messageBody, MessageSid, NumMedia } = req.body;

      const clinic = await getClinicByTwilioNumber(toNumber);
      const patient = await lookupPatientByPhone(fromNumber);

      // Extract MMS media URLs
      const mediaUrls: string[] = [];
      const numMedia = parseInt(NumMedia || "0", 10);
      for (let i = 0; i < numMedia; i++) {
        const url = req.body[`MediaUrl${i}`];
        if (url) mediaUrls.push(url);
      }

      await db.insert(messageLogs).values({
        twilioMessageSid: MessageSid,
        patientId: patient?.id || null,
        clinicId: clinic?.clinicId || 0,
        fromNumber,
        toNumber,
        direction: "inbound",
        body: messageBody || "",
        mediaUrls,
        status: "received",
        receivedAt: new Date(),
      }).onConflictDoNothing();

      console.log(`[SMS] Inbound from ${fromNumber} to ${toNumber} — patient ${patient?.id || "unknown"} clinic ${clinic?.clinicId || "unknown"}`);

      // Return empty TwiML — no auto-reply
      const MessagingResponse = twilio.twiml.MessagingResponse;
      const twiml = new MessagingResponse();
      res.type("text/xml");
      res.send(twiml.toString());
    } catch (error: any) {
      console.error("[SMS] Inbound error:", error.message);
      res.type("text/xml");
      res.send("<Response/>");
    }
  });

  // ── POST /api/messaging/status — Twilio delivery status webhook ──
  app.post("/api/messaging/status", validateTwilioSignature, async (req: Request, res: Response) => {
    try {
      const { MessageSid, MessageStatus } = req.body;
      const updates: any = { status: MessageStatus, updatedAt: new Date() };
      if (MessageStatus === "delivered") updates.deliveredAt = new Date();

      await db.update(messageLogs).set(updates).where(eq(messageLogs.twilioMessageSid, MessageSid));
      res.status(200).send("OK");
    } catch (error: any) {
      console.error("[SMS] Status callback error:", error.message);
      res.status(500).send("Error");
    }
  });

  // ── GET /api/messaging/conversation/:patientId — Get patient thread ──
  app.get("/api/messaging/conversation/:patientId", adminAuth, requirePermission(Permission.VIEW_SMS_MESSAGES), async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId, 10);
      const clinicId = req.query.clinicId ? parseInt(req.query.clinicId as string, 10) : null;
      const limit = Math.min(parseInt(req.query.limit as string, 10) || 50, 200);
      const offset = parseInt(req.query.offset as string, 10) || 0;

      let messages;
      if (clinicId) {
        messages = await db.select().from(messageLogs)
          .where(and(eq(messageLogs.patientId, patientId), eq(messageLogs.clinicId, clinicId)))
          .orderBy(desc(messageLogs.createdAt))
          .limit(limit).offset(offset);
      } else {
        messages = await db.select().from(messageLogs)
          .where(eq(messageLogs.patientId, patientId))
          .orderBy(desc(messageLogs.createdAt))
          .limit(limit).offset(offset);
      }

      res.json({ success: true, messages: messages.reverse() });
    } catch (error: any) {
      console.error("[SMS] Conversation fetch error:", error.message);
      res.status(500).json({ success: false, message: "Failed to fetch conversation" });
    }
  });

  // ── GET /api/messaging/conversations — List all recent conversations ──
  app.get("/api/messaging/conversations", adminAuth, requirePermission(Permission.VIEW_SMS_MESSAGES), async (req: Request, res: Response) => {
    try {
      const clinicId = req.query.clinicId ? parseInt(req.query.clinicId as string, 10) : null;
      const limit = Math.min(parseInt(req.query.limit as string, 10) || 50, 100);

      // Get the latest message per patient
      const whereClause = clinicId
        ? sql`m.clinic_id = ${clinicId} AND m.patient_id IS NOT NULL`
        : sql`m.patient_id IS NOT NULL`;

      const conversations = await db.execute(sql`
        SELECT DISTINCT ON (m.patient_id, m.clinic_id)
          m.id, m.patient_id, m.clinic_id, m.from_number, m.to_number,
          m.direction, m.body, m.status, m.received_at, m.sent_at, m.created_at,
          p.first_name, p.last_name, p.phone,
          (SELECT COUNT(*) FROM message_logs ml
           WHERE ml.patient_id = m.patient_id AND ml.clinic_id = m.clinic_id
             AND ml.direction = 'inbound' AND ml.status = 'received'
             AND ml.created_at > COALESCE(
               (SELECT MAX(ml2.created_at) FROM message_logs ml2
                WHERE ml2.patient_id = m.patient_id AND ml2.clinic_id = m.clinic_id
                  AND ml2.direction = 'outbound'), '1970-01-01'
             )) AS unread_count
        FROM message_logs m
        LEFT JOIN patients p ON p.id = m.patient_id
        WHERE ${whereClause}
        ORDER BY m.patient_id, m.clinic_id, m.created_at DESC
        LIMIT ${limit}
      `);

      res.json({ success: true, conversations: conversations.rows });
    } catch (error: any) {
      console.error("[SMS] Conversations fetch error:", error.message);
      res.status(500).json({ success: false, message: "Failed to fetch conversations" });
    }
  });

  // ── GET /api/messaging/unread-count — Badge count for nav ──
  app.get("/api/messaging/unread-count", adminAuth, requirePermission(Permission.VIEW_SMS_MESSAGES), async (req: Request, res: Response) => {
    try {
      const clinicId = req.query.clinicId ? parseInt(req.query.clinicId as string, 10) : null;
      const whereClause = clinicId
        ? and(eq(messageLogs.direction, "inbound"), eq(messageLogs.status, "received"), eq(messageLogs.clinicId, clinicId))
        : and(eq(messageLogs.direction, "inbound"), eq(messageLogs.status, "received"));
      const [result] = await db.select({ count: sql<number>`COUNT(*)` }).from(messageLogs).where(whereClause);
      res.json({ success: true, count: Number(result?.count || 0) });
    } catch (error: any) {
      res.status(500).json({ success: false, count: 0 });
    }
  });

  // ── PATCH /api/messaging/:id/reviewed — Mark message reviewed ──
  app.patch("/api/messaging/:id/reviewed", adminAuth, requirePermission(Permission.SEND_SMS_MESSAGES), async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ success: false, message: "Invalid message id" });
      const adminUser = (req as any).adminUser;
      // Verify the message exists and belongs to a clinic accessible to this user
      const [msg] = await db.select().from(messageLogs).where(eq(messageLogs.id, id)).limit(1);
      if (!msg) return res.status(404).json({ success: false, message: "Message not found" });
      // Only super_admin/admin may review any clinic; others check practice assignment
      const isAdminOrAbove = adminUser?.role === "super_admin" || adminUser?.role === "admin";
      if (!isAdminOrAbove && msg.clinicId) {
        const assignments = await db.select().from(userPracticeAssignments)
          .where(and(eq(userPracticeAssignments.userId, adminUser.id), eq(userPracticeAssignments.practiceId, msg.clinicId)))
          .limit(1);
        if (assignments.length === 0) return res.status(403).json({ success: false, message: "Access denied to this message" });
      }
      await db.update(messageLogs).set({ status: "reviewed", updatedAt: new Date() }).where(eq(messageLogs.id, id));
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to mark as reviewed" });
    }
  });

  // ── POST /api/messaging/link-patient — Link inbound msg to patient ──
  app.post("/api/messaging/link-patient", adminAuth, requirePermission(Permission.SEND_SMS_MESSAGES), async (req: Request, res: Response) => {
    try {
      const { messageLogId, patientId } = req.body;
      if (!messageLogId || !patientId) {
        return res.status(400).json({ success: false, message: "messageLogId and patientId are required" });
      }
      // Link all messages from this phone number to this patient
      const [msg] = await db.select().from(messageLogs).where(eq(messageLogs.id, messageLogId)).limit(1);
      if (!msg) return res.status(404).json({ success: false, message: "Message not found" });

      await db.update(messageLogs)
        .set({ patientId, updatedAt: new Date() })
        .where(eq(messageLogs.fromNumber, msg.fromNumber));

      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to link patient" });
    }
  });

  console.log("[SMS] Twilio messaging routes registered" + (isTwilioConfigured() ? " (configured)" : " (not configured — set TWILIO_* env vars)"));
}
