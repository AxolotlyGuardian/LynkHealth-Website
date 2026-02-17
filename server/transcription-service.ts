/**
 * Transcription Service
 *
 * Converts audio recordings to text using configurable ASR providers.
 * Designed for HIPAA compliance — all providers must have BAAs.
 *
 * Supported providers:
 *   - deepgram (recommended, requires DEEPGRAM_API_KEY)
 *   - openai-whisper (requires AI_INTEGRATIONS_OPENAI_API_KEY)
 *   - manual  (paste-in transcription, no external API)
 *
 * Audio is processed server-side; raw audio is never stored permanently.
 */

import { openai, ensureCompatibleFormat } from "./replit_integrations/audio/client";
import { toFile } from "openai";

export interface TranscriptionSegment {
  start: number;     // seconds
  end: number;       // seconds
  speaker?: string;  // speaker label
  text: string;
}

export interface TranscriptionResult {
  content: string;                    // full transcript text
  segments: TranscriptionSegment[];   // timestamped segments
  provider: string;
  languageCode: string;
  confidenceScore: number;            // 0-1
}

/**
 * Transcribe audio using Deepgram Nova-2 Medical.
 * Requires DEEPGRAM_API_KEY environment variable.
 */
async function transcribeWithDeepgram(audioBuffer: Buffer, mimeType: string): Promise<TranscriptionResult> {
  const apiKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  if (!apiKey) {
    throw new Error("DEEPGRAM_API_KEY is required for transcription");
  }

  console.log(`[Transcription] Sending ${audioBuffer.length} bytes (${mimeType}) to Deepgram Nova-2 Medical`);
  
  const response = await fetch("https://api.deepgram.com/v1/listen?model=nova-2-medical&smart_format=true&diarize=true&punctuate=true&language=en-US", {
    method: "POST",
    headers: {
      "Authorization": `Token ${apiKey}`,
      "Content-Type": mimeType,
    },
    body: audioBuffer,
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`[Transcription] Deepgram API error (${response.status}): ${errorText}`);
    throw new Error(`Deepgram API error (${response.status}): ${errorText}`);
  }

  const data = await response.json() as any;
  const channel = data.results?.channels?.[0];
  const alternative = channel?.alternatives?.[0];

  console.log(`[Transcription] Deepgram response: transcript length=${alternative?.transcript?.length || 0}, confidence=${alternative?.confidence || 0}, words=${alternative?.words?.length || 0}`);

  if (!alternative) {
    throw new Error("No transcription result returned from Deepgram");
  }
  
  // If Deepgram returns empty transcript, fall back to OpenAI
  if (!alternative.transcript || alternative.transcript.trim().length === 0) {
    console.warn(`[Transcription] Deepgram returned empty transcript, attempting OpenAI fallback...`);
    if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
      return transcribeWithOpenAI(audioBuffer, mimeType);
    }
  }

  const segments: TranscriptionSegment[] = [];
  if (alternative.paragraphs?.paragraphs) {
    for (const paragraph of alternative.paragraphs.paragraphs) {
      for (const sentence of paragraph.sentences || []) {
        segments.push({
          start: sentence.start || 0,
          end: sentence.end || 0,
          speaker: `Speaker ${paragraph.speaker !== undefined ? paragraph.speaker + 1 : "?"}`,
          text: sentence.text || "",
        });
      }
    }
  } else if (alternative.words) {
    // Fallback: group words into segments by speaker
    let currentSegment: TranscriptionSegment | null = null;
    for (const word of alternative.words) {
      const speaker = `Speaker ${(word.speaker ?? 0) + 1}`;
      if (!currentSegment || currentSegment.speaker !== speaker) {
        if (currentSegment) segments.push(currentSegment);
        currentSegment = {
          start: word.start,
          end: word.end,
          speaker,
          text: word.punctuated_word || word.word,
        };
      } else {
        currentSegment.end = word.end;
        currentSegment.text += " " + (word.punctuated_word || word.word);
      }
    }
    if (currentSegment) segments.push(currentSegment);
  }

  return {
    content: alternative.transcript || "",
    segments,
    provider: "deepgram",
    languageCode: "en-US",
    confidenceScore: alternative.confidence ?? 0,
  };
}

/**
 * Transcribe audio using OpenAI Whisper (gpt-4o-mini-transcribe).
 * Requires AI_INTEGRATIONS_OPENAI_API_KEY environment variable.
 */
async function transcribeWithOpenAI(audioBuffer: Buffer, mimeType: string): Promise<TranscriptionResult> {
  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("AI_INTEGRATIONS_OPENAI_API_KEY is required for OpenAI transcription");
  }

  // Convert to compatible format (WAV or MP3)
  const { buffer: compatibleBuffer, format } = await ensureCompatibleFormat(audioBuffer);

  // Create a file object from the buffer
  const file = await toFile(compatibleBuffer, `audio.${format}`);

  // Call OpenAI transcription API
  console.log(`[Transcription] Sending ${compatibleBuffer.length} bytes (${format}) to OpenAI gpt-4o-mini-transcribe`);
  const response = await openai.audio.transcriptions.create({
    file,
    model: "gpt-4o-mini-transcribe",
  });

  const text = typeof response === "string" ? response : (response as any).text || "";
  console.log(`[Transcription] OpenAI response text length: ${text.length}, preview: "${text.substring(0, 100)}"`);

  // Create a single segment with the full transcript
  const segments: TranscriptionSegment[] = [{
    start: 0,
    end: 0,
    text,
  }];

  return {
    content: text,
    segments,
    provider: "openai-whisper",
    languageCode: "en-US",
    confidenceScore: 0.95,
  };
}

/**
 * Create a manual transcription result from user-provided text.
 */
function createManualTranscription(text: string): TranscriptionResult {
  return {
    content: text,
    segments: [{
      start: 0,
      end: 0,
      speaker: "Manual Entry",
      text,
    }],
    provider: "manual",
    languageCode: "en-US",
    confidenceScore: 1.0,
  };
}

/**
 * Main transcription entry point.
 * Routes to the configured provider.
 * Priority: Deepgram > OpenAI > Error
 */
export async function transcribeAudio(
  audioBuffer: Buffer,
  mimeType: string = "audio/webm",
): Promise<TranscriptionResult> {
  // Use Deepgram if configured (check for non-empty key)
  const dgKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  if (dgKey && dgKey.trim().length > 0) {
    return transcribeWithDeepgram(audioBuffer, mimeType);
  }

  // Fallback to OpenAI if configured
  if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
    return transcribeWithOpenAI(audioBuffer, mimeType);
  }

  throw new Error(
    "No transcription provider configured. Set DEEPGRAM_API_KEY or AI_INTEGRATIONS_OPENAI_API_KEY to enable automatic transcription, or use manual transcription."
  );
}

/**
 * Create a transcription from manually entered text.
 */
export function transcribeManual(text: string): TranscriptionResult {
  return createManualTranscription(text);
}

/**
 * Check if automatic transcription is available.
 */
export function isTranscriptionConfigured(): boolean {
  const dgKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  return !!(dgKey && dgKey.trim().length > 0) || !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
}
