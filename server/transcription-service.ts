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

import { openai, ensureCompatibleFormat, convertToWav, detectAudioFormat } from "./replit_integrations/audio/client";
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

function analyzeAudioBuffer(buffer: Buffer, label: string): void {
  const format = detectAudioFormat(buffer);
  console.log(`[Audio Diagnostics] ${label}: ${buffer.length} bytes, detected format: ${format}`);

  if (format === "wav" && buffer.length > 44) {
    const dataStart = 44;
    const sampleCount = Math.min((buffer.length - dataStart) / 2, 1000);
    let maxAmplitude = 0;
    let sumSquared = 0;
    for (let i = 0; i < sampleCount; i++) {
      const sample = Math.abs(buffer.readInt16LE(dataStart + i * 2));
      maxAmplitude = Math.max(maxAmplitude, sample);
      sumSquared += sample * sample;
    }
    const rms = Math.sqrt(sumSquared / sampleCount);
    console.log(`[Audio Diagnostics] ${label}: WAV peak amplitude=${maxAmplitude}/32767, RMS=${rms.toFixed(1)}, ${maxAmplitude < 100 ? "SILENT - audio appears to contain no speech" : "audio has content"}`);
  }
}

async function prepareAudioBuffer(audioBuffer: Buffer, mimeType: string): Promise<{ wavBuffer: Buffer; originalFormat: string }> {
  const originalFormat = detectAudioFormat(audioBuffer);
  console.log(`[Transcription] Original audio: ${audioBuffer.length} bytes, mime=${mimeType}, detected=${originalFormat}`);

  if (originalFormat === "wav") {
    return { wavBuffer: audioBuffer, originalFormat };
  }

  console.log(`[Transcription] Converting ${originalFormat} to WAV via ffmpeg...`);
  const wavBuffer = await convertToWav(audioBuffer);
  console.log(`[Transcription] Converted to WAV: ${wavBuffer.length} bytes`);
  return { wavBuffer, originalFormat };
}

/**
 * Transcribe audio using Deepgram Nova-2 Medical.
 * Always converts to WAV first for maximum reliability.
 */
async function transcribeWithDeepgram(wavBuffer: Buffer): Promise<TranscriptionResult> {
  const apiKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  if (!apiKey) {
    throw new Error("DEEPGRAM_API_KEY is required for transcription");
  }

  analyzeAudioBuffer(wavBuffer, "Deepgram input");

  console.log(`[Transcription] Sending ${wavBuffer.length} bytes (audio/wav) to Deepgram Nova-2 Medical`);
  
  const response = await fetch("https://api.deepgram.com/v1/listen?model=nova-2-medical&smart_format=true&diarize=true&punctuate=true&language=en-US&encoding=linear16&sample_rate=16000&channels=1", {
    method: "POST",
    headers: {
      "Authorization": `Token ${apiKey}`,
      "Content-Type": "audio/wav",
    },
    body: wavBuffer,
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
  
  if (!alternative.transcript || alternative.transcript.trim().length === 0) {
    console.warn(`[Transcription] Deepgram returned empty transcript`);
    if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
      console.log(`[Transcription] Falling back to OpenAI...`);
      return transcribeWithOpenAI(wavBuffer);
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
 * Accepts WAV buffer directly.
 */
async function transcribeWithOpenAI(wavBuffer: Buffer): Promise<TranscriptionResult> {
  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("AI_INTEGRATIONS_OPENAI_API_KEY is required for OpenAI transcription");
  }

  analyzeAudioBuffer(wavBuffer, "OpenAI input");

  const file = await toFile(wavBuffer, "audio.wav");

  console.log(`[Transcription] Sending ${wavBuffer.length} bytes (wav) to OpenAI gpt-4o-mini-transcribe`);
  const response = await openai.audio.transcriptions.create({
    file,
    model: "gpt-4o-mini-transcribe",
  });

  const text = typeof response === "string" ? response : (response as any).text || "";
  console.log(`[Transcription] OpenAI response text length: ${text.length}, preview: "${text.substring(0, 100)}"`);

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
 * Converts audio to WAV first, then routes to configured provider.
 * Priority: Deepgram > OpenAI > Error
 */
export async function transcribeAudio(
  audioBuffer: Buffer,
  mimeType: string = "audio/webm",
): Promise<TranscriptionResult> {
  const { wavBuffer } = await prepareAudioBuffer(audioBuffer, mimeType);

  const dgKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  if (dgKey && dgKey.trim().length > 0) {
    return transcribeWithDeepgram(wavBuffer);
  }

  if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
    return transcribeWithOpenAI(wavBuffer);
  }

  throw new Error(
    "No transcription provider configured. Set DEEPGRAM_API_KEY or AI_INTEGRATIONS_OPENAI_API_KEY to enable automatic transcription, or use manual transcription."
  );
}

export function transcribeManual(text: string): TranscriptionResult {
  return createManualTranscription(text);
}

export function isTranscriptionConfigured(): boolean {
  const dgKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  return !!(dgKey && dgKey.trim().length > 0) || !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
}
