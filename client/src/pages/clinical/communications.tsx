/**
 * Communications Hub — Unified Calls + SMS patient messaging page.
 *
 * Calls tab: Uses the existing VoiceProvider/useVoice() context for click-to-call,
 *            device control, and call history.
 * SMS tab:   Twilio SMS patient conversations (list + thread + composer).
 */

import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Phone, MessageSquare, Search, Send, RefreshCw, User, Clock,
  CheckCheck, PhoneIncoming, PhoneOutgoing, PhoneMissed, AlertCircle,
  ImageIcon, Mic, MicOff, PhoneOff, Settings, PlusCircle, Trash2, Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useVoice } from "@/components/voice/VoiceProvider";
import { ClickToCall } from "@/components/voice";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

// ── Helpers ───────────────────────────────────────────────────────────────
function formatDuration(seconds: number) {
  if (!seconds) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatPhone(phone: string) {
  const d = (phone || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) return `(${d.slice(1,4)}) ${d.slice(4,7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}`;
  return phone;
}

function MsgTime({ ts }: { ts: string | null | undefined }) {
  if (!ts) return null;
  try {
    const d = new Date(ts);
    const diffMs = Date.now() - d.getTime();
    if (diffMs < 60_000) return <span className="text-xs text-muted-foreground">just now</span>;
    if (diffMs < 86_400_000) return <span className="text-xs text-muted-foreground">{format(d, "h:mm a")}</span>;
    return <span className="text-xs text-muted-foreground">{format(d, "MMM d")}</span>;
  } catch { return null; }
}

// ── Post-call logging dialog ───────────────────────────────────────────────
function PostCallDialog({ open, onClose, callLogId }: {
  open: boolean; onClose: () => void; callLogId: number | null;
}) {
  const { toast } = useToast();
  const [outcome, setOutcome] = useState("reached");
  const [program, setProgram] = useState("CCM");
  const [notes, setNotes] = useState("");
  const qc = useQueryClient();

  const save = useMutation({
    mutationFn: async () => {
      if (!callLogId) return;
      return apiRequest("POST", `/api/voice/call-log/${callLogId}`, { outcome, program, notes });
    },
    onSuccess: () => {
      toast({ title: "Call logged", description: "Notes saved successfully." });
      qc.invalidateQueries({ queryKey: ["/api/voice/call-logs"] });
      setNotes(""); setOutcome("reached"); setProgram("CCM");
      onClose();
    },
    onError: () => toast({ title: "Error saving", description: "Failed to save call notes.", variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Log Call Notes</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1 block">Outcome</Label>
              <Select value={outcome} onValueChange={setOutcome}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[
                    ["reached","Reached"],["left_voicemail","Left Voicemail"],["no_answer","No Answer"],
                    ["busy","Busy"],["callback_requested","Callback Requested"],["unable_to_reach","Unable to Reach"],
                    ["unable_to_leave_message","Unable to Leave Message"],["declined","Declined"],["consented","Consented"]
                  ].map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Program</Label>
              <Select value={program} onValueChange={setProgram}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["CCM","RPM","BHI","ACCESS","other"].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs mb-1 block">Notes</Label>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)}
              placeholder="Call summary, patient concerns, follow-up..." rows={4} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Skip</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Saving..." : "Save Notes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Calls Tab ─────────────────────────────────────────────────────────────
function CallsTab({ clinicId }: { clinicId: number | null }) {
  const { toast } = useToast();
  const {
    deviceStatus, initDevice, activeCall, makeCall, endCall, toggleMute, sendDtmf,
    error: voiceError, showPostCallForm, setShowPostCallForm,
    selectedClinicId, setSelectedClinicId, clinicPhones,
  } = useVoice();

  const [dialTarget, setDialTarget] = useState("");
  const [patientSearch, setPatientSearch] = useState("");
  const [postCallLogId, setPostCallLogId] = useState<number | null>(null);
  const [dtmf, setDtmf] = useState("");

  // Keep selected clinic in sync with parent
  useEffect(() => {
    if (clinicId && clinicId !== selectedClinicId) setSelectedClinicId(clinicId);
  }, [clinicId, selectedClinicId, setSelectedClinicId]);

  // Call logs
  const { data: callLogsData, isLoading: callLogsLoading } = useQuery<any>({
    queryKey: ["/api/voice/call-logs", selectedClinicId],
    refetchInterval: 15_000,
  });
  const callLogs: any[] = (callLogsData as any)?.logs || [];

  // Patient search
  const { data: pSearchData } = useQuery<any>({
    queryKey: ["/api/voice/patient-lookup", patientSearch],
    enabled: patientSearch.length >= 2,
  });
  const patientResults = (pSearchData as any)?.patients || [];

  const handleManualCall = async () => {
    if (!dialTarget.trim() || !selectedClinicId) return;
    try {
      const result = await makeCall({ toNumber: dialTarget.trim(), clinicId: selectedClinicId });
      if (result?.callLogId) setPostCallLogId(result.callLogId);
    } catch (err: any) {
      toast({ title: "Call failed", description: err.message, variant: "destructive" });
    }
  };

  const handlePatientCall = async (p: any) => {
    if (!p.phone || !selectedClinicId) return;
    try {
      const result = await makeCall({
        toNumber: p.phone, patientId: p.id,
        patientName: `${p.firstName} ${p.lastName}`, clinicId: selectedClinicId
      });
      if (result?.callLogId) setPostCallLogId(result.callLogId);
    } catch {}
  };

  const isReady = deviceStatus === "ready";
  const inCall = activeCall && activeCall.status !== "disconnected";
  const elapsedSec = activeCall?.startTime ? Math.floor((Date.now() - activeCall.startTime) / 1000) : 0;

  const callIcon = (dir: string, status: string) => {
    if (dir === "inbound") return <PhoneIncoming className="w-3.5 h-3.5 text-blue-500" />;
    if (["busy","no_answer","failed","canceled"].includes(status)) return <PhoneMissed className="w-3.5 h-3.5 text-red-500" />;
    return <PhoneOutgoing className="w-3.5 h-3.5 text-green-600" />;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

      {/* ── Left column ── */}
      <div className="space-y-4">

        {/* Device status card */}
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>Voice Device</span>
              <div className={cn("flex items-center gap-1.5 text-xs font-normal",
                isReady ? "text-green-600" : "text-muted-foreground")}>
                <div className={cn("w-2 h-2 rounded-full",
                  isReady ? "bg-green-500 animate-pulse" :
                  deviceStatus === "initializing" ? "bg-amber-400 animate-pulse" : "bg-slate-300")} />
                {deviceStatus === "ready" ? "Ready" :
                 deviceStatus === "initializing" ? "Initializing..." :
                 deviceStatus === "offline" ? "Offline" : deviceStatus}
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-2">
            {voiceError && (
              <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2 flex gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />{voiceError}
              </div>
            )}
            {clinicPhones.length === 0 ? (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                No phone numbers configured for this clinic.
              </div>
            ) : !isReady ? (
              <Button size="sm" className="w-full" onClick={initDevice} disabled={!selectedClinicId}>
                <Phone className="w-3.5 h-3.5 mr-2" />Initialize Voice
              </Button>
            ) : null}

            {/* Active call panel */}
            {inCall && (
              <div className="mt-2 p-3 bg-green-50 border border-green-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">{activeCall.patientName || formatPhone(activeCall.toNumber || "")}</div>
                    <div className="text-xs text-green-700">
                      {activeCall.status === "ringing" ? "Ringing..." :
                       activeCall.status === "in_progress" ? formatDuration(elapsedSec) : activeCall.status}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={toggleMute}
                      title={activeCall.isMuted ? "Unmute" : "Mute"}>
                      {activeCall.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    </Button>
                    <Button size="sm" className="h-8 px-2.5 bg-red-600 hover:bg-red-700 text-white" onClick={endCall}>
                      <PhoneOff className="w-3.5 h-3.5 mr-1" /><span className="text-xs">End</span>
                    </Button>
                  </div>
                </div>
                {/* DTMF keypad */}
                <div className="flex gap-1.5 items-center">
                  <Input className="h-7 text-xs" placeholder="Send digits..." value={dtmf}
                    onChange={e => setDtmf(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && dtmf) { sendDtmf(dtmf); setDtmf(""); } }} />
                  <Button variant="outline" size="sm" className="h-7 px-2 text-xs"
                    disabled={!dtmf} onClick={() => { sendDtmf(dtmf); setDtmf(""); }}>Send</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Manual dialer */}
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-sm">Manual Dial</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-2">
            <Input placeholder="+1 (555) 000-0000" value={dialTarget} onChange={e => setDialTarget(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleManualCall()} />
            <Button size="sm" className="w-full bg-green-600 hover:bg-green-700 text-white"
              disabled={!isReady || !dialTarget.trim() || !!inCall}
              onClick={handleManualCall}>
              <Phone className="w-3.5 h-3.5 mr-2" />Call
            </Button>
          </CardContent>
        </Card>

        {/* Patient search */}
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-sm">Patient Search</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
              <Input className="pl-8 text-sm" placeholder="Search by name or phone..."
                value={patientSearch} onChange={e => setPatientSearch(e.target.value)} />
            </div>
            {patientResults.length > 0 && (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {patientResults.map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between p-2 rounded-md hover:bg-muted group">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{p.firstName} {p.lastName}</div>
                      <div className="text-xs text-muted-foreground">{formatPhone(p.phone || "")}</div>
                    </div>
                    <Button variant="ghost" size="sm"
                      className="h-7 w-7 p-0 opacity-0 group-hover:opacity-100 text-green-600"
                      disabled={!isReady || !p.phone || !!inCall}
                      onClick={() => handlePatientCall(p)}>
                      <Phone className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Right: Call History ── */}
      <div className="lg:col-span-2">
        <Card>
          <CardHeader className="pb-2 pt-4 px-4 flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Call History</CardTitle>
            <Badge variant="outline" className="text-xs">{callLogs.length} calls</Badge>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {callLogsLoading ? (
              <div className="space-y-2 px-4 py-2">
                {[...Array(5)].map((_,i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            ) : callLogs.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted-foreground">No calls logged yet</div>
            ) : (
              <div className="divide-y max-h-[520px] overflow-y-auto">
                {callLogs.map((log: any) => (
                  <div key={log.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50 group">
                    <div className="flex-shrink-0">{callIcon(log.direction, log.status)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium">
                          {log.patientName || formatPhone(log.direction === "inbound" ? log.fromNumber : log.toNumber)}
                        </span>
                        {log.program && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{log.program}</Badge>}
                        {log.outcome && (
                          <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0",
                            log.outcome === "reached" ? "border-green-400 text-green-700" : "")}>
                            {log.outcome.replace(/_/g," ")}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                        <span className="capitalize">{log.status}</span>
                        {log.durationSeconds != null && (
                          <span><Clock className="w-3 h-3 inline mr-0.5" />{formatDuration(log.durationSeconds)}</span>
                        )}
                        {log.createdAt && <span>{format(new Date(log.createdAt), "MMM d, h:mm a")}</span>}
                      </div>
                      {log.notes && <div className="text-xs text-muted-foreground mt-0.5 truncate max-w-xs">{log.notes}</div>}
                    </div>
                    <Button variant="ghost" size="sm"
                      className="h-7 w-7 p-0 opacity-0 group-hover:opacity-100 text-green-600 flex-shrink-0"
                      disabled={!isReady || !!inCall}
                      onClick={() => handleManualCall()}
                      title="Call again">
                      <Phone className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Post-call dialog — triggered by VoiceProvider's showPostCallForm */}
      <PostCallDialog
        open={showPostCallForm}
        onClose={() => setShowPostCallForm(false)}
        callLogId={postCallLogId}
      />
    </div>
  );
}

// ── SMS Thread View ────────────────────────────────────────────────────────
function SmsThread({ patientId, clinicId, patientName, patientPhone }: {
  patientId: number; clinicId: number; patientName: string; patientPhone: string;
}) {
  const { toast } = useToast();
  const [messageText, setMessageText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();

  const { data: convData, isLoading } = useQuery<any>({
    queryKey: ["/api/messaging/conversation", patientId, clinicId],
    queryFn: () => apiRequest("GET", `/api/messaging/conversation/${patientId}?clinicId=${clinicId}`).then(r => r.json()),
    refetchInterval: 6000,
  });
  const messages: any[] = (convData as any)?.messages || [];

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  const sendMsg = useMutation({
    mutationFn: (body: string) => apiRequest("POST", "/api/messaging/send", {
      patientId, clinicId, toNumber: patientPhone, messageText: body,
    }),
    onSuccess: () => {
      setMessageText("");
      qc.invalidateQueries({ queryKey: ["/api/messaging/conversation", patientId, clinicId] });
      qc.invalidateQueries({ queryKey: ["/api/messaging/conversations"] });
    },
    onError: (err: any) => toast({ title: "Failed to send", description: err.message, variant: "destructive" }),
  });

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b px-4 py-3 flex items-center gap-3 bg-muted/30 flex-shrink-0">
        <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center">
          <User className="w-4 h-4 text-primary" />
        </div>
        <div>
          <div className="font-semibold text-sm">{patientName}</div>
          <div className="text-xs text-muted-foreground">{formatPhone(patientPhone)}</div>
        </div>
        {/* Click-to-call from thread */}
        <div className="ml-auto">
          <ClickToCall phoneNumber={patientPhone} patientId={patientId} patientName={patientName} clinicId={clinicId} />
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
        {isLoading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_,i) => <Skeleton key={i} className={cn("h-10 rounded-2xl", i%2?"w-3/4 ml-auto":"w-2/3")} />)}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground gap-2">
            <MessageSquare className="w-8 h-8 text-muted-foreground/40" />
            No messages yet. Send the first message below.
          </div>
        ) : (
          messages.map((msg: any) => {
            const isOut = msg.direction === "outbound";
            const ts = msg.sentAt || msg.receivedAt || msg.createdAt;
            return (
              <div key={msg.id} className={cn("flex", isOut ? "justify-end" : "justify-start")}>
                <div className={cn(
                  "max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm",
                  isOut ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-muted text-foreground rounded-bl-sm"
                )}>
                  <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.body}</p>
                  {Array.isArray(msg.mediaUrls) && msg.mediaUrls.length > 0 && (
                    <div className="mt-2 flex gap-1.5 flex-wrap">
                      {msg.mediaUrls.map((url: string, i: number) => (
                        <a key={i} href={url} target="_blank" rel="noopener noreferrer"
                          className="flex items-center gap-1 text-xs underline opacity-80">
                          <ImageIcon className="w-3 h-3" /> Media
                        </a>
                      ))}
                    </div>
                  )}
                  <div className={cn("flex items-center justify-end gap-1 mt-1",
                    isOut ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    <MsgTime ts={ts} />
                    {isOut && (
                      msg.status === "delivered" ? <CheckCheck className="w-3 h-3" /> :
                      msg.status === "sent" ? <CheckCheck className="w-3 h-3 opacity-50" /> :
                      msg.status === "failed" ? <AlertCircle className="w-3 h-3 text-red-300" title="Failed" /> : null
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="border-t p-3 flex-shrink-0 bg-background">
        <div className="flex items-end gap-2">
          <Textarea value={messageText} onChange={e => setMessageText(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) sendMsg.mutate(messageText.trim()); }}
            placeholder="Type a message… (⌘Enter to send)" rows={2}
            className="resize-none text-sm flex-1" disabled={sendMsg.isPending} />
          <Button size="sm" onClick={() => sendMsg.mutate(messageText.trim())}
            disabled={!messageText.trim() || sendMsg.isPending} className="h-10 px-3">
            {sendMsg.isPending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-1.5">
          HIPAA: SMS is not end-to-end encrypted. Limit PHI to what is clinically necessary.
        </p>
      </div>
    </div>
  );
}

// ── SMS Tab ────────────────────────────────────────────────────────────────
function SmsTab({ clinicId }: { clinicId: number | null }) {
  const [selected, setSelected] = useState<{ patientId: number; patientName: string; patientPhone: string } | null>(null);
  const [searchText, setSearchText] = useState("");
  const [showCompose, setShowCompose] = useState(false);
  const [composePhone, setComposePhone] = useState("");
  const [composeSearch, setComposeSearch] = useState("");
  const { toast } = useToast();

  const { data: convData, isLoading, refetch } = useQuery<any>({
    queryKey: ["/api/messaging/conversations", clinicId],
    queryFn: () => apiRequest("GET", `/api/messaging/conversations${clinicId ? `?clinicId=${clinicId}` : ""}`).then(r => r.json()),
    refetchInterval: 10_000,
    enabled: !!clinicId,
  });
  const conversations: any[] = (convData as any)?.conversations || [];

  const filtered = conversations.filter((c: any) => {
    if (!searchText) return true;
    const name = `${c.first_name||""} ${c.last_name||""}`.toLowerCase();
    return name.includes(searchText.toLowerCase()) || (c.from_number||"").includes(searchText);
  });

  // Patient search for compose
  const { data: pData } = useQuery<any>({
    queryKey: ["/api/voice/patient-lookup", composeSearch],
    enabled: composeSearch.length >= 2,
  });
  const composePatients: any[] = (pData as any)?.patients || [];

  return (
    <div className="border rounded-lg overflow-hidden" style={{ height: 620 }}>
      <div className="grid grid-cols-1 lg:grid-cols-3 h-full">

        {/* Conversation list */}
        <div className="border-r flex flex-col bg-muted/10 h-full overflow-hidden">
          <div className="p-3 border-b flex items-center gap-2 flex-shrink-0">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
              <Input className="pl-8 h-8 text-sm" placeholder="Search..."
                value={searchText} onChange={e => setSearchText(e.target.value)} />
            </div>
            <Button size="sm" variant="outline" className="h-8 px-2.5" onClick={() => setShowCompose(true)} title="New message">
              <MessageSquare className="w-3.5 h-3.5" />
            </Button>
            <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => refetch()}>
              <RefreshCw className="w-3.5 h-3.5" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y">
            {!clinicId ? (
              <div className="py-12 text-center text-sm text-muted-foreground px-4">Select a clinic above</div>
            ) : isLoading ? (
              [...Array(5)].map((_,i) => <div key={i} className="p-3"><Skeleton className="h-10" /></div>)
            ) : filtered.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground px-4">
                No SMS conversations yet
              </div>
            ) : (
              filtered.map((conv: any) => {
                const name = [conv.first_name, conv.last_name].filter(Boolean).join(" ") || "Unknown";
                const phone = conv.from_number || conv.to_number || "";
                const unread = parseInt(conv.unread_count || "0", 10);
                const isSelected = selected?.patientId === Number(conv.patient_id);
                const ts = conv.sent_at || conv.received_at || conv.created_at;

                return (
                  <div key={`${conv.patient_id}-${conv.clinic_id}`}
                    className={cn("px-3 py-3 cursor-pointer hover:bg-muted/50 transition-colors", isSelected && "bg-muted")}
                    onClick={() => setSelected({ patientId: Number(conv.patient_id), patientName: name, patientPhone: phone })}>
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <User className="w-4 h-4 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className={cn("text-sm truncate", unread > 0 ? "font-semibold" : "font-medium")}>{name}</span>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <MsgTime ts={ts} />
                            {unread > 0 && (
                              <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">
                                {unread > 9 ? "9+" : unread}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-xs text-muted-foreground truncate mt-0.5">
                          {conv.direction === "outbound" ? "You: " : ""}{conv.body || ""}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Thread view */}
        <div className="lg:col-span-2 flex flex-col h-full overflow-hidden">
          {selected && clinicId ? (
            <SmsThread patientId={selected.patientId} clinicId={clinicId}
              patientName={selected.patientName} patientPhone={selected.patientPhone} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-sm text-muted-foreground gap-2">
              <MessageSquare className="w-10 h-10 text-muted-foreground/30" />
              <span>Select a conversation to view messages</span>
              {clinicId && (
                <Button variant="outline" size="sm" className="mt-2" onClick={() => setShowCompose(true)}>
                  <MessageSquare className="w-3.5 h-3.5 mr-2" />New Message
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Compose new message dialog */}
      <Dialog open={showCompose} onOpenChange={setShowCompose}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>New Message</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs mb-1 block">Find Patient</Label>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
                <Input className="pl-8" placeholder="Search by name..."
                  value={composeSearch} onChange={e => setComposeSearch(e.target.value)} />
              </div>
              {composePatients.length > 0 && (
                <div className="border rounded-md mt-1 max-h-32 overflow-y-auto divide-y">
                  {composePatients.map((p: any) => (
                    <div key={p.id} className="px-3 py-2 cursor-pointer hover:bg-muted text-sm flex items-center justify-between"
                      onClick={() => {
                        setComposePhone(p.phone || "");
                        setComposeSearch(`${p.firstName} ${p.lastName}`);
                        setSelected({ patientId: p.id, patientName: `${p.firstName} ${p.lastName}`, patientPhone: p.phone || "" });
                        setShowCompose(false);
                      }}>
                      <span>{p.firstName} {p.lastName}</span>
                      <span className="text-xs text-muted-foreground">{formatPhone(p.phone || "")}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label className="text-xs mb-1 block">Phone Number</Label>
              <Input placeholder="+1 (555) 000-0000" value={composePhone}
                onChange={e => setComposePhone(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCompose(false)}>Cancel</Button>
            <Button disabled={!composePhone.trim()} onClick={() => setShowCompose(false)}>Open Thread</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Phone Setup Tab ───────────────────────────────────────────────────────
function PhoneSetupTab({ clinicId }: { clinicId: number | null }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    twilioPhoneNumber: "",
    phoneLabel: "Main Outreach Line",
    cnamDisplayName: "",
    isDefaultOutbound: true,
    inboundRouting: "ring_assigned_user",
  });

  const { data, isLoading, refetch } = useQuery<any>({
    queryKey: ["/api/voice/clinic-phones"],
    refetchOnWindowFocus: false,
  });
  const phones: any[] = (data as any)?.clinicPhones || [];
  const clinicPhones = clinicId ? phones.filter((p: any) => p.clinicId === clinicId) : phones;

  const addPhone = useMutation({
    mutationFn: () => apiRequest("POST", "/api/voice/clinic-phones", {
      clinicId,
      twilioPhoneNumber: form.twilioPhoneNumber,
      phoneLabel: form.phoneLabel || "Main Outreach Line",
      cnamDisplayName: form.cnamDisplayName || null,
      isDefaultOutbound: form.isDefaultOutbound,
      inboundRouting: form.inboundRouting,
    }).then(r => r.json()),
    onSuccess: (res: any) => {
      if (!res.success) {
        toast({ title: "Error", description: res.message, variant: "destructive" });
        return;
      }
      toast({ title: "Phone number added", description: `${form.twilioPhoneNumber} is now configured.` });
      qc.invalidateQueries({ queryKey: ["/api/voice/clinic-phones"] });
      refetch();
      setShowAdd(false);
      setForm({ twilioPhoneNumber: "", phoneLabel: "Main Outreach Line", cnamDisplayName: "", isDefaultOutbound: true, inboundRouting: "ring_assigned_user" });
    },
    onError: (err: any) => toast({ title: "Failed to add phone", description: err.message, variant: "destructive" }),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <Card>
        <CardHeader className="pb-3 pt-4 px-5 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Clinic Phone Numbers</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Twilio numbers used for outbound calls and SMS for the selected clinic.
            </p>
          </div>
          <Button size="sm" onClick={() => setShowAdd(true)} disabled={!clinicId}>
            <PlusCircle className="w-3.5 h-3.5 mr-2" />Add Number
          </Button>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          {!clinicId ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Select a clinic at the top of the page first.
            </div>
          ) : isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : clinicPhones.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Phone className="w-10 h-10 text-muted-foreground/30 mx-auto" />
              <div>
                <p className="text-sm font-medium text-muted-foreground">No phone numbers configured</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Add your Twilio phone number to enable calling and SMS for this clinic.
                </p>
              </div>
              <Button size="sm" onClick={() => setShowAdd(true)}>
                <PlusCircle className="w-3.5 h-3.5 mr-2" />Add Your Twilio Number
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {clinicPhones.map((p: any) => (
                <div key={p.id} className="flex items-start justify-between p-3.5 border rounded-lg bg-muted/20">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Phone className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm font-mono">{p.twilioPhoneNumber}</span>
                        {p.isDefaultOutbound && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                            <Star className="w-2.5 h-2.5" />Default
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">{p.phoneLabel || "Main Outreach Line"}</div>
                      {p.cnamDisplayName && (
                        <div className="text-xs text-muted-foreground">Caller ID: {p.cnamDisplayName}</div>
                      )}
                      <div className="text-xs text-muted-foreground">Routing: {p.inboundRouting?.replace(/_/g, " ")}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Webhook reference card */}
      <Card>
        <CardHeader className="pb-3 pt-4 px-5">
          <CardTitle className="text-base">Twilio Webhook URLs</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure these in your Twilio Console for each phone number.
          </p>
        </CardHeader>
        <CardContent className="px-5 pb-5 space-y-3">
          <div>
            <Label className="text-xs text-muted-foreground block mb-1">Voice (TwiML App — Voice Request URL)</Label>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-muted px-3 py-2 rounded-md font-mono break-all">
                {window.location.origin}/api/voice/webhook
              </code>
              <Button variant="outline" size="sm" className="flex-shrink-0"
                onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/api/voice/webhook`); toast({ title: "Copied!" }); }}>
                Copy
              </Button>
            </div>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground block mb-1">SMS (Phone Number — Messaging Webhook URL)</Label>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-muted px-3 py-2 rounded-md font-mono break-all">
                {window.location.origin}/api/messaging/inbound
              </code>
              <Button variant="outline" size="sm" className="flex-shrink-0"
                onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/api/messaging/inbound`); toast({ title: "Copied!" }); }}>
                Copy
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground pt-1">Both should use <strong>HTTP POST</strong>.</p>
        </CardContent>
      </Card>

      {/* Add phone dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Twilio Phone Number</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs mb-1 block">Twilio Phone Number <span className="text-red-500">*</span></Label>
              <Input
                placeholder="+15551234567"
                value={form.twilioPhoneNumber}
                onChange={e => setForm(f => ({ ...f, twilioPhoneNumber: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground mt-1">Enter in E.164 format (e.g. +15551234567) or as a 10-digit number.</p>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Label</Label>
              <Input
                placeholder="Main Outreach Line"
                value={form.phoneLabel}
                onChange={e => setForm(f => ({ ...f, phoneLabel: e.target.value }))}
              />
            </div>
            <div>
              <Label className="text-xs mb-1 block">Caller ID Name (CNAM)</Label>
              <Input
                placeholder="LynkHealth Care"
                value={form.cnamDisplayName}
                onChange={e => setForm(f => ({ ...f, cnamDisplayName: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground mt-1">Name shown on recipient's caller ID (requires CNAM registration in Twilio).</p>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Inbound Routing</Label>
              <Select value={form.inboundRouting} onValueChange={v => setForm(f => ({ ...f, inboundRouting: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ring_assigned_user">Ring Assigned User</SelectItem>
                  <SelectItem value="ring_all">Ring All</SelectItem>
                  <SelectItem value="voicemail">Voicemail Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="isDefault" checked={form.isDefaultOutbound}
                onChange={e => setForm(f => ({ ...f, isDefaultOutbound: e.target.checked }))}
                className="rounded" />
              <Label htmlFor="isDefault" className="text-sm cursor-pointer">Set as default outbound number</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              onClick={() => addPhone.mutate()}
              disabled={!form.twilioPhoneNumber.trim() || addPhone.isPending || !clinicId}
            >
              {addPhone.isPending ? "Adding..." : "Add Number"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Main Communications Hub Page ──────────────────────────────────────────
export default function CommunicationsPage() {
  const [clinicId, setClinicId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("calls");
  const { selectedClinicId, setSelectedClinicId, clinicPhones } = useVoice();

  // Fetch practices
  const { data: practicesData } = useQuery<any>({
    queryKey: ["/api/clinical/practices"],
  });
  const practices: any[] = (practicesData as any)?.practices || practicesData || [];

  // Unread SMS count badge
  const { data: unreadData } = useQuery<any>({
    queryKey: ["/api/messaging/unread-count", clinicId],
    queryFn: () => apiRequest("GET", `/api/messaging/unread-count${clinicId ? `?clinicId=${clinicId}` : ""}`).then(r => r.json()),
    refetchInterval: 15_000,
  });
  const unreadCount = (unreadData as any)?.count || 0;

  // Sync clinic selection with VoiceProvider
  useEffect(() => {
    if (!clinicId && selectedClinicId) setClinicId(selectedClinicId);
  }, [selectedClinicId, clinicId]);

  useEffect(() => {
    if (practices.length > 0 && !clinicId) setClinicId(practices[0].id);
  }, [practices, clinicId]);

  const handleClinicChange = (val: string) => {
    const id = parseInt(val, 10);
    setClinicId(id);
    setSelectedClinicId(id);
  };

  return (
    <div className="flex flex-col gap-5 p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Communications</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Voice calls and SMS patient messaging via Twilio
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Label className="text-sm text-muted-foreground whitespace-nowrap">Clinic:</Label>
          <Select value={clinicId ? String(clinicId) : ""} onValueChange={handleClinicChange}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Select clinic…" />
            </SelectTrigger>
            <SelectContent>
              {practices.map((p: any) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.name || p.practiceName || `Clinic ${p.id}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!clinicId && (
        <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          Select a clinic to initialize voice and view SMS conversations.
        </div>
      )}

      {/* Tab navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="calls" className="gap-2">
            <Phone className="w-4 h-4" />Calls
          </TabsTrigger>
          <TabsTrigger value="sms" className="gap-2">
            <MessageSquare className="w-4 h-4" />SMS
            {unreadCount > 0 && (
              <span className="ml-1 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="setup" className="gap-2">
            <Settings className="w-4 h-4" />Phone Setup
          </TabsTrigger>
        </TabsList>

        <TabsContent value="calls" className="mt-4">
          <CallsTab clinicId={clinicId} />
        </TabsContent>

        <TabsContent value="sms" className="mt-4">
          <SmsTab clinicId={clinicId} />
        </TabsContent>

        <TabsContent value="setup" className="mt-4">
          <PhoneSetupTab clinicId={clinicId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
