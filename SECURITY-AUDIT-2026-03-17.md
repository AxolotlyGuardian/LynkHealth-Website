# LynkHealth Platform Security Audit Report

**Date:** 2026-03-17
**Scope:** Full codebase security review aligned with Pileum Security recommendations
**Status:** Audit complete with remediations applied

---

## Executive Summary

This audit was conducted in response to the Pileum Security discussion (2026-03-11) between Alexander Barrett, Steve Given, and Todd Barrett. The review covers authentication, encryption, input validation, error handling, session management, access controls, audit logging, and HIPAA compliance across the LynkHealth-Website codebase.

**Overall Assessment: STRONG with targeted improvements applied**

The platform demonstrates mature security architecture with multiple defense layers. Key strengths include AES-256-GCM field-level PHI encryption, comprehensive RBAC with 47 permissions, TOTP-based MFA, and HIPAA-compliant audit logging. This audit identified and remediated **28+ error message information disclosure vulnerabilities** across 3 files.

---

## Findings Summary

| Category | Rating | Details |
|----------|--------|---------|
| SQL Injection | SAFE | All queries parameterized via Drizzle ORM |
| Input Validation | GOOD | Zod schemas on all endpoints |
| XSS Prevention | GOOD | Helmet CSP + no dangerous patterns |
| CSRF | PARTIAL | No explicit CSRF middleware; relies on SameSite=strict cookies |
| Error Disclosure | REMEDIATED | 28+ instances of `error.message` leakage fixed |
| File Upload | EXCELLENT | Magic byte validation + null byte detection + size limits |
| Authentication | EXCELLENT | Bcrypt-12, MFA/TOTP, session rotation, IP binding |
| Encryption | EXCELLENT | AES-256-GCM with key versioning + searchable HMAC hashes |
| Rate Limiting | GOOD | Global (100/15min) + login-specific (5/15min) limiters |
| Webhook Security | GOOD | HMAC-SHA256 with timing-safe comparison |
| Audit Logging | EXCELLENT | 35+ event types, fire-and-forget, PHI-safe redaction |
| CORS | GOOD | Restrictive origin whitelist in production |
| Security Headers | GOOD | Helmet with CSP, HSTS (1yr), X-Frame-Options |
| Session Management | EXCELLENT | 15min inactivity, 4hr max, IP binding, scheduled cleanup |
| RBAC | EXCELLENT | 6 roles, 47 permissions, practice-level data isolation |
| Password Policy | EXCELLENT | 12-char min, complexity, 5-password history, 90-day rotation |
| Account Lockout | GOOD | 5 attempts / 30-min lockout window |

---

## Remediations Applied

### V-01: Error Message Information Disclosure (28+ instances) — FIXED

**Severity:** Medium
**CVSS:** 5.3 (Information Exposure)

**Problem:** Multiple API endpoints returned raw `error.message` values to clients, potentially exposing database structure, internal service names, stack traces, and implementation details.

**Files Fixed:**
- `server/admin-routes.ts` — 25 instances across ERA, Tenovi, SOAP, transcription, RPM, vitals endpoints
- `server/clinical-routes.ts` — 3 instances in outreach rule endpoints
- `server/eligibility-import-routes.ts` — 2 instances in CSV import endpoints

**Fix:** All `error.message` references in client responses replaced with safe, generic messages. Real errors logged server-side via `console.error()` for debugging. Added `safeErrorMessage()` utility for consistent safe error handling.

**Before:**
```typescript
res.status(500).json({ message: error.message || "Failed to order device" });
```

**After:**
```typescript
res.status(500).json({ message: "Failed to order device" });
```

### V-02: Zod Validation Error Leakage — FIXED

**Severity:** Low
**Problem:** Login endpoint returned `error.errors` array from Zod validation, exposing expected field structure.

**File:** `server/admin-routes.ts` line 296
**Fix:** Removed `errors` field from response, returning only generic "Invalid login data" message.

---

## Existing Security Controls (Validated)

### Authentication & Session Management
- **Location:** `server/admin-routes.ts`, `server/mfa.ts`, `server/portal-routes.ts`
- Session tokens: 48-byte `crypto.randomBytes` hex tokens
- Admin sessions: 15-min inactivity timeout, 4-hour max lifetime
- Portal sessions: 30-min inactivity, 1-hour max, SHA256 token hashing
- IP binding on all sessions with automatic invalidation on mismatch
- MFA: TOTP with 5-minute challenge TTL, IP-bound, 10 bcrypt-hashed backup codes
- Failed login lockout: 5 attempts / 30-minute window
- Automatic session cleanup every 5 minutes via scheduler

### Encryption (HIPAA 164.312(a)(2)(iv))
- **Location:** `server/encryption.ts`
- Algorithm: AES-256-GCM (authenticated encryption)
- IV: 12 bytes (96 bits), Auth tag: 16 bytes (128 bits)
- Key management via environment variables: `PHI_ENCRYPTION_KEY` (256-bit), `PHI_HMAC_KEY`
- Key versioning via `PHI_ENCRYPTION_KEY_ID` for rotation support
- Searchable encryption via HMAC-SHA256 deterministic hashing
- Encrypted fields: firstName, lastName, dateOfBirth, email (patient PHI)

### RBAC & Practice Isolation
- **Location:** `server/rbac.ts`, `server/practice-context.ts`
- 6 roles: super_admin, admin, care_coordinator, enrollment_specialist, billing_specialist, practice_admin
- 47 granular permissions with per-user overrides
- Practice-level data isolation enforced at query layer
- Permission caching with 30-second TTL
- Cross-practice access blocked with 403 responses and audit logging

### Audit Logging (HIPAA 164.312(b))
- **Location:** `server/audit.ts`
- 35+ audit event types covering auth, PHI access, admin actions, clinical events
- Fire-and-forget pattern (never blocks requests)
- PHI-safe request logging with response body redaction for 11+ sensitive endpoints
- 6-year retention with weekly archival check
- Captures: userId, email, role, action, IP, User-Agent, outcome

### Security Headers & Transport
- **Location:** `server/index.ts`
- HTTPS enforcement with 301 redirect in production
- Helmet: CSP (self + Google Analytics), HSTS (1 year, preload), X-Frame-Options (sameorigin)
- CORS: explicit origin whitelist via `ALLOWED_ORIGINS` env var
- Rate limiting: 100 req/15min global, 5 req/15min on login/reset endpoints

### File Upload Security
- **Location:** `server/file-security.ts`
- Magic byte validation (not MIME type) for PDF, CSV, XLSX, images
- 25MB file size limit
- Null byte detection (polyglot attack prevention)
- Secure random filename generation via `crypto.randomBytes(16)`

---

## Recommendations (Pileum Security Action Items)

### Priority 1: Identity & Access (Entra ID Integration)

| Item | Status | Recommendation |
|------|--------|----------------|
| Entra ID integration | NOT STARTED | Integrate app auth with Azure AD/Entra ID for centralized identity |
| Conditional Access | NOT STARTED | Enable CA licensing for stronger MFA policies |
| SSO | NOT STARTED | Consider SAML/OIDC integration for enterprise SSO |

**Current state:** App uses local credential store with bcrypt password hashing. No Entra ID sync exists. Users are managed independently from M365 identity.

### Priority 2: Key Management

| Item | Status | Recommendation |
|------|--------|----------------|
| External KMS | NOT IMPLEMENTED | Move `PHI_ENCRYPTION_KEY` from env var to AWS KMS or Azure Key Vault |
| Key rotation | PARTIAL | Key versioning exists (`PHI_ENCRYPTION_KEY_ID`) but automated rotation not implemented |
| Key separation | GOOD | Encryption key and HMAC key are separate |

**Current state:** Keys stored as environment variables. Railway hosting provides some isolation but a dedicated KMS would be stronger.

### Priority 3: CSRF Protection

| Item | Status | Recommendation |
|------|--------|----------------|
| CSRF tokens | PARTIAL | `sameSite: "strict"` cookies provide good protection; explicit CSRF tokens recommended for defense-in-depth |

### Priority 4: Monitoring & Detection

| Item | Status | Recommendation |
|------|--------|----------------|
| Railway monitoring | UNKNOWN | Investigate Railway's detection/alerting capabilities |
| Real-time alerting | PARTIAL | Audit logs exist but no real-time alert pipeline |
| 24/7 monitoring | NOT IMPLEMENTED | Consider Defender for Cloud Apps or equivalent |

### Priority 5: Pre-Release Testing

| Item | Status | Recommendation |
|------|--------|----------------|
| Vulnerability scan | PLANNED | Run against T1Health public beta |
| Penetration test | PLANNED | Schedule before June 30 release |
| Dependency audit | RECOMMENDED | Run `npm audit` regularly; integrate into CI |

---

## Security Constants Reference

| Parameter | Value | Location |
|-----------|-------|----------|
| Admin session max lifetime | 4 hours | admin-routes.ts:35 |
| Admin inactivity timeout | 15 minutes | admin-routes.ts:34 |
| Portal session max lifetime | 1 hour | portal-routes.ts:19 |
| Portal inactivity timeout | 30 minutes | portal-routes.ts:20 |
| MFA challenge TTL | 5 minutes | mfa.ts:31 |
| Login rate limit | 5/15min | admin-routes.ts:41 |
| Global rate limit | 100/15min | index.ts:73 |
| Max failed logins | 5 | admin-routes.ts:36 |
| Lockout duration | 30 minutes | admin-routes.ts:37 |
| Password min length | 12 chars | admin-routes.ts |
| Password history | 5 passwords | admin-routes.ts:38 |
| Password max age | 90 days | admin-routes.ts:39 |
| Encryption algorithm | AES-256-GCM | encryption.ts:15 |
| Token size | 48 bytes | admin-routes.ts |
| File upload max | 25 MB | file-security.ts:73 |
| HSTS max-age | 1 year | index.ts:52 |
| Permission cache TTL | 30 seconds | rbac.ts:162 |
| Audit retention | 6 years | scheduler.ts |
| Session cleanup interval | 5 minutes | scheduler.ts |

---

## Conclusion

The LynkHealth platform has a strong security foundation that aligns well with HIPAA requirements. The primary remediation in this audit addresses error message information disclosure across 28+ endpoints. The remaining recommendations (Entra ID integration, external KMS, CSRF tokens, monitoring pipeline) represent defense-in-depth improvements that should be prioritized before the June 30 production launch.
