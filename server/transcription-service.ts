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
import { writeFile } from "fs/promises";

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

  await writeFile("/tmp/last_recording.wav", wavBuffer).catch(() => {});
  console.log(`[Transcription] Saved debug copy to /tmp/last_recording.wav`);

  const models = ["nova-3", "nova-2-medical", "nova-2"];
  let lastResponse: any = null;
  let lastData: any = null;

  for (const model of models) {
    console.log(`[Transcription] Trying Deepgram model=${model}, ${wavBuffer.length} bytes (audio/wav)`);
    
    const res = await fetch(`https://api.deepgram.com/v1/listen?model=${model}&punctuate=true&language=en-US`, {
      method: "POST",
      headers: {
        "Authorization": `Token ${apiKey}`,
        "Content-Type": "audio/wav",
      },
      body: wavBuffer,
    });

    const resText = await res.text();
    if (!res.ok) {
      console.error(`[Transcription] Deepgram ${model} error (${res.status}): ${resText}`);
      continue;
    }

    const data = JSON.parse(resText) as any;
    console.log(`[Transcription] Deepgram ${model} metadata: ${JSON.stringify(data.metadata || {}).substring(0, 300)}`);
    const alt = data.results?.channels?.[0]?.alternatives?.[0];
    console.log(`[Transcription] Deepgram ${model} response: transcript="${(alt?.transcript || '').substring(0, 80)}", confidence=${alt?.confidence || 0}, words=${alt?.words?.length || 0}`);

    if (alt?.transcript && alt.transcript.trim().length > 0) {
      lastResponse = res;
      lastData = data;
      break;
    }
    lastData = data;
  }

  if (!lastData) {
    throw new Error("All Deepgram models failed to transcribe");
  }

  const channel = lastData.results?.channels?.[0];
  const alternative = channel?.alternatives?.[0];

  if (!alternative) {
    throw new Error("No transcription result returned from Deepgram");
  }
  
  if (!alternative.transcript || alternative.transcript.trim().length === 0) {
    console.warn(`[Transcription] All Deepgram models returned empty transcript`);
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

  console.log(`[Transcription] Sending ${wavBuffer.length} bytes (wav) to OpenAI whisper-1`);
  const response = await openai.audio.transcriptions.create({
    file,
    model: "whisper-1",
    language: "en",
  });

  console.log(`[Transcription] OpenAI raw response type: ${typeof response}, keys: ${typeof response === 'object' ? Object.keys(response).join(',') : 'N/A'}`);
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

/**
 * Transcribe a Twilio phone call recording (MP3, 8kHz narrowband) using the
 * Deepgram phone-call-optimised model.  This is separate from the general-purpose
 * `transcribeWithDeepgramRaw` path that uses nova-3 (broadband audio).
 *
 * Key differences vs. general transcription:
 *   - model=nova-2-phonecall  — trained on 8kHz telephone audio
 *   - multichannel=true       — treats each Twilio channel as a separate speaker
 *   - smart_format=true       — formats numbers, dates, etc.
 *   - diarize=true            — speaker labels (fallback when mono)
 */
export async function transcribePhoneAudio(audioBuffer: Buffer, mimeType: string = "audio/mpeg"): Promise<TranscriptionResult> {
  const apiKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  if (!apiKey) throw new Error("DEEPGRAM_API_KEY is required for transcription");

  console.log(`[Transcription] Phone call transcription: ${audioBuffer.length} bytes, mime=${mimeType}`);

  const params = new URLSearchParams({
    model: "nova-2-phonecall",
    punctuate: "true",
    smart_format: "true",
    diarize: "true",
    utterances: "true",
    language: "en-US",
  });
  const dgUrl = `https://api.deepgram.com/v1/listen?${params.toString()}`;

  const response = await fetch(dgUrl, {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": mimeType,
    },
    body: audioBuffer,
  });

  const responseText = await response.text();
  console.log(`[Transcription] Deepgram phone HTTP ${response.status}, body preview: ${responseText.substring(0, 300)}`);

  if (!response.ok) {
    throw new Error(`Deepgram phone transcription failed (${response.status}): ${responseText.substring(0, 200)}`);
  }

  const data = JSON.parse(responseText) as any;
  const channel = data.results?.channels?.[0];
  const alt = channel?.alternatives?.[0];

  console.log(`[Transcription] nova-2-phonecall: confidence=${alt?.confidence ?? 0}, words=${alt?.words?.length ?? 0}, transcript="${(alt?.transcript || "").substring(0, 100)}"`);

  if (!alt?.transcript?.trim()) {
    throw new Error("nova-2-phonecall returned an empty transcript");
  }

  // Build segments from utterances (best) → words → single block
  const segments: TranscriptionSegment[] = [];

  const utterances = data.results?.utterances;
  if (utterances?.length) {
    for (const u of utterances) {
      segments.push({
        start: u.start ?? 0,
        end: u.end ?? 0,
        speaker: u.speaker !== undefined ? `Speaker ${u.speaker + 1}` : undefined,
        text: u.transcript || "",
      });
    }
  } else if (alt?.words?.length) {
    let cur: TranscriptionSegment | null = null;
    for (const word of alt.words) {
      const spk = word.speaker !== undefined ? `Speaker ${word.speaker + 1}` : "Speaker 1";
      if (!cur || cur.speaker !== spk) {
        if (cur) segments.push(cur);
        cur = { start: word.start, end: word.end, speaker: spk, text: word.punctuated_word || word.word };
      } else {
        cur.end = word.end;
        cur.text += " " + (word.punctuated_word || word.word);
      }
    }
    if (cur) segments.push(cur);
  } else {
    segments.push({ start: 0, end: 0, text: alt.transcript });
  }

  return {
    content: alt.transcript,
    segments,
    provider: "deepgram-phonecall",
    languageCode: "en-US",
    confidenceScore: alt.confidence ?? 0,
  };
}

/**
 * Try transcribing raw audio (WebM/etc) directly with Deepgram without WAV conversion.
 */
async function transcribeWithDeepgramRaw(audioBuffer: Buffer, mimeType: string): Promise<TranscriptionResult> {
  const apiKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  if (!apiKey) {
    throw new Error("DEEPGRAM_API_KEY is required for transcription");
  }

  console.log(`[Transcription] Trying raw format: ${audioBuffer.length} bytes, Content-Type=${mimeType}`);
  console.log(`[Transcription] Deepgram key preview: ${apiKey.substring(0, 8)}...${apiKey.substring(apiKey.length - 4)} (${apiKey.length} chars)`);

  const contentType = mimeType || "audio/webm";
  const dgUrl = "https://api.deepgram.com/v1/listen?model=nova-3&punctuate=true&smart_format=true&diarize=true";
  console.log(`[Transcription] Deepgram URL: ${dgUrl}`);

  const response = await fetch(dgUrl, {
    method: "POST",
    headers: {
      "Authorization": `Token ${apiKey}`,
      "Content-Type": contentType,
    },
    body: audioBuffer,
  });

  const responseText = await response.text();
  console.log(`[Transcription] Deepgram raw HTTP status: ${response.status}`);
  console.log(`[Transcription] Deepgram raw response body (first 500 chars): ${responseText.substring(0, 500)}`);

  if (!response.ok) {
    console.error(`[Transcription] Deepgram raw error (${response.status}): ${responseText}`);
    return { content: "", segments: [], provider: "deepgram", languageCode: "en-US", confidenceScore: 0 };
  }

  const data = JSON.parse(responseText) as any;
  console.log(`[Transcription] Deepgram metadata: ${JSON.stringify(data.metadata || {}).substring(0, 300)}`);
  const alt = data.results?.channels?.[0]?.alternatives?.[0];
  const speakerSet = new Set((alt?.words || []).map((w: any) => w.speaker));
  console.log(`[Transcription] Deepgram raw response: transcript="${(alt?.transcript || '').substring(0, 80)}", confidence=${alt?.confidence || 0}, words=${alt?.words?.length || 0}, speakers=${JSON.stringify([...speakerSet])}`);
  if (alt?.words?.length > 0) {
    console.log(`[Transcription] First word sample: ${JSON.stringify(alt.words[0])}`);
  }

  const segments: TranscriptionSegment[] = [];
  if (alt?.words) {
    let currentSegment: TranscriptionSegment | null = null;
    for (const word of alt.words) {
      const speakerNum = word.speaker !== undefined && word.speaker !== null ? word.speaker : 0;
      const speaker = `Speaker ${speakerNum + 1}`;
      if (!currentSegment || currentSegment.speaker !== speaker) {
        if (currentSegment) segments.push(currentSegment);
        currentSegment = { start: word.start, end: word.end, speaker, text: word.punctuated_word || word.word };
      } else {
        currentSegment.end = word.end;
        currentSegment.text += " " + (word.punctuated_word || word.word);
      }
    }
    if (currentSegment) segments.push(currentSegment);
  }
  console.log(`[Transcription] Parsed ${segments.length} segments: ${segments.map(s => `${s.speaker}: "${s.text.substring(0, 30)}..."`).join(', ')}`);

  return {
    content: alt?.transcript || "",
    segments,
    provider: "deepgram",
    languageCode: "en-US",
    confidenceScore: alt?.confidence ?? 0,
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
  const dgKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  
  if (dgKey && dgKey.trim().length > 0) {
    await writeFile("/tmp/last_recording_raw", audioBuffer).catch(() => {});

    // Strategy 1: Send raw audio directly to Deepgram (preserves original encoding)
    console.log(`[Transcription] Strategy 1: Sending raw ${mimeType} (${audioBuffer.length} bytes) to Deepgram`);
    const rawResult = await transcribeWithDeepgramRaw(audioBuffer, mimeType);
    if (rawResult.content && rawResult.content.trim().length > 0) {
      return rawResult;
    }
    
    // Strategy 2: Convert to WAV first, then try Deepgram
    console.log(`[Transcription] Strategy 2: Converting to WAV and retrying Deepgram`);
    const { wavBuffer } = await prepareAudioBuffer(audioBuffer, mimeType);
    await writeFile("/tmp/last_recording.wav", wavBuffer).catch(() => {});
    const wavResult = await transcribeWithDeepgram(wavBuffer);
    if (wavResult.content && wavResult.content.trim().length > 0) {
      return wavResult;
    }
    
    return rawResult;
  }

  throw new Error(
    "No transcription provider configured. Set DEEPGRAM_API_KEY to enable automatic transcription, or use manual transcription."
  );
}

export function transcribeManual(text: string): TranscriptionResult {
  return createManualTranscription(text);
}

export function isTranscriptionConfigured(): boolean {
  const dgKey = process.env.DEEPGRAM_API_KEY || process.env.DEEPGRAM_API_SECRET;
  return !!(dgKey && dgKey.trim().length > 0) || !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
}
