/**
 * Unit Tests — File Upload Security (server/file-security.ts)
 *
 * Validates the validateFileContent Express middleware, which inspects
 * magic bytes to prevent MIME-type spoofing and polyglot file attacks.
 *
 * Since validateFileContent is Express middleware (req, res, next),
 * we mock the request/response objects to test its behavior.
 */
import { describe, it, expect, vi } from "vitest";
import { validateFileContent } from "../file-security";
import type { Request, Response, NextFunction } from "express";

function createMockReqResNext(file?: { originalname: string; buffer: Buffer }) {
  const req = { file } as unknown as Request;
  const resJson = vi.fn();
  const resStatus = vi.fn(() => ({ json: resJson }));
  const res = { status: resStatus, json: resJson } as unknown as Response;
  const next = vi.fn();
  return { req, res, resStatus, resJson, next };
}

describe("file-security — validateFileContent middleware", () => {
  it("calls next() when no file is present (allows route handler to decide)", () => {
    const { req, res, next } = createMockReqResNext(undefined);
    validateFileContent(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("accepts a valid PDF file (magic bytes %PDF)", () => {
    const pdfBuffer = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25]);
    const { req, res, next } = createMockReqResNext({
      originalname: "report.pdf",
      buffer: pdfBuffer,
    });
    validateFileContent(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("accepts a valid XLSX file (PK zip magic bytes)", () => {
    const xlsxBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
    const { req, res, next } = createMockReqResNext({
      originalname: "data.xlsx",
      buffer: xlsxBuffer,
    });
    validateFileContent(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("accepts a valid CSV file (text, no magic bytes required)", () => {
    const csvContent = "Name,DOB,MRN\nJohn Doe,1990-01-01,12345\n";
    const { req, res, next } = createMockReqResNext({
      originalname: "patients.csv",
      buffer: Buffer.from(csvContent, "utf-8"),
    });
    validateFileContent(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("rejects a file with mismatched extension and magic bytes (EXE disguised as PDF)", () => {
    // MZ header (Windows EXE) disguised as a .pdf
    const exeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const { req, res, resStatus, next } = createMockReqResNext({
      originalname: "malicious.pdf",
      buffer: exeBuffer,
    });
    validateFileContent(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(resStatus).toHaveBeenCalledWith(400);
  });

  it("rejects files with unsupported extensions", () => {
    const buffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00]);
    const { req, res, resStatus, next } = createMockReqResNext({
      originalname: "malware.exe",
      buffer: buffer,
    });
    validateFileContent(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(resStatus).toHaveBeenCalledWith(400);
  });

  it("accepts a valid JPEG file", () => {
    // JPEG files are binary and may contain null bytes, but image types
    // are not subject to the null-byte polyglot check in the middleware
    const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x10, 0x4a, 0x46]);
    const { req, res, next } = createMockReqResNext({
      originalname: "photo.jpg",
      buffer: jpegBuffer,
    });
    validateFileContent(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("accepts a valid PNG file", () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const { req, res, next } = createMockReqResNext({
      originalname: "image.png",
      buffer: pngBuffer,
    });
    validateFileContent(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("assigns a sanitized safe filename on success", () => {
    const pdfBuffer = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const file = { originalname: "report.pdf", buffer: pdfBuffer } as any;
    const { req, res, next } = createMockReqResNext(file);
    (req as any).file = file;
    validateFileContent(req, res, next);
    expect(next).toHaveBeenCalled();
    // safeFileName should be a hex string + .pdf
    expect(file.safeFileName).toMatch(/^[a-f0-9]{32}\.pdf$/);
  });
});
