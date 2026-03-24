import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { adminFetch } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  CheckCircle2,
  XCircle,
  Calendar,
  Phone,
  AlertTriangle,
  User,
  Send,
  ExternalLink,
} from "lucide-react";

export interface PatientPhoneSuggestion {
  id: number;
  phoneNumber: string;
  phoneType: string;
  label: string | null;
  isMobile: boolean | null;
  attemptCount: number;
  isExhausted: boolean;
}

interface EmergencyContactPrompt {
  name: string | null;
  phone: string;
  message: string;
}

interface CallAttemptRecord {
  id: number;
  patientId: number;
  phoneNumber: string;
  outcome: string;
  attemptedAt: string;
}

interface PostCallOutcomeResult {
  success: boolean;
  attempt: CallAttemptRecord;
  attemptCount: number;
  isExhausted: boolean;
  nextPhoneSuggestion: PatientPhoneSuggestion | null;
  emergencyContactPrompt: EmergencyContactPrompt | null;
}

interface PostCallModalProps {
  open: boolean;
  onClose: () => void;
  patientId: number;
  patientName: string;
  phoneNumber?: string;
  patientPhoneId?: number;
  durationSeconds?: number;
  voiceCallLogId?: number;
  callType?: string;
  onFollowupScheduled?: () => void;
  onCallNextNumber?: (phone: PatientPhoneSuggestion) => void;
}

const QUICK_FOLLOWUP_OPTIONS = [
  { label: "7 days", days: 7, businessDays: undefined },
  { label: "10 business days", businessDays: 10, days: undefined },
  { label: "21 business days", businessDays: 21, days: undefined },
] as const;

function addBusinessDays(date: Date, days: number): Date {
  const result = new Date(date);
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const dayOfWeek = result.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) added++;
  }
  return result;
}

function toDatetimeLocal(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

type Step = "outcome" | "followup" | "done";

export function PostCallModal({
  open,
  onClose,
  patientId,
  patientName,
  phoneNumber,
  patientPhoneId,
  durationSeconds,
  voiceCallLogId,
  callType = "general",
  onFollowupScheduled,
  onCallNextNumber,
}: PostCallModalProps) {
  const { toast } = useToast();
  const [step, setStep] = useState<Step>("outcome");
  const [callSuccessful, setCallSuccessful] = useState<boolean | null>(null);
  const [notes, setNotes] = useState("");
  const [followupDate, setFollowupDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    d.setHours(9, 0, 0, 0);
    return toDatetimeLocal(d);
  });
  const [outcomeResult, setOutcomeResult] = useState<PostCallOutcomeResult | null>(null);
  const [followupScheduled, setFollowupScheduled] = useState(false);
  const [smsSent, setSmsSent] = useState(false);

  const logOutcomeMutation = useMutation({
    mutationFn: async (outcome: string) => {
      const res = await adminFetch("/api/clinical/post-call-outcome", {
        method: "POST",
        body: JSON.stringify({
          patientId,
          phoneNumber: phoneNumber || "",
          patientPhoneId: patientPhoneId || null,
          outcome,
          durationSeconds: durationSeconds || null,
          notes: notes || null,
          voiceCallLogId: voiceCallLogId || null,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json() as Promise<PostCallOutcomeResult>;
    },
    onSuccess: (data) => {
      setOutcomeResult(data);
      setStep("followup");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const scheduleFollowupMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch("/api/clinical/followups", {
        method: "POST",
        body: JSON.stringify({
          patientId,
          scheduledDate: new Date(followupDate).toISOString(),
          callType,
          notes: notes || null,
          createdFromPostCall: true,
          relatedCallAttemptId: outcomeResult?.attempt?.id || null,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/followups"] });
      toast({ title: "Follow-up scheduled", description: "The follow-up has been added to your calendar." });
      setFollowupScheduled(true);
      setStep("done");
      onFollowupScheduled?.();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const sendEmergencySms = useMutation({
    mutationFn: async (contact: EmergencyContactPrompt) => {
      const res = await adminFetch("/api/clinical/emergency-contact-sms", {
        method: "POST",
        body: JSON.stringify({
          patientId,
          toPhone: contact.phone,
          message: contact.message,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "SMS sent", description: "Emergency contact has been notified." });
      setSmsSent(true);
    },
    onError: () => {
      toast({ title: "SMS failed", description: "Could not send SMS. Please call directly.", variant: "destructive" });
    },
  });

  function handleYes() {
    setCallSuccessful(true);
    logOutcomeMutation.mutate("reached");
  }

  function handleNo(noOutcome: string) {
    setCallSuccessful(false);
    logOutcomeMutation.mutate(noOutcome);
  }

  function handleQuickSelect(opt: typeof QUICK_FOLLOWUP_OPTIONS[number]) {
    const now = new Date();
    let target: Date;
    if (opt.businessDays !== undefined) {
      target = addBusinessDays(now, opt.businessDays);
    } else {
      target = new Date(now.getTime() + (opt.days as number) * 24 * 60 * 60 * 1000);
    }
    target.setHours(9, 0, 0, 0);
    setFollowupDate(toDatetimeLocal(target));
  }

  function handleCloseAttempt() {
    if (step !== "done") {
      toast({
        title: step === "outcome" ? "Please log the call outcome" : "Follow-up required",
        description: step === "outcome"
          ? "Select whether the call was successful before closing."
          : "Please schedule a follow-up before closing.",
        variant: "destructive",
      });
      return;
    }
    resetAndClose();
  }

  function resetAndClose() {
    setStep("outcome");
    setCallSuccessful(null);
    setNotes("");
    setOutcomeResult(null);
    setFollowupScheduled(false);
    setSmsSent(false);
    onClose();
  }

  const exhaustedNumbers = outcomeResult?.isExhausted ?? false;
  const nextPhone = outcomeResult?.nextPhoneSuggestion ?? null;
  const emergencyContact = outcomeResult?.emergencyContactPrompt ?? null;

  const blockDismiss = step !== "done";

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) handleCloseAttempt();
      }}
    >
      <DialogContent
        className="sm:max-w-[520px]"
        onPointerDownOutside={(e) => {
          if (blockDismiss) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (blockDismiss) e.preventDefault();
        }}
      >
        {step === "outcome" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Phone className="w-5 h-5 text-blue-600" />
                Post-Call Workflow
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <User className="w-4 h-4" />
                <span className="font-medium">{patientName}</span>
                {phoneNumber && <span className="text-slate-400">· {phoneNumber}</span>}
                {durationSeconds !== undefined && durationSeconds > 0 && (
                  <Badge variant="outline" className="text-xs">
                    {Math.floor(durationSeconds / 60)}m {durationSeconds % 60}s
                  </Badge>
                )}
              </div>

              <div className="text-center py-4">
                <p className="text-base font-semibold text-slate-800 mb-6">Was this call successful?</p>
                <div className="flex gap-4 justify-center">
                  <Button
                    className="gap-2 bg-green-600 hover:bg-green-700 text-white min-w-[120px]"
                    size="lg"
                    onClick={handleYes}
                    disabled={logOutcomeMutation.isPending}
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    Yes
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    className="gap-2 border-red-300 text-red-700 hover:bg-red-50 min-w-[120px]"
                    onClick={() => handleNo("no_answer")}
                    disabled={logOutcomeMutation.isPending}
                  >
                    <XCircle className="w-5 h-5" />
                    No
                  </Button>
                </div>
                <div className="mt-4 flex gap-2 justify-center flex-wrap">
                  <Button size="sm" variant="ghost" className="text-xs text-slate-500" onClick={() => handleNo("voicemail")} disabled={logOutcomeMutation.isPending}>Left Voicemail</Button>
                  <Button size="sm" variant="ghost" className="text-xs text-slate-500" onClick={() => handleNo("busy")} disabled={logOutcomeMutation.isPending}>Busy</Button>
                  <Button size="sm" variant="ghost" className="text-xs text-slate-500" onClick={() => handleNo("wrong_number")} disabled={logOutcomeMutation.isPending}>Wrong Number</Button>
                </div>
              </div>

              <div>
                <Label className="text-xs text-slate-500">Notes (optional)</Label>
                <Textarea
                  placeholder="Add any notes about this call..."
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div className="flex items-center gap-1.5 p-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                This workflow must be completed before you can continue.
              </div>
            </div>
          </>
        )}

        {step === "followup" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-teal-600" />
                Schedule Follow-up
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              {callSuccessful ? (
                <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg">
                  <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                  <p className="text-sm text-green-800">Call successful! Please schedule the next follow-up for <span className="font-semibold">{patientName}</span>.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <div className="text-sm text-amber-800">
                      <p>Call unsuccessful. Please schedule a follow-up.</p>
                      {(outcomeResult?.attemptCount ?? 0) >= 1 && (
                        <p className="mt-1 text-xs font-medium">
                          {outcomeResult!.attemptCount} attempt{outcomeResult!.attemptCount > 1 ? "s" : ""} to {phoneNumber}
                          {exhaustedNumbers && (
                            <span className="ml-1 text-red-600 font-bold">· Number exhausted after 3 attempts!</span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  {exhaustedNumbers && nextPhone && (
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                      <p className="text-xs font-medium text-blue-700 mb-2">Next untried number — try calling:</p>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Phone className="w-4 h-4 text-blue-600" />
                          <span className="text-sm font-medium">{nextPhone.phoneNumber}</span>
                          <Badge variant="outline" className="text-xs">{nextPhone.phoneType}</Badge>
                          {nextPhone.isMobile && <Badge className="text-[10px] bg-blue-100 text-blue-700">SMS capable</Badge>}
                        </div>
                        {onCallNextNumber && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-100 text-xs shrink-0"
                            onClick={() => onCallNextNumber(nextPhone)}
                          >
                            <Phone className="w-3 h-3" />
                            Call Now
                          </Button>
                        )}
                        <a
                          href={`tel:${nextPhone.phoneNumber}`}
                          className="flex items-center gap-1 text-xs text-blue-700 hover:underline shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Dial
                        </a>
                      </div>
                    </div>
                  )}

                  {exhaustedNumbers && !nextPhone && emergencyContact && (
                    <div className="p-3 bg-orange-50 border border-orange-200 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        <AlertTriangle className="w-4 h-4 text-orange-600" />
                        <p className="text-xs font-medium text-orange-700">All numbers exhausted — Emergency Contact</p>
                      </div>
                      <p className="text-xs font-medium text-slate-700">{emergencyContact.name} · {emergencyContact.phone}</p>
                      <div className="mt-2 p-2 bg-white border border-orange-200 rounded text-xs text-slate-600 italic">
                        {emergencyContact.message}
                      </div>
                      <div className="mt-2 flex justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 border-orange-300 text-orange-700 hover:bg-orange-100 text-xs"
                          disabled={smsSent || sendEmergencySms.isPending}
                          onClick={() => sendEmergencySms.mutate(emergencyContact)}
                        >
                          <Send className="w-3 h-3" />
                          {smsSent ? "SMS Sent" : sendEmergencySms.isPending ? "Sending..." : "Send SMS to Emergency Contact"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <Label className="text-sm font-medium text-slate-700 mb-2 block">Quick select follow-up date</Label>
                <div className="flex gap-2 flex-wrap">
                  {QUICK_FOLLOWUP_OPTIONS.map((opt) => (
                    <Button
                      key={opt.label}
                      variant="outline"
                      size="sm"
                      className="text-xs"
                      onClick={() => handleQuickSelect(opt)}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div>
                <Label htmlFor="followupDate" className="text-sm font-medium text-slate-700">Follow-up Date & Time *</Label>
                <Input
                  id="followupDate"
                  type="datetime-local"
                  value={followupDate}
                  onChange={(e) => setFollowupDate(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div className="flex items-center gap-2 p-2 bg-slate-50 rounded border border-slate-200">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <p className="text-xs text-slate-600">A follow-up must be scheduled before you can close this workflow.</p>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  className="gap-2 bg-teal-600 hover:bg-teal-700"
                  onClick={() => scheduleFollowupMutation.mutate()}
                  disabled={!followupDate || scheduleFollowupMutation.isPending}
                >
                  <Calendar className="w-4 h-4" />
                  {scheduleFollowupMutation.isPending ? "Scheduling..." : "Schedule Follow-up"}
                </Button>
              </div>
            </div>
          </>
        )}

        {step === "done" && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-green-600" />
                All Done
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2 text-center py-6">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8 text-green-600" />
              </div>
              <div>
                <p className="text-base font-semibold text-slate-800">Post-call workflow complete</p>
                <p className="text-sm text-slate-500 mt-1">
                  Follow-up for <span className="font-medium">{patientName}</span> has been added to your calendar.
                </p>
              </div>
              <Button onClick={resetAndClose} className="mt-4">
                Close
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
