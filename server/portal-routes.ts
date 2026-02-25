import type { Express, Request, Response, NextFunction } from "express";
import { storage } from "./storage";
import { db } from "./db";
import { patientPortalSessions, careTeamMessages } from "@shared/schema";
import { eq, and, gt, lt } from "drizzle-orm";
import crypto from "crypto";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { phiAuditMiddleware, writeAuditLog, getClientIp, AuditAction } from "./audit";

function generateToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

const PORTAL_SESSION_MAX_LIFETIME = 60 * 60 * 1000; // 1 hour max
const PORTAL_INACTIVITY_TIMEOUT = 30 * 60 * 1000; // 30 min inactivity

async function createPortalSession(patientId: number, ipAddress: string): Promise<string> {
  const rawToken = generateToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + PORTAL_SESSION_MAX_LIFETIME);
  await db.insert(patientPortalSessions).values({
    patientId,
    token: tokenHash,
    expiresAt,
    ipAddress,
    lastActivityAt: new Date(),
  });
  return rawToken; // Return raw token to client; only hash is stored
}

async function getPortalPatient(rawToken: string, clientIp: string): Promise<number | null> {
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const [session] = await db
    .select()
    .from(patientPortalSessions)
    .where(and(
      eq(patientPortalSessions.token, tokenHash),
      gt(patientPortalSessions.expiresAt, now),
    ));

  if (!session) return null;

  // Check IP binding
  if (session.ipAddress && session.ipAddress !== clientIp) {
    return null;
  }

  // Check inactivity timeout
  const lastActivity = session.lastActivityAt ? new Date(session.lastActivityAt).getTime() : 0;
  if (now.getTime() - lastActivity > PORTAL_INACTIVITY_TIMEOUT) {
    // Session expired due to inactivity -- clean up
    await db.delete(patientPortalSessions).where(eq(patientPortalSessions.token, tokenHash));
    return null;
  }

  // Update last activity timestamp
  await db.update(patientPortalSessions)
    .set({ lastActivityAt: now })
    .where(eq(patientPortalSessions.token, tokenHash));

  return session.patientId ?? null;
}

function portalAuth(req: any, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return res.status(401).json({ error: "Not authenticated" });
  const rawToken = auth.slice(7);
  const clientIp = getClientIp(req);
  getPortalPatient(rawToken, clientIp).then(patientId => {
    if (!patientId) return res.status(401).json({ error: "Invalid or expired session" });
    req.portalPatientId = patientId;
    next();
  }).catch(() => res.status(500).json({ error: "Auth error" }));
}

// Rate limiter for portal login -- 5 attempts per 15 min per IP
const portalLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: "Too many login attempts. Please try again in 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});

export function registerPortalRoutes(app: Express) {

  // HIPAA: Audit log every portal API request that touches PHI
  app.use("/api/portal", phiAuditMiddleware("portal"));

  app.post("/api/portal/auth/login", portalLoginLimiter, async (req, res) => {
    try {
      const { mrn, dateOfBirth } = z.object({ mrn: z.string(), dateOfBirth: z.string() }).parse(req.body);

      const result = await storage.listPatients(undefined, mrn, 1, 10);
      const patient = result.patients.find(p =>
        (p.mrn === mrn || p.mrn?.toLowerCase() === mrn.toLowerCase()) &&
        p.dateOfBirth === dateOfBirth
      );

      if (!patient) {
        writeAuditLog({
          action: AuditAction.LOGIN_FAILURE,
          resourceType: "portal_auth",
          ipAddress: getClientIp(req),
          userAgent: (req.headers["user-agent"] || "").substring(0, 500),
          outcome: "failure",
          phiAccessed: false,
          details: { source: "portal", reason: "invalid_credentials" },
        });
        return res.status(401).json({ error: "No matching patient record found. Please check your MRN and date of birth." });
      }

      const clientIp = getClientIp(req);
      const token = await createPortalSession(patient.id, clientIp);

      writeAuditLog({
        userId: patient.id,
        userEmail: `patient:${patient.id}`,
        userRole: "patient",
        action: AuditAction.LOGIN_SUCCESS,
        resourceType: "portal_auth",
        ipAddress: clientIp,
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
        phiAccessed: true,
        details: { source: "portal" },
      });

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
      const rawToken = auth.slice(7);
      const tokenHash = hashToken(rawToken);
      await db.delete(patientPortalSessions).where(eq(patientPortalSessions.token, tokenHash));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Logout failed" });
    }
  });

  // Periodic cleanup of expired portal sessions (runs on module load)
  setInterval(async () => {
    try {
      await db.delete(patientPortalSessions).where(lt(patientPortalSessions.expiresAt, new Date()));
    } catch {}
  }, 15 * 60 * 1000); // Every 15 minutes
}
