import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { adminFetch } from "@/lib/admin-auth";
import { apiRequest } from "@/lib/queryClient";
import { format } from "date-fns";
import { Phone, Plus, Search, Filter, Clock, User, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { PostCallModal } from "@/components/clinical/post-call-modal";
import { useVoice } from "@/components/voice/VoiceProvider";

interface CallLog {
  id: number;
  patientId: number;
  patientName: string | null;
  practiceId: number;
  programType: string | null;
  contactType: string;
  outcome: string | null;
  phoneNumber: string | null;
  callDurationSeconds: number;
  notes: string | null;
  callStartedAt: string | null;
  createdAt: string;
}

interface Patient {
  id: number;
  fullName: string;
  mrn: string | null;
  programType?: string | null;
}

const OUTCOMES = [
  { value: "reached", label: "Reached", color: "bg-green-100 text-green-700 border-green-200" },
  { value: "no_answer", label: "No Answer", color: "bg-slate-100 text-slate-600 border-slate-200" },
  { value: "left_voicemail", label: "Left Voicemail", color: "bg-blue-100 text-blue-700 border-blue-200" },
  { value: "callback_requested", label: "Callback Requested", color: "bg-amber-100 text-amber-700 border-amber-200" },
  { value: "wrong_number", label: "Wrong Number", color: "bg-red-100 text-red-700 border-red-200" },
  { value: "busy", label: "Busy", color: "bg-orange-100 text-orange-700 border-orange-200" },
  { value: "disconnected", label: "Disconnected", color: "bg-red-100 text-red-600 border-red-200" },
];

const CONTACT_TYPES = [
  { value: "patient", label: "Patient" },
  { value: "caregiver", label: "Caregiver" },
  { value: "provider", label: "Provider" },
  { value: "pharmacy", label: "Pharmacy" },
];

function outcomeStyle(outcome: string | null) {
  const found = OUTCOMES.find(o => o.value === outcome);
  return found?.color ?? "bg-slate-100 text-slate-500 border-slate-200";
}

function outcomeLabel(outcome: string | null) {
  return OUTCOMES.find(o => o.value === outcome)?.label ?? outcome ?? "—";
}

function formatDuration(seconds: number) {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default function CallsCenter() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { makeCall, selectedClinicId, clinicPhones } = useVoice();

  const [outcomeFilter, setOutcomeFilter] = useState("all");
  const [contactFilter, setContactFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showLog, setShowLog] = useState(false);
  const [patientSearch, setPatientSearch] = useState("");
  const [postCallPatient, setPostCallPatient] = useState<{ id: number; name: string; phone: string } | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState({
    contactType: "patient",
    outcome: "reached",
    phoneNumber: "",
    callDurationSeconds: 0,
    notes: "",
    programType: "",
  });

  const { data: calls = [], isLoading } = useQuery<CallLog[]>({
    queryKey: ["/api/clinical/calls"],
    queryFn: () => adminFetch("/api/clinical/calls").then(r => r.json()),
  });

  const { data: patientResults = [] } = useQuery<Patient[]>({
    queryKey: ["/api/clinical/patients", patientSearch],
    queryFn: () => adminFetch(`/api/clinical/patients?search=${encodeURIComponent(patientSearch)}&limit=10`).then(r => r.json()),
    enabled: patientSearch.length >= 2,
  });

  const logCall = useMutation({
    mutationFn: (data: any) => apiRequest("POST", "/api/clinical/calls", data),
    onSuccess: (_, variables: any) => {
      qc.invalidateQueries({ queryKey: ["/api/clinical/calls"] });
      setShowLog(false);
      const patientForPostCall = selectedPatient;
      const phoneForPostCall = variables.phoneNumber || "";
      setSelectedPatient(null);
      setPatientSearch("");
      setForm({ contactType: "patient", outcome: "reached", phoneNumber: "", callDurationSeconds: 0, notes: "", programType: "" });
      if (patientForPostCall) {
        setPostCallPatient({ id: patientForPostCall.id, name: patientForPostCall.fullName, phone: phoneForPostCall });
      } else {
        toast({ title: "Call logged successfully" });
      }
    },
    onError: () => toast({ title: "Failed to log call", variant: "destructive" }),
  });

  const filtered = calls.filter(c => {
    if (outcomeFilter !== "all" && c.outcome !== outcomeFilter) return false;
    if (contactFilter !== "all" && c.contactType !== contactFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      if (!c.patientName?.toLowerCase().includes(s) && !c.notes?.toLowerCase().includes(s)) return false;
    }
    return true;
  });

  const totalDuration = filtered.reduce((sum, c) => sum + (c.callDurationSeconds || 0), 0);
  const reachedCount = filtered.filter(c => c.outcome === "reached").length;

  return (
    <div className="flex flex-col h-full bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-100 flex items-center justify-center">
              <Phone className="w-5 h-5 text-teal-600" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Calls</h1>
              <p className="text-xs text-slate-500">Outreach call log across all patients</p>
            </div>
          </div>
          <Button onClick={() => setShowLog(true)} className="bg-teal-700 hover:bg-teal-800 text-white gap-2">
            <Plus className="w-4 h-4" /> Log Call
          </Button>
        </div>

        {/* Stats row */}
        <div className="flex gap-6 mt-4 pt-4 border-t border-slate-100">
          <div className="text-center">
            <p className="text-2xl font-bold text-slate-900">{filtered.length}</p>
            <p className="text-xs text-slate-500">Total Calls</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-green-600">{reachedCount}</p>
            <p className="text-xs text-slate-500">Reached</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-slate-700">{formatDuration(totalDuration)}</p>
            <p className="text-xs text-slate-500">Total Duration</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-slate-700">
              {filtered.length ? Math.round((reachedCount / filtered.length) * 100) : 0}%
            </p>
            <p className="text-xs text-slate-500">Reach Rate</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border-b border-slate-200 px-6 py-3 flex items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            placeholder="Search patient or notes..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-8 text-sm"
          />
        </div>
        <Filter className="w-4 h-4 text-slate-400" />
        <Select value={outcomeFilter} onValueChange={setOutcomeFilter}>
          <SelectTrigger className="w-40 h-8 text-sm">
            <SelectValue placeholder="All Outcomes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Outcomes</SelectItem>
            {OUTCOMES.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={contactFilter} onValueChange={setContactFilter}>
          <SelectTrigger className="w-36 h-8 text-sm">
            <SelectValue placeholder="All Types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {CONTACT_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
          </SelectContent>
        </Select>
        {(outcomeFilter !== "all" || contactFilter !== "all" || search) && (
          <Button variant="ghost" size="sm" className="h-8 text-xs text-slate-500" onClick={() => { setOutcomeFilter("all"); setContactFilter("all"); setSearch(""); }}>
            <X className="w-3 h-3 mr-1" /> Clear
          </Button>
        )}
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto px-6 py-4">
        {isLoading ? (
          <div className="text-center py-16 text-slate-400">Loading calls...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <Phone className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">No calls found</p>
            <p className="text-sm text-slate-400 mt-1">Log a new call to get started</p>
          </div>
        ) : (
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Patient</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date & Time</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Contact</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Program</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Duration</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Outcome</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Notes</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(call => (
                  <tr key={call.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0">
                          <User className="w-3.5 h-3.5 text-teal-700" />
                        </div>
                        <span className="font-medium text-slate-800">{call.patientName || "Unknown"}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {call.createdAt ? format(new Date(call.createdAt), "MMM d, yyyy h:mm a") : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="capitalize text-slate-600">{call.contactType || "—"}</span>
                    </td>
                    <td className="px-4 py-3">
                      {call.programType ? (
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">{call.programType}</span>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 text-slate-600">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {formatDuration(call.callDurationSeconds)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium px-2 py-1 rounded-full border ${outcomeStyle(call.outcome)}`}>
                        {outcomeLabel(call.outcome)}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="text-slate-600 truncate text-xs">{call.notes || <span className="text-slate-300">No notes</span>}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/clinical/patients/${call.patientId}`}>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-slate-400 hover:text-teal-700">
                          <ChevronRight className="w-4 h-4" />
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Log Call Modal */}
      <Dialog open={showLog} onOpenChange={setShowLog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Phone className="w-5 h-5 text-teal-600" /> Log Call
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Patient search */}
            <div>
              <Label className="text-sm font-medium text-slate-700">Patient *</Label>
              {selectedPatient ? (
                <div className="mt-1.5 flex items-center justify-between px-3 py-2 rounded-lg border border-teal-200 bg-teal-50">
                  <span className="font-medium text-slate-800 text-sm">{selectedPatient.fullName}</span>
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => { setSelectedPatient(null); setPatientSearch(""); }}>
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="mt-1.5 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    placeholder="Search patient name or MRN..."
                    value={patientSearch}
                    onChange={e => setPatientSearch(e.target.value)}
                    className="pl-9"
                  />
                  {patientSearch.length >= 2 && patientResults.length > 0 && (
                    <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {patientResults.map((p: any) => (
                        <button
                          key={p.id}
                          className="w-full px-3 py-2 text-left hover:bg-slate-50 text-sm border-b border-slate-100 last:border-0"
                          onClick={() => { setSelectedPatient(p); setPatientSearch(""); setForm(f => ({ ...f, programType: p.programType || "" })); }}
                        >
                          <span className="font-medium">{p.fullName}</span>
                          {p.mrn && <span className="text-slate-400 ml-2 text-xs">MRN: {p.mrn}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-medium text-slate-700">Contact Type</Label>
                <Select value={form.contactType} onValueChange={v => setForm(f => ({ ...f, contactType: v }))}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTACT_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700">Outcome *</Label>
                <Select value={form.outcome} onValueChange={v => setForm(f => ({ ...f, outcome: v }))}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OUTCOMES.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-medium text-slate-700">Duration (minutes)</Label>
                <Input
                  type="number"
                  min={0}
                  placeholder="0"
                  className="mt-1.5"
                  onChange={e => setForm(f => ({ ...f, callDurationSeconds: Math.round(parseFloat(e.target.value || "0") * 60) }))}
                />
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700">Program</Label>
                <Select value={form.programType || "none"} onValueChange={v => setForm(f => ({ ...f, programType: v === "none" ? "" : v }))}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {["CCM", "RPM", "BHI", "PCM", "APCM", "TCM"].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-sm font-medium text-slate-700">Phone Number</Label>
              <Input
                placeholder="(555) 000-0000"
                value={form.phoneNumber}
                onChange={e => setForm(f => ({ ...f, phoneNumber: e.target.value }))}
                className="mt-1.5"
              />
            </div>

            <div>
              <Label className="text-sm font-medium text-slate-700">Notes</Label>
              <Textarea
                placeholder="Call notes, follow-up actions..."
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                className="mt-1.5 resize-none"
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLog(false)}>Cancel</Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white"
              disabled={!selectedPatient || logCall.isPending}
              onClick={() => {
                if (!selectedPatient) return;
                logCall.mutate({ ...form, patientId: selectedPatient.id, programType: form.programType || null });
              }}
            >
              {logCall.isPending ? "Saving..." : "Save Call"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {postCallPatient && (
        <PostCallModal
          open={!!postCallPatient}
          onClose={() => setPostCallPatient(null)}
          patientId={postCallPatient.id}
          patientName={postCallPatient.name}
          phoneNumber={postCallPatient.phone || undefined}
          callType="general"
          onFollowupScheduled={() => setPostCallPatient(null)}
          onCallNextNumber={(phone) => {
            const clinicId = selectedClinicId ?? clinicPhones[0]?.clinicId;
            if (clinicId) {
              makeCall({
                toNumber: phone.phoneNumber,
                patientId: postCallPatient.id,
                patientName: postCallPatient.name,
                patientPhoneId: phone.id,
                clinicId,
              });
            }
            setPostCallPatient(null);
          }}
        />
      )}
    </div>
  );
}
