/**
 * Clinical Integration Routes
 *
 * Extracted from the monolithic clinical-routes.ts to improve maintainability.
 * Handles: RPM device integrations (Tenovi), EHR sync (ThoroughCare),
 * and CSV/XLSX bulk data imports.
 *
 * All routes are prefixed with /api/clinical/ and require clinicalAuth.
 */
import type { Express, Request, Response } from "express";
import multer from "multer";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, desc, sql } from "drizzle-orm";
import { csvImportLogs, insertCsvImportLogSchema } from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { practiceContext } from "../practice-context";
import { phiAuditMiddleware } from "../audit";

const upload = multer({ storage: multer.memoryStorage() });

export function registerClinicalIntegrationRoutes(app: Express) {
  const clinicalAuth = [adminAuth, practiceContext()];
  const adminOnly = (req: any, res: any, next: any) => {
    const role = req.adminUser?.role;
    if (role === "super_admin" || role === "admin") return next();
    return res.status(403).json({ error: "Admin access required" });
  };

  // HIPAA: Audit log every clinical API request that touches PHI
  app.use("/api/clinical/import", phiAuditMiddleware("clinical"));

  // ============================================================
  // CSV / XLSX Import Utility
  // ============================================================

  app.post("/api/clinical/import/preview", ...clinicalAuth, adminOnly, upload.single("file"), async (req: any, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file uploaded" });
      
      const preview = await storage.previewPatientImport(req.file.buffer, req.file.originalname);
      res.json(preview);
    } catch (error) {
      console.error("Error previewing import:", error);
      res.status(500).json({ error: "Failed to preview import" });
    }
  });

  app.post("/api/clinical/import/commit", ...clinicalAuth, adminOnly, upload.single("file"), async (req: any, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file uploaded" });
      
      const result = await storage.commitPatientImport(req.file.buffer, req.file.originalname, req.adminUser?.id);
      res.json(result);
    } catch (error) {
      console.error("Error committing import:", error);
      res.status(500).json({ error: "Failed to commit import" });
    }
  });

  app.get("/api/clinical/import/logs", ...clinicalAuth, adminOnly, async (req: any, res) => {
    try {
      const logs = await db.select().from(csvImportLogs).orderBy(desc(csvImportLogs.createdAt));
      res.json(logs);
    } catch (error) {
      console.error("Error fetching import logs:", error);
      res.status(500).json({ error: "Failed to fetch import logs" });
    }
  });
}
