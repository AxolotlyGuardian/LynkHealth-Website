import { users, contactInquiries, nightCoverageInquiries, woundCareReferrals, adminUsers, adminSessions, practices, programSnapshots, revenueSnapshots, revenueByCode, cptBillingCodes, patients, patientConditions, patientMedications, patientAllergies, patientVitals, patientInsurance, patientProcedures, patientEncounters, programEnrollments, carePlans, carePlanItems, timeLogs, clinicalTasks, patientAssessments, calendarEvents, sdohAssessments, acpRecords, claims, carePlanTemplates, carePlanTemplateItems, poorEngagementForms, billingEvaluationForms, invoices, invoiceLineItems, auditLogs, loginAttempts, passwordHistory, callSessions, transcripts, soapNotes, timeEntries, type User, type InsertUser, type ContactInquiry, type InsertContactInquiry, type NightCoverageInquiry, type InsertNightCoverageInquiry, type WoundCareReferral, type InsertWoundCareReferral, type AdminUser, type InsertAdminUser, type AdminSession, type Practice, type InsertPractice, type ProgramSnapshot, type InsertProgramSnapshot, type RevenueSnapshot, type InsertRevenueSnapshot, type RevenueByCode, type CptBillingCode, type InsertCptBillingCode, type Patient, type InsertPatient, type PatientCondition, type InsertPatientCondition, type PatientMedication, type InsertPatientMedication, type PatientAllergy, type InsertPatientAllergy, type PatientVital, type InsertPatientVital, type PatientInsurance, type InsertPatientInsurance, type PatientProcedure, type InsertPatientProcedure, type PatientEncounter, type InsertPatientEncounter, type ProgramEnrollment, type InsertProgramEnrollment, type CarePlan, type InsertCarePlan, type CarePlanItem, type InsertCarePlanItem, type TimeLog, type InsertTimeLog, type ClinicalTask, type InsertClinicalTask, type PatientAssessment, type InsertPatientAssessment, type CalendarEvent, type InsertCalendarEvent, type SdohAssessment, type InsertSdohAssessment, type AcpRecord, type InsertAcpRecord, type Claim, type InsertClaim, type CarePlanTemplate, type InsertCarePlanTemplate, type CarePlanTemplateItem, type InsertCarePlanTemplateItem, type PoorEngagementForm, type InsertPoorEngagementForm, type BillingEvaluationForm, type InsertBillingEvaluationForm, type Invoice, type InsertInvoice, type InvoiceLineItem, type InsertInvoiceLineItem, invoiceRates, type InvoiceRate, type InsertInvoiceRate, tcStaffTimeLogs, type TcStaffTimeLog, type InsertTcStaffTimeLog, type AuditLog, type LoginAttempt, type PasswordHistory, passwordResetTokens, type CallSession, type InsertCallSession, type Transcript, type InsertTranscript, type SoapNote, type InsertSoapNote, type TimeEntry, type InsertTimeEntry, eraUploads, eraLineItems, callLogs, thresholdAlerts, tcAppointments, type CallLog, type InsertCallLog, type ThresholdAlert, type InsertThresholdAlert, type TcAppointment, outreachRules, type OutreachRule, type InsertOutreachRule, careTeamMessages, type CareTeamMessage, type InsertCareTeamMessage, patientImmunizations, type PatientImmunization, type InsertPatientImmunization, patientLabResults, type PatientLabResult, type InsertPatientLabResult, patientScreenings, type PatientScreening, type InsertPatientScreening, clinicalReferrals, type ClinicalReferral, type InsertClinicalReferral, patientCareTeamMembers, type PatientCareTeamMember, type InsertPatientCareTeamMember, rpmThresholdConfigs, type RpmThresholdConfig, type InsertRpmThresholdConfig, rpmThresholdAlerts, type RpmThresholdAlert, type InsertRpmThresholdAlert, tcCareTeams, tcCarePlanNotes, tcClinicalImpressions, tcDocumentReferences, tcPatientFlags, patientFlagAssignments, tcRiskAssessments, tcClaims, patientPortalSessions, clinicalAutomationRules, automationRuleEvents, type ClinicalAutomationRule, type InsertClinicalAutomationRule, type AutomationRuleEvent, patientDocuments, type PatientDocument, type InsertPatientDocument, patientScoreHistory, type PatientScoreHistory, type InsertPatientScoreHistory, patientNeeds, patientClinicalOutcomeAnalyses, type PatientNeed, type PatientCoa, type InsertPatientNeed, type InsertPatientCoa, clinicalOutcomeAnalyses, type ClinicalOutcomeAnalysis, type InsertClinicalOutcomeAnalysis, patientEnrollmentSnapshots, type PatientEnrollmentSnapshot, type InsertPatientEnrollmentSnapshot } from "@shared/schema";
import { db } from "./db";
import { eq, ne, and, desc, or, ilike, sql, gte, lte, isNull, lt, inArray } from "drizzle-orm";
import {
  encryptField, decryptField, hashForSearch,
  getCurrentKeyId, isEncryptionConfigured,
} from "./encryption";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  createContactInquiry(inquiry: InsertContactInquiry): Promise<ContactInquiry>;
  getContactInquiries(): Promise<ContactInquiry[]>;
  createNightCoverageInquiry(inquiry: InsertNightCoverageInquiry): Promise<NightCoverageInquiry>;
  getNightCoverageInquiries(): Promise<NightCoverageInquiry[]>;
  createWoundCareReferral(referral: InsertWoundCareReferral): Promise<WoundCareReferral>;
  getWoundCareReferrals(): Promise<WoundCareReferral[]>;
  getAdminUserByEmail(email: string): Promise<AdminUser | undefined>;
  getAdminUserById(id: number): Promise<AdminUser | undefined>;
  createAdminUser(user: InsertAdminUser): Promise<AdminUser>;
  updateAdminUser(id: number, updates: Partial<AdminUser>): Promise<AdminUser | undefined>;
  getAdminUsers(): Promise<AdminUser[]>;
  createAdminSession(userId: number, token: string, expiresAt: Date, ipAddress?: string): Promise<AdminSession>;
  getAdminSession(token: string): Promise<AdminSession | undefined>;
  deleteAdminSession(token: string): Promise<void>;
  deleteUserSessions(userId: number): Promise<void>;
  cleanExpiredSessions(): Promise<void>;
  recordLoginAttempt(email: string, ipAddress: string, success: boolean, failureReason?: string): Promise<void>;
  getRecentFailedAttempts(email: string, minutes: number): Promise<number>;
  addPasswordHistory(userId: number, hash: string): Promise<void>;
  getPasswordHistory(userId: number, limit: number): Promise<PasswordHistory[]>;
  createPasswordResetToken(userId: number, tokenHash: string, expiresAt: Date): Promise<void>;
  getValidPasswordResetToken(tokenHash: string): Promise<{ id: number; userId: number } | undefined>;
  markPasswordResetTokenUsed(id: number): Promise<void>;
  invalidateUserResetTokens(userId: number): Promise<void>;
  getPractices(): Promise<Practice[]>;
  createPractice(practice: InsertPractice): Promise<Practice>;
  updatePracticeBillingSettings(practiceId: number, billingMode: string, claimRateTier: number): Promise<Practice | undefined>;
  recalculateInvoiceRatesForPractice(practiceId: number, tier: number, year: number): Promise<void>;
  getEraReimbursedRates(practiceId: number, year: number): Promise<Record<string, number>>;
  recalculateAllInvoicesForBillingMode(): Promise<{ updated: number; skipped: number; details: string[] }>;
  updatePracticeAthenaId(practiceId: number, athenaPracticeId: string | null): Promise<Practice | undefined>;
  upsertAthenaPatient(patientData: any): Promise<{ patient: any; isNew: boolean }>;
  upsertThoroughcarePatient(patientData: any): Promise<{ patient: any; isNew: boolean }>;
  getProgramSnapshots(practiceId?: number, programType?: string, month?: string, year?: number): Promise<ProgramSnapshot[]>;
  createProgramSnapshot(snapshot: InsertProgramSnapshot): Promise<ProgramSnapshot>;
  getAggregatedSnapshots(month: string, year: number): Promise<ProgramSnapshot[]>;
  getRevenueSnapshots(month: string, year: number): Promise<RevenueSnapshot[]>;
  getRevenueByCode(month: string, year: number): Promise<RevenueByCode[]>;
  getCptBillingCodes(effectiveYear?: number): Promise<CptBillingCode[]>;
  getCptBillingCode(id: number): Promise<CptBillingCode | undefined>;
  createCptBillingCode(code: InsertCptBillingCode): Promise<CptBillingCode>;
  updateCptBillingCode(id: number, updates: Partial<InsertCptBillingCode>): Promise<CptBillingCode | undefined>;
  deleteCptBillingCode(id: number): Promise<void>;

  // Patients
  listPatients(practiceId?: number, search?: string, page?: number, limit?: number, status?: string, unenrolledReason?: string, holdReason?: string, department?: string): Promise<{ patients: Patient[]; total: number; statusCounts: Record<string, number> }>;
  getPatient(id: number): Promise<Patient | undefined>;
  createPatient(patient: InsertPatient): Promise<Patient>;
  updatePatient(id: number, updates: Partial<InsertPatient>): Promise<Patient | undefined>;
  deletePatient(id: number): Promise<void>;

  // Patient Conditions
  getPatientConditions(patientId: number): Promise<PatientCondition[]>;
  createPatientCondition(condition: InsertPatientCondition): Promise<PatientCondition>;
  deletePatientCondition(id: number): Promise<void>;

  // Patient Medications
  getPatientMedications(patientId: number): Promise<PatientMedication[]>;
  createPatientMedication(medication: InsertPatientMedication): Promise<PatientMedication>;
  updatePatientMedication(id: number, updates: Partial<InsertPatientMedication>): Promise<PatientMedication | undefined>;
  deletePatientMedication(id: number): Promise<void>;

  // Patient Allergies
  getPatientAllergies(patientId: number): Promise<PatientAllergy[]>;
  createPatientAllergy(allergy: InsertPatientAllergy): Promise<PatientAllergy>;
  deletePatientAllergy(id: number): Promise<void>;

  // Patient Vitals
  getPatientVitals(patientId: number, limit?: number): Promise<PatientVital[]>;
  createPatientVital(vital: InsertPatientVital): Promise<PatientVital>;
  updatePatientVital(id: number, updates: Partial<InsertPatientVital>): Promise<PatientVital | undefined>;
  deletePatientVital(id: number): Promise<void>;

  // Patient Insurance
  getPatientInsurance(patientId: number): Promise<PatientInsurance[]>;
  createPatientInsurance(insurance: InsertPatientInsurance): Promise<PatientInsurance>;
  updatePatientInsurance(id: number, updates: Partial<InsertPatientInsurance>): Promise<PatientInsurance | undefined>;
  deletePatientInsurance(id: number): Promise<void>;

  // Patient Procedures
  getPatientProcedures(patientId: number): Promise<PatientProcedure[]>;
  createPatientProcedure(procedure: InsertPatientProcedure): Promise<PatientProcedure>;
  updatePatientProcedure(id: number, updates: Partial<InsertPatientProcedure>): Promise<PatientProcedure | undefined>;
  deletePatientProcedure(id: number): Promise<void>;

  // Patient Immunizations
  getPatientImmunizations(patientId: number): Promise<PatientImmunization[]>;
  createPatientImmunization(immunization: InsertPatientImmunization): Promise<PatientImmunization>;
  updatePatientImmunization(id: number, updates: Partial<InsertPatientImmunization>): Promise<PatientImmunization | undefined>;
  deletePatientImmunization(id: number): Promise<void>;

  // Patient Lab Results
  getPatientLabResults(patientId: number): Promise<PatientLabResult[]>;
  createPatientLabResult(labResult: InsertPatientLabResult): Promise<PatientLabResult>;
  updatePatientLabResult(id: number, updates: Partial<InsertPatientLabResult>): Promise<PatientLabResult | undefined>;
  deletePatientLabResult(id: number): Promise<void>;

  // Patient Screenings
  getPatientScreenings(patientId: number): Promise<PatientScreening[]>;
  createPatientScreening(screening: InsertPatientScreening): Promise<PatientScreening>;
  updatePatientScreening(id: number, updates: Partial<InsertPatientScreening>): Promise<PatientScreening | undefined>;
  deletePatientScreening(id: number): Promise<void>;

  // Patient Encounters
  getPatientEncounters(patientId: number, limit?: number): Promise<PatientEncounter[]>;

  // Program Enrollments
  getEnrollments(patientId?: number, practiceId?: number): Promise<ProgramEnrollment[]>;
  getEnrollmentsByProgram(programType: string, practiceId?: number): Promise<ProgramEnrollment[]>;
  createEnrollment(enrollment: InsertProgramEnrollment): Promise<ProgramEnrollment>;
  updateEnrollment(id: number, updates: Partial<InsertProgramEnrollment>): Promise<ProgramEnrollment | undefined>;
  deleteEnrollment(id: number): Promise<void>;

  // Care Plans
  getCarePlans(patientId: number): Promise<CarePlan[]>;
  getCarePlan(id: number): Promise<CarePlan | undefined>;
  createCarePlan(carePlan: InsertCarePlan): Promise<CarePlan>;
  updateCarePlan(id: number, updates: Partial<InsertCarePlan>): Promise<CarePlan | undefined>;
  deleteCarePlan(id: number): Promise<void>;

  // Care Plan Items
  getCarePlanItems(carePlanId: number): Promise<CarePlanItem[]>;
  createCarePlanItem(item: InsertCarePlanItem): Promise<CarePlanItem>;
  updateCarePlanItem(id: number, updates: Partial<InsertCarePlanItem>): Promise<CarePlanItem | undefined>;
  deleteCarePlanItem(id: number): Promise<void>;

  // Time Logs
  getTimeLogs(patientId?: number, enrollmentId?: number, userId?: number): Promise<TimeLog[]>;
  createTimeLog(timeLog: InsertTimeLog): Promise<TimeLog>;
  updateTimeLog(id: number, updates: Partial<InsertTimeLog>): Promise<TimeLog | undefined>;
  deleteTimeLog(id: number): Promise<void>;
  getTimeLogSummary(patientId: number, programType: string, month: string, year: number): Promise<{ totalSeconds: number }>;

  // Clinical Tasks
  getTasks(assignedTo?: number, patientId?: number): Promise<ClinicalTask[]>;
  createTask(task: InsertClinicalTask): Promise<ClinicalTask>;
  updateTask(id: number, updates: Partial<InsertClinicalTask>): Promise<ClinicalTask | undefined>;

  // Patient Assessments
  getAssessments(patientId: number): Promise<PatientAssessment[]>;
  createAssessment(assessment: InsertPatientAssessment): Promise<PatientAssessment>;

  // Calendar Events
  getEvents(userId?: number, startDate?: Date, endDate?: Date): Promise<CalendarEvent[]>;
  getTcAppointments(startDate?: string, endDate?: string, practiceId?: number): Promise<TcAppointment[]>;
  createEvent(event: InsertCalendarEvent): Promise<CalendarEvent>;
  updateEvent(id: number, updates: Partial<InsertCalendarEvent>): Promise<CalendarEvent | undefined>;
  deleteEvent(id: number): Promise<void>;

  // Claims
  getClaims(practiceId?: number, programType?: string, status?: string): Promise<Claim[]>;
  createClaim(claim: InsertClaim): Promise<Claim>;
  updateClaim(id: number, updates: Partial<InsertClaim>): Promise<Claim | undefined>;

  // Admin Users
  getAdminUsers(): Promise<AdminUser[]>;
  updateAdminUser(id: number, updates: Partial<InsertAdminUser>): Promise<AdminUser | undefined>;
  setUserProxy(userId: number, proxyUserId: number | null, proxyStartDate?: string | null, proxyEndDate?: string | null): Promise<AdminUser | undefined>;

  // Patient Documents
  getPatientDocuments(patientId: number): Promise<PatientDocument[]>;
  createPatientDocument(doc: InsertPatientDocument): Promise<PatientDocument>;
  deletePatientDocument(id: number): Promise<void>;

  // Chart Banner Notes
  updatePatientBannerNotes(patientId: number, notes: string): Promise<void>;

  // Care Plan Templates
  getCarePlanTemplates(programType?: string): Promise<CarePlanTemplate[]>;
  getCarePlanTemplate(id: number): Promise<CarePlanTemplate | undefined>;
  createCarePlanTemplate(template: InsertCarePlanTemplate): Promise<CarePlanTemplate>;
  updateCarePlanTemplate(id: number, updates: Partial<InsertCarePlanTemplate>): Promise<CarePlanTemplate | undefined>;
  deleteCarePlanTemplate(id: number): Promise<void>;
  getCarePlanTemplateItems(templateId: number): Promise<CarePlanTemplateItem[]>;
  createCarePlanTemplateItem(item: InsertCarePlanTemplateItem): Promise<CarePlanTemplateItem>;
  deleteCarePlanTemplateItem(id: number): Promise<void>;

  // Poor Engagement Forms
  createPoorEngagementForm(form: InsertPoorEngagementForm): Promise<PoorEngagementForm>;
  listPoorEngagementForms(status?: string): Promise<PoorEngagementForm[]>;
  getPoorEngagementForm(id: number): Promise<PoorEngagementForm | undefined>;
  updatePoorEngagementFormStatus(id: number, status: string, reviewedBy: number, reviewNotes?: string): Promise<PoorEngagementForm | undefined>;

  // Billing Evaluation Forms
  createBillingEvaluationForm(form: InsertBillingEvaluationForm): Promise<BillingEvaluationForm>;
  listBillingEvaluationForms(status?: string): Promise<BillingEvaluationForm[]>;
  getBillingEvaluationForm(id: number): Promise<BillingEvaluationForm | undefined>;
  updateBillingEvaluationFormStatus(id: number, status: string, reviewedBy: number, reviewNotes?: string): Promise<BillingEvaluationForm | undefined>;

  // Invoice Rates (per-practice)
  getInvoiceRates(year: number, practiceId?: number | null): Promise<InvoiceRate[]>;
  upsertInvoiceRate(rate: InsertInvoiceRate): Promise<InvoiceRate>;
  initInvoiceRatesForPractice(practiceId: number, year: number): Promise<InvoiceRate[]>;

  // Invoices
  generateInvoices(month: string, year: number): Promise<Invoice[]>;
  listInvoices(status?: string, practiceId?: number): Promise<Invoice[]>;
  getInvoice(id: number): Promise<Invoice | undefined>;
  getInvoiceLineItems(invoiceId: number): Promise<InvoiceLineItem[]>;
  updateInvoiceStatus(id: number, status: string, userId: number, notes?: string): Promise<Invoice | undefined>;
  deleteInvoice(id: number): Promise<void>;

  // Staff Time Logs
  getStaffingReport(month: string, year: number, practiceId?: number, department?: string): Promise<any[]>;
  getStaffRevenueReport(month: string, year: number, practiceId?: number, department?: string): Promise<any[]>;
  clearStaffTimeLogs(month: string, year: number): Promise<void>;

  // Dashboard Aggregates
  getDashboardStats(userId?: number, practiceId?: number | null): Promise<{
    totalPatients: number;
    activeEnrollments: number;
    enrollmentsByProgram: { programType: string; enrollments: number }[];
    avgEnrollmentsPerPatient: number;
    pendingTasks: number;
    todayEvents: number;
    minutesThisMonth: number;
  }>;
  deleteTask(id: number): Promise<void>;

  // Call Sessions (Ambient AI)
  createCallSession(session: InsertCallSession): Promise<CallSession>;
  getCallSession(id: number): Promise<CallSession | undefined>;
  getCallSessions(filters?: { clinicianId?: number; practiceId?: number; programType?: string; status?: string }): Promise<CallSession[]>;
  updateCallSession(id: number, updates: Partial<CallSession>): Promise<void>;

  // Transcripts
  createTranscript(transcript: InsertTranscript): Promise<Transcript>;
  getTranscriptByCallSession(callSessionId: number): Promise<Transcript | undefined>;
  updateTranscript(id: number, updates: Partial<Transcript>): Promise<void>;

  // SOAP Notes
  createSoapNote(note: InsertSoapNote): Promise<SoapNote>;
  getSoapNoteByCallSession(callSessionId: number): Promise<SoapNote | undefined>;
  updateSoapNote(id: number, updates: Partial<SoapNote>): Promise<void>;

  // Time Entries
  createTimeEntry(entry: InsertTimeEntry): Promise<TimeEntry>;
  getTimeEntries(filters?: { clinicianId?: number; practiceId?: number; programType?: string; date?: string; month?: string; year?: number }): Promise<TimeEntry[]>;
  deleteTimeEntry(id: number): Promise<void>;

  // Call Logs
  getCallLogs(patientId: number): Promise<CallLog[]>;
  createCallLog(log: InsertCallLog): Promise<CallLog>;

  // Threshold Alerts
  getThresholdAlerts(practiceId?: number, monthYear?: string): Promise<ThresholdAlert[]>;
  dismissThresholdAlert(id: number): Promise<ThresholdAlert | undefined>;

  // Patient Status Counts
  getPatientStatusCounts(practiceId?: number): Promise<Record<string, number>>;

  // Staffing Scorecard
  getStaffingScorecard(practiceId?: number, monthYear?: string): Promise<any>;

  // SDOH Assessments
  getSdohAssessments(patientId: number): Promise<SdohAssessment[]>;
  getLatestSdohAssessment(patientId: number): Promise<SdohAssessment | undefined>;
  createSdohAssessment(data: InsertSdohAssessment): Promise<SdohAssessment>;
  updateSdohAssessment(id: number, data: Partial<InsertSdohAssessment>): Promise<SdohAssessment | undefined>;
  // ACP Records
  getAcpRecord(patientId: number): Promise<AcpRecord | undefined>;
  upsertAcpRecord(patientId: number, data: Partial<InsertAcpRecord>): Promise<AcpRecord>;

  getOutreachRules(practiceId?: number | null): Promise<OutreachRule[]>;
  getOutreachRule(id: number): Promise<OutreachRule | undefined>;
  createOutreachRule(data: InsertOutreachRule): Promise<OutreachRule>;
  updateOutreachRule(id: number, data: Partial<InsertOutreachRule>): Promise<OutreachRule | undefined>;
  deleteOutreachRule(id: number): Promise<void>;
  markOutreachRuleEvaluated(id: number): Promise<void>;

  getCareTeamMessages(patientId: number): Promise<CareTeamMessage[]>;
  createCareTeamMessage(data: InsertCareTeamMessage): Promise<CareTeamMessage>;
  deleteCareTeamMessage(id: number): Promise<void>;
  pinCareTeamMessage(id: number, isPinned: boolean): Promise<CareTeamMessage | undefined>;
  getPatientCareTeamMembers(patientId: number): Promise<PatientCareTeamMember[]>;
  addPatientCareTeamMember(data: InsertPatientCareTeamMember): Promise<PatientCareTeamMember>;
  updatePatientCareTeamMember(id: number, updates: Partial<InsertPatientCareTeamMember>): Promise<PatientCareTeamMember | undefined>;
  removePatientCareTeamMember(id: number): Promise<void>;

  // Clinical Referrals
  getReferrals(patientId?: number, practiceId?: number): Promise<ClinicalReferral[]>;
  createReferral(data: InsertClinicalReferral): Promise<ClinicalReferral>;
  updateReferral(id: number, updates: Partial<InsertClinicalReferral>): Promise<ClinicalReferral | undefined>;
  deleteReferral(id: number): Promise<void>;

  // RPM Threshold Configs
  getRpmThresholdConfigs(patientId: number): Promise<RpmThresholdConfig[]>;
  createRpmThresholdConfig(data: InsertRpmThresholdConfig): Promise<RpmThresholdConfig>;
  updateRpmThresholdConfig(id: number, updates: Partial<InsertRpmThresholdConfig>): Promise<RpmThresholdConfig | undefined>;
  deleteRpmThresholdConfig(id: number): Promise<void>;

  // RPM Threshold Alerts
  getRpmThresholdAlerts(patientId?: number, practiceId?: number): Promise<RpmThresholdAlert[]>;
  dismissRpmThresholdAlert(id: number): Promise<void>;

  // Clinical Automation Rules
  getAutomationRules(practiceId?: number): Promise<ClinicalAutomationRule[]>;
  createAutomationRule(data: InsertClinicalAutomationRule): Promise<ClinicalAutomationRule>;
  updateAutomationRule(id: number, updates: Partial<InsertClinicalAutomationRule>): Promise<ClinicalAutomationRule | undefined>;
  deleteAutomationRule(id: number): Promise<void>;
  getAutomationRuleEvents(options?: { ruleId?: number; patientId?: number; limit?: number }): Promise<AutomationRuleEvent[]>;
  fireAutomationRulesForCondition(patientId: number, practiceId: number | null, icdCode: string | null, conditionName: string | null, triggeredByUserId: number): Promise<void>;
  insertScoreHistory(data: InsertPatientScoreHistory): Promise<PatientScoreHistory>;
  getScoreHistory(patientId: number, limit?: number): Promise<PatientScoreHistory[]>;

  // Patient Needs
  getPatientNeeds(patientId: number, clinicId?: number): Promise<PatientNeed[]>;
  getPatientNeed(id: number): Promise<PatientNeed | undefined>;
  createPatientNeed(data: InsertPatientNeed): Promise<PatientNeed>;
  updatePatientNeed(id: number, updates: Partial<InsertPatientNeed>): Promise<PatientNeed | undefined>;
  deletePatientNeed(id: number): Promise<void>;

  // Clinical Outcome Analyses
  getClinicalOutcomeAnalyses(patientId: number): Promise<ClinicalOutcomeAnalysis[]>;
  getClinicalOutcomeAnalysis(id: number): Promise<ClinicalOutcomeAnalysis | undefined>;
  createClinicalOutcomeAnalysis(data: InsertClinicalOutcomeAnalysis): Promise<ClinicalOutcomeAnalysis>;
  updateClinicalOutcomeAnalysis(id: number, updates: Partial<InsertClinicalOutcomeAnalysis>): Promise<ClinicalOutcomeAnalysis | undefined>;
  deleteClinicalOutcomeAnalysis(id: number): Promise<void>;

  // Patient Enrollment Snapshots
  getPatientEnrollmentSnapshots(patientId: number, enrollmentId?: number): Promise<PatientEnrollmentSnapshot[]>;
  getPatientEnrollmentSnapshot(id: number): Promise<PatientEnrollmentSnapshot | undefined>;
  createPatientEnrollmentSnapshot(data: InsertPatientEnrollmentSnapshot): Promise<PatientEnrollmentSnapshot>;
  updatePatientEnrollmentSnapshot(id: number, updates: Partial<InsertPatientEnrollmentSnapshot>): Promise<PatientEnrollmentSnapshot | undefined>;
  deletePatientEnrollmentSnapshot(id: number): Promise<void>;

  // Polypharmacy query (9+ active medications)
  getPatientsWithPolypharmacy(practiceId?: number, threshold?: number): Promise<{ patientId: number; activeMedCount: number }[]>;

  // Vitals trend by type
  getVitalsTrend(patientId: number, vitalType: string): Promise<PatientVital[]>;

  // Patient Clinical Outcome Analyses (COA - task-7)
  getPatientCoas(patientId: number): Promise<PatientCoa[]>;
  createPatientCoa(data: InsertPatientCoa): Promise<PatientCoa>;
  updatePatientCoa(id: number, updates: Partial<InsertPatientCoa>): Promise<PatientCoa | undefined>;
  deletePatientCoa(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async createContactInquiry(insertInquiry: InsertContactInquiry): Promise<ContactInquiry> {
    const encryptedValues = {
      ...insertInquiry,
      firstName: encryptField(insertInquiry.firstName),
      lastName: encryptField(insertInquiry.lastName),
      email: encryptField(insertInquiry.email),
      phone: insertInquiry.phone ? encryptField(insertInquiry.phone) : null,
      message: insertInquiry.message ? encryptField(insertInquiry.message) : null,
      emailHash: hashForSearch(insertInquiry.email),
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
    const [inquiry] = await db.insert(contactInquiries).values(encryptedValues).returning();
    return inquiry;
  }

  async getContactInquiries(): Promise<ContactInquiry[]> {
    const results = await db.select().from(contactInquiries).orderBy(desc(contactInquiries.createdAt));
    return results.map(r => ({
      ...r,
      firstName: decryptField(r.firstName),
      lastName: decryptField(r.lastName),
      email: decryptField(r.email),
      phone: r.phone ? decryptField(r.phone) : r.phone,
      message: r.message ? decryptField(r.message) : r.message,
    }));
  }

  async createNightCoverageInquiry(insertInquiry: InsertNightCoverageInquiry): Promise<NightCoverageInquiry> {
    const encryptedValues = {
      ...insertInquiry,
      contactName: encryptField(insertInquiry.contactName),
      email: encryptField(insertInquiry.email),
      phone: insertInquiry.phone ? encryptField(insertInquiry.phone) : null,
      message: insertInquiry.message ? encryptField(insertInquiry.message) : null,
      emailHash: hashForSearch(insertInquiry.email),
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
    const [inquiry] = await db.insert(nightCoverageInquiries).values(encryptedValues).returning();
    return inquiry;
  }

  async getNightCoverageInquiries(): Promise<NightCoverageInquiry[]> {
    const results = await db.select().from(nightCoverageInquiries).orderBy(desc(nightCoverageInquiries.createdAt));
    return results.map(r => ({
      ...r,
      contactName: decryptField(r.contactName),
      email: decryptField(r.email),
      phone: r.phone ? decryptField(r.phone) : r.phone,
      message: r.message ? decryptField(r.message) : r.message,
    }));
  }

  async createWoundCareReferral(insertReferral: InsertWoundCareReferral): Promise<WoundCareReferral> {
    const encryptedValues = {
      ...insertReferral,
      providerName: encryptField(insertReferral.providerName),
      email: encryptField(insertReferral.email),
      phone: insertReferral.phone ? encryptField(insertReferral.phone) : null,
      patientName: encryptField(insertReferral.patientName),
      patientDob: encryptField(insertReferral.patientDob),
      diagnosisWoundType: encryptField(insertReferral.diagnosisWoundType),
      notes: insertReferral.notes ? encryptField(insertReferral.notes) : null,
      patientNameHash: hashForSearch(insertReferral.patientName),
      patientDobHash: hashForSearch(insertReferral.patientDob),
      emailHash: hashForSearch(insertReferral.email),
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
    const [referral] = await db.insert(woundCareReferrals).values(encryptedValues).returning();
    return referral;
  }

  async getWoundCareReferrals(): Promise<WoundCareReferral[]> {
    const results = await db.select().from(woundCareReferrals).orderBy(desc(woundCareReferrals.createdAt));
    return results.map(r => ({
      ...r,
      providerName: decryptField(r.providerName),
      email: decryptField(r.email),
      phone: r.phone ? decryptField(r.phone) : r.phone,
      patientName: decryptField(r.patientName),
      patientDob: decryptField(r.patientDob),
      diagnosisWoundType: decryptField(r.diagnosisWoundType),
      notes: r.notes ? decryptField(r.notes) : r.notes,
    }));
  }

  async getAdminUserByEmail(email: string): Promise<AdminUser | undefined> {
    const [user] = await db.select().from(adminUsers).where(eq(adminUsers.email, email));
    return user || undefined;
  }

  async createAdminUser(insertUser: InsertAdminUser): Promise<AdminUser> {
    const [user] = await db.insert(adminUsers).values(insertUser).returning();
    return user;
  }

  async createAdminSession(userId: number, token: string, expiresAt: Date, ipAddress?: string): Promise<AdminSession> {
    const [session] = await db.insert(adminSessions).values({ userId, token, expiresAt, ipAddress: ipAddress || null }).returning();
    return session;
  }

  async getAdminSession(token: string): Promise<AdminSession | undefined> {
    const [session] = await db.select().from(adminSessions).where(eq(adminSessions.token, token));
    if (session && new Date(session.expiresAt) < new Date()) {
      await db.delete(adminSessions).where(eq(adminSessions.token, token));
      return undefined;
    }
    return session || undefined;
  }

  async getAdminUserById(id: number): Promise<AdminUser | undefined> {
    const [user] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
    return user || undefined;
  }

  async updateAdminUser(id: number, updates: Partial<AdminUser>): Promise<AdminUser | undefined> {
    const [updated] = await db.update(adminUsers).set(updates).where(eq(adminUsers.id, id)).returning();
    return updated || undefined;
  }

  async getAdminUsers(): Promise<AdminUser[]> {
    return await db.select().from(adminUsers).orderBy(adminUsers.name);
  }

  async setUserProxy(userId: number, proxyUserId: number | null, proxyStartDate?: string | null, proxyEndDate?: string | null): Promise<AdminUser | undefined> {
    const [updated] = await db.update(adminUsers)
      .set({ proxyUserId, proxyStartDate: proxyStartDate ?? null, proxyEndDate: proxyEndDate ?? null })
      .where(eq(adminUsers.id, userId))
      .returning();
    return updated || undefined;
  }

  async getPatientDocuments(patientId: number): Promise<PatientDocument[]> {
    return await db.select().from(patientDocuments).where(eq(patientDocuments.patientId, patientId)).orderBy(desc(patientDocuments.createdAt));
  }

  async createPatientDocument(doc: InsertPatientDocument): Promise<PatientDocument> {
    const [result] = await db.insert(patientDocuments).values(doc).returning();
    return result;
  }

  async deletePatientDocument(id: number): Promise<void> {
    await db.delete(patientDocuments).where(eq(patientDocuments.id, id));
  }

  async updatePatientBannerNotes(patientId: number, notes: string): Promise<void> {
    await db.update(patients).set({ chartBannerNotes: notes }).where(eq(patients.id, patientId));
  }

  async deleteAdminSession(token: string): Promise<void> {
    await db.delete(adminSessions).where(eq(adminSessions.token, token));
  }

  async deleteUserSessions(userId: number): Promise<void> {
    await db.delete(adminSessions).where(eq(adminSessions.userId, userId));
  }

  async cleanExpiredSessions(): Promise<void> {
    const now = new Date();
    await db.delete(adminSessions).where(lt(adminSessions.expiresAt, now));
  }

  async recordLoginAttempt(email: string, ipAddress: string, success: boolean, failureReason?: string): Promise<void> {
    await db.insert(loginAttempts).values({
      email,
      ipAddress,
      success: success ? 1 : 0,
      failureReason: failureReason || null,
    });
  }

  async getRecentFailedAttempts(email: string, minutes: number): Promise<number> {
    const cutoff = new Date(Date.now() - minutes * 60 * 1000);
    const results = await db.select().from(loginAttempts)
      .where(and(
        eq(loginAttempts.email, email),
        eq(loginAttempts.success, 0),
        gte(loginAttempts.createdAt, cutoff),
      ));
    return results.length;
  }

  async addPasswordHistory(userId: number, hash: string): Promise<void> {
    await db.insert(passwordHistory).values({ userId, passwordHash: hash });
  }

  async getPasswordHistory(userId: number, limit: number): Promise<PasswordHistory[]> {
    return await db.select().from(passwordHistory)
      .where(eq(passwordHistory.userId, userId))
      .orderBy(desc(passwordHistory.createdAt))
      .limit(limit);
  }

  async createPasswordResetToken(userId: number, tokenHash: string, expiresAt: Date): Promise<void> {
    await db.insert(passwordResetTokens).values({ userId, tokenHash, expiresAt });
  }

  async getValidPasswordResetToken(tokenHash: string): Promise<{ id: number; userId: number } | undefined> {
    const [token] = await db.select({ id: passwordResetTokens.id, userId: passwordResetTokens.userId })
      .from(passwordResetTokens)
      .where(and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gte(passwordResetTokens.expiresAt, new Date())
      ));
    return token;
  }

  async markPasswordResetTokenUsed(id: number): Promise<void> {
    await db.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.id, id));
  }

  async invalidateUserResetTokens(userId: number): Promise<void> {
    await db.update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
  }

  async getPractices(): Promise<Practice[]> {
    return await db.select().from(practices)
      .where(ne(practices.name, "Lynk Demo"))
      .orderBy(practices.name);
  }

  async createPractice(insertPractice: InsertPractice): Promise<Practice> {
    const [practice] = await db.insert(practices).values(insertPractice).returning();
    return practice;
  }

  async updatePracticeBillingSettings(practiceId: number, billingMode: string, claimRateTier: number): Promise<Practice | undefined> {
    const [updated] = await db.update(practices)
      .set({ billingMode, claimRateTier })
      .where(eq(practices.id, practiceId))
      .returning();
    return updated;
  }

  async recalculateInvoiceRatesForPractice(practiceId: number, tier: number, year: number): Promise<void> {
    const billingCodes = await db.select().from(cptBillingCodes)
      .where(eq(cptBillingCodes.effectiveYear, year));
    for (const bc of billingCodes) {
      const invoiceRateCents = Math.round(bc.rateCents * tier / 100);
      const existing = await db.select().from(invoiceRates)
        .where(and(
          eq(invoiceRates.practiceId, practiceId),
          eq(invoiceRates.cptCode, bc.code),
          eq(invoiceRates.effectiveYear, year)
        ));
      if (existing.length > 0) {
        await db.update(invoiceRates)
          .set({ invoiceRateCents, claimRateCents: bc.rateCents, updatedAt: new Date() })
          .where(eq(invoiceRates.id, existing[0].id));
      } else {
        await db.insert(invoiceRates).values({
          practiceId,
          cptCode: bc.code,
          program: bc.program,
          description: bc.description,
          claimRateCents: bc.rateCents,
          invoiceRateCents,
          effectiveYear: year,
        });
      }
    }
  }

  async getEraReimbursedRates(practiceId: number, year: number): Promise<Record<string, number>> {
    const uploads = await db.select().from(eraUploads)
      .where(and(
        eq(eraUploads.practiceId, practiceId),
        eq(eraUploads.year, year),
        eq(eraUploads.status, "completed")
      ));
    if (uploads.length === 0) return {};
    const uploadIds = uploads.map(u => u.id);
    const allLineItems = [];
    for (const uid of uploadIds) {
      const items = await db.select().from(eraLineItems)
        .where(eq(eraLineItems.uploadId, uid));
      allLineItems.push(...items);
    }
    const cptTotals: Record<string, { totalPaid: number; count: number }> = {};
    for (const item of allLineItems) {
      if (!item.cptCode) continue;
      if (!cptTotals[item.cptCode]) {
        cptTotals[item.cptCode] = { totalPaid: 0, count: 0 };
      }
      cptTotals[item.cptCode].totalPaid += item.paidCents || 0;
      cptTotals[item.cptCode].count += 1;
    }
    const result: Record<string, number> = {};
    for (const [code, data] of Object.entries(cptTotals)) {
      result[code] = data.count > 0 ? Math.round(data.totalPaid / data.count) : 0;
    }
    return result;
  }

  async recalculateAllInvoicesForBillingMode(): Promise<{ updated: number; skipped: number; details: string[] }> {
    const allPractices = await db.select().from(practices)
      .where(eq(practices.status, "active"));
    const practiceMap: Record<number, { billingMode: string; claimRateTier: number; name: string }> = {};
    for (const p of allPractices) {
      practiceMap[p.id] = { billingMode: p.billingMode, claimRateTier: p.claimRateTier, name: p.name };
    }

    const allInvoices = await db.select().from(invoices).orderBy(invoices.id);
    let updated = 0;
    let skipped = 0;
    const details: string[] = [];

    for (const inv of allInvoices) {
      const practiceInfo = practiceMap[inv.practiceId];
      if (!practiceInfo) {
        skipped++;
        details.push(`Skipped ${inv.invoiceNumber}: practice ${inv.practiceId} not found`);
        continue;
      }

      const lineItems = await db.select().from(invoiceLineItems)
        .where(eq(invoiceLineItems.invoiceId, inv.id));

      if (practiceInfo.billingMode === "reimbursed_amount") {
        const eraRates = await this.getEraReimbursedRates(inv.practiceId, inv.year);
        if (Object.keys(eraRates).length === 0) {
          skipped++;
          details.push(`Skipped ${inv.invoiceNumber}: reimbursed_amount mode but no ERA data`);
          continue;
        }
        let newTotal = 0;
        for (const li of lineItems) {
          const avgPaid = eraRates[li.cptCode] || 0;
          const newRate = Math.round(avgPaid * 0.5);
          const newLineTotal = li.claimCount * newRate;
          await db.update(invoiceLineItems)
            .set({ rateCents: newRate, totalCents: newLineTotal })
            .where(eq(invoiceLineItems.id, li.id));
          newTotal += newLineTotal;
        }
        await db.update(invoices)
          .set({ totalAmountCents: newTotal })
          .where(eq(invoices.id, inv.id));
        updated++;
        details.push(`Updated ${inv.invoiceNumber} (${practiceInfo.name}): reimbursed_amount mode, new total $${(newTotal / 100).toFixed(2)}`);
      } else {
        const tier = practiceInfo.claimRateTier;
        const billingCodes = await db.select().from(cptBillingCodes)
          .where(eq(cptBillingCodes.effectiveYear, inv.year));
        const claimRateMap: Record<string, number> = {};
        for (const bc of billingCodes) {
          claimRateMap[bc.code] = bc.rateCents;
        }

        let newTotal = 0;
        for (const li of lineItems) {
          const claimRate = claimRateMap[li.cptCode] || li.rateCents;
          const newRate = Math.round(claimRate * tier / 100);
          const newLineTotal = li.claimCount * newRate;
          await db.update(invoiceLineItems)
            .set({ rateCents: newRate, totalCents: newLineTotal })
            .where(eq(invoiceLineItems.id, li.id));
          newTotal += newLineTotal;
        }
        await db.update(invoices)
          .set({ totalAmountCents: newTotal })
          .where(eq(invoices.id, inv.id));
        updated++;
        details.push(`Updated ${inv.invoiceNumber} (${practiceInfo.name}): ${tier}% tier, new total $${(newTotal / 100).toFixed(2)}`);
      }
    }

    return { updated, skipped, details };
  }

  async updatePracticeAthenaId(practiceId: number, athenaPracticeId: string | null): Promise<Practice | undefined> {
    const [updated] = await db.update(practices)
      .set({ athenaPracticeId })
      .where(eq(practices.id, practiceId))
      .returning();
    return updated;
  }

  async upsertAthenaPatient(patientData: any): Promise<{ patient: any; isNew: boolean }> {
    const existing = await db.select().from(patients)
      .where(and(
        eq(patients.practiceId, patientData.practiceId),
        eq(patients.athenaonePatientId, patientData.athenaonePatientId)
      ));

    if (existing.length > 0) {
      const encryptedUpdate: any = {
        firstName: encryptField(patientData.firstName),
        lastName: encryptField(patientData.lastName),
        dateOfBirth: patientData.dateOfBirth ? encryptField(patientData.dateOfBirth) : null,
        gender: patientData.gender,
        email: patientData.email ? encryptField(patientData.email) : null,
        phone: patientData.phone ? encryptField(patientData.phone) : null,
        address: patientData.address ? encryptField(patientData.address) : null,
        city: patientData.city,
        state: patientData.state,
        zipCode: patientData.zipCode,
        emergencyContactName: patientData.emergencyContactName ? encryptField(patientData.emergencyContactName) : null,
        emergencyContactPhone: patientData.emergencyContactPhone ? encryptField(patientData.emergencyContactPhone) : null,
        mrn: patientData.mrn,
        ehrSource: "athenaone",
        firstNameHash: hashForSearch(patientData.firstName),
        lastNameHash: hashForSearch(patientData.lastName),
        emailHash: patientData.email ? hashForSearch(patientData.email) : null,
        encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
        updatedAt: new Date(),
      };
      const [updated] = await db.update(patients)
        .set(encryptedUpdate)
        .where(eq(patients.id, existing[0].id))
        .returning();
      return { patient: this.decryptPatient(updated), isNew: false };
    }

    const encrypted = this.encryptPatientFields({
      ...patientData,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const [created] = await db.insert(patients)
      .values(encrypted)
      .returning();
    return { patient: this.decryptPatient(created), isNew: true };
  }

  async upsertThoroughcarePatient(patientData: any): Promise<{ patient: any; isNew: boolean }> {
    const existing = await db.select().from(patients)
      .where(and(
        eq(patients.practiceId, patientData.practiceId),
        eq(patients.thoroughcareId, patientData.thoroughcareId)
      ));

    if (existing.length > 0) {
      const currentStatus = existing[0].status;
      const newStatus = currentStatus === "unenrolled" ? "unenrolled" : (patientData.status || "eligible");
      const encryptedUpdate: any = {
        firstName: encryptField(patientData.firstName),
        lastName: encryptField(patientData.lastName),
        dateOfBirth: patientData.dateOfBirth ? encryptField(patientData.dateOfBirth) : null,
        gender: patientData.gender,
        status: newStatus,
        ehrSource: "thoroughcare",
        firstNameHash: hashForSearch(patientData.firstName),
        lastNameHash: hashForSearch(patientData.lastName),
        encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
        updatedAt: new Date(),
      };
      if (patientData.phone) encryptedUpdate.phone = encryptField(patientData.phone);
      if (patientData.email) {
        encryptedUpdate.email = encryptField(patientData.email);
        encryptedUpdate.emailHash = hashForSearch(patientData.email);
      }
      if (patientData.address) encryptedUpdate.address = encryptField(patientData.address);
      if (patientData.city) encryptedUpdate.city = patientData.city;
      if (patientData.state) encryptedUpdate.state = patientData.state;
      if (patientData.zipCode) encryptedUpdate.zipCode = patientData.zipCode;
      const [updated] = await db.update(patients)
        .set(encryptedUpdate)
        .where(eq(patients.id, existing[0].id))
        .returning();
      return { patient: this.decryptPatient(updated), isNew: false };
    }

    const encrypted = this.encryptPatientFields({
      ...patientData,
      ehrSource: "thoroughcare",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const [created] = await db.insert(patients)
      .values(encrypted)
      .returning();
    return { patient: this.decryptPatient(created), isNew: true };
  }

  async getProgramSnapshots(practiceId?: number, programType?: string, month?: string, year?: number): Promise<ProgramSnapshot[]> {
    let query = db.select().from(programSnapshots);
    const conditions = [];
    if (practiceId) conditions.push(eq(programSnapshots.practiceId, practiceId));
    if (programType) conditions.push(eq(programSnapshots.programType, programType));
    if (month) conditions.push(eq(programSnapshots.month, month));
    if (year) conditions.push(eq(programSnapshots.year, year));
    
    if (conditions.length > 0) {
      return await query.where(and(...conditions)).orderBy(desc(programSnapshots.createdAt));
    }
    return await query.orderBy(desc(programSnapshots.createdAt));
  }

  async createProgramSnapshot(insertSnapshot: InsertProgramSnapshot): Promise<ProgramSnapshot> {
    const [snapshot] = await db.insert(programSnapshots).values(insertSnapshot).returning();
    return snapshot;
  }

  async getAggregatedSnapshots(month: string, year: number): Promise<ProgramSnapshot[]> {
    const demoPractice = await db.select({ id: practices.id }).from(practices).where(eq(practices.name, "Lynk Demo"));
    const demoPracticeId = demoPractice[0]?.id;
    const conditions = [eq(programSnapshots.month, month), eq(programSnapshots.year, year)];
    if (demoPracticeId) conditions.push(ne(programSnapshots.practiceId, demoPracticeId));
    return await db.select().from(programSnapshots)
      .where(and(...conditions))
      .orderBy(programSnapshots.programType);
  }

  async getRevenueSnapshots(month: string, year: number): Promise<RevenueSnapshot[]> {
    const demoPractice = await db.select({ id: practices.id }).from(practices).where(eq(practices.name, "Lynk Demo"));
    const demoPracticeId = demoPractice[0]?.id;
    const conditions = [eq(revenueSnapshots.month, month), eq(revenueSnapshots.year, year)];
    if (demoPracticeId) conditions.push(ne(revenueSnapshots.practiceId, demoPracticeId));
    return await db.select().from(revenueSnapshots)
      .where(and(...conditions))
      .orderBy(revenueSnapshots.programType);
  }
  async getRevenueByCode(month: string, year: number): Promise<RevenueByCode[]> {
    const demoPractice = await db.select({ id: practices.id }).from(practices).where(eq(practices.name, "Lynk Demo"));
    const demoPracticeId = demoPractice[0]?.id;
    const conditions = [eq(revenueByCode.month, month), eq(revenueByCode.year, year)];
    if (demoPracticeId) conditions.push(ne(revenueByCode.practiceId, demoPracticeId));
    return await db.select().from(revenueByCode)
      .where(and(...conditions))
      .orderBy(revenueByCode.programType, revenueByCode.cptCode);
  }

  async getCptBillingCodes(effectiveYear?: number): Promise<CptBillingCode[]> {
    if (effectiveYear) {
      return await db.select().from(cptBillingCodes)
        .where(eq(cptBillingCodes.effectiveYear, effectiveYear))
        .orderBy(cptBillingCodes.program, cptBillingCodes.code);
    }
    return await db.select().from(cptBillingCodes).orderBy(cptBillingCodes.program, cptBillingCodes.code);
  }

  async getCptBillingCode(id: number): Promise<CptBillingCode | undefined> {
    const [code] = await db.select().from(cptBillingCodes).where(eq(cptBillingCodes.id, id));
    return code || undefined;
  }

  async createCptBillingCode(insertCode: InsertCptBillingCode): Promise<CptBillingCode> {
    const [code] = await db.insert(cptBillingCodes).values(insertCode).returning();
    return code;
  }

  async updateCptBillingCode(id: number, updates: Partial<InsertCptBillingCode>): Promise<CptBillingCode | undefined> {
    const [updated] = await db.update(cptBillingCodes)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(cptBillingCodes.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteCptBillingCode(id: number): Promise<void> {
    await db.delete(cptBillingCodes).where(eq(cptBillingCodes.id, id));
  }

  // ============================================================
  // Patients — PHI encryption helpers
  // ============================================================

  private encryptPatientFields(data: any): any {
    return {
      ...data,
      firstName: encryptField(data.firstName),
      lastName: encryptField(data.lastName),
      dateOfBirth: data.dateOfBirth ? encryptField(data.dateOfBirth) : null,
      email: data.email ? encryptField(data.email) : null,
      phone: data.phone ? encryptField(data.phone) : null,
      address: data.address ? encryptField(data.address) : null,
      emergencyContactName: data.emergencyContactName ? encryptField(data.emergencyContactName) : null,
      emergencyContactPhone: data.emergencyContactPhone ? encryptField(data.emergencyContactPhone) : null,
      notes: data.notes ? encryptField(data.notes) : null,
      firstNameHash: hashForSearch(data.firstName),
      lastNameHash: hashForSearch(data.lastName),
      emailHash: data.email ? hashForSearch(data.email) : null,
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
  }

  private decryptPatient(row: Patient): Patient {
    return {
      ...row,
      firstName: decryptField(row.firstName),
      lastName: decryptField(row.lastName),
      dateOfBirth: row.dateOfBirth ? decryptField(row.dateOfBirth) : row.dateOfBirth,
      email: row.email ? decryptField(row.email) : row.email,
      phone: row.phone ? decryptField(row.phone) : row.phone,
      address: row.address ? decryptField(row.address) : row.address,
      emergencyContactName: row.emergencyContactName ? decryptField(row.emergencyContactName) : row.emergencyContactName,
      emergencyContactPhone: row.emergencyContactPhone ? decryptField(row.emergencyContactPhone) : row.emergencyContactPhone,
      notes: row.notes ? decryptField(row.notes) : row.notes,
    };
  }

  // ============================================================
  // Patients
  // ============================================================

  async listPatients(practiceId?: number, search?: string, page: number = 1, limit: number = 25, status?: string, unenrolledReason?: string, holdReason?: string, department?: string): Promise<{ patients: Patient[]; total: number; statusCounts: Record<string, number> }> {
    const conditions = [];
    if (practiceId) conditions.push(eq(patients.practiceId, practiceId));
    const NOT_ENROLLED_STATUSES = ["eligible", "declined", "considering", "revoked", "failed_contact"];
    const ACTIVE_GROUP_STATUSES = ["active", "inactive", "prn"];
    if (status === "not_enrolled") {
      conditions.push(inArray(patients.status, NOT_ENROLLED_STATUSES));
    } else if (status === "active_group") {
      conditions.push(inArray(patients.status, ACTIVE_GROUP_STATUSES));
    } else if (status) {
      conditions.push(eq(patients.status, status));
    }
    if (unenrolledReason) conditions.push(eq(patients.unenrolledReason, unenrolledReason));
    if (holdReason) conditions.push(eq(patients.holdReason, holdReason));
    if (department) conditions.push(eq(patients.location, department));
    if (search) {
      if (isEncryptionConfigured()) {
        conditions.push(
          or(
            eq(patients.firstNameHash, hashForSearch(search)),
            eq(patients.lastNameHash, hashForSearch(search)),
            ilike(patients.mrn, `%${search}%`)
          )!
        );
      } else {
        conditions.push(
          or(
            ilike(patients.firstName, `%${search}%`),
            ilike(patients.lastName, `%${search}%`),
            ilike(patients.mrn, `%${search}%`)
          )!
        );
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (page - 1) * limit;

    const [totalResult] = await db.select({ count: sql<number>`count(*)` }).from(patients).where(whereClause);
    const total = Number(totalResult.count);

    const result = await db.select().from(patients)
      .where(whereClause)
      .orderBy(patients.lastName)
      .limit(limit)
      .offset(offset);

    const baseConditions = [];
    if (practiceId) baseConditions.push(eq(patients.practiceId, practiceId));
    if (department) baseConditions.push(eq(patients.location, department));
    if (search) {
      if (isEncryptionConfigured()) {
        baseConditions.push(or(eq(patients.firstNameHash, hashForSearch(search)), eq(patients.lastNameHash, hashForSearch(search)), ilike(patients.mrn, `%${search}%`))!);
      } else {
        baseConditions.push(or(ilike(patients.firstName, `%${search}%`), ilike(patients.lastName, `%${search}%`), ilike(patients.mrn, `%${search}%`))!);
      }
    }
    const baseWhere = baseConditions.length > 0 ? and(...baseConditions) : undefined;
    const countRows = await db.select({ status: patients.status, count: sql<number>`count(*)` }).from(patients).where(baseWhere).groupBy(patients.status);
    const statusCounts: Record<string, number> = {};
    for (const row of countRows) {
      statusCounts[row.status] = Number(row.count);
    }

    // Resolve placeholder care manager names ("General CM", "Inactive CM") using
    // the actual CCM care team participant stored in tc_care_teams.
    const PLACEHOLDERS = ["General CM", "Inactive CM"];
    const decrypted = result.map(r => this.decryptPatient(r));
    const placeholderIds = decrypted.filter(p => p.careManagerName && PLACEHOLDERS.includes(p.careManagerName)).map(p => p.id);

    if (placeholderIds.length > 0) {
      const careTeamRows = await db
        .select({ patientId: tcCareTeams.patientId, participants: tcCareTeams.participants })
        .from(tcCareTeams)
        .where(and(
          inArray(tcCareTeams.patientId, placeholderIds),
          eq(tcCareTeams.category, "ccm")
        ));

      const actualCmByPatient = new Map<number, string>();
      for (const row of careTeamRows) {
        if (!row.patientId || actualCmByPatient.has(row.patientId)) continue;
        try {
          const parts: { role: string; name: string }[] = typeof row.participants === "string"
            ? JSON.parse(row.participants)
            : (row.participants as any) || [];
          const cm = parts.find(p => p.role === "care_manager" && !PLACEHOLDERS.includes(p.name));
          if (cm) actualCmByPatient.set(row.patientId, cm.name);
        } catch { /* ignore parse errors */ }
      }

      for (const p of decrypted) {
        if (p.careManagerName && PLACEHOLDERS.includes(p.careManagerName) && actualCmByPatient.has(p.id)) {
          p.careManagerName = actualCmByPatient.get(p.id)!;
        }
      }
    }

    return { patients: decrypted, total, statusCounts };
  }

  async getPatient(id: number): Promise<Patient | undefined> {
    const [patient] = await db.select().from(patients).where(eq(patients.id, id));
    return patient ? this.decryptPatient(patient) : undefined;
  }

  async createPatient(insertPatient: InsertPatient): Promise<Patient> {
    const encrypted = this.encryptPatientFields(insertPatient);
    const [patient] = await db.insert(patients).values(encrypted).returning();
    return this.decryptPatient(patient);
  }

  async updatePatient(id: number, updates: Partial<InsertPatient>): Promise<Patient | undefined> {
    const encryptedUpdates: any = { ...updates, updatedAt: new Date() };
    if (updates.firstName !== undefined) {
      encryptedUpdates.firstName = updates.firstName ? encryptField(updates.firstName) : null;
      encryptedUpdates.firstNameHash = updates.firstName ? hashForSearch(updates.firstName) : null;
    }
    if (updates.lastName !== undefined) {
      encryptedUpdates.lastName = updates.lastName ? encryptField(updates.lastName) : null;
      encryptedUpdates.lastNameHash = updates.lastName ? hashForSearch(updates.lastName) : null;
    }
    if (updates.dateOfBirth !== undefined) encryptedUpdates.dateOfBirth = updates.dateOfBirth ? encryptField(updates.dateOfBirth) : null;
    if (updates.email !== undefined) {
      encryptedUpdates.email = updates.email ? encryptField(updates.email) : null;
      encryptedUpdates.emailHash = updates.email ? hashForSearch(updates.email) : null;
    }
    if (updates.phone !== undefined) encryptedUpdates.phone = updates.phone ? encryptField(updates.phone) : null;
    if (updates.address !== undefined) encryptedUpdates.address = updates.address ? encryptField(updates.address) : null;
    if (updates.emergencyContactName !== undefined) encryptedUpdates.emergencyContactName = updates.emergencyContactName ? encryptField(updates.emergencyContactName) : null;
    if (updates.emergencyContactPhone !== undefined) encryptedUpdates.emergencyContactPhone = updates.emergencyContactPhone ? encryptField(updates.emergencyContactPhone) : null;
    if (updates.notes !== undefined) encryptedUpdates.notes = updates.notes ? encryptField(updates.notes) : null;
    if (isEncryptionConfigured()) encryptedUpdates.encryptionKeyId = getCurrentKeyId();

    const [updated] = await db.update(patients)
      .set(encryptedUpdates)
      .where(eq(patients.id, id))
      .returning();
    return updated ? this.decryptPatient(updated) : undefined;
  }

  async deletePatient(id: number): Promise<void> {
    // Cascade delete all child records to prevent orphaned data
    // TC sync tables
    await db.delete(tcClaims).where(eq(tcClaims.patientId, id));
    await db.delete(tcRiskAssessments).where(eq(tcRiskAssessments.patientId, id));
    await db.delete(patientFlagAssignments).where(eq(patientFlagAssignments.patientId, id));
    await db.delete(tcPatientFlags).where(eq(tcPatientFlags.patientId, id));
    await db.delete(tcDocumentReferences).where(eq(tcDocumentReferences.patientId, id));
    await db.delete(tcClinicalImpressions).where(eq(tcClinicalImpressions.patientId, id));
    await db.delete(tcCarePlanNotes).where(eq(tcCarePlanNotes.patientId, id));
    await db.delete(tcCareTeams).where(eq(tcCareTeams.patientId, id));
    await db.delete(tcAppointments).where(eq(tcAppointments.patientId, id));
    // Portal sessions
    await db.delete(patientPortalSessions).where(eq(patientPortalSessions.patientId, id));
    // RPM and alerts
    await db.delete(rpmThresholdAlerts).where(eq(rpmThresholdAlerts.patientId, id));
    await db.delete(rpmThresholdConfigs).where(eq(rpmThresholdConfigs.patientId, id));
    await db.delete(thresholdAlerts).where(eq(thresholdAlerts.patientId, id));
    await db.delete(careTeamMessages).where(eq(careTeamMessages.patientId, id));
    await db.delete(patientCareTeamMembers).where(eq(patientCareTeamMembers.patientId, id));
    await db.delete(clinicalReferrals).where(eq(clinicalReferrals.patientId, id));
    await db.delete(patientScreenings).where(eq(patientScreenings.patientId, id));
    await db.delete(patientLabResults).where(eq(patientLabResults.patientId, id));
    await db.delete(patientImmunizations).where(eq(patientImmunizations.patientId, id));
    await db.delete(callLogs).where(eq(callLogs.patientId, id));

    // Delete SOAP notes and transcripts via call sessions
    const sessions = await db.select({ id: callSessions.id }).from(callSessions).where(eq(callSessions.patientId, id));
    for (const session of sessions) {
      await db.delete(soapNotes).where(eq(soapNotes.callSessionId, session.id));
      await db.delete(transcripts).where(eq(transcripts.callSessionId, session.id));
      await db.delete(timeEntries).where(eq(timeEntries.callSessionId, session.id));
    }
    await db.delete(callSessions).where(eq(callSessions.patientId, id));

    // Delete care plan items via care plans
    const plans = await db.select({ id: carePlans.id }).from(carePlans).where(eq(carePlans.patientId, id));
    for (const plan of plans) {
      await db.delete(carePlanItems).where(eq(carePlanItems.carePlanId, plan.id));
    }
    await db.delete(carePlans).where(eq(carePlans.patientId, id));

    await db.delete(claims).where(eq(claims.patientId, id));
    await db.delete(sdohAssessments).where(eq(sdohAssessments.patientId, id));
    await db.delete(acpRecords).where(eq(acpRecords.patientId, id));
    await db.delete(calendarEvents).where(eq(calendarEvents.patientId, id));
    await db.delete(patientAssessments).where(eq(patientAssessments.patientId, id));
    await db.delete(clinicalTasks).where(eq(clinicalTasks.patientId, id));
    await db.delete(timeLogs).where(eq(timeLogs.patientId, id));
    await db.delete(programEnrollments).where(eq(programEnrollments.patientId, id));
    await db.delete(patientInsurance).where(eq(patientInsurance.patientId, id));
    await db.delete(patientVitals).where(eq(patientVitals.patientId, id));
    await db.delete(patientProcedures).where(eq(patientProcedures.patientId, id));
    await db.delete(patientEncounters).where(eq(patientEncounters.patientId, id));
    await db.delete(patientAllergies).where(eq(patientAllergies.patientId, id));
    await db.delete(patientMedications).where(eq(patientMedications.patientId, id));
    await db.delete(patientConditions).where(eq(patientConditions.patientId, id));

    // Delete patient record last
    await db.delete(patients).where(eq(patients.id, id));
  }

  // ============================================================
  // Patient Conditions
  // ============================================================

  async getPatientConditions(patientId: number): Promise<PatientCondition[]> {
    const rows = await db.select().from(patientConditions)
      .where(eq(patientConditions.patientId, patientId))
      .orderBy(desc(patientConditions.createdAt));
    return rows.map(r => ({
      ...r,
      description: decryptField(r.description),
    }));
  }

  async createPatientCondition(condition: InsertPatientCondition): Promise<PatientCondition> {
    const encrypted = {
      ...condition,
      description: encryptField(condition.description),
    };
    const [result] = await db.insert(patientConditions).values(encrypted).returning();
    return { ...result, description: decryptField(result.description) };
  }

  async updatePatientCondition(id: number, updates: Partial<InsertPatientCondition>): Promise<PatientCondition | undefined> {
    const encrypted: any = { ...updates };
    if (updates.description !== undefined) encrypted.description = updates.description ? encryptField(updates.description) : null;
    const [updated] = await db.update(patientConditions)
      .set(encrypted)
      .where(eq(patientConditions.id, id))
      .returning();
    if (!updated) return undefined;
    return { ...updated, description: decryptField(updated.description) };
  }

  async deletePatientCondition(id: number): Promise<void> {
    await db.delete(patientConditions).where(eq(patientConditions.id, id));
  }

  // ============================================================
  // Patient Medications
  // ============================================================

  async getPatientMedications(patientId: number): Promise<PatientMedication[]> {
    const rows = await db.select().from(patientMedications)
      .where(eq(patientMedications.patientId, patientId))
      .orderBy(desc(patientMedications.createdAt));
    return rows.map(r => ({
      ...r,
      name: decryptField(r.name),
      dosage: r.dosage ? decryptField(r.dosage) : r.dosage,
      frequency: r.frequency ? decryptField(r.frequency) : r.frequency,
    }));
  }

  async createPatientMedication(medication: InsertPatientMedication): Promise<PatientMedication> {
    const encrypted = {
      ...medication,
      name: encryptField(medication.name),
      dosage: medication.dosage ? encryptField(medication.dosage) : null,
      frequency: medication.frequency ? encryptField(medication.frequency) : null,
    };
    const [result] = await db.insert(patientMedications).values(encrypted).returning();
    return { ...result, name: decryptField(result.name), dosage: result.dosage ? decryptField(result.dosage) : result.dosage, frequency: result.frequency ? decryptField(result.frequency) : result.frequency };
  }

  async updatePatientMedication(id: number, updates: Partial<InsertPatientMedication>): Promise<PatientMedication | undefined> {
    const encrypted: any = { ...updates };
    if (updates.name !== undefined) encrypted.name = updates.name ? encryptField(updates.name) : null;
    if (updates.dosage !== undefined) encrypted.dosage = updates.dosage ? encryptField(updates.dosage) : null;
    if (updates.frequency !== undefined) encrypted.frequency = updates.frequency ? encryptField(updates.frequency) : null;
    const [updated] = await db.update(patientMedications)
      .set(encrypted)
      .where(eq(patientMedications.id, id))
      .returning();
    if (!updated) return undefined;
    return { ...updated, name: decryptField(updated.name), dosage: updated.dosage ? decryptField(updated.dosage) : updated.dosage, frequency: updated.frequency ? decryptField(updated.frequency) : updated.frequency };
  }

  async deletePatientMedication(id: number): Promise<void> {
    await db.delete(patientMedications).where(eq(patientMedications.id, id));
  }

  // ============================================================
  // Patient Allergies
  // ============================================================

  async getPatientAllergies(patientId: number): Promise<PatientAllergy[]> {
    const rows = await db.select().from(patientAllergies)
      .where(eq(patientAllergies.patientId, patientId))
      .orderBy(desc(patientAllergies.createdAt));
    return rows.map(r => ({
      ...r,
      allergen: decryptField(r.allergen),
      reaction: r.reaction ? decryptField(r.reaction) : r.reaction,
    }));
  }

  async createPatientAllergy(allergy: InsertPatientAllergy): Promise<PatientAllergy> {
    const encrypted = {
      ...allergy,
      allergen: encryptField(allergy.allergen),
      reaction: allergy.reaction ? encryptField(allergy.reaction) : null,
    };
    const [result] = await db.insert(patientAllergies).values(encrypted).returning();
    return { ...result, allergen: decryptField(result.allergen), reaction: result.reaction ? decryptField(result.reaction) : result.reaction };
  }

  async updatePatientAllergy(id: number, updates: Partial<InsertPatientAllergy>): Promise<PatientAllergy | undefined> {
    const encrypted: any = { ...updates };
    if (updates.allergen !== undefined) encrypted.allergen = updates.allergen ? encryptField(updates.allergen) : null;
    if (updates.reaction !== undefined) encrypted.reaction = updates.reaction ? encryptField(updates.reaction) : null;
    const [updated] = await db.update(patientAllergies)
      .set(encrypted)
      .where(eq(patientAllergies.id, id))
      .returning();
    if (!updated) return undefined;
    return { ...updated, allergen: decryptField(updated.allergen), reaction: updated.reaction ? decryptField(updated.reaction) : updated.reaction };
  }

  async deletePatientAllergy(id: number): Promise<void> {
    await db.delete(patientAllergies).where(eq(patientAllergies.id, id));
  }

  // ============================================================
  // Patient Vitals
  // ============================================================

  async getPatientVitals(patientId: number, limit?: number): Promise<PatientVital[]> {
    let query = db.select().from(patientVitals)
      .where(eq(patientVitals.patientId, patientId))
      .orderBy(desc(patientVitals.recordedAt));

    const rows = limit ? await query.limit(limit) : await query;
    return rows.map(r => ({
      ...r,
      value: decryptField(r.value),
    }));
  }

  async createPatientVital(vital: InsertPatientVital): Promise<PatientVital> {
    const encrypted = {
      ...vital,
      value: encryptField(vital.value),
    };
    const [result] = await db.insert(patientVitals).values(encrypted).returning();
    return { ...result, value: decryptField(result.value) };
  }

  async updatePatientVital(id: number, updates: Partial<InsertPatientVital>): Promise<PatientVital | undefined> {
    const encrypted: any = { ...updates };
    if (updates.value !== undefined) encrypted.value = encryptField(updates.value);
    const [updated] = await db.update(patientVitals).set(encrypted).where(eq(patientVitals.id, id)).returning();
    if (!updated) return undefined;
    return { ...updated, value: decryptField(updated.value) };
  }

  async deletePatientVital(id: number): Promise<void> {
    await db.delete(patientVitals).where(eq(patientVitals.id, id));
  }

  // ============================================================
  // Patient Insurance
  // ============================================================

  async getPatientInsurance(patientId: number): Promise<PatientInsurance[]> {
    const rows = await db.select().from(patientInsurance)
      .where(eq(patientInsurance.patientId, patientId))
      .orderBy(desc(patientInsurance.createdAt));
    return rows.map(r => ({
      ...r,
      payerName: r.payerName ? decryptField(r.payerName) : r.payerName,
      memberId: r.memberId ? decryptField(r.memberId) : r.memberId,
      groupNumber: r.groupNumber ? decryptField(r.groupNumber) : r.groupNumber,
    }));
  }

  async createPatientInsurance(insurance: InsertPatientInsurance): Promise<PatientInsurance> {
    const encrypted = {
      ...insurance,
      payerName: insurance.payerName ? encryptField(insurance.payerName) : null,
      memberId: insurance.memberId ? encryptField(insurance.memberId) : null,
      groupNumber: insurance.groupNumber ? encryptField(insurance.groupNumber) : null,
    };
    const [result] = await db.insert(patientInsurance).values(encrypted).returning();
    return { ...result, payerName: result.payerName ? decryptField(result.payerName) : result.payerName, memberId: result.memberId ? decryptField(result.memberId) : result.memberId, groupNumber: result.groupNumber ? decryptField(result.groupNumber) : result.groupNumber };
  }

  async updatePatientInsurance(id: number, updates: Partial<InsertPatientInsurance>): Promise<PatientInsurance | undefined> {
    const encrypted: any = { ...updates };
    if (updates.payerName !== undefined) encrypted.payerName = updates.payerName ? encryptField(updates.payerName) : null;
    if (updates.memberId !== undefined) encrypted.memberId = updates.memberId ? encryptField(updates.memberId) : null;
    if (updates.groupNumber !== undefined) encrypted.groupNumber = updates.groupNumber ? encryptField(updates.groupNumber) : null;
    const [updated] = await db.update(patientInsurance)
      .set(encrypted)
      .where(eq(patientInsurance.id, id))
      .returning();
    if (!updated) return undefined;
    return { ...updated, payerName: updated.payerName ? decryptField(updated.payerName) : updated.payerName, memberId: updated.memberId ? decryptField(updated.memberId) : updated.memberId, groupNumber: updated.groupNumber ? decryptField(updated.groupNumber) : updated.groupNumber };
  }

  async deletePatientInsurance(id: number): Promise<void> {
    await db.delete(patientInsurance).where(eq(patientInsurance.id, id));
  }

  async getPatientProcedures(patientId: number): Promise<PatientProcedure[]> {
    const rows = await db.select().from(patientProcedures)
      .where(eq(patientProcedures.patientId, patientId))
      .orderBy(desc(patientProcedures.createdAt));
    return rows.map(r => ({
      ...r,
      description: decryptField(r.description),
      performer: r.performer ? decryptField(r.performer) : r.performer,
    }));
  }

  async createPatientProcedure(procedure: InsertPatientProcedure): Promise<PatientProcedure> {
    const encrypted = {
      ...procedure,
      description: encryptField(procedure.description),
      performer: procedure.performer ? encryptField(procedure.performer) : null,
    };
    const [result] = await db.insert(patientProcedures).values(encrypted).returning();
    return { ...result, description: decryptField(result.description), performer: result.performer ? decryptField(result.performer) : result.performer };
  }

  async updatePatientProcedure(id: number, updates: Partial<InsertPatientProcedure>): Promise<PatientProcedure | undefined> {
    const encrypted: any = { ...updates };
    if (updates.description !== undefined) encrypted.description = encryptField(updates.description);
    if (updates.performer !== undefined) encrypted.performer = updates.performer ? encryptField(updates.performer) : null;
    const [updated] = await db.update(patientProcedures).set(encrypted).where(eq(patientProcedures.id, id)).returning();
    if (!updated) return undefined;
    return { ...updated, description: decryptField(updated.description), performer: updated.performer ? decryptField(updated.performer) : updated.performer };
  }

  async deletePatientProcedure(id: number): Promise<void> {
    await db.delete(patientProcedures).where(eq(patientProcedures.id, id));
  }

  // ============================================================
  // Patient Immunizations
  // ============================================================

  async getPatientImmunizations(patientId: number): Promise<PatientImmunization[]> {
    const rows = await db.select().from(patientImmunizations)
      .where(eq(patientImmunizations.patientId, patientId))
      .orderBy(desc(patientImmunizations.createdAt));
    return rows.map(r => ({
      ...r,
      name: decryptField(r.name),
      performer: r.performer ? decryptField(r.performer) : r.performer,
    }));
  }

  async createPatientImmunization(immunization: InsertPatientImmunization): Promise<PatientImmunization> {
    const encrypted = {
      ...immunization,
      name: encryptField(immunization.name),
      performer: immunization.performer ? encryptField(immunization.performer) : null,
    };
    const [result] = await db.insert(patientImmunizations).values(encrypted).returning();
    return { ...result, name: decryptField(result.name), performer: result.performer ? decryptField(result.performer) : result.performer };
  }

  async updatePatientImmunization(id: number, updates: Partial<InsertPatientImmunization>): Promise<PatientImmunization | undefined> {
    const encrypted: any = { ...updates };
    if (updates.name !== undefined) encrypted.name = encryptField(updates.name);
    if (updates.performer !== undefined) encrypted.performer = updates.performer ? encryptField(updates.performer) : null;
    const [updated] = await db.update(patientImmunizations).set(encrypted).where(eq(patientImmunizations.id, id)).returning();
    if (!updated) return undefined;
    return { ...updated, name: decryptField(updated.name), performer: updated.performer ? decryptField(updated.performer) : updated.performer };
  }

  async deletePatientImmunization(id: number): Promise<void> {
    await db.delete(patientImmunizations).where(eq(patientImmunizations.id, id));
  }

  // ============================================================
  // Patient Lab Results
  // ============================================================

  async getPatientLabResults(patientId: number): Promise<PatientLabResult[]> {
    const rows = await db.select().from(patientLabResults)
      .where(eq(patientLabResults.patientId, patientId))
      .orderBy(desc(patientLabResults.createdAt));
    return rows.map(r => ({
      ...r,
      name: decryptField(r.name),
      conclusion: r.conclusion ? decryptField(r.conclusion) : r.conclusion,
      performer: r.performer ? decryptField(r.performer) : r.performer,
    }));
  }

  async createPatientLabResult(labResult: InsertPatientLabResult): Promise<PatientLabResult> {
    const encrypted = {
      ...labResult,
      name: encryptField(labResult.name),
      conclusion: labResult.conclusion ? encryptField(labResult.conclusion) : null,
      performer: labResult.performer ? encryptField(labResult.performer) : null,
    };
    const [result] = await db.insert(patientLabResults).values(encrypted).returning();
    return { ...result, name: decryptField(result.name), conclusion: result.conclusion ? decryptField(result.conclusion) : result.conclusion, performer: result.performer ? decryptField(result.performer) : result.performer };
  }

  async updatePatientLabResult(id: number, updates: Partial<InsertPatientLabResult>): Promise<PatientLabResult | undefined> {
    const encrypted: any = { ...updates };
    if (updates.name !== undefined) encrypted.name = encryptField(updates.name);
    if (updates.conclusion !== undefined) encrypted.conclusion = updates.conclusion ? encryptField(updates.conclusion) : null;
    if (updates.performer !== undefined) encrypted.performer = updates.performer ? encryptField(updates.performer) : null;
    const [updated] = await db.update(patientLabResults).set(encrypted).where(eq(patientLabResults.id, id)).returning();
    if (!updated) return undefined;
    return { ...updated, name: decryptField(updated.name), conclusion: updated.conclusion ? decryptField(updated.conclusion) : updated.conclusion, performer: updated.performer ? decryptField(updated.performer) : updated.performer };
  }

  async deletePatientLabResult(id: number): Promise<void> {
    await db.delete(patientLabResults).where(eq(patientLabResults.id, id));
  }

  // ============================================================
  // Patient Screenings
  // ============================================================

  async getPatientScreenings(patientId: number): Promise<PatientScreening[]> {
    const rows = await db.select().from(patientScreenings)
      .where(eq(patientScreenings.patientId, patientId))
      .orderBy(desc(patientScreenings.createdAt));
    return rows.map(r => ({
      ...r,
      name: decryptField(r.name),
      interpretation: r.interpretation ? decryptField(r.interpretation) : r.interpretation,
      performer: r.performer ? decryptField(r.performer) : r.performer,
    }));
  }

  async createPatientScreening(screening: InsertPatientScreening): Promise<PatientScreening> {
    const encrypted = {
      ...screening,
      name: encryptField(screening.name),
      interpretation: screening.interpretation ? encryptField(screening.interpretation) : null,
      performer: screening.performer ? encryptField(screening.performer) : null,
    };
    const [result] = await db.insert(patientScreenings).values(encrypted).returning();
    return { ...result, name: decryptField(result.name), interpretation: result.interpretation ? decryptField(result.interpretation) : result.interpretation, performer: result.performer ? decryptField(result.performer) : result.performer };
  }

  async updatePatientScreening(id: number, updates: Partial<InsertPatientScreening>): Promise<PatientScreening | undefined> {
    const encrypted: any = { ...updates };
    if (updates.name !== undefined) encrypted.name = encryptField(updates.name);
    if (updates.interpretation !== undefined) encrypted.interpretation = updates.interpretation ? encryptField(updates.interpretation) : null;
    if (updates.performer !== undefined) encrypted.performer = updates.performer ? encryptField(updates.performer) : null;
    const [updated] = await db.update(patientScreenings).set(encrypted).where(eq(patientScreenings.id, id)).returning();
    if (!updated) return undefined;
    return { ...updated, name: decryptField(updated.name), interpretation: updated.interpretation ? decryptField(updated.interpretation) : updated.interpretation, performer: updated.performer ? decryptField(updated.performer) : updated.performer };
  }

  async deletePatientScreening(id: number): Promise<void> {
    await db.delete(patientScreenings).where(eq(patientScreenings.id, id));
  }

  async getPatientEncounters(patientId: number, limit?: number): Promise<PatientEncounter[]> {
    const query = db.select().from(patientEncounters)
      .where(eq(patientEncounters.patientId, patientId))
      .orderBy(desc(patientEncounters.createdAt));
    const rows = limit ? await query.limit(limit) : await query;
    return rows.map(r => ({
      ...r,
      description: r.description ? decryptField(r.description) : r.description,
      summary: r.summary ? decryptField(r.summary) : r.summary,
      provider: r.provider ? decryptField(r.provider) : r.provider,
      location: r.location ? decryptField(r.location) : r.location,
      reasonDisplay: r.reasonDisplay ? decryptField(r.reasonDisplay) : r.reasonDisplay,
    }));
  }

  // ============================================================
  // Program Enrollments
  // ============================================================

  async getEnrollments(patientId?: number, practiceId?: number): Promise<ProgramEnrollment[]> {
    const conditions = [];
    if (patientId) conditions.push(eq(programEnrollments.patientId, patientId));
    if (practiceId) conditions.push(eq(programEnrollments.practiceId, practiceId));

    return await db.select().from(programEnrollments)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(programEnrollments.enrolledAt));
  }

  async getEnrollmentsByProgram(programType: string, practiceId?: number): Promise<ProgramEnrollment[]> {
    const conditions = [eq(programEnrollments.programType, programType)];
    if (practiceId) conditions.push(eq(programEnrollments.practiceId, practiceId));

    return await db.select().from(programEnrollments)
      .where(and(...conditions))
      .orderBy(desc(programEnrollments.enrolledAt));
  }

  async createEnrollment(enrollment: InsertProgramEnrollment): Promise<ProgramEnrollment> {
    const existing = await db.select({ id: programEnrollments.id })
      .from(programEnrollments)
      .where(
        and(
          eq(programEnrollments.patientId, enrollment.patientId),
          eq(programEnrollments.programType, enrollment.programType),
          eq(programEnrollments.status, "enrolled")
        )
      )
      .limit(1);
    if (existing.length > 0) {
      const err: any = new Error(`Patient is already actively enrolled in ${enrollment.programType}`);
      err.statusCode = 409;
      throw err;
    }
    const [result] = await db.insert(programEnrollments).values(enrollment).returning();
    return result;
  }

  async updateEnrollment(id: number, updates: Partial<InsertProgramEnrollment>): Promise<ProgramEnrollment | undefined> {
    const [updated] = await db.update(programEnrollments)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(programEnrollments.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteEnrollment(id: number): Promise<void> {
    // Deactivate related care plans instead of orphaning them
    await db.update(carePlans)
      .set({ status: "inactive", updatedAt: new Date() })
      .where(eq(carePlans.enrollmentId, id));
    await db.delete(programEnrollments).where(eq(programEnrollments.id, id));
  }

  // ============================================================
  // Care Plans
  // ============================================================

  async getCarePlans(patientId: number): Promise<CarePlan[]> {
    return await db.select().from(carePlans)
      .where(eq(carePlans.patientId, patientId))
      .orderBy(desc(carePlans.createdAt));
  }

  async getCarePlan(id: number): Promise<CarePlan | undefined> {
    const [plan] = await db.select().from(carePlans).where(eq(carePlans.id, id));
    return plan || undefined;
  }

  async createCarePlan(carePlan: InsertCarePlan): Promise<CarePlan> {
    const [result] = await db.insert(carePlans).values(carePlan).returning();
    return result;
  }

  async updateCarePlan(id: number, updates: Partial<InsertCarePlan>): Promise<CarePlan | undefined> {
    const [updated] = await db.update(carePlans)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(carePlans.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteCarePlan(id: number): Promise<void> {
    // Delete child items first, then the care plan
    await db.delete(carePlanItems).where(eq(carePlanItems.carePlanId, id));
    await db.delete(carePlans).where(eq(carePlans.id, id));
  }

  // ============================================================
  // Care Plan Items
  // ============================================================

  async getCarePlanItems(carePlanId: number): Promise<CarePlanItem[]> {
    return await db.select().from(carePlanItems)
      .where(eq(carePlanItems.carePlanId, carePlanId))
      .orderBy(desc(carePlanItems.createdAt));
  }

  async createCarePlanItem(item: InsertCarePlanItem): Promise<CarePlanItem> {
    const [result] = await db.insert(carePlanItems).values(item).returning();
    return result;
  }

  async updateCarePlanItem(id: number, updates: Partial<InsertCarePlanItem>): Promise<CarePlanItem | undefined> {
    const [updated] = await db.update(carePlanItems)
      .set(updates)
      .where(eq(carePlanItems.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteCarePlanItem(id: number): Promise<void> {
    await db.delete(carePlanItems).where(eq(carePlanItems.id, id));
  }

  // ============================================================
  // Time Logs
  // ============================================================

  async getTimeLogs(patientId?: number, enrollmentId?: number, userId?: number): Promise<TimeLog[]> {
    const conditions = [];
    if (patientId) conditions.push(eq(timeLogs.patientId, patientId));
    if (enrollmentId) conditions.push(eq(timeLogs.enrollmentId, enrollmentId));
    if (userId) conditions.push(eq(timeLogs.userId, userId));

    if (conditions.length > 0) {
      return await db.select().from(timeLogs)
        .where(and(...conditions))
        .orderBy(desc(timeLogs.createdAt));
    }
    return await db.select().from(timeLogs)
      .orderBy(desc(timeLogs.createdAt));
  }

  async createTimeLog(timeLog: InsertTimeLog): Promise<TimeLog> {
    const [result] = await db.insert(timeLogs).values(timeLog).returning();
    return result;
  }

  async updateTimeLog(id: number, updates: Partial<InsertTimeLog>): Promise<TimeLog | undefined> {
    const [updated] = await db.update(timeLogs).set(updates).where(eq(timeLogs.id, id)).returning();
    return updated;
  }

  async deleteTimeLog(id: number): Promise<void> {
    await db.delete(timeLogs).where(eq(timeLogs.id, id));
  }

  async getTimeLogSummary(patientId: number, programType: string, month: string, year: number): Promise<{ totalSeconds: number }> {
    const [result] = await db.select({
      totalSeconds: sql<number>`coalesce(sum(${timeLogs.durationSeconds}), 0)`
    }).from(timeLogs)
      .where(and(
        eq(timeLogs.patientId, patientId),
        eq(timeLogs.programType, programType),
        sql`extract(month from ${timeLogs.createdAt}) = ${parseInt(month)}`,
        sql`extract(year from ${timeLogs.createdAt}) = ${year}`
      ));
    return { totalSeconds: Number(result.totalSeconds) };
  }

  // ============================================================
  // Clinical Tasks
  // ============================================================

  async getTasks(assignedTo?: number, patientId?: number): Promise<ClinicalTask[]> {
    const conditions = [];
    if (assignedTo) conditions.push(eq(clinicalTasks.assignedTo, assignedTo));
    if (patientId) conditions.push(eq(clinicalTasks.patientId, patientId));

    if (conditions.length > 0) {
      return await db.select().from(clinicalTasks)
        .where(and(...conditions))
        .orderBy(desc(clinicalTasks.createdAt));
    }
    return await db.select().from(clinicalTasks)
      .orderBy(desc(clinicalTasks.createdAt));
  }

  async createTask(task: InsertClinicalTask): Promise<ClinicalTask> {
    const [result] = await db.insert(clinicalTasks).values(task).returning();
    return result;
  }

  async updateTask(id: number, updates: Partial<InsertClinicalTask>): Promise<ClinicalTask | undefined> {
    const [updated] = await db.update(clinicalTasks)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(clinicalTasks.id, id))
      .returning();
    return updated || undefined;
  }

  // ============================================================
  // Patient Assessments
  // ============================================================

  async getAssessments(patientId: number): Promise<PatientAssessment[]> {
    return await db.select().from(patientAssessments)
      .where(eq(patientAssessments.patientId, patientId))
      .orderBy(desc(patientAssessments.createdAt));
  }

  async createAssessment(assessment: InsertPatientAssessment): Promise<PatientAssessment> {
    const [result] = await db.insert(patientAssessments).values(assessment).returning();
    return result;
  }

  // ============================================================
  // Calendar Events
  // ============================================================

  async getEvents(userId?: number, startDate?: Date, endDate?: Date): Promise<CalendarEvent[]> {
    const conditions = [];
    if (userId) conditions.push(eq(calendarEvents.userId, userId));
    if (startDate) conditions.push(gte(calendarEvents.startTime, startDate));
    if (endDate) conditions.push(lte(calendarEvents.startTime, endDate));

    if (conditions.length > 0) {
      return await db.select().from(calendarEvents)
        .where(and(...conditions))
        .orderBy(calendarEvents.startTime);
    }
    return await db.select().from(calendarEvents)
      .orderBy(calendarEvents.startTime);
  }

  async getTcAppointments(startDate?: string, endDate?: string, practiceId?: number): Promise<TcAppointment[]> {
    const conditions = [];
    if (practiceId) conditions.push(eq(tcAppointments.practiceId, practiceId));
    if (startDate) conditions.push(gte(tcAppointments.startDate, startDate));
    if (endDate) conditions.push(lte(tcAppointments.startDate, endDate));

    if (conditions.length > 0) {
      return await db.select().from(tcAppointments)
        .where(and(...conditions))
        .orderBy(tcAppointments.startDate);
    }
    return await db.select().from(tcAppointments)
      .orderBy(tcAppointments.startDate);
  }

  async createEvent(event: InsertCalendarEvent): Promise<CalendarEvent> {
    const [result] = await db.insert(calendarEvents).values(event).returning();
    return result;
  }

  async updateEvent(id: number, updates: Partial<InsertCalendarEvent>): Promise<CalendarEvent | undefined> {
    const [updated] = await db.update(calendarEvents)
      .set(updates)
      .where(eq(calendarEvents.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteEvent(id: number): Promise<void> {
    await db.delete(calendarEvents).where(eq(calendarEvents.id, id));
  }

  // ============================================================
  // Claims
  // ============================================================

  async getClaims(practiceId?: number, programType?: string, status?: string): Promise<Claim[]> {
    const conditions = [];
    if (practiceId) conditions.push(eq(claims.practiceId, practiceId));
    if (programType) conditions.push(eq(claims.programType, programType));
    if (status) conditions.push(eq(claims.status, status));

    if (conditions.length > 0) {
      return await db.select().from(claims)
        .where(and(...conditions))
        .orderBy(desc(claims.createdAt));
    }
    return await db.select().from(claims)
      .orderBy(desc(claims.createdAt));
  }

  async createClaim(claim: InsertClaim): Promise<Claim> {
    const [result] = await db.insert(claims).values(claim).returning();
    return result;
  }

  async updateClaim(id: number, updates: Partial<InsertClaim>): Promise<Claim | undefined> {
    const [updated] = await db.update(claims)
      .set(updates)
      .where(eq(claims.id, id))
      .returning();
    return updated || undefined;
  }

  // ============================================================
  // Care Plan Templates
  // ============================================================

  async getCarePlanTemplates(programType?: string): Promise<CarePlanTemplate[]> {
    if (programType) {
      return await db.select().from(carePlanTemplates)
        .where(and(eq(carePlanTemplates.programType, programType), eq(carePlanTemplates.isActive, 1)))
        .orderBy(carePlanTemplates.name);
    }
    return await db.select().from(carePlanTemplates)
      .where(eq(carePlanTemplates.isActive, 1))
      .orderBy(carePlanTemplates.name);
  }

  async getCarePlanTemplate(id: number): Promise<CarePlanTemplate | undefined> {
    const [template] = await db.select().from(carePlanTemplates).where(eq(carePlanTemplates.id, id));
    return template || undefined;
  }

  async createCarePlanTemplate(template: InsertCarePlanTemplate): Promise<CarePlanTemplate> {
    const [result] = await db.insert(carePlanTemplates).values(template).returning();
    return result;
  }

  async updateCarePlanTemplate(id: number, updates: Partial<InsertCarePlanTemplate>): Promise<CarePlanTemplate | undefined> {
    const [updated] = await db.update(carePlanTemplates)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(carePlanTemplates.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteCarePlanTemplate(id: number): Promise<void> {
    await db.update(carePlanTemplates).set({ isActive: 0 }).where(eq(carePlanTemplates.id, id));
  }

  async getCarePlanTemplateItems(templateId: number): Promise<CarePlanTemplateItem[]> {
    return await db.select().from(carePlanTemplateItems)
      .where(eq(carePlanTemplateItems.templateId, templateId))
      .orderBy(carePlanTemplateItems.sortOrder);
  }

  async createCarePlanTemplateItem(item: InsertCarePlanTemplateItem): Promise<CarePlanTemplateItem> {
    const [result] = await db.insert(carePlanTemplateItems).values(item).returning();
    return result;
  }

  async deleteCarePlanTemplateItem(id: number): Promise<void> {
    await db.delete(carePlanTemplateItems).where(eq(carePlanTemplateItems.id, id));
  }

  // ============================================================
  // Dashboard Aggregates
  // ============================================================

  async getDashboardStats(userId?: number, practiceId?: number | null): Promise<{
    totalPatients: number;
    activeEnrollments: number;
    enrollmentsByProgram: { programType: string; enrollments: number }[];
    avgEnrollmentsPerPatient: number;
    pendingTasks: number;
    todayEvents: number;
    minutesThisMonth: number;
  }> {
    const now = new Date();
    const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const currentMonth = MONTHS[now.getMonth()];
    const currentYear = now.getFullYear();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    const snapshotConditions: any[] = [
      eq(programSnapshots.month, currentMonth),
      eq(programSnapshots.year, currentYear),
      sql`(${programSnapshots.department} IS NULL OR ${programSnapshots.department} = '')`,
    ];
    if (practiceId) snapshotConditions.push(eq(programSnapshots.practiceId, practiceId));

    const [enrollmentResult] = await db.select({
      totalEnrolled: sql<number>`coalesce(sum(${programSnapshots.patientsEnrolled}), 0)`,
    }).from(programSnapshots).where(and(...snapshotConditions));

    const enrollmentsByProgram = await db.select({
      programType: programSnapshots.programType,
      enrollments: sql<number>`coalesce(sum(${programSnapshots.patientsEnrolled}), 0)`,
    }).from(programSnapshots).where(and(...snapshotConditions)).groupBy(programSnapshots.programType);

    const patientConditions: any[] = [
      eq(tcStaffTimeLogs.month, currentMonth),
      eq(tcStaffTimeLogs.year, currentYear),
    ];
    if (practiceId) patientConditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));
    const [uniquePatients] = await db.select({
      count: sql<number>`count(distinct ${tcStaffTimeLogs.patientTcId})`,
    }).from(tcStaffTimeLogs).where(and(...patientConditions));

    const minuteConditions: any[] = [
      eq(tcStaffTimeLogs.month, currentMonth),
      eq(tcStaffTimeLogs.year, currentYear),
    ];
    if (practiceId) minuteConditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));
    const [minuteSum] = await db.select({
      total: sql<number>`coalesce(sum(${tcStaffTimeLogs.minutes}), 0)`,
    }).from(tcStaffTimeLogs).where(and(...minuteConditions));

    const practicePatientIds = practiceId
      ? db.select({ id: patients.id }).from(patients).where(eq(patients.practiceId, practiceId))
      : null;

    const taskConditions: any[] = [
      or(eq(clinicalTasks.status, "pending"), eq(clinicalTasks.status, "in_progress"))
    ];
    if (userId) taskConditions.push(eq(clinicalTasks.assignedTo, userId));
    if (practicePatientIds) taskConditions.push(sql`${clinicalTasks.patientId} IN (${practicePatientIds})`);
    const [taskCount] = await db.select({ count: sql<number>`count(*)` }).from(clinicalTasks).where(and(...taskConditions));

    const eventConditions: any[] = [
      gte(calendarEvents.startTime, startOfDay),
      lte(calendarEvents.startTime, endOfDay),
    ];
    if (userId) eventConditions.push(eq(calendarEvents.userId, userId));
    if (practicePatientIds) eventConditions.push(sql`${calendarEvents.patientId} IN (${practicePatientIds})`);
    const [eventCount] = await db.select({ count: sql<number>`count(*)` }).from(calendarEvents).where(and(...eventConditions));

    return {
      totalPatients: Number(uniquePatients.count),
      activeEnrollments: Number(enrollmentResult.totalEnrolled),
      enrollmentsByProgram: enrollmentsByProgram
        .map(r => ({ programType: r.programType, enrollments: Number(r.enrollments) }))
        .filter(r => r.enrollments > 0)
        .sort((a, b) => b.enrollments - a.enrollments),
      avgEnrollmentsPerPatient: Number(uniquePatients.count) > 0
        ? Math.round((Number(enrollmentResult.totalEnrolled) / Number(uniquePatients.count)) * 10) / 10
        : 0,
      pendingTasks: Number(taskCount.count),
      todayEvents: Number(eventCount.count),
      minutesThisMonth: Number(minuteSum.total),
    };
  }

  async deleteTask(id: number): Promise<void> {
    await db.delete(clinicalTasks).where(eq(clinicalTasks.id, id));
  }

  async createPoorEngagementForm(form: InsertPoorEngagementForm): Promise<PoorEngagementForm> {
    const [created] = await db.insert(poorEngagementForms).values(form).returning();
    return created;
  }

  async listPoorEngagementForms(status?: string): Promise<PoorEngagementForm[]> {
    const conditions = [];
    if (status) conditions.push(eq(poorEngagementForms.status, status));
    return db.select().from(poorEngagementForms)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(poorEngagementForms.createdAt));
  }

  async getPoorEngagementForm(id: number): Promise<PoorEngagementForm | undefined> {
    const [form] = await db.select().from(poorEngagementForms).where(eq(poorEngagementForms.id, id));
    return form;
  }

  async updatePoorEngagementFormStatus(id: number, status: string, reviewedBy: number, reviewNotes?: string): Promise<PoorEngagementForm | undefined> {
    const [updated] = await db.update(poorEngagementForms)
      .set({ status, reviewedBy, reviewedAt: new Date(), reviewNotes: reviewNotes || null })
      .where(eq(poorEngagementForms.id, id))
      .returning();
    return updated;
  }

  async createBillingEvaluationForm(form: InsertBillingEvaluationForm): Promise<BillingEvaluationForm> {
    const [created] = await db.insert(billingEvaluationForms).values(form).returning();
    return created;
  }

  async listBillingEvaluationForms(status?: string): Promise<BillingEvaluationForm[]> {
    const conditions = [];
    if (status) conditions.push(eq(billingEvaluationForms.status, status));
    return db.select().from(billingEvaluationForms)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(billingEvaluationForms.createdAt));
  }

  async getBillingEvaluationForm(id: number): Promise<BillingEvaluationForm | undefined> {
    const [form] = await db.select().from(billingEvaluationForms).where(eq(billingEvaluationForms.id, id));
    return form;
  }

  async updateBillingEvaluationFormStatus(id: number, status: string, reviewedBy: number, reviewNotes?: string): Promise<BillingEvaluationForm | undefined> {
    const [updated] = await db.update(billingEvaluationForms)
      .set({ status, reviewedBy, reviewedAt: new Date(), reviewNotes: reviewNotes || null })
      .where(eq(billingEvaluationForms.id, id))
      .returning();
    return updated;
  }

  async getInvoiceRates(year: number, practiceId?: number | null): Promise<InvoiceRate[]> {
    const conditions = [eq(invoiceRates.effectiveYear, year)];
    if (practiceId !== undefined && practiceId !== null) {
      conditions.push(eq(invoiceRates.practiceId, practiceId));
    } else {
      conditions.push(isNull(invoiceRates.practiceId));
    }
    return db.select().from(invoiceRates)
      .where(and(...conditions))
      .orderBy(invoiceRates.program, invoiceRates.cptCode);
  }

  async upsertInvoiceRate(rate: InsertInvoiceRate): Promise<InvoiceRate> {
    const yearVal = rate.effectiveYear ?? 2026;
    const pidCondition = rate.practiceId
      ? eq(invoiceRates.practiceId, rate.practiceId)
      : isNull(invoiceRates.practiceId);
    const existing = await db.select().from(invoiceRates)
      .where(and(
        eq(invoiceRates.cptCode, rate.cptCode),
        eq(invoiceRates.effectiveYear, yearVal),
        pidCondition
      ));
    if (existing.length > 0) {
      const [updated] = await db.update(invoiceRates)
        .set({ invoiceRateCents: rate.invoiceRateCents, updatedAt: new Date() })
        .where(eq(invoiceRates.id, existing[0].id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(invoiceRates).values(rate).returning();
    return created;
  }

  async initInvoiceRatesForPractice(practiceId: number, year: number): Promise<InvoiceRate[]> {
    const existingRates = await this.getInvoiceRates(year, practiceId);
    if (existingRates.length > 0) return existingRates;

    const billingCodes = await db.select().from(cptBillingCodes)
      .where(eq(cptBillingCodes.effectiveYear, year));

    for (const bc of billingCodes) {
      await db.insert(invoiceRates).values({
        practiceId,
        cptCode: bc.code,
        program: bc.program,
        description: bc.description,
        claimRateCents: bc.rateCents,
        invoiceRateCents: bc.rateCents,
        effectiveYear: year,
      });
    }

    return this.getInvoiceRates(year, practiceId);
  }

  async generateInvoices(month: string, year: number): Promise<Invoice[]> {
    const allPractices = await db.select().from(practices)
      .where(and(ne(practices.name, "Lynk Demo"), eq(practices.status, "active")))
      .orderBy(practices.name);

    const codeData = await db.select().from(revenueByCode)
      .where(and(eq(revenueByCode.month, month), eq(revenueByCode.year, year)));

    const fallbackBillingCodes = await db.select().from(cptBillingCodes)
      .where(eq(cptBillingCodes.effectiveYear, year));
    const fallbackRateMap: Record<string, number> = {};
    const fallbackDescMap: Record<string, string> = {};
    for (const bc of fallbackBillingCodes) {
      fallbackRateMap[bc.code] = bc.rateCents;
      fallbackDescMap[bc.code] = bc.description;
    }

    const generatedInvoices: Invoice[] = [];
    const MONTH_NAMES: Record<string, string> = {
      JAN: "January", FEB: "February", MAR: "March", APR: "April",
      MAY: "May", JUN: "June", JUL: "July", AUG: "August",
      SEP: "September", OCT: "October", NOV: "November", DEC: "December"
    };

    const deptPractice = allPractices.find(p => p.name.toLowerCase() === "lynk healthcare");
    const deptPracticeId = deptPractice?.id;
    let deptList: string[] = [];
    if (deptPracticeId) {
      const deptRows = await db.selectDistinct({ department: revenueByCode.department })
        .from(revenueByCode)
        .where(and(
          eq(revenueByCode.practiceId, deptPracticeId),
          eq(revenueByCode.month, month),
          eq(revenueByCode.year, year),
          sql`${revenueByCode.department} IS NOT NULL`
        ));
      deptList = deptRows.map(d => d.department!).filter(d => d && d.toUpperCase() !== "PRN");
    }

    const createInvoice = async (practiceId: number, displayName: string, department: string | null, rateMap: Record<string, number>, descMap: Record<string, string>) => {
      const practiceCodeData = codeData.filter(c => {
        if (c.practiceId !== practiceId) return false;
        if (department) return c.department === department;
        return !c.department;
      });

      const lineItemsData: { programType: string; cptCode: string; description: string | null; claimCount: number; rateCents: number; totalCents: number }[] = [];
      let totalAmountCents = 0;
      let totalClaims = 0;

      for (const row of practiceCodeData) {
        const claimCount = row.claimCount || 0;
        const rate = rateMap[row.cptCode] || 0;
        const totalCents = claimCount * rate;
        lineItemsData.push({
          programType: row.programType,
          cptCode: row.cptCode,
          description: descMap[row.cptCode] || null,
          claimCount,
          rateCents: rate,
          totalCents,
        });
        totalAmountCents += totalCents;
        totalClaims += claimCount;
      }

      const deptSlug = department ? `-${department.replace(/\s+/g, "").substring(0, 10)}` : "";
      const invoiceNumber = `INV-${practiceId}${deptSlug}-${year}-${month}`;
      const [invoice] = await db.insert(invoices).values({
        invoiceNumber,
        practiceId,
        practiceName: displayName,
        department,
        month,
        year,
        totalAmountCents,
        totalClaims,
        status: "pending_review",
        notes: `Auto-generated invoice for ${MONTH_NAMES[month] || month} ${year}`,
      }).returning();

      for (const li of lineItemsData) {
        await db.insert(invoiceLineItems).values({
          invoiceId: invoice.id,
          programType: li.programType,
          cptCode: li.cptCode,
          description: li.description,
          claimCount: li.claimCount,
          rateCents: li.rateCents,
          totalCents: li.totalCents,
        });
      }

      return invoice;
    };

    for (const practice of allPractices) {
      const invoiceRateMap: Record<string, number> = { ...fallbackRateMap };
      const rateDescMap: Record<string, string> = { ...fallbackDescMap };

      if (practice.billingMode === "reimbursed_amount") {
        const eraRates = await this.getEraReimbursedRates(practice.id, year);
        if (Object.keys(eraRates).length === 0) {
          continue;
        }
        for (const [code, avgPaidCents] of Object.entries(eraRates)) {
          invoiceRateMap[code] = Math.round(avgPaidCents * 0.5);
        }
      } else {
        const practiceRates = await this.getInvoiceRates(year, practice.id);
        for (const r of practiceRates) {
          invoiceRateMap[r.cptCode] = r.invoiceRateCents;
          if (r.description) rateDescMap[r.cptCode] = r.description;
        }
      }

      if (practice.id === deptPracticeId && deptList.length > 0) {
        for (const dept of deptList) {
          const existing = await db.select().from(invoices)
            .where(and(
              eq(invoices.practiceId, practice.id),
              eq(invoices.month, month),
              eq(invoices.year, year),
              eq(invoices.department, dept)
            ));
          if (existing.length > 0) continue;

          const invoice = await createInvoice(practice.id, dept, dept, invoiceRateMap, rateDescMap);
          generatedInvoices.push(invoice);
        }
      } else {
        const existing = await db.select().from(invoices)
          .where(and(
            eq(invoices.practiceId, practice.id),
            eq(invoices.month, month),
            eq(invoices.year, year)
          ));
        if (existing.length > 0) continue;

        const invoice = await createInvoice(practice.id, practice.name, null, invoiceRateMap, rateDescMap);
        generatedInvoices.push(invoice);
      }
    }

    return generatedInvoices;
  }

  async listInvoices(status?: string, practiceId?: number): Promise<Invoice[]> {
    const conditions: any[] = [];
    if (status) conditions.push(eq(invoices.status, status));
    if (practiceId) conditions.push(eq(invoices.practiceId, practiceId));
    return db.select().from(invoices)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(invoices.generatedAt));
  }

  async getInvoice(id: number): Promise<Invoice | undefined> {
    const [invoice] = await db.select().from(invoices).where(eq(invoices.id, id));
    return invoice;
  }

  async getInvoiceLineItems(invoiceId: number): Promise<InvoiceLineItem[]> {
    return db.select().from(invoiceLineItems)
      .where(eq(invoiceLineItems.invoiceId, invoiceId))
      .orderBy(invoiceLineItems.programType, invoiceLineItems.cptCode);
  }

  async updateInvoiceStatus(id: number, status: string, userId: number, notes?: string): Promise<Invoice | undefined> {
    const updates: Record<string, any> = { status };
    if (status === "approved") {
      updates.approvedBy = userId;
      updates.approvedAt = new Date();
    }
    updates.reviewedBy = userId;
    updates.reviewedAt = new Date();
    if (notes !== undefined) updates.notes = notes;
    const [updated] = await db.update(invoices)
      .set(updates)
      .where(eq(invoices.id, id))
      .returning();
    return updated;
  }

  async deleteInvoice(id: number): Promise<void> {
    await db.delete(invoiceLineItems).where(eq(invoiceLineItems.invoiceId, id));
    await db.delete(invoices).where(eq(invoices.id, id));
  }

  async getStaffingReport(month: string, year: number, practiceId?: number, department?: string): Promise<any[]> {
    const conditions = [
      eq(tcStaffTimeLogs.month, month),
      eq(tcStaffTimeLogs.year, year),
    ];
    if (practiceId) {
      conditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));
    }
    if (department) {
      conditions.push(eq(tcStaffTimeLogs.department, department));
    }

    const rows = await db.select({
      staffTcId: tcStaffTimeLogs.staffTcId,
      staffName: tcStaffTimeLogs.staffName,
      staffRole: tcStaffTimeLogs.staffRole,
      practiceId: tcStaffTimeLogs.practiceId,
      department: tcStaffTimeLogs.department,
      programType: tcStaffTimeLogs.programType,
      totalMinutes: sql<number>`COALESCE(SUM(${tcStaffTimeLogs.minutes}), 0)`.as("total_minutes"),
      logCount: sql<number>`COUNT(*)`.as("log_count"),
    })
      .from(tcStaffTimeLogs)
      .where(and(...conditions))
      .groupBy(
        tcStaffTimeLogs.staffTcId,
        tcStaffTimeLogs.staffName,
        tcStaffTimeLogs.staffRole,
        tcStaffTimeLogs.practiceId,
        tcStaffTimeLogs.department,
        tcStaffTimeLogs.programType
      )
      .orderBy(desc(sql`SUM(${tcStaffTimeLogs.minutes})`));

    return rows;
  }

  async getStaffRevenueReport(month: string, year: number, practiceId?: number, department?: string): Promise<any[]> {
    const staffConditions = [
      eq(tcStaffTimeLogs.month, month),
      eq(tcStaffTimeLogs.year, year),
    ];
    if (practiceId) staffConditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));
    if (department) staffConditions.push(eq(tcStaffTimeLogs.department, department));

    const staffRows = await db.select({
      staffTcId: tcStaffTimeLogs.staffTcId,
      staffName: tcStaffTimeLogs.staffName,
      staffRole: tcStaffTimeLogs.staffRole,
      practiceId: tcStaffTimeLogs.practiceId,
      department: tcStaffTimeLogs.department,
      programType: tcStaffTimeLogs.programType,
      totalMinutes: sql<number>`COALESCE(SUM(${tcStaffTimeLogs.minutes}), 0)`.as("total_minutes"),
      logCount: sql<number>`COUNT(*)`.as("log_count"),
    })
      .from(tcStaffTimeLogs)
      .where(and(...staffConditions))
      .groupBy(
        tcStaffTimeLogs.staffTcId,
        tcStaffTimeLogs.staffName,
        tcStaffTimeLogs.staffRole,
        tcStaffTimeLogs.practiceId,
        tcStaffTimeLogs.department,
        tcStaffTimeLogs.programType
      );

    const revConditions = [
      eq(revenueSnapshots.month, month),
      eq(revenueSnapshots.year, year),
    ];
    if (practiceId) revConditions.push(eq(revenueSnapshots.practiceId, practiceId));
    if (department) revConditions.push(eq(revenueSnapshots.department, department));

    const revRows = await db.select({
      practiceId: revenueSnapshots.practiceId,
      department: revenueSnapshots.department,
      programType: revenueSnapshots.programType,
      totalRevenue: revenueSnapshots.totalRevenue,
      claimCount: revenueSnapshots.claimCount,
    })
      .from(revenueSnapshots)
      .where(and(...revConditions));

    const practicesWithDeptRevenue = new Set<string>();
    for (const r of revRows) {
      if (r.department) practicesWithDeptRevenue.add(`${r.practiceId}|${r.programType}`);
    }

    const revMap = new Map<string, { revenue: number; claims: number }>();
    for (const r of revRows) {
      const hasDeptData = practicesWithDeptRevenue.has(`${r.practiceId}|${r.programType}`);
      if (!r.department && hasDeptData) continue;
      const key = `${r.practiceId}|${r.department || ""}|${r.programType}`;
      const existing = revMap.get(key) || { revenue: 0, claims: 0 };
      existing.revenue += Number(r.totalRevenue) || 0;
      existing.claims += Number(r.claimCount) || 0;
      revMap.set(key, existing);
    }

    const totalEncountersMap = new Map<string, number>();
    for (const s of staffRows) {
      const key = `${s.practiceId}|${s.department || ""}|${s.programType}`;
      totalEncountersMap.set(key, (totalEncountersMap.get(key) || 0) + (Number(s.logCount) || 0));
    }

    const allocatedRevKeys = new Set<string>();
    const result = staffRows.map(s => {
      const key = `${s.practiceId}|${s.department || ""}|${s.programType}`;
      allocatedRevKeys.add(key);
      const rev = revMap.get(key);
      const totalEnc = totalEncountersMap.get(key) || 1;
      const staffEnc = Number(s.logCount) || 0;
      const proportion = staffEnc / totalEnc;
      const estimatedRevenue = rev ? Math.round(rev.revenue * proportion) : 0;
      const estimatedClaims = rev ? Math.round(rev.claims * proportion) : 0;
      return {
        ...s,
        estimatedRevenueCents: estimatedRevenue,
        estimatedClaims,
      };
    });

    for (const key of Array.from(revMap.keys())) {
      if (allocatedRevKeys.has(key)) continue;
      const rev = revMap.get(key)!;
      const [pId, dept, prog] = key.split("|");
      result.push({
        staffTcId: "__unallocated__",
        staffName: "Unallocated (No Time Logs)",
        staffRole: "—",
        practiceId: parseInt(pId),
        department: dept || null,
        programType: prog,
        totalMinutes: 0,
        logCount: 0,
        estimatedRevenueCents: rev.revenue,
        estimatedClaims: rev.claims,
      } as any);
    }

    return result;
  }

  async getStaffPatientBillingData(month: string, year: number, practiceId?: number): Promise<any[]> {
    const conditions = [
      eq(tcStaffTimeLogs.month, month),
      eq(tcStaffTimeLogs.year, year),
    ];
    if (practiceId) conditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));

    const rows = await db.select({
      staffTcId: tcStaffTimeLogs.staffTcId,
      staffName: tcStaffTimeLogs.staffName,
      programType: tcStaffTimeLogs.programType,
      patientTcId: tcStaffTimeLogs.patientTcId,
      practiceId: tcStaffTimeLogs.practiceId,
      department: tcStaffTimeLogs.department,
      totalMinutes: sql<number>`COALESCE(SUM(${tcStaffTimeLogs.minutes}), 0)`.as("total_minutes"),
    })
      .from(tcStaffTimeLogs)
      .where(and(...conditions))
      .groupBy(
        tcStaffTimeLogs.staffTcId,
        tcStaffTimeLogs.staffName,
        tcStaffTimeLogs.programType,
        tcStaffTimeLogs.patientTcId,
        tcStaffTimeLogs.practiceId,
        tcStaffTimeLogs.department
      );

    return rows;
  }

  async clearStaffTimeLogs(month: string, year: number): Promise<void> {
    await db.delete(tcStaffTimeLogs)
      .where(and(eq(tcStaffTimeLogs.month, month), eq(tcStaffTimeLogs.year, year)));
  }

  // ================================================================
  // Call Sessions (Ambient AI -- PHI encrypted at rest)
  // ================================================================

  async createCallSession(session: InsertCallSession): Promise<CallSession> {
    const encrypted: any = {
      ...session,
      patientReference: session.patientReference ? encryptField(session.patientReference) : null,
      patientReferenceHash: session.patientReference ? hashForSearch(session.patientReference) : null,
      aiSummary: (session as any).aiSummary ? encryptField((session as any).aiSummary) : null,
      billingIndicators: (session as any).billingIndicators ? encryptField((session as any).billingIndicators) : null,
      riskFlags: (session as any).riskFlags ? encryptField((session as any).riskFlags) : null,
      followupTasks: (session as any).followupTasks ? encryptField((session as any).followupTasks) : null,
      carePlanUpdates: (session as any).carePlanUpdates ? encryptField((session as any).carePlanUpdates) : null,
      rnEdits: (session as any).rnEdits ? encryptField((session as any).rnEdits) : null,
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
    const [row] = await db.insert(callSessions).values(encrypted).returning();
    return this.decryptCallSession(row);
  }

  async getCallSession(id: number): Promise<CallSession | undefined> {
    const [row] = await db.select().from(callSessions).where(eq(callSessions.id, id));
    if (!row) return undefined;
    return this.decryptCallSession(row);
  }

  async getCallSessions(filters?: { clinicianId?: number; practiceId?: number; programType?: string; status?: string }): Promise<CallSession[]> {
    const conditions = [];
    if (filters?.clinicianId) conditions.push(eq(callSessions.clinicianId, filters.clinicianId));
    if (filters?.practiceId) conditions.push(eq(callSessions.practiceId, filters.practiceId));
    if (filters?.programType) conditions.push(eq(callSessions.programType, filters.programType));
    if (filters?.status) conditions.push(eq(callSessions.status, filters.status));

    let rows;
    if (conditions.length > 0) {
      rows = await db.select().from(callSessions).where(and(...conditions)).orderBy(desc(callSessions.createdAt));
    } else {
      rows = await db.select().from(callSessions).orderBy(desc(callSessions.createdAt));
    }
    return rows.map((r) => this.decryptCallSession(r));
  }

  async updateCallSession(id: number, updates: Partial<CallSession>): Promise<void> {
    const encrypted: any = { ...updates, updatedAt: new Date() };
    if (updates.patientReference) {
      encrypted.patientReference = encryptField(updates.patientReference);
      encrypted.patientReferenceHash = hashForSearch(updates.patientReference);
    }
    if (updates.aiSummary !== undefined) encrypted.aiSummary = updates.aiSummary ? encryptField(updates.aiSummary) : null;
    if ((updates as any).billingIndicators !== undefined) encrypted.billingIndicators = (updates as any).billingIndicators ? encryptField((updates as any).billingIndicators) : null;
    if (updates.riskFlags !== undefined) encrypted.riskFlags = updates.riskFlags ? encryptField(updates.riskFlags) : null;
    if (updates.followupTasks !== undefined) encrypted.followupTasks = updates.followupTasks ? encryptField(updates.followupTasks) : null;
    if (updates.carePlanUpdates !== undefined) encrypted.carePlanUpdates = updates.carePlanUpdates ? encryptField(updates.carePlanUpdates) : null;
    if (updates.rnEdits !== undefined) encrypted.rnEdits = updates.rnEdits ? encryptField(updates.rnEdits) : null;
    if (isEncryptionConfigured()) encrypted.encryptionKeyId = getCurrentKeyId();
    await db.update(callSessions).set(encrypted).where(eq(callSessions.id, id));
  }

  private decryptCallSession(row: CallSession): CallSession {
    return {
      ...row,
      patientReference: row.patientReference ? decryptField(row.patientReference) : row.patientReference,
      aiSummary: row.aiSummary ? decryptField(row.aiSummary) : row.aiSummary,
      billingIndicators: (row as any).billingIndicators ? decryptField((row as any).billingIndicators) : (row as any).billingIndicators,
      riskFlags: row.riskFlags ? decryptField(row.riskFlags) : row.riskFlags,
      followupTasks: row.followupTasks ? decryptField(row.followupTasks) : row.followupTasks,
      carePlanUpdates: row.carePlanUpdates ? decryptField(row.carePlanUpdates) : row.carePlanUpdates,
      rnEdits: row.rnEdits ? decryptField(row.rnEdits) : row.rnEdits,
    };
  }

  // ================================================================
  // Transcripts (PHI encrypted at rest)
  // ================================================================

  async createTranscript(transcript: InsertTranscript): Promise<Transcript> {
    const encrypted = {
      ...transcript,
      content: encryptField(transcript.content),
      segments: transcript.segments ? encryptField(transcript.segments) : null,
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
    const [row] = await db.insert(transcripts).values(encrypted).returning();
    return this.decryptTranscript(row);
  }

  async getTranscriptByCallSession(callSessionId: number): Promise<Transcript | undefined> {
    const [row] = await db.select().from(transcripts).where(eq(transcripts.callSessionId, callSessionId));
    if (!row) return undefined;
    return this.decryptTranscript(row);
  }

  async updateTranscript(id: number, updates: Partial<Transcript>): Promise<void> {
    const encrypted: any = { ...updates };
    if (updates.content) encrypted.content = encryptField(updates.content);
    if (updates.segments) encrypted.segments = encryptField(updates.segments);
    await db.update(transcripts).set(encrypted).where(eq(transcripts.id, id));
  }

  private decryptTranscript(row: Transcript): Transcript {
    return {
      ...row,
      content: decryptField(row.content),
      segments: row.segments ? decryptField(row.segments) : row.segments,
    };
  }

  // ================================================================
  // SOAP Notes (PHI encrypted at rest)
  // ================================================================

  async createSoapNote(note: InsertSoapNote): Promise<SoapNote> {
    const encrypted = {
      ...note,
      subjective: encryptField(note.subjective),
      objective: encryptField(note.objective),
      assessment: encryptField(note.assessment),
      plan: encryptField(note.plan),
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
    const [row] = await db.insert(soapNotes).values(encrypted).returning();
    return this.decryptSoapNote(row);
  }

  async getSoapNoteByCallSession(callSessionId: number): Promise<SoapNote | undefined> {
    const [row] = await db.select().from(soapNotes).where(eq(soapNotes.callSessionId, callSessionId));
    if (!row) return undefined;
    return this.decryptSoapNote(row);
  }

  async updateSoapNote(id: number, updates: Partial<SoapNote>): Promise<void> {
    const encrypted: any = { ...updates, updatedAt: new Date() };
    if (updates.subjective) encrypted.subjective = encryptField(updates.subjective);
    if (updates.objective) encrypted.objective = encryptField(updates.objective);
    if (updates.assessment) encrypted.assessment = encryptField(updates.assessment);
    if (updates.plan) encrypted.plan = encryptField(updates.plan);
    await db.update(soapNotes).set(encrypted).where(eq(soapNotes.id, id));
  }

  private decryptSoapNote(row: SoapNote): SoapNote {
    return {
      ...row,
      subjective: decryptField(row.subjective),
      objective: decryptField(row.objective),
      assessment: decryptField(row.assessment),
      plan: decryptField(row.plan),
    };
  }

  // ================================================================
  // Time Entries
  // ================================================================

  async createTimeEntry(entry: InsertTimeEntry): Promise<TimeEntry> {
    const encrypted = {
      ...entry,
      notes: entry.notes ? encryptField(entry.notes) : null,
      encryptionKeyId: isEncryptionConfigured() ? getCurrentKeyId() : null,
    };
    const [row] = await db.insert(timeEntries).values(encrypted).returning();
    return this.decryptTimeEntry(row);
  }

  async getTimeEntries(filters?: { clinicianId?: number; practiceId?: number; programType?: string; date?: string; month?: string; year?: number }): Promise<TimeEntry[]> {
    const conditions = [];
    if (filters?.clinicianId) conditions.push(eq(timeEntries.clinicianId, filters.clinicianId));
    if (filters?.practiceId) conditions.push(eq(timeEntries.practiceId, filters.practiceId));
    if (filters?.programType) conditions.push(eq(timeEntries.programType, filters.programType));
    if (filters?.date) conditions.push(eq(timeEntries.date, filters.date));

    let rows;
    if (conditions.length > 0) {
      rows = await db.select().from(timeEntries).where(and(...conditions)).orderBy(desc(timeEntries.createdAt));
    } else {
      rows = await db.select().from(timeEntries).orderBy(desc(timeEntries.createdAt));
    }
    return rows.map((r) => this.decryptTimeEntry(r));
  }

  async deleteTimeEntry(id: number): Promise<void> {
    await db.delete(timeEntries).where(eq(timeEntries.id, id));
  }

  private decryptTimeEntry(row: TimeEntry): TimeEntry {
    return {
      ...row,
      notes: row.notes ? decryptField(row.notes) : row.notes,
    };
  }

  async getCallLogs(patientId: number): Promise<CallLog[]> {
    return db.select().from(callLogs).where(eq(callLogs.patientId, patientId)).orderBy(desc(callLogs.createdAt));
  }

  async createCallLog(log: InsertCallLog): Promise<CallLog> {
    const [created] = await db.insert(callLogs).values(log).returning();
    return created;
  }

  async getThresholdAlerts(practiceId?: number, monthYear?: string): Promise<ThresholdAlert[]> {
    const conditions = [];
    if (practiceId) conditions.push(eq(thresholdAlerts.practiceId, practiceId));
    if (monthYear) conditions.push(eq(thresholdAlerts.monthYear, monthYear));
    conditions.push(eq(thresholdAlerts.isDismissed, false));
    return db.select().from(thresholdAlerts).where(and(...conditions)).orderBy(desc(thresholdAlerts.createdAt));
  }

  async dismissThresholdAlert(id: number): Promise<ThresholdAlert | undefined> {
    const [updated] = await db.update(thresholdAlerts).set({ isDismissed: true }).where(eq(thresholdAlerts.id, id)).returning();
    return updated;
  }

  async getPatientStatusCounts(practiceId?: number): Promise<Record<string, number>> {
    const conditions = practiceId ? [eq(patients.practiceId, practiceId)] : [];
    const rows = await db
      .select({ status: patients.status, count: sql<number>`count(*)` })
      .from(patients)
      .where(conditions.length ? and(...conditions) : undefined)
      .groupBy(patients.status);
    const counts: Record<string, number> = { active: 0, outreach: 0, onboarding: 0, inactive: 0 };
    for (const row of rows) {
      counts[row.status || "active"] = Number(row.count);
    }
    return counts;
  }

  async getStaffingScorecard(practiceId?: number, monthYear?: string): Promise<any> {
    const now = new Date();
    const month = monthYear ? monthYear.split("-")[1] : String(now.getMonth() + 1).padStart(2, "0");
    const year = monthYear ? monthYear.split("-")[0] : String(now.getFullYear());

    const conditions = [];
    if (practiceId) conditions.push(eq(tcStaffTimeLogs.practiceId, practiceId));
    conditions.push(sql`to_char(${tcStaffTimeLogs.logDate}, 'MM') = ${month}`);
    conditions.push(sql`to_char(${tcStaffTimeLogs.logDate}, 'YYYY') = ${year}`);

    const rows = await db
      .select({
        staffName: tcStaffTimeLogs.staffName,
        totalMinutes: sql<number>`sum(${tcStaffTimeLogs.durationMinutes})`,
        billableMinutes: sql<number>`sum(case when ${tcStaffTimeLogs.isBillable} = true then ${tcStaffTimeLogs.durationMinutes} else 0 end)`,
        nonBillableMinutes: sql<number>`sum(case when ${tcStaffTimeLogs.isBillable} = false then ${tcStaffTimeLogs.durationMinutes} else 0 end)`,
        sessionCount: sql<number>`count(*)`,
      })
      .from(tcStaffTimeLogs)
      .where(and(...conditions))
      .groupBy(tcStaffTimeLogs.staffName);

    return rows.map(r => ({
      staffName: r.staffName,
      totalMinutes: Number(r.totalMinutes),
      billableMinutes: Number(r.billableMinutes),
      nonBillableMinutes: Number(r.nonBillableMinutes),
      sessionCount: Number(r.sessionCount),
      billablePercent: r.totalMinutes ? Math.round((Number(r.billableMinutes) / Number(r.totalMinutes)) * 100) : 0,
    }));
  }

  // ─── SDOH Assessments ──────────────────────────────────────────────────────
  private encryptSdoh(data: Record<string, unknown>): Record<string, unknown> {
    const encrypted = { ...data };
    const phiFields = ['foodNotes', 'housingNotes', 'transportationNotes', 'utilityNotes', 'safetyNotes', 'interventions'] as const;
    for (const field of phiFields) {
      if (encrypted[field] && typeof encrypted[field] === 'string') {
        encrypted[field] = encryptField(encrypted[field] as string);
      }
    }
    return encrypted;
  }

  private decryptSdoh(row: SdohAssessment): SdohAssessment {
    return {
      ...row,
      foodNotes: row.foodNotes ? decryptField(row.foodNotes) : row.foodNotes,
      housingNotes: row.housingNotes ? decryptField(row.housingNotes) : row.housingNotes,
      transportationNotes: row.transportationNotes ? decryptField(row.transportationNotes) : row.transportationNotes,
      utilityNotes: row.utilityNotes ? decryptField(row.utilityNotes) : row.utilityNotes,
      safetyNotes: row.safetyNotes ? decryptField(row.safetyNotes) : row.safetyNotes,
      interventions: row.interventions ? decryptField(row.interventions) : row.interventions,
    };
  }

  async getSdohAssessments(patientId: number): Promise<SdohAssessment[]> {
    const rows = await db
      .select()
      .from(sdohAssessments)
      .where(eq(sdohAssessments.patientId, patientId))
      .orderBy(desc(sdohAssessments.createdAt));
    return rows.map(r => this.decryptSdoh(r));
  }

  async getLatestSdohAssessment(patientId: number): Promise<SdohAssessment | undefined> {
    const [latest] = await db
      .select()
      .from(sdohAssessments)
      .where(eq(sdohAssessments.patientId, patientId))
      .orderBy(desc(sdohAssessments.createdAt))
      .limit(1);
    return latest ? this.decryptSdoh(latest) : undefined;
  }

  async createSdohAssessment(data: InsertSdohAssessment): Promise<SdohAssessment> {
    const encrypted = this.encryptSdoh(data as Record<string, unknown>);
    const [assessment] = await db.insert(sdohAssessments).values(encrypted as InsertSdohAssessment).returning();
    return this.decryptSdoh(assessment);
  }

  async updateSdohAssessment(id: number, data: Partial<InsertSdohAssessment>): Promise<SdohAssessment | undefined> {
    const encrypted = this.encryptSdoh(data as Record<string, unknown>);
    const [updated] = await db
      .update(sdohAssessments)
      .set(encrypted as Partial<InsertSdohAssessment>)
      .where(eq(sdohAssessments.id, id))
      .returning();
    return updated ? this.decryptSdoh(updated) : undefined;
  }

  // ─── ACP Records ────────────────────────────────────────────────────────────
  private encryptAcp(data: Record<string, unknown>): Record<string, unknown> {
    const encrypted = { ...data };
    const phiFields = ['healthcareProxyName', 'healthcareProxyPhone', 'goalsOfCareSummary', 'notes'] as const;
    for (const field of phiFields) {
      if (encrypted[field] && typeof encrypted[field] === 'string') {
        encrypted[field] = encryptField(encrypted[field] as string);
      }
    }
    return encrypted;
  }

  private decryptAcp(row: AcpRecord): AcpRecord {
    return {
      ...row,
      healthcareProxyName: row.healthcareProxyName ? decryptField(row.healthcareProxyName) : row.healthcareProxyName,
      healthcareProxyPhone: row.healthcareProxyPhone ? decryptField(row.healthcareProxyPhone) : row.healthcareProxyPhone,
      goalsOfCareSummary: row.goalsOfCareSummary ? decryptField(row.goalsOfCareSummary) : row.goalsOfCareSummary,
      notes: row.notes ? decryptField(row.notes) : row.notes,
    };
  }

  async getAcpRecord(patientId: number): Promise<AcpRecord | undefined> {
    const [record] = await db
      .select()
      .from(acpRecords)
      .where(eq(acpRecords.patientId, patientId))
      .orderBy(desc(acpRecords.updatedAt))
      .limit(1);
    return record ? this.decryptAcp(record) : undefined;
  }

  async upsertAcpRecord(patientId: number, data: Partial<InsertAcpRecord>): Promise<AcpRecord> {
    const encrypted = this.encryptAcp(data as Record<string, unknown>);
    const existing = await this.getAcpRecord(patientId);
    if (existing) {
      const [updated] = await db
        .update(acpRecords)
        .set({ ...encrypted, updatedAt: new Date() })
        .where(eq(acpRecords.id, existing.id))
        .returning();
      return this.decryptAcp(updated);
    }
    const [created] = await db
      .insert(acpRecords)
      .values({ ...encrypted, patientId } as InsertAcpRecord)
      .returning();
    return this.decryptAcp(created);
  }

  async getOutreachRules(practiceId?: number | null): Promise<OutreachRule[]> {
    if (practiceId != null) {
      return db.select().from(outreachRules)
        .where(eq(outreachRules.practiceId, practiceId))
        .orderBy(desc(outreachRules.createdAt));
    }
    return db.select().from(outreachRules).orderBy(desc(outreachRules.createdAt));
  }

  async getOutreachRule(id: number): Promise<OutreachRule | undefined> {
    const [rule] = await db.select().from(outreachRules).where(eq(outreachRules.id, id));
    return rule;
  }

  async createOutreachRule(data: InsertOutreachRule): Promise<OutreachRule> {
    const [rule] = await db.insert(outreachRules).values(data).returning();
    return rule;
  }

  async updateOutreachRule(id: number, data: Partial<InsertOutreachRule>): Promise<OutreachRule | undefined> {
    const [rule] = await db.update(outreachRules).set(data).where(eq(outreachRules.id, id)).returning();
    return rule;
  }

  async deleteOutreachRule(id: number): Promise<void> {
    await db.delete(outreachRules).where(eq(outreachRules.id, id));
  }

  async markOutreachRuleEvaluated(id: number): Promise<void> {
    await db.update(outreachRules).set({ lastEvaluatedAt: new Date() }).where(eq(outreachRules.id, id));
  }

  async getCareTeamMessages(patientId: number): Promise<CareTeamMessage[]> {
    const rows = await db.select().from(careTeamMessages)
      .where(eq(careTeamMessages.patientId, patientId))
      .orderBy(desc(careTeamMessages.isPinned), desc(careTeamMessages.createdAt));
    return rows.map(r => ({
      ...r,
      message: decryptField(r.message),
    }));
  }

  async createCareTeamMessage(data: InsertCareTeamMessage): Promise<CareTeamMessage> {
    const encrypted = {
      ...data,
      message: encryptField(data.message),
    };
    const [msg] = await db.insert(careTeamMessages).values(encrypted).returning();
    return { ...msg, message: decryptField(msg.message) };
  }

  async deleteCareTeamMessage(id: number): Promise<void> {
    await db.delete(careTeamMessages).where(eq(careTeamMessages.id, id));
  }

  async pinCareTeamMessage(id: number, isPinned: boolean): Promise<CareTeamMessage | undefined> {
    const [msg] = await db.update(careTeamMessages).set({ isPinned }).where(eq(careTeamMessages.id, id)).returning();
    return msg;
  }

  // ============================================================
  // Patient Care Team Members
  // ============================================================

  async getPatientCareTeamMembers(patientId: number): Promise<PatientCareTeamMember[]> {
    return db.select().from(patientCareTeamMembers)
      .where(eq(patientCareTeamMembers.patientId, patientId))
      .orderBy(patientCareTeamMembers.role);
  }

  async addPatientCareTeamMember(data: InsertPatientCareTeamMember): Promise<PatientCareTeamMember> {
    const [member] = await db.insert(patientCareTeamMembers).values(data).returning();
    return member;
  }

  async updatePatientCareTeamMember(id: number, updates: Partial<InsertPatientCareTeamMember>): Promise<PatientCareTeamMember | undefined> {
    const [member] = await db.update(patientCareTeamMembers)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(patientCareTeamMembers.id, id))
      .returning();
    return member;
  }

  async removePatientCareTeamMember(id: number): Promise<void> {
    await db.delete(patientCareTeamMembers).where(eq(patientCareTeamMembers.id, id));
  }

  // ============================================================
  // Clinical Referrals
  // ============================================================

  async getReferrals(patientId?: number, practiceId?: number): Promise<ClinicalReferral[]> {
    const conditions = [];
    if (patientId) conditions.push(eq(clinicalReferrals.patientId, patientId));
    if (practiceId) conditions.push(eq(clinicalReferrals.practiceId, practiceId));
    const rows = await db.select().from(clinicalReferrals)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(clinicalReferrals.createdAt));
    return rows.map(r => ({
      ...r,
      referredTo: decryptField(r.referredTo),
      referredBy: r.referredBy ? decryptField(r.referredBy) : r.referredBy,
      reason: decryptField(r.reason),
      notes: r.notes ? decryptField(r.notes) : r.notes,
    }));
  }

  async createReferral(data: InsertClinicalReferral): Promise<ClinicalReferral> {
    const encrypted = {
      ...data,
      referredTo: encryptField(data.referredTo),
      referredBy: data.referredBy ? encryptField(data.referredBy) : null,
      reason: encryptField(data.reason),
      notes: data.notes ? encryptField(data.notes) : null,
    };
    const [result] = await db.insert(clinicalReferrals).values(encrypted).returning();
    return { ...result, referredTo: decryptField(result.referredTo), referredBy: result.referredBy ? decryptField(result.referredBy) : result.referredBy, reason: decryptField(result.reason), notes: result.notes ? decryptField(result.notes) : result.notes };
  }

  async updateReferral(id: number, updates: Partial<InsertClinicalReferral>): Promise<ClinicalReferral | undefined> {
    const encrypted: any = { ...updates, updatedAt: new Date() };
    if (updates.referredTo !== undefined) encrypted.referredTo = encryptField(updates.referredTo);
    if (updates.referredBy !== undefined) encrypted.referredBy = updates.referredBy ? encryptField(updates.referredBy) : null;
    if (updates.reason !== undefined) encrypted.reason = encryptField(updates.reason);
    if (updates.notes !== undefined) encrypted.notes = updates.notes ? encryptField(updates.notes) : null;
    const [updated] = await db.update(clinicalReferrals).set(encrypted).where(eq(clinicalReferrals.id, id)).returning();
    if (!updated) return undefined;
    return { ...updated, referredTo: decryptField(updated.referredTo), referredBy: updated.referredBy ? decryptField(updated.referredBy) : updated.referredBy, reason: decryptField(updated.reason), notes: updated.notes ? decryptField(updated.notes) : updated.notes };
  }

  async deleteReferral(id: number): Promise<void> {
    await db.delete(clinicalReferrals).where(eq(clinicalReferrals.id, id));
  }

  // ============================================================
  // RPM Threshold Configs
  // ============================================================

  async getRpmThresholdConfigs(patientId: number): Promise<RpmThresholdConfig[]> {
    return db.select().from(rpmThresholdConfigs)
      .where(eq(rpmThresholdConfigs.patientId, patientId))
      .orderBy(desc(rpmThresholdConfigs.createdAt));
  }

  async createRpmThresholdConfig(data: InsertRpmThresholdConfig): Promise<RpmThresholdConfig> {
    const [result] = await db.insert(rpmThresholdConfigs).values(data).returning();
    return result;
  }

  async updateRpmThresholdConfig(id: number, updates: Partial<InsertRpmThresholdConfig>): Promise<RpmThresholdConfig | undefined> {
    const [updated] = await db.update(rpmThresholdConfigs).set({ ...updates, updatedAt: new Date() }).where(eq(rpmThresholdConfigs.id, id)).returning();
    return updated;
  }

  async deleteRpmThresholdConfig(id: number): Promise<void> {
    await db.delete(rpmThresholdConfigs).where(eq(rpmThresholdConfigs.id, id));
  }

  // ============================================================
  // RPM Threshold Alerts
  // ============================================================

  async getRpmThresholdAlerts(patientId?: number, practiceId?: number): Promise<RpmThresholdAlert[]> {
    const conditions = [];
    if (patientId) conditions.push(eq(rpmThresholdAlerts.patientId, patientId));
    if (practiceId) conditions.push(eq(rpmThresholdAlerts.practiceId, practiceId));
    conditions.push(eq(rpmThresholdAlerts.isDismissed, false));
    return db.select().from(rpmThresholdAlerts)
      .where(and(...conditions))
      .orderBy(desc(rpmThresholdAlerts.createdAt));
  }

  async dismissRpmThresholdAlert(id: number): Promise<void> {
    await db.update(rpmThresholdAlerts).set({ isDismissed: true }).where(eq(rpmThresholdAlerts.id, id));
  }

  // ============================================================
  // Clinical Automation Rules
  // ============================================================

  async getAutomationRules(practiceId?: number): Promise<ClinicalAutomationRule[]> {
    const conditions = [];
    if (practiceId) {
      conditions.push(or(eq(clinicalAutomationRules.practiceId, practiceId), isNull(clinicalAutomationRules.practiceId)));
    }
    const query = db.select().from(clinicalAutomationRules);
    if (conditions.length) {
      return query.where(and(...conditions)).orderBy(desc(clinicalAutomationRules.createdAt));
    }
    return query.orderBy(desc(clinicalAutomationRules.createdAt));
  }

  async createAutomationRule(data: InsertClinicalAutomationRule): Promise<ClinicalAutomationRule> {
    const [rule] = await db.insert(clinicalAutomationRules).values(data).returning();
    return rule;
  }

  async updateAutomationRule(id: number, updates: Partial<InsertClinicalAutomationRule>): Promise<ClinicalAutomationRule | undefined> {
    const [rule] = await db.update(clinicalAutomationRules).set(updates).where(eq(clinicalAutomationRules.id, id)).returning();
    return rule;
  }

  async deleteAutomationRule(id: number): Promise<void> {
    await db.delete(clinicalAutomationRules).where(eq(clinicalAutomationRules.id, id));
  }

  async getAutomationRuleEvents(options?: { ruleId?: number; patientId?: number; limit?: number }): Promise<AutomationRuleEvent[]> {
    const conditions = [];
    if (options?.ruleId) conditions.push(eq(automationRuleEvents.ruleId, options.ruleId));
    if (options?.patientId) conditions.push(eq(automationRuleEvents.patientId, options.patientId));
    const query = db.select().from(automationRuleEvents)
      .orderBy(desc(automationRuleEvents.createdAt))
      .limit(options?.limit ?? 100);
    if (conditions.length) return query.where(and(...conditions));
    return query;
  }

  async fireAutomationRulesForCondition(
    patientId: number,
    practiceId: number | null,
    icdCode: string | null,
    conditionName: string | null,
    triggeredByUserId: number,
  ): Promise<void> {
    const rules = await this.getAutomationRules(practiceId ?? undefined);
    const activeRules = rules.filter(r => r.isActive);
    if (!activeRules.length) return;

    const [patient] = await db.select().from(patients).where(eq(patients.id, patientId));
    if (!patient) return;

    const patientName = [patient.firstName, patient.lastName].filter(Boolean).join(" ") || "Unknown";
    const existingEnrollments = await this.getEnrollments(patientId);

    for (const rule of activeRules) {
      const icdCodes = (rule.triggerIcdCodes as string[] | null) ?? [];
      const namePatterns = (rule.triggerConditionNames as string[] | null) ?? [];

      let matched = false;
      if (icdCode && icdCodes.length) {
        matched = icdCodes.some(code => icdCode.startsWith(code.trim().toUpperCase()));
      }
      if (!matched && conditionName && namePatterns.length) {
        const lower = conditionName.toLowerCase();
        matched = namePatterns.some(p => lower.includes(p.trim().toLowerCase()));
      }
      if (!matched) continue;

      const actions = (rule.actions as Array<{ type: string; [k: string]: unknown }>) ?? [];
      const executedSummary: string[] = [];

      for (const action of actions) {
        try {
          if (action.type === "mark_program_eligible") {
            const program = action.programType as string;
            const alreadyInProgram = existingEnrollments.some(
              e => e.programType === program && ["enrolled", "eligible", "pending_consent"].includes(e.status)
            );
            if (!alreadyInProgram && practiceId) {
              await this.createEnrollment({
                patientId,
                practiceId,
                programType: program,
                status: "eligible",
                consentObtained: 0,
                notes: `Auto-flagged by rule: ${rule.name} (triggered by ${icdCode ?? conditionName})`,
              });
              executedSummary.push(`Marked eligible for ${program}`);
            }
          } else if (action.type === "create_task") {
            const dueDate = action.daysUntilDue
              ? new Date(Date.now() + Number(action.daysUntilDue) * 86400000).toISOString().split("T")[0]
              : undefined;
            await this.createTask({
              patientId,
              createdBy: triggeredByUserId,
              title: (action.title as string) || `Follow-up: ${rule.name}`,
              description: (action.description as string) || `Auto-created by automation rule "${rule.name}" — triggered by ${icdCode ?? conditionName}`,
              priority: (action.priority as string) || "normal",
              status: "pending",
              source: "automation_rule",
              dueDate: dueDate ?? null,
            });
            executedSummary.push(`Created task: ${action.title}`);
          } else if (action.type === "create_referral") {
            if (practiceId) {
              await this.createReferral({
                patientId,
                practiceId,
                referralType: (action.referralType as string) || "specialist",
                referredTo: (action.referredTo as string) || "Specialist",
                referredBy: "Automation Rule",
                reason: (action.reason as string) || `Auto-created by rule: ${rule.name}`,
                urgency: (action.urgency as string) || "routine",
                notes: `Triggered by diagnosis: ${icdCode ?? conditionName}`,
              });
              executedSummary.push(`Created referral to ${action.referredTo}`);
            }
          } else if (action.type === "add_screening") {
            const screeningName = (action.screeningName as string) || "Screening Needed";
            await db.insert(patientScreenings).values({
              patientId,
              name: screeningName,
              status: "pending",
              date: null,
              score: null,
              interpretation: `Auto-added by rule: ${rule.name} — triggered by ${icdCode ?? conditionName}`,
              performer: null,
            });
            executedSummary.push(`Added pending screening: ${screeningName}`);
          } else if (action.type === "notify") {
            executedSummary.push(`Notification: ${action.message}`);
          }
        } catch (err) {
          console.error(`[AutomationRule] Action ${action.type} failed:`, err);
        }
      }

      await db.insert(automationRuleEvents).values({
        ruleId: rule.id,
        patientId,
        patientName,
        triggerValue: icdCode ?? conditionName ?? "unknown",
        actionsExecuted: executedSummary,
      });

      await db.update(clinicalAutomationRules)
        .set({ lastFiredAt: new Date() })
        .where(eq(clinicalAutomationRules.id, rule.id));
    }
  }

  async insertScoreHistory(data: InsertPatientScoreHistory): Promise<PatientScoreHistory> {
    const [row] = await db.insert(patientScoreHistory).values(data).returning();
    return row;
  }

  async getScoreHistory(patientId: number, limit = 24): Promise<PatientScoreHistory[]> {
    return db
      .select()
      .from(patientScoreHistory)
      .where(eq(patientScoreHistory.patientId, patientId))
      .orderBy(desc(patientScoreHistory.computedAt))
      .limit(limit);
  }

  // ── Patient Needs ──────────────────────────────────────────────────────────

  async getPatientNeeds(patientId: number, clinicId?: number): Promise<PatientNeed[]> {
    const conditions = [eq(patientNeeds.patientId, patientId)];
    if (clinicId !== undefined) conditions.push(eq(patientNeeds.clinicId, clinicId));
    return db.select().from(patientNeeds).where(and(...conditions)).orderBy(desc(patientNeeds.createdAt));
  }

  async getPatientNeed(id: number): Promise<PatientNeed | undefined> {
    const [row] = await db.select().from(patientNeeds).where(eq(patientNeeds.id, id));
    return row;
  }
  async getPatientCoas(patientId: number): Promise<PatientCoa[]> {
    return db
      .select()
      .from(patientClinicalOutcomeAnalyses)
      .where(eq(patientClinicalOutcomeAnalyses.patientId, patientId))
      .orderBy(desc(patientClinicalOutcomeAnalyses.createdAt));
  }

  async createPatientCoa(data: InsertPatientCoa): Promise<PatientCoa> {
    const [row] = await db.insert(patientClinicalOutcomeAnalyses).values(data).returning();
    return row;
  }

  async updatePatientCoa(id: number, updates: Partial<InsertPatientCoa>): Promise<PatientCoa | undefined> {
    const [row] = await db
      .update(patientClinicalOutcomeAnalyses)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(patientClinicalOutcomeAnalyses.id, id))
      .returning();
    return row;
  }

  async deletePatientCoa(id: number): Promise<void> {
    await db.delete(patientClinicalOutcomeAnalyses).where(eq(patientClinicalOutcomeAnalyses.id, id));
  }

  async createPatientNeed(data: InsertPatientNeed): Promise<PatientNeed> {
    const [row] = await db.insert(patientNeeds).values(data).returning();
    return row;
  }

  async updatePatientNeed(id: number, updates: Partial<InsertPatientNeed>): Promise<PatientNeed | undefined> {
    const [row] = await db.update(patientNeeds)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(patientNeeds.id, id))
      .returning();
    return row;
  }

  async deletePatientNeed(id: number): Promise<void> {
    await db.delete(patientNeeds).where(eq(patientNeeds.id, id));
  }

  // ── Clinical Outcome Analyses ─────────────────────────────────────────────

  async getClinicalOutcomeAnalyses(patientId: number): Promise<ClinicalOutcomeAnalysis[]> {
    return db.select().from(clinicalOutcomeAnalyses)
      .where(eq(clinicalOutcomeAnalyses.patientId, patientId))
      .orderBy(desc(clinicalOutcomeAnalyses.createdAt));
  }

  async getClinicalOutcomeAnalysis(id: number): Promise<ClinicalOutcomeAnalysis | undefined> {
    const [row] = await db.select().from(clinicalOutcomeAnalyses).where(eq(clinicalOutcomeAnalyses.id, id));
    return row;
  }

  async createClinicalOutcomeAnalysis(data: InsertClinicalOutcomeAnalysis): Promise<ClinicalOutcomeAnalysis> {
    const [row] = await db.insert(clinicalOutcomeAnalyses).values(data).returning();
    return row;
  }

  async updateClinicalOutcomeAnalysis(id: number, updates: Partial<InsertClinicalOutcomeAnalysis>): Promise<ClinicalOutcomeAnalysis | undefined> {
    const [row] = await db.update(clinicalOutcomeAnalyses)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(clinicalOutcomeAnalyses.id, id))
      .returning();
    return row;
  }

  async deleteClinicalOutcomeAnalysis(id: number): Promise<void> {
    await db.delete(clinicalOutcomeAnalyses).where(eq(clinicalOutcomeAnalyses.id, id));
  }

  // ── Patient Enrollment Snapshots ──────────────────────────────────────────

  async getPatientEnrollmentSnapshots(patientId: number, enrollmentId?: number): Promise<PatientEnrollmentSnapshot[]> {
    const conditions = [eq(patientEnrollmentSnapshots.patientId, patientId)];
    if (enrollmentId !== undefined) conditions.push(eq(patientEnrollmentSnapshots.enrollmentId, enrollmentId));
    return db.select().from(patientEnrollmentSnapshots).where(and(...conditions)).orderBy(desc(patientEnrollmentSnapshots.createdAt));
  }

  async getPatientEnrollmentSnapshot(id: number): Promise<PatientEnrollmentSnapshot | undefined> {
    const [row] = await db.select().from(patientEnrollmentSnapshots).where(eq(patientEnrollmentSnapshots.id, id));
    return row;
  }

  async createPatientEnrollmentSnapshot(data: InsertPatientEnrollmentSnapshot): Promise<PatientEnrollmentSnapshot> {
    const [row] = await db.insert(patientEnrollmentSnapshots).values(data).returning();
    return row;
  }

  async updatePatientEnrollmentSnapshot(id: number, updates: Partial<InsertPatientEnrollmentSnapshot>): Promise<PatientEnrollmentSnapshot | undefined> {
    const [row] = await db.update(patientEnrollmentSnapshots)
      .set(updates)
      .where(eq(patientEnrollmentSnapshots.id, id))
      .returning();
    return row;
  }

  async deletePatientEnrollmentSnapshot(id: number): Promise<void> {
    await db.delete(patientEnrollmentSnapshots).where(eq(patientEnrollmentSnapshots.id, id));
  }

  // ── Polypharmacy Query ────────────────────────────────────────────────────

  async getPatientsWithPolypharmacy(practiceId?: number, threshold = 9): Promise<{ patientId: number; activeMedCount: number }[]> {
    const medsQuery = db
      .select({
        patientId: patientMedications.patientId,
        activeMedCount: sql<number>`count(*)::int`,
      })
      .from(patientMedications)
      .where(eq(patientMedications.isActive, true))
      .groupBy(patientMedications.patientId)
      .having(sql`count(*) >= ${threshold}`);

    if (practiceId) {
      const patientIds = await db
        .select({ id: patients.id })
        .from(patients)
        .where(eq(patients.practiceId, practiceId));
      const ids = patientIds.map(p => p.id);
      if (ids.length === 0) return [];
      return db
        .select({
          patientId: patientMedications.patientId,
          activeMedCount: sql<number>`count(*)::int`,
        })
        .from(patientMedications)
        .where(and(eq(patientMedications.isActive, true), inArray(patientMedications.patientId, ids)))
        .groupBy(patientMedications.patientId)
        .having(sql`count(*) >= ${threshold}`);
    }

    return medsQuery;
  }

  // ── Vitals Trend ─────────────────────────────────────────────────────────

  async getVitalsTrend(patientId: number, vitalType: string): Promise<PatientVital[]> {
    return db.select().from(patientVitals)
      .where(and(eq(patientVitals.patientId, patientId), eq(patientVitals.vitalType, vitalType)))
      .orderBy(patientVitals.readingDate, patientVitals.recordedAt);
  }
}

export const storage = new DatabaseStorage();
