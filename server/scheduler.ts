/**
 * LynkHealth Automated Scheduler
 *
 * Manages all recurring background jobs using node-cron.
 * All jobs are logged and errors are caught without crashing the server.
 *
 * Jobs:
 *   1. Nightly ThoroughCare full sync (2:00 AM daily)
 *   2. Nightly revenue sync (2:30 AM daily)
 *   3. Monthly billing summary snapshot (1st of month, 3:00 AM)
 *   4. RPM alert evaluation (every 15 minutes)
 *   5. Session cleanup (every 5 minutes — moved here from index.ts)
 *   6. Audit log retention enforcement (Sunday 4:00 AM)
 */

import cron from "node-cron";
import { db } from "./db";
import { tcSyncLog, schedulerLog } from "@shared/schema";
import { runFullSync, runRevenueSync, getSyncStatus } from "./thoroughcare-sync";
import { storage } from "./storage";
import { eq, and, lt } from "drizzle-orm";
import { syncTwilioRecordings } from "./twilio-sync";

// ── Logging helper ────────────────────────────────────────────────────────────

async function logSchedulerEvent(
  jobName: string,
  status: "started" | "completed" | "failed" | "skipped",
  details?: Record<string, unknown>
) {
  try {
    await db.insert(schedulerLog).values({
      jobName,
      status,
      details: details ? JSON.stringify(details) : null,
      ranAt: new Date(),
    });
  } catch (e) {
    // Don't let logging failures crash the job
    console.error(`[Scheduler] Failed to log event for ${jobName}:`, e);
  }
}

// ── Guard: prevent overlapping runs ──────────────────────────────────────────

const runningJobs = new Set<string>();

function withLock(jobName: string, fn: () => Promise<void>) {
  return async () => {
    if (runningJobs.has(jobName)) {
      console.log(`[Scheduler] ${jobName} is already running — skipping this cycle`);
      await logSchedulerEvent(jobName, "skipped", { reason: "already_running" });
      return;
    }
    runningJobs.add(jobName);
    const start = Date.now();
    console.log(`[Scheduler] Starting job: ${jobName}`);
    await logSchedulerEvent(jobName, "started");
    try {
      await fn();
      const duration = Date.now() - start;
      console.log(`[Scheduler] Completed job: ${jobName} in ${duration}ms`);
      await logSchedulerEvent(jobName, "completed", { durationMs: duration });
    } catch (err: any) {
      const duration = Date.now() - start;
      console.error(`[Scheduler] Job failed: ${jobName} after ${duration}ms —`, err?.message || err);
      await logSchedulerEvent(jobName, "failed", {
        error: err?.message || String(err),
        durationMs: duration,
      });
    } finally {
      runningJobs.delete(jobName);
    }
  };
}

// ── Job definitions ───────────────────────────────────────────────────────────

/**
 * Job 1: Nightly ThoroughCare full sync
 * Runs at 2:00 AM every day.
 * Syncs all patients, enrollments, care plans, time logs, and clinical data
 * for the current month from ThoroughCare into the local database.
 */
const nightlyTcSync = withLock("nightly_tc_sync", async () => {
  const now = new Date();
  const month = now.toLocaleString("en-US", { month: "long" });
  const year = now.getFullYear();

  console.log(`[TC Sync] Starting nightly sync for ${month} ${year}`);
  const result = await runFullSync(month, year);

  if (result.status === "error") {
    throw new Error(`TC sync failed: ${result.error || "Unknown error"}`);
  }

  console.log(`[TC Sync] Nightly sync complete — status: ${result.status}`);
});

/**
 * Job 2: Nightly revenue sync
 * Runs at 2:30 AM every day.
 * Syncs billing/revenue data from ThoroughCare.
 */
const nightlyRevenueSync = withLock("nightly_revenue_sync", async () => {
  const now = new Date();
  const month = now.toLocaleString("en-US", { month: "long" });
  const year = now.getFullYear();

  console.log(`[Revenue Sync] Starting nightly revenue sync for ${month} ${year}`);
  const result = await runRevenueSync(month, year);

  if (result.status === "error") {
    throw new Error(`Revenue sync failed: ${result.error || "Unknown error"}`);
  }

  console.log(`[Revenue Sync] Nightly revenue sync complete — status: ${result.status}`);
});

/**
 * Job 3: Twilio recording sync
 * Runs every 5 minutes.
 * Pulls completed recordings from Twilio, creates call sessions, and transcribes.
 * This is the reliable alternative to Twilio webhooks (which require a stable public URL).
 */
const twilioRecordingSync = withLock("twilio_recording_sync", async () => {
  const result = await syncTwilioRecordings();
  if (result.sessionsCreated > 0 || result.transcribed > 0) {
    console.log(
      `[TwilioSync] Sync complete — ${result.sessionsCreated} session(s) created, ${result.transcribed} transcribed, ${result.skipped} skipped`
    );
  }
});

/**
 * Job 4: Session cleanup
 * Runs every 5 minutes.
 * Removes expired and inactive sessions (HIPAA automatic logoff requirement).
 */
const sessionCleanup = withLock("session_cleanup", async () => {
  await storage.cleanExpiredSessions();
});

/**
 * Job 4: Audit log retention enforcement
 * Runs every Sunday at 4:00 AM.
 * HIPAA requires audit logs to be retained for 6 years.
 * This job flags (but does NOT delete) records older than 6 years for archival.
 */
const auditLogRetention = withLock("audit_log_retention", async () => {
  const sixYearsAgo = new Date();
  sixYearsAgo.setFullYear(sixYearsAgo.getFullYear() - 6);

  // In production, this should archive to cold storage (S3 Glacier, etc.)
  // For now, we log how many records are eligible for archival
  const { auditLogs } = await import("@shared/schema");
  const eligible = await db.select({ id: auditLogs.id })
    .from(auditLogs)
    .where(lt(auditLogs.createdAt, sixYearsAgo))
    .limit(1);

  if (eligible.length > 0) {
    console.log(`[Audit Retention] Records older than 6 years found — archival to cold storage recommended`);
  } else {
    console.log(`[Audit Retention] No records eligible for archival`);
  }
});

// ── Scheduler initialization ──────────────────────────────────────────────────

export function initializeScheduler() {
  console.log("[Scheduler] Initializing automated job scheduler...");

  // Nightly TC full sync — 2:00 AM daily
  cron.schedule("0 2 * * *", nightlyTcSync, {
    timezone: "America/New_York",
    name: "nightly_tc_sync",
  });

  // Nightly revenue sync — 2:30 AM daily
  cron.schedule("30 2 * * *", nightlyRevenueSync, {
    timezone: "America/New_York",
    name: "nightly_revenue_sync",
  });

  // Twilio recording sync — every 5 minutes
  cron.schedule("*/5 * * * *", twilioRecordingSync, {
    name: "twilio_recording_sync",
  });

  // Session cleanup — every 5 minutes (offset by 2 min to avoid collision)
  cron.schedule("2-59/5 * * * *", sessionCleanup, {
    name: "session_cleanup",
  });

  // Audit log retention check — every Sunday at 4:00 AM
  cron.schedule("0 4 * * 0", auditLogRetention, {
    timezone: "America/New_York",
    name: "audit_log_retention",
  });

  console.log("[Scheduler] Jobs registered:");
  console.log("  ✓ Nightly TC sync         — 2:00 AM ET daily");
  console.log("  ✓ Nightly revenue sync    — 2:30 AM ET daily");
  console.log("  ✓ Twilio recording sync   — every 5 minutes");
  console.log("  ✓ Session cleanup         — every 5 minutes");
  console.log("  ✓ Audit log retention     — Sunday 4:00 AM ET");
}

/**
 * Manually trigger a specific job by name (for admin use / testing).
 * Returns a promise that resolves when the job completes.
 */
export async function triggerJob(jobName: string): Promise<{ success: boolean; message: string }> {
  switch (jobName) {
    case "nightly_tc_sync":
      await nightlyTcSync();
      return { success: true, message: "TC sync triggered successfully" };
    case "nightly_revenue_sync":
      await nightlyRevenueSync();
      return { success: true, message: "Revenue sync triggered successfully" };
    case "twilio_recording_sync":
      await twilioRecordingSync();
      return { success: true, message: "Twilio recording sync triggered successfully" };
    case "session_cleanup":
      await sessionCleanup();
      return { success: true, message: "Session cleanup triggered successfully" };
    default:
      return { success: false, message: `Unknown job: ${jobName}` };
  }
}

/**
 * Get the current status of all scheduled jobs.
 */
export function getSchedulerStatus() {
  return {
    runningJobs: Array.from(runningJobs),
    registeredJobs: [
      { name: "nightly_tc_sync", schedule: "0 2 * * *", description: "Nightly ThoroughCare full sync at 2:00 AM ET" },
      { name: "nightly_revenue_sync", schedule: "30 2 * * *", description: "Nightly revenue sync at 2:30 AM ET" },
      { name: "twilio_recording_sync", schedule: "*/5 * * * *", description: "Twilio recording auto-sync every 5 minutes" },
      { name: "session_cleanup", schedule: "*/5 * * * *", description: "Session cleanup every 5 minutes" },
      { name: "audit_log_retention", schedule: "0 4 * * 0", description: "Audit log retention check Sunday 4:00 AM ET" },
    ],
  };
}
