# Lynk Health — Platform Data Flow & Security Architecture

**Prepared for:** HIPAA Security Officer Review  
**Date:** March 2026  
**Platform:** Lynk Health Care Coordination Platform  
**Scope:** All data flows involving PHI/PII, external integrations, authentication, and storage

---

## 1. Platform Overview

Lynk Health is a multi-tenant, HIPAA-compliant care coordination platform serving Medicare patients with chronic conditions. It provides three distinct portal surfaces:

| Portal | URL Pattern | Users |
|--------|------------|-------|
| Admin Dashboard | `/admin/*` | Administrators, billing staff, super admins |
| Clinical Platform | `/clinical/*` | Nurses, care coordinators, care managers |
| Patient Portal | `/portal/*` | Enrolled patients |
| Marketing Site | `/` | Public (no PHI) |

All portals are served from a single Node.js/Express.js backend connected to a shared PostgreSQL database with practice-level data isolation.

---

## 2. Actors and Data Entry Points

### 2.1 Internal Users

**Nurses & Care Managers** (`/clinical/*`)
- Access patient charts, time logs, care plans, tasks, screenings, vitals
- Log billable time (CCM/RPM/BHI minutes) against patient records
- Interact with PHI on every page

**Administrators** (`/admin/*`)
- Manage practices, users, billing, invoices, analytics
- Trigger data syncs with ThoroughCare and AthenaOne
- Access HIPAA audit trail (read-only)

### 2.2 External Users

**Patients** (`/portal/*`)
- Log in with MRN + Date of Birth
- Can view active programs, care goals, monthly care time, and care team messages
- Can send messages to their care team
- Cannot modify clinical records

### 2.3 External Data Sources (Inbound)

| Source | Protocol | Data Types Received | Direction |
|--------|----------|---------------------|-----------|
| ThoroughCare API | REST (HTTPS) | Patient demographics, enrollments, conditions, care plans, medications, allergies, encounters, vitals, time logs, insurance | Inbound → DB |
| AthenaOne EHR | OAuth 2.0 + REST | Patient demographics, department, EHR IDs | Inbound → DB |
| Tenovi HWI API | REST (HTTPS) | RPM device readings (vitals), device metadata | Inbound → DB |

---

## 3. Transport Security (All Data in Transit)

All communication — browser to server and server to external APIs — is protected by:

| Control | Implementation |
|---------|---------------|
| **TLS 1.2+** | All HTTP traffic encrypted in transit via HTTPS |
| **HSTS** | `Strict-Transport-Security` header enforced |
| **CSP** | Content-Security-Policy via `helmet` middleware (blocks XSS, inline scripts) |
| **X-Frame-Options** | Set via `helmet` to prevent clickjacking |
| **CORS** | Strict allowlist — only the platform's own domain is permitted |
| **Rate Limiting** | Express `rate-limit` middleware on all API routes to prevent brute-force |
| **API Key Security** | All third-party API keys are server-side environment variables — never exposed to the client/browser |

---

## 4. Authentication & Session Management

### 4.1 Admin & Clinical Staff Login

- **Mechanism:** Username/password with bcrypt password hashing
- **Session Storage:** PostgreSQL-backed sessions via `connect-pg-simple`
- **Session Expiry:** 8-hour rolling sessions
- **MFA:** TOTP-based multi-factor authentication available
  - Configuration stored in `user_mfa_config` table (encrypted seed)
  - Pending MFA state held in `mfa_pending_sessions` table
- **Session Tokens:** Signed, encrypted cookies — not readable by client-side JavaScript

### 4.2 Patient Portal Login

- **Mechanism:** MRN + Date of Birth (no password required)
- **Token:** Server-issued 8-hour token stored in `patientPortalSessions` table
- **Scope:** Read-only access to own records; limited write access (send message)
- **Isolation:** Patient portal routes are completely separate from clinical routes; patients cannot access any `/clinical/*` or `/admin/*` endpoints

### 4.3 Role-Based Access Control (RBAC)

Six roles are enforced at the API middleware layer:

| Role | Access Level |
|------|-------------|
| `super_admin` | Full access across all practices |
| `practice_admin` | Full access within assigned practice(s) |
| `care_coordinator` | Clinical platform access; time tracker, alerts center |
| `billing_admin` | Billing/invoice data; no clinical PHI |
| `read_only` | Read-only access to assigned scope |
| `patient` | Patient portal only |

Permissions are cherry-pickable beyond base role. User-practice assignments control which practice's data each user can access.

### 4.4 Practice Context Middleware

All `/clinical/*` and `/admin/*` routes pass through a **practice context middleware** that:
1. Reads the authenticated user's practice assignment
2. Scopes all database queries to that practice
3. Returns `403 Forbidden` if a user attempts to access another practice's data

This is the primary multi-tenancy enforcement layer.

---

## 5. Application Architecture

### 5.1 Frontend

- **Framework:** React 18 + TypeScript, built with Vite
- **Routing:** Wouter (client-side, no server-side page rendering of PHI)
- **State:** TanStack Query (data fetching + caching with cache invalidation)
- **Forms:** React Hook Form + Zod schema validation (all input validated client-side before submission)
- **UI:** shadcn/ui + Tailwind CSS
- **PHI Display:** PHI is only rendered in authenticated, role-checked views; no PHI in URL parameters

### 5.2 Backend API

- **Framework:** Express.js + TypeScript on Node.js
- **Input Validation:** All request bodies validated with **Zod schemas** before processing — malformed input is rejected before reaching the database
- **ORM:** Drizzle ORM — schema-first, parameterized queries only (no raw string interpolation — no SQL injection surface)
- **Route Groups:**
  - `server/routes.ts` — Public and admin routes
  - `server/clinical-routes.ts` — All clinical PHI routes (require session + RBAC check)
  - Patient portal routes — Separate auth, separate session scope

### 5.3 Clinical Rules Engine

Automated workflows that trigger based on clinical data:
- **If-Then Automation:** When a diagnosis is entered → auto-create pending screenings (PHQ-9, GAD-7, AUDIT-C, etc.)
- **Outreach Rules Engine:** Evaluates patient engagement thresholds → auto-creates outreach tasks
- **Smart Alerts:** Generates per-patient clinical alerts (time deficit, risk score, overdue tasks)
- **Cron Scheduler:** `node-cron` manages all automated jobs (see Section 8)

---

## 6. Data Storage

### 6.1 Primary Database

- **Provider:** Neon Database (serverless PostgreSQL)
- **Connection:** `@neondatabase/serverless` driver over TLS
- **Connection String:** `DATABASE_URL` environment variable (never in source code)
- **Multi-tenancy:** Every PHI table includes a `practiceId` foreign key; all queries filter by practice

### 6.2 Key PHI Tables

| Table | PHI/PII Contained |
|-------|------------------|
| `patients` | Name, DOB, MRN, address, phone, insurance, risk/engagement scores |
| `programEnrollments` | Program participation, consent status, enrollment dates |
| `timeLogs` | Billable care minutes per patient per staff member |
| `carePlans` / `carePlanItems` | Clinical goals and interventions |
| `conditions` | ICD-10 diagnoses |
| `medications` / `allergies` | Clinical medication and allergy records |
| `encounters` | Visit notes and encounter data |
| `vitals` | Vital sign readings (height, weight, BP, glucose, etc.) |
| `sdohAssessments` | Social determinants of health screening results |
| `screenings` | PHQ-9, GAD-7, AUDIT-C, PCL-5, MoCA, CAGE results |
| `careTeamMessages` | Messages between staff and patients |
| `patientPortalSessions` | Active patient portal login tokens |
| `sessions` | Admin/clinical staff session tokens |
| `auditLogs` | HIPAA access and modification audit records |

---

## 7. PHI Protection Controls

### 7.1 Field-Level Encryption (AES-256-GCM)

Sensitive PHI/PII fields are encrypted at the application layer before storage in PostgreSQL:

- **Algorithm:** AES-256-GCM (authenticated encryption — provides both confidentiality and integrity)
- **Key Management:**
  - `PHI_ENCRYPTION_KEY` — Primary encryption key (environment variable)
  - `PHI_ENCRYPTION_KEY_ID` — Key version identifier (supports key rotation)
- **Scope:** Applied to high-sensitivity fields (names, DOB, contact info, insurance details)
- **Access Pattern:** Decryption occurs server-side only, on authorized read requests

### 7.2 HMAC Tamper Detection

- **Key:** `PHI_HMAC_KEY` (environment variable, separate from encryption key)
- **Purpose:** Each encrypted field carries an HMAC signature; the signature is verified before decryption
- **Effect:** Tampering with the database at rest is detected and rejected at read time

### 7.3 PHI-Safe Logging

- All server logs pass through a PHI redaction layer before writing
- Patient names, DOBs, MRNs, insurance numbers, and other identifiers are automatically redacted
- Error stack traces do not include PHI field values
- No PHI is written to application logs, error tracking, or console output

---

## 8. External Integrations (Outbound Data Flows)

All outbound calls are made **server-side only** — the browser never communicates directly with third-party services.

### 8.1 ThoroughCare API
- **Direction:** Inbound to Lynk Health DB
- **Trigger:** Admin-initiated full sync, historical sync, or nightly cron (2:00 AM ET)
- **Data:** Patient demographics, enrollments, time logs, conditions, care plans, vitals
- **Auth:** API key (`THOROUGHCARE_API_KEY` environment variable)
- **PHI in transit:** Yes — transmitted over HTTPS, stored encrypted

### 8.2 AthenaOne EHR
- **Direction:** Inbound to Lynk Health DB
- **Trigger:** Admin-initiated demographic sync
- **Data:** Patient demographics, department info, EHR IDs
- **Auth:** OAuth 2.0 (access token stored server-side)
- **PHI in transit:** Yes — transmitted over HTTPS

### 8.3 Tenovi HWI API
- **Direction:** Inbound to Lynk Health DB
- **Trigger:** On-demand device data fetch for RPM monitoring
- **Data:** Vital readings (blood pressure, weight, glucose, SpO2, etc.), device metadata
- **Auth:** `TENOVI_API_KEY` environment variable
- **PHI in transit:** Device readings only (no patient name — matched by device ID to patient)

### 8.4 OpenAI (GPT-4o)
- **Direction:** Outbound from Lynk Health → OpenAI servers
- **Purpose:** AI-generated SOAP note drafts from clinical encounter context
- **Data sent:** Clinical encounter text (note content, not patient identifiers)
- **PHI policy:** Clinical text only — patient names and direct identifiers are not included in prompts
- **Auth:** Managed via Replit OpenAI integration
- **Response:** Returned to server, displayed to clinician for review/edit before saving

### 8.5 SendGrid (Email)
- **Direction:** Outbound from Lynk Health → SendGrid → recipient
- **Purpose:** System notifications (password resets, alerts)
- **Auth:** `SENDGRID_API_KEY` environment variable
- **PHI policy:** No PHI included in email bodies

### 8.6 Deepgram (Speech-to-Text)
- **Direction:** Outbound from Lynk Health → Deepgram servers
- **Purpose:** Transcription of call recordings
- **Auth:** `DEEPGRAM_API_KEY` environment variable
- **PHI policy:** Audio submitted for transcription; audio files are not stored in the platform after transcription

### 8.7 Google Analytics
- **Direction:** Browser → Google Analytics
- **Purpose:** Usage metrics and page view tracking
- **PHI policy:** No PHI is transmitted — standard page/event tracking only
- **Implementation:** Frontend-only JavaScript integration

---

## 9. HIPAA Audit Trail

### 9.1 Audit Logging

Every read, write, or delete operation on PHI is logged to the `auditLogs` table:

| Field Logged | Description |
|-------------|-------------|
| `userId` | Who performed the action |
| `action` | Create / Read / Update / Delete |
| `resourceType` | Table/entity accessed (e.g., `patient`, `timelog`) |
| `resourceId` | Primary key of the accessed record |
| `practiceId` | Which practice's data was accessed |
| `timestamp` | UTC timestamp of the action |
| `ipAddress` | Request origin IP |

### 9.2 Audit Log Access

- **UI:** Admin-only read-only viewer at `/admin` → Audit Trail tab
- **Write access:** None — audit logs are append-only; no update/delete endpoint exists
- **Role required:** `super_admin` or `practice_admin`

### 9.3 Automated Retention

Managed by `node-cron` scheduler running server-side:

| Job | Schedule | Action |
|-----|----------|--------|
| ThoroughCare full sync | Nightly 2:00 AM ET | Sync patient/enrollment/time log data |
| Revenue snapshot sync | Nightly 2:30 AM ET | Aggregate monthly billing snapshots |
| Session cleanup | Every 5 minutes | Remove expired session tokens |
| Audit log retention | Sundays 4:00 AM ET | Enforce log retention policy |

---

## 10. Secret & Key Management

All secrets are stored as **environment variables** in the Replit secure secret store — never committed to source code.

| Secret Name | Purpose |
|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string (Neon) |
| `PHI_ENCRYPTION_KEY` | AES-256-GCM PHI field encryption key |
| `PHI_ENCRYPTION_KEY_ID` | Key version ID (supports rotation) |
| `PHI_HMAC_KEY` | HMAC signing key for tamper detection |
| `SENDGRID_API_KEY` | Email notification service |
| `SENDGRID_API_KEY_ID` | SendGrid account identifier |
| `TENOVI_API_KEY` | Tenovi RPM device API access |
| `DEEPGRAM_API_KEY` | Speech-to-text transcription API |

OpenAI access is managed through the Replit-native AI integration (no separate API key required in environment).

---

## 11. Summary of PHI Data Flow

```
BROWSER / CLIENT
     |
     | HTTPS / TLS 1.2+ (all traffic)
     | HSTS · Helmet CSP · CORS · Rate Limiting
     |
EXPRESS.JS API SERVER
     |
     |-- Session Auth + RBAC check
     |-- Practice Context Middleware (tenant isolation)
     |-- Zod Input Validation
     |
     |-- PHI read/write → AES-256-GCM encrypt/decrypt
     |                  → HMAC verify (on read)
     |                  → Audit log append (every access)
     |
     |-- PostgreSQL (Neon) [practice-scoped, parameterized queries]
     |
     |-- Outbound API calls (server-side only):
          ThoroughCare (inbound sync)
          AthenaOne (inbound demographic sync)
          Tenovi (inbound RPM readings)
          OpenAI (outbound - clinical text only, no direct identifiers)
          SendGrid (outbound - no PHI in payload)
          Deepgram (outbound - audio transcription only)
```

---

## 12. Controls Not Yet Implemented (Known Gaps)

| Gap | Notes |
|-----|-------|
| Business Associate Agreements (BAAs) | Must be executed with: OpenAI, Neon Database, SendGrid, Deepgram, Tenovi, ThoroughCare, AthenaOne prior to production PHI use |
| Penetration testing | Recommended before production launch |
| Formal risk assessment (SRA) | Required under HIPAA Security Rule §164.308(a)(1) |
| Disaster recovery / backup policy | Neon provides automated backups; formal documented DR plan needed |
| Workforce training documentation | HIPAA training records for all staff required |
| Incident response plan | Formal breach notification procedure needed per §164.404 |
