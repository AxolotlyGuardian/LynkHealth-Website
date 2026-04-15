/**
 * Health Education API Routes
 *
 * Provides a health education content library with:
 * - Content management (CRUD for admin)
 * - Patient-facing content browsing and search
 * - Condition-based personalized recommendations
 * - Content assignment by care team
 * - Progress tracking (views, completions)
 *
 * Content types: article, video, infographic, checklist, faq
 * Content is tagged by condition, program type, and difficulty level.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { writeAuditLog, AuditAction } from "../audit";

// Middleware type placeholders — these are imported from the main app
type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void;

export function registerEducationRoutes(
  app: Express,
  adminAuth: AuthMiddleware,
  portalAuth?: AuthMiddleware
) {
  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN ENDPOINTS — Content Management
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/admin/education/content
   * List all education content with filtering and pagination.
   */
  app.get("/api/admin/education/content", adminAuth, async (req: Request, res: Response) => {
    try {
      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(50, parseInt(req.query.limit as string) || 20);
      const offset = (page - 1) * limit;
      const category = req.query.category as string | undefined;
      const contentType = req.query.type as string | undefined;
      const status = req.query.status as string | undefined;
      const search = req.query.search as string | undefined;

      let whereClause = sql`WHERE 1=1`;
      if (category) whereClause = sql`${whereClause} AND ec.category = ${category}`;
      if (contentType) whereClause = sql`${whereClause} AND ec.content_type = ${contentType}`;
      if (status) whereClause = sql`${whereClause} AND ec.status = ${status}`;
      if (search) whereClause = sql`${whereClause} AND (ec.title ILIKE ${'%' + search + '%'} OR ec.description ILIKE ${'%' + search + '%'})`;

      const result = await db.execute(sql`
        SELECT ec.*, 
               COALESCE(v.view_count, 0) as total_views,
               COALESCE(c.completion_count, 0) as total_completions
        FROM education_content ec
        LEFT JOIN (SELECT content_id, COUNT(*) as view_count FROM education_progress WHERE event_type = 'viewed' GROUP BY content_id) v ON v.content_id = ec.id
        LEFT JOIN (SELECT content_id, COUNT(*) as completion_count FROM education_progress WHERE event_type = 'completed' GROUP BY content_id) c ON c.content_id = ec.id
        ${whereClause}
        ORDER BY ec.updated_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);

      const countResult = await db.execute(sql`
        SELECT COUNT(*) as total FROM education_content ec ${whereClause}
      `);

      res.json({
        content: result.rows,
        total: Number((countResult.rows[0] as any)?.total || 0),
        page,
        limit,
      });
    } catch (error) {
      console.error("[Education] List content error:", error);
      res.status(500).json({ error: "Failed to load education content" });
    }
  });

  /**
   * POST /api/admin/education/content
   * Create new education content.
   */
  app.post("/api/admin/education/content", adminAuth, async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        title: z.string().min(1).max(500),
        description: z.string().max(2000).optional(),
        contentType: z.enum(["article", "video", "infographic", "checklist", "faq"]),
        category: z.string().min(1),
        body: z.string().optional(),
        externalUrl: z.string().url().optional(),
        thumbnailUrl: z.string().url().optional(),
        estimatedMinutes: z.number().min(1).max(120).optional(),
        difficultyLevel: z.enum(["beginner", "intermediate", "advanced"]).optional(),
        conditions: z.array(z.string()).optional(),
        programTypes: z.array(z.string()).optional(),
        tags: z.array(z.string()).optional(),
        status: z.enum(["draft", "published", "archived"]).optional(),
      });
      const data = schema.parse(req.body);

      const result = await db.execute(sql`
        INSERT INTO education_content (
          title, description, content_type, category, body, external_url,
          thumbnail_url, estimated_minutes, difficulty_level,
          conditions, program_types, tags, status, created_by
        ) VALUES (
          ${data.title}, ${data.description || null}, ${data.contentType},
          ${data.category}, ${data.body || null}, ${data.externalUrl || null},
          ${data.thumbnailUrl || null}, ${data.estimatedMinutes || null},
          ${data.difficultyLevel || 'beginner'},
          ${JSON.stringify(data.conditions || [])},
          ${JSON.stringify(data.programTypes || [])},
          ${JSON.stringify(data.tags || [])},
          ${data.status || 'draft'},
          ${(req as any).adminUser?.id || null}
        )
        RETURNING *
      `);

      await writeAuditLog({
        action: AuditAction.EDUCATION_CONTENT_CREATED,
        userId: (req as any).adminUser?.id,
        resourceType: "education_content",
        resourceId: (result.rows[0] as any)?.id,
        ipAddress: req.ip || "unknown",
        outcome: "success",
        details: { title: data.title, contentType: data.contentType },
      });

      res.status(201).json(result.rows[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input", details: error.errors });
      }
      console.error("[Education] Create content error:", error);
      res.status(500).json({ error: "Failed to create content" });
    }
  });

  /**
   * PUT /api/admin/education/content/:id
   * Update education content.
   */
  app.put("/api/admin/education/content/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const schema = z.object({
        title: z.string().min(1).max(500).optional(),
        description: z.string().max(2000).optional(),
        contentType: z.enum(["article", "video", "infographic", "checklist", "faq"]).optional(),
        category: z.string().optional(),
        body: z.string().optional(),
        externalUrl: z.string().url().nullable().optional(),
        thumbnailUrl: z.string().url().nullable().optional(),
        estimatedMinutes: z.number().min(1).max(120).nullable().optional(),
        difficultyLevel: z.enum(["beginner", "intermediate", "advanced"]).optional(),
        conditions: z.array(z.string()).optional(),
        programTypes: z.array(z.string()).optional(),
        tags: z.array(z.string()).optional(),
        status: z.enum(["draft", "published", "archived"]).optional(),
      });
      const data = schema.parse(req.body);

      const result = await db.execute(sql`
        UPDATE education_content SET
          title = COALESCE(${data.title}, title),
          description = COALESCE(${data.description}, description),
          content_type = COALESCE(${data.contentType}, content_type),
          category = COALESCE(${data.category}, category),
          body = COALESCE(${data.body}, body),
          external_url = COALESCE(${data.externalUrl}, external_url),
          thumbnail_url = COALESCE(${data.thumbnailUrl}, thumbnail_url),
          estimated_minutes = COALESCE(${data.estimatedMinutes}, estimated_minutes),
          difficulty_level = COALESCE(${data.difficultyLevel}, difficulty_level),
          conditions = COALESCE(${data.conditions ? JSON.stringify(data.conditions) : null}, conditions),
          program_types = COALESCE(${data.programTypes ? JSON.stringify(data.programTypes) : null}, program_types),
          tags = COALESCE(${data.tags ? JSON.stringify(data.tags) : null}, tags),
          status = COALESCE(${data.status}, status),
          updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `);

      if (!result.rows.length) {
        return res.status(404).json({ error: "Content not found" });
      }

      res.json(result.rows[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input", details: error.errors });
      }
      console.error("[Education] Update content error:", error);
      res.status(500).json({ error: "Failed to update content" });
    }
  });

  /**
   * DELETE /api/admin/education/content/:id
   * Archive (soft delete) education content.
   */
  app.delete("/api/admin/education/content/:id", adminAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await db.execute(sql`
        UPDATE education_content SET status = 'archived', updated_at = NOW()
        WHERE id = ${id}
      `);
      res.json({ success: true });
    } catch (error) {
      console.error("[Education] Delete content error:", error);
      res.status(500).json({ error: "Failed to archive content" });
    }
  });

  /**
   * POST /api/admin/education/assign
   * Assign education content to a patient.
   */
  app.post("/api/admin/education/assign", adminAuth, async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        patientId: z.number(),
        contentId: z.number(),
        assignedBy: z.number().optional(),
        dueDate: z.string().optional(),
        notes: z.string().optional(),
      });
      const data = schema.parse(req.body);

      const result = await db.execute(sql`
        INSERT INTO education_assignments (patient_id, content_id, assigned_by, due_date, notes)
        VALUES (${data.patientId}, ${data.contentId}, ${data.assignedBy || (req as any).adminUser?.id}, ${data.dueDate || null}, ${data.notes || null})
        RETURNING *
      `);

      res.status(201).json(result.rows[0]);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input", details: error.errors });
      }
      console.error("[Education] Assign content error:", error);
      res.status(500).json({ error: "Failed to assign content" });
    }
  });

  /**
   * GET /api/admin/education/analytics
   * Get education content analytics (views, completions, engagement).
   */
  app.get("/api/admin/education/analytics", adminAuth, async (req: Request, res: Response) => {
    try {
      const topContent = await db.execute(sql`
        SELECT ec.id, ec.title, ec.content_type, ec.category,
               COUNT(CASE WHEN ep.event_type = 'viewed' THEN 1 END) as views,
               COUNT(CASE WHEN ep.event_type = 'completed' THEN 1 END) as completions,
               COUNT(DISTINCT ep.patient_id) as unique_patients
        FROM education_content ec
        LEFT JOIN education_progress ep ON ep.content_id = ec.id
        WHERE ec.status = 'published'
        GROUP BY ec.id, ec.title, ec.content_type, ec.category
        ORDER BY views DESC
        LIMIT 20
      `);

      const categoryStats = await db.execute(sql`
        SELECT ec.category,
               COUNT(DISTINCT ec.id) as content_count,
               COUNT(CASE WHEN ep.event_type = 'viewed' THEN 1 END) as total_views,
               COUNT(CASE WHEN ep.event_type = 'completed' THEN 1 END) as total_completions
        FROM education_content ec
        LEFT JOIN education_progress ep ON ep.content_id = ec.id
        WHERE ec.status = 'published'
        GROUP BY ec.category
        ORDER BY total_views DESC
      `);

      const assignmentStats = await db.execute(sql`
        SELECT 
          COUNT(*) as total_assignments,
          COUNT(CASE WHEN ea.status = 'completed' THEN 1 END) as completed,
          COUNT(CASE WHEN ea.status = 'in_progress' THEN 1 END) as in_progress,
          COUNT(CASE WHEN ea.status = 'assigned' THEN 1 END) as not_started
        FROM education_assignments ea
      `);

      res.json({
        topContent: topContent.rows,
        categoryStats: categoryStats.rows,
        assignmentStats: assignmentStats.rows[0] || {},
      });
    } catch (error) {
      console.error("[Education] Analytics error:", error);
      res.status(500).json({ error: "Failed to load analytics" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PATIENT PORTAL ENDPOINTS — Content Browsing & Progress
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/portal/education/library
   * Browse published education content with filtering.
   */
  app.get("/api/portal/education/library", async (req: Request, res: Response) => {
    try {
      const category = req.query.category as string | undefined;
      const contentType = req.query.type as string | undefined;
      const search = req.query.search as string | undefined;
      const limit = Math.min(50, parseInt(req.query.limit as string) || 20);
      const offset = parseInt(req.query.offset as string) || 0;

      let whereClause = sql`WHERE ec.status = 'published'`;
      if (category) whereClause = sql`${whereClause} AND ec.category = ${category}`;
      if (contentType) whereClause = sql`${whereClause} AND ec.content_type = ${contentType}`;
      if (search) whereClause = sql`${whereClause} AND (ec.title ILIKE ${'%' + search + '%'} OR ec.description ILIKE ${'%' + search + '%'})`;

      const result = await db.execute(sql`
        SELECT ec.id, ec.title, ec.description, ec.content_type, ec.category,
               ec.thumbnail_url, ec.estimated_minutes, ec.difficulty_level,
               ec.conditions, ec.tags
        FROM education_content ec
        ${whereClause}
        ORDER BY ec.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);

      const countResult = await db.execute(sql`
        SELECT COUNT(*) as total FROM education_content ec ${whereClause}
      `);

      // Get categories for filter
      const categories = await db.execute(sql`
        SELECT DISTINCT category, COUNT(*) as count
        FROM education_content WHERE status = 'published'
        GROUP BY category ORDER BY count DESC
      `);

      res.json({
        content: result.rows,
        total: Number((countResult.rows[0] as any)?.total || 0),
        categories: categories.rows,
      });
    } catch (error) {
      console.error("[Education] Library error:", error);
      res.status(500).json({ error: "Failed to load education library" });
    }
  });

  /**
   * GET /api/portal/education/content/:id
   * Get a single education content item with full body.
   */
  app.get("/api/portal/education/content/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const result = await db.execute(sql`
        SELECT id, title, description, content_type, category, body,
               external_url, thumbnail_url, estimated_minutes, difficulty_level,
               conditions, tags
        FROM education_content
        WHERE id = ${id} AND status = 'published'
      `);

      if (!result.rows.length) {
        return res.status(404).json({ error: "Content not found" });
      }

      // Get related content
      const content = result.rows[0] as any;
      const related = await db.execute(sql`
        SELECT id, title, content_type, category, thumbnail_url, estimated_minutes
        FROM education_content
        WHERE status = 'published' AND id != ${id} AND category = ${content.category}
        ORDER BY created_at DESC
        LIMIT 4
      `);

      res.json({ ...content, relatedContent: related.rows });
    } catch (error) {
      console.error("[Education] Get content error:", error);
      res.status(500).json({ error: "Failed to load content" });
    }
  });

  /**
   * POST /api/portal/education/progress
   * Track content viewing/completion progress.
   */
  app.post("/api/portal/education/progress", async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        contentId: z.number(),
        patientId: z.number().optional(),
        eventType: z.enum(["viewed", "started", "completed", "bookmarked"]),
        progressPercent: z.number().min(0).max(100).optional(),
      });
      const data = schema.parse(req.body);

      await db.execute(sql`
        INSERT INTO education_progress (content_id, patient_id, event_type, progress_percent)
        VALUES (${data.contentId}, ${data.patientId || null}, ${data.eventType}, ${data.progressPercent || 0})
      `);

      // Update assignment status if applicable
      if (data.patientId && (data.eventType === "started" || data.eventType === "completed")) {
        const newStatus = data.eventType === "completed" ? "completed" : "in_progress";
        await db.execute(sql`
          UPDATE education_assignments
          SET status = ${newStatus},
              completed_at = ${data.eventType === "completed" ? sql`NOW()` : sql`completed_at`},
              updated_at = NOW()
          WHERE patient_id = ${data.patientId} AND content_id = ${data.contentId}
            AND status != 'completed'
        `);
      }

      res.json({ success: true });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid input" });
      }
      console.error("[Education] Progress error:", error);
      res.status(500).json({ error: "Failed to track progress" });
    }
  });

  /**
   * GET /api/portal/education/recommendations/:patientId
   * Get personalized content recommendations based on patient conditions.
   */
  app.get("/api/portal/education/recommendations/:patientId", async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);

      // Get patient's conditions and enrolled programs
      const conditions = await db.execute(sql`
        SELECT condition_name FROM patient_conditions
        WHERE patient_id = ${patientId}
      `);
      const programs = await db.execute(sql`
        SELECT program_type FROM enrollments
        WHERE patient_id = ${patientId} AND status = 'enrolled'
      `);

      const conditionNames = (conditions.rows as any[]).map(r => r.condition_name);
      const programTypes = (programs.rows as any[]).map(r => r.program_type);

      // Get content matching patient's conditions or programs, excluding already completed
      const completedIds = await db.execute(sql`
        SELECT DISTINCT content_id FROM education_progress
        WHERE patient_id = ${patientId} AND event_type = 'completed'
      `);
      const excludeIds = (completedIds.rows as any[]).map(r => r.content_id);

      let excludeClause = sql``;
      if (excludeIds.length > 0) {
        excludeClause = sql`AND ec.id NOT IN (${sql.join(excludeIds.map(id => sql`${id}`), sql`, `)})`;
      }

      // Score content by relevance
      const result = await db.execute(sql`
        SELECT ec.id, ec.title, ec.description, ec.content_type, ec.category,
               ec.thumbnail_url, ec.estimated_minutes, ec.difficulty_level,
               ec.conditions, ec.program_types
        FROM education_content ec
        WHERE ec.status = 'published' ${excludeClause}
        ORDER BY ec.created_at DESC
        LIMIT 10
      `);

      // Sort by relevance: content matching conditions/programs first
      const scored = (result.rows as any[]).map(item => {
        let score = 0;
        const itemConditions = typeof item.conditions === "string" ? JSON.parse(item.conditions) : (item.conditions || []);
        const itemPrograms = typeof item.program_types === "string" ? JSON.parse(item.program_types) : (item.program_types || []);

        for (const c of conditionNames) {
          if (itemConditions.some((ic: string) => ic.toLowerCase().includes(c.toLowerCase()))) score += 3;
        }
        for (const p of programTypes) {
          if (itemPrograms.some((ip: string) => ip.toLowerCase().includes(p.toLowerCase()))) score += 2;
        }
        return { ...item, relevanceScore: score };
      });

      scored.sort((a, b) => b.relevanceScore - a.relevanceScore);

      res.json({
        recommendations: scored,
        basedOn: { conditions: conditionNames, programs: programTypes },
      });
    } catch (error) {
      console.error("[Education] Recommendations error:", error);
      res.status(500).json({ error: "Failed to load recommendations" });
    }
  });

  /**
   * GET /api/portal/education/assigned/:patientId
   * Get content assigned to a patient by their care team.
   */
  app.get("/api/portal/education/assigned/:patientId", async (req: Request, res: Response) => {
    try {
      const patientId = parseInt(req.params.patientId);

      const result = await db.execute(sql`
        SELECT ea.id as assignment_id, ea.status as assignment_status,
               ea.due_date, ea.notes as assignment_notes, ea.assigned_at,
               ec.id, ec.title, ec.description, ec.content_type, ec.category,
               ec.thumbnail_url, ec.estimated_minutes, ec.difficulty_level
        FROM education_assignments ea
        JOIN education_content ec ON ec.id = ea.content_id
        WHERE ea.patient_id = ${patientId} AND ec.status = 'published'
        ORDER BY ea.status = 'assigned' DESC, ea.assigned_at DESC
      `);

      res.json(result.rows);
    } catch (error) {
      console.error("[Education] Assigned content error:", error);
      res.status(500).json({ error: "Failed to load assigned content" });
    }
  });
}
