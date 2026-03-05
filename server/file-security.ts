/**
 * File Upload Security Middleware - V-06 Fix
 *
 * Validates uploaded files using magic byte (file signature) inspection,
 * not just MIME type or extension. This prevents:
 *   - MIME type spoofing (e.g. renaming a .exe to .pdf)
 *   - Extension spoofing
 *   - Polyglot file attacks
 *
 * Used for ERA/EOB uploads, document uploads, and any future file intake.
 */

import type { Request, Response, NextFunction } from "express";
import multer from "multer";
import path from "path";
import crypto from "crypto";

// ── Allowed file type definitions ────────────────────────────────────────────

interface FileSignature {
  mimeType: string;
  extensions: string[];
  magicBytes: Buffer;
  offset?: number; // byte offset to start checking (default 0)
}

const ALLOWED_SIGNATURES: FileSignature[] = [
  // PDF: %PDF
  {
    mimeType: "application/pdf",
    extensions: [".pdf"],
    magicBytes: Buffer.from([0x25, 0x50, 0x44, 0x46]),
  },
  // CSV / plain text (no magic bytes — validated by extension + content check)
  {
    mimeType: "text/csv",
    extensions: [".csv"],
    magicBytes: Buffer.alloc(0), // no magic bytes for text
  },
  // XLSX: PK (ZIP-based Office Open XML)
  {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: [".xlsx"],
    magicBytes: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  },
  // XLS: D0 CF 11 E0 (Compound Document)
  {
    mimeType: "application/vnd.ms-excel",
    extensions: [".xls"],
    magicBytes: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]),
  },
  // PNG
  {
    mimeType: "image/png",
    extensions: [".png"],
    magicBytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  // JPEG
  {
    mimeType: "image/jpeg",
    extensions: [".jpg", ".jpeg"],
    magicBytes: Buffer.from([0xff, 0xd8, 0xff]),
  },
  // 835 EDI / plain text (no magic bytes)
  {
    mimeType: "text/plain",
    extensions: [".txt", ".835", ".edi"],
    magicBytes: Buffer.alloc(0),
  },
];

// Maximum file size: 25 MB
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

// ── Magic byte validator ──────────────────────────────────────────────────────

function validateMagicBytes(buffer: Buffer, signature: FileSignature): boolean {
  if (signature.magicBytes.length === 0) return true; // text files — no magic bytes
  const offset = signature.offset ?? 0;
  if (buffer.length < offset + signature.magicBytes.length) return false;
  return buffer.subarray(offset, offset + signature.magicBytes.length)
    .equals(signature.magicBytes);
}

function getSignatureForExtension(ext: string): FileSignature | undefined {
  return ALLOWED_SIGNATURES.find(s => s.extensions.includes(ext.toLowerCase()));
}

// ── Multer configuration (memory storage for magic byte inspection) ───────────

export const secureUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const sig = getSignatureForExtension(ext);
    if (!sig) {
      return cb(new Error(`File type '${ext}' is not permitted. Allowed: PDF, CSV, XLSX, XLS, PNG, JPEG, TXT, EDI`));
    }
    cb(null, true);
  },
});

/**
 * Middleware: validates the uploaded file's magic bytes after multer has read it.
 * Must be used AFTER secureUpload middleware.
 *
 * Usage:
 *   app.post("/api/upload", secureUpload.single("file"), validateFileContent, handler)
 */
export function validateFileContent(req: Request, res: Response, next: NextFunction) {
  const file = (req as any).file;
  if (!file) return next(); // no file — let route handler decide

  const ext = path.extname(file.originalname).toLowerCase();
  const sig = getSignatureForExtension(ext);

  if (!sig) {
    return res.status(400).json({ error: "Unsupported file type" });
  }

  if (sig.magicBytes.length > 0 && !validateMagicBytes(file.buffer, sig)) {
    return res.status(400).json({
      error: `File content does not match the declared type '${ext}'. Upload rejected for security reasons.`,
    });
  }

  // Additional: reject files with null bytes (common in polyglot attacks)
  if (file.buffer.includes(0x00) && !["application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel"].includes(sig.mimeType)) {
    return res.status(400).json({ error: "File contains invalid binary content" });
  }

  // Attach a sanitized filename (no path traversal, no special chars)
  const safeBaseName = crypto.randomBytes(16).toString("hex");
  file.safeFileName = `${safeBaseName}${ext}`;

  next();
}

/**
 * Error handler for multer errors (file too large, wrong type, etc.)
 * Must be registered after routes that use secureUpload.
 */
export function handleUploadError(err: any, _req: Request, res: Response, next: NextFunction) {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: `File too large. Maximum size is ${MAX_FILE_SIZE_BYTES / 1024 / 1024} MB.` });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  if (err?.message?.includes("not permitted") || err?.message?.includes("Unsupported")) {
    return res.status(400).json({ error: err.message });
  }
  next(err);
}
