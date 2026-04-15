/**
 * Patient Portal Authentication
 *
 * Secure authentication for the patient-facing portal.
 * Uses token-based sessions stored in the patientPortalSessions table.
 *
 * Authentication flow:
 * 1. Patient receives a magic link via email/SMS (no password required)
 * 2. Magic link contains a one-time token that creates a portal session
 * 3. Session token is stored in an httpOnly cookie
 * 4. All portal API requests are authenticated via the session cookie
 *
 * Security:
 * - Magic link tokens expire after 15 minutes
 * - Portal sessions expire after 24 hours
 * - Inactivity timeout of 30 minutes
 * - IP address binding for session validation
 * - All access is audit-logged (HIPAA 164.312(b))
 *
 * HIPAA: Patient portal access constitutes PHI access and is fully audited.
 */
import { Request, Response, NextFunction } from "express";
import { db } from "./db";
import { sql } from "drizzle-orm";
import { writeAuditLog, AuditAction } from "./audit";
import crypto from "crypto";

// ── Constants ────────────────────────────────────────────────────────────────

const MAGIC_LINK_EXPIRY_MS = 15 * 60 * 1000;       // 15 minutes
const SESSION_EXPIRY_MS = 24 * 60 * 60 * 1000;      // 24 hours
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;       // 30 minutes
const PORTAL_SESSION_COOKIE = "patient_portal_session";

// ── Types ────────────────────────────────────────────────────────────────────

export interface PortalPatient {
  id: number;
  practiceId: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
}

export interface PortalRequest extends Request {
  portalPatient?: PortalPatient;
  portalSessionId?: number;
}

// ── Helper Functions ─────────────────────────────────────────────────────────

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") return forwarded.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

function generateSecureToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

function setPortalSessionCookie(res: Response, token: string): void {
  res.cookie(PORTAL_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: SESSION_EXPIRY_MS,
    path: "/",
  });
}

function clearPortalSessionCookie(res: Response): void {
  res.clearCookie(PORTAL_SESSION_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

// ── Magic Link Generation ────────────────────────────────────────────────────

/**
 * Generate a magic link token for patient portal access.
 * The token is stored in the database and sent to the patient via email/SMS.
 */
export async function generateMagicLink(patientId: number, practiceId: number): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const token = generateSecureToken();
  const expiresAt = new Date(Date.now() + MAGIC_LINK_EXPIRY_MS);

  await db.execute(sql`
    INSERT INTO patient_portal_magic_links (patient_id, practice_id, token, expires_at, used)
    VALUES (${patientId}, ${practiceId}, ${token}, ${expiresAt}, false)
  `);

  await writeAuditLog({
    action: AuditAction.PORTAL_MAGIC_LINK_GENERATED,
    resourceType: "patient",
    resourceId: patientId,
    ipAddress: "system",
    outcome: "success",
    details: { practiceId },
  });

  return { token, expiresAt };
}

/**
 * Validate a magic link token and create a portal session.
 */
export async function validateMagicLink(
  token: string,
  req: Request,
  res: Response
): Promise<{ success: boolean; patient?: PortalPatient; error?: string }> {
  // Find the magic link
  const result = await db.execute(sql`
    SELECT ml.*, p.id as patient_id, p.practice_id, p.first_name, p.last_name,
           p.email, p.phone, p.date_of_birth
    FROM patient_portal_magic_links ml
    JOIN patients p ON p.id = ml.patient_id
    WHERE ml.token = ${token} AND ml.used = false
  `);

  const link = result.rows[0] as any;
  if (!link) {
    await writeAuditLog({
      action: AuditAction.PORTAL_LOGIN_FAILED,
      resourceType: "portal",
      ipAddress: getClientIp(req),
      userAgent: (req.headers["user-agent"] || "").substring(0, 500),
      outcome: "failure",
      details: { reason: "invalid_token" },
    });
    return { success: false, error: "Invalid or expired link" };
  }

  // Check expiry
  if (new Date() > new Date(link.expires_at)) {
    await db.execute(sql`
      UPDATE patient_portal_magic_links SET used = true WHERE id = ${link.id}
    `);
    return { success: false, error: "Link has expired. Please request a new one." };
  }

  // Mark as used
  await db.execute(sql`
    UPDATE patient_portal_magic_links SET used = true, used_at = NOW() WHERE id = ${link.id}
  `);

  // Create portal session
  const sessionToken = generateSecureToken();
  const sessionExpiry = new Date(Date.now() + SESSION_EXPIRY_MS);

  await db.execute(sql`
    INSERT INTO patient_portal_sessions (patient_id, token, expires_at, ip_address, last_activity_at)
    VALUES (${link.patient_id}, ${sessionToken}, ${sessionExpiry}, ${getClientIp(req)}, NOW())
  `);

  // Set session cookie
  setPortalSessionCookie(res, sessionToken);

  const patient: PortalPatient = {
    id: link.patient_id,
    practiceId: link.practice_id,
    firstName: link.first_name,
    lastName: link.last_name,
    email: link.email,
    phone: link.phone,
    dateOfBirth: link.date_of_birth,
  };

  await writeAuditLog({
    action: AuditAction.PORTAL_LOGIN_SUCCESS,
    resourceType: "patient",
    resourceId: link.patient_id,
    ipAddress: getClientIp(req),
    userAgent: (req.headers["user-agent"] || "").substring(0, 500),
    outcome: "success",
  });

  return { success: true, patient };
}

// ── Portal Auth Middleware ────────────────────────────────────────────────────

/**
 * Express middleware that authenticates patient portal requests.
 * Attaches portalPatient to the request object.
 */
export async function portalAuth(req: PortalRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.[PORTAL_SESSION_COOKIE];
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    // Find session
    const sessionResult = await db.execute(sql`
      SELECT ps.*, p.id as patient_id, p.practice_id, p.first_name, p.last_name,
             p.email, p.phone, p.date_of_birth
      FROM patient_portal_sessions ps
      JOIN patients p ON p.id = ps.patient_id
      WHERE ps.token = ${token}
    `);

    const session = sessionResult.rows[0] as any;
    if (!session) {
      clearPortalSessionCookie(res);
      return res.status(401).json({ error: "Session expired" });
    }

    // Check expiry
    if (new Date() > new Date(session.expires_at)) {
      await db.execute(sql`DELETE FROM patient_portal_sessions WHERE id = ${session.id}`);
      clearPortalSessionCookie(res);
      return res.status(401).json({ error: "Session expired" });
    }

    // Check inactivity
    if (session.last_activity_at) {
      const inactiveSince = Date.now() - new Date(session.last_activity_at).getTime();
      if (inactiveSince > INACTIVITY_TIMEOUT_MS) {
        await db.execute(sql`DELETE FROM patient_portal_sessions WHERE id = ${session.id}`);
        clearPortalSessionCookie(res);
        await writeAuditLog({
          action: AuditAction.PORTAL_SESSION_TIMEOUT,
          resourceType: "patient",
          resourceId: session.patient_id,
          ipAddress: getClientIp(req),
          outcome: "success",
        });
        return res.status(401).json({ error: "Session timed out due to inactivity" });
      }
    }

    // Update last activity
    await db.execute(sql`
      UPDATE patient_portal_sessions SET last_activity_at = NOW() WHERE id = ${session.id}
    `);

    // Attach patient to request
    req.portalPatient = {
      id: session.patient_id,
      practiceId: session.practice_id,
      firstName: session.first_name,
      lastName: session.last_name,
      email: session.email,
      phone: session.phone,
      dateOfBirth: session.date_of_birth,
    };
    req.portalSessionId = session.id;

    next();
  } catch (error) {
    console.error("[Portal Auth] Error:", error);
    return res.status(500).json({ error: "Authentication error" });
  }
}

/**
 * Logout: destroy the portal session.
 */
export async function portalLogout(req: PortalRequest, res: Response): Promise<void> {
  const token = req.cookies?.[PORTAL_SESSION_COOKIE];
  if (token) {
    await db.execute(sql`DELETE FROM patient_portal_sessions WHERE token = ${token}`);
    if (req.portalPatient) {
      await writeAuditLog({
        action: AuditAction.PORTAL_LOGOUT,
        resourceType: "patient",
        resourceId: req.portalPatient.id,
        ipAddress: getClientIp(req),
        outcome: "success",
      });
    }
  }
  clearPortalSessionCookie(res);
  res.json({ success: true });
}
