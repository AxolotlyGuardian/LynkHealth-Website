/**
 * FHIR R4 Resource Mapper
 *
 * Bidirectional mapping between LynkHealth internal data models
 * and FHIR R4 resources. Supports:
 * - Patient
 * - Encounter
 * - Condition
 * - Observation (Vitals)
 * - CarePlan
 * - Practitioner
 * - Organization
 * - AllergyIntolerance
 * - MedicationStatement
 *
 * Follows the HL7 FHIR R4 specification (v4.0.1).
 * Reference: https://hl7.org/fhir/R4/
 */

// ══════════════════════════════════════════════════════════════════════════════
// FHIR R4 Base Types
// ══════════════════════════════════════════════════════════════════════════════

export interface FhirResource {
  resourceType: string;
  id?: string;
  meta?: {
    versionId?: string;
    lastUpdated?: string;
    profile?: string[];
    source?: string;
  };
  text?: {
    status: "generated" | "extensions" | "additional" | "empty";
    div: string;
  };
}

export interface FhirIdentifier {
  system?: string;
  value?: string;
  use?: "usual" | "official" | "temp" | "secondary" | "old";
  type?: FhirCodeableConcept;
}

export interface FhirCodeableConcept {
  coding?: FhirCoding[];
  text?: string;
}

export interface FhirCoding {
  system?: string;
  code?: string;
  display?: string;
  version?: string;
}

export interface FhirReference {
  reference?: string;
  display?: string;
  type?: string;
}

export interface FhirHumanName {
  use?: "usual" | "official" | "temp" | "nickname" | "anonymous" | "old" | "maiden";
  family?: string;
  given?: string[];
  prefix?: string[];
  suffix?: string[];
  text?: string;
}

export interface FhirAddress {
  use?: "home" | "work" | "temp" | "old" | "billing";
  type?: "postal" | "physical" | "both";
  line?: string[];
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface FhirContactPoint {
  system?: "phone" | "fax" | "email" | "pager" | "url" | "sms" | "other";
  value?: string;
  use?: "home" | "work" | "temp" | "old" | "mobile";
}

export interface FhirPeriod {
  start?: string;
  end?: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// FHIR R4 Resources
// ══════════════════════════════════════════════════════════════════════════════

export interface FhirPatient extends FhirResource {
  resourceType: "Patient";
  identifier?: FhirIdentifier[];
  active?: boolean;
  name?: FhirHumanName[];
  telecom?: FhirContactPoint[];
  gender?: "male" | "female" | "other" | "unknown";
  birthDate?: string;
  address?: FhirAddress[];
  maritalStatus?: FhirCodeableConcept;
  communication?: Array<{
    language: FhirCodeableConcept;
    preferred?: boolean;
  }>;
  generalPractitioner?: FhirReference[];
  managingOrganization?: FhirReference;
}

export interface FhirEncounter extends FhirResource {
  resourceType: "Encounter";
  identifier?: FhirIdentifier[];
  status: "planned" | "arrived" | "triaged" | "in-progress" | "onleave" | "finished" | "cancelled";
  class: FhirCoding;
  type?: FhirCodeableConcept[];
  subject?: FhirReference;
  participant?: Array<{
    type?: FhirCodeableConcept[];
    individual?: FhirReference;
    period?: FhirPeriod;
  }>;
  period?: FhirPeriod;
  reasonCode?: FhirCodeableConcept[];
  location?: Array<{ location: FhirReference }>;
}

export interface FhirCondition extends FhirResource {
  resourceType: "Condition";
  clinicalStatus?: FhirCodeableConcept;
  verificationStatus?: FhirCodeableConcept;
  category?: FhirCodeableConcept[];
  severity?: FhirCodeableConcept;
  code?: FhirCodeableConcept;
  subject: FhirReference;
  onsetDateTime?: string;
  recordedDate?: string;
  note?: Array<{ text: string }>;
}

export interface FhirObservation extends FhirResource {
  resourceType: "Observation";
  identifier?: FhirIdentifier[];
  status: "registered" | "preliminary" | "final" | "amended" | "corrected" | "cancelled";
  category?: FhirCodeableConcept[];
  code: FhirCodeableConcept;
  subject?: FhirReference;
  effectiveDateTime?: string;
  valueQuantity?: {
    value?: number;
    unit?: string;
    system?: string;
    code?: string;
  };
  component?: Array<{
    code: FhirCodeableConcept;
    valueQuantity?: {
      value?: number;
      unit?: string;
      system?: string;
      code?: string;
    };
  }>;
}

export interface FhirCarePlan extends FhirResource {
  resourceType: "CarePlan";
  identifier?: FhirIdentifier[];
  status: "draft" | "active" | "on-hold" | "revoked" | "completed";
  intent: "proposal" | "plan" | "order" | "option";
  category?: FhirCodeableConcept[];
  title?: string;
  description?: string;
  subject: FhirReference;
  period?: FhirPeriod;
  author?: FhirReference;
  activity?: Array<{
    detail?: {
      kind?: string;
      code?: FhirCodeableConcept;
      status: "not-started" | "scheduled" | "in-progress" | "on-hold" | "completed" | "cancelled";
      description?: string;
      scheduledPeriod?: FhirPeriod;
    };
  }>;
  goal?: FhirReference[];
}

export interface FhirBundle extends FhirResource {
  resourceType: "Bundle";
  type: "document" | "message" | "transaction" | "transaction-response" | "batch" | "batch-response" | "searchset" | "collection";
  total?: number;
  entry?: Array<{
    fullUrl?: string;
    resource?: FhirResource;
    search?: { mode?: "match" | "include" | "outcome" };
    request?: { method: string; url: string };
    response?: { status: string };
  }>;
  link?: Array<{
    relation: string;
    url: string;
  }>;
}

// ══════════════════════════════════════════════════════════════════════════════
// LynkHealth → FHIR Mappers
// ══════════════════════════════════════════════════════════════════════════════

const LYNKHEALTH_SYSTEM = "https://lynkhealth.com/fhir";

/**
 * Map a LynkHealth patient record to a FHIR R4 Patient resource.
 */
export function toFhirPatient(patient: any): FhirPatient {
  const fhir: FhirPatient = {
    resourceType: "Patient",
    id: String(patient.id),
    meta: {
      lastUpdated: patient.updatedAt || patient.createdAt || new Date().toISOString(),
      source: LYNKHEALTH_SYSTEM,
      profile: ["http://hl7.org/fhir/us/core/StructureDefinition/us-core-patient"],
    },
    identifier: [
      {
        system: LYNKHEALTH_SYSTEM,
        value: String(patient.id),
        use: "usual",
      },
    ],
    active: patient.status === "active",
    name: [
      {
        use: "official",
        family: patient.lastName || patient.last_name,
        given: [patient.firstName || patient.first_name].filter(Boolean),
      },
    ],
    gender: mapGender(patient.gender || patient.sex),
    birthDate: patient.dateOfBirth || patient.date_of_birth,
  };

  // Telecom
  const telecom: FhirContactPoint[] = [];
  if (patient.phone || patient.primaryPhone || patient.primary_phone) {
    telecom.push({
      system: "phone",
      value: patient.phone || patient.primaryPhone || patient.primary_phone,
      use: "home",
    });
  }
  if (patient.email) {
    telecom.push({ system: "email", value: patient.email, use: "home" });
  }
  if (telecom.length) fhir.telecom = telecom;

  // Address
  if (patient.address || patient.city || patient.state) {
    fhir.address = [{
      use: "home",
      type: "physical",
      line: patient.address ? [patient.address] : undefined,
      city: patient.city,
      state: patient.state,
      postalCode: patient.zipCode || patient.zip_code,
    }];
  }

  // Language
  if (patient.language || patient.preferredLanguage || patient.preferred_language) {
    fhir.communication = [{
      language: {
        coding: [{
          system: "urn:ietf:bcp:47",
          code: mapLanguageCode(patient.language || patient.preferredLanguage || patient.preferred_language),
        }],
        text: patient.language || patient.preferredLanguage || patient.preferred_language,
      },
      preferred: true,
    }];
  }

  return fhir;
}

/**
 * Map a LynkHealth encounter to a FHIR R4 Encounter resource.
 */
export function toFhirEncounter(encounter: any): FhirEncounter {
  return {
    resourceType: "Encounter",
    id: String(encounter.id),
    meta: {
      lastUpdated: encounter.createdAt || new Date().toISOString(),
      source: LYNKHEALTH_SYSTEM,
    },
    identifier: [{
      system: LYNKHEALTH_SYSTEM,
      value: String(encounter.id),
    }],
    status: mapEncounterStatus(encounter.status),
    class: {
      system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
      code: encounter.encounterType === "video-visit" ? "VR" : "AMB",
      display: encounter.encounterType === "video-visit" ? "Virtual" : "Ambulatory",
    },
    type: encounter.reasonCode ? [{
      coding: [{
        system: "http://snomed.info/sct",
        code: encounter.reasonCode || encounter.reason_code,
        display: encounter.reasonDisplay || encounter.reason_display,
      }],
    }] : undefined,
    subject: {
      reference: `Patient/${encounter.patientId || encounter.patient_id}`,
    },
    period: {
      start: encounter.startDate || encounter.start_date,
      end: encounter.endDate || encounter.end_date,
    },
    participant: encounter.provider ? [{
      individual: {
        display: encounter.provider,
      },
    }] : undefined,
  };
}

/**
 * Map a LynkHealth vital to a FHIR R4 Observation resource.
 */
export function toFhirObservation(vital: any): FhirObservation {
  const loincMap: Record<string, { code: string; display: string }> = {
    blood_pressure: { code: "85354-9", display: "Blood pressure panel" },
    heart_rate: { code: "8867-4", display: "Heart rate" },
    weight: { code: "29463-7", display: "Body weight" },
    height: { code: "8302-2", display: "Body height" },
    bmi: { code: "39156-5", display: "Body mass index" },
    temperature: { code: "8310-5", display: "Body temperature" },
    oxygen_saturation: { code: "2708-6", display: "Oxygen saturation" },
    blood_glucose: { code: "2339-0", display: "Glucose [Mass/volume] in Blood" },
    respiratory_rate: { code: "9279-1", display: "Respiratory rate" },
  };

  const vitalType = vital.vitalType || vital.vital_type;
  const loinc = loincMap[vitalType] || { code: vitalType, display: vitalType };

  const obs: FhirObservation = {
    resourceType: "Observation",
    id: String(vital.id),
    meta: {
      lastUpdated: vital.createdAt || vital.created_at || new Date().toISOString(),
      source: LYNKHEALTH_SYSTEM,
      profile: ["http://hl7.org/fhir/us/core/StructureDefinition/us-core-vital-signs"],
    },
    status: "final",
    category: [{
      coding: [{
        system: "http://terminology.hl7.org/CodeSystem/observation-category",
        code: "vital-signs",
        display: "Vital Signs",
      }],
    }],
    code: {
      coding: [{
        system: "http://loinc.org",
        code: loinc.code,
        display: loinc.display,
      }],
    },
    subject: {
      reference: `Patient/${vital.patientId || vital.patient_id}`,
    },
    effectiveDateTime: vital.recordedAt || vital.recorded_at || vital.createdAt || vital.created_at,
  };

  // Blood pressure has components
  if (vitalType === "blood_pressure") {
    const parts = String(vital.value).split("/");
    obs.component = [
      {
        code: {
          coding: [{ system: "http://loinc.org", code: "8480-6", display: "Systolic blood pressure" }],
        },
        valueQuantity: { value: parseFloat(parts[0]) || 0, unit: "mmHg", system: "http://unitsofmeasure.org", code: "mm[Hg]" },
      },
      {
        code: {
          coding: [{ system: "http://loinc.org", code: "8462-4", display: "Diastolic blood pressure" }],
        },
        valueQuantity: { value: parseFloat(parts[1]) || 0, unit: "mmHg", system: "http://unitsofmeasure.org", code: "mm[Hg]" },
      },
    ];
  } else {
    obs.valueQuantity = {
      value: parseFloat(vital.value) || 0,
      unit: vital.unit || "",
      system: "http://unitsofmeasure.org",
    };
  }

  return obs;
}

/**
 * Map a LynkHealth care plan to a FHIR R4 CarePlan resource.
 */
export function toFhirCarePlan(carePlan: any): FhirCarePlan {
  return {
    resourceType: "CarePlan",
    id: String(carePlan.id),
    meta: {
      lastUpdated: carePlan.updatedAt || carePlan.updated_at || new Date().toISOString(),
      source: LYNKHEALTH_SYSTEM,
    },
    status: mapCarePlanStatus(carePlan.status),
    intent: "plan",
    category: [{
      coding: [{
        system: "http://hl7.org/fhir/us/core/CodeSystem/careplan-category",
        code: "assess-plan",
        display: "Assessment and Plan of Treatment",
      }],
    }],
    title: carePlan.title || carePlan.name || "Care Plan",
    description: carePlan.description || carePlan.notes,
    subject: {
      reference: `Patient/${carePlan.patientId || carePlan.patient_id}`,
    },
    period: {
      start: carePlan.startDate || carePlan.start_date || carePlan.createdAt || carePlan.created_at,
      end: carePlan.endDate || carePlan.end_date,
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// FHIR → LynkHealth Mappers (Inbound)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Map a FHIR R4 Patient resource to LynkHealth internal format.
 */
export function fromFhirPatient(fhir: FhirPatient): Record<string, any> {
  const name = fhir.name?.[0];
  const phone = fhir.telecom?.find(t => t.system === "phone");
  const email = fhir.telecom?.find(t => t.system === "email");
  const address = fhir.address?.[0];

  return {
    firstName: name?.given?.[0] || "",
    lastName: name?.family || "",
    dateOfBirth: fhir.birthDate || "",
    gender: fhir.gender || "unknown",
    primaryPhone: phone?.value || "",
    email: email?.value || "",
    address: address?.line?.join(", ") || "",
    city: address?.city || "",
    state: address?.state || "",
    zipCode: address?.postalCode || "",
    status: fhir.active ? "active" : "inactive",
    preferredLanguage: fhir.communication?.[0]?.language?.text || "English",
    externalFhirId: fhir.id,
  };
}

/**
 * Map a FHIR R4 Observation to LynkHealth vital format.
 */
export function fromFhirObservation(fhir: FhirObservation): Record<string, any> {
  const loincToType: Record<string, string> = {
    "85354-9": "blood_pressure",
    "8867-4": "heart_rate",
    "29463-7": "weight",
    "8302-2": "height",
    "39156-5": "bmi",
    "8310-5": "temperature",
    "2708-6": "oxygen_saturation",
    "2339-0": "blood_glucose",
    "9279-1": "respiratory_rate",
  };

  const loincCode = fhir.code?.coding?.find(c => c.system === "http://loinc.org")?.code;
  const vitalType = loincCode ? (loincToType[loincCode] || loincCode) : "other";

  let value = "";
  if (vitalType === "blood_pressure" && fhir.component) {
    const systolic = fhir.component.find(c => c.code?.coding?.[0]?.code === "8480-6");
    const diastolic = fhir.component.find(c => c.code?.coding?.[0]?.code === "8462-4");
    value = `${systolic?.valueQuantity?.value || 0}/${diastolic?.valueQuantity?.value || 0}`;
  } else {
    value = String(fhir.valueQuantity?.value || "");
  }

  return {
    vitalType,
    value,
    unit: fhir.valueQuantity?.unit || "",
    source: "ehr_import",
    recordedAt: fhir.effectiveDateTime,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// Helper Functions
// ══════════════════════════════════════════════════════════════════════════════

function mapGender(gender: string | undefined): "male" | "female" | "other" | "unknown" {
  if (!gender) return "unknown";
  const g = gender.toLowerCase();
  if (g === "m" || g === "male") return "male";
  if (g === "f" || g === "female") return "female";
  if (g === "other" || g === "non-binary") return "other";
  return "unknown";
}

function mapEncounterStatus(status: string): FhirEncounter["status"] {
  const map: Record<string, FhirEncounter["status"]> = {
    planned: "planned",
    scheduled: "planned",
    "in-progress": "in-progress",
    active: "in-progress",
    finished: "finished",
    completed: "finished",
    cancelled: "cancelled",
  };
  return map[status?.toLowerCase()] || "finished";
}

function mapCarePlanStatus(status: string): FhirCarePlan["status"] {
  const map: Record<string, FhirCarePlan["status"]> = {
    active: "active",
    draft: "draft",
    completed: "completed",
    revoked: "revoked",
    "on-hold": "on-hold",
    inactive: "revoked",
  };
  return map[status?.toLowerCase()] || "active";
}

function mapLanguageCode(language: string): string {
  const map: Record<string, string> = {
    english: "en",
    spanish: "es",
    french: "fr",
    chinese: "zh",
    vietnamese: "vi",
    korean: "ko",
    arabic: "ar",
    russian: "ru",
    portuguese: "pt",
    haitian: "ht",
    "haitian creole": "ht",
  };
  return map[language?.toLowerCase()] || "en";
}
