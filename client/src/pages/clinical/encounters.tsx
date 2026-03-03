import { useState, useRef, useCallback, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { adminFetch, getAdminToken, getAdminUser } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Mic, MicOff, Upload, Plus, ChevronLeft, Clock, FileText,
  AlertTriangle, CheckCircle2, Activity, Shield, Clipboard,
  Heart, Loader2, Eye, RotateCcw, X, CircleDot, Sparkles, PlusCircle, Check,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

interface CallSession {
  id: number;
  clinicianId: number;
  practiceId: number | null;
  patientId: number | null;
  patientReference: string | null;
  programType: string | null;
  callStartedAt: string;
  callEndedAt: string | null;
  durationSeconds: number | null;
  billableMinutes: number | null;
  status: string;
  aiSummary: string | null;
  billingIndicators: string | null;
  riskFlags: string | null;
  followupTasks: string | null;
  carePlanUpdates: string | null;
  rnApproved: number | null;
  createdAt?: string;
}

interface EncounterSummary {
  clinicalSummary: string;
  timeLog: { totalCallMinutes: number; billableMinutes: number };
  carePlanUpdates: {
    newProblems: string[];
    medicationChanges: string[];
    patientGoals: string[];
    interventions: string[];
  };
  billingIndicators: {
    cpt99490Eligible: boolean;
    cpt99487Eligible: boolean;
    cpt99457Eligible: boolean;
    cpt99458Eligible: boolean;
    monthlyMinutesUsed: number;
  };
  riskFlags: {
    medicationNonAdherence: boolean;
    symptomEscalation: boolean;
    socialDeterminants: boolean;
    fallRisk: boolean;
    mentalHealthConcerns: boolean;
    providerEscalationNeeded: boolean;
    details: string[];
  };
  followupTasks: { description: string; priority: string; category: string }[];
}

interface SoapNote {
  id: number;
  callSessionId: number;
  subjective: string | null;
  objective: string | null;
  assessment: string | null;
  plan: string | null;
  aiModel: string | null;
  aiConfidence: string | null;
  status: string | null;
}

interface PatientOption {
  id: number;
  firstName: string;
  lastName: string;
}

const PROGRAM_TYPES = ["CCM", "RPM", "BHI", "PCM", "General"];

function safeJsonParse<T>(val: string | null, fallback: T): T {
  if (!val) return fallback;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs < 10 ? "0" : ""}${secs}s`;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case "recording":
      return (
        <Badge className="bg-blue-100 text-blue-700 gap-1.5">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-500 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-600" />
          </span>
          Recording
        </Badge>
      );
    case "transcribing":
      return <Badge className="bg-yellow-100 text-yellow-700">Transcribing...</Badge>;
    case "generating":
      return <Badge className="bg-purple-100 text-purple-700">Generating...</Badge>;
    case "review":
      return <Badge className="bg-orange-100 text-orange-700">Awaiting Review</Badge>;
    case "signed":
      return <Badge className="bg-green-100 text-green-700">Completed</Badge>;
    case "failed":
      return <Badge className="bg-red-100 text-red-700">Failed</Badge>;
    default:
      return <Badge variant="secondary">{status}</Badge>;
  }
}

function EncountersList({
  onSelect,
  onNewEncounter,
}: {
  onSelect: (session: CallSession) => void;
  onNewEncounter: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState("all");

  const { data, isLoading } = useQuery<{ success: boolean; sessions: CallSession[] }>({
    queryKey: ["/api/admin/calls", statusFilter],
    queryFn: () => {
      const url = statusFilter === "all"
        ? "/api/admin/calls"
        : `/api/admin/calls?status=${statusFilter}`;
      return adminFetch(url).then((r) => r.json());
    },
    refetchInterval: 10000,
  });

  const sessions = data?.sessions || [];

  const tabMap: Record<string, string> = {
    all: "All",
    recording: "Recording",
    review: "In Review",
    signed: "Completed",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Encounters</h1>
          <p className="text-sm text-slate-500 mt-1">AI-powered transcription & clinical summarization</p>
        </div>
        <Button onClick={onNewEncounter} className="gap-2">
          <Plus className="w-4 h-4" />
          New Encounter
        </Button>
      </div>

      <Tabs value={statusFilter} onValueChange={setStatusFilter}>
        <TabsList>
          {Object.entries(tabMap).map(([value, label]) => (
            <TabsTrigger key={value} value={value}>{label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
            </div>
          ) : sessions.length === 0 ? (
            <div className="text-center py-16 text-slate-500">
              <FileText className="w-12 h-12 mx-auto mb-3 text-slate-300" />
              <p className="text-lg font-medium">No encounters found</p>
              <p className="text-sm mt-1">Start a new encounter to begin</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Program</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessions.map((session) => (
                    <TableRow key={session.id} className="hover:bg-slate-50">
                      <TableCell className="text-sm">{formatDate(session.callStartedAt)}</TableCell>
                      <TableCell className="text-sm font-medium">
                        {session.patientReference || `Patient #${session.patientId || "—"}`}
                      </TableCell>
                      <TableCell>
                        {session.programType ? (
                          <Badge variant="outline">{session.programType}</Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">{formatDuration(session.durationSeconds)}</TableCell>
                      <TableCell><StatusBadge status={session.status} /></TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onSelect(session)}
                          className="text-blue-600 hover:text-blue-800"
                        >
                          <Eye className="w-4 h-4 mr-1" />
                          {session.status === "review" ? "Review" : "View"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function NewEncounterDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [mode, setMode] = useState<"select" | "record" | "upload">("select");
  const [patientId, setPatientId] = useState("");
  const [programType, setProgramType] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const user = getAdminUser();

  const { data: patientsData } = useQuery<{ patients: PatientOption[]; total: number }>({
    queryKey: ["/api/clinical/patients", "encounters-list"],
    queryFn: () => adminFetch("/api/clinical/patients?limit=500").then((r) => r.json()),
    enabled: open,
  });

  const patients = patientsData?.patients || [];

  const resetState = useCallback(() => {
    setMode("select");
    setPatientId("");
    setProgramType("");
    setIsRecording(false);
    setRecordingTime(0);
    setUploading(false);
    setAudioFile(null);
    chunksRef.current = [];
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setAudioLevel(0);
    mediaRecorderRef.current = null;
  }, []);

  const handleClose = useCallback(() => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
    }
    resetState();
    onClose();
  }, [isRecording, onClose, resetState]);

  const uploadAudio = useCallback(async (blob: Blob) => {
    if (!patientId || !programType) {
      toast({ title: "Missing fields", description: "Please select a patient and program type.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("audio", blob, "recording.webm");
      formData.append("patientId", patientId);
      if (user?.activePracticeId) formData.append("practiceId", String(user.activePracticeId));
      formData.append("programType", programType);

      const token = localStorage.getItem("lynk_admin_token");
      const res = await fetch("/api/admin/calls/upload-audio", {
        method: "POST",
        credentials: "same-origin",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: formData,
      });
      if (!res.ok) throw new Error(await res.text());
      toast({ title: "Upload successful", description: "Audio uploaded. Transcription in progress." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/calls"] });
      handleClose();
    } catch (err: unknown) {
      toast({ title: "Upload failed", description: err instanceof Error ? err.message : "Upload error", variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }, [patientId, programType, user, toast, handleClose]);

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const checkLevel = () => {
        if (!streamRef.current) return;
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setAudioLevel(avg);
        if (streamRef.current) requestAnimationFrame(checkLevel);
      };
      checkLevel();
      audioContextRef.current = audioContext;

      const tracks = stream.getAudioTracks();
      if (tracks.length > 0) {
        const settings = tracks[0].getSettings();
        console.log("[Recording] Audio track settings:", JSON.stringify(settings));
        console.log("[Recording] Audio track label:", tracks[0].label);
      }

      const mimeOptions = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      let selectedMime = "";
      for (const mime of mimeOptions) {
        if (MediaRecorder.isTypeSupported(mime)) {
          selectedMime = mime;
          break;
        }
      }

      const recorderOptions: MediaRecorderOptions = selectedMime
        ? { mimeType: selectedMime }
        : {};

      console.log("[Recording] Using mime type:", selectedMime || "browser default");
      const recorder = new MediaRecorder(stream, recorderOptions);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        if (timerRef.current) clearInterval(timerRef.current);
        stream.getTracks().forEach((t) => t.stop());
        if (audioContextRef.current) {
          audioContextRef.current.close().catch(() => {});
          audioContextRef.current = null;
        }
        setAudioLevel(0);
        const actualMime = recorder.mimeType || selectedMime || "audio/webm";
        console.log("[Recording] Stopped. Chunks:", chunksRef.current.length, "Total size:", chunksRef.current.reduce((s, c) => s + c.size, 0), "MIME:", actualMime);
        const blob = new Blob(chunksRef.current, { type: actualMime });
        uploadAudio(blob);
      };
      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => setRecordingTime((t) => t + 1), 1000);
    } catch (err: unknown) {
      toast({ title: "Microphone error", description: err instanceof Error ? err.message : "Could not access microphone.", variant: "destructive" });
    }
  }, [uploadAudio, toast]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, []);

  const handleFileUpload = useCallback(() => {
    if (!audioFile) return;
    uploadAudio(audioFile);
  }, [audioFile, uploadAudio]);

  const formatTimer = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>New Encounter</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-slate-700 mb-1.5 block">Patient</label>
              <Select value={patientId} onValueChange={setPatientId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select patient" />
                </SelectTrigger>
                <SelectContent>
                  {patients.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.lastName}, {p.firstName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700 mb-1.5 block">Program Type</label>
              <Select value={programType} onValueChange={setProgramType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select program" />
                </SelectTrigger>
                <SelectContent>
                  {PROGRAM_TYPES.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {mode === "select" && (
            <div className="grid grid-cols-2 gap-4 pt-2">
              <button
                onClick={() => setMode("record")}
                className="flex flex-col items-center gap-3 p-6 rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 transition-all group"
              >
                <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center group-hover:bg-blue-200 transition-colors">
                  <Mic className="w-6 h-6 text-blue-600" />
                </div>
                <div className="text-center">
                  <p className="font-medium text-slate-900">Record Call</p>
                  <p className="text-xs text-slate-500 mt-1">Use browser microphone</p>
                </div>
              </button>
              <button
                onClick={() => setMode("upload")}
                className="flex flex-col items-center gap-3 p-6 rounded-xl border-2 border-dashed border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 transition-all group"
              >
                <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center group-hover:bg-emerald-200 transition-colors">
                  <Upload className="w-6 h-6 text-emerald-600" />
                </div>
                <div className="text-center">
                  <p className="font-medium text-slate-900">Upload Audio</p>
                  <p className="text-xs text-slate-500 mt-1">Upload an audio file</p>
                </div>
              </button>
            </div>
          )}

          {mode === "record" && (
            <div className="flex flex-col items-center gap-4 py-6">
              {isRecording ? (
                <>
                  <div className="relative">
                    <div className="w-20 h-20 rounded-full bg-red-100 flex items-center justify-center animate-pulse">
                      <Mic className="w-8 h-8 text-red-600" />
                    </div>
                  </div>
                  <div className="w-full max-w-xs">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-slate-500">Mic Level:</span>
                      <div className="flex-1 h-3 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-100 ${audioLevel > 30 ? 'bg-green-500' : audioLevel > 5 ? 'bg-yellow-500' : 'bg-red-400'}`}
                          style={{ width: `${Math.min(100, (audioLevel / 128) * 100)}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono text-slate-500 w-8">{Math.round(audioLevel)}</span>
                    </div>
                    {audioLevel < 5 && recordingTime > 2 && (
                      <p className="text-xs text-red-600 text-center">No audio detected - check your microphone</p>
                    )}
                  </div>
                  <div className="text-center">
                    <p className="text-3xl font-mono font-bold text-slate-900">{formatTimer(recordingTime)}</p>
                    <p className="text-sm text-red-600 mt-1 font-medium">Recording in progress...</p>
                  </div>
                  <Button onClick={stopRecording} variant="destructive" size="lg" className="gap-2" disabled={uploading}>
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MicOff className="w-4 h-4" />}
                    {uploading ? "Uploading..." : "Stop & Upload"}
                  </Button>
                </>
              ) : (
                <>
                  <div className="w-20 h-20 rounded-full bg-blue-100 flex items-center justify-center">
                    <Mic className="w-8 h-8 text-blue-600" />
                  </div>
                  <p className="text-sm text-slate-500">Click to start recording</p>
                  <Button onClick={startRecording} size="lg" className="gap-2" disabled={!patientId || !programType}>
                    <Mic className="w-4 h-4" />
                    Start Recording
                  </Button>
                  {(!patientId || !programType) && (
                    <p className="text-xs text-amber-600">Please select patient and program first</p>
                  )}
                </>
              )}
            </div>
          )}

          {mode === "upload" && (
            <div className="space-y-4 pt-2">
              <div>
                <label className="text-sm font-medium text-slate-700 mb-1.5 block">Audio File</label>
                <Input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                  className="cursor-pointer"
                />
              </div>
              {audioFile && (
                <p className="text-sm text-slate-500">
                  Selected: {audioFile.name} ({(audioFile.size / 1024 / 1024).toFixed(1)} MB)
                </p>
              )}
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setMode("select")}>Back</Button>
                <Button
                  onClick={handleFileUpload}
                  disabled={!audioFile || !patientId || !programType || uploading}
                  className="gap-2"
                >
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploading ? "Uploading..." : "Upload & Transcribe"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EncounterReviewPanel({
  session,
  onBack,
}: {
  session: CallSession;
  onBack: () => void;
}) {
  const { toast } = useToast();
  const [editedSummary, setEditedSummary] = useState("");
  const [approved, setApproved] = useState(session.rnApproved === 1);
  const [showTimeLogDialog, setShowTimeLogDialog] = useState(false);
  const [createdTaskIndices, setCreatedTaskIndices] = useState<Set<number>>(new Set());
  const [soapEdits, setSoapEdits] = useState<{ subjective: string; objective: string; assessment: string; plan: string } | null>(null);
  const [editingSoap, setEditingSoap] = useState(false);

  const { data: sessionDetail } = useQuery<{
    success: boolean;
    session: CallSession;
    transcript: { content: string; segments: string } | null;
    soapNote: SoapNote | null;
  }>({
    queryKey: ["/api/admin/calls", session.id],
    queryFn: () => adminFetch(`/api/admin/calls/${session.id}`).then(r => r.json()),
  });

  const transcriptText = sessionDetail?.transcript?.content || "";
  const soapNote = sessionDetail?.soapNote ?? null;

  const summary = safeJsonParse<EncounterSummary | null>(session.aiSummary, null);
  const riskFlags = summary?.riskFlags || safeJsonParse<EncounterSummary["riskFlags"] | null>(session.riskFlags, null);
  const billing = summary?.billingIndicators || safeJsonParse<EncounterSummary["billingIndicators"] | null>(session.billingIndicators, null);
  const followups = summary?.followupTasks || safeJsonParse<EncounterSummary["followupTasks"]>(session.followupTasks, []);
  const carePlan = summary?.carePlanUpdates || safeJsonParse<EncounterSummary["carePlanUpdates"] | null>(session.carePlanUpdates, null);
  const clinicalSummaryText = summary?.clinicalSummary || "";

  useEffect(() => {
    if (clinicalSummaryText) {
      setEditedSummary(clinicalSummaryText);
    }
  }, [clinicalSummaryText]);

  const generateSummaryMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/admin/calls/${session.id}/generate-summary`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Summary generated", description: "AI summary has been generated successfully." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/calls"] });
    },
    onError: (err: Error) => {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    },
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/admin/calls/${session.id}/approve`, {
        method: "PUT",
        body: JSON.stringify({ edits: { clinicalSummary: editedSummary } }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setApproved(true);
      toast({ title: "Encounter approved", description: "The encounter has been signed and approved." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/calls"] });
      if (summary?.timeLog?.billableMinutes) {
        setShowTimeLogDialog(true);
      }
    },
    onError: (err: Error) => {
      toast({ title: "Approval failed", description: err.message, variant: "destructive" });
    },
  });

  const generateSoapMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/admin/calls/${session.id}/generate-soap`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "SOAP note generated", description: "Review and edit the note before signing." });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/calls", session.id] });
    },
    onError: (err: Error) => {
      toast({ title: "SOAP generation failed", description: err.message, variant: "destructive" });
    },
  });

  const saveSoapMutation = useMutation({
    mutationFn: async (edits: { subjective: string; objective: string; assessment: string; plan: string }) => {
      const res = await adminFetch(`/api/admin/calls/${session.id}/soap`, {
        method: "PUT",
        body: JSON.stringify(edits),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "SOAP note saved", description: "Your edits have been saved." });
      setEditingSoap(false);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/calls", session.id] });
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: async ({ task, idx }: { task: { description: string; priority: string; category: string }; idx: number }) => {
      const token = getAdminToken();
      const user = getAdminUser();
      const res = await fetch("/api/clinical/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          patientId: session.patientId,
          title: task.description,
          description: task.category ? `Category: ${task.category}` : undefined,
          priority: task.priority || "normal",
          status: "pending",
          source: "encounter",
          createdBy: user?.id ?? 1,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return { result: await res.json(), idx };
    },
    onSuccess: ({ idx }) => {
      setCreatedTaskIndices(prev => new Set(prev).add(idx));
      toast({ title: "Task created", description: "Follow-up task added to the patient's task list." });
    },
    onError: (err: Error) => {
      toast({ title: "Task creation failed", description: err.message, variant: "destructive" });
    },
  });

  const createTimeLogMutation = useMutation({
    mutationFn: async (minutes: number) => {
      const token = getAdminToken();
      const user = getAdminUser();
      const today = new Date().toISOString().split("T")[0];
      const res = await fetch("/api/clinical/time-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          patientId: session.patientId,
          userId: user?.id ?? 1,
          programType: session.programType || "CCM",
          durationSeconds: minutes * 60,
          activityType: "care_coordination",
          description: `Auto-logged from encounter on ${formatDate(session.callStartedAt)}`,
          logDate: today,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Time log created", description: "Billable time has been recorded." });
      setShowTimeLogDialog(false);
    },
    onError: (err: Error) => {
      toast({ title: "Time log failed", description: err.message, variant: "destructive" });
    },
  });

  const activeRiskFlags = riskFlags
    ? [
        riskFlags.medicationNonAdherence && { label: "Medication Non-Adherence", critical: true },
        riskFlags.symptomEscalation && { label: "Symptom Escalation", critical: true },
        riskFlags.providerEscalationNeeded && { label: "Provider Escalation Needed", critical: true },
        riskFlags.fallRisk && { label: "Fall Risk", critical: false },
        riskFlags.mentalHealthConcerns && { label: "Mental Health Concerns", critical: false },
        riskFlags.socialDeterminants && { label: "Social Determinants", critical: false },
      ].filter(Boolean) as { label: string; critical: boolean }[]
    : [];

  const cptCodes = billing
    ? [
        { code: "99490", label: "CCM 20+ min", eligible: billing.cpt99490Eligible },
        { code: "99487", label: "Complex CCM 60+ min", eligible: billing.cpt99487Eligible },
        { code: "99457", label: "RPM 20+ min", eligible: billing.cpt99457Eligible },
        { code: "99458", label: "RPM add-on 20+ min", eligible: billing.cpt99458Eligible },
      ]
    : [];

  if (approved) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={onBack} className="gap-2 text-slate-600">
          <ChevronLeft className="w-4 h-4" />
          Back to Encounters
        </Button>
        <div className="flex flex-col items-center justify-center py-16">
          <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mb-4">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">Encounter Approved</h2>
          <p className="text-slate-500 mt-2">This encounter has been reviewed, signed, and approved.</p>
          <Button onClick={onBack} className="mt-6">Return to Encounters</Button>
        </div>

        <Dialog open={showTimeLogDialog} onOpenChange={setShowTimeLogDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Log Billable Time?</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-slate-600">
              The AI detected <span className="font-semibold">{summary?.timeLog?.billableMinutes} billable minutes</span> for this {session.programType || "CCM"} encounter. Would you like to create a time log entry now?
            </p>
            <div className="flex gap-3 mt-4 justify-end">
              <Button variant="outline" onClick={() => setShowTimeLogDialog(false)}>Skip</Button>
              <Button
                onClick={() => createTimeLogMutation.mutate(summary?.timeLog?.billableMinutes ?? 20)}
                disabled={createTimeLogMutation.isPending}
                className="gap-2"
              >
                {createTimeLogMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Create Time Log
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" onClick={onBack} className="gap-2 text-slate-600">
            <ChevronLeft className="w-4 h-4" />
            Back
          </Button>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Encounter Review — {session.patientReference || `Patient #${session.patientId || session.id}`}
            </h1>
            <div className="flex items-center gap-3 mt-1">
              <StatusBadge status={session.status} />
              {session.programType && <Badge variant="outline">{session.programType}</Badge>}
              <span className="text-sm text-slate-500">{formatDate(session.callStartedAt)}</span>
            </div>
          </div>
        </div>
      </div>

      {!summary && session.status !== "review" && session.status !== "signed" ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Activity className="w-12 h-12 mx-auto mb-3 text-slate-300" />
            <p className="text-lg font-medium text-slate-700">No summary available yet</p>
            <p className="text-sm text-slate-500 mt-1">Generate an AI summary to review this encounter.</p>
            <Button
              onClick={() => generateSummaryMutation.mutate()}
              disabled={generateSummaryMutation.isPending}
              className="mt-4 gap-2"
            >
              {generateSummaryMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Activity className="w-4 h-4" />
              )}
              Generate Summary
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            {transcriptText && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Mic className="w-4 h-4 text-indigo-600" />
                    Transcript
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="max-h-48 overflow-y-auto text-sm text-slate-700 whitespace-pre-wrap bg-slate-50 p-3 rounded-lg border">
                    {transcriptText}
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  Clinical Summary
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={editedSummary}
                  onChange={(e) => setEditedSummary(e.target.value)}
                  rows={8}
                  className="resize-none text-sm"
                  placeholder="Clinical summary will appear here..."
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-600" />
                    SOAP Note
                  </CardTitle>
                  <div className="flex gap-2">
                    {soapNote && !editingSoap && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSoapEdits({
                            subjective: soapNote.subjective || "",
                            objective: soapNote.objective || "",
                            assessment: soapNote.assessment || "",
                            plan: soapNote.plan || "",
                          });
                          setEditingSoap(true);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                    {editingSoap && soapEdits && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingSoap(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => saveSoapMutation.mutate(soapEdits)}
                          disabled={saveSoapMutation.isPending}
                          className="gap-1"
                        >
                          {saveSoapMutation.isPending && <Loader2 className="w-3 h-3 animate-spin" />}
                          Save
                        </Button>
                      </>
                    )}
                    {!soapNote && (
                      <Button
                        size="sm"
                        onClick={() => generateSoapMutation.mutate()}
                        disabled={generateSoapMutation.isPending || !transcriptText}
                        className="gap-1"
                      >
                        {generateSoapMutation.isPending ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        Generate SOAP
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {!soapNote && !generateSoapMutation.isPending && (
                  <div className="text-center py-6 text-slate-400">
                    <Sparkles className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">
                      {transcriptText ? "No SOAP note yet — click Generate SOAP to create one." : "A transcript is required to generate a SOAP note."}
                    </p>
                  </div>
                )}
                {generateSoapMutation.isPending && (
                  <div className="flex items-center gap-2 py-6 justify-center text-violet-600">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-sm">Generating SOAP note with AI…</span>
                  </div>
                )}
                {soapNote && (
                  <div className="space-y-3 text-sm">
                    {(["subjective", "objective", "assessment", "plan"] as const).map((section) => (
                      <div key={section}>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                          {section === "subjective" ? "S — Subjective" :
                           section === "objective" ? "O — Objective" :
                           section === "assessment" ? "A — Assessment" :
                           "P — Plan"}
                        </p>
                        {editingSoap && soapEdits ? (
                          <Textarea
                            value={soapEdits[section]}
                            onChange={(e) => setSoapEdits({ ...soapEdits, [section]: e.target.value })}
                            rows={3}
                            className="resize-none text-sm"
                          />
                        ) : (
                          <p className="text-slate-700 whitespace-pre-wrap bg-slate-50 rounded p-2 border">
                            {soapNote[section] || <span className="text-slate-400 italic">Not documented</span>}
                          </p>
                        )}
                      </div>
                    ))}
                    {soapNote.aiConfidence && (
                      <p className="text-xs text-slate-400 mt-1">AI confidence: {soapNote.aiConfidence} · Model: {soapNote.aiModel}</p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {summary?.timeLog && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-600" />
                    Time Log
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="text-center p-3 bg-slate-50 rounded-lg">
                      <p className="text-2xl font-bold text-slate-900">{summary.timeLog.totalCallMinutes}</p>
                      <p className="text-xs text-slate-500 mt-1">Total Minutes</p>
                    </div>
                    <div className="text-center p-3 bg-blue-50 rounded-lg">
                      <p className="text-2xl font-bold text-blue-700">{summary.timeLog.billableMinutes}</p>
                      <p className="text-xs text-blue-600 mt-1">Billable Minutes</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {carePlan && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Heart className="w-4 h-4 text-pink-600" />
                    Care Plan Updates
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {carePlan.newProblems?.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">New Problems</p>
                      <ul className="space-y-1">
                        {carePlan.newProblems.map((item: string, i: number) => (
                          <li key={i} className="text-sm text-slate-700 flex items-start gap-2">
                            <CircleDot className="w-3 h-3 mt-1 text-red-500 shrink-0" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {carePlan.medicationChanges?.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Medication Changes</p>
                      <ul className="space-y-1">
                        {carePlan.medicationChanges.map((item: string, i: number) => (
                          <li key={i} className="text-sm text-slate-700 flex items-start gap-2">
                            <CircleDot className="w-3 h-3 mt-1 text-blue-500 shrink-0" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {carePlan.patientGoals?.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Patient Goals</p>
                      <ul className="space-y-1">
                        {carePlan.patientGoals.map((item: string, i: number) => (
                          <li key={i} className="text-sm text-slate-700 flex items-start gap-2">
                            <CircleDot className="w-3 h-3 mt-1 text-green-500 shrink-0" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {carePlan.interventions?.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Interventions</p>
                      <ul className="space-y-1">
                        {carePlan.interventions.map((item: string, i: number) => (
                          <li key={i} className="text-sm text-slate-700 flex items-start gap-2">
                            <CircleDot className="w-3 h-3 mt-1 text-purple-500 shrink-0" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {!carePlan.newProblems?.length && !carePlan.medicationChanges?.length && !carePlan.patientGoals?.length && !carePlan.interventions?.length && (
                    <p className="text-sm text-slate-400">No care plan updates detected.</p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          <div className="space-y-4">
            {activeRiskFlags.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Risk Flags
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {activeRiskFlags.map((flag) => (
                      <Badge
                        key={flag.label}
                        className={
                          flag.critical
                            ? "bg-red-100 text-red-700 border border-red-200"
                            : "bg-yellow-100 text-yellow-700 border border-yellow-200"
                        }
                      >
                        {flag.critical && <AlertTriangle className="w-3 h-3 mr-1" />}
                        {flag.label}
                      </Badge>
                    ))}
                  </div>
                  {riskFlags?.details && riskFlags.details.length > 0 && (
                    <ul className="mt-3 space-y-1">
                      {riskFlags.details.map((d: string, i: number) => (
                        <li key={i} className="text-sm text-slate-600">• {d}</li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}

            {followups && followups.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Clipboard className="w-4 h-4 text-blue-600" />
                    Follow-up Tasks
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {followups.map((task: { description: string; priority: string; dueDate: string | null; assignedTo: string | null }, i: number) => (
                      <div key={i} className="flex items-start gap-3 p-2 rounded-lg border border-slate-100">
                        <div className="flex-1">
                          <p className="text-sm text-slate-700">{task.description}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <Badge
                              variant="outline"
                              className={
                                task.priority === "high"
                                  ? "text-red-600 border-red-200"
                                  : task.priority === "medium"
                                  ? "text-amber-600 border-amber-200"
                                  : "text-slate-500"
                              }
                            >
                              {task.priority}
                            </Badge>
                            {task.category && (
                              <span className="text-xs text-slate-400">{task.category}</span>
                            )}
                          </div>
                        </div>
                        {session.patientId && (
                          <Button
                            size="sm"
                            variant={createdTaskIndices.has(i) ? "outline" : "default"}
                            className={`shrink-0 gap-1 text-xs h-7 ${createdTaskIndices.has(i) ? "text-green-700 border-green-300" : ""}`}
                            disabled={createdTaskIndices.has(i) || createTaskMutation.isPending}
                            onClick={() => createTaskMutation.mutate({ task, idx: i })}
                          >
                            {createdTaskIndices.has(i) ? (
                              <><Check className="w-3 h-3" /> Created</>
                            ) : (
                              <><PlusCircle className="w-3 h-3" /> Create Task</>
                            )}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {cptCodes.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-600" />
                    Billing Indicators
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-2">
                    {cptCodes.map((cpt) => (
                      <div
                        key={cpt.code}
                        className={`p-3 rounded-lg border text-center ${
                          cpt.eligible
                            ? "bg-green-50 border-green-200"
                            : "bg-slate-50 border-slate-200"
                        }`}
                      >
                        <p className={`text-sm font-bold ${cpt.eligible ? "text-green-700" : "text-slate-400"}`}>
                          CPT {cpt.code}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{cpt.label}</p>
                        <Badge
                          className={`mt-1.5 ${
                            cpt.eligible
                              ? "bg-green-100 text-green-700"
                              : "bg-slate-100 text-slate-400"
                          }`}
                        >
                          {cpt.eligible ? "Eligible" : "Not Eligible"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                  {billing?.monthlyMinutesUsed != null && (
                    <p className="text-xs text-slate-500 mt-3 text-center">
                      Monthly minutes used: <span className="font-medium">{billing.monthlyMinutesUsed}</span>
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {(summary || session.status === "review") && !approved && (
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <Button
            variant="outline"
            onClick={() => generateSummaryMutation.mutate()}
            disabled={generateSummaryMutation.isPending}
            className="gap-2"
          >
            {generateSummaryMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RotateCcw className="w-4 h-4" />
            )}
            Re-generate Summary
          </Button>
          <Button
            onClick={() => approveMutation.mutate()}
            disabled={approveMutation.isPending}
            className="gap-2 bg-green-600 hover:bg-green-700"
          >
            {approveMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            Approve & Sign
          </Button>
        </div>
      )}
    </div>
  );
}

export default function EncountersPage() {
  const [selectedSession, setSelectedSession] = useState<CallSession | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  if (selectedSession) {
    return (
      <EncounterReviewPanel
        session={selectedSession}
        onBack={() => setSelectedSession(null)}
      />
    );
  }

  return (
    <>
      <EncountersList
        onSelect={setSelectedSession}
        onNewEncounter={() => setDialogOpen(true)}
      />
      <NewEncounterDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
}
