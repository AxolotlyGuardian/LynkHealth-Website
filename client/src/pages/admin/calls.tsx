import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adminFetch } from "@/lib/admin-auth";
import CallRecorder from "@/components/admin/CallRecorder";
import {
  Mic, FileText, Clock, CheckCircle2, AlertCircle, Loader2,
  ChevronLeft, ChevronRight, Plus, Pen, Save, ArrowRight, Upload, Download, Search, X, Calendar, Trash2, RefreshCw,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface CallSession {
  id: number;
  clinicianId: number;
  practiceId: number | null;
  patientReference: string | null;
  programType: string | null;
  callStartedAt: string;
  callEndedAt: string | null;
  durationSeconds: number | null;
  status: string;
  createdAt: string;
  clinicianName?: string;
  clinicianEmail?: string;
  practiceName?: string | null;
  hasTranscript?: boolean;
  soapStatus?: string | null;
  processingStatus?: string;
  twilioRecordingSid?: string | null;
}

interface Transcript {
  id: number;
  callSessionId: number;
  content: string;
  segments: string | null;
  provider: string | null;
  confidenceScore: string | null;
}

interface SoapNote {
  id: number;
  callSessionId: number;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  status: string;
  aiModel: string | null;
  signedAt: string | null;
}

type ViewMode = "list" | "new-call" | "import" | "import-bulk" | "detail";

interface CallsPageProps {
  practices: { id: number; name: string }[];
}

const PROGRAM_TYPES = ["CCM", "PCM", "BHI", "RPM", "RTM", "APCM", "CCCM", "CCO", "AWV"];
const ROWS_PER_PAGE = 15;

const AVATAR_COLORS = [
  "#e74c3c", "#2ecc71", "#3498db", "#9b59b6", "#e67e22",
  "#1abc9c", "#e91e63", "#00bcd4", "#ff9800", "#8bc34a",
  "#795548", "#607d8b", "#673ab7", "#009688", "#ff5722",
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name: string): string {
  const parts = name.split(" ").filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString();
}

function formatDateLong(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) + ", " +
    d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

interface TranscriptSegment {
  start: number;
  end: number;
  speaker?: string;
  text: string;
}

const SPEAKER_COLORS = [
  "text-blue-700 bg-blue-100",
  "text-emerald-700 bg-emerald-100",
  "text-purple-700 bg-purple-100",
  "text-blue-700 bg-blue-100",
  "text-rose-700 bg-rose-100",
  "text-cyan-700 bg-cyan-100",
];

function TranscriptDisplay({ transcript }: { transcript: Transcript }) {
  let segments: TranscriptSegment[] = [];
  try {
    if (transcript.segments) {
      segments = JSON.parse(transcript.segments);
    }
  } catch {
    segments = [];
  }

  const hasSpeakers = segments.length > 0 && segments.some((s) => s.speaker && s.speaker !== "Manual Entry");

  if (!hasSpeakers) {
    return (
      <div className="bg-slate-50 rounded-lg p-3 max-h-60 overflow-y-auto text-sm text-slate-700 whitespace-pre-wrap">
        {transcript.content}
      </div>
    );
  }

  const speakerNames = Array.from(new Set(segments.map((s) => s.speaker).filter(Boolean)));

  return (
    <div className="bg-slate-50 rounded-lg p-3 max-h-72 overflow-y-auto space-y-2">
      {segments.map((seg, i) => {
        const colorIdx = speakerNames.indexOf(seg.speaker || "") % SPEAKER_COLORS.length;
        const colorClass = SPEAKER_COLORS[colorIdx] || SPEAKER_COLORS[0];
        return (
          <div key={i} className="flex gap-2">
            <span className={`text-xs font-semibold px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${colorClass}`}>
              {seg.speaker || "Unknown"}
            </span>
            <p className="text-sm text-slate-700">{seg.text}</p>
          </div>
        );
      })}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    recording: "bg-red-100 text-red-700",
    transcribing: "bg-yellow-100 text-yellow-700",
    generating: "bg-blue-100 text-blue-700",
    review: "bg-orange-100 text-orange-700",
    signed: "bg-green-100 text-green-700",
    amended: "bg-purple-100 text-purple-700",
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${colors[status] || "bg-slate-100 text-slate-600"}`}>
      {status}
    </span>
  );
}

export default function CallsPage({ practices }: CallsPageProps) {
  const { toast } = useToast();
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [sessions, setSessions] = useState<CallSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<CallSession | null>(null);
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [soapNote, setSoapNote] = useState<SoapNote | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<{ transcriptionAvailable: boolean; soapGenerationAvailable: boolean } | null>(null);
  const [syncing, setSyncing] = useState(false);

  // New call form state
  const [newCallPatient, setNewCallPatient] = useState("");
  const [newCallProgram, setNewCallProgram] = useState("");
  const [newCallPractice, setNewCallPractice] = useState<number | "">("");
  const [activeCallId, setActiveCallId] = useState<number | null>(null);
  const [callTimer, setCallTimer] = useState(0);

  // Mic test state
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micStatus, setMicStatus] = useState<"idle" | "testing" | "pass" | "fail">("idle");
  const [micDeviceName, setMicDeviceName] = useState("");
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const micStreamRef = useRef<MediaStream | null>(null);
  const micContextRef = useRef<AudioContext | null>(null);
  const micAnimRef = useRef<number | null>(null);

  // SOAP editing state
  const [editingSoap, setEditingSoap] = useState(false);
  const [soapForm, setSoapForm] = useState({ subjective: "", objective: "", assessment: "", plan: "" });

  // Manual transcript state
  const [manualTranscript, setManualTranscript] = useState("");

  // Import state
  const [importPatient, setImportPatient] = useState("");
  const [importProgram, setImportProgram] = useState("");
  const [importPractice, setImportPractice] = useState<number | "">("");
  const [importDate, setImportDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [importDuration, setImportDuration] = useState("");
  const [importTranscript, setImportTranscript] = useState("");
  const [importSubjective, setImportSubjective] = useState("");
  const [importObjective, setImportObjective] = useState("");
  const [importAssessment, setImportAssessment] = useState("");
  const [importPlan, setImportPlan] = useState("");

  // Filter state
  const [searchPatient, setSearchPatient] = useState("");
  const [dateFilter, setDateFilter] = useState<"all" | "today" | "week" | "month">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);

  // Bulk import state
  const [dragOver, setDragOver] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [pdfText, setPdfText] = useState<string | null>(null);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bulkJson, setBulkJson] = useState("");
  const [bulkResults, setBulkResults] = useState<{ imported: number; failed: number; total: number } | null>(null);

  useEffect(() => {
    loadSessions();
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const res = await adminFetch("/api/admin/ambient/config");
      const data = await res.json();
      if (data.success) setConfig(data);
    } catch {}
  };

  const loadSessions = async () => {
    setLoading(true);
    try {
      const res = await adminFetch("/api/admin/calls");
      const data = await res.json();
      if (data.success) setSessions(data.sessions);
    } catch (err) {
      console.error("Failed to load call sessions:", err);
    } finally {
      setLoading(false);
    }
  };

  const syncFromTwilio = async () => {
    setSyncing(true);
    try {
      const res = await adminFetch("/api/voice/sync-twilio-recordings", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        const { sessionsCreated, transcribed, skipped, total } = data.summary;
        toast({
          title: "Twilio sync complete",
          description: `${total} recording(s) found — ${sessionsCreated} session(s) created, ${transcribed} transcribed, ${skipped} skipped.`,
        });
        loadSessions();
      } else {
        toast({ title: "Sync failed", description: data.message, variant: "destructive" });
      }
    } catch (e: any) {
      toast({ title: "Sync failed", description: e.message, variant: "destructive" });
    } finally {
      setSyncing(false);
    }
  };

  const loadSessionDetail = async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch(`/api/admin/calls/${id}`);
      const data = await res.json();
      if (data.success) {
        setSelectedSession(data.session);
        setTranscript(data.transcript);
        setSoapNote(data.soapNote);
        if (data.soapNote) {
          setSoapForm({
            subjective: data.soapNote.subjective,
            objective: data.soapNote.objective,
            assessment: data.soapNote.assessment,
            plan: data.soapNote.plan,
          });
        }
      }
    } catch (err) {
      console.error("Failed to load session detail:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadAudioDevices = useCallback(async () => {
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => s.getTracks().forEach((t) => t.stop()));
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === "audioinput" && d.deviceId);
      setAudioDevices(audioInputs);
      if (!selectedDeviceId && audioInputs.length > 0) {
        setSelectedDeviceId(audioInputs[0].deviceId);
      }
    } catch (err) {
      console.error("Failed to enumerate audio devices:", err);
    }
  }, [selectedDeviceId]);

  const stopMicTest = useCallback(() => {
    if (micAnimRef.current) cancelAnimationFrame(micAnimRef.current);
    micAnimRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micContextRef.current) {
      micContextRef.current.close().catch(() => {});
      micContextRef.current = null;
    }
    setMicTesting(false);
    setMicLevel(0);
  }, []);

  const startMicTest = useCallback(async () => {
    stopMicTest();
    setMicStatus("testing");
    setMicDeviceName("");
    try {
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      };
      if (selectedDeviceId) {
        audioConstraints.deviceId = { exact: selectedDeviceId };
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      micStreamRef.current = stream;

      const tracks = stream.getAudioTracks();
      if (tracks.length > 0) {
        setMicDeviceName(tracks[0].label || "Unknown microphone");
      }

      const audioContext = new AudioContext();
      micContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      let peakLevel = 0;
      const startTime = Date.now();

      const checkLevel = () => {
        if (!micStreamRef.current) return;
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setMicLevel(avg);
        if (avg > peakLevel) peakLevel = avg;

        if (Date.now() - startTime > 5000) {
          setMicStatus(peakLevel > 10 ? "pass" : "fail");
          stopMicTest();
          return;
        }
        micAnimRef.current = requestAnimationFrame(checkLevel);
      };
      setMicTesting(true);
      checkLevel();
    } catch (err: any) {
      setMicStatus("fail");
      setMicDeviceName(err.message || "Microphone access denied");
    }
  }, [stopMicTest, selectedDeviceId]);

  const handleStartCall = async () => {
    setError(null);
    try {
      const res = await adminFetch("/api/admin/calls", {
        method: "POST",
        body: JSON.stringify({
          patientReference: newCallPatient || undefined,
          programType: newCallProgram || undefined,
          practiceId: newCallPractice || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setActiveCallId(data.session.id);
        setSelectedSession(data.session);
      } else {
        setError(data.message);
      }
    } catch (err) {
      setError("Failed to create call session");
    }
  };

  const handleEndCall = async () => {
    if (!activeCallId) return;
    try {
      const res = await adminFetch(`/api/admin/calls/${activeCallId}/end`, { method: "PUT" });
      const data = await res.json();
      if (data.success) {
        setSelectedSession((prev) => prev ? { ...prev, status: "transcribing", durationSeconds: data.durationSeconds, callEndedAt: new Date().toISOString() } : prev);
      }
    } catch (err) {
      setError("Failed to end call session");
    }
  };

  const handleRecordingComplete = async (audioBlob: Blob, durationSeconds: number) => {
    if (!activeCallId) return;

    // First end the call
    await handleEndCall();

    // Then transcribe
    setProcessing(true);
    setError(null);

    try {
      if (config?.transcriptionAvailable) {
        // Send audio for automatic transcription via FormData
        const formData = new FormData();
        formData.append("audio", audioBlob, "recording.webm");
        const token = localStorage.getItem("admin_token");
        const res = await fetch(`/api/admin/calls/${activeCallId}/transcribe`, {
          method: "POST",
          credentials: "same-origin",
          headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: formData,
        });
        const data = await res.json();
        if (data.success) {
          setTranscript(data.transcript);
          setSelectedSession((prev) => prev ? { ...prev, status: "generating" } : prev);
          // Auto-generate SOAP note
          await handleGenerateSoap(activeCallId);
        } else {
          setError(data.message || "Transcription failed");
        }
      } else {
        // No transcription provider -- switch to manual entry
        setSelectedSession((prev) => prev ? { ...prev, status: "transcribing" } : prev);
      }
    } catch (err: any) {
      setError(err.message || "Processing failed");
    } finally {
      setProcessing(false);
    }
  };

  const handleManualTranscript = async () => {
    if (!activeCallId || !manualTranscript.trim()) return;
    setProcessing(true);
    setError(null);

    try {
      const res = await adminFetch(`/api/admin/calls/${activeCallId}/transcribe`, {
        method: "POST",
        body: JSON.stringify({ text: manualTranscript }),
      });
      const data = await res.json();
      if (data.success) {
        setTranscript(data.transcript);
        setSelectedSession((prev) => prev ? { ...prev, status: "generating" } : prev);
        await handleGenerateSoap(activeCallId);
      } else {
        setError(data.message);
      }
    } catch (err) {
      setError("Failed to save transcript");
    } finally {
      setProcessing(false);
    }
  };

  const handleGenerateSoap = async (callId: number) => {
    setProcessing(true);
    setError(null);
    try {
      const res = await adminFetch(`/api/admin/calls/${callId}/generate-soap`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setSoapNote(data.soapNote);
        setSoapForm({
          subjective: data.soapNote.subjective,
          objective: data.soapNote.objective,
          assessment: data.soapNote.assessment,
          plan: data.soapNote.plan,
        });
        setSelectedSession((prev) => prev ? { ...prev, status: "review" } : prev);
      } else {
        setError(data.message);
      }
    } catch (err) {
      setError("Failed to generate SOAP note");
    } finally {
      setProcessing(false);
    }
  };

  const handleSaveSoap = async () => {
    if (!selectedSession) return;
    setProcessing(true);
    try {
      const res = await adminFetch(`/api/admin/calls/${selectedSession.id}/soap`, {
        method: "PUT",
        body: JSON.stringify(soapForm),
      });
      const data = await res.json();
      if (data.success) {
        setSoapNote((prev) => prev ? { ...prev, ...soapForm, status: "reviewed" } : prev);
        setEditingSoap(false);
      }
    } catch (err) {
      setError("Failed to save SOAP note");
    } finally {
      setProcessing(false);
    }
  };

  const handleSignSoap = async () => {
    if (!selectedSession) return;
    setProcessing(true);
    try {
      const res = await adminFetch(`/api/admin/calls/${selectedSession.id}/sign`, { method: "PUT" });
      const data = await res.json();
      if (data.success) {
        setSoapNote((prev) => prev ? { ...prev, status: "signed", signedAt: new Date().toISOString() } : prev);
        setSelectedSession((prev) => prev ? { ...prev, status: "signed" } : prev);
      }
    } catch (err) {
      setError("Failed to sign SOAP note");
    } finally {
      setProcessing(false);
    }
  };

  const resetNewCall = () => {
    setActiveCallId(null);
    setSelectedSession(null);
    setTranscript(null);
    setSoapNote(null);
    setNewCallPatient("");
    setNewCallProgram("");
    setNewCallPractice("");
    setManualTranscript("");
    setCallTimer(0);
    setEditingSoap(false);
    setError(null);
    stopMicTest();
    setMicStatus("idle");
    setMicDeviceName("");
  };

  const resetImport = () => {
    setImportPatient("");
    setImportProgram("");
    setImportPractice("");
    setImportDate(new Date().toISOString().split("T")[0]);
    setImportDuration("");
    setImportTranscript("");
    setImportSubjective("");
    setImportObjective("");
    setImportAssessment("");
    setImportPlan("");
    setBulkJson("");
    setBulkResults(null);
    setError(null);
    setDragOver(false);
    setUploadedFileName(null);
    setPdfText(null);
    setUploadingPdf(false);
  };

  const handleFileRead = useCallback(async (file: File) => {
    const isJson = file.name.endsWith(".json") || file.type === "application/json";
    const isPdf = file.name.endsWith(".pdf") || file.type === "application/pdf";

    if (!isJson && !isPdf) {
      setError("Please upload a JSON or PDF file");
      return;
    }

    if (isJson) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target?.result as string;
        try {
          JSON.parse(text);
          setBulkJson(text);
          setUploadedFileName(file.name);
          setPdfText(null);
          setError(null);
        } catch {
          setError("The file does not contain valid JSON. Please check the format and try again.");
        }
      };
      reader.onerror = () => setError("Failed to read the file. Please try again.");
      reader.readAsText(file);
      return;
    }

    if (isPdf) {
      setUploadingPdf(true);
      setError(null);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const token = localStorage.getItem("lynk_admin_token");
        const res = await fetch("/api/admin/calls/parse-pdf", {
          method: "POST",
          body: formData,
          credentials: "same-origin",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.message);
        setPdfText(data.text);
        setUploadedFileName(data.fileName || file.name);
        setBulkJson("");
        setError(null);
      } catch (err: any) {
        setError(err.message || "Failed to process PDF file");
      } finally {
        setUploadingPdf(false);
      }
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileRead(file);
  }, [handleFileRead]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);

  const handleImportSingle = async () => {
    setProcessing(true);
    setError(null);
    try {
      const res = await adminFetch("/api/admin/calls/import", {
        method: "POST",
        body: JSON.stringify({
          patientReference: importPatient || undefined,
          programType: importProgram || undefined,
          practiceId: importPractice || undefined,
          callDate: importDate || undefined,
          durationMinutes: importDuration ? parseInt(importDuration) : undefined,
          transcript: importTranscript || undefined,
          subjective: importSubjective || undefined,
          objective: importObjective || undefined,
          assessment: importAssessment || undefined,
          plan: importPlan || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        // Show the imported record
        setSelectedSession(data.session);
        setTranscript(data.transcript);
        setSoapNote(data.soapNote);
        if (data.soapNote) {
          setSoapForm({
            subjective: data.soapNote.subjective,
            objective: data.soapNote.objective,
            assessment: data.soapNote.assessment,
            plan: data.soapNote.plan,
          });
        }
        setViewMode("detail");
      } else {
        setError(data.message);
      }
    } catch (err) {
      setError("Failed to import record");
    } finally {
      setProcessing(false);
    }
  };

  const handleBulkImport = async () => {
    setProcessing(true);
    setError(null);
    setBulkResults(null);
    try {
      let records: any[];
      try {
        const parsed = JSON.parse(bulkJson);
        records = Array.isArray(parsed) ? parsed : parsed.records || [parsed];
      } catch {
        setError("Invalid JSON format. Paste a JSON array of records.");
        setProcessing(false);
        return;
      }

      const res = await adminFetch("/api/admin/calls/import-bulk", {
        method: "POST",
        body: JSON.stringify({ records }),
      });
      const data = await res.json();
      if (data.success) {
        setBulkResults({ imported: data.imported, failed: data.failed, total: data.total });
      } else {
        setError(data.message);
      }
    } catch (err) {
      setError("Failed to process bulk import");
    } finally {
      setProcessing(false);
    }
  };

  // Filter & paginate sessions
  const filteredSessions = sessions.filter(s => {
    if (searchPatient) {
      const q = searchPatient.toLowerCase();
      const matchPatient = s.patientReference?.toLowerCase().includes(q);
      const matchClinician = s.clinicianName?.toLowerCase().includes(q);
      if (!matchPatient && !matchClinician) return false;
    }
    if (dateFilter !== "all") {
      const now = new Date();
      const start = new Date(s.callStartedAt);
      if (dateFilter === "today") {
        if (start.toDateString() !== now.toDateString()) return false;
      } else if (dateFilter === "week") {
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        if (start < weekAgo) return false;
      } else if (dateFilter === "month") {
        if (start.getMonth() !== now.getMonth() || start.getFullYear() !== now.getFullYear()) return false;
      }
    }
    if (statusFilter !== "all") {
      if (statusFilter === "has-transcript" && !s.hasTranscript) return false;
      if (statusFilter === "has-notes" && !s.soapStatus) return false;
      if (statusFilter === "no-recording" && s.processingStatus !== "No recording") return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / ROWS_PER_PAGE));
  const paginatedSessions = filteredSessions.slice((currentPage - 1) * ROWS_PER_PAGE, currentPage * ROWS_PER_PAGE);

  const handleDeleteCall = async (id: number, e: globalThis.MouseEvent | any) => {
    e.stopPropagation();
    if (!confirm("Delete this call recording?")) return;
    try {
      await adminFetch(`/api/admin/calls/${id}`, { method: "DELETE" });
      setSessions(prev => prev.filter(s => s.id !== id));
    } catch (err) {
      console.error("Failed to delete call:", err);
    }
  };

  // ============================
  // RENDER: Call List
  // ============================
  if (viewMode === "list") {
    return (
      <div className="space-y-3">
        {/* Filter bar */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px] max-w-[320px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Patient (name or EHR ID)"
              value={searchPatient}
              onChange={(e) => { setSearchPatient(e.target.value); setCurrentPage(1); }}
              className="w-full pl-9 pr-8 py-2 border border-slate-200 rounded-full text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-300"
            />
            {searchPatient && (
              <button onClick={() => { setSearchPatient(""); setCurrentPage(1); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 bg-slate-100 rounded-full p-1">
            {(["all", "today", "week", "month"] as const).map(f => (
              <button
                key={f}
                onClick={() => { setDateFilter(f); setCurrentPage(1); }}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  dateFilter === f ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {f === "all" ? "All Calls" : f === "today" ? "Today" : f === "week" ? "Last 7 Days" : "This Month"}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
            className="px-3 py-2 border border-slate-200 rounded-full text-xs bg-white focus:outline-none"
          >
            <option value="all">All Calls</option>
            <option value="has-transcript">Has Transcript</option>
            <option value="has-notes">Has Notes</option>
            <option value="no-recording">No Recording</option>
          </select>

          <div className="flex-1" />

          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={syncFromTwilio} disabled={syncing} className="gap-1.5 text-xs rounded-full border-blue-200 text-blue-700 hover:bg-blue-50">
              {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              {syncing ? "Syncing..." : "Sync Twilio"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => { resetImport(); setViewMode("import"); }} className="gap-1.5 text-xs rounded-full">
              <Upload className="w-3.5 h-3.5" />
              Import
            </Button>
            <Button variant="outline" size="sm" onClick={() => { resetImport(); setViewMode("import-bulk"); }} className="gap-1.5 text-xs rounded-full">
              <Download className="w-3.5 h-3.5" />
              Bulk
            </Button>
            <Button size="sm" onClick={() => { resetNewCall(); setViewMode("new-call"); }} className="gap-1.5 text-xs rounded-full bg-teal-600 hover:bg-teal-700">
              <Plus className="w-3.5 h-3.5" />
              New Call
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
          </div>
        ) : sessions.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Mic className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500">No call recordings yet.</p>
              <p className="text-sm text-slate-400 mt-1">Import from CareCo or start a new call to record directly.</p>
              <div className="flex gap-3 justify-center mt-4">
                <Button variant="outline" onClick={() => { resetImport(); setViewMode("import"); }} className="gap-2">
                  <Upload className="w-4 h-4" />
                  Import from CareCo
                </Button>
                <Button onClick={() => { resetNewCall(); setViewMode("new-call"); }} className="gap-2 bg-teal-600 hover:bg-teal-700">
                  <Plus className="w-4 h-4" />
                  New Call
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-slate-50/80">
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Care Coordinator</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Patient</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Practice</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Duration</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Started At</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Ended At</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Processing Status</th>
                    <th className="text-right py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider"></th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedSessions.map((s) => {
                    const clinicianName = s.clinicianName || "Unknown";
                    const avatarColor = getAvatarColor(clinicianName);
                    const isLive = s.status === "recording";
                    const isNoRecording = s.processingStatus === "No recording";

                    return (
                      <tr
                        key={s.id}
                        className={`border-b border-slate-100 hover:bg-teal-50/30 cursor-pointer transition-colors ${isLive ? "bg-green-50/40" : ""}`}
                        onClick={() => { setViewMode("detail"); loadSessionDetail(s.id); }}
                      >
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5">
                            <div className="relative">
                              <div
                                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                                style={{ backgroundColor: avatarColor }}
                              >
                                {getInitials(clinicianName)}
                              </div>
                              {isLive && (
                                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full flex items-center justify-center">
                                  <span className="text-[6px] text-white font-bold">LIVE</span>
                                </span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-800 truncate">{clinicianName}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-800 truncate">{s.patientReference || "Patient Unknown"}</p>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-sm text-slate-600">{s.practiceName || s.programType || "—"}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-sm font-mono text-slate-700">{s.durationSeconds ? formatDuration(s.durationSeconds) : "00:00"}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-sm text-slate-600">{formatDateLong(s.callStartedAt)}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-sm text-slate-600">{s.callEndedAt ? formatTime(s.callEndedAt) : "—"}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {s.processingStatus === "Transcript" && (
                            <span className="text-xs text-teal-600 font-medium">Transcript</span>
                          )}
                          {s.processingStatus === "Notes" && (
                            <span className="text-xs text-teal-600 font-medium">Notes</span>
                          )}
                          {s.processingStatus === "Live" && (
                            <span className="text-xs text-green-600 font-medium animate-pulse">Recording...</span>
                          )}
                          {s.processingStatus === "No recording" && (
                            <span className="text-xs text-rose-400">No recording</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {isNoRecording && !s.hasTranscript ? (
                            <button
                              className="px-3 py-1 rounded text-xs font-semibold bg-red-500 text-white hover:bg-red-600 transition-colors"
                              onClick={(e) => handleDeleteCall(s.id, e)}
                            >
                              DELETE CALL
                            </button>
                          ) : (
                            <button
                              className="px-3 py-1 rounded text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 transition-colors"
                              onClick={(e) => { e.stopPropagation(); setViewMode("detail"); loadSessionDetail(s.id); }}
                            >
                              VIEW DETAILS
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-end gap-1 pt-1">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 disabled:opacity-30"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`w-8 h-8 rounded-full text-xs font-medium transition-colors ${
                      currentPage === page
                        ? "bg-teal-600 text-white"
                        : "text-slate-500 hover:bg-slate-100"
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 disabled:opacity-30"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ============================
  // RENDER: New Call
  // ============================
  if (viewMode === "new-call") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => { resetNewCall(); setViewMode("list"); loadSessions(); }}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <h2 className="text-lg font-semibold text-slate-800">
            {activeCallId ? "Call in Progress" : "New Call"}
          </h2>
        </div>

        {error && (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="p-3 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <span className="text-sm text-red-800">{error}</span>
              <Button variant="ghost" size="sm" className="ml-auto text-xs" onClick={() => setError(null)}>Dismiss</Button>
            </CardContent>
          </Card>
        )}

        {/* Call setup form (before recording starts) */}
        {!activeCallId && (
          <Card>
            <CardHeader className="py-3 px-4">
              <CardTitle className="text-base">Call Details</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 space-y-3">
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1">Patient Reference (optional)</label>
                <input
                  type="text"
                  value={newCallPatient}
                  onChange={(e) => setNewCallPatient(e.target.value)}
                  placeholder="Patient name or MRN"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium text-slate-700 block mb-1">Program Type</label>
                  <select
                    value={newCallProgram}
                    onChange={(e) => setNewCallProgram(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-white"
                  >
                    <option value="">Select program...</option>
                    {PROGRAM_TYPES.map((pt) => (
                      <option key={pt} value={pt}>{pt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-700 block mb-1">Practice</label>
                  <select
                    value={newCallPractice}
                    onChange={(e) => setNewCallPractice(e.target.value ? Number(e.target.value) : "")}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-white"
                  >
                    <option value="">Select practice...</option>
                    {practices.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <Card className="border-slate-200 bg-slate-50">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Mic className="w-4 h-4" />
                    Test Equipment
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4 space-y-3">
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Audio Source</label>
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedDeviceId}
                        onChange={(e) => {
                          setSelectedDeviceId(e.target.value);
                          setMicStatus("idle");
                          setMicDeviceName("");
                        }}
                        onClick={() => { if (audioDevices.length === 0) loadAudioDevices(); }}
                        className="flex-1 px-3 py-2 border border-slate-200 rounded-md text-sm bg-white"
                      >
                        {audioDevices.length === 0 ? (
                          <option value="">Click to detect microphones...</option>
                        ) : (
                          audioDevices.map((d) => (
                            <option key={d.deviceId} value={d.deviceId}>
                              {d.label || `Microphone ${d.deviceId.substring(0, 8)}...`}
                            </option>
                          ))
                        )}
                      </select>
                      <Button variant="ghost" size="sm" onClick={loadAudioDevices} title="Refresh devices">
                        <ArrowRight className="w-4 h-4 rotate-90" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Button
                      variant={micStatus === "pass" ? "outline" : "secondary"}
                      size="sm"
                      onClick={() => { if (audioDevices.length === 0) loadAudioDevices().then(startMicTest); else startMicTest(); }}
                      disabled={micTesting}
                      className="gap-2"
                    >
                      {micTesting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : micStatus === "pass" ? (
                        <CheckCircle2 className="w-4 h-4 text-green-600" />
                      ) : micStatus === "fail" ? (
                        <AlertCircle className="w-4 h-4 text-red-600" />
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                      {micTesting ? "Testing..." : micStatus === "pass" ? "Mic OK" : micStatus === "fail" ? "Test Again" : "Test Microphone"}
                    </Button>
                    {micDeviceName && (
                      <span className="text-xs text-slate-500 truncate max-w-[250px]">{micDeviceName}</span>
                    )}
                  </div>

                  {(micTesting || micStatus !== "idle") && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500 w-14">Level:</span>
                        <div className="flex-1 h-4 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-75 ${
                              micLevel > 30 ? "bg-green-500" : micLevel > 10 ? "bg-yellow-500" : "bg-red-400"
                            }`}
                            style={{ width: `${Math.min(100, (micLevel / 80) * 100)}%` }}
                          />
                        </div>
                        <span className="text-xs font-mono text-slate-500 w-8">{Math.round(micLevel)}</span>
                      </div>
                      {micTesting && (
                        <p className="text-xs text-slate-500">Speak into your microphone — testing for 5 seconds...</p>
                      )}
                      {micStatus === "pass" && (
                        <p className="text-xs text-green-600 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Microphone is working — audio detected
                        </p>
                      )}
                      {micStatus === "fail" && (
                        <p className="text-xs text-red-600 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" /> No audio detected — check your microphone settings or try a different mic
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Button onClick={handleStartCall} className="w-full gap-2 mt-2" size="lg">
                <Mic className="w-5 h-5" />
                Start Call Session
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Active call: recorder + processing */}
        {activeCallId && (
          <>
            {selectedSession && (
              <Card className="bg-blue-50 border-blue-200">
                <CardContent className="p-3">
                  <div className="flex items-center gap-4 text-sm">
                    {selectedSession.patientReference && (
                      <span className="text-blue-800">
                        <span className="font-medium">Patient:</span> {selectedSession.patientReference}
                      </span>
                    )}
                    {selectedSession.programType && (
                      <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs font-medium">{selectedSession.programType}</span>
                    )}
                    <StatusBadge status={selectedSession.status} />
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Step 1: Record */}
            {selectedSession?.status === "recording" && (
              <CallRecorder
                callSessionId={activeCallId}
                onRecordingComplete={handleRecordingComplete}
                onTimerUpdate={setCallTimer}
                selectedDeviceId={selectedDeviceId}
              />
            )}

            {/* Processing indicator */}
            {processing && (
              <Card>
                <CardContent className="py-8 text-center">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto mb-3" />
                  <p className="text-sm text-slate-600">
                    {selectedSession?.status === "transcribing" ? "Transcribing audio..." :
                     selectedSession?.status === "generating" ? "Generating SOAP note..." :
                     "Processing..."}
                  </p>
                </CardContent>
              </Card>
            )}

            {/* Step 2: Manual transcript entry (when no transcription provider) */}
            {!processing && selectedSession?.status === "transcribing" && !transcript && (
              <Card>
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-base">Enter Transcript</CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4 space-y-3">
                  {!config?.transcriptionAvailable && (
                    <p className="text-xs text-blue-600 bg-blue-50 border border-blue-200 rounded p-2">
                      Automatic transcription is not configured. Enter the transcript manually below.
                    </p>
                  )}
                  <textarea
                    value={manualTranscript}
                    onChange={(e) => setManualTranscript(e.target.value)}
                    placeholder="Paste or type the call transcript here..."
                    rows={10}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm resize-y"
                  />
                  <Button
                    onClick={handleManualTranscript}
                    disabled={!manualTranscript.trim()}
                    className="gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    Submit Transcript
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Call Recording Audio Player */}
            {selectedSession?.twilioRecordingSid && (
              <Card className="border-slate-200">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Mic className="w-4 h-4 text-slate-500" />
                    Call Recording
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <audio
                    controls
                    className="w-full"
                    preload="metadata"
                    src={`/api/voice/recording/${selectedSession.id}/audio`}
                  >
                    Your browser does not support audio playback.
                  </audio>
                </CardContent>
              </Card>
            )}

            {/* Step 3: Review transcript & SOAP note */}
            {!processing && transcript && (
              <Card>
                <CardHeader className="py-3 px-4">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <FileText className="w-4 h-4" />
                      Transcript
                      {transcript.provider && (
                        <span className="text-xs font-normal text-slate-400">via {transcript.provider}</span>
                      )}
                    </CardTitle>
                    {selectedSession?.twilioRecordingSid && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs gap-1.5 text-slate-500 hover:text-slate-700"
                        disabled={processing}
                        onClick={async () => {
                          setProcessing(true);
                          try {
                            const r = await adminFetch(`/api/voice/recording/${selectedSession!.id}/retranscribe`, { method: "POST" });
                            const d = await r.json();
                            if (r.ok) {
                              toast({ title: "Re-transcribed", description: `Confidence: ${(d.confidence * 100).toFixed(0)}% via ${d.provider}` });
                              loadSessionDetail(selectedSession!.id);
                            } else {
                              toast({ title: "Failed", description: d.message, variant: "destructive" });
                            }
                          } finally {
                            setProcessing(false);
                          }
                        }}
                      >
                        <RefreshCw className="w-3 h-3" />
                        Re-transcribe
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <TranscriptDisplay transcript={transcript} />
                </CardContent>
              </Card>
            )}

            {!processing && soapNote && (
              <SoapNoteCard
                soapNote={soapNote}
                soapForm={soapForm}
                editing={editingSoap}
                onEdit={() => setEditingSoap(true)}
                onSave={handleSaveSoap}
                onSign={handleSignSoap}
                onChange={(field, value) => setSoapForm((prev) => ({ ...prev, [field]: value }))}
                processing={processing}
              />
            )}

            {/* Generate SOAP button if transcript exists but no SOAP note */}
            {!processing && transcript && !soapNote && (
              <Button onClick={() => handleGenerateSoap(activeCallId)} className="gap-2">
                <FileText className="w-4 h-4" />
                Generate SOAP Note
              </Button>
            )}

            {/* Done / Back to list */}
            {soapNote?.status === "signed" && (
              <div className="text-center py-4">
                <CheckCircle2 className="w-8 h-8 text-green-600 mx-auto mb-2" />
                <p className="text-sm text-slate-600">SOAP note signed and finalized.</p>
                <Button
                  variant="outline"
                  className="mt-3"
                  onClick={() => { resetNewCall(); setViewMode("list"); loadSessions(); }}
                >
                  Back to Call List
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ============================
  // RENDER: Import from CareCo (Single)
  // ============================
  if (viewMode === "import") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => { resetImport(); setViewMode("list"); loadSessions(); }}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <h2 className="text-lg font-semibold text-slate-800">Import from CareCo</h2>
        </div>

        {error && (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="p-3 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <span className="text-sm text-red-800">{error}</span>
              <Button variant="ghost" size="sm" className="ml-auto text-xs" onClick={() => setError(null)}>Dismiss</Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-base">Call Details</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1">Patient Reference</label>
                <input
                  type="text"
                  value={importPatient}
                  onChange={(e) => setImportPatient(e.target.value)}
                  placeholder="Patient name or MRN"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1">Program Type</label>
                <select
                  value={importProgram}
                  onChange={(e) => setImportProgram(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-white"
                >
                  <option value="">Select program...</option>
                  {PROGRAM_TYPES.map((pt) => (
                    <option key={pt} value={pt}>{pt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1">Call Date</label>
                <input
                  type="date"
                  value={importDate}
                  onChange={(e) => setImportDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1">Duration (minutes)</label>
                <input
                  type="number"
                  min="1"
                  value={importDuration}
                  onChange={(e) => setImportDuration(e.target.value)}
                  placeholder="30"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm"
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1">Practice</label>
              <select
                value={importPractice}
                onChange={(e) => setImportPractice(e.target.value ? Number(e.target.value) : "")}
                className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-white"
              >
                <option value="">Select practice...</option>
                {practices.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-base">Transcript (from CareCo)</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <textarea
              value={importTranscript}
              onChange={(e) => setImportTranscript(e.target.value)}
              placeholder="Paste the CareCo transcript here..."
              rows={8}
              className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm resize-y"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-base">SOAP Note (from CareCo)</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-3">
            <div className="border-l-4 border-l-blue-500 pl-3">
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Subjective</label>
              <textarea
                value={importSubjective}
                onChange={(e) => setImportSubjective(e.target.value)}
                placeholder="Patient's reported symptoms, complaints, history..."
                rows={3}
                className="w-full px-2 py-1 border border-slate-200 rounded text-sm resize-y"
              />
            </div>
            <div className="border-l-4 border-l-green-500 pl-3">
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Objective</label>
              <textarea
                value={importObjective}
                onChange={(e) => setImportObjective(e.target.value)}
                placeholder="Observable findings, vitals, exam results..."
                rows={3}
                className="w-full px-2 py-1 border border-slate-200 rounded text-sm resize-y"
              />
            </div>
            <div className="border-l-4 border-l-orange-500 pl-3">
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Assessment</label>
              <textarea
                value={importAssessment}
                onChange={(e) => setImportAssessment(e.target.value)}
                placeholder="Clinical impressions, diagnoses..."
                rows={3}
                className="w-full px-2 py-1 border border-slate-200 rounded text-sm resize-y"
              />
            </div>
            <div className="border-l-4 border-l-purple-500 pl-3">
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">Plan</label>
              <textarea
                value={importPlan}
                onChange={(e) => setImportPlan(e.target.value)}
                placeholder="Treatment plan, medications, follow-up..."
                rows={3}
                className="w-full px-2 py-1 border border-slate-200 rounded text-sm resize-y"
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button
            onClick={handleImportSingle}
            disabled={processing}
            className="gap-2"
            size="lg"
          >
            {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
            Import Record
          </Button>
          <Button
            variant="outline"
            onClick={() => { resetImport(); setViewMode("list"); }}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  // ============================
  // RENDER: Bulk Import
  // ============================
  if (viewMode === "import-bulk") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => { resetImport(); setViewMode("list"); loadSessions(); }}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <h2 className="text-lg font-semibold text-slate-800">Bulk Import from CareCo</h2>
        </div>

        {error && (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="p-3 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <span className="text-sm text-red-800">{error}</span>
              <Button variant="ghost" size="sm" className="ml-auto text-xs" onClick={() => setError(null)}>Dismiss</Button>
            </CardContent>
          </Card>
        )}

        {bulkResults && (
          <Card className={bulkResults.failed > 0 ? "border-blue-200 bg-blue-50" : "border-green-200 bg-green-50"}>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle2 className={`w-5 h-5 ${bulkResults.failed > 0 ? "text-blue-600" : "text-green-600"}`} />
                <span className="font-medium text-sm">
                  Import complete: {bulkResults.imported} of {bulkResults.total} records imported
                </span>
              </div>
              {bulkResults.failed > 0 && (
                <p className="text-xs text-blue-700">{bulkResults.failed} records failed to import.</p>
              )}
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => { resetImport(); setViewMode("list"); loadSessions(); }}
              >
                View All Records
              </Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-base">Upload File or Paste Data</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-3">
            <p className="text-xs text-slate-500">
              Drag and drop a PDF or JSON file, browse to select one, or paste JSON directly below.
            </p>

            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => !uploadingPdf && fileInputRef.current?.click()}
              className={`relative border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                uploadingPdf ? "border-slate-200 bg-slate-50 cursor-wait" :
                dragOver
                  ? "border-blue-400 bg-blue-50 cursor-pointer"
                  : "border-slate-300 hover:border-slate-400 bg-slate-50 hover:bg-slate-100 cursor-pointer"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.pdf,application/json,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileRead(file);
                  e.target.value = "";
                }}
              />
              {uploadingPdf ? (
                <>
                  <Loader2 className="w-8 h-8 mx-auto mb-2 text-blue-500 animate-spin" />
                  <p className="text-sm font-medium text-blue-600">Processing PDF...</p>
                  <p className="text-xs text-slate-400 mt-1">Extracting text from your document</p>
                </>
              ) : (
                <>
                  <Upload className={`w-8 h-8 mx-auto mb-2 ${dragOver ? "text-blue-500" : "text-slate-400"}`} />
                  <p className={`text-sm font-medium ${dragOver ? "text-blue-600" : "text-slate-600"}`}>
                    {dragOver ? "Drop your file here" : "Drag & drop a PDF or JSON file here"}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">or click to browse files</p>
                  <p className="text-xs text-slate-300 mt-1">Supports .pdf and .json files (up to 20 MB)</p>
                </>
              )}
            </div>

            {uploadedFileName && (pdfText || bulkJson) && (
              <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border border-green-200 rounded-lg">
                <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                <span className="text-sm text-green-800 font-medium truncate">{uploadedFileName}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto text-xs text-slate-500 hover:text-red-600"
                  onClick={() => { setUploadedFileName(null); setPdfText(null); setBulkJson(""); }}
                >
                  Remove
                </Button>
              </div>
            )}

            {pdfText && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Extracted PDF Text</label>
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3 max-h-64 overflow-y-auto text-sm text-slate-700 whitespace-pre-wrap font-mono">
                  {pdfText}
                </div>
                <p className="text-xs text-slate-400">
                  {pdfText.length.toLocaleString()} characters extracted. You can copy this text or use it as-is for import.
                </p>
              </div>
            )}

            {!pdfText && (
              <>
                <details className="text-xs">
                  <summary className="cursor-pointer text-blue-600 hover:text-blue-800 font-medium">Show example JSON format</summary>
                  <pre className="mt-2 bg-slate-50 p-3 rounded-lg overflow-x-auto text-slate-700">{`[
  {
    "patientReference": "John Smith",
    "programType": "CCM",
    "callDate": "2026-02-15",
    "durationMinutes": 25,
    "transcript": "Full call transcript text here...",
    "subjective": "Patient reports improved blood pressure...",
    "objective": "BP 128/82, HR 72, weight stable at 185 lbs...",
    "assessment": "Hypertension - well controlled on current regimen...",
    "plan": "Continue current medications. Follow up in 30 days..."
  }
]`}</pre>
                </details>
                <textarea
                  value={bulkJson}
                  onChange={(e) => setBulkJson(e.target.value)}
                  placeholder='Paste JSON here or upload a file above...'
                  rows={10}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm font-mono resize-y"
                />
              </>
            )}
          </CardContent>
        </Card>

        <div className="flex gap-3">
          {pdfText ? (
            <Button
              onClick={async () => {
                setProcessing(true);
                setError(null);
                try {
                  const res = await adminFetch("/api/admin/calls/import", {
                    method: "POST",
                    body: JSON.stringify({
                      transcript: pdfText,
                      patientReference: uploadedFileName?.replace(/\.pdf$/i, "") || undefined,
                    }),
                  });
                  const data = await res.json();
                  if (!data.success) throw new Error(data.message);
                  setViewMode("detail");
                  setSelectedSession(data.session);
                  loadSessions();
                } catch (err: any) {
                  setError(err.message || "Failed to import PDF content");
                } finally {
                  setProcessing(false);
                }
              }}
              disabled={processing}
              className="gap-2"
              size="lg"
            >
              {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
              {processing ? "Importing..." : "Import PDF as Record"}
            </Button>
          ) : (
            <Button
              onClick={handleBulkImport}
              disabled={processing || !bulkJson.trim()}
              className="gap-2"
              size="lg"
            >
              {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
              {processing ? "Importing..." : "Import All Records"}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => { resetImport(); setViewMode("list"); }}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  // ============================
  // RENDER: Detail View
  // ============================
  if (viewMode === "detail" && selectedSession) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => { setViewMode("list"); setSelectedSession(null); setTranscript(null); setSoapNote(null); setEditingSoap(false); }}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <h2 className="text-lg font-semibold text-slate-800">Call Detail</h2>
          <StatusBadge status={selectedSession.status} />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
          </div>
        ) : (
          <>
            {error && (
              <Card className="border-red-200 bg-red-50">
                <CardContent className="p-3 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600" />
                  <span className="text-sm text-red-800">{error}</span>
                </CardContent>
              </Card>
            )}

            {/* Call info */}
            <Card>
              <CardContent className="p-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-slate-500">Date</p>
                    <p className="font-medium">{formatDate(selectedSession.callStartedAt)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Duration</p>
                    <p className="font-medium">{selectedSession.durationSeconds ? formatDuration(selectedSession.durationSeconds) : "—"}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Patient</p>
                    <p className="font-medium">{selectedSession.patientReference || "—"}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Program</p>
                    <p className="font-medium">{selectedSession.programType || "—"}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Call Recording Audio Player */}
            {selectedSession?.twilioRecordingSid && (
              <Card className="border-slate-200">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Mic className="w-4 h-4 text-slate-500" />
                    Call Recording
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <audio
                    controls
                    className="w-full"
                    preload="metadata"
                    src={`/api/voice/recording/${selectedSession.id}/audio`}
                  >
                    Your browser does not support audio playback.
                  </audio>
                </CardContent>
              </Card>
            )}

            {/* Transcript */}
            {transcript && (
              <Card>
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-base flex items-center gap-2">
                    <FileText className="w-4 h-4" />
                    Transcript
                    {transcript.provider && (
                      <span className="text-xs font-normal text-slate-400">via {transcript.provider}</span>
                    )}
                    {transcript.confidenceScore && (
                      <span className="text-xs font-normal text-slate-400">
                        ({(parseFloat(transcript.confidenceScore) * 100).toFixed(0)}% confidence)
                      </span>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <TranscriptDisplay transcript={transcript} />
                </CardContent>
              </Card>
            )}

            {/* SOAP Note */}
            {soapNote && (
              <SoapNoteCard
                soapNote={soapNote}
                soapForm={soapForm}
                editing={editingSoap}
                onEdit={() => setEditingSoap(true)}
                onSave={handleSaveSoap}
                onSign={handleSignSoap}
                onChange={(field, value) => setSoapForm((prev) => ({ ...prev, [field]: value }))}
                processing={processing}
              />
            )}

            {/* Generate SOAP for old sessions without one */}
            {transcript && !soapNote && !processing && (
              <Button onClick={() => handleGenerateSoap(selectedSession.id)} className="gap-2">
                <FileText className="w-4 h-4" />
                Generate SOAP Note
              </Button>
            )}
          </>
        )}
      </div>
    );
  }

  return null;
}

// ============================
// SOAP Note Card Component
// ============================

function SoapNoteCard({
  soapNote,
  soapForm,
  editing,
  onEdit,
  onSave,
  onSign,
  onChange,
  processing,
}: {
  soapNote: SoapNote;
  soapForm: { subjective: string; objective: string; assessment: string; plan: string };
  editing: boolean;
  onEdit: () => void;
  onSave: () => void;
  onSign: () => void;
  onChange: (field: string, value: string) => void;
  processing: boolean;
}) {
  const sections: { key: keyof typeof soapForm; label: string; color: string }[] = [
    { key: "subjective", label: "Subjective", color: "border-l-blue-500" },
    { key: "objective", label: "Objective", color: "border-l-green-500" },
    { key: "assessment", label: "Assessment", color: "border-l-orange-500" },
    { key: "plan", label: "Plan", color: "border-l-purple-500" },
  ];

  const isSigned = soapNote.status === "signed";

  return (
    <Card>
      <CardHeader className="py-3 px-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="w-4 h-4" />
            SOAP Note
            <StatusBadge status={soapNote.status} />
            {soapNote.aiModel && soapNote.aiModel !== "manual" && (
              <span className="text-xs font-normal text-slate-400">AI-generated</span>
            )}
          </CardTitle>
          {!isSigned && !editing && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onEdit} className="gap-1 text-xs">
                <Pen className="w-3 h-3" />
                Edit
              </Button>
              <Button size="sm" onClick={onSign} disabled={processing} className="gap-1 text-xs">
                <CheckCircle2 className="w-3 h-3" />
                Sign
              </Button>
            </div>
          )}
          {editing && (
            <Button size="sm" onClick={onSave} disabled={processing} className="gap-1 text-xs">
              {processing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Save
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-3">
        {soapNote.aiModel && soapNote.aiModel !== "manual" && !isSigned && (
          <p className="text-xs text-blue-600 bg-blue-50 border border-blue-200 rounded p-2">
            This note was generated by AI. Please review for accuracy before signing.
          </p>
        )}
        {sections.map(({ key, label, color }) => (
          <div key={key} className={`border-l-4 ${color} pl-3`}>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">{label}</p>
            {editing && !isSigned ? (
              <textarea
                value={soapForm[key]}
                onChange={(e) => onChange(key, e.target.value)}
                rows={3}
                className="w-full px-2 py-1 border border-slate-200 rounded text-sm resize-y"
              />
            ) : (
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{soapForm[key] || soapNote[key]}</p>
            )}
          </div>
        ))}
        {soapNote.signedAt && (
          <p className="text-xs text-green-600 mt-2">Signed on {formatDate(soapNote.signedAt)}</p>
        )}
      </CardContent>
    </Card>
  );
}
