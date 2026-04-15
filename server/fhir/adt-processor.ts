/**
 * ADT Feed Processor
 *
 * Processes Admit-Discharge-Transfer (ADT) messages from hospitals
 * and health systems. Supports both HL7v2 ADT messages and FHIR R4
 * Encounter-based notifications.
 *
 * ADT Event Types:
 * - A01: Admit
 * - A02: Transfer
 * - A03: Discharge
 * - A04: Registration (outpatient)
 * - A08: Update patient information
 * - A11: Cancel admit
 * - A13: Cancel discharge
 *
 * When an ADT event is received for a known patient, the system:
 * 1. Matches the patient by MRN, name+DOB, or FHIR ID
 * 2. Creates a care alert for the assigned care manager
 * 3. Updates the patient's encounter history
 * 4. Triggers real-time notifications via WebSocket
 */
import { db } from "../db";
import { sql } from "drizzle-orm";
import { writeAuditLog, AuditAction } from "../audit";

// ══════════════════════════════════════════════════════════════════════════════
// Types
// ══════════════════════════════════════════════════════════════════════════════

export interface AdtEvent {
  eventType: "A01" | "A02" | "A03" | "A04" | "A08" | "A11" | "A13";
  messageId: string;
  timestamp: string;
  sendingFacility: string;
  patient: {
    mrn?: string;
    fhirId?: string;
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    gender?: string;
  };
  encounter?: {
    id?: string;
    type?: string;
    admitDate?: string;
    dischargeDate?: string;
    facility?: string;
    department?: string;
    attendingPhysician?: string;
    diagnosisCodes?: string[];
    dischargeDisposition?: string;
  };
  rawMessage?: string;
}

export interface AdtProcessResult {
  success: boolean;
  matchedPatientId: number | null;
  alertCreated: boolean;
  encounterCreated: boolean;
  error?: string;
}

const ADT_EVENT_LABELS: Record<string, string> = {
  A01: "Hospital Admission",
  A02: "Patient Transfer",
  A03: "Hospital Discharge",
  A04: "Outpatient Registration",
  A08: "Patient Information Update",
  A11: "Cancel Admission",
  A13: "Cancel Discharge",
};

// ══════════════════════════════════════════════════════════════════════════════
// Patient Matching
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Attempt to match an ADT patient to an existing LynkHealth patient.
 * Uses a cascading match strategy:
 * 1. MRN (Medical Record Number) — exact match
 * 2. FHIR ID — exact match
 * 3. Name + DOB — fuzzy match
 */
async function matchPatient(adtPatient: AdtEvent["patient"]): Promise<number | null> {
  // Strategy 1: Match by MRN
  if (adtPatient.mrn) {
    const result = await db.execute(sql`
      SELECT id FROM patients
      WHERE mrn = ${adtPatient.mrn} OR external_id = ${adtPatient.mrn}
      LIMIT 1
    `);
    if (result.rows.length) return (result.rows[0] as any).id;
  }

  // Strategy 2: Match by FHIR ID
  if (adtPatient.fhirId) {
    const result = await db.execute(sql`
      SELECT id FROM patients WHERE id = ${parseInt(adtPatient.fhirId) || 0}
      LIMIT 1
    `);
    if (result.rows.length) return (result.rows[0] as any).id;
  }

  // Strategy 3: Match by name + DOB (case-insensitive)
  if (adtPatient.firstName && adtPatient.lastName && adtPatient.dateOfBirth) {
    const result = await db.execute(sql`
      SELECT id FROM patients
      WHERE LOWER(first_name) = LOWER(${adtPatient.firstName})
        AND LOWER(last_name) = LOWER(${adtPatient.lastName})
        AND date_of_birth = ${adtPatient.dateOfBirth}
      LIMIT 1
    `);
    if (result.rows.length) return (result.rows[0] as any).id;
  }

  return null;
}

// ══════════════════════════════════════════════════════════════════════════════
// ADT Processing
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Process an incoming ADT event.
 */
export async function processAdtEvent(event: AdtEvent, ipAddress: string): Promise<AdtProcessResult> {
  const result: AdtProcessResult = {
    success: false,
    matchedPatientId: null,
    alertCreated: false,
    encounterCreated: false,
  };

  try {
    // Log the raw ADT message
    await db.execute(sql`
      INSERT INTO adt_messages (
        event_type, message_id, sending_facility,
        patient_mrn, patient_name, patient_dob,
        raw_message, received_at, status
      ) VALUES (
        ${event.eventType}, ${event.messageId}, ${event.sendingFacility},
        ${event.patient.mrn || null},
        ${event.patient.firstName + " " + event.patient.lastName},
        ${event.patient.dateOfBirth},
        ${event.rawMessage || null}, NOW(), 'processing'
      )
    `);

    // Match patient
    result.matchedPatientId = await matchPatient(event.patient);

    if (!result.matchedPatientId) {
      // Update message status
      await db.execute(sql`
        UPDATE adt_messages SET status = 'unmatched'
        WHERE message_id = ${event.messageId}
      `);
      result.success = true;
      return result;
    }

    // Create encounter record for admits, discharges, and transfers
    if (["A01", "A02", "A03", "A04"].includes(event.eventType) && event.encounter) {
      await db.execute(sql`
        INSERT INTO patient_encounters (
          patient_id, encounter_type, status, description,
          start_date, end_date, provider, location, reason_code, notes
        ) VALUES (
          ${result.matchedPatientId},
          ${event.eventType === "A01" ? "inpatient" : event.eventType === "A03" ? "discharge" : "ambulatory"},
          ${event.eventType === "A03" ? "finished" : "in-progress"},
          ${ADT_EVENT_LABELS[event.eventType] + " at " + (event.encounter.facility || event.sendingFacility)},
          ${event.encounter.admitDate || event.timestamp},
          ${event.encounter.dischargeDate || null},
          ${event.encounter.attendingPhysician || null},
          ${event.encounter.facility || event.sendingFacility},
          ${event.encounter.diagnosisCodes?.[0] || null},
          ${"ADT " + event.eventType + " from " + event.sendingFacility}
        )
      `);
      result.encounterCreated = true;
    }

    // Create care alert for the assigned care manager
    const alertPriority = event.eventType === "A01" ? "high" : event.eventType === "A03" ? "high" : "medium";
    const alertMessage = buildAlertMessage(event);

    await db.execute(sql`
      INSERT INTO care_alerts (
        patient_id, alert_type, priority, message,
        source, source_id, status, created_at
      ) VALUES (
        ${result.matchedPatientId}, 'adt_event', ${alertPriority},
        ${alertMessage}, 'adt_feed', ${event.messageId},
        'active', NOW()
      )
    `);
    result.alertCreated = true;

    // Update ADT message status
    await db.execute(sql`
      UPDATE adt_messages SET
        status = 'processed',
        matched_patient_id = ${result.matchedPatientId},
        processed_at = NOW()
      WHERE message_id = ${event.messageId}
    `);

    // Audit log
    await writeAuditLog({
      action: AuditAction.ADT_EVENT_PROCESSED,
      userId: 0,
      resourceType: "adt_event",
      resourceId: result.matchedPatientId,
      ipAddress,
      outcome: "success",
      details: {
        eventType: event.eventType,
        facility: event.sendingFacility,
        messageId: event.messageId,
      },
    });

    result.success = true;
    return result;
  } catch (error: any) {
    console.error("[ADT] Processing error:", error);
    result.error = error.message;

    // Update message status to error
    try {
      await db.execute(sql`
        UPDATE adt_messages SET status = 'error', error_message = ${error.message}
        WHERE message_id = ${event.messageId}
      `);
    } catch {} // eslint-disable-line no-empty

    return result;
  }
}

/**
 * Build a human-readable alert message from an ADT event.
 */
function buildAlertMessage(event: AdtEvent): string {
  const patientName = `${event.patient.firstName} ${event.patient.lastName}`;
  const facility = event.encounter?.facility || event.sendingFacility;

  switch (event.eventType) {
    case "A01":
      return `${patientName} was admitted to ${facility}${event.encounter?.department ? " (" + event.encounter.department + ")" : ""}. Attending: ${event.encounter?.attendingPhysician || "Not specified"}.`;
    case "A02":
      return `${patientName} was transferred within ${facility}${event.encounter?.department ? " to " + event.encounter.department : ""}.`;
    case "A03":
      return `${patientName} was discharged from ${facility}. Disposition: ${event.encounter?.dischargeDisposition || "Not specified"}. Follow-up coordination may be needed.`;
    case "A04":
      return `${patientName} registered for an outpatient visit at ${facility}.`;
    case "A08":
      return `Patient information updated for ${patientName} from ${facility}.`;
    case "A11":
      return `Admission cancelled for ${patientName} at ${facility}.`;
    case "A13":
      return `Discharge cancelled for ${patientName} at ${facility}.`;
    default:
      return `ADT event ${event.eventType} received for ${patientName} from ${facility}.`;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HL7v2 Message Parser (Basic)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Parse a basic HL7v2 ADT message into our AdtEvent format.
 * Handles the most common ADT message structure.
 *
 * Note: For production use, consider a dedicated HL7 parser library
 * like `hl7-standard` or `node-hl7-complete`.
 */
export function parseHl7v2Message(rawMessage: string): AdtEvent | null {
  try {
    const segments = rawMessage.split("\r").filter(Boolean);
    const getSegment = (id: string) => segments.find(s => s.startsWith(id + "|"));
    const getField = (segment: string | undefined, index: number): string => {
      if (!segment) return "";
      const fields = segment.split("|");
      return fields[index] || "";
    };
    const getComponent = (field: string, index: number): string => {
      const components = field.split("^");
      return components[index] || "";
    };

    const msh = getSegment("MSH");
    const evn = getSegment("EVN");
    const pid = getSegment("PID");
    const pv1 = getSegment("PV1");

    if (!msh || !pid) return null;

    const eventType = getField(msh, 8).split("^")[1] || getField(evn, 1);

    const event: AdtEvent = {
      eventType: eventType as AdtEvent["eventType"],
      messageId: getField(msh, 9),
      timestamp: getField(msh, 6) || new Date().toISOString(),
      sendingFacility: getField(msh, 3),
      patient: {
        mrn: getComponent(getField(pid, 3), 0),
        firstName: getComponent(getField(pid, 5), 1),
        lastName: getComponent(getField(pid, 5), 0),
        dateOfBirth: formatHl7Date(getField(pid, 7)),
        gender: getComponent(getField(pid, 8), 0),
      },
      rawMessage,
    };

    if (pv1) {
      event.encounter = {
        type: getField(pv1, 2),
        facility: getField(pv1, 3),
        attendingPhysician: getComponent(getField(pv1, 7), 1) + " " + getComponent(getField(pv1, 7), 0),
        admitDate: formatHl7Date(getField(pv1, 44)),
        dischargeDate: formatHl7Date(getField(pv1, 45)),
        dischargeDisposition: getField(pv1, 36),
      };
    }

    return event;
  } catch (error) {
    console.error("[ADT] HL7v2 parse error:", error);
    return null;
  }
}

/**
 * Convert HL7 date format (YYYYMMDD or YYYYMMDDHHmmss) to ISO format.
 */
function formatHl7Date(hl7Date: string): string {
  if (!hl7Date || hl7Date.length < 8) return "";
  const year = hl7Date.substring(0, 4);
  const month = hl7Date.substring(4, 6);
  const day = hl7Date.substring(6, 8);
  if (hl7Date.length >= 14) {
    const hour = hl7Date.substring(8, 10);
    const min = hl7Date.substring(10, 12);
    const sec = hl7Date.substring(12, 14);
    return `${year}-${month}-${day}T${hour}:${min}:${sec}`;
  }
  return `${year}-${month}-${day}`;
}
