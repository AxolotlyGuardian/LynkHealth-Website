/**
 * FHIR Administration Routes
 *
 * Admin-facing endpoints for managing FHIR integrations:
 * - API key management
 * - ADT feed configuration
 * - Integration monitoring and logs
 * - Data mapping configuration
 */
import type { Express, Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { z } from "zod";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { processAdtEvent, parseHl7v2Message, AdtEvent } from "../fhir/adt-processor";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void;

export function registerFhirAdminRoutes(app: Express, adminAuth: AuthMiddleware) {

  // ══════════════════════════════════════════════════════════════════════════
  // API KEY MANAGEMENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/admin/fhir/api-keys
   * List all FHIR API keys for the organization.
   */
  app.get("/api/admin/fhir/api-keys", adminAuth, async (req: Request, res: Response) => {
    try {
      const result = await db.execute(sql`
        SELECT id, name, organization_id, scopes, is_active,
               created_at, expires_at, last_used_at,
               SUBSTRING(key_hash, 1, 8) || '...' as key_preview
        FROM fhir_api_keys
        ORDER BY created_at DESC
      `);
      res.json(result.rows);
    } catch (error) {
      console.error("[FHIR Admin] List keys error:", error);
      res.status(500).json({ error: "Failed to list API keys" });
    }
  });

  /**
   * POST /api/admin/fhir/api-keys
   * Create a new FHIR API key. Returns the key only once.
   */
  app.post("/api/admin/fhir/api-keys", adminAuth, async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        name: z.string().min(1).max(100),
        organizationId: z.number(),
        scopes: z.array(z.enum(["read", "write", "*"])).default(["read"]),
        expiresInDays: z.number().optional(),
      });
      const data = schema.parse(req.body);

      // Generate a secure API key
      const rawKey = `lh_fhir_${crypto.randomBytes(32).toString("hex")}`;
      const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
      const expiresAt = data.expiresInDays
        ? new Date(Date.now() + data.expiresInDays * 86400000).toISOString()
        : null;

      await db.execute(sql`
        INSERT INTO fhir_api_keys (name, organization_id, key_hash, scopes, is_active, expires_at)
        VALUES (${data.name}, ${data.organizationId}, ${keyHash}, ${JSON.stringify(data.scopes)}, true, ${expiresAt})
      `);

      // Return the raw key only once — it cannot be retrieved again
      res.status(201).json({
        key: rawKey,
        name: data.name,
        scopes: data.scopes,
        expiresAt,
        warning: "Save this key securely. It cannot be retrieved again.",
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input", details: error.errors });
      }
      console.error("[FHIR Admin] Create key error:", error);
      res.status(500).json({ error: "Failed to create API key" });
    }
  });

  /**
   * DELETE /api/admin/fhir/api-keys/:id
   * Revoke a FHIR API key.
   */
  app.delete("/api/admin/fhir/api-keys/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await db.execute(sql`
        UPDATE fhir_api_keys SET is_active = false WHERE id = ${id}
      `);
      res.json({ success: true });
    } catch (error) {
      console.error("[FHIR Admin] Revoke key error:", error);
      res.status(500).json({ error: "Failed to revoke API key" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADT FEED MANAGEMENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * POST /api/admin/fhir/adt/webhook
   * Receive ADT events via webhook (FHIR R4 format).
   */
  app.post("/api/admin/fhir/adt/webhook", async (req: Request, res: Response) => {
    try {
      // Validate webhook secret
      const webhookSecret = req.headers["x-webhook-secret"] as string;
      if (!webhookSecret || webhookSecret !== process.env.ADT_WEBHOOK_SECRET) {
        return res.status(401).json({ error: "Invalid webhook secret" });
      }

      const event = req.body as AdtEvent;
      if (!event.eventType || !event.patient) {
        return res.status(400).json({ error: "Invalid ADT event format" });
      }

      const result = await processAdtEvent(event, req.ip || "unknown");
      res.json(result);
    } catch (error) {
      console.error("[FHIR Admin] ADT webhook error:", error);
      res.status(500).json({ error: "Failed to process ADT event" });
    }
  });

  /**
   * POST /api/admin/fhir/adt/hl7
   * Receive raw HL7v2 ADT messages.
   */
  app.post("/api/admin/fhir/adt/hl7", async (req: Request, res: Response) => {
    try {
      // Validate webhook secret
      const webhookSecret = req.headers["x-webhook-secret"] as string;
      if (!webhookSecret || webhookSecret !== process.env.ADT_WEBHOOK_SECRET) {
        return res.status(401).json({ error: "Invalid webhook secret" });
      }

      const rawMessage = typeof req.body === "string" ? req.body : req.body.message;
      if (!rawMessage) {
        return res.status(400).json({ error: "Missing HL7 message body" });
      }

      const event = parseHl7v2Message(rawMessage);
      if (!event) {
        return res.status(400).json({ error: "Failed to parse HL7v2 message" });
      }

      const result = await processAdtEvent(event, req.ip || "unknown");
      res.json(result);
    } catch (error) {
      console.error("[FHIR Admin] HL7 webhook error:", error);
      res.status(500).json({ error: "Failed to process HL7 message" });
    }
  });

  /**
   * GET /api/admin/fhir/adt/messages
   * List recent ADT messages with processing status.
   */
  app.get("/api/admin/fhir/adt/messages", adminAuth, async (req: Request, res: Response) => {
    try {
      const status = req.query.status as string | undefined;
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);

      let whereClause = sql`WHERE 1=1`;
      if (status) whereClause = sql`${whereClause} AND am.status = ${status}`;

      const result = await db.execute(sql`
        SELECT am.*,
               p.first_name || ' ' || p.last_name as matched_patient_name
        FROM adt_messages am
        LEFT JOIN patients p ON p.id = am.matched_patient_id
        ${whereClause}
        ORDER BY am.received_at DESC
        LIMIT ${limit}
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[FHIR Admin] List ADT messages error:", error);
      res.status(500).json({ error: "Failed to list ADT messages" });
    }
  });

  /**
   * GET /api/admin/fhir/adt/stats
   * Get ADT feed statistics.
   */
  app.get("/api/admin/fhir/adt/stats", adminAuth, async (req: Request, res: Response) => {
    try {
      const result = await db.execute(sql`
        SELECT
          COUNT(*) as total_messages,
          COUNT(CASE WHEN status = 'processed' THEN 1 END) as processed,
          COUNT(CASE WHEN status = 'unmatched' THEN 1 END) as unmatched,
          COUNT(CASE WHEN status = 'error' THEN 1 END) as errors,
          COUNT(CASE WHEN received_at >= NOW() - INTERVAL '24 hours' THEN 1 END) as last_24h,
          COUNT(CASE WHEN received_at >= NOW() - INTERVAL '7 days' THEN 1 END) as last_7d,
          COUNT(DISTINCT sending_facility) as unique_facilities,
          COUNT(DISTINCT matched_patient_id) FILTER (WHERE matched_patient_id IS NOT NULL) as unique_patients
        FROM adt_messages
      `);

      const eventBreakdown = await db.execute(sql`
        SELECT event_type, COUNT(*) as count
        FROM adt_messages
        WHERE received_at >= NOW() - INTERVAL '30 days'
        GROUP BY event_type
        ORDER BY count DESC
      `);

      res.json({
        summary: result.rows[0] || {},
        eventBreakdown: eventBreakdown.rows,
      });
    } catch (error) {
      console.error("[FHIR Admin] ADT stats error:", error);
      res.status(500).json({ error: "Failed to load ADT stats" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // INTEGRATION MONITORING
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/admin/fhir/integrations
   * List configured FHIR integrations and their health status.
   */
  app.get("/api/admin/fhir/integrations", adminAuth, async (req: Request, res: Response) => {
    try {
      const result = await db.execute(sql`
        SELECT fi.*,
               (SELECT COUNT(*) FROM adt_messages WHERE sending_facility = fi.facility_name AND received_at >= NOW() - INTERVAL '24 hours') as messages_24h,
               (SELECT MAX(received_at) FROM adt_messages WHERE sending_facility = fi.facility_name) as last_message_at
        FROM fhir_integrations fi
        ORDER BY fi.name ASC
      `);
      res.json(result.rows);
    } catch (error) {
      console.error("[FHIR Admin] List integrations error:", error);
      res.status(500).json({ error: "Failed to list integrations" });
    }
  });

  /**
   * POST /api/admin/fhir/integrations
   * Configure a new FHIR integration.
   */
  app.post("/api/admin/fhir/integrations", adminAuth, async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        name: z.string().min(1),
        facilityName: z.string().min(1),
        type: z.enum(["adt_feed", "fhir_api", "hl7v2"]),
        endpointUrl: z.string().url().optional(),
        authType: z.enum(["bearer", "basic", "oauth2", "webhook_secret"]).optional(),
        isActive: z.boolean().default(true),
        notes: z.string().optional(),
      });
      const data = schema.parse(req.body);

      const result = await db.execute(sql`
        INSERT INTO fhir_integrations (name, facility_name, type, endpoint_url, auth_type, is_active, notes)
        VALUES (${data.name}, ${data.facilityName}, ${data.type}, ${data.endpointUrl || null}, ${data.authType || null}, ${data.isActive}, ${data.notes || null})
        RETURNING *
      `);

      res.status(201).json(result.rows[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input", details: error.errors });
      }
      console.error("[FHIR Admin] Create integration error:", error);
      res.status(500).json({ error: "Failed to create integration" });
    }
  });

  /**
   * PATCH /api/admin/fhir/integrations/:id
   * Update a FHIR integration configuration.
   */
  app.patch("/api/admin/fhir/integrations/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { isActive, notes, endpointUrl } = req.body;

      await db.execute(sql`
        UPDATE fhir_integrations SET
          is_active = COALESCE(${isActive ?? null}, is_active),
          notes = COALESCE(${notes ?? null}, notes),
          endpoint_url = COALESCE(${endpointUrl ?? null}, endpoint_url),
          updated_at = NOW()
        WHERE id = ${id}
      `);

      res.json({ success: true });
    } catch (error) {
      console.error("[FHIR Admin] Update integration error:", error);
      res.status(500).json({ error: "Failed to update integration" });
    }
  });
}
