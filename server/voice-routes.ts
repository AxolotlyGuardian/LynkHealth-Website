/**
 * Twilio Programmable Voice — Click-to-Call Routes
 *
 * Endpoints for outbound/inbound calling via Twilio Voice SDK.
 * All Twilio credentials are read from environment variables — never hardcoded.
 * No PHI is sent to Twilio — only phone numbers traverse Twilio's network.
 *
 * HIPAA: Audit logging on all call actions (164.312(b)).
 * HIPAA: Access control via RBAC permissions (164.312(a)(1)).
 */

import type { Express, Request, Response } from "express";
import twilio from "twilio";
import { db } from "./db";
import { clinicPhoneConfig, voiceCallLogs, voiceCallSchedules, patients, adminUsers, userPracticeAssignments, timeLogs, callSessions, transcripts } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { adminAuth } from "./admin-routes";
import { requirePermission, Permission } from "./rbac";
import { writeAuditLog, auditFromRequest, AuditAction, getClientIp } from "./audit";
import { storage } from "./storage";
import { transcribeAudio, transcribePhoneAudio, isTranscriptionConfigured } from "./transcription-service";
import { syncTwilioRecordings } from "./twilio-sync";
import { downloadTwilioRecording, isRecordingDecryptionConfigured } from "./twilio-recording-crypto";

// ── Twilio client (lazy-init so server starts even without creds) ──────────
let _twilioClient: twilio.Twilio | null = null;

function getTwilioClient(): twilio.Twilio {
  if (!_twilioClient) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) {
      throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set");
    }
    _twilioClient = twilio(sid, token);
  }
  return _twilioClient;
}

function isTwilioConfigured(): boolean {
  return !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_API_KEY_SID_DEV &&
    process.env.TWILIO_API_KEY_SECRET_DEV &&
    process.env.TWILIO_TWIML_APP_SID_DEV
  );
}

// ── Twilio request signature validation middleware ─────────────────────────
function validateTwilioSignature(req: Request, res: Response, next: Function) {
  // Skip validation in development — Replit dev URLs change frequently,
  // causing signature mismatches. Validation is enforced in production.
  if (process.env.NODE_ENV !== "production") {
    return next();
  }

  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    console.error("[Voice] TWILIO_AUTH_TOKEN not set — cannot validate webhook");
    return res.status(500).send("Server misconfigured");
  }

  // Build the full URL that Twilio signed against
  const protocol = req.headers["x-forwarded-proto"] || req.protocol;
  const host = req.headers.host;
  const url = `${protocol}://${host}${req.originalUrl}`;

  const signature = req.headers["x-twilio-signature"] as string;
  if (!signature) {
    return res.status(403).send("Missing Twilio signature");
  }

  const isValid = twilio.validateRequest(authToken, signature, url, req.body || {});
  if (!isValid) {
    console.warn("[Voice] Invalid Twilio signature for", req.path);
    return res.status(403).send("Invalid Twilio signature");
  }

  next();
}

// ── Helpers ────────────────────────────────────────────────────────────────
function e164(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (phone.startsWith("+") && digits.length >= 10) return `+${digits}`;
  return null;
}

async function getClinicPhoneForOutbound(clinicId: number) {
  // 1. Clinic-specific default outbound
  const [config] = await db
    .select()
    .from(clinicPhoneConfig)
    .where(and(eq(clinicPhoneConfig.clinicId, clinicId), eq(clinicPhoneConfig.isDefaultOutbound, true)))
    .limit(1);
  if (config) return config;

  // 2. Any number for this clinic
  const [clinicFallback] = await db
    .select()
    .from(clinicPhoneConfig)
    .where(eq(clinicPhoneConfig.clinicId, clinicId))
    .limit(1);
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

async function isUserAuthorizedForClinic(userId: number, userRole: string, clinicId: number): Promise<boolean> {
  if (userRole === "super_admin" || userRole === "admin") return true;
  const [assignment] = await db
    .select()
    .from(userPracticeAssignments)
    .where(and(eq(userPracticeAssignments.userId, userId), eq(userPracticeAssignments.practiceId, clinicId)))
    .limit(1);
  return !!assignment;
}

async function lookupPatientByPhone(phone: string) {
  const normalized = e164(phone);
  if (!normalized) return null;
  // Strip leading +1 for flexible matching
  const bare = normalized.replace(/^\+1/, "");
  const [patient] = await db
    .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName, practiceId: patients.practiceId, phone: patients.phone, assignedCareManagerId: patients.assignedCareManagerId })
    .from(patients)
    .where(sql`REPLACE(REPLACE(REPLACE(REPLACE(${patients.phone}, '-', ''), '(', ''), ')', ''), ' ', '') LIKE ${'%' + bare}`)
    .limit(1);
  return patient || null;
}

// ── Route Registration ────────────────────────────────────────────────────
export function registerVoiceRoutes(app: Express) {
  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/token — Generate Twilio Access Token for browser SDK
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/token", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      if (!isTwilioConfigured()) {
        return res.status(503).json({ success: false, message: "Voice calling is not configured" });
      }

      const user = req.adminUser!;
      const identity = `user_${user.id}`;

      const AccessToken = twilio.jwt.AccessToken;
      const VoiceGrant = AccessToken.VoiceGrant;

      const token = new AccessToken(
        process.env.TWILIO_ACCOUNT_SID!,
        process.env.TWILIO_API_KEY_SID_DEV!,
        process.env.TWILIO_API_KEY_SECRET_DEV!,
        { identity, ttl: 3600 }
      );

      const voiceGrant = new VoiceGrant({
        outgoingApplicationSid: process.env.TWILIO_TWIML_APP_SID_DEV!,
        incomingAllow: true,
      });

      token.addGrant(voiceGrant);

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.VOICE_TOKEN_ISSUED,
        resourceType: "voice_token",
        details: { identity },
      }));

      res.json({ success: true, token: token.toJwt(), identity });
    } catch (error: any) {
      console.error("[Voice] Token generation failed:", error.message);
      res.status(500).json({ success: false, message: "Failed to generate voice token" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/call — Initiate outbound call
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/call", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const { patientId, toNumber, clinicId } = req.body;
      const user = req.adminUser!;

      if (!toNumber || !clinicId) {
        return res.status(400).json({ success: false, message: "toNumber and clinicId are required" });
      }

      const normalizedTo = e164(toNumber);
      if (!normalizedTo) {
        return res.status(400).json({ success: false, message: "Invalid phone number format. Use E.164 (e.g. +16015551234)" });
      }

      // Verify user is authorized for this clinic
      const authorized = await isUserAuthorizedForClinic(user.id, user.role, clinicId);
      if (!authorized) {
        return res.status(403).json({ success: false, message: "You are not authorized to make calls for this clinic" });
      }

      // Get the clinic's Twilio phone number
      const phoneConfig = await getClinicPhoneForOutbound(clinicId);
      if (!phoneConfig) {
        return res.status(404).json({ success: false, message: "No phone number configured for this clinic" });
      }

      // Pre-create a call log entry — Twilio CallSid will be filled in by the webhook
      // once device.connect() is called client-side. We do NOT use client.calls.create()
      // here to avoid double-calling the patient (REST API + Device SDK simultaneously).
      const [callLog] = await db.insert(voiceCallLogs).values({
        patientId: patientId || null,
        clinicId,
        callerUserId: user.id,
        fromNumber: phoneConfig.twilioPhoneNumber,
        toNumber: normalizedTo,
        direction: "outbound",
        status: "initiated",
        startedAt: new Date(),
      }).returning();

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.VOICE_CALL_INITIATED,
        resourceType: "voice_call",
        resourceId: String(callLog.id),
        details: { clinicId, direction: "outbound" },
        phiAccessed: true,
      }));

      res.json({
        success: true,
        callLogId: callLog.id,
        fromNumber: phoneConfig.twilioPhoneNumber,
        cnamDisplayName: phoneConfig.cnamDisplayName,
      });
    } catch (error: any) {
      console.error("[Voice] Call initiation failed:", error.message);
      res.status(500).json({ success: false, message: "Failed to initiate call" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/webhook — TwiML instructions for Device SDK outbound calls
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/webhook", validateTwilioSignature, async (req: Request, res: Response) => {
    const VoiceResponse = twilio.twiml.VoiceResponse;
    const twiml = new VoiceResponse();

    // Custom params from device.connect() arrive in req.body.
    // req.body.To from Twilio is the TwiML App SID — actual number is in PhoneTo.
    const toNumber = req.body.PhoneTo || req.body.To;
    const clinicId = req.body.ClinicId ? parseInt(req.body.ClinicId, 10) : null;
    const callLogId = req.body.CallLogId ? parseInt(req.body.CallLogId, 10) : null;
    const callSid = req.body.CallSid;

    // Link the Twilio CallSid to our pre-created call log entry
    if (callLogId && callSid) {
      try {
        await db.update(voiceCallLogs)
          .set({ twilioCallSid: callSid, status: "ringing", updatedAt: new Date() })
          .where(eq(voiceCallLogs.id, callLogId));
      } catch (e) {
        console.error("[Voice] Failed to update call log in webhook:", e);
      }
    }

    // Look up the outbound caller ID
    let callerId = req.body.From as string;
    const callerIdSource = { original: callerId, resolved: "", reason: "" };
    try {
      const phoneConfig = await getClinicPhoneForOutbound(clinicId || -1);
      if (phoneConfig?.twilioPhoneNumber) {
        callerId = phoneConfig.twilioPhoneNumber;
        callerIdSource.resolved = callerId;
        callerIdSource.reason = `clinicPhoneConfig id=${phoneConfig.id}`;
      } else {
        callerIdSource.reason = "no phone config found — using From identity (may fail)";
      }
    } catch (e: any) {
      callerIdSource.reason = `lookup error: ${e.message}`;
    }

    console.log(`[Voice] Webhook callerId: original="${callerIdSource.original}" → resolved="${callerId}" (${callerIdSource.reason}) | to="${toNumber}" | clinicId=${clinicId}`);

    // Only dial actual phone numbers (not TwiML App SIDs starting with AP)
    const isPhoneNumber = toNumber && !String(toNumber).startsWith("AP");
    if (isPhoneNumber) {
      const baseUrl = `${req.protocol}://${req.headers.host}`;
      const dial = twiml.dial({
        callerId,
        timeout: 30,
        record: "record-from-answer",
        recordingChannels: "dual",
        recordingStatusCallback: `${baseUrl}/api/voice/recording-complete`,
        recordingStatusCallbackMethod: "POST",
        statusCallback: `${baseUrl}/api/voice/status`,
        statusCallbackEvent: ["ringing", "answered", "completed"],
      } as any);
      dial.number(toNumber);
    } else {
      twiml.say("Sorry, we could not connect your call. Please try again.");
    }

    res.type("text/xml");
    res.send(twiml.toString());
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/status — Call status callback from Twilio
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/status", validateTwilioSignature, async (req: Request, res: Response) => {
    try {
      // Twilio Dial statusCallback sends:
      //   CallSid = the DIAL LEG (outbound to patient) — not stored in our DB
      //   ParentCallSid = the PARENT CALL (browser SDK) — stored in our DB as twilioCallSid
      // TwiML App-level statusCallback sends CallSid = parent call SID (does match our DB)
      // So we must prefer ParentCallSid when present, fall back to CallSid.
      const { CallSid, ParentCallSid, CallStatus, CallDuration, DialCallDuration } = req.body;

      if (!CallSid) {
        return res.status(400).send("Missing CallSid");
      }

      const lookupSid = ParentCallSid || CallSid;

      console.log(`[Voice] Status callback: CallSid=${CallSid} ParentCallSid=${ParentCallSid || "(none)"} Status=${CallStatus} Duration=${CallDuration || DialCallDuration || 0}s`);

      // Map Twilio status to our schema
      const statusMap: Record<string, string> = {
        queued: "initiated",
        initiated: "initiated",
        ringing: "ringing",
        "in-progress": "in_progress",
        completed: "completed",
        busy: "busy",
        "no-answer": "no_answer",
        failed: "failed",
        canceled: "canceled",
      };

      const mappedStatus = statusMap[CallStatus] || CallStatus;
      // Dial statusCallback uses DialCallDuration; TwiML App callback uses CallDuration
      const rawDuration = CallDuration || DialCallDuration;
      const durationSecs = rawDuration ? parseInt(rawDuration, 10) : null;

      const updates: any = {
        status: mappedStatus,
        updatedAt: new Date(),
      };

      if (durationSecs) updates.durationSeconds = durationSecs;

      if (["completed", "busy", "no_answer", "failed", "canceled"].includes(mappedStatus)) {
        updates.endedAt = new Date();
      }

      const result = await db.update(voiceCallLogs)
        .set(updates)
        .where(eq(voiceCallLogs.twilioCallSid, lookupSid))
        .returning({ id: voiceCallLogs.id });

      if (result.length === 0) {
        console.warn(`[Voice] Status callback: no call log found for SID ${lookupSid} (CallSid=${CallSid})`);
      } else {
        console.log(`[Voice] Status callback: updated call log #${result[0].id} → ${mappedStatus}`);
      }

      // Auto-create a call session record when a patient call completes with duration
      if (mappedStatus === "completed" && durationSecs && durationSecs > 0) {
        try {
          const [callLog] = await db.select().from(voiceCallLogs)
            .where(eq(voiceCallLogs.twilioCallSid, lookupSid)).limit(1);

          if (callLog?.patientId && callLog.callerUserId) {
            const [pat] = await db.select({
              firstName: patients.firstName,
              lastName: patients.lastName,
              practiceId: patients.practiceId,
            }).from(patients).where(eq(patients.id, callLog.patientId)).limit(1);

            const callStartedAt = callLog.startedAt || new Date(Date.now() - durationSecs * 1000);
            const callEndedAt = new Date();

            const callSession = await storage.createCallSession({
              clinicianId: callLog.callerUserId,
              practiceId: pat?.practiceId ?? callLog.clinicId,
              patientId: callLog.patientId,
              patientReference: pat ? `${pat.firstName} ${pat.lastName}` : null,
              programType: callLog.program || "CCM",
              callStartedAt,
              callEndedAt,
              durationSeconds: durationSecs,
              billableMinutes: Math.ceil(durationSecs / 60),
              status: "recording",
            });

            // Store callSessionId on the voice call log for the recording callback to use
            await db.update(voiceCallLogs)
              .set({ callSessionId: callSession.id })
              .where(eq(voiceCallLogs.twilioCallSid, lookupSid));

            console.log(`[Voice] Created call session #${callSession.id} for patient ${callLog.patientId} (${durationSecs}s)`);
          }
        } catch (e: any) {
          console.error("[Voice] Failed to auto-create call session:", e.message);
        }
      }

      res.status(200).send("OK");
    } catch (error: any) {
      console.error("[Voice] Status callback error:", error.message);
      res.status(500).send("Error processing status");
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/recording-complete — Twilio recording ready callback
  // Downloads the recording and auto-transcribes via Deepgram
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/recording-complete", validateTwilioSignature, async (req: Request, res: Response) => {
    try {
      const { CallSid, RecordingUrl, RecordingSid, RecordingDuration } = req.body;

      console.log(`[Voice] Recording complete — CallSid:${CallSid} RecordingSid:${RecordingSid} duration:${RecordingDuration}s`);

      if (!CallSid || !RecordingUrl) {
        return res.status(400).send("Missing CallSid or RecordingUrl");
      }

      // Find the voice call log (and embedded callSessionId)
      const [callLog] = await db.select().from(voiceCallLogs)
        .where(eq(voiceCallLogs.twilioCallSid, CallSid)).limit(1);

      if (!callLog) {
        console.warn(`[Voice] Recording callback: no call log found for CallSid ${CallSid}`);
        return res.status(200).send("OK");
      }

      const callSessionId = callLog.callSessionId ?? null;

      if (!callSessionId) {
        console.warn(`[Voice] Recording callback: no call session linked for CallSid ${CallSid}`);
        return res.status(200).send("OK");
      }

      // Store the recording URL on the call session
      await storage.updateCallSession(callSessionId, {
        billingIndicators: RecordingUrl,
      });

      // Auto-transcribe if Deepgram is configured
      if (!isTranscriptionConfigured()) {
        console.log(`[Voice] Transcription not configured — skipping auto-transcribe for session #${callSessionId}`);
        return res.status(200).send("OK");
      }

      try {
        // Fetch the audio from Twilio (MP3 format)
        const audioUrl = `${RecordingUrl}.mp3`;
        const client = getTwilioClient();
        const accountSid = process.env.TWILIO_ACCOUNT_SID!;
        const authToken = process.env.TWILIO_AUTH_TOKEN!;

        const audioRes = await fetch(audioUrl, {
          headers: {
            Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          },
        });

        if (!audioRes.ok) {
          throw new Error(`Failed to download recording: ${audioRes.status}`);
        }

        const arrayBuffer = await audioRes.arrayBuffer();
        const audioBuffer = Buffer.from(arrayBuffer);

        console.log(`[Voice] Downloaded recording ${RecordingSid} (${audioBuffer.length} bytes) — transcribing...`);

        const result = await transcribeAudio(audioBuffer, "audio/mpeg");

        await storage.createTranscript({
          callSessionId,
          content: result.content,
          segments: JSON.stringify(result.segments),
          provider: result.provider,
          languageCode: result.languageCode,
          confidenceScore: String(result.confidenceScore),
        });

        await storage.updateCallSession(callSessionId, { status: "generating" });

        console.log(`[Voice] Auto-transcription complete for session #${callSessionId} via ${result.provider}`);
      } catch (e: any) {
        console.error("[Voice] Auto-transcription failed:", e.message);
        await storage.updateCallSession(callSessionId, { status: "completed" });
      }

      res.status(200).send("OK");
    } catch (error: any) {
      console.error("[Voice] Recording callback error:", error.message);
      res.status(500).send("Error processing recording");
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/call/:callSid/end — End an active call
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/call/:callSid/end", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const { callSid } = req.params;
      const user = req.adminUser!;

      const client = getTwilioClient();
      await client.calls(callSid).update({ status: "completed" });

      await db.update(voiceCallLogs)
        .set({ status: "completed", endedAt: new Date(), updatedAt: new Date() })
        .where(eq(voiceCallLogs.twilioCallSid, callSid));

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.VOICE_CALL_ENDED,
        resourceType: "voice_call",
        resourceId: callSid,
        details: { action: "end_call", userId: user.id },
      }));

      res.json({ success: true });
    } catch (error: any) {
      console.error("[Voice] End call failed:", error.message);
      res.status(500).json({ success: false, message: "Failed to end call" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/inbound — Twilio webhook for inbound patient callbacks
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/inbound", validateTwilioSignature, async (req: Request, res: Response) => {
    try {
      const VoiceResponse = twilio.twiml.VoiceResponse;
      const twiml = new VoiceResponse();

      const callerNumber = req.body.From;
      const calledNumber = req.body.To;

      // Look up which clinic owns this number
      const [phoneConfig] = await db
        .select()
        .from(clinicPhoneConfig)
        .where(eq(clinicPhoneConfig.twilioPhoneNumber, calledNumber))
        .limit(1);

      if (!phoneConfig) {
        twiml.say("We're sorry, this number is not currently in service. Please contact your clinic directly.");
        twiml.hangup();
        res.type("text/xml");
        return res.send(twiml.toString());
      }

      // Try to identify the caller
      const patient = await lookupPatientByPhone(callerNumber);

      // Create inbound call log
      const [callLog] = await db.insert(voiceCallLogs).values({
        patientId: patient?.id || null,
        clinicId: phoneConfig.clinicId,
        fromNumber: callerNumber,
        toNumber: calledNumber,
        direction: "inbound",
        callType: "patient_callback",
        status: "ringing",
        startedAt: new Date(),
      }).returning();

      const clinicName = phoneConfig.cnamDisplayName || "our care management team";
      const routing = phoneConfig.inboundRouting;

      if (routing === "voicemail") {
        // Go straight to voicemail
        if (phoneConfig.voicemailGreetingUrl) {
          twiml.play(phoneConfig.voicemailGreetingUrl);
        } else {
          twiml.say(`Thank you for calling ${clinicName}'s care management team. Please leave a message after the tone and we will return your call.`);
        }
        twiml.record({
          maxLength: 120,
          action: `/api/voice/voicemail-complete?callLogId=${callLog.id}`,
          transcribe: false,
        });
      } else if (routing === "ivr") {
        // IVR greeting then ring
        twiml.say(`Thank you for calling ${clinicName}'s care management team. Please hold while we connect you.`);
        const dial = twiml.dial({ timeout: 30 });
        if (patient?.assignedCareManagerId) {
          dial.client(`user_${patient.assignedCareManagerId}`);
        } else if (phoneConfig.inboundRingGroup && Array.isArray(phoneConfig.inboundRingGroup)) {
          for (const userId of phoneConfig.inboundRingGroup) {
            dial.client(`user_${userId}`);
          }
        }
        // Fallback to voicemail after timeout
        if (phoneConfig.voicemailGreetingUrl) {
          twiml.play(phoneConfig.voicemailGreetingUrl);
        } else {
          twiml.say("No one is available to take your call. Please leave a message after the tone.");
        }
        twiml.record({ maxLength: 120, transcribe: false });
      } else if (routing === "ring_group" && phoneConfig.inboundRingGroup && Array.isArray(phoneConfig.inboundRingGroup)) {
        // Ring all users in group simultaneously
        twiml.say(`Please hold while we connect you to ${clinicName}'s care management team.`);
        const dial = twiml.dial({ timeout: 30 });
        for (const userId of phoneConfig.inboundRingGroup) {
          dial.client(`user_${userId}`);
        }
        // Fallback voicemail
        if (phoneConfig.voicemailGreetingUrl) {
          twiml.play(phoneConfig.voicemailGreetingUrl);
        } else {
          twiml.say("No one is available. Please leave a message after the tone.");
        }
        twiml.record({ maxLength: 120, transcribe: false });
      } else {
        // Default: ring_assigned_user
        if (patient?.assignedCareManagerId) {
          twiml.say(`Please hold while we connect you to ${clinicName}'s care management team.`);
          const dial = twiml.dial({ timeout: 30 });
          dial.client(`user_${patient.assignedCareManagerId}`);
          // Fallback voicemail
          if (phoneConfig.voicemailGreetingUrl) {
            twiml.play(phoneConfig.voicemailGreetingUrl);
          } else {
            twiml.say("Your care manager is not available. Please leave a message after the tone.");
          }
          twiml.record({ maxLength: 120, transcribe: false });
        } else if (phoneConfig.inboundRingGroup && Array.isArray(phoneConfig.inboundRingGroup)) {
          // No assigned user — fall back to ring group
          twiml.say(`Please hold while we connect you to ${clinicName}'s care management team.`);
          const dial = twiml.dial({ timeout: 30 });
          for (const userId of phoneConfig.inboundRingGroup) {
            dial.client(`user_${userId}`);
          }
          twiml.say("No one is available. Please leave a message after the tone.");
          twiml.record({ maxLength: 120, transcribe: false });
        } else {
          // No one to ring — voicemail
          if (phoneConfig.voicemailGreetingUrl) {
            twiml.play(phoneConfig.voicemailGreetingUrl);
          } else {
            twiml.say(`Thank you for calling ${clinicName}'s care management team. No one is available right now. Please leave a message after the tone.`);
          }
          twiml.record({ maxLength: 120, transcribe: false });
        }
      }

      res.type("text/xml");
      res.send(twiml.toString());
    } catch (error: any) {
      console.error("[Voice] Inbound call error:", error.message);
      const VoiceResponse = twilio.twiml.VoiceResponse;
      const twiml = new VoiceResponse();
      twiml.say("We're experiencing technical difficulties. Please try again later.");
      twiml.hangup();
      res.type("text/xml");
      res.send(twiml.toString());
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/voicemail-complete — Twilio callback after voicemail
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/voicemail-complete", validateTwilioSignature, async (req: Request, res: Response) => {
    try {
      const { RecordingUrl, RecordingSid, CallSid } = req.body;
      const callLogId = req.query.callLogId ? parseInt(req.query.callLogId as string, 10) : null;

      if (callLogId) {
        await db.update(voiceCallLogs)
          .set({
            status: "voicemail",
            outcome: "left_voicemail",
            notes: `Voicemail recording: ${RecordingUrl}`,
            endedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(voiceCallLogs.id, callLogId));
      }

      const VoiceResponse = twilio.twiml.VoiceResponse;
      const twiml = new VoiceResponse();
      twiml.say("Thank you. Your message has been recorded. Goodbye.");
      twiml.hangup();
      res.type("text/xml");
      res.send(twiml.toString());
    } catch (error: any) {
      console.error("[Voice] Voicemail complete error:", error.message);
      res.status(200).send("<Response><Hangup/></Response>");
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/call-log/:id — Update call log (post-call logging)
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/call-log/:id", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const callLogId = parseInt(req.params.id, 10);
      const user = req.adminUser!;
      const { callType, purpose, program, outcome, notes, durationSeconds, createTimeLog: shouldCreateTimeLog } = req.body;

      const [existing] = await db.select().from(voiceCallLogs).where(eq(voiceCallLogs.id, callLogId)).limit(1);
      if (!existing) {
        return res.status(404).json({ success: false, message: "Call log not found" });
      }

      // Verify user can update this call log (must be the caller or authorized for clinic)
      const authorized = existing.callerUserId === user.id ||
        await isUserAuthorizedForClinic(user.id, user.role, existing.clinicId);
      if (!authorized) {
        return res.status(403).json({ success: false, message: "Not authorized to update this call log" });
      }

      const finalDuration = durationSeconds || existing.durationSeconds;

      await db.update(voiceCallLogs)
        .set({
          callType: callType || existing.callType,
          purpose: purpose || existing.purpose,
          program: program || existing.program,
          outcome: outcome || existing.outcome,
          notes: notes || existing.notes,
          callerUserId: existing.callerUserId || user.id,
          durationSeconds: finalDuration || existing.durationSeconds,
          updatedAt: new Date(),
        })
        .where(eq(voiceCallLogs.id, callLogId));

      const programType = program || existing.program || "CCM";

      // Create a time log entry if requested and patient is linked
      let timeLogId: number | null = null;
      if (shouldCreateTimeLog && existing.patientId && finalDuration && finalDuration > 0) {
        const today = new Date().toISOString().split("T")[0];
        const activityDescription = [
          purpose ? purpose.replace(/_/g, " ") : "phone call",
          outcome ? `(${outcome.replace(/_/g, " ")})` : "",
          notes ? `— ${notes}` : "",
        ].filter(Boolean).join(" ");

        const [tl] = await db.insert(timeLogs).values({
          patientId: existing.patientId,
          userId: existing.callerUserId || user.id,
          programType,
          durationSeconds: finalDuration,
          activityType: "phone_call",
          description: activityDescription || "Phone call",
          logDate: today,
        }).returning();
        timeLogId = tl.id;
      }

      // Create a call session record if not already auto-created by the status callback
      let callSessionId: number | null = existing.callSessionId ?? null;
      if (!callSessionId && existing.patientId && finalDuration && finalDuration > 0) {
        try {
          const [pat] = await db.select({
            firstName: patients.firstName,
            lastName: patients.lastName,
            practiceId: patients.practiceId,
          }).from(patients).where(eq(patients.id, existing.patientId)).limit(1);

          const patientReference = pat ? `${pat.firstName} ${pat.lastName}` : null;
          const callStartedAt = existing.startedAt || new Date(Date.now() - (finalDuration * 1000));
          const callEndedAt = existing.endedAt || new Date();

          const [cs] = await db.insert(callSessions).values({
            clinicianId: existing.callerUserId || user.id,
            practiceId: pat?.practiceId || existing.clinicId,
            patientId: existing.patientId,
            patientReference,
            programType,
            callStartedAt,
            callEndedAt,
            durationSeconds: finalDuration,
            billableMinutes: Math.ceil(finalDuration / 60),
            status: "completed",
          }).returning();
          callSessionId = cs.id;
        } catch (e) {
          console.error("[Voice] Failed to create call session record:", e);
        }
      } else if (callSessionId) {
        // Session already exists from status callback — update status to completed
        try {
          await storage.updateCallSession(callSessionId, { status: "completed" });
        } catch (e) {}
      }

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.VOICE_CALL_LOGGED,
        resourceType: "voice_call_log",
        resourceId: String(callLogId),
        details: { outcome, callType, purpose, timeLogId, callSessionId },
        phiAccessed: true,
      }));

      res.json({ success: true, timeLogId, callSessionId });
    } catch (error: any) {
      console.error("[Voice] Call log update error:", error.message);
      res.status(500).json({ success: false, message: "Failed to update call log" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/call-log/:id/link-patient — Link inbound call to patient
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/call-log/:id/link-patient", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const callLogId = parseInt(req.params.id, 10);
      const { patientId } = req.body;

      if (!patientId) {
        return res.status(400).json({ success: false, message: "patientId is required" });
      }

      await db.update(voiceCallLogs)
        .set({ patientId, updatedAt: new Date() })
        .where(eq(voiceCallLogs.id, callLogId));

      res.json({ success: true });
    } catch (error: any) {
      console.error("[Voice] Patient link error:", error.message);
      res.status(500).json({ success: false, message: "Failed to link patient" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // GET /api/voice/call-logs — List call logs for a clinic
  // ────────────────────────────────────────────────────────────────────────
  app.get("/api/voice/call-logs", adminAuth, requirePermission(Permission.VIEW_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const clinicId = req.query.clinicId ? parseInt(req.query.clinicId as string, 10) : null;
      const limit = Math.min(parseInt(req.query.limit as string, 10) || 50, 200);
      const offset = parseInt(req.query.offset as string, 10) || 0;

      let logs;
      if (clinicId) {
        logs = await db.select().from(voiceCallLogs)
          .where(eq(voiceCallLogs.clinicId, clinicId))
          .orderBy(sql`${voiceCallLogs.createdAt} DESC`)
          .limit(limit)
          .offset(offset);
      } else {
        logs = await db.select().from(voiceCallLogs)
          .orderBy(sql`${voiceCallLogs.createdAt} DESC`)
          .limit(limit)
          .offset(offset);
      }
      res.json({ success: true, callLogs: logs, count: logs.length });
    } catch (error: any) {
      console.error("[Voice] Call logs fetch error:", error.message);
      res.status(500).json({ success: false, message: "Failed to fetch call logs" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/sync-twilio-recordings — Pull recordings from Twilio,
  // create call sessions, and auto-transcribe via Deepgram
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/sync-twilio-recordings", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req: Request, res: Response) => {
    try {
      const summary = await syncTwilioRecordings();

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.PHI_READ,
        resourceType: "twilio_recordings_sync",
        resourceId: "batch",
        outcome: "success",
        phiAccessed: true,
        details: summary,
      }));

      res.json({ success: true, summary, results: summary.details });
    } catch (error: any) {
      console.error("[Voice] Sync Twilio recordings error:", error.message);
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // GET /api/voice/recording/:sessionId/audio — Stream Twilio recording audio
  // Proxies the MP3 from Twilio so the browser never needs Twilio credentials.
  // ────────────────────────────────────────────────────────────────────────
  app.get("/api/voice/recording/:sessionId/audio", adminAuth, async (req: Request, res: Response) => {
    try {
      const sessionId = parseInt(req.params.sessionId, 10);
      if (isNaN(sessionId)) return res.status(400).json({ message: "Invalid session ID" });

      const [session] = await db.select({
        id: callSessions.id,
        twilioRecordingSid: callSessions.twilioRecordingSid,
      }).from(callSessions).where(eq(callSessions.id, sessionId)).limit(1);

      if (!session) return res.status(404).json({ message: "Session not found" });
      if (!session.twilioRecordingSid) return res.status(404).json({ message: "No recording for this session" });

      // Fetch recording metadata from Twilio to check for encryption
      const client = getTwilioClient();
      let encryptionDetails: any = null;
      try {
        const recResource = await client.recordings(session.twilioRecordingSid).fetch();
        encryptionDetails = (recResource as any).encryptionDetails ?? null;
      } catch (_) {
        // If metadata fetch fails, proceed without decryption (unencrypted recording)
      }

      // Download + decrypt if encrypted
      const audioBuffer = await downloadTwilioRecording(session.twilioRecordingSid, encryptionDetails);

      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Content-Disposition", `inline; filename="call-${sessionId}.mp3"`);
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.setHeader("Content-Length", String(audioBuffer.length));
      res.send(audioBuffer);

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.PHI_READ,
        resourceType: "call_recording_audio",
        resourceId: String(sessionId),
        outcome: "success",
        phiAccessed: true,
      }));
    } catch (error: any) {
      console.error("[Voice] Recording stream error:", error.message);
      if (!res.headersSent) {
        res.status(500).json({ message: "Failed to stream recording" });
      }
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/recording/:sessionId/retranscribe
  // Delete the existing transcript and re-run with nova-2-phonecall
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/recording/:sessionId/retranscribe", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req: Request, res: Response) => {
    try {
      const sessionId = parseInt(req.params.sessionId, 10);
      if (isNaN(sessionId)) return res.status(400).json({ message: "Invalid session ID" });

      const [session] = await db.select().from(callSessions).where(eq(callSessions.id, sessionId)).limit(1);
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (!session.twilioRecordingSid) return res.status(400).json({ message: "No Twilio recording attached to this session" });

      // Delete old transcript
      await db.delete(transcripts).where(eq(transcripts.callSessionId, sessionId));

      // Fetch metadata to check for encryption, then download + decrypt
      let encryptionDetails: any = null;
      try {
        const recResource = await getTwilioClient().recordings(session.twilioRecordingSid!).fetch();
        encryptionDetails = (recResource as any).encryptionDetails ?? null;
      } catch (_) {}

      const audioBuffer = await downloadTwilioRecording(session.twilioRecordingSid!, encryptionDetails);
      console.log(`[Voice] Re-transcribing session ${sessionId} (${audioBuffer.length} bytes) with nova-2-phonecall`);

      // Resolve real speaker names from the linked call log
      let callerName: string | undefined;
      let patientName: string | undefined;

      const [linkedLog] = await db.select({ callerUserId: voiceCallLogs.callerUserId, patientId: voiceCallLogs.patientId })
        .from(voiceCallLogs).where(eq(voiceCallLogs.callSessionId, sessionId)).limit(1);

      if (linkedLog?.callerUserId) {
        const [caller] = await db.select({ name: adminUsers.name })
          .from(adminUsers).where(eq(adminUsers.id, linkedLog.callerUserId)).limit(1);
        callerName = caller?.name ?? undefined;
      }

      const patId = linkedLog?.patientId ?? session.patientId;
      if (patId) {
        const [pat] = await db.select({ firstName: patients.firstName, lastName: patients.lastName })
          .from(patients).where(eq(patients.id, patId)).limit(1);
        patientName = pat ? `${pat.firstName} ${pat.lastName}` : undefined;
      }

      await storage.updateCallSession(sessionId, { status: "transcribing" });
      const result = await transcribePhoneAudio(audioBuffer, "audio/mpeg", {
        channel0: callerName,
        channel1: patientName,
      });

      await storage.createTranscript({
        callSessionId: sessionId,
        content: result.content,
        segments: JSON.stringify(result.segments),
        provider: result.provider,
        languageCode: result.languageCode,
        confidenceScore: String(result.confidenceScore),
      });

      await storage.updateCallSession(sessionId, { status: "generating" });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.PHI_READ,
        resourceType: "call_session_retranscribe",
        resourceId: String(sessionId),
        outcome: "success",
        phiAccessed: true,
        details: { provider: result.provider, confidence: result.confidenceScore },
      }));

      res.json({
        success: true,
        provider: result.provider,
        confidence: result.confidenceScore,
        transcriptPreview: result.content.substring(0, 120),
      });
    } catch (error: any) {
      console.error("[Voice] Re-transcribe error:", error.message);
      res.status(500).json({ message: error.message });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // GET /api/voice/clinic-phones — List phone configs for user's clinics
  // ────────────────────────────────────────────────────────────────────────
  app.get("/api/voice/clinic-phones", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const user = req.adminUser!;
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : null;
      let configs;

      if (user.role === "super_admin" || user.role === "admin") {
        if (practiceId) {
          configs = await db.select().from(clinicPhoneConfig).where(eq(clinicPhoneConfig.clinicId, practiceId));
        } else {
          configs = await db.select().from(clinicPhoneConfig);
        }
      } else {
        // Only fetch configs for user's assigned practices
        const assignments = await db.select().from(userPracticeAssignments)
          .where(eq(userPracticeAssignments.userId, user.id));
        const practiceIds = assignments.map(a => a.practiceId);

        if (practiceIds.length === 0) {
          return res.json({ success: true, clinicPhones: [] });
        }

        configs = await db.select().from(clinicPhoneConfig)
          .where(sql`${clinicPhoneConfig.clinicId} IN (${sql.join(practiceIds.map(id => sql`${id}`), sql`, `)})`);
      }

      res.json({ success: true, clinicPhones: configs });
    } catch (error: any) {
      console.error("[Voice] Clinic phones fetch error:", error.message);
      res.status(500).json({ success: false, message: "Failed to fetch clinic phone configurations" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/clinic-phones — Create/update clinic phone config (admin)
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/clinic-phones", adminAuth, requirePermission(Permission.MANAGE_CLINIC_PHONES), async (req: Request, res: Response) => {
    try {
      const { clinicId, twilioPhoneNumber, twilioPhoneSid, cnamDisplayName, phoneLabel, isDefaultOutbound, inboundRouting, inboundRingGroup, voicemailGreetingUrl } = req.body;

      if (!twilioPhoneNumber) {
        return res.status(400).json({ success: false, message: "twilioPhoneNumber is required" });
      }

      const normalized = e164(twilioPhoneNumber);
      if (!normalized) {
        return res.status(400).json({ success: false, message: "Invalid phone number format" });
      }

      const [config] = await db.insert(clinicPhoneConfig).values({
        clinicId,
        twilioPhoneNumber: normalized,
        twilioPhoneSid: twilioPhoneSid || null,
        cnamDisplayName: cnamDisplayName || null,
        phoneLabel: phoneLabel || "Main Outreach Line",
        isDefaultOutbound: isDefaultOutbound ?? true,
        inboundRouting: inboundRouting || "ring_assigned_user",
        inboundRingGroup: inboundRingGroup || null,
        voicemailGreetingUrl: voicemailGreetingUrl || null,
      }).returning();

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.VOICE_CLINIC_PHONE_CREATED,
        resourceType: "clinic_phone_config",
        resourceId: String(config.id),
        details: { clinicId, phoneNumber: normalized },
      }));

      res.json({ success: true, config });
    } catch (error: any) {
      console.error("[Voice] Clinic phone config create error:", error.message);
      res.status(500).json({ success: false, message: "Failed to create clinic phone configuration" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // PUT /api/voice/clinic-phones/:id — Update clinic phone config (admin)
  // ────────────────────────────────────────────────────────────────────────
  app.put("/api/voice/clinic-phones/:id", adminAuth, requirePermission(Permission.MANAGE_CLINIC_PHONES), async (req: Request, res: Response) => {
    try {
      const configId = parseInt(req.params.id, 10);
      const updates = req.body;

      if (updates.twilioPhoneNumber) {
        const normalized = e164(updates.twilioPhoneNumber);
        if (!normalized) {
          return res.status(400).json({ success: false, message: "Invalid phone number format" });
        }
        updates.twilioPhoneNumber = normalized;
      }

      updates.updatedAt = new Date();

      await db.update(clinicPhoneConfig)
        .set(updates)
        .where(eq(clinicPhoneConfig.id, configId));

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.VOICE_CLINIC_PHONE_UPDATED,
        resourceType: "clinic_phone_config",
        resourceId: String(configId),
      }));

      res.json({ success: true });
    } catch (error: any) {
      console.error("[Voice] Clinic phone config update error:", error.message);
      res.status(500).json({ success: false, message: "Failed to update clinic phone configuration" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // POST /api/voice/schedules — Create a call schedule
  // ────────────────────────────────────────────────────────────────────────
  app.post("/api/voice/schedules", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const { patientId, clinicId, scheduledDate, scheduledTime, attemptNumber, maxAttempts } = req.body;
      const user = req.adminUser!;

      if (!patientId || !clinicId || !scheduledDate) {
        return res.status(400).json({ success: false, message: "patientId, clinicId, and scheduledDate are required" });
      }

      const [schedule] = await db.insert(voiceCallSchedules).values({
        patientId,
        clinicId,
        assignedTo: user.id,
        scheduledDate,
        scheduledTime: scheduledTime || null,
        attemptNumber: attemptNumber || 1,
        maxAttempts: maxAttempts || 3,
        status: "scheduled",
      }).returning();

      res.json({ success: true, schedule });
    } catch (error: any) {
      console.error("[Voice] Schedule create error:", error.message);
      res.status(500).json({ success: false, message: "Failed to create call schedule" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // GET /api/voice/schedules — Get call schedules
  // ────────────────────────────────────────────────────────────────────────
  app.get("/api/voice/schedules", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const user = req.adminUser!;
      const clinicId = req.query.clinicId ? parseInt(req.query.clinicId as string, 10) : null;

      let schedules;
      if (clinicId) {
        schedules = await db.select().from(voiceCallSchedules)
          .where(and(eq(voiceCallSchedules.clinicId, clinicId), eq(voiceCallSchedules.status, "scheduled")))
          .orderBy(sql`${voiceCallSchedules.scheduledDate} ASC`);
      } else {
        schedules = await db.select().from(voiceCallSchedules)
          .where(and(eq(voiceCallSchedules.assignedTo, user.id), eq(voiceCallSchedules.status, "scheduled")))
          .orderBy(sql`${voiceCallSchedules.scheduledDate} ASC`);
      }

      res.json({ success: true, schedules });
    } catch (error: any) {
      console.error("[Voice] Schedules fetch error:", error.message);
      res.status(500).json({ success: false, message: "Failed to fetch schedules" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // PUT /api/voice/schedules/:id — Update a call schedule
  // ────────────────────────────────────────────────────────────────────────
  app.put("/api/voice/schedules/:id", adminAuth, requirePermission(Permission.MAKE_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const scheduleId = parseInt(req.params.id, 10);
      const updates = req.body;
      updates.updatedAt = new Date();

      await db.update(voiceCallSchedules)
        .set(updates)
        .where(eq(voiceCallSchedules.id, scheduleId));

      res.json({ success: true });
    } catch (error: any) {
      console.error("[Voice] Schedule update error:", error.message);
      res.status(500).json({ success: false, message: "Failed to update schedule" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // GET /api/voice/patient-lookup — Lookup patient by phone for inbound calls
  // ────────────────────────────────────────────────────────────────────────
  app.get("/api/voice/patient-lookup", adminAuth, requirePermission(Permission.VIEW_VOICE_CALLS), async (req: Request, res: Response) => {
    try {
      const phone = req.query.phone as string;
      if (!phone) {
        return res.status(400).json({ success: false, message: "phone query parameter is required" });
      }

      const patient = await lookupPatientByPhone(phone);
      if (patient) {
        res.json({ success: true, patient: { id: patient.id, firstName: patient.firstName, lastName: patient.lastName, practiceId: patient.practiceId } });
      } else {
        res.json({ success: true, patient: null });
      }
    } catch (error: any) {
      console.error("[Voice] Patient lookup error:", error.message);
      res.status(500).json({ success: false, message: "Failed to look up patient" });
    }
  });

  console.log("[Voice] Twilio voice routes registered" + (isTwilioConfigured() ? " (configured)" : " (not configured — set TWILIO_* env vars)"));
}
