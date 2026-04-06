import type { Express, Request, Response, NextFunction } from "express";
// @ts-ignore - No type definitions available
import rateLimit from "express-rate-limit";
import { encryptField } from "./encryption";
import { storage } from "./storage";
import { adminLoginSchema, changePasswordSchema, adminPasswordSchema, cptBillingCodes, staffRoleOverrides, tcStaffTimeLogs, programSnapshots, practices, patients, eraUploads, eraLineItems, adminUsers, transcripts, soapNotes, tcCareTeams, tcAppointments, tcClinicalImpressions, tcDocumentReferences, tcPatientFlags, tcRiskAssessments, tcClaims, tcCarePlanNotes, patientFlagDefinitions, patientFlagAssignments, FLAG_COLORS, rpmThresholdConfigs, rpmThresholdAlerts, patientVitals, patientImmunizations, patientLabResults, patientScreenings, patientCareTeamMembers, programEnrollments, teamContacts, clinicContacts, insertTeamContactSchema, insertClinicContactSchema, practiceLocations, insertPracticeLocationSchema } from "@shared/schema";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";
import { runFullSync, runHistoricalSync, runRevenueSync, runHistoricalRevenueSync, getSyncStatus, syncSinglePatient, runBulkPatientSync, getBulkSyncProgress, runResyncAffectedPatients, getResyncAffectedProgress } from "./thoroughcare-sync";
import { testConnection } from "./thoroughcare-client";
import { db } from "./db";
import { eq, and, desc, sql, or, inArray, isNotNull, sum, count } from "drizzle-orm";
import multer from "multer";
import { secureUpload, validateFileContent, handleUploadError } from "./file-security";
import { parse835, mapCptToProgram } from "./era-parser";
import { parsePdfEob, is835Content } from "./pdf-eob-parser";
import { parseEobWithOcr } from "./pdf-ocr-eob-parser";
import { writeAuditLog, auditFromRequest, getAuditLogs, AuditAction, getClientIp } from "./audit";
import { isMfaEnabled, createMfaChallenge } from "./mfa";
import { requirePermission, requireAnyPermission, Permission, hasPermission, getEffectivePermissions, clearPermissionCache, getRoleDefaultPermissions, getAllPermissions, getAssignablePermissions } from "./rbac";
import { sendEmail, buildPasswordResetEmail } from "./email";
import { getUserPracticeIds, setActivePractice, practiceContext, isUserAssignedToPractice } from "./practice-context";
import { userPracticeAssignments, userPermissions } from "@shared/schema";
import { transcribeAudio, transcribeManual, isTranscriptionConfigured } from "./transcription-service";
import { generateSoapNote, createBlankSoapNote, isSoapGenerationConfigured } from "./soap-generator";
import { generateEncounterSummary, isEncounterSummarizationConfigured } from "./encounter-summarizer";
import { ensureCompatibleFormat } from "./replit_integrations/audio/client";

/** Return a safe error message for client responses, logging the real error server-side. */
function safeErrorMessage(error: any, fallback: string): string {
  if (error) console.error(`[SafeError] ${fallback}:`, error.message || error);
  return fallback;
}

const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_SESSION_LIFETIME_MS = 4 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MINUTES = 30;
const PASSWORD_HISTORY_COUNT = 5;
const PASSWORD_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Please try again later." },
  validate: { xForwardedForHeader: false, ip: false },
});

declare global {
  namespace Express {
    interface Request {
      adminUser?: { id: number; email: string; name: string; role: string };
    }
  }
}

function setSessionCookie(res: Response, token: string) {
  res.cookie("admin_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: INACTIVITY_TIMEOUT_MS,
    path: "/",
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie("admin_session", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

export async function adminAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.admin_session || req.headers.authorization?.replace("Bearer ", "") || req.cookies?.admin_token;
  if (!token) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }
  const session = await storage.getAdminSession(token);
  if (!session) {
    clearSessionCookie(res);
    return res.status(401).json({ success: false, message: "Session expired" });
  }

  const now = new Date();

  if (now > new Date(session.expiresAt)) {
    await storage.deleteAdminSession(token);
    clearSessionCookie(res);
    return res.status(401).json({ success: false, message: "Session expired" });
  }

  if (session.lastActivity) {
    const inactiveSince = now.getTime() - new Date(session.lastActivity).getTime();
    if (inactiveSince > INACTIVITY_TIMEOUT_MS) {
      await storage.deleteAdminSession(token);
      await writeAuditLog({
        action: AuditAction.SESSION_TIMEOUT,
        userId: session.userId,
        resourceType: "session",
        ipAddress: getClientIp(req),
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
      });
      clearSessionCookie(res);
      return res.status(401).json({ success: false, message: "Session timed out due to inactivity" });
    }
  }

  if (session.ipAddress && session.ipAddress !== getClientIp(req)) {
    await storage.deleteAdminSession(token);
    await writeAuditLog({
      action: AuditAction.INVALID_SESSION,
      userId: session.userId,
      resourceType: "session",
      ipAddress: getClientIp(req),
      userAgent: (req.headers["user-agent"] || "").substring(0, 500),
      outcome: "failure",
      details: { reason: "ip_mismatch" },
    });
    clearSessionCookie(res);
    return res.status(401).json({ success: false, message: "Session invalid - IP address changed" });
  }

  const adminUser = await storage.getAdminUserById(session.userId);
  if (!adminUser) {
    return res.status(401).json({ success: false, message: "User not found" });
  }

  try {
    const { adminSessions: sessionsTable } = await import("@shared/schema");
    await db.update(sessionsTable)
      .set({ lastActivity: now })
      .where(eq(sessionsTable.token, token));
  } catch (e) {}

  setSessionCookie(res, token);

  (req as any).adminSession = session;
  req.adminUser = { id: adminUser.id, email: adminUser.email, name: adminUser.name, role: adminUser.role };
  next();
}

export function requireRole(...roles: string[]) {
  return (req: any, res: Response, next: NextFunction) => {
    const userRole = req.adminUser?.role;
    if (!userRole || !roles.includes(userRole)) {
      return res.status(403).json({ success: false, message: "Insufficient permissions" });
    }
    next();
  };
}


/**
 * Creates a full admin session and returns the token + user data.
 * Exported so that mfa.ts can call it after TOTP verification.
 */
export async function createFullSession(userId: number, ipAddress: string, req: any): Promise<{
  token: string;
  user: { id: number; email: string; name: string; role: string; assignedPracticeIds: number[]; permissions: string[] };
}> {
  const user = await storage.getAdminUserById(userId);
  if (!user) throw new Error("User not found");
  await storage.deleteUserSessions(userId);
  const token = crypto.randomBytes(48).toString("hex");
  const expiresAt = new Date(Date.now() + MAX_SESSION_LIFETIME_MS);
  await storage.createAdminSession(userId, token, expiresAt, ipAddress);
  await writeAuditLog({
    action: AuditAction.LOGIN_SUCCESS,
    userId,
    resourceType: "user",
    ipAddress,
    userAgent: req ? (req.headers?.["user-agent"] || "").substring(0, 500) : "",
    outcome: "success",
  });
  const practiceIds = await getUserPracticeIds(userId);
  const effectivePerms = await getEffectivePermissions(userId, user.role);
  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      assignedPracticeIds: practiceIds,
      permissions: Array.from(effectivePerms),
    },
  };
}

export async function registerAdminRoutes(app: Express) {
  app.post("/api/admin/login", loginRateLimit, async (req, res) => {
    try {
      const { email, password } = adminLoginSchema.parse(req.body);
      const ipAddress = getClientIp(req);

      const recentFailures = await storage.getRecentFailedAttempts(email, LOCKOUT_WINDOW_MINUTES);
      if (recentFailures >= MAX_FAILED_ATTEMPTS) {
        await writeAuditLog({
          action: AuditAction.LOGIN_LOCKED,
          resourceType: "user",
          details: { email },
          ipAddress,
          userAgent: (req.headers["user-agent"] || "").substring(0, 500),
          outcome: "failure",
        });
        return res.status(429).json({ success: false, message: "Account temporarily locked. Please try again later." });
      }

      const user = await storage.getAdminUserByEmail(email);
      if (!user) {
        await storage.recordLoginAttempt(email, ipAddress, false, "user_not_found");
        return res.status(401).json({ success: false, message: "Invalid email or password" });
      }

      if (user.status === "inactive") {
        return res.status(403).json({ success: false, message: "This account has been deactivated. Contact your administrator." });
      }

      if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
        return res.status(429).json({ success: false, message: "Account temporarily locked. Please try again later." });
      }

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        await storage.recordLoginAttempt(email, ipAddress, false, "invalid_password");
        await writeAuditLog({
          action: AuditAction.LOGIN_FAILURE,
          userId: user.id,
          resourceType: "user",
          details: { reason: "invalid_password" },
          ipAddress,
          userAgent: (req.headers["user-agent"] || "").substring(0, 500),
          outcome: "failure",
        });
        return res.status(401).json({ success: false, message: "Invalid email or password" });
      }

      await storage.recordLoginAttempt(email, ipAddress, true);

      const needsPasswordChange = user.mustChangePassword === 1 ||
        (user.lastPasswordChange && (Date.now() - new Date(user.lastPasswordChange).getTime() > PASSWORD_MAX_AGE_MS)) ||
        !user.lastPasswordChange;

      // V-01 MFA: If MFA is enabled for this user, issue a challenge instead of a full session
      const mfaActive = await isMfaEnabled(user.id);
      if (mfaActive) {
        const challengeToken = await createMfaChallenge(user.id, ipAddress);
        return res.json({
          success: true,
          mfaRequired: true,
          challengeToken,
          user: { id: user.id, email: user.email, name: user.name, role: user.role },
        });
      }

      await storage.deleteUserSessions(user.id);
      const token = crypto.randomBytes(48).toString("hex");
      const expiresAt = new Date(Date.now() + MAX_SESSION_LIFETIME_MS);
      await storage.createAdminSession(user.id, token, expiresAt, ipAddress);

      await writeAuditLog({
        action: AuditAction.LOGIN_SUCCESS,
        userId: user.id,
        resourceType: "user",
        ipAddress,
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
      });

      setSessionCookie(res, token);

      const practiceIds = await getUserPracticeIds(user.id);
      const effectivePerms = await getEffectivePermissions(user.id, user.role);

      res.json({
        success: true,
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          assignedPracticeIds: practiceIds,
          permissions: Array.from(effectivePerms),
        },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid login data" });
      }
      console.error("Admin login error:", error);
      res.status(500).json({ success: false, message: "Login failed" });
    }
  });

  app.post("/api/admin/logout", adminAuth, async (req, res) => {
    const token = req.cookies?.admin_session || req.headers.authorization?.replace("Bearer ", "");
    if (token) {
      await storage.deleteAdminSession(token);
    }
    await writeAuditLog({
      action: AuditAction.LOGOUT,
      userId: req.adminUser?.id,
      resourceType: "user",
      ipAddress: getClientIp(req),
      userAgent: (req.headers["user-agent"] || "").substring(0, 500),
      outcome: "success",
    });
    clearSessionCookie(res);
    res.json({ success: true });
  });

  app.get("/api/admin/me", adminAuth, async (req, res) => {
    try {
      const user = req.adminUser!;
      const practiceIds = await getUserPracticeIds(user.id);
      const effectivePerms = await getEffectivePermissions(user.id, user.role);
      const session = (req as any).adminSession;
      res.json({
        success: true,
        user: {
          ...user,
          assignedPracticeIds: practiceIds,
          permissions: Array.from(effectivePerms),
          activePracticeId: session?.activePracticeId || null,
        },
      });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to get user info" });
    }
  });

  app.post("/api/admin/switch-practice", adminAuth, async (req, res) => {
    try {
      const { practiceId } = z.object({ practiceId: z.number().nullable() }).parse(req.body);
      const user = req.adminUser!;
      const role = user.role;

      if (role === "practice_admin") {
        return res.status(403).json({ success: false, message: "Practice admins cannot switch practices" });
      }

      if (practiceId !== null) {
        if (role === "super_admin" || role === "admin") {
          // can access any practice
        } else {
          const assigned = await isUserAssignedToPractice(user.id, practiceId);
          if (!assigned) {
            return res.status(403).json({ success: false, message: "Not assigned to this practice" });
          }
        }
      }

      const token = req.cookies?.admin_session || req.headers.authorization?.replace("Bearer ", "");
      if (token) {
        await setActivePractice(token, practiceId);
      }

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.PHI_READ,
        resourceType: "practice_switch",
        resourceId: practiceId?.toString() || "all",
        outcome: "success",
        details: { switchedToPracticeId: practiceId },
      }));

      res.json({ success: true, activePracticeId: practiceId });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to switch practice" });
    }
  });

  app.get("/api/admin/users/:id/practice-assignments", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const userId = parseInt(req.params.id);
      const assignments = await db.select().from(userPracticeAssignments).where(eq(userPracticeAssignments.userId, userId));
      res.json({ success: true, assignments });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to get practice assignments" });
    }
  });

  app.put("/api/admin/users/:id/practice-assignments", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const userId = parseInt(req.params.id);

      const assignmentsSchema = z.object({
        assignments: z.array(z.object({
          practiceId: z.number(),
          department: z.string().nullable().optional(),
        })),
      });
      const legacySchema = z.object({
        practiceIds: z.array(z.number()),
      });

      let assignments: { practiceId: number; department: string | null }[];
      const assignmentsParse = assignmentsSchema.safeParse(req.body);
      const legacyParse = legacySchema.safeParse(req.body);

      if (assignmentsParse.success) {
        assignments = assignmentsParse.data.assignments.map(a => ({
          practiceId: a.practiceId,
          department: a.department || null,
        }));
      } else if (legacyParse.success) {
        assignments = legacyParse.data.practiceIds.map(id => ({
          practiceId: id,
          department: null,
        }));
      } else {
        return res.status(400).json({ success: false, message: "Invalid request: provide assignments or practiceIds" });
      }

      await db.delete(userPracticeAssignments).where(eq(userPracticeAssignments.userId, userId));

      for (const assignment of assignments) {
        await db.insert(userPracticeAssignments).values({
          userId,
          practiceId: assignment.practiceId,
          department: assignment.department,
        });
      }

      clearPermissionCache(userId);
      res.json({ success: true, assignments });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to update practice assignments" });
    }
  });

  app.get("/api/admin/users/:id/permissions", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const userId = parseInt(req.params.id);
      const user = await storage.getAdminUserById(userId);
      if (!user) return res.status(404).json({ success: false, message: "User not found" });

      const overrides = await db.select().from(userPermissions).where(eq(userPermissions.userId, userId));
      const effective = await getEffectivePermissions(userId, user.role);
      const defaults = getRoleDefaultPermissions(user.role);

      res.json({
        success: true,
        roleDefaults: defaults,
        overrides: overrides.map(o => ({ permission: o.permission, allowed: o.allowed === 1 })),
        effective: Array.from(effective),
        allPermissions: getAllPermissions(),
        assignable: getAssignablePermissions(),
      });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to get user permissions" });
    }
  });

  app.put("/api/admin/users/:id/permissions", adminAuth, requirePermission(Permission.MANAGE_USERS), async (req, res) => {
    try {
      const userId = parseInt(req.params.id);
      const user = await storage.getAdminUserById(userId);
      if (!user) return res.status(404).json({ success: false, message: "User not found" });

      if (user.role === "super_admin") {
        return res.status(403).json({ success: false, message: "Cannot modify super admin permissions" });
      }

      const { permissions: permUpdates } = z.object({
        permissions: z.array(z.object({
          permission: z.string(),
          allowed: z.boolean(),
        })),
      }).parse(req.body);

      await db.delete(userPermissions).where(eq(userPermissions.userId, userId));

      for (const update of permUpdates) {
        await db.insert(userPermissions).values({
          userId,
          permission: update.permission,
          allowed: update.allowed ? 1 : 0,
        });
      }

      clearPermissionCache(userId);
      const effective = await getEffectivePermissions(userId, user.role);
      res.json({ success: true, effective: Array.from(effective) });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to update permissions" });
    }
  });

  app.get("/api/admin/roles", adminAuth, (req, res) => {
    const { USER_ROLES } = require("@shared/schema");
    res.json({
      success: true,
      roles: USER_ROLES,
      assignable: getAssignablePermissions(),
      allPermissions: getAllPermissions(),
    });
  });

  const forgotPasswordRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: { success: false, message: "Too many reset requests. Please try again later." },
  });

  app.post("/api/admin/forgot-password", forgotPasswordRateLimit, async (req, res) => {
    try {
      const { email } = z.object({ email: z.string().email() }).parse(req.body);
      const ipAddress = getClientIp(req);

      const user = await storage.getAdminUserByEmail(email);
      if (user) {
        await storage.invalidateUserResetTokens(user.id);
        const rawToken = crypto.randomBytes(48).toString("hex");
        const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
        await storage.createPasswordResetToken(user.id, tokenHash, expiresAt);

        const protocol = req.headers["x-forwarded-proto"] || "https";
        const host = req.headers.host || "localhost:5000";
        const resetUrl = `${protocol}://${host}/admin/reset-password?token=${rawToken}`;

        const emailContent = buildPasswordResetEmail(resetUrl, user.name);
        emailContent.to = user.email;
        await sendEmail(emailContent);

        await writeAuditLog({
          action: AuditAction.PASSWORD_RESET_REQUESTED,
          userId: user.id,
          resourceType: "user",
          details: { email },
          ipAddress,
          userAgent: (req.headers["user-agent"] || "").substring(0, 500),
          outcome: "success",
        });
      }

      res.json({ success: true, message: "If an account exists with that email, a reset link has been sent." });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Please enter a valid email address." });
      }
      console.error("Forgot password error:", error);
      res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
    }
  });

  app.post("/api/admin/reset-password", async (req, res) => {
    try {
      const { token, newPassword } = z.object({
        token: z.string().min(1),
        newPassword: z.string().min(12).regex(/[A-Z]/, "Must contain uppercase").regex(/[a-z]/, "Must contain lowercase").regex(/[0-9]/, "Must contain number").regex(/[^A-Za-z0-9]/, "Must contain special character"),
      }).parse(req.body);

      const ipAddress = getClientIp(req);
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const resetToken = await storage.getValidPasswordResetToken(tokenHash);

      if (!resetToken) {
        return res.status(400).json({ success: false, message: "This reset link has expired or already been used. Please request a new one." });
      }

      const user = await storage.getAdminUserById(resetToken.userId);
      if (!user) {
        return res.status(400).json({ success: false, message: "Account not found." });
      }

      const previousPasswords = await storage.getPasswordHistory(user.id, 5);
      for (const prev of previousPasswords) {
        if (await bcrypt.compare(newPassword, prev.passwordHash)) {
          return res.status(400).json({ success: false, message: "Cannot reuse any of your last 5 passwords." });
        }
      }

      const newHash = await bcrypt.hash(newPassword, 12);
      await storage.updateAdminUser(user.id, {
        passwordHash: newHash,
        lastPasswordChange: new Date(),
        mustChangePassword: 0,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      await storage.addPasswordHistory(user.id, newHash);
      await storage.markPasswordResetTokenUsed(resetToken.id);
      await storage.invalidateUserResetTokens(user.id);
      await storage.deleteUserSessions(user.id);

      await writeAuditLog({
        action: AuditAction.PASSWORD_CHANGED,
        userId: user.id,
        resourceType: "user",
        details: { method: "reset_link" },
        ipAddress,
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
      });

      res.json({ success: true, message: "Password has been reset successfully. You can now sign in." });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Password must be at least 12 characters with uppercase, lowercase, number, and special character." });
      }
      console.error("Reset password error:", error);
      res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
    }
  });

  app.get("/api/admin/me", adminAuth, async (req, res) => {
    res.json({ success: true, user: req.adminUser });
  });

  app.patch("/api/admin/me/credentials", adminAuth, async (req, res) => {
    try {
      const { npi, deaNumber, ccmCertified, licenseState } = req.body as {
        npi?: string; deaNumber?: string; ccmCertified?: string; licenseState?: string;
      };
      await storage.updateAdminUser(req.adminUser!.id, { npi, deaNumber, ccmCertified, licenseState });
      const updated = await storage.getAdminUserById(req.adminUser!.id);
      res.json({ success: true, user: updated });
    } catch (err) {
      res.status(500).json({ success: false, message: "Failed to update credentials" });
    }
  });

  app.patch("/api/admin/me/preferences", adminAuth, async (req, res) => {
    try {
      const { notificationPrefs, accessibilityPrefs } = req.body as {
        notificationPrefs?: Record<string, boolean>;
        accessibilityPrefs?: Record<string, string | boolean>;
      };
      const updates: Record<string, any> = {};
      if (notificationPrefs !== undefined) updates.notificationPrefs = notificationPrefs;
      if (accessibilityPrefs !== undefined) updates.accessibilityPrefs = accessibilityPrefs;
      await storage.updateAdminUser(req.adminUser!.id, updates);
      const updated = await storage.getAdminUserById(req.adminUser!.id);
      res.json({ success: true, user: updated });
    } catch (err) {
      res.status(500).json({ success: false, message: "Failed to update preferences" });
    }
  });

  // My activity — any authenticated admin can see their own audit logs, no special permission required
  app.get("/api/admin/me/activity", adminAuth, async (req, res) => {
    try {
      const logs = await getAuditLogs({
        userId: req.adminUser!.id,
        limit: 25,
        offset: 0,
      });
      res.json({ success: true, logs });
    } catch (err) {
      res.status(500).json({ success: false, message: "Failed to fetch activity" });
    }
  });

  app.post("/api/admin/change-password", adminAuth, async (req, res) => {
    try {
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
      const user = await storage.getAdminUserById(req.adminUser!.id);
      if (!user) {
        return res.status(404).json({ success: false, message: "User not found" });
      }
      const validCurrent = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!validCurrent) {
        return res.status(401).json({ success: false, message: "Current password is incorrect" });
      }
      const history = await storage.getPasswordHistory(user.id, PASSWORD_HISTORY_COUNT);
      for (const entry of history) {
        if (await bcrypt.compare(newPassword, entry.passwordHash)) {
          return res.status(400).json({ success: false, message: `Cannot reuse the last ${PASSWORD_HISTORY_COUNT} passwords` });
        }
      }
      const newHash = await bcrypt.hash(newPassword, 12);
      await storage.addPasswordHistory(user.id, user.passwordHash);
      await storage.updateAdminUser(user.id, {
        passwordHash: newHash,
        lastPasswordChange: new Date(),
      });
      await storage.deleteUserSessions(user.id);
      const newToken = crypto.randomBytes(48).toString("hex");
      const expiresAt = new Date(Date.now() + MAX_SESSION_LIFETIME_MS);
      await storage.createAdminSession(user.id, newToken, expiresAt, getClientIp(req));
      setSessionCookie(res, newToken);
      await writeAuditLog({
        action: AuditAction.PASSWORD_CHANGE,
        userId: user.id,
        resourceType: "user",
        ipAddress: getClientIp(req),
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
      });
      res.json({ success: true, token: newToken, message: "Password changed successfully" });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid password data", errors: error.errors });
      }
      console.error("Change password error:", error);
      res.status(500).json({ success: false, message: "Failed to change password" });
    }
  });

  app.get("/api/admin/audit-logs", adminAuth, requirePermission(Permission.VIEW_AUDIT_LOGS), async (req, res) => {
    try {
      const { action, userId, startDate, endDate, limit, offset } = req.query;
      const logs = await getAuditLogs({
        action: action as string,
        userId: userId ? Number(userId) : undefined,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        limit: limit ? Number(limit) : 100,
        offset: offset ? Number(offset) : 0,
      });
      res.json({ success: true, logs });
    } catch (error) {
      console.error("Error fetching audit logs:", error);
      res.status(500).json({ success: false, message: "Failed to fetch audit logs" });
    }
  });

  app.get("/api/admin/dashboard", adminAuth, requirePermission(Permission.VIEW_DASHBOARD), async (req, res) => {
    try {
      const now = new Date();
      const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const month = req.query.month as string || monthNames[now.getMonth()];
      const year = parseInt(req.query.year as string) || now.getFullYear();
      const snapshots = await storage.getAggregatedSnapshots(month, year);
      const practicesList = await storage.getPractices();
      const inquiries = await storage.getContactInquiries();

      const departmentsByPractice: Record<number, string[]> = {};
      for (const s of snapshots) {
        if (s.department) {
          if (!departmentsByPractice[s.practiceId]) {
            departmentsByPractice[s.practiceId] = [];
          }
          if (!departmentsByPractice[s.practiceId].includes(s.department)) {
            departmentsByPractice[s.practiceId].push(s.department);
          }
        }
      }
      for (const key of Object.keys(departmentsByPractice)) {
        departmentsByPractice[Number(key)].sort();
      }

      const MONTH_IDX: Record<string, number> = { JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11 };
      const mIdx = MONTH_IDX[month] ?? now.getMonth();
      const lastDay = new Date(year, mIdx + 1, 0, 23, 59, 59, 999);
      const lastDayIso = lastDay.toISOString();

      // Compute live minute-bucket counts from tc_staff_time_logs so KPI cards
      // always reflect the current data even after individual patient syncs.
      const [liveBucketResult, liveZeroMinsResult, liveNotEnrolledResult] = await Promise.all([
        db.execute(sql`
          SELECT
            practice_id                                                                   AS "practiceId",
            program_type                                                                  AS "programType",
            COUNT(DISTINCT CASE WHEN total >= 1  AND total <= 4   THEN patient_tc_id END)::int AS "mins1to4",
            COUNT(DISTINCT CASE WHEN total >= 1  AND total <= 9   THEN patient_tc_id END)::int AS "mins1to9",
            COUNT(DISTINCT CASE WHEN total >= 1  AND total <= 29  THEN patient_tc_id END)::int AS "mins1to29",
            COUNT(DISTINCT CASE WHEN total >= 5  AND total <= 9   THEN patient_tc_id END)::int AS "mins5to9",
            COUNT(DISTINCT CASE WHEN total >= 10 AND total <= 14  THEN patient_tc_id END)::int AS "mins10to14",
            COUNT(DISTINCT CASE WHEN total >= 10 AND total <= 19  THEN patient_tc_id END)::int AS "mins10to19",
            COUNT(DISTINCT CASE WHEN total >= 15 AND total <= 19  THEN patient_tc_id END)::int AS "mins15to19",
            COUNT(DISTINCT CASE WHEN total >= 20 AND total <= 39  THEN patient_tc_id END)::int AS "mins20to39",
            COUNT(DISTINCT CASE WHEN total >= 20               THEN patient_tc_id END)::int AS "mins20Plus",
            COUNT(DISTINCT CASE WHEN total >= 30 AND total <= 59  THEN patient_tc_id END)::int AS "mins30to59",
            COUNT(DISTINCT CASE WHEN total >= 40 AND total <= 59  THEN patient_tc_id END)::int AS "mins40to59",
            COUNT(DISTINCT CASE WHEN total >= 40               THEN patient_tc_id END)::int AS "mins40Plus",
            COUNT(DISTINCT CASE WHEN total >= 60               THEN patient_tc_id END)::int AS "mins60Plus"
          FROM (
            SELECT patient_tc_id, practice_id, program_type, SUM(minutes)::int AS total
            FROM tc_staff_time_logs
            WHERE month = ${month} AND year = ${year}
            GROUP BY patient_tc_id, practice_id, program_type
          ) t
          GROUP BY practice_id, program_type
        `),
        // mins0: enrolled patients who have NO time logged this month (or 0 total)
        // This correctly captures patients missing from tc_staff_time_logs entirely.
        db.execute(sql`
          SELECT
            pe.practice_id::int AS "practiceId",
            pe.program_type     AS "programType",
            COUNT(DISTINCT pe.patient_id)::int AS "mins0"
          FROM program_enrollments pe
          JOIN patients p ON p.id = pe.patient_id
          LEFT JOIN (
            SELECT patient_tc_id, program_type, SUM(minutes)::int AS total
            FROM tc_staff_time_logs
            WHERE month = ${month} AND year = ${year}
            GROUP BY patient_tc_id, program_type
            HAVING SUM(minutes) > 0
          ) t ON t.patient_tc_id = p.thoroughcare_id AND t.program_type = pe.program_type
          WHERE pe.status = 'enrolled'
            AND pe.enrolled_at <= ${lastDayIso}::timestamptz
            AND (pe.inactive_at IS NULL OR pe.inactive_at > ${lastDayIso}::timestamptz)
            AND t.patient_tc_id IS NULL
          GROUP BY pe.practice_id, pe.program_type
        `),
        // notEnrolled: patients flagged as eligible (identified but not yet enrolled)
        db.execute(sql`
          SELECT practice_id::int AS "practiceId", COUNT(*)::int AS "notEnrolled"
          FROM patients
          WHERE status = 'eligible'
          GROUP BY practice_id
        `),
      ]);

      // Build lookups keyed by "practiceId|programType" for fast merging
      const liveBucketMap = new Map<string, Record<string, number>>();
      for (const row of liveBucketResult.rows as any[]) {
        liveBucketMap.set(`${row.practiceId}|${row.programType}`, row);
      }
      const liveZeroMinsMap = new Map<string, number>();
      for (const row of liveZeroMinsResult.rows as any[]) {
        liveZeroMinsMap.set(`${row.practiceId}|${row.programType}`, row.mins0);
      }
      const liveNotEnrolledMap = new Map<number, number>();
      for (const row of liveNotEnrolledResult.rows as any[]) {
        liveNotEnrolledMap.set(row.practiceId, row.notEnrolled);
      }

      // Merge live bucket counts into the snapshot objects, overriding stale values
      const snapshotsWithLive = snapshots.map((s: any) => {
        const live = liveBucketMap.get(`${s.practiceId}|${s.programType}`);
        const mins0 = liveZeroMinsMap.get(`${s.practiceId}|${s.programType}`) ?? 0;
        const notEnrolled = liveNotEnrolledMap.get(s.practiceId) ?? 0;
        if (!live) return { ...s, mins0, notEnrolled };
        return {
          ...s,
          mins1to4:   live.mins1to4,
          mins1to9:   live.mins1to9,
          mins1to29:  live.mins1to29,
          mins5to9:   live.mins5to9,
          mins10to14: live.mins10to14,
          mins10to19: live.mins10to19,
          mins15to19: live.mins15to19,
          mins20to39: live.mins20to39,
          mins20Plus: live.mins20Plus,
          mins30to59: live.mins30to59,
          mins40to59: live.mins40to59,
          mins40Plus: live.mins40Plus,
          mins60Plus: live.mins60Plus,
          mins0,
          notEnrolled,
        };
      });

      const revenueData = await storage.getRevenueSnapshots(month, year);
      const revenueByCodeData = await storage.getRevenueByCode(month, year);
      const billingCodes = await storage.getCptBillingCodes(year);
      const codeDescriptions: Record<string, string> = {};
      for (const bc of billingCodes) {
        const desc = bc.description.replace(/^[A-Z]+ - /, '');
        codeDescriptions[bc.code] = desc;
      }

      const enrollResult = await db.execute(sql`
        SELECT
          practice_id::int  AS "practiceId",
          program_type      AS "programType",
          COUNT(DISTINCT CASE WHEN status = 'enrolled'
            AND enrolled_at <= ${lastDayIso}::timestamptz
            AND (inactive_at IS NULL OR inactive_at > ${lastDayIso}::timestamptz)
            THEN patient_id END)::int AS enrolled,
          COUNT(DISTINCT CASE WHEN status = 'inactive'
            AND enrolled_at <= ${lastDayIso}::timestamptz
            THEN patient_id END)::int AS inactive
        FROM program_enrollments
        GROUP BY practice_id, program_type
      `);
      // Enrich dynamicEnrollments with live bucket counts and mins0 so the frontend
      // can override ALL bucket totals from a single per-practice-per-program source,
      // bypassing the snapshot-row multiplication bug.
      const dynamicEnrollments = (enrollResult.rows as any[]).map(row => {
        const key = `${row.practiceId}|${row.programType}`;
        const live = liveBucketMap.get(key) || {};
        const mins0 = liveZeroMinsMap.get(key) ?? 0;
        const notEnrolled = liveNotEnrolledMap.get(row.practiceId) ?? 0;
        return {
          ...row,
          mins0,
          notEnrolled,
          mins60Plus:  live.mins60Plus  ?? 0,
          mins40Plus:  live.mins40Plus  ?? 0,
          mins40to59:  live.mins40to59  ?? 0,
          mins30to59:  live.mins30to59  ?? 0,
          mins20to39:  live.mins20to39  ?? 0,
          mins20Plus:  live.mins20Plus  ?? 0,
          mins15to19:  live.mins15to19  ?? 0,
          mins10to19:  live.mins10to19  ?? 0,
          mins10to14:  live.mins10to14  ?? 0,
          mins5to9:    live.mins5to9    ?? 0,
          mins1to9:    live.mins1to9    ?? 0,
          mins1to4:    live.mins1to4    ?? 0,
          mins1to29:   live.mins1to29   ?? 0,
        };
      });

      res.json({ success: true, snapshots: snapshotsWithLive, practices: practicesList, departmentsByPractice, inquiries, month, year, revenue: revenueData, revenueByCode: revenueByCodeData, codeDescriptions, dynamicEnrollments });
    } catch (error) {
      console.error("Dashboard error:", error);
      res.status(500).json({ success: false, message: "Failed to load dashboard" });
    }
  });

  app.get("/api/admin/dashboard/drilldown", adminAuth, requirePermission(Permission.VIEW_DASHBOARD), async (req, res) => {
    try {
      const { programType, metric, month, year, practiceIds } = req.query as Record<string, string>;
      if (!programType || !metric) return res.status(400).json({ success: false, message: "programType and metric required" });
      const yr = parseInt(year) || new Date().getFullYear();
      const mo = month || ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"][new Date().getMonth()];

      const MONTH_IDX: Record<string, number> = { JAN:0,FEB:1,MAR:2,APR:3,MAY:4,JUN:5,JUL:6,AUG:7,SEP:8,OCT:9,NOV:10,DEC:11 };
      const mIdx = MONTH_IDX[mo] ?? new Date().getMonth();
      const lastDay = new Date(yr, mIdx + 1, 0, 23, 59, 59, 999);
      const lastDayIso = lastDay.toISOString();

      // Resolve allowed practice IDs
      let allowedIds: number[] = [];
      if (practiceIds && practiceIds !== "all") {
        allowedIds = practiceIds.split(",").map(Number).filter(Boolean);
      } else {
        const activePractices = await db.execute(sql`SELECT id FROM practices WHERE status = 'active'`);
        allowedIds = (activePractices.rows as any[]).map(r => r.id as number);
      }
      if (allowedIds.length === 0) {
        return res.json({ success: true, patients: [], count: 0, programType, metric, month: mo, year: yr });
      }
      const practiceFilter = sql`pe.practice_id = ANY(ARRAY[${sql.raw(allowedIds.join(","))}]::int[])`;
      const patientPracticeFilter = sql`p.practice_id = ANY(ARRAY[${sql.raw(allowedIds.join(","))}]::int[])`;

      // Compute minute range bounds
      type MinBound = { minMins: number; maxMins: number };
      const METRIC_RANGES: Record<string, MinBound | null> = {
        mins60Plus: { minMins: 60, maxMins: 99999 },
        mins40Plus: { minMins: 40, maxMins: 99999 },
        mins40to59: { minMins: 40, maxMins: 59 },
        mins30to59: { minMins: 30, maxMins: 59 },
        mins20to39: { minMins: 20, maxMins: 39 },
        mins20Plus:  { minMins: 20, maxMins: 99999 },
        mins15to19: { minMins: 15, maxMins: 19 },
        mins10to19: { minMins: 10, maxMins: 19 },
        mins10to14: { minMins: 10, maxMins: 14 },
        mins5to9:   { minMins: 5,  maxMins: 9 },
        mins1to29:  { minMins: 1,  maxMins: 29 },
        mins1to9:   { minMins: 1,  maxMins: 9 },
        mins1to4:   { minMins: 1,  maxMins: 4 },
        mins0:      { minMins: 0,  maxMins: 0 },
      };

      let rows: any[] = [];

      if (metric === "enrolled") {
        // All currently-enrolled patients at end of month
        const result = await db.execute(sql`
          SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
                 p.date_of_birth AS "dateOfBirth", p.mrn, p.status AS "patientStatus",
                 pe.practice_id AS "practiceId", pr.name AS "practiceName",
                 pe.enrolled_at AS "enrolledAt",
                 COALESCE(tl.total_mins, 0)::int AS "totalMins"
          FROM patients p
          JOIN program_enrollments pe ON pe.patient_id = p.id
            AND pe.program_type = ${programType}
            AND pe.status = 'enrolled'
            AND pe.enrolled_at <= ${lastDayIso}::timestamptz
            AND (pe.inactive_at IS NULL OR pe.inactive_at > ${lastDayIso}::timestamptz)
            AND ${practiceFilter}
          JOIN practices pr ON pr.id = pe.practice_id
          LEFT JOIN (
            SELECT patient_tc_id, SUM(minutes)::int AS total_mins
            FROM tc_staff_time_logs
            WHERE program_type = ${programType} AND month = ${mo} AND year = ${yr}
            GROUP BY patient_tc_id
          ) tl ON tl.patient_tc_id = p.thoroughcare_id
          ORDER BY p.last_name, p.first_name
        `);
        rows = result.rows as any[];
      } else if (metric === "inactive") {
        const result = await db.execute(sql`
          SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
                 p.date_of_birth AS "dateOfBirth", p.mrn, p.status AS "patientStatus",
                 pe.practice_id AS "practiceId", pr.name AS "practiceName",
                 pe.enrolled_at AS "enrolledAt", pe.inactive_at AS "inactiveAt",
                 pe.inactive_reason AS "inactiveReason", 0 AS "totalMins"
          FROM patients p
          JOIN program_enrollments pe ON pe.patient_id = p.id
            AND pe.program_type = ${programType}
            AND pe.status = 'inactive'
            AND pe.enrolled_at <= ${lastDayIso}::timestamptz
            AND ${practiceFilter}
          JOIN practices pr ON pr.id = pe.practice_id
          ORDER BY pe.inactive_at DESC NULLS LAST
        `);
        rows = result.rows as any[];
      } else if (metric === "notEnrolled") {
        // Patients in the practice with no active enrollment for this program
        const result = await db.execute(sql`
          SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
                 p.date_of_birth AS "dateOfBirth", p.mrn, p.status AS "patientStatus",
                 p.practice_id AS "practiceId", pr.name AS "practiceName",
                 NULL AS "enrolledAt", 0 AS "totalMins"
          FROM patients p
          JOIN practices pr ON pr.id = p.practice_id
          WHERE p.status NOT IN ('inactive', 'unenrolled')
            AND ${patientPracticeFilter}
            AND NOT EXISTS (
              SELECT 1 FROM program_enrollments pe2
              WHERE pe2.patient_id = p.id AND pe2.program_type = ${programType}
                AND pe2.status = 'enrolled'
            )
          ORDER BY p.last_name, p.first_name
          LIMIT 500
        `);
        rows = result.rows as any[];
      } else if (metric === "mins0") {
        // 0-mins drilldown: enrolled patients with NO time logs this month.
        // Must be driven from program_enrollments (not time_logs) because these
        // patients have no entries in tc_staff_time_logs at all.
        const result = await db.execute(sql`
          SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
                 p.date_of_birth AS "dateOfBirth", p.mrn, p.status AS "patientStatus",
                 pe.practice_id AS "practiceId", pr.name AS "practiceName",
                 pe.enrolled_at AS "enrolledAt",
                 0 AS "totalMins",
                 COALESCE(ps.is_prn, false) AS "isPrn",
                 ps.prn_reason AS "prnReason",
                 ps.prn_since AS "prnSince",
                 ps.last_contact_date AS "lastContactDate"
          FROM program_enrollments pe
          JOIN patients p ON p.id = pe.patient_id
          JOIN practices pr ON pr.id = pe.practice_id
          LEFT JOIN (
            SELECT patient_tc_id, program_type, SUM(minutes)::int AS total
            FROM tc_staff_time_logs
            WHERE month = ${mo} AND year = ${yr}
            GROUP BY patient_tc_id, program_type
            HAVING SUM(minutes) > 0
          ) t ON t.patient_tc_id = p.thoroughcare_id AND t.program_type = pe.program_type
          LEFT JOIN prn_patient_status ps ON ps.patient_tc_id = p.thoroughcare_id
          WHERE pe.status = 'enrolled'
            AND pe.program_type = ${programType}
            AND pe.enrolled_at <= ${lastDayIso}::timestamptz
            AND (pe.inactive_at IS NULL OR pe.inactive_at > ${lastDayIso}::timestamptz)
            AND ${practiceFilter}
            AND t.patient_tc_id IS NULL
          ORDER BY p.last_name, p.first_name
        `);
        rows = result.rows as any[];
      } else if (METRIC_RANGES[metric]) {
        const range = METRIC_RANGES[metric]!;
        // Drive from tc_staff_time_logs (same source as the snapshot bucket counts)
        // so the drilldown count always matches the KPI card number exactly.
        const minMins = range.minMins;
        const maxMins = range.maxMins;
        const result = await db.execute(sql`
          SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
                 p.date_of_birth AS "dateOfBirth", p.mrn, p.status AS "patientStatus",
                 p.practice_id AS "practiceId", pr.name AS "practiceName",
                 NULL AS "enrolledAt",
                 tl.total_mins AS "totalMins"
          FROM (
            SELECT patient_tc_id, SUM(minutes)::int AS total_mins
            FROM tc_staff_time_logs
            WHERE program_type = ${programType}
              AND month = ${mo}
              AND year = ${yr}
            GROUP BY patient_tc_id
          ) tl
          -- Deduplicate patients on thoroughcare_id (keep oldest record per TC ID)
          -- so a duplicate patient row doesn't inflate the count vs the KPI card.
          JOIN (
            SELECT DISTINCT ON (thoroughcare_id) *
            FROM patients
            WHERE thoroughcare_id IS NOT NULL
            ORDER BY thoroughcare_id, id ASC
          ) p ON p.thoroughcare_id = tl.patient_tc_id
          JOIN practices pr ON pr.id = p.practice_id
          WHERE ${patientPracticeFilter}
            AND tl.total_mins >= ${minMins}
            AND tl.total_mins <= ${maxMins}
          ORDER BY tl.total_mins DESC, p.last_name, p.first_name
        `);
        rows = result.rows as any[];
      } else {
        return res.status(400).json({ success: false, message: `Unknown metric: ${metric}` });
      }

      res.json({ success: true, patients: rows, count: rows.length, programType, metric, month: mo, year: yr });
    } catch (error: any) {
      console.error("Drilldown error:", error);
      res.status(500).json({ success: false, message: "Failed to load drilldown data", error: error.message });
    }
  });

  app.get("/api/admin/practices", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const practices = await storage.getPractices();
      res.json({ success: true, practices });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to load practices" });
    }
  });

  // ── NPI Registry lookup (NPPES public API — no key required) ───────────────
  app.get("/api/admin/npi-lookup", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const query = (req.query.q as string || "").trim();
      const state = (req.query.state as string || "").trim();
      if (!query) return res.status(400).json({ success: false, message: "Query is required" });

      let url: string;
      // If query looks like a 10-digit NPI number, look it up directly
      if (/^\d{10}$/.test(query)) {
        url = `https://npiregistry.cms.hhs.gov/api/?number=${query}&version=2.1`;
      } else {
        const params = new URLSearchParams({
          search_type: "NPI-2",
          organization_name: query,
          limit: "10",
          version: "2.1",
          ...(state ? { state } : {}),
        });
        url = `https://npiregistry.cms.hhs.gov/api/?${params.toString()}`;
      }

      const npiRes = await fetch(url);
      if (!npiRes.ok) throw new Error(`NPPES returned ${npiRes.status}`);
      const npiData = await npiRes.json() as any;

      const results = (npiData.results || []).map((r: any) => {
        const locationAddr = r.addresses?.find((a: any) => a.address_purpose === "LOCATION") || r.addresses?.[0] || {};
        const primaryTax = r.taxonomies?.find((t: any) => t.primary) || r.taxonomies?.[0] || {};
        return {
          npi: r.number,
          name: r.basic?.organization_name || r.basic?.name || "",
          address: locationAddr.address_1 || "",
          address2: locationAddr.address_2 || "",
          city: locationAddr.city || "",
          state: locationAddr.state || "",
          zipCode: (locationAddr.postal_code || "").slice(0, 5),
          phone: locationAddr.telephone_number || "",
          fax: locationAddr.fax_number || "",
          specialty: primaryTax.desc || "",
          status: r.basic?.status === "A" ? "active" : "inactive",
        };
      });

      res.json({ success: true, results });
    } catch (error: any) {
      console.error("[NPI Lookup] Error:", error.message);
      res.status(500).json({ success: false, message: "NPI lookup failed" });
    }
  });

  // Search for individual providers (NPI-1) by name
  // Uses last_name (required) + optional first_name + optional state
  app.get("/api/admin/npi-providers-lookup", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const lastName  = (req.query.last_name as string || "").trim();
      const firstName = (req.query.first_name as string || "").trim();
      const state     = (req.query.state as string || "").trim();
      if (!lastName) return res.status(400).json({ success: false, message: "last_name is required" });

      const params = new URLSearchParams({
        enumeration_type: "NPI-1",
        last_name: lastName,
        limit: "50",
        version: "2.1",
        ...(firstName ? { first_name: firstName } : {}),
        ...(state ? { state } : {}),
      });

      const url = `https://npiregistry.cms.hhs.gov/api/?${params.toString()}`;
      const npiRes = await fetch(url);
      if (!npiRes.ok) throw new Error(`NPPES returned ${npiRes.status}`);
      const npiData = await npiRes.json() as any;

      if (npiData.Errors) {
        return res.status(400).json({ success: false, message: npiData.Errors[0]?.description || "NPPES error" });
      }

      function mapProviderType(credential: string, taxonomyCode: string): string {
        const cred = (credential || "").toUpperCase().replace(/[^A-Z]/g, "");
        if (cred.includes("MD") || cred.includes("DO")) return "physician";
        if (cred.includes("NP") || cred.includes("APRN") || cred.includes("ARNP") || cred.includes("CNP")) return "np";
        if (cred.includes("PA")) return "pa";
        const tax = (taxonomyCode || "").slice(0, 3);
        if (tax === "207" || tax === "208") return "physician";
        if (tax === "363" || tax === "364") return "np";
        return "other";
      }

      const results = (npiData.results || []).map((r: any) => {
        const b = r.basic || {};
        const primaryTax = r.taxonomies?.find((t: any) => t.primary) || r.taxonomies?.[0] || {};
        const name = [b.first_name, b.middle_name, b.last_name, b.credential]
          .filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
        return {
          npi: r.number,
          name,
          credential: b.credential || "",
          specialty: primaryTax.desc || "",
          taxonomyCode: primaryTax.code || "",
          providerType: mapProviderType(b.credential || "", primaryTax.code || ""),
          status: b.status === "A" ? "active" : "inactive",
        };
      }).filter((r: any) => r.name && r.status === "active");

      res.json({ success: true, results, totalCount: npiData.result_count || results.length });
    } catch (error: any) {
      console.error("[NPI Providers Lookup] Error:", error.message);
      res.status(500).json({ success: false, message: "NPI providers lookup failed" });
    }
  });

  app.post("/api/admin/practices", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceSchema = z.object({
        name: z.string().min(1),
        thoroughcareId: z.number().optional(),
        npi: z.string().optional(),
        location: z.string().optional(),
        status: z.string().default("active"),
        // Clinic profile fields (pre-filled from NPI lookup)
        phone: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
        specialty: z.string().optional(),
      });
      const validated = practiceSchema.parse(req.body);
      const { phone, address, city, state, zipCode, specialty, ...practiceFields } = validated;
      const practice = await storage.createPractice(practiceFields);

      // Seed clinic profile if address/phone data was provided
      if (phone || address || city) {
        const { clinicProfiles } = await import("@shared/schema");
        await db.insert(clinicProfiles).values({
          practiceId: practice.id,
          ...(phone ? { phone } : {}),
          ...(address ? { address } : {}),
          ...(city ? { city } : {}),
          ...(state ? { state } : {}),
          ...(zipCode ? { zipCode } : {}),
          ...(specialty ? { notes: specialty } : {}),
        }).onConflictDoNothing();
      }

      res.json({ success: true, practice });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid practice data", errors: error.errors });
      }
      res.status(500).json({ success: false, message: "Failed to create practice" });
    }
  });

  app.patch("/api/admin/practices/:id/status", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const { status } = z.object({ status: z.enum(["active", "inactive"]) }).parse(req.body);
      await db.update(practices).set({ status }).where(eq(practices.id, practiceId));
      const [updated] = await db.select().from(practices).where(eq(practices.id, practiceId));
      res.json({ success: true, practice: updated });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message || "Failed to update practice status" });
    }
  });

  app.put("/api/admin/practices/:id/billing-settings", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const settingsSchema = z.object({
        billingMode: z.enum(["allowable_claim_rate", "reimbursed_amount"]),
        claimRateTier: z.number().refine(v => [50, 55, 60].includes(v), { message: "Tier must be 50, 55, or 60" }),
      });
      const validated = settingsSchema.parse(req.body);
      const updated = await storage.updatePracticeBillingSettings(practiceId, validated.billingMode, validated.claimRateTier);
      if (!updated) {
        return res.status(404).json({ success: false, message: "Practice not found" });
      }
      if (validated.billingMode === "allowable_claim_rate") {
        const currentYear = new Date().getFullYear();
        for (const yr of [currentYear - 1, currentYear, currentYear + 1]) {
          await storage.recalculateInvoiceRatesForPractice(practiceId, validated.claimRateTier, yr);
        }
      }
      res.json({ success: true, practice: updated });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid billing settings", errors: error.errors });
      }
      console.error("Error updating billing settings:", error);
      res.status(500).json({ success: false, message: "Failed to update billing settings" });
    }
  });

  app.post("/api/admin/invoices/recalculate-billing-modes", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const result = await storage.recalculateAllInvoicesForBillingMode();
      res.json({ success: true, ...result });
    } catch (error) {
      console.error("Error recalculating invoices:", error);
      res.status(500).json({ success: false, message: "Failed to recalculate invoices" });
    }
  });

  app.put("/api/admin/practices/:id/athena-config", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const { athenaPracticeId } = req.body;
      const updated = await storage.updatePracticeAthenaId(practiceId, athenaPracticeId || null);
      if (!updated) {
        return res.status(404).json({ success: false, message: "Practice not found" });
      }
      res.json({ success: true, practice: updated });
    } catch (error) {
      console.error("Error updating Athena config:", error);
      res.status(500).json({ success: false, message: "Failed to update Athena configuration" });
    }
  });

  app.post("/api/admin/practices/:id/athena/test", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const practice = (await storage.getPractices()).find(p => p.id === practiceId);
      if (!practice?.athenaPracticeId) {
        return res.status(400).json({ success: false, message: "No AthenaOne Practice ID configured for this practice" });
      }
      const { testAthenaConnection } = await import("./athenaone-client");
      const result = await testAthenaConnection(practice.athenaPracticeId);
      res.json({ success: result.success, message: result.message });
    } catch (error: any) {
      console.error("Athena connection test error:", error);
      res.status(500).json({ success: false, message: "Connection test failed" });
    }
  });

  app.post("/api/admin/practices/:id/athena/sync", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const practice = (await storage.getPractices()).find(p => p.id === practiceId);
      if (!practice?.athenaPracticeId) {
        return res.status(400).json({ success: false, message: "No AthenaOne Practice ID configured for this practice" });
      }
      const { fetchAthenaPatients, mapAthenaPatientToInsert } = await import("./athenaone-client");
      const departmentId = req.body.departmentId || undefined;
      const athenaPatients = await fetchAthenaPatients(practice.athenaPracticeId, departmentId);

      let created = 0;
      let updated = 0;
      let errors = 0;

      for (const ap of athenaPatients) {
        try {
          const mapped = mapAthenaPatientToInsert(ap, practiceId);
          const result = await storage.upsertAthenaPatient(mapped);
          if (result.isNew) created++;
          else updated++;
        } catch (err) {
          errors++;
          console.error("Error upserting Athena patient:", err);
        }
      }

      res.json({
        success: true,
        totalFetched: athenaPatients.length,
        created,
        updated,
        errors,
        message: `Synced ${athenaPatients.length} patients from AthenaOne (${created} new, ${updated} updated${errors > 0 ? `, ${errors} errors` : ""})`,
      });
    } catch (error: any) {
      console.error("AthenaOne sync error:", error);
      res.status(500).json({ success: false, message: "Failed to sync patients from AthenaOne" });
    }
  });

  app.get("/api/admin/practices/:id/era-rates", adminAuth, async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const year = req.query.year ? parseInt(req.query.year as string) : new Date().getFullYear();
      const rates = await storage.getEraReimbursedRates(practiceId, year);
      res.json({ success: true, rates });
    } catch (error) {
      console.error("Error fetching ERA rates:", error);
      res.status(500).json({ success: false, message: "Failed to fetch ERA rates" });
    }
  });

  app.get("/api/admin/patients/search", adminAuth, async (req, res) => {
    try {
      const q = (req.query.q as string) || "";
      if (!q || q.length < 2) return res.json({ patients: [] });
      const result = await storage.listPatients(undefined, q, 1, 20);
      res.json({ patients: result.patients.map(p => ({
        id: p.id,
        name: `${p.firstName || ""} ${p.lastName || ""}`.trim(),
        phone: p.phone || "",
        email: p.email || "",
        practiceId: p.practiceId,
      }))});
    } catch (error) {
      res.status(500).json({ patients: [] });
    }
  });

  app.get("/api/admin/practices/:id/patients", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const search = req.query.search as string | undefined;
      const status = req.query.status as string | undefined;
      const unenrolledReason = req.query.unenrolledReason as string | undefined;
      const department = req.query.department as string | undefined;
      const page = req.query.page ? parseInt(req.query.page as string) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string) : 25;
      const result = await storage.listPatients(practiceId, search, page, limit, status, unenrolledReason, undefined, department);
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error("Error fetching practice patients:", error);
      res.status(500).json({ success: false, message: "Failed to fetch patients" });
    }
  });

  app.get("/api/admin/practices/:id/locations", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const rows = await db.execute(sql`
        SELECT DISTINCT location FROM patients
        WHERE practice_id = ${practiceId} AND location IS NOT NULL AND location <> ''
        ORDER BY location
      `);
      res.json({ success: true, locations: rows.rows.map((r: any) => r.location) });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to fetch locations" });
    }
  });

  // ── Practice Locations (structured NPI/address records) ──────────────────
  app.get("/api/admin/practices/:id/practice-locations", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const rows = await db.select().from(practiceLocations)
        .where(eq(practiceLocations.practiceId, practiceId))
        .orderBy(practiceLocations.name);
      res.json({ success: true, locations: rows });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to fetch practice locations" });
    }
  });

  app.post("/api/admin/practices/:id/practice-locations", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const parsed = insertPracticeLocationSchema.safeParse({ ...req.body, practiceId });
      if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid data", errors: parsed.error.errors });
      const [row] = await db.insert(practiceLocations).values(parsed.data).returning();
      res.json({ success: true, location: row });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to create practice location" });
    }
  });

  app.put("/api/admin/practice-locations/:locationId", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const locationId = parseInt(req.params.locationId);
      const { id: _id, createdAt: _ca, practiceId: _pid, ...updates } = req.body;
      const [row] = await db.update(practiceLocations).set(updates).where(eq(practiceLocations.id, locationId)).returning();
      if (!row) return res.status(404).json({ success: false, message: "Location not found" });
      res.json({ success: true, location: row });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to update practice location" });
    }
  });

  app.delete("/api/admin/practice-locations/:locationId", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const locationId = parseInt(req.params.locationId);
      await db.delete(practiceLocations).where(eq(practiceLocations.id, locationId));
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Failed to delete practice location" });
    }
  });

  app.get("/api/admin/practices/:practiceId/patients/:patientId", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.practiceId);
      const patientId = parseInt(req.params.patientId);
      const patient = await storage.getPatient(patientId);
      if (!patient || patient.practiceId !== practiceId) return res.status(404).json({ success: false, message: "Patient not found" });

      const [conditions, medications, allergies, vitals, insurance, enrollments, plans, procedures, encounters, careTeamsData, appointmentsData, clinicalImpressionsData, documentsData, flagsData, riskAssessmentsData, tcClaimsData, carePlanNotesData, flagAssignmentsData, immunizationsData, labResultsData, screeningsData, careTeamMembersData] = await Promise.all([
        storage.getPatientConditions(patientId),
        storage.getPatientMedications(patientId),
        storage.getPatientAllergies(patientId),
        storage.getPatientVitals(patientId, 100),
        storage.getPatientInsurance(patientId),
        storage.getEnrollments(patientId),
        storage.getCarePlans(patientId),
        storage.getPatientProcedures(patientId),
        storage.getPatientEncounters(patientId, 50),
        db.select().from(tcCareTeams).where(eq(tcCareTeams.patientId, patientId)),
        db.select().from(tcAppointments).where(eq(tcAppointments.patientId, patientId)).orderBy(desc(tcAppointments.startDate)),
        db.select().from(tcClinicalImpressions).where(eq(tcClinicalImpressions.patientId, patientId)).orderBy(desc(tcClinicalImpressions.date)),
        db.select().from(tcDocumentReferences).where(eq(tcDocumentReferences.patientId, patientId)).orderBy(desc(tcDocumentReferences.date)),
        db.select().from(tcPatientFlags).where(eq(tcPatientFlags.patientId, patientId)),
        db.select().from(tcRiskAssessments).where(eq(tcRiskAssessments.patientId, patientId)).orderBy(desc(tcRiskAssessments.date)),
        db.select().from(tcClaims).where(eq(tcClaims.patientId, patientId)).orderBy(desc(tcClaims.createdDate)),
        db.select().from(tcCarePlanNotes).where(eq(tcCarePlanNotes.patientId, patientId)).orderBy(desc(tcCarePlanNotes.noteDate)),
        db.select({
          id: patientFlagAssignments.id,
          patientId: patientFlagAssignments.patientId,
          flagDefinitionId: patientFlagAssignments.flagDefinitionId,
          source: patientFlagAssignments.source,
          flagName: patientFlagDefinitions.name,
          flagColor: patientFlagDefinitions.color,
        }).from(patientFlagAssignments)
          .innerJoin(patientFlagDefinitions, eq(patientFlagAssignments.flagDefinitionId, patientFlagDefinitions.id))
          .where(eq(patientFlagAssignments.patientId, patientId)),
        db.select().from(patientImmunizations).where(eq(patientImmunizations.patientId, patientId)).orderBy(desc(patientImmunizations.createdAt)),
        db.select().from(patientLabResults).where(eq(patientLabResults.patientId, patientId)).orderBy(desc(patientLabResults.createdAt)),
        db.select().from(patientScreenings).where(eq(patientScreenings.patientId, patientId)).orderBy(desc(patientScreenings.createdAt)),
        storage.getPatientCareTeamMembers(patientId),
      ]);

      const carePlansWithItems = await Promise.all(
        plans.map(async (plan) => {
          const items = await storage.getCarePlanItems(plan.id);
          return { ...plan, items };
        })
      );

      let timeLogs: any[] = [];
      if (patient.thoroughcareId) {
        try {
          timeLogs = await db.select().from(tcStaffTimeLogs)
            .where(eq(tcStaffTimeLogs.patientTcId, patient.thoroughcareId))
            .orderBy(desc(tcStaffTimeLogs.logDate));
        } catch (err) {}
      }

      res.json({
        success: true,
        patient,
        conditions,
        medications,
        allergies,
        vitals,
        insurance,
        enrollments,
        carePlans: carePlansWithItems,
        procedures,
        encounters,
        timeLogs,
        careTeams: careTeamsData,
        appointments: appointmentsData,
        clinicalImpressions: clinicalImpressionsData,
        documents: documentsData,
        flags: flagsData,
        flagAssignments: flagAssignmentsData,
        riskAssessments: riskAssessmentsData,
        tcClaims: tcClaimsData,
        carePlanNotes: carePlanNotesData,
        immunizations: immunizationsData,
        labResults: labResultsData,
        screenings: screeningsData,
        careTeamMembers: careTeamMembersData,
      });
    } catch (error: any) {
      console.error("Error fetching patient detail:", error);
      res.status(500).json({ success: false, message: "Failed to fetch patient details" });
    }
  });

  app.post("/api/admin/practices/:practiceId/patients/bulk-reassign", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.practiceId);
      const { patientIds, careManagerId, careManagerName } = req.body;
      if (!Array.isArray(patientIds) || patientIds.length === 0) {
        return res.status(400).json({ success: false, message: "No patients selected" });
      }
      let updated = 0;
      for (const pid of patientIds) {
        const patient = await storage.getPatient(pid);
        if (patient && patient.practiceId === practiceId) {
          await db.update(patients)
            .set({
              assignedCareManagerId: careManagerId || null,
              careManagerName: careManagerName || null,
              updatedAt: new Date(),
            })
            .where(eq(patients.id, pid));
          updated++;
        }
      }
      res.json({ success: true, updated });
    } catch (error: any) {
      console.error("Error bulk reassigning patients:", error);
      res.status(500).json({ success: false, message: "Failed to reassign patients" });
    }
  });

  app.get("/api/admin/snapshots", adminAuth, requirePermission(Permission.VIEW_SNAPSHOTS), async (req, res) => {
    try {
      const { practiceId, programType, month, year } = req.query;
      const snapshots = await storage.getProgramSnapshots(
        practiceId ? parseInt(practiceId as string) : undefined,
        programType as string | undefined,
        month as string | undefined,
        year ? parseInt(year as string) : undefined
      );
      res.json({ success: true, snapshots });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to load snapshots" });
    }
  });

  app.get("/api/admin/inquiries", adminAuth, requirePermission(Permission.VIEW_INQUIRIES), async (req, res) => {
    try {
      const contactInquiries = await storage.getContactInquiries();
      const nightInquiries = await storage.getNightCoverageInquiries();
      const canViewReferrals = hasPermission(req.adminUser!.role, Permission.VIEW_REFERRALS);
      const woundReferrals = canViewReferrals ? await storage.getWoundCareReferrals() : [];
      res.json({ success: true, contactInquiries, nightInquiries, woundReferrals });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to load inquiries" });
    }
  });

  app.get("/api/admin/tc/status", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (_req, res) => {
    try {
      const syncStatus = getSyncStatus();
      res.json({ success: true, ...syncStatus });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to get sync status" });
    }
  });

  app.post("/api/admin/tc/sync", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (req, res) => {
    try {
      const { month, year } = req.body || {};
      res.json({ success: true, message: "Sync started" });
      runFullSync(month, year).catch((err) => {
        console.error("[TC Sync] Background sync error:", err);
      });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to start sync" });
    }
  });

  app.post("/api/admin/tc/sync-historical", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (req, res) => {
    try {
      const { months } = req.body || {};
      const totalMonths = Math.min(Math.max(months || 24, 1), 36);
      res.json({ success: true, message: `Historical sync started (${totalMonths} months)` });
      runHistoricalSync(totalMonths).catch((err) => {
        console.error("[TC Historical Sync] Background sync error:", err);
      });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to start historical sync" });
    }
  });

  app.post("/api/admin/tc/sync-revenue", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (req, res) => {
    try {
      const { month, year } = req.body || {};
      res.json({ success: true, message: "Revenue sync started" });
      runRevenueSync(month, year).catch((err) => {
        console.error("[TC Revenue Sync] Background error:", err);
      });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to start revenue sync" });
    }
  });

  app.post("/api/admin/tc/sync-revenue-historical", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (req, res) => {
    try {
      const { months } = req.body || {};
      const totalMonths = Math.min(Math.max(months || 24, 1), 36);
      res.json({ success: true, message: `Historical revenue sync started (${totalMonths} months)` });
      runHistoricalRevenueSync(totalMonths).catch((err) => {
        console.error("[TC Historical Revenue Sync] Background error:", err);
      });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to start historical revenue sync" });
    }
  });

  app.get("/api/admin/tc/test", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (_req, res) => {
    try {
      const result = await testConnection();
      res.json(result);
    } catch (error) {
      res.status(500).json({ success: false, message: "Connection test failed" });
    }
  });

  app.post("/api/admin/tc/sync-patient/:patientId", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (req, res) => {
    try {
      const patientId = parseInt(req.params.patientId);
      if (isNaN(patientId)) {
        return res.status(400).json({ error: "Invalid patient ID" });
      }
      const result = await syncSinglePatient(patientId);
      res.json(result);
    } catch (error: any) {
      console.error("[Admin] Patient sync error:", error);
      res.status(500).json({ error: "Patient sync failed" });
    }
  });

  app.post("/api/admin/tc/sync-bulk-patients", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (req, res) => {
    try {
      const { practiceId } = req.body || {};
      const pid = practiceId ? parseInt(practiceId) : undefined;
      const progress = getBulkSyncProgress();
      if (progress.status === "running") {
        return res.status(409).json({ error: "A bulk sync is already in progress", progress });
      }
      res.json({ success: true, message: "Bulk patient sync started" });
      runBulkPatientSync(pid).catch((err) => {
        console.error("[Bulk Sync] Background error:", err);
      });
    } catch (error: any) {
      res.status(500).json({ error: "Failed to start bulk patient sync" });
    }
  });

  app.get("/api/admin/tc/bulk-sync-status", adminAuth, async (_req, res) => {
    res.json(getBulkSyncProgress());
  });

  app.post("/api/admin/tc/resync-affected", adminAuth, requirePermission(Permission.TRIGGER_SYNC), async (req, res) => {
    try {
      const progress = getResyncAffectedProgress();
      if (progress.status === "running") {
        return res.status(409).json({ error: "Resync already in progress" });
      }
      const lookbackHours = parseInt(req.body.lookbackHours) || 6;
      runResyncAffectedPatients(lookbackHours).catch((err) => {
        console.error("[Resync Affected] Background error:", err);
      });
      res.json({ started: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/admin/tc/resync-affected-status", adminAuth, async (_req, res) => {
    res.json(getResyncAffectedProgress());
  });

  app.get("/api/admin/tc/sample-enrollments", adminAuth, requirePermission(Permission.VIEW_TC_SAMPLES), async (_req, res) => {
    try {
      const { fetchEnrollments } = await import("./thoroughcare-client");
      const enrollments = await fetchEnrollments(undefined, { _count: "10" });
      const samples = enrollments.slice(0, 10).map((e: any) => ({
        id: e.id,
        status: e.status,
        type: e.type,
        patient: e.patient,
        period: e.period,
        managingOrganization: e.managingOrganization,
        allKeys: Object.keys(e),
      }));
      res.json({ success: true, samples });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  app.get("/api/admin/billing-codes", adminAuth, async (req, res) => {
    try {
      const year = req.query.year ? parseInt(req.query.year as string) : undefined;
      const codes = await storage.getCptBillingCodes(year);
      res.json({ success: true, codes });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to load billing codes" });
    }
  });

  app.post("/api/admin/billing-codes", adminAuth, async (req, res) => {
    try {
      const schema = z.object({
        code: z.string().min(1),
        description: z.string().min(1),
        program: z.string().min(1),
        rateCents: z.number().int().min(0),
        effectiveYear: z.number().int().min(2020).max(2050),
        state: z.string().default("MS"),
        isActive: z.number().default(1),
      });
      const validated = schema.parse(req.body);
      const billingCode = await storage.createCptBillingCode(validated);
      res.json({ success: true, code: billingCode });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid billing code data", errors: error.errors });
      }
      res.status(500).json({ success: false, message: "Failed to create billing code" });
    }
  });

  app.put("/api/admin/billing-codes/:id", adminAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const schema = z.object({
        code: z.string().min(1).optional(),
        description: z.string().min(1).optional(),
        program: z.string().min(1).optional(),
        rateCents: z.number().int().min(0).optional(),
        effectiveYear: z.number().int().min(2020).max(2050).optional(),
        state: z.string().optional(),
        isActive: z.number().optional(),
      });
      const validated = schema.parse(req.body);
      const updated = await storage.updateCptBillingCode(id, validated);
      if (!updated) {
        return res.status(404).json({ success: false, message: "Billing code not found" });
      }
      res.json({ success: true, code: updated });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid data", errors: error.errors });
      }
      res.status(500).json({ success: false, message: "Failed to update billing code" });
    }
  });

  app.delete("/api/admin/billing-codes/:id", adminAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteCptBillingCode(id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to delete billing code" });
    }
  });

  // ============================================================
  // Invoice Rate Routes
  // ============================================================

  app.get("/api/admin/invoice-rates/:practiceId/:year", adminAuth, async (req, res) => {
    try {
      const practiceId = parseInt(req.params.practiceId);
      const year = parseInt(req.params.year);
      const rates = await storage.initInvoiceRatesForPractice(practiceId, year);
      res.json({ success: true, rates });
    } catch (error) {
      console.error("Error loading invoice rates:", error);
      res.status(500).json({ success: false, message: "Failed to load invoice rates" });
    }
  });

  app.put("/api/admin/invoice-rates", adminAuth, async (req, res) => {
    try {
      const { practiceId, cptCode, program, description, claimRateCents, invoiceRateCents, effectiveYear } = req.body;
      if (!cptCode || !effectiveYear || !practiceId) {
        return res.status(400).json({ success: false, message: "Practice ID, CPT code and year are required" });
      }
      const updated = await storage.upsertInvoiceRate({
        practiceId,
        cptCode,
        program,
        description,
        claimRateCents,
        invoiceRateCents,
        effectiveYear,
      });
      res.json({ success: true, rate: updated });
    } catch (error) {
      console.error("Error updating invoice rate:", error);
      res.status(500).json({ success: false, message: "Failed to update invoice rate" });
    }
  });

  // ============================================================
  // Invoice Routes
  // ============================================================

  app.post("/api/admin/invoices/generate", adminAuth, async (req, res) => {
    try {
      const { month, year } = req.body;
      if (!month || !year) {
        return res.status(400).json({ success: false, message: "Month and year are required" });
      }
      const generated = await storage.generateInvoices(month, parseInt(year));
      res.json({ success: true, invoices: generated, count: generated.length });
    } catch (error) {
      console.error("Invoice generation error:", error);
      res.status(500).json({ success: false, message: "Failed to generate invoices" });
    }
  });

  app.get("/api/admin/invoices", adminAuth, async (req, res) => {
    try {
      const status = req.query.status as string | undefined;
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const invoiceList = await storage.listInvoices(status, practiceId);
      res.json({ success: true, invoices: invoiceList });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to list invoices" });
    }
  });

  app.get("/api/admin/invoices/:id", adminAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const invoice = await storage.getInvoice(id);
      if (!invoice) {
        return res.status(404).json({ success: false, message: "Invoice not found" });
      }
      const lineItems = await storage.getInvoiceLineItems(id);
      res.json({ success: true, invoice, lineItems });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to load invoice" });
    }
  });

  app.put("/api/admin/invoices/:id/status", adminAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { status, notes } = req.body;
      if (!status) {
        return res.status(400).json({ success: false, message: "Status is required" });
      }
      const userId = req.adminUser?.id || 0;
      const updated = await storage.updateInvoiceStatus(id, status, userId, notes);
      if (!updated) {
        return res.status(404).json({ success: false, message: "Invoice not found" });
      }
      res.json({ success: true, invoice: updated });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to update invoice status" });
    }
  });

  app.delete("/api/admin/invoices/:id", adminAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteInvoice(id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to delete invoice" });
    }
  });

  app.get("/api/admin/staffing", adminAuth, async (req, res) => {
    try {
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const department = req.query.department as string | undefined;
      if (!month || !year) {
        return res.status(400).json({ success: false, message: "month and year are required" });
      }
      const data = await storage.getStaffingReport(month, year, practiceId, department);
      res.json({ success: true, data });
    } catch (error) {
      console.error("Staffing report error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch staffing report" });
    }
  });

  app.get("/api/admin/staff-revenue", adminAuth, async (req, res) => {
    try {
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const department = req.query.department as string | undefined;
      if (!month || !year) {
        return res.status(400).json({ success: false, message: "month and year are required" });
      }
      const data = await storage.getStaffRevenueReport(month, year, practiceId, department);
      res.json({ success: true, data });
    } catch (error) {
      console.error("Staff revenue report error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch staff revenue report" });
    }
  });

  app.get("/api/admin/staff-billing-analysis", adminAuth, async (req, res) => {
    try {
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      if (!month || !year) {
        return res.status(400).json({ success: false, message: "month and year are required" });
      }
      const { aggregateStaffBilling, calculatePatientBilling, CMS_BILLING_RULES } = await import("@shared/cms-billing-rules");
      const patientRows = await storage.getStaffPatientBillingData(month, year, practiceId);
      const staffBilling = aggregateStaffBilling(patientRows);

      const programSummary: Record<string, {
        totalMinutes: number;
        billableMinutes: number;
        unbilledMinutes: number;
        belowThresholdMinutes: number;
        patientCount: number;
        belowThresholdPatients: number;
        totalClaims: number;
        claimsByCode: Record<string, number>;
      }> = {};

      for (const row of patientRows) {
        const billing = calculatePatientBilling(row.programType, Number(row.totalMinutes));
        if (!programSummary[row.programType]) {
          programSummary[row.programType] = {
            totalMinutes: 0, billableMinutes: 0, unbilledMinutes: 0,
            belowThresholdMinutes: 0, patientCount: 0, belowThresholdPatients: 0,
            totalClaims: 0, claimsByCode: {},
          };
        }
        const ps = programSummary[row.programType];
        ps.totalMinutes += billing.totalMinutes;
        ps.billableMinutes += billing.billableMinutes;
        ps.unbilledMinutes += billing.unbilledMinutes;
        ps.patientCount += 1;
        ps.totalClaims += billing.totalClaimCount;
        if (billing.isBelowThreshold) {
          ps.belowThresholdMinutes += billing.totalMinutes;
          ps.belowThresholdPatients += 1;
        }
        for (const claim of billing.claims) {
          ps.claimsByCode[claim.cptCode] = (ps.claimsByCode[claim.cptCode] || 0) + claim.count;
        }
      }

      res.json({
        success: true,
        data: {
          staffBilling,
          programSummary,
          billingRules: CMS_BILLING_RULES,
        },
      });
    } catch (error) {
      console.error("Staff billing analysis error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch billing analysis" });
    }
  });

  app.get("/api/admin/new-enrollments", adminAuth, async (req: Request, res: Response) => {
    try {
      const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      const practiceIdParam = req.query.practiceId as string | undefined;
      const departmentParam = req.query.department as string | undefined;

      if (!month || !year) {
        return res.status(400).json({ success: false, message: "month and year required" });
      }

      const monthIdx = MONTHS.indexOf(month);
      let prevMonth: string;
      let prevYear: number;
      if (monthIdx === 0) {
        prevMonth = "DEC";
        prevYear = year - 1;
      } else {
        prevMonth = MONTHS[monthIdx - 1];
        prevYear = year;
      }

      const allPractices = await db.select().from(practices);
      const lynkPractice = allPractices.find(p => p.name === "Lynk Health" || p.name?.includes("Lynk Demo"));
      const lynkId = lynkPractice?.id || 5;
      const practiceNameMap = new Map<number, string>();
      for (const p of allPractices) practiceNameMap.set(p.id, p.name);

      const currentSnaps = await db.select().from(programSnapshots)
        .where(and(
          eq(programSnapshots.month, month),
          eq(programSnapshots.year, year),
        ));
      const prevSnaps = await db.select().from(programSnapshots)
        .where(and(
          eq(programSnapshots.month, prevMonth),
          eq(programSnapshots.year, prevYear),
        ));

      const prevMap = new Map<string, number>();
      for (const s of prevSnaps) {
        if (s.practiceId === lynkId) continue;
        const key = `${s.practiceId}|${s.programType}|${s.department || ""}`;
        prevMap.set(key, s.patientsEnrolled || 0);
      }

      type EnrollmentDelta = {
        practiceId: number;
        practiceName: string;
        programType: string;
        department: string | null;
        currentEnrolled: number;
        previousEnrolled: number;
        newEnrollments: number;
      };

      const deltas: EnrollmentDelta[] = [];
      let totalNew = 0;

      for (const s of currentSnaps) {
        if (s.practiceId === lynkId) continue;
        if (practiceIdParam && String(s.practiceId) !== practiceIdParam) continue;
        if (departmentParam && s.department !== departmentParam) continue;
        if (!departmentParam && s.department) continue;
        const key = `${s.practiceId}|${s.programType}|${s.department || ""}`;
        const prev = prevMap.get(key) || 0;
        const current = s.patientsEnrolled || 0;
        const diff = Math.max(0, current - prev);
        if (diff > 0 || current > 0) {
          deltas.push({
            practiceId: s.practiceId,
            practiceName: practiceNameMap.get(s.practiceId) || "Unknown",
            programType: s.programType,
            department: s.department,
            currentEnrolled: current,
            previousEnrolled: prev,
            newEnrollments: diff,
          });
        }
        totalNew += diff;
      }

      const overrides = await db.select().from(staffRoleOverrides);
      const enrollmentSpecialist = overrides.find(o => o.overrideRole === "Enrollment Specialist");

      res.json({
        success: true,
        month,
        year,
        previousMonth: prevMonth,
        previousYear: prevYear,
        totalNewEnrollments: totalNew,
        enrollmentSpecialist: enrollmentSpecialist ? {
          staffTcId: enrollmentSpecialist.staffTcId,
          staffName: enrollmentSpecialist.staffName,
          role: enrollmentSpecialist.overrideRole,
        } : null,
        deltas: deltas.filter(d => !d.department).sort((a, b) => b.newEnrollments - a.newEnrollments),
        departmentDeltas: deltas.filter(d => d.department).sort((a, b) => b.newEnrollments - a.newEnrollments),
      });
    } catch (error) {
      console.error("New enrollments error:", error);
      res.status(500).json({ success: false, message: "Failed to calculate new enrollments" });
    }
  });

  app.get("/api/admin/staff-role-overrides", adminAuth, async (req: Request, res: Response) => {
    try {
      const overrides = await db.select().from(staffRoleOverrides);
      res.json({ success: true, overrides });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to fetch role overrides" });
    }
  });

  app.post("/api/admin/staff-role-overrides", adminAuth, async (req: Request, res: Response) => {
    try {
      const { staffTcId, staffName, overrideRole } = req.body;
      if (!staffTcId || !staffName || !overrideRole) {
        return res.status(400).json({ success: false, message: "staffTcId, staffName, and overrideRole are required" });
      }
      const existing = await db.select().from(staffRoleOverrides).where(eq(staffRoleOverrides.staffTcId, staffTcId));
      if (existing.length > 0) {
        await db.update(staffRoleOverrides).set({ overrideRole, staffName }).where(eq(staffRoleOverrides.staffTcId, staffTcId));
      } else {
        await db.insert(staffRoleOverrides).values({ staffTcId, staffName, overrideRole });
      }
      await db.update(tcStaffTimeLogs).set({ staffRole: overrideRole }).where(eq(tcStaffTimeLogs.staffTcId, staffTcId));
      res.json({ success: true });
    } catch (error) {
      console.error("Staff role override error:", error);
      res.status(500).json({ success: false, message: "Failed to save role override" });
    }
  });

  app.delete("/api/admin/staff-role-overrides/:staffTcId", adminAuth, async (req: Request, res: Response) => {
    try {
      const { staffTcId } = req.params;
      await db.delete(staffRoleOverrides).where(eq(staffRoleOverrides.staffTcId, staffTcId));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ success: false, message: "Failed to delete role override" });
    }
  });

  // V-06 FIX: Use secure upload with magic byte validation instead of basic multer
  app.post("/api/admin/era/upload", adminAuth, secureUpload.single("file"), validateFileContent, async (req: Request, res: Response) => {
    try {
      const file = (req as any).file;
      if (!file) {
        return res.status(400).json({ success: false, message: "No file uploaded" });
      }
      const { practiceId, month, year, department } = req.body;
      if (!practiceId || !month || !year) {
        return res.status(400).json({ success: false, message: "practiceId, month, and year are required" });
      }

      const isPdf = file.originalname.toLowerCase().endsWith(".pdf") || file.mimetype === "application/pdf";
      let content: string;
      let fileFormat: "835" | "pdf_eob" = "835";

      if (isPdf) {
        const { PDFParse } = await import("pdf-parse");
        const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
        const pdfData = await parser.getText();
        content = pdfData.text || "";
        console.log(`[ERA Upload] PDF text extracted: ${content.length} chars, first 500: ${content.substring(0, 500)}`);
        if (!content || content.trim().length < 10) {
          console.log("[ERA Upload] WARNING: Very little text extracted from PDF - may be scanned/image-based");
        }
        fileFormat = is835Content(content) ? "835" : "pdf_eob";
      } else {
        content = file.buffer.toString("utf-8");
        fileFormat = is835Content(content) ? "835" : "pdf_eob";
      }

      console.log(`[ERA Upload] Detected format: ${fileFormat} for file: ${file.originalname}`);
      let result = fileFormat === "835" ? parse835(content) : parsePdfEob(content);

      const textExtractionFailed = isPdf && result.claims.length === 0 && fileFormat === "pdf_eob";
      if (textExtractionFailed) {
        console.log(`[ERA Upload] Text-based parsing found 0 claims. Falling back to AI-powered OCR...`);
        result = await parseEobWithOcr(file.buffer);
        fileFormat = "pdf_eob";
      }

      const [uploadRecord] = await db.insert(eraUploads).values({
        practiceId: parseInt(practiceId),
        department: department || null,
        month: month.toUpperCase(),
        year: parseInt(year),
        filename: file.originalname,
        status: result.errors.length > 0 ? "parse_errors" : "processed",
        totalClaims: result.totalClaims,
        totalPaidCents: result.totalPaidCents,
        totalBilledCents: result.totalBilledCents,
        totalAdjustmentCents: result.totalAdjustmentCents,
        matchedClaims: 0,
        unmatchedClaims: 0,
        uploadedBy: req.adminUser?.id || null,
        rawContent: encryptField(content),
        parseErrors: result.errors.length > 0 ? JSON.stringify(result.errors) : null,
      }).returning();

      let matchedCount = 0;
      let unmatchedCount = 0;

      for (const claim of result.claims) {
        const programType = mapCptToProgram(claim.cptCode);

        let systemRevenueCents: number | null = null;
        let varianceCents: number | null = null;
        let matchStatus = "unmatched";

        if (programType) {
          const billingCodes = await storage.getCptBillingCodes(parseInt(year));
          const matchingCode = billingCodes.find(c => c.code === claim.cptCode && c.isActive);
          if (matchingCode) {
            systemRevenueCents = matchingCode.rateCents * claim.units;
            varianceCents = claim.paidCents - systemRevenueCents;
            matchStatus = "matched";
            matchedCount++;
          } else {
            unmatchedCount++;
          }
        } else {
          unmatchedCount++;
        }

        await db.insert(eraLineItems).values({
          uploadId: uploadRecord.id,
          claimId: claim.claimId,
          patientName: claim.patientName,
          payerClaimId: claim.payerClaimId,
          serviceDate: claim.serviceDate,
          cptCode: claim.cptCode,
          modifier: claim.modifier,
          units: claim.units,
          billedCents: claim.billedCents,
          paidCents: claim.paidCents,
          allowedCents: claim.allowedCents,
          adjustmentCents: claim.adjustmentCents,
          adjustmentReason: claim.adjustmentReason,
          programType: programType || "UNKNOWN",
          matchStatus,
          systemRevenueCents,
          varianceCents,
          notes: null,
        });
      }


      await db.update(eraUploads)
        .set({ matchedClaims: matchedCount, unmatchedClaims: unmatchedCount })
        .where(eq(eraUploads.id, uploadRecord.id));

      res.json({
        success: true,
        upload: { ...uploadRecord, matchedClaims: matchedCount, unmatchedClaims: unmatchedCount },
        summary: {
          totalClaims: result.totalClaims,
          totalLineItems: result.claims.length,
          totalPaid: result.totalPaidCents / 100,
          totalBilled: result.totalBilledCents / 100,
          totalAdjustments: result.totalAdjustmentCents / 100,
          matched: matchedCount,
          unmatched: unmatchedCount,
          payerName: result.payerName,
          payeeName: result.payeeName,
          errors: result.errors,
          warnings: result.warnings || [],
          fileFormat,
        },
      });
    } catch (error: any) {
      console.error("ERA upload error:", error);
      res.status(500).json({ success: false, message: "Failed to process ERA file" });
    }
  });

  app.get("/api/admin/era/uploads", adminAuth, async (req: Request, res: Response) => {
    try {
      const { practiceId, month, year } = req.query;
      let query = db.select({
        id: eraUploads.id,
        practiceId: eraUploads.practiceId,
        department: eraUploads.department,
        month: eraUploads.month,
        year: eraUploads.year,
        filename: eraUploads.filename,
        status: eraUploads.status,
        totalClaims: eraUploads.totalClaims,
        totalPaidCents: eraUploads.totalPaidCents,
        totalBilledCents: eraUploads.totalBilledCents,
        totalAdjustmentCents: eraUploads.totalAdjustmentCents,
        matchedClaims: eraUploads.matchedClaims,
        unmatchedClaims: eraUploads.unmatchedClaims,
        uploadedAt: eraUploads.uploadedAt,
      }).from(eraUploads).orderBy(desc(eraUploads.uploadedAt));

      const conditions: any[] = [];
      if (practiceId) conditions.push(eq(eraUploads.practiceId, parseInt(practiceId as string)));
      if (month) conditions.push(eq(eraUploads.month, (month as string).toUpperCase()));
      if (year) conditions.push(eq(eraUploads.year, parseInt(year as string)));

      const results = conditions.length > 0
        ? await query.where(and(...conditions))
        : await query;

      res.json({ success: true, uploads: results });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  app.get("/api/admin/era/uploads/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const [upload] = await db.select().from(eraUploads).where(eq(eraUploads.id, id));
      if (!upload) {
        return res.status(404).json({ success: false, message: "Upload not found" });
      }
      const lineItems = await db.select().from(eraLineItems).where(eq(eraLineItems.uploadId, id));

      res.json({ success: true, upload: { ...upload, rawContent: undefined }, lineItems });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  app.get("/api/admin/era/reconciliation", adminAuth, async (req: Request, res: Response) => {
    try {
      const { practiceId, month, year } = req.query;
      if (!month || !year) {
        return res.status(400).json({ success: false, message: "month and year are required" });
      }

      const conditions: any[] = [
        eq(eraLineItems.matchStatus, "matched"),
      ];

      const uploadConditions: any[] = [
        eq(eraUploads.month, (month as string).toUpperCase()),
        eq(eraUploads.year, parseInt(year as string)),
      ];
      if (practiceId) uploadConditions.push(eq(eraUploads.practiceId, parseInt(practiceId as string)));

      const uploads = await db.select({ id: eraUploads.id }).from(eraUploads).where(and(...uploadConditions));
      const uploadIds = uploads.map(u => u.id);

      if (uploadIds.length === 0) {
        return res.json({
          success: true,
          summary: { totalPaid: 0, totalSystemRevenue: 0, totalVariance: 0, lineCount: 0 },
          discrepancies: [],
        });
      }

      const allLineItems = await db.select().from(eraLineItems)
        .where(sql`${eraLineItems.uploadId} IN (${sql.join(uploadIds.map(id => sql`${id}`), sql`, `)})`);

      const matched = allLineItems.filter(li => li.matchStatus === "matched");
      const discrepancies = matched.filter(li => li.varianceCents !== null && li.varianceCents !== 0);

      const totalPaid = matched.reduce((s, li) => s + (li.paidCents || 0), 0);
      const totalSystemRevenue = matched.reduce((s, li) => s + (li.systemRevenueCents || 0), 0);
      const totalVariance = totalPaid - totalSystemRevenue;

      res.json({
        success: true,
        summary: {
          totalPaid: totalPaid / 100,
          totalSystemRevenue: totalSystemRevenue / 100,
          totalVariance: totalVariance / 100,
          lineCount: matched.length,
          discrepancyCount: discrepancies.length,
        },
        discrepancies: discrepancies.map(d => ({
          ...d,
          paidDollars: (d.paidCents || 0) / 100,
          systemRevenueDollars: (d.systemRevenueCents || 0) / 100,
          varianceDollars: (d.varianceCents || 0) / 100,
        })),
      });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  app.delete("/api/admin/era/uploads/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await db.delete(eraLineItems).where(eq(eraLineItems.uploadId, id));
      await db.delete(eraUploads).where(eq(eraUploads.id, id));
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  // ---------------------------------------------------------------
  // AMBIENT AI -- Call Sessions & CareCo Import
  // ---------------------------------------------------------------

  // Get service configuration status
  app.get("/api/admin/ambient/config", adminAuth, requirePermission(Permission.VIEW_CALLS), async (_req, res) => {
    res.json({
      success: true,
      transcriptionAvailable: isTranscriptionConfigured(),
      soapGenerationAvailable: isSoapGenerationConfigured(),
    });
  });

  // Import a single call session with transcript + SOAP note from CareCo
  app.post("/api/admin/calls/import", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const schema = z.object({
        patientReference: z.string().optional(),
        practiceId: z.number().optional(),
        programType: z.string().optional(),
        callDate: z.string().optional(),
        durationMinutes: z.number().optional(),
        transcript: z.string().optional(),
        subjective: z.string().optional(),
        objective: z.string().optional(),
        assessment: z.string().optional(),
        plan: z.string().optional(),
      });
      const validated = schema.parse(req.body);

      const callDate = validated.callDate ? new Date(validated.callDate) : new Date();
      const durationSeconds = validated.durationMinutes ? validated.durationMinutes * 60 : null;

      const session = await storage.createCallSession({
        clinicianId: req.adminUser!.id,
        practiceId: validated.practiceId || null,
        patientReference: validated.patientReference || null,
        programType: validated.programType || null,
        callStartedAt: callDate,
        callEndedAt: durationSeconds ? new Date(callDate.getTime() + durationSeconds * 1000) : null,
        durationSeconds,
        status: "review",
      });

      let createdTranscript = null;
      let createdSoapNote = null;

      if (validated.transcript?.trim()) {
        createdTranscript = await storage.createTranscript({
          callSessionId: session.id,
          content: validated.transcript,
          segments: null,
          provider: "careco",
          languageCode: "en-US",
          confidenceScore: null,
        });
      }

      const hasSoap = validated.subjective || validated.objective || validated.assessment || validated.plan;
      if (hasSoap) {
        createdSoapNote = await storage.createSoapNote({
          callSessionId: session.id,
          subjective: validated.subjective || "",
          objective: validated.objective || "",
          assessment: validated.assessment || "",
          plan: validated.plan || "",
          status: "draft",
          aiModel: "careco",
          aiConfidence: null,
        });
      }

      let timeEntry = null;
      if (validated.durationMinutes && validated.programType) {
        const dateStr = callDate.toISOString().split("T")[0];
        timeEntry = await storage.createTimeEntry({
          callSessionId: session.id,
          clinicianId: req.adminUser!.id,
          practiceId: validated.practiceId || null,
          programType: validated.programType,
          date: dateStr,
          durationMinutes: validated.durationMinutes,
          notes: null,
        });
      }

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.CALL_SESSION_CREATED,
        resourceType: "call_session",
        resourceId: String(session.id),
        outcome: "success",
        phiAccessed: true,
        details: {
          source: "careco_import",
          hasTranscript: !!createdTranscript,
          hasSoapNote: !!createdSoapNote,
          hasTimeEntry: !!timeEntry,
          programType: validated.programType,
        },
      }));

      res.json({ success: true, session, transcript: createdTranscript, soapNote: createdSoapNote, timeEntry });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid import data", errors: error.errors });
      }
      console.error("Import call error:", error);
      res.status(500).json({ success: false, message: "Failed to import call" });
    }
  });

  // PDF upload -- extract text from PDF for bulk import
  const pdfUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
  app.post("/api/admin/calls/parse-pdf", adminAuth, requirePermission(Permission.MANAGE_CALLS), pdfUpload.single("file"), async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: "No file uploaded" });
      }
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: new Uint8Array(req.file.buffer), verbosity: 0 });
      await (parser as any).load({ data: new Uint8Array(req.file.buffer) });
      const data = await parser.getText();
      const text = data.text || "";
      const pageCount = data.total || 0;
      console.log(`[PDF Parse] Extracted ${text.length} chars from ${pageCount} pages`);
      res.json({ success: true, text, pageCount, fileName: req.file.originalname });
    } catch (error: any) {
      console.error("[PDF Parse] Error:", error);
      res.status(500).json({ success: false, message: "Failed to parse PDF file" });
    }
  });

  // Bulk import -- array of CareCo records
  app.post("/api/admin/calls/import-bulk", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const schema = z.object({
        records: z.array(z.object({
          patientReference: z.string().optional(),
          practiceId: z.number().optional(),
          programType: z.string().optional(),
          callDate: z.string().optional(),
          durationMinutes: z.number().optional(),
          transcript: z.string().optional(),
          subjective: z.string().optional(),
          objective: z.string().optional(),
          assessment: z.string().optional(),
          plan: z.string().optional(),
        })).min(1).max(100),
      });
      const { records } = schema.parse(req.body);

      const results: { index: number; sessionId: number; success: boolean; error?: string }[] = [];

      for (let i = 0; i < records.length; i++) {
        try {
          const rec = records[i];
          const callDate = rec.callDate ? new Date(rec.callDate) : new Date();
          const durationSeconds = rec.durationMinutes ? rec.durationMinutes * 60 : null;

          const session = await storage.createCallSession({
            clinicianId: req.adminUser!.id,
            practiceId: rec.practiceId || null,
            patientReference: rec.patientReference || null,
            programType: rec.programType || null,
            callStartedAt: callDate,
            callEndedAt: durationSeconds ? new Date(callDate.getTime() + durationSeconds * 1000) : null,
            durationSeconds,
            status: "review",
          });

          if (rec.transcript?.trim()) {
            await storage.createTranscript({
              callSessionId: session.id,
              content: rec.transcript,
              segments: null,
              provider: "careco",
              languageCode: "en-US",
              confidenceScore: null,
            });
          }

          const hasSoap = rec.subjective || rec.objective || rec.assessment || rec.plan;
          if (hasSoap) {
            await storage.createSoapNote({
              callSessionId: session.id,
              subjective: rec.subjective || "",
              objective: rec.objective || "",
              assessment: rec.assessment || "",
              plan: rec.plan || "",
              status: "draft",
              aiModel: "careco",
              aiConfidence: null,
            });
          }

          if (rec.durationMinutes && rec.programType) {
            await storage.createTimeEntry({
              callSessionId: session.id,
              clinicianId: req.adminUser!.id,
              practiceId: rec.practiceId || null,
              programType: rec.programType,
              date: callDate.toISOString().split("T")[0],
              durationMinutes: rec.durationMinutes,
              notes: null,
            });
          }

          results.push({ index: i, sessionId: session.id, success: true });
        } catch (err: any) {
          results.push({ index: i, sessionId: 0, success: false, error: err.message || "Failed" });
        }
      }

      const imported = results.filter((r) => r.success).length;
      const failed = results.filter((r) => !r.success).length;

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.CALL_SESSION_CREATED,
        resourceType: "call_session",
        outcome: "success",
        phiAccessed: true,
        details: { source: "careco_bulk_import", total: records.length, imported, failed },
      }));

      res.json({ success: true, imported, failed, total: records.length, results });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid bulk import data", errors: error.errors });
      }
      console.error("Bulk import error:", error);
      res.status(500).json({ success: false, message: "Failed to process bulk import" });
    }
  });

  // List call sessions (enriched with clinician/practice names and processing status)
  app.get("/api/admin/calls", adminAuth, requirePermission(Permission.VIEW_CALLS), async (req, res) => {
    try {
      const filters: any = {};
      if (req.query.clinicianId) filters.clinicianId = parseInt(req.query.clinicianId as string);
      if (req.query.practiceId) filters.practiceId = parseInt(req.query.practiceId as string);
      if (req.query.programType) filters.programType = req.query.programType;
      if (req.query.status) filters.status = req.query.status;

      const sessions = await storage.getCallSessions(filters);

      const allAdmins = await db.select({ id: adminUsers.id, name: adminUsers.name, email: adminUsers.email }).from(adminUsers);
      const allPractices = await db.select({ id: practices.id, name: practices.name }).from(practices);
      const adminMap = new Map(allAdmins.map(a => [a.id, a]));
      const practiceMap = new Map(allPractices.map(p => [p.id, p.name]));

      const allTranscripts = await db.select({ callSessionId: transcripts.callSessionId, id: transcripts.id }).from(transcripts);
      const allSoapNotes = await db.select({ callSessionId: soapNotes.callSessionId, id: soapNotes.id, status: soapNotes.status }).from(soapNotes);
      const transcriptMap = new Map(allTranscripts.map(t => [t.callSessionId, true]));
      const soapMap = new Map(allSoapNotes.map(s => [s.callSessionId, s.status]));

      const enriched = sessions.map(s => {
        const admin = adminMap.get(s.clinicianId);
        const hasTranscript = transcriptMap.has(s.id);
        const soapStatus = soapMap.get(s.id);
        let processingStatus = "No recording";
        if (soapStatus === "signed") processingStatus = "Notes";
        else if (soapStatus) processingStatus = "Notes";
        else if (hasTranscript) processingStatus = "Transcript";
        else if (s.status === "recording") processingStatus = "Live";
        else if (s.durationSeconds && s.durationSeconds > 0) processingStatus = "No recording";

        return {
          ...s,
          clinicianName: admin?.name || "Unknown",
          clinicianEmail: admin?.email || "",
          practiceName: s.practiceId ? (practiceMap.get(s.practiceId) || "Unknown") : null,
          hasTranscript,
          soapStatus: soapStatus || null,
          processingStatus,
        };
      });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.PHI_READ,
        resourceType: "call_session",
        outcome: "success",
        phiAccessed: true,
        details: { count: sessions.length, filters },
      }));

      res.json({ success: true, sessions: enriched });
    } catch (error) {
      console.error("List call sessions error:", error);
      res.status(500).json({ success: false, message: "Failed to load call sessions" });
    }
  });

  // Create a new call session (start recording)
  app.post("/api/admin/calls", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const schema = z.object({
        patientReference: z.string().optional(),
        practiceId: z.number().optional(),
        programType: z.string().optional(),
      });
      const validated = schema.parse(req.body);

      const session = await storage.createCallSession({
        clinicianId: req.adminUser!.id,
        practiceId: validated.practiceId || null,
        patientReference: validated.patientReference || null,
        programType: validated.programType || null,
        callStartedAt: new Date(),
        status: "recording",
      });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.CALL_SESSION_CREATED,
        resourceType: "call_session",
        resourceId: String(session.id),
        outcome: "success",
        phiAccessed: true,
        details: { programType: validated.programType },
      }));

      res.json({ success: true, session });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid call session data", errors: error.errors });
      }
      console.error("Create call session error:", error);
      res.status(500).json({ success: false, message: "Failed to create call session" });
    }
  });

  // Get a single call session with transcript and SOAP note
  app.get("/api/admin/calls/:id", adminAuth, requirePermission(Permission.VIEW_CALLS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = await storage.getCallSession(id);
      if (!session) {
        return res.status(404).json({ success: false, message: "Call session not found" });
      }

      const transcript = await storage.getTranscriptByCallSession(id);
      const soapNote = await storage.getSoapNoteByCallSession(id);

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.PHI_READ,
        resourceType: "call_session",
        resourceId: String(id),
        outcome: "success",
        phiAccessed: true,
      }));

      res.json({ success: true, session, transcript, soapNote });
    } catch (error) {
      console.error("Get call session error:", error);
      res.status(500).json({ success: false, message: "Failed to load call session" });
    }
  });

  // End a call session
  app.put("/api/admin/calls/:id/end", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = await storage.getCallSession(id);
      if (!session) {
        return res.status(404).json({ success: false, message: "Call session not found" });
      }

      const callEndedAt = new Date();
      const durationSeconds = Math.round((callEndedAt.getTime() - new Date(session.callStartedAt).getTime()) / 1000);

      await storage.updateCallSession(id, { callEndedAt, durationSeconds, status: "transcribing" });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.CALL_SESSION_ENDED,
        resourceType: "call_session",
        resourceId: String(id),
        outcome: "success",
        phiAccessed: true,
        details: { durationSeconds },
      }));

      res.json({ success: true, durationSeconds });
    } catch (error) {
      console.error("End call session error:", error);
      res.status(500).json({ success: false, message: "Failed to end call session" });
    }
  });

  // Upload audio and transcribe
  const transcribeUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
  app.post("/api/admin/calls/:id/transcribe", adminAuth, requirePermission(Permission.MANAGE_CALLS), transcribeUpload.single("audio"), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = await storage.getCallSession(id);
      if (!session) {
        return res.status(404).json({ success: false, message: "Call session not found" });
      }

      const contentType = req.headers["content-type"] || "";

      if (contentType.includes("application/json")) {
        const { text } = z.object({ text: z.string().min(1) }).parse(req.body);
        const result = transcribeManual(text);

        const transcript = await storage.createTranscript({
          callSessionId: id,
          content: result.content,
          segments: JSON.stringify(result.segments),
          provider: result.provider,
          languageCode: result.languageCode,
          confidenceScore: String(result.confidenceScore),
        });

        await storage.updateCallSession(id, { status: "generating" });

        await writeAuditLog(auditFromRequest(req, {
          action: AuditAction.CALL_TRANSCRIBED,
          resourceType: "transcript",
          resourceId: String(transcript.id),
          outcome: "success",
          phiAccessed: true,
          details: { provider: "manual", callSessionId: id },
        }));

        res.json({ success: true, transcript });
      } else {
        const audioBuffer = req.file?.buffer;
        if (!audioBuffer || audioBuffer.length === 0) {
          return res.status(400).json({ success: false, message: "No audio data received. Send audio as FormData with field name 'audio'." });
        }

        const mimeType = req.file?.mimetype || "audio/webm";
        const result = await transcribeAudio(audioBuffer, mimeType);

        const transcript = await storage.createTranscript({
          callSessionId: id,
          content: result.content,
          segments: JSON.stringify(result.segments),
          provider: result.provider,
          languageCode: result.languageCode,
          confidenceScore: String(result.confidenceScore),
        });

        await storage.updateCallSession(id, { status: "generating" });

        await writeAuditLog(auditFromRequest(req, {
          action: AuditAction.CALL_TRANSCRIBED,
          resourceType: "transcript",
          resourceId: String(transcript.id),
          outcome: "success",
          phiAccessed: true,
          details: { provider: result.provider, callSessionId: id, confidence: result.confidenceScore },
        }));

        res.json({ success: true, transcript });
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: "Invalid transcription data", errors: error.errors });
      }
      console.error("Transcribe error:", error);
      res.status(500).json({ success: false, message: "Transcription failed" });
    }
  });

  // Generate SOAP note from transcript
  app.post("/api/admin/calls/:id/generate-soap", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = await storage.getCallSession(id);
      if (!session) return res.status(404).json({ success: false, message: "Call session not found" });

      const transcript = await storage.getTranscriptByCallSession(id);
      if (!transcript) return res.status(400).json({ success: false, message: "No transcript found. Transcribe the call first." });

      let soapResult;
      if (isSoapGenerationConfigured()) {
        soapResult = await generateSoapNote(transcript.content, session.programType || undefined);
      } else {
        soapResult = createBlankSoapNote();
      }

      const soapNote = await storage.createSoapNote({
        callSessionId: id,
        subjective: soapResult.subjective,
        objective: soapResult.objective,
        assessment: soapResult.assessment,
        plan: soapResult.plan,
        status: "draft",
        aiModel: soapResult.aiModel,
        aiConfidence: soapResult.aiConfidence,
      });

      await storage.updateCallSession(id, { status: "review" });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.SOAP_NOTE_GENERATED,
        resourceType: "soap_note",
        resourceId: String(soapNote.id),
        outcome: "success",
        phiAccessed: true,
        details: { callSessionId: id, aiModel: soapResult.aiModel },
      }));

      res.json({ success: true, soapNote });
    } catch (error: any) {
      console.error("SOAP generation error:", error);
      res.status(500).json({ success: false, message: "SOAP note generation failed" });
    }
  });

  // Update SOAP note (clinician edits)
  app.put("/api/admin/calls/:id/soap", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const callId = parseInt(req.params.id);
      const schema = z.object({ subjective: z.string(), objective: z.string(), assessment: z.string(), plan: z.string() });
      const validated = schema.parse(req.body);

      const soapNote = await storage.getSoapNoteByCallSession(callId);
      if (!soapNote) return res.status(404).json({ success: false, message: "SOAP note not found" });

      await storage.updateSoapNote(soapNote.id, {
        subjective: validated.subjective, objective: validated.objective,
        assessment: validated.assessment, plan: validated.plan,
        status: "reviewed", reviewedBy: req.adminUser!.id, reviewedAt: new Date(),
      });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.SOAP_NOTE_UPDATED,
        resourceType: "soap_note",
        resourceId: String(soapNote.id),
        outcome: "success",
        phiAccessed: true,
        details: { callSessionId: callId },
      }));

      res.json({ success: true });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: "Invalid SOAP note data", errors: error.errors });
      console.error("Update SOAP note error:", error);
      res.status(500).json({ success: false, message: "Failed to update SOAP note" });
    }
  });

  // Sign SOAP note (finalize)
  app.put("/api/admin/calls/:id/sign", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const callId = parseInt(req.params.id);
      const soapNote = await storage.getSoapNoteByCallSession(callId);
      if (!soapNote) return res.status(404).json({ success: false, message: "SOAP note not found" });

      await storage.updateSoapNote(soapNote.id, { status: "signed", signedBy: req.adminUser!.id, signedAt: new Date() });
      await storage.updateCallSession(callId, { status: "signed" });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.SOAP_NOTE_SIGNED,
        resourceType: "soap_note",
        resourceId: String(soapNote.id),
        outcome: "success",
        phiAccessed: true,
        details: { callSessionId: callId, signedBy: req.adminUser!.email },
      }));

      res.json({ success: true });
    } catch (error) {
      console.error("Sign SOAP note error:", error);
      res.status(500).json({ success: false, message: "Failed to sign SOAP note" });
    }
  });

  // Get single call session with transcript
  app.get("/api/admin/calls/:id", adminAuth, requirePermission(Permission.VIEW_CALLS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = await storage.getCallSession(id);
      if (!session) return res.status(404).json({ success: false, message: "Call session not found" });

      const userRole = req.adminUser!.role;
      if (userRole !== "super_admin" && userRole !== "admin" && session.practiceId) {
        const assigned = await isUserAssignedToPractice(req.adminUser!.id, session.practiceId);
        if (!assigned) return res.status(403).json({ success: false, message: "Not authorized for this practice" });
      }

      const transcript = await storage.getTranscriptByCallSession(id);
      res.json({ success: true, session, transcript });
    } catch (error: any) {
      console.error("Get call session error:", error);
      res.status(500).json({ success: false, message: "Internal server error" });
    }
  });

  // Generate enhanced encounter summary (billing, risk flags, tasks, care plan)
  app.post("/api/admin/calls/:id/generate-summary", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = await storage.getCallSession(id);
      if (!session) return res.status(404).json({ success: false, message: "Call session not found" });

      const userRole = req.adminUser!.role;
      if (userRole !== "super_admin" && userRole !== "admin" && session.practiceId) {
        const assigned = await isUserAssignedToPractice(req.adminUser!.id, session.practiceId);
        if (!assigned) return res.status(403).json({ success: false, message: "Not authorized for this practice" });
      }

      const transcript = await storage.getTranscriptByCallSession(id);
      if (!transcript) return res.status(400).json({ success: false, message: "No transcript found. Transcribe the call first." });

      const callDurationMinutes = session.durationSeconds ? Math.round(session.durationSeconds / 60) : 0;

      const summary = await generateEncounterSummary(
        transcript.content,
        session.programType || undefined,
        0,
        callDurationMinutes,
      );

      await storage.updateCallSession(id, {
        aiSummary: JSON.stringify({ clinicalSummary: summary.clinicalSummary, timeLog: summary.timeLog, carePlanUpdates: summary.carePlanUpdates }),
        billingIndicators: JSON.stringify(summary.billingIndicators),
        riskFlags: JSON.stringify(summary.riskFlags),
        followupTasks: JSON.stringify(summary.followupTasks),
        carePlanUpdates: JSON.stringify(summary.carePlanUpdates),
        billableMinutes: summary.timeLog.billableMinutes,
        status: "review",
      } as any);

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.SOAP_NOTE_GENERATED,
        resourceType: "encounter_summary",
        resourceId: String(id),
        outcome: "success",
        phiAccessed: true,
        details: { callSessionId: id, aiModel: summary.aiModel, riskFlagCount: summary.riskFlags.details.length },
      }));

      res.json({ success: true, summary });
    } catch (error: any) {
      console.error("Encounter summary generation error:", error);
      res.status(500).json({ success: false, message: "Summary generation failed" });
    }
  });

  // Approve encounter (RN review)
  app.put("/api/admin/calls/:id/approve", adminAuth, requirePermission(Permission.MANAGE_CALLS), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = await storage.getCallSession(id);
      if (!session) return res.status(404).json({ success: false, message: "Call session not found" });

      const userRole = req.adminUser!.role;
      if (userRole !== "super_admin" && userRole !== "admin" && session.practiceId) {
        const assigned = await isUserAssignedToPractice(req.adminUser!.id, session.practiceId);
        if (!assigned) return res.status(403).json({ success: false, message: "Not authorized for this practice" });
      }

      const { edits } = req.body || {};

      await storage.updateCallSession(id, {
        rnApproved: 1,
        rnApprovedAt: new Date(),
        rnApprovedBy: req.adminUser!.id,
        rnEdits: edits ? JSON.stringify(edits) : null,
        status: "signed",
      } as any);

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.SOAP_NOTE_SIGNED,
        resourceType: "encounter_approval",
        resourceId: String(id),
        outcome: "success",
        phiAccessed: true,
        details: { callSessionId: id, approvedBy: req.adminUser!.email, hasEdits: !!edits },
      }));

      res.json({ success: true });
    } catch (error: any) {
      console.error("Encounter approval error:", error);
      res.status(500).json({ success: false, message: "Failed to approve encounter" });
    }
  });

  // Upload audio file and create call session with transcription
  const audioUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
  app.post("/api/admin/calls/upload-audio", adminAuth, requirePermission(Permission.MANAGE_CALLS), audioUpload.single("audio"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ success: false, message: "No audio file uploaded" });

      const { patientId, patientReference, practiceId, programType } = req.body;

      if (practiceId) {
        const userRole = req.adminUser!.role;
        if (userRole !== "super_admin" && userRole !== "admin") {
          const assigned = await isUserAssignedToPractice(req.adminUser!.id, parseInt(practiceId));
          if (!assigned) return res.status(403).json({ success: false, message: "Not authorized for this practice" });
        }
      }

      const session = await storage.createCallSession({
        clinicianId: req.adminUser!.id,
        patientId: patientId ? parseInt(patientId) : null,
        patientReference: patientReference || null,
        practiceId: practiceId ? parseInt(practiceId) : null,
        programType: programType || null,
        callStartedAt: new Date(),
        status: "transcribing",
      } as any);

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.CALL_SESSION_CREATED,
        resourceType: "call_session",
        resourceId: String(session.id),
        outcome: "success",
        phiAccessed: true,
        details: { source: "audio_upload", fileSize: req.file.size },
      }));

      try {
        const transcriptionResult = await transcribeAudio(req.file.buffer, req.file.mimetype);

        const transcript = await storage.createTranscript({
          callSessionId: session.id,
          content: transcriptionResult.content,
          segments: JSON.stringify(transcriptionResult.segments),
          provider: transcriptionResult.provider,
          languageCode: transcriptionResult.languageCode,
          confidenceScore: String(transcriptionResult.confidenceScore),
        });

        let durationSeconds = 0;
        const lastSegEnd = transcriptionResult.segments.length > 0
          ? transcriptionResult.segments[transcriptionResult.segments.length - 1].end
          : 0;
        if (lastSegEnd > 0) {
          durationSeconds = Math.ceil(lastSegEnd);
        } else {
          const wordCount = transcriptionResult.content.split(/\s+/).filter(Boolean).length;
          durationSeconds = Math.max(Math.ceil(wordCount / 2.5), 60);
        }

        await storage.updateCallSession(session.id, {
          status: "generating",
          callEndedAt: new Date(),
          durationSeconds,
        } as any);

        await writeAuditLog(auditFromRequest(req, {
          action: AuditAction.CALL_TRANSCRIBED,
          resourceType: "transcript",
          resourceId: String(transcript.id),
          outcome: "success",
          phiAccessed: true,
          details: { provider: transcriptionResult.provider, confidence: transcriptionResult.confidenceScore },
        }));

        res.json({ success: true, session: { ...session, status: "generating", durationSeconds }, transcript });
      } catch (transcribeError: any) {
        await storage.updateCallSession(session.id, { status: "failed" } as any);
        throw transcribeError;
      }
    } catch (error: any) {
      console.error("Audio upload error:", error);
      res.status(500).json({ success: false, message: "Audio upload and transcription failed" });
    }
  });

  // Get encounter config status
  app.get("/api/admin/ambient/encounter-config", adminAuth, requirePermission(Permission.VIEW_CALLS), async (_req, res) => {
    res.json({
      success: true,
      transcriptionAvailable: isTranscriptionConfigured(),
      soapGenerationAvailable: isSoapGenerationConfigured(),
      encounterSummarizationAvailable: isEncounterSummarizationConfigured(),
    });
  });

  // ---------------------------------------------------------------
  // AMBIENT AI -- Time Tracking
  // ---------------------------------------------------------------

  app.get("/api/admin/tc-time-logs", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const month = (req.query.month as string || "").toUpperCase();
      const year = parseInt(req.query.year as string) || new Date().getFullYear();
      const staffName = req.query.staffName as string | undefined;
      const programType = req.query.programType as string | undefined;
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;

      const conditions: any[] = [];
      if (month) conditions.push(eq(tcStaffTimeLogs.month, month));
      conditions.push(eq(tcStaffTimeLogs.year, year));
      if (staffName) conditions.push(eq(tcStaffTimeLogs.staffName, staffName));
      if (programType) conditions.push(eq(tcStaffTimeLogs.programType, programType));
      if (practiceId) conditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const staffSummary = await db.select({
        staffName: tcStaffTimeLogs.staffName,
        staffRole: tcStaffTimeLogs.staffRole,
        totalMinutes: sql<number>`COALESCE(SUM(minutes), 0)`,
        entryCount: sql<number>`COUNT(*)`,
        programTypes: sql<string>`STRING_AGG(DISTINCT program_type, ',')`,
        departments: sql<string>`STRING_AGG(DISTINCT department, ',')`,
      })
        .from(tcStaffTimeLogs)
        .where(whereClause)
        .groupBy(tcStaffTimeLogs.staffName, tcStaffTimeLogs.staffRole)
        .orderBy(sql`SUM(minutes) DESC`);

      const [countResult] = await db.select({ count: sql<number>`count(*)` })
        .from(tcStaffTimeLogs)
        .where(whereClause);
      const totalCount = Number(countResult.count);

      const totalMinutes = await db.select({ sum: sql<number>`COALESCE(SUM(minutes), 0)` })
        .from(tcStaffTimeLogs)
        .where(whereClause);

      res.json({
        success: true,
        staffSummary: staffSummary.map(s => ({
          staffName: s.staffName,
          staffRole: s.staffRole,
          totalMinutes: Number(s.totalMinutes),
          entryCount: Number(s.entryCount),
          programTypes: (s.programTypes || "").split(",").filter(Boolean),
          departments: (s.departments || "").split(",").filter(Boolean),
        })),
        totalCount,
        totalMinutes: Number(totalMinutes[0].sum),
        uniqueStaff: staffSummary.length,
      });
    } catch (error) {
      console.error("TC time logs error:", error);
      res.status(500).json({ success: false, message: "Failed to load time logs" });
    }
  });

  app.get("/api/admin/tc-time-logs/staff", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const month = (req.query.month as string || "").toUpperCase();
      const year = parseInt(req.query.year as string) || new Date().getFullYear();
      const staffName = req.query.staffName as string;
      const programType = req.query.programType as string | undefined;

      if (!staffName) return res.status(400).json({ success: false, message: "staffName required" });

      const conditions: any[] = [
        eq(tcStaffTimeLogs.month, month),
        eq(tcStaffTimeLogs.year, year),
        eq(tcStaffTimeLogs.staffName, staffName),
      ];
      if (programType) conditions.push(eq(tcStaffTimeLogs.programType, programType));

      const logs = await db.select({
        id: tcStaffTimeLogs.id,
        programType: tcStaffTimeLogs.programType,
        minutes: tcStaffTimeLogs.minutes,
        logDate: tcStaffTimeLogs.logDate,
        department: tcStaffTimeLogs.department,
      })
        .from(tcStaffTimeLogs)
        .where(and(...conditions))
        .orderBy(sql`${tcStaffTimeLogs.logDate} DESC`);

      res.json({ success: true, logs });
    } catch (error) {
      console.error("TC staff time logs error:", error);
      res.status(500).json({ success: false, message: "Failed to load staff logs" });
    }
  });

  app.get("/api/admin/time-entries", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const filters: any = {};
      if (req.query.clinicianId) filters.clinicianId = parseInt(req.query.clinicianId as string);
      if (req.query.practiceId) filters.practiceId = parseInt(req.query.practiceId as string);
      if (req.query.programType) filters.programType = req.query.programType;
      if (req.query.date) filters.date = req.query.date;
      const entries = await storage.getTimeEntries(filters);
      res.json({ success: true, entries });
    } catch (error) {
      console.error("List time entries error:", error);
      res.status(500).json({ success: false, message: "Failed to load time entries" });
    }
  });

  app.post("/api/admin/time-entries", adminAuth, requirePermission(Permission.MANAGE_TIME_ENTRIES), async (req, res) => {
    try {
      const schema = z.object({
        callSessionId: z.number().optional(),
        practiceId: z.number().optional(),
        programType: z.string().min(1),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        durationMinutes: z.number().min(1).max(480),
        notes: z.string().optional(),
      });
      const validated = schema.parse(req.body);

      const entry = await storage.createTimeEntry({
        ...validated,
        callSessionId: validated.callSessionId || null,
        practiceId: validated.practiceId || null,
        clinicianId: req.adminUser!.id,
        notes: validated.notes || null,
      });

      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.TIME_ENTRY_CREATED,
        resourceType: "time_entry",
        resourceId: String(entry.id),
        outcome: "success",
        details: { programType: validated.programType, minutes: validated.durationMinutes, date: validated.date },
      }));

      res.json({ success: true, entry });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: "Invalid time entry data", errors: error.errors });
      console.error("Create time entry error:", error);
      res.status(500).json({ success: false, message: "Failed to create time entry" });
    }
  });

  app.delete("/api/admin/time-entries/:id", adminAuth, requirePermission(Permission.MANAGE_TIME_ENTRIES), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteTimeEntry(id);
      await writeAuditLog(auditFromRequest(req, {
        action: AuditAction.TIME_ENTRY_DELETED,
        resourceType: "time_entry",
        resourceId: String(id),
        outcome: "success",
      }));
      res.json({ success: true });
    } catch (error) {
      console.error("Delete time entry error:", error);
      res.status(500).json({ success: false, message: "Failed to delete time entry" });
    }
  });

  app.get("/api/admin/staff-performance", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const month = req.query.month as string;
      const year = parseInt(req.query.year as string);
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;

      if (!month || !year) {
        return res.status(400).json({ success: false, message: "month and year are required" });
      }

      const conditions: any[] = [
        eq(tcStaffTimeLogs.month, month),
        eq(tcStaffTimeLogs.year, year),
      ];
      if (practiceId) conditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));

      const rows = await db.select({
        staffTcId: tcStaffTimeLogs.staffTcId,
        staffName: tcStaffTimeLogs.staffName,
        staffRole: tcStaffTimeLogs.staffRole,
        programType: tcStaffTimeLogs.programType,
        totalMinutes: sql<number>`COALESCE(SUM(${tcStaffTimeLogs.minutes}), 0)`.as("total_minutes"),
        uniquePatients: sql<number>`COUNT(DISTINCT ${tcStaffTimeLogs.patientTcId})`.as("unique_patients"),
        taskCount: sql<number>`COUNT(*)`.as("task_count"),
        activeDays: sql<number>`COUNT(DISTINCT ${tcStaffTimeLogs.logDate})`.as("active_days"),
      })
        .from(tcStaffTimeLogs)
        .where(and(...conditions))
        .groupBy(
          tcStaffTimeLogs.staffTcId,
          tcStaffTimeLogs.staffName,
          tcStaffTimeLogs.staffRole,
          tcStaffTimeLogs.programType
        );

      const staffMap: Record<string, any> = {};
      for (const row of rows) {
        const key = row.staffTcId || row.staffName || "unknown";
        if (!staffMap[key]) {
          staffMap[key] = {
            staffTcId: row.staffTcId,
            staffName: row.staffName || "Unknown",
            staffRole: row.staffRole,
            totalMinutes: 0,
            uniquePatients: 0,
            taskCount: 0,
            activeDays: 0,
            programs: {} as Record<string, { minutes: number; patients: number; tasks: number }>,
          };
        }
        const staff = staffMap[key];
        staff.totalMinutes += Number(row.totalMinutes);
        staff.uniquePatients += Number(row.uniquePatients);
        staff.taskCount += Number(row.taskCount);
        if (Number(row.activeDays) > staff.activeDays) staff.activeDays = Number(row.activeDays);
        staff.programs[row.programType] = {
          minutes: Number(row.totalMinutes),
          patients: Number(row.uniquePatients),
          tasks: Number(row.taskCount),
        };
      }

      const staffList = Object.values(staffMap)
        .map((s: any) => {
          const avgTimePerPatient = s.uniquePatients > 0 ? Math.round(s.totalMinutes / s.uniquePatients) : 0;
          const patientsScore = Math.min(100, Math.round((s.uniquePatients / 50) * 100));
          const timeScore = Math.min(100, Math.round((avgTimePerPatient / 30) * 100));
          const taskScore = Math.min(100, Math.round((s.taskCount / 100) * 100));
          const daysScore = Math.min(100, Math.round((s.activeDays / 22) * 100));
          const combinedScore = Math.round((patientsScore + timeScore + taskScore + daysScore) / 4);
          return { ...s, avgTimePerPatient, combinedScore, patientsScore, timeScore, taskScore, daysScore };
        })
        .sort((a: any, b: any) => b.combinedScore - a.combinedScore);

      res.json({ success: true, staff: staffList });
    } catch (error) {
      console.error("Staff performance error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch staff performance" });
    }
  });

  app.get("/api/admin/time-entries/report", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const entries = await storage.getTimeEntries({
        clinicianId: req.query.clinicianId ? parseInt(req.query.clinicianId as string) : undefined,
        practiceId: req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined,
        programType: req.query.programType as string | undefined,
      });

      const byProgram: Record<string, { totalMinutes: number; count: number }> = {};
      const byDate: Record<string, { totalMinutes: number; count: number }> = {};

      for (const entry of entries) {
        if (!byProgram[entry.programType]) byProgram[entry.programType] = { totalMinutes: 0, count: 0 };
        byProgram[entry.programType].totalMinutes += entry.durationMinutes;
        byProgram[entry.programType].count++;

        if (!byDate[entry.date]) byDate[entry.date] = { totalMinutes: 0, count: 0 };
        byDate[entry.date].totalMinutes += entry.durationMinutes;
        byDate[entry.date].count++;
      }

      const totalMinutes = entries.reduce((sum, e) => sum + e.durationMinutes, 0);

      res.json({ success: true, totalMinutes, totalEntries: entries.length, byProgram, byDate });
    } catch (error) {
      console.error("Time report error:", error);
      res.status(500).json({ success: false, message: "Failed to generate time report" });
    }
  });

  // ============================================================
  // Time Gap Worklist
  // ============================================================

  app.get("/api/admin/time-gaps", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const { month, practiceId, programType } = req.query;
      const { CMS_BILLING_RULES } = await import("@shared/cms-billing-rules");
      const { decryptField } = await import("./encryption");

      // Load CPT claim rates (Medicare)
      const cptRateRows = await db.execute(sql`
        SELECT code, rate_cents FROM cpt_billing_codes WHERE effective_year = 2026 AND is_active = 1
      `);
      const cptRates: Record<string, number> = {};
      for (const r of cptRateRows.rows as any[]) {
        cptRates[r.code] = Number(r.rate_cents);
      }

      // Load practice billing settings: Lynk revenue = claimRate × (claimRateTier / 100)
      const practiceRows = await db.execute(sql`
        SELECT id, billing_mode, claim_rate_tier FROM practices
      `);
      const practiceBilling: Record<number, { billingMode: string; claimRateTier: number }> = {};
      for (const r of practiceRows.rows as any[]) {
        practiceBilling[Number(r.id)] = {
          billingMode: r.billing_mode || "allowable_claim_rate",
          claimRateTier: Number(r.claim_rate_tier) || 60,
        };
      }
      function getLynkRevenue(practiceId: number, claimRateCents: number): number {
        const p = practiceBilling[practiceId];
        const pct = p ? p.claimRateTier : 60;
        return Math.round(claimRateCents * pct / 100);
      }

      // Determine month range
      let monthStr: string;
      if (month && typeof month === "string" && /^\d{4}-\d{2}$/.test(month)) {
        monthStr = month;
      } else {
        const now = new Date();
        monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      }
      // Parse month string "2026-03" into abbreviated name + year for tc_staff_time_logs
      const [year, mon] = monthStr.split("-").map(Number);
      const MONTH_ABBRS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const monthAbbr = MONTH_ABBRS[mon - 1];

      // Helper: compute all billing tier thresholds for a program
      function computeThresholds(program: string): Array<{ minutes: number; code: string }> {
        const rules = CMS_BILLING_RULES[program?.toUpperCase()];
        if (!rules || rules.billingType !== "time_based") return [];
        const thresholds: Array<{ minutes: number; code: string }> = [];
        for (const tier of rules.tiers) {
          if (!tier.isAddOn) {
            thresholds.push({ minutes: tier.minuteThreshold, code: tier.code });
          } else {
            const maxInstances = tier.maxPerMonth !== null ? tier.maxPerMonth : 5;
            for (let i = 0; i < maxInstances; i++) {
              thresholds.push({
                minutes: tier.minuteThreshold + i * tier.incrementMinutes,
                code: tier.code,
              });
            }
          }
        }
        return thresholds.sort((a, b) => a.minutes - b.minutes);
      }

      const practiceFilter = practiceId ? sql`AND p.practice_id = ${parseInt(practiceId as string)}` : sql``;
      const programFilter = programType ? sql`AND UPPER(tl.program_type) = ${(programType as string).toUpperCase()}` : sql``;

      const rows = await db.execute(sql`
        WITH cm_stats AS (
          SELECT
            patient_tc_id,
            staff_name,
            SUM(minutes) AS total_minutes
          FROM tc_staff_time_logs
          WHERE month = ${monthAbbr}
            AND year = ${year}
            AND staff_role = 'Care Manager'
            AND patient_tc_id IS NOT NULL
            AND staff_name IS NOT NULL
          GROUP BY patient_tc_id, staff_name
        ),
        cm_lookup AS (
          SELECT DISTINCT ON (patient_tc_id)
            patient_tc_id,
            staff_name AS care_manager_name
          FROM cm_stats
          ORDER BY patient_tc_id, total_minutes DESC
        )
        SELECT
          p.id                                                   AS "patientId",
          tl.program_type                                        AS "programType",
          COALESCE(SUM(tl.minutes), 0)                          AS "minutesLogged",
          COUNT(*)                                               AS "entryCount",
          MAX(tl.log_date)                                       AS "lastLogDate",
          p.first_name                                           AS "firstName",
          p.last_name                                            AS "lastName",
          p.practice_id                                          AS "practiceId",
          COALESCE(cm.care_manager_name, p.care_manager_name)   AS "careManagerName",
          pr.name                                                AS "practiceName"
        FROM tc_staff_time_logs tl
        JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
        LEFT JOIN practices pr ON pr.id = p.practice_id
        LEFT JOIN cm_lookup cm ON cm.patient_tc_id = tl.patient_tc_id
        WHERE tl.month = ${monthAbbr}
          AND tl.year = ${year}
          AND tl.patient_tc_id IS NOT NULL
          ${practiceFilter}
          ${programFilter}
        GROUP BY p.id, tl.program_type, p.first_name, p.last_name,
                 p.practice_id, p.care_manager_name, pr.name, cm.care_manager_name
        HAVING COALESCE(SUM(tl.minutes), 0) > 0
        ORDER BY "minutesLogged" DESC
      `);

      const data = (rows.rows as any[]).map((row) => {
        const minutes = Number(row.minutesLogged);
        const program = (row.programType || "").toUpperCase();
        const thresholds = computeThresholds(program);

        let nextTierMinutes: number | null = null;
        let minutesToNextTier: number | null = null;
        let nextTierCode: string | null = null;
        let currentTierCode: string | null = null;
        let isComplete = false;

        if (thresholds.length > 0) {
          const next = thresholds.find((t) => t.minutes > minutes);
          if (!next) {
            isComplete = true;
          } else {
            nextTierMinutes = next.minutes;
            minutesToNextTier = next.minutes - minutes;
            nextTierCode = next.code;
          }
          const hit = [...thresholds].reverse().find((t) => t.minutes <= minutes);
          if (hit) currentTierCode = hit.code;
        }

        // Billing value: sum rates for all thresholds reached (Medicare claim rates)
        let currentBilledValueCents = 0;
        let currentLynkRevenueCents = 0;
        const pId = Number(row.practiceId);
        for (const t of thresholds) {
          if (t.minutes <= minutes && cptRates[t.code] !== undefined) {
            const claimCents = cptRates[t.code];
            currentBilledValueCents += claimCents;
            currentLynkRevenueCents += getLynkRevenue(pId, claimCents);
          }
        }
        const nextTierClaimCents = nextTierCode && cptRates[nextTierCode] !== undefined
          ? cptRates[nextTierCode] : null;
        const nextTierValueCents = nextTierClaimCents;
        const nextTierLynkRevenueCents = nextTierClaimCents !== null
          ? getLynkRevenue(pId, nextTierClaimCents) : null;

        let firstName = "";
        let lastName = "";
        try { firstName = row.firstName ? decryptField(row.firstName) : ""; } catch {}
        try { lastName = row.lastName ? decryptField(row.lastName) : ""; } catch {}

        return {
          patientId: Number(row.patientId),
          patientName: lastName && firstName ? `${lastName}, ${firstName}` : lastName || firstName || `Patient #${row.patientId}`,
          programType: row.programType,
          practiceId: Number(row.practiceId),
          practiceName: row.practiceName || "Unknown Practice",
          careManagerName: row.careManagerName || null,
          minutesLogged: minutes,
          entryCount: Number(row.entryCount),
          lastLogDate: row.lastLogDate,
          nextTierMinutes,
          minutesToNextTier,
          nextTierCode,
          currentTierCode,
          isComplete,
          currentBilledValueCents,
          nextTierValueCents,
          currentLynkRevenueCents,
          nextTierLynkRevenueCents,
        };
      });

      res.json({ success: true, data, month: monthStr });
    } catch (error: any) {
      console.error("Time gaps error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch time gaps" });
    }
  });

  // Individual time log entries for a patient+program+month (used by Time Gap Worklist expand)
  app.get("/api/admin/time-gaps/entries", adminAuth, requirePermission(Permission.VIEW_TIME_ENTRIES), async (req, res) => {
    try {
      const { patientId, month, programType } = req.query;
      if (!patientId || !month) return res.status(400).json({ success: false, message: "patientId and month required" });

      const [year, mon] = (month as string).split("-").map(Number);
      const MONTH_ABBRS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const monthAbbr = MONTH_ABBRS[mon - 1];

      const programFilter = programType ? sql`AND UPPER(tl.program_type) = ${(programType as string).toUpperCase()}` : sql``;

      const rows = await db.execute(sql`
        SELECT
          tl.staff_name   AS "staffName",
          tl.staff_role   AS "staffRole",
          tl.program_type AS "programType",
          tl.minutes      AS "minutes",
          tl.log_date     AS "logDate",
          tl.description  AS "description"
        FROM tc_staff_time_logs tl
        JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
        WHERE p.id = ${parseInt(patientId as string)}
          AND tl.month = ${monthAbbr}
          AND tl.year = ${year}
          ${programFilter}
        ORDER BY tl.log_date ASC, tl.minutes DESC
      `);

      res.json({ success: true, entries: rows.rows });
    } catch (error: any) {
      console.error("Time gap entries error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch entries" });
    }
  });

  // Care Manager Performance Analytics
  app.get("/api/admin/analytics/care-managers", adminAuth, async (req, res) => {
    try {
      const { month, practiceId } = req.query;
      const { CMS_BILLING_RULES } = await import("@shared/cms-billing-rules");

      let monthStr: string;
      if (month && typeof month === "string" && /^\d{4}-\d{2}$/.test(month)) {
        monthStr = month;
      } else {
        const now = new Date();
        monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      }
      const [year, mon] = monthStr.split("-").map(Number);
      const MONTH_ABBRS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const monthAbbr = MONTH_ABBRS[mon - 1];

      // CPT rates
      const cptRateRows = await db.execute(sql`
        SELECT code, rate_cents FROM cpt_billing_codes WHERE effective_year = 2026 AND is_active = 1
      `);
      const cptRates: Record<string, number> = {};
      for (const r of cptRateRows.rows as any[]) cptRates[r.code] = Number(r.rate_cents);

      // Practice billing settings
      const practiceRows = await db.execute(sql`SELECT id, claim_rate_tier FROM practices`);
      const practiceTier: Record<number, number> = {};
      for (const r of practiceRows.rows as any[]) practiceTier[Number(r.id)] = Number(r.claim_rate_tier) || 60;

      function getLynk(pId: number, cents: number) { return Math.round(cents * (practiceTier[pId] ?? 60) / 100); }

      // Thresholds helper
      function computeThresholds(program: string): Array<{ minutes: number; code: string }> {
        const rules = CMS_BILLING_RULES[program?.toUpperCase()];
        if (!rules || rules.billingType !== "time_based") return [];
        const out: Array<{ minutes: number; code: string }> = [];
        for (const tier of rules.tiers) {
          if (!tier.isAddOn) {
            out.push({ minutes: tier.minuteThreshold, code: tier.code });
          } else {
            const max = tier.maxPerMonth !== null ? tier.maxPerMonth : 5;
            for (let i = 0; i < max; i++) out.push({ minutes: tier.minuteThreshold + i * tier.incrementMinutes, code: tier.code });
          }
        }
        return out;
      }

      // Fetch patient-program entries grouped per patient+program+careManager
      const practiceFilter = practiceId && practiceId !== "all"
        ? sql`AND p.practice_id = ${parseInt(practiceId as string)}`
        : sql``;

      const rows = await db.execute(sql`
        WITH cm_stats AS (
          SELECT
            patient_tc_id,
            staff_name,
            SUM(minutes) AS total_minutes
          FROM tc_staff_time_logs
          WHERE month = ${monthAbbr}
            AND year = ${year}
            AND staff_role = 'Care Manager'
            AND patient_tc_id IS NOT NULL
            AND staff_name IS NOT NULL
          GROUP BY patient_tc_id, staff_name
        ),
        cm_lookup AS (
          SELECT DISTINCT ON (patient_tc_id)
            patient_tc_id,
            staff_name AS care_manager_name
          FROM cm_stats
          ORDER BY patient_tc_id, total_minutes DESC
        )
        SELECT
          p.id                                                    AS "patientId",
          p.practice_id                                           AS "practiceId",
          UPPER(tl.program_type)                                  AS "programType",
          COALESCE(cm.care_manager_name, p.care_manager_name, '') AS "careManagerName",
          SUM(tl.minutes)                                         AS "totalMinutes"
        FROM tc_staff_time_logs tl
        JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
        LEFT JOIN cm_lookup cm ON cm.patient_tc_id = tl.patient_tc_id
        WHERE tl.month = ${monthAbbr}
          AND tl.year = ${year}
          AND tl.patient_tc_id IS NOT NULL
          ${practiceFilter}
        GROUP BY p.id, p.practice_id, UPPER(tl.program_type),
                 COALESCE(cm.care_manager_name, p.care_manager_name, '')
      `);

      // Aggregate by care manager
      type CMStats = {
        patients: Set<number>;
        programEntries: number;
        totalMinutes: number;
        critical: number;
        warning: number;
        complete: number;
        capturedLynkCents: number;
        atRiskLynkCents: number;
        capturedMedicareCents: number;
      };
      const byManager = new Map<string, CMStats>();

      for (const row of rows.rows as any[]) {
        const name: string = row.careManagerName || "Unassigned";
        const minutes = Number(row.totalMinutes) || 0;
        const pId = Number(row.practiceId);
        const thresholds = computeThresholds(row.programType);

        let currentBilledCents = 0;
        let currentLynkCents = 0;
        let currentTierIdx = -1;
        for (let i = 0; i < thresholds.length; i++) {
          if (thresholds[i].minutes <= minutes && cptRates[thresholds[i].code] !== undefined) {
            const c = cptRates[thresholds[i].code];
            currentBilledCents += c;
            currentLynkCents += getLynk(pId, c);
            currentTierIdx = i;
          }
        }
        const nextThreshold = thresholds[currentTierIdx + 1];
        const isComplete = thresholds.length > 0 && currentTierIdx >= thresholds.length - 1;
        const minutesToNext = nextThreshold ? nextThreshold.minutes - minutes : null;
        const nextLynkCents = nextThreshold && cptRates[nextThreshold.code]
          ? getLynk(pId, cptRates[nextThreshold.code]) : null;

        if (!byManager.has(name)) byManager.set(name, { patients: new Set(), programEntries: 0, totalMinutes: 0, critical: 0, warning: 0, complete: 0, capturedLynkCents: 0, atRiskLynkCents: 0, capturedMedicareCents: 0 });
        const s = byManager.get(name)!;
        s.patients.add(Number(row.patientId));
        s.programEntries++;
        s.totalMinutes += minutes;
        s.capturedLynkCents += currentLynkCents;
        s.capturedMedicareCents += currentBilledCents;
        if (isComplete) s.complete++;
        else if (minutesToNext !== null && minutesToNext <= 5) s.critical++;
        else if (minutesToNext !== null && minutesToNext <= 15) s.warning++;
        if (!isComplete && nextLynkCents && minutesToNext !== null && minutesToNext <= 15) {
          s.atRiskLynkCents += nextLynkCents;
        }
      }

      // ── Population Health Queries ──────────────────────────────────────────
      // cm_map CTE: maps patient.id -> care_manager_name derived from time logs (same
      // derivation as the billing query, so names always match byManager keys).
      // Reused as a sub-CTE in all 5 population health queries below.

      // Query A: care gap task closure
      const cgRows = await db.execute(sql`
        WITH cm_agg AS (
          SELECT p.id AS patient_id, tl.staff_name,
                 SUM(tl.minutes) AS total_minutes
          FROM tc_staff_time_logs tl
          JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
          WHERE tl.month = ${monthAbbr} AND tl.year = ${year}
            AND tl.staff_role = 'Care Manager'
            AND tl.patient_tc_id IS NOT NULL AND tl.staff_name IS NOT NULL
          GROUP BY p.id, tl.staff_name
        ),
        cm_map AS (
          SELECT DISTINCT ON (patient_id) patient_id, staff_name AS care_manager_name
          FROM cm_agg ORDER BY patient_id, total_minutes DESC
        )
        SELECT
          m.care_manager_name                                          AS "cmName",
          COUNT(*) FILTER (WHERE ct.status = 'completed')::int        AS "completedGaps",
          COUNT(*)::int                                                AS "totalGaps"
        FROM clinical_tasks ct
        JOIN cm_map m ON m.patient_id = ct.patient_id
        WHERE ct.care_gap_measure_id IS NOT NULL
        GROUP BY m.care_manager_name
      `);
      const cgMap = new Map<string, { completedGaps: number; totalGaps: number }>();
      for (const r of cgRows.rows as any[]) cgMap.set(r.cmName, { completedGaps: Number(r.completedGaps), totalGaps: Number(r.totalGaps) });

      // Query B: SDOH screening completion
      const sdohRows = await db.execute(sql`
        WITH cm_agg AS (
          SELECT p.id AS patient_id, tl.staff_name,
                 SUM(tl.minutes) AS total_minutes
          FROM tc_staff_time_logs tl
          JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
          WHERE tl.month = ${monthAbbr} AND tl.year = ${year}
            AND tl.staff_role = 'Care Manager'
            AND tl.patient_tc_id IS NOT NULL AND tl.staff_name IS NOT NULL
          GROUP BY p.id, tl.staff_name
        ),
        cm_map AS (
          SELECT DISTINCT ON (patient_id) patient_id, staff_name AS care_manager_name
          FROM cm_agg ORDER BY patient_id, total_minutes DESC
        )
        SELECT
          m.care_manager_name                              AS "cmName",
          COUNT(DISTINCT m.patient_id)::int                AS "totalPatients",
          COUNT(DISTINCT sa.patient_id)::int               AS "sdohScreened"
        FROM cm_map m
        LEFT JOIN sdoh_assessments sa ON sa.patient_id = m.patient_id
        GROUP BY m.care_manager_name
      `);
      const sdohMap = new Map<string, { totalPatients: number; sdohScreened: number }>();
      for (const r of sdohRows.rows as any[]) sdohMap.set(r.cmName, { totalPatients: Number(r.totalPatients), sdohScreened: Number(r.sdohScreened) });

      // Query C: PHQ-9 / GAD-7 screening completion
      const bhiRows = await db.execute(sql`
        WITH cm_agg AS (
          SELECT p.id AS patient_id, tl.staff_name,
                 SUM(tl.minutes) AS total_minutes
          FROM tc_staff_time_logs tl
          JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
          WHERE tl.month = ${monthAbbr} AND tl.year = ${year}
            AND tl.staff_role = 'Care Manager'
            AND tl.patient_tc_id IS NOT NULL AND tl.staff_name IS NOT NULL
          GROUP BY p.id, tl.staff_name
        ),
        cm_map AS (
          SELECT DISTINCT ON (patient_id) patient_id, staff_name AS care_manager_name
          FROM cm_agg ORDER BY patient_id, total_minutes DESC
        )
        SELECT
          m.care_manager_name                              AS "cmName",
          COUNT(DISTINCT m.patient_id)::int                AS "totalPatients",
          COUNT(DISTINCT ps.patient_id)::int               AS "bhiScreened"
        FROM cm_map m
        LEFT JOIN patient_screenings ps
          ON ps.patient_id = m.patient_id
          AND (LOWER(ps.name) LIKE '%phq%' OR LOWER(ps.name) LIKE '%gad%')
        GROUP BY m.care_manager_name
      `);
      const bhiMap = new Map<string, { totalPatients: number; bhiScreened: number }>();
      for (const r of bhiRows.rows as any[]) bhiMap.set(r.cmName, { totalPatients: Number(r.totalPatients), bhiScreened: Number(r.bhiScreened) });

      // Query D: risk level distribution
      const riskRows = await db.execute(sql`
        WITH cm_agg AS (
          SELECT p.id AS patient_id, tl.staff_name,
                 SUM(tl.minutes) AS total_minutes
          FROM tc_staff_time_logs tl
          JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
          WHERE tl.month = ${monthAbbr} AND tl.year = ${year}
            AND tl.staff_role = 'Care Manager'
            AND tl.patient_tc_id IS NOT NULL AND tl.staff_name IS NOT NULL
          GROUP BY p.id, tl.staff_name
        ),
        cm_map AS (
          SELECT DISTINCT ON (patient_id) patient_id, staff_name AS care_manager_name
          FROM cm_agg ORDER BY patient_id, total_minutes DESC
        )
        SELECT
          m.care_manager_name                                          AS "cmName",
          COUNT(*)::int                                                AS "total",
          COUNT(*) FILTER (WHERE p.risk_level = 'low')::int           AS "lowRisk",
          COUNT(*) FILTER (WHERE p.risk_level = 'medium')::int        AS "medRisk",
          COUNT(*) FILTER (WHERE p.risk_level = 'high')::int          AS "highRisk"
        FROM cm_map m
        JOIN patients p ON p.id = m.patient_id
        GROUP BY m.care_manager_name
      `);
      const riskMap = new Map<string, { total: number; lowRisk: number; medRisk: number; highRisk: number }>();
      for (const r of riskRows.rows as any[]) riskMap.set(r.cmName, { total: Number(r.total), lowRisk: Number(r.lowRisk), medRisk: Number(r.medRisk), highRisk: Number(r.highRisk) });

      // Query E: patient retention
      const retRows = await db.execute(sql`
        WITH cm_agg AS (
          SELECT p.id AS patient_id, tl.staff_name,
                 SUM(tl.minutes) AS total_minutes
          FROM tc_staff_time_logs tl
          JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
          WHERE tl.month = ${monthAbbr} AND tl.year = ${year}
            AND tl.staff_role = 'Care Manager'
            AND tl.patient_tc_id IS NOT NULL AND tl.staff_name IS NOT NULL
          GROUP BY p.id, tl.staff_name
        ),
        cm_map AS (
          SELECT DISTINCT ON (patient_id) patient_id, staff_name AS care_manager_name
          FROM cm_agg ORDER BY patient_id, total_minutes DESC
        )
        SELECT
          m.care_manager_name                                         AS "cmName",
          COUNT(*) FILTER (WHERE pe.status = 'enrolled')::int         AS "enrolled",
          COUNT(*)::int                                               AS "total"
        FROM cm_map m
        JOIN program_enrollments pe ON pe.patient_id = m.patient_id
        GROUP BY m.care_manager_name
      `);
      const retMap = new Map<string, { enrolled: number; total: number }>();
      for (const r of retRows.rows as any[]) retMap.set(r.cmName, { enrolled: Number(r.enrolled), total: Number(r.total) });

      // ── Composite scoring helper (0–100 for each dimension) ───────────────
      function pctScore(num: number, den: number, defaultScore = 100) {
        return den > 0 ? Math.round((num / den) * 100) : defaultScore;
      }

      const careManagers = Array.from(byManager.entries()).map(([name, s]) => {
        const patientCount = s.patients.size;
        const efficiency = s.capturedLynkCents + s.atRiskLynkCents > 0
          ? Math.round(s.capturedLynkCents / (s.capturedLynkCents + s.atRiskLynkCents) * 100) : 100;
        const completionRate = s.programEntries > 0 ? Math.round(s.complete / s.programEntries * 100) : 0;

        // Population health dimensions
        const cg  = cgMap.get(name);
        const sd  = sdohMap.get(name);
        const bhi = bhiMap.get(name);
        const rk  = riskMap.get(name);
        const ret = retMap.get(name);

        const careGapScore   = pctScore(cg?.completedGaps ?? 0, cg?.totalGaps ?? 0);
        const sdohScore      = pctScore(sd?.sdohScreened ?? 0, sd?.totalPatients ?? 0);
        const bhiScore       = pctScore(bhi?.bhiScreened ?? 0, bhi?.totalPatients ?? 0);
        // Risk score: weighted toward low risk (low=1.0, med=0.5, high=0.0)
        const rkTotal = rk?.total ?? 0;
        const riskScore = rkTotal > 0
          ? Math.round(((rk!.lowRisk * 1.0 + rk!.medRisk * 0.5) / rkTotal) * 100) : 100;
        const retentionScore = pctScore(ret?.enrolled ?? 0, ret?.total ?? 0);

        const populationHealthScore = Math.round(
          careGapScore   * 0.30 +
          sdohScore      * 0.20 +
          bhiScore       * 0.20 +
          riskScore      * 0.15 +
          retentionScore * 0.15
        );

        return {
          name,
          patientCount,
          programEntries: s.programEntries,
          avgMinutes: patientCount > 0 ? Math.round(s.totalMinutes / patientCount) : 0,
          critical: s.critical,
          warning: s.warning,
          complete: s.complete,
          completionRate,
          capturedLynkCents: s.capturedLynkCents,
          atRiskLynkCents: s.atRiskLynkCents,
          capturedMedicareCents: s.capturedMedicareCents,
          efficiencyPct: efficiency,
          populationHealth: {
            score: populationHealthScore,
            careGapScore,
            careGapClosed: cg?.completedGaps ?? 0,
            careGapTotal: cg?.totalGaps ?? 0,
            sdohScore,
            sdohScreened: sd?.sdohScreened ?? 0,
            sdohTotal: sd?.totalPatients ?? 0,
            bhiScore,
            bhiScreened: bhi?.bhiScreened ?? 0,
            bhiTotal: bhi?.totalPatients ?? 0,
            riskScore,
            lowRisk: rk?.lowRisk ?? 0,
            medRisk: rk?.medRisk ?? 0,
            highRisk: rk?.highRisk ?? 0,
            riskTotal: rkTotal,
            retentionScore,
            enrolled: ret?.enrolled ?? 0,
            retentionTotal: ret?.total ?? 0,
          },
        };
      }).sort((a, b) => b.capturedLynkCents - a.capturedLynkCents);

      res.json({ success: true, month: monthStr, careManagers });
    } catch (error: any) {
      console.error("Care manager analytics error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch care manager analytics" });
    }
  });

  // ============================================================
  // Geographic Patient Distribution Analytics
  // ============================================================
  app.get("/api/admin/analytics/geographic", adminAuth, async (req, res) => {
    try {
      const practiceFilter = req.query.practiceId && req.query.practiceId !== "all"
        ? sql`AND p.practice_id = ${parseInt(req.query.practiceId as string)}`
        : sql``;

      const STATE_NORM = sql`
        CASE
          WHEN UPPER(TRIM(p.state)) IN ('MS','MISSISSIPPI') THEN 'MS'
          WHEN UPPER(TRIM(p.state)) IN ('AR','ARKANSAS')    THEN 'AR'
          WHEN UPPER(TRIM(p.state)) IN ('TX','TEXAS')       THEN 'TX'
          WHEN UPPER(TRIM(p.state)) IN ('TN','TENNESSEE')   THEN 'TN'
          WHEN UPPER(TRIM(p.state)) IN ('LA','LOUISIANA')   THEN 'LA'
          WHEN UPPER(TRIM(p.state)) IN ('AL','ALABAMA')     THEN 'AL'
          WHEN UPPER(TRIM(p.state)) IN ('FL','FLORIDA')     THEN 'FL'
          WHEN UPPER(TRIM(p.state)) IN ('GA','GEORGIA')     THEN 'GA'
          WHEN UPPER(TRIM(p.state)) IN ('AZ','ARIZONA')     THEN 'AZ'
          WHEN UPPER(TRIM(p.state)) IN ('MO','MISSOURI')    THEN 'MO'
          WHEN UPPER(TRIM(p.state)) IN ('KY','KENTUCKY')    THEN 'KY'
          WHEN UPPER(TRIM(p.state)) IN ('OK','OKLAHOMA')    THEN 'OK'
          WHEN LENGTH(TRIM(p.state)) = 2 THEN UPPER(TRIM(p.state))
          ELSE NULL
        END
      `;

      const [stateRows, cityRows, totalRow] = await Promise.all([
        db.execute(sql`
          SELECT
            ${STATE_NORM} AS state_code,
            COUNT(*)::int AS count,
            SUM(CASE WHEN risk_level = 'high'   THEN 1 ELSE 0 END)::int AS high_risk,
            SUM(CASE WHEN risk_level = 'medium' THEN 1 ELSE 0 END)::int AS med_risk,
            SUM(CASE WHEN risk_level = 'low' OR risk_level IS NULL THEN 1 ELSE 0 END)::int AS low_risk
          FROM patients p
          WHERE p.status = 'active'
            AND p.state IS NOT NULL AND TRIM(p.state) != ''
            ${practiceFilter}
          GROUP BY 1
          HAVING (${STATE_NORM}) IS NOT NULL
          ORDER BY count DESC
        `),
        db.execute(sql`
          SELECT
            INITCAP(TRIM(p.city)) AS city,
            ${STATE_NORM} AS state_code,
            COUNT(*)::int AS count,
            SUM(CASE WHEN risk_level = 'high'   THEN 1 ELSE 0 END)::int AS high_risk,
            SUM(CASE WHEN risk_level = 'medium' THEN 1 ELSE 0 END)::int AS med_risk
          FROM patients p
          WHERE p.status = 'active'
            AND p.city IS NOT NULL AND TRIM(p.city) != ''
            AND p.state IS NOT NULL AND TRIM(p.state) != ''
            ${practiceFilter}
          GROUP BY 1, 2
          HAVING (${STATE_NORM}) IS NOT NULL
          ORDER BY count DESC
          LIMIT 25
        `),
        db.execute(sql`SELECT COUNT(*)::int AS total FROM patients p WHERE p.status = 'active' ${practiceFilter}`),
      ]);

      const totalPatients = Number((totalRow.rows[0] as any).total);
      const totalMapped = (stateRows.rows as any[]).reduce((s: number, r: any) => s + r.count, 0);

      res.json({
        byState: (stateRows.rows as any[]).map((r: any) => ({
          state: r.state_code,
          count: r.count,
          highRisk: r.high_risk,
          mediumRisk: r.med_risk,
          lowRisk: r.low_risk,
        })),
        topCities: (cityRows.rows as any[]).map((r: any) => ({
          city: r.city,
          state: r.state_code,
          count: r.count,
          highRisk: r.high_risk,
          mediumRisk: r.med_risk,
        })),
        totalMapped,
        totalPatients,
      });
    } catch (error: any) {
      console.error("Geographic analytics error:", error);
      res.status(500).json({ error: "Failed to load geographic data" });
    }
  });

  // Cities within a specific state for geographic drill-down
  app.get("/api/admin/analytics/geographic/cities", adminAuth, async (req, res) => {
    try {
      const stateCode = (req.query.state as string)?.toUpperCase();
      if (!stateCode) return res.status(400).json({ error: "state param required" });

      const practiceFilter = req.query.practiceId && req.query.practiceId !== "all"
        ? sql`AND p.practice_id = ${parseInt(req.query.practiceId as string)}`
        : sql``;

      const STATE_NORM = sql`
        CASE
          WHEN UPPER(TRIM(p.state)) IN ('MS','MISSISSIPPI') THEN 'MS'
          WHEN UPPER(TRIM(p.state)) IN ('AR','ARKANSAS')    THEN 'AR'
          WHEN UPPER(TRIM(p.state)) IN ('TX','TEXAS')       THEN 'TX'
          WHEN UPPER(TRIM(p.state)) IN ('TN','TENNESSEE')   THEN 'TN'
          WHEN UPPER(TRIM(p.state)) IN ('LA','LOUISIANA')   THEN 'LA'
          WHEN UPPER(TRIM(p.state)) IN ('AL','ALABAMA')     THEN 'AL'
          WHEN UPPER(TRIM(p.state)) IN ('FL','FLORIDA')     THEN 'FL'
          WHEN UPPER(TRIM(p.state)) IN ('GA','GEORGIA')     THEN 'GA'
          WHEN UPPER(TRIM(p.state)) IN ('AZ','ARIZONA')     THEN 'AZ'
          WHEN UPPER(TRIM(p.state)) IN ('MO','MISSOURI')    THEN 'MO'
          WHEN UPPER(TRIM(p.state)) IN ('KY','KENTUCKY')    THEN 'KY'
          WHEN UPPER(TRIM(p.state)) IN ('OK','OKLAHOMA')    THEN 'OK'
          WHEN LENGTH(TRIM(p.state)) = 2 THEN UPPER(TRIM(p.state))
          ELSE NULL
        END
      `;

      const cityRows = await db.execute(sql`
        SELECT
          INITCAP(TRIM(p.city)) AS city,
          COUNT(*)::int AS count,
          SUM(CASE WHEN risk_level = 'high'   THEN 1 ELSE 0 END)::int AS high_risk,
          SUM(CASE WHEN risk_level = 'medium' THEN 1 ELSE 0 END)::int AS med_risk
        FROM patients p
        WHERE p.status = 'active'
          AND p.city IS NOT NULL AND TRIM(p.city) != ''
          AND (${STATE_NORM}) = ${stateCode}
          ${practiceFilter}
        GROUP BY 1
        ORDER BY count DESC
        LIMIT 100
      `);

      res.json({
        state: stateCode,
        cities: (cityRows.rows as any[]).map((r: any) => ({
          city: r.city,
          state: stateCode,
          count: r.count,
          highRisk: r.high_risk,
          mediumRisk: r.med_risk,
        })),
      });
    } catch (error: any) {
      console.error("Geographic cities error:", error);
      res.status(500).json({ error: "Failed to load city data" });
    }
  });

  // ============================================================
  // Population Health Panel (admin)
  // ============================================================

  app.get("/api/admin/population-health", adminAuth, async (req, res) => {
    try {
      const practiceIdParam = req.query.practiceId;
      const practiceFilter = practiceIdParam && practiceIdParam !== "all"
        ? sql`AND p.practice_id = ${parseInt(practiceIdParam as string)}`
        : sql``;

      // Current month for live minutes calculation
      const now = new Date();
      const mo = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"][now.getMonth()];
      const yr = now.getFullYear();

      // Dynamically compute risk scores using live clinical data
      const rows = await db.execute(sql`
        WITH
          cond_counts AS (
            SELECT patient_id, COUNT(*)::int AS cnt
            FROM patient_conditions
            GROUP BY patient_id
          ),
          med_counts AS (
            SELECT patient_id, COUNT(*)::int AS cnt
            FROM patient_medications
            GROUP BY patient_id
          ),
          latest_sdoh AS (
            SELECT DISTINCT ON (patient_id)
              patient_id, overall_status
            FROM sdoh_assessments
            ORDER BY patient_id, id DESC
          ),
          mins_month AS (
            SELECT patient_tc_id, SUM(minutes)::int AS total_mins
            FROM tc_staff_time_logs
            WHERE month = ${mo} AND year = ${yr}
            GROUP BY patient_tc_id
          )
        SELECT
          p.id,
          p.engagement_score      AS "engagementScore",
          p.consent_status        AS "consentStatus",
          LEAST(10, GREATEST(1, ROUND(
            1.0
            + LEAST(COALESCE(cc.cnt, 0)::numeric, 5)
            + LEAST(COALESCE(mc.cnt, 0)::numeric * 0.5, 3.0)
            + CASE WHEN ls.overall_status = 'needs_intervention' THEN 2 ELSE 0 END
            + CASE WHEN ls.patient_id IS NULL THEN 1 ELSE 0 END
            + CASE WHEN COALESCE(mm.total_mins, 0) < 20 THEN 1 ELSE 0 END
          )))::int AS "riskScore"
        FROM patients p
        LEFT JOIN cond_counts cc ON cc.patient_id = p.id
        LEFT JOIN med_counts mc ON mc.patient_id = p.id
        LEFT JOIN latest_sdoh ls ON ls.patient_id = p.id
        LEFT JOIN mins_month mm ON mm.patient_tc_id = p.thoroughcare_id
        WHERE p.status = 'active'
          ${practiceFilter}
      `);
      const activePatients = rows.rows as any[];

      // Derive risk level from computed score, accumulate distribution + averages
      const riskDist = { high: 0, medium: 0, low: 0 };
      let riskSum = 0, riskCount = 0, engSum = 0, engCount = 0;
      const scoredPatients = activePatients.map((p: any) => {
        const score = p.riskScore as number;
        const lvl = score >= 7 ? "high" : score >= 4 ? "medium" : "low";
        if (lvl === "high") riskDist.high++;
        else if (lvl === "medium") riskDist.medium++;
        else riskDist.low++;
        riskSum += score; riskCount++;
        if (p.engagementScore != null) { engSum += Number(p.engagementScore); engCount++; }
        return { ...p, riskLevel: lvl };
      });

      // Persist fresh scores back to patients table (best-effort, fire-and-forget)
      if (scoredPatients.length > 0) {
        const updates = scoredPatients.map((p: any) =>
          db.execute(sql`
            UPDATE patients
            SET risk_score = ${p.riskScore},
                risk_level = ${p.riskLevel === "high" ? "high" : p.riskLevel === "medium" ? "medium" : "low"}
            WHERE id = ${p.id}
          `)
        );
        Promise.all(updates).catch((e: any) => console.error("Risk score bulk update error:", e));
      }

      // SDOH screening rate
      const sdohRows = await db.execute(sql`
        SELECT COUNT(DISTINCT sa.patient_id)::int AS "screened"
        FROM sdoh_assessments sa
        JOIN patients p ON p.id = sa.patient_id
        WHERE p.status = 'active' ${practiceFilter}
      `);
      const sdohScreened = Number((sdohRows.rows[0] as any)?.screened ?? 0);
      const sdohScreeningRate = activePatients.length > 0
        ? Math.round((sdohScreened / activePatients.length) * 100) : 0;

      const consentObtained = activePatients.filter((p: any) => p.consentStatus === "obtained").length;
      const consentRate = activePatients.length > 0
        ? Math.round((consentObtained / activePatients.length) * 100) : 0;

      // Top 10 high-risk patients — ranked by freshly computed score
      const topRiskRaw = [...scoredPatients]
        .sort((a: any, b: any) => (b.riskScore || 0) - (a.riskScore || 0))
        .slice(0, 10)
        .map((p: any) => p.id);

      let topRiskPatients: any[] = [];
      if (topRiskRaw.length > 0) {
        const idInList = sql.join(topRiskRaw.map((id: number) => sql`${id}`), sql`, `);
        const topRows = await db.execute(sql`
          WITH cm_all AS (
            SELECT
              patient_tc_id,
              staff_name,
              SUM(minutes) AS total_minutes,
              MAX(year * 100 + CASE month
                WHEN 'JAN' THEN 1 WHEN 'FEB' THEN 2 WHEN 'MAR' THEN 3
                WHEN 'APR' THEN 4 WHEN 'MAY' THEN 5 WHEN 'JUN' THEN 6
                WHEN 'JUL' THEN 7 WHEN 'AUG' THEN 8 WHEN 'SEP' THEN 9
                WHEN 'OCT' THEN 10 WHEN 'NOV' THEN 11 WHEN 'DEC' THEN 12
                ELSE 0 END) AS sort_key
            FROM tc_staff_time_logs
            WHERE staff_role = 'Care Manager'
              AND patient_tc_id IS NOT NULL
              AND staff_name IS NOT NULL
            GROUP BY patient_tc_id, staff_name
          ),
          cm_lookup AS (
            SELECT DISTINCT ON (patient_tc_id)
              patient_tc_id,
              staff_name AS care_manager_name
            FROM cm_all
            ORDER BY patient_tc_id, sort_key DESC, total_minutes DESC
          )
          SELECT
            p.id,
            p.first_name            AS "firstName",
            p.last_name             AS "lastName",
            p.mrn,
            p.engagement_score      AS "engagementScore",
            COALESCE(cm.care_manager_name, p.care_manager_name, au.name) AS "careManagerName",
            array_agg(DISTINCT pe.program_type) FILTER (WHERE pe.status = 'enrolled') AS "programTypes"
          FROM patients p
          LEFT JOIN program_enrollments pe ON pe.patient_id = p.id
          LEFT JOIN admin_users au ON au.id = p.assigned_care_manager_id
          LEFT JOIN cm_lookup cm ON cm.patient_tc_id = p.thoroughcare_id
          WHERE p.id IN (${idInList})
          GROUP BY p.id, p.first_name, p.last_name, p.mrn, p.engagement_score, p.care_manager_name, au.name, cm.care_manager_name
          ORDER BY p.id
        `);

        // Merge freshly computed scores back into top patients
        const scoreMap = new Map(scoredPatients.map((p: any) => [p.id, p]));
        topRiskPatients = (topRows.rows as any[])
          .map(r => {
            const scored = scoreMap.get(r.id) as any;
            return {
              id: r.id,
              firstName: r.firstName,
              lastName: r.lastName,
              mrn: r.mrn,
              riskScore: scored?.riskScore ?? null,
              riskLevel: scored?.riskLevel ?? "low",
              engagementScore: r.engagementScore,
              careManagerName: r.careManagerName || null,
              programTypes: (r.programTypes || []).filter(Boolean),
            };
          })
          .sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));
      }

      // Enrollment trend — new enrollments by month (take most recent 6)
      const enrollmentTrendRows = await db.execute(sql`
        SELECT
          TO_CHAR(DATE_TRUNC('month', pe.enrolled_at), 'Mon ''YY') AS "label",
          DATE_TRUNC('month', pe.enrolled_at)                       AS "monthDate",
          COUNT(DISTINCT pe.patient_id)::int                        AS "newEnrollments"
        FROM program_enrollments pe
        JOIN patients p ON p.id = pe.patient_id
        WHERE pe.enrolled_at IS NOT NULL
          ${practiceFilter}
        GROUP BY DATE_TRUNC('month', pe.enrolled_at)
        ORDER BY DATE_TRUNC('month', pe.enrolled_at) DESC
        LIMIT 6
      `);
      const enrollmentTrend = [...(enrollmentTrendRows.rows as any[])]
        .reverse()
        .map(r => ({
          label: r.label,
          newEnrollments: Number(r.newEnrollments),
        }));

      // Care time trend — pull last ~12 months from tc_staff_time_logs, take most recent 6
      const monthNumMap: Record<string, number> = {
        JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,OCT:10,NOV:11,DEC:12
      };
      const careTrendRows = await db.execute(sql`
        SELECT
          tl.year,
          tl.month,
          INITCAP(tl.month) || ' ''' || (tl.year % 100)::text AS "label",
          SUM(tl.minutes)::int                                  AS "totalMinutes",
          COUNT(DISTINCT tl.patient_tc_id)::int                 AS "patientCount"
        FROM tc_staff_time_logs tl
        JOIN patients p ON p.thoroughcare_id = tl.patient_tc_id
        WHERE tl.patient_tc_id IS NOT NULL
          ${practiceFilter}
        GROUP BY tl.year, tl.month
      `);
      const careTrend = (careTrendRows.rows as any[])
        .sort((a, b) => {
          const aSort = a.year * 100 + (monthNumMap[a.month] ?? 0);
          const bSort = b.year * 100 + (monthNumMap[b.month] ?? 0);
          return aSort - bSort;
        })
        .slice(-6)
        .map(r => ({
          label: r.label,
          totalMinutes: Number(r.totalMinutes),
          patientCount: Number(r.patientCount),
        }));

      res.json({
        totalActivePatients: activePatients.length,
        highRiskCount: riskDist.high,
        mediumRiskCount: riskDist.medium,
        lowRiskCount: riskDist.low,
        avgRiskScore: riskCount > 0 ? Math.round((riskSum / riskCount) * 10) / 10 : null,
        avgEngagementScore: engCount > 0 ? Math.round((engSum / engCount) * 10) / 10 : null,
        sdohScreeningRate,
        consentRate,
        topRiskPatients,
        enrollmentTrend,
        careTrend,
      });
    } catch (error) {
      console.error("Admin population health error:", error);
      res.status(500).json({ error: "Failed to get population health data" });
    }
  });

  // ============================================================
  // Patient Flag Definitions - CRUD
  // ============================================================

  app.get("/api/admin/flags", adminAuth, async (req: Request, res: Response) => {
    try {
      const allFlags = await db.select().from(patientFlagDefinitions).orderBy(patientFlagDefinitions.name);
      const flagsWithCounts = await Promise.all(allFlags.map(async (flag) => {
        const [countResult] = await db.select({ count: sql<number>`count(*)` }).from(patientFlagAssignments).where(eq(patientFlagAssignments.flagDefinitionId, flag.id));
        return { ...flag, assignmentCount: Number(countResult?.count || 0) };
      }));
      res.json(flagsWithCounts);
    } catch (error) {
      console.error("Error fetching flags:", error);
      res.status(500).json({ message: "Failed to fetch flags" });
    }
  });

  app.post("/api/admin/flags", adminAuth, async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        name: z.string().min(1).max(100),
        color: z.enum(FLAG_COLORS as any).default("blue"),
        practiceId: z.number().nullable().optional(),
        isGlobal: z.boolean().default(true),
      });
      const data = schema.parse(req.body);
      const [flag] = await db.insert(patientFlagDefinitions).values({
        name: data.name,
        color: data.color,
        practiceId: data.practiceId ?? null,
        isGlobal: data.isGlobal,
      }).returning();
      await writeAuditLog(auditFromRequest(req, { action: AuditAction.PHI_CREATE, resourceType: "patient_flag_definitions", resourceId: String(flag.id), outcome: "success", details: { flagName: flag.name } }));
      res.json(flag);
    } catch (error) {
      console.error("Error creating flag:", error);
      res.status(500).json({ message: "Failed to create flag" });
    }
  });

  app.put("/api/admin/flags/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const flagId = parseInt(req.params.id);
      const schema = z.object({
        name: z.string().min(1).max(100).optional(),
        color: z.enum(FLAG_COLORS as any).optional(),
        practiceId: z.number().nullable().optional(),
        isGlobal: z.boolean().optional(),
      });
      const data = schema.parse(req.body);
      const [existing] = await db.select().from(patientFlagDefinitions).where(eq(patientFlagDefinitions.id, flagId));
      if (!existing) return res.status(404).json({ message: "Flag not found" });
      const updates: any = {};
      if (data.name !== undefined) updates.name = data.name;
      if (data.color !== undefined) updates.color = data.color;
      if (data.practiceId !== undefined) updates.practiceId = data.practiceId;
      if (data.isGlobal !== undefined) updates.isGlobal = data.isGlobal;
      const [updated] = await db.update(patientFlagDefinitions).set(updates).where(eq(patientFlagDefinitions.id, flagId)).returning();
      await writeAuditLog(auditFromRequest(req, { action: AuditAction.PHI_UPDATE, resourceType: "patient_flag_definitions", resourceId: String(flagId), outcome: "success", details: { before: existing.name, after: updated.name } }));
      res.json(updated);
    } catch (error) {
      console.error("Error updating flag:", error);
      res.status(500).json({ message: "Failed to update flag" });
    }
  });

  app.delete("/api/admin/flags/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const flagId = parseInt(req.params.id);
      const [existing] = await db.select().from(patientFlagDefinitions).where(eq(patientFlagDefinitions.id, flagId));
      if (!existing) return res.status(404).json({ message: "Flag not found" });
      await db.delete(patientFlagAssignments).where(eq(patientFlagAssignments.flagDefinitionId, flagId));
      await db.delete(patientFlagDefinitions).where(eq(patientFlagDefinitions.id, flagId));
      await writeAuditLog(auditFromRequest(req, { action: AuditAction.PHI_DELETE, resourceType: "patient_flag_definitions", resourceId: String(flagId), outcome: "success", details: { flagName: existing.name } }));
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting flag:", error);
      res.status(500).json({ message: "Failed to delete flag" });
    }
  });

  // ============================================================
  // Patient Flag Assignments
  // ============================================================

  app.get("/api/admin/patients/:patientId/flags", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const assignments = await db.select({
        id: patientFlagAssignments.id,
        patientId: patientFlagAssignments.patientId,
        flagDefinitionId: patientFlagAssignments.flagDefinitionId,
        source: patientFlagAssignments.source,
        tcFlagId: patientFlagAssignments.tcFlagId,
        assignedBy: patientFlagAssignments.assignedBy,
        assignedAt: patientFlagAssignments.assignedAt,
        flagName: patientFlagDefinitions.name,
        flagColor: patientFlagDefinitions.color,
      }).from(patientFlagAssignments)
        .innerJoin(patientFlagDefinitions, eq(patientFlagAssignments.flagDefinitionId, patientFlagDefinitions.id))
        .where(eq(patientFlagAssignments.patientId, patientId));
      res.json(assignments);
    } catch (error) {
      console.error("Error fetching patient flags:", error);
      res.status(500).json({ message: "Failed to fetch patient flags" });
    }
  });

  app.post("/api/admin/patients/:patientId/vitals", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const patient = await storage.getPatient(patientId);
      if (!patient) return res.status(404).json({ message: "Patient not found" });
      const adminUser = (req as any).adminUser;
      if (adminUser.role !== "super_admin" && adminUser.role !== "admin") {
        const assignments = await db.select().from(userPracticeAssignments).where(eq(userPracticeAssignments.userId, adminUser.id));
        const assignedPracticeIds = assignments.map((a: any) => a.practiceId);
        if (!assignedPracticeIds.includes(patient.practiceId)) {
          return res.status(403).json({ message: "Not authorized for this patient's practice" });
        }
      }
      const ALLOWED_VITAL_TYPES = ["Body Weight", "BMI", "Blood Glucose", "Blood Pressure", "Body Height", "Body Temperature", "Respiratory Rate", "Oxygen Saturation", "Pulse", "Hemoglobin A1c", "Cholesterol", "Cholesterol HDL", "Cholesterol LDL", "Triglycerides", "Other"];
      const schema = z.object({
        vitalType: z.string().min(1).refine((v) => ALLOWED_VITAL_TYPES.includes(v), { message: "Invalid vital type" }),
        value: z.string().min(1),
        unit: z.string().optional(),
        recordedAt: z.string().optional(),
        notes: z.string().optional(),
      });
      const body = schema.parse(req.body);
      const vital = await storage.createPatientVital({
        patientId,
        vitalType: body.vitalType,
        value: body.value,
        unit: body.unit || null,
        recordedAt: body.recordedAt ? new Date(body.recordedAt) : new Date(),
        recordedBy: adminUser?.id || null,
        source: "manual",
        notes: body.notes || null,
      });
      res.json(vital);
    } catch (error: any) {
      console.error("Error creating patient vital:", error);
      res.status(500).json({ message: "Failed to create vital" });
    }
  });

  app.delete("/api/admin/patients/:patientId/vitals/:vitalId", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const patient = await storage.getPatient(patientId);
      if (!patient) return res.status(404).json({ message: "Patient not found" });
      const adminUser = (req as any).adminUser;
      if (adminUser.role !== "super_admin" && adminUser.role !== "admin") {
        const assignments = await db.select().from(userPracticeAssignments).where(eq(userPracticeAssignments.userId, adminUser.id));
        const assignedPracticeIds = assignments.map((a: any) => a.practiceId);
        if (!assignedPracticeIds.includes(patient.practiceId)) {
          return res.status(403).json({ message: "Not authorized for this patient's practice" });
        }
      }
      const vitalId = parseInt(req.params.vitalId);
      await db.delete(patientVitals).where(and(
        eq(patientVitals.id, vitalId),
        eq(patientVitals.patientId, patientId),
        eq(patientVitals.source, "manual")
      ));
      res.json({ success: true });
    } catch (error: any) {
      console.error("Error deleting patient vital:", error);
      res.status(500).json({ message: "Failed to delete vital" });
    }
  });

  app.post("/api/admin/patients/:patientId/flags", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const schema = z.object({ flagDefinitionId: z.number() });
      const { flagDefinitionId } = schema.parse(req.body);
      const existing = await db.select().from(patientFlagAssignments)
        .where(and(eq(patientFlagAssignments.patientId, patientId), eq(patientFlagAssignments.flagDefinitionId, flagDefinitionId)));
      if (existing.length > 0) return res.status(400).json({ message: "Flag already assigned" });
      const user = req.adminUser;
      const [assignment] = await db.insert(patientFlagAssignments).values({
        patientId,
        flagDefinitionId,
        source: "manual",
        assignedBy: user?.id || null,
      }).returning();
      await writeAuditLog(auditFromRequest(req, { action: AuditAction.PHI_CREATE, resourceType: "patient_flag_assignments", resourceId: String(assignment.id), outcome: "success", details: { patientId, flagDefinitionId } }));
      res.json(assignment);
    } catch (error) {
      console.error("Error assigning flag:", error);
      res.status(500).json({ message: "Failed to assign flag" });
    }
  });

  app.delete("/api/admin/patients/:patientId/flags/:assignmentId", adminAuth, async (req: Request, res: Response) => {
    try {
      const assignmentId = parseInt(req.params.assignmentId);
      const [existing] = await db.select().from(patientFlagAssignments).where(eq(patientFlagAssignments.id, assignmentId));
      if (!existing) return res.status(404).json({ message: "Assignment not found" });
      await db.delete(patientFlagAssignments).where(eq(patientFlagAssignments.id, assignmentId));
      await writeAuditLog(auditFromRequest(req, { action: AuditAction.PHI_DELETE, resourceType: "patient_flag_assignments", resourceId: String(assignmentId), outcome: "success", details: { patientId: existing.patientId } }));
      res.json({ success: true });
    } catch (error) {
      console.error("Error removing flag:", error);
      res.status(500).json({ message: "Failed to remove flag" });
    }
  });

  // ============================================================
  // Tenovi RPM Device Integration
  // ============================================================

  app.get("/api/admin/tenovi/patients/:patientId/devices", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const [patient] = await db.select().from(patients).where(eq(patients.id, patientId));
      if (!patient) return res.status(404).json({ message: "Patient not found" });
      if (!patient.thoroughcareId) return res.status(400).json({ message: "Patient has no ThoroughCare ID for Tenovi lookup" });

      const { fetchTenoviDevicesForPatient } = await import("./tenovi-client");
      const devices = await fetchTenoviDevicesForPatient(String(patient.thoroughcareId));
      res.json(devices);
    } catch (error: any) {
      console.error("Error fetching Tenovi devices:", error);
      res.status(500).json({ message: "Failed to fetch Tenovi devices" });
    }
  });

  app.get("/api/admin/tenovi/patients/:patientId/measurements", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const [patient] = await db.select().from(patients).where(eq(patients.id, patientId));
      if (!patient) return res.status(404).json({ message: "Patient not found" });
      if (!patient.thoroughcareId) return res.status(400).json({ message: "Patient has no ThoroughCare ID for Tenovi lookup" });

      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const { fetchTenoviMeasurementsForPatient } = await import("./tenovi-client");
      const measurements = await fetchTenoviMeasurementsForPatient(String(patient.thoroughcareId), { limit });
      res.json(measurements);
    } catch (error: any) {
      console.error("Error fetching Tenovi measurements:", error);
      res.status(500).json({ message: "Failed to fetch Tenovi measurements" });
    }
  });

  app.get("/api/admin/tenovi/device-types", adminAuth, async (req: Request, res: Response) => {
    try {
      const { getTenoviDeviceTypes } = await import("./tenovi-client");
      const deviceTypes = await getTenoviDeviceTypes();
      res.json(deviceTypes);
    } catch (error: any) {
      console.error("Error fetching Tenovi device types:", error);
      res.status(500).json({ message: "Failed to fetch Tenovi device types" });
    }
  });

  app.post("/api/admin/tenovi/patients/:patientId/order-device", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const [patient] = await db.select().from(patients).where(eq(patients.id, patientId));
      if (!patient) return res.status(404).json({ message: "Patient not found" });
      if (!patient.thoroughcareId) return res.status(400).json({ message: "Patient has no ThoroughCare ID" });

      const { deviceTypeName, hardwareUuid, sensorId, fulfillmentRequest } = req.body;
      if (!deviceTypeName) return res.status(400).json({ message: "Device type name is required" });

      const { createTenoviDeviceOrder, fetchTenoviPatient, createTenoviPatient } = await import("./tenovi-client");

      let tenoviPatient = await fetchTenoviPatient(String(patient.thoroughcareId));
      if (!tenoviPatient) {
        const patientName = [patient.firstName, patient.lastName].filter(Boolean).join(" ");
        tenoviPatient = await createTenoviPatient({
          external_id: String(patient.thoroughcareId),
          name: patientName || "Unknown",
          phone_number: patient.phone || undefined,
          email: patient.email || undefined,
        });
      }

      const result = await createTenoviDeviceOrder({
        deviceTypeName,
        externalId: String(patient.thoroughcareId),
        hardwareUuid: hardwareUuid || null,
        sensorId,
        fulfillmentRequest: fulfillmentRequest || undefined,
      });

      res.json(result);
    } catch (error: any) {
      console.error("Error ordering Tenovi device:", error);
      res.status(500).json({ message: "Failed to order device" });
    }
  });

  app.post("/api/admin/tenovi/patients/:patientId/replacement", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const [patient] = await db.select().from(patients).where(eq(patients.id, patientId));
      if (!patient) return res.status(404).json({ message: "Patient not found" });

      const { hwiDeviceId, reason, shipping_name, shipping_address, shipping_city, shipping_state, shipping_zip_code, shipping_phone_number, notify_emails } = req.body;
      if (!hwiDeviceId) return res.status(400).json({ message: "Device ID is required" });
      if (!shipping_name || !shipping_address || !shipping_city || !shipping_state || !shipping_zip_code) {
        return res.status(400).json({ message: "Complete shipping address is required" });
      }

      const { createTenoviReplacementOrder } = await import("./tenovi-client");
      const result = await createTenoviReplacementOrder({
        hwiDeviceId,
        reason,
        shipping_name,
        shipping_address,
        shipping_city,
        shipping_state,
        shipping_zip_code,
        shipping_phone_number,
        notify_emails,
      });

      res.json(result);
    } catch (error: any) {
      console.error("Error ordering Tenovi replacement:", error);
      res.status(500).json({ message: "Failed to order replacement" });
    }
  });

  app.get("/api/admin/tenovi/bulk-orders", adminAuth, async (req: Request, res: Response) => {
    try {
      const { fetchTenoviBulkOrders } = await import("./tenovi-client");
      const fulfilled = req.query.fulfilled as string | undefined;
      const page = req.query.page ? parseInt(req.query.page as string) : undefined;
      const pageSize = req.query.pageSize ? parseInt(req.query.pageSize as string) : undefined;
      const result = await fetchTenoviBulkOrders({ fulfilled, page, pageSize });
      res.json(result);
    } catch (error: any) {
      console.error("Error fetching Tenovi bulk orders:", error);
      res.status(500).json({ message: "Failed to fetch bulk orders" });
    }
  });

  app.get("/api/admin/rpm-thresholds/:patientId", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const configs = await db.select().from(rpmThresholdConfigs)
        .where(eq(rpmThresholdConfigs.patientId, patientId));
      res.json(configs);
    } catch (error: any) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/admin/rpm-thresholds/:patientId", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const { metric, highValue1, lowValue1, highValue2, lowValue2, practiceId, notifyCareManager } = req.body;
      if (!metric || !practiceId) {
        return res.status(400).json({ message: "metric and practiceId are required" });
      }
      const existing = await db.select().from(rpmThresholdConfigs)
        .where(and(
          eq(rpmThresholdConfigs.patientId, patientId),
          eq(rpmThresholdConfigs.metric, metric)
        ));
      if (existing.length > 0) {
        const [updated] = await db.update(rpmThresholdConfigs)
          .set({
            highValue1: highValue1 ?? null,
            lowValue1: lowValue1 ?? null,
            highValue2: highValue2 ?? null,
            lowValue2: lowValue2 ?? null,
            notifyCareManager: notifyCareManager !== false,
            isActive: true,
            updatedAt: new Date(),
          })
          .where(eq(rpmThresholdConfigs.id, existing[0].id))
          .returning();
        return res.json(updated);
      }
      const session = (req as any).adminSession;
      const [config] = await db.insert(rpmThresholdConfigs).values({
        patientId,
        practiceId,
        metric,
        highValue1: highValue1 ?? null,
        lowValue1: lowValue1 ?? null,
        highValue2: highValue2 ?? null,
        lowValue2: lowValue2 ?? null,
        notifyCareManager: notifyCareManager !== false,
        createdBy: session?.userId || null,
      }).returning();
      res.json(config);
    } catch (error: any) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.delete("/api/admin/rpm-thresholds/:patientId/:metric", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const metric = req.params.metric;
      await db.delete(rpmThresholdConfigs)
        .where(and(
          eq(rpmThresholdConfigs.patientId, patientId),
          eq(rpmThresholdConfigs.metric, metric)
        ));
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get("/api/admin/rpm-alerts/:patientId", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const alerts = await db.select().from(rpmThresholdAlerts)
        .where(and(
          eq(rpmThresholdAlerts.patientId, patientId),
          eq(rpmThresholdAlerts.isDismissed, false)
        ))
        .orderBy(desc(rpmThresholdAlerts.createdAt))
        .limit(50);
      res.json(alerts);
    } catch (error: any) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/admin/rpm-alerts/dismiss/:alertId", adminAuth, async (req: Request, res: Response) => {
    try {
      const alertId = parseInt(req.params.alertId);
      await db.update(rpmThresholdAlerts)
        .set({ isDismissed: true, isRead: true })
        .where(eq(rpmThresholdAlerts.id, alertId));
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/admin/rpm-alerts/dismiss-all/:patientId", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      await db.update(rpmThresholdAlerts)
        .set({ isDismissed: true, isRead: true })
        .where(eq(rpmThresholdAlerts.patientId, patientId));
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/admin/rpm-thresholds/:patientId/check", adminAuth, async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);
      const { measurements } = req.body;
      if (!measurements?.length) return res.json({ alerts: [] });

      const configs = await db.select().from(rpmThresholdConfigs)
        .where(and(
          eq(rpmThresholdConfigs.patientId, patientId),
          eq(rpmThresholdConfigs.isActive, true)
        ));

      if (!configs.length) return res.json({ alerts: [] });

      const newAlerts: any[] = [];
      const configMap = new Map(configs.map(c => [c.metric, c]));

      for (const m of measurements) {
        const config = configMap.get(m.metric);
        if (!config) continue;

        const v1 = parseFloat(m.value_1);
        const v2 = m.value_2 ? parseFloat(m.value_2) : null;

        let triggered = false;
        let direction = "";
        let thresholdVal = 0;

        if (config.highValue1 !== null && v1 > config.highValue1) {
          triggered = true;
          direction = "above_high";
          thresholdVal = config.highValue1;
        } else if (config.lowValue1 !== null && v1 < config.lowValue1) {
          triggered = true;
          direction = "below_low";
          thresholdVal = config.lowValue1;
        }

        if (m.metric === "blood_pressure" && v2 !== null) {
          if (config.highValue2 !== null && v2 > config.highValue2) {
            triggered = true;
            direction = "diastolic_above_high";
            thresholdVal = config.highValue2;
          } else if (config.lowValue2 !== null && v2 < config.lowValue2) {
            triggered = true;
            direction = "diastolic_below_low";
            thresholdVal = config.lowValue2;
          }
        }

        if (triggered) {
          const severity = direction.includes("above_high") ? "critical" : "warning";
          const mTimestamp = m.timestamp ? new Date(m.timestamp) : null;
          const dedupeConditions = [
            eq(rpmThresholdAlerts.patientId, patientId),
            eq(rpmThresholdAlerts.metric, m.metric),
            eq(rpmThresholdAlerts.isDismissed, false),
            eq(rpmThresholdAlerts.triggerValue, v1),
            eq(rpmThresholdAlerts.thresholdDirection, direction),
          ];
          if (mTimestamp) {
            dedupeConditions.push(eq(rpmThresholdAlerts.measurementTimestamp, mTimestamp));
          }
          const existingAlert = await db.select().from(rpmThresholdAlerts)
            .where(and(...dedupeConditions)).limit(1);

          if (existingAlert.length === 0) {
            const [alert] = await db.insert(rpmThresholdAlerts).values({
              patientId,
              practiceId: config.practiceId,
              configId: config.id,
              metric: m.metric,
              triggerValue: v1,
              triggerValue2: v2,
              thresholdDirection: direction,
              thresholdValue: thresholdVal,
              severity,
              measurementTimestamp: m.timestamp ? new Date(m.timestamp) : null,
            }).returning();
            newAlerts.push(alert);
          }
        }
      }
      res.json({ alerts: newAlerts, totalChecked: measurements.length });
    } catch (error: any) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // ─── Team Directory ──────────────────────────────────────────────────────
  app.get("/api/admin/directory/team", adminAuth, async (req: Request, res: Response) => {
    try {
      const rows = await db.select().from(teamContacts).orderBy(teamContacts.section, teamContacts.sortOrder, teamContacts.name);
      res.json(rows);
    } catch (e) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/admin/directory/team", adminAuth, async (req: Request, res: Response) => {
    const user = (req as any).adminUser;
    if (user?.role !== "super_admin") return res.status(403).json({ message: "Super admin only" });
    try {
      const parsed = insertTeamContactSchema.parse(req.body);
      const [row] = await db.insert(teamContacts).values(parsed).returning();
      res.json(row);
    } catch (e: any) {
      res.status(400).json({ message: e.message || "Invalid data" });
    }
  });

  app.patch("/api/admin/directory/team/:id", adminAuth, async (req: Request, res: Response) => {
    const user = (req as any).adminUser;
    if (user?.role !== "super_admin") return res.status(403).json({ message: "Super admin only" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
    try {
      const parsed = insertTeamContactSchema.partial().parse(req.body);
      const [row] = await db.update(teamContacts).set(parsed).where(eq(teamContacts.id, id)).returning();
      if (!row) return res.status(404).json({ message: "Not found" });
      res.json(row);
    } catch (e: any) {
      res.status(400).json({ message: e.message || "Invalid data" });
    }
  });

  app.delete("/api/admin/directory/team/:id", adminAuth, async (req: Request, res: Response) => {
    const user = (req as any).adminUser;
    if (user?.role !== "super_admin") return res.status(403).json({ message: "Super admin only" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
    await db.delete(teamContacts).where(eq(teamContacts.id, id));
    res.json({ ok: true });
  });

  app.get("/api/admin/directory/clinics", adminAuth, async (req: Request, res: Response) => {
    try {
      const rows = await db.select().from(clinicContacts).orderBy(clinicContacts.sortOrder, clinicContacts.clinicName);
      res.json(rows);
    } catch (e) {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/admin/directory/clinics", adminAuth, async (req: Request, res: Response) => {
    const user = (req as any).adminUser;
    if (user?.role !== "super_admin") return res.status(403).json({ message: "Super admin only" });
    try {
      const parsed = insertClinicContactSchema.parse(req.body);
      const [row] = await db.insert(clinicContacts).values(parsed).returning();
      res.json(row);
    } catch (e: any) {
      res.status(400).json({ message: e.message || "Invalid data" });
    }
  });

  app.patch("/api/admin/directory/clinics/:id", adminAuth, async (req: Request, res: Response) => {
    const user = (req as any).adminUser;
    if (user?.role !== "super_admin") return res.status(403).json({ message: "Super admin only" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
    try {
      const parsed = insertClinicContactSchema.partial().parse(req.body);
      const [row] = await db.update(clinicContacts).set(parsed).where(eq(clinicContacts.id, id)).returning();
      if (!row) return res.status(404).json({ message: "Not found" });
      res.json(row);
    } catch (e: any) {
      res.status(400).json({ message: e.message || "Invalid data" });
    }
  });

  app.delete("/api/admin/directory/clinics/:id", adminAuth, async (req: Request, res: Response) => {
    const user = (req as any).adminUser;
    if (user?.role !== "super_admin") return res.status(403).json({ message: "Super admin only" });
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
    await db.delete(clinicContacts).where(eq(clinicContacts.id, id));
    res.json({ ok: true });
  });

  // ─── CPT Code Growth Trends ───────────────────────────────────────────────────
  app.get("/api/admin/analytics/cpt-trends", adminAuth, async (req: Request, res: Response) => {
    try {
      const monthsBack = Math.min(Math.max(parseInt((req.query.months as string) || "12"), 3), 24);
      const practiceId = req.query.practiceId && req.query.practiceId !== "all" ? parseInt(req.query.practiceId as string) : null;

      // NP reimbursement modifier (85% for NP practices, 100% for MD)
      let npMultiplier = 1.0;
      if (practiceId) {
        const { clinicProfiles } = await import("@shared/schema");
        const [cp] = await db.select({ billingProviderType: clinicProfiles.billingProviderType })
          .from(clinicProfiles).where(eq(clinicProfiles.practiceId, practiceId));
        if (cp?.billingProviderType === "NP") npMultiplier = 0.85;
      }

      const TC_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const now = new Date();

      const monthPairs: { year: number; month: string; label: string }[] = [];
      for (let i = monthsBack - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        monthPairs.push({
          year: d.getFullYear(),
          month: TC_MONTHS[d.getMonth()],
          label: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        });
      }

      const CPT_INFO: Record<string, { description: string; program: string; rate: number }> = {
        "99490": { description: "CCM 20+ min", program: "CCM", rate: 6200 },
        "99439": { description: "CCM Additional 20 min", program: "CCM", rate: 4700 },
        "99487": { description: "Complex CCM 60+ min", program: "CCM", rate: 13000 },
        "99457": { description: "RPM 20+ min", program: "RPM", rate: 5100 },
        "99458": { description: "RPM Additional 20 min", program: "RPM", rate: 4200 },
        "99454": { description: "RPM Device (16+ days)", program: "RPM", rate: 5500 },
        "99484": { description: "BHI 20+ min", program: "BHI", rate: 4900 },
      };

      function calcCptCodes(programs: string[], minutes: number): string[] {
        const codes: string[] = [];
        for (const prog of programs) {
          if (["CCM", "PCM", "APCM"].includes(prog)) {
            if (minutes >= 20) codes.push("99490");
            if (minutes >= 40) codes.push("99439");
            if (minutes >= 60) codes.push("99487");
          }
          if (prog === "BHI" && minutes >= 20) codes.push("99484");
          if (["RPM", "RTM"].includes(prog)) {
            if (minutes >= 20) codes.push("99457");
            if (minutes >= 40) codes.push("99458");
            codes.push("99454");
          }
        }
        return [...new Set(codes)];
      }

      const monthOrConditions = monthPairs.map(mp =>
        and(eq(tcStaffTimeLogs.year, mp.year), eq(tcStaffTimeLogs.month, mp.month))
      );

      const tcRows = await db
        .select({
          year: tcStaffTimeLogs.year,
          month: tcStaffTimeLogs.month,
          patientTcId: tcStaffTimeLogs.patientTcId,
          totalMinutes: sum(tcStaffTimeLogs.minutes),
        })
        .from(tcStaffTimeLogs)
        .where(and(
          or(...monthOrConditions),
          practiceId ? eq(tcStaffTimeLogs.practiceId, practiceId) : sql`1=1`,
          isNotNull(tcStaffTimeLogs.patientTcId),
        ))
        .groupBy(tcStaffTimeLogs.year, tcStaffTimeLogs.month, tcStaffTimeLogs.patientTcId);

      if (tcRows.length === 0) {
        return res.json({ months: monthPairs.map(m => m.label), series: [], totalsByCode: {} });
      }

      const allTcIds = [...new Set(tcRows.map(r => r.patientTcId).filter(Boolean))] as string[];
      const enrollmentRows = await db
        .select({
          thoroughcareId: patients.thoroughcareId,
          programType: programEnrollments.programType,
        })
        .from(patients)
        .innerJoin(programEnrollments, and(
          eq(programEnrollments.patientId, patients.id),
          eq(programEnrollments.status, "enrolled"),
        ))
        .where(inArray(patients.thoroughcareId, allTcIds));

      const programsByTcId = new Map<string, string[]>();
      for (const e of enrollmentRows) {
        if (!e.thoroughcareId) continue;
        if (!programsByTcId.has(e.thoroughcareId)) programsByTcId.set(e.thoroughcareId, []);
        programsByTcId.get(e.thoroughcareId)!.push(e.programType);
      }

      const cptByMonthCode = new Map<string, Map<string, { count: number; revenue: number }>>();
      for (const mp of monthPairs) cptByMonthCode.set(mp.label, new Map());

      for (const row of tcRows) {
        const pair = monthPairs.find(mp => mp.year === row.year && mp.month === row.month);
        if (!pair) continue;
        const programs = programsByTcId.get(row.patientTcId ?? "") ?? [];
        if (programs.length === 0) continue;
        const codes = calcCptCodes(programs, Number(row.totalMinutes ?? 0));
        const monthMap = cptByMonthCode.get(pair.label)!;
        for (const code of codes) {
          const existing = monthMap.get(code) ?? { count: 0, revenue: 0 };
          existing.count++;
          existing.revenue += Math.round((CPT_INFO[code]?.rate ?? 0) * npMultiplier);
          monthMap.set(code, existing);
        }
      }

      const codeTotals = new Map<string, number>();
      for (const monthMap of cptByMonthCode.values()) {
        for (const [code, d] of monthMap) {
          codeTotals.set(code, (codeTotals.get(code) ?? 0) + d.revenue);
        }
      }
      const allCptCodes = [...codeTotals.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);

      const series = allCptCodes.map(code => ({
        cptCode: code,
        description: CPT_INFO[code]?.description ?? code,
        program: CPT_INFO[code]?.program ?? "",
        rate: Math.round((CPT_INFO[code]?.rate ?? 0) * npMultiplier),
        data: monthPairs.map(mp => {
          const d = cptByMonthCode.get(mp.label)?.get(code) ?? { count: 0, revenue: 0 };
          return { month: mp.label, patientCount: d.count, revenue: d.revenue };
        }),
      }));

      const currentLabel = monthPairs[monthPairs.length - 1].label;
      const prevLabel = monthPairs[monthPairs.length - 2]?.label;
      const totalsByCode = Object.fromEntries(allCptCodes.map(code => {
        const s = series.find(s => s.cptCode === code)!;
        const curr = s.data.find(d => d.month === currentLabel) ?? { patientCount: 0, revenue: 0 };
        const prev = prevLabel ? (s.data.find(d => d.month === prevLabel) ?? { patientCount: 0, revenue: 0 }) : { patientCount: 0, revenue: 0 };
        const totalPatients = s.data.reduce((sum, d) => sum + d.patientCount, 0);
        const totalRevenue = s.data.reduce((sum, d) => sum + d.revenue, 0);
        return [code, { curr, prev, totalPatients, totalRevenue }];
      }));

      res.json({ months: monthPairs.map(m => m.label), series, totalsByCode, npMultiplier });
    } catch (err) {
      console.error("Admin CPT trends error:", err);
      res.status(500).json({ error: "Failed to fetch CPT trends" });
    }
  });

}

export async function seedTeamDirectory() {
  const existing = await db.select({ id: teamContacts.id }).from(teamContacts).limit(1);
  if (existing.length > 0) return;

  const staff: (typeof teamContacts.$inferInsert)[] = [
    // Administrative Team
    { name: "Tracy Rhinewalt", email: "tracy.rhinewalt@lynkhealth.com", phone: "601-594-1024", title: "Chief Nursing Officer", section: "admin", sortOrder: 1 },
    { name: "April Hall", email: "April.hall@lynkhealthcare.com", phone: "601-479-1569", title: "Clinical Supervisor", section: "admin", sortOrder: 2 },
    // Care Team
    { name: "Jodi Cutchin, PT", email: "jodi.cutchin@lynkhealthcare.com", phone: "842-544-3400", title: "Care Manager", section: "care_team", sortOrder: 1 },
    { name: "Lauren McDonnieal, LPN", email: "lauren.mcdonnieal@lynkhealthcare.com", phone: "601-666-9622", title: "Care Manager", section: "care_team", sortOrder: 2 },
    { name: "Erica Ates, LPN", email: "erica.ates@lynkhealthcare.com", phone: "601-382-0581", title: "Care Manager", section: "care_team", sortOrder: 3 },
    { name: "Kayla Carey, LPN", email: "kayla.carey@lynkhealthcare.com", phone: "601-780-2422", title: "Care Manager", section: "care_team", sortOrder: 4 },
    { name: "Christina Sapp, LPN", email: "christina.sapp1@lynkhealthcare.com", phone: "352-457-7758", title: "Care Manager", section: "care_team", sortOrder: 5 },
    { name: "Leslie Hester, RN", email: "leslie.hester@lyinkhealthcare.com", phone: "601-896-1031", title: "Care Manager", section: "care_team", sortOrder: 6 },
    { name: "Jenny Watts, PT", email: "jenny.watts@lynkhealthcare.com", phone: "601-720-2017", title: "PRN Dept CM", section: "care_team", sortOrder: 7 },
    { name: "Alison Sorey, LPN", email: "alison.sorey@lynkhealthcare.com", phone: "601-670-5743", title: "Care Manager", section: "care_team", sortOrder: 8 },
    { name: "Brandy Dearman, MA", email: "brandy.dearman@lynkhealthcare.com", phone: "601-480-7794", title: "Care Manager", section: "care_team", sortOrder: 9 },
    { name: "Ashley Walley, LPN (PRN)", email: "ashley.walley@lynkhealthcare.com", phone: "769-226-2811", title: "Care Manager", section: "care_team", sortOrder: 10 },
    { name: "Megan Moore, LPN", email: "megan.moore@lynkhealthcare.com", phone: "601-382-4842", title: "Care Manager", section: "care_team", sortOrder: 11 },
    { name: "Amanda Guy, LPN (PRN)", email: "amanda.guy@lynkhealthcare.com", phone: "601-770-1912", title: "Care Manager", section: "care_team", sortOrder: 12 },
    { name: "Isabella Walters, LPN (PRN)", email: "isabella.walters@lynkhealthcare.com", phone: "301-670-0567", title: "Care Manager", section: "care_team", sortOrder: 13 },
    { name: "Ashton Turman, RN (PRN)", email: "ashton.turman@lynkhealthcare.com", phone: "601-262-8088", title: "Care Manager", section: "care_team", sortOrder: 14 },
    { name: "Amanda Fitzgerald, RN (PRN)", email: "amanda.fitzgerald@lynkhealthcare.com", phone: "601-319-9744", title: "Care Manager", section: "care_team", sortOrder: 15 },
    { name: "Leslie Lane, PT", email: "leslie.lane@lynkhealthcare.com", phone: "601-344-8171", title: "Registered Dietician & Nutritionist", section: "care_team", sortOrder: 16 },
    // Outreach / Intake Team
    { name: "Haley Robertson", email: "haley.robertson@lynkhealthcare.com", phone: "662-574-1036", title: "Enrollment Team Leader", section: "outreach_intake", sortOrder: 1 },
    { name: "Hope Ishee", email: "hope.ishee@lynkhealthcare.com", phone: "205-578-9198", title: "Intake Specialist", section: "outreach_intake", sortOrder: 2 },
    { name: "Lisa Adams", email: "lisa.adams@lynkhealthcare.com", phone: "601-573-8206", title: "Intake Specialist", section: "outreach_intake", sortOrder: 3 },
    { name: "Amy Moon", email: "amy.moon@lynkhealthcare.com", phone: "769-257-1551", title: "Administrative Assistant", section: "outreach_intake", sortOrder: 4 },
    { name: "Misty Smith", email: "misty.smith@lynkhealthcare.com", phone: "815-712-7802", title: "CCM Enrollment Specialist", section: "outreach_intake", sortOrder: 5 },
    { name: "Tonie Fernandez, RMA", email: "tonie.fernandez@lynkhealthcare.com", phone: "601-320-4204", title: "Patient Engagement Specialist", section: "outreach_intake", sortOrder: 6 },
    { name: "Mackenzie Craft", email: "mackenzie.craft@lynkhealthcare.com", phone: "601-493-5961", title: "CCM Enrollment Specialist", section: "outreach_intake", sortOrder: 7 },
  ];
  await db.insert(teamContacts).values(staff);

  const existingClinics = await db.select({ id: clinicContacts.id }).from(clinicContacts).limit(1);
  if (existingClinics.length > 0) return;

  const clinics: (typeof clinicContacts.$inferInsert)[] = [
    { clinicName: "Jasper", phone: "601-864-1283", teamMembers: "KCarey", sortOrder: 1 },
    { clinicName: "Greenville", phone: "662-499-5383", teamMembers: "KCarey, AWalley", sortOrder: 2 },
    { clinicName: "Metabolic Medicine", phone: "601-654-6453", teamMembers: "EAtes, JCutchin", sortOrder: 3 },
    { clinicName: "New South", phone: "601-674-9377", teamMembers: "BDearman", sortOrder: 4 },
    { clinicName: "Blackwell Family Medicine", phone: "601-891-5358", teamMembers: "JCutchin", sortOrder: 5 },
    { clinicName: "IMS", phone: "601-800-0985", teamMembers: "ASorey", sortOrder: 6 },
    { clinicName: "TurnerCare", phone: "601-258-9769", teamMembers: "CSapp", sortOrder: 7 },
    { clinicName: "MEA", phone: "601-751-8576", teamMembers: "MMoore, LMcDonnieal", sortOrder: 8 },
    { clinicName: "Geriatric Connections", phone: "601-643-9878", teamMembers: "JCutchin", sortOrder: 9 },
    { clinicName: "Administrative Team", phone: "601-539-4214", teamMembers: "Will, Dennis, Tracy, April", sortOrder: 10 },
    { clinicName: "Care Management Team (After Hours)", phone: "601-685-3417", teamMembers: "AHall", sortOrder: 11 },
    { clinicName: "TCM Team", phone: "601-800-0821", teamMembers: "TRhinewalt", sortOrder: 12 },
  ];
  await db.insert(clinicContacts).values(clinics);

  console.log("[Directory] Team directory seeded");
}

export async function seedBillingCodes() {
  const existing = await storage.getCptBillingCodes(2026);
  if (existing.length > 0) {
    console.log(`[Billing] 2026 billing codes already seeded (${existing.length} codes)`);
    return;
  }

  const codes2026 = [
    { code: "99490", description: "CCM - Initial 20 min clinical staff", program: "CCM", rateCents: 5824 },
    { code: "99439", description: "CCM - Each additional 20 min clinical staff", program: "CCM", rateCents: 4415 },
    { code: "99487", description: "CCM - Complex, initial 60 min clinical staff", program: "CCM", rateCents: 12550 },
    { code: "99489", description: "CCM - Complex, each additional 30 min", program: "CCM", rateCents: 6807 },
    { code: "99453", description: "RPM - Initial setup & patient education", program: "RPM", rateCents: 1768 },
    { code: "99445", description: "RPM - Remote monitoring, initial 20 min", program: "RPM", rateCents: 4258 },
    { code: "99454", description: "RPM - Device supply with daily recordings", program: "RPM", rateCents: 4258 },
    { code: "99470", description: "RPM - Self-measured BP monitoring setup", program: "RPM", rateCents: 2260 },
    { code: "99457", description: "RPM - Remote physiologic monitoring treatment, initial 20 min", program: "RPM", rateCents: 4488 },
    { code: "99458", description: "RPM - Remote physiologic monitoring treatment, additional 20 min", program: "RPM", rateCents: 3641 },
    { code: "99473", description: "RPM - Self-measured BP patient education/training", program: "RPM", rateCents: 1253 },
    { code: "99474", description: "RPM - Separate self-measurement BP readings", program: "RPM", rateCents: 1578 },
    { code: "99484", description: "BHI - Care management services, initial 20 min", program: "BHI", rateCents: 5086 },
    { code: "99424", description: "PCM - Initial 30 min clinical staff", program: "PCM", rateCents: 7755 },
    { code: "99425", description: "PCM - Each additional 30 min clinical staff", program: "PCM", rateCents: 5441 },
    { code: "99426", description: "PCM - Initial 30 min physician/QHP", program: "PCM", rateCents: 5960 },
    { code: "99427", description: "PCM - Each additional 30 min physician/QHP", program: "PCM", rateCents: 4720 },
    { code: "98975", description: "RTM - Initial setup & patient education", program: "RTM", rateCents: 1768 },
    { code: "98976", description: "RTM - Device supply with daily recordings (respiratory)", program: "RTM", rateCents: 4258 },
    { code: "98977", description: "RTM - Device supply with daily recordings (musculoskeletal)", program: "RTM", rateCents: 4204 },
    { code: "98980", description: "RTM - Treatment management, initial 20 min", program: "RTM", rateCents: 4687 },
    { code: "98981", description: "RTM - Treatment management, additional 20 min", program: "RTM", rateCents: 3645 },
    { code: "G0556", description: "APCM - Monthly care management, low complexity", program: "APCM", rateCents: 1441 },
    { code: "G0557", description: "APCM - Monthly care management, moderate complexity", program: "APCM", rateCents: 4719 },
    { code: "G0558", description: "APCM - Monthly care management, high complexity", program: "APCM", rateCents: 10280 },
    { code: "G0438", description: "AWV - Initial annual wellness visit", program: "AWV", rateCents: 15343 },
    { code: "G0439", description: "AWV - Subsequent annual wellness visit", program: "AWV", rateCents: 12080 },
    { code: "99495", description: "TCM - Transitional care, moderate complexity (face-to-face within 14 days)", program: "TCM", rateCents: 19157 },
    { code: "99496", description: "TCM - Transitional care, high complexity (face-to-face within 7 days)", program: "TCM", rateCents: 26003 },
  ];

  for (const c of codes2026) {
    await storage.createCptBillingCode({
      ...c,
      effectiveYear: 2026,
      state: "MS",
      isActive: 1,
    });
  }
  console.log(`[Billing] Seeded ${codes2026.length} billing codes for 2026`);
}

export async function seedAdminUsers() {
  const defaultPassword = process.env.ADMIN_DEFAULT_PASSWORD;
  if (!defaultPassword) {
    console.warn("[Admin] ADMIN_DEFAULT_PASSWORD not set — skipping admin seed");
    return;
  }

  const admins = [
    { email: "alexander.barrett@lynkhealthcare.com", name: "Alexander Barrett" },
    { email: "will.moon@lynkhealthcare.com", name: "Will Moon" },
  ];

  for (const admin of admins) {
    const existing = await storage.getAdminUserByEmail(admin.email);
    if (!existing) {
      const passwordHash = await bcrypt.hash(defaultPassword, 12);
      await storage.createAdminUser({
        email: admin.email,
        name: admin.name,
        passwordHash,
        role: "admin",
      });
      console.log("[Admin] Created admin account (email redacted from logs)");
    }
  }
}
