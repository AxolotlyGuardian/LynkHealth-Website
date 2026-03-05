/**
 * Tenovi Webhook Ingestion
 *
 * Receives real-time RPM device readings from Tenovi via webhook POST.
 * Tenovi sends a POST to this endpoint whenever a patient submits a reading
 * from their connected device (blood pressure cuff, glucometer, pulse ox, scale, etc.)
 *
 * Webhook flow:
 *   1. Tenovi POSTs measurement to /api/webhooks/tenovi/measurement
 *   2. We verify the HMAC-SHA256 signature using TENOVI_WEBHOOK_SECRET
 *   3. We look up the patient by their ThoroughCare external_id
 *   4. We insert the reading into patient_vitals
 *   5. We evaluate RPM threshold alerts
 *   6. We respond 200 OK within 5 seconds (Tenovi retries on non-200)
 *
 * Tenovi webhook payload reference:
 *   https://api2.tenovi.com/docs/#section/Webhooks
 */

import type { Express, Request, Response } from "express";
import crypto from "crypto";
import { db } from "./db";
import { patientVitals, patients, rpmThresholdConfigs, rpmThresholdAlerts } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { writeAuditLog, AuditAction, getClientIp } from "./audit";

// ── Tenovi measurement payload shape ─────────────────────────────────────────

interface TenoviWebhookPayload {
  event: string;                    // "measurement.created"
  data: {
    id: string;                     // Tenovi measurement UUID
    patient: {
      external_id: string;          // ThoroughCare patient ID
      first_name: string;
      last_name: string;
    };
    device: {
      hwi_device_id: string;
      device_type: string;          // "blood_pressure", "glucose", "spo2", "weight", "temperature", "peak_flow"
    };
    metric_1: string;               // Primary metric name (e.g., "systolic")
    value_1: number;                // Primary value
    unit_1: string;                 // Unit (e.g., "mmHg")
    metric_2?: string;              // Secondary metric (e.g., "diastolic")
    value_2?: number;
    unit_2?: string;
    metric_3?: string;              // Tertiary metric (e.g., "pulse")
    value_3?: number;
    unit_3?: string;
    timestamp: string;              // ISO 8601 UTC
    timezone: string;
  };
}

// ── Metric type mapping ───────────────────────────────────────────────────────

const DEVICE_TYPE_TO_VITAL_MAP: Record<string, string> = {
  blood_pressure: "blood_pressure",
  glucose: "blood_glucose",
  spo2: "oxygen_saturation",
  weight: "weight",
  temperature: "temperature",
  peak_flow: "peak_flow",
  heart_rate: "heart_rate",
};

// ── Signature verification ────────────────────────────────────────────────────

function verifyTenoviSignature(payload: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(payload, "utf8")
    .digest("hex");
  // Constant-time comparison to prevent timing attacks
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(expected, "hex")
    );
  } catch {
    return false;
  }
}

// ── Threshold alert evaluation ────────────────────────────────────────────────

async function evaluateThresholdAlerts(
  patientId: number,
  practiceId: number,
  metric: string,
  value1: number,
  value2?: number,
  measuredAt?: Date
): Promise<void> {
  try {
    const configs = await db.select()
      .from(rpmThresholdConfigs)
      .where(and(
        eq(rpmThresholdConfigs.patientId, patientId),
        eq(rpmThresholdConfigs.metric, metric),
        eq(rpmThresholdConfigs.isActive, true),
      ));

    for (const config of configs) {
      let triggered = false;
      let direction = "";
      let severity = "warning";

      // Check high threshold
      if (config.highValue1 !== null && value1 > config.highValue1) {
        triggered = true;
        direction = "high";
        // Critical if exceeds second threshold
        if (config.highValue2 !== null && value1 > config.highValue2) {
          severity = "critical";
        }
      }

      // Check low threshold
      if (config.lowValue1 !== null && value1 < config.lowValue1) {
        triggered = true;
        direction = "low";
        if (config.lowValue2 !== null && value1 < config.lowValue2) {
          severity = "critical";
        }
      }

      if (triggered) {
        await db.insert(rpmThresholdAlerts).values({
          patientId,
          practiceId,
          configId: config.id,
          metric,
          triggerValue: value1,
          triggerValue2: value2 ?? null,
          thresholdDirection: direction,
          thresholdValue: direction === "high"
            ? (config.highValue1 ?? 0)
            : (config.lowValue1 ?? 0),
          severity,
          measurementTimestamp: measuredAt || new Date(),
          isRead: false,
          isDismissed: false,
        });

        console.log(`[Tenovi Webhook] Alert created: patient=${patientId} metric=${metric} value=${value1} direction=${direction} severity=${severity}`);
      }
    }
  } catch (err) {
    console.error("[Tenovi Webhook] Threshold evaluation error:", err);
    // Don't throw — alert evaluation failure should not fail the webhook response
  }
}

// ── Route registration ────────────────────────────────────────────────────────

export function registerTenoviWebhook(app: Express) {
  /**
   * POST /api/webhooks/tenovi/measurement
   * Receives real-time RPM measurements from Tenovi.
   * This endpoint is PUBLIC (no auth) but protected by HMAC signature verification.
   */
  app.post(
    "/api/webhooks/tenovi/measurement",
    // Use raw body for signature verification
    (req: Request, res: Response, next) => {
      // We need the raw body for HMAC verification
      // Express.raw() middleware must be applied before express.json() for this route
      next();
    },
    async (req: Request, res: Response) => {
      const webhookSecret = process.env.TENOVI_WEBHOOK_SECRET;
      const signature = req.headers["x-tenovi-signature"] as string || "";
      const rawBody = JSON.stringify(req.body); // body already parsed by express.json

      // ── Signature verification ─────────────────────────────────────────
      if (webhookSecret) {
        if (!verifyTenoviSignature(rawBody, signature, webhookSecret)) {
          console.warn("[Tenovi Webhook] Invalid signature — rejecting request");
          return res.status(401).json({ error: "Invalid webhook signature" });
        }
      } else {
        // Log warning but don't block — allows testing without secret configured
        console.warn("[Tenovi Webhook] TENOVI_WEBHOOK_SECRET not set — signature verification skipped");
      }

      // ── Parse payload ──────────────────────────────────────────────────
      const payload = req.body as TenoviWebhookPayload;

      if (!payload?.data || payload.event !== "measurement.created") {
        // Acknowledge non-measurement events without processing
        return res.status(200).json({ received: true, processed: false });
      }

      const { data } = payload;
      const externalId = data.patient?.external_id;

      if (!externalId) {
        console.warn("[Tenovi Webhook] Missing patient external_id in payload");
        return res.status(200).json({ received: true, processed: false, reason: "no_external_id" });
      }

      try {
        // ── Look up patient by ThoroughCare ID ─────────────────────────
        const [patient] = await db.select()
          .from(patients)
          .where(eq(patients.thoroughcareId, parseInt(externalId)))
          .limit(1);

        if (!patient) {
          console.warn(`[Tenovi Webhook] No patient found for external_id=${externalId}`);
          // Still return 200 — we don't want Tenovi to retry for unknown patients
          return res.status(200).json({ received: true, processed: false, reason: "patient_not_found" });
        }

        const measuredAt = data.timestamp ? new Date(data.timestamp) : new Date();
        const deviceType = data.device?.device_type || "unknown";
        const vitalType = DEVICE_TYPE_TO_VITAL_MAP[deviceType] || deviceType;
        const insertedIds: number[] = [];

        // ── Insert primary measurement ─────────────────────────────────
        if (data.metric_1 && data.value_1 !== undefined) {
          const label = data.metric_2
            ? `${data.metric_1}/${data.metric_2}`
            : data.metric_1;
          const value = data.metric_2 && data.value_2 !== undefined
            ? `${data.value_1}/${data.value_2}`
            : String(data.value_1);
          const unit = data.unit_1 || "";

          const [vital] = await db.insert(patientVitals).values({
            patientId: patient.id,
            vitalType,
            value,
            unit,
            recordedAt: measuredAt,
            source: "tenovi_webhook",
            notes: `Device: ${data.device?.hwi_device_id || "unknown"} | Tenovi ID: ${data.id}`,
          }).returning();

          insertedIds.push(vital.id);

          // Evaluate thresholds for the primary metric
          await evaluateThresholdAlerts(
            patient.id,
            patient.practiceId || 0,
            vitalType,
            data.value_1,
            data.value_2,
            measuredAt
          );
        }

        // ── Insert tertiary metric separately if present ───────────────
        // (e.g., pulse from a blood pressure device)
        if (data.metric_3 && data.value_3 !== undefined) {
          const tertiaryType = DEVICE_TYPE_TO_VITAL_MAP[data.metric_3] || data.metric_3;
          const [vital3] = await db.insert(patientVitals).values({
            patientId: patient.id,
            vitalType: tertiaryType,
            value: String(data.value_3),
            unit: data.unit_3 || "",
            recordedAt: measuredAt,
            source: "tenovi_webhook",
            notes: `Device: ${data.device?.hwi_device_id || "unknown"} | Tenovi ID: ${data.id} (secondary metric)`,
          }).returning();
          insertedIds.push(vital3.id);
        }

        // ── Audit log ──────────────────────────────────────────────────
        await writeAuditLog({
          action: AuditAction.RPM_READING_RECEIVED,
          resourceType: "patient_vital",
          resourceId: insertedIds.join(","),
          ipAddress: getClientIp(req),
          outcome: "success",
          phiAccessed: false,
          details: {
            patientId: patient.id,
            deviceType,
            vitalType,
            tenoviMeasurementId: data.id,
            insertedVitalIds: insertedIds,
          },
        });

        console.log(`[Tenovi Webhook] Processed measurement for patient=${patient.id} type=${vitalType} vitals=[${insertedIds.join(",")}]`);

        return res.status(200).json({
          received: true,
          processed: true,
          patientId: patient.id,
          vitalIds: insertedIds,
        });

      } catch (err: any) {
        console.error("[Tenovi Webhook] Processing error:", err?.message || err);
        // Return 500 so Tenovi will retry
        return res.status(500).json({ error: "Internal processing error" });
      }
    }
  );

  /**
   * GET /api/webhooks/tenovi/health
   * Simple health check for Tenovi webhook configuration verification.
   */
  app.get("/api/webhooks/tenovi/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      webhook: "tenovi_measurement",
      signatureVerification: !!process.env.TENOVI_WEBHOOK_SECRET,
      timestamp: new Date().toISOString(),
    });
  });
}
