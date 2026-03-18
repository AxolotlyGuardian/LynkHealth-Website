/**
 * Patient Eligibility CSV Import Routes
 *
 * Allows staff to bulk-import eligible patients from a CSV file.
 * Supports two modes:
 *   1. Dry-run (preview): returns counts of eligible/duplicate/error rows
 *   2. Commit: creates patient records and returns an import summary
 *
 * Expected CSV columns (case-insensitive, flexible header matching):
 *   firstName, lastName, dateOfBirth, mrn, gender, phone, email,
 *   address, city, state, zipCode, primaryProviderName, insurancePlan,
 *   memberId, groupNumber, programType
 */

import type { Express, Request, Response } from "express";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { db } from "./db";
import { patients, eligibilityImports, programEnrollments } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { adminAuth } from "./admin-routes";
import { requirePermission, Permission } from "./rbac";
import { practiceContext } from "./practice-context";
import { secureUpload, validateFileContent } from "./file-security";
import { writeAuditLog, AuditAction, getClientIp } from "./audit";
import { storage } from "./storage";

// ── Column header normalization map ──────────────────────────────────────────

const HEADER_MAP: Record<string, string> = {
  // firstName variants
  "first_name": "firstName", "firstname": "firstName", "first name": "firstName",
  "patient_first_name": "firstName", "patient first name": "firstName",
  // lastName variants
  "last_name": "lastName", "lastname": "lastName", "last name": "lastName",
  "patient_last_name": "lastName", "patient last name": "lastName",
  // DOB variants
  "date_of_birth": "dateOfBirth", "dob": "dateOfBirth", "birth_date": "dateOfBirth",
  "birthdate": "dateOfBirth", "date of birth": "dateOfBirth",
  // MRN
  "mrn": "mrn", "medical_record_number": "mrn", "medical record number": "mrn",
  "chart_number": "mrn", "chart number": "mrn",
  // Other fields
  "gender": "gender", "sex": "gender",
  "phone": "phone", "phone_number": "phone", "phone number": "phone",
  "email": "email", "email_address": "email",
  "address": "address", "street_address": "address", "street address": "address",
  "city": "city", "state": "state", "zip": "zipCode", "zip_code": "zipCode",
  "zipcode": "zipCode", "postal_code": "zipCode",
  "provider": "primaryProviderName", "provider_name": "primaryProviderName",
  "primary_provider": "primaryProviderName", "primary provider": "primaryProviderName",
  "insurance_plan": "insurancePlan", "insurance plan": "insurancePlan", "plan": "insurancePlan",
  "member_id": "memberId", "member id": "memberId", "memberid": "memberId",
  "group_number": "groupNumber", "group number": "groupNumber", "group_no": "groupNumber",
  "program": "programType", "program_type": "programType", "program type": "programType",
};

function normalizeHeaders(rawRow: Record<string, string>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawRow)) {
    const mappedKey = HEADER_MAP[key.toLowerCase().trim()] || key;
    normalized[mappedKey] = value?.trim() ?? "";
  }
  return normalized;
}

// ── Row validation schema ─────────────────────────────────────────────────────

const rowSchema = z.object({
  firstName: z.string().min(1, "First name required"),
  lastName: z.string().min(1, "Last name required"),
  dateOfBirth: z.string().optional(),
  mrn: z.string().optional(),
  gender: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zipCode: z.string().optional(),
  primaryProviderName: z.string().optional(),
  insurancePlan: z.string().optional(),
  memberId: z.string().optional(),
  groupNumber: z.string().optional(),
  programType: z.string().optional(),
});

// ── Route registration ────────────────────────────────────────────────────────

export function registerEligibilityImportRoutes(app: Express) {
  const clinicalAuth = [adminAuth, practiceContext()];

  /**
   * POST /api/clinical/eligibility-import/preview
   * Dry-run: parse CSV and return counts without creating any records.
   */
  app.post(
    "/api/clinical/eligibility-import/preview",
    ...clinicalAuth,
    secureUpload.single("file"),
    validateFileContent,
    async (req: any, res: Response) => {
      try {
        const file = req.file;
        if (!file) return res.status(400).json({ error: "No file uploaded" });

        const csvText = file.buffer.toString("utf-8");
        let rows: Record<string, string>[];
        try {
          rows = parse(csvText, { columns: true, skip_empty_lines: true, trim: true });
        } catch (parseErr: any) {
          return res.status(400).json({ error: "CSV file could not be parsed. Please check the format and try again." });
        }

        if (rows.length === 0) return res.status(400).json({ error: "CSV file is empty" });
        if (rows.length > 5000) return res.status(400).json({ error: "CSV exceeds 5,000 row limit. Please split into smaller files." });

        const practiceId = req.practiceId;
        const existingPatients = await storage.listPatients(practiceId, undefined, 1, 99999);
        const existingMrns = new Set(existingPatients.patients.map((p: any) => p.mrn?.toLowerCase()).filter(Boolean));

        let eligible = 0, duplicates = 0, errors = 0;
        const errorDetails: string[] = [];

        for (let i = 0; i < rows.length; i++) {
          const normalized = normalizeHeaders(rows[i]);
          const parsed = rowSchema.safeParse(normalized);
          if (!parsed.success) {
            errors++;
            errorDetails.push(`Row ${i + 2}: ${parsed.error.errors.map(e => e.message).join(", ")}`);
            continue;
          }
          const { mrn } = parsed.data;
          if (mrn && existingMrns.has(mrn.toLowerCase())) {
            duplicates++;
          } else {
            eligible++;
          }
        }

        res.json({
          totalRows: rows.length,
          eligibleCount: eligible,
          duplicateCount: duplicates,
          errorCount: errors,
          errorDetails: errorDetails.slice(0, 20), // return first 20 errors
          sampleRow: rows.length > 0 ? normalizeHeaders(rows[0]) : null,
        });
      } catch (error) {
        console.error("[EligibilityImport] Preview error:", error);
        res.status(500).json({ error: "Failed to preview CSV" });
      }
    }
  );

  /**
   * POST /api/clinical/eligibility-import/commit
   * Full import: create patient records for all valid, non-duplicate rows.
   */
  app.post(
    "/api/clinical/eligibility-import/commit",
    ...clinicalAuth,
    requirePermission(Permission.MANAGE_PATIENTS),
    secureUpload.single("file"),
    validateFileContent,
    async (req: any, res: Response) => {
      try {
        const file = req.file;
        if (!file) return res.status(400).json({ error: "No file uploaded" });

        const practiceId = req.practiceId;
        if (!practiceId) return res.status(400).json({ error: "Practice context required" });

        const csvText = file.buffer.toString("utf-8");
        let rows: Record<string, string>[];
        try {
          rows = parse(csvText, { columns: true, skip_empty_lines: true, trim: true });
        } catch (parseErr: any) {
          return res.status(400).json({ error: "CSV file could not be parsed. Please check the format and try again." });
        }

        if (rows.length === 0) return res.status(400).json({ error: "CSV file is empty" });
        if (rows.length > 5000) return res.status(400).json({ error: "CSV exceeds 5,000 row limit" });

        // Create import record
        const [importRecord] = await db.insert(eligibilityImports).values({
          practiceId,
          uploadedBy: req.adminUser.id,
          fileName: file.originalname,
          totalRows: rows.length,
          status: "processing",
        }).returning();

        await writeAuditLog({
          action: AuditAction.ELIGIBILITY_IMPORT_STARTED,
          userId: req.adminUser.id,
          resourceType: "eligibility_import",
          resourceId: String(importRecord.id),
          ipAddress: getClientIp(req),
          outcome: "success",
          phiAccessed: true,
          details: { fileName: file.originalname, totalRows: rows.length },
        });

        // Load existing patients for duplicate detection
        const existingPatients = await storage.listPatients(practiceId, undefined, 1, 99999);
        const existingMrns = new Set(existingPatients.patients.map((p: any) => p.mrn?.toLowerCase()).filter(Boolean));

        let created = 0, duplicates = 0, errors = 0;
        const errorDetails: string[] = [];

        for (let i = 0; i < rows.length; i++) {
          const normalized = normalizeHeaders(rows[i]);
          const parsed = rowSchema.safeParse(normalized);

          if (!parsed.success) {
            errors++;
            errorDetails.push(`Row ${i + 2}: ${parsed.error.errors.map(e => e.message).join(", ")}`);
            continue;
          }

          const row = parsed.data;

          // Skip duplicates
          if (row.mrn && existingMrns.has(row.mrn.toLowerCase())) {
            duplicates++;
            continue;
          }

          try {
            const newPatient = await storage.createPatient({
              practiceId,
              firstName: row.firstName,
              lastName: row.lastName,
              dateOfBirth: row.dateOfBirth || null,
              mrn: row.mrn || null,
              gender: row.gender || null,
              phone: row.phone || null,
              email: row.email || null,
              address: row.address || null,
              city: row.city || null,
              state: row.state || null,
              zipCode: row.zipCode || null,
              primaryProviderName: row.primaryProviderName || null,
              status: "eligible",
              consentStatus: "pending",
            });

            // If a program type is specified, create a pending enrollment
            if (row.programType) {
              const validPrograms = ["CCM", "PCM", "BHI", "RPM", "RTM", "TCM", "APCM", "AWV"];
              const prog = row.programType.toUpperCase();
              if (validPrograms.includes(prog)) {
                await storage.createProgramEnrollment({
                  patientId: newPatient.id,
                  practiceId,
                  programType: prog as any,
                  status: "not_enrolled",
                });
              }
            }

            if (row.mrn) existingMrns.add(row.mrn.toLowerCase());
            created++;
          } catch (rowErr: any) {
            errors++;
            errorDetails.push(`Row ${i + 2}: ${rowErr.message}`);
          }
        }

        // Update import record
        await db.update(eligibilityImports)
          .set({
            eligibleCount: created,
            duplicateCount: duplicates,
            errorCount: errors,
            status: errors === rows.length ? "failed" : "complete",
            errorDetails: errorDetails.length > 0 ? JSON.stringify(errorDetails.slice(0, 50)) : null,
            completedAt: new Date(),
          })
          .where(eq(eligibilityImports.id, importRecord.id));

        await writeAuditLog({
          action: AuditAction.ELIGIBILITY_IMPORT_COMPLETED,
          userId: req.adminUser.id,
          resourceType: "eligibility_import",
          resourceId: String(importRecord.id),
          ipAddress: getClientIp(req),
          outcome: "success",
          phiAccessed: true,
          details: { created, duplicates, errors },
        });

        res.json({
          success: true,
          importId: importRecord.id,
          totalRows: rows.length,
          created,
          duplicates,
          errors,
          errorDetails: errorDetails.slice(0, 20),
        });
      } catch (error) {
        console.error("[EligibilityImport] Commit error:", error);
        res.status(500).json({ error: "Import failed" });
      }
    }
  );

  /**
   * GET /api/clinical/eligibility-import/history
   * Returns the import history for the current practice.
   */
  app.get(
    "/api/clinical/eligibility-import/history",
    ...clinicalAuth,
    async (req: any, res: Response) => {
      try {
        const practiceId = req.practiceId;
        const imports = await db.select()
          .from(eligibilityImports)
          .where(practiceId ? eq(eligibilityImports.practiceId, practiceId) : undefined as any)
          .orderBy(eligibilityImports.createdAt);
        res.json(imports.reverse());
      } catch (error) {
        res.status(500).json({ error: "Failed to get import history" });
      }
    }
  );

  /**
   * GET /api/clinical/eligibility-import/template
   * Returns a CSV template with all supported column headers.
   */
  app.get("/api/clinical/eligibility-import/template", adminAuth, (_req, res) => {
    const headers = [
      "firstName", "lastName", "dateOfBirth", "mrn", "gender",
      "phone", "email", "address", "city", "state", "zipCode",
      "primaryProviderName", "insurancePlan", "memberId", "groupNumber", "programType",
    ];
    const exampleRow = [
      "Jane", "Smith", "1955-04-12", "MRN-001234", "Female",
      "601-555-0100", "jsmith@email.com", "123 Main St", "Jackson", "MS", "39201",
      "Dr. Williams", "Medicare Part B", "1EG4-TE5-MK72", "GRP-001", "CCM",
    ];
    const csv = [headers.join(","), exampleRow.join(",")].join("\n");
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="lynkhealth_eligibility_template.csv"');
    res.send(csv);
  });
}
