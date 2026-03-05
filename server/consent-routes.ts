/**
 * E-Signature Consent Routes
 *
 * Handles patient consent collection with drawn e-signatures.
 * Supports:
 *   - Verbal consent recording (staff-witnessed)
 *   - Electronic consent with drawn signature (canvas-based)
 *   - Consent revocation
 *   - Consent history per patient
 *   - Patient portal consent flow (unauthenticated, token-gated)
 *
 * All consent events are audit-logged with PHI flag.
 */

import type { Express, Request, Response } from "express";
import { z } from "zod";
import { db } from "./db";
import { patientConsents, patients } from "@shared/schema";
import { eq, and, desc } from "drizzle-orm";
import { adminAuth } from "./admin-routes";
import { practiceContext } from "./practice-context";
import { writeAuditLog, AuditAction, getClientIp } from "./audit";
import { storage } from "./storage";

// ── Validation schemas ────────────────────────────────────────────────────────

const recordConsentSchema = z.object({
  consentType: z.enum(["ccm_enrollment", "rpm_enrollment", "general", "hipaa_notice", "telehealth", "data_sharing"]),
  method: z.enum(["verbal", "electronic", "written"]),
  signatureData: z.string().optional(),   // base64 PNG/SVG from canvas
  signedByName: z.string().min(1),        // patient or authorized rep name
  notes: z.string().optional(),
  documentUrl: z.string().url().optional(),
});

const revokeConsentSchema = z.object({
  reason: z.string().optional(),
});

// ── Consent document templates ────────────────────────────────────────────────

const CONSENT_TEMPLATES: Record<string, { title: string; body: string }> = {
  ccm_enrollment: {
    title: "Chronic Care Management (CCM) Enrollment Consent",
    body: `I authorize my healthcare provider and their care management team to provide Chronic Care Management (CCM) services under Medicare. I understand that:

1. CCM services include at least 20 minutes per calendar month of non-face-to-face care coordination.
2. A co-pay or cost-sharing may apply for these services.
3. Only one provider may bill for CCM services per month.
4. I may revoke this consent at any time by contacting my provider.
5. My health information will be shared among my care team as necessary to coordinate my care.

By signing below, I consent to receive CCM services and authorize the use and disclosure of my health information for care coordination purposes.`,
  },
  rpm_enrollment: {
    title: "Remote Patient Monitoring (RPM) Enrollment Consent",
    body: `I authorize my healthcare provider to provide Remote Patient Monitoring (RPM) services. I understand that:

1. RPM involves the collection and transmission of my health data using connected devices (e.g., blood pressure cuff, glucometer, pulse oximeter, weight scale).
2. My provider will review this data and may contact me if my readings are outside normal ranges.
3. A co-pay or cost-sharing may apply for these services.
4. I may discontinue RPM services at any time by contacting my provider.
5. Device data will be stored securely and used only for my care.

By signing below, I consent to receive RPM services and authorize the collection and use of my remote health data.`,
  },
  hipaa_notice: {
    title: "HIPAA Notice of Privacy Practices Acknowledgment",
    body: `I acknowledge that I have received and had the opportunity to review the Notice of Privacy Practices from this healthcare provider. I understand how my protected health information (PHI) may be used and disclosed, and I understand my rights regarding my health information.`,
  },
  general: {
    title: "General Treatment Consent",
    body: `I consent to the healthcare services provided by this practice and authorize the use of my health information for treatment, payment, and healthcare operations as described in the Notice of Privacy Practices.`,
  },
  telehealth: {
    title: "Telehealth Services Consent",
    body: `I consent to receive healthcare services via telehealth technology. I understand that telehealth involves the use of electronic communications to enable healthcare providers to share individual patient health information for the purpose of providing care. I understand the risks and benefits of telehealth and consent to participate.`,
  },
  data_sharing: {
    title: "Health Information Sharing Consent",
    body: `I authorize my healthcare provider to share my health information with designated care team members, specialists, and health information exchanges for the purpose of coordinating my care and improving health outcomes.`,
  },
};

// ── Route registration ────────────────────────────────────────────────────────

export function registerConsentRoutes(app: Express) {
  const clinicalAuth = [adminAuth, practiceContext()];

  /**
   * GET /api/clinical/patients/:id/consents
   * List all consent records for a patient.
   */
  app.get("/api/clinical/patients/:id/consents", ...clinicalAuth, async (req: any, res: Response) => {
    try {
      const patientId = parseInt(req.params.id);
      const consents = await db.select()
        .from(patientConsents)
        .where(eq(patientConsents.patientId, patientId))
        .orderBy(desc(patientConsents.createdAt));

      res.json(consents);
    } catch (error) {
      console.error("[Consent] List error:", error);
      res.status(500).json({ error: "Failed to get consents" });
    }
  });

  /**
   * POST /api/clinical/patients/:id/consents
   * Record a new consent (verbal, electronic, or written).
   */
  app.post("/api/clinical/patients/:id/consents", ...clinicalAuth, async (req: any, res: Response) => {
    try {
      const patientId = parseInt(req.params.id);
      const practiceId = req.practiceId;
      const parsed = recordConsentSchema.parse(req.body);

      // Validate signature is present for electronic consent
      if (parsed.method === "electronic" && !parsed.signatureData) {
        return res.status(400).json({ error: "Signature data is required for electronic consent" });
      }

      const [consent] = await db.insert(patientConsents).values({
        patientId,
        practiceId,
        consentType: parsed.consentType,
        method: parsed.method,
        signatureData: parsed.signatureData || null,
        signedAt: new Date(),
        signedByName: parsed.signedByName,
        witnessedBy: req.adminUser?.id || null,
        ipAddress: getClientIp(req),
        documentUrl: parsed.documentUrl || null,
        notes: parsed.notes || null,
        isActive: 1,
      }).returning();

      // Update patient's consent status
      await db.update(patients)
        .set({
          consentStatus: "obtained",
          consentDate: new Date().toISOString().split("T")[0],
        })
        .where(eq(patients.id, patientId));

      await writeAuditLog({
        action: AuditAction.CONSENT_OBTAINED,
        userId: req.adminUser?.id,
        resourceType: "patient_consent",
        resourceId: String(consent.id),
        ipAddress: getClientIp(req),
        outcome: "success",
        phiAccessed: true,
        details: {
          patientId,
          consentType: parsed.consentType,
          method: parsed.method,
          signedByName: "[REDACTED]",
        },
      });

      res.status(201).json(consent);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: error.errors });
      }
      console.error("[Consent] Create error:", error);
      res.status(500).json({ error: "Failed to record consent" });
    }
  });

  /**
   * DELETE /api/clinical/consents/:id
   * Revoke a consent record (soft delete — sets isActive=0 and revokedAt).
   */
  app.delete("/api/clinical/consents/:id", ...clinicalAuth, async (req: any, res: Response) => {
    try {
      const consentId = parseInt(req.params.id);
      const { reason } = revokeConsentSchema.parse(req.body || {});

      const [revoked] = await db.update(patientConsents)
        .set({
          isActive: 0,
          revokedAt: new Date(),
          notes: reason ? `REVOKED: ${reason}` : "REVOKED",
        })
        .where(eq(patientConsents.id, consentId))
        .returning();

      if (!revoked) {
        return res.status(404).json({ error: "Consent record not found" });
      }

      await writeAuditLog({
        action: AuditAction.CONSENT_REVOKED,
        userId: req.adminUser?.id,
        resourceType: "patient_consent",
        resourceId: String(consentId),
        ipAddress: getClientIp(req),
        outcome: "success",
        phiAccessed: true,
        details: { reason: reason || "No reason provided" },
      });

      res.json({ success: true, consent: revoked });
    } catch (error) {
      console.error("[Consent] Revoke error:", error);
      res.status(500).json({ error: "Failed to revoke consent" });
    }
  });

  /**
   * GET /api/clinical/consent-templates/:type
   * Returns the consent document text for a given consent type.
   */
  app.get("/api/clinical/consent-templates/:type", ...clinicalAuth, (req, res) => {
    const type = req.params.type;
    const template = CONSENT_TEMPLATES[type];
    if (!template) {
      return res.status(404).json({ error: "Consent template not found" });
    }
    res.json(template);
  });

  /**
   * GET /api/clinical/consent-templates
   * Returns all available consent template types.
   */
  app.get("/api/clinical/consent-templates", ...clinicalAuth, (_req, res) => {
    const types = Object.entries(CONSENT_TEMPLATES).map(([key, val]) => ({
      type: key,
      title: val.title,
    }));
    res.json(types);
  });
}
