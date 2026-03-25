/**
 * Twilio Recording Sync
 *
 * Pulls completed recordings from Twilio, matches them to call logs,
 * creates call sessions automatically, and transcribes via Deepgram.
 *
 * Called by:
 *   - The scheduler every 5 minutes (automatic background pull)
 *   - The POST /api/voice/sync-twilio-recordings endpoint (manual trigger)
 */

import twilio from "twilio";
import { db } from "./db";
import { voiceCallLogs, patients, adminUsers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { storage } from "./storage";
import { transcribePhoneAudio, isTranscriptionConfigured } from "./transcription-service";
import { downloadTwilioRecording } from "./twilio-recording-crypto";

let _twilioClient: twilio.Twilio | null = null;

function getTwilioClient(): twilio.Twilio | null {
  if (_twilioClient) return _twilioClient;
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return null;
  _twilioClient = twilio(sid, token);
  return _twilioClient;
}

export interface SyncResult {
  total: number;
  sessionsCreated: number;
  transcribed: number;
  skipped: number;
  details: Array<{ recordingSid: string; sessionId?: number; status: string; reason?: string; error?: string }>;
}

export async function syncTwilioRecordings(): Promise<SyncResult> {
  const client = getTwilioClient();
  if (!client) {
    console.log("[TwilioSync] Twilio not configured — skipping sync");
    return { total: 0, sessionsCreated: 0, transcribed: 0, skipped: 0, details: [] };
  }

  // Fetch the 50 most recent recordings from Twilio
  const recordings = await client.recordings.list({ limit: 50 });
  const completed = recordings.filter(r => r.status === "completed");

  let sessionsCreated = 0, transcribed = 0, skipped = 0;
  const details: SyncResult["details"] = [];

  for (const rec of completed) {
    // ── 1. Match to a voice call log ──────────────────────────────────────
    let callLog: typeof voiceCallLogs.$inferSelect | null = null;

    const [direct] = await db.select().from(voiceCallLogs)
      .where(eq(voiceCallLogs.twilioCallSid, rec.callSid)).limit(1);

    if (direct) {
      callLog = direct;
    } else {
      // Recording's CallSid may be the dial-leg — look up parent
      try {
        const callResource = await client.calls(rec.callSid).fetch();
        if (callResource.parentCallSid) {
          const [byParent] = await db.select().from(voiceCallLogs)
            .where(eq(voiceCallLogs.twilioCallSid, callResource.parentCallSid)).limit(1);
          if (byParent) callLog = byParent;
        }
      } catch (_) {}
    }

    if (!callLog?.patientId || !callLog.callerUserId) {
      skipped++;
      details.push({ recordingSid: rec.sid, status: "skipped", reason: "no linked patient call log" });
      continue;
    }

    // ── 2. Ensure a call session exists ──────────────────────────────────
    let sessionId = callLog.callSessionId;

    if (!sessionId) {
      const [pat] = await db.select({
        firstName: patients.firstName,
        lastName: patients.lastName,
        practiceId: patients.practiceId,
      }).from(patients).where(eq(patients.id, callLog.patientId!)).limit(1);

      const durSecs = parseInt(String(rec.duration), 10) || 0;
      const callStartedAt = callLog.startedAt || new Date(rec.dateCreated);
      const callEndedAt = callLog.endedAt || new Date(callStartedAt.getTime() + durSecs * 1000);

      const session = await storage.createCallSession({
        clinicianId: callLog.callerUserId!,
        practiceId: pat?.practiceId ?? callLog.clinicId,
        patientId: callLog.patientId!,
        patientReference: pat ? `${pat.firstName} ${pat.lastName}` : null,
        programType: callLog.program || "CCM",
        callStartedAt,
        callEndedAt,
        durationSeconds: durSecs,
        billableMinutes: Math.ceil(durSecs / 60),
        status: "recording",
        twilioRecordingSid: rec.sid,
      });

      sessionId = session.id;
      sessionsCreated++;

      // Link the voice call log to the new session
      await db.update(voiceCallLogs)
        .set({ callSessionId: sessionId })
        .where(eq(voiceCallLogs.id, callLog.id));

      console.log(`[TwilioSync] Created call session ${sessionId} for recording ${rec.sid}`);
    }

    // Ensure existing sessions also have the recording SID stored
    if (callLog.callSessionId) {
      await storage.updateCallSession(sessionId, { twilioRecordingSid: rec.sid } as any);
    }

    // ── 3. Transcribe if not already done ────────────────────────────────
    const existingTranscript = await storage.getTranscriptByCallSession(sessionId);
    if (existingTranscript) {
      details.push({ recordingSid: rec.sid, sessionId, status: "already_transcribed" });
      continue;
    }

    if (!isTranscriptionConfigured()) {
      await storage.updateCallSession(sessionId, { status: "completed" });
      details.push({ recordingSid: rec.sid, sessionId, status: "session_created_no_transcription" });
      continue;
    }

    try {
      // Download + decrypt if the recording is encrypted with our RSA public key
      const encryptionDetails = (rec as any).encryptionDetails ?? null;
      const audioBuffer = await downloadTwilioRecording(rec.sid, encryptionDetails);
      console.log(`[TwilioSync] Transcribing ${rec.sid} (${audioBuffer.length} bytes) with nova-2-phonecall…`);

      // Resolve real names for speaker labels
      let callerName: string | undefined;
      let patientName: string | undefined;

      if (callLog.callerUserId) {
        const [caller] = await db.select({ name: adminUsers.name })
          .from(adminUsers).where(eq(adminUsers.id, callLog.callerUserId)).limit(1);
        callerName = caller?.name ?? undefined;
      }

      if (callLog.patientId) {
        const [pat2] = await db.select({ firstName: patients.firstName, lastName: patients.lastName })
          .from(patients).where(eq(patients.id, callLog.patientId)).limit(1);
        patientName = pat2 ? `${pat2.firstName} ${pat2.lastName}` : undefined;
      }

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
      transcribed++;

      console.log(`[TwilioSync] Transcribed ${rec.sid} via ${result.provider}`);
      details.push({ recordingSid: rec.sid, sessionId, status: "transcribed" });
    } catch (e: any) {
      console.error(`[TwilioSync] Failed to transcribe ${rec.sid}:`, e.message);
      await storage.updateCallSession(sessionId, { status: "completed" });
      details.push({ recordingSid: rec.sid, sessionId, status: "transcription_failed", error: e.message });
    }
  }

  return { total: completed.length, sessionsCreated, transcribed, skipped, details };
}
