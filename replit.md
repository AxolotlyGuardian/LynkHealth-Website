# Lynk Health - Healthcare Care Coordination Platform

## Overview
Lynk Health is a comprehensive healthcare care coordination platform designed for Medicare patients with chronic conditions. It delivers nurse-led services such as Chronic Care Management (CCM), Remote Patient Monitoring (RPM), and Behavioral Health Integration (BHI). The platform aims to improve patient outcomes, generate significant annual savings, and ensure high patient retention through quality, local care, with a vision for national expansion. It includes a marketing website and a revenue calculator to support its business goals.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture
The platform features a professional healthcare design using shadcn/ui, CSS custom properties with HSL color system, and golden amber accents. The frontend is built with React 18, TypeScript, Wouter for routing, Tailwind CSS, Vite, TanStack Query for state management, and React Hook Form with Zod for form handling. The backend uses Node.js, Express.js, and TypeScript, connected to a PostgreSQL database on Neon Database via Drizzle ORM. Session management is handled by `connect-pg-simple`.

Key features include:
- **Marketing Website**: Contact forms, service details, and a blog.
- **Admin Dashboard** (`/admin`): The primary internal staff workspace for Lynk Health employees. Contains two sidebar sections: **Operations** (practice management, billing, analytics, staffing, user management, audit, etc.) and **Care Team Tools** (patients, worklists, tasks, communications hub, messages, schedule, encounters, care templates, forms, population health, care gap tracking, alerts center, clinic profiles, admin reports, outreach rules, automation rules, clinical analytics, ERA/EOB). Care coordinators get a floating TimeTracker widget here. This is where all clinical management and editing capabilities live.
- **Clinical Portal** (`/clinical/*`): Intended to become a simplified read-only view for external practice users (physicians and practice staff) to monitor their enrolled patients. Currently still has full capabilities — Phase 2 will strip it down to: patient list (read-only, practice-scoped), patient summary, care notes/time log visibility, and two-way messaging with the Lynk care team.
- **Role-Based Access Control (RBAC)**: A 6-role system with cherry-pickable user permissions and practice assignments.
- **Multi-tenant Architecture**: Enforces practice-scoped data access for clinical routes and ensures HIPAA compliance with AES-256-GCM field-level encryption for PHI/PII, strong authentication, secure sessions, and transmission security.
- **Clinical Automation**: Includes if-then automation for creating pending screenings (e.g., PHQ-9, GAD-7) based on diagnoses, and care gap task automation for MIPS measures.
- **Competitive Expansion Features**:
    - **APCM/TCM Billing Rules**: Support for episode-based billing.
    - **SDOH Screening**: Covers 5 CMS-mandated domains with auto-generated ICD-10 Z-codes.
    - **Consent Management**: Per-enrollment consent recording.
    - **Risk and Engagement Scoring**: Computes patient scores based on various factors.
    - **Advanced Care Planning (ACP)**: Supports code status, advance directives, and goals-of-care.
    - **Population Health Panel**: Displays key metrics and patient risk distribution.
    - **TCM Countdown Worklist**: Urgency color-coded countdown for TCM patients.
    - **Care Gap Closure Dashboard**: Tracks MIPS measure closure rates.
    - **Monthly Billing CSV Export**: For program and time-based CPT codes.
    - **Outreach Rules Engine**: Automates outreach task generation based on patient engagement, contact history, and risk levels.
    - **Practice Type & Place of Service**: `practices` table stores `practiceType` (FFS/RHC/FQHC/NM) and `defaultPlaceOfService`; editable in Clinic Profile → Info tab.
    - **Configurable Worklist Columns**: Per-practice `worklistColumnConfig` (jsonb) on `clinic_profiles`; managed in Clinic Profile → Settings tab. Controls visibility of call engagement columns, provider, department, risk score, coverage, etc.
    - **Call Engagement Columns**: Worklist enriched with `daysSinceLastSuccessful`, `daysSinceLastAttempt`, `totalCallAttemptsMonth`, `unsuccessfulStreak`, `lastCallOutcome` from `call_attempts` table, plus `nextFollowUpDate` from `scheduled_followups`.
    - **CCM Code Limits per Practice**: `ccmMaxCodes99439` (default 2), `ccmMaxCodes99489`, `ccmMaxCodes99437` on `clinic_profiles`.
    - **Program Behavior Toggles**: `syncCareTeam`, `adminOnlyTeamReassignment`, `requireIcd10s`, `allowVideoVisits`, `showLoggedBy` booleans on `clinic_profiles`.
    - **Patient Mandatory Fields**: `patientMandatoryFields` (jsonb string[]) on `clinic_profiles` configuring which patient fields are required per practice.
- **Twilio Communications Hub**: Integrates SMS messaging with inbound/outbound capabilities, conversation threads, unread counts, and a Communications Hub page for both SMS and voice calls (click-to-call, call history, post-call logging).
- **AI Documentation**: SOAP note generation via Claude AI on encounter review panels, with AI follow-up suggestions and time log auto-creation.
- **Care Team Messaging**: Internal messaging system with team notes, handoffs, alerts, and follow-ups.
- **Smart Clinical Alerts**: Per-patient and practice-wide alerts for time deficits, risk scores, and overdue tasks.
- **Patient Portal**: Separate authentication system for patients to view programs, care goals, care time, and message their care team.
- **Enhanced Analytics**: Clinical Analytics dashboard with KPI cards, care quality gauges, patient status, program mix, care time trends, staff productivity, and churn-risk patient lists.
- **Clinic Profile Module**: Centralized management hub for clinic information, providers, program toggles, payer management, and care gap priority configuration, with audit logging and notifications.
- **Invoice Management**: Monthly invoice generation based on configurable billing modes.
- **Staffing and FTE Reports**: Derived from ThoroughCare time log data.
- **ERA/EOB Reconciliation**: Parsing 835 files for billing rate matching.
- **Patient Chart**: Includes MIPS quality measure analysis with over 35 measures, and an admin patient roster with various filtering options.
- **ThoroughCare Sync**: Integrates comprehensive patient data.
- **Tenovi RPM Device Integration**: Real-time device data display, device ordering, and RPM Vital Threshold Monitoring with configurable alerts.
- **Analytics Tab (Admin Dashboard)**: Six sub-tabs for comprehensive reporting on Revenue, Staff Productivity, Patient Engagement, Program Performance, Practice Deep Dive, and Time Distribution.
- **Time Gap Worklist** (`/admin` → "Time Gap Worklist" sidebar): Dedicated page for care managers showing all patients with logged time for the month, current billing tier reached, and exactly how many minutes remain to hit the next billing tier. Color-coded urgency levels (red ≤5 min, orange ≤15 min, amber ≤30 min). Supports month navigation, practice/program/urgency filters, and search. Data sourced from `tc_staff_time_logs` joined to `patients` via `thoroughcare_id`. Billing tier thresholds computed from `CMS_BILLING_RULES` in `shared/cms-billing-rules.ts`.
- **Performance**: Prioritizes validation, error handling, SEO, and cache management.

## External Dependencies
- **Database**: Neon Database (`@neondatabase/serverless`), `drizzle-orm`
- **Frontend State & Validation**: `TanStack Query` (`@tanstack/react-query`), `React Hook Form` (`@hookform/resolvers`), `zod`
- **Routing**: `wouter`
- **UI/Styling**: `@radix-ui/*`, `tailwindcss`, `lucide-react`, `class-variance-authority`, `shadcn/ui`
- **AI Integration**: Claude AI
- **EHR Integration**: AthenaOne
- **RPM Devices**: Tenovi HWI API
- **Communication**: Twilio
- **Practice Management**: ThoroughCare API
- **Session Management**: `connect-pg-simple`