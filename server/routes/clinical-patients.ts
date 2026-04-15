/**
 * Clinical Patient Routes
 *
 * Extracted from the monolithic clinical-routes.ts to improve maintainability.
 * Handles: patient demographics, conditions, medications, allergies, vitals,
 * insurance, procedures, immunizations, and lab results.
 *
 * All routes are prefixed with /api/clinical/ and require clinicalAuth.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { storage } from "../storage";
import { db } from "../db";
import { eq, and, sql } from "drizzle-orm";
import { 
  patients, patientConditions, patientMedications, patientAllergies, 
  patientVitals, patientInsurance, patientProcedures, patientImmunizations, 
  patientLabResults, insertPatientSchema, insertPatientConditionSchema,
  insertPatientMedicationSchema, insertPatientAllergySchema,
  insertPatientVitalSchema, insertPatientInsuranceSchema,
  insertPatientProcedureSchema, insertPatientImmunizationSchema,
  insertPatientLabResultSchema
} from "@shared/schema";
import { adminAuth } from "../admin-routes";
import { practiceContext } from "../practice-context";
import { phiAuditMiddleware } from "../audit";

export function registerClinicalPatientRoutes(app: Express) {
  const clinicalAuth = [adminAuth, practiceContext()];
  
  // HIPAA: Audit log every clinical API request that touches PHI
  app.use("/api/clinical/patients", phiAuditMiddleware("clinical"));

  // ============================================================
  // Patient Demographics
  // ============================================================

  app.get("/api/clinical/patients", ...clinicalAuth, async (req, res) => {
    try {
      const practiceId = req.practiceId;
      const allPatients = await storage.getPatientsByPractice(practiceId);
      res.json(allPatients);
    } catch (error) {
      console.error("Error fetching patients:", error);
      res.status(500).json({ error: "Failed to fetch patients" });
    }
  });

  app.get("/api/clinical/patients/:id", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const patient = await storage.getPatient(id);
      if (!patient) return res.status(404).json({ error: "Patient not found" });
      res.json(patient);
    } catch (error) {
      console.error("Error fetching patient:", error);
      res.status(500).json({ error: "Failed to fetch patient" });
    }
  });

  app.post("/api/clinical/patients", ...clinicalAuth, async (req, res) => {
    try {
      const data = insertPatientSchema.parse({ ...req.body, practiceId: req.practiceId });
      const patient = await storage.createPatient(data);
      res.json(patient);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid patient data", details: error.errors });
      }
      console.error("Error creating patient:", error);
      res.status(500).json({ error: "Failed to create patient" });
    }
  });

  // ============================================================
  // Clinical Data (Conditions, Meds, Allergies, Vitals)
  // ============================================================

  app.get("/api/clinical/patients/:id/conditions", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const conditions = await db.select().from(patientConditions).where(eq(patientConditions.patientId, id));
      res.json(conditions);
    } catch (error) {
      console.error("Error fetching conditions:", error);
      res.status(500).json({ error: "Failed to fetch conditions" });
    }
  });

  app.post("/api/clinical/patients/:id/conditions", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const data = insertPatientConditionSchema.parse({ ...req.body, patientId });
      const [condition] = await db.insert(patientConditions).values(data).returning();
      res.json(condition);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid condition data", details: error.errors });
      }
      console.error("Error creating condition:", error);
      res.status(500).json({ error: "Failed to create condition" });
    }
  });

  app.get("/api/clinical/patients/:id/vitals", ...clinicalAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const vitals = await db.select().from(patientVitals).where(eq(patientVitals.patientId, id));
      res.json(vitals);
    } catch (error) {
      console.error("Error fetching vitals:", error);
      res.status(500).json({ error: "Failed to fetch vitals" });
    }
  });

  app.post("/api/clinical/patients/:id/vitals", ...clinicalAuth, async (req, res) => {
    try {
      const patientId = parseInt(req.params.id);
      const data = insertPatientVitalSchema.parse({ ...req.body, patientId });
      const [vital] = await db.insert(patientVitals).values(data).returning();
      res.json(vital);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid vital data", details: error.errors });
      }
      console.error("Error creating vital:", error);
      res.status(500).json({ error: "Failed to create vital" });
    }
  });
}
