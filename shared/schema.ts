import { pgTable, text, serial, timestamp, integer, varchar, date, boolean, real, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const PROGRAM_TYPES = ["CCM", "PCM", "BHI", "RPM", "RTM", "TCM", "APCM", "AWV", "CCCM", "CCO"] as const;
export type ProgramType = typeof PROGRAM_TYPES[number];

export const ENROLLMENT_STATUSES = ["enrolled", "not_enrolled", "inactive", "deceased", "discharged", "declined", "pending_consent"] as const;
export type EnrollmentStatus = typeof ENROLLMENT_STATUSES[number];

export const PATIENT_STATUSES = ["active", "eligible", "inactive", "unenrolled"] as const;
export type PatientStatus = typeof PATIENT_STATUSES[number];

export const UNENROLLED_REASONS = [
  "opted_out",
  "deceased",
] as const;
export type UnenrolledReason = typeof UNENROLLED_REASONS[number];

export const INACTIVE_REASONS = [
  "changed_insurance",
  "revoked",
  "declined",
  "not_qualified",
  "deceased",
  "moved_away",
  "hospitalized",
  "lost_contact",
  "provider_request",
  "other",
] as const;
export type InactiveReason = typeof INACTIVE_REASONS[number];

export const CALL_OUTCOMES = ["successful_patient", "successful_advocate", "successful_pharmacy", "successful_provider", "successful_other", "voicemail", "no_answer", "busy", "wrong_number", "other"] as const;
export type CallOutcome = typeof CALL_OUTCOMES[number];

export const CALL_CONTACT_TYPES = ["patient", "advocate", "pharmacy", "provider", "other"] as const;
export type CallContactType = typeof CALL_CONTACT_TYPES[number];

export const USER_ROLES = [
  "super_admin",
  "admin",
  "care_coordinator",
  "enrollment_specialist",
  "billing_specialist",
  "practice_admin",
] as const;
export type UserRole = typeof USER_ROLES[number];

export const CARE_TEAM_ROLES = [
  "ccm_cm",
  "rpm_cm",
  "bhi_cm",
  "supervisor",
  "clinic_nurse",
  "proxy_cm",
  "outreach_cm",
  "intake_specialist",
] as const;
export type CareTeamRole = typeof CARE_TEAM_ROLES[number];

export const CARE_TEAM_ROLE_LABELS: Record<CareTeamRole, string> = {
  ccm_cm: "CCM CM",
  rpm_cm: "RPM CM",
  bhi_cm: "BHI CM",
  supervisor: "Supervisor",
  clinic_nurse: "Clinic Nurse",
  proxy_cm: "Proxy CM",
  outreach_cm: "Outreach CM",
  intake_specialist: "Intake Specialist",
};

export const contactInquiries = pgTable("contact_inquiries", {
  id: serial("id").primaryKey(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  organizationType: text("organization_type").notNull(),
  message: text("message"),
  emailHash: text("email_hash"),
  encryptionKeyId: text("encryption_key_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertContactInquirySchema = createInsertSchema(contactInquiries).omit({
  id: true,
  createdAt: true,
  emailHash: true,
  encryptionKeyId: true,
});

export type InsertContactInquiry = z.infer<typeof insertContactInquirySchema>;
export type ContactInquiry = typeof contactInquiries.$inferSelect;

export const nightCoverageInquiries = pgTable("night_coverage_inquiries", {
  id: serial("id").primaryKey(),
  organizationName: text("organization_name").notNull(),
  contactName: text("contact_name").notNull(),
  role: text("role").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  careSetting: text("care_setting").notNull(),
  expectedVolume: text("expected_volume").notNull(),
  message: text("message"),
  emailHash: text("email_hash"),
  encryptionKeyId: text("encryption_key_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertNightCoverageInquirySchema = createInsertSchema(nightCoverageInquiries).omit({
  id: true,
  createdAt: true,
  emailHash: true,
  encryptionKeyId: true,
});

export type InsertNightCoverageInquiry = z.infer<typeof insertNightCoverageInquirySchema>;
export type NightCoverageInquiry = typeof nightCoverageInquiries.$inferSelect;

export const woundCareReferrals = pgTable("wound_care_referrals", {
  id: serial("id").primaryKey(),
  providerName: text("provider_name").notNull(),
  organization: text("organization").notNull(),
  role: text("role"),
  email: text("email").notNull(),
  phone: text("phone"),
  patientName: text("patient_name").notNull(),
  patientDob: text("patient_dob").notNull(),
  diagnosisWoundType: text("diagnosis_wound_type").notNull(),
  careSetting: text("care_setting").notNull(),
  urgency: text("urgency").notNull(),
  notes: text("notes"),
  patientNameHash: text("patient_name_hash"),
  patientDobHash: text("patient_dob_hash"),
  emailHash: text("email_hash"),
  encryptionKeyId: text("encryption_key_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertWoundCareReferralSchema = createInsertSchema(woundCareReferrals).omit({
  id: true,
  createdAt: true,
  patientNameHash: true,
  patientDobHash: true,
  emailHash: true,
  encryptionKeyId: true,
});

export type InsertWoundCareReferral = z.infer<typeof insertWoundCareReferralSchema>;
export type WoundCareReferral = typeof woundCareReferrals.$inferSelect;

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const adminUsers = pgTable("admin_users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("admin"),
  status: text("status").notNull().default("active"),
  failedLoginAttempts: integer("failed_login_attempts").default(0),
  lockedUntil: timestamp("locked_until"),
  lastPasswordChange: timestamp("last_password_change"),
  mustChangePassword: integer("must_change_password").default(0),
  proxyUserId: integer("proxy_user_id"),
  proxyStartDate: text("proxy_start_date"),
  proxyEndDate: text("proxy_end_date"),
  npi: text("npi"),
  deaNumber: text("dea_number"),
  ccmCertified: text("ccm_certified"),
  licenseState: text("license_state"),
  notificationPrefs: jsonb("notification_prefs"),
  accessibilityPrefs: jsonb("accessibility_prefs"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAdminUserSchema = createInsertSchema(adminUsers).omit({
  id: true,
  createdAt: true,
});

export type InsertAdminUser = z.infer<typeof insertAdminUserSchema>;
export type AdminUser = typeof adminUsers.$inferSelect;

export const userPracticeAssignments = pgTable("user_practice_assignments", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  department: text("department"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertUserPracticeAssignmentSchema = createInsertSchema(userPracticeAssignments).omit({
  id: true,
  createdAt: true,
});

export type InsertUserPracticeAssignment = z.infer<typeof insertUserPracticeAssignmentSchema>;
export type UserPracticeAssignment = typeof userPracticeAssignments.$inferSelect;

export const userPermissions = pgTable("user_permissions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  permission: text("permission").notNull(),
  allowed: integer("allowed").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertUserPermissionSchema = createInsertSchema(userPermissions).omit({
  id: true,
  createdAt: true,
});

export type InsertUserPermission = z.infer<typeof insertUserPermissionSchema>;
export type UserPermission = typeof userPermissions.$inferSelect;

export const adminSessions = pgTable("admin_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  lastActivity: timestamp("last_activity").defaultNow(),
  ipAddress: text("ip_address"),
  activePracticeId: integer("active_practice_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type AdminSession = typeof adminSessions.$inferSelect;

export const passwordHistory = pgTable("password_history", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type PasswordHistory = typeof passwordHistory.$inferSelect;

export const loginAttempts = pgTable("login_attempts", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  ipAddress: text("ip_address"),
  success: integer("success").notNull().default(0),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type LoginAttempt = typeof loginAttempts.$inferSelect;

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  userEmail: text("user_email"),
  userRole: text("user_role"),
  action: text("action").notNull(),
  resourceType: text("resource_type"),
  resourceId: text("resource_id"),
  details: text("details"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  outcome: text("outcome").default("success"),
  phiAccessed: integer("phi_accessed").default(0),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type AuditLog = typeof auditLogs.$inferSelect;

export const PRACTICE_TYPES = ["FFS", "RHC", "FQHC", "NM"] as const;
export type PracticeType = typeof PRACTICE_TYPES[number];

export const PLACES_OF_SERVICE = [
  "Office", "Home", "Assisted Living Facility", "Walk-in Retail Health Clinic",
  "Urgent Care Facility", "Skilled Nursing Facility", "Nursing Facility",
  "Hospice", "Independent Clinic", "Federally Qualified Health Center",
  "Public Health Clinic", "Rural Health Clinic", "Telehealth", "Other",
] as const;
export type PlaceOfService = typeof PLACES_OF_SERVICE[number];

export const practices = pgTable("practices", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  thoroughcareId: integer("thoroughcare_id"),
  thoroughcareAlias: text("thoroughcare_alias"),
  tcDepartment: text("tc_department"),
  location: text("location"),
  npi: text("npi"),
  status: text("status").notNull().default("active"),
  totalPatients: integer("total_patients").default(0),
  departments: text("departments"),
  billingMode: text("billing_mode").notNull().default("allowable_claim_rate"),
  claimRateTier: integer("claim_rate_tier").notNull().default(60),
  athenaPracticeId: text("athena_practice_id"),
  practiceType: text("practice_type"),
  defaultPlaceOfService: text("default_place_of_service"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPracticeSchema = createInsertSchema(practices).omit({
  id: true,
  createdAt: true,
});

export type InsertPractice = z.infer<typeof insertPracticeSchema>;
export type Practice = typeof practices.$inferSelect;

export const practiceLocations = pgTable("practice_locations", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  name: text("name").notNull(),
  npi: text("npi"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zipCode: text("zip_code"),
  phone: text("phone"),
  fax: text("fax"),
  primaryContact: text("primary_contact"),
  notes: text("notes"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPracticeLocationSchema = createInsertSchema(practiceLocations).omit({
  id: true,
  createdAt: true,
});

export type InsertPracticeLocation = z.infer<typeof insertPracticeLocationSchema>;
export type PracticeLocation = typeof practiceLocations.$inferSelect;

export const tcSyncLog = pgTable("tc_sync_log", {
  id: serial("id").primaryKey(),
  syncType: text("sync_type").notNull(),
  status: text("status").notNull().default("running"),
  recordsProcessed: integer("records_processed").default(0),
  details: text("details"),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export type TcSyncLog = typeof tcSyncLog.$inferSelect;

export const programSnapshots = pgTable("program_snapshots", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  department: text("department"),
  programType: text("program_type").notNull(),
  month: text("month").notNull(),
  year: integer("year").notNull(),
  patientsEnrolled: integer("patients_enrolled").default(0),
  notEnrolled: integer("not_enrolled").default(0),
  inactive: integer("inactive").default(0),
  mins0: integer("mins_0").default(0),
  mins1to4: integer("mins_1_to_4").default(0),
  mins1to9: integer("mins_1_to_9").default(0),
  mins1to29: integer("mins_1_to_29").default(0),
  mins5to9: integer("mins_5_to_9").default(0),
  mins10to14: integer("mins_10_to_14").default(0),
  mins10to19: integer("mins_10_to_19").default(0),
  mins15to19: integer("mins_15_to_19").default(0),
  mins20to39: integer("mins_20_to_39").default(0),
  mins20Plus: integer("mins_20_plus").default(0),
  mins30to59: integer("mins_30_to_59").default(0),
  mins40to59: integer("mins_40_to_59").default(0),
  mins40Plus: integer("mins_40_plus").default(0),
  mins60Plus: integer("mins_60_plus").default(0),
  patientsWithDevices: integer("patients_with_devices").default(0),
  patientsTakingReadings: integer("patients_taking_readings").default(0),
  qualifiedSuppliedDevice: integer("qualified_supplied_device").default(0),
  dueForVisit: integer("due_for_visit").default(0),
  inProgress: integer("in_progress").default(0),
  hraSent: integer("hra_sent").default(0),
  hraReceived: integer("hra_received").default(0),
  readyToFinalize: integer("ready_to_finalize").default(0),
  unknownDates: integer("unknown_dates").default(0),
  source: text("source").default("manual"),
  syncedAt: timestamp("synced_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertProgramSnapshotSchema = createInsertSchema(programSnapshots).omit({
  id: true,
  createdAt: true,
});

export type InsertProgramSnapshot = z.infer<typeof insertProgramSnapshotSchema>;
export type ProgramSnapshot = typeof programSnapshots.$inferSelect;

export const revenueSnapshots = pgTable("revenue_snapshots", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  department: text("department"),
  programType: text("program_type").notNull(),
  month: text("month").notNull(),
  year: integer("year").notNull(),
  claimCount: integer("claim_count").default(0),
  concatenatedCount: integer("concatenated_count").default(0),
  nonConcatenatedCount: integer("non_concatenated_count").default(0),
  totalRevenue: integer("total_revenue").default(0),
  source: text("source").default("thoroughcare"),
  syncedAt: timestamp("synced_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRevenueSnapshotSchema = createInsertSchema(revenueSnapshots).omit({
  id: true,
  createdAt: true,
});

export type InsertRevenueSnapshot = z.infer<typeof insertRevenueSnapshotSchema>;
export type RevenueSnapshot = typeof revenueSnapshots.$inferSelect;

export const revenueByCode = pgTable("revenue_by_code", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  department: text("department"),
  programType: text("program_type").notNull(),
  cptCode: text("cpt_code").notNull(),
  month: text("month").notNull(),
  year: integer("year").notNull(),
  claimCount: integer("claim_count").default(0),
  totalRevenue: integer("total_revenue").default(0),
  syncedAt: timestamp("synced_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRevenueByCodeSchema = createInsertSchema(revenueByCode).omit({
  id: true,
  createdAt: true,
});

export type InsertRevenueByCode = z.infer<typeof insertRevenueByCodeSchema>;
export type RevenueByCode = typeof revenueByCode.$inferSelect;

export const cptBillingCodes = pgTable("cpt_billing_codes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  description: text("description").notNull(),
  program: text("program").notNull(),
  rateCents: integer("rate_cents").notNull(),
  effectiveYear: integer("effective_year").notNull(),
  state: text("state").notNull().default("MS"),
  isActive: integer("is_active").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCptBillingCodeSchema = createInsertSchema(cptBillingCodes).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCptBillingCode = z.infer<typeof insertCptBillingCodeSchema>;
export type CptBillingCode = typeof cptBillingCodes.$inferSelect;

// ============================================================
// AMBIENT AI -- Call Recordings, Transcripts, SOAP Notes, Time Tracking
// ============================================================

export const callSessions = pgTable("call_sessions", {
  id: serial("id").primaryKey(),
  clinicianId: integer("clinician_id").notNull(),
  practiceId: integer("practice_id"),
  patientId: integer("patient_id"),
  patientReference: text("patient_reference"),
  patientReferenceHash: text("patient_reference_hash"),
  programType: text("program_type"),
  callStartedAt: timestamp("call_started_at").notNull(),
  callEndedAt: timestamp("call_ended_at"),
  durationSeconds: integer("duration_seconds"),
  billableMinutes: integer("billable_minutes"),
  status: text("status").notNull().default("recording"),
  aiSummary: text("ai_summary"),
  billingIndicators: text("billing_indicators"),
  riskFlags: text("risk_flags"),
  followupTasks: text("followup_tasks"),
  carePlanUpdates: text("care_plan_updates"),
  rnApproved: integer("rn_approved").default(0),
  rnApprovedAt: timestamp("rn_approved_at"),
  rnApprovedBy: integer("rn_approved_by"),
  rnEdits: text("rn_edits"),
  writebackStatus: text("writeback_status").default("pending"),
  encryptionKeyId: text("encryption_key_id"),
  twilioRecordingSid: text("twilio_recording_sid"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCallSessionSchema = createInsertSchema(callSessions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  patientReferenceHash: true,
  encryptionKeyId: true,
  rnApprovedAt: true,
  rnApprovedBy: true,
});

export type InsertCallSession = z.infer<typeof insertCallSessionSchema>;
export type CallSession = typeof callSessions.$inferSelect;

export const transcripts = pgTable("transcripts", {
  id: serial("id").primaryKey(),
  callSessionId: integer("call_session_id").notNull(),
  content: text("content").notNull(),
  segments: text("segments"),
  provider: text("provider"),
  languageCode: text("language_code").default("en-US"),
  confidenceScore: text("confidence_score"),
  encryptionKeyId: text("encryption_key_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTranscriptSchema = createInsertSchema(transcripts).omit({
  id: true,
  createdAt: true,
  encryptionKeyId: true,
});

export type InsertTranscript = z.infer<typeof insertTranscriptSchema>;
export type Transcript = typeof transcripts.$inferSelect;

export const soapNotes = pgTable("soap_notes", {
  id: serial("id").primaryKey(),
  callSessionId: integer("call_session_id").notNull(),
  subjective: text("subjective").notNull(),
  objective: text("objective").notNull(),
  assessment: text("assessment").notNull(),
  plan: text("plan").notNull(),
  status: text("status").notNull().default("draft"),
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at"),
  signedBy: integer("signed_by"),
  signedAt: timestamp("signed_at"),
  aiModel: text("ai_model"),
  aiConfidence: text("ai_confidence"),
  encryptionKeyId: text("encryption_key_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSoapNoteSchema = createInsertSchema(soapNotes).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  encryptionKeyId: true,
  reviewedBy: true,
  reviewedAt: true,
  signedBy: true,
  signedAt: true,
});

export type InsertSoapNote = z.infer<typeof insertSoapNoteSchema>;
export type SoapNote = typeof soapNotes.$inferSelect;

export const timeEntries = pgTable("time_entries", {
  id: serial("id").primaryKey(),
  callSessionId: integer("call_session_id"),
  clinicianId: integer("clinician_id").notNull(),
  practiceId: integer("practice_id"),
  programType: text("program_type").notNull(),
  date: text("date").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  notes: text("notes"),
  encryptionKeyId: text("encryption_key_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTimeEntrySchema = createInsertSchema(timeEntries).omit({
  id: true,
  createdAt: true,
  encryptionKeyId: true,
});

export type InsertTimeEntry = z.infer<typeof insertTimeEntrySchema>;
export type TimeEntry = typeof timeEntries.$inferSelect;

export const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;

export const adminPasswordSchema = z.string()
  .min(12, "Password must be at least 12 characters")
  .regex(/[A-Z]/, "Must contain an uppercase letter")
  .regex(/[a-z]/, "Must contain a lowercase letter")
  .regex(/[0-9]/, "Must contain a number")
  .regex(/[^A-Za-z0-9]/, "Must contain a special character");

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: adminPasswordSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// ============================================================
// Clinical Platform Tables
// ============================================================

export const patients = pgTable("patients", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  mrn: text("mrn"),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  dateOfBirth: text("date_of_birth"),
  gender: text("gender"),
  email: text("email"),
  phone: text("phone"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zipCode: text("zip_code"),
  middleName: text("middle_name"),
  emergencyContactName: text("emergency_contact_name"),
  emergencyContactPhone: text("emergency_contact_phone"),
  phoneNotes: text("phone_notes"),
  primaryProviderId: integer("primary_provider_id"),
  primaryProviderName: text("primary_provider_name"),
  assignedCareManagerId: integer("assigned_care_manager_id"),
  careManagerName: text("care_manager_name"),
  location: text("location"),
  riskLevel: text("risk_level").default("low"),
  riskScore: integer("risk_score"),
  engagementScore: integer("engagement_score"),
  status: text("status").notNull().default("active"),
  holdReason: text("hold_reason"),
  inactiveReason: text("inactive_reason"),
  inactiveReasonDetail: text("inactive_reason_detail"),
  inactiveAt: timestamp("inactive_at"),
  unenrolledReason: text("unenrolled_reason"),
  unenrolledAt: timestamp("unenrolled_at"),
  consentDate: text("consent_date"),
  consentStatus: text("consent_status").default("pending"),
  notes: text("notes"),
  chartBannerNotes: text("chart_banner_notes"),
  thoroughcareId: text("thoroughcare_id"),
  athenaonePatientId: text("athenaone_patient_id"),
  ehrSource: text("ehr_source"),
  firstNameHash: text("first_name_hash"),
  lastNameHash: text("last_name_hash"),
  emailHash: text("email_hash"),
  encryptionKeyId: text("encryption_key_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPatientSchema = createInsertSchema(patients).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  firstNameHash: true,
  lastNameHash: true,
  emailHash: true,
  encryptionKeyId: true,
});

export type InsertPatient = z.infer<typeof insertPatientSchema>;
export type Patient = typeof patients.$inferSelect;

export const patientDocuments = pgTable("patient_documents", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  fileSizeBytes: integer("file_size_bytes"),
  category: text("category").default("general"),
  description: text("description"),
  uploadedBy: integer("uploaded_by").notNull(),
  uploadedByName: text("uploaded_by_name"),
  fileData: text("file_data"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientDocumentSchema = createInsertSchema(patientDocuments).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientDocument = z.infer<typeof insertPatientDocumentSchema>;
export type PatientDocument = typeof patientDocuments.$inferSelect;

export const patientConditions = pgTable("patient_conditions", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  icdCode: text("icd_code").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("active"),
  onsetDate: text("onset_date"),
  isPrimary: integer("is_primary").default(0),
  isCurrent: integer("is_current").default(1),
  isPatientReported: integer("is_patient_reported").default(0),
  isAssessment: integer("is_assessment").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientConditionSchema = createInsertSchema(patientConditions).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientCondition = z.infer<typeof insertPatientConditionSchema>;
export type PatientCondition = typeof patientConditions.$inferSelect;

export const MEDICATION_TYPES = ["scheduled", "prn"] as const;
export type MedicationType = typeof MEDICATION_TYPES[number];

export const patientMedications = pgTable("patient_medications", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  name: text("name").notNull(),
  dosage: text("dosage"),
  frequency: text("frequency"),
  prescribedBy: text("prescribed_by"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  route: text("route"),
  source: text("source"),
  reasonTaken: text("reason_taken"),
  status: text("status").notNull().default("active"),
  notes: text("notes"),
  medicationType: text("medication_type").notNull().default("scheduled"),
  isActive: boolean("is_active").notNull().default(true),
  discontinuationReason: text("discontinuation_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientMedicationSchema = createInsertSchema(patientMedications).omit({
  id: true,
  createdAt: true,
}).extend({
  medicationType: z.enum(MEDICATION_TYPES).optional(),
});

export type InsertPatientMedication = z.infer<typeof insertPatientMedicationSchema>;
export type PatientMedication = typeof patientMedications.$inferSelect;

export const patientAllergies = pgTable("patient_allergies", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  allergen: text("allergen").notNull(),
  reaction: text("reaction"),
  severity: text("severity").default("moderate"),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientAllergySchema = createInsertSchema(patientAllergies).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientAllergy = z.infer<typeof insertPatientAllergySchema>;
export type PatientAllergy = typeof patientAllergies.$inferSelect;

export const patientImmunizations = pgTable("patient_immunizations", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  name: text("name").notNull(),
  date: text("date"),
  status: text("status").notNull().default("completed"),
  site: text("site"),
  route: text("route"),
  doseQuantity: text("dose_quantity"),
  performer: text("performer"),
  lotNumber: text("lot_number"),
  expirationDate: text("expiration_date"),
  source: text("source"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientImmunizationSchema = createInsertSchema(patientImmunizations).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientImmunization = z.infer<typeof insertPatientImmunizationSchema>;
export type PatientImmunization = typeof patientImmunizations.$inferSelect;

export const LAB_TYPES = [
  "a1c", "creatinine", "egfr", "potassium", "sodium", "bun",
  "fasting_glucose", "lipid_panel", "uric_acid", "other"
] as const;
export type LabType = typeof LAB_TYPES[number];

export const LAB_SOURCES = ["rpm_device", "patient_submitted_photo", "patient_reported_verbal", "cm_documented", "ehr_import", "manual"] as const;
export type LabSource = typeof LAB_SOURCES[number];

export const patientLabResults = pgTable("patient_lab_results", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  name: text("name").notNull(),
  status: text("status").notNull().default("final"),
  date: text("date"),
  category: text("category"),
  conclusion: text("conclusion"),
  performer: text("performer"),
  code: text("code"),
  labType: text("lab_type"),
  value: real("value"),
  unit: text("unit"),
  labDate: text("lab_date"),
  recordedDate: text("recorded_date"),
  labSource: text("lab_source"),
  clinicId: integer("clinic_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientLabResultSchema = createInsertSchema(patientLabResults).omit({
  id: true,
  createdAt: true,
}).extend({
  labType: z.enum(LAB_TYPES).optional(),
  labSource: z.enum(LAB_SOURCES).optional(),
});

export type InsertPatientLabResult = z.infer<typeof insertPatientLabResultSchema>;
export type PatientLabResult = typeof patientLabResults.$inferSelect;

export const patientScreenings = pgTable("patient_screenings", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  name: text("name").notNull(),
  status: text("status").notNull().default("completed"),
  date: text("date"),
  score: text("score"),
  interpretation: text("interpretation"),
  performer: text("performer"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientScreeningSchema = createInsertSchema(patientScreenings).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientScreening = z.infer<typeof insertPatientScreeningSchema>;
export type PatientScreening = typeof patientScreenings.$inferSelect;

export const patientProcedures = pgTable("patient_procedures", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  description: text("description").notNull(),
  procedureCode: text("procedure_code"),
  codeSystem: text("code_system"),
  status: text("status").notNull().default("completed"),
  performedDate: text("performed_date"),
  performer: text("performer"),
  category: text("category"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientProcedureSchema = createInsertSchema(patientProcedures).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientProcedure = z.infer<typeof insertPatientProcedureSchema>;
export type PatientProcedure = typeof patientProcedures.$inferSelect;

export const patientEncounters = pgTable("patient_encounters", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  encounterType: text("encounter_type").notNull().default("office-visit"),
  status: text("status").notNull().default("finished"),
  description: text("description"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  provider: text("provider"),
  location: text("location"),
  reasonCode: text("reason_code"),
  reasonDisplay: text("reason_display"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientEncounterSchema = createInsertSchema(patientEncounters).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientEncounter = z.infer<typeof insertPatientEncounterSchema>;
export type PatientEncounter = typeof patientEncounters.$inferSelect;

export const VITAL_TYPES = [
  "blood_pressure", "heart_rate", "weight", "height", "bmi", "temperature",
  "oxygen_saturation", "blood_glucose", "respiratory_rate", "pain_level", "other"
] as const;
export type VitalType = typeof VITAL_TYPES[number];

export const VITAL_SOURCES = ["rpm_device", "patient_submitted_photo", "patient_reported_verbal", "cm_documented", "ehr_import", "manual"] as const;
export type VitalSource = typeof VITAL_SOURCES[number];

export const patientVitals = pgTable("patient_vitals", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  vitalType: text("vital_type").notNull(),
  value: text("value").notNull(),
  unit: text("unit"),
  recordedAt: timestamp("recorded_at").defaultNow().notNull(),
  recordedBy: integer("recorded_by"),
  source: text("source").default("manual"),
  notes: text("notes"),
  bpSystolic: integer("bp_systolic"),
  bpDiastolic: integer("bp_diastolic"),
  readingDate: text("reading_date"),
  recordedDate: text("recorded_date"),
  clinicId: integer("clinic_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientVitalSchema = createInsertSchema(patientVitals).omit({
  id: true,
  createdAt: true,
}).extend({
  vitalType: z.enum(VITAL_TYPES),
  source: z.enum(VITAL_SOURCES).optional(),
});

export type InsertPatientVital = z.infer<typeof insertPatientVitalSchema>;
export type PatientVital = typeof patientVitals.$inferSelect;

export const patientInsurance = pgTable("patient_insurance", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  insuranceType: text("insurance_type").notNull().default("primary"),
  payerName: text("payer_name").notNull(),
  memberId: text("member_id"),
  groupNumber: text("group_number"),
  planName: text("plan_name"),
  effectiveDate: text("effective_date"),
  terminationDate: text("termination_date"),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientInsuranceSchema = createInsertSchema(patientInsurance).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientInsurance = z.infer<typeof insertPatientInsuranceSchema>;
export type PatientInsurance = typeof patientInsurance.$inferSelect;

export const programEnrollments = pgTable("program_enrollments", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  programType: text("program_type").notNull(),
  status: text("status").notNull().default("enrolled"),
  enrolledAt: timestamp("enrolled_at").defaultNow().notNull(),
  inactiveAt: timestamp("inactive_at"),
  inactiveReason: text("inactive_reason"),
  unenrolledAt: timestamp("unenrolled_at"),
  enrollingUserId: integer("enrolling_user_id"),
  consentObtained: integer("consent_obtained").default(0),
  consentDate: text("consent_date"),
  assignedCareManagerId: integer("assigned_care_manager_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertProgramEnrollmentSchema = createInsertSchema(programEnrollments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertProgramEnrollment = z.infer<typeof insertProgramEnrollmentSchema>;
export type ProgramEnrollment = typeof programEnrollments.$inferSelect;

export const carePlans = pgTable("care_plans", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  enrollmentId: integer("enrollment_id").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull().default("active"),
  createdBy: integer("created_by"),
  signedOffBy: integer("signed_off_by"),
  signedOffAt: timestamp("signed_off_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCarePlanSchema = createInsertSchema(carePlans).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCarePlan = z.infer<typeof insertCarePlanSchema>;
export type CarePlan = typeof carePlans.$inferSelect;

export const carePlanItems = pgTable("care_plan_items", {
  id: serial("id").primaryKey(),
  carePlanId: integer("care_plan_id").notNull(),
  itemType: text("item_type").notNull().default("goal"),
  description: text("description").notNull(),
  status: text("status").notNull().default("active"),
  conditionName: text("condition_name"),
  targetDate: text("target_date"),
  completedAt: timestamp("completed_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCarePlanItemSchema = createInsertSchema(carePlanItems).omit({
  id: true,
  createdAt: true,
});

export type InsertCarePlanItem = z.infer<typeof insertCarePlanItemSchema>;
export type CarePlanItem = typeof carePlanItems.$inferSelect;

export const timeLogs = pgTable("time_logs", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  enrollmentId: integer("enrollment_id"),
  userId: integer("user_id").notNull(),
  programType: text("program_type").notNull(),
  durationSeconds: integer("duration_seconds").notNull(),
  activityType: text("activity_type").notNull().default("care_coordination"),
  description: text("description"),
  logDate: text("log_date").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTimeLogSchema = createInsertSchema(timeLogs).omit({
  id: true,
  createdAt: true,
});

export type InsertTimeLog = z.infer<typeof insertTimeLogSchema>;
export type TimeLog = typeof timeLogs.$inferSelect;

export const clinicalTasks = pgTable("clinical_tasks", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id"),
  assignedTo: integer("assigned_to"),
  createdBy: integer("created_by").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  priority: text("priority").notNull().default("normal"),
  status: text("status").notNull().default("pending"),
  dueDate: text("due_date"),
  completedAt: timestamp("completed_at"),
  source: text("source").default("manual"),
  careGapMeasureId: text("care_gap_measure_id"),
  isAdminTask: boolean("is_admin_task").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicalTaskSchema = createInsertSchema(clinicalTasks).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicalTask = z.infer<typeof insertClinicalTaskSchema>;
export type ClinicalTask = typeof clinicalTasks.$inferSelect;

export const patientAssessments = pgTable("patient_assessments", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  assessmentType: text("assessment_type").notNull(),
  score: integer("score"),
  maxScore: integer("max_score"),
  riskLevel: text("risk_level"),
  responses: text("responses"),
  completedBy: integer("completed_by"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientAssessmentSchema = createInsertSchema(patientAssessments).omit({
  id: true,
  createdAt: true,
});

export type InsertPatientAssessment = z.infer<typeof insertPatientAssessmentSchema>;
export type PatientAssessment = typeof patientAssessments.$inferSelect;

export const calendarEvents = pgTable("calendar_events", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id"),
  userId: integer("user_id").notNull(),
  title: text("title").notNull(),
  eventType: text("event_type").notNull().default("call"),
  purpose: text("purpose"),
  programs: text("programs"),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time"),
  status: text("status").notNull().default("scheduled"),
  outcome: text("outcome"),
  notes: text("notes"),
  nextCallDate: timestamp("next_call_date"),
  isLocked: boolean("is_locked").default(false),
  isAllDay: boolean("is_all_day").default(false),
  durationMinutes: integer("duration_minutes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCalendarEventSchema = createInsertSchema(calendarEvents).omit({
  id: true,
  createdAt: true,
}).extend({
  startTime: z.coerce.date(),
  endTime: z.coerce.date().optional().nullable(),
  nextCallDate: z.coerce.date().optional().nullable(),
});

export type InsertCalendarEvent = z.infer<typeof insertCalendarEventSchema>;
export type CalendarEvent = typeof calendarEvents.$inferSelect;

// ─── SDOH Assessments ────────────────────────────────────────────────────────
// CMS-mandated 5-domain Social Determinants of Health screening (effective Jan 2025)
// Responses: "yes" | "no" | "unsure" | "declined"
// Z-codes auto-generated on positive screens
export const sdohAssessments = pgTable("sdoh_assessments", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  assessedBy: integer("assessed_by"),
  assessedAt: timestamp("assessed_at").defaultNow(),
  foodInsecurity: text("food_insecurity"),
  foodNotes: text("food_notes"),
  housingInsecurity: text("housing_insecurity"),
  housingNotes: text("housing_notes"),
  transportationNeeds: text("transportation_needs"),
  transportationNotes: text("transportation_notes"),
  utilityDifficulties: text("utility_difficulties"),
  utilityNotes: text("utility_notes"),
  interpersonalSafety: text("interpersonal_safety"),
  safetyNotes: text("safety_notes"),
  zCodes: text("z_codes"),
  overallStatus: text("overall_status").default("pending"),
  interventions: text("interventions"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSdohAssessmentSchema = createInsertSchema(sdohAssessments).omit({
  id: true,
  createdAt: true,
});
export type InsertSdohAssessment = z.infer<typeof insertSdohAssessmentSchema>;
export type SdohAssessment = typeof sdohAssessments.$inferSelect;

export const acpRecords = pgTable("acp_records", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id"),
  codeStatus: text("code_status").default("full_code"),
  advanceDirectiveStatus: text("advance_directive_status").default("unknown"),
  advanceDirectiveDate: text("advance_directive_date"),
  advanceDirectiveType: text("advance_directive_type"),
  polstStatus: text("polst_status").default("unknown"),
  polstDate: text("polst_date"),
  healthcareProxyName: text("healthcare_proxy_name"),
  healthcareProxyPhone: text("healthcare_proxy_phone"),
  healthcareProxyRelationship: text("healthcare_proxy_relationship"),
  goalsOfCareDate: text("goals_of_care_date"),
  goalsOfCareSummary: text("goals_of_care_summary"),
  lastReviewDate: text("last_review_date"),
  nextReviewDate: text("next_review_date"),
  notes: text("notes"),
  recordedBy: integer("recorded_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertAcpRecordSchema = createInsertSchema(acpRecords).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertAcpRecord = z.infer<typeof insertAcpRecordSchema>;
export type AcpRecord = typeof acpRecords.$inferSelect;

export const claims = pgTable("claims", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  enrollmentId: integer("enrollment_id"),
  practiceId: integer("practice_id").notNull(),
  programType: text("program_type").notNull(),
  cptCode: text("cpt_code").notNull(),
  icdCodes: text("icd_codes"),
  serviceDate: text("service_date").notNull(),
  totalMinutes: integer("total_minutes").default(0),
  amountCents: integer("amount_cents").default(0),
  status: text("status").notNull().default("ready"),
  submittedAt: timestamp("submitted_at"),
  paidAt: timestamp("paid_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertClaimSchema = createInsertSchema(claims).omit({
  id: true,
  createdAt: true,
});

export type InsertClaim = z.infer<typeof insertClaimSchema>;
export type Claim = typeof claims.$inferSelect;

// ============================================================
// TC Care Teams
// ============================================================

export const tcCareTeams = pgTable("tc_care_teams", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcCareTeamId: text("tc_care_team_id"),
  teamName: text("team_name"),
  category: text("category"),
  participants: text("participants"),
  lastUpdated: text("last_updated"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcCareTeamSchema = createInsertSchema(tcCareTeams).omit({ id: true, createdAt: true });
export type InsertTcCareTeam = z.infer<typeof insertTcCareTeamSchema>;
export type TcCareTeam = typeof tcCareTeams.$inferSelect;

// ============================================================
// TC Appointments
// ============================================================

export const tcAppointments = pgTable("tc_appointments", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcAppointmentId: text("tc_appointment_id"),
  status: text("status"),
  serviceType: text("service_type"),
  startDate: text("start_date"),
  description: text("description"),
  comment: text("comment"),
  participantName: text("participant_name"),
  participantRole: text("participant_role"),
  lastUpdated: text("last_updated"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcAppointmentSchema = createInsertSchema(tcAppointments).omit({ id: true, createdAt: true });
export type InsertTcAppointment = z.infer<typeof insertTcAppointmentSchema>;
export type TcAppointment = typeof tcAppointments.$inferSelect;

// ============================================================
// TC Care Plan Notes (from TC CarePlan API note field)
// ============================================================

export const tcCarePlanNotes = pgTable("tc_care_plan_notes", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcNoteId: text("tc_note_id"),
  carePlanId: integer("care_plan_id"),
  program: text("program"),
  authorRef: text("author_ref"),
  authorName: text("author_name"),
  noteDate: text("note_date"),
  noteText: text("note_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcCarePlanNoteSchema = createInsertSchema(tcCarePlanNotes).omit({ id: true, createdAt: true });
export type InsertTcCarePlanNote = z.infer<typeof insertTcCarePlanNoteSchema>;
export type TcCarePlanNote = typeof tcCarePlanNotes.$inferSelect;

// ============================================================
// TC Clinical Impressions (Clinical Review Notes)
// ============================================================

export const tcClinicalImpressions = pgTable("tc_clinical_impressions", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcImpressionId: text("tc_impression_id"),
  status: text("status"),
  description: text("description"),
  date: text("date"),
  practitionerRef: text("practitioner_ref"),
  program: text("program"),
  problemRef: text("problem_ref"),
  notes: text("notes"),
  lastUpdated: text("last_updated"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcClinicalImpressionSchema = createInsertSchema(tcClinicalImpressions).omit({ id: true, createdAt: true });
export type InsertTcClinicalImpression = z.infer<typeof insertTcClinicalImpressionSchema>;
export type TcClinicalImpression = typeof tcClinicalImpressions.$inferSelect;

// ============================================================
// TC Document References
// ============================================================

export const tcDocumentReferences = pgTable("tc_document_references", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcDocumentId: text("tc_document_id"),
  documentType: text("document_type"),
  status: text("status"),
  description: text("description"),
  date: text("date"),
  authorRef: text("author_ref"),
  contentUrl: text("content_url"),
  lastUpdated: text("last_updated"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcDocumentReferenceSchema = createInsertSchema(tcDocumentReferences).omit({ id: true, createdAt: true });
export type InsertTcDocumentReference = z.infer<typeof insertTcDocumentReferenceSchema>;
export type TcDocumentReference = typeof tcDocumentReferences.$inferSelect;

// ============================================================
// TC Patient Flags (synced from ThoroughCare)
// ============================================================

export const tcPatientFlags = pgTable("tc_patient_flags", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcFlagId: text("tc_flag_id"),
  code: text("code"),
  status: text("status").default("active"),
  lastUpdated: text("last_updated"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcPatientFlagSchema = createInsertSchema(tcPatientFlags).omit({ id: true, createdAt: true });
export type InsertTcPatientFlag = z.infer<typeof insertTcPatientFlagSchema>;
export type TcPatientFlag = typeof tcPatientFlags.$inferSelect;

// ============================================================
// Patient Flag Definitions (user-created flags)
// ============================================================

export const FLAG_COLORS = [
  "blue", "green", "red", "orange", "purple", "yellow", "pink", "teal", "gray", "indigo"
] as const;
export type FlagColor = typeof FLAG_COLORS[number];

export const patientFlagDefinitions = pgTable("patient_flag_definitions", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  color: text("color").notNull().default("blue"),
  practiceId: integer("practice_id"),
  isGlobal: boolean("is_global").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientFlagDefinitionSchema = createInsertSchema(patientFlagDefinitions).omit({ id: true, createdAt: true });
export type InsertPatientFlagDefinition = z.infer<typeof insertPatientFlagDefinitionSchema>;
export type PatientFlagDefinition = typeof patientFlagDefinitions.$inferSelect;

// ============================================================
// Patient Flag Assignments (links flags to patients)
// ============================================================

export const patientFlagAssignments = pgTable("patient_flag_assignments", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  flagDefinitionId: integer("flag_definition_id").notNull(),
  source: text("source").notNull().default("manual"),
  tcFlagId: text("tc_flag_id"),
  assignedBy: integer("assigned_by"),
  assignedAt: timestamp("assigned_at").defaultNow().notNull(),
});

export const insertPatientFlagAssignmentSchema = createInsertSchema(patientFlagAssignments).omit({ id: true, assignedAt: true });
export type InsertPatientFlagAssignment = z.infer<typeof insertPatientFlagAssignmentSchema>;
export type PatientFlagAssignment = typeof patientFlagAssignments.$inferSelect;

// ============================================================
// TC Risk Assessments
// ============================================================

export const tcRiskAssessments = pgTable("tc_risk_assessments", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcRiskId: text("tc_risk_id"),
  status: text("status"),
  date: text("date"),
  reason: text("reason"),
  basisValue: text("basis_value"),
  severityCode: text("severity_code"),
  lastUpdated: text("last_updated"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcRiskAssessmentSchema = createInsertSchema(tcRiskAssessments).omit({ id: true, createdAt: true });
export type InsertTcRiskAssessment = z.infer<typeof insertTcRiskAssessmentSchema>;
export type TcRiskAssessment = typeof tcRiskAssessments.$inferSelect;

// ============================================================
// TC Claims (from ThoroughCare billing)
// ============================================================

export const tcClaims = pgTable("tc_claims", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  tcClaimId: text("tc_claim_id"),
  status: text("status"),
  createdDate: text("created_date"),
  billablePeriodStart: text("billable_period_start"),
  billablePeriodEnd: text("billable_period_end"),
  providerRef: text("provider_ref"),
  providerName: text("provider_name"),
  careManagerRef: text("care_manager_ref"),
  careManagerName: text("care_manager_name"),
  diagnoses: text("diagnoses"),
  procedures: text("procedures"),
  submittedInfo: text("submitted_info"),
  lastUpdated: text("last_updated"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertTcClaimSchema = createInsertSchema(tcClaims).omit({ id: true, createdAt: true });
export type InsertTcClaim = z.infer<typeof insertTcClaimSchema>;
export type TcClaim = typeof tcClaims.$inferSelect;

// ============================================================
// Care Plan Templates
// ============================================================

export const carePlanTemplates = pgTable("care_plan_templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  programType: text("program_type").notNull(),
  description: text("description"),
  isActive: integer("is_active").notNull().default(1),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertCarePlanTemplateSchema = createInsertSchema(carePlanTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCarePlanTemplate = z.infer<typeof insertCarePlanTemplateSchema>;
export type CarePlanTemplate = typeof carePlanTemplates.$inferSelect;

export const carePlanTemplateItems = pgTable("care_plan_template_items", {
  id: serial("id").primaryKey(),
  templateId: integer("template_id").notNull(),
  itemType: text("item_type").notNull().default("goal"),
  description: text("description").notNull(),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCarePlanTemplateItemSchema = createInsertSchema(carePlanTemplateItems).omit({
  id: true,
  createdAt: true,
});

export type InsertCarePlanTemplateItem = z.infer<typeof insertCarePlanTemplateItemSchema>;
export type CarePlanTemplateItem = typeof carePlanTemplateItems.$inferSelect;

export const FORM_STATUSES = ["pending", "approved", "rejected"] as const;
export type FormStatus = typeof FORM_STATUSES[number];

export const poorEngagementForms = pgTable("poor_engagement_forms", {
  id: serial("id").primaryKey(),
  careManagerName: text("care_manager_name").notNull(),
  clinic: text("clinic").notNull(),
  patientName: text("patient_name").notNull(),
  patientDob: text("patient_dob").notNull(),
  guidelinesFollowed: boolean("guidelines_followed").notNull().default(false),
  notes: text("notes"),
  status: text("status").notNull().default("pending"),
  submittedBy: integer("submitted_by"),
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at"),
  reviewNotes: text("review_notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertPoorEngagementFormSchema = createInsertSchema(poorEngagementForms).omit({
  id: true,
  createdAt: true,
  reviewedBy: true,
  reviewedAt: true,
  reviewNotes: true,
});

export type InsertPoorEngagementForm = z.infer<typeof insertPoorEngagementFormSchema>;
export type PoorEngagementForm = typeof poorEngagementForms.$inferSelect;

export const billingEvaluationForms = pgTable("billing_evaluation_forms", {
  id: serial("id").primaryKey(),
  patientName: text("patient_name").notNull(),
  patientDob: text("patient_dob").notNull(),
  clinicPartnerName: text("clinic_partner_name").notNull(),
  employeeName: text("employee_name").notNull(),
  description: text("description").notNull(),
  issueType: text("issue_type").notNull(),
  issueTypeOther: text("issue_type_other"),
  patientCommunicated: boolean("patient_communicated").notNull().default(false),
  requestedAction: text("requested_action").notNull(),
  status: text("status").notNull().default("pending"),
  submittedBy: integer("submitted_by"),
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at"),
  reviewNotes: text("review_notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertBillingEvaluationFormSchema = createInsertSchema(billingEvaluationForms).omit({
  id: true,
  createdAt: true,
  reviewedBy: true,
  reviewedAt: true,
  reviewNotes: true,
});

export type InsertBillingEvaluationForm = z.infer<typeof insertBillingEvaluationFormSchema>;
export type BillingEvaluationForm = typeof billingEvaluationForms.$inferSelect;

// ============================================================
// Invoices
// ============================================================

export const invoices = pgTable("invoices", {
  id: serial("id").primaryKey(),
  invoiceNumber: text("invoice_number").notNull(),
  practiceId: integer("practice_id").notNull(),
  practiceName: text("practice_name").notNull(),
  department: text("department"),
  month: text("month").notNull(),
  year: integer("year").notNull(),
  totalAmountCents: integer("total_amount_cents").notNull().default(0),
  totalClaims: integer("total_claims").notNull().default(0),
  status: text("status").notNull().default("pending_review"),
  generatedAt: timestamp("generated_at").defaultNow(),
  reviewedBy: integer("reviewed_by"),
  reviewedAt: timestamp("reviewed_at"),
  approvedBy: integer("approved_by"),
  approvedAt: timestamp("approved_at"),
  notes: text("notes"),
});

export const insertInvoiceSchema = createInsertSchema(invoices).omit({
  id: true,
  generatedAt: true,
  reviewedBy: true,
  reviewedAt: true,
  approvedBy: true,
  approvedAt: true,
});

export type InsertInvoice = z.infer<typeof insertInvoiceSchema>;
export type Invoice = typeof invoices.$inferSelect;

export const invoiceLineItems = pgTable("invoice_line_items", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id").notNull(),
  programType: text("program_type").notNull(),
  cptCode: text("cpt_code").notNull(),
  description: text("description"),
  claimCount: integer("claim_count").notNull().default(0),
  rateCents: integer("rate_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull().default(0),
});

export const insertInvoiceLineItemSchema = createInsertSchema(invoiceLineItems).omit({
  id: true,
});

export type InsertInvoiceLineItem = z.infer<typeof insertInvoiceLineItemSchema>;
export type InvoiceLineItem = typeof invoiceLineItems.$inferSelect;

// ============================================================
// Invoice Rates (custom billing rates per CPT code for invoicing)
// ============================================================

export const invoiceRates = pgTable("invoice_rates", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id"),
  cptCode: text("cpt_code").notNull(),
  program: text("program").notNull(),
  description: text("description"),
  claimRateCents: integer("claim_rate_cents").notNull().default(0),
  invoiceRateCents: integer("invoice_rate_cents").notNull().default(0),
  effectiveYear: integer("effective_year").notNull().default(2026),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertInvoiceRateSchema = createInsertSchema(invoiceRates).omit({
  id: true,
  updatedAt: true,
});

export type InsertInvoiceRate = z.infer<typeof insertInvoiceRateSchema>;
export type InvoiceRate = typeof invoiceRates.$inferSelect;

// ============================================================
// Staff Time Logs (ThoroughCare synced practitioner time data)
// ============================================================

export const staffRoleOverrides = pgTable("staff_role_overrides", {
  id: serial("id").primaryKey(),
  staffTcId: text("staff_tc_id").notNull(),
  staffName: text("staff_name").notNull(),
  overrideRole: text("override_role").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertStaffRoleOverrideSchema = createInsertSchema(staffRoleOverrides).omit({
  id: true,
  createdAt: true,
});

export type InsertStaffRoleOverride = z.infer<typeof insertStaffRoleOverrideSchema>;
export type StaffRoleOverride = typeof staffRoleOverrides.$inferSelect;

export const tcStaffTimeLogs = pgTable("tc_staff_time_logs", {
  id: serial("id").primaryKey(),
  tcTaskId: text("tc_task_id").notNull(),
  practiceId: integer("practice_id"),
  department: text("department"),
  patientTcId: text("patient_tc_id"),
  programType: text("program_type").notNull(),
  description: text("description"),
  staffTcId: text("staff_tc_id"),
  staffName: text("staff_name"),
  staffRole: text("staff_role"),
  loggedByName: text("logged_by_name"),
  minutes: integer("minutes").notNull().default(0),
  logDate: text("log_date"),
  month: text("month").notNull(),
  year: integer("year").notNull(),
  syncedAt: timestamp("synced_at").defaultNow(),
});

export const insertTcStaffTimeLogSchema = createInsertSchema(tcStaffTimeLogs).omit({
  id: true,
  syncedAt: true,
});

export type InsertTcStaffTimeLog = z.infer<typeof insertTcStaffTimeLogSchema>;
export type TcStaffTimeLog = typeof tcStaffTimeLogs.$inferSelect;

export const prnPatientStatus = pgTable("prn_patient_status", {
  id: serial("id").primaryKey(),
  patientTcId: text("patient_tc_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  originalPracticeId: integer("original_practice_id"),
  isPrn: boolean("is_prn").notNull().default(false),
  prnReason: text("prn_reason"),
  lastContactDate: timestamp("last_contact_date"),
  prnSince: timestamp("prn_since"),
  autoFlagged: boolean("auto_flagged").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertPrnPatientStatusSchema = createInsertSchema(prnPatientStatus).omit({
  id: true,
  updatedAt: true,
});

export type InsertPrnPatientStatus = z.infer<typeof insertPrnPatientStatusSchema>;
export type PrnPatientStatus = typeof prnPatientStatus.$inferSelect;

export const eraUploads = pgTable("era_uploads", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  department: text("department"),
  month: text("month").notNull(),
  year: integer("year").notNull(),
  filename: text("filename").notNull(),
  status: text("status").notNull().default("processing"),
  totalClaims: integer("total_claims").default(0),
  totalPaidCents: integer("total_paid_cents").default(0),
  totalBilledCents: integer("total_billed_cents").default(0),
  totalAdjustmentCents: integer("total_adjustment_cents").default(0),
  matchedClaims: integer("matched_claims").default(0),
  unmatchedClaims: integer("unmatched_claims").default(0),
  uploadedBy: integer("uploaded_by"),
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
  rawContent: text("raw_content"),
  parseErrors: text("parse_errors"),
});

export const insertEraUploadSchema = createInsertSchema(eraUploads).omit({
  id: true,
  uploadedAt: true,
});

export type InsertEraUpload = z.infer<typeof insertEraUploadSchema>;
export type EraUpload = typeof eraUploads.$inferSelect;

export const eraLineItems = pgTable("era_line_items", {
  id: serial("id").primaryKey(),
  uploadId: integer("upload_id").notNull(),
  claimId: text("claim_id"),
  patientName: text("patient_name"),
  payerClaimId: text("payer_claim_id"),
  serviceDate: text("service_date"),
  cptCode: text("cpt_code"),
  modifier: text("modifier"),
  units: integer("units").default(1),
  billedCents: integer("billed_cents").default(0),
  paidCents: integer("paid_cents").default(0),
  allowedCents: integer("allowed_cents").default(0),
  adjustmentCents: integer("adjustment_cents").default(0),
  adjustmentReason: text("adjustment_reason"),
  programType: text("program_type"),
  matchStatus: text("match_status").default("pending"),
  systemRevenueCents: integer("system_revenue_cents"),
  varianceCents: integer("variance_cents"),
  notes: text("notes"),
});

export const insertEraLineItemSchema = createInsertSchema(eraLineItems).omit({
  id: true,
});

export type InsertEraLineItem = z.infer<typeof insertEraLineItemSchema>;
export type EraLineItem = typeof eraLineItems.$inferSelect;

export const callLogs = pgTable("call_logs", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  userId: integer("user_id").notNull(),
  programType: text("program_type"),
  contactType: text("contact_type").notNull().default("patient"),
  outcome: text("outcome"),
  phoneNumber: text("phone_number"),
  callDurationSeconds: integer("call_duration_seconds").default(0),
  totalSessionSeconds: integer("total_session_seconds").default(0),
  notes: text("notes"),
  callStartedAt: timestamp("call_started_at"),
  callEndedAt: timestamp("call_ended_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCallLogSchema = createInsertSchema(callLogs).omit({
  id: true,
  createdAt: true,
});

export type InsertCallLog = z.infer<typeof insertCallLogSchema>;
export type CallLog = typeof callLogs.$inferSelect;

export const thresholdAlerts = pgTable("threshold_alerts", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  enrollmentId: integer("enrollment_id"),
  programType: text("program_type").notNull(),
  userId: integer("user_id"),
  alertType: text("alert_type").notNull().default("time_below_threshold"),
  currentMinutes: integer("current_minutes").default(0),
  thresholdMinutes: integer("threshold_minutes").default(20),
  monthYear: text("month_year").notNull(),
  severity: text("severity").notNull().default("yellow"),
  isRead: boolean("is_read").notNull().default(false),
  isDismissed: boolean("is_dismissed").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertThresholdAlertSchema = createInsertSchema(thresholdAlerts).omit({
  id: true,
  createdAt: true,
});

export type InsertThresholdAlert = z.infer<typeof insertThresholdAlertSchema>;
export type ThresholdAlert = typeof thresholdAlerts.$inferSelect;

export const rpmThresholdConfigs = pgTable("rpm_threshold_configs", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  metric: text("metric").notNull(),
  highValue1: real("high_value_1"),
  lowValue1: real("low_value_1"),
  highValue2: real("high_value_2"),
  lowValue2: real("low_value_2"),
  isActive: boolean("is_active").notNull().default(true),
  notifyCareManager: boolean("notify_care_manager").notNull().default(true),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertRpmThresholdConfigSchema = createInsertSchema(rpmThresholdConfigs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertRpmThresholdConfig = z.infer<typeof insertRpmThresholdConfigSchema>;
export type RpmThresholdConfig = typeof rpmThresholdConfigs.$inferSelect;

export const rpmThresholdAlerts = pgTable("rpm_threshold_alerts", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  configId: integer("config_id").notNull(),
  metric: text("metric").notNull(),
  triggerValue: real("trigger_value").notNull(),
  triggerValue2: real("trigger_value_2"),
  thresholdDirection: text("threshold_direction").notNull(),
  thresholdValue: real("threshold_value").notNull(),
  severity: text("severity").notNull().default("warning"),
  measurementTimestamp: timestamp("measurement_timestamp"),
  isRead: boolean("is_read").notNull().default(false),
  isDismissed: boolean("is_dismissed").notNull().default(false),
  notifiedAt: timestamp("notified_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRpmThresholdAlertSchema = createInsertSchema(rpmThresholdAlerts).omit({
  id: true,
  createdAt: true,
});

export type InsertRpmThresholdAlert = z.infer<typeof insertRpmThresholdAlertSchema>;
export type RpmThresholdAlert = typeof rpmThresholdAlerts.$inferSelect;

// ─── Outreach Rules ────────────────────────────────────────────────────────────

export const outreachRules = pgTable("outreach_rules", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id"),
  name: text("name").notNull(),
  description: text("description"),
  conditionEngagementBelow: integer("condition_engagement_below"),
  conditionDaysSinceContact: integer("condition_days_since_contact"),
  conditionRiskLevel: text("condition_risk_level"),
  taskTitle: text("task_title").notNull(),
  taskPriority: text("task_priority").notNull().default("normal"),
  taskDueDays: integer("task_due_days").notNull().default(3),
  isActive: boolean("is_active").notNull().default(true),
  lastEvaluatedAt: timestamp("last_evaluated_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertOutreachRuleSchema = createInsertSchema(outreachRules).omit({
  id: true,
  lastEvaluatedAt: true,
  createdAt: true,
});

export type InsertOutreachRule = z.infer<typeof insertOutreachRuleSchema>;
export type OutreachRule = typeof outreachRules.$inferSelect;

// ─── Care Team Messages ────────────────────────────────────────────────────────

export const careTeamMessages = pgTable("care_team_messages", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  authorId: integer("author_id").notNull(),
  authorName: text("author_name").notNull(),
  message: text("message").notNull(),
  messageType: text("message_type").notNull().default("note"),
  isPinned: boolean("is_pinned").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCareTeamMessageSchema = createInsertSchema(careTeamMessages).omit({
  id: true,
  createdAt: true,
});

export type InsertCareTeamMessage = z.infer<typeof insertCareTeamMessageSchema>;
export type CareTeamMessage = typeof careTeamMessages.$inferSelect;

// ─── Patient Portal Sessions ────────────────────────────────────────────────

export const patientPortalSessions = pgTable("patient_portal_sessions", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  ipAddress: text("ip_address"),
  lastActivityAt: timestamp("last_activity_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ─── Clinical Referrals ────────────────────────────────────────────────────────

export const clinicalReferrals = pgTable("clinical_referrals", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  referralType: text("referral_type").notNull(), // specialist, imaging, lab, therapy, other
  referredTo: text("referred_to").notNull(), // provider/facility name
  referredBy: text("referred_by"), // staff who initiated
  reason: text("reason").notNull(),
  urgency: text("urgency").notNull().default("routine"), // stat, urgent, routine
  status: text("status").notNull().default("pending"), // pending, sent, scheduled, completed, cancelled
  notes: text("notes"),
  scheduledDate: text("scheduled_date"),
  completedDate: text("completed_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicalReferralSchema = createInsertSchema(clinicalReferrals).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicalReferral = z.infer<typeof insertClinicalReferralSchema>;
export type ClinicalReferral = typeof clinicalReferrals.$inferSelect;

// ─── ACCESS Model Enrollments ─────────────────────────────────────────────────

export const accessEnrollments = pgTable("access_enrollments", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  clinicalTrack: text("clinical_track").notNull(), // eCKM, CKM, MSK, BH
  enrollmentDate: text("enrollment_date"),
  carePeriodStart: text("care_period_start"),
  carePeriodEnd: text("care_period_end"),
  outcomeTargets: jsonb("outcome_targets"),
  currentOutcomeStatus: text("current_outcome_status").default("pending"), // met, not_met, pending
  oapPaymentStatus: text("oap_payment_status").default("pending"),
  withHoldStatus: text("with_hold_status").default("withheld"), // withheld, recovered, partial
  substituteServiceReceived: boolean("substitute_service_received").notNull().default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertAccessEnrollmentSchema = createInsertSchema(accessEnrollments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertAccessEnrollment = z.infer<typeof insertAccessEnrollmentSchema>;
export type AccessEnrollment = typeof accessEnrollments.$inferSelect;

// ─── Clinical Automation Rules ────────────────────────────────────────────────

export const clinicalAutomationRules = pgTable("clinical_automation_rules", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id"),
  name: text("name").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  triggerType: text("trigger_type").notNull().default("diagnosis_added"),
  triggerIcdCodes: text("trigger_icd_codes").array(),
  triggerConditionNames: text("trigger_condition_names").array(),
  actions: jsonb("actions").notNull().default([]),
  lastFiredAt: timestamp("last_fired_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertClinicalAutomationRuleSchema = createInsertSchema(clinicalAutomationRules).omit({
  id: true,
  createdAt: true,
  lastFiredAt: true,
});

export type InsertClinicalAutomationRule = z.infer<typeof insertClinicalAutomationRuleSchema>;
export type ClinicalAutomationRule = typeof clinicalAutomationRules.$inferSelect;

export const automationRuleEvents = pgTable("automation_rule_events", {
  id: serial("id").primaryKey(),
  ruleId: integer("rule_id").notNull(),
  patientId: integer("patient_id").notNull(),
  patientName: text("patient_name"),
  triggerValue: text("trigger_value"),
  actionsExecuted: jsonb("actions_executed"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type AutomationRuleEvent = typeof automationRuleEvents.$inferSelect;

// ─── Patient Care Team Members ─────────────────────────────────────────────────

export const patientCareTeamMembers = pgTable("patient_care_team_members", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  userId: integer("user_id"),
  memberName: text("member_name").notNull(),
  role: text("role").notNull(), // from CARE_TEAM_ROLES
  isPrimary: boolean("is_primary").notNull().default(false),
  startDate: text("start_date"),
  endDate: text("end_date"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPatientCareTeamMemberSchema = createInsertSchema(patientCareTeamMembers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPatientCareTeamMember = z.infer<typeof insertPatientCareTeamMemberSchema>;
export type PatientCareTeamMember = typeof patientCareTeamMembers.$inferSelect;
// ============================================================
// MFA (Multi-Factor Authentication) - V-01 Fix
// ============================================================

/**
 * Tracks pending MFA challenges during the two-step login flow.
 * After password verification succeeds, a short-lived MFA challenge is created.
 * The user must supply a valid TOTP code before a full session is issued.
 */
export const mfaPendingSessions = pgTable("mfa_pending_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  challengeToken: text("challenge_token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type MfaPendingSession = typeof mfaPendingSessions.$inferSelect;

/**
 * Stores per-user MFA configuration.
 * totpSecret is the base32-encoded TOTP secret (AES-encrypted at rest).
 * backupCodes is a JSON array of bcrypt-hashed single-use backup codes.
 */
export const userMfaConfig = pgTable("user_mfa_config", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().unique(),
  totpSecret: text("totp_secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  isEnabled: integer("is_enabled").notNull().default(0),
  enabledAt: timestamp("enabled_at"),
  lastUsedAt: timestamp("last_used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type UserMfaConfig = typeof userMfaConfig.$inferSelect;

// ============================================================
// Patient Eligibility Import - CSV Bulk Import
// ============================================================

export const eligibilityImports = pgTable("eligibility_imports", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  uploadedBy: integer("uploaded_by").notNull(),
  fileName: text("file_name").notNull(),
  totalRows: integer("total_rows").default(0),
  eligibleCount: integer("eligible_count").default(0),
  duplicateCount: integer("duplicate_count").default(0),
  errorCount: integer("error_count").default(0),
  status: text("status").notNull().default("processing"), // processing | complete | failed
  errorDetails: text("error_details"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});
export type EligibilityImport = typeof eligibilityImports.$inferSelect;

// ============================================================
// Patient Consent - e-Signature Workflow
// ============================================================

export const patientConsents = pgTable("patient_consents", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  consentType: text("consent_type").notNull().default("ccm_enrollment"), // ccm_enrollment | rpm_enrollment | general
  method: text("method").notNull().default("verbal"), // verbal | electronic | written
  signatureData: text("signature_data"),   // base64 SVG/PNG of drawn signature
  signedAt: timestamp("signed_at"),
  signedByName: text("signed_by_name"),    // patient or authorized representative name
  witnessedBy: integer("witnessed_by"),    // staff user ID who witnessed
  ipAddress: text("ip_address"),
  documentUrl: text("document_url"),       // optional link to signed PDF
  notes: text("notes"),
  isActive: integer("is_active").notNull().default(1),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertPatientConsentSchema = createInsertSchema(patientConsents).omit({
  id: true,
  createdAt: true,
});
export type InsertPatientConsent = z.infer<typeof insertPatientConsentSchema>;
export type PatientConsent = typeof patientConsents.$inferSelect;

// ============================================================
// Scheduler Log — tracks automated background job execution
// ============================================================
export const schedulerLog = pgTable("scheduler_log", {
  id: serial("id").primaryKey(),
  jobName: text("job_name").notNull(),
  status: text("status").notNull(), // started | completed | failed | skipped
  details: text("details"),         // JSON string with duration, errors, etc.
  ranAt: timestamp("ran_at").defaultNow().notNull(),
});
export type SchedulerLogEntry = typeof schedulerLog.$inferSelect;

// ============================================================
// Twilio Voice — Clinic Phone Configuration
// ============================================================
export const INBOUND_ROUTING_TYPES = ['ring_assigned_user', 'ring_group', 'voicemail', 'ivr'] as const;
export type InboundRoutingType = typeof INBOUND_ROUTING_TYPES[number];

export const clinicPhoneConfig = pgTable("clinic_phone_config", {
  id: serial("id").primaryKey(),
  clinicId: integer("clinic_id"),
  twilioPhoneNumber: text("twilio_phone_number").notNull(),
  twilioPhoneSid: text("twilio_phone_sid"),
  cnamDisplayName: text("cnam_display_name"),
  cnamRegistered: boolean("cnam_registered").default(false),
  phoneLabel: text("phone_label").default("Main Outreach Line"),
  isDefaultOutbound: boolean("is_default_outbound").default(true),
  inboundRouting: text("inbound_routing").notNull().default("ring_assigned_user"),
  inboundRingGroup: jsonb("inbound_ring_group"),
  voicemailGreetingUrl: text("voicemail_greeting_url"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicPhoneConfigSchema = createInsertSchema(clinicPhoneConfig).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicPhoneConfig = z.infer<typeof insertClinicPhoneConfigSchema>;
export type ClinicPhoneConfig = typeof clinicPhoneConfig.$inferSelect;

// ============================================================
// Twilio Voice — Voice Call Logs (separate from ambient call_logs)
// ============================================================
export const VOICE_CALL_DIRECTIONS = ['outbound', 'inbound'] as const;
export type VoiceCallDirection = typeof VOICE_CALL_DIRECTIONS[number];

export const VOICE_CALL_TYPES = ['outreach', 'outreach_returning', 'follow_up', 'care_management', 'patient_callback'] as const;
export type VoiceCallType = typeof VOICE_CALL_TYPES[number];

export const VOICE_CALL_PURPOSES = ['outreach_call', 'outreach_returning_call', 'care_plan_review', 'rpm_check', 'patient_initiated', 'other'] as const;
export type VoiceCallPurpose = typeof VOICE_CALL_PURPOSES[number];

export const VOICE_CALL_PROGRAMS = ['CCM', 'RPM', 'BHI', 'ACCESS', 'other'] as const;
export type VoiceCallProgram = typeof VOICE_CALL_PROGRAMS[number];

export const VOICE_CALL_STATUSES = ['initiated', 'ringing', 'in_progress', 'completed', 'busy', 'no_answer', 'failed', 'canceled', 'voicemail'] as const;
export type VoiceCallStatus = typeof VOICE_CALL_STATUSES[number];

export const VOICE_CALL_OUTCOMES = ['reached', 'callback_requested', 'left_voicemail', 'unable_to_leave_message', 'phone_inactive', 'unable_to_reach', 'consented', 'declined', 'ineligible'] as const;
export type VoiceCallOutcome = typeof VOICE_CALL_OUTCOMES[number];

export const voiceCallLogs = pgTable("voice_call_logs", {
  id: serial("id").primaryKey(),
  twilioCallSid: text("twilio_call_sid").unique(),
  patientId: integer("patient_id"),
  clinicId: integer("clinic_id").notNull(),
  callerUserId: integer("caller_user_id"),
  fromNumber: text("from_number").notNull(),
  toNumber: text("to_number").notNull(),
  direction: text("direction").notNull().default("outbound"),
  callType: text("call_type"),
  purpose: text("purpose"),
  program: text("program"),
  status: text("status").notNull().default("initiated"),
  outcome: text("outcome"),
  durationSeconds: integer("duration_seconds"),
  notes: text("notes"),
  callSessionId: integer("call_session_id"),
  startedAt: timestamp("started_at"),
  endedAt: timestamp("ended_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertVoiceCallLogSchema = createInsertSchema(voiceCallLogs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertVoiceCallLog = z.infer<typeof insertVoiceCallLogSchema>;
export type VoiceCallLog = typeof voiceCallLogs.$inferSelect;

// ============================================================
// Twilio Voice — Call Schedules (follow-up attempt scheduling)
// ============================================================
export const CALL_SCHEDULE_STATUSES = ['scheduled', 'completed', 'canceled'] as const;
export type CallScheduleStatus = typeof CALL_SCHEDULE_STATUSES[number];

export const voiceCallSchedules = pgTable("voice_call_schedules", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  clinicId: integer("clinic_id").notNull(),
  assignedTo: integer("assigned_to").notNull(),
  scheduledDate: date("scheduled_date").notNull(),
  scheduledTime: text("scheduled_time"),
  attemptNumber: integer("attempt_number").notNull().default(1),
  maxAttempts: integer("max_attempts").notNull().default(3),
  status: text("status").notNull().default("scheduled"),
  relatedCallLogId: integer("related_call_log_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertVoiceCallScheduleSchema = createInsertSchema(voiceCallSchedules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertVoiceCallSchedule = z.infer<typeof insertVoiceCallScheduleSchema>;
export type VoiceCallSchedule = typeof voiceCallSchedules.$inferSelect;

// ============================================================
// Twilio SMS — Message Logs (inbound/outbound patient texts)
// ============================================================
export const MESSAGE_DIRECTIONS = ['outbound', 'inbound'] as const;
export type MessageDirection = typeof MESSAGE_DIRECTIONS[number];

export const MESSAGE_STATUSES = ['queued', 'sent', 'delivered', 'undelivered', 'failed', 'received'] as const;
export type MessageStatus = typeof MESSAGE_STATUSES[number];

export const messageLogs = pgTable("message_logs", {
  id: serial("id").primaryKey(),
  twilioMessageSid: text("twilio_message_sid").unique(),
  patientId: integer("patient_id"),
  clinicId: integer("clinic_id").notNull(),
  senderUserId: integer("sender_user_id"),
  fromNumber: text("from_number").notNull(),
  toNumber: text("to_number").notNull(),
  direction: text("direction").notNull(),
  body: text("body"),
  mediaUrls: jsonb("media_urls").default([]),
  status: text("status").notNull().default("queued"),
  program: text("program"),
  sentAt: timestamp("sent_at"),
  receivedAt: timestamp("received_at"),
  deliveredAt: timestamp("delivered_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertMessageLogSchema = createInsertSchema(messageLogs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertMessageLog = z.infer<typeof insertMessageLogSchema>;
export type MessageLog = typeof messageLogs.$inferSelect;

// ============================================================
// PRN Queue Entries — submitted when a CM activates the PRN button
// ============================================================
export const prnQueueEntries = pgTable("prn_queue_entries", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  submittedByUserId: integer("submitted_by_user_id").notNull(),
  submittedByName: text("submitted_by_name"),
  status: text("status").notNull().default("pending_review"),
  totalCallAttempts: integer("total_call_attempts").notNull().default(0),
  successfulCallAttempts: integer("successful_call_attempts").notNull().default(0),
  numbersAttempted: text("numbers_attempted"),
  emergencyContactAttempted: boolean("emergency_contact_attempted").notNull().default(false),
  daysSinceLastContact: integer("days_since_last_contact"),
  lastSuccessfulContactDate: timestamp("last_successful_contact_date"),
  commHistorySummary: text("comm_history_summary"),
  reviewedByUserId: integer("reviewed_by_user_id"),
  reviewedByName: text("reviewed_by_name"),
  reviewedAt: timestamp("reviewed_at"),
  reviewNotes: text("review_notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPrnQueueEntrySchema = createInsertSchema(prnQueueEntries).omit({
  id: true,
  createdAt: true,
});

export type InsertPrnQueueEntry = z.infer<typeof insertPrnQueueEntrySchema>;
export type PrnQueueEntry = typeof prnQueueEntries.$inferSelect;

// ============================================================
// Communication Risk Alert Dismissals — logged when a CM dismisses the 60-day alert
// ============================================================
export const commRiskDismissals = pgTable("comm_risk_dismissals", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  dismissedByUserId: integer("dismissed_by_user_id").notNull(),
  dismissedByName: text("dismissed_by_name"),
  lastContactDate: timestamp("last_contact_date"),
  daysSinceContact: integer("days_since_contact"),
  dismissedAt: timestamp("dismissed_at").defaultNow().notNull(),
});

export const insertCommRiskDismissalSchema = createInsertSchema(commRiskDismissals).omit({
  id: true,
  dismissedAt: true,
});

export type InsertCommRiskDismissal = z.infer<typeof insertCommRiskDismissalSchema>;
export type CommRiskDismissal = typeof commRiskDismissals.$inferSelect;

// ── SMART Goals ───────────────────────────────────────────────────────────
export const SMART_GOAL_STATUSES = ['active', 'in_progress', 'met', 'on_hold'] as const;
export type SmartGoalStatus = typeof SMART_GOAL_STATUSES[number];

export const smartGoals = pgTable("smart_goals", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  practiceId: integer("practice_id"),
  title: text("title").notNull(),
  specific: text("specific"),
  measurable: text("measurable"),
  measurableTarget: text("measurable_target"),
  achievable: text("achievable"),
  relevant: text("relevant"),
  dueDate: text("due_date"),
  status: text("status").notNull().default("active"),
  linkedCondition: text("linked_condition"),
  linkedProgram: text("linked_program"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSmartGoalSchema = createInsertSchema(smartGoals).omit({
  id: true, createdAt: true, updatedAt: true,
});
export type InsertSmartGoal = z.infer<typeof insertSmartGoalSchema>;
export type SmartGoal = typeof smartGoals.$inferSelect;

// ============================================================
// Patient Phone Numbers — multi-number support with type labels
// ============================================================
export const PHONE_TYPES = ['cell', 'home', 'work', 'spouse', 'other'] as const;
export type PhoneType = typeof PHONE_TYPES[number];

export const patientPhones = pgTable("patient_phones", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  phoneNumber: text("phone_number").notNull(),
  phoneType: text("phone_type").notNull().default("cell"),
  label: text("label"),
  isPrimary: boolean("is_primary").notNull().default(false),
  isMobile: boolean("is_mobile"),
  carrierLookedUp: boolean("carrier_looked_up").notNull().default(false),
  attemptCount: integer("attempt_count").notNull().default(0),
  isExhausted: boolean("is_exhausted").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPatientPhoneSchema = createInsertSchema(patientPhones).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertPatientPhone = z.infer<typeof insertPatientPhoneSchema>;
export type PatientPhone = typeof patientPhones.$inferSelect;

// ============================================================
// Call Attempts — tracks each attempt per phone number
// ============================================================
export const CALL_ATTEMPT_OUTCOMES = ['reached', 'no_answer', 'voicemail', 'busy', 'wrong_number', 'disconnected', 'other'] as const;
export type CallAttemptOutcome = typeof CALL_ATTEMPT_OUTCOMES[number];

export const callAttempts = pgTable("call_attempts", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  patientPhoneId: integer("patient_phone_id"),
  phoneNumber: text("phone_number").notNull(),
  careManagerId: integer("care_manager_id").notNull(),
  outcome: text("outcome").notNull(),
  durationSeconds: integer("duration_seconds"),
  notes: text("notes"),
  voiceCallLogId: integer("voice_call_log_id"),
  attemptedAt: timestamp("attempted_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCallAttemptSchema = createInsertSchema(callAttempts).omit({
  id: true,
  createdAt: true,
});

export type InsertCallAttempt = z.infer<typeof insertCallAttemptSchema>;
export type CallAttempt = typeof callAttempts.$inferSelect;

// ============================================================
// Scheduled Follow-ups — follow-up calls created from post-call workflow
// ============================================================
export const FOLLOWUP_CALL_TYPES = ['ccm', 'rpm', 'bhi', 'outreach', 'general'] as const;
export type FollowupCallType = typeof FOLLOWUP_CALL_TYPES[number];

export const scheduledFollowups = pgTable("scheduled_followups", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  careManagerId: integer("care_manager_id").notNull(),
  scheduledDate: timestamp("scheduled_date").notNull(),
  callType: text("call_type").notNull().default("general"),
  status: text("status").notNull().default("scheduled"),
  createdFromPostCall: boolean("created_from_post_call").notNull().default(true),
  relatedCallAttemptId: integer("related_call_attempt_id"),
  calendarEventId: integer("calendar_event_id"),
  notes: text("notes"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertScheduledFollowupSchema = createInsertSchema(scheduledFollowups).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  scheduledDate: z.coerce.date(),
});

export type InsertScheduledFollowup = z.infer<typeof insertScheduledFollowupSchema>;
export type ScheduledFollowup = typeof scheduledFollowups.$inferSelect;

// Clinic Profile Module
// ============================================================

export const CLINIC_PROGRAM_TYPES = ["CCM", "RPM", "BHI", "PCM"] as const;
export type ClinicProgramType = typeof CLINIC_PROGRAM_TYPES[number];

export const CLINIC_PROGRAM_STATUSES = ["active", "stopped_enrollments", "discontinued"] as const;
export type ClinicProgramStatus = typeof CLINIC_PROGRAM_STATUSES[number];

export const PROVIDER_TYPES = ["physician", "np", "pa", "other"] as const;
export type ProviderType = typeof PROVIDER_TYPES[number];

export const CARE_GAP_PRIORITIES = ["primary", "secondary", "not_applicable"] as const;
export type CareGapPriority = typeof CARE_GAP_PRIORITIES[number];

export const PATIENT_MANDATORY_FIELD_OPTIONS = [
  "address", "careManagerId", "city", "departmentId", "ehrId", "email",
  "homePhone", "language", "mobilePhone", "physicianId", "placeOfService",
  "preferredPhone", "state", "workPhone", "zip", "riskLevel",
] as const;

export const WORKLIST_COLUMN_DEFAULTS = {
  callStatus: true,
  daysSinceLastSuccessful: true,
  daysSinceLastAttempt: false,
  totalCallAttemptsMonth: true,
  unsuccessfulStreak: true,
  followUpDate: true,
  language: false,
  provider: true,
  careManager: true,
  primaryProvider: false,
  department: true,
  riskScore: true,
  coverage: false,
  lastPcpVisit: false,
} as const;

export type WorklistColumnConfig = Partial<typeof WORKLIST_COLUMN_DEFAULTS>;

export const clinicProfiles = pgTable("clinic_profiles", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull().unique(),
  phone: text("phone"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zipCode: text("zip_code"),
  ehrSystem: text("ehr_system"),
  accountManager: text("account_manager"),
  billingContact: text("billing_contact"),
  primaryContact: text("primary_contact"),
  notes: text("notes"),
  // Billing provider type: "MD" = 100% Medicare allowable, "NP" = 85%
  billingProviderType: text("billing_provider_type").default("MD"),
  // Worklist & program configuration
  worklistColumnConfig: jsonb("worklist_column_config").$type<WorklistColumnConfig>(),
  patientMandatoryFields: jsonb("patient_mandatory_fields").$type<string[]>(),
  ccmMaxCodes99439: integer("ccm_max_codes_99439").default(2),
  ccmMaxCodes99489: integer("ccm_max_codes_99489").default(99),
  ccmMaxCodes99437: integer("ccm_max_codes_99437").default(99),
  syncCareTeam: boolean("sync_care_team").default(false),
  adminOnlyTeamReassignment: boolean("admin_only_team_reassignment").default(false),
  requireIcd10s: boolean("require_icd10s").default(false),
  allowVideoVisits: boolean("allow_video_visits").default(false),
  showLoggedBy: boolean("show_logged_by").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicProfileSchema = createInsertSchema(clinicProfiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicProfile = z.infer<typeof insertClinicProfileSchema>;
export type ClinicProfile = typeof clinicProfiles.$inferSelect;

export const clinicProviders = pgTable("clinic_providers", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  name: text("name").notNull(),
  providerType: text("provider_type").notNull().default("physician"),
  specialty: text("specialty"),
  npi: text("npi"),
  isActive: boolean("is_active").notNull().default(true),
  ccmEnabled: boolean("ccm_enabled").notNull().default(false),
  rpmEnabled: boolean("rpm_enabled").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicProviderSchema = createInsertSchema(clinicProviders).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicProvider = z.infer<typeof insertClinicProviderSchema>;
export type ClinicProvider = typeof clinicProviders.$inferSelect;

export const clinicProviderChangeLogs = pgTable("clinic_provider_change_logs", {
  id: serial("id").primaryKey(),
  providerId: integer("provider_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  changedBy: integer("changed_by").notNull(),
  changedByName: text("changed_by_name"),
  changeType: text("change_type").notNull(),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ClinicProviderChangeLog = typeof clinicProviderChangeLogs.$inferSelect;

export const clinicPrograms = pgTable("clinic_programs", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  programType: text("program_type").notNull(),
  status: text("status").notNull().default("active"),
  toggledBy: integer("toggled_by"),
  toggledByName: text("toggled_by_name"),
  toggledAt: timestamp("toggled_at").defaultNow().notNull(),
  reason: text("reason"),
  discontinueMode: text("discontinue_mode"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicProgramSchema = createInsertSchema(clinicPrograms).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicProgram = z.infer<typeof insertClinicProgramSchema>;
export type ClinicProgram = typeof clinicPrograms.$inferSelect;

export const clinicProgramLogs = pgTable("clinic_program_logs", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  programType: text("program_type").notNull(),
  action: text("action").notNull(),
  status: text("status").notNull(),
  discontinueMode: text("discontinue_mode"),
  reason: text("reason"),
  performedBy: integer("performed_by").notNull(),
  performedByName: text("performed_by_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ClinicProgramLog = typeof clinicProgramLogs.$inferSelect;

export const clinicPayers = pgTable("clinic_payers", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  payerName: text("payer_name").notNull(),
  isEnabled: boolean("is_enabled").notNull().default(true),
  toggledBy: integer("toggled_by"),
  toggledByName: text("toggled_by_name"),
  toggledAt: timestamp("toggled_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicPayerSchema = createInsertSchema(clinicPayers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicPayer = z.infer<typeof insertClinicPayerSchema>;
export type ClinicPayer = typeof clinicPayers.$inferSelect;

export const clinicPayerLogs = pgTable("clinic_payer_logs", {
  id: serial("id").primaryKey(),
  payerId: integer("payer_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  payerName: text("payer_name").notNull(),
  action: text("action").notNull(),
  performedBy: integer("performed_by").notNull(),
  performedByName: text("performed_by_name"),
  affectedPatientCount: integer("affected_patient_count").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ClinicPayerLog = typeof clinicPayerLogs.$inferSelect;

export const clinicCareGaps = pgTable("clinic_care_gaps", {
  id: serial("id").primaryKey(),
  practiceId: integer("practice_id").notNull(),
  gapName: text("gap_name").notNull(),
  gapCategory: text("gap_category"),
  priority: text("priority").notNull().default("secondary"),
  updatedBy: integer("updated_by"),
  updatedByName: text("updated_by_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicCareGapSchema = createInsertSchema(clinicCareGaps).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertClinicCareGap = z.infer<typeof insertClinicCareGapSchema>;
export type ClinicCareGap = typeof clinicCareGaps.$inferSelect;

export const clinicNotifications = pgTable("clinic_notifications", {
  id: serial("id").primaryKey(),
  recipientId: integer("recipient_id").notNull(),
  practiceId: integer("practice_id").notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  link: text("link"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ClinicNotification = typeof clinicNotifications.$inferSelect;

// ─── Patient Score History ────────────────────────────────────────────────────
export const patientScoreHistory = pgTable("patient_score_history", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  riskScore: integer("risk_score"),
  riskLevel: text("risk_level"),
  engagementScore: integer("engagement_score"),
  computedBy: integer("computed_by"),
  computedAt: timestamp("computed_at").defaultNow().notNull(),
});

export const insertPatientScoreHistorySchema = createInsertSchema(patientScoreHistory).omit({ id: true, computedAt: true });
export type InsertPatientScoreHistory = z.infer<typeof insertPatientScoreHistorySchema>;
export type PatientScoreHistory = typeof patientScoreHistory.$inferSelect;

// ─── Clinical Outcome Analyses (COA) ─────────────────────────────────────────
export const COA_OUTCOME_STATUSES = ['pending_action', 'in_progress', 'resolved', 'escalated', 'no_action_needed'] as const;
export type CoaOutcomeStatus = typeof COA_OUTCOME_STATUSES[number];

export const COA_TYPES = ['medication_review', 'care_gap', 'risk_stratification', 'fall_risk', 'chronic_disease', 'mental_health', 'social_determinants', 'transition_of_care', 'other'] as const;
export type CoaType = typeof COA_TYPES[number];

export const patientClinicalOutcomeAnalyses = pgTable("patient_clinical_outcome_analyses", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  coaType: text("coa_type").notNull().default("other"),
  triggerReason: text("trigger_reason"),
  findings: text("findings"),
  recommendedActions: text("recommended_actions"),
  outcomeStatus: text("outcome_status").notNull().default("pending_action"),
  followUpDate: text("follow_up_date"),
  createdByUserId: integer("created_by_user_id"),
  createdByName: text("created_by_name"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertPatientCoaSchema = createInsertSchema(patientClinicalOutcomeAnalyses).omit({
  id: true, createdAt: true, updatedAt: true,
});
export type InsertPatientCoa = z.infer<typeof insertPatientCoaSchema>;
export type PatientCoa = typeof patientClinicalOutcomeAnalyses.$inferSelect;

// ─── Patient Needs Tracker ────────────────────────────────────────────────────
export const PATIENT_NEED_STATUSES = ['in_progress', 'fulfilled', 'unfulfilled', 'closed'] as const;
export type PatientNeedStatus = typeof PATIENT_NEED_STATUSES[number];

export const PATIENT_NEED_TYPES = ['housing', 'food', 'transportation', 'medication_access', 'mental_health', 'social_support', 'financial', 'education', 'employment', 'legal', 'other'] as const;
export type PatientNeedType = typeof PATIENT_NEED_TYPES[number];

// ============================================================
// Patient Needs
// ============================================================

export const NEED_TYPES = [
  "transportation", "food_insecurity", "housing", "medication_cost", "utilities",
  "social_isolation", "mental_health", "substance_use", "financial", "caregiver_support",
  "health_literacy", "technology_access", "follow_up_appointment", "specialist_referral",
  "home_safety", "other"
] as const;
export type NeedType = typeof NEED_TYPES[number];

export const NEED_STATUSES = [
  "identified", "in_progress", "fulfilled", "unfulfilled_closed", "escalated"
] as const;
export type NeedStatus = typeof NEED_STATUSES[number];

export const patientNeeds = pgTable("patient_needs", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  needType: text("need_type").notNull(),
  description: text("description"),
  identifiedDate: text("identified_date"),
  identifiedByUserId: integer("identified_by_user_id"),
  status: text("status").notNull().default("identified"),
  fulfillmentDate: text("fulfillment_date"),
  fulfillmentNotes: text("fulfillment_notes"),
  attempts: integer("attempts").default(0),
  lastAttemptDate: text("last_attempt_date"),
  clinicId: integer("clinic_id"),
  assignedToUserId: integer("assigned_to_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

const _basePatientNeedSchema = createInsertSchema(patientNeeds).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  needType: z.enum(NEED_TYPES),
  status: z.enum(NEED_STATUSES).optional(),
});

export const insertPatientNeedSchema = _basePatientNeedSchema.superRefine((data, ctx) => {
  if (data.status === "unfulfilled_closed" && (!data.fulfillmentNotes || data.fulfillmentNotes.trim() === "")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fulfillmentNotes"], message: "fulfillmentNotes is required when status is unfulfilled_closed" });
  }
});

export const updatePatientNeedSchema = _basePatientNeedSchema
  .omit({ patientId: true })
  .partial()
  .superRefine((data, ctx) => {
    if (data.status === "unfulfilled_closed") {
      if (!data.fulfillmentNotes || data.fulfillmentNotes.trim() === "") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fulfillmentNotes"], message: "fulfillmentNotes is required when status is unfulfilled_closed" });
      }
    }
  });

export type InsertPatientNeed = z.infer<typeof insertPatientNeedSchema>;
export type PatientNeed = typeof patientNeeds.$inferSelect;

// ============================================================
// Clinical Outcome Analyses (COA)
// ============================================================

export const COA_ANALYSIS_TYPES = [
  "quarterly_review", "annual_review", "incident_review", "discharge_review",
  "enrollment_review", "clinical_escalation", "care_transition", "other"
] as const;
export type CoaAnalysisType = typeof COA_ANALYSIS_TYPES[number];

export const CLINICAL_OUTCOME_STATUSES = [
  "in_progress", "completed", "pending_follow_up", "escalated", "closed"
] as const;
export type ClinicalOutcomeStatus = typeof CLINICAL_OUTCOME_STATUSES[number];

export const clinicalOutcomeAnalyses = pgTable("clinical_outcome_analyses", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  cmUserId: integer("cm_user_id"),
  analysisDate: text("analysis_date").notNull(),
  analysisType: text("analysis_type").notNull(),
  triggerReason: text("trigger_reason"),
  findings: text("findings"),
  recommendedActions: text("recommended_actions"),
  actionsTaken: text("actions_taken"),
  outcomeStatus: text("outcome_status").notNull().default("in_progress"),
  followUpDate: text("follow_up_date"),
  clinicId: integer("clinic_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertClinicalOutcomeAnalysisSchema = createInsertSchema(clinicalOutcomeAnalyses).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  analysisType: z.enum(COA_ANALYSIS_TYPES),
  outcomeStatus: z.enum(CLINICAL_OUTCOME_STATUSES).optional(),
});

export const updateClinicalOutcomeAnalysisSchema = insertClinicalOutcomeAnalysisSchema
  .omit({ patientId: true })
  .partial();

export type InsertClinicalOutcomeAnalysis = z.infer<typeof insertClinicalOutcomeAnalysisSchema>;
export type ClinicalOutcomeAnalysis = typeof clinicalOutcomeAnalyses.$inferSelect;

// ============================================================
// Patient Enrollment Snapshots
// ============================================================

export const SNAPSHOT_TYPES = [
  "baseline", "3_month", "6_month", "9_month", "12_month", "discharge"
] as const;
export type SnapshotType = typeof SNAPSHOT_TYPES[number];

export const patientEnrollmentSnapshots = pgTable("patient_enrollment_snapshots", {
  id: serial("id").primaryKey(),
  patientId: integer("patient_id").notNull(),
  enrollmentId: integer("enrollment_id"),
  snapshotType: text("snapshot_type").notNull(),
  snapshotDate: text("snapshot_date").notNull(),
  bpSystolic: integer("bp_systolic"),
  bpDiastolic: integer("bp_diastolic"),
  a1c: real("a1c"),
  weight: real("weight"),
  bmi: real("bmi"),
  activeMedicationCount: integer("active_medication_count"),
  prnMedicationCount: integer("prn_medication_count"),
  activeSpecialistCount: integer("active_specialist_count"),
  activeDiagnosesCount: integer("active_diagnoses_count"),
  primaryDiagnosisCodes: text("primary_diagnosis_codes"),
  notes: text("notes"),
  createdByUserId: integer("created_by_user_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertPatientEnrollmentSnapshotSchema = createInsertSchema(patientEnrollmentSnapshots).omit({
  id: true,
  createdAt: true,
}).extend({
  snapshotType: z.enum(SNAPSHOT_TYPES),
});

export const updatePatientEnrollmentSnapshotSchema = insertPatientEnrollmentSnapshotSchema
  .omit({ patientId: true, enrollmentId: true })
  .partial();

export type InsertPatientEnrollmentSnapshot = z.infer<typeof insertPatientEnrollmentSnapshotSchema>;
export type PatientEnrollmentSnapshot = typeof patientEnrollmentSnapshots.$inferSelect;

// ============================================================
// CSV/XLSX Import Logs — for admin import utility
// ============================================================

export const csvImportLogs = pgTable("csv_import_logs", {
  id: serial("id").primaryKey(),
  sourceFilename: text("source_filename").notNull(),
  importType: text("import_type").notNull().default("vitals"),
  importedBy: integer("imported_by").notNull(),
  importedByName: text("imported_by_name"),
  rowsImported: integer("rows_imported").notNull().default(0),
  rowsSkipped: integer("rows_skipped").notNull().default(0),
  rowsErrored: integer("rows_errored").notNull().default(0),
  errorDetails: text("error_details"),
  status: text("status").notNull().default("completed"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCsvImportLogSchema = createInsertSchema(csvImportLogs).omit({
  id: true,
  createdAt: true,
});

export type InsertCsvImportLog = z.infer<typeof insertCsvImportLogSchema>;
export type CsvImportLog = typeof csvImportLogs.$inferSelect;

// ─── Team Directory ──────────────────────────────────────────────────────────
export const teamContacts = pgTable("team_contacts", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  title: text("title"),
  section: text("section").notNull(), // "admin" | "care_team" | "outreach_intake"
  sortOrder: integer("sort_order").default(0),
  isActive: boolean("is_active").default(true),
});

export const insertTeamContactSchema = createInsertSchema(teamContacts).omit({ id: true });
export type InsertTeamContact = z.infer<typeof insertTeamContactSchema>;
export type TeamContact = typeof teamContacts.$inferSelect;

export const clinicContacts = pgTable("clinic_contacts", {
  id: serial("id").primaryKey(),
  clinicName: text("clinic_name").notNull(),
  phone: text("phone"),
  teamMembers: text("team_members"),
  sortOrder: integer("sort_order").default(0),
});

export const insertClinicContactSchema = createInsertSchema(clinicContacts).omit({ id: true });
export type InsertClinicContact = z.infer<typeof insertClinicContactSchema>;
export type ClinicContact = typeof clinicContacts.$inferSelect;

