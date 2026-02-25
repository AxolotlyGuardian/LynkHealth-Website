import type { Express, Request, Response, NextFunction } from "express";
import { storage } from "./storage";
import { db } from "./db";
import { patientPortalSessions, careTeamMessages } from "@shared/schema";
import { eq, and, gt } from "drizzle-orm";
import crypto from "crypto";
import { z } from "zod";

function generateToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

async function createPortalSession(patientId: number): Promise<string> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
  await db.insert(patientPortalSessions).values({ patientId, token, expiresAt });
  return token;
}

async function getPortalPatient(token: string): Promise<number | null> {
  const [session] = await db
    .select()
    .from(patientPortalSessions)
    .where(and(eq(patientPortalSessions.token, token), gt(patientPortalSessions.expiresAt, new Date())));
  return session?.patientId ?? null;
}

function portalAuth(req: any, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return res.status(401).json({ error: "Not authenticated" });
  const token = auth.slice(7);
  getPortalPatient(token).then(patientId => {
    if (!patientId) return res.status(401).json({ error: "Invalid or expired session" });
    req.portalPatientId = patientId;
    next();
  }).catch(() => res.status(500).json({ error: "Auth error" }));
}

export function registerPortalRoutes(app: Express) {

  app.post("/api/portal/auth/login", async (req, res) => {
    try {
      const { mrn, dateOfBirth } = z.object({ mrn: z.string(), dateOfBirth: z.string() }).parse(req.body);

      const result = await storage.listPatients(undefined, mrn, 1, 10);
      const patient = result.patients.find(p =>
        (p.mrn === mrn || p.mrn?.toLowerCase() === mrn.toLowerCase()) &&
        p.dateOfBirth === dateOfBirth
      );

      if (!patient) {
        return res.status(401).json({ error: "No matching patient record found. Please check your MRN and date of birth." });
      }

      const token = await createPortalSession(patient.id);
      res.json({
        token,
        patient: {
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          dateOfBirth: patient.dateOfBirth,
          mrn: patient.mrn,
        },
      });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: "MRN and date of birth are required" });
      console.error("Portal login error:", error);
      res.status(500).json({ error: "Login failed" });
    }
  });

  app.get("/api/portal/me", portalAuth, async (req: any, res) => {
    try {
      const patient = await storage.getPatient(req.portalPatientId);
      if (!patient) return res.status(404).json({ error: "Patient not found" });
      res.json({
        id: patient.id,
        firstName: patient.firstName,
        lastName: patient.lastName,
        dateOfBirth: patient.dateOfBirth,
        mrn: patient.mrn,
        status: patient.status,
        riskLevel: patient.riskLevel,
      });
    } catch (error) {
      res.status(500).json({ error: "Failed to load profile" });
    }
  });

  app.get("/api/portal/programs", portalAuth, async (req: any, res) => {
    try {
      const enrollments = await storage.getEnrollments(req.portalPatientId);
      const active = enrollments.filter((e: any) => e.status === "active" || e.status === "enrolled");
      res.json(active.map((e: any) => ({
        id: e.id,
        programType: e.programType,
        enrolledAt: e.enrolledAt,
        status: e.status,
      })));
    } catch (error) {
      res.status(500).json({ error: "Failed to load programs" });
    }
  });

  app.get("/api/portal/care-plans", portalAuth, async (req: any, res) => {
    try {
      const carePlans = await storage.getCarePlans(req.portalPatientId);
      const items = await Promise.all(
        carePlans.map(async (cp: any) => {
          const cpItems = await storage.getCarePlanItems(cp.id);
          return { ...cp, items: cpItems };
        })
      );
      res.json(items);
    } catch (error) {
      res.status(500).json({ error: "Failed to load care plans" });
    }
  });

  app.get("/api/portal/activity", portalAuth, async (req: any, res) => {
    try {
      const timeLogs = await storage.getTimeLogs(req.portalPatientId);
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const monthLogs = timeLogs.filter((t: any) => new Date(t.logDate || t.createdAt) >= startOfMonth);
      const totalMinutes = Math.floor(monthLogs.reduce((s: number, t: any) => s + (t.durationSeconds || 0), 0) / 60);
      const recentLogs = timeLogs.slice(0, 5).map((t: any) => ({
        date: t.logDate,
        minutes: Math.round((t.durationSeconds || 0) / 60),
        activityType: t.activityType,
        programType: t.programType,
        description: t.description,
      }));
      res.json({ totalMinutesThisMonth: totalMinutes, goalMinutes: 20, recentActivity: recentLogs });
    } catch (error) {
      res.status(500).json({ error: "Failed to load activity" });
    }
  });

  app.get("/api/portal/messages", portalAuth, async (req: any, res) => {
    try {
      const messages = await storage.getCareTeamMessages(req.portalPatientId);
      res.json(messages.filter((m: any) => m.messageType !== "alert").map((m: any) => ({
        id: m.id,
        authorName: m.authorName,
        message: m.message,
        messageType: m.messageType,
        isPinned: m.isPinned,
        createdAt: m.createdAt,
      })));
    } catch (error) {
      res.status(500).json({ error: "Failed to load messages" });
    }
  });

  app.post("/api/portal/messages", portalAuth, async (req: any, res) => {
    try {
      const { message } = z.object({ message: z.string().min(1).max(2000) }).parse(req.body);
      const patient = await storage.getPatient(req.portalPatientId);
      const authorName = patient ? `${patient.firstName} ${patient.lastName} (Patient)` : "Patient";
      const msg = await storage.createCareTeamMessage({
        patientId: req.portalPatientId,
        authorId: req.portalPatientId,
        authorName,
        message,
        messageType: "note",
        isPinned: false,
      });
      res.status(201).json(msg);
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: "Message is required" });
      res.status(500).json({ error: "Failed to send message" });
    }
  });

  app.post("/api/portal/auth/logout", portalAuth, async (req: any, res) => {
    try {
      const auth = req.headers.authorization as string;
      const token = auth.slice(7);
      await db.delete(patientPortalSessions).where(eq(patientPortalSessions.token, token));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Logout failed" });
    }
  });
}
