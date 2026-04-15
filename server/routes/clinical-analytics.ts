/**
 * Clinical Analytics & Reporting Routes
 *
 * Extracted from the monolithic clinical-routes.ts to improve maintainability.
 * Handles: population health clinical outcomes, revenue projections,
 * billing exports, and care gap closure stats.
 *
 * All routes are prefixed with /api/clinical/ and require clinicalAuth.
 */
import type { Express, Request, Response } from "express";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, sql, count, sum, desc } from "drizzle-orm";
import { patients, programEnrollments, timeLogs } from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { practiceContext } from "../practice-context";
import { phiAuditMiddleware } from "../audit";

export function registerClinicalAnalyticsRoutes(app: Express) {
  const clinicalAuth = [adminAuth, practiceContext()];
  const adminReportsAuth = [adminAuth, (req: any, res: any, next: any) => {
    const role = req.adminUser?.role;
    if (role === "super_admin" || role === "admin") return next();
    return res.status(403).json({ error: "Admin access required" });
  }];

  // HIPAA: Audit log every clinical API request that touches PHI
  app.use("/api/clinical/reports", phiAuditMiddleware("clinical"));

  // ============================================================
  // Population Health Clinical Outcomes
  // ============================================================

  app.get("/api/clinical/population-health-clinical", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = req.practiceId;
      const stats = await storage.getClinicalPopulationHealthStats(practiceId);
      res.json(stats);
    } catch (error) {
      console.error("Error fetching clinical population health stats:", error);
      res.status(500).json({ error: "Failed to fetch clinical population health stats" });
    }
  });

  // ============================================================
  // Revenue Projections
  // ============================================================

  app.get("/api/clinical/revenue-projections", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = req.practiceId;
      const projections = await storage.getRevenueProjections(practiceId);
      res.json(projections);
    } catch (error) {
      console.error("Error fetching revenue projections:", error);
      res.status(500).json({ error: "Failed to fetch revenue projections" });
    }
  });

  // ============================================================
  // Billing Export
  // ============================================================

  app.get("/api/clinical/billing-export", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = req.practiceId;
      const month = req.query.month as string;
      const year = req.query.year as string;
      
      if (!month || !year) {
        return res.status(400).json({ error: "Month and year are required" });
      }

      const exportData = await storage.getBillingExportData(practiceId, parseInt(month), parseInt(year));
      res.json(exportData);
    } catch (error) {
      console.error("Error generating billing export:", error);
      res.status(500).json({ error: "Failed to generate billing export" });
    }
  });

  // ============================================================
  // Admin Reports (Clinical Context)
  // ============================================================

  app.get("/api/clinical/reports/cm-call-activity", ...adminReportsAuth, async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const activity = await storage.getCareManagerCallActivity(practiceId);
      res.json(activity);
    } catch (error) {
      console.error("Error fetching CM call activity:", error);
      res.status(500).json({ error: "Failed to fetch CM call activity" });
    }
  });
}
