import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useVoice } from "@/components/voice/VoiceProvider";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Phone, PhoneOff, Mic, MicOff, MessageSquare, Send, PhoneCall, AlertTriangle, ChevronDown, Search, Smartphone } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface ContactPatient {
  phone: string | null | undefined;
  firstName: string;
  lastName: string;
}

interface PatientPhone {
  id: number;
  phoneNumber: string;
  phoneType: string;
  label: string | null;
  isPrimary: boolean;
  isMobile: boolean | null;
  carrierLookedUp: boolean;
  attemptCount: number;
  isExhausted: boolean;
}

interface PatientContactPanelProps {
  open: boolean;
  onClose: () => void;
  patient: ContactPatient;
  patientId: string | number;
  initialTab?: "call" | "sms";
}

export function PatientContactPanel({ open, onClose, patient, patientId, initialTab = "call" }: PatientContactPanelProps) {
  const [activeTab, setActiveTab] = useState<"call" | "sms">(initialTab);
  const [smsBody, setSmsBody] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const {
    deviceStatus, selectedClinicId, clinicPhones,
    activeCall, makeCall, endCall, toggleMute, sendDtmf,
    error, setError,
  } = useVoice();

  const isInCall = activeCall && activeCall.status !== "disconnected";
  const isMuted = activeCall?.isMuted ?? false;

  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (activeCall?.status === "in_progress" && activeCall.startTime) {
      const interval = setInterval(() => {
        setElapsed(Math.floor((Date.now() - activeCall.startTime!.getTime()) / 1000));
      }, 1000);
      return () => clearInterval(interval);
    } else {
      setElapsed(0);
    }
  }, [activeCall?.status, activeCall?.startTime]);

  const pid = String(patientId);

  const { data: patientPhonesData = [] } = useQuery<PatientPhone[]>({
    queryKey: ["/api/clinical/patients", pid, "phones"],
    queryFn: () => adminFetch(`/api/clinical/patients/${pid}/phones`).then(r => r.json()),
    enabled: open,
  });

  const primaryPhone = patientPhonesData.find(p => p.isPrimary) || patientPhonesData[0];
  const [selectedPhoneId, setSelectedPhoneId] = useState<string>("");

  useEffect(() => {
    if (patientPhonesData.length > 0 && !selectedPhoneId) {
      const primary = patientPhonesData.find(p => p.isPrimary && !p.isExhausted) || patientPhonesData.find(p => !p.isExhausted);
      if (primary) setSelectedPhoneId(String(primary.id));
      else setSelectedPhoneId(String(patientPhonesData[0].id));
    }
  }, [patientPhonesData]);

  const selectedPhone = patientPhonesData.find(p => String(p.id) === selectedPhoneId);
  const callPhone = selectedPhone?.phoneNumber || patient.phone;
  const allExhausted = patientPhonesData.length > 0 && patientPhonesData.every(p => p.isExhausted);

  const { data: convoData, refetch: refetchConvo } = useQuery<any>({
    queryKey: ["/api/messaging/conversation", pid],
    queryFn: () => adminFetch(`/api/messaging/conversation/${pid}`).then(r => r.json()),
    enabled: open && activeTab === "sms",
    refetchInterval: open && activeTab === "sms" ? 5000 : false,
  });
  const messages: any[] = convoData?.messages || [];

  useEffect(() => {
    if (activeTab === "sms") messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeTab]);

  const carrierLookup = useMutation({
    mutationFn: (phoneId: number) => apiRequest("POST", `/api/clinical/patient-phones/${phoneId}/carrier-lookup`, {}).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", pid, "phones"] });
      toast({ title: "Carrier type detected", description: "Phone type updated." });
    },
    onError: () => toast({ title: "Carrier lookup failed", variant: "destructive" }),
  });

  const sendSms = useMutation({
    mutationFn: () => apiRequest("POST", "/api/messaging/send", {
      patientId: Number(pid),
      clinicId: selectedClinicId ?? clinicPhones[0]?.clinicId ?? clinicPhones[0]?.id,
      toNumber: callPhone,
      messageText: smsBody.trim(),
    }).then(r => r.json()),
    onSuccess: (res: any) => {
      if (!res.success) { toast({ title: "Failed to send", description: res.message, variant: "destructive" }); return; }
      setSmsBody("");
      refetchConvo();
    },
    onError: () => toast({ title: "Failed to send SMS", variant: "destructive" }),
  });

  const handleCall = async (overridePhone?: string, overridePhoneId?: number) => {
    const phoneToCall = overridePhone || callPhone;
    if (!phoneToCall) return;
    const clinicId = selectedClinicId ?? clinicPhones[0]?.clinicId;
    if (!clinicId) {
      setError("No clinic phone configured. Please set one up in Admin → Phone Setup.");
      return;
    }
    const phoneId = overridePhoneId ?? (selectedPhone ? selectedPhone.id : undefined);
    setError(null);
    try {
      await makeCall({
        toNumber: phoneToCall,
        patientId: Number(pid),
        patientName: `${patient.firstName} ${patient.lastName}`,
        patientPhoneId: phoneId,
        clinicId,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Call failed";
      toast({ title: "Call failed", description: msg, variant: "destructive" });
    }
  };

  const dtmfKeys = ["1","2","3","4","5","6","7","8","9","*","0","#"];
  const dtmfLabels: Record<string, string> = {
    "1":"","2":"ABC","3":"DEF","4":"GHI","5":"JKL","6":"MNO",
    "7":"PQRS","8":"TUV","9":"WXYZ","*":"","0":"+","#":"",
  };

  const phoneTypeLabel = (p: PatientPhone) => {
    const type = p.label || p.phoneType;
    return type.charAt(0).toUpperCase() + type.slice(1);
  };

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-sm p-0 overflow-hidden gap-0">
        <DialogHeader className="px-4 pt-4 pb-3 border-b bg-slate-50">
          <DialogTitle className="flex items-center gap-2 text-base">
            <PhoneCall className="w-4 h-4 text-primary" />
            Contact Patient
          </DialogTitle>
          <p className="text-xs text-slate-500 mt-0.5 font-normal">
            {patient.firstName} {patient.lastName}
          </p>
        </DialogHeader>

        <div className="flex border-b bg-white">
          {(["call","sms"] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2.5 text-sm font-medium transition-colors flex items-center justify-center gap-1.5
                ${activeTab === tab
                  ? "border-b-2 border-primary text-primary"
                  : "text-slate-500 hover:text-slate-700"}`}
            >
              {tab === "call" ? <Phone className="w-3.5 h-3.5" /> : <MessageSquare className="w-3.5 h-3.5" />}
              {tab === "call" ? "Call" : "SMS"}
            </button>
          ))}
        </div>

        {activeTab === "call" && (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                deviceStatus === "ready" ? "bg-emerald-100 text-emerald-700" :
                "bg-slate-100 text-slate-500"
              }`}>
                {deviceStatus === "ready" ? "Ready" : deviceStatus}
              </span>
              {isInCall && (
                <span className="text-xs text-slate-500 font-mono">
                  {activeCall?.status === "in_progress"
                    ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2,"0")}`
                    : "Connecting…"}
                </span>
              )}
            </div>

            {error && (
              <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{error}</div>
            )}

            {patientPhonesData.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-600">Select number to call:</p>
                <div className="space-y-1.5">
                  {patientPhonesData.map(phone => (
                    <button
                      key={phone.id}
                      onClick={() => !phone.isExhausted && !isInCall && setSelectedPhoneId(String(phone.id))}
                      disabled={phone.isExhausted || !!isInCall}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-sm transition-colors
                        ${String(phone.id) === selectedPhoneId
                          ? "border-primary bg-primary/5 text-primary"
                          : phone.isExhausted
                            ? "border-red-200 bg-red-50 text-red-400 cursor-not-allowed opacity-70"
                            : "border-slate-200 bg-white hover:border-slate-300 text-slate-700"
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-medium">{phone.phoneNumber}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500">{phoneTypeLabel(phone)}</span>
                        {phone.carrierLookedUp ? (
                          phone.isMobile
                            ? <Badge className="text-[9px] px-1 py-0 bg-blue-100 text-blue-700 flex items-center gap-0.5"><Smartphone className="w-2.5 h-2.5" />Mobile</Badge>
                            : <Badge className="text-[9px] px-1 py-0 bg-slate-100 text-slate-600 flex items-center gap-0.5"><Phone className="w-2.5 h-2.5" />Landline</Badge>
                        ) : (
                          <button
                            onClick={(e) => { e.stopPropagation(); carrierLookup.mutate(phone.id); }}
                            disabled={carrierLookup.isPending}
                            className="text-[9px] text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                            title="Detect mobile/landline"
                          >
                            <Search className="w-2.5 h-2.5" />Type?
                          </button>
                        )}
                        {phone.isExhausted && (
                          <div className="flex items-center gap-0.5 text-red-500">
                            <AlertTriangle className="w-3 h-3" />
                            <span className="text-[10px]">Exhausted</span>
                          </div>
                        )}
                        {!phone.isExhausted && phone.attemptCount > 0 && (
                          <span className="text-[10px] text-amber-600">{phone.attemptCount} failed</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>

                {allExhausted && (
                  <div className="flex items-center gap-2 p-2 bg-orange-50 border border-orange-200 rounded-lg text-xs text-orange-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    All numbers exhausted. Use emergency contact or schedule callback.
                  </div>
                )}
              </div>
            ) : !patient.phone ? (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                No phone number on file for this patient.
              </div>
            ) : null}

            {!isInCall ? (
              <button
                onClick={() => handleCall()}
                disabled={!callPhone || deviceStatus !== "ready" || allExhausted}
                className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-full py-3 font-semibold text-sm transition-colors"
              >
                <Phone className="w-4 h-4" />
                Call {callPhone || "—"}
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={toggleMute}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-medium transition-colors border
                    ${isMuted ? "bg-amber-50 border-amber-300 text-amber-700" : "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200"}`}
                >
                  {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {isMuted ? "Unmute" : "Mute"}
                </button>
                <button
                  onClick={endCall}
                  className="flex-1 flex items-center justify-center gap-1.5 bg-red-600 hover:bg-red-700 text-white rounded-full py-2.5 text-sm font-medium transition-colors"
                >
                  <PhoneOff className="w-4 h-4" />End Call
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {dtmfKeys.map(key => (
                <button
                  key={key}
                  onClick={() => isInCall ? sendDtmf(key) : null}
                  disabled={!isInCall}
                  className="flex flex-col items-center justify-center h-12 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <span className="text-base font-semibold text-slate-800 leading-none">{key}</span>
                  {dtmfLabels[key] && (
                    <span className="text-[9px] text-slate-400 tracking-widest leading-none mt-0.5">{dtmfLabels[key]}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === "sms" && (
          <div className="flex flex-col h-80">
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-slate-50">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <MessageSquare className="w-8 h-8 text-slate-300 mb-2" />
                  <p className="text-xs text-slate-400">No messages yet. Send the first one.</p>
                </div>
              ) : messages.map((msg: any) => {
                const outbound = msg.direction === "outbound";
                return (
                  <div key={msg.id} className={`flex ${outbound ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[75%] px-3 py-2 rounded-2xl text-sm ${
                      outbound
                        ? "bg-primary text-primary-foreground rounded-br-sm"
                        : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                    }`}>
                      <p className="leading-snug">{msg.body}</p>
                      <p className={`text-[10px] mt-0.5 ${outbound ? "text-primary-foreground/70" : "text-slate-400"}`}>
                        {msg.sentAt ? new Date(msg.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            <div className="border-t bg-white px-3 py-2 flex gap-2 items-end">
              {!callPhone && (
                <p className="text-xs text-amber-600 w-full">No phone number on file.</p>
              )}
              {callPhone && (
                <>
                  <textarea
                    className="flex-1 resize-none text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary min-h-[38px] max-h-24"
                    placeholder="Type a message…"
                    rows={1}
                    value={smsBody}
                    onChange={e => setSmsBody(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (smsBody.trim()) sendSms.mutate();
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    className="h-9 w-9 p-0 rounded-full flex-shrink-0"
                    disabled={!smsBody.trim() || sendSms.isPending}
                    onClick={() => sendSms.mutate()}
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
