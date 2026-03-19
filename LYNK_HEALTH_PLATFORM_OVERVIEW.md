# Lynk Health Platform — Comprehensive Feature & Functionality Overview

**Document Purpose:** Complete reference of all features, workflows, and functionality within the Lynk Health portal for comparative analysis.  
**Platform Version:** LynkOS (as of March 2026)  
**Compliance Standard:** HIPAA-compliant, CMS Medicare billing rules

---

## Table of Contents

1. [Platform Overview](#1-platform-overview)
2. [Architecture & Technical Stack](#2-architecture--technical-stack)
3. [User Roles & Access Control](#3-user-roles--access-control)
4. [Authentication & Security](#4-authentication--security)
5. [Public Marketing Website](#5-public-marketing-website)
6. [Clinical Platform (LynkOS)](#6-clinical-platform-lynkos)
   - 6.1 [Dashboard](#61-clinical-dashboard)
   - 6.2 [Patient Registry & Chart](#62-patient-registry--chart)
   - 6.3 [Care Programs](#63-care-programs)
   - 6.4 [Time Tracking & Billing](#64-time-tracking--billing)
   - 6.5 [Worklists](#65-worklists)
   - 6.6 [Encounters & AI Features](#66-encounters--ai-features)
   - 6.7 [Communication Center](#67-communication-center)
   - 6.8 [Population Health & Care Gaps](#68-population-health--care-gaps)
   - 6.9 [Eligibility Import](#69-eligibility-import)
   - 6.10 [Automation Rules](#610-automation-rules)
   - 6.11 [Care Plan Templates](#611-care-plan-templates)
   - 6.12 [ERA/EOB Processing](#612-eraeob-processing)
   - 6.13 [Reports & Analytics](#613-reports--analytics)
7. [Admin Platform](#7-admin-platform)
   - 7.1 [Multi-Practice Management](#71-multi-practice-management)
   - 7.2 [Staff & User Management](#72-staff--user-management)
   - 7.3 [Financial Administration](#73-financial-administration)
   - 7.4 [Integrations Management](#74-integrations-management)
   - 7.5 [Audit & Compliance](#75-audit--compliance)
   - 7.6 [Admin Reporting](#76-admin-reporting)
8. [Patient Portal](#8-patient-portal)
9. [Data Model & Core Entities](#9-data-model--core-entities)
10. [API Reference Summary](#10-api-reference-summary)
11. [Third-Party Integrations](#11-third-party-integrations)
12. [Complete Route Map](#12-complete-route-map)

---

## 1. Platform Overview

Lynk Health is a HIPAA-compliant healthcare technology platform designed for medical practices to manage and bill for Medicare value-based care programs. The platform serves as:

- A **clinical operating system (LynkOS)** for care coordinators, clinicians, and practice administrators to manage chronic care programs.
- A **public marketing website** that educates and converts prospective practice partners.
- A **patient-facing portal** that provides patients access to their care plans and secure messaging.
- An **administrative backend** for Lynk Health staff to oversee all enrolled practices.

The platform is purpose-built around **Chronic Care Management (CCM)**, **Remote Patient Monitoring (RPM)**, **Behavioral Health Integration (BHI)**, **Principal Care Management (PCM)**, **Transitional Care Management (TCM)**, **Remote Therapeutic Monitoring (RTM)**, **Advanced Primary Care Management (APCM)**, and **Annual Wellness Visits (AWV)**.

---

## 2. Architecture & Technical Stack

### Frontend
- **Framework:** React (with Vite build tooling)
- **Routing:** `wouter` (client-side SPA routing)
- **UI Components:** shadcn/ui + Radix UI primitives
- **Styling:** Tailwind CSS
- **Icons:** Lucide React, React Icons (SI)
- **Data Fetching:** TanStack Query v5 (React Query)
- **Forms:** React Hook Form + Zod validation + shadcn `<Form>` components
- **Analytics:** Google Analytics integration

### Backend
- **Runtime:** Node.js with Express.js
- **Database:** PostgreSQL with Drizzle ORM
- **Validation:** Zod schemas (shared between frontend and backend via `shared/schema.ts`)
- **Session Management:** Token-based sessions for both admin and patient portal users
- **Security:** Per-resource encryption keys for PHI data at rest

### Hosting & Infrastructure
- Containerized deployment (Dockerfile present)
- Single-port architecture: Express serves both the REST API and the Vite-compiled frontend

---

## 3. User Roles & Access Control

The platform uses Role-Based Access Control (RBAC) with six distinct roles:

| Role | Description | Key Permissions |
|---|---|---|
| **Super Admin** | Lynk Health internal staff with unrestricted access | All system features, financial data, manage all other roles including other super admins |
| **Admin** | Elevated internal staff | Full system access except financial/billing and super-admin management |
| **Care Coordinator** | Primary clinical role | Manage patients, clinical records, schedules, tasks, care plan templates, call recordings, time entries |
| **Enrollment Specialist** | Pipeline-focused role | Manage enrollments, patients, view clinical data and inquiries |
| **Billing Specialist** | Finance-focused role | Access billing, invoices, ERA/EOB processing, revenue reporting |
| **Practice Admin** | Scoped to a single practice | View/manage patients and clinical data limited to their assigned practice location |

Permissions are enforced at both the API route level (server-side) and UI level (conditional rendering). A user can be assigned to one or more practices, with their role applied per practice context.

---

## 4. Authentication & Security

### Admin/Clinical Authentication
- **Username & password** login at `/admin/login`
- **Forgot Password / Reset Password** self-service flow via email
- **Multi-Factor Authentication (MFA):**
  - TOTP-based (time-based one-time password)
  - Setup wizard at `/admin/mfa-setup`
  - Verification at `/admin/mfa-verify`
  - Backup codes generated and stored (hashed)
  - MFA can be disabled by a super admin
  - Status endpoint: `GET /api/admin/mfa/status`

### Patient Portal Authentication
- Login via **MRN (Medical Record Number) + Date of Birth** — no username/password required
- Token-based session management

### HIPAA Compliance Measures
- **Audit Logging:** Every PHI access and administrative action is captured in the `audit_logs` table, including the user, resource, action type, and timestamp
- **Data Encryption:** PHI fields use per-resource encryption keys at rest
- **Session Expiration:** All sessions (admin and patient) are token-based with expiration
- **RBAC Enforcement:** All clinical API routes validate role and practice assignment before allowing access
- **Consent Tracking:** Electronic signature capture for CCM/RPM enrollment consent

---

## 5. Public Marketing Website

The public-facing website is a full marketing presence for Lynk Health with the following pages and features:

### Navigation Structure (Header)
- **Home** (`/`)
- **About** (`/about`)
- **Who We Work With** (dropdown):
  - Primary Care Practices (`/primary-care`)
  - Specialty Practices (`/specialty-practices`)
  - Hospitals & Health Systems (`/hospitals`)
  - FQHCs — Federally Qualified Health Centers (`/fqhcs`)
  - Skilled Nursing Facilities (`/snf`)
  - Home Health Agencies (`/home-health`)
- **Services** (dropdown):
  - Chronic Care Management (`/ccm`)
  - Remote Patient Monitoring (`/monitoring`)
  - Remote Therapeutic Monitoring (`/rtm`)
  - Advanced Primary Care Management (`/apcm`)
  - Behavioral Health Integration (`/bhi`)
  - Overnight On-Call Coverage (`/overnight-on-call`)
  - Chronic Wound Management (`/chronic-wound-management`)
- **How It Works** (`/how-it-works`)
- **Resources** (`/resources`)
- **Revenue Calculator** (`/calculator`)
- **Partner With Us / Contact** (`/contact`)

### Key Public Pages

#### Home Page (`/`)
Overview of the Lynk Health value proposition for medical practices.

#### Service Pages (Individual)
Dedicated landing pages for each care program explaining:
- What the program is and how it works
- Which patient populations qualify
- Medicare reimbursement details and CPT codes
- What Lynk Health handles vs. what the practice handles

#### Who We Work With Pages
Practice-type-specific value propositions tailored for primary care, specialty, hospital systems, FQHCs, SNFs, and home health agencies.

#### Revenue Calculator (`/calculator`)
An interactive tool allowing prospective practice partners to:
- Input their patient panel size
- Select applicable programs (CCM, RPM, BHI, etc.)
- Receive an estimated monthly and annual revenue projection
- View CPT code breakdowns and reimbursement rates

#### Resources (`/resources`)
A library of educational materials including:
- Billing compliance guides
- Clinical best practices
- Downloadable toolkits and onboarding guides for providers
- Blog posts (`/blog/:slug`)

#### Contact / Partner With Us (`/contact`)
Lead capture form that:
- Collects practice name, contact info, and inquiry type
- Integrates with **Mailchimp** for email list management
- Sends automated confirmation via **SendGrid**
- Stores inquiry in the `contact_inquiries` database table

#### Overnight On-Call Page (`/overnight-on-call`)
Service detail page with a dedicated lead capture form stored in `night_coverage_inquiries`.

#### Chronic Wound Management (`/chronic-wound-management`)
Service page with a **HIPAA-compliant wound care referral form**:
- Collects patient demographic and wound details
- Patient data is stored but **not emailed** (HIPAA protection)
- Data stored in `wound_care_referrals` table

#### Privacy Policy (`/privacy`)

---

## 6. Clinical Platform (LynkOS)

The clinical platform is accessible at `/clinical` and serves as the primary workspace for care coordinators and clinicians. It requires authentication and appropriate role assignment.

### 6.1 Clinical Dashboard

**Route:** `/clinical/dashboard`

The main landing page after login, surfacing real-time operational metrics:

- **Active Patients Count** — total enrolled patients across all programs
- **Pending Tasks** — outstanding care coordination tasks requiring action
- **Monthly Billable Minutes** — aggregate minutes logged toward billing thresholds
- **Program Breakdown** — patient counts by CCM, RPM, BHI, etc.
- **Revenue at Risk** — patients approaching month-end without meeting billing minimums
- **Color-coded Progress Indicators:**
  - Green: Patient has met monthly billing threshold (20+ min for CCM)
  - Yellow: Patient is partially through threshold (10–19 min)
  - Red: Patient has minimal progress (<10 min) and month-end is approaching

---

### 6.2 Patient Registry & Chart

#### Patient Registry / List View
**Route:** `/clinical/patients`

- Searchable and filterable patient roster
- Filter by: program enrollment, risk level, engagement score, care manager assignment, care gap status, consent status
- Sortable columns: name, MRN, program, assigned CM, minutes this month, risk level
- Inline status badges for care program and billing progress
- Bulk actions: assign care manager, export list

#### Patient Chart
**Route:** `/clinical/patients/:id`

The central hub for all patient documentation, organized into the following tabs:

| Tab | Contents |
|---|---|
| **Overview** | Demographics, risk score, engagement score, smart alerts banner, internal notes |
| **Conditions** | ICD-10 condition list with search/auto-fill from 75,000+ code database |
| **Medications** | Medication list with built-in drug interaction checking (e.g., Warfarin + NSAIDs flagged) |
| **Allergies** | Allergy list with severity classification |
| **Vitals** | Trending vital sign history (BP, weight, glucose, SpO2, etc.) |
| **Insurance** | Payer information, plan type, eligibility status |
| **Enrollments** | Program enrollment history, status changes, consent dates |
| **Care Plans** | Active care plan goals, interventions, and progress tracking |
| **Time Logs** | Manual and AI-generated billable time entries per program |
| **SDOH** | Social Determinants of Health screening across 5 domains |
| **ACP** | Advanced Care Planning directives and preferences |
| **Screenings** | Clinical screenings (PHQ-9 depression, fall risk, cognitive, etc.) |
| **Team Notes** | Internal care team notes (never visible to patient) |
| **Procedures** | Procedure history |
| **Immunizations** | Immunization record |
| **Labs** | Lab result history |
| **Referrals** | Referral tracking to specialists or services |
| **RPM** | Remote Patient Monitoring device readings and compliance tracking |
| **Documents** | Uploaded documents and attachments |

#### Smart Alerts Banner
Surfaces at the top of the patient chart when critical or warning conditions exist:
- High Risk flag
- Missing consent
- RPM non-compliance (fewer than 16 readings this month)
- Medication interaction detected
- Missing care plan
- Delinquent time logs

Each alert links directly to the relevant tab.

#### Risk & Engagement Scoring
- **Compute Risk** button: AI-calculates a 1–10 risk score based on diagnoses, vitals, medications, and SDOH factors
- **Compute Engagement** button: AI-calculates a 1–10 engagement score based on call history, task completion, and responsiveness
- Scores are stored and visible in the patient list and worklists for prioritization

#### Social Determinants of Health (SDOH) Screening
Structured assessment covering:
- Food insecurity (Z59.41)
- Housing instability (Z59.10)
- Transportation needs (Z59.82)
- Financial strain
- Social isolation
Results auto-generate ICD-10 codes and can trigger care plan interventions.

#### ICD-10 Search
- Live search across 75,000+ ICD-10 codes
- Auto-suggests codes based on typed diagnosis name or code number
- Adding certain codes (e.g., Diabetes, COPD, Heart Failure) triggers AI-driven CCM/RPM eligibility flags

---

### 6.3 Care Programs

The platform supports turnkey management of seven Medicare-reimbursable programs:

#### Chronic Care Management (CCM)
- **Target Population:** Patients with 2+ chronic conditions
- **Billing Threshold:** 20 minutes/month minimum
- **CPT Codes Tracked:**
  - `99490` — CCM, first 20 minutes
  - `99439` — CCM, each additional 20 minutes
  - `99487` — Complex CCM, first 60 minutes
- **Key Workflow:** Monthly outreach call → time logged → care plan reviewed/updated → claim submitted

#### Remote Patient Monitoring (RPM)
- **Target Population:** Patients using FDA-cleared monitoring devices
- **Billing Rules Tracked:**
  - `99454` — Device supply + 16-day transmission rule (patient must transmit at least 16 days per month)
  - `99457` — First 20 minutes of interactive communication per month
  - `99458` — Each additional 20 minutes
- **Device Types Supported:** Blood pressure monitors, glucometers, weight scales, pulse oximeters
- **Compliance Dashboard:** Tracks each patient's reading count toward the 16-day threshold

#### Behavioral Health Integration (BHI)
- Tracks behavioral health conditions alongside primary care
- Supports PHQ-9 depression screenings and GAD-7 anxiety screenings
- Integrated into the primary care workflow for coordinated treatment

#### Principal Care Management (PCM)
- For patients with a single complex chronic condition requiring intensive management
- CPT codes for single-condition intensive management tracked

#### Transitional Care Management (TCM)
- **Target Population:** Patients recently discharged from hospital or skilled nursing facility
- **Critical Compliance Timers:**
  - 2-day post-discharge contact required (high-complexity)
  - 7-day post-discharge contact required (moderate-complexity)
- **TCM Timeline** in worklists shows countdown to critical deadlines
- CPT codes: `99495` and `99496`

#### Remote Therapeutic Monitoring (RTM)
- Similar to RPM but for therapeutic devices (e.g., respiratory, musculoskeletal)
- Tracks device usage and therapeutic adherence

#### Advanced Primary Care Management (APCM)
- Comprehensive care management blending CCM and PCM elements
- Supports high-complexity, multi-condition patient panels

#### Annual Wellness Visit (AWV)
- Supports scheduling and documentation of Medicare Annual Wellness Visits
- Generates Health Risk Assessment (HRA) documentation

---

### 6.4 Time Tracking & Billing

Time tracking is the core operational workflow enabling Medicare billing.

#### Automated Time Capture
- The AI Encounter Summarizer automatically extracts billable minutes from call transcripts
- Non-clinical "small talk" is excluded from billable time via AI filtering
- Extracted minutes are pre-populated as time log entries for clinician review and approval

#### Manual Time Logs
Each time log entry captures:
- **Date** of service
- **Duration** (in minutes)
- **Activity Type:** Care Coordination, Phone Call, Documentation, Record Review, Care Plan Update
- **Program:** CCM, RPM, BHI, PCM, TCM, etc.
- **Notes/Description** of the activity

#### Billing Threshold Visualization
- Dashboard and worklists display progress toward monthly thresholds
- Color-coded badges:
  - Green: 20+ minutes (threshold met)
  - Yellow: 10–19 minutes (partially met)
  - Red: <10 minutes (at risk)

#### CPT Code Tracking
Automated eligibility tracking determines which CPT codes a patient qualifies for each month based on:
- Total minutes logged per program
- Number of RPM device readings
- Program enrollment status
- Consent status

---

### 6.5 Worklists

**Route:** `/clinical/worklists` and `/clinical/worklists/:programType`

Worklists provide prioritized, operational queues of patients requiring action.

#### Filtering & Sorting
- **By Status:** "Needs More Time" vs. "Monthly Complete"
- **By Risk Level:** High, Medium, Low
- **By Program:** CCM, RPM, BHI, TCM, PCM
- **By Care Manager:** Filter to a specific coordinator's panel

#### Worklist Views
- **CCM Worklist:** Patients sorted by minutes remaining to threshold
- **RPM Worklist:** Patients sorted by device readings remaining to 16-day threshold
- **TCM Worklist:** Patients sorted by days since discharge with countdown timers for 2-day and 7-day deadlines
- **BHI Worklist:** Behavioral health patients with pending screenings or follow-ups

#### Care Manager Assignment
- Displays assigned CM for each patient
- Allows reassignment of patients to different coordinators from the worklist view

---

### 6.6 Encounters & AI Features

**Route:** `/clinical/encounters`

The AI layer is the platform's most advanced differentiator, branded as the **Ambient AI Care Orchestration** system.

#### Call Recording & Transcription
- Calls placed through the platform (via Twilio Click-to-Call) are recorded with patient consent
- Audio is transcribed using AI speech-to-text services
- Transcripts are stored in the `transcripts` database table

#### AI Encounter Summarization
Powered by OpenAI GPT models, the summarizer processes call transcripts and generates:

| Output | Description |
|---|---|
| **Clinical Summary** | 2–4 sentence narrative suitable for the medical record |
| **SOAP Note** | Structured Subjective, Objective, Assessment, Plan documentation |
| **Billable Minutes** | Extracted and classified time, excluding non-clinical conversation |
| **Care Plan Updates** | Detected new problems, medication changes, and updated patient goals |
| **Risk Flags** | Auto-identified flags: medication non-adherence, symptom escalation, fall risk, SDOH concerns |
| **Follow-up Tasks** | Prioritized tasks (High/Medium/Low) generated from the conversation |

#### SOAP Note Generation
- Auto-generated SOAP notes are reviewable and editable before being committed to the patient chart
- Once committed, they appear in the Encounters tab of the patient chart

#### AI Eligibility Screening
- When ICD-10 codes matching chronic conditions (Diabetes, COPD, CHF, Hypertension, CKD, etc.) are added to the patient's conditions list, the system automatically flags the patient as a **CCM Candidate** or **RPM Candidate**

---

### 6.7 Communication Center

#### Click-to-Call (Voice)
**Route:** `/clinical/calls`

- Powered by **Twilio** programmable voice
- Browser-based calling — no separate phone hardware required
- Workflow:
  1. Clinician clicks "Call" from patient chart or worklist
  2. Twilio initiates the call and bridges the connection
  3. Call is recorded (with consent)
  4. Post-call: AI transcript and summary are generated automatically
- Inbound calls are also routed and logged
- Call status webhooks update the call session in real time

#### SMS Messaging
- Outbound SMS messages can be sent to patients from within the platform
- Message history is stored per patient

#### Secure Internal Messaging
**Route:** `/clinical/messages`

- Internal messaging between care team members
- Messages are access-controlled

---

### 6.8 Population Health & Care Gaps

#### Population Health
**Route:** `/clinical/population-health`

- Visual breakdown of the enrolled patient population by:
  - Risk level distribution (High/Medium/Low)
  - Program enrollment distribution (CCM vs. RPM vs. BHI)
  - Consent status
  - Engagement score distribution

#### Care Gap Tracking
**Route:** `/clinical/care-gap-tracking`

- Identifies patients missing key clinical actions:
  - No HbA1c in the last 6 months (diabetic patients)
  - No blood pressure reading logged (hypertensive patients)
  - Overdue screenings (PHQ-9, annual wellness, etc.)
  - Missing care plan goals
  - No contact in >30 days
- Allows bulk assignment of outreach tasks for identified care gaps

#### Alerts Center
**Route:** `/clinical/alerts-center`

- Centralized view of all active patient alerts across the practice
- Alert types: critical (red), warning (amber), informational (blue)
- Actionable from the alerts center without navigating to individual patient charts

---

### 6.9 Eligibility Import

**Route:** `/clinical/eligibility-import`

Bulk patient onboarding workflow:
1. **Download Template** — CSV template with required field structure
2. **Upload CSV** — Paste or upload a patient list from the payer or practice EHR
3. **Preview** — Review parsed records before committing (shows validation errors)
4. **Commit** — Bulk-creates patient records, assigns default program enrollment status of "Considering"

---

### 6.10 Automation Rules

**Route:** `/clinical/automation-rules`

A configurable rules engine that triggers actions based on clinical conditions:

**Trigger Types:**
- ICD-10 code added to patient chart
- Risk score exceeds threshold
- Patient has not been contacted in X days
- RPM readings below threshold
- Vitals outside defined range

**Action Types:**
- Flag patient as CCM/RPM candidate
- Create a task for the assigned care manager
- Send an internal alert
- Add to a worklist

Automation rules reduce manual triage and ensure no at-risk patient is missed.

---

### 6.11 Care Plan Templates

**Route:** `/clinical/templates`

Standardized care plan templates for each program:
- Pre-built templates for CCM, RPM, BHI, PCM
- Each template contains:
  - **Goals** — measurable patient outcomes
  - **Interventions** — clinical actions to achieve goals
  - **Frequency** — expected contact/monitoring frequency
- Templates can be applied to a patient's care plan with one click and then customized
- Practice admins can create and manage custom templates

---

### 6.12 ERA/EOB Processing

**Route:** `/clinical/era-eob`

Claims reconciliation and payment processing:
- **ERA (Electronic Remittance Advice):** Upload ERA files from payers to track claim payments and denials
- **EOB (Explanation of Benefits):** PDF/OCR parsing of EOB documents
- Reconciles submitted claims against received payments
- Tracks **paid vs. denied** claims per CPT code
- Denial reason code tracking for resubmission workflows
- Revenue at Risk reporting for unpaid or denied claims

---

### 6.13 Reports & Analytics

**Route:** `/clinical/reports` and `/clinical/analytics`

#### Financial Reports
- **Revenue Summary:** Total billed, total paid, collection rate, revenue by program (CCM, RPM, BHI)
- **Revenue Projections:** Estimated earnings based on current billable minutes before month close
- **CPT Code Distribution:** Breakdown of claims by CPT code volume and revenue
- **Revenue at Risk:** Patients who won't meet billing minimums by month-end

#### Operational Reports
- **Enrollment Pipeline:** Funnel visualization from Eligible → Pending Consent → Enrolled → Active → Billed
- **Staffing Scorecard:** Per-coordinator productivity metrics (minutes logged, tasks completed, patients managed)

#### Clinical Reports
- **RPM Compliance:** Percentage of RPM patients meeting the 16-reading threshold
- **Population Health:** Risk level distribution and trend over time
- **Clinical Outcomes:** Hypertension control rates, HbA1c averages, diabetes management metrics
- **Quality Metrics:** Consent rates, SDOH screening completion rates, care plan goal achievement rates
- **Care Plan Compliance:** Percentage of patients with current, active care plans

---

## 7. Admin Platform

**Route:** `/admin`

The admin platform is used exclusively by Lynk Health internal staff to manage all enrolled practices at a system level.

### 7.1 Multi-Practice Management

The admin dashboard provides a centralized view across all practices:
- Total patients per practice
- Program enrollment distribution per practice
- Revenue summary per practice
- Integration sync status (AthenaOne, ThoroughCare)
- Practice-level contact and configuration details

**Switch Practice Context:** Admins can switch their active practice context to act on behalf of a specific practice without requiring a separate login.

---

### 7.2 Staff & User Management

**Within `/admin/dashboard` — Staffing tab**

- Create, edit, and deactivate admin/clinical user accounts
- Assign users to practices
- Configure role assignments per practice
- Set and override granular permissions beyond base role defaults
- Monitor coordinator workload: patients assigned, tasks open, minutes logged

---

### 7.3 Financial Administration

- Global revenue dashboard across all practices
- Configure CPT billing codes and reimbursement rates per practice
- Set "allowable claim rates" and billing modes per practice
- Revenue tiers and escalation rules configuration

---

### 7.4 Integrations Management

**Within `/admin/dashboard` — Integrations tab**

| Integration | Purpose |
|---|---|
| **AthenaOne (EHR)** | Bi-directional patient record sync with AthenaOne EHR system |
| **ThoroughCare** | Sync with ThoroughCare care management platform |
| **Twilio** | Voice calling and SMS capabilities |
| **OpenAI** | AI transcription summarization and SOAP note generation |
| **SendGrid** | Transactional email notifications |
| **Mailchimp** | Marketing email list management for leads |

Integration sync status is monitored from the admin dashboard with last-sync timestamps and error counts.

---

### 7.5 Audit & Compliance

**Within `/admin/dashboard` — Audit Trail tab**

- Full HIPAA audit log of every PHI access and system action
- Filterable by: user, action type, resource type, date range
- Non-editable, append-only record for compliance purposes
- Exportable for compliance reporting

---

### 7.6 Admin Reporting

**Route:** `/admin/reports`

Tabs within the admin reporting module:

| Report Tab | Description |
|---|---|
| **Revenue Summary** | Billed vs. paid trends, revenue by program across all practices |
| **Enrollment Pipeline** | Patient funnel from eligible to enrolled across all practices |
| **RPM Compliance** | Percentage of RPM patients meeting 16-day reading requirement |
| **Clinical Outcomes** | Hypertension control, diabetes tracking, risk profiles |
| **Care Plan Compliance** | Care plan goal completion rates |
| **Cumulative Value** | Long-term value generated per practice since onboarding |
| **ACCESS Model** | Specialized reporting model for access-based care metrics |

---

## 8. Patient Portal

**Routes:** `/portal` (login) and `/portal/dashboard` (authenticated)

The patient portal provides a self-service interface for enrolled patients.

### Authentication
- Login using **MRN + Date of Birth** (no username/password to remember)
- Session token issued upon successful authentication

### Portal Features

#### Care Plan Access
- View active care plan goals and interventions
- See progress toward goals documented by the care team
- View enrolled programs (CCM, RPM, etc.)

#### Secure Messaging
- Send and receive messages with the care team
- Message thread history preserved
- Care team receives messages in the clinical platform's Messages module

#### Activity & Participation
- View monthly minutes logged toward care programs
- See RPM device reading count and 16-day compliance status
- Review participation history

#### Health Summary
- Overview of enrolled programs
- Upcoming health tasks and reminders (care team-generated)
- High-level health record summary

---

## 9. Data Model & Core Entities

The database schema is defined using Drizzle ORM for PostgreSQL.

### Core Tables

| Table | Description |
|---|---|
| `practices` | Healthcare organizations. Stores `athenaPracticeId` and `thoroughcareId` for EHR integrations. |
| `patients` | Central PHI table. Includes demographics, MRN, risk level, consent status, and assigned care manager. |
| `admin_users` | Staff accounts with roles and practice assignments. |
| `program_enrollments` | Patient participation in CCM, RPM, BHI, etc. with status and dates. |
| `patient_conditions` | ICD-10 diagnoses per patient. |
| `patient_medications` | Medication list per patient. |
| `patient_vitals` | Vital sign readings per patient. |
| `patient_allergies` | Allergy list per patient. |
| `care_plans` | Care plan header per patient per program. |
| `care_plan_items` | Individual goals and interventions within a care plan. |
| `time_logs` | Billable minutes per patient per program per date. Core billing data. |
| `call_sessions` | Twilio call metadata per patient encounter. |
| `transcripts` | AI-generated call transcripts. |
| `soap_notes` | AI-generated SOAP notes linked to call sessions. |
| `audit_logs` | Append-only HIPAA audit trail. |
| `user_mfa_config` | Encrypted TOTP secrets and hashed backup codes. |
| `patient_portal_sessions` | Token-based session records for portal users. |
| `admin_sessions` | Token-based session records for admin/clinical users. |
| `contact_inquiries` | Public contact form submissions. |
| `night_coverage_inquiries` | Overnight on-call inquiry submissions. |
| `wound_care_referrals` | Wound care referral submissions (HIPAA-protected). |

---

## 10. API Reference Summary

All API routes are prefixed with `/api`. PHI-related clinical routes are audit-logged on every request.

### Public & Core Routes
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Service health check |
| POST | `/api/contact` | Submit general contact inquiry |
| POST | `/api/contact-night-coverage` | Submit overnight coverage inquiry |
| POST | `/api/referrals/wound-care` | Submit wound care referral (HIPAA-protected) |

### Auth Routes
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/admin/login` | Admin authentication (supports MFA) |
| POST | `/api/admin/logout` | Invalidate session |
| GET | `/api/admin/me` | Current user info and permissions |
| POST | `/api/admin/switch-practice` | Switch active practice context |
| GET/PUT | `/api/admin/users/:id/practice-assignments` | Manage practice access for a user |
| GET/PUT | `/api/admin/users/:id/permissions` | Manage RBAC permissions |
| POST | `/api/admin/forgot-password` | Initiate password reset |
| POST | `/api/admin/reset-password` | Complete password reset |

### MFA Routes
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/admin/mfa/setup` | Initialize MFA setup |
| POST | `/api/admin/mfa/confirm` | Confirm TOTP code during setup |
| POST | `/api/admin/mfa/verify` | Verify MFA code at login |
| GET | `/api/admin/mfa/status` | Check MFA enrollment status |
| POST | `/api/admin/mfa/disable` | Disable MFA for a user |

### Clinical Routes (PHI — Audit Logged)
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/clinical/icd10/search` | Search ICD-10 code database |
| GET/POST | `/api/clinical/patients` | List / create patients |
| GET/PUT/DELETE | `/api/clinical/patients/:id` | Get / update / delete a patient |
| GET/POST | `/api/clinical/patients/:id/conditions` | Patient conditions |
| GET/POST | `/api/clinical/patients/:id/medications` | Patient medications |
| GET/POST | `/api/clinical/patients/:id/allergies` | Patient allergies |
| GET/POST | `/api/clinical/patients/:id/vitals` | Patient vital signs |
| GET/POST | `/api/clinical/patients/:id/insurance` | Insurance details |
| GET/POST | `/api/clinical/patients/:id/procedures` | Procedures |
| GET/POST | `/api/clinical/patients/:id/immunizations` | Immunizations |
| GET/POST | `/api/clinical/patients/:id/lab-results` | Lab results |
| GET/POST | `/api/clinical/patients/:id/screenings` | Clinical screenings |
| GET/POST | `/api/clinical/patients/:id/referrals` | Specialist referrals |
| GET/POST | `/api/clinical/patients/:id/enrollments` | Program enrollments |
| GET/POST | `/api/clinical/patients/:id/care-plans` | Care plans |
| GET/POST | `/api/clinical/patients/:id/time-logs` | Billable time entries |
| GET | `/api/clinical/alerts` | Active patient alerts |
| GET | `/api/clinical/outreach-rules` | Outreach automation rules |
| GET | `/api/clinical/automation-rules` | Clinical automation rules |

### Patient Portal Routes
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/portal/auth/login` | Patient login (MRN + DOB) |
| GET | `/api/portal/me` | Patient profile |
| GET | `/api/portal/care-plans` | Patient's active care plans |
| GET | `/api/portal/activity` | RPM/CCM activity and minutes |
| GET/POST | `/api/portal/messages` | Secure messages with care team |

### Reporting Routes
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/reports/revenue-summary` | Monthly revenue, YTD, CPT breakdown |
| GET | `/api/reports/enrollment-pipeline` | Patient funnel from eligible to enrolled |
| GET | `/api/reports/rpm-compliance` | RPM 16-day reading compliance rates |
| GET | `/api/reports/clinical-outcomes` | Hypertension, diabetes, risk profile metrics |

### Specialized Routes
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/voice/token` | Twilio client token for browser calling |
| POST | `/api/voice/call` | Initiate a Click-to-Call session |
| POST | `/api/eligibility/preview` | Preview CSV eligibility import |
| POST | `/api/eligibility/commit` | Commit bulk patient import |
| GET | `/api/eligibility/template` | Download CSV import template |
| POST | `/api/consent/sign` | Capture electronic consent signature |

---

## 11. Third-Party Integrations

| Integration | Category | Purpose |
|---|---|---|
| **Twilio** | Communication | Browser-based voice calling (Click-to-Call), inbound call routing, SMS messaging, call recording |
| **OpenAI (GPT)** | AI | Call transcript summarization, SOAP note generation, risk scoring, care plan update detection |
| **AthenaOne** | EHR | Bi-directional patient record synchronization with AthenaOne Electronic Health Record system |
| **ThoroughCare** | Care Management | Data sync with ThoroughCare care management platform |
| **SendGrid** | Email | Transactional email: password resets, contact form confirmations, notifications |
| **Mailchimp** | Marketing | Lead capture and email list management from public contact forms |
| **Google Analytics** | Analytics | Website visitor tracking and marketing funnel analytics |

---

## 12. Complete Route Map

### Public Website Routes
```
/                            — Home
/about                       — About Lynk Health
/primary-care                — Solutions for Primary Care
/specialty-practices         — Solutions for Specialty Practices
/hospitals                   — Solutions for Hospitals & Health Systems
/fqhcs                       — Solutions for FQHCs
/snf                         — Solutions for Skilled Nursing Facilities
/home-health                 — Solutions for Home Health Agencies
/ccm                         — Chronic Care Management service page
/monitoring                  — Remote Patient Monitoring service page
/rtm                         — Remote Therapeutic Monitoring service page
/apcm                        — Advanced Primary Care Management service page
/bhi                         — Behavioral Health Integration service page
/overnight-on-call           — Overnight On-Call Coverage service page
/chronic-wound-management    — Chronic Wound Management service page
/how-it-works                — How the platform works
/resources                   — Resource library
/calculator                  — Revenue calculator tool
/contact                     — Partner with us / contact form
/privacy                     — Privacy policy
/blog/:slug                  — Individual blog post pages
```

### Clinical Platform Routes
```
/clinical/dashboard          — Main clinical dashboard
/clinical/calls              — Call center and recordings
/clinical/messages           — Internal messaging inbox
/clinical/patients           — Patient registry / list
/clinical/patients/:id       — Individual patient chart (18 tabs)
/clinical/worklists          — All program worklists
/clinical/worklists/:type    — Program-specific worklist (ccm, rpm, bhi, tcm)
/clinical/tasks              — Task management
/clinical/schedule           — Scheduling calendar
/clinical/templates          — Care plan templates
/clinical/forms              — Clinical forms library
/clinical/encounters         — AI encounters / SOAP notes
/clinical/population-health  — Population health analytics
/clinical/care-gap-tracking  — Care gap identification
/clinical/alerts-center      — Active alerts across patient panel
/clinical/analytics          — Clinical analytics
/clinical/era-eob            — ERA/EOB billing reconciliation
/clinical/reports            — Practice financial and clinical reports
/clinical/eligibility-import — Bulk patient eligibility import
/clinical/users              — User management (admin only)
/clinical/automation-rules   — Automation rules engine
```

### Admin Platform Routes
```
/admin/login                 — Admin login
/admin/forgot-password       — Password reset request
/admin/reset-password        — Password reset completion
/admin/mfa-setup             — MFA enrollment
/admin/mfa-verify            — MFA verification at login
/admin/dashboard             — Main admin dashboard (tabbed)
  Overview tab               — System-wide stats
  Staffing tab               — Coordinator management
  Patients tab               — Master patient roster
  Finance tab                — Global revenue
  Integrations tab           — EHR sync status
  Calendar tab               — Scheduling view
  Calls tab                  — Call recordings management
  Time Tracking tab          — Time log oversight
  Analytics tab              — System analytics
  Inquiries tab              — Contact form leads
  Audit Trail tab            — HIPAA audit logs
/admin/reports               — Admin reporting (7 report tabs)
```

### Patient Portal Routes
```
/portal                      — Patient login (MRN + DOB)
/portal/dashboard            — Patient dashboard
```

---

*Document generated: March 2026 | Platform: Lynk Health LynkOS*
