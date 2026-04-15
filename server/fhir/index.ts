/**
 * FHIR Module Barrel Export
 *
 * Centralizes exports for the FHIR interoperability layer.
 */
export { registerFhirRoutes } from "./fhir-server";
export {
  toFhirPatient,
  toFhirEncounter,
  toFhirObservation,
  toFhirCarePlan,
  fromFhirPatient,
  fromFhirObservation,
} from "./resource-mapper";
export { processAdtEvent, parseHl7v2Message } from "./adt-processor";
export type { AdtEvent, AdtProcessResult } from "./adt-processor";
