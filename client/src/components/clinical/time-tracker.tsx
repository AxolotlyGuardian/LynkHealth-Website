import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { getAdminUser } from "@/lib/admin-auth";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Play, Pause, Square, Clock, Timer, User, PenLine, CheckCircle2, Phone, PhoneOff, PhoneCall } from "lucide-react";

const STORAGE_KEY = "lynk_timer_state";

const PROGRAM_TYPES = ["CCM", "PCM", "BHI", "RPM", "RTM", "TCM", "APCM", "AWV"];
const ACTIVITY_TYPES = [
  { value: "care_coordination", label: "Care Coordination" },
  { value: "phone_call", label: "Phone Call" },
  { value: "documentation", label: "Documentation" },
  { value: "review", label: "Review" },
  { value: "education", label: "Education" },
];

const CONTACT_TYPES = [
  { value: "patient", label: "Patient" },
  { value: "advocate", label: "Advocate/Caregiver" },
  { value: "provider", label: "Provider" },
  { value: "pharmacy", label: "Pharmacy" },
  { value: "other", label: "Other" },
];

const CALL_OUTCOMES = [
  { value: "successful_patient", label: "Successful - Patient" },
  { value: "successful_advocate", label: "Successful - Advocate" },
  { value: "successful_pharmacy", label: "Successful - Pharmacy" },
  { value: "successful_provider", label: "Successful - Provider" },
  { value: "successful_other", label: "Successful - Other" },
  { value: "voicemail", label: "Left Voicemail" },
  { value: "no_answer", label: "No Answer" },
  { value: "busy", label: "Busy" },
  { value: "wrong_number", label: "Wrong Number" },
  { value: "other", label: "Other" },
];

const MONTHLY_THRESHOLD_MINUTES = 20;

interface TimerState {
  isRunning: boolean;
  startTime: number | null;
  elapsed: number;
  patientId: string;
  programType: string;
  activityType: string;
  callActive: boolean;
  callStartTime: number | null;
  callElapsed: number;
  contactType: string;
  callOutcome: string;
  callNotes: string;
}

const DEFAULT_STATE: TimerState = {
  isRunning: false,
  startTime: null,
  elapsed: 0,
  patientId: "",
  programType: "CCM",
  activityType: "care_coordination",
  callActive: false,
  callStartTime: null,
  callElapsed: 0,
  contactType: "patient",
  callOutcome: "",
  callNotes: "",
};

function loadState(): TimerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_STATE, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_STATE };
}

function saveState(state: TimerState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function TimeTracker() {
  const [state, setState] = useState<TimerState>(loadState);
  const [expanded, setExpanded] = useState(false);
  const [displayElapsed, setDisplayElapsed] = useState(0);
  const [callDisplayElapsed, setCallDisplayElapsed] = useState(0);
  const [successMsg, setSuccessMsg] = useState("");
  const [mode, setMode] = useState<"timer" | "manual">("timer");
  const [manualMinutes, setManualMinutes] = useState("");
  const [manualDescription, setManualDescription] = useState("");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const now = new Date();
  const currentMonth = now.toLocaleString("en-US", { month: "short" }).toUpperCase();
  const currentYear = now.getFullYear();
  const patientIdNum = parseInt(state.patientId, 10);

  const { data: monthlySummary } = useQuery<{ totalMinutes: number }>({
    queryKey: ["/api/clinical/patients", patientIdNum, "time-summary", state.programType, currentMonth, currentYear],
    queryFn: async () => {
      const params = new URLSearchParams({
        programType: state.programType,
        month: currentMonth,
        year: String(currentYear),
      });
      const res = await adminFetch(`/api/clinical/patients/${patientIdNum}/time-summary?${params}`);
      if (!res.ok) return { totalMinutes: 0 };
      return res.json();
    },
    enabled: !!patientIdNum && !isNaN(patientIdNum),
  });

  const monthlyMinutes = monthlySummary?.totalMinutes || 0;
  const isMonthlyComplete = monthlyMinutes >= MONTHLY_THRESHOLD_MINUTES;

  const computeElapsed = useCallback(() => {
    if (state.isRunning && state.startTime) {
      return Math.floor((Date.now() - state.startTime) / 1000) + state.elapsed;
    }
    return state.elapsed;
  }, [state.isRunning, state.startTime, state.elapsed]);

  const computeCallElapsed = useCallback(() => {
    if (state.callActive && state.callStartTime) {
      return Math.floor((Date.now() - state.callStartTime) / 1000) + state.callElapsed;
    }
    return state.callElapsed;
  }, [state.callActive, state.callStartTime, state.callElapsed]);

  useEffect(() => {
    setDisplayElapsed(computeElapsed());
    setCallDisplayElapsed(computeCallElapsed());

    if (state.isRunning || state.callActive) {
      intervalRef.current = setInterval(() => {
        if (state.isRunning && state.startTime) {
          setDisplayElapsed(
            Math.floor((Date.now() - state.startTime) / 1000) + state.elapsed
          );
        }
        if (state.callActive && state.callStartTime) {
          setCallDisplayElapsed(
            Math.floor((Date.now() - state.callStartTime) / 1000) + state.callElapsed
          );
        }
      }, 1000);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [state.isRunning, state.startTime, state.elapsed, state.callActive, state.callStartTime, state.callElapsed, computeElapsed, computeCallElapsed]);

  useEffect(() => {
    saveState(state);
  }, [state]);

  const handleStart = useCallback(() => {
    setState((prev) => ({
      ...prev,
      isRunning: true,
      startTime: Date.now(),
    }));
  }, []);

  const handlePause = useCallback(() => {
    setState((prev) => {
      const updates: Partial<TimerState> = {
        isRunning: false,
        startTime: null,
        elapsed: prev.startTime
          ? Math.floor((Date.now() - prev.startTime) / 1000) + prev.elapsed
          : prev.elapsed,
      };
      if (prev.callActive) {
        updates.callActive = false;
        updates.callStartTime = null;
        updates.callElapsed = prev.callStartTime
          ? Math.floor((Date.now() - prev.callStartTime) / 1000) + prev.callElapsed
          : prev.callElapsed;
      }
      return { ...prev, ...updates };
    });
  }, []);

  const handleStartCall = useCallback(() => {
    setState((prev) => {
      const updates: Partial<TimerState> = {
        callActive: true,
        callStartTime: Date.now(),
        activityType: "phone_call",
      };
      if (!prev.isRunning) {
        updates.isRunning = true;
        updates.startTime = Date.now();
      }
      return { ...prev, ...updates };
    });
  }, []);

  const handleEndCall = useCallback(() => {
    setState((prev) => ({
      ...prev,
      callActive: false,
      callStartTime: null,
      callElapsed: prev.callStartTime
        ? Math.floor((Date.now() - prev.callStartTime) / 1000) + prev.callElapsed
        : prev.callElapsed,
    }));
  }, []);

  const submitTimeLog = async (durationSeconds: number, description: string) => {
    const user = getAdminUser();
    if (!patientIdNum || isNaN(patientIdNum)) {
      setExpanded(true);
      return false;
    }

    try {
      const today = new Date().toISOString().split("T")[0];
      await adminFetch("/api/clinical/time-logs", {
        method: "POST",
        body: JSON.stringify({
          patientId: patientIdNum,
          programType: state.programType,
          durationSeconds,
          activityType: state.activityType,
          description,
          logDate: today,
          userId: user?.id || 0,
        }),
      });

      queryClient.invalidateQueries({ queryKey: ["/api/clinical/dashboard/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientIdNum, "time-summary"] });
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/worklists"] });
      return true;
    } catch (err) {
      console.error("Failed to save time log:", err);
      return false;
    }
  };

  const submitCallLog = async (callDurationSeconds: number, totalSessionSeconds: number, callStartMs?: number) => {
    const user = getAdminUser();
    if (!patientIdNum || isNaN(patientIdNum)) return;

    const callEnd = new Date();
    const callStart = callStartMs ? new Date(callStartMs) : new Date(callEnd.getTime() - callDurationSeconds * 1000);

    try {
      await adminFetch(`/api/clinical/patients/${patientIdNum}/call-logs`, {
        method: "POST",
        body: JSON.stringify({
          programType: state.programType,
          contactType: state.contactType,
          outcome: state.callOutcome || "successful_patient",
          callDurationSeconds,
          totalSessionSeconds,
          notes: state.callNotes || null,
          callStartedAt: callStart.toISOString(),
          callEndedAt: callEnd.toISOString(),
        }),
      });
    } catch (err) {
      console.error("Failed to save call log:", err);
    }
  };

  const handleStop = useCallback(async () => {
    const finalElapsed = state.isRunning && state.startTime
      ? Math.floor((Date.now() - state.startTime) / 1000) + state.elapsed
      : state.elapsed;

    const finalCallElapsed = state.callActive && state.callStartTime
      ? Math.floor((Date.now() - state.callStartTime) / 1000) + state.callElapsed
      : state.callElapsed;

    if (finalElapsed === 0) return;

    const description = finalCallElapsed > 0
      ? `Timed session (${formatTime(finalCallElapsed)} call with ${state.contactType})`
      : "Timed session";

    const success = await submitTimeLog(finalElapsed, description);
    if (success) {
      if (finalCallElapsed > 0) {
        const callStartMs = state.callStartTime || (Date.now() - finalCallElapsed * 1000);
        await submitCallLog(finalCallElapsed, finalElapsed, callStartMs);
      }
      setSuccessMsg(`Saved ${formatTime(finalElapsed)} for patient #${patientIdNum}`);
      setTimeout(() => setSuccessMsg(""), 3000);
      setState({ ...DEFAULT_STATE });
      setDisplayElapsed(0);
      setCallDisplayElapsed(0);
      setExpanded(false);
    }
  }, [state, patientIdNum]);

  const handleManualSubmit = async () => {
    const mins = parseInt(manualMinutes, 10);
    if (!mins || mins <= 0 || mins > 480) return;

    const durationSeconds = mins * 60;
    const desc = manualDescription.trim() || "Manual time entry";
    const success = await submitTimeLog(durationSeconds, desc);
    if (success) {
      setSuccessMsg(`Saved ${mins} min for patient #${patientIdNum}`);
      setTimeout(() => setSuccessMsg(""), 3000);
      setManualMinutes("");
      setManualDescription("");
      setExpanded(false);
    }
  };

  const updateField = useCallback((field: keyof TimerState, value: string) => {
    setState((prev) => ({ ...prev, [field]: value }));
  }, []);

  const status: "idle" | "running" | "paused" =
    state.isRunning ? "running" : displayElapsed > 0 ? "paused" : "idle";

  const monthlyProgressPct = Math.min(100, (monthlyMinutes / MONTHLY_THRESHOLD_MINUTES) * 100);

  const thresholdColor = monthlyMinutes >= 20
    ? "text-green-600"
    : monthlyMinutes >= 10
      ? "text-amber-600"
      : "text-red-500";

  if (!expanded) {
    return (
      <>
        {successMsg && (
          <div className="fixed bottom-20 right-4 z-[60] bg-green-600 text-white px-4 py-2 rounded-lg shadow-lg text-sm font-medium animate-in fade-in slide-in-from-bottom-2">
            {successMsg}
          </div>
        )}
        <button
          onClick={() => setExpanded(true)}
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg transition-all hover:scale-105 ${
            state.callActive
              ? "bg-blue-600 text-white hover:bg-blue-700"
              : status === "running"
                ? "bg-green-600 text-white hover:bg-green-700"
                : status === "paused"
                  ? "bg-amber-500 text-white hover:bg-amber-600"
                  : "bg-slate-700 text-slate-200 hover:bg-slate-600"
          }`}
        >
          {state.callActive && (
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-300 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-200" />
            </span>
          )}
          {!state.callActive && status === "running" && (
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-300 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-200" />
            </span>
          )}
          {status === "paused" && !state.callActive && (
            <span className="relative flex h-2.5 w-2.5">
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-200" />
            </span>
          )}
          {state.callActive ? <PhoneCall className="w-4 h-4" /> : <Timer className="w-4 h-4" />}
          <span className="text-sm font-medium">
            {status === "idle" ? "Time Tracker" : formatTime(displayElapsed)}
          </span>
          {state.callActive && (
            <span className="text-xs opacity-80">
              ({formatTime(callDisplayElapsed)} call)
            </span>
          )}
        </button>
      </>
    );
  }

  return (
    <>
      {successMsg && (
        <div className="fixed bottom-[520px] right-4 z-[60] bg-green-600 text-white px-4 py-2 rounded-lg shadow-lg text-sm font-medium animate-in fade-in slide-in-from-bottom-2">
          {successMsg}
        </div>
      )}
      <Card className="fixed bottom-4 right-4 z-50 w-80 shadow-2xl border-slate-200 overflow-hidden max-h-[calc(100vh-2rem)] overflow-y-auto">
        <div
          className={`px-4 py-3 flex items-center justify-between cursor-pointer ${
            state.callActive
              ? "bg-blue-600 text-white"
              : status === "running"
                ? "bg-green-600 text-white"
                : status === "paused"
                  ? "bg-amber-500 text-white"
                  : "bg-slate-700 text-slate-200"
          }`}
          onClick={() => setExpanded(false)}
        >
          <div className="flex items-center gap-2">
            {state.callActive && (
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-300 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-200" />
              </span>
            )}
            {!state.callActive && status === "running" && (
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-300 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-200" />
              </span>
            )}
            {status === "paused" && !state.callActive && (
              <span className="relative flex h-2.5 w-2.5">
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-200" />
              </span>
            )}
            <Clock className="w-4 h-4" />
            <span className="text-sm font-semibold">Time Tracker</span>
          </div>
          <Badge
            variant="secondary"
            className={`font-mono text-base ${
              state.callActive
                ? "bg-blue-700 text-blue-100"
                : status === "running"
                  ? "bg-green-700 text-green-100"
                  : status === "paused"
                    ? "bg-amber-600 text-amber-100"
                    : "bg-slate-600 text-slate-200"
            }`}
          >
            {formatTime(displayElapsed)}
          </Badge>
        </div>

        <div className="p-4 space-y-3 bg-white">
          <div className="flex rounded-md border border-slate-200 overflow-hidden">
            <button
              onClick={() => setMode("timer")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium transition-colors ${
                mode === "timer" ? "bg-slate-700 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Timer className="w-3 h-3" /> Timer
            </button>
            <button
              onClick={() => setMode("manual")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium transition-colors ${
                mode === "manual" ? "bg-slate-700 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <PenLine className="w-3 h-3" /> Manual Entry
            </button>
          </div>

          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-slate-400 shrink-0" />
            <Input
              type="text"
              placeholder="Patient ID"
              value={state.patientId}
              onChange={(e) => updateField("patientId", e.target.value)}
              className="h-8 text-sm"
              disabled={state.isRunning}
            />
          </div>

          <Select
            value={state.programType}
            onValueChange={(v) => updateField("programType", v)}
            disabled={state.isRunning}
          >
            <SelectTrigger className="h-8 text-sm">
              <SelectValue placeholder="Program Type" />
            </SelectTrigger>
            <SelectContent>
              {PROGRAM_TYPES.map((pt) => (
                <SelectItem key={pt} value={pt}>
                  {pt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={state.activityType}
            onValueChange={(v) => updateField("activityType", v)}
            disabled={state.isRunning}
          >
            <SelectTrigger className="h-8 text-sm">
              <SelectValue placeholder="Activity Type" />
            </SelectTrigger>
            <SelectContent>
              {ACTIVITY_TYPES.map((at) => (
                <SelectItem key={at.value} value={at.value}>
                  {at.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {mode === "manual" ? (
            <>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  placeholder="Minutes"
                  min={1}
                  max={480}
                  value={manualMinutes}
                  onChange={(e) => setManualMinutes(e.target.value)}
                  className="h-8 text-sm w-24"
                />
                <span className="text-xs text-slate-500">min</span>
                <Input
                  placeholder="Description (optional)"
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                  className="h-8 text-sm flex-1"
                />
              </div>
              <Button
                size="sm"
                className="w-full bg-green-600 hover:bg-green-700 text-white"
                onClick={handleManualSubmit}
                disabled={!manualMinutes || parseInt(manualMinutes) <= 0 || !patientIdNum}
              >
                <PenLine className="w-3.5 h-3.5 mr-1" /> Save Manual Entry
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 pt-1">
                {status === "idle" || status === "paused" ? (
                  <Button
                    size="sm"
                    className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                    onClick={handleStart}
                  >
                    <Play className="w-3.5 h-3.5 mr-1" />
                    {status === "paused" ? "Resume" : "Start"}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 border-amber-400 text-amber-600 hover:bg-amber-50"
                    onClick={handlePause}
                  >
                    <Pause className="w-3.5 h-3.5 mr-1" />
                    Pause
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  className="flex-1"
                  onClick={handleStop}
                  disabled={displayElapsed === 0}
                >
                  <Square className="w-3.5 h-3.5 mr-1" />
                  Stop & Save
                </Button>
              </div>

              {state.isRunning && (
                <div className={`border rounded-lg p-3 space-y-2 ${
                  state.callActive ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-slate-50"
                }`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Phone className={`w-4 h-4 ${state.callActive ? "text-blue-600" : "text-slate-500"}`} />
                      <span className="text-xs font-medium text-slate-700">Phone Call</span>
                    </div>
                    {state.callActive ? (
                      <div className="flex items-center gap-2">
                        <Badge className="bg-blue-100 text-blue-700 font-mono text-xs">
                          {formatTime(callDisplayElapsed)}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-xs border-red-300 text-red-600 hover:bg-red-50"
                          onClick={handleEndCall}
                        >
                          <PhoneOff className="w-3 h-3 mr-1" />
                          End Call
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        className="h-6 px-2 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                        onClick={handleStartCall}
                      >
                        <Phone className="w-3 h-3 mr-1" />
                        Start Call
                      </Button>
                    )}
                  </div>

                  {(state.callActive || state.callElapsed > 0) && (
                    <div className="space-y-2 pt-1">
                      <Select value={state.contactType} onValueChange={(v) => updateField("contactType", v)}>
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue placeholder="Who did you call?" />
                        </SelectTrigger>
                        <SelectContent>
                          {CONTACT_TYPES.map(ct => (
                            <SelectItem key={ct.value} value={ct.value}>{ct.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {!state.callActive && state.callElapsed > 0 && (
                        <Select value={state.callOutcome} onValueChange={(v) => updateField("callOutcome", v)}>
                          <SelectTrigger className="h-7 text-xs">
                            <SelectValue placeholder="Call outcome" />
                          </SelectTrigger>
                          <SelectContent>
                            {CALL_OUTCOMES.map(co => (
                              <SelectItem key={co.value} value={co.value}>{co.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      <Textarea
                        placeholder="Call notes..."
                        value={state.callNotes}
                        onChange={(e) => updateField("callNotes", e.target.value)}
                        className="text-xs min-h-[40px] resize-none"
                        rows={2}
                      />
                    </div>
                  )}

                  {state.callElapsed > 0 && !state.callActive && (
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-green-500" />
                      Call recorded: {formatTime(state.callElapsed)} with {CONTACT_TYPES.find(ct => ct.value === state.contactType)?.label || state.contactType}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {patientIdNum > 0 && !isNaN(patientIdNum) && (
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-slate-500">
                  Monthly ({state.programType})
                </span>
                <div className="flex items-center gap-1">
                  {isMonthlyComplete && <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />}
                  <span className={`text-xs font-semibold ${thresholdColor}`}>
                    {monthlyMinutes} / {MONTHLY_THRESHOLD_MINUTES} min
                  </span>
                </div>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2">
                <div
                  className={`h-2 rounded-full transition-all ${
                    monthlyMinutes >= 20 ? "bg-green-500" : monthlyMinutes >= 10 ? "bg-amber-500" : "bg-red-400"
                  }`}
                  style={{ width: `${monthlyProgressPct}%` }}
                />
              </div>
              {isMonthlyComplete && (
                <p className="text-[10px] text-green-600 font-medium mt-1">Monthly requirement met</p>
              )}
            </div>
          )}
        </div>
      </Card>
    </>
  );
}
