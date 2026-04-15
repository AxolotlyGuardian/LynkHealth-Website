/**
 * Admin Patient Management Routes
 *
 * Extracted from the monolithic admin-routes.ts to improve maintainability.
 * Handles: practice management, NPI lookup, patient search, practice locations,
 * and patient-practice assignments.
 *
 * All routes are prefixed with /api/admin/ and require adminAuth.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, sql, inArray } from "drizzle-orm";
import { practices, patients, practiceLocations, insertPracticeLocationSchema } from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { requirePermission, Permission } from "../rbac";

export function registerAdminPatientRoutes(app: Express) {
  // ============================================================
  // Practice Management
  // ============================================================

  app.get("/api/admin/practices", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const allPractices = await storage.getPractices();
      res.json(allPractices);
    } catch (error) {
      console.error("Error fetching practices:", error);
      res.status(500).json({ error: "Failed to fetch practices" });
    }
  });

  app.post("/api/admin/practices", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const data = z.object({
        name: z.string().min(1),
        npi: z.string().length(10),
        status: z.enum(["active", "inactive"]).default("active"),
        athenaId: z.string().optional(),
        billingSettings: z.record(z.any()).optional(),
      }).parse(req.body);

      const practice = await storage.createPractice(data);
      res.json(practice);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid practice data", details: error.errors });
      }
      console.error("Error creating practice:", error);
      res.status(500).json({ error: "Failed to create practice" });
    }
  });

  // ============================================================
  // Patient Search & Management
  // ============================================================

  app.get("/api/admin/patients/search", adminAuth, async (req, res) => {
    try {
      const query = req.query.q as string;
      if (!query || query.length < 2) {
        return res.json([]);
      }
      const results = await storage.searchPatients(query);
      res.json(results);
    } catch (error) {
      console.error("Error searching patients:", error);
      res.status(500).json({ error: "Failed to search patients" });
    }
  });

  app.get("/api/admin/practices/:id/patients", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const practicePatients = await storage.getPatientsByPractice(practiceId);
      res.json(practicePatients);
    } catch (error) {
      console.error("Error fetching practice patients:", error);
      res.status(500).json({ error: "Failed to fetch practice patients" });
    }
  });

  // ============================================================
  // Practice Locations
  // ============================================================

  app.get("/api/admin/practices/:id/practice-locations", adminAuth, requirePermission(Permission.VIEW_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const locations = await db.select().from(practiceLocations).where(eq(practiceLocations.practiceId, practiceId));
      res.json(locations);
    } catch (error) {
      console.error("Error fetching practice locations:", error);
      res.status(500).json({ error: "Failed to fetch practice locations" });
    }
  });

  app.post("/api/admin/practices/:id/practice-locations", adminAuth, requirePermission(Permission.MANAGE_PRACTICES), async (req, res) => {
    try {
      const practiceId = parseInt(req.params.id);
      const data = insertPracticeLocationSchema.parse({ ...req.body, practiceId });
      const [location] = await db.insert(practiceLocations).values(data).returning();
      res.json(location);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid location data", details: error.errors });
      }
      console.error("Error creating practice location:", error);
      res.status(500).json({ error: "Failed to create practice location" });
    }
  });
}
