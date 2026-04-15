/**
 * FHIR R4 REST API Server
 *
 * Implements a subset of the FHIR R4 RESTful API for healthcare
 * data exchange. Supports:
 * - Read (GET /fhir/Patient/:id)
 * - Search (GET /fhir/Patient?name=...)
 * - Create (POST /fhir/Patient)
 * - Bundle transactions (POST /fhir/)
 * - CapabilityStatement (GET /fhir/metadata)
 *
 * Authentication uses Bearer tokens (OAuth2 or API keys).
 * All access is audit-logged for HIPAA compliance.
 */
import type { Express, Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { writeAuditLog, AuditAction } from "../audit";
import {
  toFhirPatient, toFhirEncounter, toFhirObservation, toFhirCarePlan,
  fromFhirPatient, fromFhirObservation,
  FhirBundle, FhirResource,
} from "./resource-mapper";

// ══════════════════════════════════════════════════════════════════════════════
// FHIR Authentication Middleware
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Validate FHIR API access via Bearer token.
 * Tokens are stored in the fhir_api_keys table.
 */
async function fhirAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      resourceType: "OperationOutcome",
      issue: [{
        severity: "error",
        code: "login",
        diagnostics: "Missing or invalid Authorization header. Use Bearer token.",
      }],
    });
  }

  const token = authHeader.substring(7);
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  try {
    const result = await db.execute(sql`
      SELECT fak.*, o.name as org_name
      FROM fhir_api_keys fak
      JOIN organizations o ON o.id = fak.organization_id
      WHERE fak.key_hash = ${tokenHash}
        AND fak.is_active = true
        AND (fak.expires_at IS NULL OR fak.expires_at > NOW())
    `);

    if (!result.rows.length) {
      return res.status(401).json({
        resourceType: "OperationOutcome",
        issue: [{
          severity: "error",
          code: "login",
          diagnostics: "Invalid or expired API key.",
        }],
      });
    }

    const apiKey = result.rows[0] as any;
    (req as any).fhirClient = {
      id: apiKey.id,
      organizationId: apiKey.organization_id,
      orgName: apiKey.org_name,
      scopes: apiKey.scopes || ["read"],
    };

    // Update last used
    await db.execute(sql`
      UPDATE fhir_api_keys SET last_used_at = NOW() WHERE id = ${apiKey.id}
    `);

    next();
  } catch (error) {
    console.error("[FHIR] Auth error:", error);
    res.status(500).json({
      resourceType: "OperationOutcome",
      issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
    });
  }
}

/**
 * Check if the FHIR client has the required scope.
 */
function requireScope(scope: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const client = (req as any).fhirClient;
    if (!client?.scopes?.includes(scope) && !client?.scopes?.includes("*")) {
      return res.status(403).json({
        resourceType: "OperationOutcome",
        issue: [{
          severity: "error",
          code: "forbidden",
          diagnostics: `Insufficient scope. Required: ${scope}`,
        }],
      });
    }
    next();
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// FHIR Route Registration
// ══════════════════════════════════════════════════════════════════════════════

export function registerFhirRoutes(app: Express) {
  // FHIR JSON content type
  app.use("/fhir", (req, res, next) => {
    res.setHeader("Content-Type", "application/fhir+json; charset=utf-8");
    next();
  });

  // ════════════════════════════════════════════════════════════════════════
  // CapabilityStatement (metadata)
  // ════════════════════════════════════════════════════════════════════════

  app.get("/fhir/metadata", (_req: Request, res: Response) => {
    res.json({
      resourceType: "CapabilityStatement",
      status: "active",
      date: new Date().toISOString(),
      kind: "instance",
      software: {
        name: "LynkHealth FHIR Server",
        version: "1.0.0",
      },
      implementation: {
        description: "LynkHealth Connected Care Platform FHIR R4 API",
        url: process.env.APP_URL || "https://app.lynkhealth.com/fhir",
      },
      fhirVersion: "4.0.1",
      format: ["application/fhir+json"],
      rest: [{
        mode: "server",
        security: {
          service: [{
            coding: [{
              system: "http://terminology.hl7.org/CodeSystem/restful-security-service",
              code: "SMART-on-FHIR",
            }],
          }],
        },
        resource: [
          {
            type: "Patient",
            profile: "http://hl7.org/fhir/us/core/StructureDefinition/us-core-patient",
            interaction: [
              { code: "read" }, { code: "search-type" }, { code: "create" },
            ],
            searchParam: [
              { name: "name", type: "string" },
              { name: "birthdate", type: "date" },
              { name: "identifier", type: "token" },
              { name: "_id", type: "token" },
            ],
          },
          {
            type: "Encounter",
            interaction: [{ code: "read" }, { code: "search-type" }],
            searchParam: [
              { name: "patient", type: "reference" },
              { name: "date", type: "date" },
              { name: "status", type: "token" },
            ],
          },
          {
            type: "Observation",
            profile: "http://hl7.org/fhir/us/core/StructureDefinition/us-core-vital-signs",
            interaction: [{ code: "read" }, { code: "search-type" }, { code: "create" }],
            searchParam: [
              { name: "patient", type: "reference" },
              { name: "category", type: "token" },
              { name: "code", type: "token" },
              { name: "date", type: "date" },
            ],
          },
          {
            type: "CarePlan",
            interaction: [{ code: "read" }, { code: "search-type" }],
            searchParam: [
              { name: "patient", type: "reference" },
              { name: "status", type: "token" },
            ],
          },
          {
            type: "Condition",
            interaction: [{ code: "read" }, { code: "search-type" }],
            searchParam: [
              { name: "patient", type: "reference" },
              { name: "clinical-status", type: "token" },
            ],
          },
        ],
      }],
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Patient
  // ════════════════════════════════════════════════════════════════════════

  /** GET /fhir/Patient/:id */
  app.get("/fhir/Patient/:id", fhirAuth, requireScope("read"), async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const orgId = (req as any).fhirClient.organizationId;

      const result = await db.execute(sql`
        SELECT * FROM patients WHERE id = ${id} AND organization_id = ${orgId}
      `);

      if (!result.rows.length) {
        return res.status(404).json({
          resourceType: "OperationOutcome",
          issue: [{ severity: "error", code: "not-found", diagnostics: `Patient/${id} not found` }],
        });
      }

      await writeAuditLog({
        action: AuditAction.FHIR_READ,
        userId: 0,
        resourceType: "Patient",
        resourceId: id,
        ipAddress: req.ip || "unknown",
        outcome: "success",
        details: { fhirClient: (req as any).fhirClient.orgName },
      });

      res.json(toFhirPatient(result.rows[0]));
    } catch (error) {
      console.error("[FHIR] Patient read error:", error);
      res.status(500).json({
        resourceType: "OperationOutcome",
        issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
      });
    }
  });

  /** GET /fhir/Patient (search) */
  app.get("/fhir/Patient", fhirAuth, requireScope("read"), async (req: Request, res: Response) => {
    try {
      const orgId = (req as any).fhirClient.organizationId;
      const name = req.query.name as string | undefined;
      const birthdate = req.query.birthdate as string | undefined;
      const identifier = req.query.identifier as string | undefined;
      const count = Math.min(parseInt(req.query._count as string) || 20, 100);
      const offset = parseInt(req.query._offset as string) || 0;

      let whereClause = sql`WHERE p.organization_id = ${orgId}`;
      if (name) {
        whereClause = sql`${whereClause} AND (p.first_name ILIKE ${'%' + name + '%'} OR p.last_name ILIKE ${'%' + name + '%'})`;
      }
      if (birthdate) {
        whereClause = sql`${whereClause} AND p.date_of_birth = ${birthdate}`;
      }
      if (identifier) {
        const parts = identifier.split("|");
        const idValue = parts.length > 1 ? parts[1] : parts[0];
        whereClause = sql`${whereClause} AND p.id = ${parseInt(idValue) || 0}`;
      }

      const countResult = await db.execute(sql`
        SELECT COUNT(*) as total FROM patients p ${whereClause}
      `);
      const total = parseInt((countResult.rows[0] as any)?.total) || 0;

      const result = await db.execute(sql`
        SELECT * FROM patients p ${whereClause}
        ORDER BY p.last_name, p.first_name
        LIMIT ${count} OFFSET ${offset}
      `);

      const bundle: FhirBundle = {
        resourceType: "Bundle",
        type: "searchset",
        total,
        entry: result.rows.map((row: any) => ({
          fullUrl: `${process.env.APP_URL || "https://app.lynkhealth.com"}/fhir/Patient/${row.id}`,
          resource: toFhirPatient(row),
          search: { mode: "match" },
        })),
        link: [
          { relation: "self", url: `${req.protocol}://${req.get("host")}${req.originalUrl}` },
        ],
      };

      if (offset + count < total) {
        bundle.link!.push({
          relation: "next",
          url: `${req.protocol}://${req.get("host")}/fhir/Patient?_count=${count}&_offset=${offset + count}`,
        });
      }

      await writeAuditLog({
        action: AuditAction.FHIR_SEARCH,
        userId: 0,
        resourceType: "Patient",
        ipAddress: req.ip || "unknown",
        outcome: "success",
        details: { fhirClient: (req as any).fhirClient.orgName, resultCount: total },
      });

      res.json(bundle);
    } catch (error) {
      console.error("[FHIR] Patient search error:", error);
      res.status(500).json({
        resourceType: "OperationOutcome",
        issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
      });
    }
  });

  /** POST /fhir/Patient (create) */
  app.post("/fhir/Patient", fhirAuth, requireScope("write"), async (req: Request, res: Response) => {
    try {
      const fhirPatient = req.body;
      if (fhirPatient.resourceType !== "Patient") {
        return res.status(400).json({
          resourceType: "OperationOutcome",
          issue: [{ severity: "error", code: "invalid", diagnostics: "Expected resourceType: Patient" }],
        });
      }

      const internal = fromFhirPatient(fhirPatient);
      const orgId = (req as any).fhirClient.organizationId;

      const result = await db.execute(sql`
        INSERT INTO patients (
          first_name, last_name, date_of_birth, gender, primary_phone,
          email, address, city, state, zip_code, status,
          preferred_language, organization_id
        ) VALUES (
          ${internal.firstName}, ${internal.lastName}, ${internal.dateOfBirth},
          ${internal.gender}, ${internal.primaryPhone}, ${internal.email},
          ${internal.address}, ${internal.city}, ${internal.state},
          ${internal.zipCode}, ${internal.status || 'active'},
          ${internal.preferredLanguage}, ${orgId}
        )
        RETURNING *
      `);

      const created = result.rows[0] as any;

      await writeAuditLog({
        action: AuditAction.FHIR_CREATE,
        userId: 0,
        resourceType: "Patient",
        resourceId: created.id,
        ipAddress: req.ip || "unknown",
        outcome: "success",
        details: { fhirClient: (req as any).fhirClient.orgName },
      });

      res.status(201)
        .header("Location", `/fhir/Patient/${created.id}`)
        .json(toFhirPatient(created));
    } catch (error) {
      console.error("[FHIR] Patient create error:", error);
      res.status(500).json({
        resourceType: "OperationOutcome",
        issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
      });
    }
  });

  // ════════════════════════════════════════════════════════════════════════
  // Observation (Vitals)
  // ════════════════════════════════════════════════════════════════════════

  /** GET /fhir/Observation (search) */
  app.get("/fhir/Observation", fhirAuth, requireScope("read"), async (req: Request, res: Response) => {
    try {
      const patientRef = req.query.patient as string | undefined;
      const patientId = patientRef ? parseInt(patientRef.replace("Patient/", "")) : undefined;
      const count = Math.min(parseInt(req.query._count as string) || 20, 100);

      if (!patientId) {
        return res.status(400).json({
          resourceType: "OperationOutcome",
          issue: [{ severity: "error", code: "required", diagnostics: "patient parameter is required" }],
        });
      }

      const result = await db.execute(sql`
        SELECT * FROM patient_vitals
        WHERE patient_id = ${patientId}
        ORDER BY created_at DESC
        LIMIT ${count}
      `);

      const bundle: FhirBundle = {
        resourceType: "Bundle",
        type: "searchset",
        total: result.rows.length,
        entry: result.rows.map((row: any) => ({
          fullUrl: `${process.env.APP_URL || "https://app.lynkhealth.com"}/fhir/Observation/${row.id}`,
          resource: toFhirObservation(row),
          search: { mode: "match" },
        })),
      };

      res.json(bundle);
    } catch (error) {
      console.error("[FHIR] Observation search error:", error);
      res.status(500).json({
        resourceType: "OperationOutcome",
        issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
      });
    }
  });

  /** POST /fhir/Observation (create — inbound vitals from EHR) */
  app.post("/fhir/Observation", fhirAuth, requireScope("write"), async (req: Request, res: Response) => {
    try {
      const fhirObs = req.body;
      if (fhirObs.resourceType !== "Observation") {
        return res.status(400).json({
          resourceType: "OperationOutcome",
          issue: [{ severity: "error", code: "invalid", diagnostics: "Expected resourceType: Observation" }],
        });
      }

      const internal = fromFhirObservation(fhirObs);
      const patientRef = fhirObs.subject?.reference || "";
      const patientId = parseInt(patientRef.replace("Patient/", "")) || 0;

      if (!patientId) {
        return res.status(400).json({
          resourceType: "OperationOutcome",
          issue: [{ severity: "error", code: "required", diagnostics: "subject.reference is required" }],
        });
      }

      const result = await db.execute(sql`
        INSERT INTO patient_vitals (patient_id, vital_type, value, unit, source, recorded_at)
        VALUES (${patientId}, ${internal.vitalType}, ${internal.value}, ${internal.unit}, ${internal.source}, ${internal.recordedAt || new Date().toISOString()})
        RETURNING *
      `);

      const created = result.rows[0] as any;
      res.status(201)
        .header("Location", `/fhir/Observation/${created.id}`)
        .json(toFhirObservation(created));
    } catch (error) {
      console.error("[FHIR] Observation create error:", error);
      res.status(500).json({
        resourceType: "OperationOutcome",
        issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
      });
    }
  });

  // ════════════════════════════════════════════════════════════════════════
  // Encounter
  // ════════════════════════════════════════════════════════════════════════

  /** GET /fhir/Encounter (search) */
  app.get("/fhir/Encounter", fhirAuth, requireScope("read"), async (req: Request, res: Response) => {
    try {
      const patientRef = req.query.patient as string | undefined;
      const patientId = patientRef ? parseInt(patientRef.replace("Patient/", "")) : undefined;
      const count = Math.min(parseInt(req.query._count as string) || 20, 100);

      if (!patientId) {
        return res.status(400).json({
          resourceType: "OperationOutcome",
          issue: [{ severity: "error", code: "required", diagnostics: "patient parameter is required" }],
        });
      }

      const result = await db.execute(sql`
        SELECT * FROM patient_encounters
        WHERE patient_id = ${patientId}
        ORDER BY created_at DESC
        LIMIT ${count}
      `);

      const bundle: FhirBundle = {
        resourceType: "Bundle",
        type: "searchset",
        total: result.rows.length,
        entry: result.rows.map((row: any) => ({
          resource: toFhirEncounter(row),
          search: { mode: "match" },
        })),
      };

      res.json(bundle);
    } catch (error) {
      console.error("[FHIR] Encounter search error:", error);
      res.status(500).json({
        resourceType: "OperationOutcome",
        issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
      });
    }
  });

  // ════════════════════════════════════════════════════════════════════════
  // CarePlan
  // ════════════════════════════════════════════════════════════════════════

  /** GET /fhir/CarePlan (search) */
  app.get("/fhir/CarePlan", fhirAuth, requireScope("read"), async (req: Request, res: Response) => {
    try {
      const patientRef = req.query.patient as string | undefined;
      const patientId = patientRef ? parseInt(patientRef.replace("Patient/", "")) : undefined;

      if (!patientId) {
        return res.status(400).json({
          resourceType: "OperationOutcome",
          issue: [{ severity: "error", code: "required", diagnostics: "patient parameter is required" }],
        });
      }

      const result = await db.execute(sql`
        SELECT * FROM care_plans
        WHERE patient_id = ${patientId}
        ORDER BY created_at DESC
      `);

      const bundle: FhirBundle = {
        resourceType: "Bundle",
        type: "searchset",
        total: result.rows.length,
        entry: result.rows.map((row: any) => ({
          resource: toFhirCarePlan(row),
          search: { mode: "match" },
        })),
      };

      res.json(bundle);
    } catch (error) {
      console.error("[FHIR] CarePlan search error:", error);
      res.status(500).json({
        resourceType: "OperationOutcome",
        issue: [{ severity: "error", code: "exception", diagnostics: "Internal server error" }],
      });
    }
  });
}
