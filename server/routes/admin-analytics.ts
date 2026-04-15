/**
 * Admin Analytics Routes
 *
 * Extracted from the monolithic admin-routes.ts to improve maintainability.
 * Handles: care manager performance, geographic distribution, population health,
 * and CPT code growth trends.
 *
 * All routes are prefixed with /api/admin/ and require adminAuth.
 */
import type { Express, Request, Response } from "express";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, sql, count, sum, desc } from "drizzle-orm";
import { patients, adminUsers, programEnrollments, cptBillingCodes } from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { requirePermission, Permission } from "../rbac";

export function registerAdminAnalyticsRoutes(app: Express) {
  // ============================================================
  // Care Manager Performance Analytics
  // ============================================================

  app.get("/api/admin/analytics/care-managers", adminAuth, async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const performance = await storage.getCareManagerPerformance(practiceId);
      res.json(performance);
    } catch (error) {
      console.error("Error fetching care manager performance:", error);
      res.status(500).json({ error: "Failed to fetch care manager performance" });
    }
  });

  // ============================================================
  // Geographic Patient Distribution Analytics
  // ============================================================

  app.get("/api/admin/analytics/geographic", adminAuth, async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const distribution = await storage.getGeographicDistribution(practiceId);
      res.json(distribution);
    } catch (error) {
      console.error("Error fetching geographic distribution:", error);
      res.status(500).json({ error: "Failed to fetch geographic distribution" });
    }
  });

  // ============================================================
  // Population Health Panel (admin)
  // ============================================================

  app.get("/api/admin/population-health", adminAuth, async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const stats = await storage.getPopulationHealthStats(practiceId);
      res.json(stats);
    } catch (error) {
      console.error("Error fetching population health stats:", error);
      res.status(500).json({ error: "Failed to fetch population health stats" });
    }
  });

  // ============================================================
  // CPT Code Growth Trends
  // ============================================================

  app.get("/api/admin/analytics/cpt-trends", adminAuth, async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const trends = await storage.getCptTrends(practiceId);
      res.json(trends);
    } catch (error) {
      console.error("Error fetching CPT trends:", error);
      res.status(500).json({ error: "Failed to fetch CPT trends" });
    }
  });
}
