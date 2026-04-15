/**
 * Unit Tests — Role-Based Access Control (server/rbac.ts)
 *
 * Validates role-permission mappings, the minimum necessary principle,
 * permission helpers, and cache behavior.
 *
 * The rbac module imports db.ts (via audit.ts) which requires DATABASE_URL.
 * We mock the db and schema modules to avoid needing a real database connection.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock the database module before any imports that depend on it
vi.mock("../db", () => ({
  db: {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => []),
      })),
    })),
  },
}));

// Mock the schema module
vi.mock("@shared/schema", () => ({
  auditLogs: {},
  userPermissions: {},
}));

import {
  Permission,
  FINANCIAL_PERMISSIONS,
  getRoleDefaultPermissions,
  getAllPermissions,
  getAssignablePermissions,
  hasPermission,
  clearPermissionCache,
} from "../rbac";

describe("rbac", () => {
  beforeEach(() => {
    clearPermissionCache();
  });

  // ── Role Permission Mappings ──────────────────────────────────────────────
  describe("getRoleDefaultPermissions", () => {
    it("super_admin has ALL permissions", () => {
      const perms = getRoleDefaultPermissions("super_admin");
      const allPerms = getAllPermissions();
      expect(perms).toHaveLength(allPerms.length);
      for (const p of allPerms) {
        expect(perms).toContain(p);
      }
    });

    it("admin has all permissions except financial and MANAGE_SUPER_ADMINS", () => {
      const perms = getRoleDefaultPermissions("admin");
      expect(perms).not.toContain(Permission.MANAGE_SUPER_ADMINS);
      for (const fp of FINANCIAL_PERMISSIONS) {
        expect(perms).not.toContain(fp);
      }
      // But admin should still have core permissions
      expect(perms).toContain(Permission.VIEW_DASHBOARD);
      expect(perms).toContain(Permission.MANAGE_USERS);
      expect(perms).toContain(Permission.VIEW_PATIENTS);
    });

    it("care_coordinator has clinical permissions but not financial", () => {
      const perms = getRoleDefaultPermissions("care_coordinator");
      expect(perms).toContain(Permission.VIEW_PATIENTS);
      expect(perms).toContain(Permission.MANAGE_PATIENTS);
      expect(perms).toContain(Permission.MANAGE_CLINICAL);
      expect(perms).toContain(Permission.VIEW_CALLS);
      expect(perms).toContain(Permission.MANAGE_CALLS);
      // Should NOT have financial permissions
      expect(perms).not.toContain(Permission.VIEW_BILLING);
      expect(perms).not.toContain(Permission.MANAGE_BILLING);
      expect(perms).not.toContain(Permission.MANAGE_USERS);
    });

    it("enrollment_specialist has enrollment permissions", () => {
      const perms = getRoleDefaultPermissions("enrollment_specialist");
      expect(perms).toContain(Permission.VIEW_ENROLLMENT);
      expect(perms).toContain(Permission.MANAGE_ENROLLMENT);
      expect(perms).toContain(Permission.MANAGE_PATIENTS);
      // Should NOT have clinical management
      expect(perms).not.toContain(Permission.MANAGE_CLINICAL);
      expect(perms).not.toContain(Permission.MANAGE_CALLS);
    });

    it("billing_specialist has financial permissions but not clinical management", () => {
      const perms = getRoleDefaultPermissions("billing_specialist");
      expect(perms).toContain(Permission.VIEW_BILLING);
      expect(perms).toContain(Permission.MANAGE_BILLING);
      expect(perms).toContain(Permission.VIEW_INVOICES);
      expect(perms).toContain(Permission.MANAGE_INVOICES);
      expect(perms).toContain(Permission.VIEW_ERA_EOB);
      expect(perms).toContain(Permission.MANAGE_ERA_EOB);
      expect(perms).toContain(Permission.VIEW_REVENUE);
      // Should NOT have clinical management
      expect(perms).not.toContain(Permission.MANAGE_PATIENTS);
      expect(perms).not.toContain(Permission.MANAGE_CLINICAL);
    });

    it("practice_admin has view-only access to most areas", () => {
      const perms = getRoleDefaultPermissions("practice_admin");
      expect(perms).toContain(Permission.VIEW_PATIENTS);
      expect(perms).toContain(Permission.MANAGE_PATIENTS);
      expect(perms).toContain(Permission.VIEW_CLINICAL);
      expect(perms).toContain(Permission.VIEW_ENROLLMENT);
      expect(perms).toContain(Permission.VIEW_BILLING);
      // Should NOT have management permissions for billing or users
      expect(perms).not.toContain(Permission.MANAGE_BILLING);
      expect(perms).not.toContain(Permission.MANAGE_USERS);
    });

    it("returns empty array for unknown roles", () => {
      expect(getRoleDefaultPermissions("unknown_role")).toEqual([]);
      expect(getRoleDefaultPermissions("")).toEqual([]);
    });
  });

  // ── hasPermission ─────────────────────────────────────────────────────────
  describe("hasPermission", () => {
    it("returns true when role has the permission", () => {
      expect(hasPermission("super_admin", Permission.MANAGE_SUPER_ADMINS)).toBe(true);
      expect(hasPermission("care_coordinator", Permission.VIEW_PATIENTS)).toBe(true);
      expect(hasPermission("billing_specialist", Permission.VIEW_BILLING)).toBe(true);
    });

    it("returns false when role does not have the permission", () => {
      expect(hasPermission("care_coordinator", Permission.MANAGE_BILLING)).toBe(false);
      expect(hasPermission("billing_specialist", Permission.MANAGE_CALLS)).toBe(false);
      expect(hasPermission("admin", Permission.MANAGE_SUPER_ADMINS)).toBe(false);
    });

    it("returns false for unknown roles", () => {
      expect(hasPermission("nonexistent", Permission.VIEW_DASHBOARD)).toBe(false);
    });
  });

  // ── getAllPermissions ─────────────────────────────────────────────────────
  describe("getAllPermissions", () => {
    it("returns all Permission enum values", () => {
      const all = getAllPermissions();
      expect(all.length).toBeGreaterThan(30); // We know there are 35+ permissions
      expect(all).toContain(Permission.VIEW_DASHBOARD);
      expect(all).toContain(Permission.MANAGE_SUPER_ADMINS);
    });
  });

  // ── getAssignablePermissions ──────────────────────────────────────────────
  describe("getAssignablePermissions", () => {
    it("excludes MANAGE_SUPER_ADMINS from assignable permissions", () => {
      const assignable = getAssignablePermissions();
      expect(assignable).not.toContain(Permission.MANAGE_SUPER_ADMINS);
    });

    it("excludes DROP_IN_ANY_PRACTICE from assignable permissions", () => {
      const assignable = getAssignablePermissions();
      expect(assignable).not.toContain(Permission.DROP_IN_ANY_PRACTICE);
    });

    it("includes normal permissions like VIEW_DASHBOARD", () => {
      const assignable = getAssignablePermissions();
      expect(assignable).toContain(Permission.VIEW_DASHBOARD);
      expect(assignable).toContain(Permission.MANAGE_PATIENTS);
    });
  });

  // ── Minimum Necessary Principle ───────────────────────────────────────────
  describe("minimum necessary principle", () => {
    it("no non-super_admin role has MANAGE_SUPER_ADMINS", () => {
      const roles = ["admin", "care_coordinator", "enrollment_specialist", "billing_specialist", "practice_admin"];
      for (const role of roles) {
        const perms = getRoleDefaultPermissions(role);
        expect(perms).not.toContain(Permission.MANAGE_SUPER_ADMINS);
      }
    });

    it("only billing_specialist has full financial permissions among non-admin roles", () => {
      const clinicalRoles = ["care_coordinator", "enrollment_specialist", "practice_admin"];
      for (const role of clinicalRoles) {
        const perms = getRoleDefaultPermissions(role);
        expect(perms).not.toContain(Permission.MANAGE_BILLING);
        expect(perms).not.toContain(Permission.MANAGE_INVOICES);
        expect(perms).not.toContain(Permission.MANAGE_ERA_EOB);
      }
    });

    it("care_coordinator cannot manage users", () => {
      const perms = getRoleDefaultPermissions("care_coordinator");
      expect(perms).not.toContain(Permission.MANAGE_USERS);
    });
  });

  // ── FINANCIAL_PERMISSIONS constant ────────────────────────────────────────
  describe("FINANCIAL_PERMISSIONS", () => {
    it("contains all billing-related permissions", () => {
      expect(FINANCIAL_PERMISSIONS).toContain(Permission.VIEW_BILLING);
      expect(FINANCIAL_PERMISSIONS).toContain(Permission.MANAGE_BILLING);
      expect(FINANCIAL_PERMISSIONS).toContain(Permission.VIEW_INVOICES);
      expect(FINANCIAL_PERMISSIONS).toContain(Permission.MANAGE_INVOICES);
      expect(FINANCIAL_PERMISSIONS).toContain(Permission.VIEW_ERA_EOB);
      expect(FINANCIAL_PERMISSIONS).toContain(Permission.MANAGE_ERA_EOB);
      expect(FINANCIAL_PERMISSIONS).toContain(Permission.VIEW_REVENUE);
    });

    it("does not contain non-financial permissions", () => {
      expect(FINANCIAL_PERMISSIONS).not.toContain(Permission.VIEW_PATIENTS);
      expect(FINANCIAL_PERMISSIONS).not.toContain(Permission.MANAGE_CALLS);
    });
  });
});
