/**
 * Admin Billing Routes
 *
 * Extracted from the monolithic admin-routes.ts to improve maintainability.
 * Handles: billing codes, invoice rates, invoice generation/management,
 * ERA/EOB uploads and parsing, revenue analytics.
 *
 * All routes are prefixed with /api/admin/ and require adminAuth.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { cptBillingCodes, eraUploads, eraLineItems, practices } from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { requirePermission, Permission } from "../rbac";
import { secureUpload, validateFileContent, handleUploadError } from "../file-security";
import { parse835, mapCptToProgram } from "../era-parser";
import { parsePdfEob, is835Content } from "../pdf-eob-parser";
import { parseEobWithOcr } from "../pdf-ocr-eob-parser";
import { writeAuditLog, auditFromRequest, AuditAction } from "../audit";

export function registerAdminBillingRoutes(app: Express) {
  // ============================================================
  // Billing Codes CRUD
  // ============================================================

  app.get("/api/admin/billing-codes", adminAuth, async (req, res) => {
    try {
      const practiceId = req.query.practiceId ? parseInt(req.query.practiceId as string) : undefined;
      const codes = await storage.getBillingCodes(practiceId);
      res.json(codes);
    } catch (error) {
      console.error("Error fetching billing codes:", error);
      res.status(500).json({ error: "Failed to fetch billing codes" });
    }
  });

  app.post("/api/admin/billing-codes", adminAuth, async (req, res) => {
    try {
      const data = z.object({
        cptCode: z.string().min(1),
        description: z.string().min(1),
        programType: z.string().min(1),
        timeRequirementMinutes: z.number().int().min(0).optional(),
        rateOverride: z.string().optional(),
        practiceId: z.number().int().optional(),
      }).parse(req.body);

      const code = await db.insert(cptBillingCodes).values(data).returning();
      res.json(code[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid billing code data", details: error.errors });
      }
      console.error("Error creating billing code:", error);
      res.status(500).json({ error: "Failed to create billing code" });
    }
  });

  app.put("/api/admin/billing-codes/:id", adminAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const data = z.object({
        cptCode: z.string().min(1).optional(),
        description: z.string().min(1).optional(),
        programType: z.string().min(1).optional(),
        timeRequirementMinutes: z.number().int().min(0).optional(),
        rateOverride: z.string().optional(),
        practiceId: z.number().int().optional(),
      }).parse(req.body);

      const updated = await db.update(cptBillingCodes).set(data).where(eq(cptBillingCodes.id, id)).returning();
      if (!updated.length) return res.status(404).json({ error: "Billing code not found" });
      res.json(updated[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid billing code data", details: error.errors });
      }
      console.error("Error updating billing code:", error);
      res.status(500).json({ error: "Failed to update billing code" });
    }
  });

  app.delete("/api/admin/billing-codes/:id", adminAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await db.delete(cptBillingCodes).where(eq(cptBillingCodes.id, id));
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting billing code:", error);
      res.status(500).json({ error: "Failed to delete billing code" });
    }
  });

  // ============================================================
  // Invoice Rates
  // ============================================================

  app.get("/api/admin/invoice-rates/:practiceId/:year", adminAuth, async (req, res) => {
    try {
      const practiceId = parseInt(req.params.practiceId);
      const year = parseInt(req.params.year);
      const rates = await storage.getInvoiceRates(practiceId, year);
      res.json(rates);
    } catch (error) {
      console.error("Error fetching invoice rates:", error);
      res.status(500).json({ error: "Failed to fetch invoice rates" });
    }
  });

  app.put("/api/admin/invoice-rates", adminAuth, async (req, res) => {
    try {
      const data = z.object({
        practiceId: z.number().int(),
        year: z.number().int(),
        rates: z.array(z.object({
          cptCode: z.string(),
          rate: z.string(),
        })),
      }).parse(req.body);

      for (const rate of data.rates) {
        await storage.upsertInvoiceRate(data.practiceId, data.year, rate.cptCode, rate.rate);
      }
      res.json({ success: true });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid rate data", details: error.errors });
      }
      console.error("Error updating invoice rates:", error);
      res.status(500).json({ error: "Failed to update invoice rates" });
    }
  });
}
