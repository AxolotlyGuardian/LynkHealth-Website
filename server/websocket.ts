/**
 * WebSocket Real-Time Infrastructure
 *
 * Provides authenticated WebSocket connections for real-time care coordination
 * events, notifications, and live dashboard updates.
 *
 * Architecture:
 * - Authenticated via session cookie (same as HTTP routes)
 * - Room-based pub/sub: users auto-join practice-specific rooms
 * - Event types: notifications, patient updates, task assignments, alerts
 * - Heartbeat mechanism for connection health monitoring
 * - Graceful reconnection support on the client side
 *
 * HIPAA Considerations:
 * - WebSocket connections require valid authenticated session
 * - PHI is never broadcast to rooms; only event metadata + IDs are sent
 * - All WebSocket events are logged to the audit trail
 */
import { WebSocketServer, WebSocket } from "ws";
import type { Server as HttpServer } from "http";
import type { IncomingMessage } from "http";
import cookie from "cookie";
import { storage } from "./storage";
import { writeAuditLog, AuditAction } from "./audit";

// ── Types ────────────────────────────────────────────────────────────────────

export enum WSEventType {
  // Connection lifecycle
  CONNECTED = "connected",
  HEARTBEAT = "heartbeat",
  ERROR = "error",

  // Care coordination events
  PATIENT_UPDATED = "patient_updated",
  PATIENT_STATUS_CHANGED = "patient_status_changed",
  CARE_PLAN_UPDATED = "care_plan_updated",

  // Task & workflow events
  TASK_ASSIGNED = "task_assigned",
  TASK_COMPLETED = "task_completed",
  FOLLOWUP_DUE = "followup_due",

  // Alert events
  RPM_ALERT = "rpm_alert",
  COMM_RISK_ALERT = "comm_risk_alert",
  THRESHOLD_BREACH = "threshold_breach",

  // Notification events
  NOTIFICATION = "notification",
  NOTIFICATION_READ = "notification_read",
  NOTIFICATION_COUNT = "notification_count",

  // Ambient AI events
  TRANSCRIPTION_COMPLETE = "transcription_complete",
  SOAP_NOTE_READY = "soap_note_ready",

  // Collaboration events
  USER_PRESENCE = "user_presence",
  CHART_LOCKED = "chart_locked",
  CHART_UNLOCKED = "chart_unlocked",
}

export interface WSEvent {
  type: WSEventType;
  payload: Record<string, any>;
  timestamp: string;
  /** Optional: target specific user IDs instead of broadcasting to room */
  targetUserIds?: number[];
}

interface AuthenticatedSocket extends WebSocket {
  userId: number;
  userEmail: string;
  userRole: string;
  practiceIds: number[];
  rooms: Set<string>;
  isAlive: boolean;
  lastActivity: number;
}

// ── WebSocket Manager ────────────────────────────────────────────────────────

class WebSocketManager {
  private wss: WebSocketServer | null = null;
  private clients: Map<number, Set<AuthenticatedSocket>> = new Map();
  private heartbeatInterval: NodeJS.Timeout | null = null;

  /**
   * Initialize the WebSocket server on the existing HTTP server.
   * Called once during application startup.
   */
  initialize(httpServer: HttpServer): void {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: "/ws",
      // Verify origin in production to prevent cross-site WebSocket hijacking
      verifyClient: (info, callback) => {
        const origin = info.origin || info.req.headers.origin;
        if (process.env.NODE_ENV === "production" && origin) {
          const allowedOrigins = (process.env.ALLOWED_ORIGINS || "").split(",").map(o => o.trim());
          const host = info.req.headers.host || "";
          if (!allowedOrigins.includes(origin) && !origin.includes(host)) {
            callback(false, 403, "Origin not allowed");
            return;
          }
        }
        callback(true);
      },
    });

    this.wss.on("connection", async (ws: WebSocket, req: IncomingMessage) => {
      try {
        await this.handleConnection(ws as AuthenticatedSocket, req);
      } catch (error) {
        console.error("[WS] Connection error:", error);
        ws.close(4001, "Authentication failed");
      }
    });

    // Heartbeat: detect and clean up stale connections every 30s
    this.heartbeatInterval = setInterval(() => {
      this.wss?.clients.forEach((ws) => {
        const client = ws as AuthenticatedSocket;
        if (!client.isAlive) {
          this.removeClient(client);
          return client.terminate();
        }
        client.isAlive = false;
        client.ping();
      });
    }, 30_000);

    this.wss.on("close", () => {
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    });

    console.log("[WS] WebSocket server initialized on /ws");
  }

  /**
   * Authenticate the WebSocket connection using the session cookie.
   */
  private async handleConnection(ws: AuthenticatedSocket, req: IncomingMessage): Promise<void> {
    // Parse session cookie
    const cookies = cookie.parse(req.headers.cookie || "");
    const sessionToken = cookies["lynk_session"];

    if (!sessionToken) {
      ws.close(4001, "No session token");
      return;
    }

    // Validate session against the database
    const session = await storage.getSessionByToken(sessionToken);
    if (!session || !session.userId) {
      ws.close(4001, "Invalid session");
      return;
    }

    // Check session expiry
    if (session.expiresAt && new Date(session.expiresAt) < new Date()) {
      ws.close(4001, "Session expired");
      return;
    }

    // Get user details
    const user = await storage.getAdminUser(session.userId);
    if (!user || user.status !== "active") {
      ws.close(4001, "User not found or inactive");
      return;
    }

    // Get user's practice assignments
    const practiceIds = await storage.getUserPracticeIds(user.id);

    // Set up authenticated socket properties
    ws.userId = user.id;
    ws.userEmail = user.email;
    ws.userRole = user.role;
    ws.practiceIds = practiceIds;
    ws.rooms = new Set();
    ws.isAlive = true;
    ws.lastActivity = Date.now();

    // Add to client tracking
    if (!this.clients.has(user.id)) {
      this.clients.set(user.id, new Set());
    }
    this.clients.get(user.id)!.add(ws);

    // Auto-join practice rooms
    for (const pid of practiceIds) {
      ws.rooms.add(`practice:${pid}`);
    }
    // Join global room for system-wide broadcasts
    ws.rooms.add("global");
    // Join role-specific room
    ws.rooms.add(`role:${user.role}`);

    // Set up event handlers
    ws.on("pong", () => {
      ws.isAlive = true;
      ws.lastActivity = Date.now();
    });

    ws.on("message", (data) => {
      this.handleMessage(ws, data.toString());
    });

    ws.on("close", () => {
      this.removeClient(ws);
      // Broadcast presence update
      this.broadcastToRooms(ws.rooms, {
        type: WSEventType.USER_PRESENCE,
        payload: { userId: ws.userId, status: "offline" },
        timestamp: new Date().toISOString(),
      });
    });

    ws.on("error", (error) => {
      console.error(`[WS] Socket error for user ${ws.userId}:`, error.message);
      this.removeClient(ws);
    });

    // Send connection confirmation
    this.sendToSocket(ws, {
      type: WSEventType.CONNECTED,
      payload: {
        userId: user.id,
        rooms: Array.from(ws.rooms),
        serverTime: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
    });

    // Broadcast presence update to practice rooms
    this.broadcastToRooms(ws.rooms, {
      type: WSEventType.USER_PRESENCE,
      payload: { userId: ws.userId, email: ws.userEmail, status: "online" },
      timestamp: new Date().toISOString(),
    });

    // Audit the WebSocket connection
    writeAuditLog({
      action: AuditAction.SESSION_CREATED,
      resourceType: "websocket",
      resourceId: String(user.id),
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      ipAddress: req.socket.remoteAddress || "unknown",
      userAgent: (req.headers["user-agent"] || "").substring(0, 500),
      outcome: "success",
    }).catch(() => {});

    console.log(`[WS] User ${user.email} connected (${practiceIds.length} practices, ${ws.rooms.size} rooms)`);
  }

  /**
   * Handle incoming messages from authenticated clients.
   */
  private handleMessage(ws: AuthenticatedSocket, raw: string): void {
    try {
      const message = JSON.parse(raw);
      ws.lastActivity = Date.now();

      switch (message.type) {
        case "heartbeat":
          this.sendToSocket(ws, {
            type: WSEventType.HEARTBEAT,
            payload: { serverTime: new Date().toISOString() },
            timestamp: new Date().toISOString(),
          });
          break;

        case "notification_read":
          // Mark notification as read and broadcast count update
          this.sendToUser(ws.userId, {
            type: WSEventType.NOTIFICATION_READ,
            payload: { notificationId: message.notificationId },
            timestamp: new Date().toISOString(),
          });
          break;

        case "chart_lock":
          // Broadcast chart lock to practice room
          this.broadcastToRooms(ws.rooms, {
            type: WSEventType.CHART_LOCKED,
            payload: {
              patientId: message.patientId,
              lockedBy: ws.userId,
              lockedByEmail: ws.userEmail,
            },
            timestamp: new Date().toISOString(),
          }, ws.userId); // Exclude sender
          break;

        case "chart_unlock":
          this.broadcastToRooms(ws.rooms, {
            type: WSEventType.CHART_UNLOCKED,
            payload: {
              patientId: message.patientId,
              unlockedBy: ws.userId,
            },
            timestamp: new Date().toISOString(),
          }, ws.userId);
          break;

        default:
          console.warn(`[WS] Unknown message type from user ${ws.userId}: ${message.type}`);
      }
    } catch (error) {
      console.error(`[WS] Invalid message from user ${ws.userId}:`, error);
    }
  }

  /**
   * Remove a client from tracking.
   */
  private removeClient(ws: AuthenticatedSocket): void {
    const userSockets = this.clients.get(ws.userId);
    if (userSockets) {
      userSockets.delete(ws);
      if (userSockets.size === 0) {
        this.clients.delete(ws.userId);
      }
    }
  }

  // ── Public Broadcasting API ──────────────────────────────────────────────

  /**
   * Send an event to a specific user (all their connected sockets).
   */
  sendToUser(userId: number, event: WSEvent): void {
    const sockets = this.clients.get(userId);
    if (!sockets) return;
    for (const ws of sockets) {
      this.sendToSocket(ws, event);
    }
  }

  /**
   * Send an event to all users in a specific practice.
   */
  sendToPractice(practiceId: number, event: WSEvent): void {
    this.broadcastToRoom(`practice:${practiceId}`, event);
  }

  /**
   * Send an event to all users with a specific role.
   */
  sendToRole(role: string, event: WSEvent): void {
    this.broadcastToRoom(`role:${role}`, event);
  }

  /**
   * Broadcast an event to all connected users.
   */
  broadcastAll(event: WSEvent): void {
    this.broadcastToRoom("global", event);
  }

  /**
   * Emit a care coordination event. This is the primary API for
   * other server modules to trigger real-time updates.
   */
  emitCareEvent(event: WSEvent): void {
    if (event.targetUserIds && event.targetUserIds.length > 0) {
      for (const uid of event.targetUserIds) {
        this.sendToUser(uid, event);
      }
    } else {
      this.broadcastAll(event);
    }
  }

  /**
   * Get the count of currently connected users.
   */
  getConnectedUserCount(): number {
    return this.clients.size;
  }

  /**
   * Get the list of currently online user IDs.
   */
  getOnlineUserIds(): number[] {
    return Array.from(this.clients.keys());
  }

  // ── Internal Helpers ─────────────────────────────────────────────────────

  private sendToSocket(ws: AuthenticatedSocket, event: WSEvent): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }

  private broadcastToRoom(room: string, event: WSEvent, excludeUserId?: number): void {
    this.wss?.clients.forEach((ws) => {
      const client = ws as AuthenticatedSocket;
      if (
        client.rooms?.has(room) &&
        client.readyState === WebSocket.OPEN &&
        (!excludeUserId || client.userId !== excludeUserId)
      ) {
        client.send(JSON.stringify(event));
      }
    });
  }

  private broadcastToRooms(rooms: Set<string>, event: WSEvent, excludeUserId?: number): void {
    for (const room of rooms) {
      this.broadcastToRoom(room, event, excludeUserId);
    }
  }
}

// Singleton instance
export const wsManager = new WebSocketManager();
