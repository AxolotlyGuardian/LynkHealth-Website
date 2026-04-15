/**
 * Admin Ambient AI Routes
 *
 * Extracted from the monolithic admin-routes.ts to improve maintainability.
 * Handles: call sessions, audio uploads, transcription, SOAP note generation,
 * and time tracking for ambient AI encounters.
 *
 * All routes are prefixed with /api/admin/ and require adminAuth.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, desc, sql } from "drizzle-orm";
import { transcripts, soapNotes, tcStaffTimeLogs } from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { requirePermission, Permission } from "../rbac";
import { secureUpload, validateFileContent, handleUploadError } from "../file-security";
import { transcribeAudio, transcribeManual, isTranscriptionConfigured } from "../transcription-service";
import { generateSoapNote, createBlankSoapNote, isSoapGenerationConfigured } from "../soap-generator";
import { generateEncounterSummary, isEncounterSummarizationConfigured } from "../encounter-summarizer";
import { writeAuditLog, auditFromRequest, AuditAction } from "../audit";

export function registerAdminAmbientRoutes(app: Express) {
  // ============================================================
  // Ambient AI -- Call Sessions & Transcription
  // ============================================================

  app.get("/api/admin/ambient/config", adminAuth, async (_req, res) => {
    res.json({
      transcription: isTranscriptionConfigured(),
      soapGeneration: isSoapGenerationConfigured(),
      summarization: isEncounterSummarizationConfigured(),
    });
  });

  app.get("/api/admin/ambient/calls", adminAuth, requirePermission(Permission.VIEW_CALLS), async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const calls = await storage.getCallSessions(practiceId);
      res.json(calls);
    } catch (error) {
      console.error("Error fetching call sessions:", error);
      res.status(500).json({ error: "Failed to fetch call sessions" });
    }
  });

  app.post("/api/admin/ambient/transcribe/:callId", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const callId = parseInt(req.params.callId);
      const call = await storage.getCallSession(callId);
      if (!call) return res.status(404).json({ error: "Call session not found" });

      const result = await transcribeAudio(callId);
      
      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.CALL_TRANSCRIBED,
        resourceType: "call_session",
        resourceId: String(callId),
        outcome: "success",
      }));

      res.json(result);
    } catch (error) {
      console.error("Error transcribing call:", error);
      res.status(500).json({ error: "Failed to transcribe call" });
    }
  });

  app.post("/api/admin/ambient/generate-soap/:callId", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const callId = parseInt(req.params.callId);
      const soapNote = await generateSoapNote(callId);
      
      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.SOAP_NOTE_GENERATED,
        resourceType: "soap_note",
        resourceId: String(soapNote.id),
        outcome: "success",
      }));

      res.json(soapNote);
    } catch (error) {
      console.error("Error generating SOAP note:", error);
      res.status(500).json({ error: "Failed to generate SOAP note" });
    }
  });

  // ============================================================
  // Ambient AI -- Time Tracking
  // ============================================================

  app.get("/api/admin/tc-time-logs", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const logs = await db.select().from(tcStaffTimeLogs).where(
        practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : undefined
      ).orderBy(desc(tcStaffTimeLogs.startTime));
      res.json(logs);
    } catch (error) {
      console.error("Error fetching time logs:", error);
      res.status(500).json({ error: "Failed to fetch time logs" });
    }
  });
}
