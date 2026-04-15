/**
 * Video Telehealth API Routes
 *
 * REST endpoints for managing video visits, waiting rooms,
 * in-call features, and visit documentation.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { z } from "zod";
import {
  createVideoRoom, startVideoVisit, endVideoVisit,
  joinWaitingRoom, getWaitingRoom,
  addParticipant, removeParticipant,
  sendInCallMessage, getChatHistory,
  generateVideoToken, createEncounterFromVisit,
} from "../telehealth";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { writeAuditLog, AuditAction } from "../audit";

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void;

export function registerTelehealthRoutes(
  app: Express,
  adminAuth: AuthMiddleware,
  clinicalAuth: AuthMiddleware
) {
  // ══════════════════════════════════════════════════════════════════════════
  // ROOM MANAGEMENT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * POST /api/telehealth/rooms
   * Create a new video room for a telehealth visit.
   */
  app.post("/api/telehealth/rooms", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        patientId: z.number(),
        providerId: z.number(),
        appointmentId: z.number().optional(),
        scheduledAt: z.string().optional(),
        recordingEnabled: z.boolean().optional(),
      });
      const data = schema.parse(req.body);

      const room = await createVideoRoom({
        ...data,
        ipAddress: req.ip || "unknown",
      });

      res.status(201).json(room);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input", details: error.errors });
      }
      console.error("[Telehealth] Create room error:", error);
      res.status(500).json({ error: "Failed to create video room" });
    }
  });

  /**
   * GET /api/telehealth/rooms
   * List video rooms with filtering (today's visits, by provider, by status).
   */
  app.get("/api/telehealth/rooms", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const status = req.query.status as string | undefined;
      const providerId = req.query.providerId ? parseInt(req.query.providerId as string) : undefined;
      const today = req.query.today === "true";

      let whereClause = sql`WHERE 1=1`;
      if (status) whereClause = sql`${whereClause} AND vr.status = ${status}`;
      if (providerId) whereClause = sql`${whereClause} AND vr.provider_id = ${providerId}`;
      if (today) whereClause = sql`${whereClause} AND DATE(vr.created_at) = CURRENT_DATE`;

      const result = await db.execute(sql`
        SELECT vr.*,
               p.first_name || ' ' || p.last_name as patient_name,
               u.first_name || ' ' || u.last_name as provider_name,
               (SELECT COUNT(*) FROM video_waiting_room wr WHERE wr.room_id = vr.id AND wr.status = 'waiting') as waiting_count
        FROM video_rooms vr
        LEFT JOIN patients p ON p.id = vr.patient_id
        LEFT JOIN users u ON u.id = vr.provider_id
        ${whereClause}
        ORDER BY vr.created_at DESC
        LIMIT 50
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[Telehealth] List rooms error:", error);
      res.status(500).json({ error: "Failed to list rooms" });
    }
  });

  /**
   * GET /api/telehealth/rooms/:id
   * Get details of a specific video room.
   */
  app.get("/api/telehealth/rooms/:id", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const result = await db.execute(sql`
        SELECT vr.*,
               p.first_name || ' ' || p.last_name as patient_name,
               u.first_name || ' ' || u.last_name as provider_name
        FROM video_rooms vr
        LEFT JOIN patients p ON p.id = vr.patient_id
        LEFT JOIN users u ON u.id = vr.provider_id
        WHERE vr.id = ${id}
      `);

      if (!result.rows.length) {
        return res.status(404).json({ error: "Room not found" });
      }

      // Get participants
      const participants = await db.execute(sql`
        SELECT * FROM video_participants WHERE room_id = ${id} ORDER BY joined_at ASC
      `);

      res.json({ ...result.rows[0], participants: participants.rows });
    } catch (error) {
      console.error("[Telehealth] Get room error:", error);
      res.status(500).json({ error: "Failed to get room details" });
    }
  });

  /**
   * POST /api/telehealth/rooms/:id/start
   * Start a video visit (provider admits patient from waiting room).
   */
  app.post("/api/telehealth/rooms/:id/start", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const providerId = (req as any).user?.id || req.body.providerId;
      await startVideoVisit(id, providerId, req.ip || "unknown");
      res.json({ success: true });
    } catch (error) {
      console.error("[Telehealth] Start visit error:", error);
      res.status(500).json({ error: "Failed to start visit" });
    }
  });

  /**
   * POST /api/telehealth/rooms/:id/end
   * End a video visit and create an encounter record.
   */
  app.post("/api/telehealth/rooms/:id/end", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = (req as any).user?.id || req.body.userId;
      await endVideoVisit(id, userId, req.ip || "unknown");

      // Create encounter record
      const encounterId = await createEncounterFromVisit(id);

      res.json({ success: true, encounterId });
    } catch (error) {
      console.error("[Telehealth] End visit error:", error);
      res.status(500).json({ error: "Failed to end visit" });
    }
  });

  /**
   * POST /api/telehealth/rooms/:id/cancel
   * Cancel a scheduled video visit.
   */
  app.post("/api/telehealth/rooms/:id/cancel", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await db.execute(sql`
        UPDATE video_rooms SET status = 'cancelled', ended_at = NOW()
        WHERE id = ${id} AND status IN ('waiting', 'in_progress')
      `);
      res.json({ success: true });
    } catch (error) {
      console.error("[Telehealth] Cancel visit error:", error);
      res.status(500).json({ error: "Failed to cancel visit" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // TOKEN GENERATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * POST /api/telehealth/rooms/:id/token
   * Generate a video access token for a participant.
   */
  app.post("/api/telehealth/rooms/:id/token", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const schema = z.object({
        identity: z.string().min(1),
        userType: z.enum(["provider", "patient", "care_manager"]),
        displayName: z.string().min(1),
      });
      const data = schema.parse(req.body);

      // Get room
      const roomResult = await db.execute(sql`
        SELECT room_name, status FROM video_rooms WHERE id = ${id}
      `);
      const room = roomResult.rows[0] as any;
      if (!room) return res.status(404).json({ error: "Room not found" });
      if (room.status === "completed" || room.status === "cancelled") {
        return res.status(400).json({ error: "Room is no longer active" });
      }

      const token = generateVideoToken(room.room_name, data.identity);

      // Record participant
      await addParticipant({
        roomId: id,
        userId: parseInt(data.identity) || 0,
        userType: data.userType,
        displayName: data.displayName,
      });

      res.json({ token, roomName: room.room_name });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input" });
      }
      console.error("[Telehealth] Token error:", error);
      res.status(500).json({ error: "Failed to generate token" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // WAITING ROOM
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * POST /api/telehealth/rooms/:id/waiting-room/join
   * Patient joins the waiting room for a video visit.
   */
  app.post("/api/telehealth/rooms/:id/waiting-room/join", async (req: Request, res: Response) => {
    try {
      const roomId = parseInt(req.params.id);
      const schema = z.object({
        patientId: z.number(),
        patientName: z.string(),
      });
      const data = schema.parse(req.body);

      const entry = await joinWaitingRoom(roomId, data.patientId, data.patientName);
      res.json(entry);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input" });
      }
      console.error("[Telehealth] Join waiting room error:", error);
      res.status(500).json({ error: "Failed to join waiting room" });
    }
  });

  /**
   * GET /api/telehealth/rooms/:id/waiting-room
   * Get the current waiting room queue.
   */
  app.get("/api/telehealth/rooms/:id/waiting-room", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const roomId = parseInt(req.params.id);
      const queue = await getWaitingRoom(roomId);
      res.json(queue);
    } catch (error) {
      console.error("[Telehealth] Get waiting room error:", error);
      res.status(500).json({ error: "Failed to get waiting room" });
    }
  });

  /**
   * POST /api/telehealth/rooms/:id/waiting-room/admit
   * Admit a specific patient from the waiting room.
   */
  app.post("/api/telehealth/rooms/:id/waiting-room/admit", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const roomId = parseInt(req.params.id);
      const { patientId } = req.body;

      await db.execute(sql`
        UPDATE video_waiting_room SET status = 'admitted'
        WHERE room_id = ${roomId} AND patient_id = ${patientId} AND status = 'waiting'
      `);

      res.json({ success: true });
    } catch (error) {
      console.error("[Telehealth] Admit patient error:", error);
      res.status(500).json({ error: "Failed to admit patient" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // IN-CALL CHAT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * POST /api/telehealth/rooms/:id/chat
   * Send an in-call chat message.
   */
  app.post("/api/telehealth/rooms/:id/chat", async (req: Request, res: Response) => {
    try {
      const roomId = parseInt(req.params.id);
      const schema = z.object({
        senderId: z.number(),
        senderType: z.enum(["provider", "patient"]),
        senderName: z.string(),
        message: z.string().min(1).max(1000),
      });
      const data = schema.parse(req.body);

      const msg = await sendInCallMessage({ roomId, ...data });
      res.json(msg);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input" });
      }
      console.error("[Telehealth] Chat error:", error);
      res.status(500).json({ error: "Failed to send message" });
    }
  });

  /**
   * GET /api/telehealth/rooms/:id/chat
   * Get chat history for a video room.
   */
  app.get("/api/telehealth/rooms/:id/chat", async (req: Request, res: Response) => {
    try {
      const roomId = parseInt(req.params.id);
      const messages = await getChatHistory(roomId);
      res.json(messages);
    } catch (error) {
      console.error("[Telehealth] Get chat error:", error);
      res.status(500).json({ error: "Failed to get chat history" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // VISIT NOTES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * POST /api/telehealth/rooms/:id/notes
   * Save visit notes for a video visit.
   */
  app.post("/api/telehealth/rooms/:id/notes", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const roomId = parseInt(req.params.id);
      const schema = z.object({
        chiefComplaint: z.string().optional(),
        subjective: z.string().optional(),
        objective: z.string().optional(),
        assessment: z.string().optional(),
        plan: z.string().optional(),
        icdCodes: z.array(z.string()).optional(),
        cptCodes: z.array(z.string()).optional(),
        followUpDate: z.string().optional(),
        followUpNotes: z.string().optional(),
      });
      const data = schema.parse(req.body);

      const result = await db.execute(sql`
        INSERT INTO video_visit_notes (
          room_id, chief_complaint, subjective, objective,
          assessment, plan, icd_codes, cpt_codes,
          follow_up_date, follow_up_notes, created_by
        ) VALUES (
          ${roomId}, ${data.chiefComplaint || null}, ${data.subjective || null},
          ${data.objective || null}, ${data.assessment || null}, ${data.plan || null},
          ${JSON.stringify(data.icdCodes || [])}, ${JSON.stringify(data.cptCodes || [])},
          ${data.followUpDate || null}, ${data.followUpNotes || null},
          ${(req as any).user?.id || null}
        )
        ON CONFLICT (room_id) DO UPDATE SET
          chief_complaint = EXCLUDED.chief_complaint,
          subjective = EXCLUDED.subjective,
          objective = EXCLUDED.objective,
          assessment = EXCLUDED.assessment,
          plan = EXCLUDED.plan,
          icd_codes = EXCLUDED.icd_codes,
          cpt_codes = EXCLUDED.cpt_codes,
          follow_up_date = EXCLUDED.follow_up_date,
          follow_up_notes = EXCLUDED.follow_up_notes,
          updated_at = NOW()
        RETURNING *
      `);

      res.json(result.rows[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input" });
      }
      console.error("[Telehealth] Save notes error:", error);
      res.status(500).json({ error: "Failed to save visit notes" });
    }
  });

  /**
   * GET /api/telehealth/rooms/:id/notes
   * Get visit notes for a video visit.
   */
  app.get("/api/telehealth/rooms/:id/notes", clinicalAuth, async (req: Request, res: Response) => {
    try {
      const roomId = parseInt(req.params.id);
      const result = await db.execute(sql`
        SELECT * FROM video_visit_notes WHERE room_id = ${roomId}
      `);
      res.json(result.rows[0] || null);
    } catch (error) {
      console.error("[Telehealth] Get notes error:", error);
      res.status(500).json({ error: "Failed to get visit notes" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ANALYTICS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/telehealth/analytics
   * Get telehealth usage analytics.
   */
  app.get("/api/telehealth/analytics", adminAuth, async (req: Request, res: Response) => {
    try {
      const stats = await db.execute(sql`
        SELECT
          COUNT(*) as total_visits,
          COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_visits,
          COUNT(CASE WHEN status = 'cancelled' THEN 1 END) as cancelled_visits,
          AVG(CASE WHEN duration > 0 THEN duration END)::integer as avg_duration_seconds,
          COUNT(CASE WHEN DATE(created_at) = CURRENT_DATE THEN 1 END) as today_visits,
          COUNT(CASE WHEN created_at >= NOW() - INTERVAL '7 days' THEN 1 END) as week_visits,
          COUNT(CASE WHEN created_at >= NOW() - INTERVAL '30 days' THEN 1 END) as month_visits
        FROM video_rooms
      `);

      const providerStats = await db.execute(sql`
        SELECT u.first_name || ' ' || u.last_name as provider_name,
               COUNT(*) as visit_count,
               AVG(CASE WHEN vr.duration > 0 THEN vr.duration END)::integer as avg_duration
        FROM video_rooms vr
        JOIN users u ON u.id = vr.provider_id
        WHERE vr.status = 'completed'
        GROUP BY u.id, u.first_name, u.last_name
        ORDER BY visit_count DESC
        LIMIT 10
      `);

      res.json({
        summary: stats.rows[0] || {},
        providerStats: providerStats.rows,
      });
    } catch (error) {
      console.error("[Telehealth] Analytics error:", error);
      res.status(500).json({ error: "Failed to load analytics" });
    }
  });
}
