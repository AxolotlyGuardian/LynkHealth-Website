/**
 * Unit Tests — HIPAA Audit Logging (server/audit.ts)
 *
 * Validates audit action enum completeness, the getClientIp helper,
 * auditFromRequest context extraction, and PHI audit middleware behavior.
 *
 * The audit module imports db.ts which requires DATABASE_URL.
 * We mock the db module to avoid needing a real database connection.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";

// Mock the database module before any imports that depend on it
vi.mock("../db", () => ({
  db: {},
}));

// Mock the schema module
vi.mock("@shared/schema", () => ({
  auditLogs: {},
  userPermissions: {},
}));

import { AuditAction, getClientIp, auditFromRequest } from "../audit";
import type { Request } from "express";

describe("audit", () => {
  // ── AuditAction Enum ──────────────────────────────────────────────────────
  describe("AuditAction enum", () => {
    it("contains all required authentication events", () => {
      expect(AuditAction.LOGIN_SUCCESS).toBe("LOGIN_SUCCESS");
      expect(AuditAction.LOGIN_FAILURE).toBe("LOGIN_FAILURE");
      expect(AuditAction.LOGOUT).toBe("LOGOUT");
      expect(AuditAction.SESSION_EXPIRED).toBe("SESSION_EXPIRED");
      expect(AuditAction.ACCOUNT_LOCKED).toBe("ACCOUNT_LOCKED");
    });

    it("contains all required PHI access events", () => {
      expect(AuditAction.PHI_CREATE).toBe("PHI_CREATE");
      expect(AuditAction.PHI_READ).toBe("PHI_READ");
      expect(AuditAction.PHI_UPDATE).toBe("PHI_UPDATE");
      expect(AuditAction.PHI_DELETE).toBe("PHI_DELETE");
      expect(AuditAction.PHI_EXPORT).toBe("PHI_EXPORT");
    });

    it("contains MFA events", () => {
      expect(AuditAction.MFA_ENABLED).toBe("MFA_ENABLED");
      expect(AuditAction.MFA_DISABLED).toBe("MFA_DISABLED");
      expect(AuditAction.MFA_SUCCESS).toBe("MFA_SUCCESS");
      expect(AuditAction.MFA_FAILED).toBe("MFA_FAILED");
    });

    it("contains consent events for HIPAA compliance", () => {
      expect(AuditAction.CONSENT_CAPTURED).toBe("CONSENT_CAPTURED");
      expect(AuditAction.CONSENT_REVOKED).toBe("CONSENT_REVOKED");
    });

    it("contains voice/call events for ambient AI audit trail", () => {
      expect(AuditAction.CALL_SESSION_CREATED).toBe("CALL_SESSION_CREATED");
      expect(AuditAction.CALL_SESSION_ENDED).toBe("CALL_SESSION_ENDED");
      expect(AuditAction.CALL_TRANSCRIBED).toBe("CALL_TRANSCRIBED");
      expect(AuditAction.SOAP_NOTE_GENERATED).toBe("SOAP_NOTE_GENERATED");
      expect(AuditAction.SOAP_NOTE_SIGNED).toBe("SOAP_NOTE_SIGNED");
    });

    it("has a minimum number of auditable events (comprehensive coverage)", () => {
      const allActions = Object.values(AuditAction);
      // We expect at least 40 distinct audit events for HIPAA compliance
      expect(allActions.length).toBeGreaterThanOrEqual(40);
    });
  });

  // ── getClientIp ───────────────────────────────────────────────────────────
  describe("getClientIp", () => {
    it("extracts IP from x-forwarded-for header (proxy)", () => {
      const req = {
        headers: { "x-forwarded-for": "203.0.113.50, 70.41.3.18" },
        ip: "127.0.0.1",
        socket: { remoteAddress: "127.0.0.1" },
      } as unknown as Request;
      expect(getClientIp(req)).toBe("203.0.113.50");
    });

    it("falls back to req.ip when no x-forwarded-for", () => {
      const req = {
        headers: {},
        ip: "192.168.1.100",
        socket: { remoteAddress: "127.0.0.1" },
      } as unknown as Request;
      expect(getClientIp(req)).toBe("192.168.1.100");
    });

    it("falls back to socket.remoteAddress as last resort", () => {
      const req = {
        headers: {},
        ip: undefined,
        socket: { remoteAddress: "10.0.0.1" },
      } as unknown as Request;
      expect(getClientIp(req)).toBe("10.0.0.1");
    });

    it("returns 'unknown' when no IP information is available", () => {
      const req = {
        headers: {},
        ip: undefined,
        socket: { remoteAddress: undefined },
      } as unknown as Request;
      expect(getClientIp(req)).toBe("unknown");
    });
  });

  // ── auditFromRequest ─────────────────────────────────────────────────────
  describe("auditFromRequest", () => {
    it("populates user context from req.adminUser", () => {
      const req = {
        headers: { "user-agent": "Mozilla/5.0 Test Browser" },
        ip: "192.168.1.1",
        socket: { remoteAddress: "192.168.1.1" },
        adminUser: { id: 42, email: "admin@lynkhealth.com", role: "admin" },
      } as unknown as Request;

      const entry = auditFromRequest(req, {
        action: AuditAction.PHI_READ,
        resourceType: "patient",
        resourceId: "123",
        outcome: "success",
      });

      expect(entry.userId).toBe(42);
      expect(entry.userEmail).toBe("admin@lynkhealth.com");
      expect(entry.userRole).toBe("admin");
      expect(entry.ipAddress).toBe("192.168.1.1");
      expect(entry.userAgent).toBe("Mozilla/5.0 Test Browser");
      expect(entry.action).toBe(AuditAction.PHI_READ);
      expect(entry.resourceType).toBe("patient");
      expect(entry.resourceId).toBe("123");
    });

    it("handles missing adminUser gracefully", () => {
      const req = {
        headers: {},
        ip: "10.0.0.1",
        socket: { remoteAddress: "10.0.0.1" },
      } as unknown as Request;

      const entry = auditFromRequest(req, {
        action: AuditAction.LOGIN_FAILURE,
        resourceType: "auth",
        outcome: "failure",
      });

      expect(entry.userId).toBeUndefined();
      expect(entry.userEmail).toBeUndefined();
      expect(entry.userRole).toBeUndefined();
    });

    it("truncates excessively long user-agent strings", () => {
      const longUA = "A".repeat(1000);
      const req = {
        headers: { "user-agent": longUA },
        ip: "10.0.0.1",
        socket: { remoteAddress: "10.0.0.1" },
      } as unknown as Request;

      const entry = auditFromRequest(req, {
        action: AuditAction.LOGIN_SUCCESS,
        resourceType: "auth",
        outcome: "success",
      });

      expect(entry.userAgent!.length).toBe(500);
    });
  });
});
