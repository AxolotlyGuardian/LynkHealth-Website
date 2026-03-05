# LynkHealth Environment Variables Reference

This document lists all required and optional environment variables for the LynkHealth platform.
**Never commit actual values to version control.** Use a secrets manager (AWS Secrets Manager, Railway variables, or Doppler) in production.

---

## Required — Application Will Not Start Without These

| Variable | Description | Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/lynkhealth` |
| `SESSION_SECRET` | Secret for session token signing (min 32 chars) | `openssl rand -hex 32` |
| `ENCRYPTION_KEY` | AES-256 key for PHI field encryption (32 bytes hex) | `openssl rand -hex 32` |

---

## Required — ThoroughCare Integration

| Variable | Description |
|---|---|
| `TC_API_URL` | ThoroughCare API base URL |
| `TC_API_KEY` | ThoroughCare API key |
| `TC_USERNAME` | ThoroughCare service account username |
| `TC_PASSWORD` | ThoroughCare service account password |

---

## Required — Tenovi RPM Integration

| Variable | Description |
|---|---|
| `TENOVI_API_KEY` | Tenovi API key for device/measurement polling |
| `TENOVI_WEBHOOK_SECRET` | HMAC-SHA256 secret for verifying incoming webhooks from Tenovi. Set this in the Tenovi dashboard and copy the value here. |

---

## Required — Email (SES or SMTP)

| Variable | Description |
|---|---|
| `AWS_ACCESS_KEY_ID` | AWS access key for SES email sending |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key for SES |
| `AWS_REGION` | AWS region (e.g., `us-east-1`) |
| `FROM_EMAIL` | Verified sender email address |

---

## Required — MFA

| Variable | Description |
|---|---|
| `MFA_ISSUER` | TOTP issuer name shown in authenticator apps (e.g., `LynkHealth`) |

---

## Optional — athenaOne EHR Integration

| Variable | Description |
|---|---|
| `ATHENA_CLIENT_ID` | athenaOne OAuth client ID |
| `ATHENA_CLIENT_SECRET` | athenaOne OAuth client secret |
| `ATHENA_PRACTICE_ID` | Default athenaOne practice ID |

---

## Optional — AI Features

| Variable | Description |
|---|---|
| `OPENAI_API_KEY` | OpenAI API key for SOAP note generation and AI features |

---

## Optional — Production Configuration

| Variable | Description | Default |
|---|---|---|
| `NODE_ENV` | Set to `production` in production | `development` |
| `PORT` | Server port | `5000` |
| `ALLOWED_ORIGINS` | Comma-separated list of allowed CORS origins | (all in dev) |
| `LOG_LEVEL` | Logging verbosity (`debug`, `info`, `warn`, `error`) | `info` |

---

## HIPAA Notes

- `ENCRYPTION_KEY` must be rotated annually and the old key retained for decryption of legacy records.
- `SESSION_SECRET` rotation requires all active sessions to be invalidated.
- `TENOVI_WEBHOOK_SECRET` should be rotated if the Tenovi integration is ever compromised.
- All secrets must be stored in a HIPAA-compliant secrets manager in production — **not** in `.env` files on disk.
