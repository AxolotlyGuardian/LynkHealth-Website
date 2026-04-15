/**
 * Notification REST API Routes
 *
 * Provides HTTP endpoints for notification management alongside
 * the real-time WebSocket delivery. Clients use these endpoints
 * to fetch notification history, mark as read, and manage preferences.
 *
 * All routes require authentication via adminAuth.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { adminAuth } from "../admin-routes";
import { notificationService } from "../notification-service";
import { wsManager, WSEventType } from "../websocket";

export function registerNotificationRoutes(app: Express) {
  /**
   * GET /api/admin/notifications
   * Fetch paginated notifications for the authenticated user.
   */
  app.get("/api/admin/notifications", adminAuth, async (req: any, res) => {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
      const offset = parseInt(req.query.offset as string) || 0;
      const unreadOnly = req.query.unreadOnly === "true";
      const category = req.query.category as string | undefined;

      const result = await notificationService.getUserNotifications(req.adminUser.id, {
        limit,
        offset,
        unreadOnly,
        category,
      });

      res.json(result);
    } catch (error) {
      console.error("Error fetching notifications:", error);
      res.status(500).json({ error: "Failed to fetch notifications" });
    }
  });

  /**
   * GET /api/admin/notifications/unread-count
   * Get the unread notification count for the authenticated user.
   */
  app.get("/api/admin/notifications/unread-count", adminAuth, async (req: any, res) => {
    try {
      const count = await notificationService.getUnreadCount(req.adminUser.id);
      res.json({ unreadCount: count });
    } catch (error) {
      console.error("Error fetching unread count:", error);
      res.status(500).json({ error: "Failed to fetch unread count" });
    }
  });

  /**
   * PATCH /api/admin/notifications/:id/read
   * Mark a specific notification as read.
   */
  app.patch("/api/admin/notifications/:id/read", adminAuth, async (req: any, res) => {
    try {
      const notificationId = parseInt(req.params.id);
      if (isNaN(notificationId)) {
        return res.status(400).json({ error: "Invalid notification ID" });
      }

      await notificationService.markAsRead(notificationId, req.adminUser.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error marking notification as read:", error);
      res.status(500).json({ error: "Failed to mark notification as read" });
    }
  });

  /**
   * POST /api/admin/notifications/mark-all-read
   * Mark all notifications as read for the authenticated user.
   */
  app.post("/api/admin/notifications/mark-all-read", adminAuth, async (req: any, res) => {
    try {
      await notificationService.markAllAsRead(req.adminUser.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error marking all notifications as read:", error);
      res.status(500).json({ error: "Failed to mark all as read" });
    }
  });

  /**
   * GET /api/admin/ws/status
   * Get WebSocket connection status (admin only).
   */
  app.get("/api/admin/ws/status", adminAuth, async (req: any, res) => {
    try {
      const role = req.adminUser?.role;
      if (role !== "super_admin" && role !== "admin") {
        return res.status(403).json({ error: "Admin access required" });
      }

      res.json({
        connectedUsers: wsManager.getConnectedUserCount(),
        onlineUserIds: wsManager.getOnlineUserIds(),
        serverTime: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Error fetching WS status:", error);
      res.status(500).json({ error: "Failed to fetch WebSocket status" });
    }
  });
}
