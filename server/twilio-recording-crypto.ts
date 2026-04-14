/**
 * Twilio Encrypted Recording Decryption
 *
 * Twilio can encrypt call recordings at rest using your RSA public key.
 * When encryption is enabled:
 *   1. Twilio generates an AES-256-GCM content encryption key (CEK)
 *   2. Twilio encrypts the recording file with the CEK + random IV
 *   3. Twilio encrypts the CEK with your RSA-OAEP public key
 *   4. The recording resource carries `encryption_details` with the encrypted CEK + IV
 *
 * To decrypt:
 *   1. RSA-OAEP decrypt the CEK with our private key → raw 32-byte AES key
 *   2. AES-256-GCM decrypt the recording file with the CEK + IV → plaintext MP3
 *
 * Reference: https://www.twilio.com/docs/voice/api/recording#encrypted-recordings
 *
 * HIPAA: Private key is stored only as an environment secret — never in code or DB.
 */

import { privateDecrypt, createDecipheriv, constants } from "crypto";

export interface TwilioEncryptionDetails {
  encrypted_cek: string;   // base64-encoded RSA-OAEP encrypted AES-256 key
  iv: string;              // base64-encoded 12-byte AES-GCM IV
}

/**
 * Returns true if the private key is configured and decryption is available.
 */
export function isRecordingDecryptionConfigured(): boolean {
  const key = process.env.TWILIO_RECORDING_PRIVATE_KEY;
  return !!(key && key.includes("PRIVATE KEY"));
}

/**
 * Decrypt a Twilio encrypted recording buffer.
 *
 * @param encryptedBuffer  Raw bytes of the encrypted recording file from Twilio
 * @param encryptionDetails  The `encryption_details` object from the recording resource
 * @returns Decrypted audio buffer (plain MP3)
 */
export function decryptTwilioRecording(
  encryptedBuffer: Buffer,
  encryptionDetails: TwilioEncryptionDetails
): Buffer {
  const privateKeyPem = process.env.TWILIO_RECORDING_PRIVATE_KEY;
  if (!privateKeyPem) {
    throw new Error("TWILIO_RECORDING_PRIVATE_KEY is not configured");
  }

  // Step 1: RSA-OAEP decrypt the content encryption key (CEK)
  const encryptedCek = Buffer.from(encryptionDetails.encrypted_cek, "base64");
  const cek = privateDecrypt(
    { key: privateKeyPem, padding: constants.RSA_PKCS1_OAEP_PADDING },
    encryptedCek
  );

  // Step 2: AES-256-GCM decrypt the recording
  // Twilio appends the 16-byte GCM auth tag to the end of the ciphertext
  const iv = Buffer.from(encryptionDetails.iv, "base64");
  const authTag = encryptedBuffer.slice(encryptedBuffer.length - 16);
  const ciphertext = encryptedBuffer.slice(0, encryptedBuffer.length - 16);

  const decipher = createDecipheriv("aes-256-gcm", cek, iv, { authTagLength: 16 });
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * Download a Twilio recording and decrypt it if encrypted.
 * Always returns a plain MP3 buffer regardless of whether encryption was used.
 *
 * @param recordingSid  The Twilio recording SID (RE...)
 * @param encryptionDetails  Present on the recording resource when encrypted; null otherwise
 */
export async function downloadTwilioRecording(
  recordingSid: string,
  encryptionDetails: TwilioEncryptionDetails | null
): Promise<Buffer> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error("TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN not configured");
  }

  const audioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Recordings/${recordingSid}.mp3`;
  const res = await fetch(audioUrl, {
    headers: {
      Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
    },
  });

  if (!res.ok) {
    throw new Error(`Twilio recording download failed: HTTP ${res.status}`);
  }

  const raw = Buffer.from(await res.arrayBuffer());

  if (!encryptionDetails) {
    console.log(`[RecordingCrypto] Recording ${recordingSid} is unencrypted (${raw.length} bytes)`);
    return raw;
  }

  console.log(`[RecordingCrypto] Decrypting recording ${recordingSid} (${raw.length} bytes encrypted)…`);
  const decrypted = decryptTwilioRecording(raw, encryptionDetails);
  console.log(`[RecordingCrypto] Decrypted to ${decrypted.length} bytes`);
  return decrypted;
}
