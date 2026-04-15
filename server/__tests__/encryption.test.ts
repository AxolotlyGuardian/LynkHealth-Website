/**
 * Unit Tests — PHI Field-Level Encryption (server/encryption.ts)
 *
 * Validates AES-256-GCM encrypt/decrypt round-trips, key ID versioning,
 * HMAC search hashing, and graceful degradation when env vars are absent.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  encryptField,
  decryptField,
  hashForSearch,
  isEncryptionConfigured,
  getCurrentKeyId,
} from "../encryption";
import crypto from "crypto";

// Generate deterministic test keys (never use these in production)
const TEST_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex"); // 64 hex chars
const TEST_HMAC_KEY = crypto.randomBytes(32).toString("hex");

describe("encryption", () => {
  // ── Setup & Teardown ──────────────────────────────────────────────────────
  const originalEnv = { ...process.env };

  function configureEncryption() {
    process.env.PHI_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
    process.env.PHI_ENCRYPTION_KEY_ID = "v1";
    process.env.PHI_HMAC_KEY = TEST_HMAC_KEY;
  }

  function clearEncryption() {
    delete process.env.PHI_ENCRYPTION_KEY;
    delete process.env.PHI_ENCRYPTION_KEY_ID;
    delete process.env.PHI_HMAC_KEY;
  }

  afterEach(() => {
    // Restore original env after each test
    process.env = { ...originalEnv };
  });

  // ── isEncryptionConfigured ────────────────────────────────────────────────
  describe("isEncryptionConfigured", () => {
    it("returns false when env vars are not set", () => {
      clearEncryption();
      expect(isEncryptionConfigured()).toBe(false);
    });

    it("returns true when both keys are set", () => {
      configureEncryption();
      expect(isEncryptionConfigured()).toBe(true);
    });

    it("returns false when only encryption key is set", () => {
      clearEncryption();
      process.env.PHI_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
      expect(isEncryptionConfigured()).toBe(false);
    });
  });

  // ── getCurrentKeyId ───────────────────────────────────────────────────────
  describe("getCurrentKeyId", () => {
    it("returns 'v1' as default when env var is not set", () => {
      clearEncryption();
      expect(getCurrentKeyId()).toBe("v1");
    });

    it("returns the configured key ID", () => {
      process.env.PHI_ENCRYPTION_KEY_ID = "v3";
      expect(getCurrentKeyId()).toBe("v3");
    });
  });

  // ── encryptField / decryptField ───────────────────────────────────────────
  describe("encryptField and decryptField", () => {
    beforeEach(() => {
      configureEncryption();
    });

    it("encrypts and decrypts a simple string correctly", () => {
      const plaintext = "John Doe";
      const encrypted = encryptField(plaintext);
      expect(encrypted).not.toBe(plaintext);
      expect(decryptField(encrypted)).toBe(plaintext);
    });

    it("encrypts and decrypts an empty string", () => {
      const encrypted = encryptField("");
      const decrypted = decryptField(encrypted);
      expect(decrypted).toBe("");
    });

    it("encrypts and decrypts unicode / special characters", () => {
      const plaintext = "María García — 555-0123 — PHI data 🏥";
      const encrypted = encryptField(plaintext);
      expect(decryptField(encrypted)).toBe(plaintext);
    });

    it("produces different ciphertexts for the same plaintext (random IV)", () => {
      const plaintext = "Same input";
      const encrypted1 = encryptField(plaintext);
      const encrypted2 = encryptField(plaintext);
      expect(encrypted1).not.toBe(encrypted2);
      // But both decrypt to the same value
      expect(decryptField(encrypted1)).toBe(plaintext);
      expect(decryptField(encrypted2)).toBe(plaintext);
    });

    it("encrypted output has format keyId:iv:ciphertext:authTag", () => {
      const encrypted = encryptField("test");
      const parts = encrypted.split(":");
      expect(parts).toHaveLength(4);
      expect(parts[0]).toBe("v1"); // key ID
    });

    it("passes through plaintext when encryption is not configured", () => {
      clearEncryption();
      const plaintext = "unencrypted data";
      expect(encryptField(plaintext)).toBe(plaintext);
    });

    it("returns legacy plaintext as-is during decryption", () => {
      // Simulate legacy data that was stored before encryption was enabled
      const legacyPlaintext = "John Doe";
      expect(decryptField(legacyPlaintext)).toBe(legacyPlaintext);
    });

    it("returns falsy values as-is during decryption", () => {
      expect(decryptField("")).toBe("");
    });

    it("detects tampered ciphertext via GCM auth tag", () => {
      const encrypted = encryptField("sensitive data");
      const parts = encrypted.split(":");
      // Tamper with the ciphertext portion
      const tamperedCiphertext = Buffer.from("tampered").toString("base64");
      const tampered = `${parts[0]}:${parts[1]}:${tamperedCiphertext}:${parts[3]}`;
      expect(() => decryptField(tampered)).toThrow();
    });
  });

  // ── hashForSearch ─────────────────────────────────────────────────────────
  describe("hashForSearch", () => {
    beforeEach(() => {
      configureEncryption();
    });

    it("produces a deterministic hash for the same input", () => {
      const hash1 = hashForSearch("test@example.com");
      const hash2 = hashForSearch("test@example.com");
      expect(hash1).toBe(hash2);
    });

    it("produces different hashes for different inputs", () => {
      const hash1 = hashForSearch("alice@example.com");
      const hash2 = hashForSearch("bob@example.com");
      expect(hash1).not.toBe(hash2);
    });

    it("normalizes input to lowercase and trims whitespace", () => {
      const hash1 = hashForSearch("Test@Example.com");
      const hash2 = hashForSearch("  test@example.com  ");
      expect(hash1).toBe(hash2);
    });

    it("returns a 64-character hex string (SHA-256)", () => {
      const hash = hashForSearch("test");
      expect(hash).toMatch(/^[a-f0-9]{64}$/);
    });

    it("returns empty string when encryption is not configured", () => {
      clearEncryption();
      expect(hashForSearch("test")).toBe("");
    });
  });
});
