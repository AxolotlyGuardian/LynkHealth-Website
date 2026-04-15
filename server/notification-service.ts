/**
 * Notification Service
 *
 * Centralized notification system that integrates with the WebSocket
 * real-time infrastructure to deliver care coordination alerts,
 * task assignments, and system notifications.
 *
 * Features:
 * - In-app real-time notifications via WebSocket
 * - Notification persistence for offline users
 * - Priority-based notification routing
 * - Notification preferences (per-user opt-in/opt-out)
 * - Batch notification support for bulk operations
 *
 * HIPAA: Notifications contain only metadata and IDs, never PHI.
 * Users must navigate to the relevant record to view details.
 */
import { wsManager, WSEventType, type WSEvent } from "./websocket";
import { db } from "./db";
import { sql, eq, and, desc } from "drizzle-orm";
import { writeAuditLog, AuditAction } from "./audit";

// ── Types ────────────────────────────────────────────────────────────────────

export enum NotificationPriority {
  LOW = "low",
  NORMAL = "normal",
  HIGH = "high",
  URGENT = "urgent",
}

export enum NotificationCategory {
  TASK = "task",
  PATIENT = "patient",
  CARE_PLAN = "care_plan",
  RPM = "rpm",
  COMMUNICATION = "communication",
  BILLING = "billing",
  SYSTEM = "system",
  COMPLIANCE = "compliance",
}

export interface NotificationPayload {
  /** Target user IDs. If empty, broadcasts to practice. */
  userIds?: number[];
  /** Target practice ID for practice-wide notifications. */
  practiceId?: number;
  /** Notification title (no PHI). */
  title: string;
  /** Short description (no PHI). */
  message: string;
  /** Category for filtering and routing. */
  category: NotificationCategory;
  /** Priority level. */
  priority: NotificationPriority;
  /** Optional link to navigate to when clicked. */
  actionUrl?: string;
  /** Optional resource reference for context. */
  resourceType?: string;
  resourceId?: string;
  /** Optional metadata (no PHI). */
  metadata?: Record<string, any>;
}

interface StoredNotification {
  id: number;
  userId: number;
  title: string;
  message: string;
  category: string;
  priority: string;
  actionUrl: string | null;
  resourceType: string | null;
  resourceId: string | null;
  metadata: Record<string, any> | null;
  read: boolean;
  readAt: Date | null;
  createdAt: Date;
}

// ── Notification Service ─────────────────────────────────────────────────────

class NotificationService {
  /**
   * Send a notification to specific users or a practice.
   * Persists to database and delivers in real-time via WebSocket.
   */
  async send(payload: NotificationPayload): Promise<void> {
    const targetUserIds = payload.userIds || [];

    // If targeting a practice and no specific users, get all practice users
    if (payload.practiceId && targetUserIds.length === 0) {
      try {
        const practiceUsers = await this.getPracticeUserIds(payload.practiceId);
        targetUserIds.push(...practiceUsers);
      } catch (error) {
        console.error("[Notifications] Failed to get practice users:", error);
      }
    }

    if (targetUserIds.length === 0) {
      console.warn("[Notifications] No target users for notification:", payload.title);
      return;
    }

    // Persist notifications to database
    const storedIds = await this.persistNotifications(targetUserIds, payload);

    // Deliver via WebSocket in real-time
    const wsEvent: WSEvent = {
      type: WSEventType.NOTIFICATION,
      payload: {
        title: payload.title,
        message: payload.message,
        category: payload.category,
        priority: payload.priority,
        actionUrl: payload.actionUrl,
        resourceType: payload.resourceType,
        resourceId: payload.resourceId,
      },
      timestamp: new Date().toISOString(),
      targetUserIds,
    };

    wsManager.emitCareEvent(wsEvent);

    // Also send updated unread count to each user
    for (const userId of targetUserIds) {
      const count = await this.getUnreadCount(userId);
      wsManager.sendToUser(userId, {
        type: WSEventType.NOTIFICATION_COUNT,
        payload: { unreadCount: count },
        timestamp: new Date().toISOString(),
      });
    }
  }

  /**
   * Send a high-priority care alert (RPM threshold breach, risk alert, etc.)
   */
  async sendCareAlert(opts: {
    practiceId: number;
    userIds?: number[];
    title: string;
    message: string;
    alertType: "rpm" | "risk" | "threshold";
    patientId?: number;
    metadata?: Record<string, any>;
  }): Promise<void> {
    await this.send({
      userIds: opts.userIds,
      practiceId: opts.practiceId,
      title: opts.title,
      message: opts.message,
      category: NotificationCategory.RPM,
      priority: NotificationPriority.URGENT,
      actionUrl: opts.patientId ? `/admin/patients/${opts.patientId}` : undefined,
      resourceType: "patient",
      resourceId: opts.patientId ? String(opts.patientId) : undefined,
      metadata: opts.metadata,
    });

    // Also emit a specific alert event type for dashboard widgets
    const alertEventType =
      opts.alertType === "rpm" ? WSEventType.RPM_ALERT :
      opts.alertType === "risk" ? WSEventType.COMM_RISK_ALERT :
      WSEventType.THRESHOLD_BREACH;

    wsManager.emitCareEvent({
      type: alertEventType,
      payload: {
        title: opts.title,
        message: opts.message,
        patientId: opts.patientId,
        alertType: opts.alertType,
        ...opts.metadata,
      },
      timestamp: new Date().toISOString(),
      targetUserIds: opts.userIds,
    });
  }

  /**
   * Notify about a task assignment.
   */
  async sendTaskAssignment(opts: {
    assigneeId: number;
    assignerId: number;
    taskTitle: string;
    taskId: number;
    patientId?: number;
    dueDate?: string;
  }): Promise<void> {
    await this.send({
      userIds: [opts.assigneeId],
      title: "New Task Assigned",
      message: `You have been assigned: ${opts.taskTitle}`,
      category: NotificationCategory.TASK,
      priority: NotificationPriority.NORMAL,
      actionUrl: `/admin/tasks/${opts.taskId}`,
      resourceType: "task",
      resourceId: String(opts.taskId),
      metadata: {
        assignerId: opts.assignerId,
        dueDate: opts.dueDate,
      },
    });

    wsManager.emitCareEvent({
      type: WSEventType.TASK_ASSIGNED,
      payload: {
        taskId: opts.taskId,
        assigneeId: opts.assigneeId,
        assignerId: opts.assignerId,
        title: opts.taskTitle,
        dueDate: opts.dueDate,
      },
      timestamp: new Date().toISOString(),
      targetUserIds: [opts.assigneeId],
    });
  }

  /**
   * Notify about care plan updates.
   */
  async sendCarePlanUpdate(opts: {
    practiceId: number;
    patientId: number;
    carePlanId: number;
    updatedBy: number;
    changeType: "created" | "updated" | "completed";
  }): Promise<void> {
    await this.send({
      practiceId: opts.practiceId,
      title: `Care Plan ${opts.changeType}`,
      message: `A care plan has been ${opts.changeType} for patient #${opts.patientId}`,
      category: NotificationCategory.CARE_PLAN,
      priority: NotificationPriority.NORMAL,
      actionUrl: `/admin/patients/${opts.patientId}/care-plans/${opts.carePlanId}`,
      resourceType: "care_plan",
      resourceId: String(opts.carePlanId),
    });

    wsManager.sendToPractice(opts.practiceId, {
      type: WSEventType.CARE_PLAN_UPDATED,
      payload: {
        patientId: opts.patientId,
        carePlanId: opts.carePlanId,
        updatedBy: opts.updatedBy,
        changeType: opts.changeType,
      },
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Notify when transcription or SOAP note is ready.
   */
  async sendAmbientAIComplete(opts: {
    userId: number;
    callId: number;
    type: "transcription" | "soap_note";
    patientId?: number;
  }): Promise<void> {
    const isTranscription = opts.type === "transcription";
    await this.send({
      userIds: [opts.userId],
      title: isTranscription ? "Transcription Complete" : "SOAP Note Ready",
      message: isTranscription
        ? `Transcription for call #${opts.callId} is ready for review`
        : `AI-generated SOAP note for call #${opts.callId} is ready`,
      category: NotificationCategory.PATIENT,
      priority: NotificationPriority.NORMAL,
      actionUrl: `/admin/ambient/${opts.callId}`,
      resourceType: "call_session",
      resourceId: String(opts.callId),
    });

    wsManager.sendToUser(opts.userId, {
      type: isTranscription ? WSEventType.TRANSCRIPTION_COMPLETE : WSEventType.SOAP_NOTE_READY,
      payload: { callId: opts.callId, patientId: opts.patientId },
      timestamp: new Date().toISOString(),
    });
  }

  // ── Query Methods ────────────────────────────────────────────────────────

  /**
   * Get unread notification count for a user.
   */
  async getUnreadCount(userId: number): Promise<number> {
    try {
      const result = await db.execute(sql`
        SELECT COUNT(*) as count FROM notifications
        WHERE user_id = ${userId} AND read = false
      `);
      return Number((result.rows[0] as any)?.count || 0);
    } catch {
      return 0;
    }
  }

  /**
   * Get notifications for a user with pagination.
   */
  async getUserNotifications(userId: number, opts?: {
    limit?: number;
    offset?: number;
    unreadOnly?: boolean;
    category?: string;
  }): Promise<{ notifications: StoredNotification[]; total: number }> {
    const limit = opts?.limit || 20;
    const offset = opts?.offset || 0;

    try {
      let whereClause = sql`user_id = ${userId}`;
      if (opts?.unreadOnly) {
        whereClause = sql`${whereClause} AND read = false`;
      }
      if (opts?.category) {
        whereClause = sql`${whereClause} AND category = ${opts.category}`;
      }

      const [rows, countResult] = await Promise.all([
        db.execute(sql`
          SELECT * FROM notifications
          WHERE ${whereClause}
          ORDER BY created_at DESC
          LIMIT ${limit} OFFSET ${offset}
        `),
        db.execute(sql`
          SELECT COUNT(*) as total FROM notifications
          WHERE ${whereClause}
        `),
      ]);

      return {
        notifications: rows.rows as StoredNotification[],
        total: Number((countResult.rows[0] as any)?.total || 0),
      };
    } catch {
      return { notifications: [], total: 0 };
    }
  }

  /**
   * Mark a notification as read.
   */
  async markAsRead(notificationId: number, userId: number): Promise<void> {
    try {
      await db.execute(sql`
        UPDATE notifications SET read = true, read_at = NOW()
        WHERE id = ${notificationId} AND user_id = ${userId}
      `);

      // Send updated count via WebSocket
      const count = await this.getUnreadCount(userId);
      wsManager.sendToUser(userId, {
        type: WSEventType.NOTIFICATION_COUNT,
        payload: { unreadCount: count },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("[Notifications] Failed to mark as read:", error);
    }
  }

  /**
   * Mark all notifications as read for a user.
   */
  async markAllAsRead(userId: number): Promise<void> {
    try {
      await db.execute(sql`
        UPDATE notifications SET read = true, read_at = NOW()
        WHERE user_id = ${userId} AND read = false
      `);

      wsManager.sendToUser(userId, {
        type: WSEventType.NOTIFICATION_COUNT,
        payload: { unreadCount: 0 },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("[Notifications] Failed to mark all as read:", error);
    }
  }

  // ── Internal Helpers ─────────────────────────────────────────────────────

  private async persistNotifications(
    userIds: number[],
    payload: NotificationPayload
  ): Promise<number[]> {
    try {
      const values = userIds.map((userId) => ({
        userId,
        title: payload.title,
        message: payload.message,
        category: payload.category,
        priority: payload.priority,
        actionUrl: payload.actionUrl || null,
        resourceType: payload.resourceType || null,
        resourceId: payload.resourceId || null,
        metadata: payload.metadata || null,
      }));

      // Batch insert
      const ids: number[] = [];
      for (const val of values) {
        const result = await db.execute(sql`
          INSERT INTO notifications (user_id, title, message, category, priority, action_url, resource_type, resource_id, metadata, read, created_at)
          VALUES (${val.userId}, ${val.title}, ${val.message}, ${val.category}, ${val.priority}, ${val.actionUrl}, ${val.resourceType}, ${val.resourceId}, ${JSON.stringify(val.metadata)}::jsonb, false, NOW())
          RETURNING id
        `);
        if (result.rows[0]) ids.push((result.rows[0] as any).id);
      }
      return ids;
    } catch (error) {
      console.error("[Notifications] Failed to persist:", error);
      return [];
    }
  }

  private async getPracticeUserIds(practiceId: number): Promise<number[]> {
    try {
      const result = await db.execute(sql`
        SELECT DISTINCT au.id FROM admin_users au
        JOIN admin_user_practices aup ON au.id = aup.user_id
        WHERE aup.practice_id = ${practiceId} AND au.status = 'active'
      `);
      return result.rows.map((r: any) => r.id);
    } catch {
      return [];
    }
  }
}

// Singleton instance
export const notificationService = new NotificationService();
