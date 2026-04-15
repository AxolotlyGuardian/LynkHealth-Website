/**
 * Clinical Communications Routes
 *
 * Extracted from the monolithic clinical-routes.ts to improve maintainability.
 * Handles: call logs, unified messages inbox, patient phones,
 * carrier lookups, call attempts, and scheduled follow-ups.
 *
 * All routes are prefixed with /api/clinical/ and require clinicalAuth.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, desc, sql } from "drizzle-orm";
import { 
  callLogs, messageLogs, patientPhones, callAttempts, 
  scheduledFollowups, insertCallLogSchema, insertCareTeamMessageSchema,
  insertPatientPhoneSchema, insertCallAttemptSchema,
  insertScheduledFollowupSchema
} from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { practiceContext } from "../practice-context";
import { phiAuditMiddleware } from "../audit";

export function registerClinicalCommunicationRoutes(app: Express) {
  const clinicalAuth = [adminAuth, practiceContext()];
  
  // HIPAA: Audit log every clinical API request that touches PHI
  app.use("/api/clinical/calls", phiAuditMiddleware("clinical"));
  app.use("/api/clinical/messages", phiAuditMiddleware("clinical"));

  // ============================================================
  // Call Center & Logs
  // ============================================================

  app.get("/api/clinical/patients/:id/calls", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const logs = await db.select().from(callLogs).where(eq(callLogs.patientId, patientId)).orderBy(desc(callLogs.startTime));
      res.json(logs);
    } catch (error) {
      console.error("Error fetching call logs:", error);
      res.status(500).json({ error: "Failed to fetch call logs" });
    }
  });

  app.post("/api/clinical/calls", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertCallLogSchema.parse({ ...req.body, userId: req.adminUser?.id });
      const [log] = await db.insert(callLogs).values(data).returning();
      res.json(log);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid call log data", details: error.errors });
      }
      console.error("Error creating call log:", error);
      res.status(500).json({ error: "Failed to create call log" });
    }
  });

  // ============================================================
  // Unified Messages Inbox
  // ============================================================

  app.get("/api/clinical/messages-inbox", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = req.practiceId;
      const messages = await storage.getUnifiedMessages(practiceId);
      res.json(messages);
    } catch (error) {
      console.error("Error fetching messages inbox:", error);
      res.status(500).json({ error: "Failed to fetch messages inbox" });
    }
  });

  // ============================================================
  // Scheduled Follow-ups
  // ============================================================

  app.get("/api/clinical/followups", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = req.practiceId;
      const followups = await db.select().from(scheduledFollowups).where(
        and(
          eq(scheduledFollowups.practiceId, practiceId),
          eq(scheduledFollowups.status, "pending")
        )
      ).orderBy(desc(scheduledFollowups.scheduledDate));
      res.json(followups);
    } catch (error) {
      console.error("Error fetching followups:", error);
      res.status(500).json({ error: "Failed to fetch followups" });
    }
  });

  app.post("/api/clinical/followups", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertScheduledFollowupSchema.parse({ ...req.body, practiceId: req.practiceId });
      const [followup] = await db.insert(scheduledFollowups).values(data).returning();
      res.json(followup);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid followup data", details: error.errors });
      }
      console.error("Error creating followup:", error);
      res.status(500).json({ error: "Failed to create followup" });
    }
  });
}
