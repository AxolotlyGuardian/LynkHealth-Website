/**
 * MFA (Multi-Factor Authentication) Module - V-01 Fix
 *
 * Implements TOTP-based MFA using the otplib library.
 * The login flow becomes two steps:
 *   1. POST /api/admin/login  → verifies password, returns { mfaRequired: true, challengeToken }
 *   2. POST /api/admin/mfa/verify → verifies TOTP code, returns full session token
 *
 * Setup flow:
 *   1. POST /api/admin/mfa/setup  → generates secret + QR code URI
 *   2. POST /api/admin/mfa/confirm → verifies first TOTP code, enables MFA + issues backup codes
 *   3. POST /api/admin/mfa/disable → disables MFA (requires current TOTP code)
 */

import * as otplib from "otplib";
import QRCode from "qrcode";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { db } from "./db";
import { mfaPendingSessions, userMfaConfig } from "@shared/schema";
import { eq, lt } from "drizzle-orm";
import { encryptField, decryptField } from "./encryption";
import { writeAuditLog, AuditAction, getClientIp } from "./audit";
import type { Express, Request, Response } from "express";
import { adminAuth } from "./admin-routes";

// TOTP window: allow 1 step before/after for clock drift
otplib.authenticator.options = { window: 1 };

const APP_NAME = "LynkHealth";
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ============================================================
// Internal helpers
// ============================================================

/** Generate 10 single-use backup codes (8 chars each). */
async function generateBackupCodes(): Promise<{ plain: string[]; hashed: string[] }> {
  const plain: string[] = [];
  const hashed: string[] = [];
  for (let i = 0; i < 10; i++) {
    const code = crypto.randomBytes(4).toString("hex").toUpperCase(); // e.g. "A3F2B1C9"
    plain.push(code);
    hashed.push(await bcrypt.hash(code, 12));
  }
  return { plain, hashed };
}

/** Clean up expired MFA pending sessions. */
async function pruneExpiredChallenges(): Promise<void> {
  await db.delete(mfaPendingSessions).where(lt(mfaPendingSessions.expiresAt, new Date()));
}

// ============================================================
// Exported helpers used by admin-routes.ts login flow
// ============================================================

/** Check if MFA is enabled for a given user. */
export async function isMfaEnabled(userId: number): Promise<boolean> {
  const [config] = await db.select().from(userMfaConfig).where(eq(userMfaConfig.userId, userId));
  return config?.isEnabled === 1;
}

/**
 * Create a short-lived MFA challenge token after password verification succeeds.
 * Returns the raw challenge token to send to the client.
 */
export async function createMfaChallenge(userId: number, ipAddress: string): Promise<string> {
  await pruneExpiredChallenges();
  // Remove any existing challenge for this user
  await db.delete(mfaPendingSessions).where(eq(mfaPendingSessions.userId, userId));
  const challengeToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + MFA_CHALLENGE_TTL_MS);
  await db.insert(mfaPendingSessions).values({ userId, challengeToken, expiresAt, ipAddress });
  return challengeToken;
}

/**
 * Verify a TOTP code (or backup code) against a pending MFA challenge.
 * Returns the userId if valid, null otherwise.
 */
export async function verifyMfaChallenge(
  challengeToken: string,
  totpCode: string,
  clientIp: string
): Promise<number | null> {
  await pruneExpiredChallenges();
  const [challenge] = await db
    .select()
    .from(mfaPendingSessions)
    .where(eq(mfaPendingSessions.challengeToken, challengeToken));

  if (!challenge) return null;
  if (new Date(challenge.expiresAt) < new Date()) return null;
  // IP binding: reject if IP changed between password step and MFA step
  if (challenge.ipAddress && challenge.ipAddress !== clientIp) return null;

  const [config] = await db.select().from(userMfaConfig).where(eq(userMfaConfig.userId, challenge.userId));
  if (!config || config.isEnabled !== 1) return null;

  const secret = decryptField(config.totpSecret);
  const isValidTotp = otplib.authenticator.verify({ token: totpCode.replace(/\s/g, ""), secret });

  if (isValidTotp) {
    // Consume the challenge
    await db.delete(mfaPendingSessions).where(eq(mfaPendingSessions.challengeToken, challengeToken));
    await db.update(userMfaConfig).set({ lastUsedAt: new Date() }).where(eq(userMfaConfig.userId, challenge.userId));
    return challenge.userId;
  }

  // Check backup codes
  const backupCodes: string[] = JSON.parse(config.backupCodes);
  for (let i = 0; i < backupCodes.length; i++) {
    if (await bcrypt.compare(totpCode.replace(/\s/g, ""), backupCodes[i])) {
      // Consume the backup code (remove it from the array)
      backupCodes.splice(i, 1);
      await db.update(userMfaConfig)
        .set({ backupCodes: JSON.stringify(backupCodes), lastUsedAt: new Date() })
        .where(eq(userMfaConfig.userId, challenge.userId));
      await db.delete(mfaPendingSessions).where(eq(mfaPendingSessions.challengeToken, challengeToken));
      return challenge.userId;
    }
  }

  return null;
}

// ============================================================
// MFA Management Routes
// ============================================================

export function registerMfaRoutes(app: Express) {
  /**
   * POST /api/admin/mfa/setup
   * Generates a new TOTP secret and returns a QR code URI for the authenticator app.
   * Does NOT enable MFA yet — user must confirm with a valid code first.
   */
  app.post("/api/admin/mfa/setup", adminAuth, async (req: any, res: Response) => {
    try {
      const userId = req.adminUser.id;
      const email = req.adminUser.email;

      // Generate a new TOTP secret
      const secret = otplib.authenticator.generateSecret();
      const otpAuthUrl = otplib.authenticator.keyuri(email, APP_NAME, secret);
      const qrCodeDataUrl = await QRCode.toDataURL(otpAuthUrl);

      // Store the secret (encrypted) as a pending setup — isEnabled = 0
      const encryptedSecret = encryptField(secret);
      const { hashed: hashedBackupCodes } = await generateBackupCodes();

      const existing = await db.select().from(userMfaConfig).where(eq(userMfaConfig.userId, userId));
      if (existing.length > 0) {
        await db.update(userMfaConfig)
          .set({ totpSecret: encryptedSecret, backupCodes: JSON.stringify(hashedBackupCodes), isEnabled: 0 })
          .where(eq(userMfaConfig.userId, userId));
      } else {
        await db.insert(userMfaConfig).values({
          userId,
          totpSecret: encryptedSecret,
          backupCodes: JSON.stringify(hashedBackupCodes),
          isEnabled: 0,
        });
      }

      res.json({ success: true, qrCodeDataUrl, otpAuthUrl });
    } catch (error) {
      console.error("[MFA] Setup error:", error);
      res.status(500).json({ error: "Failed to set up MFA" });
    }
  });

  /**
   * POST /api/admin/mfa/confirm
   * Confirms MFA setup by verifying the first TOTP code.
   * Enables MFA and returns the 10 plaintext backup codes (shown once).
   */
  app.post("/api/admin/mfa/confirm", adminAuth, async (req: any, res: Response) => {
    try {
      const userId = req.adminUser.id;
      const { totpCode } = req.body;
      if (!totpCode) return res.status(400).json({ error: "TOTP code required" });

      const [config] = await db.select().from(userMfaConfig).where(eq(userMfaConfig.userId, userId));
      if (!config) return res.status(400).json({ error: "MFA setup not initiated. Call /setup first." });

      const secret = decryptField(config.totpSecret);
      const isValid = otplib.authenticator.verify({ token: totpCode.replace(/\s/g, ""), secret });
      if (!isValid) return res.status(400).json({ error: "Invalid TOTP code. Please try again." });

      // Generate fresh backup codes to return to the user (shown only once)
      const { plain: plainBackupCodes, hashed: hashedBackupCodes } = await generateBackupCodes();

      await db.update(userMfaConfig)
        .set({ isEnabled: 1, enabledAt: new Date(), backupCodes: JSON.stringify(hashedBackupCodes) })
        .where(eq(userMfaConfig.userId, userId));

      await writeAuditLog({
        action: AuditAction.MFA_ENABLED,
        userId,
        resourceType: "user",
        resourceId: String(userId),
        ipAddress: getClientIp(req),
        outcome: "success",
      });

      res.json({ success: true, backupCodes: plainBackupCodes });
    } catch (error) {
      console.error("[MFA] Confirm error:", error);
      res.status(500).json({ error: "Failed to confirm MFA setup" });
    }
  });

  /**
   * POST /api/admin/mfa/verify
   * Second step of login: verify TOTP code against a pending challenge.
   * On success, issues a full admin session and returns the session token.
   */
  app.post("/api/admin/mfa/verify", async (req: Request, res: Response) => {
    try {
      const { challengeToken, totpCode } = req.body;
      if (!challengeToken || !totpCode) {
        return res.status(400).json({ error: "challengeToken and totpCode are required" });
      }

      const clientIp = getClientIp(req);
      const userId = await verifyMfaChallenge(challengeToken, totpCode, clientIp);

      if (!userId) {
        await writeAuditLog({
          action: AuditAction.MFA_FAILED,
          resourceType: "user",
          ipAddress: clientIp,
          outcome: "failure",
          details: { reason: "invalid_totp" },
        });
        return res.status(401).json({ error: "Invalid or expired MFA code" });
      }

      // Import session creation from admin-routes (lazy to avoid circular deps)
      const { createFullSession } = await import("./admin-routes");
      const sessionData = await createFullSession(userId, clientIp, req);

      await writeAuditLog({
        action: AuditAction.MFA_SUCCESS,
        userId,
        resourceType: "user",
        resourceId: String(userId),
        ipAddress: clientIp,
        userAgent: (req.headers["user-agent"] || "").substring(0, 500),
        outcome: "success",
      });

      res.json(sessionData);
    } catch (error) {
      console.error("[MFA] Verify error:", error);
      res.status(500).json({ error: "MFA verification failed" });
    }
  });

  /**
   * GET /api/admin/mfa/status
   * Returns whether MFA is enabled for the current user.
   */
  app.get("/api/admin/mfa/status", adminAuth, async (req: any, res: Response) => {
    try {
      const enabled = await isMfaEnabled(req.adminUser.id);
      res.json({ mfaEnabled: enabled });
    } catch (error) {
      res.status(500).json({ error: "Failed to get MFA status" });
    }
  });

  /**
   * POST /api/admin/mfa/disable
   * Disables MFA for the current user. Requires a valid TOTP code as confirmation.
   */
  app.post("/api/admin/mfa/disable", adminAuth, async (req: any, res: Response) => {
    try {
      const userId = req.adminUser.id;
      const { totpCode } = req.body;
      if (!totpCode) return res.status(400).json({ error: "TOTP code required to disable MFA" });

      const [config] = await db.select().from(userMfaConfig).where(eq(userMfaConfig.userId, userId));
      if (!config || config.isEnabled !== 1) return res.status(400).json({ error: "MFA is not enabled" });

      const secret = decryptField(config.totpSecret);
      const isValid = otplib.authenticator.verify({ token: totpCode.replace(/\s/g, ""), secret });
      if (!isValid) return res.status(400).json({ error: "Invalid TOTP code" });

      await db.update(userMfaConfig).set({ isEnabled: 0 }).where(eq(userMfaConfig.userId, userId));

      await writeAuditLog({
        action: AuditAction.MFA_DISABLED,
        userId,
        resourceType: "user",
        resourceId: String(userId),
        ipAddress: getClientIp(req),
        outcome: "success",
      });

      res.json({ success: true });
    } catch (error) {
      console.error("[MFA] Disable error:", error);
      res.status(500).json({ error: "Failed to disable MFA" });
    }
  });
}
