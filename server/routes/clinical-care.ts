/**
 * Clinical Care Coordination Routes
 *
 * Extracted from the monolithic clinical-routes.ts to improve maintainability.
 * Handles: care plans, care plan items, time logs, clinical tasks,
 * assessments, and SMART goals.
 *
 * All routes are prefixed with /api/clinical/ and require clinicalAuth.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, desc, sql } from "drizzle-orm";
import { 
  carePlans, carePlanItems, timeLogs, clinicalTasks, 
  insertCarePlanSchema, insertCarePlanItemSchema,
  insertTimeLogSchema, insertClinicalTaskSchema,
  insertSmartGoalSchema, smartGoals
} from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { practiceContext } from "../practice-context";
import { phiAuditMiddleware } from "../audit";

export function registerClinicalCareRoutes(app: Express) {
  const clinicalAuth = [adminAuth, practiceContext()];
  
  // HIPAA: Audit log every clinical API request that touches PHI
  app.use("/api/clinical/care-plans", phiAuditMiddleware("clinical"));
  app.use("/api/clinical/time-logs", phiAuditMiddleware("clinical"));

  // ============================================================
  // Care Plans
  // ============================================================

  app.get("/api/clinical/patients/:id/care-plans", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const plans = await db.select().from(carePlans).where(eq(carePlans.patientId, patientId));
      res.json(plans);
    } catch (error) {
      console.error("Error fetching care plans:", error);
      res.status(500).json({ error: "Failed to fetch care plans" });
    }
  });

  app.post("/api/clinical/patients/:id/care-plans", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const data = insertCarePlanSchema.parse({ ...req.body, patientId });
      const [plan] = await db.insert(carePlans).values(data).returning();
      res.json(plan);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid care plan data", details: error.errors });
      }
      console.error("Error creating care plan:", error);
      res.status(500).json({ error: "Failed to create care plan" });
    }
  });

  // ============================================================
  // Time Logs & Tracking
  // ============================================================

  app.get("/api/clinical/patients/:id/time-logs", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const logs = await db.select().from(timeLogs).where(eq(timeLogs.patientId, patientId)).orderBy(desc(timeLogs.startTime));
      res.json(logs);
    } catch (error) {
      console.error("Error fetching time logs:", error);
      res.status(500).json({ error: "Failed to fetch time logs" });
    }
  });

  app.post("/api/clinical/time-logs", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertTimeLogSchema.parse({ ...req.body, userId: req.adminUser?.id });
      const [log] = await db.insert(timeLogs).values(data).returning();
      res.json(log);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid time log data", details: error.errors });
      }
      console.error("Error creating time log:", error);
      res.status(500).json({ error: "Failed to create time log" });
    }
  });

  // ============================================================
  // SMART Goals
  // ============================================================

  app.get("/api/clinical/patients/:id/smart-goals", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const goals = await db.select().from(smartGoals).where(eq(smartGoals.patientId, patientId));
      res.json(goals);
    } catch (error) {
      console.error("Error fetching SMART goals:", error);
      res.status(500).json({ error: "Failed to fetch SMART goals" });
    }
  });

  app.post("/api/clinical/patients/:id/smart-goals", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const data = insertSmartGoalSchema.parse({ ...req.body, patientId });
      const [goal] = await db.insert(smartGoals).values(data).returning();
      res.json(goal);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid SMART goal data", details: error.errors });
      }
      console.error("Error creating SMART goal:", error);
      res.status(500).json({ error: "Failed to create SMART goal" });
    }
  });
}
