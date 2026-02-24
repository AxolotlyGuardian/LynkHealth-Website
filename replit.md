# Lynk Health - Healthcare Care Coordination Platform

## Overview
Lynk Health is a comprehensive healthcare care coordination platform for Medicare patients with chronic conditions, offering nurse-led services like Chronic Care Management (CCM), Remote Patient Monitoring (RPM), and Behavioral Health Integration (BHI). The platform includes a marketing website, a revenue calculator, and aims for national expansion by delivering high-quality, local nurse-led care to improve patient outcomes, generate significant annual savings, and ensure high retention rates.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture
The platform is built with a professional healthcare design using shadcn/ui, CSS custom properties with HSL color system, and golden amber accents. The frontend utilizes React 18, TypeScript, Wouter for routing, Tailwind CSS, Vite, TanStack Query for state management, and React Hook Form with Zod for form handling. The backend is developed with Node.js, Express.js, and TypeScript, connected to a PostgreSQL database on Neon Database managed with Drizzle ORM. Session management uses `connect-pg-simple`.

Key features include a marketing website with contact forms, service details, and a blog. An admin dashboard provides data aggregation from ThoroughCare API, including practice data, enrollment snapshots, inquiry management, and supports full and historical syncs of patient, enrollment, and time log data. It also manages CPT billing codes with inline editing and custom rates. Patient Flags management allows for definition and assignment of colored badges to patients. AthenaOne EHR integration facilitates patient demographic syncs via OAuth2.

A clinical care coordination platform (accessible via `/clinical/*`) supports nurses and care managers with a clinical dashboard, detailed patient charts, program-specific worklists, task management, scheduling, and care plan template management. It features a dual-mode time tracker with a phone call sub-timer, 20-minute monthly completion tracking, and user management with role-based access control (RBAC). Patient statuses include active, eligible, inactive, and unenrolled, with corresponding filtering options. Threshold alerts provide banner notifications for patients below monthly time requirements. A staffing scorecard displays billable vs. non-billable time. Care plan goal statuses follow a specific taxonomy (Active, In Progress, Met, Ongoing). An admin-only HIPAA Audit Trail viewer provides read-only access to system logs.

Invoice management in the admin dashboard allows for monthly invoice generation and review based on configurable billing modes ("Allowable Claim Rate" or "Reimbursed Amount"). Staffing and FTE reports are available, derived from ThoroughCare time log data. ERA/EOB reconciliation supports parsing 835 files for billing rate matching.

The system uses a multi-tenant architecture with a 6-role RBAC system. User permissions are cherry-pickable, and practice assignments manage access. Practice context middleware enforces practice-scoped data access for clinical routes. Robust HIPAA compliance is implemented, including audit logging, multi-tenant RBAC, AES-256-GCM field-level encryption for PHI/PII, strong authentication, secure session management, and transmission security (HTTPS, HSTS, helmet CSP, CORS, rate limiting). PHI-safe logging redacts sensitive data.

The patient chart features 10 tabs, including Patient Info, Summary, Care Mgmt (with vitals charting, diagnosis-grouped care plan items, and MIPS Care Gaps analysis), and Time Logs. The Care Gaps sub-tab under Care Mgmt performs MIPS quality measure analysis based on patient conditions, age, and gender using the data module in `shared/mips-care-gaps.ts` (35+ measures across 5 categories: preventive, screening, chronic disease, medication, behavioral health, with age/gender restrictions). The admin patient roster includes "All Patients" filter tab alongside Active, Eligible, Inactive, and Unenrolled tabs. Single-patient ThoroughCare sync integrates comprehensive patient data including enrollments, conditions, care plans, medications, allergies, encounters, vitals, time logs, insurance, and demographics. Tenovi RPM device integration connects to the Tenovi HWI API for real-time device data, displaying connected devices, measurements, and supporting device ordering and replacement. RPM Vital Threshold Monitoring provides configurable alerts per patient per metric, with interactive charts and automated alert checking.

The admin dashboard includes an Analytics tab with 6 sub-tabs: Revenue, Staff Productivity, Patient Engagement, Program Performance, Practice Deep Dive, and Time Distribution, providing comprehensive reporting via SQL aggregation. The system design prioritizes validation, error handling, and SEO, with a comprehensive cache management system for performance.

## External Dependencies
- **Database**: Neon Database (`@neondatabase/serverless`), `drizzle-orm`
- **Frontend State & Validation**: `TanStack Query` (`@tanstack/react-query`), `React Hook Form` (`@hookform/resolvers`), `zod`
- **Routing**: `wouter`
- **UI/Styling**: `@radix-ui/*`, `tailwindcss`, `lucide-react`, `class-variance-authority`, `shadcn/ui`
- **Development Tools**: `vite`, `typescript`, `eslint`